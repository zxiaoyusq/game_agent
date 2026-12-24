"""Offline gate for the AHA root-index + game/ iframe template. Never extracts or executes ZIP content."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import stat
import zipfile

SHELL = "index.html"
ENTRY = "game/index.html"
EXAMPLE = "game/index.js"
ENVIRONMENTS = ("test_plain", "production_plain", "bridge_early", "bridge_late")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def file_sha(path):
    with Path(path).open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def files(z):
    entries, seen = set(), set()
    for item in z.infolist():
        name = item.filename.rstrip("/")
        require(name and "\\" not in name and ":" not in name and
                not any(part in ("", ".", "..") or part.endswith((" ", ".")) for part in name.split("/"))
                and not stat.S_ISLNK(item.external_attr >> 16), "ZIP 路径不明确")
        require(name.casefold() not in seen, "ZIP 重复或大小写冲突 " + name)
        seen.add(name.casefold())
        if not item.is_dir():
            entries.add(name)
    return entries


def compare(template, receipt, candidate, aha_id, app_id):
    """Receipt is saved at template retrieval, never inferred from the delivered build."""
    meta = json.loads(Path(receipt).read_text("utf-8-sig"))
    require(isinstance(meta, dict), "模板回执格式错误")
    require(str(aha_id).strip() and str(meta.get("platform_id","")) == str(aha_id), "平台项目号与模板回执不符")
    reference = file_sha(template)
    require(meta.get("sha256") == reference, "模板 ZIP 与取得时的 SHA-256 不符")
    if "bytes" in meta:
        require(meta["bytes"] == Path(template).stat().st_size, "模板 ZIP 字节不符")
    try:
        with zipfile.ZipFile(template) as src, zipfile.ZipFile(candidate) as dst:
            original, current = files(src), files(dst)
            require({SHELL, "readme.md", ENTRY, EXAMPLE} <= original,
                    "缺原始模板说明、官方父页或游戏示例，模板不同须按新契约复核")
            require({SHELL, ENTRY} <= current, "交付 ZIP 缺根 index.html 或 game/index.html")
            parent = src.read(SHELL)
            require(parent == dst.read(SHELL), "根 index.html 与官方模板字节不同，禁止改写父页、初始化或 Banner")
            html = parent.decode("utf-8-sig")
            ids = re.findall(r"""\bh5sdk\s*\.\s*init\s*\(\s*["']?([\w.-]+)["']?\s*[,)]""", html)
            require(ids and set(ids) == {str(app_id)} and "game/index.html" in html,
                    "模板应用 ID 或 iframe 入口不匹配，停止并复核本项目契约")
            require(src.read("readme.md").strip() and src.read(EXAMPLE).strip(), "官方说明或示例为空")
            protected = {n for n in original if not n.startswith("game/")} - {"readme.md"}
            require(protected <= current, "缺少官方父页依赖")
            for n in sorted(current):
                if not n.startswith("game/"):
                    require(n in original and src.read(n) == dst.read(n),
                            "游戏文件须置于 game/，禁止新增或修改壳文件 " + n)
            child = dst.read(ENTRY)
            require(child.strip() and child.strip() != src.read(ENTRY).strip(), "仍为示例游戏入口或空文件")
            require(EXAMPLE not in current or dst.read(EXAMPLE).strip() != src.read(EXAMPLE).strip(),
                    "game/index.js 仍为示例，示例打印日志不能验收")
            for n in sorted(current):
                if not n.startswith("game/") or not n.lower().endswith((".js",".mjs",".html",".htm")):
                    continue
                data = dst.read(n)
                require(not re.search(rb"""\b(?:parent|top)\s*\.\s*(?:h5sdk|adsbygoogle|gameInit)\s*=(?!=)|\bh5sdk\s*\.\s*(?:init|adBreak|adConfig)\s*=(?!=)|\bsetAttribute\s*\(\s*['"]data-ad-(?:client|slot|channel|frequency-hint)['"]""",data),
                        "游戏子页疑似覆盖官方 SDK 或广告参数 " + n)
                require(not re.search(rb"""\bh5sdk\s*(?:\.\s*(?:init|adBreak|adConfig)\b|\[\s*['"](?:init|adBreak|adConfig)['"]\s*\])\s*\(|\badsdk_[\d.]+\.js\b""",data),
                        "游戏子页存在重复 SDK 引用或直调，请复核 " + n)
            require(dst.testzip() is None and src.testzip() is None, "ZIP 完整性异常")
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError) as exc:
        raise ValueError("原始模板或待验包不是可读取的完整 ZIP") from exc
    return {"template_sha256":reference, "zip_sha256":file_sha(candidate),
            "root_sha256":hashlib.sha256(parent).hexdigest(), "app_id":str(app_id),
            "platform_id":str(aha_id), "scope":"静态模板一致性，不证明宿主或商业填充"}


def matrix(record, proof, report):
    """Require separate environment observations bound to the exact archived candidate."""
    require(isinstance(record,dict) and record.get("zip_sha256")==report["zip_sha256"],
            "环境记录未绑定本次最终 ZIP")
    for key in ENVIRONMENTS:
        row = record.get(key)
        require(isinstance(row,dict) and type(row.get("sdk_requests")) is int and row["sdk_requests"] == 1
                and type(row.get("init_count")) is int and row["init_count"] == 1
                and str(row.get("app_id","")) == report["app_id"] and row.get("game_ready") is True
                and row.get("mode") in ("isolated","live"), "需核 SDK 加载、单次初始化和游戏就绪 " + key)
        proof(row.get("evidence"))


def optimization(template, receipt, candidate, aha_id, app_id, before=None, entry=None):
    result = compare(template,receipt,candidate,aha_id,app_id)
    if before:
        prior = compare(template,receipt,before,aha_id,app_id)
        result["before_sha256"] = prior["zip_sha256"]
    if entry:
        require(file_sha(entry) == result["root_sha256"], "工作树或打包前入口与官方模板不符")
        result["entry_verified"] = True
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for arg in ("template","receipt","candidate","aha-id","app-id"):
        p.add_argument("--"+arg,required=True)
    p.add_argument("--before",help="优化前完整 ZIP")
    p.add_argument("--entry",help="打包前构建目录根 index.html")
    a=p.parse_args()
    try:
        result=optimization(a.template,a.receipt,a.candidate,a.aha_id,a.app_id,a.before,a.entry)
    except (OSError, ValueError) as exc:
        p.exit(1, "阻塞 · "+str(exc)+"\n")
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__ == "__main__":
    main()
