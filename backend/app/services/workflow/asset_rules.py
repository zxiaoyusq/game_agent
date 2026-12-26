"""仅为明确指定素材来源或保留范围的任务核对文件证据，画面与玩法另行复核。"""

import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

from langchain_core.tools import tool

from app.services.workflow import import_runtime, reference_inputs, workspace as workspace_files
from app.services.workflow.import_archive import relative_path
from app.services.workflow.production_tools import _write_asset

# 这些文件可同时承载程序逻辑和内嵌画面。文件级哈希不能单独说明其中的素材被替换。
_INLINE_VISUAL_FILES = {".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".vue"}


def _rules(run: dict) -> list[dict]:
    """用户限制来自首次分派。只读分析不要求文件操作或证明。"""
    if run.get("read_only") or run.get("stage") not in {"code", "art"}:
        return []
    return (run.get("task_route") or {}).get("assets", [])


def _uploads(root: Path, run: dict) -> dict[str, str]:
    """只认当前任务明确引用且留有同一上传方签收记录的附件。"""
    scope = (run.get("submission") or {}).get("scope", "")
    if not scope.startswith("mcp:") or not run.get("references"):
        return {}
    return reference_inputs.uploaded_digests(root, scope[4:], run["references"])


def _evidence(workspace: Path, run: dict, uploads: dict[str, str]) -> tuple[dict, dict, dict]:
    """按时间重放真实工具回执。裁切、适配原格式沿用输入来源，重新生图会产生新来源。"""
    original = (import_runtime.import_record(workspace) or {}).get("files") or run.get("initial_snapshot", {})
    sources = defaultdict(set)
    for digest in original.values():
        sources[digest].add("reuse")
    for digest in uploads.values():
        sources[digest].add("upload")
    mappings = {}
    for event in run.get("events", []):
        kind, data = event["type"], event.get("data") or {}
        if kind == "asset_evidence":
            mappings[data["object"]] = data
        elif digest := data.get("sha256"):
            if kind == "image_generated":
                sources[digest].add("generate")
            elif kind == "reference_asset_copied" and data.get("archive") in uploads:
                if data.get("archive_sha256") == uploads[data["archive"]]:
                    sources[digest].add("upload")
            elif kind == "image_processed" and data.get("source_sha256"):
                sources[digest].update(sources[data["source_sha256"]])
    return original, sources, mappings


def _check_file(workspace: Path, path: str, rule: str, original: dict, sources: dict, shared: bool) -> str:
    """保留项必须同路径同摘要。混合图集不能用文件变化推断其中某个区域被替换。"""
    target = import_runtime.plain_path(workspace, relative_path(path))
    if not target.is_file():
        # 未知对象没有映射，单独标记未核实。已登记过的实际文件丢失则无法交付。
        return "failed"
    with target.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if rule == "preserve" and original.get(path) == digest:
        return "verified"
    if shared or (rule == "preserve" and path not in original):
        return "unverified"
    if rule == "preserve":
        return "failed"
    if (rule == "reuse" and path in original and target.suffix.lower() in _INLINE_VISUAL_FILES
            and original[path] != digest):
        return "unverified"
    return "verified" if rule in sources[digest] else "failed"


def _status(states: list[str]) -> str:
    if "failed" in states:
        return "failed"
    return "verified" if states and all(item == "verified" for item in states) else "unverified"


def verify_assets(root: Path, workspace: Path, run: dict) -> dict:
    """工具登记时与最终交付时各核对一次，以最后写入的真实文件为准。"""
    rules = _rules(run)
    if not rules:
        return {}
    original, sources, mappings = _evidence(workspace, run, _uploads(root, run))
    mentions = Counter(path for mapping in mappings.values() for path in mapping["paths"])
    items = []
    for rule in rules:
        mapping = mappings.get(rule["object"], {})
        paths = mapping.get("paths", [])
        shared = mapping.get("shared_atlas", False)
        states = [_check_file(workspace, path, rule["source"], original, sources, shared or mentions[path] > 1)
                  for path in paths]
        item = {**rule, "status": _status(states), "paths": paths}
        if item["status"] == "unverified":
            item["reason"] = ("尚未定位实际文件" if not paths else
                              "无法仅凭整份文件的摘要核实其中一个对象，请结合具体代码或画面复核")
        items.append(item)
    return {"status": _status([item["status"] for item in items]), "items": items}


def create_asset_tools(root: Path, workspace: Path, run: dict, emit, load_run) -> list:
    """仅暴露确实需要的证明工具，普通任务无额外输入。"""
    rules = _rules(run)
    if not rules:
        return []
    names = {rule["object"] for rule in rules}

    @tool
    def record_asset_evidence(object_name: str, paths: list[str], shared_atlas: bool = False) -> str:
        """登记 assets 中一个对象的实际项目文件。改变映射时重新提交全部相对路径。共享图集传 shared_atlas。"""
        if object_name not in names or not 1 <= len(paths) <= 500:
            raise ValueError("请提供 assets 中的对象原名和 1 至 500 条实际文件路径")
        paths = list(dict.fromkeys(relative_path(path) for path in paths))
        for path in paths:
            if (not workspace_files.is_source_path(path) or not import_runtime.plain_path(workspace, path).is_file()
                    or Path(path).parts[0] in {"tests", "scripts", "reference-inputs"}):
                raise ValueError("只可登记实际的游戏文件：" + path)
        emit("asset_evidence", "记录对象对应的游戏文件",
             {"object": object_name, "paths": paths, "shared_atlas": shared_atlas})
        result = verify_assets(root, workspace, load_run())
        items = [item for item in result["items"] if item["object"] == object_name]
        return json.dumps({"items": items, "说明": "failed 需修正后复查，unverified 不能宣称已核实。"}, ensure_ascii=False)

    @tool
    def copy_uploaded_image(reference_path: str, destination: str) -> str:
        """按上传回执原样复制本任务的单张参考图，目标须为 assets/ 或 public/assets/ 下未占用的同格式路径。"""
        reference = workspace_files.normalize_reference(root, reference_path)
        source = import_runtime.plain_path(root / "ref", reference)
        digest = _uploads(root, run).get(reference)
        if not digest or source.suffix.lower() not in reference_inputs.IMAGE_SUFFIXES:
            raise ValueError("须指定当前上传方已签收且本任务明确引用的单张图")
        target = Path(relative_path(destination))
        if (target.parts[:1] != ("assets",) and target.parts[:2] != ("public", "assets")) or (
                target.suffix.lower() != source.suffix.lower()):
            raise ValueError("请使用 assets/ 或 public/assets/ 下的同格式新文件")
        content = source.read_bytes()
        if hashlib.sha256(content).hexdigest() != digest:
            raise ValueError("参考图片与上传回执不一致")
        receipt = _write_asset(workspace, destination, content)
        receipt["reference"] = reference
        emit("reference_asset_copied", "已核对上传回执并复制参考图", receipt)
        return json.dumps(receipt, ensure_ascii=False)

    tools = [record_asset_evidence]
    if any(rule["source"] == "upload" for rule in rules):
        tools.append(copy_uploaded_image)
    return tools
