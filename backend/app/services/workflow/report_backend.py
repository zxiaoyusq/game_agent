"""DeepAgents 文件权限。运行私有文件、普通工程和原包试玩各自限制写入。"""

import hashlib
from dataclasses import dataclass
from pathlib import Path

from deepagents.backends import FilesystemBackend
from deepagents.backends.protocol import PERMISSION_DENIED, DeleteResult, EditResult, FileUploadResponse, WriteResult

from app.services.workflow.workspace import checked_child


@dataclass(frozen=True)
class FileWrite:
    """单次落盘的结果。工具守卫在同一把文件锁内将它与调用 ID 配对。"""

    path: str
    tool: str
    sha256: str


class RuntimeFiles(FilesystemBackend):
    """只允许访问指定虚拟根目录。SDK 的异步文件操作委派给对应的同步方法。"""

    def __init__(self, root: Path):
        super().__init__(root_dir=root, virtual_mode=True)

    def delete(self, file_path: str) -> DeleteResult:
        # 新版 SDK 默认可以递归删除。工程清理和运行数据回收只能由平台发起。
        return DeleteResult(error="工作流不允许删除文件或目录")


class WorkspaceBackend(RuntimeFiles):
    """工程改动只能经由新建或精确编辑，二进制素材另由工作流工具生成。"""

    # 每次运行独享后端，只有完成写入才产生新回执。私有摘要使用单独的 RuntimeFiles。
    last_write: FileWrite | None = None

    def _write_path(self, file_path: str) -> Path:
        # 拒绝间接写入，防止链接将已核准的报告路径指向另一个文件。
        target = checked_child(self.cwd, file_path)
        if target == self.cwd or target != self.cwd / file_path.lstrip("/") or ".." in file_path:
            raise ValueError("工程写入路径无效或包含符号链接")
        return target

    def write(self, file_path: str, content: str) -> WriteResult:
        try:
            target = self._write_path(file_path)
            payload = content.encode("utf-8")
            target.parent.mkdir(parents=True, exist_ok=True)
            # 工具锁负责同一运行内的顺序，排他创建同时防止其他进程抢先写入后被覆盖。
            with target.open("xb") as stream:
                stream.write(payload)
            self.last_write = FileWrite(target.relative_to(self.cwd).as_posix(), "write_file",
                                        hashlib.sha256(payload).hexdigest())
            return WriteResult(path=file_path)
        except FileExistsError:
            return WriteResult(error="文件已存在，请先读取并使用 edit_file 编辑")
        except ValueError as error:
            return WriteResult(error=str(error))
        except (OSError, RuntimeError):
            return WriteResult(error="无法新建工程文件，请检查路径和目录权限")

    def edit(self, file_path: str, old_string: str, new_string: str, replace_all: bool = False) -> EditResult:
        try:
            target = self._write_path(file_path)
            if target.stat().st_nlink > 1:
                return EditResult(error="不允许编辑具有多个硬链接的文件")
            if old_string.replace("\r\n", "\n").replace("\r", "\n") == new_string.replace("\r\n", "\n").replace("\r", "\n"):
                return EditResult(error="替换前后的文本相同，文件未修改")
            result = super().edit(file_path, old_string, new_string, replace_all)
            if not result.error and result.occurrences:
                # SDK 可能归一化换行符，编辑凭据使用最终字节。哈希计算留在 SDK 文件线程内。
                with target.open("rb") as stream:
                    digest = hashlib.file_digest(stream, "sha256").hexdigest()
                self.last_write = FileWrite(target.relative_to(self.cwd).as_posix(), "edit_file", digest)
            return result
        except ValueError as error:
            return EditResult(error=str(error))
        except (OSError, RuntimeError):
            return EditResult(error="工程文件不存在或无法访问")

    def upload_files(self, files: list[tuple[str, bytes]]) -> list[FileUploadResponse]:
        # 批量上传绕过编辑校验，仅允许 SDK 在运行私有目录存放媒体。
        return [FileUploadResponse(path=name, error=PERMISSION_DENIED) for name, _ in files]


class RuntimeReportBackend(WorkspaceBackend):
    """只读任务写报告，独立测试可补脚本。原包自带的同名文档和脚本均受保护。"""

    def __init__(self, workspace: Path, original_files: dict, *, allow_tests: bool = False):
        super().__init__(workspace)
        self.original_files = original_files
        self.allow_tests = allow_tests

    def _write_path(self, file_path: str) -> Path:
        target = super()._write_path(file_path)
        relative = target.relative_to(self.cwd)
        from app.services.workflow.validation import is_test_script
        report = (len(relative.parts) >= 2 and relative.parts[0] in {"workflow", "docs"}
                  and relative.suffix.lower() in {".md", ".json"})
        if (any(part.startswith(".") for part in relative.parts) or relative.as_posix() in self.original_files
                or not (report or self.allow_tests and is_test_script(relative))):
            raise ValueError("原包只读，只可在 workflow 或 docs 目录新建和编辑报告")
        return target
