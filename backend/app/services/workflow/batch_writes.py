"""原工程的受控批量改动。只有工作流原生工具能提交，解释器只负责计算候选方案。"""

import hashlib
import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from langchain_core.tools import BaseTool, InjectedToolCallId, tool
from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import import_runtime, import_tools, project_imports
from app.services.workflow.workspace import run_workspace_io


Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
CallId = Annotated[str, InjectedToolCallId]
MAX_BATCH_BYTES = 32 * 1024 * 1024
# 只开放游戏数据，不靠列举少量敏感文件名来猜测哪些 JSON 可以写。
CONFIG_PATH = re.compile(
    r"(?:(?:src|public|game|assets|resources|data|config|configs|levels|tables|gameplay)/)*"
    r"(?:levels?|waves?|game[-_]?config|gameplay|balance|difficulty|enemies|weapons|rewards|economy)"
    r"(?:[-_]?[0-9]+)?\.json", re.IGNORECASE | re.ASCII,
)
CONFIG_KEYS = set("""
    level levels wave waves gameplay balance difficulty enemies enemy boss weapons weapon rewards reward economy
    speed damage hp health lives score coins price cost count amount duration time timelimit timer cooldown
    delay interval spawn spawnrate speedmultiplier multiplier gravity radius x y width height bonus points
    steps moves targets target energy stars xp weight probability enabled
""".split())


class AssetMapping(BaseModel):
    """一个明确的候选文件与原工程贴图的对应关系。"""
    model_config = ConfigDict(extra="forbid", strict=True)
    candidate: str = Field(min_length=1, max_length=1024)
    destination: str = Field(min_length=1, max_length=1024)
    expected_sha256: Digest


class ConfigUpdate(BaseModel):
    """只接受已存在的游戏数值与布尔开关。数组下标使用整数。"""
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    keys: list[Annotated[str, Field(max_length=64)] | Annotated[int, Field(ge=0)]] = Field(min_length=1, max_length=12)
    value: bool | int | float


def _checked_file(workspace: Path, name: str) -> Path:
    """每次落盘前重走路径，禁止覆盖链接、隐藏文件、验收报告与平台目录。"""
    if project_imports.relative_path(name) != name or workspace.is_symlink():
        raise ValueError("批量操作仅支持规范工程路径")
    forbidden = project_imports.RESERVED_DIRS | {"test", "tests", "tools", "scripts", "node_modules"}
    if project_imports.skip_import_path(name) or any(part.startswith(".") or part.lower() in forbidden for part in Path(name).parts):
        raise ValueError("批量操作不能访问平台、脚本或测试文件")
    path = import_runtime.plain_path(workspace, name)
    if not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError("批量操作只接受无链接的普通文件")
    return path


def _verify(path: Path, expected: str) -> None:
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError("文件内容已变化，请重新核验哈希后再提交")


def _commit(workspace: Path, backup_dir: Path, changes: list[import_tools.FileReplacement], emit: Callable,
            *, tool_name: str, call_id: str) -> str:
    """全批预检通过后私存原字节，逐文件校验并原子替换。所有目标回读通过后才发成功事件。"""
    if backup_dir.is_symlink() or backup_dir.resolve().is_relative_to(workspace.resolve()):
        raise ValueError("备份目录必须是工作区外的运行私有目录")
    for change in changes:
        if change.original == change.content:
            raise ValueError("目标没有实际变化，请从本批次移除 " + change.receipt["path"])
    backup_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    batch_id = uuid4().hex
    receipts = []
    for before, _, result in changes:
        # 哈希寻址避免重复覆盖同一文件时不断复制原件，备份路径不由模型指定。
        backup = backup_dir / result["previous_sha256"]
        if backup.is_symlink():
            raise ValueError("备份不能为符号链接")
        if not backup.exists():
            with backup.open("xb") as stream:
                stream.write(before)
        _verify(backup, result["previous_sha256"])
        receipts.append({**result, "batch_id": batch_id, "tool": tool_name, "call_id": call_id})
    with (backup_dir / f"{batch_id}.json").open("x", encoding="utf-8") as stream:
        json.dump(receipts, stream, ensure_ascii=False)

    applied = []
    try:
        for _, content, item in changes:
            target = _checked_file(workspace, item["path"])
            _verify(target, item["previous_sha256"])
            import_tools.replace_file_bytes(target, content)
            applied.append(item)
            _verify(target, item["sha256"])
        for receipt in receipts:
            if tool_name == "apply_asset_mapping":
                emit("image_processed", "已按映射替换工程贴图", receipt)
            else:
                emit("file_written", "已更新原工程游戏配置", receipt)
    except BaseException as error:
        # 不把其它进程的新内容覆盖成旧版本。某项回滚失败时继续恢复其余文件，保留清单供排查。
        failed = []
        for item in reversed(applied):
            try:
                target = _checked_file(workspace, item["path"])
                _verify(target, item["sha256"])
                backup = backup_dir / item["previous_sha256"]
                _verify(backup, item["previous_sha256"])
                import_tools.replace_file_bytes(target, backup.read_bytes())
                _verify(target, item["previous_sha256"])
            except (OSError, ValueError):
                failed.append(item["path"])
        if failed:
            raise RuntimeError(f"批次 {batch_id} 回滚不完整，已保留备份，需人工核对 {failed}") from error
        raise
    return json.dumps({"batch_id": batch_id, "files": receipts}, ensure_ascii=False)


def _unique_object(pairs: list) -> dict:
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("游戏配置有重复键，无法安全定位")
    return data


