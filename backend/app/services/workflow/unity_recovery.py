"""处理已核验的 Unity WebGL 发行工程。保留原程序、资源数据和加载库，不生成替身引擎。"""

import hashlib
import json
import re
from pathlib import Path

from PIL import Image, ImageChops

from app.services.workflow import game_sources, project_imports
from app.services.workflow.auto_source import RecoveryRequired


def prepare(root: Path, owner: str, url: str, brief: str | dict, upload_id: str | None,
            receipt: RecoveryRequired | None) -> tuple[dict, dict]:
    """以实际上传件建立可改 Web 层基线。允许开发者补入本地依赖或外置素材，逐项匹配核心文件。"""
    if receipt and not upload_id:
        supplied = project_imports.supplied_runtime(root, owner, receipt.runtime_sha256)
        if supplied:
            upload_id = supplied.parent.name
    if not upload_id:
        raise ValueError("等待你提供可修改的 Unity WebGL ZIP，需包含可用于独立运行的入口和依赖。")
    record = project_imports._read_record(root, upload_id, owner)
    info, payload, hashes = project_imports.unity_build(root, owner, upload_id, supplied=True)
    if receipt:
        original, _, expected = project_imports.unity_build(root, owner, receipt.runtime_upload_id, supplied=False)
        if original["sha256"] != receipt.runtime_sha256 or expected != hashes:
            raise ValueError("补件与已冻结 Unity 程序或数据版本不一致。其他发行版本请另建上传恢复请求。")
    name, logo = game_sources.brand_changes(brief)
    digest = info["sha256"]
    # 与 Defold 解包流程分开。这里的 ZIP 是同版 Web 构建，不能宣称还原了编辑器工程。
    recovery = {"runtime_sha256": receipt.runtime_sha256 if receipt else digest,
                "package_sha256": digest, "components": payload, "hashes": hashes,
                "original_status": receipt.status if receipt else "developer_upload",
                "brand": {"name": name, "logo": logo, "reskin": game_sources.requests_reskin(brief)}}
    selection = {"upload_id": upload_id, "project_root": info["project_root"], "preserve_paths": sorted(payload.values())}
    origin = {"source_url": url, "method": "user_upload" if record.get("user_supplied") else "verified_runtime", "package_kind": "web-release",
              "filename": info["filename"], "archive_sha256": digest, "project_root": info["project_root"],
              "version": digest[:16], "unity_recovery": recovery}
    return selection, origin


def inspect(workspace: Path, run: dict, record: dict | None) -> dict:
    """基线只接受服务器签收的文件和摘要，输出可读清单，不将编译产物拼进模型上下文。"""
    from app.services.workflow.import_runtime import plain_path

    if not record:
        raise ValueError("缺少原版 Unity 工程的服务器签收记录")
    source = record["source_import"]
    frozen = run["unity_recovery"]
    if (source.get("origin", {}).get("unity_recovery") != frozen or source["sha256"] != frozen["package_sha256"]
            or source["engine_profile"]["source_engine"] != "unity"):
        raise ValueError("Unity 恢复任务与当前工程的来源不一致")
    for role, name in frozen["components"].items():
        with plain_path(workspace, name).open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != record["files"].get(name) or digest != frozen["hashes"][role]:
            raise ValueError("原始 Unity 构建已被改动，请恢复文件 " + name)
    files = sorted(name for name in record["files"] if name not in frozen["components"].values())
    return {"components": frozen["components"], "package_sha256": source["sha256"], "brand": frozen["brand"],
            "editable_candidates": files[:80], "candidate_count": len(files), "original_status": frozen["original_status"],
            "scope": "基于原版编译程序和数据，只改 Web 集成和可替换资源。需核对真实引用，不推定存在源码或可独立启动。"}


def _changed_canvas(workspace: Path, view: dict, files: list[str]) -> bool:
    """只看操作前后可见的 Unity 画布范围，页面其他控件或加载页变化不充当操作反馈。"""
    from app.services.workflow.import_runtime import plain_path

    step = view.get("unityInput")
    if type(step) is not int or not 2 <= step <= len(files) <= 24:
        return False
    box = view.get("unityCanvas") or {}
    x, y, w, h = (box.get(key) for key in ("x", "y", "width", "height"))
    if (not all(type(v) is int for v in (x, y, w, h)) or min(x, y) < 0 or min(w, h) < 64
            or x + w > view["width"] or y + h > view["height"]):
        return False

    def crop(path):
        with Image.open(plain_path(workspace, path)) as image:
            if image.size != (view["width"], view["height"]) or max(image.size) > 2048:
                raise ValueError("Unity 证据截图与试玩视口不符")
            return image.crop((x, y, x + w, y + h)).convert("RGB")

    before = crop(files[step - 2])
    return any(ImageChops.difference(before, crop(path)).getbbox() for path in files[step - 1:])


def verify_view(workspace: Path, view: dict, result: dict, manifest: dict, frozen: dict, changed: set[str]) -> None:
    """入口、原程序、最终玩家输入和新贴图须属于同一视口与同一构建。"""
    files = {item["path"]: item["sha256"] for item in manifest["files"]}
    components = frozen["components"]
    if any(files.get(path) != frozen["hashes"][key] for key, path in components.items()):
        raise ValueError("Unity 运行目录缺少原版文件或程序数据与基线不符")
    if (view.get("unityReady") is not True or set(view.get("unityLoaded", [])) != set(components.values())
            or view.get("textureErrors") or not view.get("gameSurface")):
        raise ValueError("Unity 本地构建未完整加载、初始化或贴图异常")
    if not _changed_canvas(workspace, view, view["screenshots"]):
        raise ValueError(view["name"] + " 未见真实输入后 Unity 画布发生变化")
    if frozen["brand"]["reskin"]:
        from app.services.workflow.import_runtime import plain_path

        # PNG 已下载或显示在网页外层不算换皮，需与主画布实际采样、已变更和交接清单三者交叉核对。
        art = json.loads(plain_path(workspace, "workflow/art-manifest.json").read_bytes())
        candidates = set(view.get("unityDrawn", [])) & changed - set(result["logo"])
        skins = {asset["path"] for asset in art["assets"] if asset.get("role") == "gameplay"
                 and asset["path"] in candidates and files.get(asset["path"]) == asset["sha256"]
                 and not re.search("logo|loading|preload|splash|favicon|启动图|加载页", Path(asset["path"]).name, re.I)}
        if not skins:
            raise ValueError(view["name"] + " 未在玩家输入后的 Unity 主画布看到本次清单中的新局内贴图")
        result["skin"] = sorted(skins)[:5]
    result["unity_input"] = view["unityInput"]
