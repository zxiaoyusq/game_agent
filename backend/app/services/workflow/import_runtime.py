"""已有工程的隔离执行和发布暂存；原源码目录及构建脚本保持原样。"""

import asyncio
import hashlib
import json
import os
import re
import shutil
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from app.direct_network import DIRECT_ENV
from app.services import documents
from app.services.workflow import web_runner
from app.services.workflow.codex_model import stop_process
from app.services.workflow.project_imports import SKIP_DIRS, RESERVED_DIRS, storage


def import_record(workspace: Path) -> dict | None:
    """记录只从服务器存储中读取；工作区内同名文件不能改变工程身份或基线。"""
    from app.services.workflow import engine
    if (workspace.name == "workspace" and workspace.parent.name == "standalone"
            and workspace.parent.parent.parent == engine.STORE / "inputs"):
        path = workspace.parent / "import.json"
        moved = workspace.parent / "migrated-runtime-files.json"
        if moved.is_file() and path.is_file():
            # 保留原冻结清单；兼容旧副本曾把别次运行的摘要当成输入，只移除回执对应的相同字节。
            record = json.loads(path.read_bytes())
            removed = json.loads(moved.read_bytes())
            record["files"] = {name: digest for name, digest in record["files"].items()
                               if digest not in removed.get(name, ())}
            return record
    else:
        path = storage(workspace.parent.parent) / "baselines" / f"{workspace.name}.json"
    try:
        return documents.read(path)
    except FileNotFoundError:
        return None


def plain_path(workspace: Path, relative: str) -> Path:
    """宿主读取隔离进程产物前再验路径，不能跟随脚本新建的链接写到工程外。"""
    cursor = workspace
    for part in Path(relative).parts:
        if part in {"..", "/"}:
            raise ValueError("工程路径必须位于当前工作区")
        cursor /= part
        if cursor.is_symlink():
            raise ValueError("工程产物路径不能包含符号链接")
    return cursor


def npm_build(workspace: Path) -> bool:
    """没有编译脚本的纯静态工程可能直接在 dist 内维护游戏文件。"""
    package = plain_path(workspace, "package.json")
    if not package.is_file():
        return False
    data = json.loads(package.read_text(encoding="utf-8-sig"))
    return bool((data.get("scripts") or {}).get("build"))


def static_root(workspace: Path) -> bool:
    """新建的无编译网页既可以位于根目录，也可以直接位于 dist。"""
    return (workspace.parent.name == "standalone" and plain_path(workspace, "index.html").is_file()
            and not npm_build(workspace))


def build_directory(workspace: Path) -> Path:
    if import_record(workspace) or static_root(workspace):
        return plain_path(workspace, ".game-agent/build")
    return workspace / "dist"


async def prepare_browser(workspace: Path) -> dict:
    """原版基线与后续验收共用同一固定版本，独立于原工程依赖。"""
    return await execute(workspace, ["npm", "install", "--prefix", ".game-agent/browser",
        "--ignore-scripts", "--no-audit", "--no-fund", "playwright@1.63.0"], network=True, timeout=300)


async def install_project_dependencies(workspace: Path) -> dict | None:
    """原版基线与独立代码/测试副本共用锁定依赖的安装规则。"""
    manifest = plain_path(workspace, "package.json")
    if not manifest.is_file():
        return None
    package = json.loads(manifest.read_text())
    if not (package.get("dependencies") or package.get("devDependencies")):
        return None
    install = ["ci"] if (workspace / "package-lock.json").is_file() else ["install", "--package-lock=false"]
    return await execute(workspace, ["npm", *install, "--no-audit", "--no-fund"], network=True, timeout=600)


