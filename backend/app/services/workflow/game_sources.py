"""按游戏页面查团队已登记的工程。只读取服务器目录中的清单和内容寻址 ZIP。"""

import hashlib
import ipaddress
import json
import os
import re
import stat
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qsl, urlsplit, urlunsplit

from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import project_imports
from app.services.workflow.execution_plan import requested_verification


# 只将 Y8 实际使用的地区游戏页合并；其他域名和资源子域保持各自身份。
Y8_REGIONS = {"www", "zh", "en", "es", "fr", "de", "it", "pt", "ru", "id", "th", "vi", "hi",
              "tr", "ar", "ko", "ja", "pl", "nl", "ro", "sv", "zh-cn", "zh-tw"}
Y8_GAME_PATH = re.compile(r"/games/([A-Za-z0-9_-]+)/?")
YANDEX_HOSTS = {"yandex.com", "yandex.ru", "www.yandex.com", "www.yandex.ru"}
YANDEX_GAME_PATH = re.compile(r"/games/(?:[a-z]{2}(?:-[a-z]{2})?/)?app/(?:[a-z0-9]+-)*([1-9]\d{0,11})/?", re.ASCII)
RESKIN = re.compile(r"换皮|换肤|重做美术|替换(?:美术|原有贴图)|更换(?:皮肤|美术|贴图)")
SKIPPED_EDIT = re.compile(r"(?:不要|不用|无需|不必|别|不)(?:改(?:动)?(?:玩法|关卡|美术|皮肤)|加(?:新)?关卡|换皮|换肤)(?=[，,。；;、！\n\s]|$)")

# 只在需求中识别明显的原版操作，协调方仍可显式给 source_url 消除产品和意图歧义。
BRIEF_LINK = re.compile(r"""https?://[^\s<>"'`\[\]（）()，。！？、；：“”‘’《》]+""", re.I)
GAME_TARGET = r"(?:该|这[个款]|此|链接(?:中|里|对应)?的?|原版?)(?:小游戏|游戏|工程|项目|包)|原版|该链接|链接中的原包|页面链接"
EDIT_ACTION = r"换皮|换肤|重构|改版|改造|继续开发|二开|二次开发|(?:更改|修改|调整|改|新增|增加)(?:它的|其|原有|游戏|新的)?(?:玩法|关卡|地图|美术|皮肤)"
TAKE_ACTION = r"(?:获取|取得|导入|下载|捕获|找回|提取).{0,24}(?:原包|工程|源码|游戏包|发布包|运行包|代码|的包)"
REFERENCE_USE = re.compile(r"参考|借鉴|灵感|仿做|类似|use as (?:a )?reference|inspired by", re.I)
NEGATED_USE = re.compile(r"(?:不(?:要|用|必|允许|需要|想)?|无需|请勿|禁止|别).{0,6}(?:换皮|换肤|改|二开|获取|下载|导入|提取|迭代)")


SKIP_TEST = r"(?:不要|不用|无需|跳过|不必|不做|不)(?:再|额外)?(?:测试|验证|试玩)(?:(?:和|与|及|、|/)?(?:验证|测试|试玩))?"


def excludes_recovery(brief: str | dict) -> bool:
    """原文明确排除重构、代码或测试时，不能因包体限制擅自扩大执行范围。"""
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    return bool(re.search(SKIP_TEST + r"|(?:不要|不用|无需|禁止|别|不做|不|跳过)(?:做)?(?:重构|改代码|开发|全流程|流水线)|仅做美术|只做美术", BRIEF_LINK.sub("", text)))


def bare_source(brief: str | dict, url: str) -> bool:
    """只有单个裸链接或单独传入的 source_url 才走默认取包。结构化说明也不能被忽略。"""
    text = brief if isinstance(brief, str) else "\n".join(str(value) for value in brief.values())
    text = text.strip()
    return text in ("", url, f"<{url}>", f"[{url}]({url})")


SOURCE_CHECK = re.compile(r"(?:只|仅)(?:需|需要)?(?:核对|确认|识别|检查|查询)(?:这个|这款|该|原)?(?:游戏|工程|链接|页面)?的?来源")


