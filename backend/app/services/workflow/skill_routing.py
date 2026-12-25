"""按品类配置、技术框架和阶段选择 Skill；仅规划资料，不执行来源工具。

规则只覆盖已有的真实复用关系。品类细节由项目知识资料承接，专项外部能力
单独说明限制，不把已收录文档解释为已经接入新的引擎、模型或采集器。
"""

from __future__ import annotations

import re

from app.services.workflow import recovery_scope, unity_assets
from app.services.workflow.recovery_validation import recovery_input
from app.services.workflow.stages import STAGE_NAMES as STAGES

VERSION = "1.9.0"
REVERSE = "game-reverse-engineering/modules/"
GENERAL = "casual-game-production/SKILL.md"
COCOS = "cocos-game-production/SKILL.md"
ART = "ai-art-automation/SKILL.md"
ART_STYLE = "azure-image2-generation/modules/casual-game-art-style/SKILL.md"
IMAGE = "azure-image2-generation/SKILL.md"
STORE = "azure-image2-generation/modules/aha-store-materials/SKILL.md"
AHA = "aha-game-integration/SKILL.md"
GAME_ADS = "game-ads/SKILL.md"
SDK = REVERSE + "sdk-replacement/SKILL.md"
FACTORY_MCP = REVERSE + "game-factory-mcp/SKILL.md"
COMPETITOR = "game-competitor-analysis/SKILL.md"
H5_RESKIN = REVERSE + "h5-canvas-reskin/SKILL.md"
SKINNING = REVERSE + "skinning-pipeline/SKILL.md"
CREATOR = REVERSE + "cocos-project-standards/SKILL.md"
HARVEST = REVERSE + "hosted-minigame-harvest/SKILL.md"
ITERATION = "existing-game-iteration/SKILL.md"
H5_RECOVERY = "h5-recovery/SKILL.md"

# 每阶段只加入必需的流程方法；特定任务在后面的条件规则中补充。
STAGE_SKILLS = {
    "prototype": [(GENERAL, "用当前品类的规则与技术配置定义原型和验收条件")],
    "art": [(GENERAL, "沿用当前品类的资源交接和阶段边界")],
    "code": [(GENERAL, "按当前品类实现核心循环，并遵守框架构建与交接契约")],
    "test": [(GENERAL, "按当前品类的规则不变量与真实运行证据进行验收")],
}

