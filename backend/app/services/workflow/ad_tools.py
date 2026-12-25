"""按需提供广告静态检查。工具只读当前任务副本，不加载 SDK，也不参与普通构建。"""

import json
from pathlib import Path
from typing import Literal

from langchain_core.tools import tool

from app.services.workflow.import_runtime import build_directory
from app.services.workflow.package_audit import ad_inventory, check_ad_slots, initial_ads
from app.services.workflow.publishing import build_manifest
from app.services.workflow.workspace import source_snapshot


def create_ad_audit_tool(workspace: Path, emit, load_run):
    """盘点只记录原始入口与类型，同一轮复查沿用初次盘点，避免把后续改动当成原状。"""

    @tool
    def audit_game_ads(action: Literal["inspect", "check_slots"] = "inspect",
                       target: Literal["source", "build"] = "source") -> str:
        """只读盘点源码或当前构建的广告线索，不请求广告。仅当明确要求全部转为空广告位时用 check_slots 校验清单和触发点。"""
        run = load_run()
        if target == "build":
            root = build_directory(workspace)
            manifest = build_manifest(workspace, validate_links=False)
            names = [item["path"] for item in manifest["files"]]
        else:
            root = workspace
            names = list(source_snapshot(workspace))

        if action == "check_slots":
            if not initial_ads(run):
                raise ValueError("检查空广告位前，请先用 inspect 盘点本版源码")
            result = {"slots": check_ad_slots(root, names, run)}
        else:
            result = ad_inventory(root, names)
            if target == "source" and not initial_ads(run):
                emit("ad_inventory", "已按需盘点本版广告线索", result)
        return json.dumps({"target": target, **result}, ensure_ascii=False)

    return audit_game_ads
