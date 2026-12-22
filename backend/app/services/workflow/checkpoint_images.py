"""让图状态只保存工具图片的摘要，模型调用时再读取本次运行冻结的原始字节。"""

import asyncio
import base64
import hashlib
import os
import re
import stat
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from uuid import uuid4

from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import ToolMessage

from app.services.workflow.model_messages import inline_image_data


# 此字段仅用于平台构造的工具内容块；用户文字和外部 URL 均不参与查找文件。
_REF = "_workflow_checkpoint_image_v1"
_DIGEST = re.compile(r"[0-9a-f]{64}")
_MIME = re.compile(r"image/[a-z0-9.+-]{1,64}", re.IGNORECASE)


@dataclass(frozen=True)
class ImageReference:
    """只解析工具回执里的平台引用，分配图片预算时不需要打开快照。"""

    digest: str
    size: int
    mime: str

    @classmethod
    def from_block(cls, block):
        if not isinstance(block, dict) or _REF not in block:
            return None
        ref = block[_REF]
        if isinstance(ref, dict):
            digest, size, mime = ref.get("sha256"), ref.get("bytes"), ref.get("mime")
            if (isinstance(digest, str) and _DIGEST.fullmatch(digest)
                    and type(size) is int and size >= 0 and isinstance(mime, str) and _MIME.fullmatch(mime)):
                return cls(digest, size, mime)
        raise ValueError("运行图片引用格式无效")


