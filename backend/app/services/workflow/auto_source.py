"""在创建改版项目时，使用受限的公开试玩采集进程签收调用方自己的原始 H5 包。"""

import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import zipfile
from collections import OrderedDict
from concurrent.futures import Future
from dataclasses import dataclass
from pathlib import Path
from threading import BoundedSemaphore, Lock

from app.services.workflow import game_sources, project_engines, project_imports

TOOLS = Path(__file__).resolve().parents[4] / "scripts/game-import"
# 用固定数量的浏览器限流；相同身份的重叠请求等待同一采集结果，其他调用方独立签收与计费。
_SLOTS = BoundedSemaphore(2)
_LOCK = Lock()
_ACTIVE = {}
_RECENT = OrderedDict()


class CaptureBusy(ValueError):
    """采集进程容量已满，本次调用尚未尝试下载，可按原请求重试。"""


@dataclass(frozen=True)
class RecoveryRequired:
    """可交付的原始运行包。不能作为普通项目导入，也不能据此宣称已能离线运行。"""

    runtime_upload_id: str
    runtime_sha256: str
    status: str
    evidence_id: str
    detail: str = ""


def _run(arguments: list[str], work: Path, timeout: int) -> int:
    """以固定 argv 启动工具，仅传递其浏览器配置，超时结束整个子进程组。"""
    env = {"PATH": os.defpath, "HOME": str(work), "LANG": "C.UTF-8",
           "GAME_IMPORT_BROWSER_PATH": os.environ.get("GAME_IMPORT_BROWSER_PATH")
           or os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or str(Path.home() / ".cache/ms-playwright")}
    for key in ("GAME_IMPORT_PLAYWRIGHT_MODULE", "GAME_IMPORT_CHROMIUM_EXECUTABLE"):
        if os.environ.get(key):
            env[key] = os.environ[key]
    with subprocess.Popen(arguments, cwd=work, env=env, start_new_session=True, stdin=subprocess.DEVNULL,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as process:
        try:
            return process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
            raise ValueError("游戏来源采集超时，可稍后重试或提供游戏工程") from None


def _capture(root: Path, owner: str, platform: str, url: str):
    """原包保存在身份隔离的上传库。只观察到本地启动的版本交给原型阶段核验玩法。"""
    base = project_imports.storage(root)
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".auto-source-", dir=base) as stage:
        work = Path(stage).resolve()
        out = work / "capture"
        code = _run([sys.executable, str(TOOLS / "game-source.py"), "capture", url, "--output", str(out)], work, 300)
        receipt_file = out / "capture.json"
        if code not in {0, 2} or not receipt_file.is_file():
            return None, "未取得公开游戏构建，请检查试玩可用性与采集运行环境，或提供工程 ZIP"
        info = json.loads(receipt_file.read_bytes())
        if info.get("source_url") != url or info.get("platform", "y8") != platform:
            return None, "采集回执的游戏来源与请求不一致"
        observed_status = info.get("status")
        if platform != "y8" and observed_status not in {"observed_runtime", "verified_runtime", "host_bound", "incomplete_runtime"}:
            reason = {"awaiting_source": "未能从官方详情页进入对应游戏，仍在等待工程来源"}
            return None, reason.get(observed_status, "采集结果无法建立原工程基线")

        name = info.get("filename", "")
        if not isinstance(name, str) or not name.lower().endswith(".zip") or Path(name).name != name or project_imports.relative_path(name) != name:
            return None, "采集回执没有有效的原始 ZIP"
        archive = out / name
        if archive.is_symlink() or not archive.is_file() or not 0 < archive.stat().st_size <= project_imports.MAX_UPLOAD_BYTES:
            return None, "采集到的原始 ZIP 不可用"
        obs_file = out / ("observation.json" if platform == "y8" else "observation-1.json")
        obs = json.loads(obs_file.read_bytes())
        if obs.get("loaded") is not True or obs.get("entry") != info.get("entry"):
            return None, "在线试玩未观察到游戏原版入口及游戏画面"
        if platform == "y8":
            # Y8 工具只在官网观察。用同一个离线回放器验证实际 ZIP，并按工厂规范审查路径后再解开。
            manifest = project_imports.archive_manifest(archive)
            if manifest["skipped"] or not any(row["path"] == "index.html" for row in manifest["files"]):
                return None, "Y8 包缺少根入口或含有应排除的文件"
            build = work / "replay-build"
            with zipfile.ZipFile(archive) as package:
                package.extractall(build)
            if _run(["node", str(TOOLS / "replay-portal.mjs"), str(build), str(out / "replay.json")], work, 145):
                return None, "未能完成 Y8 原包断网回放"
        replay = json.loads((out / "replay.json").read_bytes())
        surface = replay.get("surface")
        # 缺件、失败的网络响应和错误来源不能按完整原包交接。宿主依赖则保留证据和可下载的原包。
        if (replay.get("entry_status") != 200 or replay.get("local_failures")
                or info.get("failures") or info.get("missing_required")):
            return None, "本地原包入口不可用或存在缺件，需提供完整运行包"
        redirect = bool(replay.get("host_redirect") or replay.get("external_navigation_origins"))
        recovery = "host_bound" if redirect else "incomplete_runtime" if replay.get("page_errors") or not surface else None
        if platform != "y8" and (recovery or observed_status in {"host_bound", "incomplete_runtime"}):
            if observed_status != recovery and not (observed_status == "observed_runtime" and not surface and not redirect):
                return None, "离线核验与游戏来源回执不一致，无法交接"
        verified = observed_status == "verified_runtime" and replay.get("gameplay_verified") is True
        # Defold 封包可能只显示加载画布。没有玩法操作证据及可编辑文件时，不能把加载页当作可换皮的局内工程。
        paths = {row["path"] for row in info.get("files", [])}
        if (not recovery and not verified and project_engines.defold_archive(paths)
                and not any(path.endswith((".lua", ".script", ".atlas", "game.project")) for path in paths)):
            recovery = "packed_defold"
        if recovery:
            # 只有文件清单和各项摘要均与归档匹配时才签收，普通异常页不能触发特殊管线。
            manifest = project_imports.archive_manifest(archive)
            rows = info.get("files", [])
            actual = {row["path"]: row["sha256"] for row in manifest["files"]}
            if (manifest["skipped"] or "index.html" not in actual or len(actual) < 2 or len(rows) != len(actual)
                    or actual != {row["path"]: row["sha256"] for row in rows}):
                return None, "恢复所需的原包与采集文件清单不符或缺少资源"

        digest = info["archive_sha256"]
        title = info.get("title") or url.rsplit("/", 1)[-1]
        source = game_sources.RegisteredSource(source_url=url, archive_sha256=digest, filename=name,
                                               title=title, package_kind="web-release", project_root="",
                                               version=info.get("version") or digest[:16])
        upload = project_imports.import_registered_zip(root, owner, name, archive, digest)
        if upload["skipped_count"] or upload["file_count"] != len(info.get("files", [])):
            return None, "上传回执与采集文件清单不一致，无法冻结原版工程"
        # capture 记录仅关联签收原包的用户；并发同版本复用同一组来源证据。
        url_hash = hashlib.sha256(url.encode()).hexdigest()
        evidence_root = base / upload["upload_id"] / "captures"
        evidence_root.mkdir(exist_ok=True)
        evidence = evidence_root / url_hash
        if not evidence.exists():
            proof = work / "evidence"
            proof.mkdir()
            for p in (receipt_file, obs_file, out / "replay.json", out / "replay.png"):
                if p.is_file():
                    shutil.copyfile(p, proof / p.name)
            try:
                proof.rename(evidence)
            except OSError:
                if not evidence.is_dir():
                    raise
        if recovery:
            return None, RecoveryRequired(upload["upload_id"], digest, recovery, url_hash)
        origin = {**source.model_dump(), "capture": {"method": "capture", "platform": platform,
                  "status": "verified_runtime" if verified else "baseline_required", "file_count": upload["file_count"],
                  "online_loaded": True, "offline_surface": surface, "gameplay_verified": verified,
                  "external_origins": replay.get("external_origins", []), "evidence_id": url_hash}}
        return ({"upload_id": upload["upload_id"], "project_root": ""}, origin), ""


