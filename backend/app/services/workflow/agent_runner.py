"""同一检查点线程内的 DeepAgents 图执行。运行归属、阶段变更和产物验收均由调用方负责。"""

from collections.abc import Callable, Sequence
from pathlib import Path

from deepagents.backends import CompositeBackend
from deepagents.middleware.filesystem import FilesystemMiddleware, FilesystemPermission
from deepagents.profiles import GeneralPurposeSubagentProfile, HarnessProfile, register_harness_profile
from langchain.agents.middleware import TodoListMiddleware, before_model
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.errors import GraphRecursionError
from langgraph.types import Command

from app.config import LLM_AVAILABLE_MODELS, LLM_MODEL_INDEX
from app.services.workflow import interpreter, model_runtime
from app.services.workflow.checkpoint_images import CheckpointImageMiddleware
from app.services.workflow.checkpoint_store import open_checkpointer
from app.services.workflow.execution_budget import ExecutionBudget
from app.services.workflow.human_input import pending_interrupts
from app.services.workflow.prompts import build_run_prompts
from app.services.workflow.runtime_storage import VIRTUAL_ROOT, create_runtime_backend
from app.services.workflow.tools import create_tool_guard
from app.services.workflow.workspace import run_workspace_io


def _review_summary(messages: list) -> str | None:
    """只有模型单独提交、工具实际成功且调用编号一致才结束。并发操作和错误仍交回模型。"""
    if len(messages) < 2:
        return None
    request, answer = messages[-2:]
    if (not isinstance(answer, ToolMessage) or answer.status != "success"
            or answer.name not in {"submit_recovery_review", "submit_milestone"}
            or not isinstance(request, AIMessage) or len(request.tool_calls) != 1):
        return None
    call = request.tool_calls[0]
    if call["name"] == answer.name and call["id"] == answer.tool_call_id:
        if answer.name == "submit_milestone":
            # 交接工具已经核对了每项证据，正文只展示提交结果。文件和需求完整性仍由引擎复验。
            evidence = call["args"].get("evidence") or []
            return "\n".join(f"第 {item['item']} 项 · {item['result']}" for item in evidence)
        return call["args"].get("summary")
    return None


def _ends_with_receipt(run: dict) -> bool:
    return bool(run.get("milestones")) or (
        run.get("validation_policy") == "incremental-v1" and run["stage"] in {"code", "test"})


def _thread_events(run: dict) -> list:
    """每个版本有自己的主图步和模型历史，同号图步的图片降载不能跨版本匹配。"""
    if run.get("milestones"):
        return [e for e in run["events"] if e["seq"] > run["milestone_start_seq"]]
    return run["events"]


@before_model(can_jump_to=["end"])
async def finish_recovery_review(state, runtime):
    """报告已签收，直接进入平台的证据和交付校验，避免再发一次带图的模型请求。"""
    if _review_summary(state["messages"]):
        return {"jump_to": "end"}


def register_profiles() -> None:
    """原生模型按供应商和 ID 匹配。各阶段只运行主图，防止隐式子 Agent 改变交付证据。"""
    # 有些网关使用带日期的模型名。DeepAgents 按真正传给模型客户端的名称查找配置。
    names = {"codexchatmodel"}
    for item in LLM_AVAILABLE_MODELS:
        names.add(f"{item['provider']}:{item['id']}")
        if item.get("upstream_model"):
            names.add(f"{item['provider']}:{item['upstream_model']}")
    for name in names:
        profile = HarnessProfile(general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=False))
        register_harness_profile(name, profile)


def _middleware(run: dict, model, transport: str, workspace: Path, inputs: Path,
                emit: Callable, load_run: Callable, resume: bool, *, backend: CompositeBackend, tools: Sequence = ()) -> list:
    """文件中间件与图共用同一后端，模型适配只处理当前请求的消息副本。"""
    events = _thread_events(run)
    layers = [
        # 按同名中间件替换 SDK 的默认文件工具，避免自动开放删除和任意命令执行。
        FilesystemMiddleware(
            backend=backend,
            tools=["ls", "read_file", "glob", "grep", "write_file", "edit_file"],
            # 摘要和溢出结果由中间件维护，模型可读引用，不能伪造或覆盖运行记录。
            permissions=[FilesystemPermission(operations=["write"], paths=[VIRTUAL_ROOT + "**"], mode="deny")],
            custom_tool_descriptions={
                "write_file": "仅新建文件。已有文件请先用 read_file 读取，再用 edit_file 精确替换。",
                "edit_file": "精确替换文件中匹配的原文。同一文件每轮只能修改一次，收到工具结果后再继续修改。",
            },
        ),
        # DeepAgents 0.7 起需显式启用规划工具。待办只记录计划，不替代平台的阶段验收。
        TodoListMiddleware(),
        create_tool_guard(backend.default, emit, link_stage=run["stage"] if run.get("link_pipeline") else None,
                          incremental=run.get("validation_policy") == "incremental-v1",
                          motion_events=events if run.get("motion_required") else None),
    ]
    # 放在原工具守卫内侧。整次 eval 都在工作区锁中，桥接读取无需重复上锁。
    layers.extend(interpreter.create_layers(run, workspace, tools, emit))
    if isinstance(emit, ExecutionBudget):
        layers.append(emit.middleware())
    if _ends_with_receipt(run):
        layers.append(finish_recovery_review)
    snapshots = CheckpointImageMiddleware(inputs / "checkpoint-images")
    if transport in {"anthropic", "openai"}:
        from app.services.workflow.visual_context import create_visual_context_adapter
        from app.services.workflow.visual_retry import has_repeated_visual_recovery, visual_retry_step

        # 重试只精简失败图步的图片。两次不同图步降载成功后，才提前缩小后续的批量读图。
        retry_step = visual_retry_step(events) if resume else None
        reduced = resume and has_repeated_visual_recovery(events, run["model"])

        def check_recovered_uploads():
            # 只在降载调用成功时读取最新日志，不能使用建图时尚无本次回执的快照。
            return has_repeated_visual_recovery(_thread_events(load_run()), run["model"])

        from app.services.workflow import recovery_scope
        from app.services.workflow.recovery_validation import recovery_input

        # 工作台和 MCP 的美术阶段共用图片去重。恢复工程的验收范围仍由 recovery_scope 单独判定。
        review = run["stage"] == "art" or recovery_input(run) or run.get("execution_mode") == "standalone"
        layers.append(create_visual_context_adapter(workspace, emit, snapshots=snapshots, retry_graph_step=retry_step,
                                                    recovery_stage=run.get("stage") if review else None,
                                                    incremental=recovery_scope.enabled(run),
                                                    sample_review=bool(run.get("motion_samples")),
                                                    reduced_batch_uploads=reduced,
                                                    on_retry_success=check_recovered_uploads))
    # 外层先按快照元数据精简历史，内层只展开要发送的原图，再交给跨模型和供应商协议适配。
    layers.append(snapshots)
    if any(item["type"] == "resumed" and item.get("data", {}).get("model_changed") for item in events):
        from app.services.workflow.model_messages import create_model_handoff_adapter

        # 换模后即使再次恢复，也可能读到由前一个供应商生成的历史消息。
        layers.append(create_model_handoff_adapter(run["provider"], run["model"],
                                                   text_only_tool_images=transport in {"codex-login", "deepseek"}))
    if transport == "openai":
        from app.services.workflow.model_messages import create_api_message_adapter

        layers.append(create_api_message_adapter(stateless_responses=bool(model.use_responses_api),
                                                 preview_evidence=bool(run.get("link_pipeline"))))
    return layers


