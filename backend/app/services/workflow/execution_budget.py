"""单个阶段、单个里程碑的执行预算。只在检查点或下一次推理前决定是否继续。"""

import hashlib
import json
from collections import deque
from collections.abc import Callable
from time import monotonic

from langchain.agents.middleware import wrap_model_call
from langchain_core.messages import SystemMessage
from langgraph.config import get_config

from app.services.workflow import delegation
from app.services.workflow.event_payloads import compact_event
from app.services.workflow.search_budget import SearchBudget
from app.services.workflow.task_metrics import _timestamp, _usage_tokens


MAX_SEGMENTS = 3
MAX_SECONDS = 6 * 60 * 60
MAX_KNOWN_TOKENS = 50_000_000
STALL_SECONDS = 15 * 60
NO_PROGRESS_SECONDS = 30 * 60
MIN_LOOP_BATCHES = 6
SOFT_STEPS = {"prototype": 300, "art": 600, "test": 600}


class GraphBudgetExceeded(RuntimeError):
    """已用完本次授权的自动续跑额度，保留检查点等待显式恢复。"""


class GraphStalled(RuntimeError):
    """重复操作或持续没有可核验进展，不能让流水线无条件再试。"""


def step_limit(run: dict) -> int:
    """原型、美术和测试先按各自工作量提醒，硬上限沿用原配置。"""
    from app.services.workflow.recovery_validation import recovery_input

    if run.get("motion_required") and run.get("stage") == "test":
        return 600
    if not run.get("motion_required") and run.get("stage") == "code" and recovery_input(run):
        return 450
    return 1000


def _receipt(kind: str, data: dict) -> tuple | None:
    """文件回执按内容去重，验证按命令与输入去重。反复读文件、探查截图和更新待办不解锁续跑。"""
    if data.get("reused"):
        return None
    if (kind in {"file_written", "image_generated", "image_processed", "reference_asset_copied", "unity_assets_exported"}
            and data.get("path") and data.get("sha256")):
        return ("file", data.get("path"), data["sha256"])
    if (kind == "validation_completed" and data.get("exit_code") == 0 and data.get("command")
            and (data.get("source_after") or data.get("build_sha256"))):
        return ("validation", data["command"], data.get("source_after"), data.get("build_sha256"),
                data.get("scope_sha256"))
    if kind == "recovery_review_saved" and data.get("hashes"):
        return ("review", tuple(sorted(data["hashes"].items())))
    if kind == "milestone_submitted" and data.get("source_sha256") and data.get("report_sha256"):
        return ("milestone", data.get("index"), data["source_sha256"], data["report_sha256"])
    if kind == "skill_updated" and data.get("path") and data.get("sha256"):
        return ("skill", data["path"], data["sha256"])
    return None


def _checkpoint_step(state) -> int:
    return (getattr(state, "metadata", None) or {}).get("step", 0)


def _call_signature(call: dict) -> tuple[str, bytes]:
    """只保留目标摘要。长路径、列表末项和分页都参与比较，不保留正文、调用编号或提示词。"""
    keys = ("file_path", "path", "paths", "member", "asset", "portrait_asset", "source", "source_path",
            "destination", "directory", "action", "actions", "command", "entry", "entries", "viewport",
            "offset", "limit", "query", "pattern", "glob", "output_mode", "ignore_case", "max_count",
            "cases", "focus", "deduplicate", "patterns", "radius")
    args = call.get("args")
    target = {key: args[key] for key in keys if key in args} if isinstance(args, dict) else {}
    if target.get("offset") == 0:
        del target["offset"]
    return call["name"], hashlib.sha256(json.dumps(target, sort_keys=True).encode()).digest()


def _read_evidence(kind: str, data: dict) -> tuple | None:
    """平台核验过的资料按版本和实际读取范围去重。空页、复用和未核实的读取请求不计。"""
    if data.get("reused"):
        return None
    if kind in {"knowledge_read", "skill_read", "skill_resource_read", "reference_read",
                "reference_archive_read", "reference_archive_listed"}:
        start, end = data.get("offset", 0), data.get("end")
        if end is not None and end <= start:
            return None
        if kind == "reference_archive_listed" and data.get("archive_sha256") and end:
            return (kind, data["archive_sha256"], data.get("query"), start, end)
        path = data.get("path") or data.get("archive")
        if path and data.get("sha256"):
            return (kind, path, data.get("member"), data["sha256"], start, end)
    if kind == "asset_batch_read" and data.get("returned"):
        return (kind, data.get("tool"), data.get("directory"), data.get("offset"), data["returned"])
    if kind == "bundle_inspected" and data.get("returned") and data.get("sha256"):
        return (kind, data["sha256"], data.get("offset"), data.get("next_offset"))
    if kind == "original_motion_inspected" and data.get("sha256"):
        return (kind, data["sha256"])
    if kind == "original_motion_planned" and data.get("plan_sha256"):
        return (kind, data["plan_sha256"])
    if kind == "import_baseline_checked" and data.get("build_sha256") and (data.get("ready") or data.get("development_ready")):
        return (kind, data["build_sha256"])
    # 浏览器每次探查会换截图目录，不能把随机目录名当成新的验证对象。
    if data.get("exit_code") == 0:
        if kind == "art_preview_checked" and data.get("sha256"):
            portrait = (data.get("portrait") or {}).get("sha256")
            return (kind, data.get("entry"), data.get("asset"), data["sha256"], portrait)
        if kind == "import_gameplay_probed" and data.get("entry") and data.get("viewport"):
            return (kind, data["entry"], data["viewport"], (data.get("recovery_evidence") or {}).get("build_sha256"))
        if kind == "original_motion_probed" and data.get("build_sha256") and data.get("files"):
            return (kind, data["build_sha256"], (data.get("plan") or {}).get("plan_sha256"))
    return None