def acquire_source(root: Path, owner: str, url: str) -> tuple[tuple[dict, dict] | None, str | RecoveryRequired]:
    """只接收平台详情页；原版启动失败时保留原因，调用方可用原请求重新接续。"""
    page = game_sources.portal_page(game_sources.normalize_game_url(url))
    if not page:
        return None, "该链接暂无公开游戏采集适配，请登记可信工程或上传 ZIP"
    key = (str(root.resolve()), owner, page[1])
    with _LOCK:
        cached = _RECENT.get(key)
        if cached and time.monotonic() - cached[0] < 60:
            return cached[1]
        existing = _ACTIVE.get(key)
        if existing is None:
            if not _SLOTS.acquire(blocking=False):
                raise CaptureBusy("采集浏览器正在处理其他工程，请稍后使用原参数重试")
            _ACTIVE[key] = Future()
            result = _ACTIVE[key]
    if existing is not None:
        return existing.result()
    try:
        try:
            answer = _capture(root, owner, *page)
        except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile) as exc:
            # 自有校验异常可说明具体阻塞，外部错误及机器路径不对 MCP 调用方暴露。
            reason = str(exc) if isinstance(exc, ValueError) and not isinstance(exc, json.JSONDecodeError) else "采集运行环境不可用或缺少完整的游戏回执"
            answer = (None, reason[:320])
        with _LOCK:
            _RECENT[key] = time.monotonic(), answer
            _RECENT.move_to_end(key)
            if len(_RECENT) > 64:
                _RECENT.popitem(last=False)
        result.set_result(answer)
        return answer
    except BaseException as exc:
        result.set_exception(exc)
        raise
    finally:
        with _LOCK:
            _ACTIVE.pop(key, None)
            _SLOTS.release()
