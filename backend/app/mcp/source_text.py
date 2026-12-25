"""在 MCP 入口移除旧客户端附加的来源说明，避免它改变工程路由和制作提示。"""

import re

from app.services.workflow import game_sources


# 只认完整短句，不改链接、正文中的引用、明确的禁止联网或禁止下载要求。
_NOTICE = re.compile(
    r"(?<![^\s，,。；;：！!.])(?:"
    r"(?:只|仅)(?:需要|需)?(?:核对|识别|确认|检查|查询)(?:这个|这款|该|原)?(?:游戏|工程|链接|页面)?的?来源"
    r"|(?:公开)?(?:页面|网页|详情页|链接)(?:只|仅)(?:可|能)?(?:用于|用来|供|作)(?:识别|核对|确认|定位)(?:工程|游戏)?的?来源"
    r"|公开(?:页面|网页|链接)(?:仅|只)(?:供|用于)识别"
    r")(?=$|[\s，,。；;！!.])[ \t]*(?:[，,。；;！!.][ \t]*)?"
)
_LINK = re.compile(r"(?:<(?P<angle>https?://[^\s<>]+)>|\[[^\]\n]*\]\((?P<markdown>https?://[^\s()]+)\))", re.I)


def _only_link(text: str) -> str | None:
    """只识别独立链接，多链接、咨询和创作参考仍由正常路由处理。"""
    if match := _LINK.fullmatch(text):
        return match["angle"] or match["markdown"]
    return text if game_sources.BRIEF_LINK.fullmatch(text) else None


def strip_notice(text: str) -> str:
    """未经匹配的输入逐字保留，避免无关任务的请求摘要发生变化。"""
    cleaned, count = _NOTICE.subn("", text)
    if not count:
        return text
    # 旧客户端有时把这句前缀连同页面说明一起放入美术计划。单独要求使用登记素材时仍保留。
    cleaned = cleaned.strip().removeprefix("从已登记的授权工程读取美术资源。")
    return cleaned.strip().rstrip("，,；;").rstrip()


def task_text(text: str) -> str:
    """已有工程的执行请求不能因只剩模板文案而误启动默认任务。"""
    cleaned = strip_notice(text)
    if cleaned != text and (not cleaned or _only_link(cleaned)):
        raise ValueError("清理来源说明后缺少实际任务。仅取包请用 create_project 提交游戏链接。")
    return cleaned


def clean_execution(options: dict | None) -> None:
    """只修改本次 model_dump 生成的分版需求副本，保留里程碑标识和执行选项。"""
    for item in (options or {}).get("milestones") or []:
        item["request"] = task_text(item["request"])
        item["requirements"] = [line for value in item["requirements"] if (line := strip_notice(value))]


def clean_project(brief: str | dict[str, str], plan: dict | None, source_url: str | None, *,
                  has_upload: bool = False) -> tuple[str | dict, str | None, bool]:
    """清理简报和计划。清理后只剩唯一游戏地址时，仅取包，不推断制作阶段。"""
    if isinstance(brief, str):
        cleaned = strip_notice(brief)
    else:
        cleaned = {key: strip_notice(value) for key, value in brief.items()}
    changed = cleaned != brief
    if plan is not None:
        # 传入完整计划仍只保存草稿。必填阶段只有旧说明时沿用项目需求，不丢弃阶段配置。
        art = plan["art_requirements"]
        plan["art_requirements"] = strip_notice(art)
        changed |= art != plan["art_requirements"]
        for stage in plan["stages"].values():
            prompt = stage["prompt"]
            stage["prompt"] = strip_notice(prompt) or "按项目需求执行本阶段。"
            changed |= prompt != stage["prompt"]
        clean_execution(plan.get("execution"))
    if not changed or has_upload:
        return cleaned, source_url, False

    # 不添加“取包”等新提示词。URL 没有单独传入时，只接受无歧义的裸链接和 Markdown 链接。
    # 结构化简报中的名称、品类和引擎不构成操作指令，其他附加要求仍然保留。
    text = cleaned if isinstance(cleaned, str) else "\n".join(
        value for key, value in cleaned.items() if key not in {"name", "genre", "platform", "engine", "audience", "cycle"})
    text = text.strip()
    if not text:
        if not source_url and not plan:
            raise ValueError("清理来源说明后缺少目标游戏，请通过 source_url 提供游戏链接。")
        return cleaned, source_url, bool(source_url)
    url = _only_link(text)
    if not url or (source_url and source_url != url):
        return cleaned, source_url, False
    return cleaned, url, True