def sandbox_command(workspace: Path, args: list[str], *, network: bool = False) -> list[str]:
    """Bubblewrap 只挂载系统运行库和当前工程；子进程不能读取服务器 HOME 或 API Key。"""
    if not shutil.which("bwrap"):
        raise ValueError("工程隔离运行需要安装 bubblewrap；不会退回宿主执行")
    command = ["bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--clearenv"]
    if network:
        command += ["--share-net"]
    for path in ("/usr", "/bin", "/lib", "/lib64", "/etc/ssl", "/etc/fonts", "/etc/ld.so.cache", "/etc/resolv.conf", "/etc/hosts", "/etc/localtime"):
        if Path(path).exists():
            command += ["--ro-bind", path, path]
    command += ["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", "/home/agent",
                "--bind", str(workspace.resolve()), "/workspace", "--chdir", "/workspace",
                "--setenv", "PATH", "/usr/local/bin:/usr/bin:/bin", "--setenv", "HOME", "/home/agent",
                "--setenv", "LANG", "C.UTF-8", "--setenv", "CI", "true"]
    # clearenv 后仅补回可信常量，仍不传递宿主凭据，也不改变沙箱是否允许联网。
    for key, value in DIRECT_ENV.items():
        command += ["--setenv", key, value]
    browsers = Path(os.getenv("GAME_IMPORT_BROWSER_PATH", "/root/.cache/ms-playwright"))
    if browsers.is_dir():
        command += ["--ro-bind", str(browsers), "/opt/browsers", "--setenv", "PLAYWRIGHT_BROWSERS_PATH", "/opt/browsers"]
    browser_check = Path(__file__).resolve().parents[4] / "scripts/game-import/browser-check.mjs"
    command += ["--ro-bind", str(browser_check.parent), "/opt/game-agent"]
    return command + args


async def execute(workspace: Path, args: list[str], *, network: bool = False, timeout: int = 300) -> dict:
    """通过独立服务执行时不传网络权限，保留未配置服务时的本机隔离流程。"""
    if path := web_runner.socket_path():
        return await web_runner.execute(path, workspace, args, timeout)
    return await execute_sandbox(sandbox_command(workspace, args, network=network), timeout=timeout)


async def execute_sandbox(command: list[str], *, timeout: int) -> dict:
    """工程运行与资源解析共用隔离进程的超时、日志上限和取消清理。"""
    process = await asyncio.create_subprocess_exec(*command, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT, start_new_session=True)
    tail = bytearray()
    async def collect():
        while chunk := await process.stdout.read(8192):
            tail.extend(chunk)
            del tail[:-40000]
        await process.wait()
    try:
        await asyncio.wait_for(collect(), timeout)
    finally:
        await stop_process(process)
    return {"exit_code": process.returncode, "output": tail.decode(errors="replace"), "sandbox": "bubblewrap"}


def _node_tool_kind(path: Path) -> str | None:
    """只在 tools/ 内识别命令行入口与 Node 专用模块；普通浏览器工具照常暂存。"""
    if path.suffix.lower() not in {".js", ".mjs", ".cjs"} or path.is_symlink() or not path.is_file():
        return None
    with path.open("rb") as stream:
        header = stream.read(4096)
    if re.match(rb"^#![^\r\n]*(?:/|\s)node(?:\s|$)", header):
        return "cli"
    if re.search(rb"""\b(?:from\s+|import\s*\(?\s*|require\s*\(\s*)['"]node:""", header):
        return "module"
    return None


