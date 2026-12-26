"""任务权限、必读规范与可选技能推荐分开决定，运行时不重复解析自然语言。"""

from app.services.workflow import skill_catalog, unity_assets
from app.services.workflow.stages import STAGE_NAMES as STAGES

VERSION = "2.0.0"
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


def _as_dict(value) -> dict:
    return value if isinstance(value, dict) else {}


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
        return "reference", "当前工具集没有联网检索工具；竞品 Skill 仅用于已提供本地证据的分析，不宣称完成最新在线调研。"
    if path == HARVEST:
        if local_h5:
            return "workflow", "先核验已有 H5 输入与基线，按当前阶段完成还原或优化；包体、加载和内存分别取证，不重复采集。浏览器结果不代表真实宿主、广告或低内存设备验收。"
        return "reference", "当前工具集没有托管小游戏下载、联网采集或 ADB 工具；采集 Skill 仅用于制定输入与校验要求，不会执行采集。"
    if path == "gpt52-vision-router/SKILL.md":
        return "reference", "此 Skill 面向特定 GPT-5.2 外部视觉配置；当前运行不会切换模型或启用独立视觉服务。"
    if path in {"spine-animation-pipeline/SKILL.md", "spine-imagegen-animation/SKILL.md",
                REVERSE + "dragonbones-spine-convert/SKILL.md"}:
        return "reference", "当前工具集未接 Spine 编辑器或转换器；普通图片生成不代表已经完成动画制作与导出。"
    if path == unity_assets.SKILL and unity_export:
        return "workflow", "export_unity_web_assets 可实际导出 PNG、静态 OBJ 和原生描述。骨骼绑定与动画的 Three.js 播放需要单独适配。"
    if path == "apk-engineering-analysis/SKILL.md" or path in {
            REVERSE + "unity-extract/SKILL.md", REVERSE + "3d-asset-extraction/SKILL.md",
            REVERSE + "cocos-reverse-engineering/SKILL.md"}:
        return "reference", "当前工具集未接安装包解包、反编译或资源提取工具；只能分析已提供的可读证据，不能声称已执行拆包。"
    if path in {REVERSE + name + "/SKILL.md" for name in (
            "cocos-mcp-channel", "cocos-creator-repair", "prefab-bake", "ui-feature-pipeline", "cocos-qa")}:
        return "reference", "当前工具集未接 Creator 编辑器、Prefab 烘焙或设备通道；仅借鉴适用方法，独立 Web 验证不代表编辑器或真机通过。"
    if path == REVERSE + "vision-device-testing/SKILL.md":
        return "reference", "当前工具集没有真机、ADB 或独立 OCR 工具；浏览器可产出截图，但设备验收须由实际目标环境提供证据。"
    if path == REVERSE + "godot-migration-port/SKILL.md":
        return "reference", "当前可执行框架未包含 Godot；迁移文档只作方案参考，不能沿用 Web 命令宣称 Godot 已验收。"
    if path == SKINNING:
        return "reference", "仅借鉴资源映射、替换与回归方法；图集、Spine、Godot 或外部脚本按实际工具确认，不将来源工具当成本工程能力。"
    return "reference", "该专项 Skill 可按需阅读；工具、平台和命令仍以当前工作流为准，不会自动执行包内脚本或启用外部服务。"


def analysis_reason(run: dict, prompt: str, project: dict) -> str | None:
    """分析需求由同一轮结构化判断提供，批量工具不再对原话做第二次关键词筛选。"""
    if run.get("runtime_only"):
        return None
    route = run.get("task_route") or {}
    if route.get("analysis"):
        return route["analysis"]
    if run.get("source_import"):
        if run["stage"] == "prototype" and run.get("baseline_mode") != "reuse":
            return "baseline"
        if run["stage"] == "test":
            return "report"
    if run.get("include_art") and run["stage"] == "code":
        return "reskin"
    if run["stage"] == "prototype" and any(path.lower().endswith(".zip") for path in run.get("references", [])):
        return "archive"
    return None


