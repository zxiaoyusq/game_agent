"""已有工程上传、意图门禁、身份隔离与执行边界回归。"""
import hashlib
import io
import json
import random
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.services.workflow import project_imports as imports, import_runtime, import_tools, engine
from app.services.workflow.prompts import build_run_prompts


def archive_bytes(files=None):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        for name, content in (files or {'demo/index.html': '<html><h1>原游戏</h1></html>', 'demo/.gitignore': 'node_modules\n'}).items():
            archive.writestr(name, content)
    return buffer.getvalue()


async def chunks(data):
    for offset in range(0, len(data), 37):
        yield data[offset:offset + 37]


class ProjectImportTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.addCleanup(self.temp.cleanup)

    async def upload(self, data=None, request_id='upload-1', owner='mcp:alice', filename='game.zip'):
        return await imports.upload_project(self.root, owner, filename, request_id, chunks(data or archive_bytes()))

    async def test_ten_gib_quota_uses_each_owners_receipts_and_allows_retry_at_limit(self):
        data = archive_bytes()
        used = 10 * 1024**3 - len(data)
        # 累计额度按收据计量，使用历史收据模拟接近 10 GiB 的情况，单包大小仍符合真实上限。
        for offset in range(0, used, imports.MAX_UPLOAD_BYTES):
            directory = imports.storage(self.root) / f'{offset:032x}'
            directory.mkdir(parents=True)
            record = {'owner': 'mcp:alice', 'request_id': f'old-{offset}',
                      'bytes': min(imports.MAX_UPLOAD_BYTES, used - offset)}
            (directory / 'record.json').write_text(json.dumps(record))

        last = await self.upload(data, request_id='fill')
        self.assertEqual(await self.upload(data, request_id='fill'), last)
        with self.assertRaisesRegex(ValueError, '剩余 0 字节'):
            await self.upload(data, request_id='over')
        other = await self.upload(data, request_id='fill', owner='mcp:bob')
        self.assertNotEqual(last['upload_id'], other['upload_id'])

    async def test_upload_idempotency_identity_and_original_files(self):
        receipt = await self.upload()
        self.assertEqual(receipt['upload_id'], (await self.upload())['upload_id'])
        info = imports.inspect_project(self.root, 'mcp:alice', receipt['upload_id'])
        self.assertEqual(info['project_root'], 'demo')
        with self.assertRaises(PermissionError):
            imports.inspect_project(self.root, 'mcp:bob', receipt['upload_id'])
        workspace = self.root / 'games' / ('1' * 32)
        workspace.mkdir(parents=True)
        selection = {'upload_id': receipt['upload_id'], 'project_root': 'demo'}
        imports.materialize(self.root, 'mcp:alice', selection, workspace, workspace.name)
        self.assertTrue((workspace / '.gitignore').is_file())
        (workspace / 'index.html').write_text('修改后的游戏')
        difference = imports.changes(self.root, workspace.name, workspace)
        self.assertEqual(difference['modified'], ['index.html'])
        with self.assertRaisesRegex(ValueError, '空工作区'):
            imports.materialize(self.root, 'mcp:alice', selection, workspace, workspace.name)

    async def test_previews_and_publishes_custom_models_without_publishing_backups(self):
        from app.services.workflow import preview, publishing

        workspace = self.root / 'games' / ('3' * 32)
        workspace.mkdir(parents=True)
        receipt = await self.upload()
        imports.materialize(self.root, 'mcp:alice', {'upload_id': receipt['upload_id'], 'project_root': 'demo'},
                            workspace, workspace.name)
        dist = workspace / 'dist'
        dist.mkdir()
        (dist / 'index.html').write_text('<html></html>')
        (dist / 'scene.GB').write_bytes(b'model-0')
        (dist / 'README.md').write_text('游戏说明')
        (dist / 'index.js-bak').write_text('原版备份')
        (dist / 'unknown.custom').write_bytes(b'not enabled')
        settings = {'output_dir': 'dist', 'entry': 'index.html'}
        staging = import_runtime.stage_build(workspace, settings)
        self.assertEqual(staging['excluded_extensions'], {'.custom': 1})
        self.assertEqual(staging['private_companions'], 2)
        base = import_runtime.build_directory(workspace)
        self.assertEqual(preview.preview_file(base, 'scene.GB').read_bytes(), b'model-0')
        self.assertEqual((base / 'index.js-bak').read_bytes(), (dist / 'index.js-bak').read_bytes())
        with self.assertRaises(ValueError):
            preview.preview_file(base, 'index.js-bak')
        self.assertEqual(publishing.build_manifest(workspace, include_companions=True)['file_count'], 4)
        self.assertEqual({item['path'] for item in publishing.build_manifest(workspace)['files']},
                         {'index.html', 'scene.GB'})

    async def test_defold_effects_in_static_preview(self):
        from app.services.workflow import preview

        workspace = self.root / 'games' / ('4' * 32)
        workspace.mkdir(parents=True)
        names = ['hand.spinejson', 'hand.spinescene', 'hint.particlefx']
        for name in ['index.html', 'logic.lua', *names]:
            (workspace / name).write_text(name)
        staging = import_runtime.stage_build(workspace, {'output_dir': '', 'entry': 'index.html'})
        base = workspace / staging["docroot"]
        for name in names:
            self.assertEqual(preview.preview_file(base, name).read_text(), name)
        self.assertFalse((base / 'logic.lua').exists())

    async def test_zip_limits_and_bad_entries(self):
        self.assertEqual(imports.MAX_UPLOAD_BYTES, 500_000_000)
        for filename in ('game.rar', '../game.zip', 'game.js'):
            with self.assertRaises(ValueError):
                await self.upload(filename=filename)
        with patch.object(imports, 'MAX_UPLOAD_BYTES', 10), self.assertRaisesRegex(ValueError, '500 MB'):
            await self.upload()
        for files in ({'../evil.js': 'x'}, {'index.html': 'x', 'INDEX.html': 'y'}, {'a': 'x', 'a/b.js': 'x'}):
            with self.assertRaises(ValueError):
                await self.upload(archive_bytes(files))
        with self.assertRaisesRegex(ValueError, '损坏'):
            await self.upload(b'not-zip')

    def test_imported_stage_knows_when_platform_packages_the_result(self):
        """换皮模型只需交付实际文件，平台归档提示仅用于确实会生成源码 ZIP 的阶段。"""
        for stage, mode, readonly, packaged in (
            ("art", "standalone", False, True), ("code", "standalone", False, True),
            ("test", "workflow", False, True), ("art", "workflow", False, False),
            ("prototype", "standalone", False, False), ("test", "standalone", True, False),
        ):
            with self.subTest(stage=stage, mode=mode, readonly=readonly):
                run = {"stage": stage, "execution_mode": mode, "runtime_only": readonly,
                       "skill_paths": [], "prompt": "", "source_import": {"engine": "static-web"}}
                instructions, _ = build_run_prompts(run, {})
                self.assertEqual("releases/modified-project.zip" in instructions, packaged)

    async def test_unity_staging_headers_and_readonly_runtime_without_project_tests(self):
        """无用例的静态原包可以做真实浏览器取证；报告不改源文件，也不替代正式测试。"""
        from app.services import unity_web
        from app.services.workflow import preview, publishing, validation
        from app.services.workflow.report_backend import RuntimeReportBackend

        files = {'index.html': '<iframe src="game/index.html"></iframe>', 'game/index.html': '<canvas></canvas>',
                 'game/core.wasm.unityweb': b'k\x8d\x00UnityWeb Compressed Content (brotli)',
                 'game/core.framework.js.unityweb': b'\x1f\x8b\x08example', 'game/scene.data.UNITYWEB': b'raw asset',
                 '.htaccess': 'AddEncoding br .unityweb', 'docs/input.json': '{}'}
        upload = await self.upload(archive_bytes(files))
        workspace = self.root / 'games' / ('b' * 32)
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, 'mcp:alice', {'upload_id': upload['upload_id'], 'project_root': ''},
                                       workspace, workspace.name)
        run = {'stage': 'test', 'execution_mode': 'standalone', 'runtime_only': True,
               'project_id': workspace.name, 'source_import': settings, 'events': []}
        self.assertFalse(import_tools.delivers_source_archive(run))
        backend = RuntimeReportBackend(workspace, import_runtime.import_record(workspace)['files'])
        for name in ('/index.html', '/docs/input.json', '/evidence/check.json', '/.game-agent/build/index.html'):
            self.assertTrue(backend.write(name, '拒绝写入').error)
            self.assertTrue(backend.edit(name, 'a', 'b').error)
        for name in ('/workflow/test.md', '/docs/current.json'):
            self.assertIsNone(backend.write(name, '允许写入').error)

        async def browser(folder, args):
            plan = json.loads(args[-1])
            self.assertFalse((folder / 'scripts/import-check.mjs').exists())
            (folder / 'evidence').mkdir(exist_ok=True)
            views = [{'name': v, 'status': 200} for v in ('desktop', 'mobile')]
            (folder / plan['report']).write_text(json.dumps({'passed': True, 'views': views}))
            return {'exit_code': 0, 'output': '浏览器已运行'}

        tools = import_tools.create_import_tools(self.root, workspace, run,
            lambda kind, _, data: run['events'].append({'type': kind, 'data': data}))
        inspect = next(t for t in tools if t.name == 'inspect_import_runtime')
        with patch.object(import_runtime, 'execute', browser):
            result = json.loads(await inspect.ainvoke({'entries': ['game/index.html']}))
        self.assertEqual([item['entry'] for item in result['entries']], ['index.html', 'game/index.html'])
        self.assertEqual(result['exit_code'], 0)
        root = import_runtime.build_directory(workspace)
        self.assertEqual((root / '.htaccess').read_text(), files['.htaccess'])
        with self.assertRaises(ValueError):
            preview.preview_file(root, '.htaccess')
        for name, mime, encoding in [('core.wasm.unityweb', 'application/wasm', 'br'),
                                     ('core.framework.js.unityweb', 'application/javascript', 'gzip'),
                                     ('scene.data.UNITYWEB', 'application/octet-stream', None)]:
            file = preview.preview_file(root, 'game/' + name)
            self.assertEqual(file.read_bytes(), files['game/' + name])
            headers = unity_web.response_headers(file)
            self.assertEqual((headers['Content-Type'], headers.get('Content-Encoding')), (mime, encoding))
        self.assertIn('game/core.wasm.unityweb', [item['path'] for item in publishing.build_manifest(workspace)['files']])
        (workspace / 'docs/current.json').write_text('{"checked":true}')
        validation.verify_validation_evidence(run, workspace)
        with self.assertRaises(ValueError):
            validation.verify_validation_evidence({**run, 'runtime_only': False}, workspace)
        (workspace / 'game/core.wasm.unityweb').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, '只读试玩的游戏文件发生变化'):
            validation.verify_validation_evidence(run, workspace)

    async def test_standalone_build_checks_original_sdk_and_private_deployment_files(self):
        """以源码根目录构建时，原广告可以保留，漏资源、伪造广告和私有文件引用必须失败。"""
        from app.services.workflow import preview, publishing

        ad = 'https://cdn.example/sdk/adsdk_1.8.js?version=1'
        tag = f'<script src="{ad}"></script>'
        originals = {'index.html': '<a href="play.html">游戏入口</a>', 'play.html': tag,
                     'engine.js': 'window.started = true', '.htaccess': '配置', '_headers': '响应头',
                     'README.md': '随包说明', '.gitignore': 'node_modules'}
        receipt = await self.upload(archive_bytes({'game/' + k: v for k, v in originals.items()}))
        workspace = self.root / 'games' / ('a' * 32)
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, 'mcp:alice',
            {'upload_id': receipt['upload_id'], 'project_root': 'game', 'entry': 'play.html'}, workspace, workspace.name)
        events = []
        run = {'stage': 'code', 'source_import': settings, 'execution_mode': 'standalone'}
        tools = import_tools.create_import_tools(self.root, workspace, run,
                                                lambda kind, _, data: events.append((kind, data)))
        validate = next(tool for tool in tools if tool.name == 'validate_imported_project')
        # 测试在构建前也能独立运行，工具不会把缺少暂存目录记成单元测试失败。
        (workspace / 'tests').mkdir()
        (workspace / 'tests/game.test.mjs').write_text("import test from 'node:test'; test('用例', () => {})")
        unit = json.loads(await validate.ainvoke({'action': 'test'}))
        self.assertEqual(unit['exit_code'], 0, unit)
        self.assertNotIn('build_sha256', unit)

        page = workspace / 'play.html'
        page.write_text(tag + '<script src="./engine.js"></script>')
        (workspace / 'tools').mkdir()
        (workspace / 'tools/reskin.mjs').write_text("import fs from 'node:fs'")
        built = json.loads(await validate.ainvoke({'action': 'build'}))
        self.assertEqual(built['exit_code'], 0, built)
        self.assertEqual(built['staging']['private_companions'], 3)
        self.assertEqual(built['original_ad_scripts'], [
            {'page': name, 'url': ad.split('?')[0]} for name in ('index.html', 'play.html')])
        base = import_runtime.build_directory(workspace)
        self.assertFalse((base / 'tools').exists())
        self.assertFalse((base / '.gitignore').exists())
        for private in ('.htaccess', '_headers', 'README.md'):
            self.assertEqual((base / private).read_text(), originals[private])
            with self.assertRaises(ValueError):
                preview.preview_file(base, private)
        public = publishing.build_manifest(workspace, validate_links=False)['files']
        self.assertEqual({item['path'] for item in public}, {'engine.js', 'play.html', 'index.html'})
        with self.assertRaisesRegex(ValueError, '远程资源'):
            publishing.build_manifest(workspace)

        cases = [tag + '<script src="missing.js"></script>', tag.replace('cdn.example', 'other.example'),
                 tag.replace('version=1', 'version=2'), tag.replace('adsdk_1.8.js', 'core.js'),
                 f'<img src="{ad}">', tag + f'<iframe src="{ad}"></iframe>', '<img src="_headers">']
        for content in cases:
            with self.subTest(html=content):
                page.write_text(content)
                result = json.loads(await validate.ainvoke({'action': 'build'}))
                self.assertEqual(result['exit_code'], 1, result)
                self.assertIn('网页构建检查失败', result['output'])
                self.assertEqual(events[-1], ('validation_completed', result))
        page.write_text('<script src="engine.js"></script>')
        (workspace / 'other.html').write_text(tag)
        self.assertEqual(json.loads(await validate.ainvoke({'action': 'build'}))['exit_code'], 1)

    async def test_reimported_cli_tools_stay_in_source_and_browser_tools_still_build(self):
        """同事下载的完整工程 ZIP 可再次导入；同在 tools/ 的浏览器代码继续随游戏运行。"""
        fixtures = {'index.html': '<script src="tools/web/game.js"></script>',
                    'tools/reskin/reskin.mjs': '#!/usr/bin/env node\nimport fs from "node:fs";',
                    'tools/reskin/helpers.mjs': 'import {createHash} from "node:crypto";',
                    'tools/reskin/source.json': '{}', 'tools/web/game.js': 'window.ready = true;',
                    'tools/web/check.cjs': 'require("node:fs");'}
        receipt = await self.upload(archive_bytes(fixtures))
        workspace = self.root / 'games' / ('b' * 32)
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, 'mcp:alice', {'upload_id': receipt['upload_id']},
                                       workspace, workspace.name)
        run = {'stage': 'code', 'execution_mode': 'standalone', 'source_import': settings}
        tools = import_tools.create_import_tools(self.root, workspace, run, lambda *args: None)
        validate = next(tool for tool in tools if tool.name == 'validate_imported_project')
        result = json.loads(await validate.ainvoke({'action': 'build'}))
        self.assertEqual(result['exit_code'], 0, result)
        staged = import_runtime.build_directory(workspace)
        self.assertEqual({f.relative_to(staged).as_posix() for f in staged.rglob('*') if f.is_file()},
                         {'index.html', 'tools/web/game.js'})
        for name, contents in fixtures.items():
            self.assertEqual((workspace / name).read_text(), contents)

    def test_explicit_user_intent_only(self):
        for value in ('基于上传工程来开发，增加关卡', '在上传的源码基础上修改玩法', '用上传的项目换皮',
                      '把上传的游戏工程修改一下', '根据上传工程继续开发', 'modify the uploaded game project'):
            self.assertTrue(imports.explicit_import_intent(value), value)
        self.assertTrue(imports.explicit_import_intent('基于上传工程来开发，不要修改logo和原动画'))
        for value in ('上传一个工程供参考', '不要基于上传工程来开发', '不基于上传工程开发',
                      '不是基于上传工程来开发', '制作一个像上传游戏的游戏', '上传工程只供参考，不要修改',
                      '上传项目的修改日志仅用于参考', None):
            self.assertFalse(imports.explicit_import_intent(value), value)

    async def test_sandbox_cannot_read_host_secret(self):
        workspace = self.root / 'sandbox'
        workspace.mkdir()
        secret = self.root / 'secret.txt'
        secret.write_text('不能读取的内容')
        script = "const fs=require('fs'); if(fs.existsSync(process.argv[1])) process.exit(9); console.log(process.env.LLM_API_KEY || '隔离通过')"
        with patch.dict('os.environ', {'LLM_API_KEY': 'host-secret'}):
            result = await import_runtime.execute(workspace, ['node', '-e', script, str(secret)])
        self.assertEqual(result['exit_code'], 0, result)
        self.assertNotIn('host-secret', result['output'])
        self.assertIn('隔离通过', result['output'])

    async def test_baseline_and_preserved_file_gate(self):
        receipt = await self.upload()
        workspace = self.root / 'games' / ('2' * 32)
        workspace.mkdir(parents=True)
        selection = {'upload_id': receipt['upload_id'], 'project_root': 'demo', 'preserve_paths': ['.gitignore']}
        settings = imports.materialize(self.root, 'mcp:alice', selection, workspace, workspace.name)
        run = {'project_id': workspace.name, 'stage': 'code', 'source_import': settings}
        with self.assertRaisesRegex(ValueError, '基线'):
            import_tools.verify_import_result(self.root, workspace, run)
        # 此单测仅检查门禁；真实原版浏览器执行在端到端验收中覆盖。
        record_path = imports.storage(self.root) / 'baselines' / (workspace.name + '.json')
        record = json.loads(record_path.read_text())
        record['runtime_baseline'] = {'ready': True}
        record_path.write_text(json.dumps(record))
        import_tools.verify_import_result(self.root, workspace, run)
        (workspace / '.gitignore').write_text('改坏了用户保护的配置')
        with self.assertRaisesRegex(ValueError, '原样保留'):
            import_tools.verify_import_result(self.root, workspace, run)

    async def test_resumed_link_delivery_runs_only_missing_checks_for_current_sources(self):
        dist = self.root / "dist"
        dist.mkdir()
        (dist / "index.html").write_text("<h1>试玩</h1>")
        current = import_tools.source_fingerprint(self.root)
        digest = import_tools.build_manifest(self.root)["sha256"]
        build = {"attempt": 2, "command": "import:build", "source_before": current, "source_after": current,
                 "exit_code": 0, "build_sha256": digest}
        validator = SimpleNamespace(name="validate_imported_project", ainvoke=AsyncMock(return_value=json.dumps(build)))
        run = {"attempt": 2, "stage": "code", "link_pipeline": True, "source_import": {"engine": "npm-web"},
               "production_profile": {"framework": {"required_validations": ["import:build", "import:test", "import:check"]}}, "events": [
            {"type": "validation_completed", "data": build},
            {"type": "validation_completed", "data": {**build, "command": "import:test", "attempt": 1}}]}
        await import_tools.complete_import_validations([validator], run, self.root)
        self.assertEqual([call.args[0]["action"] for call in validator.ainvoke.await_args_list], ["test", "check"])
        validator.ainvoke.reset_mock()
        build["exit_code"] = 1
        with self.assertRaisesRegex(ValueError, "恢复尝试.*import:build 退出码 1"):
            await import_tools.complete_import_validations([validator], run, self.root)
        validator.ainvoke.assert_not_awaited()

    async def test_link_pipeline_requires_player_input_and_changes_within_each_stage(self):
        receipt = await self.upload()
        workspace = self.root / "games" / ("8" * 32)
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, "mcp:alice", {"upload_id": receipt["upload_id"], "project_root": "demo"},
                                       workspace, workspace.name)
        record_path = imports.storage(self.root) / "baselines" / f"{workspace.name}.json"
        record = json.loads(record_path.read_bytes())
        record_path.write_text(json.dumps({**record, "runtime_baseline": {"ready": True}}))
        run = {"project_id": workspace.name, "stage": "prototype", "source_import": settings,
               "link_pipeline": True, "events": [], "initial_snapshot": record["files"]}
        with self.assertRaisesRegex(ValueError, "实际操作"):
            import_tools.verify_import_result(self.root, workspace, run)
        run["events"].append({"type": "import_gameplay_probed", "data": {"exit_code": 0, "player_inputs": ["press"]}})
        import_tools.verify_import_result(self.root, workspace, run)
        # 换皮改动不能同时充当下一阶段新增关卡的交付。
        run["stage"] = "art"
        with self.assertRaisesRegex(ValueError, "游戏文件变更"):
            import_tools.verify_import_result(self.root, workspace, run)
        page = workspace / "index.html"
        page.write_text('<html lang="zh"><style>body{background:navy}</style><button>继续</button></html>')
        import_tools.verify_import_result(self.root, workspace, run)
        run.update(stage="code", initial_game_files={"index.html": hashlib.sha256(page.read_bytes()).hexdigest()})
        with self.assertRaisesRegex(ValueError, "游戏文件变更"):
            import_tools.verify_import_result(self.root, workspace, run)

    async def test_development_baseline_preserves_failure_and_still_requires_final_check(self):
        receipt = await self.upload()
        workspace = self.root / 'games' / ('5' * 32)
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, 'mcp:alice', {'upload_id': receipt['upload_id'], 'project_root': 'demo'},
                                       workspace, workspace.name)
        async def execute(_workspace, args, **kwargs):
            if args[-1] != '/opt/game-agent/browser-check.mjs':
                return {'exit_code': 0, 'output': '已执行'}
            evidence = workspace / 'evidence'
            evidence.mkdir(exist_ok=True)
            views = [{'name': view, 'errors': ['未处理的 SDK 异常'], 'warnings': [{'kind': 'external_ad_sdk'}]}
                     for view in ('desktop', 'mobile')]
            (evidence / 'import-browser.json').write_text(json.dumps({'passed': False, 'views': views}))
            return {'exit_code': 20, 'output': '原工程有未处理的异常'}

        run = {'stage': 'code', 'project_id': workspace.name, 'source_import': settings}
        with patch.object(import_runtime, 'execute', execute):
            result = await import_runtime.prepare_environment(self.root, workspace, workspace.name, settings)
            self.assertFalse(result['ready'])
            self.assertTrue(result['development_ready'])
            self.assertEqual(len(result['warnings']), 2)
            self.assertTrue((workspace / result['browser_report']).is_file())
            import_tools.verify_import_result(self.root, workspace, run)
            events = []
            tools = import_tools.create_import_tools(self.root, workspace, run, lambda *event: events.append(event))
            validate = next(tool for tool in tools if tool.name == 'validate_imported_project')
            check = json.loads(await validate.ainvoke({'action': 'check'}))
            self.assertNotEqual(check['exit_code'], 0)
            self.assertEqual(events[-1][2]['exit_code'], 20)

    async def test_symlink_and_reserved_output_rejected(self):
        receipt = await self.upload()
        workspace = self.root / 'games' / ('3' * 32)
        workspace.mkdir(parents=True)
        selection = {'upload_id': receipt['upload_id'], 'project_root': 'demo', 'output_dir': '.game-agent/build'}
        with self.assertRaisesRegex(ValueError, '保留目录'):
            imports.materialize(self.root, 'mcp:alice', selection, workspace, workspace.name)
        selection['output_dir'] = ''
        imports.materialize(self.root, 'mcp:alice', selection, workspace, workspace.name)
        (workspace / 'escape').symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            imports.changes(self.root, workspace.name, workspace)
        # 隔离脚本创建的隐藏平台目录链接，也不能被宿主暂存步骤跟随。
        (workspace / '.game-agent').symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            import_runtime.stage_build(workspace, {'output_dir': '', 'entry': 'index.html'})

    async def test_source_archive_over_normal_artifact_limit_is_downloadable(self):
        receipt = await self.upload()
        project_id = '4' * 32
        workspace = self.root / 'games' / project_id
        workspace.mkdir(parents=True)
        settings = imports.materialize(self.root, 'mcp:alice',
            {'upload_id': receipt['upload_id'], 'project_root': 'demo'}, workspace, project_id)
        baseline_path = imports.storage(self.root) / 'baselines' / (project_id + '.json')
        baseline = json.loads(baseline_path.read_text())
        baseline['runtime_baseline'] = {'ready': True}
        baseline_path.write_text(json.dumps(baseline))
        (workspace / 'asset.bin').write_bytes(random.Random(0).randbytes(6_000_000))
        run = {'id': '5' * 32, 'project_id': project_id, 'stage': 'test', 'source_import': settings, 'events': []}
        changes = import_tools.verify_import_result(self.root, workspace, run)
        import_tools.write_import_archive(workspace, changes, store=self.root / 'state', settings=settings)
        with patch.object(engine, 'STORE', self.root / 'state'):
            engine.save('runs', run)
            artifacts = engine.collect_artifacts(run['id'], workspace, {})
            archive = next(item for item in artifacts if item['path'] == 'releases/modified-project.zip')
            self.assertGreater(archive['size'], 5_000_000)
            stored = engine.STORE / 'artifacts' / run['id'] / archive['path']
            with zipfile.ZipFile(stored) as delivered:
                self.assertEqual(len(delivered.read('asset.bin')), 6_000_000)
                self.assertIn('.gitignore', delivered.namelist())