def _check_editor_export(workspace: Path, output_path: Path, settings: dict, record: dict) -> None:
    """编辑器源码已改动时，同包旧导出的相同字节不能作为新构建证据。"""
    from app.services.workflow.project_imports import changes_from_record
    profile = settings.get("engine_profile") or {}
    if profile.get("package_form") != "source-and-export" or not settings.get("build_command"):
        return
    output = settings["output_dir"]
    if not output:
        raise ValueError("请指定独立的 Web 构建输出目录，以区分编辑器源码与 Web 导出。")
    original = record.get("files", {})
    if f"{output}/{settings['entry']}" not in original:
        return  # 输出目录由本次构建首次产生。
    source_dirs = ("Assets/", "Packages/", "ProjectSettings/") if profile["source_engine"] == "unity" else ("assets/", "settings/")
    delta = changes_from_record(workspace, record)
    if not any(name.startswith(source_dirs) for kind in ("added", "modified", "deleted") for name in delta[kind]):
        return
    # 只拒绝可逐字节确定的旧输出；合法删除或新增文件同样属于变化，呈现效果另由浏览器验证。
    expected = {name.removeprefix(output + "/"): digest for name, digest in original.items() if name.startswith(output + "/")}
    seen = set()
    for file in output_path.rglob("*"):
        if file.is_symlink():
            raise ValueError("构建包含符号链接")
        if not file.is_file():
            continue
        relative = file.relative_to(output_path).as_posix()
        if relative not in expected:
            return
        with file.open("rb") as stream:
            if expected[relative] != hashlib.file_digest(stream, "sha256").hexdigest():
                return
        seen.add(relative)
    if seen != expected.keys():
        return
    raise ValueError("编辑器源文件已改变，但暂存的 Web 文件仍与上传包相同。请重新生成包含本次修改的 Web 导出。")


def is_validation_file(name: str) -> bool:
    """传入文件名。静态资源依赖分析与实际暂存都排除这些验收文件。"""
    return name == "import-check.mjs" or ".test." in name


def stage_build(workspace: Path, settings: dict, *, input_files: dict[str, str] | None = None,
                recovery_build: bool = False, exclude_paths: set[str] | None = None,
                optimize: Callable[[Path], dict] | None = None) -> dict:
    """把原输出复制到平台暂存目录，不改原构建路径；发布只能使用这份被验收的字节。"""
    from app.services.workflow import engine
    from app.services.workflow.artifact_privacy import RetiredArtifacts
    from app.services.workflow.publishing import (STATIC_SUFFIXES, PRIVATE_FILENAMES, is_build_companion,
                                                  is_frozen_h5_asset, is_private_unity_asset)
    source = plain_path(workspace, settings["output_dir"])
    entry = plain_path(source, settings["entry"])
    if not entry.is_file():
        raise ValueError(f"原构建入口不存在：{settings['output_dir']}/{settings['entry']}；请检查导入时的输出目录")
    parent = plain_path(workspace, ".game-agent")
    parent.mkdir(exist_ok=True)
    record = import_record(workspace) or {}
    original_files = record.get("files", {})
    retired = RetiredArtifacts.load(engine.STORE)
    # 静态原包直接从根目录暂存。新增的项目工具随工程 ZIP 交付，不混入浏览器运行包。
    # 原包本身占用 tools/ 时保留浏览器工具，已导出的 Node 命令行工具包再次导入仍保持私有。
    skip_new_tools = not settings["output_dir"] and not any(name.startswith("tools/") for name in original_files)
    temporary = parent / ("build-" + uuid4().hex)
    temporary.mkdir()
    try:
        total = 0
        companions = 0
        copied = 0
        skipped_suffixes = {}
        for directory, dirs, files in os.walk(source, followlinks=False):
            folder = Path(directory)
            dirs[:] = [name for name in dirs if name not in SKIP_DIRS | RESERVED_DIRS | {"tests", "test"} and not name.startswith(".")]
            if any((folder / name).is_symlink() for name in dirs):
                raise ValueError("构建包含符号链接目录")
            if skip_new_tools and folder == source and "tools" in dirs:
                dirs.remove("tools")
            parts = folder.relative_to(source).parts
            if not settings["output_dir"] and parts[:1] == ("tools",):
                node_tools = {name: _node_tool_kind(folder / name) for name in files}
                has_web_code = any(not kind and Path(name).suffix.lower() in {".html", ".htm", ".js", ".mjs", ".cjs", ".css"}
                                   for name, kind in node_tools.items())
                if len(parts) > 1 and "cli" in node_tools.values() and not has_web_code:
                    # 纯命令行目录的配置随源码交付。子目录独立判断，避免吞掉单独维护的浏览器工具。
                    continue
                files = [name for name, kind in node_tools.items() if kind is None]
            for name in files:
                path = folder / name
                if path.is_symlink():
                    raise ValueError("构建包含符号链接")
                # 只读试玩只暂存冻结的游戏输入，后写的机器报告也不能混进网页。
                if input_files is not None and path.relative_to(workspace).as_posix() not in input_files:
                    continue
                # 独立验收可以增补脚本，但这些脚本不能成为玩家运行包的一部分。
                if exclude_paths and path.relative_to(workspace).as_posix() in exclude_paths:
                    continue
                if (is_validation_file(name) or name.lower() in PRIVATE_FILENAMES
                        or (recovery_build and parts == ("scripts",) and name == "motion-check.mjs"
                            and "scripts/motion-check.mjs" not in original_files)
                        or (name.startswith(".") and name.lower() != ".htaccess")):
                    continue
                relative = path.relative_to(source)
                suffix = path.suffix.lower()
                companion = is_build_companion(path)
                if companion:
                    # 独立输出目录保留随包配置；根目录构建只保留原工程已登记的随附文件。
                    if not settings["output_dir"] and path.relative_to(source).as_posix() not in original_files:
                        continue
                elif (suffix not in STATIC_SUFFIXES and not is_private_unity_asset(record, relative)
                      and not is_frozen_h5_asset(record, source, path)):
                    skipped_suffixes[suffix] = skipped_suffixes.get(suffix, 0) + 1
                    continue
                if retired.matches_file(relative.as_posix(), path):
                    continue
                if companion:
                    companions += 1
                copied += 1
                total += path.stat().st_size
                if total > 500_000_000:
                    raise ValueError("已有工程的网页发布包超过 500 MB")
                target = temporary / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, target)
        if settings["entry"] != "index.html":
            shutil.copyfile(temporary / settings["entry"], temporary / "index.html")
        _check_editor_export(workspace, source, settings, record)
        package = {}
        if optimize:
            # 仅在工作副本完成转换，其后的原子替换、预览和验收共用这批字节。
            summary = optimize(temporary)
            copied -= summary["pruned_count"]
            total -= summary["pruned_bytes"] + summary["saved_bytes"]
            package["package"] = summary
        target = plain_path(parent, "build")
        if target.exists():
            shutil.rmtree(target)
        temporary.rename(target)
        return {"docroot": ".game-agent/build", "copied_files": copied, "bytes": total,
                "private_companions": companions, "excluded_extensions": skipped_suffixes, **package}
    finally:
        if temporary.exists():
            shutil.rmtree(temporary)


