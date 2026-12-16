"""核实上游报告、资源清单及构建源码仍与已确认的交接版本一致。"""

import hashlib
import json
from collections.abc import Callable
from pathlib import Path

from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.stages import STAGE_IDS
from app.services.workflow.validation import verify_code_handoff, written_file_evidence
from app.services.workflow.workspace import checked_child


def _code_revisions(project: dict, stage_id: str, load_run: Callable[[str], dict]) -> tuple[dict, dict, dict]:
    # H5 的入口、样式与脚本既可能列入美术清单，也可能是新增关卡的实现文件。
    # 仅接受基于同一美术原始哈希、由本项目当前开发运行实际落盘的后继版本。
    code_base, code_writes, inherited = {}, {}, {}
    if project.get("link_pipeline") and stage_id in {"code", "test"}:
        code_id = next(item["run_id"] for item in project["stages"] if item["id"] == "code")
        # 返修第一轮尚未创建新开发运行，沿用已完成的上轮代码写入证据核对美术清单中的共享脚本。
        if not code_id and stage_id == "code" and project.get("pipeline", {}).get("previous_pipeline_id"):
            previous = project["pipeline_history"][-1]
            if previous["pipeline"]["id"] == project["pipeline"]["previous_pipeline_id"]:
                code_id = next(item["run_id"] for item in previous["stages"] if item["id"] == "code")
        if code_id:
            code = load_run(code_id)
            if code.get("link_pipeline") and code["project_id"] == project["id"] and code["stage"] == "code":
                code_base = code.get("initial_game_files", {})
                code_writes = written_file_evidence(code)
                inherited = code.get("inherited_art_revisions", {})
                # 排队期间若在首次快照前暂停，继承的共享脚本仍能用刚核验的上轮摘要复核。
                # 只接受完全相同的字节，开始执行后的写入仍须有本轮快照和真实写入回执。
                if "initial_game_files" not in code and not code_writes and stage_id == "code":
                    code_base = inherited
    return code_base, code_writes, inherited


def verify_dependencies(project: dict, stage_id: str, *, workspace: Path, store: Path,
                        load_run: Callable[[str], dict], verify_snapshot: Callable) -> dict[str, str]:
    """只核验已确认的阶段交接输入，避免锁住无关的工作区观测文件。

    报告、资源清单及明确引用的资源必须仍与归档一致；代码阶段还绑定已执行
    构建和测试的最终源码清单。测试阶段可新增有记录的补测脚本，不能改写上游输入。
    """
    index = STAGE_IDS.index(stage_id)
    code_base, code_writes, inherited = _code_revisions(project, stage_id, load_run)
    verified_revisions = {}
    retired = RetiredArtifacts.load(store) if index else None
    for stage in project["stages"][:index]:
        if stage["status"] != "completed" or not stage["run_id"]:
            raise ValueError("必须先确认所有前置阶段的真实产物")
        try:
            upstream = load_run(stage["run_id"])
            if upstream["status"] != "completed":
                raise ValueError("上游运行尚未确认")

            # 旧候选可与最终资源同名。沿用第一个最终版本，只建立本轮核验的路径索引。
            final_by_path = {}
            for item in upstream["artifacts"]:
                if not item.get("preview"):
                    final_by_path.setdefault(item["path"], item)

            def verify_file(relative: str, *, art_asset: bool = False) -> tuple[dict, Path]:
                artifact = final_by_path.get(relative)
                if not artifact:
                    raise ValueError(f"交接文件缺少归档快照：{relative}")
                archived = verify_snapshot(upstream["id"], artifact, retired)
                current = checked_child(workspace, relative)
                digest = hashlib.sha256(current.read_bytes()).hexdigest() if current.is_file() else None
                if digest != artifact["sha256"]:
                    # 自动返工可能新建开发运行。只继承上次经过本函数比对的版本，所有后续修改重新查证。
                    allowed_base = inherited.get(relative, artifact["sha256"])
                    allowed_current = code_writes.get(relative, inherited.get(relative))
                    if (not art_asset or not digest or current.suffix.lower() not in {".html", ".htm", ".css", ".js", ".mjs", ".ts"}
                            or code_base.get(relative) != allowed_base or digest != allowed_current):
                        raise ValueError(f"交接文件已修改或丢失：{relative}")
                    verified_revisions[relative] = digest
                return artifact, archived

            verify_file(f"workflow/{stage['id']}.md")
            if stage["id"] == "art":
                _, manifest_path = verify_file("workflow/art-manifest.json")
                # 从已确认快照读取清单，不能信任外部替换后的资源列表。
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                for asset in manifest["assets"]:
                    resource, _ = verify_file(asset["path"], art_asset=True)
                    if resource["sha256"] != asset["sha256"]:
                        raise ValueError(f"资源快照与已确认清单不一致：{asset['path']}")
            if stage["id"] == "code":
                test_stage = next(item for item in project["stages"] if item["id"] == "test")
                test_run = load_run(test_stage["run_id"]) if test_stage.get("run_id") else None
                verify_code_handoff(upstream, workspace, test_run,
                                    manifest_dir=store / "inputs" / upstream["id"] / "validation-sources")
        except (ValueError, FileNotFoundError, KeyError, TypeError, OSError) as error:
            raise ValueError(f"前置阶段「{stage['label']}」的已确认输入已变化或证据缺失，请重跑并确认该阶段：{error}") from error
    return verified_revisions
