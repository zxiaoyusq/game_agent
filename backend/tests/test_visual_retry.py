"""检查点二次传输的判定、持久边界和静态美术副本回归。"""

import io
import random
import unittest
from unittest.mock import patch

from PIL import Image

from app.services.workflow import art_processing
from app.services.workflow.visual_retry import full_resolution_webp, has_repeated_visual_recovery, visual_retry_step


def event(kind, **data):
    return {"type": kind, "data": data}


def compacted_call(**error):
    # 复现已发布的第一版事件形态：精简事件没有 call_id，开始事件才带真实图步与发送字节。
    return [
        event("visual_context_compacted", before_bytes=21_321_032, after_bytes=3_070_288),
        event("model_started", graph_step=119, call_id="call-119", inline_image_base64_bytes=3_070_288),
        event("model_error", **{"call_id": "call-119", "graph_step": 119,
                                "error_type": "APIConnectionError", **error}),
    ]


class VisualRetryStepTests(unittest.TestCase):
    def test_same_failed_call_at_fresh_resume_only(self):
        resume = [event("resumed", attempt=5), event("phase_started", phase="preparing"), event("runtime_checked")]
        failure = event("failed", error_type="APIConnectionError")
        valid = [event("resumed", attempt=4), *compacted_call(), failure, event("artifact_collection_failed"), *resume]
        self.assertEqual(visual_retry_step(valid), 119)
        self.assertEqual(visual_retry_step([*valid, event("graph_segment_started", segment=1),
                                            event("graph_budget_warning")]), 119)
        self.assertIsNone(visual_retry_step([*valid, event("graph_segment_started", segment=2)]))
        self.assertIsNone(visual_retry_step(compacted_call()))  # 运行中不能触发恢复。
        self.assertIsNone(visual_retry_step([*valid, event("model_started", graph_step=120, call_id="new")]))
        self.assertIsNone(visual_retry_step([*valid, event("phase_started", phase="archiving")]))
        self.assertIsNone(visual_retry_step([*valid, event("interrupted"), *resume]))
        self.assertIsNone(visual_retry_step([*compacted_call(), event("failed", error_type="ValueError"), *resume]))

    def test_transport_evidence_only(self):
        cases = [
            ({"error_type": "APITimeoutError"}, 119),
            ({"error_type": "OpenAITimeoutError"}, 119),
            ({"error_type": "AnthropicConnectionError"}, 119),
            ({"error_type": "StreamChunkTimeoutError"}, 119),
            ({"error_type": "OpenAIAuthenticationError", "error_cause_types": ["httpx.ReadTimeout"]}, None),
            ({"error_type": "AnthropicPermissionDeniedError", "error_cause_types": ["httpx.ReadTimeout"]}, None),
            ({"error_type": "OpenAIRateLimitError", "error_cause_types": ["httpx.ReadTimeout"]}, None),
            ({"error_type": "APIError", "error_cause_types": ["httpx.WriteTimeout"]}, 119),
            ({"error_type": "APIStatusError", "http_status": 408}, 119),
            ({"error_type": "InternalServerError", "http_status": 504}, 119),
            ({"error_type": "BadRequestError", "error": "timeout"}, None),
            ({"error_type": "APIConnectionError", "error_cause_types": ["ssl.SSLCertVerificationError"]}, None),
            ({"error_type": "AuthenticationError", "error_cause_types": ["httpx.ReadTimeout"]}, None),
        ]
        for status in (400, 401, 403, 413, 429, 500, 502):
            cases.append(({"http_status": status}, None))
        for details, expected in cases:
            with self.subTest(details=details):
                self.assertEqual(visual_retry_step([*compacted_call(**details), event("resumed")]), expected)

    def test_unrelated_interrupted_or_completed_calls_do_not_match(self):
        compact, start, error = compacted_call()
        cases = [
            [start, error], [compact, error], [compact, event("resumed"), start, error],
            [compact, start, event("model_completed", call_id="call-119"), error],
            [compact, start, error, event("tool_error")], [compact, start, error, event("human_input_answered")],
            [*compacted_call(call_id="other")], [*compacted_call(graph_step=120)],
            [event("visual_context_compacted", before_bytes=100, after_bytes=50), start, error],
            [event("visual_context_compacted", graph_step=120, **compact["data"]), start, error],
            [event("visual_context_compacted", call_id="other", **compact["data"]), start, error],
            [event("visual_context_compacted", before_bytes=3_070_288, after_bytes=3_070_288), start, error],
            [event("model_completed", graph_step=119, call_id="success"), compact, start, error],
        ]
        for events in cases:
            with self.subTest(events=events):
                self.assertIsNone(visual_retry_step([*events, event("resumed")]))

    def test_second_chance_belongs_to_one_checkpoint(self):
        compact, start, error = compacted_call()
        marker = event("visual_context_compacted", retry_graph_step=119, **compact["data"])
        self.assertIsNone(visual_retry_step([marker, start, error, event("resumed")]))
        # 同图步的更早一轮已经用过副本，随后的普通恢复也不能重新获得这一机会。
        self.assertIsNone(visual_retry_step([marker, start, error, event("resumed"),
                                             compact, start, error, event("resumed")]))
        earlier = event("visual_context_compacted", retry_graph_step=115, **compact["data"])
        self.assertEqual(visual_retry_step([earlier, event("model_completed", graph_step=115),
                                            compact, start, error, event("resumed")]), 119)


