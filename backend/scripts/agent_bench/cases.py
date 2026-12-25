"""三个基准共用同一份合成工程。验收从磁盘读取产物，不采信模型自报的修改或测试结果。"""

import asyncio
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from app.services.workflow import import_runtime

CASES = ("inventory", "levels", "modules")
_PARTS = range(1, 5)
_PATHS = {"inventory": "inventory/pack-{}.json", "levels": "levels/level-{}.json", "modules": "modules/rule-{}.mjs"}
_RULES = (
    "生命恢复。当前生命 a 加治疗量 b，最多 100",
    "连击得分。基础分 a 乘以连击倍率，倍率为已有连击数 b 加 1，最高 5 倍",
    "实际伤害。攻击力 a 减护甲 b，最低 0",
    "环形棋盘。位置 a 加有符号步数 b，返回绕任意圈后对应的 0 到 7 号格",
)
# 输入传给隔离进程，预期值只保留在验收端。覆盖零值、临界值、溢出及反向移动。
_CHECKS = (
    ([(0, 0), (7, 11), (83, 17), (96, 20), (100, 2)], [0, 18, 100, 100, 100]),
    ([(3, 0), (14, 2), (20, 4), (7, 12), (0, 1)], [3, 42, 100, 35, 0]),
    ([(0, 4), (12, 0), (8, 8), (4, 11), (19, 3)], [0, 12, 0, 0, 16]),
    ([(0, -1), (7, 1), (2, -21), (6, 0), (5, 29)], [7, 0, 5, 6, 2]),
)


def targets(case: str) -> list[str]:
    """按任务编号给出唯一允许更改的文件集合。"""
    return [] if case == "inventory" else [_PATHS[case].format(i) for i in _PARTS]


def _json(data: dict) -> bytes:
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def _level(i: int) -> dict:
    return {"id": i, "moves": 20 + i, "seconds": 60 + 2 * i, "goal": {"pairs": 8 + i, "bonus": 20 + i}}


def prepare(root: Path) -> None:
    """不用随机数或时间戳，同一份输入也包含与当前任务无关的文件。"""
    for directory in CASES:
        (root / directory).mkdir(parents=True)
    for i in _PARTS:
        sprites = [f"tile-{i}-{j}.webp" for j in range(1, i + 5)]
        (root / _PATHS["inventory"].format(i)).write_bytes(_json({"pack": i, "sprites": sprites}))
        (root / _PATHS["levels"].format(i)).write_bytes(_json(_level(i)))
        (root / _PATHS["modules"].format(i)).write_bytes(b"export function apply(a, b) {\n  return 0;\n}\n")


def unit(case: str, i: int) -> str:
    """每一项可原样作为独立委派描述。"""
    if i not in _PARTS:
        raise ValueError("任务编号应为 1 到 4")
    path = _PATHS[case].format(i)
    if case == "inventory":
        return (f"只读盘点 {path}。用 eval 中的 await tools.inspectAssets({{paths:['{path}']}}) 核对，"
                "返回 [文件字节数, SHA256 小写前 8 位字符串]。")
    if case == "levels":
        return f"用 read_file 读取 {path}，用 edit_file 仅将 moves 减 2、seconds 加 5，保留其余所有字节。"
    return f"在 {path} 实现导出的纯函数 apply(a, b)，返回整数。{_RULES[i - 1]}。"


def instructions(case: str) -> str:
    task = "\n".join(f"{i}. {unit(case, i)}" for i in _PARTS)
    if case == "inventory":
        return (task + '\n严禁写文件。最终只返回严格 JSON，唯一字段 packs 的值是按编号升序排列的四行数组，'
                '每行格式为 [整数,"8位小写十六进制"]，不加代码围栏或解释。')
    extra = "输入均为整数，除步数可为负外其余非负。函数运行时不得引入依赖、打印日志或读写文件。" if case == "modules" else ""
    return f"{task}\n{extra}只修改以上四个文件，不新建文件。最终用中文简述改动。"


def _read(root: Path, path: str) -> bytes:
    source = import_runtime.plain_path(root, path)
    info = source.stat()
    if not source.is_file() or info.st_nlink != 1 or info.st_size > 64 * 1024:
        raise ValueError("应为不超过 64 KiB 的独立普通文件")
    return source.read_bytes()


async def _check_module(source: bytes, i: int) -> bool:
    """每个模块单独装入无网络、只读的验证副本。缺少隔离器时直接失败。"""
    inputs, expected = _CHECKS[i - 1]
    script = ("import {apply} from './rule.mjs';"
              f"console.log(JSON.stringify({json.dumps(inputs)}.map(([a,b])=>apply(a,b))));")
    with TemporaryDirectory() as tmp:
        workspace = Path(tmp)
        (workspace / "rule.mjs").write_bytes(source)
        command = import_runtime.sandbox_command(workspace, [
            "--remount-ro", "/workspace", "node", "--max-old-space-size=64", "--input-type=module", "--eval", script,
        ], network=False)
        result = await import_runtime.execute_sandbox(command, timeout=5)
    if result["exit_code"]:
        return False
    actual = json.loads(result["output"])
    return actual == expected and all(type(value) is int for value in actual)


async def verify(case: str, root: Path, summary: str) -> list[str]:
    """返回逐项失败原因。外层统一核对写入来源、允许修改的路径及未触碰文件。"""
    failures = []
    rows = []
    for i in _PARTS:
        path = _PATHS[case].format(i)
        try:
            content = _read(root, path)
            if case == "inventory":
                rows.append([len(content), hashlib.sha256(content).hexdigest()[:8]])
            elif case == "levels":
                level = _level(i)
                level["moves"] -= 2
                level["seconds"] += 5
                if content != _json(level):
                    failures.append(f"{path} 的步数、时限或保留内容不符")
            elif not await _check_module(content, i):
                failures.append(f"{path} 未通过规则验收")
        except TimeoutError:
            failures.append(f"{path} 执行超时")
        except (OSError, ValueError, RecursionError) as exc:
            failures.append(f"{path} 无法验收，{exc}")
    if case == "inventory":
        try:
            # 保留键值对顺序以拒绝重复字段，避免 JSON 数值 100.0 被视作整数 100。
            pairs = json.loads(summary, object_pairs_hook=list, parse_float=lambda _: None)
            if pairs != [("packs", rows)]:
                failures.append("清单的字段、顺序、字节数或摘要不符")
        except (ValueError, RecursionError):
            failures.append("清单必须是单个合法 JSON 对象")
    return failures