def requests_poki_listing(brief: str | dict) -> bool:
    """仅明确的来源核对指令可以单独触发详情页检查。"""
    words = _brief_words(brief)
    return bool(SOURCE_CHECK.search(words) and not REFERENCE_USE.search(words) and not re.search(
        r"[?？]|能否|是否|怎么|如何|估算|先别|暂缓|不要|不用|禁止|等我确认|草稿|方案", words))


def poki_source_mode(brief: str | dict, plan: dict | None) -> Literal["registered_only", "metadata_only", "capture"]:
    """限制按来源判断，完整计划只约束制作。原文或任一阶段明确要求离线时不访问详情页。"""
    parts = [brief] if isinstance(brief, str) else list(brief.values())
    if plan:
        parts.extend([plan.get("art_requirements", ""), *(stage["prompt"] for stage in plan["stages"].values())])
    text = BRIEF_LINK.sub("链接", "\n".join(parts))
    if re.search(r"(?:禁止|严禁|不许|不允许|不要|不得|无需|别|不)(?:再)?(?:联网|出网|上网|访问(?:外部|外网|网络|公网|原站|网站|网页|公开|详情页|链接|\s*poki))|"
                 r"(?:仅|只)(?:允许|需|能)?(?:查|使用|用|从|搜索|查询|在)[^，。；\n]{0,10}(?:登记|团队库|本地(?!素材|图片|美术)|已有工程)|"
                 r"\b(?:offline only|registered[ _-]only|no network|do not access the (?:network|site))\b", text, re.I):
        return "registered_only"
    if SOURCE_CHECK.search(text) or re.search(
            r"(?:页面|链接|网页|网站|详情页)(?:仅|只)(?:可|能)?(?:用于|用来|做|作|供)(?:识别|核对|确认|定位|参考)|"
            r"(?:严禁|禁止|不许|不允许|不要|不得|无需|别|不)[^，。；\n]{0,15}(?:下载|获取|采集|取包|抓取|捕获|提取|capture)|"
            r"\b(?:metadata[ _-]only|no download)\b", text, re.I):
        return "metadata_only"
    if re.search(r"从已登记的?(?:授权|团队)?工程(?:读取|获取|导入)", text) and not re.search(
            r"(?:未命中|找不到|没有|不存在)[^，。；\n]{0,8}(?:再|则|时)?(?:找包|取包|获取|采集|capture)", text, re.I):
        return "registered_only"
    return "capture"


def requests_capture(brief: str | dict) -> bool:
    """识别直接的取包命令。裸链接另按部署方授权目录判断，示例、询问和计划不触发取包。"""
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    words = re.sub(r"《[^》\n]+》", "游戏", BRIEF_LINK.sub("页面链接", text))
    if REFERENCE_USE.search(words) or re.search(
            r"[?？]|能否|能不能|是否|可不可以|怎么|如何|如果|假如|会不会|吗|请问|分析|评估|讨论|解释|举例|示例|"
            r"草稿|方案|计划|(?:只|仅|先)(?:需|要|需要)?(?:创建|保存|建项目)|(?:先|等我?)确认|稍后再|暂缓|"
            r"\b(?:can|could|would|should|if|how|explain|example|draft|plan|reference|not|never|don['’]t)\b", words, re.I):
        return False
    # 限定否定词修饰的动作，避免把“只取包，不换皮、不测试”误解成拒绝取包。
    if re.search(r"(?:不|无需|勿|禁止|别|跳过|without)[^，。！？；\n]{0,12}"
                 r"(?:取包|找(?:一下|下)?(?:游戏|运行|原)?包|获取|取得|导入|下载|捕获|抓取|采集|提取|找回|capture)", words, re.I):
        return False
    return bool(re.search(
        r"取包(?!体|含|的脚本)|找(?:一下|下)?(?:游戏|运行|原)?包(?!体|含|的脚本)|"
        r"(?:^|[，。；：\n]|请|先|只|仅|帮我|给我|页面链接|用\s*MCP)\s*(?:please\s+)?capture(?![a-z0-9_])|"
        r"(?:获取|取得|导入|下载|捕获|抓取|采集|提取|找回)[^，。！？；\n]{0,24}"
        r"(?:原包|原始包|运行包|游戏包|发布包|工程|H5\s*包|的包)", words, re.I))


