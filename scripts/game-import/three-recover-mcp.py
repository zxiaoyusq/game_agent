"""通过 MCP 复用上传工程和既有图片，可独立用于跟踪项目、核对和下载。没有本地游戏编写步骤。"""

import argparse
import asyncio
from collections import Counter
import hashlib
import io
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile

from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
import httpx


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--project-id", help="已有三维恢复管线，默认只跟踪")
    source.add_argument("--upload-id", help="当前调用方已上传的静态 H5 ZIP 回执")
    source.add_argument("--zip", type=Path, help="本机静态 H5 工程 ZIP，检查摘要后上传或复用回执")
    parser.add_argument("--name", help="新项目名")
    parser.add_argument("--brief", help="原始需求，须明确基于上传工程重构")
    parser.add_argument("--request-id", help="新项目或返修的幂等编号，重试沿用原编号")
    parser.add_argument("--revision-brief", help="明确启动已有工程的定向返修，只执行开发和双端验收")
    parser.add_argument("--art-run-id", help="已生成目标美术的运行编号，按文件名选唯一的目标图")
    parser.add_argument("--reference", action="append", default=[], help="已上传的参考资料路径，可重复")
    parser.add_argument("--preserve", action="append", default=[], help="必须原样保留的素材路径，可重复")
    parser.add_argument("--root", help="ZIP 内工程根相对路径，默认自动选择唯一入口")
    parser.add_argument("--start", action="store_true", help="明确启动匹配的四阶段草稿，不自动发布")
    parser.add_argument("--wait", action="store_true", help="跟踪至完成、暂停或失败")
    parser.add_argument("--output", type=Path, help="交付后将两个校验通过的 ZIP 存入目录")
    parser.add_argument("--evidence", action="store_true", help="同时下载验收报告与双端实操原图")
    args = parser.parse_args()
    if not args.project_id and not (args.name and args.brief and args.request_id):
        parser.error("建项需要 --name、--brief 和 --request-id")
    if args.project_id and (args.start or args.art_run_id or args.reference or args.preserve
                            or args.root is not None or args.name or args.brief):
        parser.error("跟踪已有项目不接受启动或修改参数")
    if args.revision_brief is not None and not (args.project_id and args.request_id and args.revision_brief.strip()):
        parser.error("定向返修需要 --project-id、--request-id 和非空的 --revision-brief")
    if args.evidence and not args.output:
        parser.error("--evidence 需要 --output 指定保存目录")
    if args.request_id and not re.fullmatch(r"[A-Za-z0-9_.:-]{1,115}", args.request_id):
        parser.error("请求编号须为 1 至 115 个字母、数字或 _ . : -")
    return args


async def call(client, tool, **payload):
    result = await client.call_tool(tool, payload, raise_on_error=False)
    if result.is_error:
        raise ValueError(tool + " 调用未成功，" + result.content[0].text[:240])
    return result.data


async def artifacts(client, run_id, **options):
    offset = 0
    while True:
        page = await call(client, "query_artifacts", run_id=run_id, offset=offset, limit=50, **options)
        for item in page["items"]:
            yield item
        if not page["has_more"]:
            return
        offset = page["next_offset"]


