"""按分类发现技能。目录只影响阅读顺序，实际操作权限由运行和工具决定。"""

import re
from pathlib import PurePosixPath

CATEGORIES = {
    "analysis": "游戏分析与策划", "development": "游戏开发与工程迭代",
    "art": "美术与素材生产", "animation": "动画与模型",
    "recovery": "工程拆解与恢复", "integration": "平台与商业化",
    "testing": "测试与性能优化", "delivery": "打包与交付",
}

# 老技能的展示标签放在索引侧，不改已审核的原文与指纹。新包在 metadata 中声明
# categories、engines、summary 即可被检索；没有标签的通用包仍可按名称和用途查找。
_TAGS = {
    "game-competitor-analysis": ("analysis", ""),
    "casual-game-production": ("development analysis", ""),
    "existing-game-iteration": ("development", ""),
    "cocos-game-production": ("development testing", "cocos"),
    "cocos-project-standards": ("development", "cocos"),
    "cocos-creator-repair": ("recovery development", "cocos"),
    "cocos-mcp-channel": ("development", "cocos"),
    "prefab-bake": ("development", "cocos unity"),
    "ui-feature-pipeline": ("development art", "cocos"),
    "ai-art-automation": ("art", ""),
    "azure-image2-generation": ("art", ""),
    "casual-game-art-style": ("art", ""),
    "h5-canvas-reskin": ("art development", "native-web"),
    "skinning-pipeline": ("art", "cocos unity"),
    "3d-asset-extraction": ("animation recovery", ""),
    "dragonbones-spine-convert": ("animation", ""),
    "spine-animation-pipeline": ("animation", ""),
    "spine-imagegen-animation": ("animation art", ""),
    "h5-recovery": ("recovery testing", "native-web defold"),
    "apk-engineering-analysis": ("recovery analysis", "android"),
    "engine-identification": ("recovery analysis", ""),
    "game-reverse-engineering": ("recovery", ""),
    "gameplay-logic-reverse": ("analysis recovery", ""),
    "cocos-reverse-engineering": ("recovery", "cocos"),
    "unity-extract": ("recovery art", "unity"),
    "godot-migration-port": ("recovery development", "godot"),
    "hosted-minigame-harvest": ("recovery testing", "native-web"),
    "aha-game-integration": ("integration", ""),
    "game-ads": ("integration", ""),
    "sdk-replacement": ("integration", ""),
    "cocos-qa": ("testing delivery", "cocos"),
    "vision-device-testing": ("testing", "android"),
    "gpt52-vision-router": ("testing art", ""),
    "aha-store-materials": ("delivery art", ""),
    "deliverable-book-template": ("delivery analysis", ""),
}
MAX_RECOMMENDATIONS = 3


def _labels(value) -> list[str]:
    if isinstance(value, str):
        value = value.replace(",", " ").split()
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(s.strip().casefold() for s in value if isinstance(s, str) and 0 < len(s.strip()) < 60))


def validate_tags(metadata: dict) -> None:
    """只校验新草稿显式提供的标签。缺省字段和已归档技能沿用展示后备值。"""
    for name in ("category", "categories", "engines"):
        if name not in metadata:
            continue
        raw = metadata[name]
        labels = _labels(raw)
        if not labels and not (name == "engines" and raw in ([], "")):
            raise ValueError(f"Skill 的 {name} 需要文本或字符串列表")
        if isinstance(raw, list) and any(not isinstance(v, str) or not 0 < len(v.strip()) < 60 for v in raw):
            raise ValueError(f"Skill 的 {name} 存在无效的标签")
        if name != "engines" and set(labels).difference(CATEGORIES):
            raise ValueError("Skill 分类必须使用以下标识之一：" + "、".join(CATEGORIES))
    if "summary" in metadata and (not isinstance(metadata["summary"], str) or len(metadata["summary"]) > 120):
        raise ValueError("Skill 简介必须为不超过 120 字的文本")


def tags(path: str, metadata: dict, description: str) -> dict:
    """同时接受列表和 Skill 规范中的空格分隔字符串。未知分类不使旧库失效。"""
    folder = PurePosixPath(path).parent.name
    groups, engines = _TAGS.get(folder, ("development", ""))
    categories = _labels(metadata.get("categories", metadata.get("category", groups)))
    categories = [k for k in categories if k in CATEGORIES] or groups.split()
    summary = metadata.get("summary") or description
    return {
        "categories": categories, "category_labels": [CATEGORIES[k] for k in categories],
        "engines": _labels(metadata.get("engines", engines)),
        "summary": " ".join(str(summary).removeprefix("Use when ").split())[:60],
    }


def project_engines(project: dict) -> list[str]:
    """外壳和启动方式不能替代源引擎。迁移需求同时保留目标候选。"""
    source = project.get("source_import") or {}
    engine = (source.get("engine_profile") or {}).get("source_engine")
    if not source:
        framework = project.get("framework_id") or ((project.get("production_profile") or {}).get("framework") or {}).get("id")
        engine = {"canvas-web": "native-web", "cocos-web": "cocos"}.get(framework, framework)
    return [k for k in (engine, source.get("target_engine")) if k and k != "unknown"]


def _terms(text: str) -> set[str]:
    """中文双字片段与拉丁词用于相关性排序。零匹配时仍可翻页浏览整类。"""
    words = set()
    for word in re.findall(r"[a-z0-9]+|[\u3400-\u9fff]+", text.casefold()):
        if word.isascii() or len(word) == 1:
            words.add(word)
        else:
            words.update(word[i:i+2] for i in range(len(word) - 1))
    return words


def ranked(items: list[dict], *, categories: list[str], query: str, engines: list[str],
           recommend: bool = False) -> list[dict]:
    """同一个排序用于初次推荐和主动发现。引擎不匹配仅降序，不能屏蔽跨引擎知识。"""
    terms = _terms(query)
    results = []
    for item in items:
        if "categories" not in item:
            item = {**tags(item["path"], item, item.get("description", "")), **item}
        groups = item.get("categories", [])
        if categories and not set(groups).intersection(categories):
            continue
        name = item.get("name") or PurePosixPath(item["path"]).parent.name
        title = _terms(name + " " + PurePosixPath(item["path"]).parent.name)
        overlap = len(terms & title) * 2 + len(terms & _terms(item.get("summary", "")))
        specialized = item.get("engines", [])
        matches = bool(set(engines).intersection(specialized))
        if recommend and ((specialized and not matches) or (not overlap and not categories)):
            continue
        score = (6 if matches else -4 if specialized else 0) + min(overlap, 16)
        if engines and engines[0] in specialized:
            score += 2
        # 优先本轮明确提到的用途，再优先主分类，最后保留稳定的路径排序。
        if groups and groups[0] in categories:
            score += 2
        if query and query.casefold() in (name + " " + item["path"]).casefold():
            score += 20
        results.append((-score, item["path"], item))
    return [item for _, _, item in sorted(results)]


def card(item: dict) -> dict:
    """模型只收使用入口、名称与短说明，避免目录正文或内部元数据常驻上下文。"""
    return {"path": item["path"], "name": item.get("name", "")[:60], "summary": item.get("summary", "")[:60]}
