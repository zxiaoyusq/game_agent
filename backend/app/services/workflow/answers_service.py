"""按运行编号处理人工补充。提交与恢复使用原检查点和同一组持久回执。"""

from app.services.workflow import engine, run_store, runs
from app.services.workflow.submissions import describe_submission, find_answer_run_id
from app.services.workflow.transitions import change_status, edit_project


def _find_answer_submission(submission: dict | None) -> dict | None:
    """只加载命中回执的运行，避免为一次网络重试回放整个项目的日志。"""
    run_id = find_answer_run_id(engine.STORE, submission)
    return engine.load("runs", run_id) if run_id is not None else None


def answer_run(run_id: str, answers: dict[str, str], *, request_id: str | None = None,
               request_scope: str = "rest") -> dict:
    """按问题 ID 提交全部回答；网络重试返回原运行，不重复写入回答或恢复检查点。"""
    if not isinstance(answers, dict) or not 1 <= len(answers) <= 100:
        raise ValueError("一次须提交 1 至 100 项回答")
    if any(not isinstance(key, str) or not key or not isinstance(value, str)
           or not value.strip() or len(value) > 12000 for key, value in answers.items()):
        raise ValueError("问题 ID 和回答不能为空，回答须为文本且每项最多 12000 字")
    submission = describe_submission(request_id, request_scope, {"run_id": run_id, "answers": answers})
    with engine.LOCK:
        previous = _find_answer_submission(submission)
        if previous is not None:
            return previous
        run = run_store.fields(engine.run_key(run_id), (*runs.CONTROL_FIELDS, "active_spans", "interrupts",
                                                        "answer_submissions"))
        project = engine.load("projects", run["project_id"])
        stage = next(item for item in project["stages"] if item["id"] == run["stage"])
        standalone = run.get("execution_mode") == "standalone"
        if run["status"] != "awaiting_input" or (not standalone and stage["run_id"] != run_id):
            raise ValueError("该运行当前没有待回答的问题，或已被新运行取代")
        questions = run.get("interrupts", [])
        if not questions or set(answers) != {item["id"] for item in questions}:
            raise ValueError("请回答当前全部问题；问题已变化时先刷新页面")
        if not standalone:
            engine.verify_confirmed_dependencies(project, run["stage"])
            engine.ensure_workspace_available(project, exclude_run=run_id)
        submissions = run.get("answer_submissions", []) + ([submission] if submission else [])
        answered = engine.event_entry("human_input_answered", "用户已补充，准备从原检查点继续", {"answers": answers})
        with edit_project(engine.STORE, project["id"], expected=project) as (current, db):
            stamp = engine.now()
            change_status(db, current, engine.run_key(run_id), "queued", stamp, expected=run,
                          pending_answers=answers, error=None, answer_submissions=submissions, event_entry=answered)
            if not standalone:
                # 项目回答、运行回执和待恢复输入必须同成同败。独立任务只写自己的运行。
                current.setdefault("human_answers", []).extend(
                    {"run_id": run_id, "id": item["id"], "question": item["value"], "answer": answers[item["id"]]}
                    for item in questions)
        attempt = run.get("attempt", 1)

        def start():
            # 回答与恢复输入已落盘，重试不会重复写入。
            engine.start_worker(run_id, resume=True, attempt=attempt)

        runs.dispatch_worker(engine.STORE, run_id, attempt, start)
        return engine.load("runs", run_id)