def runtime_source_snapshot(workspace: Path) -> dict[str, str]:
    """逐字节核对本次副本的起始文件；只排除允许新增的报告和平台证据。"""
    from app.services.workflow.standalone import input_hashes
    from app.services.workflow.artifact_privacy import RetiredArtifacts
    record = import_record(workspace)
    if not record:
        raise ValueError("只读试玩缺少冻结的原工程清单")
    original = RetiredArtifacts.load_current().game_inputs(record["files"])
    # workflow、evidence 等平台目录由冻结规则排除；新写的 docs 报告也不属于原游戏。
    inputs = {name: digest for name, digest in input_hashes(workspace).items() if name in original
              or not (name.startswith("docs/") and Path(name).suffix.lower() in {".md", ".json"})}
    if inputs != original:
        raise ValueError("只读试玩的游戏文件发生变化，请保留原件后重新检查")
    return inputs


async def inspect_static_runtime(workspace: Path, settings: dict, entries: list[str]) -> dict:
    """原包无测试脚本也可以在隔离浏览器中加载；本检查只产出运行证据。"""
    from app.services.workflow.project_imports import relative_path
    from app.services.workflow.publishing import build_manifest
    from app.services.workflow.workspace import fingerprint_snapshot
    inputs = runtime_source_snapshot(workspace)
    targets = list(dict.fromkeys([settings["entry"], *(relative_path(entry) for entry in entries)]))
    staging = stage_build(workspace, settings, input_files=inputs)
    build = build_directory(workspace)
    for entry in targets:
        page = plain_path(build, entry)
        if page.suffix.lower() not in {".html", ".htm"} or not page.is_file():
            raise ValueError(f"只读试玩入口必须是构建中的 HTML 文件：{entry}")
    # 原包可能引用在线宿主 SDK；实测请求及失败记录写入报告。正式发布继续检查离线引用。
    manifest = build_manifest(workspace, validate_links=False, include_companions=True)
    for item in manifest["files"]:
        name = settings["entry"] if item["path"] == "index.html" else item["path"]
        source_name = (Path(settings["output_dir"]) / name).as_posix()
        if inputs.get(source_name) != item["sha256"]:
            raise ValueError("暂存文件与冻结的游戏输入不一致：" + source_name)
    results = []
    for entry in targets:
        report_path = f"evidence/runtime-{uuid4().hex}.json"
        report_file = plain_path(workspace, report_path)
        plan = {"mode": "runtime", "entry": entry, "report": report_path}
        status = await execute(workspace, ["node", "/opt/game-agent/browser-check.mjs", json.dumps(plan)])
        report = json.loads(report_file.read_bytes()) if report_file.is_file() else {}
        views = report.get("views", [])
        passed = (status["exit_code"] == 0 and report.get("passed") is True
                  and {view["name"] for view in views if view["status"] == 200} == {"desktop", "mobile"})
        results.append({"entry": entry, "passed": passed, "report": report_path if report else None,
                        "views": views, "output": status["output"][-1500:]})
    return {"command": "import:runtime", "exit_code": 0 if all(item["passed"] for item in results) else 1,
            "source_before": fingerprint_snapshot(inputs), "source_after": fingerprint_snapshot(runtime_source_snapshot(workspace)),
            "build_sha256": manifest["sha256"], "original_files": len(inputs), "staging": staging, "entries": results,
            "changed_paths": [item["report"] for item in results if item["report"]]}