def recovered_call(step, model="model-a"):
    """一轮真正失败和同模型下一轮真正成功，供测试选择性修改关键证据。"""
    identity = {"provider": "api-key", "model": model, "graph_step": step}
    failed = {"call_id": f"failed-{step}", **identity}
    retry = {"call_id": f"recovered-{step}", **identity}
    return [
        event("visual_context_compacted", before_bytes=2400, after_bytes=1200),
        event("model_started", inline_image_base64_bytes=1200, **failed),
        event("model_error", error_type="APITimeoutError", **failed),
        event("failed", error_type="APITimeoutError"),
        event("resumed", model_provider="api-key", model_id=model),
        event("phase_started", phase="preparing"), event("runtime_checked"),
        event("visual_context_compacted", retry_graph_step=step, full_resolution_preview_images=1,
              before_bytes=2400, after_bytes=400),
        event("model_started", inline_image_base64_bytes=400, **retry),
        event("model_completed", **retry),
    ]


class RepeatedVisualRecoveryTests(unittest.TestCase):
    def test_two_distinct_steps_with_same_model_required(self):
        first, second = recovered_call(140), recovered_call(185)
        events = [*first, event("graph_update"), *second]
        self.assertTrue(has_repeated_visual_recovery(events, "model-a"))
        self.assertFalse(has_repeated_visual_recovery(events, "model-b"))
        self.assertFalse(has_repeated_visual_recovery(events[:-1], "model-a"))
        self.assertFalse(has_repeated_visual_recovery([*first, *first], "model-a"))
        self.assertFalse(has_repeated_visual_recovery([*first, *recovered_call(185, "model-b")], "model-a"))
        self.assertFalse(has_repeated_visual_recovery([], "model-a"))

    def test_missing_interrupted_or_error_only_evidence_is_ineligible(self):
        first = recovered_call(140)
        # 缺少第一轮的失败、没有恢复边界、或第二轮还有一个未完成的模型调用，都要保守回退。
        second = recovered_call(185)
        for removed in (0, 1, 2, 4, 7, 8, 9):
            with self.subTest(removed=removed):
                truncated = [e for i, e in enumerate(second) if i != removed]
                self.assertFalse(has_repeated_visual_recovery([*first, *truncated], "model-a"))
        incomplete = [*first, second[0], {}, *second[2:]]
        self.assertFalse(has_repeated_visual_recovery(incomplete, "model-a"))
        for interrupted in (event("resumed"), event("tool_error"), event("human_input_answered")):
            events = [*first, *second[:7], interrupted, *second[7:]]
            with self.subTest(interrupted=interrupted["type"]):
                self.assertFalse(has_repeated_visual_recovery(events, "model-a"))
        for missing in ("graph_step", "call_id", "provider", "model"):
            second = recovered_call(185)
            del second[-1]["data"][missing]
            with self.subTest(missing=missing):
                self.assertFalse(has_repeated_visual_recovery([*first, *second], "model-a"))

    def test_identity_bytes_and_authentication_are_checked_at_both_ends(self):
        changes = [
            (1, {"model": "model-b"}), (2, {"provider": "codex-login"}), (2, {"http_status": 401}),
            (2, {"error_type": "AuthenticationError", "error_cause_types": ["httpx.ReadTimeout"]}),
            (4, {"model_id": "model-b"}), (4, {"model_provider": "codex-login"}),
            (7, {"full_resolution_preview_images": 0}), (7, {"retry_graph_step": 186}),
            (7, {"after_bytes": 401}), (8, {"model": "model-b"}), (8, {"graph_step": 186}),
            (8, {"call_id": "failed-185"}), (9, {"provider": "codex-login"}), (9, {"call_id": "other"}),
        ]
        for index, fields in changes:
            second = recovered_call(185)
            second[index]["data"].update(fields)
            with self.subTest(index=index, fields=fields):
                self.assertFalse(has_repeated_visual_recovery([*recovered_call(140), *second], "model-a"))
        second = recovered_call(185)
        second[-1]["type"] = "model_error"
        self.assertFalse(has_repeated_visual_recovery([*recovered_call(140), *second], "model-a"))


