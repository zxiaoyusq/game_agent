"""使用临时工程、平台浏览器及实际离线沙箱核验动画取证和恢复简测。"""

import json
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, main, skipUnless
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
import tests  # 先启用测试目录与离线存储，防止加载正式服务的环境配置。
from app.services.workflow import import_runtime, writeback_checks


@skipUnless(shutil.which("bwrap") and writeback_checks.browser_tools().is_dir(), "需要平台浏览器和隔离执行环境")
class MotionCheckTests(IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.workspace = Path(temporary.name)
        self.build = self.workspace / ".game-agent/build"
        self.build.mkdir(parents=True)
        (self.build / "index.html").write_text('<!doctype html><button onclick="this.remove()">开始</button>')
        (self.workspace / "scripts").mkdir()

    async def execute(self, script, *args):
        # 仅使用工作流原有的断网沙箱。浏览器依赖只读挂载，避免要求测试工程安装依赖。
        command = import_runtime.sandbox_command(self.workspace, [])
        command += ["--ro-bind", str(writeback_checks.browser_tools().resolve()), "/workspace/.game-agent/browser",
                    "--", "node", "/opt/game-agent/" + script, *args]
        return await import_runtime.execute_sandbox(command, timeout=45)

    async def check(self, body, keys=None, error=None):
        self.output = self.workspace / "evidence/motion" / uuid4().hex
        plan = {"directory": str(self.output.relative_to(self.workspace)), "keys": keys or ["guide"]}
        (self.workspace / "scripts/motion-check.mjs").write_text(
            "export default async ({page, base, frame}) => {" + body + "}")
        result = await self.execute("motion-check.mjs", json.dumps(plan))
        if error:
            self.assertNotEqual(result["exit_code"], 0, result)
            self.assertIn(error, result["output"])
        else:
            self.assertEqual(result["exit_code"], 0, result)
        return json.loads((self.output / "report.json").read_text())

    async def test_real_frames_and_existing_browser_check(self):
        for name in ["_headers", "README.md", ".private", "copy.js-bak"]:
            (self.build / name).write_text("不公开")
        report = await self.check("""
            for (const name of ['_headers', 'README.md', '.private', 'copy.js-bak']) {
              if ((await fetch(base + '/' + name)).status !== 404) throw Error('私有文件被读取')
            }
            await frame('guide', '显示入口')
            await page.click('button')
            await frame('guide', '入口消失')
        """)
        self.assertEqual(report, {"guide": [{"file": "guide-1.png", "observed": "显示入口"},
                                            {"file": "guide-2.png", "observed": "入口消失"}]})
        first, second = [(self.output / row["file"]).read_bytes() for row in report["guide"]]
        self.assertTrue(first.startswith(b'\x89PNG'))
        self.assertEqual(first[16:24], (1280).to_bytes(4) + (800).to_bytes(4))
        self.assertNotEqual(first, second)
        result = await self.execute("browser-check.mjs")
        self.assertEqual(result["exit_code"], 0, result)
        self.assertTrue((self.workspace / "evidence/import-mobile.png").exists())

    async def test_script_error_keeps_partial_report(self):
        report = await self.check("await frame('guide','已加载'); throw Error('点击目标未出现')", error="点击目标未出现")
        self.assertEqual(len(report["guide"]), 1)
        self.assertTrue((self.output / "guide-1.png").is_file())

    async def test_page_error_and_invalid_frames(self):
        (self.build / "index.html").write_text("<meta charset=utf-8><script>throw Error('局内异常')</script>")
        await self.check("await frame('guide','初始'); await frame('guide','变化')", error="页面运行异常：局内异常")
        (self.build / "index.html").write_text("<button>开始</button>")
        await self.check("await frame('guide','初始')", ["guide", "fx"], "各至少需要 2 帧：guide、fx")
        await self.check("await frame('other','初始')", error="未登记的动画取证项")
        await self.check("await frame('guide','  ')", error="实际观察到的状态")
        report = await self.check("for (let i=0;i<9;i++) await frame('guide',String(i))", error="最多允许截取 8 帧")
        self.assertEqual(len(report["guide"]), 8)

    async def test_rejects_unsafe_output(self):
        directory = "evidence/motion/" + uuid4().hex
        (self.workspace / "evidence").symlink_to(self.build)
        for target, key, reason in [(directory, "guide", "链接"), (directory, "../file", "合法"), ("../tmp", "guide", "目录")]:
            result = await self.execute("motion-check.mjs", json.dumps({"keys": [key], "directory": target}))
            self.assertNotEqual(result["exit_code"], 0, result)
            self.assertIn(reason, result["output"])
        self.assertFalse((self.build / "motion").exists())

    async def test_only_selected_scenes_with_legacy_sequential_script(self):
        plan = {"keys": ["key"], "unsampled": ["next"], "directory": "evidence/motion/" + uuid4().hex}
        script = self.workspace / "scripts/motion-check.mjs"
        script.write_text("""export default async ({page, frame}) => {
          await frame("next","起始画面")
          await frame("key","点击前")
          await page.click("button")
          await frame("key","点击后")
          await frame("next","非本次场景")
          throw Error("非必要场景不应运行")
        }""")
        result = await self.execute("motion-check.mjs", json.dumps(plan))
        self.assertEqual(result["exit_code"], 0, result)
        report = json.loads((self.workspace / plan["directory"] / "report.json").read_bytes())
        self.assertEqual(list(report), ["key"])
        self.assertEqual(len(report["key"]), 2)

    async def test_keyed_scene_uses_fixture_and_isolated_context(self):
        plan = {"keys": ["guide", "fx"], "unsampled": ["skip"], "directory": "evidence/motion/" + uuid4().hex}
        (self.workspace / "scripts/motion-check.mjs").write_text("""
            async function run({page, keys, frame, fixture}) {
              const key = keys[0]
              if (await page.evaluate(() => localStorage.getItem('level'))) throw Error('串用了其他场景的存档')
              await fixture({seed: 42, storage: {level:'3'}, clock: 20000})
              const info = await page.evaluate(() => [Math.random(), localStorage.getItem('level'), Date.now()])
              if (info[0] !== 0.2523451747838408 || info[1] !== '3' || info[2] < 20000 || info[2] > 30000) {
                throw Error('夹具未生效')
              }
              await frame(key,'点击前')
              await page.click('button')
              await frame(key,'点击后')
            }
            export const scenes = {guide:run, fx:run, skip:() => {throw Error('不应运行未选场景')}}
        """)
        result = await self.execute("motion-check.mjs", json.dumps(plan))
        self.assertEqual(result["exit_code"], 0, result)
        report = json.loads((self.workspace / plan["directory"] / "report.json").read_bytes())
        self.assertEqual({k: len(v) for k, v in report.items()}, {"guide": 2, "fx": 2})

    async def smoke(self, **options):
        directories = {name: "evidence/gameplay/" + uuid4().hex for name in ("desktop", "mobile")}
        plan = {"mode": "recovery-smoke", "entry": "index.html", "directories": directories, **options}
        result = await self.execute("browser-check.mjs", json.dumps(plan))
        reports = {name: json.loads((self.workspace / directory / "report.json").read_bytes())
                   for name, directory in directories.items()}
        return result, reports

    async def test_smoke_inputs_reload_and_observation(self):
        (self.build / "icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">'
                                              '<rect width="30" height="30" fill="red"/></svg>')
        shutil.copyfile(self.build / "icon.svg", self.build / "hidden.svg")
        (self.build / "index.html").write_text("""
            <meta charset=utf-8><style>button{position:absolute;inset:0}</style>
            <button><span id="label">新档</span><canvas></canvas><img src="icon.svg"></button>
            <div style="opacity:0;pointer-events:none"><img src="hidden.svg"></div>
            <script>
              const label = document.querySelector('span')
              const image = document.querySelector('img')
              if (localStorage.getItem('win')) label.textContent = '已恢复'
              image.onload = () => document.querySelector('canvas').getContext('2d').drawImage(image, 0, 0)
              document.querySelector('button').onpointerdown = event => {
                label.textContent = event.pointerType+' 过关'
                localStorage.setItem('win','1')
              }
            </script>
        """)
        steps = {name: [{"action": "observe", "expect_text": "新档", "wait_ms": 0},
                        {"action": "tap", "expect_text": kind + " 过关", "wait_ms": 0},
                        {"action": "reload", "expect_text": "已恢复", "wait_ms": 0}]
                 for name, kind in (("desktop", "mouse"), ("mobile", "touch"))}
        result, reports = await self.smoke(actionsByView=steps)
        self.assertEqual(result["exit_code"], 0, result)
        combined = json.loads((self.workspace / "evidence/import-browser.json").read_bytes())
        self.assertTrue(combined["passed"])
        self.assertEqual([v["name"] for v in combined["views"]], ["desktop", "mobile"])
        for name, report in reports.items():
            self.assertEqual([step["action"] for step in report["actions"]], ["observe", "tap", "reload"])
            view = report["views"][0]
            self.assertEqual(view["name"], name)
            self.assertIn("icon.svg", view["received"])
            self.assertIn("icon.svg", view["drawn"])
            self.assertIn("hidden.svg", view["received"])
            self.assertNotIn("hidden.svg", view["drawn"])
            self.assertTrue(all((self.workspace / path).is_file() for path in view["screenshots"]))

    async def test_static_title_is_not_a_progress_assertion(self):
        (self.build / "index.html").write_text('<button style="width:100%;height:100%">Still here</button>')
        steps = [{"action": "observe", "wait_ms": 0},
                 {"action": "tap", "wait_ms": 20, "expect_text": "Still here"}]
        result, reports = await self.smoke(actionsByView={"desktop": steps, "mobile": steps})
        self.assertNotEqual(result["exit_code"], 0)
        self.assertIn("开局已有文字", result["output"])
        self.assertTrue(all(not report["passed"] for report in reports.values()))

    async def test_smoke_script_missing_or_no_input(self):
        result, reports = await self.smoke()
        self.assertNotEqual(result["exit_code"], 0)
        self.assertTrue(all(not report["passed"] for report in reports.values()))
        self.assertIn("tests/smoke.mjs", result["output"])
        (self.workspace / "tests").mkdir()
        (self.workspace / "tests/smoke.mjs").write_text("""
            export default async ({step}) => {await step({action:'observe', wait_ms:0})}
        """)
        result, reports = await self.smoke()
        self.assertNotEqual(result["exit_code"], 0)
        self.assertIn("简测缺少实际玩家操作", result["output"])

    async def test_locator_click_is_not_recorded_until_routed_through_step(self):
        (self.workspace / "tests").mkdir()
        script = self.workspace / "tests/smoke.mjs"
        # 直接点击虽能使按钮消失，平台的操作记录里仍然只有观察动作。
        script.write_text("""
            export default async ({page, step, viewport}) => {
              await step({action:'observe', wait_ms:0})
              const locator = page.locator('button')
              if (viewport === 'mobile') await locator.tap()
              else await locator.click()
              await locator.waitFor({state:'detached', timeout:2000})
              await step({action:'observe', wait_ms:0})
            }
        """)
        result, reports = await self.smoke()
        self.assertNotEqual(result["exit_code"], 0)
        for report in reports.values():
            self.assertFalse(report["passed"])
            self.assertEqual([a["action"] for a in report["actions"]], ["observe", "observe"])
            error = report["views"][0]["errors"][0]
            self.assertIn("locator.boundingBox()", error)
            self.assertIn("step({action:'tap'", error)

        script.write_text("""
            export default async ({page, step}) => {
              await step({action:'observe', wait_ms:0})
              const locator = page.locator('button')
              const b=await locator.boundingBox(), v=page.viewportSize()
              await step({action:'tap',x:(b.x+b.width/2)/v.width,y:(b.y+b.height/2)/v.height})
              await locator.waitFor({state:'detached', timeout:2000})
            }
        """)
        result, reports = await self.smoke()
        self.assertEqual(result["exit_code"], 0, result)
        for report in reports.values():
            self.assertEqual([a["action"] for a in report["actions"]], ["observe", "tap"])

    async def test_smoke_project_failure_and_no_fake_engine(self):
        (self.workspace / "tests").mkdir()
        (self.workspace / "tests/smoke.mjs").write_text("""
            // 相同脚本的顶层状态也应按视口隔离，不能在第二端受上一端影响。
            let started = false
            export default async ({step, viewport}) => {
              if (started) throw Error('双端脚本状态串用')
              started = true
              await step({action:'observe', wait_ms:0})
              await step({action:'tap', wait_ms:0})
              if (viewport === 'desktop') throw Error('关卡没有推进')
            }
        """)
        result, reports = await self.smoke(renderer="cocos")
        self.assertNotEqual(result["exit_code"], 0)
        self.assertIn("关卡没有推进", result["output"])
        self.assertIn("缺少 Cocos", result["output"])
        self.assertTrue(all(not report["passed"] for report in reports.values()))

    async def test_touch_view_requires_touch(self):
        steps = [{"action": "observe", "wait_ms": 0}, {"action": "press", "key": "Space", "wait_ms": 0}]
        result, reports = await self.smoke(actionsByView={"desktop": steps, "mobile": steps})
        self.assertNotEqual(result["exit_code"], 0)
        self.assertTrue(reports["desktop"]["passed"])
        self.assertFalse(reports["mobile"]["passed"])
        self.assertIn("实际触屏", result["output"])

    async def test_existing_ball_sort_on_both_viewports(self):
        # 仅复制已有构建，不从测试工程运行安装脚本，不改游戏目录和本地存档。
        scripts = Path(__file__).resolve().parent
        build = scripts.parents[1] / "games/ball-sort-fusion/dist"
        if not (build / "engine/cc.js").is_file():
            self.skipTest("需要先构建仓库中的彩球分类工程")
        shutil.copytree(build, self.build, dirs_exist_ok=True)
        (self.workspace / "tests").mkdir()
        shutil.copyfile(scripts / "h5-base/ball-sort-smoke.mjs", self.workspace / "tests/smoke.mjs")
        result, reports = await self.smoke(renderer="cocos")
        self.assertEqual(result["exit_code"], 0, result)
        for report in reports.values():
            view = report["views"][0]
            self.assertEqual(view["cocos"]["version"], "3.8.8")
            self.assertTrue(view["webglDrawn"])
            self.assertEqual([item["action"] for item in report["actions"]], ["observe", "tap", "tap"])

    async def test_webgl_only_counts_drawn_texture(self):
        for name in ("real", "unused"):
            (self.build / f"{name}.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">'
                                                      '<rect width="4" height="4" fill="red"/></svg>')
        (self.build / "index.html").write_text("""
          <canvas width="256" height="256"></canvas>
          <script type="module">
            const gl = document.querySelector('canvas').getContext('webgl2')
            const program = gl.createProgram()
            function shader(type, src) {
              const value = gl.createShader(type)
              gl.shaderSource(value, src)
              gl.compileShader(value)
              if (!gl.getShaderParameter(value,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(value))
              gl.attachShader(program, value)
            }
            shader(gl.VERTEX_SHADER, `#version 300 es
            void main(){gl_Position=vec4(float(gl_VertexID==1)*4.-1.,float(gl_VertexID==2)*4.-1.,0.,1.);}`)
            shader(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            uniform sampler2D sprite; out vec4 color;
            void main(){color=texture(sprite,vec2(.5));}`)
            gl.linkProgram(program)
            gl.useProgram(program)
            for (const [n,name] of ['real','unused'].entries()) {
              const image = new Image()
              image.src = name+'.svg'
              await image.decode()
              gl.activeTexture(gl.TEXTURE0+n)
              gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
              gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
              gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
            }
            window.addEventListener('pointerdown', () => {
              gl.drawArrays(gl.TRIANGLES,0,3)
              if (gl.getParameter(gl.ACTIVE_TEXTURE)!==gl.TEXTURE1 || gl.getError()) throw Error('绘制状态异常')
            })
          </script>
        """)
        steps = [{"action": "observe", "wait_ms": 0}, {"action": "tap", "wait_ms": 50}]
        result, reports = await self.smoke(actionsByView={"desktop": steps, "mobile": steps})
        self.assertEqual(result["exit_code"], 0, result)
        for report in reports.values():
            view = report["views"][0]
            self.assertIn("unused.svg", view["received"])
            self.assertEqual(view["webglDrawn"], ["real.svg"])
            self.assertEqual(view["drawn"], ["real.svg"])


if __name__ == "__main__":
    main()
