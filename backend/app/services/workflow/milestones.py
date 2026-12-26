"""同一运行中的版本交接。工作区沿用，图线程分开，已交付的版本不再覆盖。"""

import hashlib
import json
import os
from collections.abc import Callable
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

from langchain_core.tools import tool
from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import artifact_snapshots, validation
from app.services.workflow.execution_plan import version_thread
from app.services.workflow.import_archive import relative_path, skip_import_path
from app.services.workflow.verification_policy import simple_delivery
from app.services.workflow.workspace import checked_child, fingerprint_snapshot, run_workspace_io, source_snapshot


class Evidence(BaseModel):
    """每个交付项都必须绑定本版真正改动过的工程文件。"""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    item: int = Field(ge=1, le=50, strict=True)
    path: str = Field(min_length=1, max_length=1024)
    result: str = Field(min_length=1, max_length=500)


def start_fields(run: dict, workspace: Path) -> dict:
    """首次进入本版时冻结输入，当前版本中断恢复时不得把已有变更当成起点。"""
    index = run["milestone_index"]
    versions = [dict(item) for item in run["milestones"]]
    current = versions[index]
    if current["status"] != "pending":
        return {}
    inputs = source_snapshot(workspace)
    if index and fingerprint_snapshot(inputs) != versions[index - 1]["source_sha256"]:
        raise ValueError("上一版交接后工程已被改动，请恢复已归档的工程后继续")
    current["status"] = "running"
    return {"milestones": versions, "milestone_snapshot": inputs, "verification": current["verification"],
            "milestone_start_seq": run["events"][-1]["seq"] if run["events"] else 0,
            "checkpoint_thread_id": version_thread(run["id"], index)}


def current_request(run: dict) -> str:
    """每版使用新的上下文，交接已完成范围及文件位置，不复制上版的图片和对话。"""
    index = run["milestone_index"]
    versions = run["milestones"]
    current = versions[index]
    delivery = {"本次版本": current["name"], "本次目标": current["request"],
                "逐项交付": current["requirements"] or [current["request"]],
                "验收": current["verification"], "已交付": [v["name"] for v in versions[:index]]}
    if simple_delivery(run):
        return (run["prompt"] + "\n\n只实现本版目标，沿用已有工程。完成后直接结束，工厂会归档并接力下一版，"
                "无需提交逐项证据、测试或报告。\n" + json.dumps(delivery, ensure_ascii=False))
    return (run["prompt"] + "\n\n本次只实现如下版本，后续版本由工厂自动接力。延续工作区已有成果，"
            "先核对已有 workflow/code.md（如有），按本版范围更新它，说明变更、验证范围和限制。"
            "若找不到用户提到的必要清单，向用户提问，不能编造。完成所有改动和规定验证后，"
            "单独调用 submit_milestone 提交 evidence，逐项按 1 开始的编号传 item、实际改动文件 path、"
            "结果 result。所有条目通过后结束本版，不要再改工程或提前做下一版。\n"
            + json.dumps(delivery, ensure_ascii=False))


def _receipt(run: dict, workspace: Path, evidence: list[Evidence]) -> dict:
    if simple_delivery(run):
        # 旧检查点可能仍会调用提交工具。接收附带说明，不再要求逐条证明。
        index = run["milestone_index"]
        return {"name": run["milestones"][index]["name"], "index": index,
                "source_sha256": fingerprint_snapshot(source_snapshot(workspace)),
                "evidence": [item.model_dump() for item in evidence]}
    current = run["milestones"][run["milestone_index"]]
    count = len(current["requirements"]) or 1
    if sorted(item.item for item in evidence) != list(range(1, count + 1)):
        raise ValueError(f"请为 {current['name']} 的第 1 至 {count} 项逐一提交证据，不得漏项或重复")
    # 只允许本版的成功写入回执，不能重用前一版本或仅凭模型的完成声明。
    events = [e for e in run["events"] if e["seq"] > run["milestone_start_seq"]]
    writes = validation.written_file_evidence({"events": events})
    for event in events:
        data = event["data"]
        if event["type"] in {"image_generated", "image_processed"} and data.get("sha256"):
            writes[data["path"]] = data["sha256"]
    report = "workflow/code.md"
    path = checked_child(workspace, report)
    if not path.is_file() or path.stat().st_size > 5_000_000 or not path.stat().st_size:
        raise ValueError("请先更新本版 workflow/code.md")
    report_hash = hashlib.sha256(path.read_bytes()).hexdigest()
    if writes.get(report) != report_hash:
        raise ValueError("缺少当前版本对 workflow/code.md 的成功写入记录")
    inputs = source_snapshot(workspace)
    for item in evidence:
        name = relative_path(item.path)
        digest = inputs.get(name)
        if (not digest or skip_import_path(name) or digest != writes.get(name)
                or not validation.is_game_change(workspace, run["milestone_snapshot"], name, digest)):
            raise ValueError(f"第 {item.item} 项必须指向本版真实修改且仍存在的游戏文件")
    return {"name": current["name"], "index": run["milestone_index"], "source_sha256": fingerprint_snapshot(inputs),
            "report_sha256": report_hash, "evidence": [item.model_dump() for item in evidence]}


