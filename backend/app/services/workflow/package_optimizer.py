"""静态 H5 的包体工具。清单只授权处理特定字节，构建和原件始终分开。"""

import hashlib
import json
from fnmatch import fnmatchcase
from pathlib import Path
from tempfile import NamedTemporaryFile

from langchain_core.tools import tool
from pydantic import BaseModel, ConfigDict, Field

from app.services.workflow import import_runtime
from app.services.workflow.art_processing import IMAGE_FORMATS
from app.services.workflow.import_archive import relative_path
from app.services.workflow.package_images import optimize_image
from app.services.workflow.verification_policy import run_only
from app.services.workflow.workspace import source_snapshot
from app.services.workflow.package_audit import audit_assets

PLAN = "tests/h5-package.json"
BAKE = "scripts/package-bake.mjs"


class PackagePlan(BaseModel):
    """工具签收后冻结图片内容，后续改图只能重新选择，不能沿用旧结论。"""

    model_config = ConfigDict(extra="forbid", strict=True)
    version: int = 1
    runtime: dict[str, str]
    remove: dict[str, str]
    compress: dict[str, str]
    quality: int = Field(ge=1, le=100)
    lossless: bool
    bake: str | None = None


def _digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def plan_digest(run: dict) -> str | None:
    """仅本阶段工具和已确认的上游可以授权精简，上传同名文件不触发处理。"""
    for event in reversed(run.get("events", [])):
        if event["type"] == "package_plan_saved":
            return event["data"]["sha256"]
    return run.get("package_plan_sha256")


def _select(files: dict, patterns: list[str]) -> set[str]:
    """通配符只匹配最后一段文件名，避免把同名的多级目录全部选中。"""
    images = {p for p in files if Path(p).suffix.lower() in IMAGE_FORMATS and not p.startswith(("tests/", "test/"))}
    if len(patterns) > 2048:
        raise ValueError("单次最多指定 2048 条图片路径，请使用文件名通配符")
    selected = set()
    for pattern in patterns:
        name = relative_path(pattern)
        if "*" in name:
            folder, _, mask = name.rpartition("/")
            if "*" in folder or "**" in mask:
                raise ValueError("仅文件名支持单层 * 匹配")
            matches = {p for p in images if p.rpartition("/")[0] == folder and fnmatchcase(p.rpartition("/")[2], mask)}
        else:
            matches = {name} & images
        if not matches:
            raise ValueError("未匹配任何图片 " + name)
        selected.update(matches)
    return selected


def _summary(audit: dict) -> dict:
    """保留大户、数量和风险提示，避免大包清单占满模型上下文。"""
    result = {k: audit[k] for k in ("largest", "by_type", "candidate_bytes", "reasons")}
    for key in ("candidates", "unconfirmed", "duplicates", "referenced"):
        result[key + "_count"] = len(audit[key])
        if key == "duplicates":
            result[key] = [{**group, "paths": group["paths"][:5]} for group in audit[key][:5]]
        else:
            result[key] = audit[key][:12]
    return result


def _previous_plan(path: Path) -> PackagePlan:
    """仅在主动重新登记时识别既有清单，绝不从上传件直接读取待删或待压缩路径。"""
    if path.is_file() and path.stat().st_size <= 8_000_000:
        try:
            old = PackagePlan.model_validate_json(path.read_bytes())
            if old.version == 1:
                return old
        except ValueError:
            pass
    raise ValueError(f"{PLAN} 已有非本工具文件，不能覆盖")


