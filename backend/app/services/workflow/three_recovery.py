"""按需恢复已导入的 Three.js 静态工程。机器负责清点和交接，模型负责实现。"""

import hashlib
import json
import re
from pathlib import Path

from app.services.workflow import game_sources, import_runtime, project_imports, reference_inputs, three_runtime
from app.services.workflow.templates import ProductionPlan, StagePlan
from app.services.workflow.workspace import run_workspace_io

_CODE = {".html", ".htm", ".js", ".cjs", ".mjs", ".ts", ".tsx", ".jsx", ".css", ".map", ".wasm"}


def _ready_assets(request, brand: dict, files: dict) -> list[dict]:
    """只有请求明确要求沿用且每个用途有唯一对应上传件时，才省去美术决策。"""
    owner = request.request_scope or ""
    text = str(request.brief)
    if (not owner.startswith("mcp:") or not re.search(r"复用|沿用|使用已有|直接使用", text)
            or re.search(r"(?:不|勿|别|禁止|不要|无需)(?:直接)?(?:复用|沿用|使用)|仅供参考|仅作参考", text)):
        return []
    required = {role for role, flag in (("gameplay", "reskin"), ("logo", "logo")) if brand[flag]}
    assets = {}
    for ref in request.references:
        parts = Path(ref).parts
        if (len(parts) != 4 or parts[:2] != ("mcp-inputs", owner[4:])
                or not re.fullmatch("[a-f0-9]{64}", parts[2]) or Path(ref).suffix.lower() not in {".webp", ".jpg", ".png"}):
            continue
        name = parts[-1]
        roles = {"logo"} if re.search(r"logo|标志", name, re.I) else set()
        if re.search(r"tile|ground|texture|gameplay|贴图|地面", name, re.I):
            roles.add("gameplay")
        if len(roles) != 1:
            return []
        role = roles.pop()
        path = "public/assets/" + name
        if role not in required or role in assets or path in files or parts[2] in files.values():
            return []
        assets[role] = {"path": path, "sha256": parts[2], "role": role, "reference": ref,
                        "usage": "局内材质" if role == "gameplay" else "游戏标志"}
    return list(assets.values()) if set(assets) == required else []


def prepare(root: Path, request, prepared: project_imports.PreparedImport) -> None:
    """建项时按需求和工程实际结构分流，最多扫描一次已导入的包。"""
    source = prepared.metadata
    profile = source["engine_profile"]
    origin = source.get("origin") or {}
    if (request.production_plan is not None or source.get("target_engine")
            or origin.get("unity_recovery") or origin.get("recovery")
            or source["engine"] != "static-web" or source["output_dir"] or source["entry"] != "index.html"
            or profile.get("source_engine") in {"unity", "defold", "cocos"}
            or any(Path(p).suffix.lower() in _CODE for p in source["preserve_paths"])):
        return
    brief = request.brief
    text = brief if isinstance(brief, str) else "\n".join(str(brief.get(k, "")) for k in ("idea", "scope"))
    if game_sources.excludes_recovery(brief) or re.search(
            r"可行性|(?:只|仅|先)(?:做)?(?:评估|分析|方案|讨论)|暂不|先不执行|不要执行|先别执行|等我确认|"
            r"(?:能否|是否|能不能|如何|怎么|不|不用|不需要|别|不要|无需|不能).{0,6}(?:重构|重写|独立版|独立运行)|"
            r"\b(?:do not|don.t|never)\s+rebuild\b", text, re.I):
        return
    explicit = re.search(r"重构|重写|重新实现|独立版|\brebuild\b", text, re.I)
    if not explicit and not re.search(r"独立运行|独立试玩|脱离平台|离线运行", text):
        return
    record = project_imports._read_record(root, source["upload_id"], request.request_scope)
    if record.get("skipped") or source["sha256"] != record["sha256"]:
        return
    from app.services.workflow.three_inventory import inspect_three_project
    inventory = inspect_three_project(prepared.directory)
    if not inventory["detected"] or not (explicit or inventory["host_dependencies"]):
        return
    name, logo = game_sources.brand_changes(brief)
    brand = {"name": name, "logo": logo, "reskin": game_sources.requests_reskin(brief)}
    frozen = {"package_sha256": source["sha256"], "brand": brand, "inventory": inventory,
              "assets": _ready_assets(request, brand, prepared.files)}
    # 链接来源含版本、采集证据或登记信息。直接按回执导入时才需要补充来源描述。
    if not origin:
        origin = {"filename": record["filename"], "package_kind": "web-release", "archive_sha256": source["sha256"]}
        if record.get("user_supplied"):
            origin["method"] = "user_upload"
    source["origin"] = {**origin, "three_recovery": frozen}