def _scalars(value, keys=()):
    """按 JSON 文件顺序枚举数字和布尔值，跳过字符串、对象键和 null。"""
    if isinstance(value, (dict, list)):
        for key, child in value.items() if isinstance(value, dict) else enumerate(value):
            yield from _scalars(child, keys + (key,))
    elif isinstance(value, (int, float)):
        yield keys, value


def _edit_config(before: bytes, updates: list[ConfigUpdate]) -> bytes:
    """先由标准库解析并核对键路径，再只替换指定值的字节，保留其它数值精度、转义和排版。"""
    edits = {tuple(update.keys): update.value for update in updates}
    if len(edits) != len(updates):
        raise ValueError("同一配置字段不可重复指定")
    if any(key.replace("_", "").lower() not in CONFIG_KEYS for keys in edits for key in keys if isinstance(key, str)):
        raise ValueError("仅支持关卡、战斗与奖励等游戏数值字段")
    data = json.loads(before.decode("utf-8-sig"), object_pairs_hook=_unique_object)
    # 数据已通过 JSON 校验，词法定位只需跳过完整引号串。严格配对可防止异常数字导致位置错乱。
    tokens = re.finditer(rb'"(?:[^"\\]++|\\.)*"|true|false|-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?', before)
    positions = (token for token in tokens if not token[0].startswith(b'"'))
    output, start = bytearray(), 0
    for (keys, old), match in zip(_scalars(data), positions, strict=True):
        if keys not in edits:
            continue
        value = edits.pop(keys)
        if isinstance(old, bool) != isinstance(value, bool) or old == value:
            raise ValueError("配置必须保持数字或布尔类型，且新值须与旧值不同")
        output.extend(before[start:match.start()])
        output.extend(json.dumps(value, allow_nan=False).encode())
        start = match.end()
    if edits:
        raise ValueError("指定的游戏数字或布尔字段不存在，不能新增键或改变结构")
    output.extend(before[start:])
    return bytes(output)


def create_batch_write_tools(workspace: Path, run: dict, emit: Callable, *, backup_dir: Path,
                             allowed_tools: set[str]) -> list[BaseTool]:
    """沿用导入工程的阶段授权，冻结报告、只读试玩、链接恢复均无此入口。"""
    settings = run.get("source_import")
    if (not settings or run.get("runtime_only") or run.get("link_pipeline") or run.get("motion_required")
            or run.get("validation_policy") == "incremental-v1" or run.get("stage") not in {"art", "code"}):
        return []

    def target_file(name: str) -> Path:
        output = settings.get("output_dir")
        if name == run.get("baseline_path") or (output and name.startswith(output + "/")):
            raise ValueError("已复核清单和构建输出不能作为批量修改目标")
        return _checked_file(workspace, name)

    def apply_textures(mappings: list[AssetMapping], call_id: str) -> str:
        record = import_runtime.import_record(workspace)
        if len({item.destination for item in mappings}) != len(mappings):
            raise ValueError("同一批次中不能重复修改同一贴图")
        changes, size = [], 0
        for item in mappings:
            _checked_file(workspace, item.candidate)
            target_file(item.destination)
            change = import_tools.prepare_imported_texture(workspace, settings, record, **item.model_dump())
            size += len(change.original) + len(change.content)
            if size > MAX_BATCH_BYTES:
                raise ValueError("本批次替换前后总计超过 32 MiB，请拆成小批次")
            changes.append(change)
        return _commit(workspace, backup_dir, changes, emit, tool_name="apply_asset_mapping", call_id=call_id)

    @tool
    async def apply_asset_mapping(mappings: Annotated[list[AssetMapping], Field(min_length=1, max_length=16)],
                                  call_id: CallId) -> str:
        """批量替换 1 至 16 张已导入贴图。给出工作区候选图、原图路径和原图当前 SHA256。沿用单图尺寸、编码和保护规则。"""
        return await run_workspace_io(apply_textures, mappings, call_id)

    def update_config(file_path: str, expected_sha256: str, updates: list[ConfigUpdate], call_id: str) -> str:
        record = import_runtime.import_record(workspace)
        if (not CONFIG_PATH.fullmatch(file_path) or not record or file_path not in record["files"]
                or file_path in settings.get("preserve_paths", [])):
            raise ValueError("仅能批量更新原工程内允许修改的游戏数据 JSON")
        path = target_file(file_path)
        if path.stat().st_size > 1_000_000:
            raise ValueError("批量配置文件不能超过 1 MB")
        before = path.read_bytes()
        if hashlib.sha256(before).hexdigest() != expected_sha256:
            raise ValueError("配置已变化，请重新核验哈希后再提交")
        after = _edit_config(before, updates)
        result = {"path": file_path, "sha256": hashlib.sha256(after).hexdigest(),
                  "previous_sha256": expected_sha256, "size": len(after), "count": len(updates)}
        return _commit(workspace, backup_dir, [import_tools.FileReplacement(before, after, result)], emit,
                       tool_name="batch_update_game_config", call_id=call_id)

    @tool
    async def batch_update_game_config(file_path: str, expected_sha256: Digest,
                                       updates: Annotated[list[ConfigUpdate], Field(min_length=1, max_length=64)],
                                       call_id: CallId) -> str:
        """更新一份导入的 levels、gameplay、balance 等游戏 JSON 内 1 至 64 个已有数值或布尔值。传当前 SHA256，keys 如 ["levels",0,"speed"]。"""
        return await run_workspace_io(update_config, file_path, expected_sha256, updates, call_id)

    tools = []
    if "replace_imported_texture" in allowed_tools:
        tools.append(apply_asset_mapping)
    if run["stage"] == "code" and "get_project_changes" in allowed_tools:
        tools.append(batch_update_game_config)
    return tools
