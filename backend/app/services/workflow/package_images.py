"""只为运行包生成候选图片。调用者决定资源范围、路径和是否接纳，不覆写工程原件。"""

import io
import struct

from PIL import Image, ImageChops

from app.services.workflow.art_processing import IMAGE_FORMATS, MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, decode_art_image


def optimize_image(data: bytes, suffix: str, *, quality: int = 84, max_edge: int | None = None,
                   lossless: bool = False) -> tuple[bytes, dict]:
    """保持现有格式。PNG 只做无损编码，普通无损 WebP 可以按指定画质压缩。"""
    return _optimize(data, IMAGE_FORMATS.get(suffix.lower()), quality, max_edge, lossless)


def encode_webp(data: bytes, *, quality: int = 84, max_edge: int | None = None,
                lossless: bool = False) -> tuple[bytes, dict]:
    """只接受已完成抠图等处理的 PNG。返回原件时调用者必须保留 PNG 的原路径与引用。"""
    return _optimize(data, "PNG", quality, max_edge, lossless, to_webp=True)


def encode_checked(image: Image.Image, target: str, *, quality: int, lossless: bool) -> bytes:
    """预处理和同格式压缩共享编码校验。输入须为已通过美术像素上限检查的 RGBA 图。"""
    output = io.BytesIO()
    if target == "WEBP":
        image.save(output, "WEBP", quality=quality, method=4, lossless=lossless, alpha_quality=100,
                   exact=True, icc_profile=image.info.get("icc_profile"))
    elif target == "PNG":
        # 透明和半透明 PNG 保留完整 RGBA。纯不透明图无需额外的 Alpha 通道。
        opaque = image.getchannel("A").getextrema()[0] == 255
        (image.convert("RGB") if opaque else image).save(output, "PNG", optimize=True)
    else:
        raise ValueError("运行图片编码仅支持 WebP 或 PNG")
    result = output.getvalue()
    checked, actual = decode_art_image(result)
    with checked:
        if actual != target or checked.size != image.size:
            raise ValueError("候选格式或尺寸不一致")
        # 无损时逐通道核对，包括全透明像素下的 RGB。有损时仍要保证所有透明度值一致。
        if target == "WEBP" and not lossless:
            changed = ImageChops.difference(image.getchannel("A"), checked.getchannel("A")).getbbox()
        else:
            changed = ImageChops.difference(image, checked).getbbox(alpha_only=False)
        if changed:
            raise ValueError("候选透明度或无损像素不一致")
    return result


def _optimize(data: bytes, source: str | None, quality: int, max_edge: int | None,
              lossless: bool, *, to_webp: bool = False) -> tuple[bytes, dict]:
    """失败或未减小均保留传入字节，输出格式始终对应实际返回内容。"""
    if type(quality) is not int or not 1 <= quality <= 100 or type(lossless) is not bool:
        raise ValueError("图片质量应为 1 至 100 的整数，lossless 应为布尔值")
    if max_edge is not None and (type(max_edge) is not int or not 1 <= max_edge <= MAX_IMAGE_EDGE):
        raise ValueError(f"图片最大边长应为 1 至 {MAX_IMAGE_EDGE} 的整数")

    meta = {"before_bytes": len(data), "after_bytes": len(data), "changed": False, "format": None}

    def keep(reason: str) -> tuple[bytes, dict]:
        return data, {**meta, "reason": reason}

    if not source or not 0 < len(data) <= MAX_IMAGE_BYTES:
        return keep("图片类型或文件大小超出处理范围")
    try:
        # 先按路径限制解码器，避免对伪扩展、动画、已有有损图片重复编码。
        with Image.open(io.BytesIO(data), formats=[source]) as header:
            meta.update(format=source.lower(), input_width=header.width, input_height=header.height,
                        width=header.width, height=header.height)
            if getattr(header, "n_frames", 1) != 1 or (source == "PNG" and "loop" in header.info):
                return keep("保留动画原件")
            # 仅处理简单 VP8L。扩展容器 VP8X 可能含有损帧、动画或颜色和方向信息。
            if source == "JPEG" or (source == "WEBP" and data[12:16] != b"VP8L"):
                return keep("保留已有有损编码或扩展容器")
            # PNG 的 IHDR 第九个数据字节是位深，转为 RGBA 会截断 16 位素材。
            if source == "PNG" and (data[24] > 8 or {"gamma", "chromaticity", "exif"} & header.info.keys()):
                return keep("保留高位深或含颜色、方向信息的原件")

        # 共用美术工具的边长、总像素、容器完整性和完整解码检查。
        image, _ = decode_art_image(data)
        with image:
            if max_edge is not None and max(image.size) > max_edge:
                image.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
            target = "WEBP" if to_webp else source
            result = encode_checked(image, target, quality=quality, lossless=lossless)
            if len(result) >= len(data):
                return keep("候选图片未减小")
            meta.update(format=target.lower(), changed=True, width=image.width, height=image.height,
                        after_bytes=len(result), reason="通过回读校验并减小体积")
            return result, meta
    except (OSError, ValueError, SyntaxError, KeyError, IndexError, OverflowError, struct.error,
            Image.DecompressionBombError):
        return keep("无法安全编解码，保留原件")