def _brief_words(brief: str | dict) -> str:
    """只读取需求正文；链接中的游戏标题、参数和锚点都不能充当动词。"""
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    return BRIEF_LINK.sub("页面链接", text)


def requests_reskin(brief: str | dict) -> bool:
    """冻结换皮范围时排除用户明确不要执行的部分。"""
    return bool(RESKIN.search(SKIPPED_EDIT.sub("", _brief_words(brief))))


def brand_changes(brief: str | dict) -> tuple[bool, bool]:
    """识别写回游戏的改名、换标，兼容「名字和 LOGO 都改下」这类宾语前置的并列句。"""
    name, logo = r"游戏名(?:字|称)?|名字|名称|标题", r"(?:游戏)?logo|游戏标志"
    subject = rf"(?:{name}|{logo})"
    verb = r"(?:修改|更改|调整|替换|更换|重做|改|换)(?!皮|肤|版|玩法|关卡)"
    objects = rf"{subject}(?:(?:和|与|及|、|还有|/){subject})*"
    rename = replace_logo = False
    for clause in re.split(r"[，,。；;！？\n]", _brief_words(brief).lower()):
        clause = re.sub(r"[ \t]", "", clause)
        if re.search(r"无需|不(?:要|用|必|想|改|换|变|动)|保留|别改|别换|禁止|保持", clause):
            continue
        if re.search(r"改名|重命名", clause):
            rename = True
        # “改名和 Logo”共用一个动词，不能只登记改名。
        if re.search(rf"改名(?:和|与|及|、|还有|/){logo}", clause):
            replace_logo = True
        for match in re.finditer(rf"{verb}(?:一下|下|个|掉|原有|游戏的)?({objects})|({objects})(?:都|一起|也|全部|一并)?{verb}", clause):
            targets = match[1] or match[2]
            rename |= bool(re.search(name, targets))
            replace_logo |= bool(re.search(logo, targets))
    return rename, replace_logo


def _image_or_advice(words: str) -> bool:
    """只需一张图、命名建议或效果预览时，不推断需要改写工程。"""
    return bool(re.search(r"(?:只|仅)(?:需|要|想)?(?:做|画|生成|设计|出|看)(?:一张|一个|一幅|个)?(?:图|海报|logo|[^，。！？\n]{0,18}效果图)|"
                          r"(?:改名|名字|名称|标题|logo|换皮)(?:的)?(?:建议|提案|效果图|方案|设计稿|草图)|"
                          r"(?:只|仅)(?:需|要|想)?(?:画|制作|设计|生成)(?:一张|一个|一幅)", words, re.I))


def needs_game_project(brief: str | dict) -> bool:
    """原游戏是操作对象时先找工程。这里只决定取源，不给任何付费阶段或发布授权。"""
    words = SKIPPED_EDIT.sub("", _brief_words(brief))
    # 只读指令同样先取工程，用户对测试目标的描述不属于咨询。
    words = re.sub(r"((?:测试|验证|检查|试玩)[^，。！？\n]{0,22})(?:能否|是否|能不能)", r"\1", words)
    if REFERENCE_USE.search(words) or _image_or_advice(words) or re.search(
            r"(?:只|仅)(?:做)?(?:分析|咨询|讨论|方案)|(?:不|别|请勿|无需)(?:要|用)?(?:取包|获取|下载|导入|操作|动手|执行|优化|修复|接入|适配|测试|试玩|检查)|"
            r"[?？]|能否|能不能|是否|可不可以|如何|怎么|如果|分析|成本|评估|预算|可行性|草稿|方案|等我确认", words, re.I):
        return False
    return bool(any(brand_changes(brief)) or re.search(
        r"重构|改造|二次开发|修复|修好|排查|优化|适配|接入|移植|部署|汉化|本地化|减包|去广告|"
        r"(?:改|修改|更新|替换|调整|删除|添加|新增|增加|去掉)(?:一下|这个游戏的|游戏的)?(?:按钮|文案|界面|UI|代码|脚本|广告|SDK|功能|音乐|音效|素材|图片|场景)|"
        r"只读试玩|(?:试玩|测试|验证|检查)(?:一下)?(?:这个游戏|该游戏|这款游戏|原版|游戏|它的)|"
        r"\b(?:debug|fix|port|localize|optimise|optimize|rename|playtest)\b", words, re.I))