def submission_tool(workspace: Path, load_run: Callable, emit: Callable):
    """只在分版本任务注册到 DeepAgents，沿用工作区读写锁和工具错误反馈。"""
    @tool
    async def submit_milestone(evidence: list[Evidence]) -> str:
        """提交本版所有要求。每项传 item（从 1 开始）、path（本版修改的工程相对路径）、result（实际效果或验证情况）。"""
        receipt = await run_workspace_io(lambda: _receipt(load_run(), workspace, evidence))
        await run_workspace_io(emit, "milestone_submitted", f"已收到 {receipt['name']} 的逐项交付证据", receipt)
        return "已收到本版证据，请结束回答。工厂将校验工程并按顺序交接。"
    return submit_milestone


def verify_submission(run: dict, workspace: Path) -> dict:
    """图结束后再次核对，防止提交后改动或上一个版本的结果被当成本版交付。"""
    index = run["milestone_index"]
    submitted = next((e["data"] for e in reversed(run["events"]) if e["type"] == "milestone_submitted"
                      and e["data"].get("index") == index), None)
    if simple_delivery(run):
        # 旧模型可能仍提交了本版说明。只保留与实际交付内容一致的记录，不影响版本接力。
        receipt = _receipt(run, workspace, [])
        if submitted and submitted.get("source_sha256") == receipt["source_sha256"]:
            receipt["evidence"] = submitted.get("evidence") or []
        return receipt
    if not submitted:
        raise ValueError(f"版本 {run['milestones'][index]['name']} 未提交逐项交付证据，已保留副本，请恢复当前任务补齐")
    if _receipt(run, workspace, [Evidence.model_validate(item) for item in submitted["evidence"]]) != submitted:
        raise ValueError("版本交付后工程内容已变化，请核对后重新提交本版证据")
    return submitted


def archive_version(store: Path, run: dict, workspace: Path, receipt: dict) -> dict:
    """单独保留源码快照。私有存储按内容寻址，模型无法指定存储名或覆盖历史包。"""
    from app.services.workflow.import_runtime import plain_path
    from app.services.workflow.import_tools import _write_validated_source

    base = artifact_snapshots.artifact_directory(store, run["id"])
    base.mkdir(parents=True, exist_ok=True)
    inputs = source_snapshot(workspace)
    if fingerprint_snapshot(inputs) != receipt["source_sha256"]:
        raise ValueError("验收后版本源码发生变化，不能交付")
    with NamedTemporaryFile(dir=base) as temp:
        with ZipFile(temp, "w") as archive:
            for name, sha256 in sorted(inputs.items()):
                if not skip_import_path(name):
                    _write_validated_source(archive, plain_path(workspace, name), name, sha256)
        temp.flush()
        size = temp.tell()
        temp.seek(0)
        digest = hashlib.file_digest(temp, "sha256").hexdigest()
        stored = f".versions/{digest}.zip"
        target = checked_child(base, stored)
        target.parent.mkdir(exist_ok=True)
        try:
            os.link(temp.name, target)
        except FileExistsError:
            with target.open("rb") as existing:
                if hashlib.file_digest(existing, "sha256").hexdigest() != digest:
                    raise ValueError("历史版本归档已损坏")
    public_path = f"releases/versions/version-{receipt['index'] + 1:02}.zip"
    return artifact_snapshots.artifact_record(run["id"], public_path, stored, size, digest, "milestone")


def completed_fields(run: dict, receipt: dict, artifact: dict) -> dict:
    """版本状态与产物 ID 一起提交；中断后从首个待做版本开始。"""
    index = run["milestone_index"]
    versions = [dict(item) for item in run["milestones"]]
    versions[index].update(status="completed", source_sha256=receipt["source_sha256"],
                           artifact_id=artifact["id"], evidence_count=len(receipt["evidence"]))
    return {"milestones": versions, "milestone_index": index + 1, "artifacts": [*run["artifacts"], artifact]}


def public_progress(run: dict) -> dict:
    """部分交付与运行终态分开表达，旧客户端可以继续对失败的运行调用 resume_task。"""
    result = {key: run[key] for key in ("verification", "baseline_mode") if key in run}
    if run.get("verification") in {"none", "basic"}:
        result["acceptance"] = "unverified" if run["verification"] == "none" else "build_only"
    if check := run.get("delivery_check"):
        result["acceptance"] = "browser" if check["verification"] == "browser" else "unverified"
    if versions := run.get("milestones"):
        result["milestones"] = [{k: item[k] for k in ("name", "status", "verification", "artifact_id",
                                                       "source_sha256", "evidence_count") if k in item}
                                for item in versions]
        done = sum(v["status"] == "completed" for v in versions)
        result["milestone_progress"] = {"completed": done, "total": len(versions),
                                        "current": versions[done]["name"] if done < len(versions) else None}
        if done == len(versions):
            result["delivery_state"] = "complete"
        elif run["status"] in {"failed", "cancelled", "interrupted", "awaiting_input"}:
            result["delivery_state"] = "partial" if done else "blocked"
        else:
            result["delivery_state"] = "in_progress"
    return result
