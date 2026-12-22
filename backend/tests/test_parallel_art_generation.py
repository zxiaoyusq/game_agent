"""用真实 DeepAgents 工具并发执行，仅替代付费的模型与图片网关。"""

import asyncio
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from deepagents import create_deep_agent
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage

from app.services import art_image
from app.services.workflow.production_tools import create_production_tools
from app.services.workflow.report_backend import WorkspaceBackend
from app.services.workflow.tools import create_tool_guard
from tests.test_production_tools import image_bytes


class BatchModel(FakeMessagesListChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


def generate(key, name, references=None):
    return {"id": key, "name": "generate_art_image", "type": "tool_call",
            "args": {"prompt": key, "destination": "assets/" + name, "reference_paths": references or []}}


class ParallelImageTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.workspace = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.files = WorkspaceBackend(self.workspace)
        self.events = []
        self.guard = create_tool_guard(self.files, self.emit)
        self.tools = {t.name: t for t in create_production_tools(self.workspace, {"stage": "art"}, self.emit)}
        self.provider = self.enterContext(patch.object(art_image, "generate", return_value=image_bytes()))
        self.edit = self.enterContext(patch.object(art_image, "edit", return_value=image_bytes()))

    def emit(self, *item):
        self.events.append(item)

    async def invoke(self, call):
        async def handler(request):
            return await self.tools[request.tool_call["name"]].ainvoke(request.tool_call)

        return await self.guard.awrap_tool_call(SimpleNamespace(tool_call=call), handler)

    async def test_graph_runs_two_requests_then_processes_the_completed_file(self):
        """第一对请求互等，验证并行不靠耗时阈值。第三张必须等空位，裁图必须等落盘。"""
        pair = asyncio.Event()
        active = peak = 0

        async def provider(**options):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            if active == 2:
                pair.set()
            await pair.wait()
            # 让其余图任务有机会进入等待队列。
            await asyncio.sleep(0)
            options["on_usage"]({"total_tokens": 5})
            active -= 1
            return image_bytes()

        self.provider.side_effect = provider
        calls = [generate(str(i), f"pic{i}.png") for i in range(3)]
        calls.append({"name": "process_art_image", "id": "crop", "type": "tool_call",
                      "args": {"source_path": "assets/pic2.png", "destination": "public/assets/detail.png",
                               "crop": [1, 1, 5, 5]}})
        model = BatchModel(responses=[AIMessage(content="", tool_calls=calls), AIMessage(content="处理完成")])
        graph = create_deep_agent(model=model, tools=list(self.tools.values()), middleware=[self.guard],
                                  backend=self.files, subagents=[])
        async with asyncio.timeout(8):
            result = await graph.ainvoke({"messages": [{"role": "user", "content": "生成三张图片并裁切"}]})
        replies = [msg for msg in result["messages"] if isinstance(msg, ToolMessage)]
        self.assertEqual([msg.status for msg in replies], ["success"] * 4, replies)
        self.assertEqual((self.provider.await_count, peak), (3, 2))
        events = [kind for kind, _, _ in self.events]
        self.assertEqual(events[:events.index("image_generated")].count("image_generation_started"), 2)
        self.assertEqual(events[:events.index("image_processed")].count("image_generated"), 3)
        request_ids = {data["call_id"] for kind, _, data in self.events if kind == "image_generation_started"}
        self.assertEqual(len(request_ids), 3)
        self.assertEqual(request_ids, {data["call_id"] for kind, _, data in self.events if kind == "image_usage_reported"})
        started = {data["call_id"]: data["destination"] for kind, _, data in self.events if kind == "image_generation_started"}
        saved = [data for kind, _, data in self.events if kind == "image_generated"]
        self.assertEqual({data["call_id"]: data["path"] for data in saved}, started)
        self.assertTrue(all(data["elapsed_seconds"] >= 0 for data in saved))
        self.assertTrue((self.workspace / "public/assets/detail.png").is_file())

    async def test_same_destination_is_refused_and_a_dependent_edit_waits_for_its_reference(self):
        started, release = asyncio.Event(), asyncio.Event()

        async def provider(**options):
            started.set()
            await release.wait()
            return image_bytes()

        self.provider.side_effect = provider
        async with asyncio.timeout(5), asyncio.TaskGroup() as group:
            original = group.create_task(self.invoke(generate("底图", "base.png")))
            await started.wait()
            duplicate = await self.invoke(generate("重复", "base.png"))
            dependent = group.create_task(self.invoke(generate("图标", "icon.png", ["assets/base.png"])))
            await asyncio.sleep(0)
            self.assertFalse(dependent.done())
            release.set()
        self.assertEqual((original.result().status, duplicate.status, dependent.result().status),
                         ("success", "error", "success"))
        self.provider.assert_awaited_once()
        self.edit.assert_awaited_once()
        self.assertEqual(self.edit.await_args.kwargs["references"][0].data, (self.workspace / "assets/base.png").read_bytes())
        self.assertFalse(any(kind == "tool_started" and data["call_id"] == "重复" for kind, _, data in self.events))

    async def test_cancellation_and_failure_release_both_paths_and_slots(self):
        """取消和网关失败不应留下文件或占用本轮之后的请求名额。"""
        started = asyncio.Event()

        async def blocked(**options):
            started.set()
            await asyncio.Event().wait()

        self.provider.side_effect = blocked
        async with asyncio.timeout(5):
            task = asyncio.create_task(self.invoke(generate("取消", "board.png")))
            await started.wait()
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
            self.provider.side_effect = RuntimeError("网关失败")
            failed = await self.invoke(generate("失败", "board.png"))
            self.assertEqual(failed.status, "error")
            self.assertFalse((self.workspace / "assets/board.png").exists())
            # 两个请求都能同时到达网关，才证明两次异常均未泄漏并发名额。
            both = asyncio.Barrier(2)

            async def retry(**options):
                await both.wait()
                return image_bytes()

            self.provider.side_effect = retry
            retries = await asyncio.gather(self.invoke(generate("重试", "board.png")),
                                           self.invoke(generate("新增", "token.png")))
        self.assertEqual([result.status for result in retries], ["success", "success"])
        self.assertEqual(sum(kind == "image_generated" for kind, _, _ in self.events), 2)

    async def test_motion_check_is_still_required_before_sending_an_image(self):
        self.guard = create_tool_guard(self.files, self.emit, link_stage="art", motion_events=[])
        denied = await self.invoke(generate("未检查", "board.png"))
        self.assertEqual(denied.status, "error")
        self.assertIn("inspect_original_motion", denied.content)
        self.provider.assert_not_awaited()