def link_work(brief: str | dict) -> Literal["pipeline", "art", "code"] | None:
    """按明确的原版修改指令选择工作范围；链接本身不提供阶段授权。"""
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    words = BRIEF_LINK.sub("页面链接", text)
    if SOURCE_CHECK.search(words):
        return None
    # 游戏名称是被修改的对象，不应以其中的“测试”等字样判定用户要求的阶段。
    words = re.sub(r"《[^》\n]+》|(?<=[给对])测试游戏", "游戏", words)
    # 测试目标常写成“测试能否正常运行”。保留这类肯定命令，同时避免把咨询、讨论和否定转换成执行。
    words = re.sub(r"((?:测试|验证|检查|试玩)[^，。！？\n]{0,22})(?:能否|是否|能不能)", r"\1", words)
    words = re.sub(r"(?:其他|其余|无关)(?:的)?(?:游戏)?(?:功能|代码|玩法|素材|部分|内容)(?:都|一律)?(?:不要|不用|不需|不许|无需|别)(?:改动|修改|改|动)", "", words)
    # 保留平台限制和排除只换封面的限定语不等于取消改版。
    words = re.sub(r"(?:不能|不要|不许|禁止)(?:只|仅)(?:改|换)(?:封面|加载页|启动图)|"
                   r"(?:不|不要|禁止)(?:修改|改动)(?:原站|平台|宿主)(?:限制|约束)", "", words)
    # “只换皮，不改玩法”和“不要换皮，只加关卡”均只保留实际要做的一项。
    # 只移除精确的禁止事项，整句禁止实施或等待确认仍在下方拦截。
    words = SKIPPED_EDIT.sub("", words)
    test_excluded = bool(re.search(SKIP_TEST, words))
    words = re.sub(SKIP_TEST, "", words)
    inquiry = re.search(r"(?:分析|评估|估算|讨论|解释|拆解|可行性|成本|预算|工期|人天|多少钱|需要多久)|"
                        r"(?:只(?:需|要)?|仅(?:需|要)?|先)(?:出|写|做|给|保存|建)[^，。！？\n]{0,15}(?:方案|设计稿|草稿|计划)|"
                        r"(?:只(?:需|要)?|仅(?:需|要)?)(?:试玩|测试|验证|检查)|"
                        r"(?:测试|验证|检查)[^，。！？\n]{0,20}(?:换皮|换肤)[^，。！？\n]{0,30}(?:已|完成|生效)", words)
    if (REFERENCE_USE.search(words) or NEGATED_USE.search(words) or inquiry or _image_or_advice(words)
            or re.search(r"能否|能不能|是否|(?:可不可以|可以吗|怎么|如何|如果|假如|会不会)|(?:先|只)(?:分析|评估|讨论|给.{0,4}方案|规划|保存|创建|建项目)|"
                         r"(?:不要|不用|不想|不需要|无需|请勿|不得|不能|跳过|暂缓|先别|禁止|别|暂不|不必|不做|不加)[^，。！？\n]{0,8}(?:启动|执行|实施|开始|动手|改|加|关卡|玩法|测试|验证|试玩|换皮|开发|美术)|"
                         r"(?:等我确认|稍后再|先不启动|先不执行|手动启动)", words)):
        return None
    # “仅获取原包，后续再换皮”只授权取包。未限制范围的“先取包，然后换皮”仍走改版。
    if re.search(r"(?:只|仅)(?:需|要|需要)?\s*(?:建项目|capture|(?:自动)?(?:取|找(?:一下|下)?|获取|取得|导入|下载|采集|捕获)"
                 r"[^，。！？；\n]{0,24}(?:工程|包(?!体|含)))", words, re.I):
        return None
    if re.search(r"(?:换皮|关卡|玩法)(?:的)?(?:建议|方案|计划|草稿)|(?:创建|保存)(?:一个)?(?:项目)?草稿|[?？]|(?:吗|么)(?:页面链接|[。！\s])*$|不.{0,4}(?:执行|实施|采集|捕获|取包)|单纯举例", words):
        return None
    art = RESKIN.search(words)
    feature = re.search(r"(?:丰富|更改|修改|调整|增加|新增|添加|扩展|扩充|实现|开发|加|改|做)[^，。！？；\n]{0,120}"
                        r"(?:关卡|玩法|地图|挑战关|隐藏关|奖励关|新关|[一二三四五六七八九十两多几\d]+(?:个)?(?:新)?关)", words)
    feature = feature or re.search(r"(?:玩法|关卡)(?:实现|开发)", words)
    # 英文只识别直接的动作指令，避免把讨论或询价自动转换为作业。
    english = words.replace("页面链接", "").strip(" ：:,.。")
    if re.match(r"(?:please\s+)?(?:reskin|add|implement)\b", english, re.I) and not re.search(
            r"\b(?:if|without|not|only plan|draft|estimate|cost|before|explain|reference)\b", english, re.I):
        art = art or re.search(r"\breskin\b", english, re.I)
        feature = feature or re.search(r"\b(?:add|implement)\s+[^.!?\n]{0,50}\b(?:levels?|maps?|gameplay)\b", english, re.I)
    if art and (feature or ("重构" in words and not excludes_recovery(brief))):
        if test_excluded:
            return "code" if requested_verification(text) == "none" and not re.search(r"发布|测试|验证|试玩", words) else None
        return "pipeline"
    # 不能把明确要求的额外阶段吞掉，单项入口只接收目标唯一的请求。
    if re.search(r"测试|验证|试玩|\b(?:test|verify|playtest)\b", words, re.I):
        return None
    # 改名和替换 Logo 需要把美术写回工程；不能以单图作业或纯美术交付代替。
    if any(brand_changes(brief)) and not re.search(r"仅做美术|只做美术|方案|草稿|先不做|稍后再做", words):
        return "code"
    if art:
        return "art"
    if feature:
        return "code"
    return None


