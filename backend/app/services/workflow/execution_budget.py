"""单个阶段、单个里程碑的执行预算。只在检查点或下一次推理前决定是否继续。"""

from collections import deque
from collections.abc import Callable
from time import monotonic

from langchain.agents.middleware import wrap_model_call
from langchain_core.messages import SystemMessage
from langgraph.config import get_config

from app.services.workflow.task_metrics import _timestamp, _usage_tokens


MAX_SEGMENTS = 3
MAX_SECONDS = 6 * 60 * 60
MAX_KNOWN_TOKENS = 50_000_000
STALL_SECONDS = 15 * 60
SOFT_STEPS = {"prototype": 300, "art": 600, "test": 600}


class GraphBudgetExceeded(RuntimeError):
    """已用完本次授权的自动续跑额度，保留检查点等待显式恢复。"""


class GraphStalled(RuntimeError):
    """重复操作持续没有可核验进展，不能让流水线无条件再试。"""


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
        return ("validation", data["command"], data.get("source_after"), data.get("build_sha256"))
    if kind == "recovery_review_saved" and data.get("hashes"):
        return ("review", tuple(sorted(data["hashes"].items())))
    return None


def _checkpoint_step(state) -> int:
    return (getattr(state, "metadata", None) or {}).get("step", 0)


def _batch_signature(message) -> tuple:
    """按工具名与目标识别重复调用，忽略每次变化的调用 ID。仅保留短片段，不记录文件正文。"""
    if not isinstance(message, dict):
        return ()
    keys = ("file_path", "path", "paths", "member", "asset", "source", "destination", "directory",
            "action", "command", "entry", "entries", "viewport", "offset", "query", "pattern")
    batch = []
    for call in message.get("tool_calls") or []:
        if not isinstance(call, dict) or not isinstance(call.get("name"), str):
            continue
        args = call.get("args") or {}
        target = tuple((k, str(args[k])[:160]) for k in keys if k in args) if isinstance(args, dict) else ()
        batch.append((call["name"], target))
    return tuple(batch)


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
        self.recent = deque(maxlen=6)
        self.warned = set()
        self._restore_answers(run)

    def _restore_answers(self, run: dict) -> None:
        """同一轮的人机问答不能凭空多出自动续跑段。主动恢复的新轮次与新里程碑单独计量。"""
        if not run.get("pending_answers"):
            return
        active_since = None
        for item in run.get("events", []):
            kind, data = item["type"], item.get("data") or {}
            if kind == "graph_segment_started":
                if data.get("thread_id") != self.thread or data.get("attempt") != self.attempt:
                    continue
                if active_since is None:
                    active_since = _timestamp(item.get("time"))
                if data["segment"] != self.segment:
                    self.segment_receipts = len(self.receipts)
                self.segment = data["segment"]
                self.start_step = data["segment_start_step"]
            elif kind == "human_input_requested" and active_since is not None:
                stopped = _timestamp(item.get("time"))
                if stopped is not None:
                    self.started -= max(0, stopped - active_since)
                active_since = None
            elif self.segment:
                self._observe(kind, data)
        # 补充信息是新的决策依据，等待用户期间不计空转时间。
        self.recent.clear()

    def __call__(self, kind: str, message: str, data: dict | None = None) -> None:
        self.emit(kind, message, data)
        self._observe(kind, data or {})

    def _observe(self, kind: str, data: dict) -> None:
        if kind in {"model_completed", "image_usage_reported"}:
            self.tokens += _usage_tokens(data.get("usage")) or 0
        if kind == "graph_update" and (batch := _batch_signature(data.get("message"))):
            self.recent.append(batch)
        receipt = _receipt(kind, data)
        if receipt and receipt not in self.receipts:
            self.receipts.add(receipt)
            self.last_progress = monotonic()
            self.recent.clear()

    def _metrics(self) -> dict:
        return {"segment": self.segment, "max_segments": MAX_SEGMENTS, "step_limit": self.limit,
                "segment_start_step": self.start_step, "idle_seconds": int(monotonic() - self.last_progress),
                "known_tokens": self.tokens}

    def _stop(self, message: str, *, stalled: bool = False, exhausted: bool = False) -> None:
        metrics = self._metrics()
        if exhausted:
            metrics["remaining_steps"] = 0
        self.emit("graph_budget_stopped", message, metrics)
        raise GraphStalled(message) if stalled else GraphBudgetExceeded(message)

    def _check_budget(self) -> None:
        # 在调用边界停下，不中途取消正在落盘的工具。网关没有用量回执时仍有时间和图步上限。
        if monotonic() - self.started >= MAX_SECONDS or self.tokens >= MAX_KNOWN_TOKENS:
            self._stop("本次图执行已达到时间或 Token 预算，已保留检查点，请核对产物后再恢复")
        if (monotonic() - self.last_progress >= STALL_SECONDS and len(self.recent) == self.recent.maxlen
                and len(set(self.recent)) <= 2):
            self._stop("连续 15 分钟重复操作且没有新增文件或有效验证，已停止空转，请核对任务范围后恢复", stalled=True)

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

    def middleware(self):
        """只调整本次模型请求的系统消息，保留工具调用顺序和检查点原文。"""
        @wrap_model_call
        async def guard_execution(request, handler):
            self._check_budget()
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
            system = request.system_message
            content = system.content if system else ""
            hint = text + "如实记录未完成项，不得把缺少证据的部分标记为通过。"
            content = content + "\n" + hint if isinstance(content, str) else [*content, {"type": "text", "text": hint}]
            updated = system.model_copy(update={"content": content}) if system else SystemMessage(content=content)
            return await handler(request.override(system_message=updated))

        return guard_execution
