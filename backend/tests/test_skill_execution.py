"""自动路由到真实读取工具的集成回归；模型调用用等待任务隔离。"""
import asyncio
import hashlib
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services import knowledge, production_library
from app.services.workflow import engine, run_requests, skill_routing
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.skill_routing import GENERAL, ART, ART_STYLE, H5_RESKIN, COCOS, HARVEST
from app.services.workflow.tools import create_workflow_tools


class SkillExecutionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.patches = [patch.object(engine, 'ROOT', self.root), patch.object(engine, 'STORE', self.root / 'state'),
                        patch.object(engine, 'KNOWLEDGE_DIR', self.root / 'knowledge'),
                        patch.object(knowledge, 'KNOWLEDGE_DIR', self.root / 'knowledge'),
                        patch.object(engine, 'execute_run', self.hold)]
        for item in self.patches:
            item.start()
        knowledge._sync_cache.clear()
        production_library.import_production_library()
        for relative in [GENERAL, ART, ART_STYLE, H5_RESKIN, COCOS]:
            path = engine.KNOWLEDGE_DIR / 'skill/docs' / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f'---\nname: {path.parent.name}\ndescription: 临时夹具能力\nmetadata:\n  version: "1.0"\n---\n# 固定版本规范\n以实际资料和当前阶段执行。', encoding='utf-8')
        resource = engine.KNOWLEDGE_DIR / 'skill/docs/casual-game-production/references/guide.md'
        resource.parent.mkdir()
        resource.write_text('参考正文第一版', encoding='utf-8')
        self.project = engine.create_project('合成玩法', {'idea': '拖拽合成'}, 'games/demo', [], 'merge', 'canvas-web')

    async def asyncTearDown(self):
        tasks = list(engine.WORKERS.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        engine.WORKERS.clear()
        for item in reversed(self.patches):
            item.stop()
        knowledge._sync_cache.clear()
        self.temporary.cleanup()

    async def hold(self, *args, **kwargs):
        """防止集成测试触发外部模型；其余路径均执行正式实现。"""
        await asyncio.Event().wait()

    async def start(self, **body):
        route = {"target": "prototype", "categories": ["analysis"]}
        return engine.start_run(self.project["id"], "prototype", task_route=route, execution_mode="standalone", **body)

    def tools(self, run):
        return {tool.name: tool for tool in create_workflow_tools(
            root=self.root, knowledge_dir=engine.KNOWLEDGE_DIR,
            workspace=engine.resolve_workspace(self.project['workspace']), run=run,
            emit=lambda kind, message, data: engine.event(run['id'], kind, message, data),
            load_run=lambda: engine.load('runs', run['id']),
            skill_input_dir=engine.STORE / 'inputs' / run['id'] / 'skills')}

    async def test_preview_is_read_only_and_stage_sensitive(self):
        project_file = engine.STORE / 'projects' / f'{self.project["id"]}.json'
        before = project_file.read_bytes()
        plan = skill_routing.plan_skill_selection(
            self.project, "art", "对现有 Canvas 工程换皮", engine.list_skills(),
            task_route={"categories":["art"]})
        self.assertEqual(plan["selected_paths"], [])
        self.assertLessEqual(len(plan["recommended_paths"]), 3)
        self.assertIn(H5_RESKIN, plan["recommended_paths"])
        self.assertNotIn(COCOS, plan["recommended_paths"])
        self.assertEqual(plan["context"]["genre_id"], "merge")
        self.assertEqual(project_file.read_bytes(), before)
        self.assertFalse((engine.STORE / 'inputs').exists())
        self.assertFalse((engine.STORE / 'runs').exists())

    async def test_start_read_gate_and_resume_keep_frozen_entry_and_resources(self):
        run = await self.start(request_id='freeze-1', skill_paths=[GENERAL], excluded_skill_paths=[COCOS])
        self.assertEqual(run['skill_paths'], [GENERAL])
        with self.assertRaisesRegex(ValueError, '未实际读取'):
            engine.verify_skill_reads(run)
        tools = self.tools(run)
        entry = engine.KNOWLEDGE_DIR / 'skill/docs' / GENERAL
        entry.write_text('# 最新版本不可混入运行', encoding='utf-8')
        resource = engine.KNOWLEDGE_DIR / 'skill/docs/casual-game-production/references/guide.md'
        resource.unlink()
        content = await tools['read_skill'].ainvoke({'path': GENERAL})
        self.assertIn('固定版本规范', content)
        self.assertEqual(await tools['read_skill_resource'].ainvoke({'path': 'casual-game-production/references/guide.md'}), '参考正文第一版')
        current = engine.load('runs', run['id'])
        engine.verify_skill_reads(current, engine.STORE / 'inputs' / run['id'] / 'skills')
        event = next(item for item in current['events'] if item['type'] == 'skill_read')
        self.assertEqual(event['data']['sha256'], hashlib.sha256(content.encode()).hexdigest())
        self.assertTrue(event['data']['frozen'])
        with self.assertRaises(ValueError):
            await tools['read_skill'].ainvoke({'path': COCOS})
        await engine.cancel_run(run['id'])
        with patch.object(run_requests, "plan_skill_selection", side_effect=AssertionError('恢复不能重选')), \
             patch.object(engine, 'freeze_skill_inputs', side_effect=AssertionError('恢复不能重建快照')):
            resumed = engine.resume_run(run['id'])
        self.assertEqual(resumed['skill_selection'], run['skill_selection'])
        self.assertEqual(resumed['skill_snapshot'], run['skill_snapshot'])
        self.assertEqual(await self.tools(resumed)['read_skill'].ainvoke({'path': GENERAL}), content)

    async def test_manual_empty_override_and_idempotency_preserve_intent(self):
        first = await self.start(request_id='manual-1', skill_mode='manual', skill_paths=[])
        self.assertEqual(first['skill_paths'], [])
        duplicate = await self.start(request_id='manual-1', skill_mode='manual', skill_paths=[])
        self.assertEqual(first['id'], duplicate['id'])
        with self.assertRaises(ValueError):
            await self.start(request_id="manual-1", skill_mode="auto")
        await engine.cancel_run(first['id'])
        second = await self.start(skill_paths=[ART_STYLE], excluded_skill_paths=[GENERAL])
        self.assertEqual(second['skill_paths'], [ART_STYLE])
        self.assertEqual(second['skill_selection']['items'][0]['source'], 'manual')

    async def test_retry_uses_original_run_even_after_library_changes(self):
        first = await self.start(request_id='auto-1', skill_paths=[GENERAL])
        (engine.KNOWLEDGE_DIR / 'skill/docs' / GENERAL).unlink()
        again = await self.start(request_id='auto-1', skill_paths=[GENERAL])
        self.assertEqual(again['id'], first['id'])
        self.assertEqual(again['skill_snapshot'], first['skill_snapshot'])

    async def test_gate_rejects_wrong_hash_partial_read_and_tampered_archive(self):
        run = await self.start(skill_paths=[GENERAL])
        snapshot = run['skill_snapshot'][0]
        for overrides in [{'sha256': '错误哈希'}, {'end': 1}, {'frozen': False}, {'offset': False}]:
            data = {'path': GENERAL, 'sha256': snapshot['sha256'], 'offset': 0,
                    'end': snapshot['total_chars'], 'frozen': True, **overrides}
            with self.assertRaisesRegex(ValueError, '未实际读取'):
                engine.verify_skill_reads({**run, 'events': [{'type': 'skill_read', 'data': data}]})
        await self.tools(run)['read_skill'].ainvoke({'path': GENERAL})
        archive = engine.STORE / 'inputs' / run['id'] / 'skills'
        (archive / GENERAL).write_text('篡改内容', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, '哈希'):
            engine.verify_skill_reads(engine.load('runs', run['id']), archive)

    async def test_prompt_only_sends_selected_paths_and_tool_boundaries(self):
        run = await self.start(skill_paths=[ART_STYLE])
        system, prompt = build_run_prompts(run, self.project)
        self.assertLessEqual(len(json.loads(prompt)['recommended_skills']), 3)
        self.assertNotIn('# 固定版本规范', system)
        self.assertIn('只用本轮工具', system)
        self.assertEqual(json.loads(prompt)['selected_skills'], run['skill_paths'])
        self.assertNotIn('skill_selection', json.loads(prompt))
        legacy = {**run}
        legacy.pop('skill_snapshot')
        legacy_system, _ = build_run_prompts(legacy, self.project, True)
        self.assertIn('历史运行', legacy_system)
        self.assertNotIn('本轮Skill已按品类', legacy_system)

    async def test_updated_company_entries_and_guidance_reach_real_frozen_tools(self):
        """正式来源包进入路由、快照和工具，确保新参考不仅能在知识库列出来。"""
        source = Path(__file__).resolve().parents[2] / 'ref/公司skill整合/game-reverse-engineering'
        shutil.copytree(source, engine.KNOWLEDGE_DIR / 'skill/docs/game-reverse-engineering', dirs_exist_ok=True)
        run = await self.start(prompt='已有 H5 原版还原并换皮，进行包体优化')
        self.assertEqual(run["skill_paths"], [])
        tools = self.tools(run)
        result = json.loads(await tools["find_skills"].ainvoke({"category": "art", "query": "换皮", "limit": 500}))
        self.assertLessEqual(len(result["items"]), 5)
        self.assertIn(H5_RESKIN, [item["path"] for item in result["items"]])
        for path in (HARVEST, H5_RESKIN):
            content = await tools["read_skill"].ainvoke({"path": path})
            self.assertTrue(content)
        for package, name in [(HARVEST, "h5-package-runtime-optimization.md"),
                              (H5_RESKIN, "intake-and-direction.md")]:
            path = str(Path(package).parent / "references" / name)
            expected = (engine.KNOWLEDGE_DIR / "skill/docs" / path).read_text(encoding="utf-8")
            content = await tools["read_skill_resource"].ainvoke({"path": path, "limit": 60000})
            self.assertEqual(content, expected[:60000])
        current = engine.load("runs", run["id"])
        engine.verify_skill_reads(current, engine.STORE / "inputs" / run["id"] / "skills")
        self.assertEqual(current["skill_snapshot"], [])

    async def test_optional_reads_freeze_once_and_obey_exclusions(self):
        run = await self.start(excluded_skill_paths=[ART])
        directory = engine.STORE / "inputs" / run["id"] / "skills"
        self.assertFalse((directory / ".optional").exists())
        tools = self.tools(run)
        results = json.loads(await tools["find_skills"].ainvoke({"category": "art"}))
        self.assertNotIn(ART, [item["path"] for item in results["items"]])
        with self.assertRaisesRegex(ValueError, "排除"):
            await tools["read_skill"].ainvoke({"path": ART})
        # 查到但尚未使用时可以获取新版本，实际读取一次后再删除也不会丢失。
        (engine.KNOWLEDGE_DIR / "skill/docs" / ART_STYLE).write_text("# 首读版本", encoding="utf-8")
        content, repeated = await asyncio.gather(*[
            tools["read_skill"].ainvoke({"path": ART_STYLE}) for _ in range(2)])
        self.assertEqual(content, "# 首读版本")
        self.assertEqual(content, repeated)
        (engine.KNOWLEDGE_DIR / "skill/docs" / ART_STYLE).unlink()
        self.assertEqual(await self.tools(run)["read_skill"].ainvoke({"path": ART_STYLE}), content)
        (directory / ".index.json").write_text("[]")
        with self.assertRaisesRegex(ValueError, "哈希"):
            await tools["find_skills"].ainvoke({})