def requests_link_pipeline(brief: str | dict) -> bool:
    """显式要求换皮与玩法修改或重构时使用四阶段。实际取包后还要检查工程形态。"""
    return link_work(brief) == "pipeline"


def link_task_stage(brief: str | dict) -> Literal["art", "code"] | None:
    """只为明确授权的单项换皮或玩法修改返回独立阶段。"""
    work = link_work(brief)
    return work if work in ("art", "code") else None


class RegisteredSource(BaseModel):
    """登记项只接受来源和包标识；文件位置按服务端约定推导。"""
    model_config = ConfigDict(extra="forbid", strict=True)
    source_url: str = Field(min_length=1, max_length=2048)
    archive_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    filename: str = Field(min_length=1, max_length=180)
    project_root: str = Field(default="", max_length=600)
    package_kind: Literal["web-release", "developer-source"]
    version: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=200)


def normalize_game_url(value: str) -> str:
    """生成稳定的登记键；普通页面保留查询参数，Y8 游戏页由站点和游戏标识确定。"""
    if (not isinstance(value, str) or not 1 <= len(value) <= 2048 or "\\" in value
            or any(char.isspace() or not char.isprintable() for char in value)):
        raise ValueError("游戏来源须为完整的 HTTPS 页面链接")
    try:
        parsed = urlsplit(value)
        host = (parsed.hostname or "").encode("idna").decode("ascii").lower().rstrip(".")
        port = parsed.port
        if parsed.scheme != "https" or not host or parsed.username is not None or parsed.password is not None:
            raise ValueError
        if ":" in host:
            authority = f"[{ipaddress.IPv6Address(host).compressed}]"
        else:
            if len(host) > 253 or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part)
                                      for part in host.split(".")):
                raise ValueError
            authority = host
    except (ValueError, UnicodeError) as error:
        raise ValueError("游戏来源须为有效的 HTTPS 页面链接，不可包含账号或密码") from error
    if port not in (None, 443):
        authority += f":{port}"
    if authority == "y8.com" or (authority.endswith(".y8.com") and authority[:-7] in Y8_REGIONS):
        slug = Y8_GAME_PATH.fullmatch(parsed.path)
        if slug:
            return f"https://www.y8.com/games/{slug[1]}"
    return urlunsplit(("https", authority, parsed.path or "/", parsed.query, ""))


