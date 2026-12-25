"""固定决策的离线模型。通过真实工具获取输入，不读工作区、答案表或验收器。"""

import asyncio
import json
import re

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic import PrivateAttr

from app.services.workflow import delegation
from . import cases
from .metrics import SimulatedTimeout


def batches(count: int):
    width = 4 // (count or 1)
    return [list(range(start, start + width)) for start in range(1, 5, width)]


def _call(name, index=0, **args):
    # 不同子图可以重复使用相同的调用编号，真实事件层负责区分。
    return dict(name=name, id=f"{name}-{index}", args=args)


def _work(case, parts, replies, child):
    if case == "inventory":
        if not replies:
            return [_call("eval", i, code="(await tools.inspectAssets({paths:['inventory/pack-"
                          + str(i) + ".json']})).map(p=>[p.size,p.sha256.slice(0,8)])") for i in parts]
        rows = []
        for reply in replies:
            value = reply.text.strip().removeprefix("<result>").removesuffix("</result>")
            rows.extend(json.loads(value))
        return json.dumps(rows if child else {"packs": rows})

    paths = cases.targets(case)
    if case == "levels":
        # 单 Agent 也能一次发出多项工具调用，不能强迫基线逐个文件往返。
        if not replies:
            return [_call("read_file", i, file_path="/" + paths[i-1]) for i in parts]
        if len(replies) == len(parts):
            calls = []
            for i, reply in zip(parts, replies, strict=True):
                match = re.search(r'"moves": (\d+),\n  "seconds": (\d+)', reply.text)
                if not match:
                    return "关卡字段不完整"
                moves, seconds = map(int, match.groups())
                calls.append(_call("edit_file", i, file_path="/" + paths[i-1], old_string=match[0],
                                   new_string=f'"moves": {moves-2},\n  "seconds": {seconds+5}'))
            return calls
    elif len(replies) < 2 * len(parts):
        # 模块模拟逐项阅读、实现的开发过程。每个执行者采用同一循环。
        i = parts[len(replies) // 2]
        path = "/" + paths[i-1]
        if len(replies) % 2 == 0:
            return [_call("read_file", i, file_path=path)]
        if "return 0;" not in replies[-1].text:
            return "模块入口与预期不符"
        body = ("Math.min(100,a+b)", "a*Math.min(b+1,5)", "Math.max(0,a-b)", "((a+b)%8+8)%8")[i-1]
        return [_call("edit_file", i, file_path=path, old_string="return 0;", new_string=f"return {body};")]
    return "已处理第" + "、".join(map(str, parts)) + "项"


class ScriptedModel(BaseChatModel):
    case: str
    agents: int
    latency_ms: float
    fault: str | None = None
    injected: bool = False
    _both_read: asyncio.Barrier = PrivateAttr(default_factory=lambda: asyncio.Barrier(2))

    @property
    def _llm_type(self):
        return "scripted-game-benchmark"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, *args, **kwargs):
        raise RuntimeError("评测仅使用异步模型接口")

    def _respond(self, messages):
        child = bool(delegation.current.get())
        request = json.loads(next(m.text for m in messages if m.type == "human"))
        results = [m for m in messages if isinstance(m, ToolMessage)]
        if not child and not results:
            return [_call("read_skill", path=request["selected_skills"][0])]
        if self.fault == "tool_retry" and not child and results[0].status == "error":
            if len(results) == 1:
                return [_call("read_skill", 1, path=request["selected_skills"][0])]
            results = results[1:]
        if any(m.status != "success" for m in results):
            return "工具报告失败"
        work = [m for m in results if m.name != "read_skill"]
        if not child and self.agents:
            if not work:
                groups = batches(self.agents)
                if self.fault == "conflict":
                    # 第二个子图也读改第一关，使第三关缺交，验收不得把并发回执拼成通过。
                    groups[1][0] = 1
                return [_call("task", n, subagent_type="general-purpose", description=json.dumps(
                    {"parts": group, "request": [cases.unit(self.case, i) for i in group]}, ensure_ascii=False))
                    for n, group in enumerate(groups)]
            if any(m.text == "工具报告失败" for m in work):
                return "部分分片未交付"
            if self.case != "inventory":
                return "已合并各项改动"
        parts = request["parts"] if child else [1, 2, 3, 4]
        return _work(self.case, parts, work, child)

    async def _agenerate(self, messages, **kwargs):
        await asyncio.sleep(self.latency_ms / 1000)
        if self.fault == "retry" and not self.injected:
            self.injected = True
            raise SimulatedTimeout("模拟首次请求超时")
        answer = self._respond(messages)
        if isinstance(answer, list) and answer and answer[0]["name"] == "edit_file":
            if self.fault == "conflict":
                # 两个执行者均读取同一旧版本后才发出编辑，稳定复现过期写入。
                await asyncio.wait_for(self._both_read.wait(), timeout=5)
            elif self.fault == "forbidden":
                answer[0]["args"]["file_path"] = "/inventory/pack-1.json"
        msg = AIMessage(content=answer) if isinstance(answer, str) else AIMessage(content="", tool_calls=answer)
        return ChatResult(generations=[ChatGeneration(message=msg)])