def _matches_import(workspace: Path, files: dict) -> bool:
    """沿用旧的首次基线规则，所有已登记的原文件必须在场且字节一致。"""
    for name, digest in files.items():
        file = plain_path(workspace, name)
        if not file.is_file():
            return False
        with file.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                return False
    return True


def _applied_writeback(workspace: Path, project_id: str, originals: dict) -> dict | None:
    """从当前源码逐份倒推私有回执，确认每个原始文件的差异都来自已提交的回写。"""
    from app.services.workflow import standalone, unity_writeback
    from app.services.workflow.workspace import fingerprint_snapshot

    latest = unity_writeback.latest(project_id)
    if not latest or latest.get("project_id") != project_id:
        return None
    current = standalone.input_hashes(workspace)
    if fingerprint_snapshot(current) != latest["tree_after"]:
        return None
    receipt = latest
    previous = None
    visited = set()
    while receipt and receipt["id"] not in visited:
        visited.add(receipt["id"])
        # artifact 从项目私有路径核验提交状态与附件摘要，项目内自称成功的报告不参与。
        file = unity_writeback.artifact(project_id, receipt["id"], "report.json")
        report = json.loads(file.read_bytes())
        if (report.get("status") != "verified" or report.get("project_id") != project_id or report.get("id") != receipt["id"]
                or report.get("tree_after") != receipt["tree_after"] or report.get("tree_before") != receipt["tree_before"]):
            return None
        for name, item in report["changes"].items():
            if current.get(name) != item["after"]:
                return None
            if item["before"] is None:
                current.pop(name, None)
            else:
                current[name] = item["before"]
        if fingerprint_snapshot(current) != receipt["tree_before"]:
            return None
        if all(current.get(name) == digest for name, digest in originals.items()):
            return latest
        if previous is None:
            records = (documents.read(path) for path in documents.paths(file.parent.parent, "*/receipt.json"))
            previous = sorted((r for r in records if r.get("status") == "applied" and r.get("project_id") == project_id),
                              key=lambda r: r["applied_at"], reverse=True)
        expected_tree, latest_time = receipt["tree_before"], receipt["applied_at"]
        receipt = next((r for r in previous if r["tree_after"] == expected_tree
                        and r["id"] not in visited and r["applied_at"] <= latest_time), None)
    return None