# 仅识别任务中的明确意图；不读取来源文档、引用路径或框架说明做关键词匹配。
# 动作不能跨越否定或保留项。例如“改玩法不改美术”里的第一个“改”只作用于玩法。
_ART_GAP = r"(?:(?!保留|保持|沿用|不|别|勿|禁止|无需).)"
_EN_ART_GAP = r"(?:(?!\b(?:keep|leave|preserve|no|not|without|unchanged)\b).)"
# 平台名和广告对象必须在同一短语内，避免把其他平台的插屏或玩法技能冷却归给 AHA。
_AHA = r"(?<![a-z0-9_])AHA(?:\s*Games)?(?:\s*(?:平台|宿主|游戏))?(?:\s*[上中内])?(?:\s*的)?\s*"
_AHA_AD = _AHA + r"(?:(?:调整|修改|检查|核对|优化|设置|修复)\s*)?"
_AD_TIMING = r"(?:频控|频率|频次|展示间隔|显示间隔|展示间距|冷却|间隔|新手保护|触发时机)"
_AD_KEEP = re.compile(
    r"(?:非|不(?:改动?|动|调(?:整)?|接入?|处理|核对|检查|修改|涉及)|保留|保持|沿用|预留|占位|去掉?|移除|清除|删除|关闭|禁用)"
    r"(?:\s*(?:原有?|原来|已有|当前|现有|旧|全部|所有|第三方))?\s*(?:AHA|广告|插屏|激励|SDK)"
    r"|(?:广告|插屏|激励|SDK|模板|频控|间隔|冷却)(?:位|接口)?\s*(?:只|仅|暂时?)?"
    r"(?:.{0,7}占位|预留|不改|不动|保持不变|不变|(?:不需要|不用|不要|无需)(?:调整|修改|检查|核对|改)?\s*$)",
    re.I,
)
INTENTS = {
    # 只推荐资料和只读工具。识别到广告词、载入资料均不授予移除或接入权限。
    "game_ads": (
        r"(?:去(?:掉|除)?|清除|清理|清掉|移除|删除|删掉|关闭|禁用|屏蔽|取消|替换|预留|接入|接回|恢复|新增|增加|添加|加上?|"
        r"开启|启用|设置|调整|修改|检查|核对|盘点|排查|审查|修复|验证|测试)"
        r"\s*(?:(?:了|掉|一个?|个|原有|现有|旧|原|所有|全部|游戏[内中里]|第三方|官方|空|AHA|平台|的)\s*){0,5}"
        r"(?:广告|插屏|开屏广告|横幅广告|激励(?:视频|广告)|视频广告|[Bb]anner\s*广告)"
        r"|(?:广告|插屏|激励视频)\s*(?:位|接口|SDK)?\s*(?:全部|都)?(?:清理|清除|移除|去除|去掉|删掉|关闭|改为占位|只做占位|盘点)"
        r"|\b(?:remove|disable|strip|add|enable|integrate|inspect|audit|replace)\s+"
        r"(?:(?:all|the|existing|old|aha|rewarded|banner|interstitial|third.party)\s+){0,4}(?:ads?|advertising)\b"
    ),
    "asset_export": r"拆包|解包|(?:提取|导出|拆解).{0,24}(?:美术|资源|素材|模型|网格|贴图|纹理|动画)|(?:资源|素材|模型|贴图).{0,10}(?:提取|导出)|\b(?:extract|export|unpack)\b.{0,30}\b(?:assets?|textures?|meshes|models?|sprites?|game)\b",
    "reskin": (
        r"换皮|换肤|美术替换|(?:替换|更换|换|重做)(?:全部|所有|整套)?局内(?:的)?(?:图|素材|美术|资源)"
        rf"|(?:替换|更换|换|改|更新|重做){_ART_GAP}{{0,12}}(?:logo|标志|贴图|纹理|图集|立绘|皮肤|图标|加载图|美术|画风|外观|形象)"
        rf"|(?:重绘|重画|绘制|重新设计){_ART_GAP}{{0,16}}(?:美术|插图|图片|图标|贴图|纹理|立绘|画面|人物|角色|场景|背景|界面|logo|UI)"
        rf"|(?:角色|场景|背景|人物|界面|素材|美术|画面|图标|贴图|UI){_ART_GAP}{{0,12}}(?:重绘|重画|重新绘制|换成.{0,10}风|改成.{0,10}风)"
        rf"|\b(?:replace|swap|change|recolou?r|redraw|repaint|restyle)\b{_EN_ART_GAP}{{0,36}}\b(?:logos?|textures?|sprites?|atlas|skins?|artwork)\b"
        rf"|\b(?:redraw|repaint|restyle)\b{_EN_ART_GAP}{{0,36}}\b(?:characters?|scenes?|backgrounds?)\b"
        r"|\breskin(?:ning)?\b"
    ),
    "image": (
        r"生图|生成(?:AI)?(?:任何|新的?)?(?:图片|图像|新图|美术|素材|贴图)|AI(?:图片|图像|美术)生成"
        r"|(?:制作|生成)(?:真)?透明(?:素材|图片|贴图)|参考图编辑|编辑参考图|结构锁定换皮"
        r"|(?:生成|制作|画|设计)(?:一张|一个|一套|几张|几个|几套|多张|多套)?[^，。；\n]{0,10}(?:效果图|概念图|图标|插图|立绘|原画|背景图|道具图|logo|banner)"
        r"|\bimage\s+generat(?:ion|e)\b|\bgenerat(?:e|ing)\s+(?:any\s+)?(?:new\s+)?(?:images?|art)\b"
    ),
    "store": r"(?:上架|联运|商店)\s*(?:的|游戏|宣传)?\s*(?:物料|素材|海报|图标|banner|icon|gif)|\bstore (?:assets?|listing|banner)\b",
    "aha": (
        rf"(?:接入|对接|适配|集成|接通).{{0,10}}{_AHA}|(?:SDK|广告接口)\s*(?:替换|迁移|更换)(?:成|为|到)?\s*{_AHA}"
        rf"|{_AHA_AD}(?:接入|适配|接口|埋点|广告|激励|SDK|bridge)|宿主(?:语言|网络|联网|接口|广告)适配"
    ),
    "sdk": r"(?:替换|迁移|更换).{0,10}(?:SDK|广告接口)|(?:SDK|广告接口)\s*(?:替换|迁移|更换)",
    "ad_policy": (
        rf"{_AHA_AD}(?:插屏|频控|展示间隔|interstitial\b"
        rf"|(?:广告|激励(?:广告|视频)?)\s*(?:的|共享|与|和|及)?\s*(?:插屏|{_AD_TIMING}))"
    ),
    "ad_template": rf"{_AHA_AD}(?!模板)(?:(?:官方|广告|SDK)\s*){{0,3}}(?:iframe|父页|父壳|模板)",
    "ad_reward": (
        r"激励(?:视频|广告)验收|(?:激励(?:视频|广告)?|广告)(?:的|奖励|发奖|视频|广告|看完|未|没|不|\s){0,4}"
        r"(?:到账|回执|完播|发奖|防重|去重|回调|重复领取)"
    ),
    "delivery": r"AHA\s*(?:游戏)?(?:完整|整包|正式)?(?:交付|验收)|(?:交付|验收)(?:完整|整包)?\s*AHA\s*(?:游戏|包)",
    "style": r"地区配色|市场配色|配色方案|画风选择|风格(?:比较|方案|选择|对比)|(?:美术|设计)方向|巴基斯坦|尼日利亚|尼日尼亚|PKNG|Pakistan|Nigeria",
    "competitor": (r"竞品(?:(?:与|和|及)性能)?(?:研究|分析|拆解|调研|报告)|(?:研究|分析|拆解|调研)竞品"
                   r"|游戏(?:分别)?(?:拆解|对比|横评).{0,30}(?:报告|文档)|\bcompetit(?:or|ive)\s+(?:research|analysis|reports?)\b"),
    "harvest": r"(?:采集|抓取|拉取|下载|收集).{0,16}(?:宿主|托管|小游戏|AHA\s*Games)|(?:宿主|托管|小游戏|AHA\s*Games).{0,16}(?:采集|抓取|拉取|下载)|\b(?:harvest|download)\s+(?:hosted\s+)?minigames?\b",
    "restore": r"(?:原版|原码|原包|已有\s*H5|现有\s*H5).{0,12}(?:还原|恢复|复现|迭代|二开|二次开发)|(?:还原|恢复|复现|迭代|二开).{0,12}(?:原版|原码|原包|H5|托管小游戏)|\b(?:restore|iterate)\s+(?:existing\s+)?h5\b",
    "optimize": r"(?:包体|加载|首屏|内存|低\s*RAM).{0,8}(?:优化|压缩|裁剪|瘦身|降低)|(?:优化|压缩|裁剪|缩小|降低).{0,8}(?:包体|加载|首屏|内存)|\b(?:package|loading|memory)\s+optimization\b",
    "regression": r"回归|性能(?:优化|对比|复测|测试|验证|测量)|(?:优化|对比|测试|验证|测量)性能|冷启动|\b(?:regression|performance)\b",
    "creator": r"(?<![A-Za-z0-9_])(?:cocos\s+)?creator(?![A-Za-z0-9_])",
    "standards": r"规范|体检|审查|审计|架构检查|\b(?:standards?|audit|review)\b",
}
CLAUSES = re.compile(r"[，,。；;！!？?\n]|\.(?=\s)")
NEGATION = re.compile(
    r"(?:不需要|不要求|无需|不用|不要|不必|不做|不想|不使用|不涉及|不进行|不执行|不是|并非|暂不|禁止|不再|仅参考|只参考|"
    r"不得|不许|不允许|不重新|勿).{0,12}$|(?:不|(?<![特分识])别)(?:再|用|使用|做|去)?\s*$"
    r"|\b(?:no|not|don't|never|without|skip)\b.{0,20}$", re.I
)
# “换皮不用生图”里的“不用”只限定后面的动作，不能同时否定换皮。
NEGATION_AFTER = re.compile(r"^\s*(?:不需要|无需|不用|不要|不必|暂不|不做|不执行|不适用)(?:你|再)?(?:做|执行|处理|了)*\s*$")
# “不改/解包/发布游戏”、“无游戏制作、换皮、代码修改”里的否定同样覆盖后续并列动作。
NEGATED_ACTION_LIST = re.compile(r"(?:不|无)(?:[\w -]{1,8}[/、]){1,6}\s*$")
_USE_EXISTING = r"(?:use|using|reuse) (?:the )?(?:existing|uploaded) (?:assets|images|art)"
EXISTING_ART_ONLY = re.compile(
    r"(?:仅|只)(?:允许|能|可)?(?:用|使用|复用).{0,8}(?:原图|(?:现有|已有|原有?|现成|上传的?)(?:美术|素材|图片|贴图|资源))"
    r"|(?:只|仅)(?:需要|要|用|做|写|给|输出|生成|提供|整理|看|分析|修改|编写|制作|选择|比较){0,3}(?:生图|美术|图片|画风|风格)?(?:提示词|配色方案|风格建议|美术建议|程序绘制|程序画图|代码绘制)"
    r"|(?:只|仅)(?:检查|整理|核对|校验|验证|盘点|压缩|裁切).{0,12}(?:图|素材|物料|资源|贴图)"
    r"|\b(?:prompts? only|only (?:write |generate )?(?:the )?prompts?)\b"
    rf"|\b(?:only {_USE_EXISTING}|{_USE_EXISTING} only)\b", re.I
)