def _file_size(path: Path) -> int | None:
    """登记目录和文件均禁止符号链接，缺少登记文件是正常的等待状态。"""
    if any(part.is_symlink() for part in (path, *path.parents)):
        raise ValueError("游戏来源登记目录和文件不能经过符号链接")
    try:
        details = path.stat(follow_symlinks=False)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(details.st_mode):
        raise ValueError("游戏来源登记或包文件必须是普通文件")
    return details.st_size


def _record_path(root: Path, url: str) -> Path:
    key = hashlib.sha256(url.encode()).hexdigest()
    return root / "resources/game-sources/records" / f"{key}.json"


def owned_roots() -> str:
    """正式 API 和隔离采集进程共读只读授权目录。独立命令也可显式指定同一配置。"""
    if "GAME_IMPORT_OWNED_ROOTS" in os.environ:
        return os.environ["GAME_IMPORT_OWNED_ROOTS"]
    if runner := os.getenv("GAME_WEB_RUNNER_SOCKET"):
        try:
            return Path(runner).with_name("capture-roots.txt").read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            pass
    return ""


def portal_page(url: str) -> tuple[str, str] | None:
    """识别支持的详情页并给出公开试玩地址。保留 Poki 语言和可能指向不同版本的旧登记。"""
    parsed = urlsplit(url)
    if parsed.scheme != "https":
        return None
    # Yandex 用数字应用 ID 标识游戏。语言、标题和广告锚点可变；未知版本参数不能跨版本合并。
    if parsed.netloc in YANDEX_HOSTS:
        match = YANDEX_GAME_PATH.fullmatch(parsed.path)
        if match and all(k.startswith("utm_") or k in {"clid", "yclid", "lang", "via", "from"}
                         for k, _ in parse_qsl(parsed.query, keep_blank_values=True)):
            return "yandex", f"https://yandex.com/games/app/{match[1]}"
        return None
    # 只授权静态发布根，不接收调用方临时提供的域名、搜索参数或子目录通配符。
    if (not parsed.query and not parsed.fragment and re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", parsed.netloc)
            and not re.search(r"(?:^|\.)(?:crazygames|poki|y8)\.com$", parsed.netloc)):
        for item in owned_roots().split(","):
            root = item.strip()
            if not re.fullmatch(r"https://[a-z0-9.-]+/(?:[A-Za-z0-9_-]+/)+", root) or not url.startswith(root):
                continue
            if match := re.fullmatch(r"([A-Za-z0-9_-]{1,100})/(?:index\.html)?", url[len(root):]):
                return "owned", root + match[1] + "/index.html"
    if parsed.netloc == "www.y8.com" and Y8_GAME_PATH.fullmatch(parsed.path):
        return "y8", url
    # 只去掉明确的营销参数；未知参数可能指定另一个构建，须由登记项显式对应。
    if any(not (key.startswith("utm_") or key in {"fbclid", "gclid"}) for key, _ in
           parse_qsl(parsed.query, keep_blank_values=True)):
        return None
    path = parsed.path.removesuffix("/")
    if parsed.netloc in {"www.crazygames.com", "crazygames.com"} and re.fullmatch(r"/game/[a-z0-9]+(?:-[a-z0-9]+)*", path):
        return "crazygames", "https://www.crazygames.com" + path
    if parsed.netloc == "poki.com" and re.fullmatch(r"/(?:[a-z]{2}(?:-[a-z]{2})?/)?g/[a-z0-9]+(?:-[a-z0-9]+)*", path):
        return "poki", "https://poki.com" + path
    return None