class ExecutionBudget:
    """把本次图与工具共用的事件回调包一层。只累积小型回执，不轮询完整运行历史。"""

    def __init__(self, run: dict, emit: Callable):
        self.emit = emit
        self.thread = run.get("checkpoint_thread_id", run["id"])
        self.attempt = run.get("attempt", 1)
        self.limit = step_limit(run)
        self.soft_limit = SOFT_STEPS.get(run.get("stage"), self.limit)
        self.started = self.last_progress = monotonic()
        self.tokens = 0
        self.segment = 0
        self.start_step = 0
        self.receipts = set()
        self.segment_receipts = 0
        # 续段必须先有产出，故一个图步额度足以覆盖两次产出间的全部模型批次。
        self.recent = deque(maxlen=self.limit)
        self.pending_reads = {}
        self.seen_evidence = set()
        self.last_evidence = None
        self.batches_since_evidence = 0
        self.warned = set()
        # 仅对有压缩脚本定位能力的静态包开发启用短周期限制。只读试玩和独立调研沿用原预算。
        self.search = SearchBudget() if (run.get("stage") in {"art", "code"} and not run.get("runtime_only")
                                        and (run.get("source_import") or {}).get("engine") == "static-web") else None
        self._restore_answers(run)

    def _restore_answers(self, run: dict) -> None:
        """同一轮的人机问答不能凭空多出自动续跑段。主动恢复的新轮次与新里程碑单独计量。"""
        if not run.get("pending_answers"):
            return
        active = False
        active_since = None
        for item in run.get("events", []):
            kind, data = item["type"], item.get("data") or {}
            if kind == "graph_segment_started":
                active = data.get("thread_id") == self.thread and data.get("attempt") == self.attempt
                if not active:
                    active_since = None
                    continue
                if active_since is None:
                    active_since = _timestamp(item.get("time"))
                if data["segment"] != self.segment:
                    self.segment_receipts = len(self.receipts)
                self.segment = data["segment"]
                self.start_step = data["segment_start_step"]
            elif kind == "human_input_requested" and active:
                stopped = _timestamp(item.get("time"))
                if active_since is not None and stopped is not None:
                    self.started -= max(0, stopped - active_since)
                active = False
                active_since = None
            elif active:
                self._observe(kind, data)
                if self.search and kind == "graph_update":
                    # 只在恢复时回放已归档的完整短回执，避免把截断后相同的前缀当作相同结果。
                    msg = data.get("message") or {}
                    content = msg.get("content")
                    if (msg.get("name") == "grep" and msg.get("type") == "tool" and msg.get("status") == "success"
                            and isinstance(content, str) and len(content) < 4000):
                        self.search.grep_result(data.get("subagent_id", ""), content)
        # 回答后重新计时，但保留已用额度及去重集合，旧读取和旧回执不能再次刷新时间。
        self.pending_reads.clear()
        self._reset_stall()

    def _reset_stall(self) -> None:
        """新产出或人工补充才重置两条计时，自动续段沿用原窗口。"""
        self.last_progress = monotonic()
        self.last_evidence = None
        self.recent.clear()
        self.batches_since_evidence = 0

    def __call__(self, kind: str, message: str, data: dict | None = None) -> None:
        if data is not None:
            data = delegation.scope_event(kind, data)
        self.emit(kind, message, data)
        self._observe(kind, data or {})

    def _observe(self, kind: str, data: dict) -> None:
        if self.search:
            self.search.observe(kind, data)
        if kind in {"model_completed", "image_usage_reported"}:
            self.tokens += _usage_tokens(data.get("usage")) or 0
            return
        if kind == "graph_update":
            self._observe_graph(data)
            return
        receipt = _receipt(kind, data)
        if receipt and receipt not in self.receipts:
            self.receipts.add(receipt)
            if self.search and data.get("reused_from_attempt") is None and (
                    kind != "validation_completed" or not data.get("source_before") or data["source_before"] == data.get("source_after")):
                self.search.progress(data.get("subagent_id", ""))
            self._reset_stall()
        elif kind == "assets_inspected" and not data.get("reused"):
            # 改变清单顺序或把相同素材重新分批，不是新证据。
            for asset in data.get("assets") or []:
                if asset.get("path") and asset.get("sha256"):
                    self._record_evidence((kind, asset["path"], asset["sha256"]))
        elif evidence := _read_evidence(kind, data):
            self._record_evidence(evidence)

    def _record_evidence(self, evidence: tuple) -> None:
        """首次取证仅延后无进展兜底，不清空第一遍扫描，也不充当自动续段的产出。"""
        if evidence not in self.seen_evidence:
            self.seen_evidence.add(evidence)
            self.last_evidence = monotonic()
            self.batches_since_evidence = 0

    def _observe_graph(self, data: dict) -> None:
        """模型一次声明整批工具，工具结果则按调用编号逐条返回；忽略中间件回放的历史消息。"""
        message = data.get("message")
        if not isinstance(message, dict):
            return
        if message.get("type") == "tool" and data.get("node") in {None, "tools"}:
            read = self.pending_reads.pop(message.get("tool_call_id"), None)
            if (not read or message.get("name") != read[0] or message.get("status") != "success"
                    or data.get("reused") or message.get("reused") or not message.get("content")):
                return
            # 原生读文件的行范围在结果里，归档后请求中的 offset/limit 会丢失。
            # 以相同的限长文本取摘要，换调用编号或放大 limit 却读到同一页都不算新证据。
            content = compact_event("graph_update", data)["message"]["content"]
            if read[0] == "read_file" and content.startswith("System reminder:"):
                return
            if read[0] in {"ls", "glob", "grep"} and content in {"No files found", "No matches found", "[]"}:
                return
            self._record_evidence((*read, hashlib.sha256(content.encode()).digest()))
            return
        if data.get("node") not in {None, "model"} or message.get("type") not in {None, "ai"}:
            return
        # 其他子图的读取可能仍在等待文件锁，其结果稍后才会到达。
        if not data.get("subagent_id"):
            self.pending_reads.clear()
        batch = []
        for call in message.get("tool_calls") or ():
            if not isinstance(call, dict) or not isinstance(call.get("name"), str):
                continue
            batch.append(_call_signature(call))
            # 原生文件工具没有独立的读取回执；普通参考文本的事件也在实际读取之前发出。
            if call["name"] in {"read_file", "read_reference", "ls", "glob", "grep", "inspect_original_motion"}:
                args = call.get("args")
                if isinstance(args, dict) and isinstance(call.get("id"), str):
                    self.pending_reads[call["id"]] = (call["name"], args.get("file_path") or args.get("path"))
        if batch:
            self.recent.append(tuple(sorted(batch)))
            self.batches_since_evidence += 1

    def _loop_period(self) -> int | None:
        """只比较以最新批次结尾的完整循环，至少六轮、两个周期，后一周期不能有首次取证。"""
        batches = list(self.recent)
        if len(batches) < MIN_LOOP_BATCHES:
            return None
        for period in range(1, min(len(batches) // 2, self.batches_since_evidence) + 1):
            if batches[-1] != batches[-1 - period]:
                continue
            length = max(MIN_LOOP_BATCHES, period * 2)
            if batches[-length:-period] == batches[-length + period:]:
                return period
        return None

    def _metrics(self) -> dict:
        return {"segment": self.segment, "max_segments": MAX_SEGMENTS, "step_limit": self.limit,
                "segment_start_step": self.start_step, "idle_seconds": int(monotonic() - self.last_progress),
                "known_tokens": self.tokens}

    def _stop(self, message: str, *, stalled: bool = False, exhausted: bool = False,
              idle_seconds: int | None = None) -> None:
        metrics = self._metrics()
        if exhausted:
            metrics["remaining_steps"] = 0
        if idle_seconds is not None:
            metrics["idle_seconds"] = idle_seconds
        self.emit("graph_budget_stopped", message, metrics)
        raise GraphStalled(message) if stalled else GraphBudgetExceeded(message)

    def _check_budget(self) -> None:
        # 在调用边界停下，不中途取消正在落盘的工具。网关没有用量回执时仍有时间和图步上限。
        now = monotonic()
        if now - self.started >= MAX_SECONDS or self.tokens >= MAX_KNOWN_TOKENS:
            self._stop("本次图执行已达到时间或 Token 预算，已保留检查点，请核对产物后再恢复")
        if now - self.last_progress >= STALL_SECONDS and (period := self._loop_period()):
            self._stop(f"连续 {STALL_SECONDS // 60} 分钟没有新产出或有效验证，最近的工具调用每 {period} 轮重复。"
                       "请核对目标路径与工具报错，明确下一项要保存或验证的成果后恢复。", stalled=True)
        # 不要求循环：即使每轮参数不同，失败、复用、待办和用量回报也不能无限延长执行。
        idle = now - (self.last_evidence if self.last_evidence is not None else self.last_progress)
        if idle >= NO_PROGRESS_SECONDS:
            self._stop(f"连续 {NO_PROGRESS_SECONDS // 60} 分钟未获得新产出、有效验证或新证据。"
                       "请核对最近的工具错误，补齐缺失资料或缩小任务范围后恢复。",
                       stalled=True, idle_seconds=int(idle))

    def start_segment(self, state, *, continuation: bool = False) -> int:
        """以已落盘的主图步为基准，续跑同一线程时图步不会从零重新开始。"""
        if not self.segment or continuation:
            self.segment += 1
            self.start_step = _checkpoint_step(state)
            self.segment_receipts = len(self.receipts)
        # 人工回答后的首次调度继续当前段，扣除已经走过的步数。
        self.warned.clear()
        remaining = self.limit - max(0, _checkpoint_step(state) - self.start_step)
        self._check_budget()
        self.emit("graph_segment_started", f"正在执行第 {self.segment}/{MAX_SEGMENTS} 段",
                  {**self._metrics(), "remaining_steps": max(0, remaining),
                   "thread_id": self.thread, "attempt": self.attempt})
        return max(1, remaining)

    def require_progress(self, state) -> None:
        """只从有待执行节点、已前进且本段产生新证据的检查点继续。"""
        self._check_budget()
        if self.segment >= MAX_SEGMENTS:
            self._stop(f"本次已执行 {self.segment} 段，达到图步上限，请核对产物后再恢复", exhausted=True)
        if not state.next or _checkpoint_step(state) <= self.start_step:
            self._stop("图步已耗尽，缺少可继续的有效检查点，未自动重启", exhausted=True)
        if len(self.receipts) <= self.segment_receipts or monotonic() - self.last_progress >= STALL_SECONDS:
            self._stop("图步已耗尽，本段没有近期新增的文件或验证证据，未自动续跑", exhausted=True)

    def _search_request(self, request):
        """子图与主图都检查搜索频率。工具列表和提示只改本次请求，不改检查点。"""
        scope = delegation.current.get()
        try:
            text, hidden, metrics = self.search.before_model(scope)
        except delegation.SearchExhausted as error:
            if scope:
                self("graph_budget_warning", "子任务反复调用已受限的搜索工具，已交回主任务", self._metrics())
                raise
            self._stop(str(error), stalled=True)
        if not text:
            return request
        if metrics:
            self("graph_budget_warning", text, {**self._metrics(), **metrics})
        tools = [tool for tool in request.tools
                 if (tool.get("name") if isinstance(tool, dict) else tool.name) not in hidden]
        return _with_hint(request.override(tools=tools), text)

    def middleware(self):
        """按本次请求调整工具和提示，保留工具调用顺序和检查点原文。"""
        @wrap_model_call
        async def guard_execution(request, handler):
            self._check_budget()
            if self.search:
                request = self._search_request(request)
            if delegation.current.get():
                # 子图共享本次运行的时间、用量和停滞检查，局部图步不触发主图收尾。
                return await handler(request)
            step = get_config().get("metadata", {}).get("langgraph_step")
            if type(step) is not int:
                return await handler(request)
            used = max(0, step - self.start_step)
            remaining = max(0, self.limit - used)
            if remaining <= self.limit // 10:
                reason = "收尾"
                text = f"本段剩余约 {remaining} 个图步。优先完成交付文件、必需验证和报告，不要开启无关探索。"
            elif used >= self.soft_limit:
                reason = "进度"
                text = "本阶段已达到预计工作量。停止重复探查，核对目标清单，先保存阶段成果与未完成项。"
            else:
                return await handler(request)
            if reason not in self.warned:
                self.warned.add(reason)
                self.emit("graph_budget_warning", text, {**self._metrics(), "remaining_steps": remaining})
            hint = text + "如实记录未完成项，不得把缺少证据的部分标记为通过。"
            return await handler(_with_hint(request, hint))

        return guard_execution


def _with_hint(request, hint: str):
    """兼容文本和分块系统消息，不改原始消息对象。"""
    system = request.system_message
    content = system.content if system else ""
    content = content + "\n" + hint if isinstance(content, str) else [*content, {"type": "text", "text": hint}]
    updated = system.model_copy(update={"content": content}) if system else SystemMessage(content=content)
    return request.override(system_message=updated)
