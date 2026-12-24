"""在 backend 下用 python -m scripts.measure_workflow_context 测量本地执行图的前两次请求，不调用模型。"""

import asyncio
import json
import tempfile
from pathlib import Path
from unittest.mock import Mock, patch
from zipfile import ZipInfo

import tiktoken
from langchain_core.messages import AIMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

# 在导入应用前进入测试的独立存储。模板、Skill 和品类知识从指定版本只读加载。
from tests.test_project_imports import archive_bytes
from app.database import offline_test_mode
from app.services import knowledge
from app.services.workflow import engine, pipeline, project_imports, task_routing, templates
from app.services.workflow.codex_model import CodexChatModel

ENCODING = tiktoken.get_encoding("o200k_base")
CASES = (
    ("通用 H5 原型", "prototype", "", False),
    ("独立换皮", "art", "只换皮，保留玩法和动画", False),
    ("换皮加关卡免测", "code", "新增一个关卡并换皮，不用测试", False),
    ("独立测试", "test", "测试开始按钮能否进入下一关", False),
    ("导入 H5 换皮", "art", "只换皮，保留玩法和动画", True),
    ("原包只读试玩", "test", "只读试玩原包，检查能否正常启动", True),
)


def count(text):
    return len(ENCODING.encode(text, disallowed_special=()))


async def measure_router():
    """使用相同的技能目录拦截一次独立任务分派。单独计量，以免误算进显式阶段。"""
    result = {}

    async def intercept(messages):
        result.update(system=count(messages[0][1]), user=count(messages[1][1]))
        args = {"target": "code", "reason": "增加关卡和改图", "skill_ids": []}
        return AIMessage(content="", tool_calls=[{"id": "route", "name": "StandaloneDecision", "args": args}])

    model = Mock()
    model.bind_tools.return_value.ainvoke = intercept
    with patch.object(task_routing.model_runtime, "create_api_model", return_value=model):
        await task_routing.classify_task({"framework_id": "canvas-web", "genre_id": "general"},
                                         "新增关卡，把所有角色和场景重绘成水墨风格",
                                         {"model_provider": "api-key", "model_id": "offline"})
    tools = [convert_to_openai_tool(t) for t in model.bind_tools.call_args.args[0]]
    result.update(tools=count(json.dumps(tools, ensure_ascii=False)), history=0)
    total = sum(result.values())
    return {"case": "独立任务分派", "skills": len(engine.list_skills()),
            "rounds": [dict(result, total=total, tool_count=len(tools))], "total": total}


async def sample(index, label, stage, prompt, imported):
    """首轮发起所有必读入口的并行读取，第二轮核对工具回执，防止以漏读换取下降。"""
    options = {}
    brief = "街机小游戏"
    if imported:
        async def chunks():
            # 固定 ZIP 元数据，避免两个场景跨秒后被当作同一请求提交了不同字节。
            yield archive_bytes({ZipInfo("demo/index.html"): "<html><h1>原游戏</h1></html>",
                                 ZipInfo("demo/.gitignore"): "node_modules\n"})

        receipt = await project_imports.upload_project(engine.ROOT, "rest", "demo.zip", "demo", chunks())
        options["source_import"] = {"upload_id": receipt["upload_id"], "project_root": "demo"}
        brief = "基于上传工程来开发，保留原功能"
    elif not prompt:
        template = next(item for item in templates.list_templates() if item["id"] == "web-game")
        brief = dict(template["brief"], name="试算", idea="经营一家海边咖啡店")
        options = {key: template[key] for key in ("genre_id", "framework_id", "production_plan")}
    project = engine.create_project(label, brief, None if imported else f"games/demo{index}", [], **options)
    run = engine.start_run(project["id"], stage, prompt or pipeline.stage_prompt(project, stage),
                           execution_mode="standalone" if prompt else "workflow", runtime_only=imported and stage == "test")
    run["capabilities"] = {"image_generation": True, "image_service": {"configured": True}}
    project = engine.load("projects", project["id"])
    reads = [("read_skill", path) for path in run["skill_paths"]]
    reads.extend(("read_game_knowledge", item["path"]) for item in run.get("knowledge_snapshot", []))
    rounds = []

    async def intercept(model, messages):
        # 使用实际适配器已绑定的工具定义。只计输入分量，不含供应商私有封装、输出及缓存。
        tools = model.tool_definitions
        result = {"system": count(messages[0].text), "user": count(messages[1].text),
                  "tools": count(json.dumps(tools, ensure_ascii=False)),
                  "history": sum(count(msg.text) + (count(json.dumps(msg.tool_calls, ensure_ascii=False))
                                  if getattr(msg, "tool_calls", None) else 0) for msg in messages[2:])}
        rounds.append(dict(result, total=sum(result.values()), tool_count=len(tools)))
        if len(rounds) == 1:
            calls = [{"id": f"read-{i}", "name": name, "args": {"path": path}} for i, (name, path) in enumerate(reads)]
            return AIMessage(content="", tool_calls=calls), []
        receipts = [m for m in messages if m.type == "tool"]
        if len(receipts) != len(reads) or any(m.status != "success" for m in receipts):
            raise RuntimeError("必读资料读取失败")
        return AIMessage(content="测量完成"), []

    with patch.object(CodexChatModel, "_invoke_cli", intercept):
        await engine._execute_graph(run, project, engine.resolve_workspace(project["workspace"]), False)
    if len(rounds) != 2:
        raise RuntimeError("测量需要两次模型调用")
    return {"case": label, "reads": len(reads), "rounds": rounds, "total": sum(r["total"] for r in rounds)}


async def main():
    if not offline_test_mode():
        raise RuntimeError("必须使用隔离测试存储")
    library = Path("data/knowledge").resolve(strict=True)
    with tempfile.TemporaryDirectory() as directory, patch.object(engine, "start_worker"):
        engine.ROOT = Path(directory)
        engine.STORE = engine.ROOT / "state"
        knowledge.KNOWLEDGE_DIR = engine.KNOWLEDGE_DIR = library
        print(json.dumps(await measure_router(), ensure_ascii=False))
        for i, case in enumerate(CASES):
            print(json.dumps(await sample(i, *case), ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
