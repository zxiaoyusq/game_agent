"""在临时目录核对 H5 模板来源、接入门禁与可选的双引擎真实浏览器简测。"""

import asyncio
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from app.services.workflow import h5_base, import_runtime, import_tools, recovery_reports, recovery_scope
from app.services.workflow.validation import verify_code_handoff, verify_validation_evidence
from app.services.workflow.workspace import source_snapshot

SCRIPTS = h5_base.ROOT / "scripts/game-import/h5-base"
LUA = h5_base.ROOT / "backend/data/workflow/defold-tools/vendor/fengari-web.js"


class H5BaseTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.workspace = Path(temporary.name)

    def test_choose_renderer(self):
        self.assertEqual(h5_base.select_base({}, {"idea": "棋盘配对", "scope": "动画和教学"}), "canvas")
        self.assertEqual(h5_base.select_base({}, "模拟经营，多场景切换"), "cocos")
        self.assertEqual(h5_base.select_base({}, "不要 Cocos，使用 Canvas 多场景"), "canvas")
        self.assertEqual(h5_base.select_base({}, "无需复杂动画，只换棋盘"), "canvas")
        self.assertEqual(h5_base.select_base({"engine_profile": {"source_engine": "cocos"}}), "cocos")
        self.assertEqual(h5_base.select_base({"target_engine": "native-web"}, "用 Cocos"), "canvas")
        self.assertEqual(h5_base.select_base({"target_engine": "cocos"}), "cocos")
        with self.assertRaisesRegex(ValueError, "Canvas"):
            h5_base.select_base({"target_engine": "unity"})

    def test_install_does_not_replace_game_or_reinstall(self):
        workspace = self.workspace
        (workspace / "index.html").write_text("占位")
        (workspace / "vendor").mkdir()
        (workspace / "vendor/original.js").write_text("原件")
        receipt = h5_base.install_base(workspace, "canvas")
        self.assertEqual((workspace / "index.html").read_text(), "占位")
        self.assertEqual((workspace / "vendor/original.js").read_text(), "原件")
        self.assertFalse((workspace / "vendor/cocos").exists())
        self.assertFalse((workspace / "src/engine/cocos.mjs").exists())
        data = (workspace / receipt["manifest"]).read_bytes()
        self.assertEqual(hashlib.sha256(data).hexdigest(), receipt["sha256"])
        for path, digest in json.loads(data)["files"].items():
            self.assertEqual(hashlib.sha256((workspace / path).read_bytes()).hexdigest(), digest)
        self.assertEqual(h5_base.template_hashes(workspace, receipt),
                         {**json.loads(data)["files"], receipt["manifest"]: receipt["sha256"]})
        with self.assertRaisesRegex(ValueError, "根入口"):
            h5_base.verify_entry(workspace, receipt)
        (workspace / "index.html").write_text('<!-- <script type="module" src="./src/entry.mjs"></script> -->')
        with self.assertRaisesRegex(ValueError, "根入口"):
            h5_base.verify_entry(workspace, receipt)
        shutil.copyfile(workspace / "tests/entry.html", workspace / "index.html")
        with self.assertRaisesRegex(ValueError, "实际玩法"):
            h5_base.verify_entry(workspace, receipt)
        game = workspace / receipt["entry"]
        game.write_text(game.read_text().split("\n", 1)[1])
        with self.assertRaisesRegex(ValueError, "实际玩法"):
            h5_base.verify_entry(workspace, receipt)
        (workspace / receipt["entry"]).write_text("")
        with self.assertRaisesRegex(ValueError, "实际玩法"):
            h5_base.verify_entry(workspace, receipt)
        shutil.copyfile(SCRIPTS / "drag.mjs", workspace / receipt["entry"])
        self.assertEqual(h5_base.install_base(workspace, "canvas"), receipt)
        with self.assertRaisesRegex(ValueError, "双端简测"):
            h5_base.verify_entry(workspace, receipt)
        shutil.copyfile(workspace / "tests/smoke.example.mjs", workspace / "tests/smoke.mjs")
        with self.assertRaisesRegex(ValueError, "双端简测示例"):
            h5_base.verify_entry(workspace, receipt)
        (workspace / "tests/smoke.mjs").write_text(
            "export default async function smoke({page,step}) {"
            "await step({action:'observe'}); await page.locator('button').click() }")
        with self.assertRaisesRegex(ValueError, "只记录了 observe"):
            h5_base.verify_entry(workspace, receipt)
        shutil.copyfile(SCRIPTS / "drag-smoke.mjs", workspace / "tests/smoke.mjs")
        h5_base.verify_entry(workspace, receipt)
        (workspace / receipt["manifest"]).write_text("{}")
        with self.assertRaisesRegex(ValueError, "清单"):
            h5_base.verify_entry(workspace, receipt)
        (workspace / receipt["manifest"]).unlink()
        with self.assertRaisesRegex(ValueError, "完整写入"):
            h5_base.template_hashes(workspace, receipt)

    def test_reject_collision_symlink_and_untrusted_runtime(self):
        workspace = self.workspace
        (workspace / "src").symlink_to(workspace)
        with self.assertRaisesRegex(ValueError, "符号链接"):
            h5_base.install_base(workspace, "canvas")
        (workspace / "src").unlink()
        (workspace / "tests").mkdir()
        (workspace / "tests/entry.html").write_text("原文件")
        with self.assertRaisesRegex(ValueError, "同名文件"):
            h5_base.install_base(workspace, "canvas")
        self.assertFalse((workspace / "src").exists())
        for name in h5_base.COCOS:
            path = workspace / name
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(b"bad")
        with patch.dict(os.environ, H5_COCOS_WEB_DIR=str(workspace)):
            with self.assertRaisesRegex(ValueError, "校验失败"):
                h5_base.install_base(workspace, "cocos")
        self.assertFalse((workspace / "vendor").exists())

    def test_initial_template_does_not_count_as_code_change(self):
        workspace = self.workspace
        (workspace / "index.html").write_text("原占位")
        record = {"files": {}, "source_import": {"output_dir": ""}}
        with patch.object(import_runtime, "import_record", return_value=record):
            before = source_snapshot(workspace)
            base = h5_base.install_base(workspace, "canvas")
            run = {"stage": "code", "initial_game_files": before, "h5_base": base}
            self.assertEqual(recovery_scope.scope_for(workspace, run, {})["paths"], [])
            (workspace / base["entry"]).write_text("本轮实现")
            self.assertEqual(recovery_scope.scope_for(workspace, run, {})["paths"], [base["entry"]])
            # 返修应和本轮开始时的交付版本对比，不再套用原始模板的散列。
            run.update(revision_brief="修订测试", initial_game_files=source_snapshot(workspace))
            self.assertEqual(recovery_scope.scope_for(workspace, run, {})["paths"], [])
            (workspace / "src/input/pointer.mjs").write_text("修改输入")
            scope = recovery_scope.scope_for(workspace, run, {})
            self.assertEqual(scope["paths"], ["src/input/pointer.mjs"])
            self.assertTrue(scope["risk"])

    @unittest.skipUnless(shutil.which("node"), "本机未安装 Node")
    def test_shared_modules(self):
        h5_base.install_base(self.workspace, "canvas")
        subprocess.run(["node", "--test", str(SCRIPTS / "modules.test.mjs")], cwd=self.workspace,
                       timeout=30, check=True)

    @unittest.skipUnless(os.getenv("H5_BASE_BROWSER_TEST") == "1", "设置 H5_BASE_BROWSER_TEST=1 运行 Chromium 双端验证")
    def test_desktop_mobile_drag_in_canvas_and_cocos(self):
        for renderer in ("canvas", "cocos"):
            with self.subTest(renderer=renderer):
                self.check_drag(renderer)

    def check_drag(self, renderer):
        workspace = self.workspace / renderer
        workspace.mkdir()
        if not LUA.is_file():
            self.skipTest("请先准备本地 Defold 恢复运行库")
        self.assertEqual(hashlib.sha256(LUA.read_bytes()).hexdigest(),
                         "fbea0ee4b2e38840f96b03eb7ee162ae391127df26fccd000a2b8756535c8186")
        for name in ("vendor", "game-data", "defold", "workflow", "scripts", "resources"):
            (workspace / name).mkdir()
        # 合成恢复资料和原包基线。模板不能改变原始脚本、贴图或占位入口。
        shutil.copyfile(LUA, workspace / "vendor/fengari-web.js")
        entry = workspace / "index.html"
        entry.write_text("等待接入")
        source = {"modules/rules.lua": "return {drop=function(x) return x>380 end}"}
        (workspace / "game-data/lua.json").write_text(json.dumps(source))
        (workspace / "defold/guide.lua").write_text("local TUTOR_DRAG = 1")
        Image.new("RGB", (16, 16), "#308795").save(workspace / "defold/target.png")
        original = source_snapshot(workspace)
        settings = {"entry": "index.html", "output_dir": "", "sha256": "a" * 64, "engine": "static-web",
                    "preserve_paths": ["game-data/lua.json"],
                    "origin": {"recovery": {"source_engine": "defold", "package_sha256": "a" * 64, "runtime_sha256": "b" * 64}}}
        record = {"files": original, "source_import": settings}
        # 高对比双色图集，右半区必须随精灵移动，避免空场景、预热图片或图集坐标错误通过。
        image = Image.new("RGB", (32, 16), "#ff1199")
        image.paste("#62e342", (16, 0, 32, 16))
        picture = "resources/block.png"
        image.save(workspace / picture)
        asset = {"path": picture, "role": "gameplay", "sha256": hashlib.sha256((workspace / picture).read_bytes()).hexdigest()}
        (workspace / "workflow/art-manifest.json").write_text(json.dumps({"assets": [asset]}))
        with patch.object(import_runtime, "import_record", return_value=record):
            before = source_snapshot(workspace)
            receipt = h5_base.install_base(workspace, renderer)
            self.assertEqual(entry.read_text(), "等待接入")
            self.assertEqual(set(source_snapshot(workspace)) - set(before), set(h5_base.template_hashes(workspace, receipt)))
        entry.write_text((workspace / "tests/entry.html").read_text().replace("<head>", '<head><meta name="fixture-lua">'))
        shutil.copyfile(SCRIPTS / "drag.mjs", workspace / receipt["entry"])
        shutil.copyfile(SCRIPTS / "drag-smoke.mjs", workspace / "tests/smoke.mjs")
        # 新建项目只编写游戏专属单测和取证场景，不对脚手架重复执行项目级回归。
        (workspace / "tests/motion-plan.json").write_text(json.dumps({
            "drag": {"items": "1", "file": receipt["entry"], "trigger": "进入教学", "expected": "向右拖动并过关",
                     "resources": [picture], "tests": ["tests/drag.test.mjs"]}}))
        (workspace / "tests/drag.test.mjs").write_text("""
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {createLua} from '../src/adapters/defold.mjs'
test('原规则决定拖拽阈值', () => {
  globalThis.window = {}
  const vm = createRequire(import.meta.url)('../vendor/fengari-web.js')
  const code = JSON.parse(readFileSync('game-data/lua.json'))
  const api = createLua(vm, code, {rules:'modules/rules.lua'}, 'return require("rules")')
  assert.equal(api.call('drop', 380), false)
  assert.equal(api.call('drop', 381), true)
  api.close()
})
""")
        (workspace / "scripts/motion-check.mjs").write_text("""
export const scenes = {
  async drag({page, frame, fixture}) {
    await fixture({seed: 12})
    await page.getByText('请向右拖动').waitFor({timeout: 5000})
    await frame('drag', '已显示拖动教学')
    await page.mouse.move(640,400)
    await page.mouse.down()
    await page.mouse.move(754,400,{steps:5})
    await page.mouse.up()
    await page.getByText('已进入下一关').waitFor({timeout: 5000})
    await frame('drag', '已隐藏引导并推进关卡')
  },
}
""")
        cached = Path(os.environ.get("H5_BASE_PLAYWRIGHT_MODULES", h5_base.ROOT / "games/ball-sort-fusion/node_modules"))
        # 仅在隔离沙箱中执行运行器和本地 Playwright 依赖，不访问网络。
        for name in ("playwright", "playwright-core"):
            shutil.copytree(cached / name, workspace / ".game-agent/browser/node_modules" / name)
        with patch.object(import_runtime, "import_record", return_value=record):
            directories = asyncio.run(self.exercise_tools(workspace, settings, receipt, before))
        for directory in directories.values():
            folder = workspace / directory
            report = json.loads((folder / "report.json").read_bytes())
            self.assertTrue(report["passed"], report)
            view = report["views"][0]
            self.assertIn("resources/block.png", view["drawn"])
            if renderer == "cocos":
                self.assertTrue(view["cocos"]["active"])
                self.assertEqual(view["cocos"]["version"], "3.8.8")
                self.assertIn("resources/block.png", view["webglDrawn"])
            for number, x in [(1, 270), (2, 405), (3, 405)]:
                with Image.open(folder / f"step-{number}.png") as shot:
                    scale = min(shot.width / 540, shot.height / 960)
                    pixel = shot.getpixel((round(shot.width / 2 + (x - 270) * scale), shot.height // 2))
                    self.assertGreater(pixel[1], max(pixel[0], pixel[2]) + 50, (number, pixel, renderer, view["name"]))
        if renderer == "cocos":
            (workspace / "vendor/cocos/cc.js").write_text("改动")
            with self.assertRaisesRegex(ValueError, "初始化版本"):
                h5_base.verify_entry(workspace, receipt)

    async def exercise_tools(self, workspace, settings, receipt, before):
        """依次调用开发与验收工具，测试时只替代存储层的导入记录读写。"""
        common = {"project_id": "fixture", "attempt": 1, "link_pipeline": True, "source_import": settings,
                  "validation_policy": "incremental-v1", "motion_required": True, "motion_samples": "auto",
                  "h5_base": receipt}
        code = {**common, "id": "fixture-code", "stage": "code", "events": [], "initial_game_files": before}

        def tools(run):
            def emit(kind, message, data):
                run["events"].append({"type": kind, "data": data})
            return {tool.name: tool for tool in import_tools.create_import_tools(self.workspace, workspace, run, emit)}

        dev = tools(code)
        self.assertNotIn("probe_original_motion", dev)
        await dev["inspect_original_motion"].ainvoke({})
        plan = json.loads(await dev["check_motion_plan"].ainvoke({}))
        self.assertEqual(plan["keys"], ["drag"])
        self.assertEqual(plan["scope"]["cases"], ["tests/drag.test.mjs"])
        self.assertIn(receipt["entry"], plan["scope"]["paths"])
        self.assertNotIn("src/input/pointer.mjs", plan["scope"]["paths"])
        for action in ("build", "test"):
            result = json.loads(await dev["validate_imported_project"].ainvoke({"action": action}))
            self.assertEqual(result["exit_code"], 0, result)
        await dev["submit_recovery_review"].ainvoke({"summary": "按原始规则验证拖拽阈值"})
        recovery_reports.verify_review(workspace, code)
        verify_validation_evidence(code, workspace)
        import_tools.verify_import_result(self.workspace, workspace, code)

        test = {**common, "id": "fixture-test", "stage": "test", "events": [], "change_scope": plan["scope"]}
        qa = tools(test)
        await qa["inspect_original_motion"].ainvoke({})
        await qa["check_motion_plan"].ainvoke({})
        command = qa["validate_imported_project"]
        check = json.loads(await command.ainvoke({"action": "check", "timeout_seconds": 60}))
        self.assertEqual(check["exit_code"], 0, check)
        reuse = json.loads(await command.ainvoke({"action": "check", "timeout_seconds": 60}))
        self.assertTrue(reuse.get("reused"), reuse)
        frames = json.loads(await qa["probe_original_motion"].ainvoke({}))
        self.assertEqual(frames["exit_code"], 0, frames)
        await qa["submit_recovery_review"].ainvoke({"summary": "桌面及触控操作通过，刷新保持进度",
                                                      "comparisons": {"drag": "向右拖动后教学消失并出现过关反馈"}})
        recovery_reports.verify_review(workspace, test)
        verify_code_handoff(code, workspace, test)
        verify_validation_evidence(test, workspace)
        changed = import_tools.verify_import_result(self.workspace, workspace, test)
        # 丢失原始视口记录时，即使双端汇总仍完好也不接受。还原同一份证据后应可继续。
        desktop = workspace / check["directories"]["desktop"] / "report.json"
        raw = desktop.read_bytes()
        desktop.unlink()
        with self.assertRaisesRegex(ValueError, "双端简测报告"):
            import_tools.verify_import_result(self.workspace, workspace, test)
        desktop.write_bytes(raw)
        import_tools.verify_import_result(self.workspace, workspace, test)
        import_tools.write_import_archive(workspace, changed, store=self.workspace / "store", settings=settings,
                                          verified_sources=source_snapshot(workspace))
        import_tools.write_runtime_archive(workspace, test)
        with zipfile.ZipFile(workspace / "releases/modified-project.zip") as archive:
            self.assertIn("tests/smoke.mjs", archive.namelist())
            self.assertIn("scripts/motion-check.mjs", archive.namelist())
            self.assertIn(receipt["manifest"], archive.namelist())
        with zipfile.ZipFile(workspace / "releases/game-h5.zip") as archive:
            self.assertIn(receipt["entry"], archive.namelist())
            self.assertNotIn("scripts/motion-check.mjs", archive.namelist())
            self.assertFalse(any(name.startswith("tests/") for name in archive.namelist()))
            if receipt["renderer"] == "cocos":
                self.assertIn("vendor/cocos/LICENSE.txt", archive.namelist())
        return check["directories"]
