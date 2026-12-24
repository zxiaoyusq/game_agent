"""AHA project defaults. Inspect the final archive and verify evidence completeness offline."""
import hashlib
import math
from pathlib import Path
import zipfile

SUGGESTED = 10_000_000
LIMIT = 20_000_000
COLD_MS = 7000
LOCALES = dict(en="英语", zh="中文", es="西班牙语", pt="葡萄牙语", fr="法语", ur="乌尔都语",
               hi="印地语", ru="俄语", ar="阿拉伯语", id="印尼语", th="泰语", tr="土耳其语", bn="孟加拉语")
RTL = ("ur", "ar")
CHECKS = {
    "full_offline": "完整本地资源、断网首局、胜败重试及进度保持",
    "host_language": "AHA 语言读取、回退、热切换与存档保持",
    "network": "设备信号、宿主能力、服务资格与断网复网",
    "ad_capability": "激励能力、不可用时免费路径与暂停恢复",
    "online_gift": "联网礼物资格、真实用途和重复领取",
    "online_time": "联网时长、断点续计与分档领取",
    "rewarded": "激励视频成功、异常、单次到账与实际使用",
}
OPTIONAL = {
    "online_gift": {"online-gift"},
    "online_time": {"online-time"},
    "rewarded": {"rewarded-supply", "rewarded-trial", "reward-multiplier", "rewarded-revive", "timed-bonus"}
}
ROUTES = [
    "modules/sdk-replacement/references/aha-sdk-template.md",
    "modules/hosted-minigame-harvest/references/aha-platform-language.md",
    "modules/hosted-minigame-harvest/references/aha-feature-integration.md",
    "modules/sdk-replacement/references/ad-fallback-and-reward-lifecycle.md",
    "modules/hosted-minigame-harvest/references/h5-package-runtime-optimization.md"
]


def budget(size):
    if type(size) is not int or size <= 0:
        raise ValueError("请使用非空的完整 ZIP。")
    return "FAIL" if size >= LIMIT else "OPTIMIZE" if size >= SUGGESTED else "PASS"


def archive_info(path):
    path = Path(path)
    if path.suffix.lower() != ".zip" or not path.is_file():
        raise ValueError("需提供最终交付 ZIP 文件。")
    with path.open("rb") as stream:
        hasher = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(chunk)
        sha = hasher.hexdigest()
        size = stream.tell()
        try:
            with zipfile.ZipFile(stream) as archive:
                if not any(not x.is_dir() and x.file_size for x in archive.infolist()):
                    raise ValueError("空 ZIP 无法验收。")
                if size < LIMIT and archive.testzip() is not None:
                    raise ValueError("ZIP 校验失败。")
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError) as exc:
            raise ValueError("无法校验交付 ZIP。") from exc
    return {"sha256": sha, "bytes": size, "budget": budget(size)}


def template(state, archive):
    def row():
        return {"status": "PENDING", "evidence": []}
    return {"project_id": state["project_id"], "zip_sha256": archive["sha256"],
            "checks": {key: row() for key in CHECKS},
            "languages": {key: dict(row(), direction="rtl" if key in RTL else "ltr") for key in LOCALES},
            "devices": {str(gb): dict(row(), model="", physical_ram_gb=gb, physical=False, aha_host=False,
                                      offline=False, cold_ms=[], p95_frame_ms=None, peak_pss_mb=None)
                        for gb in (1, 2)}}


def assess(state, archive, evidence, folder):
    if not isinstance(evidence, dict) or evidence.get("project_id") != state["project_id"] or evidence.get("zip_sha256") != archive["sha256"]:
        raise ValueError("证据与项目或完整 ZIP 的 SHA-256 不一致，请按本次构建重测。")
    selected = set(state.get("iteration", {}).get("selected", []))
    rows = []
    def measure(value):
        return type(value) in (int, float) and math.isfinite(value) and value > 0

    def recorded(row):
        files = row.get("evidence")
        if not isinstance(files, list) or not files:
            return False
        for name in files:
            if not isinstance(name, str) or not name.strip() or name.startswith(("/", "\\\\")):
                return False
            path = Path(folder) / name
            if not path.is_file() or not path.stat().st_size:
                return False
        return True

    def outcome(key, label, row, extra=True):
        raw = row.get("status")
        status = "FAIL" if raw == "FAIL" else "PENDING"
        if raw == "PASS" and extra and recorded(row):
            status = "PASS"
        if raw == "NA" and key in OPTIONAL and not selected.intersection(OPTIONAL[key]):
            if row.get("present") is False and isinstance(row.get("reason"), str) and row["reason"].strip() and recorded(row):
                status = "NA"
        rows.append({"id": key, "name": label, "status": status})

    def get(section, key):
        group = evidence.get(section, {})
        if not isinstance(group, dict) or not isinstance(group.get(key, {}), dict):
            raise ValueError("验收记录格式错误 " + section + "/" + key)
        return group.get(key, {})

    for key, label in CHECKS.items():
        outcome(key, label, get("checks", key))
    for code, label in LOCALES.items():
        row = get("languages", code)
        rtl = code in RTL
        outcome(code, label + (" · RTL" if rtl else ""), row, row.get("direction") == ("rtl" if rtl else "ltr"))
    for gb in (1, 2):
        row = get("devices", str(gb))
        times = row.get("cold_ms")
        valid = (type(row.get("physical_ram_gb")) is int and row["physical_ram_gb"] == gb
                 and isinstance(row.get("model"), str) and bool(row["model"].strip())
                 and all(row.get(k) is True for k in ("physical", "aha_host", "offline")))
        measured = isinstance(times, list) and bool(times) and all(map(measure, times))
        stats = measure(row.get("p95_frame_ms")) and measure(row.get("peak_pss_mb"))
        outcome("device-" + str(gb), str(gb) + " GB 真机离线冷启动与长局", row, valid and measured and stats)
        if valid and measured:
            rows[-1]["worst_ms"] = max(times)
            if max(times) > COLD_MS:
                rows[-1]["status"] = "FAIL"
    failed = archive["budget"] == "FAIL" or any(r["status"] == "FAIL" for r in rows)
    missing = any(r["status"] == "PENDING" for r in rows)
    return {"archive": archive, "rows": rows, "status": "FAIL" if failed else "PENDING" if missing else "PASS"}


def panel(state):
    if state.get("delivery_target") == "h5":
        return None
    saved = state.get("aha_audit")
    return {"limit": LIMIT, "suggested": SUGGESTED, "cold_ms": COLD_MS, "locales": LOCALES, "rtl": RTL,
            "checks": CHECKS, "routes": ROUTES, "report": saved if saved and saved.get("revision") == state["revision"] else None,
            "stale": bool(saved and saved.get("revision") != state["revision"])}
