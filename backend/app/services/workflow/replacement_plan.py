"""将已签收的换皮交接 ZIP 与导入基线逐项核对，准备隔离执行器的输入。"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory

from app.services.workflow import project_imports, reference_tools


def _sha256(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise ValueError("交接清单中缺少有效的 SHA-256")
    return value


def _text(value: object) -> str:
    if not isinstance(value, str) or not value or len(value) > 1024:
        raise ValueError("交接清单中的名称不能为空或超过长度上限")
    return value


def _integer(value: object, *, minimum: int = 1) -> int:
    if type(value) is not int or value < minimum:
        raise ValueError("交接清单中的数量、尺寸或格式无效")
    return value


def _rows(value: object) -> list[dict]:
    if (not isinstance(value, list) or len(value) > reference_tools.MAX_ENTRIES
            or not all(isinstance(row, dict) for row in value)):
        raise ValueError("交接清单应由有界的记录列表组成")
    return value


def _json_member(opened: tuple, name: str) -> dict:
    archive, _, members = opened
    content, _ = reference_tools._read_member(archive, members, name)
    value = json.loads(content)
    if not isinstance(value, dict):
        raise ValueError(f"交接资料 {name} 必须是 JSON 对象")
    return value


def _file_sha(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _texture_targets(index: dict) -> tuple[dict, dict]:
    """以最终处置清单为准；保留、空占位和待审核对象只计数，绝不写入候选目录。"""
    textures = _rows(index.get("textures"))
    by_batch = defaultdict(list)
    counts = Counter()
    seen = set()
    for texture in textures:
        identity = _text(texture.get("originalTexture"))
        container, _, number = identity.rpartition("::")
        container = reference_tools._relative(container).as_posix()
        if not re.fullmatch(r"-?[1-9][0-9]{0,18}", number) or not -(2**63) <= int(number) < 2**63:
            raise ValueError("交接清单中的 Unity 对象 ID 无效")
        key = (container.casefold(), int(number))
        if key in seen:
            raise ValueError(f"交接清单重复声明了 Unity 对象 {identity}")
        seen.add(key)
        decision = _text(texture.get("disposition"))
        counts[decision] += 1
        if decision != "verified-native-candidate":
            continue
        size = texture.get("size")
        if not isinstance(size, list) or len(size) != 2:
            raise ValueError(f"贴图 {identity} 缺少宽高")
        # 候选文件只用服务器分配的名字，ZIP 成员名和对象路径不会直接用于落盘。
        by_batch[_text(texture.get("batch"))].append({
            "member": reference_tools._relative(texture.get("candidateZipMember")).as_posix(),
            "bytes": _integer(texture.get("candidateNativeBytes")),
            "container": container, "path_id": int(number), "name": _text(texture.get("name")),
            "width": _integer(size[0]), "height": _integer(size[1]),
            "format": _integer(texture.get("unityTextureFormat"), minimum=0),
            "mip_count": _integer(texture.get("mipCount")),
            "original_sha256": _sha256(texture.get("originalNativeSha256")),
            "candidate_sha256": _sha256(texture.get("candidateNativeSha256")),
        })
    if index.get("originalTexture2DCount") != len(textures) or index.get("counts") != dict(counts):
        raise ValueError("贴图数量与最终处置清单不符")
    return dict(by_batch), dict(counts)


def _web_targets(rows: object) -> dict:
    """网页层按相对路径区分覆盖与新增；仅接受网页、样式、静态图片。"""
    targets = {}
    folded = set()
    for row in _rows(rows):
        name = reference_tools._relative(row.get("path")).as_posix()
        path = Path(name)
        if (path.suffix.lower() not in {".html", ".htm", ".css", ".png", ".webp", ".jpg", ".jpeg", ".gif", ".avif", ".svg"}
                or path.parts[0].lower() in project_imports.RESERVED_DIRS | project_imports.SKIP_DIRS):
            raise ValueError(f"网页层交接目标必须是游戏内的页面、样式或图片文件：{name}")
        if name.casefold() in folded or "replaceOriginalSha256" not in row:
            raise ValueError(f"网页层目标重复或未声明覆盖条件：{name}")
        folded.add(name.casefold())
        original = row["replaceOriginalSha256"]
        targets[name] = {
            "path": name, "bytes": _integer(row.get("bytes")), "sha256": _sha256(row.get("sha256")),
            "original_sha256": None if original is None else _sha256(original),
        }
    return targets


def _stage_member(opened: tuple, staging: Path, destination: str, member: str, size: int, digest: str) -> None:
    archive, _, members = opened
    content, _ = reference_tools._read_member(archive, members, member)
    if len(content) != size or hashlib.sha256(content).hexdigest() != digest:
        raise ValueError(f"候选资源 {member} 的字节数或 SHA-256 与交接清单不符")
    (staging / destination).write_bytes(content)


def _prepare_packets(staging: Path, plan: dict, resolve_reference: Callable[[str], Path],
                     by_batch: dict, web_targets: dict, source_hash: str, archive_hash: str) -> tuple[list, list, list]:
    """只解析最终清单点名的有效包；不跟随旧批次、本机路径、附带脚本或额外写入指令。"""
    textures, web_files, receipts = [], [], []
    batches, references = set(), set()
    declared = _rows(plan.get("canonicalApplyPackets"))
    if sum(_integer(item.get("byteCount")) for item in declared) > project_imports.MAX_UPLOAD_BYTES:
        raise ValueError("换皮候选包总量超过单个导入工程上限")
    selected_size = sum(row["bytes"] for targets in by_batch.values() for row in targets)
    if selected_size + sum(row["bytes"] for row in web_targets.values()) > project_imports.MAX_EXPANDED_BYTES:
        raise ValueError("候选内容大小超过导入工程解包上限")

    written_web = set()
    for packet in declared:
        batch = _text(packet.get("batch"))
        relative = reference_tools._relative(packet.get("factoryReferencePath"))
        if batch in batches or relative.as_posix() in references:
            raise ValueError("重复的换皮批次或参考包")
        batches.add(batch)
        references.add(relative.as_posix())
        path = resolve_reference(relative.as_posix())
        with reference_tools.open_reference_zip(path, relative) as opened:
            _, meta, _ = opened
            if (meta["archive_sha256"] != _sha256(packet.get("sha256"))
                    or path.stat().st_size != packet["byteCount"]
                    or meta["total_entries"] != _integer(packet.get("zipEntryCount"))):
                raise ValueError(f"批次 {batch} 的 ZIP 哈希、大小或条目数不符")
            manifest = _json_member(opened, "manifest.json")
            if manifest.get("batch") != batch:
                raise ValueError(f"候选包标记的批次与 {batch} 不符")
            receipts.append({"batch": batch, "reference": relative.as_posix(), "sha256": meta["archive_sha256"]})

            if packet.get("type") == "web":
                if manifest.get("originalZipSha256") != archive_hash or batch in by_batch:
                    raise ValueError(f"网页批次 {batch} 与原包或资源层级不符")
                for name, row in _web_targets(manifest.get("files")).items():
                    if web_targets.get(name) != row or name in written_web:
                        raise ValueError(f"网页批次与最终覆盖清单不一致：{name}")
                    written_web.add(name)
                    candidate = f"web/{len(web_files):06d}.bin"
                    _stage_member(opened, staging, candidate, name, row["bytes"], row["sha256"])
                    web_files.append({"path": name, "original_sha256": row["original_sha256"],
                                      "sha256": row["sha256"], "candidate_path": candidate})
                continue

            if manifest.get("sourceUnityDataSha256") != source_hash:
                raise ValueError(f"批次 {batch} 面向不同的 Unity 数据文件")
            for row in by_batch.get(batch, []):
                candidate = f"textures/{len(textures):06d}.bin"
                _stage_member(opened, staging, candidate, row["member"], row["bytes"], row["candidate_sha256"])
                target = {key: value for key, value in row.items() if key not in {"member", "bytes"}}
                textures.append({**target, "candidate_path": candidate})
    if set(by_batch) - batches or set(web_targets) != written_web:
        raise ValueError("存在未取得对应候选包的贴图或网页文件")
    return textures, web_files, receipts


def prepare_replacement_plan(*, project_id: str, plan_reference: str, resolve_reference: Callable[[str], Path],
                             verify_source_archive: Callable[[str], None], source_data: Path,
                             workspace: Path, output_directory: Path) -> dict:
    """核实项目、上游原包、当前数据和候选；输出原生文件、网页文件与 worker.json，不改工程。

    resolve_reference 必须校验每份 ZIP 的调用方归属与上传收据。verify_source_archive 由服务端
    对照受信的导入收据/上游基线，失败应抛错。output_directory 是调用方提供的空目录或新路径。
    """
    relative = reference_tools._relative(plan_reference)
    plan_path = resolve_reference(relative.as_posix())
    with reference_tools.open_reference_zip(plan_path, relative) as opened:
        _, meta, _ = opened
        plan = _json_member(opened, "apply-plan.json")
        if plan.get("existingIsolatedProject") != project_id:
            raise ValueError("交接清单指定的隔离项目与本次项目不符")
        archive_hash = _sha256(plan.get("sourceOriginalZipSha256"))
        verify_source_archive(archive_hash)
        source_hash = _sha256(plan.get("sourceUnityDataSha256"))
        index = _json_member(opened, reference_tools._relative(plan.get("textureIndex")).as_posix())
        plan_hash = meta["archive_sha256"]
    # 当前副本必须仍与交接基线一致，包括三个字节层次中可在宿主直接验证的外层数据。
    data_relative = source_data.relative_to(workspace) if source_data.is_absolute() else source_data
    data_path = reference_tools._inside(workspace, reference_tools._relative(data_relative.as_posix()))
    if not data_path.is_file() or _file_sha(data_path) != source_hash or index.get("sourceUnityDataSha256") != source_hash:
        raise ValueError("当前隔离副本或贴图索引与原 Unity 数据哈希不符")
    stages = plan.get("sourceDataByteStages")
    if not isinstance(stages, dict) or stages.get("compressedDataSha256") != source_hash:
        raise ValueError("Unity 数据各层的源哈希缺失或不一致")
    worker = {"source_sha256": source_hash, "web_data_sha256": _sha256(stages.get("webDataSha256")),
              "unityfs_sha256": _sha256(stages.get("innerUnityFsSha256"))}
    by_batch, counts = _texture_targets(index)
    if plan.get("counts") != counts:
        raise ValueError("最终计划与处置索引的候选数量不符")
    web_targets = _web_targets(plan.get("webLayerChanges"))
    for name, row in web_targets.items():
        target = reference_tools._inside(workspace, Path(name))
        if row["original_sha256"] is None:
            if target.exists():
                raise ValueError(f"预期新增的网页目标已经存在：{name}")
        elif not target.is_file() or _file_sha(target) != row["original_sha256"]:
            raise ValueError(f"待覆盖的网页目标与交接基线不符：{name}")
    if not by_batch and not web_targets:
        raise ValueError("交接清单没有待生效的贴图或网页文件")

    # 任何一件损坏或无权访问都会清除暂存结果；完整校验后以目录改名一次交付。
    if output_directory.is_symlink() or (output_directory.exists()
                                         and (not output_directory.is_dir() or any(output_directory.iterdir()))):
        raise ValueError("候选输出目录必须是新的或空目录")
    output_directory.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output_directory.parent) as temporary:
        staging = Path(temporary) / "prepared"
        (staging / "textures").mkdir(parents=True)
        (staging / "web").mkdir()
        textures, web_files, receipts = _prepare_packets(staging, plan, resolve_reference, by_batch, web_targets,
                                                        source_hash, archive_hash)
        worker["textures"] = textures
        (staging / "worker.json").write_text(json.dumps(worker, ensure_ascii=False), encoding="utf-8")
        staging.rename(output_directory)
    return {"project_id": project_id, "plan_reference": relative.as_posix(), "plan_sha256": plan_hash,
            "source_archive_sha256": archive_hash, "source_sha256": source_hash, "counts": counts,
            "textures": textures, "web_files": web_files, "packets": receipts}
