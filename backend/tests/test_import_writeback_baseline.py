"""已应用的服务器回写可从原上传重建基线，仍拒绝无回执的修改。"""

import hashlib
import io
import json
import os
import shutil
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import engine, import_runtime, project_imports, standalone
from app.services.workflow.workspace import fingerprint_snapshot


class ImportedWritebackBaselineTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.project_id = '4' * 32
        self.workspace = self.root / 'games' / self.project_id
        self.workspace.mkdir(parents=True)
        self.start = '<html><body>原版</body></html>'
        self.sequence = 0
        store = patch.object(engine, 'STORE', project_imports.storage(self.root).parent)
        store.start()
        self.addCleanup(store.stop)
        # 构建与测试本身都必须看到原始内容。直接在已改工程执行任一项会失败。
        package = {'scripts': {'build': 'node build.cjs', 'test': 'node check.cjs'}}
        contents = {'index.html': self.start, 'package.json': json.dumps(package), 'rules.txt': '初始规则',
                    'build.cjs': "const fs=require('node:fs');fs.mkdirSync('dist');fs.copyFileSync('index.html','dist/index.html');",
                    'check.cjs': "const fs=require('node:fs');require('node:assert/strict').equal(fs.readFileSync('dist/index.html','utf8'),"
                                 + json.dumps(self.start) + ");console.log('ORIGINAL_TEST_PASSED');"}
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w') as archive:
            for name, value in contents.items():
                archive.writestr('game/' + name, value)
        async def chunks():
            yield data.getvalue()
        upload = await project_imports.upload_project(self.root, 'mcp:test', 'source.zip', 'initial', chunks())
        selection = {'upload_id': upload['upload_id'], 'project_root': 'game', 'output_dir': 'dist'}
        self.settings = project_imports.materialize(self.root, 'mcp:test', selection, self.workspace, self.project_id)
        for relative, value in {'.game-agent/build/index.html': '现有试玩', 'evidence/import-browser.json': '改版验收记录',
                                'workflow/test-state.txt': '现有测试状态'}.items():
            path = self.workspace / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(value)

    def applied(self, name: str, value: str) -> str:
        """构造与正式私有存储同结构的已提交回执，回读时走真实的附件校验。"""
        before = standalone.input_hashes(self.workspace)
        (self.workspace / name).write_text(value)
        after = standalone.input_hashes(self.workspace)
        self.sequence += 1
        receipt_id = f'{self.sequence:032x}'
        folder = engine.STORE / 'unity-writebacks' / self.project_id / receipt_id
        folder.mkdir(parents=True)
        receipt = dict(id=receipt_id, project_id=self.project_id, tree_before=fingerprint_snapshot(before),
                       tree_after=fingerprint_snapshot(after), changed_files=[name], applied_at=str(self.sequence))
        report = {**receipt, 'status': 'verified', 'changes': {name: {'before': before.get(name), 'after': after[name]}}}
        payload = json.dumps(report).encode()
        (folder / 'report.json').write_bytes(payload)
        receipt.update(status='applied', artifact_sha256={'report.json': hashlib.sha256(payload).hexdigest()})
        (folder / 'receipt.json').write_text(json.dumps(receipt))
        return receipt_id

    async def prepare(self):
        return await import_runtime.prepare_environment(self.root, self.workspace, self.project_id, self.settings)

    async def test_isolated_runner_receives_only_the_restored_game_under_inputs(self):
        self.applied("index.html", "改版")
        with patch.dict(os.environ, {"GAME_WEB_RUNNER_SOCKET": str(self.root / "test.sock")}), \
                patch.object(import_runtime, "_measure_original", return_value={"ready": False}) as measure:
            await self.prepare()
        workspace = measure.await_args.args[0]
        self.assertEqual(workspace.parent.name, "games")
        self.assertEqual(workspace.name, self.project_id)
        temporary = workspace.parent.parent
        self.assertEqual(temporary.parent, engine.STORE / "inputs")
        self.assertTrue(temporary.name.startswith("import-original-baseline-"))
        self.assertFalse(temporary.exists())

    @unittest.skipUnless(shutil.which('bwrap') and shutil.which('npm'), '集成回归需要隔离器和 npm')
    async def test_original_build_and_unit_tests_run_outside_current_game(self):
        self.applied('index.html', '第一版')
        latest = self.applied('index.html', '当前版本')
        normal_execute = import_runtime.execute
        commands = []
        isolated = []

        async def execute(workspace, args, **kwargs):
            self.assertNotEqual(workspace, self.workspace)
            isolated.append(workspace)
            commands.append(args[:])
            if args == ['node', '/opt/game-agent/browser-check.mjs']:
                # 浏览器边界使用可重复的证据样本；上方原工程构建与单测都在真实隔离器内执行。
                self.assertEqual((workspace / '.game-agent/build/index.html').read_text(), self.start)
                evidence = workspace / 'evidence'
                evidence.mkdir()
                (evidence / 'import-browser.json').write_text(json.dumps({'passed': True, 'views': []}))
                (evidence / 'import-desktop.png').write_bytes(b'original desktop')
                return {'exit_code': 0, 'output': '浏览器证据样本'}
            if args[:2] == ['npm', 'install']:
                return {'exit_code': 0, 'output': '使用测试浏览器'}
            return await normal_execute(workspace, args, **kwargs)

        with patch.object(import_runtime, 'execute', execute):
            result = await self.prepare()
            self.assertEqual(await self.prepare(), result)
        self.assertTrue(result['ready'])
        self.assertEqual(result['writeback_id'], latest)
        self.assertEqual(result['baseline_origin'], 'immutable_upload')
        self.assertEqual(commands[:2], [['npm', 'run', 'build'], ['npm', 'test']])
        self.assertIn('ORIGINAL_TEST_PASSED', result['steps'][1]['output'])
        self.assertTrue(all(not path.exists() for path in isolated))
        self.assertTrue((self.workspace / result['browser_report']).is_file())
        self.assertEqual((self.workspace / 'evidence/baseline-import-desktop.png').read_bytes(), b'original desktop')
        self.assertEqual((self.workspace / 'evidence/import-browser.json').read_text(), '改版验收记录')
        self.assertEqual((self.workspace / '.game-agent/build/index.html').read_text(), '现有试玩')
        self.assertEqual((self.workspace / 'index.html').read_text(), '当前版本')
        self.assertEqual((self.workspace / 'workflow/test-state.txt').read_text(), '现有测试状态')
        self.assertFalse((self.workspace / 'dist').exists())

    async def test_unrecorded_changes_before_or_after_writeback_are_rejected(self):
        (self.workspace / 'rules.txt').write_text('未登记的旧改动')
        self.applied('index.html', '换皮')
        with self.assertRaisesRegex(ValueError, '原工程已修改'):
            await self.prepare()
        (self.workspace / 'rules.txt').write_text('后续未登记的改动')
        with self.assertRaisesRegex(ValueError, '原工程已修改'):
            await self.prepare()
        self.assertNotIn('runtime_baseline', import_runtime.import_record(self.workspace))

    async def test_original_unit_test_failure_remains_a_failure(self):
        self.applied('index.html', '已通过换皮浏览器验收')
        commands = []

        async def execute(workspace, args, **kwargs):
            self.assertEqual((workspace / 'index.html').read_text(), self.start)
            commands.append(args)
            return {'exit_code': int(args == ['npm', 'test']), 'output': '原包测试结果'}

        with patch.object(import_runtime, 'execute', execute):
            result = await self.prepare()
        self.assertFalse(result['ready'])
        self.assertEqual(commands, [['npm', 'run', 'build'], ['npm', 'test']])
        self.assertNotIn('browser_report', result)
        self.assertNotIn('runtime_baseline', import_runtime.import_record(self.workspace))
        self.assertEqual((self.workspace / 'evidence/import-browser.json').read_text(), '改版验收记录')

    async def test_tampered_private_report_or_original_archive_cannot_establish_baseline(self):
        receipt_id = self.applied('index.html', '换皮')
        path = engine.STORE / 'unity-writebacks' / self.project_id / receipt_id / 'report.json'
        trusted = path.read_bytes()
        path.write_text('{}')
        with self.assertRaisesRegex(ValueError, '附件校验不符'):
            await self.prepare()
        path.write_bytes(trusted)
        (project_imports.storage(self.root) / self.settings['upload_id'] / 'source.zip').write_text('损坏的原件')
        with self.assertRaises((ValueError, zipfile.BadZipFile)):
            await self.prepare()
        self.assertNotIn('runtime_baseline', import_runtime.import_record(self.workspace))

    async def test_workspace_report_cannot_authorize_changes(self):
        (self.workspace / 'index.html').write_text('手工修改')
        (self.workspace / 'evidence/receipt.json').write_text(json.dumps({'status': 'applied'}))
        with self.assertRaisesRegex(ValueError, '原工程已修改'):
            await self.prepare()
