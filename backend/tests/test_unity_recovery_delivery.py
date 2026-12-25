"""从开发者上传到浏览器证据和下载件。合成接口和纯色纹理仅验证工厂，不代表真实游戏。"""

import hashlib
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from app.services.workflow import import_tools, package_report, project_imports, runnable, unity_recovery, validation
from app.services.workflow.verification_policy import attempt_validations
from tests.test_project_imports import archive_bytes, chunks


def fixture_files():
    """保留固定的模拟加载器及三个不含业务逻辑的文件，以便跨阶段核对字节。"""
    return {
        "index.html": b"<title>Old</title><canvas></canvas>",
        "Build/demo.loader.js": b"window.createUnityInstance=async canvas=>({Module:{canvas},SendMessage(){}})",
        "Build/demo.framework.js": b"window.loaded=true",
        "Build/demo.wasm": b"\0asm\1\0\0\0",
        "Build/demo.data": b"sample",
    }


def install_fixture(game):
    """在测试目录中接入本地浏览器依赖和验收夹具。"""
    modules = Path(os.getenv("H5_BASE_PLAYWRIGHT_MODULES", "/opt/game-agent-tools/browser/node_modules"))
    for name in ("playwright", "playwright-core"):
        shutil.copytree(modules / name, game / ".game-agent/browser/node_modules" / name)
    # 和浏览器测试复用同一段测试纹理代码，先绘制启动纹理，输入后仅主画布采样 play。
    fixture = (Path(__file__).parent / "fixtures/unity-texture.js").read_text()
    (game / "index.html").write_text("""
        <title>New</title>
        <canvas style="position:fixed;inset:0;width:100%;height:100%"></canvas>
        <img src="logo.svg" width="80" height="50" style="position:fixed;top:0;right:0">
        <script src="Build/demo.loader.js"></script><script src="Build/demo.framework.js"></script>
        <script type="module">
        await Promise.all(["Build/demo.wasm", "Build/demo.data"].map(url=>fetch(url).then(r=>r.arrayBuffer())))
        const canvas=document.querySelector("canvas")
        const gl=canvas.getContext("webgl2",{preserveDrawingBuffer:true})
        window.unityInstance=await createUnityInstance(canvas)
        """ + fixture + """canvas.addEventListener('pointerdown',()=>draw('play'))</script>""")
    for name, color in zip(("start", "play", "logo", "other", "hidden"), ("red", "blue", "gold", "teal", "green")):
        (game / (name + ".svg")).write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">'
            f'<rect width="4" height="4" fill="{color}"/></svg>')
    asset = dict(path="play.svg", role="gameplay", usage="测试", source="测试",
                 sha256=hashlib.sha256((game / "play.svg").read_bytes()).hexdigest())
    (game / "workflow").mkdir(exist_ok=True)
    (game / "workflow/art-manifest.json").write_text(json.dumps({"assets": [asset]}))
    (game / "tests").mkdir(exist_ok=True)
    (game / "tests/smoke.mjs").write_text("""export default async ({step}) => {
        await step({action:'observe',wait_ms:100})
        await step({action:'tap',wait_ms:180})
    }""")


class UnityDeliveryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.game = self.root / "games" / ("d" * 32)
        self.game.mkdir(parents=True)
        self.files = fixture_files()
        owner = "mcp:alice"
        item = await project_imports.upload_project(self.root, owner, "demo.zip", "demo", chunks(archive_bytes(self.files)))
        selection, origin = unity_recovery.prepare(self.root, owner, "https://poki.com/zh/g/demo",
                                                    "换皮，改名字和 Logo", item["upload_id"], None)
        self.settings = project_imports.materialize(self.root, owner, selection, self.game, self.game.name, origin=origin)
        self.base = dict(id="check", project_id=self.game.name, stage="prototype", attempt=1, events=[],
                         execution_mode="workflow", source_import=self.settings, package_policy="h5-v1",
                         auto_publish=False, pipeline_id="p1", link_pipeline=True, unity_recovery=origin["unity_recovery"])

    def tools(self, run):
        def emit(kind, message, data):
            run["events"].append({"type": kind, "message": message, "data": data})

        return {t.name: t for t in import_tools.create_import_tools(self.root, self.game, run, emit)}

    def test_owner_download_and_baseline(self):
        view = {"source_import": self.settings}
        hidden = project_imports.with_recovery_downloads(view, authorized=False)
        self.assertNotIn("upload_id", hidden["source_import"])
        submitted = project_imports.with_recovery_downloads(view, authorized=True)
        self.assertEqual(submitted["runtime_package"]["sha256"], self.settings["sha256"])
        self.assertNotIn("editable_package", submitted)
        run = self.base.copy()
        check = self.tools(run)["inspect_unity_recovery"]
        self.assertNotIn("inspect_unity_recovery", self.tools({**run, "unity_recovery": None}))
        with self.assertRaisesRegex(ValueError, "inspect_unity_recovery"):
            import_tools.verify_import_result(self.root, self.game, run)
        self.assertEqual(json.loads(check.invoke({}))["editable_candidates"], ["index.html"])
        (self.game / "Build/demo.wasm").write_bytes(b"different")
        with self.assertRaisesRegex(ValueError, "原始 Unity"):
            check.invoke({})
        with self.assertRaisesRegex(ValueError, "原样保留"):
            import_tools.verify_import_result(self.root, self.game, run)

    @unittest.skipUnless(os.getenv("H5_BASE_BROWSER_TEST") == "1", "需要隔离 Chromium 运行环境")
    async def test_offline_browser_and_both_archives(self):
        install_fixture(self.game)
        run = {**self.base, "stage": "test", "run_only": True, "verification": "basic",
               "link_brand": self.base["unity_recovery"]["brand"]}
        tools = self.tools(run)
        self.assertNotIn("inspect_unity_recovery", tools)
        try:
            await import_tools.complete_import_validations(list(tools.values()), run, self.game)
        except ValueError as error:
            self.fail((str(error), [e["data"].get("output") for e in run["events"]]))
        checks = attempt_validations(run)
        self.assertEqual(set(checks), {"import:build", "import:check"})
        check = checks["import:check"]
        self.assertEqual(set(check["brand_views"]), {"desktop", "mobile"})
        for view in check["brand_views"].values():
            self.assertEqual(view["skin"], ["play.svg"])
            self.assertEqual(view["logo"], ["logo.svg"])
        validation.verify_validation_evidence(run, self.game)
        changed = import_tools.verify_import_result(self.root, self.game, run)
        import_tools.write_import_archive(self.game, changed, store=self.root, settings=self.settings)
        delivery = import_tools.write_runtime_archive(self.game, run)
        report = package_report.write_package_report(self.game, run, delivery, store=project_imports.storage(self.root).parent)
        self.assertEqual(report["verification"], "import:check")
        runnable.save_handoff(run, self.game, {})
        self.assertIn("断网试玩", (self.game / "workflow/test.md").read_text())
        for name in ("game-h5.zip", "modified-project.zip"):
            with ZipFile(self.game / "releases" / name) as package:
                self.assertIn(b"<title>New</title>", package.read("index.html"))
                for path in ("logo.svg", "play.svg", *run["unity_recovery"]["components"].values()):
                    self.assertEqual(package.read(path), (self.game / path).read_bytes())
        (self.game / next(path for path in check["evidence_files"] if path.endswith(".png"))).unlink()
        with self.assertRaisesRegex(ValueError, "实操"):
            import_tools.verify_import_result(self.root, self.game, run)