# 独立研究的范围取自本次交付。含制作动作的混合请求继续按原型制作选型。
REPORT_DELIVERY = re.compile(r"报告|文档|纯(?:分析|研究)|(?:只|仅)(?:做|要|需|进行)?竞品|\b(?:reports?|research only|analysis only)\b", re.I)
GAME_DELIVERY = (
    r"(?:开发|制作|构建|搭建|实现|交付|发布|修改|重做|做出)\s*(?:一个|一款|个)?(?:可玩(?:的)?)?\s*(?:Cocos|游戏|原型|试玩包|玩法|关卡|代码)"
    r"|Cocos(?:\s+Creator)?[\s\d.]*(?:开发|实现|制作|构建|搭建)"
    r"|\b(?:build|create|develop|implement|ship)\s+(?:an?\s+|the\s+)?(?:playable\s+)?(?:cocos|games?|prototypes?|levels?|gameplay)\b"
)


def _as_dict(value) -> dict:
    return value if isinstance(value, dict) else {}


def _brief_text(brief) -> str:
    """只取用户简报中的文本值，避免键名或配置字段意外触发任务。"""
    if isinstance(brief, str):
        return brief
    if isinstance(brief, dict):
        return "\n".join(_brief_text(value) for value in brief.values())
    if isinstance(brief, list):
        return "\n".join(_brief_text(value) for value in brief)
    return ""


def _intent_in_text(text: str, pattern: str, *, priority: bool | None = None) -> bool | None:
    """默认沿用最后一次提及。混合交付保留肯定项，生图限制优先采信否定项。"""
    state = None
    for clause in CLAUSES.split(text):
        for match in re.finditer(pattern, clause, re.I):
            before, after = clause[:match.start()], clause[match.end():]
            state = not (NEGATION.search(before) or NEGATED_ACTION_LIST.search(before) or NEGATION_AFTER.search(after))
            if priority is not None and state == priority:
                return state
    return state


def _intent(prompt: str, brief: str, key: str) -> bool:
    """当前阶段请求可撤销简报中的旧意图；未提及该意图时沿用项目简报。"""
    current = _intent_in_text(prompt, INTENTS[key])
    return current if current is not None else bool(_intent_in_text(brief, INTENTS[key]))