def _restore_original(root: Path, temporary: Path, project_id: str, record: dict) -> Path:
    """私有临时根目录复用完整导入流程，真实项目的清单、依赖、构建目录和预览均不参与。"""
    from app.services.workflow import project_imports

    source = record["source_import"]
    selection = {key: source[key] for key in project_imports.ProjectImport.model_fields if key in source}
    options = project_imports.ProjectImport.model_validate(selection)
    upload = storage(root) / options.upload_id
    upload_record = documents.read(upload / "record.json")
    if upload_record["upload_id"] != options.upload_id or upload_record["sha256"] != source["sha256"]:
        raise ValueError("原工程上传回执与冻结的项目基线不一致")
    # 原上传只供宿主导入器读取。沙箱中只挂载下方展开的 games/<id>，看不到私有上传存储。
    private_store = storage(temporary)
    material = private_store / options.upload_id
    material.mkdir(parents=True)
    (material / "source.zip").symlink_to((upload / "source.zip").resolve())
    documents.write(material / "record.json", upload_record)
    original = temporary / "games" / project_id
    original.mkdir(parents=True)
    project_imports.materialize(temporary, upload_record["owner"], selection, original, project_id)
    restored = import_record(original)
    if not restored or restored["files"] != record["files"] or not _matches_import(original, record["files"]):
        raise ValueError("从上传包恢复的文件与原工程基线不一致")
    return original


def _archive_baseline(source: Path, destination: Path) -> None:
    """只归档原版浏览器证据；保留改版验收自己的 import-* 原名及后续测试状态。"""
    evidence = plain_path(source, "evidence")
    target = plain_path(destination, "evidence")
    target.mkdir(exist_ok=True)
    for file in evidence.glob("import-*"):
        original = plain_path(evidence, file.name)
        archived = plain_path(target, "baseline-" + file.name)
        if original.is_file():
            shutil.copyfile(original, archived)


async def _measure_original(workspace: Path, settings: dict, *, minimal: bool = False,
                            package_resources: list[dict] | None = None) -> dict:
    """最小基线只核对可构建的入口和真实文件，完整基线还要执行单测及浏览器检查。"""
    steps = []
    installed = await install_project_dependencies(workspace)
    if installed:
        steps.append(installed)
        if installed["exit_code"]:
            return {"ready": False, "steps": steps}
    if settings.get("build_command"):
        result = await execute(workspace, ["npm", "run", "build"])
        steps.append(result)
        if result["exit_code"]:
            return {"ready": False, "steps": steps}
    has_node_tests = any((workspace / name).is_dir() for name in ("test", "tests")) or any(workspace.glob("*.test.*"))
    if not minimal and (settings.get("test_command") or has_node_tests):
        args = ["npm", "test"] if settings.get("test_command") else ["node", "--test"]
        result = await execute(workspace, args)
        steps.append(result)
        if result["exit_code"]:
            return {"ready": False, "steps": steps}
    staging = stage_build(workspace, settings)
    from app.services.workflow.publishing import build_manifest
    manifest = build_manifest(workspace, validate_links=False, include_companions=True)
    if minimal:
        return {"ready": False, "development_ready": True, "mode": "minimal", "steps": steps,
                "staging": staging, "build_sha256": manifest["sha256"], "file_count": manifest["file_count"]}
    installed = await prepare_browser(workspace)
    steps.append(installed)
    if installed["exit_code"]:
        return {"ready": False, "steps": steps, "staging": staging}
    command = ["node", "/opt/game-agent/browser-check.mjs"]
    if package_resources is not None:
        command.append(json.dumps({"resources": package_resources}))
    smoke = await execute(workspace, command)
    steps.append(smoke)
    if smoke["exit_code"] not in {0, 20}:
        return {"ready": False, "steps": steps, "staging": staging,
                "browser_report": "evidence/import-browser.json"}

    report = json.loads(plain_path(workspace, "evidence/import-browser.json").read_text())
    warnings = [{"viewport": view["name"], **warning} for view in report["views"] for warning in view.get("warnings", [])]
    return {"ready": smoke["exit_code"] == 0, "development_ready": True,
              "warnings": warnings, "browser_report": "evidence/baseline-import-browser.json",
              "staging": staging, "steps": steps, "build_sha256": manifest["sha256"], "file_count": manifest["file_count"]}


