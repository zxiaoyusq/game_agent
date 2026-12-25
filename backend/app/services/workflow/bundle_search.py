"""只读定位工程中的压缩文本。按源文件字符分页，避免整条长行挤占模型上下文。"""

import hashlib
import json
import os
import re
from collections.abc import Callable
from pathlib import Path

from langchain_core.tools import BaseTool, tool

from app.services.workflow import import_archive
from app.services.workflow.preview import open_preview_asset
from app.services.workflow.report_backend import WorkspaceBackend
from app.services.workflow.runtime_storage import LEGACY_DIRS

_SUFFIXES = {".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".css", ".html", ".htm"}
_PRIVATE_DIRS = import_archive.RESERVED_DIRS | LEGACY_DIRS
_MAX_BYTES = 16 * 1024 * 1024
_MAX_MATCHES = 12
_PAGE_BYTES = 16_000


def _read_source(files: WorkspaceBackend, file_path: str) -> tuple[str, bytes]:
    """接受工作区虚拟根路径。复用工程路径校验与逐级禁止跟随链接的文件打开方式。"""
    name = import_archive.relative_path(file_path.removeprefix("/"))
    path = Path(name)
    if (path.suffix.lower() not in _SUFFIXES or ".." in name or file_path.endswith("/")
            or any(part.startswith((".", "~")) or part in _PRIVATE_DIRS for part in path.parts)
            or import_archive.skip_import_path(name)):
        raise ValueError("请指定工程内普通的 JS、TS、CSS 或 HTML 文件，不允许私有目录和依赖目录")
    try:
        with open_preview_asset(files.cwd, files.cwd / path) as stream:
            meta = os.fstat(stream.fileno())
            if meta.st_nlink != 1:
                raise ValueError("不允许读取具有多个硬链接的文件")
            if meta.st_size > _MAX_BYTES:
                raise ValueError("压缩代码文件上限为 16 MiB")
            # 即使读取中途文件增长，也只比已核准大小多读一个字节。
            data = stream.read(meta.st_size + 1)
            if len(data) != meta.st_size or meta.st_ctime_ns != os.fstat(stream.fileno()).st_ctime_ns:
                raise ValueError("读取期间文件已变化，请重新定位")
    except OSError as error:
        raise ValueError("文件不存在、含链接或不能读取，请检查工程路径") from error
    if re.search(rb"[\x00-\x08\x0b\x0e-\x1f\x7f]", data):
        raise ValueError("只接受 UTF-8 源码，不能读取二进制文件")
    return name, data


def inspect_bundle_file(files: WorkspaceBackend, file_path: str, patterns: list[str], offset: int = 0,
                        radius: int = 180) -> dict:
    """返回一页字面命中。保留原始换行符，字符位置从 0 起，行号和列号从 1 起。"""
    if (not 1 <= len(patterns) <= 8 or any(not 1 <= len(word) <= 128 or not word.strip() for word in patterns)
            or sum(map(len, patterns)) > 512):
        raise ValueError("请传入 1 至 8 个非空关键词，单个最多 128 字符，合计最多 512 字符")
    if not 0 <= offset <= _MAX_BYTES or not 0 <= radius <= 512:
        raise ValueError("offset 必须是文件内的非负字符位置，radius 须为 0 至 512")
    name, data = _read_source(files, file_path)
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("只接受 UTF-8 源码，不能读取二进制文件") from error
    if offset > len(text):
        raise ValueError("offset 超出文件字符范围")

    # 先定位各词的首个命中，常见词占满第一页时也能直接跳转到稀有词。
    # 每次只推进同一位置命中的词，避免高频关键词产生无界的全文件命中列表。
    found = {word: text.find(word, offset) for word in dict.fromkeys(patterns)}
    matches = []
    result = {"path": name, "sha256": hashlib.sha256(data).hexdigest(), "chars": len(text),
              "offset": offset, "first_offsets": found.copy(), "matches": matches,
              "returned": 0, "next_offset": None}
    if all(pos < 0 for pos in found.values()):
        return result
    # 汇总中的计数和下一页位置会增长，预留足够位数。上下文按 JSON 编码后的实际字节扣减。
    remaining = _PAGE_BYTES - len(json.dumps(result, ensure_ascii=False).encode()) - 16
    # 行号计算只扫描相邻命中之间的文本。兼容 CR、LF 与 CRLF，保持原字符位置不变。
    lines = text.replace("\r\n", " \n").replace("\r", "\n") if "\r" in text else text
    previous = line_start = 0
    line = 1
    while (pos := min((i for i in found.values() if i >= 0), default=-1)) >= 0:
        words = [word for word, i in found.items() if i == pos]
        start = max(0, pos - radius)
        end = pos + max(map(len, words)) + radius
        if breaks := lines.count("\n", previous, pos):
            line += breaks
            line_start = lines.rfind("\n", previous, pos) + 1
        match = {"offset": pos, "line": line, "column": pos - line_start + 1,
                 "patterns": words, "start": start, "context": text[start:end]}
        remaining -= len(json.dumps(match, ensure_ascii=False).encode()) + 2
        if len(matches) >= _MAX_MATCHES or remaining < 0:
            result["next_offset"] = pos
            break
        matches.append(match)
        previous = pos
        for word in words:
            # 保留重叠的独立位置，重复模式和相同起点仍只占一行。
            found[word] = text.find(word, pos + 1)
    result["returned"] = len(matches)
    return result


def create_bundle_search(files: WorkspaceBackend, emit: Callable) -> BaseTool:
    """绑定当前运行的工程后端，只向活动记录发送摘要。"""
    @tool
    def inspect_bundle(file_path: str, patterns: list[str], offset: int = 0, radius: int = 180) -> str:
        """压缩 JS/TS/CSS/HTML 长行优先用此工具。一次查 1~8 个区分大小写的字面词，非正则。
        offset 为源文件字符位置（从 0 起），radius 为左右各 0~512 字符。行列从 1 起。
        first_offsets 给出各词从 offset 起首次命中位置（-1 为未命中），按 next_offset 翻页。
        """
        result = inspect_bundle_file(files, file_path, patterns, offset, radius)
        summary = {k: v for k, v in result.items() if k not in {"first_offsets", "matches"}}
        emit("bundle_inspected", "已检索压缩代码中的字面关键词", {"tool": "inspect_bundle", **summary})
        return json.dumps(result, ensure_ascii=False)

    return inspect_bundle