def _ad_guidance(prompt: str, brief: str) -> tuple[bool, list[str]]:
    """只为实际请求的广告专项给出参考路径。占位、移除和保留项不能沿用旧接入要求。"""
    if _AD_KEEP.search(prompt):
        brief = ""
    prompt, brief = (
        "\n".join(part for part in CLAUSES.split(text) if not _AD_KEEP.search(part))
        for text in (prompt, brief)
    )
    policy = _intent(prompt, brief, "ad_policy")
    template = _intent(prompt, brief, "ad_template")
    names = []
    if policy:
        names.append("aha-commercialization-policy.md")
    if template:
        names.append("aha-sdk-template.md")
    if _intent(prompt, brief, "ad_reward") or (not names and _intent(prompt, brief, "sdk")):
        names.append("ad-fallback-and-reward-lifecycle.md")
    return policy or template or _intent(prompt, brief, "aha"), names


def _ad_task_requested(prompt: str, brief: str) -> bool:
    """只用本轮动作选广告工具。保留要求和旧检查报错不能从简报补出操作意图。"""
    if _AD_KEEP.search(prompt):
        brief = ""
    # “不清除或者加广告”里否定的是两个并列动作。
    pattern = r"不(?:清除|移除|删除|新增|添加|加)\s*(?:和|或(?:者)?|及)\s*"
    return _intent(re.sub(pattern, "不要", prompt), re.sub(pattern, "不要", brief), "game_ads")


def _reskin_requested(prompt: str, brief: str, art_request: str) -> bool:
    """优先处理原话中明确的改图或否定。分派器只为其余口语化视觉请求补充依据。"""
    # “修复换皮后的闪退”“给上次换皮的版本增加关卡”只是说明游戏版本。
    current = re.sub(r"(?:上次|之前|已有|保留|沿用|修复|验证|检查|排查|基于)(?:的|原有|现有)?(?:换皮|换肤|重绘|重画)", "", prompt)
    explicit = _intent_in_text(current, INTENTS["reskin"])
    if explicit is not None:
        return explicit
    if not art_request:
        return bool(_intent_in_text(brief, INTENTS["reskin"]))
    # Skill 可作只读参考，选中它不等于获得改图权限。摘录必须来自原话，不能只描述保留项或分析目标。
    if len(art_request) < 4 or art_request not in current or not re.search(
        r"美术|外观|画面|视觉|风格|画风|图标|插画|立绘|配色|贴图|素材|皮肤|背景图|界面|像素风|水墨风|"
        r"\b(?:art|artwork|visuals?|theme|style|icons?|sprites?|textures?|illustrations?)\b", art_request, re.I
    ):
        return False
    # 校验包含摘录的完整分句，防止从“保留原有配色”中截取“原有配色”后错误扩权。
    for clause in CLAUSES.split(current):
        if art_request in clause and not re.search(
            r"不|禁止|别|无需|保持|保留|沿用|维持|检查|分析|验证|参考|是否|"
            r"\b(?:no|not|never|keep|preserve|check|retain|unchanged|without)\b", clause, re.I
        ):
            return True
    return False


def _generation_intent(prompt: str, brief: str) -> bool | None:
    """区分未指定和禁止生图。只用已有素材仍可做裁切、处理与引用回填。"""
    for text in (prompt, brief):
        if EXISTING_ART_ONLY.search(text):
            return False
        value = _intent_in_text(text, INTENTS["image"], priority=False)
        if value is not None:
            return value
    return None


def _single_asset(text: str) -> bool:
    """单图跳过成套美术编排，程序分析工具与技能选取保持同一口径。"""
    single = (r"(?:仅|只|单独)[^，。；、\n]{0,8}(?:一张|单张|logo|图标|标题|按钮)"
              r"|(?:一张|单张|一个)[^，。；、\n]{0,6}(?:图|logo|按钮|素材|立绘|贴图)|\bsingle (?:image|icon|file)\b")
    return bool(re.search(single, text, re.I) and not re.search(
        r"批量|整套|全部|所有|全套|全量|多个|多张|一组|\bbatch\b", text, re.I))


def analysis_reason(run: dict, prompt: str, project: dict) -> str | None:
    """只按任务范围选用批量分析。独立请求不继承项目旧简报里的批量要求。"""
    if run.get("runtime_only"):
        return None
    brief = "" if run.get("execution_mode") == "standalone" else _brief_text(project.get("brief"))
    text = prompt or brief
    # 大工程也可能只改一张图片。显式的小范围操作优先于工程规模。
    if _single_asset(text):
        return None
    stage = run["stage"]
    source = run.get("source_import") or {}
    if stage == "prototype" and ((source and run.get("baseline_mode") != "reuse") or _intent(prompt, brief, "asset_export")
                                 or _intent_in_text(text, r"拆解|基线|拆包|解包|清点|资源盘点|baseline|inventory")):
        return "baseline"
    if stage == "test" and (source or _intent_in_text(text, r"报告|对比|汇总|回归|report|regression")):
        return "report"
    if stage == "code" and _intent_in_text(text, r"关卡表|数值表|配置表|关卡配置|游戏配置|经济配置|(?:level|game) config"):
        return "config"
    inventory = (r"批量|全量|图集|去重|(?:资产|资源|素材|关卡|贴图|文件|场景|逐项)(?:盘点|比对|映射|清单)"
                 r"|\d{2,}\s*(?:张|份|项)|\b(?:batch|atlas|manifest|deduplicate)\b")
    if _intent_in_text(text, inventory):
        return "inventory"
    if stage == "code" and run.get("execution_mode") == "standalone":
        # 独立编码是否换皮已在选型时决定，避免批量工具再次从文字推断出其他范围。
        return "reskin" if run.get("include_art") else None
    if stage in {"art", "code"} and _reskin_requested(prompt, brief, ""):
        return "reskin"
    if stage == "prototype" and any(path.lower().endswith(".zip") for path in project.get("references", [])):
        return "archive"
    return None


