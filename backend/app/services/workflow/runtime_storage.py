"""DeepAgents 的私有运行文件与旧版本来源识别，均以实际运行和冻结输入为边界。"""

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

from deepagents.backends import CompositeBackend
from deepagents.backends.utils import sanitize_tool_call_id

from app.services import documents
from app.services.workflow import delegation
from app.services.workflow.report_backend import RuntimeFiles, RuntimeReportBackend, WorkspaceBackend


# .game-agent 已由平台保留。这里仅挂载虚拟路径，实际文件位于工程目录以外。
VIRTUAL_ROOT = "/.game-agent/deepagents/"
LEGACY_DIRS = {"conversation_history", "large_tool_results"}


def _json(path: Path, default):
    """私有元数据可缺省；存在但损坏时须报错，避免默默跳过迁移证据。"""
    return json.loads(path.read_bytes()) if path.is_file() else default


def run_storage(store: Path, run_id: str) -> Path:
    """返回单次运行的存储目录，避免恢复用的文件经由链接转到另一项目。"""
    if not run_id or Path(run_id).name != run_id or run_id in {".", ".."}:
        raise ValueError("运行存储标识无效")
    base = store / "inputs" / run_id
    if base.parent.is_symlink() or base.is_symlink() or (base / "deepagents").is_symlink():
        raise ValueError("运行私有存储不能使用符号链接")
    return base


def thread_summary(path: Path) -> bool:
    """DeepAgents 会按固定的 UTC 段头追加历史；文件名本身不能证明文件来源。"""
    with path.open("rb") as stream:
        first = stream.readline(100)
    return re.fullmatch(rb"## Summarized at \d{4}-\d{2}-\d{2}T[0-9:.]+(?:\+00:00|Z)\r?\n", first) is not None


class _PrivateFiles(RuntimeFiles):
    """每个子图使用自己的摘要和大回执目录。SDK 给不同子图的同号调用分配相同的虚拟路径。"""

    @property
    def cwd(self) -> Path:
        scope = delegation.current.get()
        if not scope:
            return self._root
        directory = self._root / "subagents" / scope
        if directory.parent.is_symlink() or directory.is_symlink():
            raise ValueError("子任务私有存储不能使用符号链接")
        return directory

    @cwd.setter
    def cwd(self, root: Path) -> None:
        # 文件后端构造时设置一次根目录。并行读写期间不切换任何共享字段。
        self._root = root


class _CheckpointBackend(CompositeBackend):
    """旧检查点生成的 read_file 链接继续读取本次运行已经迁移的精确路径。"""

    def __init__(self, workspace: Path, default, private: Path, aliases: set[str]):
        super().__init__(default, {VIRTUAL_ROOT: _PrivateFiles(private)}, artifacts_root=VIRTUAL_ROOT)
        self.workspace = workspace
        self.aliases = aliases

    def _read_path(self, path: str) -> str:
        relative = path.lstrip("/")
        # 若用户日后创建了同名工程资源，普通项目路径仍应读取该资源。
        if relative in self.aliases and not (self.workspace / relative).exists():
            return VIRTUAL_ROOT + relative
        return path

    def read(self, file_path: str, offset: int = 0, limit: int = 2000):
        return super().read(self._read_path(file_path), offset, limit)

    async def aread(self, file_path: str, offset: int = 0, limit: int = 2000):
        return await super().aread(self._read_path(file_path), offset, limit)


def create_runtime_backend(store: Path, run: dict, workspace: Path) -> CompositeBackend:
    """默认路由保留原工作区权限，摘要和超大工具结果单独持久化，恢复沿用同一目录。"""
    from app.services.workflow.import_runtime import import_record
    base = run_storage(store, run["id"])
    private = base / "deepagents"
    private.mkdir(mode=0o700, parents=True, exist_ok=True)
    # 新版继承工程文件；会话摘要和长工具回执按版本分开，避免不同模型重用同一工具调用 ID。
    if run.get("milestones") or run.get("revision_count"):
        version = (f"revision-{run['revision_count']}" if run.get("revision_count")
                   else f"version-{run['milestone_index'] + 1}")
        private = private / version
        if private.is_symlink():
            raise ValueError("版本私有存储不能使用符号链接")
        private.mkdir(mode=0o700, exist_ok=True)
    if run.get("runtime_only") or run.get("read_only"):
        original = (import_record(workspace) or {}).get("files") or run.get("initial_snapshot") or {}
        default = RuntimeReportBackend(workspace, original, allow_tests=run.get("stage") == "test" and not run.get("runtime_only"))
    else:
        default = WorkspaceBackend(workspace)
    aliases = set(_json(base / "deepagents-legacy.json", {}))
    return _CheckpointBackend(workspace, default, private, aliases)


