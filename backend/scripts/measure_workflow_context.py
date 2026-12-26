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
from app.services.workflow import engine, project_imports, task_routing, templates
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
        args = {"target": "code", "reason": "增加关卡和改图", "categories": ["development", "art"]}
        return AIMessage(content="", tool_calls=[{"id": "route", "name": "TaskIntent", "args": args}])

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
    if not prompt:
        # 固定原型样本，避免模板升级后输入随文案漂移。
        prompt = '先实际读取全部所选 Skill、品类与技术知识，以及已有上游产物。只执行当前阶段，保留可追溯证据。关键信息缺失或需求冲突时调用 request_user_input，不猜测用户偏好；常规实现细节自行处理。分析需求与真实参考资料，明确核心循环、规则、状态、界面与首版范围。输出 workflow/prototype.md，并为美术、代码阶段准备清晰交接。\n\n统一美术需求：\n明确主题、配色、参考风格、素材来源和动画要求；有原游戏参考时说明保留与修改范围。'
    # 固定用户样本，按本轮实际交付决定执行目标，导入改图须回写游戏才算交付。
    if imported and stage == "art":
        stage = "code"
    visual = "换皮" in prompt
    categories = {"art": ["art"], "code": ["development", "art"], "test": ["testing"],
                  "prototype": ["analysis"]}[stage]
    intent = task_routing.TaskIntent(target=stage, reason=label, categories=categories,
                                     art_request=prompt if visual else "", verification="none" if "不用测试" in prompt else "basic",
                                     runtime_only=imported and stage == "test")
    route = task_routing._route(intent, project, prompt, engine.list_skills())
    run = engine.start_run(project["id"], stage, prompt, task_route=route, execution_mode="standalone",
                           runtime_only=route["runtime_only"])
    run["capabilities"] = {"image_generation": True, "image_service": {"configured": True}}
    project = engine.load("projects", project["id"])
    reads = [("read_skill", path) for path in run["skill_paths"]]
    reads.extend(("read_game_knowledge", item["path"]) for item in run.get("knowledge_snapshot", []))
    # 强制项全部读取。没有必读输入时模拟选读首项，仍然计入第二轮历史，避免少一轮造成假节省。
    required = len(reads)
    if not required and run["skill_selection"]["recommended_paths"]:
        reads.append(("read_skill", run["skill_selection"]["recommended_paths"][0]))
    rounds = []
    usage = {}

    async def intercept(model, messages):
        # 使用实际适配器已绑定的工具定义。只计输入分量，不含供应商私有封装、输出及缓存。
        tools = model.tool_definitions
        result = {"system": count(messages[0].text), "user": count(messages[1].text),
                  "tools": count(json.dumps(tools, ensure_ascii=False)),
                  "history": sum(count(msg.text) + (count(json.dumps(msg.tool_calls, ensure_ascii=False))
                                  if getattr(msg, "tool_calls", None) else 0) for msg in messages[2:])}
        rounds.append(dict(result, total=sum(result.values()), tool_count=len(tools)))
        if len(rounds) == 1:
            recommended = json.loads(messages[1].text).get("recommended_skills")
            usage["recommendation_tokens"] = count(json.dumps(recommended, ensure_ascii=False, separators=(",", ":"))) if recommended else 0
            calls = [{"id": f"read-{i}", "name": name, "args": {"path": path}} for i, (name, path) in enumerate(reads)]
            return AIMessage(content="", tool_calls=calls), []
        receipts = [m for m in messages if m.type == "tool"]
        if len(receipts) != len(reads) or any(m.status != "success" for m in receipts):
            raise RuntimeError("必读资料读取失败")
        usage["required_tokens"] = sum(count(msg.text) for msg in receipts[:required])
        usage["optional_tokens"] = sum(count(msg.text) for msg in receipts[required:])
        return AIMessage(content="测量完成"), []

    with patch.object(CodexChatModel, "_invoke_cli", intercept):
        await engine._execute_graph(run, project, engine.resolve_workspace(project["workspace"]), False)
    if len(rounds) != 2:
        raise RuntimeError("测量需要两次模型调用")
    return {"case": label, "reads": len(reads), "required_reads": required, "optional_reads": len(reads) - required,
            "recommendations": len(run["skill_selection"]["recommended_paths"]), **usage,
            "rounds": rounds, "total": sum(r["total"] for r in rounds)}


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
