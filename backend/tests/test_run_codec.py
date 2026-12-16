"""固定旧运行的编码、事件分页和提交身份契约。"""

import unittest

from app.services.workflow import run_codec


class RunCodecTests(unittest.TestCase):
    def test_persistent_fields_keep_original_encoding(self):
        record = {"name": "阶段\0记录", "data": {"z": 1, "a": True}, "events": [{"type": "test"}],
                  "usage_summary": {}, "run_store_version": 1, "_latest_text": "摘要"}
        self.assertEqual(list(run_codec.encoded_fields(record)),
                         [("name", r'"阶段\u0000记录"'), ("data", '{"z":1,"a":true}')])

    def test_historical_receipt_does_not_gain_page_diagnostics(self):
        source = {"type": "model_completed", "data": {"content": "完成"}}
        item = run_codec.next_event(source, 8)
        item["data"]["elapsed_seconds"] = 3
        seq, raw, derived = run_codec.event_row(source, item, historical=True)
        self.assertEqual(seq, 9)
        self.assertEqual(raw, '{"type":"model_completed","data":{"content":"完成"},"seq":9}')
        self.assertEqual(derived, '{"elapsed_seconds":3}')
        self.assertEqual(run_codec.page_entry((raw, derived)), item)
        self.assertEqual(run_codec.event_row(source, item, historical=False), (9, run_codec.encode(item), None))
        self.assertEqual(source, {"type": "model_completed", "data": {"content": "完成"}})
        for invalid in (8, 7, True, "9"):
            with self.subTest(seq=invalid), self.assertRaisesRegex(ValueError, "序号"):
                run_codec.next_event({"seq": invalid}, 8)

    def test_submission_digest_can_change_but_not_ownership(self):
        submission = {"scope": "web", "request_id": "request", "sha256": "old"}
        previous = {"id": "run", "project_id": "project", "submission": submission}
        run_codec.check_identity_fields(previous, {"submission": {**submission, "sha256": "new"}})
        for change in ({"id": "other"}, {"project_id": "other"}, {"submission": {**submission, "scope": "mcp"}},
                       {"submission": {**submission, "request_id": "other"}}):
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, "提交身份"):
                run_codec.check_identity_fields(previous, change)
        with self.assertRaisesRegex(ValueError, "提交身份"):
            run_codec.check_identity_fields(previous, {"id": "run", "project_id": "project"}, complete=True)
