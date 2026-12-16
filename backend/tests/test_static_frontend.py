"""无需启动真实站点即可检查正式入口的默认边界。"""

import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
LAUNCHER = ROOT / "scripts" / "static_frontend.py"


class StaticFrontendTest(unittest.TestCase):
    def render(self, **settings: str) -> str:
        with patch.dict(os.environ, settings, clear=True):
            return runpy.run_path(str(LAUNCHER))["render"]()

    def test_default_is_loopback_only(self):
        config = self.render()
        self.assertIn("listen 127.0.0.1:24681;", config)
        self.assertIn("allow 127.0.0.1/32;", config)
        self.assertIn("deny all;", config)
        self.assertNotIn("listen 0.0.0.0:", config)

    def test_remote_sources_must_be_configured_explicitly(self):
        config = self.render(GAME_GATEWAY_CIDR="192.0.2.4, 198.51.100.0/28", BACKEND_PORT="8004")
        self.assertIn("allow 192.0.2.4/32;", config)
        self.assertIn("allow 198.51.100.0/28;", config)
        self.assertIn("deny all;", config)
        self.assertIn("proxy_pass http://127.0.0.1:8004;", config)

    def test_unsafe_values_cannot_become_nginx_directives(self):
        for name, value in [
            ("GAME_GATEWAY_CIDR", "0.0.0.0/0"),
            ("GAME_GATEWAY_CIDR", "192.0.2.1,"),
            ("FRONTEND_DOMAIN", "example.org; allow all"),
            ("FRONTEND_PORT", "80"),
            ("BACKEND_PORT", "65536"),
        ]:
            with self.subTest(name=name, value=value), self.assertRaises(ValueError):
                self.render(**{name: value})

    def test_no_admin_launch(self):
        with patch("os.geteuid", return_value=0, create=True), self.assertRaisesRegex(SystemExit, "普通用户"):
            runpy.run_path(str(LAUNCHER))["main"]()


if __name__ == "__main__":
    unittest.main()
