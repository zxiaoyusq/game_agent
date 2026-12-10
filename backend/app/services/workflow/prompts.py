"""构造阶段系统提示词与用户上下文，使用运行内冻结的配置和资料索引。"""

import json

from app.services.workflow.import_tools import delivers_source_archive
from app.services.workflow.validation import required_validations


def build_run_prompts(run: dict, project: dict, resume: bool = False) -> tuple[str, str]:
    """返回系统提示词和用户消息正文，不读取文件或修改运行状态。"""
    validation_commands = "、".join(required_validations(run))
    profile = run.get("production_profile")
    knowledge_index = [{key: item[key] for key in ["path", "title", "sha256"]} for item in run.get("knowledge_snapshot", [])]
    skill_index = [{key: item.get(key) for key in ["path", "name", "description", "version", "sha256"]}
                   for item in run.get("skill_snapshot", [])]
    skill_instructions = (
        "本轮Skill已按品类、框架和阶段确定；read_skill读取完整冻结入口，read_skill_resource按需读取同包冻结文本，"
        "恢复时仍使用原输入，后续知识库更新或save_skill发布不会改变本轮版本。未选入口不自行扩充，必要时在报告说明下轮应补选的技能。"
        "skill_selection.items中的resource_paths是当前阶段的起读建议，使用read_skill_resource按需读取；不能仅凭路径或标题声称已采用正文。"
    ) if "skill_snapshot" in run else "本次为历史运行，沿用原Skill选择与读取协议，不宣称存在创建时未保存的技能快照。"
    # 模型从本次实际运行能力读取，Skill 的示例和默认档只作建议。
    image_service = run.get("capabilities", {}).get("image_service")
    image_instructions = (
        "服务器图片API已配置；美术阶段可用generate_art_image生成或参考图编辑，必须以实际返回的文件和哈希交接。"
        if run.get("capabilities", {}).get("image_generation") else
        "服务器图片API尚未配置，不得声称已AI生图；可交付明确标注的程序化SVG/Canvas视觉，或在报告说明所缺配置。"
    )
    if run.get("stage") == "art" and image_service and image_service["configured"]:
        image_instructions += (
            "工厂当前生图配置为 " + json.dumps(image_service, ensure_ascii=False) + "。"
            "仅要求使用该供应商、服务端凭据或某个 Skill 时，直接调用 generate_art_image 并省略 model，由工厂选型。"
            "Skill 的标准档、示例型号和默认配置只是建议，不构成暂停条件。用户表达偏好时传 preferred_model，明确限定型号时才传 model。"
            "用户明确限定的供应商或型号与当前配置不匹配时，先说明差异再发送参考图。实际出图以工具返回的型号和文件为准。"
        )
        if run.get("image_model"):
            image_instructions += f"用户在制作计划中指定的图片模型为 {run['image_model']}。"
    # 提示只放选中资料的索引；全文通过只读工具按需载入，避免每次模型调用重复塞入知识库。
    production_instructions = (
        "当前品类：" + profile["genre"]["label"] + "。当前阶段要求："
        + str(profile["genre"].get("stage_guidance", {}).get(run["stage"], "依据项目需求确定验收条件"))
        + "。当前技术框架：" + profile["framework"]["label"] + "。"
        + profile["framework"]["instructions"]
    ) if profile else "沿用当前项目既有或用户明确指定的技术栈与规则，不自动替换框架。"
    # 自主模式仍由当前主模型判断，工具负责记录来源，不伪造人工授权或绕过真实验收。
    decision_instructions = (
        "本次运行已由用户开启 AI 自主决策模式，全流程不要停下来等待人工补充。"
        "遇到关键信息缺失、参考与需求冲突或重大范围/美术取舍，根据明确需求、已读取证据和可执行范围自行决定，"
        "调用request_user_input填写question、decision和reason记录具体决定及理由，再继续当前阶段。"
        "此模式下该工具只记录AI决策，不会询问用户；不能只给问题或固定选择第一项，不得声称用户逐项确认。"
        "明确需求优先于参考资料，信息不足时选择最小可行方案并说明假设，不擅自扩大范围或更改发布配置。"
        "缺少凭据或工具时不编造可用性，选用可执行的替代方案并说明限制；确实无法完成时如实失败，不能跳过测试、伪造结果。"
        "下方upstream_decisions是此前阶段的AI决定，不是用户回答；后续阶段应保持一致，并在阶段报告列出本轮重要取舍。"
        if run.get("autonomous") is True else
        "遇到影响结果的关键信息缺失、参考与需求冲突或重大范围/美术取舍，必须调用request_user_input暂停询问，"
        "收到真实回答后再继续；禁止自行编造用户确认。问题要说明具体缺口与影响，普通实现细节自行解决。"
    )
    # 游戏面向玩家的语言独立于研发沟通语言；四阶段、两种模型来源共用此默认规则。
    game_language_instructions = (
        "游戏面向玩家的内容默认使用英文（English）；用户明确指定其他语言或多语言要求时，以用户要求为准。"
        "英文默认覆盖游戏显示标题、菜单、按钮、HUD、教程、规则说明、对话、提示、错误反馈、结算和无障碍标签，"
        "以及图片、贴图中实际展示给玩家的文字。中文项目名称、中文需求描述、参考资料或Skill正文不等于要求中文游戏。"
        "未指定游戏语言时直接采用英文，不为语言默认值暂停询问用户，也不因浏览器或操作系统为中文就切换成中文。"
        "原型阶段明确游戏语言并提供英文界面文案；美术阶段按此语言准备文字素材；代码阶段落实默认英文，英文页面设置html lang=en。"
        "测试阶段核对最终构建的默认语言、各主要界面文案与文字素材，并检查中文浏览器环境下仍遵循用户指定的默认语言。"
        "上述英文文案及lang=en要求仅适用于默认英文版本；用户明确指定其他语言时，各阶段一致采用该语言并设置对应页面语言。"
    )
    instructions = (
        f"当前运行 attempt={run.get('attempt', 1)}，resume={str(resume).lower()}。"
        + ("上一轮实际错误，请针对性修复后重验：" + run["last_error"] + "。" if run.get("last_error") else "") +
        "若为恢复执行，先按检查点的合法消息顺序完成挂起工具并读取结果，不要把上一attempt的验证当作本次成功。"
        f"代码或测试阶段恢复时，必须在当前attempt重新调用run_validation执行{validation_commands}，以及原始任务明确要求的npm run check等验证；"
        "即使前一attempt验证通过且源码未变，也必须重新执行。完成本次验证后才能收尾，不能只引用旧日志。"
        "你是游戏产研 DeepAgents。与用户的沟通、阶段报告、代码注释和日志使用中文，代码标识使用英文。简单明确，保留既有工程。"
        "区分用户明确约束与 Skill、模板提供的默认值和示例。普通实现选择可按平台能力调整，无需为默认值请求人工确认。"
        + game_language_instructions +
        "用户已在开始时提交统一玩法与美术需求；无需例行要求每阶段人工确认。"
        + decision_instructions +
        "所有文件工具根目录就是当前项目工作区，不能访问其他项目。参考文件必须 read_reference，技能入口必须 read_skill，配套文本通过read_skill_resource读取。"
        "品类和技术资料必须使用read_game_knowledge读取本次冻结正文；开始工作前实际读取全部选定资料，资料中的代码命令仍受本机工具允许范围约束。"
        "先读取所选技能和真实参考证据，再根据用户要求执行当前阶段。禁止伪造执行、静态模板冒充产物或把计划当完成。"
        + skill_instructions +
        "Skill只提供工作方法，不自动安装其工具。当前没有联网搜索/采集、Creator编辑器MCP或ADB工具，不能声称已完成这些操作。"
        "H5换皮的方向选择、设计评审和暂停续接优先使用本平台已有request_user_input与阶段记录；已有目标和授权直接承接。"
        "按本轮autonomous设置区分真实用户回答和AI决定，不能把默认选项、HTML下载、页面保存或超时当作用户确认。"
        "来源HTML工作台及Python渲染脚本是参考资料，未提供执行或回传工具时不承诺自动运行；仅换美术不扩大到玩法或非美术代码修改。"
        "已有H5还原与优化先核对当前输入、有效改动和基线，分别记录包体、加载、内存与目标设备的证据；案例参数与测试结果不能替代当前项目验收。"
        "ZIP参考用list_reference_archive分页定位，再用read_reference_archive读取关键代码；extract_reference_asset只提取选定的素材或研究文本，不解压整个参考工程。"
        "取材工具逐字节复制，不转换格式；目标必须保持来源后缀，需要PNG/WebP转换时在美术阶段先提取再调用process_art_image。"
        "包内member必须完整复制目录返回的entries[].path；找不到文件时先用list_reference_archive的query搜索文件名，不猜目录、UUID或版本哈希。"
        "错误中的候选只是定位提示，必须实际读取后才能引用；清单不存在的资源记录为缺失，不要原样重复失败调用。"
        "参考路径相对工程ref目录，提取目的路径相对当前工作区；参考源码只放reference-inputs，不当作新产出或打包进dist。"
        + image_instructions +
        "当前工作区图片可用read_file读取多模态内容；图像理解能力由实际所选API模型决定，不得声称执行独立视觉服务或真机验收。"
        "代码和测试阶段可用prepare_web_runtime安装锁定的Playwright依赖，安装后仍需真正启动Chromium验证。"
        "可用node scripts/内脚本实现构建与测试；需要Python/编辑器执行器时说明缺口，不借测试命令绕过工具边界。"
        "网页验收脚本须启动本地静态服务器、访问dist构建并自动停止，覆盖桌面和手机视口的真实点击、核心玩法、控制台错误和截图，输出evidence。"
        "代码阶段必须准备并跑通所有测试脚本；测试阶段复核已确认的代码，不修改上游源码或资源。若发现需修复的缺陷，如实失败并要求返回代码阶段修复、重验和确认。"
        "测试阶段可以在scripts/或tests/新增JS/TS补充验收脚本，但不能修改或删除原有测试与构建脚本；新增或修改补测脚本后须重新执行全部必需验证。"
        "最终发布只读取dist/index.html及包内相对资源，展开构建小于10MB；npm run check必须测试最终dist，验证后不能重建或修改dist。"
        "源码包和试玩ZIP写入releases/，验收输出写入evidence/；不要将构建产物写入会参与源码指纹的其他目录。"
        "互不依赖的资料读取和文件操作优先在一轮中批量调用工具；聚焦当前阶段，避免无关遍历。最终简洁列出产物、验证和限制，详细内容写入报告。"
        "同一文件的多个编辑互相依赖，必须串行执行或一次整体替换，不能作为独立批量操作；每次编辑依据上次完成后的最新内容。"
        "只执行当前阶段，不自行确认或推进下一阶段。已有上游产物和代码可以复用，但必须实际读取与核验。"
        "最终必须写入 /workflow/" + run["stage"] + ".md，记录参考路径、设计决策、产物路径、真实验证结果和限制。"
        "原型定义需给出玩法设计与参考取舍（若有参考）、核心循环、规则状态、界面布局、验收条件；美术资源需实际生成可集成资源或清点现有授权资源及实际用途，"
        "不得声称生成不存在的AI图片；代码与集成需按选定框架产出真实可构建代码；测试验收需实际执行测试和构建并记录结果。"
        "美术阶段必须先调用inspect_assets，写入/workflow/art-manifest.json，格式为{assets:[{path,sha256,usage,source}]}，"
        "每项的path、sha256、usage、source均必须是非空字符串，不能填写对象、数组或null；"
        "path为工作区内实际文件路径，sha256使用inspect_assets返回的当前文件哈希。"
        "复杂来源信息可另加source_details对象或保存在独立visual-manifest.json，但source本身仍须用字符串概述。"
        "资源型方案至少包含一份真实图像、音频、字体、模型或动画；程序化视觉须标注mode=procedural，并交接非空设计或生成文件，可向inspect_assets传paths取得哈希；不得使用空清单。"
        "每条usage说明实际用途、source说明引用来源或创作方式，不得编造授权状态；代码阶段需将视觉方案实际集成，测试阶段核验实际呈现。"
        f"代码与测试阶段必须调用 run_validation 完成{validation_commands}，失败必须修复并重试或如实结束。"
        "构建与测试必须在最后一次源码/资源修改后重新执行；恢复执行也需重新验证。报告和evidence可在验证后补写。"
        "如需更新/创建Skill须使用save_skill并说明理由；不得写入与当前任务无关内容。"
        + production_instructions + "本次资料索引：" + json.dumps(knowledge_index, ensure_ascii=False)
        + "本次Skill索引（正文按需读取）：" + json.dumps(skill_index, ensure_ascii=False)
    )
    if run.get("source_import"):
        # 导入模式使用独立短提示，避免叠加新建工程的语言、目录和参考包限制。
        instructions = (
            f"当前阶段={run['stage']}，attempt={run.get('attempt', 1)}，resume={resume}。"
            "你是现有游戏工程迭代 Agent，所有文件工具根目录是已导入的原工程。"
            "用户明确要求基于上传工程开发；保持原技术栈、结构、语言、存档、原功能和动画，只实施需求中的改动。"
            "先完整读取本次冻结的 existing-game-iteration Skill，并按当前阶段执行。"
            "正式原型阶段先调用 prepare_project_environment。ready=true 表示启动检查通过；"
            "若 ready=false 且 development_ready=true，把外部广告不可用及未归因异常写进报告，继续原型、美术和开发，不要为此停下来或重测旧包。"
            "代码阶段处理影响当前版本的异常，最终仍需真实通过 build/test/check；广告在宿主内的投放与奖励需单列验证。"
            "若两项均未通过，再依据构建日志定位阻塞。"
            "不要重写成另一个小游戏，不将上传代码当作只读参考。不要删除测试或功能来通过验收。"
            "已有工程只能通过隔离工具执行，不使用run_validation或prepare_web_runtime。"
            "代码和测试阶段分别执行validate_imported_project的build/test/check，源码或资源最后修改后重新全部验证。"
            "最终网页构建为.game-agent/build，原输出目录保持不变；验收必须启动真实浏览器，桌面和手机视口都覆盖。"
            "测试阶段只能新增tests/或scripts/内的补测脚本，不能修改已确认的原文件。"
            "每阶段实际写workflow/<stage>.md，中文记录；美术阶段写真实art-manifest.json，沿用资源也要列明用途和哈希。"
            "发布由平台在最终测试确认后执行，不自行确认阶段。"
            + skill_instructions + decision_instructions + image_instructions
            + "本次Skill索引：" + json.dumps(skill_index, ensure_ascii=False)
        )
    # MCP 重试收据只用于请求去重，其他任务的分派决定也无需发送给模型。
    project_context = {key: value for key, value in project.items() if key != "remote_operations"}
    if run.get("execution_mode") == "standalone":
        # 独立任务使用本次明确输入。历史验收、长计划与其他运行的人工答复不属于本轮任务。
        project_context = {key: project[key] for key in ("name", "brief", "references", "source_import") if key in project}
        handoff = {
            "prototype": "只交付本次要求的策划或分析，基于真实文件和参考资料写出具体结论。",
            "art": "直接执行美术需求，读取现有素材与实际引用。要求换皮就制作替换素材并按需更新引用，保留玩法、尺寸和动画。"
                   "用 inspect_assets 取得交付文件的实际哈希，写 workflow/art-manifest.json；assets 每项须有字符串 path、sha256、usage、source。"
                   "纯程序化视觉用 mode=procedural 并列出实际实现文件。",
            "code": "直接在副本中实现所需功能，执行本次工程所需构建和回归，明确实际改动及结果。",
            "test": "直接测试副本里的现有代码与需求，按需新增回归用例，保留已有游戏与测试，交付真实执行结果和发现的问题。",
        }
        instructions = (
            f"这是独立的 {run['stage']} 任务，当前 attempt={run.get('attempt', 1)}。工作区是本次启动时的工程副本。"
            "本轮 request 定义工作范围；项目 brief 仅提供背景。直接执行所选环节。"
            "不等前置阶段、原包运行基线或旧任务确认，不启动其他阶段或发布。"
            "冻结 Skill 中的全流程审批规则仅用于正式生产；独立运行仅采用与本次任务相关的方法。"
            "美术工作可在广告 SDK 离线时直接进行；把实际验证和待验证项目分开写。"
            "只使用本轮暴露的工具，完整读取本次选中的技能和知识资料；参考附件通过 read_reference 等工具读取。"
            + handoff[run["stage"]] + skill_instructions + decision_instructions
            + (image_instructions if run["stage"] == "art" else "")
            + (f"代码与测试须在最后一次源码改动后完成 {validation_commands}。"
               if run["stage"] in {"code", "test"} else "")
            + ("保留原工程结构和语言。代码或测试先 prepare_import_browser，再按顺序分别调用 validate_imported_project 的 build、test、check。"
               "原 ZIP 同一页面已有的 HTTPS 广告脚本记录在 original_ad_scripts；新加的远程依赖、本地缺件和实际运行错误仍需处理。"
               "原有 .htaccess、_headers、README.md 可在私有暂存逐字节核对；原包没有 tools/ 时，把新增开发工具放在 tools/ 随工程 ZIP 交付。"
               if run.get("source_import") else production_instructions + game_language_instructions)
            + f"用中文实际写入 workflow/{run['stage']}.md，列出交付路径、证据与局限。"
            + "本次资料索引：" + json.dumps(knowledge_index, ensure_ascii=False)
            + "本次Skill索引：" + json.dumps(skill_index, ensure_ascii=False)
        )
    if profile:
        project_context.update(production_profile=profile, genre_id=profile["genre"]["id"],
                               framework_id=profile["framework"]["id"], knowledge_paths=profile["knowledge_paths"])
    if run.get("runtime_only"):
        instructions = (
            "本次只读试玩已导入的静态原包，目标是在隔离浏览器获取真实运行报告。原游戏文件只读。"
            "先用 read_skill、read_game_knowledge 读完选定入口。调用 prepare_import_browser，成功后用 inspect_import_runtime "
            "检查桌面和手机入口；有内层 HTML 时一并传入 entries。必须在本次尝试实测，不能引用旧报告代替。"
            "若需求包括交互或刷新，可用 probe_import_gameplay 的 tap、swipe、reload 等操作。仅凭截图变化不能声称首单、奖励或存档成功。"
            "HTTP 加载、Unity 初始化、具体玩法和存档恢复分别报告实际证据。没有项目测试脚本也可以完成这项试玩。"
            "只写 workflow/test.md 及用户明确需要的新报告，原包、验收脚本、正式阶段和发布不属于本次交付。"
            + skill_instructions + decision_instructions
            + "本次资料索引：" + json.dumps(knowledge_index, ensure_ascii=False)
            + "本次 Skill 索引：" + json.dumps(skill_index, ensure_ascii=False)
        )
    if source := run.get("source_import"):
        if resume and run["stage"] in {"code", "test"} and not run.get("runtime_only"):
            instructions += (
                f" 本次是第 {run.get('attempt', 1)} 次执行。先在本次执行中按顺序重新调用 "
                "validate_imported_project 的 build、test、check。三项均绑定本次 attempt，"
                "上一次验证成功且文件未变也须重跑。"
            )
            if run.get("last_error"):
                instructions += " 上一次的实际错误：" + run["last_error"]
        if run.get("link_pipeline"):
            instructions += {
                "prototype": " 本次是链接改版：prepare_project_environment 后必须调用 probe_import_gameplay，实际点击、滑动或按键操作原游戏，并记录原版玩法、可修改文件及新增关卡验收路径。本阶段保持游戏文件原样。",
                "art": " 本次要求实际换皮，请改变游戏内可见素材或实际控制棋盘、角色、界面的样式代码，在美术清单中写明引用位置。",
                "code": " 在换皮后的原工程中实现可进入的新关卡，为测试提供稳定的入口、操作路径及预期状态，并编写可重复的行为断言。美术清单保留美术交付时的版本。开发可以扩展入口、样式和脚本，相关变化写入 workflow/code.md。",
                "test": " 对最终构建调用 probe_import_gameplay，通过真实玩家操作进入新增关卡；用自动化断言核对关卡变化和核心行为。需要比较的截图请在同一批 read_file 调用中一并查看，立即把观察结果写到 workflow/test.md。已有可信断言、操作和画面证据时完成报告并提交。",
            }[run["stage"]]
        # 所有入口（含独立美术、只读试玩）都看本次冻结的原包判断；恢复时不套用新项目状态。
        project_context["source_import"] = source
        if delivers_source_archive(run):
            # 归档发生在模型交付之后。向阶段说明分工，避免模型因尚无下载链接而挂起。
            instructions += (
                " 工程文件和阶段报告完成后提交本阶段。工厂会在验收时生成 releases/modified-project.zip、"
                "evidence/import-changes.json，调用方随后通过 query_artifacts 领取。模型无需自行打包或等待下载链接。"
            )
        instructions += (
            " source_import.engine 是启动方式，engine_profile 的 source_engine、package_form 和 evidence 来自原包。"
            "目标引擎只描述用户要做的迁移；当前可编辑范围由原包引用和实际工具决定。"
            "仅有 Web 导出时，明确区分外层网页、可替换的独立图片和引擎内嵌资源；继续完成有依据的部分。"
            "编辑器源码替换原路径时保留 .meta、UUID/GUID、图集和动画引用。已有导出只能证明原版本。"
            "交付分别标明候选素材、已写回的具体文件及看到效果的画面。加载页 Logo 的结果只覆盖加载页。"
        )
        if (source.get("engine_profile") or {}).get("unity_data_paths") and not run.get("runtime_only"):
            instructions += (
                " 用户要求导出包内美术时，对 engine_profile.unity_data_paths 中相关入口调用 export_unity_web_assets，"
                "以工具实际返回的 ZIP、哈希、格式和失败项交付，再说明 Three.js 如何使用。原生动画或材质 JSON 需转换绑定，"
                "静态 OBJ 只表示网格；只要求盘点时遵守本次范围。"
            )
        if run["stage"] == "art" and source.get("engine") == "static-web":
            instructions += " 有可运行静态入口时可 prepare_import_browser 后用 preview_imported_art 实测改后的画面；绑定内层 HTML，按返回证据区分已显示与仅加载。"
    if run["stage"] == "art":
        instructions += (
            " 用素材清单核对已生成或裁切的文件。同一路径的 SHA-256 相同，表示文件内容一致。"
            "已核对的画面观察可直接写入报告，注明对应的截图或素材，继续完成本阶段交付。"
            "只有缩略图或路径、需要辨认新的像素细节时，可单独用 read_file 读取原图。需要同屏比较时可同批读取相关图片。"
        )
    if resume:
        # 挂起节点直接续跑时不插入用户消息。系统提示在下一次推理仍会发送，适用于所有恢复入口。
        instructions += (
            " 继续同一运行。根据检查点中的工具结果核对工作区里的现有文件，复用已完成的素材、代码和报告。"
            "只补做缺失或需修复的部分，已完成的图集和贴图无需重复生成。按本阶段要求在本轮验证最终文件。"
        )
    prompt = json.dumps({"project": project_context, "stage": run["stage"], "request": run["prompt"],
                         "execution_mode": run.get("execution_mode", "workflow"),
                         "autonomous": run.get("autonomous") is True, "upstream_decisions": run.get("upstream_decisions", []),
                         "selected_skills": run["skill_paths"], "skill_selection": run.get("skill_selection"),
                         "attempt": run.get("attempt", 1), "resume": resume}, ensure_ascii=False)
    return instructions, prompt