def inspect_package(workspace: Path, run: dict, runtime_images: list[str], *, compress: list[str] | None = None,
                    prune: bool = False, quality: int = 84, lossless: bool = False, emit=None) -> dict:
    """只读时不写工程。显式保存时把交叉检查结果与源码一起交给下一阶段。"""
    files = source_snapshot(workspace)
    sizes = {name: import_runtime.plain_path(workspace, name).stat().st_size for name in files}
    selected = _select(files, runtime_images)
    protected = set(run["source_import"].get("preserve_paths", []))
    baked = any(e["type"] == "package_assets_baked" for e in run.get("events", []))
    path = import_runtime.plain_path(workspace, PLAN)
    if emit is not None and path.exists():
        previous = _previous_plan(path)
        # 重导入时只识别内容一致的预处理脚本，待排除图片始终从当前运行代码重新核实。
        baked = bool(baked or (previous.bake and previous.bake == files.get(BAKE)))
    scanned = {p: n for p, n in sizes.items() if p != BAKE or not baked or BAKE in protected}
    audit = audit_assets(workspace, scanned, declared=selected, observed=protected)
    result = {"bytes": sum(sizes.values()), "count": len(files), **_summary(audit)}
    if emit is None:
        return result
    targets = _select(files, compress or [])
    if targets.intersection(protected) or PLAN in protected:
        raise ValueError("请保留用户指定的原始文件")
    if targets - selected:
        raise ValueError("压缩对象须列入 runtime_images 清单")
    if prune and not selected:
        raise ValueError("精简需要显式提供完整运行图片清单")
    if len(targets) > 256 or sum(sizes[p] for p in targets) > 128_000_000:
        raise ValueError("单次压缩最多选择 256 张、128 MB，请优先选择体积大的图片")
    # 保存哈希绑定的清单，测试阶段继承本轮已签收版本。
    plan = PackagePlan(runtime={p: files[p] for p in sorted(selected)},
                       remove={p: files[p] for p in audit["candidates"] if prune and p not in protected},
                       compress={p: files[p] for p in sorted(targets)}, quality=quality, lossless=lossless,
                       bake=files.get(BAKE) if baked and BAKE not in protected else None)
    payload = plan.model_dump_json(indent=2).encode()
    if len(payload) > 8_000_000:
        raise ValueError("优化清单超过 8 MB，请缩小选择范围")
    path.parent.mkdir(exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete_on_close=False) as temp:
        temp.write(payload)
        temp.close()
        Path(temp.name).replace(path)
    receipt = {"path": PLAN, "sha256": hashlib.sha256(payload).hexdigest(),
               "prune_count": len(plan.remove), "compress_count": len(plan.compress), "runtime_count": len(selected)}
    emit("package_plan_saved", "已登记运行包优化范围，工程原图保留", receipt)
    return {**result, "plan": receipt}


def apply_package(workspace: Path, root: Path, run: dict) -> dict:
    """只在新建的暂存目录重新检查并转换。构建失败由外层丢弃整个临时目录。"""
    summary = {"pruned_count": 0, "pruned_bytes": 0, "compressed_count": 0, "saved_bytes": 0,
               "profile": "保守保留", "reasons": []}
    digest = plan_digest(run)
    if not digest:
        return summary
    path = import_runtime.plain_path(workspace, PLAN)
    payload = path.read_bytes() if path.is_file() and path.stat().st_size <= 8_000_000 else b""
    if hashlib.sha256(payload).hexdigest() != digest:
        if run_only(run):
            summary["reasons"].append("旧减包清单已变动，保留当前工程文件")
            return summary
        raise ValueError("运行包清单变动，请重新调用 optimize_game_assets")
    plan = PackagePlan.model_validate_json(payload)
    protected = set(run["source_import"].get("preserve_paths", []))
    if protected.intersection(plan.remove.keys() | plan.compress.keys()):
        raise ValueError("运行包优化范围包含受保护文件")
    # 续做换图或调整脚本后，旧减包范围可能失效。任何删改前先确定整份方案仍能应用。
    if run_only(run):
        inputs = dict(plan.runtime)
        if plan.bake:
            inputs[BAKE] = plan.bake
        for name, expected in inputs.items():
            file = import_runtime.plain_path(root, name)
            if not file.is_file() or _digest(file) != expected:
                summary["reasons"].append("旧减包方案引用的文件已更新，按现有工程打包")
                return summary
    # 离线抠图脚本引用的母版不属于运行依赖。脚本只随完整工程交付。
    if plan.bake and BAKE not in protected:
        script = import_runtime.plain_path(root, BAKE)
        if not script.is_file() or _digest(script) != plan.bake:
            raise ValueError("离线处理脚本有变化，请重新检查包体清单")
        script.unlink()
        summary.update(pruned_count=1, pruned_bytes=(workspace / BAKE).stat().st_size)
    sizes = {p.relative_to(root).as_posix(): p.stat().st_size for p in root.rglob("*") if p.is_file()}
    for name, sha in plan.runtime.items():
        if name not in sizes or _digest(import_runtime.plain_path(root, name)) != sha:
            raise ValueError("运行图片缺失或已变化，请更新清单 " + name)
    # 再次扫描实际运行脚本，包括原包保留的 tools/ 网页。仅离线脚本需要的母版随工程交付。
    audit = audit_assets(root, sizes, declared=set(plan.runtime), observed=protected, include_tools=True)
    summary.update(profile="无损" if plan.lossless else f"WebP Q{plan.quality}，PNG 无损", reasons=audit["reasons"])
    for name in audit["candidates"]:
        if name not in plan.remove:
            continue
        file = import_runtime.plain_path(root, name)
        if _digest(file) == plan.remove[name]:
            file.unlink()
            summary["pruned_count"] += 1
            summary["pruned_bytes"] += sizes[name]
    for name in plan.compress:
        file = import_runtime.plain_path(root, name)
        data, meta = optimize_image(file.read_bytes(), file.suffix, quality=plan.quality, lossless=plan.lossless)
        if meta["changed"]:
            file.write_bytes(data)
            summary["compressed_count"] += 1
            summary["saved_bytes"] += sizes[name] - len(data)
        elif meta.get("reason") and len(summary["reasons"]) < 10:
            summary["reasons"].append(name + " " + meta["reason"])
    return summary


