"""独立命令行入口。必须先隔离环境，再导入工程配置和运行时。"""

import argparse
import asyncio
import os
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp
import sys


def arguments(argv=None):
    cli = argparse.ArgumentParser(description="比较单 Agent 与委派两个、四个通用子 Agent 的三类任务")
    cli.add_argument("--out", type=Path, help="新建的结果目录，默认使用独立临时目录")
    cli.add_argument("--mode", choices=["mock", "live"], default="mock", help="默认仅使用本地模拟模型")
    cli.add_argument("--repeats", type=int, help="每组轮数，离线默认 3，真模型默认 1")
    cli.add_argument("--latency-ms", type=int, help="单次模拟延迟，默认 60 毫秒")
    cli.add_argument("--max-calls", type=int, default=24, help="单轮主图和全部子图共用的模型调用限额")
    cli.add_argument("--timeout", type=int, help="单轮图执行时限，离线默认 60 秒，真模型默认 240 秒")
    cli.add_argument("--model", help="真模型使用的工程白名单标识")
    cli.add_argument("--approve-paid", action="store_true", help="获得授权后明确启用付费请求")
    cli.add_argument("--max-api-calls", type=int, help="真模型整批调用上限，须覆盖每轮的相同额度")
    cli.add_argument("--max-output-tokens", type=int, default=2048, help="真模型单次输出上限")
    args = cli.parse_args(argv)
    live = args.mode == "live"
    if args.repeats is None:
        args.repeats = 1 if live else 3
    if args.timeout is None:
        args.timeout = 240 if live else 60
    if min(args.timeout, args.max_calls, args.repeats, args.max_output_tokens) < 1:
        cli.error("轮数、时限、调用和输出上限均须为正数")
    if live:
        if not args.approve_paid or not args.model or not args.max_api_calls:
            cli.error("真模型需要先取得授权并显式提供 --approve-paid、--model 和 --max-api-calls")
        if args.latency_ms is not None:
            cli.error("真模型不使用模拟延迟")
        if args.max_api_calls < 9 * args.repeats * args.max_calls:
            cli.error("总调用上限不足以等额分给九组，请降低 --max-calls 或 --repeats")
    else:
        if args.approve_paid or args.model or args.max_api_calls is not None:
            cli.error("离线模式不接受付费参数")
        if args.latency_ms is None:
            args.latency_ms = 60
        if args.latency_ms < 0:
            cli.error("模拟延迟不能为负")
    return args


def isolate(root: str, live: bool):
    """清除服务、自动追踪、供应商的继承配置，绝不回退到线上密钥文件或数据库。"""
    for key in list(os.environ):
        if key.startswith(("LLM_", "OPENAI_", "LANGSMITH_", "LANGCHAIN_", "ANTHROPIC_", "DEEPSEEK_",
                           "AZURE_IMAGE_", "IMAGE_API_", "OTEL_")):
            del os.environ[key]
    os.environ.update(GAME_DATA_DIR=root, GAME_DATABASE_URL="", GAME_MCP_CONFIG="", GAME_WEB_RUNNER_SOCKET="",
                      LANGSMITH_TRACING="false", LANGCHAIN_TRACING_V2="false", OTEL_SDK_DISABLED="true")
    if live:
        os.environ.update(LLM_API_KEY=os.getenv("GAME_BENCH_API_KEY", "").strip(),
                          LLM_GATEWAY_URL=os.getenv("GAME_BENCH_GATEWAY_URL", "").strip())


def destination(path: Path | None):
    if path is None:
        return Path(mkdtemp(prefix="agent-bench-report-"))
    backend = Path(__file__).resolve().parents[2]
    path = path.absolute()
    if any(parent.is_symlink() for parent in (path, *path.parents)):
        raise ValueError("结果目录不得经过符号链接")
    path = path.resolve()
    protected = [backend / "data", backend.parent / "ref", backend.parent / "games"]
    if os.getenv("GAME_DATA_DIR"):
        protected.append(Path(os.environ["GAME_DATA_DIR"]).resolve())
    if any(path.is_relative_to(root) for root in protected):
        raise ValueError("请把报告输出到工程数据及参考资料目录之外")
    path.mkdir(mode=0o700, parents=True, exist_ok=False)
    return path


def main(argv=None):
    args = arguments(argv)
    if args.mode == "live" and not all(os.getenv(key, "").strip() for key in
                                       ("GAME_BENCH_API_KEY", "GAME_BENCH_GATEWAY_URL")):
        print("需要单独提供 GAME_BENCH_API_KEY 及 GAME_BENCH_GATEWAY_URL，未调用模型", file=sys.stderr)
        return 2
    try:
        out = destination(args.out)
        with TemporaryDirectory(prefix="agent-bench-store-") as store:
            isolate(store, args.mode == "live")
            from .suite import evaluate
            ok = asyncio.run(evaluate(args, out))
        print(f"报告目录 {out}")
        return 0 if ok else 1
    except FileExistsError:
        print("结果路径已存在，未覆盖文件", file=sys.stderr)
    except Exception as exc:
        if args.mode != "live":
            raise
        # 模型和网关错误文本可能包含配置或响应正文。
        print(f"评测未能完成，异常类型 {type(exc).__name__}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
