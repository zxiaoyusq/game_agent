"""按链接查询已有 H5 任务，只为新游戏检查入口并登记准备状态。"""

import argparse
import json
import os
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

BASE = "https://pagent.ahagamecenter.com"
TASK_ID = re.compile(r"[a-z0-9_-]{1,128}")
ERRORS = {
    401: "缺少有效的 MCP Bearer 令牌",
    403: "请检查令牌的创建权限和请求来源",
    404: "任务不存在或当前身份无权查询，请核对编号和原提交身份",
    422: "请检查游戏链接和请求参数，确认游戏入口可访问",
    503: "链接检查或任务服务暂不可用，请稍后重试",
}


class NoRedirect(HTTPRedirectHandler):
    """认证头只发往工作台，禁止随跳转转发给其他地址。"""

    def redirect_request(self, *args, **kwargs):
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("urls", nargs="*", help="一个或多个公网 HTTPS 游戏地址，默认提交后查询")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--prepare-only", action="store_true", help="只提交链接，输出预检接口的原始回执")
    mode.add_argument("--task-id", help="只查询已有任务编号，不提交链接")
    args = parser.parse_args()
    if args.task_id is not None:
        if args.urls or not TASK_ID.fullmatch(args.task_id):
            parser.error("--task-id 需要单个有效的任务编号，不能同时传入链接")
    elif not args.urls:
        parser.error("请传入游戏链接或使用 --task-id 查询")
    token = os.environ.get("GAME_AGENT_MCP_TOKEN")
    if not token:
        parser.error("请先设置 GAME_AGENT_MCP_TOKEN")
    opener = build_opener(ProxyHandler({}), NoRedirect())
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}

    def call(path: str, data: dict | None = None):
        body = json.dumps(data).encode() if data is not None else None
        with opener.open(Request(BASE + path, data=body, headers=headers), timeout=50) as response:
            return json.load(response)

    def query(task_id: str) -> dict:
        # 只按合法编号在固定域名拼接路径，避免把令牌发送到回执中指定的其他地址。
        if not TASK_ID.fullmatch(task_id):
            raise ValueError("任务标识无效")
        result = call("/api/tasks/" + task_id)
        if result["task_id"] != task_id:
            raise ValueError("查询回执不匹配")
        return result

    failed = False
    for url in args.urls or [None]:
        context = {"source_url": url} if url else {}
        try:
            if args.task_id:
                context["task_id"] = args.task_id
                result = query(args.task_id)
            else:
                receipt = call("/api/tasks/prepare", {"url": url})
                result = receipt
                if not args.prepare_only:
                    # 查询失败时保留已签发的编号，方便调用方单独重试 GET。
                    context["task_id"] = receipt["task_id"]
                    result = query(receipt["task_id"])
                    result["source_url"] = url
                    if result["status"] == receipt["status"]:
                        result["status_label"] = receipt["status_label"]
        except HTTPError as error:
            failed = True
            result = {**context, "http_status": error.code, "error": ERRORS.get(error.code, "接口请求失败")}
        except (OSError, URLError, ValueError, KeyError, TypeError):
            failed = True
            result = {**context, "error": "请求失败或返回格式异常，已有编号时可用 --task-id 重试查询"}
        print(json.dumps(result, ensure_ascii=False), flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