async def _stream(agent, config: dict, inputs, emit: Callable) -> None:
    """按 LangGraph v2 流的节点顺序转发增量消息，中断由持久化快照统一处理。"""
    async for part in agent.astream(inputs, config, stream_mode="updates", version="v2"):
        for node, values in part["data"].items():
            if not isinstance(values, dict):
                continue
            for message in values.get("messages", []):
                data = message.model_dump(mode="json") if hasattr(message, "model_dump") else message
                await run_workspace_io(emit, "graph_update", "DeepAgents 节点执行完成", {"node": node, "message": data})


async def _invoke(agent, run: dict, prompt: str, *, resume: bool, emit: Callable, pause: Callable) -> str | None:
    """问题与已答 ID 完全匹配才恢复。图有未完成节点时以空输入续跑，避免插入多余消息。"""
    budget = emit if isinstance(emit, ExecutionBudget) else ExecutionBudget(run, emit)
    config = {"configurable": {"thread_id": budget.thread}, "recursion_limit": budget.limit}
    state = await agent.aget_state(config) if resume else None
    pending = pending_interrupts(state) if state else []
    if pending:
        answers = run.get("pending_answers", {})
        if set(answers) != {item["id"] for item in pending}:
            await run_workspace_io(pause, pending, new=False)
            return None
        inputs = Command(resume=answers)
    elif state and state.next:
        inputs = None
    else:
        inputs = {"messages": [{"role": "user", "content": prompt}]}

    # 仅捕获框架的图步耗尽。取消、模型异常及工具故障原样交给调度器，绝不重放问题或原始任务。
    config["recursion_limit"] = budget.start_segment(state)
    while True:
        try:
            await _stream(agent, config, inputs, budget)
        except GraphRecursionError:
            state = await agent.aget_state(config)
            if pending := pending_interrupts(state):
                await run_workspace_io(pause, pending, new=True)
                return None
            budget.require_progress(state)
            config["recursion_limit"] = budget.start_segment(state, continuation=True)
            inputs = None
        else:
            state = await agent.aget_state(config)
            break
    if pending := pending_interrupts(state):
        await run_workspace_io(pause, pending, new=True)
        return None
    messages = state.values.get("messages", [])
    if _ends_with_receipt(run) and (summary := _review_summary(messages)):
        return summary
    return next((str(msg.text) for msg in reversed(messages)
                 if msg.type == "ai" and not getattr(msg, "tool_calls", [])), "")


async def run_agent(run: dict, project: dict, *, store: Path, workspace: Path, tools: list, resume: bool,
                    emit: Callable, load_run: Callable, pause: Callable, codex_model: Callable,
                    create_agent: Callable) -> str | None:
    """返回最后一条模型正文。暂停返回 None，空正文仍要进入正常验收。"""
    if run.get("provider") == "api-key":
        model = model_runtime.create_api_model(run["model"], emit)
        transport = LLM_MODEL_INDEX[run["model"]]["provider"]
    else:
        model = codex_model(model_name=run["model"], event_callback=emit)
        transport = "codex-login"
    instructions, prompt = build_run_prompts(run, project, resume)
    inputs = store / "inputs" / run["id"]
    backend = create_runtime_backend(store, run, workspace)
    layers = _middleware(run, model, transport, workspace, inputs, emit, load_run, resume, backend=backend, tools=tools)
    if any(layer.name == "CodeInterpreterMiddleware" for layer in layers):
        instructions += interpreter.INSTRUCTIONS
    # 中断也在检查点连接关闭前通知业务层，保证问题与已持久化的图状态一致。
    async with open_checkpointer(store, run) as checkpointer:
        agent = create_agent(model=model, backend=backend, tools=tools, system_prompt=instructions,
                             middleware=layers, checkpointer=checkpointer, name="game_workflow")
        return await _invoke(agent, run, prompt, resume=resume, emit=emit, pause=pause)