async def prepare_environment(root: Path, workspace: Path, project_id: str, settings: dict, *, mode: str = "auto",
                              private_package: bool = False) -> dict:
    """首次核验原版；合法回写后的项目从绑定的原上传重建基线，恢复则复用已归档的证据。"""
    from app.services.workflow import standalone
    from app.services.workflow.workspace import fingerprint_snapshot

    baseline = storage(root) / "baselines" / f"{project_id}.json"
    record = documents.read(baseline)
    if mode not in {"auto", "minimal", "full"}:
        raise ValueError("原工程运行基线仅支持 auto、minimal、full")
    # 轻量检查永远不能覆盖正式运行证据；明确要求全量复核时不得直接返回旧成功。
    minimal = mode == "minimal"
    key = "minimal_baseline" if minimal else "runtime_baseline"
    if mode != "full" and record.get(key) and (minimal or record[key].get("private_package", False) == private_package):
        return record[key]
    # 原型与改版按同一离线依赖规则验收，不能把含降级项的基线沿用到公开发布流程。
    resources = None
    if private_package and not minimal:
        from app.services.workflow.web_resources import original_package_resources
        resources = await asyncio.to_thread(original_package_resources, root, settings)
    if await asyncio.to_thread(_matches_import, workspace, record["files"]):
        result = await _measure_original(workspace, settings, minimal=minimal, package_resources=resources)
        if not minimal and result.get("development_ready"):
            _archive_baseline(workspace, workspace)
    else:
        receipt = await asyncio.to_thread(_applied_writeback, workspace, project_id, record["files"])
        if receipt is None:
            raise ValueError("原工程已修改，不能再声称建立原版运行基线；请重新创建导入项目")
        # 独立服务只映射已批准的工作目录。临时根还包含上传回执，仅交给沙箱下层的 games/<项目>。
        parent = None
        if web_runner.socket_path():
            parent = storage(root).parent / "inputs"
            parent.mkdir(exist_ok=True)
        with TemporaryDirectory(prefix="import-original-baseline-", dir=parent) as temp:
            original = await asyncio.to_thread(_restore_original, root, Path(temp), project_id, record)
            result = await _measure_original(original, record["source_import"], minimal=minimal, package_resources=resources)
            # 检查期间若有人改了游戏，保留现有证据；不要把这次检查挂到另一个版本上。
            current = await asyncio.to_thread(standalone.input_hashes, workspace)
            if fingerprint_snapshot(current) != receipt["tree_after"]:
                raise ValueError("原版基线验证期间当前工程发生变化，请核对后重试")
            if not minimal and (original / "evidence/import-browser.json").is_file():
                _archive_baseline(original, workspace)
                result["browser_report"] = "evidence/baseline-import-browser.json"
            else:
                result.pop("browser_report", None)
            result.update(baseline_origin="immutable_upload", upload_sha256=record["source_import"]["sha256"],
                          writeback_id=receipt["id"])
    if result.get("development_ready"):
        if resources is not None:
            result["private_package"] = True
        # 替换完整的 JSON，崩溃或取消后仍能读取原有基线并重试。
        documents.write(baseline, {**record, key: result})
    return result
