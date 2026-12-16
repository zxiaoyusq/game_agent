"""远程项目操作的持久去重；复用工作流，不直接改写阶段完成或校验结果。"""

from app.services import documents
from app.services.workflow import engine, pipeline
from app.services.workflow.submissions import describe_submission
from app.services.workflow.transitions import edit_project


def find_operation_receipt(scope: str, request_id: str) -> dict | None:
    """仅按操作身份查找收据，既可重试原请求，也能识别尚未启动运行的自然语言任务。"""
    # 这里只读取操作收据，不计算其他项目的实时预览或构建指纹。
    for _, project in documents.request_candidates(engine.STORE / "projects", request_id):
        for previous in project.get("remote_operations", []):
            if (previous.get("scope"), previous.get("request_id")) == (scope, request_id):
                return previous
    return None


def find_operation(submission: dict) -> dict | None:
    """同一操作重试须携带原参数，避免误用其他操作的收据。"""
    previous = find_operation_receipt(submission["scope"], submission["request_id"])
    if previous is not None and previous.get("sha256") != submission["sha256"]:
        raise ValueError("request_id 已用于不同参数；请为新请求生成新的标识")
    return previous


def record_operation(project_id: str, submission: dict, operation: str) -> None:
    """在最新项目记录上追加收据，保留执行期间其他入口写入的状态。"""
    with engine.LOCK, edit_project(engine.STORE, project_id) as (project, _):
        project.setdefault("remote_operations", []).append({**submission, "operation": operation})


def perform_project_action(project_id: str, operation: str, request_id: str, scope: str,
                           **parameters) -> dict:
    """串行提交项目启动、阶段验收或发布，成功标识随项目保存。

    权限由入口每次重新检查；参数摘要绑定具体操作和目标项目。
    """
    submission = describe_submission(request_id, scope, {"operation": operation, "project_id": project_id, **parameters})
    with engine.LOCK:
        project = engine.load("projects", project_id)
        if find_operation(submission):
            return engine.get_project(project_id)
        receipt = {**submission, "operation": operation}
        if operation == "start_pipeline":
            return pipeline.start_pipeline(project_id, control_receipt=receipt, **parameters)
        elif operation == "confirm_stage":
            stage = next(item for item in project["stages"] if item["id"] == parameters["stage"])
            if stage.get("run_id") != parameters["run_id"]:
                raise ValueError("确认目标已被新的运行取代，请重新读取项目与产物")
            return engine.confirm_stage(project_id, parameters["stage"], parameters.get("note", ""),
                                        control_receipt=receipt)
        elif operation == "publish_project":
            engine.publish_project(project_id, parameters["slug"], control_receipt=receipt)
        else:
            raise ValueError("未知的远程项目操作")
        return engine.get_project(project_id)