def _context(project: dict, stage: str) -> dict:
    """冻结配置优先；没有配置的历史项目不从名字猜测引擎或品类。"""
    profile = _as_dict(project.get("production_profile"))
    genre, framework = _as_dict(profile.get("genre")), _as_dict(profile.get("framework"))
    return {
        "stage": stage, "stage_label": STAGES[stage],
        "genre_id": genre.get("id") or project.get("genre_id") or "",
        "genre_label": genre.get("label") or project.get("genre_id") or "未指定品类",
        "framework_id": framework.get("id") or project.get("framework_id") or "",
        "framework_label": framework.get("label") or project.get("framework_id") or "未指定技术框架",
        "knowledge_paths": list(profile.get("knowledge_paths") or project.get("knowledge_paths") or []),
        "genre_guidance": _as_dict(genre.get("stage_guidance")).get(stage)
            or "品类规则从项目已选知识和原型读取；当前目录没有独立的逐品类 Skill，不复制其他游戏的专属机制。",
    }


def _usage(path: str, framework: str, *, local_h5: bool = False, unity_export: bool = False) -> tuple[str, str]:
    """资料可读与专项执行分开描述；手动选择同样不能绕过实际工具边界。"""
    if path in {GENERAL, ART_STYLE, ITERATION, H5_RECOVERY}:
        return "workflow", ""
    if path == COCOS:
        if framework.startswith("import-"):
            return "reference", "已有工程沿用原结构，仅参考适用的 Cocos 生产规范。"
        return ("workflow", "") if framework == "cocos-web" else (
            "reference", "当前项目未配置 Cocos Web；Cocos 生产 Skill 仅作参考，不替换已选技术方案。")
    if path == ART:
        return "workflow", "批量美术负责拆分、去重、代表样与后处理。复用已确认的方向、现有素材清单和工程回归结果。"
    if path == STORE:
        return "workflow", "只处理指定上架版位。按当前表单区分 PNG/GIF 标准和已有 WebP 样包，不更改局内素材。"
    if path == GAME_ADS:
        return "reference", "盘点只读，不加载 SDK。仅按当前版本明确的广告要求处理对应点位。"
    if path == AHA:
        return "workflow", "统一由工程现有适配层处理宿主和广告，遵守本轮广告位策略，不重复注册监听或自行投放。"
    if path == SDK:
        return "reference", "按需核对 SDK、官方模板、游戏侧频控和激励回执。实际接入归现有适配层，仅预留广告位时不接入 SDK。"
    if path == H5_RESKIN:
        if framework in {"canvas-web", "native-web"}:
            return "workflow", "H5 换皮沿用已有设计与授权，缺方向时只在工厂网页确认。纯美术跳过功能与运营选型。"
        return "reference", "H5 Canvas 换皮面向纯 H5/Canvas 资源，不应用到 Cocos/Unity 预制体；当前选择仅供参考。"
    if path == CREATOR:
        return "reference", "Creator 工程规范仅作审查参考：先体检工程身份和版本；当前没有 Creator 执行器或编辑器 MCP，不能推断使用 CFW，也不能照搬 DADA 案例。"
    if path == IMAGE:
        return "workflow", "使用运行时公布的图片网关和 generate_art_image。Skill 默认档仅供参考，用户未指定型号时自动选择。以返回的文件和实际型号交接，未配置时说明缺口。"
    if path == COMPETITOR:
        return "reference", "当前四阶段没有联网检索工具；竞品 Skill 仅用于已提供本地证据的分析，不宣称完成最新在线调研。"
    if path == HARVEST:
        if local_h5:
            return "workflow", "先核验已有 H5 输入与基线，按当前阶段完成还原或优化；包体、加载和内存分别取证，不重复采集。浏览器结果不代表真实宿主、广告或低内存设备验收。"
        return "reference", "当前四阶段没有托管小游戏下载、联网采集或 ADB 工具；采集 Skill 仅用于制定输入与校验要求，不会执行采集。"
    if path == "gpt52-vision-router/SKILL.md":
        return "reference", "此 Skill 面向特定 GPT-5.2 外部视觉配置；当前运行不会切换模型或启用独立视觉服务。"
    if path in {"spine-animation-pipeline/SKILL.md", "spine-imagegen-animation/SKILL.md",
                REVERSE + "dragonbones-spine-convert/SKILL.md"}:
        return "reference", "当前四阶段未接 Spine 编辑器或转换器；普通图片生成不代表已经完成动画制作与导出。"
    if path == unity_assets.SKILL and unity_export:
        return "workflow", "export_unity_web_assets 可实际导出 PNG、静态 OBJ 和原生描述。骨骼绑定与动画的 Three.js 播放需要单独适配。"
    if path == "apk-engineering-analysis/SKILL.md" or path in {
            REVERSE + "unity-extract/SKILL.md", REVERSE + "3d-asset-extraction/SKILL.md",
            REVERSE + "cocos-reverse-engineering/SKILL.md"}:
        return "reference", "当前四阶段未接安装包解包、反编译或资源提取工具；只能分析已提供的可读证据，不能声称已执行拆包。"
    if path in {REVERSE + name + "/SKILL.md" for name in (
            "cocos-mcp-channel", "cocos-creator-repair", "prefab-bake", "ui-feature-pipeline", "cocos-qa")}:
        return "reference", "当前四阶段未接 Creator 编辑器、Prefab 烘焙或设备通道；仅借鉴适用方法，独立 Web 验证不代表编辑器或真机通过。"
    if path == REVERSE + "vision-device-testing/SKILL.md":
        return "reference", "当前四阶段没有真机、ADB 或独立 OCR 工具；浏览器可产出截图，但设备验收须由实际目标环境提供证据。"
    if path == REVERSE + "godot-migration-port/SKILL.md":
        return "reference", "当前可执行框架未包含 Godot；迁移文档只作方案参考，不能沿用 Web 命令宣称 Godot 已验收。"
    if path == SKINNING:
        return "reference", "仅借鉴资源映射、替换与回归方法；图集、Spine、Godot 或外部脚本按实际工具确认，不将来源工具当成本工程能力。"
    return "reference", "该专项 Skill 可按需阅读；工具、平台和命令仍以当前工作流为准，不会自动执行包内脚本或启用外部服务。"