class ImageChecks:
    """仅缓存本次运行已核对的文件版本，不保留像素。每次都重新安全打开，替换或原地更新后重算摘要。"""

    def __init__(self):
        self.verified = {}
        self.lock = Lock()

    @staticmethod
    def _version(file, size):
        info = os.fstat(file.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size != size:
            raise ValueError("运行图片快照类型或大小异常")
        return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns

    def check(self, file, size, digest, *, pixels=False):
        key = self._version(file, size)
        with self.lock:
            if not pixels and self.verified.get(key) == digest:
                return None
        # 即使缓存命中，真正交给模型或图片处理器的字节也必须重新核对。
        raw = file.read() if pixels else None
        actual = hashlib.sha256(raw) if pixels else hashlib.file_digest(file, "sha256")
        if actual.hexdigest() != digest or self._version(file, size) != key:
            raise ValueError("运行图片快照摘要不一致，无法恢复原图")
        with self.lock:
            if len(self.verified) >= 512 and key not in self.verified:
                self.verified.pop(next(iter(self.verified)))
            self.verified[key] = digest
        return raw


def _mime(block, encoded, offset):
    """统一框架及不同模型兼容层的内联图片格式，保留原 MIME。"""
    if offset:
        value = encoded[5:offset - len(";base64,")]
    else:
        source = block.get("source") or {}
        value = block.get("mime_type") or (source.get("media_type") if isinstance(source, dict) else None)
    if not isinstance(value, str) or not _MIME.fullmatch(value):
        raise ValueError("工具图片没有有效的媒体类型，请确认文件格式后重新读取")
    return value.lower()


class CheckpointImageMiddleware(AgentMiddleware):
    """同一次运行的重复读图共用一份不可变原件；仅替换工具调用结果和模型请求副本。"""

    def __init__(self, directory: Path):
        # 平台传入固定的 STORE/inputs/<run_id>/checkpoint-images，不接受工具指定目录。
        self.directory = directory
        self.checks = ImageChecks()

    @contextmanager
    def _directory_fd(self, *, create):
        """从受信存储根逐层打开私有目录，拒绝符号链接及并发目录替换。"""
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        root = self.directory.parents[2]
        fd = os.open(root, flags)
        try:
            for component in self.directory.relative_to(root).parts:
                if create:
                    try:
                        os.mkdir(component, mode=0o700, dir_fd=fd)
                    except FileExistsError:
                        pass
                    else:
                        # 子目录也需持久化，避免检查点提交后断电却只找不到新目录。
                        os.fsync(fd)
                child = os.open(component, flags, dir_fd=fd)
                os.close(fd)
                fd = child
            yield fd
        finally:
            os.close(fd)

    @staticmethod
    def _freeze_file(directory, digest, raw):
        """先完成同目录临时文件，再发布完整内容；重复读取不重写原件。"""
        try:
            info = os.stat(digest, dir_fd=directory, follow_symlinks=False)
        except FileNotFoundError:
            pass
        else:
            if not stat.S_ISREG(info.st_mode) or info.st_size != len(raw):
                raise ValueError("运行图片快照类型或大小异常")
            return
        temporary = "." + uuid4().hex
        fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=directory)
        try:
            with os.fdopen(fd, "wb") as file:
                file.write(raw)
                file.flush()
                os.fsync(file.fileno())
            os.replace(temporary, digest, src_dir_fd=directory, dst_dir_fd=directory)
            os.fsync(directory)
        finally:
            try:
                os.unlink(temporary, dir_fd=directory)
            except FileNotFoundError:
                pass

    def _freeze(self, message):
        content = []
        with self._directory_fd(create=True) as directory:
            for block in message.content:
                data = inline_image_data(block)
                if not data:
                    # 工具自己提供的同名扩展字段不能升级为平台签发的文件引用。
                    content.append({k: v for k, v in block.items() if k != _REF}
                                   if isinstance(block, dict) and _REF in block else block)
                    continue
                encoded, offset = data
                mime = _mime(block, encoded, offset)
                try:
                    raw = base64.b64decode(encoded[offset:], validate=True)
                except ValueError as exc:
                    raise ValueError("工具图片 Base64 无效，无法冻结原件") from exc
                digest = hashlib.sha256(raw).hexdigest()
                self._freeze_file(directory, digest, raw)
                content.append({"type": "text", "text": f"工具图片（{mime}，{len(raw)} 字节，SHA-256 {digest}）",
                                _REF: {"sha256": digest, "bytes": len(raw), "mime": mime}})
        return message.model_copy(update={"content": content})

    def read(self, ref: ImageReference, *, pixels=True):
        """只按已校验的摘要打开运行私有快照。省略图片或命中预览缓存时仍检查原件。"""
        try:
            with self._directory_fd(create=False) as directory:
                fd = os.open(ref.digest, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
                with os.fdopen(fd, "rb") as file:
                    return self.checks.check(file, ref.size, ref.digest, pixels=pixels)
        except OSError as exc:
            raise ValueError("无法读取本次运行的图片快照，请检查私有存储并恢复原件后继续") from exc

    def _restore(self, messages):
        # 缓存只活到本次请求，相同图片的多条回执可引用同一个 Base64 字符串。
        cache, result = {}, []
        for message in messages:
            if not _has_reference(message):
                result.append(message)
                continue
            blocks = []
            for block in message.content:
                ref = ImageReference.from_block(block)
                if not ref:
                    blocks.append(block)
                    continue
                key = (ref.digest, ref.size)
                if key not in cache:
                    cache[key] = base64.b64encode(self.read(ref)).decode("ascii")
                blocks.append({"type": "image", "base64": cache[key], "mime_type": ref.mime})
            result.append(message.model_copy(update={"content": blocks}))
        return result

    async def awrap_tool_call(self, request, handler):
        result = await handler(request)
        if isinstance(result, ToolMessage) and isinstance(result.content, list) and any(
                inline_image_data(block) or isinstance(block, dict) and _REF in block for block in result.content):
            return await asyncio.to_thread(self._freeze, result)
        return result

    async def awrap_model_call(self, request, handler):
        if not any(_has_reference(message) for message in request.messages):
            return await handler(request)
        messages = await asyncio.to_thread(self._restore, request.messages)
        return await handler(request.override(messages=messages))


def _has_reference(message):
    return isinstance(message, ToolMessage) and isinstance(message.content, list) and any(
        isinstance(block, dict) and _REF in block for block in message.content)
