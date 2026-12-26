"""产物收集、快照归档与字节校验。逻辑路径用于交接，不用作美术快照的写入地址。"""

import hashlib
import json
import mimetypes
import os
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import BinaryIO
from uuid import NAMESPACE_URL, uuid4, uuid5

from app.services.workflow.artifact_privacy import RetiredArtifacts
from app.services.workflow.import_archive import skip_import_path
from app.services.workflow.validation import written_file_evidence
from app.services.workflow.verification_policy import run_only
from app.services.workflow.workspace import checked_child


def artifact_directory(store: Path, run_id: str) -> Path:
    """快照根必须在私有存储内，不能把某个运行的目录链接到其他运行或在线工作区。"""
    root = store / "artifacts"
    if root.is_symlink() or (root / run_id).is_symlink():
        raise ValueError("产物归档目录不能使用符号链接")
    return checked_child(root, run_id)


def verify_snapshot(base: Path, artifact: dict) -> Path:
    """下载、交接与发布都要重新校验文件边界和内容，防止快照被替换。"""
    path = checked_child(base, artifact["stored_path"])
    if not path.is_file():
        raise ValueError("产物已丢失或哈希不匹配")
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != artifact["sha256"]:
            raise ValueError("产物已丢失或哈希不匹配")
    return path


def artifact_record(run_id: str, name: str, stored_path: str, size: int, digest: str,
                    provenance: str, *, identifier: str | None = None) -> dict:
    """预览和阶段归档共用原有的文件类型、链接与元数据契约。"""
    identifier = identifier or uuid4().hex
    path = Path(name)
    mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
    kind = "image" if mime.startswith("image/") else "text" if (
        mime.startswith("text/") or path.suffix in {".json", ".ts", ".js", ".md"}
    ) else "file"
    return {"id": identifier, "name": path.name, "path": name, "stored_path": stored_path,
            "kind": kind, "size": size, "sha256": digest, "provenance": provenance,
            "url": f"/api/workflow/artifacts/{run_id}/{identifier}"}


