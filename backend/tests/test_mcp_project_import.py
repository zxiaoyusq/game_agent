"""完整 HTTP 上传与 MCP 工具契约：意图、归属、重试、500 MB 边界及独立工作区。"""
import asyncio
import hashlib
import io
import json
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from PIL import Image
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from app.services.workflow import engine
from app.services.workflow.codex_model import CodexChatModel
from tests import test_mcp
from tests.test_project_imports import archive_bytes


class MCPProjectImportTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    async def upload(self, token=None, filename='original.zip', content=None, url='/mcp/projects/upload', **headers):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url='http://testserver') as client:
            return await client.post(url, params={'filename': filename, 'request_id': 'original-upload'},
                headers={'Authorization': f'Bearer {token or self.token}', 'Content-Type': 'application/octet-stream', **headers},
                content=content if content is not None else archive_bytes())

    async def test_upload_discovery_import_and_same_request_retry(self):
        async with self.client() as client:
            info = await self.call(client, 'get_upload_info', kind='project')
            self.assertEqual(info['max_client_bytes'], 10 * 1024**3)
            self.assertEqual(info['max_bytes'], 500_000_000)
            self.assertEqual(info['allowed_suffixes'], ['.zip'])
            self.assertEqual(info['url'], 'http://127.0.0.1:8003/mcp/projects/upload')
            self.assertEqual(info['receipt_field'], 'upload_id')
            response = await self.upload(url=info['url'])
            self.assertEqual(response.status_code, 200, response.text)
            uploaded = response.json()
            self.assertEqual((await self.upload(url=info['url'])).json()['upload_id'], uploaded['upload_id'])
            inspection = await self.call(client, 'inspect_project_import', upload_id=uploaded['upload_id'])
            self.assertEqual(inspection['project_root'], 'demo')
            template = await self.call(client, 'query_catalog', kind='templates', id='existing-game-project')
            args = dict(request_id='import-project', name='原工程修改', brief='基于上传工程来开发，保留结构并增加计分',
                        source_import={'upload_id': uploaded['upload_id'], 'project_root': 'demo'},
                        production_plan=template['production_plan'])
            created = await self.call(client, 'create_project', **args)
            self.assertEqual(created['id'], (await self.call(client, 'create_project', **args))['id'])
            self.assertEqual(created['model_provider'], 'api-key')
            self.assertEqual(created['source_import']['sha256'], uploaded['sha256'])
            project = engine.load('projects', created['id'])
            workspace = self.root / project['workspace']
            self.assertEqual((workspace / 'index.html').read_text(), '<html><h1>原游戏</h1></html>')
            self.assertEqual(project['knowledge_paths'], [])
            self.assertEqual(project['production_profile']['framework']['required_validations'],
                             ['import:build', 'import:test', 'import:check'])
            self.assertEqual(engine.preview_location(project), (workspace / '.game-agent/build', 'index.html'))
            # 意图门禁只看用户正文；上传或选中模板都不能代替用户要求。
            args['request_id'] = 'reference-only'; args['brief'] = '这个附件仅供参考，开发一个新游戏'
            rejected = await client.call_tool('create_project', args, raise_on_error=False)
            self.assertTrue(rejected.is_error)
            args.pop('source_import'); args['brief'] = '基于上传工程来开发'
            rejected = await client.call_tool('create_project', args, raise_on_error=False)
            self.assertTrue(rejected.is_error)
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool('inspect_project_import', {'upload_id': uploaded['upload_id']}, raise_on_error=False)
            self.assertTrue(denied.is_error)

    async def test_upload_auth_format_size_and_invalid_zip(self):
        self.assertEqual((await self.upload(token='invalid')).status_code, 401)
        self.assertEqual((await self.upload(token=self.restricted_token)).status_code, 403)
        self.assertEqual((await self.upload(**{'Content-Length': '500000001'})).status_code, 413)
        self.assertEqual((await self.upload(filename='original.rar')).status_code, 409)
        self.assertEqual((await self.upload(content=b'not a zip')).status_code, 409)

    async def test_recover_receipt_by_zip_digest(self):
        from app.services.workflow import project_imports

        receipt = (await self.upload()).json()
        digest = receipt['sha256']
        async with self.client() as client:
            found = await self.call(client, 'get_upload_info', kind='project', sha256=digest.upper())
            self.assertEqual(found['matched_upload'], receipt)
            missing = await self.call(client, 'get_upload_info', kind='project', sha256='0' * 64)
            self.assertIsNone(missing['matched_upload'])
        self.assertIsNone(project_imports.find_upload_by_digest(self.root, 'mcp:another', digest))
        async with self.client(self.restricted_token) as client:
            denied = await client.call_tool('get_upload_info', {'kind': 'project', 'sha256': digest}, raise_on_error=False)
            self.assertTrue(denied.is_error)

    async def test_readonly_playtest_discovery_routing_and_scope(self):
        """同事用一句话选择原包试玩，不能用这套检查替代正式阶段。"""
        from app.services.workflow import model_runtime
        receipt = (await self.upload()).json()
        async with self.client() as client:
            project = await self.call(client, 'create_project', request_id='readonly-project', name='静态游戏',
                                      brief='基于上传工程来开发，只读验证原包',
                                      source_import={'upload_id': receipt['upload_id'], 'project_root': 'demo'})
            entry = engine.KNOWLEDGE_DIR / 'skill/docs/existing-game-iteration/SKILL.md'
            entry.parent.mkdir(parents=True)
            entry.write_text('按用户本次需求复核原工程')
            cap = await self.call(client, 'get_capabilities')
            self.assertIn('.unityweb', cap['import_runtime']['static_asset_suffixes'])
            self.assertIn('defold', cap['import_runtime']['engine_inspection']['engines'])
            self.assertFalse(cap['import_runtime']['defold_recovery']['auto_publish'])
            self.assertTrue(cap['import_runtime']['standalone_readonly_playtest'])
            args = {'project_id': project['id'], 'request_id': 'inspect', 'prompt': '只读试玩原包，给我报告'}
            reply = AIMessage(content='', tool_calls=[{'id': 'route', 'name': 'StandaloneDecision',
                'args': {'target': 'test', 'reason': '只需启动实测', 'runtime_only': True, 'skill_ids': []}}])
            with patch.object(model_runtime, 'create_api_model') as model:
                model.return_value.bind_tools.return_value.ainvoke = AsyncMock(return_value=reply)
                run = await self.call(client, 'start_standalone_task', **args)
                self.assertTrue(run['runtime_only'])
                self.assertEqual((run['stage'], run['execution_mode']), ('test', 'standalone'))
                self.assertEqual((await self.call(client, 'start_standalone_task', **args))['id'], run['id'])
            rejected = await client.call_tool('start_stage', {**args, 'request_id': 'formal', 'stage': 'test',
                                              'runtime_only': True}, raise_on_error=False)
            self.assertTrue(rejected.is_error)
            # 显式只读试玩走同一个副本入口，直接启动原检查工具并复用相同的提交。
            with patch.object(model_runtime, 'create_api_model', side_effect=AssertionError('显式阶段不需要分类')):
                explicit = {**args, 'request_id': 'inspect-explicit', 'stage': 'test', 'runtime_only': True}
                chosen = await self.call(client, 'start_standalone_task', **explicit)
                self.assertTrue(chosen['started'] and chosen['runtime_only'])
                self.assertEqual(chosen['execution_mode'], 'standalone')
                self.assertEqual((await self.call(client, 'start_standalone_task', **explicit))['id'], chosen['id'])

    async def test_independent_reskin_on_blocked_project_through_real_graph(self):
        """从 MCP 直达真实文件编辑、人工补充与 ZIP 交付。只替换模型推理，不改原项目或验收状态。"""
        skill = 'existing-game-iteration/SKILL.md'
        entry = engine.KNOWLEDGE_DIR / 'skill/docs' / skill
        entry.parent.mkdir(parents=True)
        entry.write_text('读取原贴图并交付实际修改。')
        def png(color):
            output = io.BytesIO()
            Image.new('RGB', (32, 32), color).save(output, 'PNG')
            return output.getvalue()

        original, candidate = png('red'), png('green')
        # 在真正的 MCP 导入和代理运行中验证长行定位。工具只读原件，交付包中的脚本应逐字节保持一致。
        script = '/*' + 'x' * 6000 + '*/const asset="crop.png", fallback="crop.png";'
        receipt = (await self.upload(content=archive_bytes({'index.html': '<img src="crop.png"><script src="app.js"></script>',
            'app.js': script, 'crop.png': original, 'skins/cane.png': candidate}))).json()
        manifest = {'assets': [{'path': 'crop.png', 'usage': '甘蔗贴图', 'source': '采用已有候选贴图',
                                'sha256': hashlib.sha256(candidate).hexdigest()}]}
        operations = [
            ('read_skill', {'path': skill}),
            ('inspect_bundle', {'file_path': '/app.js', 'patterns': ['crop.png']}),
            ('inspect_assets', {'paths': ['crop.png', 'skins/cane.png']}),
            ('request_user_input', {'question': '作物使用什么颜色？'}),
            ('replace_imported_texture', {'candidate': 'skins/cane.png', 'destination': 'crop.png',
                                          'expected_sha256': hashlib.sha256(original).hexdigest()}),
            ('inspect_assets', {'paths': ['crop.png']}),
            ('write_file', {'file_path': '/workflow/art-manifest.json', 'content': json.dumps(manifest)}),
            ('write_file', {'file_path': '/workflow/art.md', 'content': '已将作物贴图换为绿色。'}),
        ]
        async def artist(model, messages, **kwargs):
            # 分派和实际执行走同一个模型身份；分派只能返回一次结构化阶段选择。
            if [tool['function']['name'] for tool in model.tool_definitions] == ['StandaloneDecision']:
                decision = {'target': 'art', 'reason': '只替换作物贴图并保留动画', 'skill_ids': [0]}
                message = AIMessage(content='', tool_calls=[{'id': 'route', 'name': 'StandaloneDecision', 'args': decision}])
                return ChatResult(generations=[ChatGeneration(message=message)])
            finished = {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}
            if 'art-1' in finished:
                page = next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == 'art-1')
                self.assertEqual([m['offset'] for m in json.loads(page.text)['matches']],
                                 [script.index('crop.png'), script.rindex('crop.png')])
            calls = [{'id': f'art-{i}', 'name': name, 'args': args} for i, (name, args) in enumerate(operations)
                     if f'art-{i}' not in finished][:1]
            message = AIMessage(content='' if calls else '换皮已完成。', tool_calls=calls)
            model.event_callback("model_completed", "测试模型返回工具调用", {"tool_calls": calls})
            return ChatResult(generations=[ChatGeneration(message=message)])

        with patch.object(engine, 'execute_run', self.real_execute), patch.object(CodexChatModel, '_agenerate', artist), \
             patch.object(engine, 'inspect_runtime', AsyncMock(return_value={'available': True})):
            async with self.client() as client:
                project = await self.call(client, 'create_project', request_id='create-skin', name='独立换皮',
                    brief='基于上传工程来开发，只换皮', source_import={'upload_id': receipt['upload_id']})
                parent = engine.load('projects', project['id'])
                parent['pipeline'] = {'id': 'old', 'status': 'failed'}
                engine.save('projects', parent)
                arguments = {'request_id': 'skin-only', 'project_id': project['id'],
                             'prompt': '这个项目只换皮，保留原玩法和动画。', 'model_provider': 'codex-login'}
                run = await self.call(client, 'start_standalone_task', **arguments)
                self.assertTrue(run['started'])
                self.assertEqual((run['stage'], run['execution_mode']), ('art', 'standalone'))
                self.assertIn(skill, run['skill_paths'])
                self.assertEqual(run['id'], (await self.call(client, 'start_standalone_task', **arguments))['id'])
                await asyncio.wait_for(engine.WORKERS[run['id']], 20)
                paused = await self.call(client, 'get_run', run_id=run['id'])
                self.assertEqual(paused['status'], 'awaiting_input', paused['error'])
                await self.call(client, 'answer_questions', run_id=run['id'], request_id='answer-skin',
                                answers={paused['interrupts'][0]['id']: '绿色'})
                await asyncio.wait_for(engine.WORKERS[run['id']], 20)
                done = await self.call(client, 'get_run', run_id=run['id'])
                self.assertEqual(done['status'], 'completed', done['error'])
                self.assertFalse(done['requires_confirmation'])
                artifacts = await self.call(client, 'query_artifacts', run_id=run['id'])
                archive = next(item for item in artifacts['items'] if item['path'] == 'releases/modified-project.zip')
                # 外部同事只能使用结果里的认证链接，按真实交接过程下载并核对压缩包。
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app)) as http:
                    download = await http.get(archive['download_url'], headers={'Authorization': f'Bearer {self.token}'})
                self.assertEqual(download.status_code, 200)
                self.assertEqual(hashlib.sha256(download.content).hexdigest(), archive['sha256'])
                with zipfile.ZipFile(io.BytesIO(download.content)) as game:
                    self.assertEqual(game.read('crop.png'), candidate)
                    self.assertEqual(game.read('app.js'), script.encode())
                self.assertEqual((self.root / parent['workspace'] / 'crop.png').read_bytes(), original)
                updated = engine.load('projects', project['id'])
                self.assertEqual(updated.pop('remote_operations')[0]['route']['target'], 'art')
                self.assertEqual(updated, parent)
                self.assertTrue((await client.call_tool('publish_project', {'project_id': project['id'],
                    'request_id': 'publish-skin', 'slug': 'skin-demo'}, raise_on_error=False)).is_error)
