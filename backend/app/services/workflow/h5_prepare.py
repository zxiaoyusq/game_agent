"""按导入来源复用真实任务，仅为尚无任务的 H5 入口做浏览器检查。"""

import hashlib
import ipaddress
import json
import os
import socket
from pathlib import Path
from threading import BoundedSemaphore, Lock
from typing import Collection
from urllib.parse import urlsplit

from app.services import documents
from app.services.workflow import engine, game_sources, project_list, web_runner

_SLOTS = BoundedSemaphore(3)
_SAVE_LOCK = Lock()


def _link_key(url: str) -> str:
    """沿用来源登记的地区域名规则，保留单页游戏依赖的哈希路由。"""
    normalized = game_sources.normalize_game_url(url)
    parsed = urlsplit(normalized)
    host = parsed.hostname or ""
    if parsed.port not in (None, 443) or host == "localhost" or host.endswith((".localhost", ".local")):
        raise ValueError("只支持公网 HTTPS 游戏链接和默认端口")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        # 域名在实际连接的脚本中解析和校验，业务服务不访问第三方站点。
        if "." not in host:
            raise ValueError("请提供公网游戏域名") from None
    else:
        if address.version != 4 or not address.is_global or address.is_multicast:
            raise ValueError("游戏链接须指向公网 IPv4 地址")
    fragment = urlsplit(url).fragment
    return normalized + ("#" + fragment if fragment else "")


def _source_key(url: str) -> str:
    """匹配导入来源时沿用门户详情页规则，不改变已签发准备 ID 的计算方式。"""
    key = _link_key(url)
    if "#" not in key and (portal := game_sources.portal_page(key)):
        return portal[1]
    return key


def _existing_task(url: str, allowed: Collection[str]) -> dict | None:
    """只认有访问权限的工程实际导入来源，忽略需求中的参考链接和游戏名称。"""
    key = _source_key(url)
    fields = ("id", "created_at", "source_import", "pipeline", "stages", "deletion_pending")
    matches = []
    for project_id, project in documents.read_projects(engine.STORE, fields=fields).items():
        if project.get("deletion_pending") or ("*" not in allowed and project_id not in allowed):
            continue
        origin = (project.get("source_import") or {}).get("origin") or {}
        source = origin.get("source_url")
        if not isinstance(source, str):
            continue
        try:
            if _source_key(source) == key:
                matches.append(project)
        except ValueError:
            # 单条历史来源不符合现行链接规则，不影响其他游戏的查询。
            continue

    # 与工作台共用独立任务归类。新导入但尚未执行的空项目不应遮住已有成果。
    projects = project_list.with_task_types(matches, engine.STORE / "runs")
    for project in sorted(projects, key=lambda p: (p.get("created_at") or "", p["id"]), reverse=True):
        if run := project.get("standalone_run"):
            return {"resolved_kind": "run", "resolved_task_id": run["id"]}
        plan = project.get("pipeline") or {}
        if plan.get("id") and plan.get("status") != "draft":
            return {"resolved_kind": "pipeline", "resolved_task_id": plan["id"]}
        if any(stage.get("run_id") for stage in project.get("stages", [])):
            return {"resolved_kind": "pipeline", "resolved_task_id": project["id"]}
    return None


def probe_page(url: str) -> str:
    """浏览器在独立服务运行，业务容器只通过本机套接字传入页面地址。"""
    path = os.getenv("GAME_H5_PROBE_SOCKET")
    if not path:
        runner = web_runner.socket_path()
        directory = Path(runner).parent if runner else Path("/run/game-agent")
        path = str(directory / "h5-probe.sock")
    if not _SLOTS.acquire(blocking=False):
        raise OSError("链接检查繁忙")
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(40)
            client.connect(path)
            client.sendall(json.dumps({"url": url}).encode() + b"\n")
            with client.makefile("rb") as stream:
                line = stream.readline(1024)
    finally:
        _SLOTS.release()
    if not line.endswith(b"\n"):
        raise OSError("链接检查没有完整回执")
    try:
        result = json.loads(line)
    except ValueError:
        raise OSError("链接检查回执无效") from None
    if isinstance(result, dict):
        if result.get("evidence") in ("canvas", "game_controls", "game_entry"):
            return result["evidence"]
        if result.get("error") == "unreachable":
            raise ValueError("游戏页面无法正常打开，未检测到可用的游戏入口或画面")
    raise OSError("链接检查服务不可用")


def get_preparation(task_id: str, scope: str, allowed: Collection[str]) -> dict:
    """先核对回执归属。登记后若已开始执行，旧编号也能读到真实任务。"""
    record = documents.read(documents.receipt_key(engine.STORE, "h5", scope, task_id))
    if not record.get("resolved_task_id"):
        record.update(_existing_task(record["source_url"], allowed) or {})
    return record


def prepare(url: str, scope: str, allowed: Collection[str]) -> dict:
    """历史任务直接返回原编号。同一提交方重复检查新链接只保留一个准备编号。"""
    key = _link_key(url)
    task_id = "h5_" + hashlib.sha256(f"{scope}\0{key}".encode()).hexdigest()[:32]
    path = documents.receipt_key(engine.STORE, "h5", scope, task_id)
    existing = _existing_task(url, allowed)
    # 浏览器检查可能耗时数十秒，期间其他入口也可能已经发起了正式任务。
    if not existing:
        evidence = probe_page(url)
        existing = _existing_task(url, allowed)
    with _SAVE_LOCK:
        stamp = engine.now()
        try:
            previous = documents.read(path)
        except FileNotFoundError:
            previous = {}
        if existing:
            # 仅把已经发出去的准备编号转成引用，不创建多余回执，也不复制会过期的状态。
            if previous and not previous.get("resolved_task_id"):
                documents.write(path, {"task_id": task_id, "source_url": previous["source_url"],
                                       "created_at": previous["created_at"], "updated_at": stamp, **existing})
            return {"source_url": url, **existing}
        record = {
            "task_id": task_id, "kind": "h5", "source_url": url,
            "status": "ready_to_generate", "status_label": "准备生成", "progress": 0,
            "evidence": evidence, "status_url": f"/api/tasks/{task_id}",
            "created_at": previous.get("created_at", stamp), "updated_at": stamp,
        }
        documents.write(path, record)
    return record