def art_snapshot(base: Path, run_id: str, name: str, digest: str, source: BinaryIO, provenance: str) -> dict:
    """只把哈希一致的完整字节发布到运行私有目录；同路径的每个版本都有稳定标识。"""
    identifier = uuid5(NAMESPACE_URL, f"{run_id}/{name}/{digest}").hex
    stored_path = f".art-snapshots/{digest}/{Path(name).name}"
    target = checked_child(base, stored_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        # 命中预览副本也要核验本次交接的输入，不能拿旧扫描结果冒充此刻的工作区版本。
        if hashlib.file_digest(source, "sha256").hexdigest() != digest:
            raise ValueError("美术产物在归档期间发生变化，快照哈希不匹配")
    else:
        # 先写临时文件再独占建立目录项。崩溃或复制期间工作区改变，均不会留下可下载的半张图。
        with NamedTemporaryFile(dir=target.parent) as temporary:
            actual = hashlib.sha256()
            while chunk := source.read(1024 * 1024):
                actual.update(chunk)
                temporary.write(chunk)
            if actual.hexdigest() != digest:
                raise ValueError("美术产物在归档期间发生变化，快照哈希不匹配")
            temporary.flush()
            try:
                os.link(temporary.name, target)
            except FileExistsError:
                pass  # 并发创建者也须通过下面的完整性检查，不能覆盖已有快照。
            else:
                return artifact_record(run_id, name, stored_path, temporary.tell(), digest, provenance,
                                       identifier=identifier)
    with target.open("rb") as existing:
        if hashlib.file_digest(existing, "sha256").hexdigest() != digest:
            raise ValueError("已有美术快照哈希不匹配，拒绝复用或覆盖")
    return artifact_record(run_id, name, stored_path, target.stat().st_size, digest, provenance, identifier=identifier)


def merge_art_previews(previous: list[dict], collected: list[dict], *, passed: bool) -> list[dict]:
    """只提升此次成功归档的同版本；已发过链接的其他候选仍可按原 ID 下载。"""
    previews = {(item["path"], item["sha256"]): item for item in previous if "preview" in item}
    if not previews:
        return collected
    result = []
    for item in collected:
        preview = previews.pop((item["path"], item["sha256"]), None)
        result.append({**preview, "preview": not passed} if preview else item)
    return [*result, *({**item, "preview": True} for item in previews.values())]


def _include_manifest_assets(workspace: Path, paths: list[str], after: dict, reference_paths: set[str]) -> None:
    """美术清单中的已有资源和大文件也要交接，保留原清单顺序。"""
    manifest = workspace / "workflow" / "art-manifest.json"
    if manifest.is_file():
        if "workflow/art-manifest.json" in after and "workflow/art-manifest.json" not in paths:
            paths.append("workflow/art-manifest.json")
        try:
            for asset in json.loads(manifest.read_text(encoding="utf-8")).get("assets", []):
                name = asset.get("path")
                # 明确交接的资源即使超过普通快照大小上限，也必须有完整证据快照。
                if isinstance(name, str) and name not in after:
                    resource = checked_child(workspace, name)
                    if resource.is_file() and not resource.is_symlink():
                        after[name] = hashlib.sha256(resource.read_bytes()).hexdigest()
                if name in after and name not in paths:
                    paths.append(name)
                if name in after:
                    reference_paths.add(name)
        except (ValueError, TypeError, AttributeError):
            pass


def collect_artifacts(store: Path, run_id: str, current: dict, workspace: Path, *,
                      paths: list[str], after: dict[str, str], deliver_source_archive: bool) -> list[dict]:
    """将本轮变更与清单指定的交接文件归档。大文件的实测哈希补入本次扫描结果。"""
    if current.get("runtime_only"):
        # 只读试玩只向调用方交付报告。探查截图留在隔离副本，原游戏素材与源码不作为产物归档。
        paths = [name for name in paths if Path(name).parts[0] in {"workflow", "docs", "evidence"}
                 and Path(name).suffix.lower() in {".md", ".json"}]
    deliveries = {"releases/modified-project.zip"}
    runtime = {"releases/game-h5.zip", "releases/delivery.json"}
    if current.get("package_policy") == "h5-v1":
        runtime.add("releases/package-report.json")
        if any(item["type"] == "package_verified" for item in current["events"]):
            deliveries.update(runtime)
            # 完整工程不导出 workflow/。补发测试入场时已经冻结的美术清单，便于复跑依赖它的旧用例。
            manifest = "workflow/art-manifest.json"
            if (deliver_source_archive and current["stage"] == "test" and current.get("execution_mode") != "standalone"
                    and manifest in after and manifest not in paths
                    and current.get("initial_snapshot", {}).get(manifest) == after[manifest]):
                paths.append(manifest)
        else:
            paths = [name for name in paths if name not in runtime]
    elif current.get("validation_policy") == "incremental-v1" or run_only(current):
        # npm 导入工程也会生成运行包。和工程包一起单独归档，避免大于 5 MB 时被普通快照忽略。
        deliveries.update(runtime)
    if current.get("game_delivery"):
        deliveries.update(runtime | {"releases/package-report.json"})
    if (current.get("source_import") or current.get("game_delivery")) and not deliver_source_archive:
        paths = [path for path in paths if path not in deliveries]
    # 经最终验收的工程及运行包不受普通文本快照的 5 MB 限制。
    for name in sorted(deliveries) if deliver_source_archive else ():
        archive = workspace / name
        if archive.is_file() and not archive.is_symlink():
            with archive.open("rb") as stream:
                after[name] = hashlib.file_digest(stream, "sha256").hexdigest()
            if name not in paths:
                paths.append(name)
    report = f"workflow/{current['stage']}.md"
    write_hashes = written_file_evidence(current)
    written_paths = set(write_hashes)
    validation_paths = set()
    reference_paths = set()
    generated_hashes = {}
    processed_hashes = {}
    for item in current["events"]:
        if item["type"] == "validation_completed":
            validation_paths.update(item["data"].get("changed_paths", []))
        if item["type"] == "image_generated":
            generated_hashes[item["data"]["path"]] = item["data"]["sha256"]
        if item["type"] == "image_processed":
            processed_hashes[item["data"]["path"]] = item["data"]["sha256"]
        if item["type"] == "package_assets_baked":
            processed_hashes.update(item["data"]["files"])
        if item["type"] == "reference_asset_copied":
            reference_paths.add(item["data"]["path"])
        if item["type"] == "unity_assets_exported":
            # 导出的归档通常超过普通快照上限。只接收工具实际生成且仍与原哈希一致的字节。
            data = item["data"]
            name = f"releases/unity-assets-{data['sha256']}.zip"
            if data["path"] != name or name in reference_paths:
                continue
            archive = checked_child(workspace, name)
            if archive.is_file() and not archive.is_symlink():
                with archive.open("rb") as stream:
                    digest = hashlib.file_digest(stream, "sha256").hexdigest()
                if digest == data["sha256"]:
                    after[name] = digest
                    reference_paths.add(name)
                    if name not in paths:
                        paths.append(name)
    # 重构与返修可能沿用同一清单。测试交付一并归档原件索引和计划，避免只剩截图无法追溯。
    if current.get("motion_required") and current["stage"] in {"code", "test"}:
        from app.services.workflow.recovery_motion import INDEX, PLAN, REVIEW
        include_review = current["stage"] == "test"
        if current.get("validation_policy") == "incremental-v1":
            # 退回或中断的测试不能把共享目录里上次通过的表现对照交付给本次调用方。
            from app.services.workflow.recovery_scope import last_event
            signed = last_event(current, "recovery_review_saved")
            include_review = (include_review and signed.get("verdict") == "PASS" and REVIEW in after
                              and signed.get("hashes", {}).get(REVIEW) == after[REVIEW])
            if not include_review:
                paths = [p for p in paths if p != REVIEW]
        for name in (INDEX, PLAN, REVIEW) if include_review else (INDEX, PLAN):
            if name in after and name not in paths:
                paths.append(name)
        for item in current["events"]:
            if item["type"] == "original_motion_probed" and item["data"].get("exit_code") == 0:
                data = item["data"]
                validation_paths.update(f"{data['directory']}/{file}" for file in data["files"])
    # 相同正文的合法重写仍需真实工具成功证据，单纯读取旧报告不能通过门禁。
    rewritten = report in written_paths
    if report in after and report not in paths and rewritten:
        paths.append(report)
    # 已有授权资源也属于美术交接产物；依据实际清单快照，供前端直接预览。
    if current["stage"] == "art":
        _include_manifest_assets(workspace, paths, after, reference_paths)
        # 清单也可能引用上次成功时的工程包。失败或尚未获得本次交付资格时不能将其补回。
        if current.get("source_import"):
            paths = [name for name in paths if name not in runtime | deliveries
                     or (deliver_source_archive and name in deliveries)]
    base = artifact_directory(store, run_id)
    # 全部候选（包括恢复时保留的 ZIP 和美术清单补入项）共用已证实的私有字节索引。
    retired = RetiredArtifacts.load(store)
    result = []
    for name in paths:
        if skip_import_path(name) or retired.matches(name, after[name]):
            continue
        source = checked_child(workspace, name)
        provenance = "workspace_observation"
        if name in reference_paths:
            provenance = "reference_asset"
        if name in validation_paths:
            provenance = "validation_output"
        if name in written_paths and write_hashes[name] == after[name]:
            provenance = "agent_edit"
        if generated_hashes.get(name) == after[name]:
            provenance = "generated_asset"
        # 只标记仍与实际处理结果相同的版本，后续外部改动不能沿用旧来源。
        if processed_hashes.get(name) == after[name]:
            provenance = "processed_asset"
        if current["stage"] == "art" or current.get("revision_count"):
            # 原任务续做也按内容单独归档，不能覆盖旧链接引用的同名文件。
            with source.open("rb") as stream:
                result.append(art_snapshot(base, run_id, name, after[name], stream, provenance))
        else:
            target = checked_child(base, name)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
            result.append(artifact_record(run_id, name, name, target.stat().st_size, after[name], provenance))
    return result
