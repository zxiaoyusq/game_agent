"""验证独立密钥挂载。所有密钥均为本地临时测试值。"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import config


class ModelCredentialTests(unittest.TestCase):
    def test_file_is_authoritative_during_rotation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "key"
            with patch.dict(os.environ, {"LLM_API_KEY_FILE": str(path), "LLM_API_KEY": "test-retired"}):
                self.assertEqual(config._model_api_key(), "")
                path.write_text("\n")
                self.assertEqual(config._model_api_key(), "")
                path.write_text("test-rotated\n")
                self.assertEqual(config._model_api_key(), "test-rotated")
                self.assertNotIn("test-rotated", os.environ.values())
                for invalid in ("test-first\ntest-second", "LLM_API_KEY=test-wrong", "test-key key"):
                    path.write_text(invalid)
                    with self.assertRaises(RuntimeError) as raised:
                        config._model_api_key()
                    self.assertNotIn("test-", str(raised.exception))

    def test_local_environment_still_works_without_mount(self):
        with patch.dict(os.environ, {"LLM_API_KEY_FILE": "", "LLM_API_KEY": "test-local"}):
            self.assertEqual(config._model_api_key(), "test-local")
