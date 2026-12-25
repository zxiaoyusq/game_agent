"""在创建改版项目时，使用受限的公开试玩采集进程签收调用方自己的原始 H5 包。"""

import hashlib
import json
import os
import re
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

from app.services.workflow import capture_transport, game_sources, project_engines, project_imports
from app.services.workflow.level_assets import replay_incomplete, require_level_assets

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
    source_engine: str = ""


def _run(arguments: list[str], work: Path, timeout: int) -> int:
    """以固定 argv 启动工具，仅传递其浏览器配置，超时结束整个子进程组。"""
    env = {"PATH": os.defpath, "HOME": str(work), "LANG": "C.UTF-8",
           "GAME_IMPORT_BROWSER_PATH": os.environ.get("GAME_IMPORT_BROWSER_PATH")
           or os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or str(Path.home() / ".cache/ms-playwright")}
    for key in ("GAME_IMPORT_PLAYWRIGHT_MODULE", "GAME_IMPORT_CHROMIUM_EXECUTABLE",
                "GAME_IMPORT_OWNED_ROOTS", "GAME_IMPORT_STAGE_PAGES"):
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


def _read_poki_listing(root: Path, url: str) -> dict:
    """在隔离服务核对指定游戏身份。仅允许从固定的元数据回执中读取登记所需字段。"""
    if game_sources.portal_page(url) != ("poki", url):
        raise ValueError("需要规范 Poki 详情页")
    base = project_imports.storage(root)
    base.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix=".poki-listing-", dir=base) as stage:
            work = Path(stage).resolve()
            out = work / "listing"
            if service := capture_transport.socket_path():
                capture_transport.capture(service, url, out, metadata_only=True)
            else:
                _run([sys.executable, str(TOOLS / "game-source.py"), "capture", url, "--metadata-only",
                      "--output", str(out)], work, 50)
            info = json.loads((out / "capture.json").read_bytes())
        if (info.get("platform") != "poki" or info.get("source_url") != url or info.get("coverage") != "listing"
                or info.get("files") != []):
            return {"reason_code": "invalid_listing"}
        if info.get("reason_code") in {"verification_required", "detail_unavailable", "unmatched_game"}:
            return {"reason_code": info["reason_code"]}
        game_id = info.get("game_id")
        if info.get("reason_code") != "metadata_only" or not re.fullmatch("[0-9]{1,20}", game_id):
            return {"reason_code": "invalid_listing"}
        listing = {"source_url": url, "reason_code": "metadata_only", "game_id": game_id}
        version = info.get("registration_version", "")
        if (re.fullmatch(rf"poki:{game_id}:[0-9]+:[a-f0-9-]{{36}}:[0-9T:Z.+-]{{10,40}}", version)
                and isinstance(info.get("aliases"), list)):
            listing.update(registration_version=version, aliases=info["aliases"][:100])
        return listing
    except (OSError, ValueError, TypeError, AttributeError):
        return {"reason_code": "detail_unavailable"}


def poki_listing(root: Path, url: str) -> dict:
    """元数据与取包分开限流、去重，重复查状态不再触发页面请求。"""
    return _cached_lookup((str(root.resolve()), "poki-listing", url, "metadata"), lambda: _read_poki_listing(root, url))


def _package_failure(info: dict, replay: dict) -> str:
    """分开说明在线读取和断网入口的失败。只展示固定原因、数量和文件类型，避免回传网页数据。"""
    issues = []
    failures = info.get("failures") or []
    missing = info.get("missing_required") or []
    if missing:
        issues.append(f"缺少 {len(missing)} 个必需文件")
    if failures:
        # 缺失的必需文件也会记入 failures，不将两项相加。缓存淘汰不等于服务器返回了 404。
        evicted = [row for row in failures if isinstance(row, dict) and row.get("reason") == "浏览器已清除缓存中的响应体"]
        if evicted:
            kinds = [suffix for suffix in (".wasm.unityweb", ".data.unityweb", ".wasm", ".data")
                     if any(str(row.get("path", "")).lower().endswith(suffix) for row in evicted)]
            detail = f"（{'、'.join(kinds)}）" if kinds else ""
            issues.append(f"浏览器缓存已清除，{len(evicted)} 个在线响应未能完整读取{detail}")
        if len(failures) > len(evicted) and not missing:
            issues.append(f"在线采集有 {len(failures) - len(evicted)} 项响应未通过校验")
    status = replay.get("entry_status")
    if status != 200:
        issues.append(f"断网回放入口返回 HTTP {status}" if type(status) is int and 100 <= status <= 599
                      else "断网回放未收到入口响应")
    if not issues:
        return ""
    return f"已临时打包 {len(info.get('files') or [])} 个文件，" + "，".join(issues) + "。未导入工程。"