def yandex_release(root: Path, canonical: str) -> str | None:
    """只有部署方绑定的发行地址才可作为游戏来源，不能用详情页参数指定抓取目标。"""
    app_id = canonical.rsplit("/", 1)[-1]
    if not re.fullmatch(r"[1-9][0-9]{0,11}", app_id):
        raise ValueError("Yandex Games 应用编号无效")
    path = root / "resources/game-sources/yandex" / f"{app_id}.json"
    size = _file_size(path)
    if size is None:
        return None
    if not 0 < size <= 4096:
        raise ValueError("Yandex Games 发行记录大小无效")
    data = json.loads(path.read_bytes())
    if not isinstance(data, dict) or data.get("app_id") != app_id:
        raise ValueError("Yandex Games 发行记录与应用编号不符")
    target = portal_page(normalize_game_url(data.get("entry")))
    if not target or target[0] != "owned":
        raise ValueError("Yandex Games 发行地址不在授权发布目录中")
    return target[1]


def infer_brief_source(root: Path, brief: str | dict) -> tuple[str | None, str | None]:
    """单一游戏页与明确原版指令才推断来源。第二个返回值是需要用户指明用途的具体原因。"""
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(key, "")) for key in ("idea", "scope"))
    raw_links = BRIEF_LINK.findall(text)
    if not raw_links:
        return None, None
    # 用正文标识替代 URL，避免将地址里的英文或参数当任务意图。Markdown 的括号不属于链接。
    words = BRIEF_LINK.sub("页面链接", text)
    actions = re.search(EDIT_ACTION, words) or re.search(TAKE_ACTION, words)
    related = re.search(r"(?:" + GAME_TARGET + r")[^。！？\n]{0,36}(?:" + EDIT_ACTION + r")", words)
    after_action = re.search(r"(?:" + EDIT_ACTION + r")[^。！？\n]{0,16}(?:这[个款]游戏|该游戏|原版|原游戏|页面链接)", words)
    unrelated = re.search(r"我(?:们)?(?:自己)?的(?:项目|游戏|原型)|另[一外].{0,3}(?:游戏|项目)", words)
    analyze_only = re.search(r"拆解|分析|研究|报告|成本|可行性|能否|能不能|怎么|如何|是否", words)
    wants_package = re.search(TAKE_ACTION, words)
    explicit_target = re.search(r"(?:对|给|修改|在|将|基于|把)\s*(?:" + GAME_TARGET + ")", words)
    if REFERENCE_USE.search(words):
        if actions and (explicit_target or wants_package) and not NEGATED_USE.search(words):
            return None, "同时提到参考创作和修改原游戏，请在 source_url 指定需要导入的原游戏，或说明仅作创作参考。"
        return None, None
    urls = set()
    for link in raw_links:
        try:
            urls.add(normalize_game_url(link.rstrip(".,;!?")))
        except ValueError:
            # 同段中有未识别的链接时仍需调用方明确选择，不能丢下一个后自动选择另一个。
            urls.add(link)
    proven = []
    for url in sorted(urls):
        if not url.startswith("https://"):
            continue
        try:
            known_page = portal_page(url)
        except ValueError:
            continue
        if known_page or _file_size(_record_path(root, url)) is not None:
            proven.append(url)
    # 只贴一条团队发布链接时自动导入；外部门户和普通参考链接仍按原规则澄清用途。
    if len(urls) == 1 and proven and bare_source(brief, proven[0]):
        page = portal_page(proven[0])
        if page and page[0] == "owned":
            return proven[0], None
    execution_requested = link_work(brief) is not None or requests_capture(brief) or needs_game_project(brief)
    if len(urls) == 1 and proven and requests_poki_listing(brief):
        page = portal_page(proven[0])
        if page and page[0] == "poki":
            return proven[0], None
    if ((wants_package or related or after_action or execution_requested)
            and not (unrelated or (not execution_requested and (analyze_only or NEGATED_USE.search(words))))):
        if len(urls) == 1 and proven:
            return proven[0], None
        return None, "请在 source_url 指定唯一的原游戏 HTTPS 页面；其他链接可保留在需求中作参考。"
    if proven:
        return None, "请说明要取得或修改原游戏，还是参考这个链接制作新游戏。"
    return None, None