def legacy_runtime_names(run: dict, original_paths) -> set[str]:
    """只从旧中间件的线程 ID、溢出标记或工具回执认领文件。显式写入、已有输入优先。"""
    before = run.get("initial_snapshot")
    if before is None:
        return set()
    names = {f"conversation_history/{run['id']}.md"}
    written = set()
    for event in run.get("events", []):
        data = event.get("data") or {}
        if event["type"] == "file_written":
            written.add(data.get("path"))
        if event["type"] != "graph_update":
            continue
        message = data.get("message")
        if not isinstance(message, dict):
            continue
        if message.get("type") == "human":
            path = (message.get("additional_kwargs") or {}).get("lc_evicted_to", "")
            if isinstance(path, str) and re.fullmatch(r"/conversation_history/[0-9a-f-]{36}\.md", path):
                names.add(path[1:])
        if message.get("type") == "tool" and message.get("tool_call_id"):
            call_id = message["tool_call_id"]
            path = "large_tool_results/" + sanitize_tool_call_id(call_id)
            content = message.get("content")
            if isinstance(content, list):
                content = next((block.get("text", "") for block in content
                                if isinstance(block, dict) and block.get("type") == "text"), "")
            # 前缀为中间件生成的回执；工具参数或用户正文里提到同一路径不构成归属证据。
            if isinstance(content, str) and content.startswith(
                f"Tool result too large, the result of this tool call {call_id} was saved in the filesystem at this path: /{path}\n"
            ):
                names.add(path)
    return {name for name in names if name not in original_paths and name not in before and name not in written}


@dataclass
class LegacyRun:
    """历史运行只保留文件级证据，避免迁移时长期持有完整的模型事件。"""
    id: str
    project_id: str
    standalone: bool
    names: set[str]
    digests: dict[str, set[str]]
    snapshots: dict[str, Path]


def _checked_archive(directory: Path, filename: str, digest: str, *, summary: bool) -> Path | None:
    path = directory / filename
    if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(directory.resolve()):
        return None
    if summary and not thread_summary(path):
        return None
    with path.open("rb") as stream:
        return path if hashlib.file_digest(stream, "sha256").hexdigest() == digest else None


def legacy_runs(store: Path) -> list[LegacyRun]:
    """读取原包、运行及已撤下的归档收据，保留可以验证来源的历史文件 SHA。"""
    from app.services.workflow import run_store
    results = []
    original_paths = {}
    for key in run_store.keys(store / "runs"):
        # 来源识别需要冻结输入和真实工具历史，不能只读新版的运行发现索引。
        run = run_store.load(key)
        project_id = run["project_id"]
        if project_id not in original_paths:
            source = store / "project_imports" / "baselines" / (project_id + ".json")
            original_paths[project_id] = ({name for name in documents.read(source)["files"]
                                           if name.partition("/")[0] in LEGACY_DIRS} if documents.exists(source) else None)
        original = original_paths[project_id]
        # 导入工程的原包清单不可验证时，不擅自认领同名文件。
        names = legacy_runtime_names(run, original or ()) if original is not None or not run.get("source_import") else set()
        base = run_storage(store, run["id"])
        artifact_dir = store / "artifacts" / run["id"]
        ledger_dir = base / "artifact-revisions"
        retired = _json(ledger_dir / "receipts.json", {}).get("revisions", [])
        evidence = [(item, artifact_dir, item["stored_path"]) for item in run.get("artifacts", ()) if item["path"] in names]
        for entry in retired:
            item = entry["original"]
            if item["path"] in names:
                evidence.append((item, ledger_dir, entry["private_file"]))
        digests = {}
        snapshots = {}
        for item, directory, filename in evidence:
            name, digest = item["path"], item.get("sha256", "")
            if item.get("provenance") != "workspace_observation" or not re.fullmatch(r"[0-9a-f]{64}", digest):
                continue
            verified = _checked_archive(directory, filename, digest, summary=name == f"conversation_history/{run['id']}.md")
            if verified:
                digests.setdefault(name, set()).add(digest)
                snapshots[name] = verified
        # 来源较早的副本可能只含追加式摘要的前几段；仅使用经过字节核对、实际迁移留存的版本。
        for name, versions in _json(base / "deepagents-legacy.json", {}).items():
            if name in names:
                for digest in versions:
                    if re.fullmatch(r"[0-9a-f]{64}", digest) and _checked_archive(
                        base / "deepagents-legacy-blobs", digest, digest, summary=name == f"conversation_history/{run['id']}.md"
                    ):
                        digests.setdefault(name, set()).add(digest)
        results.append(LegacyRun(run["id"], project_id, run.get("execution_mode") == "standalone", names, digests, snapshots))
    return results


def legacy_runtime_hashes(store: Path) -> dict[str, dict[str, set[str]]]:
    """归档迁移和新交付共用的来源索引：项目 → 工程相对路径 → 曾确认的完整文件 SHA。"""
    projects = {}
    for run in legacy_runs(store):
        project = projects.setdefault(run.project_id, {})
        for name, digests in run.digests.items():
            project.setdefault(name, set()).update(digests)
    return projects
