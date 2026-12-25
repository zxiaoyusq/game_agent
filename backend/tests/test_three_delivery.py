"""只用测试纹理和立方体核对 Three.js 运行目录、操作后绘制和下载回执。"""

import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from zipfile import ZipFile

from app.services.workflow import import_tools, project_imports, remote, three_recovery, three_runtime, validation
from app.services.workflow.verification_policy import attempt_validations
from tests.test_project_imports import archive_bytes, chunks


class ThreeDeliveryTests(unittest.IsolatedAsyncioTestCase):
    def test_private_mcp_preview_uses_real_verification(self):
        for key in ("unity_recovery", "three_recovery", "ordinary"):
            with self.subTest(key=key):
                run = dict(id="run", project_id="demo", execution_mode="workflow", stage="test", pipeline_id="pipeline",
                           verification="basic", package_policy="h5-v1", source_import={"origin": {key: {"brand": {}}}},
                           artifacts=[{"id": "a", "name": "game-h5.zip", "path": "releases/game-h5.zip"}])
                delivery = remote._standalone_delivery(run, "https://demo.invalid/mcp")
                if key == "ordinary":
                    self.assertEqual(delivery["verification"], "build_only")
                    self.assertNotIn("play_url", delivery)
                else:
                    self.assertEqual(delivery["verification"], "import:check")
                    self.assertEqual(delivery["play_url"], "https://demo.invalid/api/workflow/projects/demo/preview/index.html")

    @unittest.skipUnless(os.getenv("H5_BASE_BROWSER_TEST") == "1", "需要离线运行库及隔离浏览器")
    async def test_post_input_webgl_and_delivery(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        game = root / "games" / ("d" * 32)
        game.mkdir(parents=True)
        files = {"index.html": "<title>Old</title>", "lib.js": "import {Scene} from 'three'"}
        item = await project_imports.upload_project(root, "mcp:alice", "demo.zip", "demo", chunks(archive_bytes(files)))
        brand = {"reskin": True, "name": True, "logo": True}
        frozen = {"brand": brand, "assets": [], "package_sha256": item["sha256"]}
        settings = project_imports.materialize(root, "mcp:alice", {"upload_id": item["upload_id"]}, game, game.name,
                                               origin={"three_recovery": frozen})
        run = dict(id="check", project_id=game.name, stage="test", attempt=1, events=[], link_brand=brand,
                   execution_mode="workflow", source_import=settings, package_policy="h5-v1", run_only=True,
                   verification="basic", auto_publish=False, pipeline_id="p1", link_pipeline=True, three_recovery=frozen)
        three_recovery.prepare_code(game, run)
        modules = Path(os.getenv("H5_BASE_PLAYWRIGHT_MODULES", "/opt/game-agent-tools/browser/node_modules"))
        for name in ("playwright", "playwright-core"):
            shutil.copytree(modules / name, game / ".game-agent/browser/node_modules" / name)
        for name, color in (("logo", "orange"), ("before", "red"), ("after", "blue")):
            (game / (name + ".svg")).write_text(
                '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">'
                f'<rect width="4" height="4" fill="{color}"/></svg>')
        (game / "index.html").write_text("""
        <title>New</title><img src="logo.svg" style="position:absolute;z-index:1;width:120px;height:60px">
        <script type="module">
          import * as T from './vendor/three-r180/three.module.min.js'
          const renderer = new T.WebGLRenderer({preserveDrawingBuffer:true})
          renderer.setSize(innerWidth-20,innerHeight-20)
          document.body.append(renderer.domElement)
          const camera = new T.PerspectiveCamera(50, innerWidth / innerHeight, .1, 100)
          camera.position.z = 3
          const scene = new T.Scene(), loader = new T.TextureLoader()
          const before = await loader.loadAsync('before.svg'), after = await loader.loadAsync('after.svg')
          const box = new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({map:before}))
          scene.add(box)
          renderer.render(scene,camera)
          window.onpointerdown = () => {
            box.rotation.y += .4
            box.material.map = after
            renderer.render(scene,camera)
          }
        </script>""")
        (game / "workflow").mkdir()
        manifest = {"assets": [{"path": name, "role": "gameplay", "sha256": hashlib.sha256((game / name).read_bytes()).hexdigest()}
                               for name in ("before.svg", "after.svg")]}
        (game / "workflow/art-manifest.json").write_text(json.dumps(manifest))
        (game / "tests").mkdir()
        (game / "tests/smoke.mjs").write_text("""export default async ({step}) => {
            await step({action:'observe',wait_ms:70})
            await step({action:'tap',wait_ms:100})
            await step({action:'tap',wait_ms:100})
        }""")

        def emit(kind, message, data):
            run["events"].append({"type": kind, "message": message, "data": data})

        tools = import_tools.create_import_tools(root, game, run, emit)
        try:
            await import_tools.complete_import_validations(tools, run, game)
        except ValueError as error:
            self.fail((str(error), [e["data"].get("output", "")[-350:] for e in run["events"]]))
        check = attempt_validations(run)["import:check"]
        for name in ("desktop", "mobile"):
            view = check["brand_views"][name]
            self.assertEqual(view["skin"], ["after.svg"])
            self.assertEqual(view["logo"], ["logo.svg"])
            self.assertEqual(view["player_inputs"], 2)
        validation.verify_validation_evidence(run, game)
        changed = import_tools.verify_import_result(root, game, run)
        import_tools.write_import_archive(game, changed, store=root, settings=settings)
        import_tools.write_runtime_archive(game, run)
        for name in ("game-h5.zip", "modified-project.zip"):
            with ZipFile(game / "releases" / name) as archive:
                self.assertNotIn("lib.js", archive.namelist())
                self.assertIn(three_runtime.VENDOR + "/LICENSE.txt", archive.namelist())
                self.assertIn(b"<title>New</title>", archive.read("index.html"))
