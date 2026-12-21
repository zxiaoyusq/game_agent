"""按品类配置、技术框架和阶段选择 Skill；仅规划资料，不执行来源工具。

规则只覆盖已有的真实复用关系。品类细节由项目知识资料承接，专项外部能力
单独说明限制，不把已收录文档解释为已经接入新的引擎、模型或采集器。
"""

from __future__ import annotations

import re

from app.services.workflow import recovery_scope, unity_assets
from app.services.workflow.recovery_validation import recovery_input
from app.services.workflow.stages import STAGE_NAMES as STAGES

VERSION = "1.5.0"
REVERSE = "game-reverse-engineering/modules/"
GENERAL = "casual-game-production/SKILL.md"
COCOS = "cocos-game-production/SKILL.md"
ART = "ai-art-automation/SKILL.md"
ART_STYLE = "azure-image2-generation/modules/casual-game-art-style/SKILL.md"
IMAGE = "azure-image2-generation/SKILL.md"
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
    "art": [(GENERAL, "沿用当前品类的资源交接和阶段边界"),
            (ART, "组织资源轻量索引、代表样、批量生产计划和累计回填"),
            (ART_STYLE, "确定当前休闲玩法的形式语言、功能色和视觉层级")],
    "code": [(GENERAL, "按当前品类实现核心循环，并遵守框架构建与交接契约")],
    "test": [(GENERAL, "按当前品类的规则不变量与真实运行证据进行验收")],
}

# 仅识别任务中的明确意图；不读取来源文档、引用路径或框架说明做关键词匹配。
INTENTS = {
    "asset_export": r"拆包|解包|(?:提取|导出|拆解).{0,24}(?:美术|资源|素材|模型|网格|贴图|纹理|动画)|(?:资源|素材|模型|贴图).{0,10}(?:提取|导出)|\b(?:extract|export|unpack)\b.{0,30}\b(?:assets?|textures?|meshes|models?|sprites?|game)\b",
    "reskin": r"换皮|换肤|美术替换|替换美术|(?:替换|更换|换|重绘|改|更新).{0,12}(?:logo|标志|贴图|纹理|图集|立绘|皮肤|图标|加载图)|\b(?:replace|swap|change|recolou?r)\b.{0,28}\b(?:logo|texture|sprite|atlas|skin|artwork)\b|\breskin(?:ning)?\b",
    "image": r"生图|生成(?:AI)?(?:图片|图像|美术|素材)|AI(?:图片|图像|美术)生成|(?:制作|生成)(?:真)?透明(?:素材|图片|贴图)|参考图编辑|编辑参考图|结构锁定换皮|\bimage\s+generat(?:ion|e)\b|\bgenerate\s+(?:images?|art)\b",
    "competitor": (r"竞品(?:(?:与|和|及)性能)?(?:研究|分析|拆解|调研|报告)|(?:研究|分析|拆解|调研)竞品"
                   r"|游戏(?:分别)?(?:拆解|对比|横评).{0,30}(?:报告|文档)|\bcompetit(?:or|ive)\s+(?:research|analysis|reports?)\b"),
    "harvest": r"(?:采集|抓取|拉取|下载|收集).{0,16}(?:宿主|托管|小游戏|AHA\s*Games)|(?:宿主|托管|小游戏|AHA\s*Games).{0,16}(?:采集|抓取|拉取|下载)|\b(?:harvest|download)\s+(?:hosted\s+)?minigames?\b",
    "restore": r"(?:原版|原码|原包|已有\s*H5|现有\s*H5).{0,12}(?:还原|恢复|复现|迭代|二开|二次开发)|(?:还原|恢复|复现|迭代|二开).{0,12}(?:原版|原码|原包|H5|托管小游戏)|\b(?:restore|iterate)\s+(?:existing\s+)?h5\b",
    "optimize": r"(?:包体|加载|首屏|内存|低\s*RAM).{0,8}(?:优化|压缩|裁剪|瘦身|降低)|(?:优化|压缩|裁剪|缩小|降低).{0,8}(?:包体|加载|首屏|内存)|\b(?:package|loading|memory)\s+optimization\b",
    "creator": r"(?<![A-Za-z0-9_])(?:cocos\s+)?creator(?![A-Za-z0-9_])",
    "standards": r"规范|体检|审查|审计|架构检查|\b(?:standards?|audit|review)\b",
}
NEGATION = re.compile(r"(?:不需要|不要求|无需|不用|不要|不必|不做|不想|不使用|不涉及|不进行|不执行|不是|并非|暂不|禁止|不再|仅参考|只参考).{0,12}$|不$|(?:\bno\b|\bnot\b|\bdon't\b|\bwithout\b|\bskip\b).{0,20}$", re.I)
NEGATION_AFTER = re.compile(r"^\s*(?:不需要|无需|不用|不要|不必|暂不|不做|不执行|不适用)")
# “不改/解包/发布游戏”、“无游戏制作、换皮、代码修改”里的否定同样覆盖后续并列动作。
NEGATED_ACTION_LIST = re.compile(r"(?:不|无)(?:[\w -]{1,8}[/、]){1,6}\s*$")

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


