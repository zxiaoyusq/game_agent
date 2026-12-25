"""只在临时目录中验证合成 H5 的 Three.js 识别和只读清点。"""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from app.services.workflow import three_inventory
from app.services.workflow.three_inventory import inspect_three_project


class ThreeInventoryTests(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.root = self.base / "app"
        self.root.mkdir()

    def write(self, name, text):
        file = self.root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")
        return file

    def test_module_forms_and_physics_clues(self):
        for text in ("import * as T from 'three'", 'import{BoxGeometry}from"three"',
                     "const T=require('three')", "const {a}=await import('three/addons/a.js')"):
            with self.subTest(text=text):
                self.write("src/main.mjs", text + "; const world=new RAPIER.World();")
                result = inspect_three_project(self.root)
                self.assertTrue(result["detected"])
                self.assertEqual(result["scripts"], ["src/main.mjs"])
                self.assertEqual(result["physics"], ["Rapier"])
                self.assertFalse(result["truncated"])

    def test_inline_module_and_remote_hosts_only(self):
        self.write("index.html", """<script src="https://Player:secret@HOST.example:9000/bridge.js?q=secret"></script>
            <script type="module">import * as T from 'three';fetch('https://data.example/asset?key=secret')</script>
            <script src="//host.example/main.js"></script><link rel="stylesheet" href="./style.css">""")
        result = inspect_three_project(self.root)
        self.assertTrue(result["detected"])
        self.assertEqual(result["host_dependencies"], ["data.example", "host.example"])
        self.assertNotIn("secret", json.dumps(result))
        self.assertEqual(result["evidence"][0]["path"], "index.html")

    def test_cdn_script_and_import_map(self):
        for text in ('<script src="https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"></script>',
                     '<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.175.0/build/three.module.js"}}</script>',
                     '<script type="module">import * as T from "https://esm.sh/three@0.174.0"</script>'):
            with self.subTest(text=text):
                self.write("index.html", text)
                result = inspect_three_project(self.root)
                self.assertTrue(result["detected"])
                self.assertEqual(len(result["host_dependencies"]), 1)

    def test_minified_runtime_and_asset_summary(self):
        self.write("lib/xyz.js", 'var e=1;function s(){this.isObject3D=!0;console.warn("THREE.WebGLRenderer: test")}')
        self.write("a.json", '{"bones":["base","cap"],"clips":{"idle":[],"roll":[]}}')
        self.write("model.gltf", '{"animations":[{"name":"run","channels":[1,2,3]}]}')
        self.write("art/texture.webp", "")
        self.write("sfx.ogg", "")
        self.write("misc.json", "not a valid object")
        self.write("font.woff2", "")
        self.write("shader.glsl", "")
        result = inspect_three_project(self.root)
        self.assertTrue(result["detected"])
        self.assertEqual(result["animations"], [
            {"path": "a.json", "bones": 2, "clips": 2, "clip_names": ["idle", "roll"]},
            {"path": "model.gltf", "bones": 0, "clips": 1, "clip_names": ["run"]}])
        self.assertEqual(result["assets"], {"data": ["a.json", "misc.json"], "models": ["model.gltf"],
                                            "images": ["art/texture.webp"], "audio": ["sfx.ogg"],
                                            "fonts": ["font.woff2"], "shaders": ["shader.glsl"]})
        self.assertEqual(result, inspect_three_project(self.root))

    def test_unrelated_names_and_generated_copies_do_not_match(self):
        self.write("three.module.js", "class WebGLRenderer {}")
        self.write("other.js", """let x='PerspectiveCamera'; // import x from 'three'
            /* require("three") */ console.log("import 'three'");""")
        self.write("index.html", '<!-- import "three" --><script src="https://example.org/three.js"></script>')
        for folder in ("node_modules", ".game-agent", ".git", "build", "dist", "workflow", "evidence", "tests"):
            self.write(folder + "/x.js", "import 'three'")
        self.write("credentials.json", '{"clips":["secret"]}')
        result = inspect_three_project(self.root)
        self.assertFalse(result["detected"])
        self.assertFalse(result["assets"])
        self.assertEqual(result["scripts"], ["other.js", "three.module.js"])

    def test_global_constructor_pair_and_dynamic_script(self):
        self.write("app.js", """const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera();
            loader.src='https://example.org/sdk.js?private=123';""")
        result = inspect_three_project(self.root)
        self.assertTrue(result["detected"])
        self.assertEqual(result["host_dependencies"], ["example.org"])

    def test_no_links_or_special_files(self):
        outside = self.base / "outside"
        outside.mkdir()
        file = outside / "test.js"
        file.write_text("import 'three'", encoding="utf-8")
        (self.root / "folder").symlink_to(outside, target_is_directory=True)
        (self.root / "link.js").symlink_to(file)
        (self.root / "other.js").hardlink_to(file)
        os.mkfifo(self.root / "pipe.js")
        result = inspect_three_project(self.root)
        self.assertFalse(result["detected"])
        self.assertEqual(result["scripts"], [])
        alias = self.base / "alias"
        alias.symlink_to(outside, target_is_directory=True)
        self.assertFalse(inspect_three_project(alias)["detected"])

    def test_limits_entries_bytes_and_clip_names(self):
        self.write("a.js", "x" * 100 + ";import 'three'")
        self.write("b.js", "import 'three'")
        with patch.object(three_inventory, "_TOTAL_BYTES", 64):
            result = inspect_three_project(self.root)
            self.assertTrue(result["truncated"])
            self.assertFalse(result["detected"])
        with patch.object(three_inventory, "_MAX_ENTRIES", 1):
            result = inspect_three_project(self.root)
            self.assertTrue(result["truncated"])
            self.assertEqual(result["scripts"], ["a.js"])
        self.write("a.json", json.dumps({"clips": [f"id-{i}" for i in range(100)]}))
        result = inspect_three_project(self.root)
        self.assertTrue(result["truncated"])
        self.assertEqual(result["animations"][0]["clips"], 100)
        self.assertEqual(len(result["animations"][0]["clip_names"]), 32)