def _resource_paths(path: str, stage: str, *, restore: bool, optimize: bool, delivery: bool,
                    sdk_references: list[str], regression: bool) -> list[str]:
    """只提示当前任务的起读资料；正文仍由冻结读取工具按需提供。"""
    names = []
    if path == H5_RECOVERY:
        names = [{"prototype": "source-analysis.md", "art": "art-reskin.md",
                  "code": "motion-guide.md", "test": "testing.md"}[stage]]
    elif path == H5_RESKIN:
        names = {
            "prototype": ["intake-and-direction.md"],
            "art": ["end-to-end-orchestration.md", "component-restoration.md"],
            "code": ["end-to-end-orchestration.md", "pipeline.md"],
            "test": ["pipeline.md", "runtime-diagnosis.md"],
        }[stage]
        if regression:
            names.append("regression-evidence.md")
    elif path == AHA:
        names = ["adapter-usage.md"]
    elif path == SDK:
        names = sdk_references or ["ad-fallback-and-reward-lifecycle.md"]
    elif path == HARVEST:
        if delivery:
            names.extend(["aha-platform-language.md", "aha-feature-integration.md"])
        if optimize:
            names.append("h5-package-runtime-optimization.md")
        if restore:
            names.append("hosted-game-lifecycle.md" if stage == "prototype" else "hosted-h5-restoration.md")
        if not names:
            names.append("harvest-pipeline-and-gates.md")
    return [path.removesuffix("SKILL.md") + "references/" + name for name in names]


def _art_skills(*, single: bool, store: bool, style: bool, generate: bool) -> list[tuple[str, str]]:
    """只分配本次美术交付需要的职责。单件和上架物料沿用各自的短流程。"""
    result = []
    if store:
        result.append((STORE, "按渠道表单或已有样包制作指定的上架物料"))
    elif not single:
        result.append((ART, "共用一份素材清单，负责拆分、代表样、批量生产与后处理"))
    if style:
        result.append((ART_STYLE, "复用已定画风，按目标市场选取地区配色并保护玩法识别色"))
    if generate:
        result.append((IMAGE, "新画素材优先使用 GPT，复用选定参考和工厂配置，遵守用户的生成范围"))
    return result


def is_competitor_report(prompt: str, suggested_skills: list[str] | None = None) -> bool:
    """识别明确的竞品报告；项目原简报和默认引擎不能为本次独立需求增加制作工作。"""
    competitor = _intent_in_text(prompt, INTENTS["competitor"])
    if competitor is None:
        competitor = COMPETITOR in (suggested_skills or [])
    if not competitor or not REPORT_DELIVERY.search(prompt):
        return False
    # 明确要交付换皮、素材或工程的混合需求仍应保留该部分的制作技能。
    operations = [GAME_DELIVERY, *(INTENTS[name] for name in ("reskin", "asset_export", "image", "harvest", "restore"))]
    return not any(_intent_in_text(prompt, pattern, priority=True) for pattern in operations)


