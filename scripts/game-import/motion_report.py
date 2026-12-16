"""在验收包目录生成离线动效对照页。只引用本次签收的截图，不载入游戏或运行项目脚本。"""

import argparse
import json
from html import escape
from pathlib import Path


def render(root: Path, directory: str, build: str, reference: str | None = None) -> str:
    """以测试阶段的最终取证目录为准，避免误选修改前的同名截图。"""
    def read(name):
        path = (root / name).resolve()
        if not path.is_relative_to(root.resolve()):
            raise ValueError("证据必须在验收包内")
        return json.loads(path.read_bytes())

    if not (root / directory).resolve().is_relative_to((root / "evidence/motion").resolve()):
        raise ValueError("请指定平台核验过的动效目录")
    rows = read("workflow/original-motion.json")
    groups = read("tests/motion-plan.json")
    reviews = read("workflow/motion-review.json")
    evidence = read(directory + "/report.json")
    outside = {key for key, group in groups.items() if "outside" in group}
    sampled = set(evidence)
    if (not sampled or sampled & outside or not sampled <= groups.keys()
            or reviews.keys() != sampled | outside):
        raise ValueError("测试结论、对照场景和取证范围不一致")

    def img(name, caption):
        if (not name.endswith(".png") or not (root / name).resolve().is_relative_to(root.resolve())
                or not (root / name).is_file() or not all(c.isalnum() or c in "_-./" for c in name)
                or ".." in Path(name).parts or name.startswith("/")):
            raise ValueError("请提供验收包内的原始 PNG 证据")
        return (f'<figure><a href="{name}"><img loading="lazy" src="{name}" alt="{escape(caption)}"></a>'
                f'<figcaption>{escape(caption)}</figcaption></figure>')

    labels = {"animation": "动画", "effect": "特效", "tutorial": "教学"}
    items = {row["number"]: row for row in rows}
    sections = []
    count = 0
    seen = set()
    nav = []
    # 取证项在前，未启用及宿主功能集中展示并从通过数量中剔除。
    for n, key in enumerate(sorted(groups, key=lambda k: k not in evidence), 1):
        group, result = groups[key], reviews.get(key)
        active = key in evidence
        if result is not None and result["status"] != ("pass" if active else "excluded"):
            raise ValueError(f"场景 {key} 未通过，不能生成正式交付页")
        sources = []
        for block in group["items"].split(","):
            limits = [int(a) for a in block.split("-")]
            if not 1 <= limits[0] <= limits[-1] <= len(items):
                raise ValueError("来源编号超出清单")
            for i in range(limits[0], limits[-1] + 1):
                if i in seen:
                    raise ValueError(f"来源编号 {i} 重复")
                seen.add(i)
                row = items[i]
                location = row["path"] + (f':{row["line"]}' if "line" in row else "")
                sources.append(f'<li>{i} · {labels[row["kind"]]} · {escape(row["name"])} <code>{escape(location)}</code></li>')
        if active:
            count += len(sources)
        tag = "对照通过" if active else "单列说明" if key in outside else "未抽查"
        comparison = result["comparison"] if result else "保留原始映射，未纳入本轮重点画面对照。"
        frames = "".join(img(directory + "/" + f["file"], f["observed"]) for f in evidence.get(key, []))
        detail = ("实现文件 " + group["file"]) if key not in outside else group["reason"]
        nav.append(f'<a href="#s{n}">{n:02d} {escape(key)}</a>')
        sections.append(f"""<section id="s{n}"><header><strong>{tag}</strong> {n:02d} / {escape(key)} <a href="#top">回目录 ↑</a></header>
<h2>{escape(group['trigger'])}</h2><p><b>原版预期</b> {escape(group['expected'])}</p>
<div class="frames">{frames}</div><p><b>测试对照</b> {escape(comparison)}</p>
<p>{escape(detail)}</p><details><summary>查看 {len(sources)} 条原件依据</summary><ul>{''.join(sources)}</ul></details></section>""")
    if seen != items.keys():
        raise ValueError("未覆盖全部原版清单")
    sample = img(reference, "用户提供的原版画面。用于核对教学构图、连线与提示，单张图无法证明完整时序。") if reference else ""
    frame_count = sum(map(len, evidence.values()))
    return f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>动效与教学对照验收</title><style>
body{{margin:auto;padding:3vw;max-width:1200px;color:#183d36;background:#f5f6ef;font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}}
h1,h2{{line-height:1.35}}h1{{font-size:clamp(26px,4vw,42px)}} h2{{font-size:22px}}
a{{color:#155e58}} nav{{display:flex;gap:5px;flex-wrap:wrap}}nav a,strong{{background:#dceee0;border-radius:5px;padding:4px 8px;text-decoration:none}}
nav a:hover{{background:#bed9cc}} section{{margin:25px 0;background:white;padding:clamp(12px,2vw,26px);border:1px solid #d8dfd6;border-radius:15px}}
header a{{float:right}}code,header,figcaption{{font-size:14px;color:#49645d}}b{{margin-right:10px}}
figure{{margin:0}}img{{max-width:100%;border-radius:8px}}.frames{{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}}
summary{{cursor:pointer}}li{{padding:3px 0}}</style><main id="top">
<h1>动效与教学对照验收</h1><p>实测 {len(evidence)} 个场景 · {frame_count} 张截图 · 覆盖 {count}/{len(rows)} 条原件线索 · 未抽查 {len(groups)-len(evidence)-len(outside)} 组 · 单列 {len(outside)} 组</p>
<p>原件线索包含资源、脚本与教学配置，同一效果可以关联多条。预期与测试对照来自本轮交付记录。点击画面可查看原始截图。受控局面和适配差异请查阅
<a href="workflow/test.md">测试报告</a>及<a href="workflow/code.md">开发报告</a>。</p>
<p><code>构建 SHA-256　{escape(build)}</code></p>{sample}<h2>场景目录</h2><nav>{''.join(nav)}</nav>{''.join(sections)}</main></html>"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("directory")
    parser.add_argument("build")
    parser.add_argument("--reference")
    args = parser.parse_args()
    page = render(args.root, args.directory, args.build, args.reference)
    # 误将游戏根目录传入时绝不覆盖游戏入口。
    with (args.root / "index.html").open("x", encoding="utf-8") as output:
        output.write(page)
