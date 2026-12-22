"""只在临时目录核对可下载的上传脚本。拦截 curl，无需真实凭据和外部网络。"""

import hashlib
import io
import json
import os
import runpy
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

SCRIPT = Path(__file__).resolve().parents[2] / "frontend/public/tools/game-upload/factory_curl.py"
TICKET = "abc-_" * 8 + "abc"


class UploadHelperTests(unittest.TestCase):
    def setUp(self):
        self.main = runpy.run_path(str(SCRIPT))["main"]
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.curl = self.enterContext(patch("subprocess.run"))
        self.curl.return_value.returncode = 0
        self.which = self.enterContext(patch("shutil.which", return_value="curl"))
        self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.file = self.root / "恐龙 #v43[1]&A.zip"
        self.file.write_bytes(b"PK" + b"a" * 1024**2)
        self.digest = hashlib.sha256(self.file.read_bytes()).hexdigest()
        self.expected = {"filename": self.file.name, "size_bytes": self.file.stat().st_size,
                         "sha256": self.digest, "kind": "project", "temporary_upload": True}
        self.grant = {**self.expected, "url": "https://pagent.ahagamecenter.com/mcp/projects/upload",
                      "request_id": "demo:1", "method": "POST", "upload_headers": {"X-MCP-Upload": TICKET},
                      "browser_upload_url": "https://pagent.ahagamecenter.com/tools/game-upload/#" + TICKET}
        self.receipt = {"upload_id": "a" * 32, "filename": self.file.name,
                        "bytes": self.file.stat().st_size, "sha256": self.digest}

    def invoke(self, *args, info=None):
        # Windows 进程管道中带中文的 JSON 可由不同的宿主以 UTF-16 编码。
        data = json.dumps(info, ensure_ascii=False).encode("utf-16")
        stdout = io.StringIO()
        with patch.object(sys, "argv", [str(SCRIPT), *map(str, args)]), redirect_stdout(stdout), \
                patch.object(sys, "stdin", io.TextIOWrapper(io.BytesIO(data))):
            self.main()
        self.assertNotIn(TICKET, stdout.getvalue())
        return json.loads(stdout.getvalue())

    def test_prepare_offline_and_optional_request_id(self):
        self.assertEqual(self.invoke("--prepare", self.file), self.expected)
        self.assertEqual(self.invoke("--prepare", self.file, "--kind", "reference", "--request-id", "job:2"),
                         {**self.expected, "kind": "reference", "request_id": "job:2"})
        with self.assertRaises(ValueError):
            self.invoke("--prepare", self.file, "--request-id", "job\nnew")
        self.which.assert_not_called()
        self.curl.assert_not_called()

    def test_upload_only_uses_stdin_ticket_and_fixed_url(self):
        os.environ["GAME_AGENT_MCP_TOKEN"] = "unused-long-term-token"
        self.curl.return_value.stdout = json.dumps({**self.receipt, "extra": TICKET}).encode() + b"\n200"
        result = self.invoke("--upload", self.file, info={"structuredContent": self.grant})
        self.assertEqual(result, self.receipt)
        self.curl.assert_called_once()
        command, = self.curl.call_args.args
        options = self.curl.call_args.kwargs
        self.assertEqual(command[:4], ["curl", "-q", "--noproxy", "*"])
        self.assertIn("--globoff", command)
        self.assertFalse(set(command).intersection({"-L", "--location", "--insecure", "-k"}))
        self.assertEqual(command[command.index("--request") + 1], "POST")
        self.assertEqual(command[command.index("--upload-file") + 1], str(self.file.resolve()))
        self.assertEqual(command[command.index("--header") + 1], "@-")
        self.assertIn("Content-Type: application/octet-stream", command)
        self.assertNotIn(TICKET, str(command))
        self.assertNotIn(TICKET, str(options["env"]))
        self.assertNotIn("GAME_AGENT_MCP_TOKEN", options["env"])
        self.assertEqual(options["input"], ("X-MCP-Upload: " + TICKET + "\n").encode())
        url = urlsplit(command[-1])
        self.assertEqual(url._replace(query="").geturl(), self.grant["url"])
        self.assertEqual(parse_qs(url.query), {"filename": [self.file.name], "request_id": ["demo:1"]})

    def test_reference_upload_and_existing_receipts_need_no_long_term_token(self):
        reference = {"name": self.file.name, "bytes": self.file.stat().st_size, "sha256": self.digest,
                     "reference_path": f"mcp-inputs/demo/{self.digest}/{self.file.name}"}
        info = {**self.grant, "kind": "reference", "url": "https://pagent.ahagamecenter.com/mcp/references/upload"}
        self.curl.return_value.stdout = json.dumps(reference).encode() + b"\n200"
        self.assertEqual(self.invoke("--upload", self.file, info=info), reference)
        self.assertTrue(self.curl.call_args.args[0][-1].startswith(info["url"] + "?"))
        self.curl.reset_mock()
        self.which.return_value = None
        for kind, receipt in (("reference", reference), ("project", self.receipt)):
            found = {"kind": kind, "matched_upload": {**receipt, "extra": TICKET}}
            self.assertEqual(self.invoke("--upload", self.file, info=found), receipt)
        with self.assertRaises(ValueError):
            self.invoke("--upload", self.file, info={"kind": "reference", "matched_upload": {
                **reference, "reference_path": "../" + self.file.name}})
        self.curl.assert_not_called()

    def test_mismatched_upload_or_injected_headers_never_connect(self):
        for changes in (
            {"kind": "reference"}, {"kind": "unknown"}, {"method": "GET"},
            {"filename": "other.zip"}, {"size_bytes": 1}, {"sha256": "f" * 64},
            {"url": "https://example.com/mcp/projects/upload"}, {"url": self.grant["url"] + "?extra=value"},
            {"request_id": "demo\r\nAuthorization: test"}, {"upload_headers": {}},
            {"upload_headers": {"X-MCP-Upload": TICKET, "Authorization": "test"}},
            {"upload_headers": {"X-MCP-Upload": TICKET[:-1]}},
            {"upload_headers": {"X-MCP-Upload": TICKET + "\r\nInjected: 1"}},
        ):
            with self.subTest(fields=list(changes)), self.assertRaises(ValueError):
                self.invoke("--upload", self.file, info={**self.grant, **changes})
        self.file.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.invoke("--upload", self.file, info=self.grant)
        self.curl.assert_not_called()

    def test_stale_or_incomplete_receipt_must_not_trigger_another_upload(self):
        for changes in ({"upload_id": ""}, {"filename": "other.zip"}, {"bytes": 1}, {"sha256": "f" * 64}):
            with self.subTest(fields=list(changes)), self.assertRaises(ValueError):
                self.invoke("--upload", self.file, info={**self.grant, "matched_upload": {**self.receipt, **changes}})
        self.curl.assert_not_called()
        self.curl.return_value.stdout = json.dumps({**self.receipt, "bytes": 1}).encode() + b"\n200"
        with self.assertRaises(ValueError):
            self.invoke("--upload", self.file, info=self.grant)
        self.curl.assert_called_once()

    def test_tls_or_http_failure_never_retries_or_prints_credentials(self):
        for code, status in ((35, "000"), (0, "302"), (0, "401")):
            self.curl.reset_mock()
            self.curl.return_value.returncode = code
            self.curl.return_value.stdout = (TICKET + "\n" + status).encode()
            with self.subTest(code=code, status=status), self.assertRaises(ValueError) as failure:
                self.invoke("--upload", self.file, info=self.grant)
            self.assertNotIn(TICKET, str(failure.exception))
            if code:
                self.assertIn("browser_upload_url", str(failure.exception))
            self.curl.assert_called_once()