def _registered_source(root: Path, url: str) -> RegisteredSource | None:
    """只读取本地登记信息，选择完成前不导入 ZIP。"""
    url = normalize_game_url(url)
    record = _record_path(root, url)
    size = _file_size(record)
    # 精确旧登记优先；只有明确的展示地址变体才回退到已核对的详情页。
    page = portal_page(url)
    if size is None and page and page[1] != url:
        url = page[1]
        record = _record_path(root, url)
        size = _file_size(record)
    if size is None:
        return None
    if size > 16_384:
        raise ValueError("游戏来源登记清单过大")
    try:
        source = RegisteredSource.model_validate_json(record.read_bytes())
    except ValueError as error:
        raise ValueError("游戏来源登记清单的字段或格式无效") from error
    if source.source_url != url:
        raise ValueError("游戏来源清单的页面地址与登记键不符")
    if ("/" in source.filename or not source.filename.lower().endswith(".zip")
            or project_imports.relative_path(source.filename) != source.filename):
        raise ValueError("登记的文件名须为普通 ZIP 文件名")
    for label in (source.title, source.version, source.filename):
        if label != label.strip() or not label.isprintable():
            raise ValueError("游戏名称、版本和文件名须为可显示的普通文本")
    return source


def _import_source(root: Path, owner: str, source: RegisteredSource) -> tuple[dict, dict]:
    """逐包核对摘要、入口和配额，同一包仍按调用方分别签收。"""
    directory = root / "resources/game-sources"
    project_root = project_imports.relative_path(source.project_root, empty=True)
    archive = directory / "archives" / f"{source.archive_sha256}.zip"
    size = _file_size(archive)
    if size is None:
        raise ValueError("该链接已登记，但缺少对应版本的 ZIP，请补齐包文件后重试")
    if not 0 < size <= project_imports.MAX_UPLOAD_BYTES:
        raise ValueError("登记的工程 ZIP 必须非空且不超过 500 MB")
    receipt = project_imports.import_registered_zip(
        root, owner, source.filename, archive, source.archive_sha256,
        web_root=project_root if source.package_kind == "web-release" else None)
    return {"upload_id": receipt["upload_id"], "project_root": project_root}, source.model_dump()


def resolve_registered_source(root: Path, owner: str, url: str) -> tuple[dict, dict] | None:
    """按规范链接查登记，校验原包并为当前身份取得工程回执；不发起网络请求。"""
    source = _registered_source(root, url)
    return _import_source(root, owner, source) if source else None


def resolve_poki_alias(root: Path, owner: str, url: str, listing: dict) -> tuple[dict, dict] | None:
    """仅复用明确标注同一游戏 ID、发行号、UUID 和版本的团队包，绝不按标题或 slug 猜版本。"""
    version = listing.get("registration_version")
    if not version or listing.get("source_url") != url or portal_page(url) != ("poki", url):
        return None
    slug = url.rsplit("/", 1)[-1]
    matches = {}
    for alias in listing.get("aliases", [])[:100]:
        if (not isinstance(alias, str) or alias == url or not alias.endswith("/g/" + slug)
                or portal_page(alias) != ("poki", alias)):
            continue
        source = _registered_source(root, alias)
        if source and source.version == version:
            matches[(source.archive_sha256, source.project_root, source.package_kind)] = source
    if not matches:
        return None
    if len(matches) > 1:
        raise ValueError("同版 Poki 页面登记了不同的工程，请为本次链接明确登记目标包")
    selected = next(iter(matches.values()))
    spec, origin = _import_source(root, owner, selected)
    return spec, {**origin, "registered_url": selected.source_url, "source_url": url}