def production_plan() -> dict:
    """创建草稿，不在探测或建项时启动任何模型。"""
    return ProductionPlan(
        template_id="three-web-recovery", autonomous=True, auto_publish=False,
        art_requirements="按需求使用工程素材、指定素材与原创视觉，Logo 与游戏场景分别验收。",
        stages={
            "prototype": StagePlan(skill_mode="manual", prompt="核对工程包、代码与美术清单，标出未知项。"),
            "art": StagePlan(skill_mode="manual", prompt="交接用户指定的局内贴图和品牌图。缺失时按需求制作，"
                            "workflow/art-manifest.json 的局内新图标 role=gameplay，标志为 logo。"),
            "code": StagePlan(skill_mode="manual", prompt="按原需求开发独立的 Three.js H5，接入交接的动画和美术，编写实操简测。"),
            "test": StagePlan(skill_mode="manual", prompt="在最终构建进行断网双端实操，核验画面和成品摘要后归档。"),
        },
    ).model_dump(exclude_none=True)


def inspect(workspace: Path, run: dict) -> dict:
    """只向模型提供结构和已核对的路径。旧脚本既不执行，也不输入上下文。"""
    record = import_runtime.import_record(workspace)
    frozen = run["three_recovery"]
    if (not record or record["source_import"].get("origin", {}).get("three_recovery") != frozen
            or record["source_import"]["sha256"] != frozen["package_sha256"]):
        raise ValueError("工程来源与 Three.js 恢复清单不一致")
    return {**frozen["inventory"], "package_sha256": frozen["package_sha256"],
            "brand": frozen["brand"], "module": three_runtime.VENDOR + "/three.module.min.js",
            "art": [{k: a[k] for k in ("path", "role")} for a in frozen["assets"]]}


def prepare_code(workspace: Path, run: dict) -> dict:
    """新工作副本中隔离旧入口和脚本。原始 ZIP、旧项目及素材路径保持不变，返修不覆盖新代码。"""
    record = import_runtime.import_record(workspace)
    if not record or record["source_import"].get("origin", {}).get("three_recovery") != run["three_recovery"]:
        raise ValueError("工作副本和冻结工程包不匹配")
    three_runtime.install(workspace)
    count = 0
    for name, digest in record["files"].items():
        if Path(name).suffix.lower() not in _CODE:
            continue
        original = import_runtime.plain_path(workspace, name)
        backup = import_runtime.plain_path(workspace, ".game-agent/three-original/" + name)
        # 每一项可独立重试。已转存的旧脚本不再触碰同名新实现。
        stored = backup.exists()
        with (backup if stored else original).open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("旧入口与原包校验不一致，停止隔离：" + name)
        if not stored:
            backup.parent.mkdir(parents=True, exist_ok=True)
            original.rename(backup)
            count += 1
    return {"isolated": count, "library": three_runtime.VENDOR}


