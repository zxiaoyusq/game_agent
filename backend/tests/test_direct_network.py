"""验证项目启动器和实际拨号目标，不访问外网。"""

import hashlib
import json
import os
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from app.direct_network import DIRECT_ENV, configure_direct_network

ROOT = Path(__file__).resolve().parents[2]
PROXIED = {"HTTP_PROXY": "http://127.0.0.1:1", "hTTps_PrOXy": "http://127.0.0.1:2",
           "all_proxy": "socks5://127.0.0.1:3", "OPENAI_PROXY": "http://127.0.0.1:4",
           "npm_config_https_proxy": "http://127.0.0.1:5", "no_proxy": "localhost", "HIMODELS_DIRECT": "0"}


class DirectNetworkTests(unittest.TestCase):
    def test_all_destinations_dial_direct_even_with_old_opt_out(self):
        with patch.dict(os.environ, {**PROXIED, "LLM_API_KEY": "test", "REQUESTS_CA_BUNDLE": "/test/ca"}, clear=True):
            configure_direct_network()
            configure_direct_network()
            self.assertEqual(dict(os.environ), {**DIRECT_ENV, "LLM_API_KEY": "test",
                                                  "REQUESTS_CA_BUNDLE": "/test/ca", "HIMODELS_DIRECT": "0"})
            with httpx.Client() as client, patch("socket.create_connection", side_effect=OSError("测试拦截拨号")) as dial:
                for url, target in (("https://api.himodels.ai/v1", ("api.himodels.ai", 443)),
                                    ("https://other.invalid/", ("other.invalid", 443)),
                                    ("http://office.invalid:8080/", ("office.invalid", 8080))):
                    with self.subTest(url=url):
                        with self.assertRaises(httpx.ConnectError):
                            client.get(url)
                        self.assertEqual(dial.call_args.args[0], target)

    def test_launchers_clean_child_without_changing_parent(self):
        python_echo = "import os,json; print(json.dumps(dict(os.environ)))"
        commands = [[sys.executable, str(ROOT / "backend/app/direct_network.py"), sys.executable, "-c", python_echo]]
        if shutil.which("node"):
            commands.append(["node", str(ROOT / "scripts/direct-node.mjs"), "-e", "console.log(JSON.stringify(process.env))"])
        # 只构造测试环境，不将真实凭据传给打印环境的子进程。
        with patch.dict(os.environ, {"PATH": os.environ["PATH"], **PROXIED}, clear=True):
            for cmd in commands:
                with self.subTest(launcher=cmd[1]):
                    child = json.loads(subprocess.check_output(cmd, text=True))
                    for key, value in DIRECT_ENV.items():
                        self.assertEqual(child[key], value)
                    for key in ("HTTP_PROXY", "hTTps_PrOXy", "all_proxy", "OPENAI_PROXY"):
                        self.assertNotIn(key, child)
                    self.assertEqual(os.environ["HTTP_PROXY"], PROXIED["HTTP_PROXY"])

    def test_downloadable_curl_tool_probes_and_uploads_direct(self):
        tool = runpy.run_path(str(ROOT / "frontend/public/tools/game-upload/factory_curl.py"))
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"GAME_AGENT_MCP_TOKEN": "test-token"}), \
             patch("subprocess.run") as call, patch("builtins.print"):
            source = Path(tmp) / "game.zip"
            source.write_bytes(b"zip-test")
            call.return_value.returncode = 0
            call.return_value.stdout = b'{"error":"Bearer"}\n401 000 0.1 127.0.0.1'
            self.assertTrue(tool["probe"]("curl"))
            receipt = {"sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "upload_id": "test"}
            call.return_value.stdout = json.dumps(receipt).encode() + b"\n200"
            tool["upload"]("curl", source, "direct-test")
            for args, _ in call.call_args_list:
                self.assertEqual(args[0][:4], ["curl", "-q", "--noproxy", "*"])
                self.assertNotIn("test-token", " ".join(args[0]))
