"""将用户明确授权的工作范围冻结到运行中。自然语言与结构化入口共用约束。"""

import hashlib
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.services.workflow.import_archive import relative_path, skip_import_path
from app.services.workflow.verification_policy import delivery_fields

Verification = Literal["full", "basic", "none"]
MAX_MILESTONES = 12


def version_thread(run_id: str, index: int) -> str:
    """首版沿用原线程名；后续版本的创建与清理使用同一规则。"""
    return run_id if index == 0 else f"{run_id}:version:{index + 1}"


class Milestone(BaseModel):
    """版本名只用于展示，文件名和检查点标识始终由服务端生成。"""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=40)
    request: str = Field(min_length=1, max_length=2000)
    requirements: list[Annotated[str, Field(min_length=1, max_length=300)]] = Field(default_factory=list, max_length=50)


class ExecutionOptions(BaseModel):
    """明确设置优先于意图建议。分版和免测都不改变最终工程交付要求。"""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    milestones: list[Milestone] | None = Field(default=None, max_length=MAX_MILESTONES)
    verification: Verification | None = None
    intermediate_verification: Verification | None = None
    baseline_mode: Literal["auto", "reuse", "minimal", "full"] | None = None
    baseline_path: str | None = Field(default=None, min_length=1, max_length=1024)

    @model_validator(mode="after")
    def validate_options(self):
        names = [version.name.casefold() for version in self.milestones or []]
        if len(names) != len(set(names)):
            raise ValueError("同一计划内的版本名不能重复")
        if self.verification == "none" and self.intermediate_verification not in {None, "none"}:
            raise ValueError("整项免测不能要求中间版构建或测试")
        if self.baseline_mode == "reuse" and not self.baseline_path:
            raise ValueError("复用已复核清单需要填写工程内的 baseline_path")
        if self.baseline_path:
            if self.baseline_mode not in (None, "reuse", "auto"):
                raise ValueError("基线清单只能用于自动或复用模式")
            name = relative_path(self.baseline_path)
            if skip_import_path(name) or name != self.baseline_path:
                raise ValueError("请填写工程内可读取的复核清单路径")
        return self


def configure(run: dict, project: dict, execution: dict | None) -> None:
    """运行创建时一次解析；检查点续跑沿用保存的版本和验收范围。"""
    if run["execution_mode"] != "standalone":
        raise ValueError("新任务必须使用独立工程副本")
    stage = run["stage"]
    options = ExecutionOptions.model_validate(execution or {})
    route = run.get("task_route") or {}
    imported = run.get("source_import")
    special = bool(run.get("motion_required") or run.get("runtime_only"))
    if options.baseline_path or options.baseline_mode not in {None, "auto"}:
        if not imported or special:
            raise ValueError("自选基线仅适用于可编辑的导入工程")
        if options.baseline_mode in {"minimal", "full"}:
            raise ValueError("直接开发无需单独复测基线，请选择自动或复用清单")
    if imported and not special:
        run["baseline_mode"] = "reuse" if options.baseline_path else "auto"
        if options.baseline_path:
            run["baseline_path"] = options.baseline_path
    if options.milestones and (special or stage != "code"):
        raise ValueError("多版本开发需要可编辑的游戏工程")
    if stage not in {"art", "code"} or special:
        if options.verification in {"basic", "none"} and not (stage == "code" and options.verification == "basic"):
            raise ValueError("只有游戏开发和美术制作可指定免测")
        run.update(delivery_fields(run))
        return
    # 复测显式指令优先。其余只复用当前工程指纹未变化的有效回执。
    verification = options.verification or (route.get("verification") if stage == "code" else None) or "full"
    run["verification"] = verification
    run.update(delivery_fields(run))
    run["reuse_validation"] = verification != "none" and not route.get("force_retest")
    if stage != "code" or run.get("revision_brief"):
        return
    # 显式空清单表示本轮无需分版。
    versions = [v.model_dump() for v in options.milestones or []]
    if options.milestones is None:
        versions = [Milestone(name=label, request=f"按用户需求和工程版本清单完成 {label}，仅交付本版。").model_dump()
                    for label in route.get("versions", [])]
    if versions:
        final_only = route.get("final_tests_only")
        mid = options.intermediate_verification or ("none" if verification == "none" or final_only else "basic")
        if verification == "none" and mid != "none":
            raise ValueError("整项免测时中间版本也须选择免测；仅最终验收请把 verification 设为 full")
        # 旧表单可能显式传 full，分版也只做运行所需的构建。
        run["milestones"] = [dict(item, status="pending", verification=run["verification"] if i == len(versions) - 1
                                  else "none" if mid == "none" else "basic")
                             for i, item in enumerate(versions)]
        run["milestone_index"] = 0


def verify_baseline(workspace: Path, run: dict, original: Path | None = None) -> dict:
    """只采信原工程内的已上传清单，逐项对照初始文件，保护清单本身。"""
    from app.services.workflow import import_runtime, standalone

    name = run["baseline_path"]
    record = import_runtime.import_record(workspace)
    if not record or name not in record["files"]:
        raise ValueError("复核清单不在导入的原工程内，请检查相对路径")
    path = import_runtime.plain_path(workspace, name)
    if not path.is_file() or not path.stat().st_size:
        raise ValueError("复核清单已丢失或为空")
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    receipt = run.get("baseline_receipt")
    if digest != record["files"][name] or (receipt and digest != receipt["sha256"]):
        raise ValueError("复核清单已更改，请重新确认后再继续")
    if receipt:
        return receipt
    # 只有首次接收外部清单时比较完整游戏输入。后续阶段允许同一工单的真实改动。
    # 副本清单记录的是复制时的现状，还要和首次导入的原始快照比对。
    # 已交付版本在 prepare_version 里逐文件校验过签收 ZIP。此时清单绑定的是所选版本，
    # 将整份游戏再与第一次上传比较会把上一轮合法修改误判为基线被篡改。
    imported = import_runtime.import_record(original) if original is not None and not run.get("base_version") else record
    if not imported or imported["files"] != record["files"] or standalone.input_hashes(workspace) != record["files"]:
        raise ValueError("当前工程与已复核版本的文件指纹不一致，请重新复核")
    return {"path": name, "sha256": digest, "file_count": len(record["files"])}