def _capture(root: Path, owner: str, platform: str, url: str):
    """原包保存在身份隔离的上传库。只观察到本地启动的版本交给原型阶段核验玩法。"""
    base = project_imports.storage(root)
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".auto-source-", dir=base) as stage:
        work = Path(stage).resolve()
        out = work / "capture"
        service = capture_transport.socket_path()
        if service:
            capture_transport.capture(service, url, out)
        else:
            code = _run([sys.executable, str(TOOLS / "game-source.py"), "capture", url, "--output", str(out)], work, 300)
            if code not in {0, 2}:
                return None, "未取得公开游戏构建，请检查试玩可用性与采集运行环境，或提供工程 ZIP"
        receipt_file = out / "capture.json"
        if not receipt_file.is_file():
            return None, "未取得公开游戏构建，请检查试玩可用性与采集运行环境，或提供工程 ZIP"
        info = json.loads(receipt_file.read_bytes())
        if info.get("source_url") != url or info.get("platform", "y8") != platform:
            return None, "采集回执的游戏来源与请求不一致"
        if platform == "yandex":
            # 商店页仅提供来源线索。绝不把网页、广告框架或远端返回的任意 ZIP 当作可编辑版本。
            reason = {"verification_required": "详情页要求人机验证", "metadata_only": "仅查到公开详情页"}.get(
                info.get("reason_code"), "未能读取公开详情页")
            return None, (f"Yandex Games 应用 {url.rsplit('/', 1)[-1]}，{reason}。未找到团队登记包或授权发行地址。"
                          "可补充可修改的 H5 ZIP 或登记对应发行版本，再按原参数重试。")
        observed_status = info.get("status")
        if platform == "poki" and observed_status == "awaiting_source":
            if not info.get("game_id"):
                return None, "Poki 详情页无法核对唯一游戏身份，未取得运行包"
            return None, "已识别 Poki 游戏，但未观察到对应游戏画面，未取得运行包"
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
        if not service and platform == "y8":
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
        # 旧版 CLI 或第三方回执可能只核对了首屏。实际收包再读一次，缺件时不建立可运行基线。
        audit = require_level_assets(archive, replay=replay)
        info["level_assets"] = audit
        if replay.get("local_failures"):
            paths = [str(p).split("?", 1)[0].split("#", 1)[0] for p in replay["local_failures"][:6]]
            return None, "原包断网回放存在缺件，请核对运行包中的文件：" + "、".join(paths)[:220]
        online = obs.get("stage_probes", [])
        offline = replay.get("stage_probes", [])
        if platform == "owned":
            # 明确知道选了哪关并且对应文件仍未加载时，不把备用房间当成完整工程。
            if info.get("entry") != url or obs.get("repair_only") or obs.get("entry_status") != 200:
                return None, "在线入口与授权游戏不一致或只有补件回执"
        if platform == "owned" or online:
            if audit["stage_gaps"]:
                return None, "选关未加载对应资源，请核对预加载或备用场景：" + "、".join(audit["stage_gaps"][:5])[:220]
            if any(row.get("status") == "incomplete" for row in [*online, *offline]):
                return None, "切换关卡时仍有错误或未完成的请求，需要补充操作或同版本工程"
            # 同一关在线成功加载的动态资源，离线换成共用房间也可能没有 404。
            if absent := _unmatched_stages(online, offline):
                return None, "断网选关缺少在线对应的加载记录，请进一步核对：" + "、".join(absent[:6])[:220]
        # 缺件、失败的网络响应和错误来源不能按完整原包交接。宿主依赖则保留证据和可下载的原包。
        if failure := _package_failure(info, replay):
            return None, failure
        redirect = bool(replay.get("host_redirect") or replay.get("external_navigation_origins"))
        recovery = "host_bound" if redirect else "incomplete_runtime" if replay.get("page_errors") or not surface else None
        if platform != "y8" and (recovery or observed_status in {"host_bound", "incomplete_runtime"}):
            if observed_status != recovery and not (observed_status == "observed_runtime" and not surface and not redirect):
                return None, "离线核验与游戏来源回执不一致，无法交接"
        verified = (observed_status == "verified_runtime" and replay.get("gameplay_verified") is True
                    and not audit["scan_truncated"] and not audit["stage_gaps"] and not replay_incomplete(replay))
        # Defold 封包可能只显示加载画布。没有玩法操作证据及可编辑文件时，不能把加载页当作可换皮的局内工程。
        paths = {row["path"] for row in info.get("files", [])}
        # Unity 的外层页面常先显示空画布。回放连原版程序或数据都没有读到时，不能按普通网页换皮。
        unity = project_engines.unity_payload(paths)
        if (unity and not recovery and not verified and not replay.get("local_loaded_truncated")
                and "local_loaded" in replay
                and not {unity["data"], unity["wasm"]}.issubset(replay["local_loaded"])):
            recovery = "incomplete_runtime"
        if (not recovery and not verified and project_engines.defold_archive(paths)
                and not any(path.endswith((".lua", ".script", ".atlas", "game.project")) for path in paths)):
            recovery = "packed_defold"
        if service or recovery:
            # 隔离进程返回的包和待恢复的包须逐文件核对，不能仅比较条目数。
            manifest = project_imports.archive_manifest(archive)
            rows = info.get("files", [])
            actual = {row["path"]: row["sha256"] for row in manifest["files"]}
            if (manifest["skipped"] or "index.html" not in actual or (recovery and len(actual) < 2) or len(rows) != len(actual)
                    or actual != {row["path"]: row["sha256"] for row in rows}):
                return None, "原包与采集文件清单不符或缺少资源"

        digest = info["archive_sha256"]
        title = info.get("title") or url.rsplit("/", 1)[-1]
        source = game_sources.RegisteredSource(source_url=url, archive_sha256=digest, filename=name,
                                               title=title, package_kind="web-release", project_root="",
                                               version=info.get("version") or digest[:16])
        upload = project_imports.import_registered_zip(root, owner, name, archive, digest)
        if upload["skipped_count"] or upload["file_count"] != len(info.get("files", [])):
            return None, "上传回执与采集文件清单不一致，无法冻结原版工程"
        # 同一 ZIP 后续回放可能覆盖更多关卡。保留历史证据，新回执绑定本次覆盖记录。
        receipt_file.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
        proof_digest = hashlib.sha256(url.encode())
        for file in (receipt_file, obs_file, out / "replay.json", out / "replay.png"):
            if file.is_file():
                with file.open("rb") as stream:
                    proof_digest.update(hashlib.file_digest(stream, "sha256").digest())
        evidence_id = proof_digest.hexdigest()
        evidence_root = base / upload["upload_id"] / "captures"
        evidence_root.mkdir(exist_ok=True)
        evidence = evidence_root / evidence_id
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
            return None, RecoveryRequired(upload["upload_id"], digest, recovery, evidence_id,
                                          source_engine="unity" if unity else "")
        origin = {**source.model_dump(), "capture": {"method": "capture", "platform": platform,
                  "status": "verified_runtime" if verified else "baseline_required", "file_count": upload["file_count"],
                  "online_loaded": True, "offline_surface": surface, "gameplay_verified": verified,
                  "level_asset_count": len(audit["declared"]), "unobserved_count": len(audit["unobserved"]),
                  "external_origins": replay.get("external_origins", []), "evidence_id": evidence_id}}
        origin["capture"].update(
            online_stage_count=sum(row.get("status") == "observed" for row in online),
            offline_stage_count=sum(row.get("status") == "observed" for row in offline),
            stage_review_required=bool(not online or not offline or audit["stage_gaps"] or audit["scan_truncated"]
                                       or audit["unobserved"] or audit["dynamic_sources"] or len(online) != len(offline)
                                       or replay_incomplete(obs) or replay_incomplete(replay)),
            repaired_files=info.get("repaired_files", [])[:64],
            retried_count=len(obs.get("retries", [])))
        return ({"upload_id": upload["upload_id"], "project_root": ""}, origin), ""