def _intent_in_text(text: str, pattern: str, *, any_positive: bool = False) -> bool | None:
    """按分句辨别肯定与否定；默认沿用最后一次提及，混合交付则保留要求执行的任何一项。"""
    state = None
    for clause in re.split(r"[，,。；;！!？?\n]", text):
        for match in re.finditer(pattern, clause, re.I):
            before, after = clause[:match.start()], clause[match.end():]
            state = not (NEGATION.search(before) or NEGATED_ACTION_LIST.search(before) or NEGATION_AFTER.search(after))
            if state and any_positive:
                return True
    return state


def _intent(prompt: str, brief: str, key: str) -> bool:
    """当前阶段请求可撤销简报中的旧意图；未提及该意图时沿用项目简报。"""
    current = _intent_in_text(prompt, INTENTS[key])
    return current if current is not None else bool(_intent_in_text(brief, INTENTS[key]))


def analysis_reason(run: dict, prompt: str, project: dict) -> str | None:
    """只按任务范围选用批量分析。独立请求不继承项目旧简报里的批量要求。"""
    if run.get("runtime_only"):
        return None
    brief = "" if run.get("execution_mode") == "standalone" else _brief_text(project.get("brief"))
    text = prompt or brief
    # 大工程也可能只改一张图片。显式的小范围操作优先于工程规模。
    single = (r"(?:仅|只|单独).{0,8}(?:一张|单张|一个|logo|图标|标题|按钮)"
              r"|(?:一张|单张|一个).{0,4}(?:图|logo|按钮)|\bsingle (?:image|icon|file)\b")
    if re.search(single, text, re.I) and not re.search(r"批量|整套|全部|\bbatch\b", text, re.I):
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
    if stage in {"art", "code"} and _intent(prompt, brief, "reskin"):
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
        return "workflow", "美术流程用于任务拆分与资源回填；AI 图片须通过已配置的 generate_art_image 实际生产，并交接文件与哈希。"
    if path == H5_RESKIN:
        if framework in {"canvas-web", "native-web"}:
            return "workflow", "H5 换皮通过平台提问或自主决策记录确定方向，沿用已有设计与授权；知识库 HTML 仅供阅读，未接入的工作台回传、Python 脚本和设备工具不能视为可用。"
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


