"""将用户明确授权的工作范围冻结到运行中。自然语言与结构化入口共用约束。"""

import hashlib
import re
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
    """保留原客户端入参，工程交付由服务端统一按实际运行入口构建。"""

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


def brief_text(brief: str | dict) -> str:
    return brief if isinstance(brief, str) else "\n".join(str(brief.get(key, "")) for key in ("idea", "scope"))


def requested_verification(text: str) -> Verification:
    """只在明确授权时降低独立副本的验证范围，保留疑问、双重否定和部分免测的默认验证。"""
    if re.search(r"(?:别|不要|不得|禁止|不能|不可|不允许|不希望)\s*(?:跳过|取消|省略|不做|不测)|"
                 r"完整(?:验收|回归|测试)|全量(?:验收|回归|测试)|(?:必须|仍需|务必|仍要|但要)(?:验收|测试|验证)|"
                 r"能否|能不能|可否|要不要|是否|[吗么][。！\s]*$|(?:中间|最终|最后).{0,10}(?:验收|测试|验证)|"
                 r"\b(?:do not|don't|never|must not|should not|cannot|can't)\s+skip\b|"
                 r"\b(?:can|could|may|should|would)\s+(?:I|we|you)\s+skip\b|"
                 r"\b(?:must|still|but|and)\s+(?:verify|test|validate)\b|[?？]", text, re.I):
        return "full"
    if re.search(r"只(?:需|做|要)?(?:构建|编译)|仅(?:做)?构建|\bbuild only\b", text, re.I):
        return "basic"
    # 免测指令后可附游戏地址或交付动作。“skip tests for ads”只排除了广告测试。
    end = r"$|[，。！,.;；!]|https?://"
    if re.search(r"(?:不用|不必|无需|不需要|不做|不要|免|跳过|省略|不)\s*(?:再|进行|做|跑)?\s*(?:任何|所有|全部)?"
                 r"(?:验证|验收|测试|试玩)(?:和|与|及|、|/)?(?:验证|验收|测试|试玩)?"
                 rf"(?=\s*(?:{end}|直接|即可|环节|阶段|(?:并|然后|再)?(?:打包|交付|导出)))|"
                 r"\b(?:skip (?:all )?(?:tests?|testing|verification)|without (?:tests?|testing)|no tests?)\b"
                 rf"(?:\s+(?:needed|required|necessary|please))?(?=\s*(?:{end}|and (?:package|deliver|export|zip)\b))", text, re.I):
        return "none"
    return "full"


def requested_milestones(text: str) -> list[dict]:
    """展开有明确开发意图的版本范围。只做本版、历史对照和模糊范围不扩展为多个工单。"""
    if (not re.search(r"开发|完成|推进|交付|执行|迭代|逐版|实现|按计划|接力|开工|连续|implement|deliver|develop", text, re.I)
            or re.search(r"只做|只开发|仅做|仅限|本次只|(?:先不|暂不|不做|不要做|不开发|不要)(?!测试|验证|验收)|"
                         r"不含|不包括|以后再|下次再|暂缓|已完成|仅分析|只分析|只出|评估|是否|如果|[?？]", text)):
        return []
    match = re.search(r"(?<![a-z0-9])R(\d{1,3})(\.\d{1,2})?\s*(?:[-~～—–→]|到|至|through|to|"
                      r"[，,、]?\s*再(?:按计划)?(?:推进|开发|交付|执行)(?:到|至))\s*R(\d{1,3})(?![\da-z]|\.\d)", text, re.I)
    if not match:
        return []
    first, last = int(match[1]), int(match[3])
    if last <= first or last - first >= MAX_MILESTONES:
        raise ValueError(f"请明确按升序排列的版本范围，每次最多 {MAX_MILESTONES} 个版本")
    labels = [f"R{first}{match[2] or ''}", *(f"R{i}" for i in range(first + 1, last + 1))]
    return [{"name": label, "request": f"按用户原始需求和工程内的版本清单完成 {label}，仅交付本版。", "requirements": []}
            for label in labels]


def configure(run: dict, project: dict, execution: dict | None) -> None:
    """运行创建时一次解析；检查点续跑沿用保存的版本和验收范围。"""
    standalone = run["execution_mode"] == "standalone"
    stage = run["stage"]
    plan = project.get("production_plan") or {}
    if not standalone and run.get("pipeline_id"):
        execution = plan.get("execution")
    options = ExecutionOptions.model_validate(execution or {})
    text = run["prompt"] if standalone else run.get("revision_brief") or brief_text(project.get("brief", ""))
    imported = run.get("source_import")
    special = bool(run.get("motion_required") or run.get("runtime_only"))
    if options.baseline_path or options.baseline_mode not in {None, "auto"}:
        if not imported or special or run.get("link_pipeline"):
            raise ValueError("自选基线仅适用于普通导入工程，原包试玩与链接恢复沿用专用验收")
        if standalone and options.baseline_mode in {"minimal", "full"}:
            raise ValueError("独立副本直接开工，无原型复测阶段。请选择自动或复用清单")
    if imported and not special:
        run["baseline_mode"] = "reuse" if options.baseline_path else options.baseline_mode or "auto"
        if not standalone and run["baseline_mode"] == "auto":
            run["baseline_mode"] = "minimal"
        if options.baseline_path:
            run["baseline_path"] = options.baseline_path
    if options.verification in {"basic", "none"} and (not standalone or stage not in {"art", "code"} or special):
        if not (options.verification == "basic" and (run.get("pipeline_id") or (stage == "code" and not run.get("runtime_only")))):
            raise ValueError("仅独立编码或美术副本可免构建，正式交付必须提供可运行的工程")
    if options.milestones and (special or run.get("link_pipeline") or (not standalone and not run.get("pipeline_id"))):
        raise ValueError("分版本开发适用于独立编码或普通四阶段计划，不适用于只读试玩和专用恢复流程")
    if standalone and options.milestones and stage != "code":
        raise ValueError("多版本开发需要独立编码阶段")
    if stage not in {"art", "code"} or special:
        run.update(delivery_fields(run))
        return
    verification = options.verification or (requested_verification(text) if standalone else "full")
    run["verification"] = verification
    run.update(delivery_fields(run))
    run["reuse_validation"] = (
        verification != "none" and not run.get("link_pipeline") and not run.get("runtime_only")
        and not (not standalone and plan.get("auto_publish"))
        and not re.search(r"重新(?:验证|测试|验收)|全量(?:重测|回归)|强制(?:验证|重测)|完整(?:复测|重测)|rerun tests", text, re.I)
    )
    # 测试退回的返修只处理当前问题，不从第一版重新执行已完成的计划。
    if stage != "code" or (not standalone and (project.get("pipeline") or {}).get("repair_cycles")):
        return
    planned = None if run.get("revision_brief") else options.milestones
    versions = [v.model_dump() for v in planned or []]
    if planned is None and (standalone or run.get("pipeline_id")) and not run.get("link_pipeline"):
        versions = requested_milestones(text)
    if versions:
        final_only = re.search(r"只(?:在|对)?(?:最后|最终)(?:一)?版(?:做|进行)?(?:测试|验收|验证)", text)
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
    imported = import_runtime.import_record(original) if original is not None else record
    if not imported or imported["files"] != record["files"] or standalone.input_hashes(workspace) != record["files"]:
        raise ValueError("当前工程与已复核版本的文件指纹不一致，请重新复核")
    return {"path": name, "sha256": digest, "file_count": len(record["files"])}