def _unmatched_stages(online: list, offline: list) -> list[str]:
    """只比较同一个可识别的选关入口。预加载或随机内容仍交由后续人工核对。"""
    def key(row):
        return row.get("kind"), row.get("marker"), row.get("index")

    replayed = {key(row): set(row.get("local_loaded", [])) for row in offline}
    missing = []
    for row in online:
        if row.get("status") != "observed" or not row.get("marker"):
            continue
        observed = set(row.get("local_loaded", []))
        # 同一关还可能加载通用音效。只重放了音效却漏了地图的情况也必须拦截。
        if observed - replayed.get(key(row), set()):
            missing.append(str(row["marker"]))
    return missing


def acquire_source(root: Path, owner: str, url: str) -> tuple[tuple[dict, dict] | None, str | RecoveryRequired]:
    """只接收平台详情页；原版启动失败时保留原因，调用方可用原请求重新接续。"""
    page = game_sources.portal_page(game_sources.normalize_game_url(url))
    if not page:
        return None, "该链接暂无公开游戏采集适配，请登记可信工程或上传 ZIP"
    if page[0] == "yandex":
        # 每次重试先查绑定，补齐后不用等待详情页的缓存过期。发行地址仍走原有双端来源校验。
        entry = game_sources.yandex_release(root, page[1])
        if entry:
            resolved, message = acquire_source(root, owner, entry)
            if not resolved:
                return None, message
            upload, origin = resolved
            if origin.get("source_url") != entry or origin.get("capture", {}).get("platform") != "owned":
                return None, "发行包与已绑定的 Yandex Games 来源不符"
            # 不修改按发行 URL 缓存的原始回执，保留实际采集地址以便核对。
            return (upload, {**origin, "source_url": page[1], "yandex": {
                "app_id": page[1].rsplit("/", 1)[-1], "release_url": entry}}), message

    def lookup():
        try:
            return _capture(root, owner, *page)
        except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile) as exc:
            # 自有校验异常可说明具体阻塞，外部错误及机器路径不对 MCP 调用方暴露。
            reason = str(exc) if isinstance(exc, ValueError) and not isinstance(exc, json.JSONDecodeError) else "采集运行环境不可用或缺少完整的游戏回执"
            return None, reason[:320]

    return _cached_lookup((str(root.resolve()), owner, page[1]), lookup)


def _cached_lookup(key, lookup):
    """同一来源的在途查询只执行一次，取得回执后在一分钟内复用。"""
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
        answer = lookup()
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