async def download(http, endpoint, run_id, item):
    # 认证头仅发给配置中的 MCP 主机与当前工单，禁用跨站重定向。
    url = endpoint + "/artifacts/" + run_id + "/" + item["id"]
    if item["download_url"] != url:
        raise ValueError("下载地址与当前 MCP 工单不一致")
    data = (await http.get(url)).raise_for_status().content
    if len(data) != item["size"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
        raise ValueError("产物长度或 SHA-256 不符")
    return data


async def upload(client, endpoint, kind, filename, data):
    """按摘要去重。临时票据只发送给当前 MCP 的固定上传入口，不附带长期认证头。"""
    digest = hashlib.sha256(data).hexdigest()
    info = await call(client, "get_upload_info", kind=kind, temporary_upload=True, filename=filename,
                      size_bytes=len(data), sha256=digest)
    receipt = info.get("matched_upload")
    if not receipt:
        expected = endpoint + ("/projects/upload" if kind == "project" else "/references/upload")
        if info["url"] != expected or info["sha256"] != digest or info["size_bytes"] != len(data):
            raise ValueError("上传入口或文件信息与本次申请不一致")
        headers = {"Content-Type": "application/octet-stream", "X-MCP-Upload": info["upload_headers"]["X-MCP-Upload"]}
        params = {key: info[key] for key in ("filename", "request_id")}
        async with httpx.AsyncClient(timeout=180, trust_env=False, follow_redirects=False) as sender:
            response = await sender.post(expected, params=params, content=data, headers=headers)
            receipt = response.raise_for_status().json()
    if receipt["sha256"] != digest or receipt["bytes"] != len(data):
        raise ValueError("上传文件与回执不一致")
    return receipt["upload_id" if kind == "project" else "reference_path"]


async def reuse_art(client, http, endpoint, run_id):
    """只取工厂已生成的唯一一组图，沿用服务端文件名和字节。多版本不猜测。"""
    chosen = {}
    async for item in artifacts(client, run_id, generated_images_only=True):
        name = item["name"]
        if Path(name).suffix.lower() not in {".webp", ".png", ".jpg"}:
            continue
        for role, pattern in (("logo", "logo|标志"), ("gameplay", "tile|ground|texture|gameplay|地面|贴图")):
            if re.search(pattern, name, re.I):
                if role in chosen or item in chosen.values():
                    raise ValueError("已有图片用途不唯一，改用 --reference 指定所需回执")
                chosen[role] = item
    if not chosen:
        raise ValueError("本轮没有可直接复用的生成图")
    refs = []
    for item in chosen.values():
        data = await download(http, endpoint, run_id, item)
        refs.append(await upload(client, endpoint, "reference", item["name"], data))
    return refs


def validate_project(project):
    plan = project.get("production_plan") or {}
    if plan.get("template_id") != "three-web-recovery" or plan.get("auto_publish") is not False:
        raise ValueError("未匹配独立 Three.js 恢复草稿，未启动。项目编号 " + project.get("id", "无"))
    if (project.get("model_provider"), project.get("model_id")) != ("api-key", "gpt-6.2-sol"):
        raise ValueError("项目模型不符，未启动")


async def create(client, http, endpoint, args):
    upload_id = args.upload_id
    if args.zip:
        if args.zip.suffix.lower() != ".zip" or not args.zip.is_file() or args.zip.stat().st_size > 500_000_000:
            raise ValueError("请指定不超过 500 MB 的工程 ZIP")
        upload_id = await upload(client, endpoint, "project", args.zip.name, args.zip.read_bytes())
    # 入口不唯一时不能擅自选一款游戏或示例，先列出服务端识别的候选目录。
    source = await call(client, "inspect_project_import", upload_id=upload_id, project_root=args.root)
    if source.get("needs_root"):
        raise ValueError("请用 --root 选择工程目录，候选为 " + json.dumps(source["candidates"][:12], ensure_ascii=False))
    if source.get("engine") != "static-web" or not source.get("importable"):
        raise ValueError("当前入口未识别为可导入的静态 H5 工程")
    refs = args.reference.copy()
    if args.art_run_id:
        refs.extend(await reuse_art(client, http, endpoint, args.art_run_id))
    project = await call(client, "create_project", name=args.name, brief=args.brief, request_id=args.request_id,
                         model_provider="api-key", model_id="gpt-6.2-sol", references=refs,
                         source_import={"upload_id": upload_id, "project_root": source["project_root"],
                                        "preserve_paths": args.preserve})
    validate_project(project)
    if args.start and project["pipeline"]["status"] == "draft":
        await call(client, "start_pipeline", project_id=project["id"], request_id=args.request_id + "-start")
    return project["id"]


async def metrics(client, run_id):
    """只统计服务器事件，模型完成数包含已记录的委派调用，读取和轮询不计为生成。"""
    cursor, counts = 0, Counter()
    while True:
        page = await call(client, "get_run", run_id=run_id, after_event=cursor, event_limit=50)
        for event in page["events"]:
            kind = event["type"]
            if kind in {"model_completed", "model_error", "image_generated", "tool_error"}:
                counts[kind] += 1
            elif kind == "tool_started" and (event.get("data") or {}).get("tool") == "grep":
                counts["grep"] += 1
        if not page["has_more_events"]:
            return {key: counts[key] for key in ("model_completed", "model_error", "image_generated", "grep", "tool_error")}
        cursor = page["next_event_cursor"]


def save_checked(target, data):
    """只落盘已核验的原始内容。支持重复下载，拒绝覆盖其他版本。"""
    if target.exists():
        if target.is_symlink() or target.read_bytes() != data:
            raise ValueError("已有不同文件，不覆盖 " + target.name)
    else:
        with target.open("xb") as stream:
            stream.write(data)


async def save_evidence(client, http, endpoint, run_id, output):
    """按本轮通过的浏览器回执取图。旧重试的同名截图不进入交付。"""
    items = {item["path"]: item async for item in artifacts(client, run_id)}
    report = items.get("evidence/import-browser.json")
    if not report:
        raise ValueError("缺少本次简测回执")
    raw = await download(http, endpoint, run_id, report)
    data = json.loads(raw)
    views = data.get("views", [])
    if data.get("passed") is not True or len(views) != 2 or {v.get("name") for v in views} != {"desktop", "mobile"}:
        raise ValueError("未收到双端通过回执")
    save_checked(output / "import-browser.json", raw)
    for view in views:
        name, shots = view["name"], view["screenshots"]
        for i, path in enumerate(shots, 1):
            if path not in items or not re.fullmatch(r"evidence/gameplay/[a-f0-9]{32}/step-[0-9]+\.png", path):
                raise ValueError("本次实操截图缺失或路径异常")
            image = await download(http, endpoint, run_id, items[path])
            save_checked(output / f"{name}-{i}.png", image)
        print(name, "已校验实操截图", len(shots))


async def deliver(client, http, endpoint, run_id, output, evidence=False):
    result = await call(client, "get_run", run_id=run_id)
    receipt = result.get("delivery", {})
    if result["status"] != "completed" or receipt.get("verification") != "import:check" or not receipt.get("play_url"):
        raise ValueError("缺少本轮双端验收或登录预览回执，未交付")
    print("登录预览", receipt["play_url"])
    if not output:
        return
    output.mkdir(parents=True, exist_ok=True)
    items = {it["path"]: it for it in receipt["items"]}
    if "releases/delivery.json" not in items:
        raise ValueError("未取得本次构建的归档回执")
    raw = await download(http, endpoint, run_id, items["releases/delivery.json"])
    manifest = json.loads(raw)
    if manifest["run_id"] != run_id:
        raise ValueError("下载清单属于其他运行")
    for name in ("game-h5.zip", "modified-project.zip"):
        item = items.get("releases/" + name)
        if not item or manifest["archives"].get(name) != {"sha256": item["sha256"], "bytes": item["size"]}:
            raise ValueError("正式归档与回执不符 " + name)
        data = await download(http, endpoint, run_id, item)
        with ZipFile(io.BytesIO(data)) as archive:
            paths = archive.namelist()
            if "index.html" not in paths or len(set(paths)) != len(paths) or archive.testzip():
                raise ValueError("归档入口或 CRC 有误")
            if name == "game-h5.zip":
                # 与服务端 build_manifest 使用同样的有序清单，防止签收构建和下载包混用。
                files = []
                for path in sorted(paths):
                    with archive.open(path) as stream:
                        digest = hashlib.file_digest(stream, "sha256").hexdigest()
                    files.append({"path": path, "bytes": archive.getinfo(path).file_size, "sha256": digest})
                source = json.dumps(files, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
                if hashlib.sha256(source).hexdigest() != manifest["build_sha256"]:
                    raise ValueError("运行包内容与已验收构建不一致")
        target = output / name
        save_checked(target, data)
        print(target, item["size"], item["sha256"])
    save_checked(output / "delivery.json", raw)
    if evidence:
        await save_evidence(client, http, endpoint, run_id, output)


async def main(args):
    endpoint = os.getenv("GAME_AGENT_MCP_URL", "").rstrip("/")
    token = os.getenv("GAME_AGENT_MCP_TOKEN")
    uri = urlsplit(endpoint)
    if (not token or not uri.hostname or uri.username or uri.query or uri.fragment
            or (uri.scheme != "https" and not (uri.scheme == "http" and uri.hostname in {"127.0.0.1", "localhost", "::1"}))):
        raise ValueError("请配置 GAME_AGENT_MCP_URL 和 GAME_AGENT_MCP_TOKEN，远程仅接受 HTTPS")
    headers = {"Authorization": "Bearer " + token}
    async with Client(StreamableHttpTransport(endpoint, headers=headers), timeout=120, mode="legacy") as client, \
            httpx.AsyncClient(headers=headers, timeout=120, trust_env=False, follow_redirects=False) as http:
        pid = args.project_id or await create(client, http, endpoint, args)
        if args.revision_brief:
            # 先核对模型与交付范围，实际授权、历史快照和幂等仍由工厂控制。
            validate_project(await call(client, "get_project", project_id=pid))
            await call(client, "start_pipeline", project_id=pid, request_id=args.request_id,
                       revision_brief=args.revision_brief)
        last = None
        while True:
            project = await call(client, "get_project", project_id=pid)
            validate_project(project)
            plan = project["pipeline"]
            current = (plan["status"], plan["current_stage"], plan["run_id"])
            if current != last:
                print(pid, *current, flush=True)
                last = current
            if not args.wait or plan["status"] != "running":
                break
            await asyncio.sleep(12)
        print("当前阶段各自的运行统计，历史返修与被替换的运行另计")
        for stage in project["stages"]:
            if stage.get("run_id"):
                print(stage["id"], stage["status"], json.dumps(await metrics(client, stage["run_id"])))
        if plan["status"] == "completed":
            await deliver(client, http, endpoint, plan["run_id"], args.output, args.evidence)
        elif plan["status"] not in {"draft", "running"}:
            raise ValueError(plan.get("error") or "管线暂停，请查看工厂回执")


if __name__ == "__main__":
    try:
        asyncio.run(main(arguments()))
    except (ValueError, OSError, BadZipFile, httpx.HTTPError) as error:
        raise SystemExit("处理未完成，" + str(error)) from None