def plan_skill_selection(project: dict, stage: str, prompt: str, available_skills: list[dict], *,
                         mode: str = "auto", include_paths: list[str] | None = None,
                         exclude_paths: list[str] | None = None,
                         task_skill_paths: list[str] | None = None, execution_mode: str = "workflow",
                         art_request: str = "", ad_request: str | None = None) -> dict:
    """生成可解释的选择计划；自动推荐加人工增减，手动模式采用明确列表。

    缺少自动候选只提示并跳过，尊重知识库删除；手工指定未知文件直接报错。
    返回值不包含正文且不改变输入，正文快照与真正读取由运行层负责。
    """
    if stage not in STAGES:
        raise ValueError("未知研发阶段")
    if mode not in {"auto", "manual"}:
        raise ValueError("Skill 选择模式必须为 auto 或 manual")
    available = {item["path"]: item for item in available_skills}
    includes, excludes = list(dict.fromkeys(include_paths or [])), list(dict.fromkeys(exclude_paths or []))
    if any(path not in available for path in [*includes, *excludes]):
        raise ValueError("人工选择或排除的 Skill 不存在于当前知识库")
    # 旧目录里可能有供外部客户端派工的说明。新版目录已移除它，旧分派建议也不能带回工厂。
    task_skill_paths = [path for path in task_skill_paths or [] if path not in {FACTORY_MCP, "game-factory-mcp/SKILL.md"}]
    if any(path not in available for path in task_skill_paths):
        raise ValueError("分派时选定的 Skill 已从知识库移除，请用新的请求标识重新分派")
    context = _context(project, stage)
    framework = context["framework_id"]
    imported = project.get("source_import") or {}
    profile = imported.get("engine_profile") or {}
    unity_export = bool(unity_assets.sources(profile)) and unity_assets.available()
    if imported:
        # 已导入项目的框架配置服务于交付。实际操作只按原包证据选型。
        source_engine = profile.get("source_engine", "unknown")
        framework = "native-web" if source_engine == "native-web" else "import-" + source_engine
        context.update(source_engine=source_engine, package_form=profile.get("package_form", "unidentified"),
                       launch_method=imported.get("engine"), target_engine=imported.get("target_engine"))
    # 显式阶段、预览和自然语言入口共用同一范围。仅未填写本轮需求的旧入口沿用简报选参考资料。
    standalone = execution_mode == "standalone"
    brief = "" if standalone and prompt.strip() else _brief_text(project.get("brief"))
    web = framework in {"canvas-web", "native-web"}
    reskin = _reskin_requested(prompt, brief, art_request if standalone and stage == "code" else "")
    generation = _generation_intent(prompt, brief)
    store = stage == "art" and _intent(prompt, brief, "store")
    style = _intent(prompt, brief, "style")
    single = stage == "art" and _single_asset(prompt or brief)
    delivery = stage != "art" and _intent(prompt, brief, "delivery")
    # 续做与独立任务不能从旧需求继承广告专项。流水线自动拼入的报错不是本轮指令。
    ad_prompt = prompt if ad_request is None else ad_request
    ad_brief = "" if standalone or ad_request is not None else brief
    integration, sdk_references = _ad_guidance(ad_prompt, ad_brief) if stage != "art" else (False, [])
    ads = stage != "art" and _ad_task_requested(ad_prompt, ad_brief)
    if generation is False:
        context["image_generation"] = False
    if standalone and stage == "code" and prompt.strip() and reskin:
        context["include_art"] = True
    # 美术职责与引擎选择分开。只读取生成指导不等于授权付费调用，显式限制沿用工具层原有开关。
    art_work = stage == "art" or bool(context.get("include_art"))
    recovery = recovery_input(project) if not standalone else {}
    needs_images = generation is True or (
        generation is None and (reskin or store or single or recovery.get("requested_stage") == "art"))
    art_skills = _art_skills(
        single=single, store=store,
        style=style or (not single and not store and (not imported or reskin)),
        generate=needs_images,
    ) if art_work else []
    restore = web and _intent(prompt, brief, "restore")
    optimize = web and stage in {"prototype", "code", "test"} and _intent(prompt, brief, "optimize")
    regression = False
    if web and stage in {"code", "test"}:
        # 一般性能优化可参考同条件实测方法，本轮明确免回归时不追加资料。
        requested = _intent_in_text(prompt, INTENTS["regression"])
        regression = requested if requested is not None else optimize or bool(_intent_in_text(brief, INTENTS["regression"]))
    candidates = list(STAGE_SKILLS[stage])
    if project.get("source_import"):
        candidates = [(ITERATION, "基于导入工程迭代，保留原结构和未要求修改的功能")]
        # 美术与换皮能力仍由下面的意图路由加入，不重复新建 Agent。
        restore = False
    if unity_export and _intent(prompt, brief, "asset_export"):
        candidates.append((unity_assets.SKILL, "按原包数据入口真实拆出美术文件，并报告具体的可复用项"))
    if single or store:
        # 导入项目仍须保护工程信息，单件交付不必阅读整套新游戏生产说明。
        if not imported:
            candidates = []
        restore = False
    elif framework == "cocos-web":
        candidates.append((COCOS, "当前技术配置为 Cocos Web，使用真实引擎、生命周期与交付规范"))
    candidates.extend(art_skills)
    if integration or delivery:
        candidates.append((AHA, "按现有工程的 AHA 宿主接口、语言、联网与广告策略接入或核验"))
    if sdk_references:
        candidates.append((SDK, "按请求查阅 SDK 替换、模板核对、游戏侧频控或激励到账的对应规则"))
    if delivery:
        candidates.append((HARVEST, "完整 AHA 交付按范围核对语言、离线、宿主与真机证据"))
    if stage == "prototype" and _intent(prompt, brief, "competitor"):
        candidates.append((COMPETITOR, "原型阶段明确要求竞品研究，采用证据与设计取舍方法"))
    if stage == "prototype" and _intent(prompt, brief, "harvest"):
        candidates.append((HARVEST, "原型阶段明确提出托管小游戏采集需求，先说明输入与校验契约"))
    if restore or optimize:
        candidates.append((HARVEST, "已有 H5 还原或持续迭代按当前阶段承接；包体、加载和内存优化按各自证据验收"))
    if reskin and not store:
        if web and not single:
            candidates.append((H5_RESKIN, "当前为 H5 换皮任务，从方向与设计承接到资源生产、合入和运行验收"))
        elif framework in {"import-cocos", "import-unity", "cocos-web"} and stage != "prototype":
            candidates.append((SKINNING, "仅参考 Cocos 或 Unity 的图集映射、替换和回滚方法"))
    if stage == "prototype" and (style or reskin):
        candidates.append((ART_STYLE, "按需选择市场、风格与功能色，已有设计直接沿用"))
    if _intent(prompt, brief, "creator") and _intent(prompt, brief, "standards"):
        candidates.append((CREATOR, "任务明确要求 Creator 工程规范审查，先确认工程身份与适用边界"))

    if not store and framework == "import-cocos" and profile.get("package_form") in {"editor-source", "source-and-export"}:
        candidates.append((CREATOR, "检查 Creator 源码中的 UUID、资源导入设置和动画引用"))
    # 目录建议可能同时点中多条流程。受阶段、引擎与交付类型约束的入口只由上述规则选择。
    # 手动添加和排除在自动推荐完成后处理，仍可显式查阅不匹配当前引擎的资料。
    incompatible = {H5_RECOVERY, ITERATION, H5_RESKIN, SKINNING, ART, ART_STYLE, IMAGE, STORE,
                    AHA, SDK, GAME_ADS, "game-reverse-engineering/SKILL.md"}
    if single or store:
        incompatible.update((GENERAL, COCOS, HARVEST))
    if imported:
        incompatible.update((GENERAL, COCOS))
    if execution_mode == "standalone" and stage == "prototype" and not imported and is_competitor_report(prompt, task_skill_paths):
        # 研究报告按竞品方法取证；保留品类和附加资料。显式指定的技能仍在下方合入并冻结验收。
        context["task_scope"] = "competitor_report"
        framework_docs = _as_dict(_as_dict(project.get("production_profile")).get("framework")).get("knowledge_paths", [])
        context["knowledge_paths"] = [path for path in context["knowledge_paths"] if path not in framework_docs]
        candidates = [(COMPETITOR, "本次独立交付竞品报告，按来源区分可证事实、推断和待验证项")]
        incompatible.update((GENERAL, COCOS))
    # 只有启用新策略且同版交接已核验的链接管线换用短入口。
    # 旧版续跑沿用原选择，显式追加的资料仍由下方人工选择逻辑冻结。
    plan = _as_dict(project.get("pipeline"))
    incremental = (execution_mode == "workflow" and plan.get("status") in {None, "draft", "running"}
                   and recovery_scope.enabled(plan)
                   and bool(recovery))
    required = ITERATION
    if incremental:
        candidates = [(H5_RECOVERY, "依据同版交接和当前阶段，按需读取恢复、换皮与增量验证方法")]
        if H5_RECOVERY in available:
            required = H5_RECOVERY
        else:
            # 兼容尚未同步新版资料的知识库，避免旧技能误导模型执行普通导入包流程。
            candidates.append((ITERATION, "恢复技能暂未入库，按本阶段的恢复工程指令执行"))
        # 恢复流程接管工程操作，保留美术生产的专项指导。只修功能时沿用原图。
        if stage == "art" and recovery.get("requested_stage") != "code":
            candidates.extend(item for item in art_skills if item[0] in available)
    # 宿主专项已覆盖频控、模板和激励回执。仅通用广告操作需要另选盘点入口。
    if ads and not sdk_references and context.get("task_scope") != "competitor_report":
        candidates.append((GAME_ADS, "仅按用户明确范围盘点、移除、预留或接入广告，保留其他 SDK 与原有行为"))
    known = {path for path, _ in candidates}
    candidates.extend((path, "按本次自然语言需求和技能说明自动选中")
                      for path in dict.fromkeys(task_skill_paths) if path not in known and path not in incompatible)

    def resources(path: str) -> list[str]:
        """自动推荐与人工选取使用同一份按需资料。"""
        return _resource_paths(path, stage, restore=restore, optimize=optimize, delivery=delivery,
                               sdk_references=sdk_references, regression=regression)

    warnings, recommended = [], []
    for path, reason in candidates:
        if path not in available:
            warnings.append(f"自动候选未入库或已删除，已跳过：{path}")
            continue
        usage, _ = _usage(path, framework, local_h5=restore or optimize, unity_export=unity_export)
        recommended.append({"path": path, "name": available[path].get("name") or path,
                            "reason": f"{context['genre_label']} · {context['stage_label']}：{reason}",
                            "source": "auto", "usage": usage,
                            "resource_paths": resources(path)})
    recommended_by_path = {item["path"]: item for item in recommended}
    selected = list(recommended_by_path) if mode == "auto" else []
    selected = [path for path in dict.fromkeys([*selected, *includes]) if path not in excludes]
    # 脚本交接和专用重构入口已内置操作约束，不再强制读取普通迭代长文。
    three = (execution_mode == "workflow" and project.get("link_pipeline")
             and (project.get("source_import") or {}).get("origin", {}).get("three_recovery"))
    if project.get("source_import") and not three:
        if required not in available:
            raise ValueError("已有工程迭代 Skill 尚未导入，请刷新服务端技能库")
        if required not in selected:
            selected.insert(0, required)
    items = []
    for path in selected:
        usage, warning = _usage(path, framework, local_h5=restore or optimize, unity_export=unity_export)
        if mode == "auto" and path in recommended_by_path:
            item = dict(recommended_by_path[path])
        else:
            item = {"path": path, "name": available[path].get("name") or path,
                    "reason": "用户为当前阶段明确选择，按实际适用范围使用", "source": "manual", "usage": usage,
                    "resource_paths": resources(path)}
        items.append(item)
        if warning:
            warnings.append(f"{item['name']}：{warning}")
    return {"version": VERSION, "mode": mode, "context": context,
            "recommended_paths": list(recommended_by_path), "selected_paths": selected,
            "items": items, "recommended_items": list(recommended_by_path.values()),
            "warnings": list(dict.fromkeys(warnings))}
