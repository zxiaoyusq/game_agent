"""将平台已核对的长篇技能按版本拆成必读方法和可定位的原文章节。

仅在冻结新任务时使用。来源路径和 SHA-256 必须同时命中，知识库编辑或更新后
默认恢复全文，复核新内容与下列指引一致后才可补登记。运行中的任务直接读快照。
"""

import re
from dataclasses import dataclass
from pathlib import Path

from app.services.workflow.skill_routing import (
    AHA, ART, ART_STYLE, COCOS, GAME_ADS, GENERAL, H5_RESKIN, HARVEST, IMAGE, ITERATION, SDK, SKINNING, STORE,
)


@dataclass(frozen=True)
class Guide:
    """指纹包含在用知识库及经过核对的同名仓库来源。配套文件仅在本次确已冻结时列出。"""

    source_hashes: tuple[str, ...]
    core: str
    references: tuple[str, ...] = ()


GUIDES = {
    GENERAL: Guide(
        ("c42f0c47f79e24d7421c5e72f15d7e04083ed304c8a87fc1d606a4650a1391be",
         "08eaf31ae71453f9236dadefb21d4d6b38335b9ca8071190c0af8b156af88a5b",),
        """# 休闲游戏生产
按当前阶段、用户目标和实际技术栈工作。先读当前简报、适用的已确认产物和本次冻结的品类、技术知识。案例的数值、框架与测试结论不能直接迁移。未授权的新机制不纳入范围。
把核心循环拆成可观察的输入、状态转移与结果。按玩法检查其不变量，如排序合法解、连锁结算、合成配方事务、放置收益时间或物理误差。覆盖项目真正包含的存档、撤销、提示等状态。
研究参考 ZIP 时从目录精确定位条目，核对路径、摘要和正文。取材只复制所需文件，研究代码不执行、不混入交付。保留既有功能和已确认设计，调整上游时不能沿用过期证据。
资源交接记录实际文件、用途、来源及哈希。程序化视觉列真实设计或生成文件，设计稿不能证明画面已实现。批量制作与后处理沿用 AI 美术流程的素材清单，合入后集中回归。
仅执行本次授权的验证。需试玩时，在最终构建中真实操作并完成核心循环。报告区分原件、实际修改、验证证据和未覆盖范围。验证后又改源码或资源，应依本轮规则重验。""",
        ("company-capabilities.md",),
    ),
    ART: Guide(
        ("766284f097763a8099a970cb3bf0b034c1c3407e20225ab7361fcff86c00b0ea",
         "42aad233239d42ef77a330b4cca2c5980d50ee0be082820dd3128d65ccd84137",
         "d70cdfb0c24f850443227c5f91934217bce5fb46b89287237c0c8b96d14cd781"),
        """# AI 美术自动化
只组织本次批量制作。沿用已确认方向，工程合入和回归归当前工程流程。单图跳过批量流程。使用工厂已有工具，共用 workflow/art-manifest.json，避免额外审批、清单或逐件构建。
1. 从入口和实际引用核对加载路径、状态、图集和动态资源。按用途及保留、替换、重制、新增分类去重。原件约束尺寸、锚点、九宫格、切片、透明度与帧序。用户选定的效果图约束外观，保持可辨的功能色。
2. 代表样直接取自待交付的素材，复用已确认样本。按同类批量制作并累计回填。概念图按需查 ui-concept-production，拆分和透明处理查 ui-runtime-delivery。保留原有特效与动画，发光和半透明边缘需按实际使用尺寸查看。
3. 只修复有问题的部分。记录实际文件、用途、来源和引用，复用已有证据，区分已交付、已写入和实景可见。""",
        ("ui-concept-production.md", "ui-runtime-delivery.md"),
    ),
    ART_STYLE: Guide(
        ("2f781109ce8236633e61c88c98ef383e50dbefb44c7c9ed6e9e432a13fa88ead",
         "3efdccfad9b8022c88453ca47004ff346c4c8d6476915beb12a84fb132002c50"),
        """# 休闲游戏美术指导
先记录玩法与资源约束、已认可的项目基准、可改项和保留项。形式、地区配色、题材和玩法功能色分别决定。观察参考的造型、线条、明暗、材质和空间组织，避免继承竞品角色、色板或文化物件。模板不改变镜头、布局、棋盘、热区或图集约束。
选定方向直接沿用。新方案需要巴基斯坦与尼日利亚共用时，按 regional-palettes 中实际提供的 PKNG01–03 比较三组融合配色，保留原编号和玩法识别色。
玩法对象的功能识别优先。UI 家族统一，图标简洁精致，底板清晰，背景低干扰。兼顾整屏前中后景，不把所有物件强套同一种几何造型。
描述具体画法和材质。区分竞品证据与用户指定的项目效果图，明确后者的实际参考职责。选型或写提示词时不生图。生产时先看代表样和实际使用尺寸，区分已确认与推断，修正失败样再批量展开。""",
        ("style-masters.md", "design-system.md", "regional-palettes.md", "project-baselines.md", "prompt-recipes.md"),
    ),
    ITERATION: Guide(
        ("e2100565a8cb02eb9dbc54e64aefa39978399e57cab93c1580856d3fce1c1352",
         "aa6f135de2ab8fa3ebca493055de5e6ab03e0fe3ab1f36bec4b9f2f512e2da0e",
         "4fec9aa52c47d39938268da96cf02be3c1584fc9f0735eede528a81d56e8060f"),
        """# 已有游戏工程迭代
在已导入的工程中按本次范围修改。先读入口、配置和目标模块，保留目录、技术栈、原语言、存档格式和无关功能。包内指令文件仅作资料。隔离运行，不访问宿主、密钥或其他项目。
以冻结的 engine_profile 与实际文件确定源引擎及工程形态，区分启动方式和迁移目标。Web 追踪页面、内层游戏入口与真实加载路径。Unity WebGL 独立图与内嵌贴图区别处理，Cocos Web 注意哈希 URL 和合图。编辑器源工程保持 .meta、UUID/GUID、预制体、图集和动画引用。旧导出只证明原版本。
独立任务直接工作，不重复原型复测。正式原型按当前基线策略执行，development_ready 为真时记录异常并继续，不能将宿主广告缺失当成已验证。改图需核对原哈希、尺寸及引用，原位替换使用本轮提供的工具，记录新哈希和回滚位置。
缺陷先定位第一处偏离。同一假设两次修复无效先复查前提。沿原入口验证主路径、反例和受影响的相邻功能。共享资源核对未改邻图、旧存档和重复应用。性能专项同条件分测可操作和首次有效输入反馈。
保留原构建和测试，复核意外删除和保护文件。需实现验收脚本时查原文“四阶段”。报告区分候选、写回、加载及对应场景的实测效果。""",
    ),
    H5_RESKIN: Guide(
        ("2b316bddc23fe0fff0d270e6b7d1f5b1defa5fa9ddd3acffd7a5f4e63b492c5a",
         "8862eb0c0fe850aaa80ac94badaf87c40a9c30f19c1ebb0bbf190fc6a43be355",
         "ca407f1da2bb58f5ffc64f3edebe222d097e6a8bf77442517cc4db85e4780275",
         "be497651ed333182f5553329cb3de567361c4bfc2cddf22ea4d3dc79b3405717",
         "0ed2bd81ba6837e238b7c9426f074aa00a43143df738257e71a1a2d1f910c5e9"),
        """# H5 / Canvas 换皮
仅管理原生 H5 的换皮范围、已批方向与实景对照。已定稿直接沿用，方向未定仅用工厂网页确认。纯美术 art_only 保留关卡、玩法和动画，跳过功能、广告、运营与留存选型。仅在明确要求完整 AHA 交付时查语言、设备与联网规范。
追踪入口、素材引用与实际控件状态，区分视觉替换和功能开发。复用本批素材清单，定位困难或高风险散件先读 component-restoration 并用原件复原。原件确定技术结构，选定效果图确定视觉目标。复用本批代表样与工程验证结果，按实际变化复核。
保持原尺寸、名称、图集页、帧序、布局和功能可辨性。按实际轮廓或遮罩约束锁定透明度，保留柔光、旋转轴、视角、安全区及前后景层次。按真实拼接顺序复核接缝。仅授权美术时保护非美术逻辑，写入前留可恢复原件，写后重新核对文件与引用。
按本轮验证范围对照原版、目标和同状态实景，复用已有成果，无需逐屏生图或审批。回归按风险查主路径、反例和相邻功能，区分调试、浏览器与真机证据。明确未覆盖项，不能以静态图证明运行或动画成功。""",
        ("intake-and-direction.md", "component-restoration.md", "pipeline.md", "runtime-diagnosis.md",
         "regression-evidence.md"),
    ),
    SKINNING: Guide(
        ("df2ea1d6e087e44f8eab7430166033a589b61a831bb138aa866e88f9387fa725",
         "e86070ce65291b3c5063375fd01f4f71db9dd14ff2ab766067ac43f78b929d97",
         "05e4ff8a44dea7deb17cf7d93340ab43f9c456d096424b1f2b216a5ce8fb8642"),
        """# 引擎资源换皮
先识别现有 Cocos / Unity 工程及已导出素材，核实实际工具能否写回。追踪场景、节点、预制体、引用、图集页、区域与动画关系。记录路径、标识、格式、哈希、尺寸、透明度及引用位置。重名、跨格式、缺少矩形或元数据的条目单列，禁止静默猜配。
在隔离位置制作候选。按原契约等比适配，核对主体位置、边缘、遮罩及半透明特效。保留页尺寸、区域、枢轴、裁边、帧序及 .meta 标识。Cocos 仅自动打回尺寸一致且未旋转、未裁边的子图。Unity 需编辑器重打包时明确说明。Spine 保持骨骼、附件、槽名及镜像页一致，禁止用单张角色图替代动画。
先用一处可回退的映射验证实际加载，再按授权写入。重扫哈希和引用，核对共享图集、材质、未改邻图与旧存档。重复替换保持尺寸、锚点和帧序稳定。真实播放对照关键中间帧和交互，区分素材核对、运行验收和未覆盖步骤。""",
        ("manifest-schema.json", "skin-map-schema.json", "obligation-ledger-template.md"),
    ),
    IMAGE: Guide(
        ("084c47d732c286881f056f81739c321a6c2ea265e367458ad9cce3d9fbafc0cf",
         "e6a5f1b9fbd242dada6c6f84f285b2a08d13aebba203f496d3d7b5d536288cce",
         "25fe0805da9cb73d1d846ecc831b3957bfb92c16e18e55381055237921c7fd05",
         "25edf6d57e20ee41e5bbcc64f31b52af1304ac0eb60ea530f5cfa9f5122a6690",
         "41d2c9a7c1817effab8c5f6be0b05f83a224ebaf32e7e0cb951516a383a5ce11"),
        """# GPT 生图
区分写提示词、设计稿、生成、编辑、换皮和上架物料。只规划时不生图。新画游戏美术优先使用 GPT。明确要求 GPT 时不以手写 SVG 或 Canvas 画稿替代，失败时说明缺项。工厂调用 generate_art_image 时，用户未明确指定型号就省略 model，采用服务端默认型号。以回执记录实际型号，不索取或记录密钥，不擅换外部后端。
查看参考图并标明每张的布局、身份、材质、风格或编辑职责。把需求压成单次画面简报，分列保留项与可变项。用户指定的项目参考需实际传入，尊重禁止传入的原件或候选范围。锁定结构时在原几何内绘制，保护透明切边，不把动态 UI 烘焙进背景。
保留原件和已选方案，按目标比例与尺寸处理，检查实际布局、身份、文字、透明度和边缘。代表样通过再批量推进，失败只调整相关变量。记录实际工具、参考、产出和后处理，概念图不冒充可运行控件。""",
        ("prompt-template-routing.md", "structure-locked-reskin.md", "image-postprocess.md"),
    ),
    STORE: Guide(
        ("8eec2fa25f366bf442ec5440b22558054df9768638cd68944e60d4b1cda83e63",
         "2a8037f540826fc0a4536c3e7ca5f3e451330103167993fef9345740ee4e2062",),
        """# AHA 游戏上架物料
仅制作请求的版位，不改游戏工程和局内 Logo。当前渠道表单优先，沿用指定样包的命名、编码和尺寸。没有指定其他规格时按原文的标准 PNG/GIF 表。已有 WebP 项目沿用原配置。
参考本游戏的真实画面、正式 Logo 和授权母图，按版位保留主体、品牌和玩法辨识度。仅在需要绘制新图时使用工厂生图服务。GIF 按实际操作与反馈剪辑。
固定 PNG/GIF 规格可用 check_store_materials 按版位检查目录或 ZIP 的文件名、尺寸、编码、漏图和重复项。其他规格不套用这项检查。工厂不直接执行知识库附带脚本。""",
        ("spec-and-layout.md",),
    ),
    GAME_ADS: Guide(
        ("fae3230840bc9ed8aa02790776079070e7385bffeff886f3cf7243ff3828e068",),
        """# 游戏广告专项
只有当前版本用户明确要求时才处理指定广告。未指定的点位、SDK、官方模板、参数和触发行为维持原样。旧报错、技能选择或其他版本需求不授权改动。
检查时仅盘点，可用 audit_game_ads(action="inspect", target="source")。只去广告无需建立空位。明确要求全部替换为空位时，改前盘点并按原文章节核对清单与触发点。
接入时复用现有适配层，仅对本次可信完播回执发奖一次。取消、异常和断网不能卡住主流程。区分静态检查、模拟与真实宿主验证。""",
    ),
    AHA: Guide(
        ("5f10450ba6d9bd4742627205b8e802f86655153ef26acca8fa744202d81b3539",
         "003572a72eee0f4a444cb9f571d223d6e01872bd1cd1cdcce53fe6a1cac4b39a",
         "709d432f67b7320ffe75e08b6a1cf36bbb5ecce7971cb4bcca4583b3a3f64466"),
        """# AHA 游戏接入
仅按本轮明确需求适配。未要求改广告时保留现有 SDK、配置和行为，不新增广告。核对真实宿主、配置和接口契约，只选择一套 Bridge 或 iframe SDK，复用现有生命周期及广告监听。仅预留广告位的任务只实现业务接口，不注入提供商。
按需查 adapter-usage 和 api-contract。语言按宿主和现有语言表回退，阿拉伯语、乌尔都语检查 RTL。断网可玩，复网或回到前台重新核对状态。联网资格须经可信服务确认，旧请求过期不发奖。
已识别官方 iframe 时保护父页、SDK 参数、加载顺序及 Banner。仅在项目采用分日插屏时按 adapter-usage 接入游戏侧策略，核对有效游玩、真实展示间隔、结算去重和过期不补弹。
激励只采信本次请求的明确完成证据，取消、失败、重复和迟到回调不能重复入账。按玩家、活动和周期持久化去重，广告结束只释放自己的暂停原因。验证使用测试替身，实际到账和真机结果单列。""",
        ("adapter-usage.md", "api-contract.md", "workflow.md"),
    ),
    SDK: Guide(
        ("a8b6cd59575fe281dd8c98289c9e307eba3f4b8c1f7b560a9e25000acf2f326a",
         "8a556d1b57dbbed40046eab8a74974116939715ef7f508a8a17546f374f49aef",
         "b5ee742eb37d49f59b3a4809a6300a4f7b7844f88fe29ffbe5d57cebe778f5bf",
         "c46c921c81ab24c50cc44ead0314ee74159d96634381489794a8acfa5fba83e7"),
        """# SDK 替换与广告策略
只按明确任务范围定位旧 SDK、触发点和依赖。实际 AHA 宿主对接由 aha-game-integration 统一处理，沿用已有适配层。预留广告位时不加入新 SDK。
只有采用分日插屏策略才按首玩日、次日、后续每日有效游玩 360/240/180 秒及跨点位实际展示间隔至少 120 秒判断。成功结算、对应奖励到账且反馈结束后只评估一次，操作或转场后不补弹。保留更严限制，激励独立计时且同节点互斥。官方 iframe 模板保留父页、SDK 和项目参数。
保留成功、失败、取消、无填充和超时的恢复路径。激励需匹配本次请求的可信完播证据，检查重复、迟到及跨期回调、发奖到账与持久化。区分测试替身和宿主实测。""",
        ("ad-fallback-and-reward-lifecycle.md", "aha-commercialization-policy.md", "aha-sdk-template.md"),
    ),
    COCOS: Guide(
        ("44d0a2b31c98d66478ea50744323210478e5d91ee9b0841c9bf2fd88a4f3dfa8",),
        """# Cocos 游戏生产与验收
核对独立引擎 Web 工程、Creator 源码、企业框架与 Web 导出包的区别。记录真实引擎版本和可核实的构建来源，模拟 cc 接口或仅修改版本文字不能证明使用了引擎。不要将案例目录、数据和工具套给其他工程。
先确定品类规则和状态不变量，节点根据状态渲染。一次操作只提交一次状态，结算和奖励保持幂等。处理重复输入、切关、旧回调、弹窗、存档版本、写入失败及恢复。重绘不重复发奖，销毁或复用旧节点。资源与构建依赖可追溯，不能只依赖隐藏缓存。
按本轮范围核对真实画布与 CSS 坐标、触摸边界、相邻热区、生命周期与状态切换。遇到输入、内存或异步结算问题先查原文“实现与调试”。浏览器、编辑器及设备验证分别记录证据。""",
        ("ball-sort-fusion.md",),
    ),
    HARVEST: Guide(
        ("d5265d1ed98a0b5467ec9692f53c45acdc8c6087f96211ff1c1e2c447440db50",
         "4109b7e0bee3f0c2963578c3385391428f34877524114655ef6c09de515bc16e",
         "221f070b968f8eeaa82d2c4534e0c0b43e833ad60520210e1f6544d799992fb3",
         "076e1fc5018453a179a844031ad7e49d25fd570648976c32e33bf0b53aed743e",
         "23a1db5a2b84eea0e5a3c44c76ebfdd3f4841f8b93790f5a8a922249128de2bc"),
        """# 宿主小游戏还原与迭代
先核对用户目标、授权、来源、包体版本及实际文件。已有输入不重复采集，保留指定基线与当前有效修改。页面能运行不能证明已有完整资源包，文件名不代表校验值。缺少输入或相关工具时明确限制。
按引擎证据、宿主与加载方式区分恢复路线。还原时先查 hosted-h5-restoration，核对启动入口、资源依赖、交互、结算及存档。活动、激励、联网和发布只按明确范围进行。完整 AHA 交付按范围核对 13 语、RTL、断网首局、重试、复网、广告回执及低内存真机证据。宿主能力统一由 aha-game-integration 接入。
性能优化先查 h5-package-runtime-optimization。保护动态依赖，分列下载包、展开体积和内存。同口径最终 ZIP 增长 10% 仅提醒。同设备、网络和缓存分别量到可操作、首次有效输入反馈的耗时，比较多轮中位数和波动。区分静态、浏览器、模拟宿主、真机及 SDK 证据，缺口单列。""",
        ("hosted-h5-restoration.md", "h5-package-runtime-optimization.md", "hosted-game-lifecycle.md",
         "aha-feature-integration.md", "aha-platform-language.md", "harvest-pipeline-and-gates.md"),
    ),
}