def plan_skill_selection(project: dict, stage: str, prompt: str, available_skills: list[dict], *,
                         mode: str = "auto", include_paths: list[str] | None = None,
                         exclude_paths: list[str] | None = None, task_route: dict | None = None,
                         execution_mode: str = "standalone") -> dict:
    """只将必要规范和明确指定的入口交给验收，推荐项可替换或跳过。"""
    if stage not in STAGES:
        raise ValueError("未知研发阶段")
    if mode not in {"auto", "manual"}:
        raise ValueError("Skill 选择模式必须为 auto 或 manual")
    route = task_route or {}
    available = {item["path"]: item for item in available_skills
                 if item["path"] not in {FACTORY_MCP, "game-factory-mcp/SKILL.md"}}
    explicit = list(dict.fromkeys([*(include_paths or []), *route.get("required_skills", [])]))
    required = list(explicit)
    excluded = set(exclude_paths or [])
    if any(path not in available for path in [*required, *excluded]):
        raise ValueError("人工选择或排除的 Skill 不存在于当前知识库")
    if any(path in excluded for path in required):
        raise ValueError("同一个 Skill 不能同时明确选用和排除")
    context = _context(project, stage)
    framework = context["framework_id"]
    imported = project.get("source_import") or {}
    profile = imported.get("engine_profile") or {}
    unity_export = bool(unity_assets.sources(profile)) and unity_assets.available()
    if imported:
        source_engine = profile.get("source_engine", "unknown")
        framework = "native-web" if source_engine == "native-web" else "import-" + source_engine
        context.update(source_engine=source_engine, package_form=profile.get("package_form", "unidentified"),
                       launch_method=imported.get("engine"), target_engine=imported.get("target_engine"))
        # 仅恢复交接使用专用规范，其他原工程统一按同一份迭代规则处理。
        recovery = (imported.get("origin") or {}).get("recovery")
        entry = H5_RECOVERY if recovery and H5_RECOVERY in available else ITERATION
        if entry not in available:
            raise ValueError("已有工程迭代 Skill 尚未导入，请刷新服务端技能库")
        if entry in excluded:
            raise ValueError("已有工程的迭代规范不能排除")
        if entry not in required:
            required.insert(0, entry)
    if route.get("image_generation") is False:
        context["image_generation"] = False
    if stage == "code" and route.get("art_request"):
        context["include_art"] = True
    if stage == "prototype" and not imported and "analysis" in route.get("categories", []):
        context["task_scope"] = "report"
        framework_docs = _as_dict(_as_dict(project.get("production_profile")).get("framework")).get("knowledge_paths", [])
        context["knowledge_paths"] = [path for path in context["knowledge_paths"] if path not in framework_docs]

    engines = skill_catalog.project_engines(project)
    groups = route.get("categories", [])
    candidates = [item for path, item in available.items() if path not in excluded and path not in required]
    suggestions = []
    if mode == "auto":
        # 工程识别和导入可能发生在分类之后。用最终引擎重排，无需再调一次模型。
        ranked = skill_catalog.ranked(candidates, categories=groups, engines=engines, query=prompt, recommend=True)
        suggestions = [item["path"] for item in ranked]
    recommended = [path for path in dict.fromkeys(suggestions) if mode == "auto" and path in available
                   and path not in excluded and path not in required][:skill_catalog.MAX_RECOMMENDATIONS]

    warnings = []
    if imported and recovery and H5_RECOVERY not in available:
        warnings.append(f"{H5_RECOVERY} 未安装，使用已有工程迭代规范")

    def describe(path: str, source: str) -> dict:
        metadata = available[path]
        usage, warning = _usage(path, framework, local_h5=framework == "native-web", unity_export=unity_export)
        if warning and source != "auto":
            warnings.append(f"{metadata.get('name') or path}：{warning}")
        chapters = []
        if path == H5_RECOVERY:
            start = {"prototype": "source-analysis.md", "art": "art-reskin.md",
                     "code": "motion-guide.md", "test": "testing.md"}[stage]
            chapters.append("h5-recovery/references/" + start)
        return {
            "resource_paths": chapters, **skill_catalog.card(metadata), "source": source, "usage": usage,
            "reason": {"required": "工程迭代规范", "manual": "用户明确指定", "auto": "按任务分类和实际工程推荐"}[source],
        }

    items = [describe(path, "manual" if path in explicit else "required") for path in required]
    return {
        "version": VERSION, "mode": mode, "context": context, "engines": engines,
        "selected_paths": required, "excluded_paths": sorted(excluded), "items": items,
        "recommended_paths": recommended, "recommended_items": [describe(path, "auto") for path in recommended],
        "warnings": warnings,
    }