def _handoff(root: Path, workspace: Path, run: dict) -> dict:
    """生成平台可核验的阶段文件，所有写入仍经过通用工作区和交付检查。"""
    from app.services.workflow.recovery_reports import _json, _write

    if run["stage"] == "prototype":
        inventory = inspect(workspace, run)
        hashes = {"workflow/three-inventory.json": _write(workspace, "workflow/three-inventory.json", _json(inventory))}
        report = ("# Three.js 工程清点\n\n详见 workflow/three-inventory.json。已核对工程包与入口，"
                  "未执行原站代码。原版关卡、手感、教学、特效和动画触发点仍需结合需求与素材判断。\n"
                  f"\n脚本 {len(inventory['scripts'])} 项，动画文件 {len(inventory['animations'])} 项，"
                  f"清单截断 {'是' if inventory['truncated'] else '否'}。\n")
    else:
        assets = []
        owner = run.get("reference_scope", "")
        for item in run["three_recovery"]["assets"]:
            ref = item["reference"]
            if not owner.startswith("mcp:") or ref not in run.get("references", []):
                raise ValueError("素材没有绑定到本次上传身份和参考清单")
            reference_inputs.validate_references(root, owner[4:], [ref])
            source = import_runtime.plain_path(root / "ref", ref)
            if source.stat().st_size > reference_inputs.MAX_IMAGE_BYTES:
                raise ValueError("交接图片超过上传大小限制")
            data = source.read_bytes()
            three_runtime.put_verified(import_runtime.plain_path(workspace, item["path"]), data, item["sha256"])
            assets.append({k: item[k] for k in ("role", "path", "sha256", "usage")} | {"source": "MCP 指定上传素材"})
        path = "workflow/art-manifest.json"
        hashes = {path: _write(workspace, path, _json({"assets": assets}))}
        report = "# 已有素材交接\n\n" + "\n".join(f"- {a['usage']} {a['path']}" for a in assets) + "\n"
    path = f"workflow/{run['stage']}.md"
    hashes[path] = _write(workspace, path, report)
    return hashes


async def run_script(root: Path, workspace: Path, run: dict, tools: list, emit) -> str:
    """仅执行可确定的原型和美术交接，不构建模型或调用生图服务。"""
    if run["stage"] == "prototype":
        prepare_tool = next(t for t in tools if t.name == "prepare_project_environment")
        await prepare_tool.ainvoke({})
    hashes = await run_workspace_io(_handoff, root, workspace, run)
    if run["stage"] == "art":
        for item in run["three_recovery"]["assets"]:
            await run_workspace_io(emit, "reference_asset_copied", "已核对上传图片并转入美术交接",
                                   {"path": item["path"], "sha256": item["sha256"]})
    await run_workspace_io(emit, "three_handoff", "已用脚本核对并交接 Three.js 工程资料",
                           {"hashes": hashes, "attempt": run.get("attempt", 1)})
    return "已核对原包并生成静态清单。" if run["stage"] == "prototype" else "已校验并交接指定素材，未重新生图。"


def verify_view(workspace: Path, view: dict, result: dict, manifest: dict, frozen: dict, changed: set[str]) -> None:
    """引擎和局内材质必须由当前双端页面实际加载和使用。"""
    files = {item["path"]: item["sha256"] for item in manifest["files"]}
    received = set(view.get("received", []))
    for name, digest in three_runtime.FILES.items():
        path = three_runtime.VENDOR + "/" + name
        if files.get(path) != digest or (name.endswith(".js") and path not in received):
            raise ValueError("Three.js 本地运行模块或许可不完整：" + name)
    if not view.get("gameSurface") or view.get("textureErrors") or view.get("playerInputs", 0) < 2:
        raise ValueError("未看到活动的 Three.js 游戏画布或贴图加载失败")
    drawn = set(view.get("webglDrawn", [])) & received & changed - set(result["logo"])
    if frozen["brand"]["reskin"]:
        art = json.loads(import_runtime.plain_path(workspace, "workflow/art-manifest.json").read_bytes())
        skins = {a["path"] for a in art["assets"] if a.get("role") == "gameplay"
                 and a["path"] in drawn and files.get(a["path"]) == a["sha256"]}
        if not skins:
            raise ValueError(view["name"] + " 未见交接的新局内材质在 WebGL 实际绘制")
        result["skin"] = sorted(skins)[:5]
    result["player_inputs"] = view["playerInputs"]
    for item in frozen["assets"]:
        if files.get(item["path"]) != item["sha256"] or item["path"] not in result["logo" if item["role"] == "logo" else "skin"]:
            raise ValueError("未看到指定上传图在对应位置使用：" + item["path"])
