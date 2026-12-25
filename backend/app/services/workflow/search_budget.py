"""静态 H5 开发的搜索限额。只限制搜索，不以看过多少行代替交付进度。"""

import hashlib
from dataclasses import dataclass, field

from app.services.workflow import delegation


WARN_AFTER = 12
STALE_LIMIT = 8
GREP_LIMIT = 24
SEARCH_LIMIT = 36
RUN_SEARCH_LIMIT = 72
SEARCH_TOOLS = {"grep", "inspect_bundle"}


@dataclass
class _Window:
    """按委派范围计数，拒绝次数按模型轮次算，避免一大批请求直接耗尽纠错机会。"""

    searches: int = 0
    greps: int = 0
    stale: int = 0
    seen: set[bytes] = field(default_factory=set)
    refused: bool = False
    refused_batches: int = 0
    notice: int = 0


class SearchBudget:
    """执行前按实际工具次数限流。轮换关键词、改分组、换子任务都不能无限延长搜索。"""

    def __init__(self):
        self.scopes: dict[str, _Window] = {}
        self.total = 0

    def observe(self, kind: str, data: dict) -> None:
        # 只读工具实际开始的回执先于模型下一轮到达，异步归档的 graph_update 可能落后数批。
        if kind not in {"tool_started", "search_skipped"}:
            return
        if data.get("tool") not in SEARCH_TOOLS and not (kind == "search_skipped" and data.get("tool") == "task"):
            return
        window = self.scopes.setdefault(data.get("subagent_id", ""), _Window())
        if kind == "search_skipped":
            window.refused = True
            return
        window.searches += 1
        window.greps += int(data["tool"] == "grep")
        self.total += 1

    def grep_result(self, scope: str, content: str) -> None:
        """同一批次也检查连续空结果和完全相同的回执，内存只留摘要。"""
        window = self.scopes.get(scope)
        if not window:
            return
        digest = hashlib.sha256(content.encode()).digest()
        if not content or content == "No matches found" or digest in window.seen:
            window.stale += 1
        else:
            window.stale = 0
            window.seen.add(digest)

    def progress(self, scope: str) -> None:
        # 只有同一执行者的新回执能解除其局部限制，其他并发任务不能替它刷新。
        self.scopes.pop(scope, None)
        self.total = 0

    def blocked(self, name: str, scope: str) -> bool:
        if name == "task":
            return self.total >= RUN_SEARCH_LIMIT
        if name not in SEARCH_TOOLS:
            return False
        window = self.scopes.get(scope)
        return self.total >= RUN_SEARCH_LIMIT or bool(window and (
            window.searches >= SEARCH_LIMIT or
            (name == "grep" and (window.greps >= GREP_LIMIT or window.stale >= STALE_LIMIT))))

    def before_model(self, scope: str) -> tuple[str, set[str], dict]:
        """返回当前请求的提示、要收起的工具和首次到达该档的诊断数据。"""
        window = self.scopes.setdefault(scope, _Window())
        if window.refused:
            window.refused_batches += 1
            window.refused = False
        hidden = {name for name in (*SEARCH_TOOLS, "task") if self.blocked(name, scope)}
        if not hidden and window.searches < WARN_AFTER:
            return "", hidden, {}
        text = f"本任务已搜索 {window.searches} 次，主子任务自上次产出以来共搜索 {self.total} 次。"
        if "inspect_bundle" in hidden:
            text += "本轮搜索额度已用完，勿再委派搜索。"
        elif hidden:
            if window.stale >= STALE_LIMIT:
                text += f"连续 {window.stale} 次未命中或返回相同内容。"
            text += "已暂停 grep。必要时用 inspect_bundle 批量核对关键位置。"
        else:
            text += "停止逐词 grep，优先用 inspect_bundle 合并查找，按 first_offsets 定位。"
        text += "依据已有位置完成下一处修改或验证。只读调研请交回路径、位置和未决问题，勿为刷新额度写文件。"
        level = 1 + len(hidden)
        metrics = {}
        if level > window.notice:
            window.notice = level
            metrics = {"searches": window.searches, "greps": window.greps, "stale_searches": window.stale,
                       "shared_searches": self.total}
        if window.refused_batches >= 3:
            raise delegation.SearchExhausted("连续重复请求受限搜索，已停止空转。" + text)
        return text, hidden, metrics
