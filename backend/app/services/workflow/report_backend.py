"""原包试玩的 DeepAgents 文件后端。模型和子 Agent 可以阅读工程，只能新建或编辑报告。"""

from pathlib import Path

from deepagents.backends import FilesystemBackend
from deepagents.backends.protocol import EditResult, FileUploadResponse, WriteResult


class RuntimeReportBackend(FilesystemBackend):
    def __init__(self, workspace: Path, original_files: dict):
        super().__init__(root_dir=workspace, virtual_mode=True)
        self.original_files = original_files

    def _can_write_report(self, file_path: str) -> bool:
        # 先用框架的虚拟路径解析规则定位最终目标，已有 docs 原件同样受保护。
        try:
            relative = self._resolve_path(file_path).relative_to(self.cwd)
        except (OSError, RuntimeError, ValueError):
            return False
        return (len(relative.parts) >= 2 and relative.parts[0] in {"workflow", "docs"}
                and not any(part.startswith(".") for part in relative.parts)
                and relative.suffix.lower() in {".md", ".json"} and relative.as_posix() not in self.original_files)

    def write(self, file_path: str, content: str) -> WriteResult:
        if not self._can_write_report(file_path):
            return WriteResult(error="原包只读，只可在 workflow 或 docs 目录写新报告")
        return super().write(file_path, content)

    def edit(self, file_path: str, old_string: str, new_string: str, replace_all: bool = False) -> EditResult:
        if not self._can_write_report(file_path):
            return EditResult(error="原包只读，只可编辑本次新建的报告")
        return super().edit(file_path, old_string, new_string, replace_all)

    def upload_files(self, files: list[tuple[str, bytes]]) -> list[FileUploadResponse]:
        # 试玩交付由文本报告与可信浏览器工具生成，文件传入接口不能覆盖原件或安装的浏览器。
        return [FileUploadResponse(path=name, error="permission_denied") for name, _ in files]