def encoded(image, format_name, **options):
    with io.BytesIO() as buffer:
        image.save(buffer, format_name, **options)
        return buffer.getvalue()


class FullResolutionWebpTests(unittest.TestCase):
    def test_model_copy_preserves_pixel_dimensions_and_alpha(self):
        size = (355, 181)
        pixels = random.Random(81).randbytes(size[0] * size[1] * 4)
        with Image.frombytes("RGBA", size, pixels) as source:
            raw = encoded(source, "PNG")
            alpha = source.getchannel("A").tobytes()
        result = full_resolution_webp(raw)
        self.assertIsNotNone(result)
        self.assertLessEqual(len(result) * 4, len(raw) * 3)
        with Image.open(io.BytesIO(result)) as image:
            self.assertEqual((image.format, image.size), ("WEBP", size))
            self.assertEqual(image.getchannel("A").tobytes(), alpha)
        with Image.open(io.BytesIO(raw)) as image:
            self.assertEqual((image.format, image.tobytes()), ("PNG", pixels))

    def test_invalid_animated_oversized_or_compressed_sources_keep_original(self):
        with Image.new("RGB", (10, 8), "red") as first, Image.new("RGB", (10, 8), "blue") as second:
            small = encoded(first, "PNG")
            animated = encoded(first, "PNG", save_all=True, append_images=[second], duration=1)
            other_format = encoded(first, "BMP")
        for raw in (b"broken", small[:-15], animated, other_format, small):
            with self.subTest(size=len(raw)):
                self.assertIsNone(full_resolution_webp(raw))
        for limit in ("MAX_IMAGE_PIXELS", "MAX_IMAGE_EDGE", "MAX_IMAGE_BYTES"):
            with self.subTest(limit=limit), patch.object(art_processing, limit, 3):
                self.assertIsNone(full_resolution_webp(small))

    def test_nonstandard_exif_orientation_does_not_change_view(self):
        pixels = random.Random(73).randbytes(280 * 118 * 3)
        with Image.frombytes("RGB", (280, 118), pixels) as source:
            exif = Image.Exif()
            exif[274] = 6
            raw = encoded(source, "PNG", exif=exif)
        self.assertIsNone(full_resolution_webp(raw))
