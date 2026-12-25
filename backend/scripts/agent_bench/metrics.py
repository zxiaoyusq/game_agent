"""按实际调用起止计量。工具时间包含排队，task 单列，避免重复计算子图耗时。"""

from collections import Counter
from contextvars import ContextVar
from hashlib import sha256
import json
from time import perf_counter

from langchain.agents.middleware import wrap_model_call, wrap_tool_call
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

from app.services.workflow import context_metrics, delegation


class LimitReached(RuntimeError):
    """已用完单轮推理额度。"""


class SimulatedTimeout(TimeoutError):
    """仅用于离线验证重试计数，不重试真实供应商请求。"""


def digest(obj) -> str:
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return sha256(raw.encode()).hexdigest()


def tokens(message: AIMessage) -> dict:
    """没有返回的用量保持为空。缓存命中与输入有重叠，不叠加到总用量。"""
    usage = message.usage_metadata or {}
    raw = message.response_metadata.get("token_usage") or message.response_metadata.get("usage") or {}
    detail = usage.get("input_token_details") or {}
    breakdown = raw.get("prompt_tokens_details") or raw.get("input_tokens_details") or {}

    def first(*values):
        return next((v for v in values if type(v) is int and v >= 0), None)

    return dict(input_tokens=first(usage.get("input_tokens"), raw.get("input_tokens"), raw.get("prompt_tokens")),
                output_tokens=first(usage.get("output_tokens"), raw.get("output_tokens"), raw.get("completion_tokens")),
                cache_read_tokens=first(detail.get("cache_read"), breakdown.get("cached_tokens"),
                                        raw.get("cache_read_input_tokens"), raw.get("prompt_cache_hit_tokens")),
                cache_write_tokens=first(detail.get("cache_creation"), raw.get("cache_creation_input_tokens")))


def peak(spans: list[dict]) -> int:
    """按半开时间区间扫描，结束和开始恰好同时时不算并行。"""
    edges = []
    for span in spans:
        start, duration = span["start_ms"], span["duration_ms"]
        if duration > 0:
            edges.extend([(start, 1), (round(start + duration, 4), -1)])
    active = maximum = 0
    for _, delta in sorted(edges):
        active += delta
        maximum = max(maximum, active)
    return maximum


