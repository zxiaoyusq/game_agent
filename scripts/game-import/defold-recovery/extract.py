"""读取用户提交的单个 Defold 运行 ZIP，生成原始脚本与图集交接，不执行包内代码。"""

import argparse
import json
from pathlib import Path

from archive import extract
from assets import extract_assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("tools", type=Path)
    args = parser.parse_args()
    result = extract(args.runtime, args.output, args.tools / "bob.jar")
    if result["unresolved"] or not result["compiled_modules"] or not (args.output / "defold/game.project").is_file():
        raise ValueError("缺少主工程、文本脚本或完整分包，请提供可编辑源码")
    # 不将还原脚本称为已回编版本。区分媒体清单、脚本原文和编辑器构建证据。
    result["art"] = extract_assets(args.output, args.tools / "basisu")
    (args.output / "index/runtime.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
