"""运行包图片的格式、尺寸、透明度、失败保留和防重复转码。"""

import io
import random
import unittest
from unittest.mock import patch

from PIL import Image

from app.services.workflow import package_images
from app.services.workflow.art_processing import MAX_IMAGE_BYTES, MAX_IMAGE_EDGE


def encode(image, encoding="PNG", **params):
    """生成真实容器用于回读核对，测试不写入工作区。"""
    result = io.BytesIO()
    image.save(result, encoding, **params)
    return result.getvalue()


class PackageImageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # 随机颜色迫使编码器实际压缩，重复的透明度条带涵盖全透明、半透明和不透明。
        cls.picture = Image.frombytes("RGB", (160, 80), random.Random(42).randbytes(160 * 80 * 3))
        cls.picture.putalpha(Image.frombytes("L", (160, 80), bytes([0, 64, 128, 255]) * 3200))
        cls.png = encode(cls.picture, compress_level=0)

    def assert_kept(self, content, suffix, **params):
        result, meta = package_images.optimize_image(content, suffix, **params)
        self.assertEqual(result, content)
        self.assertFalse(meta["changed"])
        self.assertEqual(meta["before_bytes"], len(content))
        self.assertEqual(meta["after_bytes"], len(content))
        self.assertTrue(meta["reason"])
        return meta

    def test_lossless_webp_can_be_reduced_with_full_alpha_and_no_second_pass(self):
        raw = encode(self.picture, "WEBP", lossless=True, exact=True)
        result, meta = package_images.optimize_image(raw, ".WEBP")
        self.assertEqual(meta["format"], "webp")
        self.assertTrue(meta["changed"])
        self.assertLess(len(result), len(raw))
        with Image.open(io.BytesIO(result)) as final:
            self.assertEqual(final.size, self.picture.size)
            self.assertEqual(final.getchannel("A").tobytes(), self.picture.getchannel("A").tobytes())
        self.assert_kept(result, ".webp", quality=15)

    def test_png_uses_same_format_and_preserves_transparent_rgb(self):
        # 图案包含透明像素下的非零 RGB，必须逐字节保留。
        image = Image.new("RGBA", (256, 128), (80, 70, 30, 0))
        image.paste((4, 5, 6, 128), (12, 8, 30, 42))
        raw = encode(image, compress_level=0)
        for optimizer, fmt in ((lambda data: package_images.optimize_image(data, ".png"), "png"),
                               (lambda data: package_images.encode_webp(data, lossless=True), "webp")):
            with self.subTest(fmt=fmt):
                result, meta = optimizer(raw)
                self.assertEqual(meta["format"], fmt)
                self.assertEqual((meta["width"], meta["height"]), image.size)
                self.assertLess(meta["after_bytes"], meta["before_bytes"])
                with Image.open(io.BytesIO(result)) as final:
                    self.assertEqual(final.format.lower(), fmt)
                    self.assertEqual(final.convert("RGBA").tobytes(), image.tobytes())

    def test_explicit_resize_is_proportional_and_never_upscales(self):
        for edge, size in [(60, (60, 30)), (640, self.picture.size)]:
            with self.subTest(edge=edge):
                result, meta = package_images.encode_webp(self.png, max_edge=edge)
                self.assertTrue(meta["changed"])
                self.assertEqual(meta["format"], "webp")
                self.assertEqual((meta["input_width"], meta["input_height"]), self.picture.size)
                self.assertEqual((meta["width"], meta["height"]), size)
                expected = self.picture.resize(size, Image.Resampling.LANCZOS)
                with Image.open(io.BytesIO(result)) as final:
                    self.assertEqual(final.getchannel("A").tobytes(), expected.getchannel("A").tobytes())

    def test_preserves_animations_and_high_bit_depth(self):
        for encoding in ("PNG", "WEBP"):
            with self.subTest(encoding=encoding):
                animated = encode(self.picture, encoding, save_all=True, duration=200,
                                  append_images=[Image.new("RGBA", self.picture.size, "red")])
                self.assert_kept(animated, "." + encoding.lower())
        self.assert_kept(encode(Image.new("I;16", (40, 20), 300)), ".png")

    def test_skip_lossy_invalid_unsupported_or_abnormally_large_files(self):
        self.assert_kept(encode(self.picture.convert("RGB"), "JPEG"), ".jpg")
        self.assert_kept(encode(self.picture.convert("RGB"), "WEBP", quality=96), ".webp")
        self.assert_kept(self.png, ".svg")
        self.assert_kept(self.png, ".webp")
        self.assert_kept(self.png[:-50], ".png")
        self.assert_kept(b"broken", ".webp")
        self.assert_kept(encode(Image.new("L", (MAX_IMAGE_EDGE + 1, 2))), ".png")
        self.assert_kept(b"\0" * (MAX_IMAGE_BYTES + 1), ".png")

    def test_rejects_growth_or_corrupt_alpha_before_renaming(self):
        # 模拟编码器输出比原件更大或误丢透明通道。调用方必须可以继续使用原 PNG。
        opaque = encode(Image.new("RGB", self.picture.size, "red"), "WEBP")
        for bad in (bytes(len(self.png) + 1), opaque):
            with self.subTest(size=len(bad)), patch.object(Image.Image, "save",
                                                          side_effect=lambda out, *a, **kw: out.write(bad)):
                result, meta = package_images.encode_webp(self.png)
                self.assertEqual(result, self.png)
                self.assertEqual(meta["format"], "png")
                self.assertFalse(meta["changed"])

    def test_encoder_failure_returns_original(self):
        with patch.object(Image.Image, "save", side_effect=OSError("没有可用的 WebP 编码器")):
            result, meta = package_images.encode_webp(self.png)
        self.assertEqual(result, self.png)
        self.assertFalse(meta["changed"])

    def test_invalid_options_are_reported(self):
        for options in ({"max_edge": True}, {"max_edge": 0}, {"max_edge": MAX_IMAGE_EDGE + 1},
                        {"quality": 101}, {"quality": 0.5}, {"quality": False}, {"lossless": 1}):
            with self.subTest(options=options), self.assertRaises(ValueError):
                package_images.encode_webp(self.png, **options)