class Meter:
    def __init__(self, live: bool, agents: int, limit: int, *, fail_read=False):
        self.live, self.agents, self.limit = live, agents, limit
        self.start = perf_counter()
        self.spans = []
        self.branches = {}
        self.signatures = {}
        self.tools = {}
        self.rejected = []
        self.failed_tools = set()
        self.reads = set()
        self.analysis = ContextVar("bench_analysis", default=None)
        self.calls = self.dispatched = 0
        self.pending = {}
        self.batches = []
        self.fail_read = fail_read

    def elapsed(self):
        return round((perf_counter() - self.start) * 1000, 4)

    def label(self, key):
        if not key:
            return "main"
        return self.branches.setdefault(key, f"c{len(self.branches) + 1}")

    def begin(self, kind, name, retry=False):
        entry = dict(kind=kind, name=name, scope=self.label(delegation.current.get()),
                     start_ms=self.elapsed(), retry=retry, status="error")
        self.spans.append(entry)
        return entry

    def finish(self, entry):
        entry["duration_ms"] = round(self.elapsed() - entry["start_ms"], 4)

    def lock_acquired(self, call_id):
        """文件守卫拿到锁后发出 tool_started，单独标记排队耗时。"""
        entry = self.pending.get(call_id)
        if entry:
            entry["queue_ms"] = round(self.elapsed() - entry["start_ms"], 4)

    def layers(self, allowed: set[str]):
        @wrap_model_call
        async def measure_model(request, handler):
            # 在模型输入适配之后计量，包含工具定义、历史和实际加载的技能。只保存长度和指纹。
            schemas = [convert_to_openai_tool(t) for t in request.tools]
            role = "child" if delegation.current.get() else "main"
            self.tools.setdefault(role, [tool["function"]["name"] for tool in schemas])
            signature = digest(schemas)
            if self.signatures.setdefault(role, signature) != signature:
                self.rejected.append("同一角色在本轮的工具定义发生变化")
            messages = ([request.system_message] if request.system_message else []) + request.messages
            sizes = context_metrics.estimate_request(messages, schemas)
            for attempt in range(2):
                if self.calls >= self.limit:
                    raise LimitReached("达到推理调用上限")
                self.calls += 1
                span = self.begin("model", "推理", retry=bool(attempt))
                span["estimated_input"] = sum(v for k, v in sizes.items() if k.startswith("estimated_"))
                span["estimated_output"] = 0
                try:
                    result = await handler(request)
                    msg = next(m for m in result.result if isinstance(m, AIMessage))
                    if count := sum(c["name"] == "task" for c in msg.tool_calls):
                        self.batches.append(count)
                    span["estimated_output"] = context_metrics.estimate_request([msg], [])["estimated_history_tokens"]
                    if self.live:
                        span["usage"] = tokens(msg)
                        actual = msg.response_metadata.get("model_name") or msg.response_metadata.get("model")
                        if isinstance(actual, str):
                            span["response_model"] = digest(actual)
                    span["status"] = "ok"
                    return result
                except SimulatedTimeout:
                    if self.live or attempt:
                        raise
                finally:
                    self.finish(span)

        @wrap_tool_call
        async def measure_tool(request, handler):
            call = request.tool_call
            name, key = call["name"], call["id"]
            scope = delegation.current.get()
            ticket = f"{scope}/{key}" if scope else key
            identity = (scope, name, digest(call["args"]))
            entry = self.begin("task" if name == "task" else "tool", name, identity in self.failed_tools)
            entry["ticket"] = digest(ticket)
            self.pending[ticket] = entry
            path = call["args"].get("file_path")
            path = path.removeprefix("/") if isinstance(path, str) else ""
            if path in allowed:
                entry["path"] = path
            token = self.analysis.set(ticket) if name == "eval" else None
            try:
                if self.fail_read and name == "read_skill":
                    self.fail_read = False
                    return ToolMessage(content="模拟一次临时读取错误", tool_call_id=key, name=name, status="error")
                # 所有臂使用相同工具定义，只有委派配额发生变化。对真实工具加工程文件白名单。
                reason = ""
                if name == "task":
                    self.dispatched += 1
                    if scope or self.dispatched > self.agents:
                        reason = "超出本轮委派范围"
                if name in {"write_file", "edit_file"}:
                    if path not in allowed:
                        reason = "写入超出任务路径范围"
                    elif (scope, path) not in self.reads:
                        reason = "修改前未由同一执行者成功读取目标文件"
                if reason:
                    self.rejected.append(reason)
                    return ToolMessage(content=reason, tool_call_id=key, name=name, status="error")
                result = await handler(request)
                if getattr(result, "status", None) != "error":
                    entry["status"] = "ok"
                    if name == "read_file" and path in allowed:
                        self.reads.add((scope, path))
                return result
            finally:
                if token is not None:
                    self.analysis.reset(token)
                self.finish(entry)
                self.pending.pop(ticket, None)
                if entry["status"] == "error":
                    self.failed_tools.add(identity)
                else:
                    self.failed_tools.discard(identity)

        return measure_model, measure_tool

    def report(self):
        models = [s for s in self.spans if s["kind"] == "model"]
        children = [s for s in models if s["scope"] != "main"]
        tools = [s for s in self.spans if s["kind"] == "tool"]
        usage = None
        if self.live:
            usage = {}
            for field in ("input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens"):
                values = [s.get("usage", {}).get(field) for s in models]
                # 某次缺报时，单次证据仍保留，拒绝把部分和冒充整轮数据。
                usage[field] = sum(values) if values and None not in values else None
        return dict(model_calls=len(models), tool_calls=len(tools), task_calls=self.dispatched,
                    tool_counts=dict(Counter(t["name"] for t in tools)), child_count=len(self.branches),
                    model_ms=round(sum(s["duration_ms"] for s in models), 3),
                    tool_ms=round(sum(s["duration_ms"] for s in tools), 3),
                    queue_ms=round(sum(s.get("queue_ms", 0) for s in tools), 3),
                    peak_models=peak(models), peak_children=peak(children),
                    model_retries=sum(s["retry"] for s in models), tool_retries=sum(s["retry"] for s in tools),
                    tool_errors=sum(s["status"] != "ok" for s in tools),
                    estimated=dict(input_tokens=sum(s["estimated_input"] for s in models),
                                   output_tokens=sum(s["estimated_output"] for s in models)),
                    task_batches=self.batches, usage=usage, spans=self.spans, tool_schemas=self.signatures,
                    tools_by_role=self.tools)