def _resource_paths(path: str, stage: str, *, restore: bool, optimize: bool) -> list[str]:
    """只提示当前任务的起读资料；正文仍由冻结读取工具按需提供。"""
    names = []
    if path == H5_RECOVERY:
        names = [{"prototype": "source-analysis.md", "art": "art-reskin.md",
                  "code": "motion-guide.md", "test": "testing.md"}[stage]]
    elif path == H5_RESKIN:
        names = {
            "prototype": ["intake-and-direction.md", "html-workbench.md"],
            "art": ["end-to-end-orchestration.md", "component-restoration.md"],
            "code": ["end-to-end-orchestration.md", "pipeline.md"],
            "test": ["pipeline.md", "runtime-diagnosis.md"],
        }[stage]
    elif path == HARVEST:
        if optimize:
            names.append("h5-package-runtime-optimization.md")
        if restore:
            names.append("hosted-game-lifecycle.md" if stage == "prototype" else "hosted-h5-restoration.md")
        if not names:
            names.append("harvest-pipeline-and-gates.md")
    return [path.removesuffix("SKILL.md") + "references/" + name for name in names]


def is_competitor_report(prompt: str, suggested_skills: list[str] | None = None) -> bool:
    """识别明确的竞品报告；项目原简报和默认引擎不能为本次独立需求增加制作工作。"""
    competitor = _intent_in_text(prompt, INTENTS["competitor"])
    if competitor is None:
        competitor = COMPETITOR in (suggested_skills or [])
    if not competitor or not REPORT_DELIVERY.search(prompt):
        return False
    # 明确要交付换皮、素材或工程的混合需求仍应保留该部分的制作技能。
    operations = [GAME_DELIVERY, *(INTENTS[name] for name in ("reskin", "asset_export", "image", "harvest", "restore"))]
    return not any(_intent_in_text(prompt, pattern, any_positive=True) for pattern in operations)


