"""MCP 的只读目录。工具和资源共用同一份已校验模板、Skill 元数据及资料可见范围。"""

from typing import Literal

from app.services.workflow import engine, reference_inputs
from app.services.workflow.templates import list_templates

CatalogKind = Literal["templates", "skills", "references"]
PAGE_SIZE = 20
TEMPLATE_FIELDS = ("id", "name", "description", "schema_version", "genre_id", "framework_id", "model_provider", "model_id")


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