def build_guide(path: str, digest: str, source: str, resources: set[str]) -> str | None:
    """定位到冻结原文的字符区间，供模型按需分页。未知版本及用户自定义入口不做任何裁剪。"""
    guide = GUIDES.get(path)
    if guide is None or digest not in guide.source_hashes:
        return None
    lines = [guide.core, "", f'按需读取冻结原文 read_skill_resource(path="{path}")，只采用本次范围内的方法。']
    chapters = list(re.finditer(r"^## (.+)$", source, re.MULTILINE))
    if chapters:
        lines.append("可按章节指定 offset、limit（字符数）")
        for index, chapter in enumerate(chapters):
            end = chapters[index + 1].start() if index + 1 < len(chapters) else len(source)
            lines.append(f"{chapter[1].strip()}　{chapter.start()}, {end - chapter.start()}")
    # 配套文件可能被删除、过大或没有随用户的知识库同步。只推荐实际可读的路径。
    directory = Path(path).parent / "references"
    paths = [(directory / filename).as_posix() for filename in guide.references]
    available = [candidate for candidate in paths if candidate in resources]
    if len(available) < len(paths):
        lines.append("本次配套资料不全，请跳过方法中提到但未列出路径的手册。")
    if available:
        lines.append("相关手册按需用 read_skill_resource 读取，可传目录路径查看其他章节")
        lines.extend(available)
    return "\n".join(lines)


def entry_preview(path: str, digest: str, source: str, resources: set[str]) -> tuple[str, str]:
    """优先采用同版审核指引。长文只生成入口与章节坐标，不用旧版摘要解释新版内容。"""
    guide = build_guide(path, digest, source, resources)
    if guide and len(guide.encode()) < len(source.encode()):
        return guide, "active"
    stale = path in GUIDES and guide is None
    if len(source.encode()) <= 2800:
        return source, "stale" if stale else "none"
    lines = [f'本入口为章节目录。按需读冻结原文 read_skill_resource(path="{path}", offset=0, limit=1600)。',
             '下列位置按字符计算，完整原文与本次入口版本相同。']
    chapters = list(re.finditer(r"^## (.+)$", source, re.MULTILINE))
    if not chapters or chapters[0].start() > 0:
        lines.append("开头节选：" + source[:420])
    for index, chapter in enumerate(chapters[:18]):
        end = chapters[index + 1].start() if index + 1 < len(chapters) else len(source)
        lines.append(f"{chapter[1].strip()[:28]}　{chapter.start()}, {end - chapter.start()}")
    if len(chapters) > 18:
        lines.append(f"后续章节从 {chapters[18].start()} 开始。")
    return "\n".join(lines), "stale" if stale else "outline"
