"""MCP 的只读目录，工具和资源共用接入指南与目录数据。"""

from pathlib import Path
from typing import Literal

from app.services.workflow import engine, reference_inputs
from app.services.workflow.templates import list_templates

CatalogKind = Literal["templates", "skills", "references"]
CLIENT_GUIDE_URI = "game://guide/client"
CLIENT_GUIDE_PATH = Path(__file__).resolve().parents[2] / "MCP_CLIENT_GUIDE.md"
PAGE_SIZE = 20
TEMPLATE_FIELDS = ("id", "name", "description", "schema_version", "genre_id", "framework_id", "model_provider", "model_id")


def client_guide() -> str:
    """只读取随服务发布的固定文件，两个入口返回同一份指南。"""
    return CLIENT_GUIDE_PATH.read_text(encoding="utf-8")


def template_detail(template_id: str) -> dict:
    """按已注册的标识查模板，资源 URI 和工具参数均不直接用作文件路径。"""
    for item in list_templates():
        if item["id"] == template_id:
            return item
    raise ValueError("模板不存在，可用 query_catalog 查询 templates 取得有效 id")


def catalog_page(kind: CatalogKind, client_id: str, query: str = "", offset: int = 0, limit: int = PAGE_SIZE) -> dict:
    """先筛选后分页。参考资料沿用业务层查询，仅包含公共资料和当前身份的上传。"""
    if kind == "references":
        return reference_inputs.list_references(engine.ROOT, client_id, query=query, offset=offset, limit=limit)
    if kind == "templates":
        entries = [{key: item[key] for key in TEMPLATE_FIELDS} for item in list_templates()]
        search_fields = ("id", "name", "description", "genre_id", "framework_id")
    else:
        entries = [{**item, "description": item["description"][:1000]} for item in engine.list_skills()]
        search_fields = ("path", "name", "description")

    term = query.casefold()
    if term:
        entries = [item for item in entries if any(term in item[key].casefold() for key in search_fields)]
    start = min(offset, len(entries))
    items = entries[start:start + limit]
    end = start + len(items)
    return {"items": items, "query": query, "total": len(entries), "offset": start,
            "next_offset": end, "has_more": end < len(entries)}