def plan_skill_selection(project: dict, stage: str, prompt: str, available_skills: list[dict], *,
                         mode: str = "auto", include_paths: list[str] | None = None,
                         exclude_paths: list[str] | None = None,
                         task_skill_paths: list[str] | None = None, execution_mode: str = "workflow") -> dict:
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
    if any(path not in available for path in task_skill_paths or []):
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
    # 自然语言入口按本次任务选型，旧项目简报里的其他范围不能被重新带入。
    brief = _brief_text(project.get("brief")) if task_skill_paths is None else ""
    web = framework in {"canvas-web", "native-web"}
    reskin = _intent(prompt, brief, "reskin")
    restore = web and _intent(prompt, brief, "restore")
    optimize = web and stage in {"prototype", "code", "test"} and _intent(prompt, brief, "optimize")
    candidates = list(STAGE_SKILLS[stage])
    if project.get("source_import"):
        candidates = [(ITERATION, "基于导入工程迭代，保留原结构和未要求修改的功能")]
        # 美术与换皮能力仍由下面的意图路由加入，不重复新建 Agent。
        restore = False
    if unity_export and _intent(prompt, brief, "asset_export"):
        candidates.append((unity_assets.SKILL, "按原包数据入口真实拆出美术文件，并报告具体的可复用项"))
    if framework == "cocos-web":
        candidates.append((COCOS, "当前技术配置为 Cocos Web，使用真实引擎、生命周期与交付规范"))
    if stage == "art" and _intent(prompt, brief, "image"):
        candidates.append((IMAGE, "美术阶段明确要求生成图片，先读取生图规范并核实当前工具能力"))
    if stage == "prototype" and _intent(prompt, brief, "competitor"):
        candidates.append((COMPETITOR, "原型阶段明确要求竞品研究，采用证据与设计取舍方法"))
    if stage == "prototype" and _intent(prompt, brief, "harvest"):
        candidates.append((HARVEST, "原型阶段明确提出托管小游戏采集需求，先说明输入与校验契约"))
    if restore or optimize:
        candidates.append((HARVEST, "已有 H5 还原或持续迭代按当前阶段承接；包体、加载和内存优化按各自证据验收"))
    if reskin:
        if web:
            candidates.append((H5_RESKIN, "当前为 H5 换皮任务，从方向与设计承接到资源生产、合入和运行验收"))
            if stage == "prototype":
                candidates.append((ART_STYLE, "换皮立项先明确目标市场、风格与功能色，已有设计直接沿用"))
        elif imported and stage in {"art", "code", "test"}:
            candidates.append((SKINNING, "依据引擎形态映射原素材、引用和待验证的视觉改动"))
        elif framework == "cocos-web" and stage != "prototype":
            candidates.append((SKINNING, "当前为 Cocos Web 换皮任务，采用通用资源映射和替换方法"))
    if _intent(prompt, brief, "creator") and _intent(prompt, brief, "standards"):
        candidates.append((CREATOR, "任务明确要求 Creator 工程规范审查，先确认工程身份与适用边界"))

    if imported and stage == "art":
        candidates.append((ART, "依据原工程的素材引用制作和核验本次美术交付"))
    # 合并换皮和玩法需求只作用于本次副本，正式编码阶段仍须尊重美术交接。
    if execution_mode == "standalone" and stage == "code" and _intent(prompt, "", "reskin"):
        context["include_art"] = True
        candidates.extend([(ART, "在同一副本制作和回填换皮素材"), (ART_STYLE, "保持风格及交互动效一致")])
        if _intent(prompt, "", "image"):
            candidates.append((IMAGE, "按本次换皮要求生成新素材"))
    if framework == "import-cocos" and profile.get("package_form") in {"editor-source", "source-and-export"}:
        candidates.append((CREATOR, "检查 Creator 源码中的 UUID、资源导入设置和动画引用"))
    # 自然语言分派给出的技能是建议，不能把 Web 导出包误送到 Canvas 或新建 Creator 工程流程。
    # 独立任务的自动分派可能读取整个技能目录，只有正式恢复管线具备本技能所需的同版交接和工具。
    incompatible = {H5_RECOVERY}
    if imported:
        incompatible.add(COCOS)
        if framework != "native-web":
            incompatible.add(H5_RESKIN)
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
                   and bool(recovery_input(project)))
    required = ITERATION
    if incremental:
        candidates = [(H5_RECOVERY, "依据同版交接和当前阶段，按需读取恢复、换皮与增量验证方法")]
        if H5_RECOVERY in available:
            required = H5_RECOVERY
        else:
            # 兼容尚未同步新版资料的知识库，避免旧技能误导模型执行普通导入包流程。
            candidates.append((ITERATION, "恢复技能暂未入库，按本阶段的恢复工程指令执行"))
    known = {path for path, _ in candidates}
    candidates.extend((path, "按本次自然语言需求和技能说明自动选中")
                      for path in dict.fromkeys(task_skill_paths or []) if path not in known and path not in incompatible)
    warnings, recommended = [], []
    for path, reason in candidates:
        if path not in available:
            warnings.append(f"自动候选未入库或已删除，已跳过：{path}")
            continue
        usage, _ = _usage(path, framework, local_h5=restore or optimize, unity_export=unity_export)
        recommended.append({"path": path, "name": available[path].get("name") or path,
                            "reason": f"{context['genre_label']} · {context['stage_label']}：{reason}",
                            "source": "auto", "usage": usage,
                            "resource_paths": _resource_paths(path, stage, restore=restore, optimize=optimize)})
    recommended_by_path = {item["path"]: item for item in recommended}
    selected = list(recommended_by_path) if mode == "auto" else []
    selected = [path for path in dict.fromkeys([*selected, *includes]) if path not in excludes]
    if project.get("source_import"):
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
                    "resource_paths": _resource_paths(path, stage, restore=restore, optimize=optimize)}
        items.append(item)
        if warning:
            warnings.append(f"{item['name']}：{warning}")
    return {"version": VERSION, "mode": mode, "context": context,
            "recommended_paths": list(recommended_by_path), "selected_paths": selected,
            "items": items, "recommended_items": list(recommended_by_path.values()),
            "warnings": list(dict.fromkeys(warnings))}