def stage_for_run(workspace: Path, run: dict, **options) -> dict:
    """仅制作运行启用优化。原始输入核对、只读试玩与历史运行不改变构建逻辑。"""
    if run.get("package_policy") == "h5-v1" and not run.get("runtime_only"):
        options["optimize"] = lambda temporary: apply_package(workspace, temporary, run)
    return import_runtime.stage_build(workspace, run["source_import"], **options)


def package_tools(workspace: Path, run: dict, emit, current_run) -> list:
    """读写权限与导入阶段一致，测试只能清点，不能重新指定精简范围。"""
    @tool
    def analyze_package_size(runtime_images: list[str] | None = None) -> str:
        """只读盘点包体、动态依赖和大图。runtime_images 是运行图片路径列表，文件名可用单层 *。"""
        result = inspect_package(workspace, current_run(), runtime_images or [])
        return json.dumps(result, ensure_ascii=False)

    @tool
    def optimize_game_assets(runtime_images: list[str], compress: list[str] | None = None, prune: bool = False,
                             quality: int = 84, lossless: bool = False) -> str:
        """保存运行包方案到 tests/h5-package.json。runtime_images 列全在用的 public/assets/、public/baked/ 图片和压缩对象，文件名支持 *。prune 仅排除已核实闲置的 public/assets/ 图片。compress 选同尺寸 WebP 或无损 PNG，原图不动。改图后重调，再 build 验收。"""
        result = inspect_package(workspace, current_run(), runtime_images, compress=compress, prune=prune,
                                 quality=quality, lossless=lossless, emit=emit)
        return json.dumps(result, ensure_ascii=False)

    @tool
    async def bake_game_assets(quality: int = 84) -> str:
        """把运行时抠图、切图提前烘焙。先写 scripts/package-bake.mjs，默认导出无参异步函数，在断网同源空白页返回 {英文数字横线下划线的文件名: canvas或Image或PNG数据URL}。最多128张，自动输出 public/baked/文件名.webp。之后更新代码并用 optimize_game_assets 登记。"""
        from app.services.workflow.package_bake import bake_assets
        result = await bake_assets(workspace, current_run(), emit, quality=quality)
        return json.dumps(result, ensure_ascii=False)

    tools = [analyze_package_size]
    # 用户仍可要求减包。取消强制测试不应顺带禁用制作工具。
    if (run_only(run) and run["stage"] == "code") or (
            run["stage"] in {"art", "code"} and run.get("verification") not in {"basic", "none"}):
        tools.append(optimize_game_assets)
        if run["stage"] == "code" and not run.get("motion_required"):
            tools.append(bake_game_assets)
    return tools
