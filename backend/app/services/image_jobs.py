"""单张图片的持久回执与后台派发。只保存请求指纹，绝不从磁盘重放提示词。"""

from __future__ import annotations

import asyncio
import hashlib
import io
import os
import re
import sqlite3
import tempfile
from contextlib import ExitStack, closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from PIL import Image

from app.services.workflow import art_processing
from app.services.workflow.submissions import describe_submission


MAX_ACTIVE_JOBS = 2  # 每个存储目录合计，含等待首次调度的作业；满时不再积压请求。
MAX_REFERENCES = 4
MAX_OUTPUT_BYTES = 64 * 1024 * 1024  # 最大请求画布即便为 16 位 RGBA，未压缩像素也小于此限。
_IDENTIFIER = re.compile(r"[a-z0-9_-]{1,128}")
_INTERRUPTED = "图片作业已中断，未自动重新派发"
_NOT_FOUND = "图片作业不存在"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _metadata(row: sqlite3.Row) -> dict:
    """公开字段用白名单投影，内部身份、请求指纹和文件定位不进入回执。"""
    result = {key: row[key] for key in ("id", "status", "project_id", "model", "size", "quality",
                                        "reference_count", "created_at", "updated_at")}
    if row["status"] == "completed":
        result.update({key: row[key] for key in ("width", "height", "bytes", "sha256")}, content_type="image/png")
    elif row["error"]:
        result["error"] = row["error"]
    return result


def _reference_names(client_id: str, paths: list[str]) -> list[str]:
    """只认上传接口的内容地址。先检查命名空间，再允许任何文件系统查询。"""
    if not isinstance(paths, list) or len(paths) > MAX_REFERENCES:
        raise ValueError("一次最多使用 4 张已上传的参考图")
    result = []
    for path in paths:
        if not isinstance(path, str) or len(path) > 1024:
            raise ValueError("参考图必须使用上传回执中的相对路径")
        name = path.removeprefix("ref/")
        parts = name.split("/")
        if len(parts) != 4 or parts[0] != "mcp-inputs" or not re.fullmatch(r"[0-9a-f]{64}", parts[2]):
            raise ValueError("仅接受本客户端已上传图片的内容地址")
        if parts[1] != client_id:
            raise PermissionError("无权引用其他客户端上传的图片")
        if Path(parts[3]).suffix.lower() not in art_processing.IMAGE_FORMATS:
            raise ValueError("参考图只支持 PNG、JPEG 或 WebP")
        result.append(name)
    return result


def _read_references(root: Path, client_id: str, names: list[str]) -> list:
    from app.services import art_image
    from app.services.workflow.reference_inputs import validate_references

    # 共用上传目录的逐段防链接校验；网关使用本次已验真的字节，不再按路径打开文件。
    try:
        validate_references(root, client_id, names)
        references = []
        for index, name in enumerate(names, 1):
            source = root / "ref" / name
            if not source.is_file():
                raise ValueError("参考图必须是普通文件")
            with source.open("rb") as stream:
                data = stream.read(art_processing.MAX_IMAGE_BYTES + 1)
            if len(data) > art_processing.MAX_IMAGE_BYTES:
                raise ValueError("参考图超过大小上限")
            if hashlib.sha256(data).hexdigest() != source.parent.name:
                raise ValueError("参考图与上传内容地址不一致")
            decoded, fmt = art_processing.decode_art_image(data)
            with decoded:
                if art_processing.IMAGE_FORMATS[source.suffix.lower()] != fmt:
                    raise ValueError("参考图真实编码与后缀不一致")
            references.append(art_image.ReferenceImage(f"reference-{index}{art_processing.FORMAT_SUFFIXES[fmt]}",
                                                       data, f"image/{fmt.lower()}"))
        return references
    except FileNotFoundError:
        raise FileNotFoundError("上传的参考图不存在") from None
    except Exception:
        # 底层文件、解码异常可能带主机路径或源文件片段，不能传给客户端。
        raise ValueError("参考图不可用，请检查上传路径、内容摘要、图片编码和尺寸上限") from None


def _png_info(data: bytes, size: str) -> tuple[int, int, int, str]:
    """验证容器和完整像素后才计算交付摘要；不冒充请求尺寸，也不重采样或补发。"""
    if not isinstance(data, bytes) or len(data) > MAX_OUTPUT_BYTES or not data.endswith(b"\0\0\0\0IEND\xaeB`\x82"):
        raise ValueError("图片网关未返回大小受限且完整的 PNG")
    width, height = map(int, size.split("x"))
    # 请求尺寸已经过网关白名单；解压前核对实际画布，不能套用参考图的 10MB 上传限制。
    with Image.open(io.BytesIO(data), formats=("PNG",)) as image:
        if image.size != (width, height) or image.n_frames != 1:
            raise ValueError("PNG 必须为请求尺寸的单帧图片")
        image.verify()
    with Image.open(io.BytesIO(data), formats=("PNG",)) as image:
        image.load()
    return width, height, len(data), hashlib.sha256(data).hexdigest()


class ImageJobs:
    """每个实例在一个事件循环中派发；查询可跨线程，幂等与容量由存储事务保证。"""

    def __init__(self, root: Path, store: Path):
        self.root = root
        self.store = store
        self._database = store / "jobs.sqlite3"
        self._admission = asyncio.Lock()
        self._tasks: dict[str, asyncio.Task] = {}
        self._closed = False

    @contextmanager
    def _db(self, *, create: bool = False):
        """短事务不跨 await。每次调用独立连接，读取不存在的库不建目录或文件。"""
        if not create and not self._database.is_file():
            raise FileNotFoundError(_NOT_FOUND)
        if create:
            try:
                self.store.mkdir(mode=0o700, parents=True, exist_ok=True)
            except OSError:
                raise ValueError("图片作业存储不可用") from None
        try:
            with closing(sqlite3.connect(self._database, timeout=3)) as db, db:
                db.row_factory = sqlite3.Row
                if create:
                    db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                        id TEXT PRIMARY KEY, owner TEXT NOT NULL, request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
                        status TEXT NOT NULL, project_id TEXT, model TEXT NOT NULL, size TEXT NOT NULL, quality TEXT NOT NULL,
                        reference_count INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                        width INTEGER, height INTEGER, bytes INTEGER, sha256 TEXT, error TEXT, UNIQUE(owner, request_id))""")
                    db.execute("CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status)")
                yield db
        except sqlite3.Error:
            raise ValueError("图片作业存储暂不可用") from None

    @contextmanager
    def _job_lock(self, job_id: str):
        """每个活动作业一把本机 SQLite 独占锁，进程死亡即释放，不需要心跳或超时猜测。"""
        path = self.store / f".{job_id}.lock"
        acquired = False
        try:
            with closing(sqlite3.connect(path, timeout=0)) as lock:
                try:
                    lock.execute("BEGIN EXCLUSIVE")
                    acquired = True
                except sqlite3.OperationalError as error:
                    if error.sqlite_errorcode not in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED):
                        raise
                yield acquired
        except sqlite3.Error:
            raise ValueError("图片作业存储锁暂不可用") from None
        finally:
            if acquired:
                path.unlink(missing_ok=True)

    def recover(self) -> int:
        """启动期显式调用，返回标为中断的条数；即使共享存储也不会中断持锁的活动作业。"""
        if not self._database.is_file():
            return 0
        recovered = 0
        with self._db() as db:
            db.execute("BEGIN IMMEDIATE")
            for row in db.execute("SELECT id FROM jobs WHERE status IN ('queued','running')").fetchall():
                with self._job_lock(row["id"]) as acquired:
                    if acquired:
                        db.execute("UPDATE jobs SET status='interrupted', error=?, updated_at=? WHERE id=?",
                                   (_INTERRUPTED, _now(), row["id"]))
                        recovered += 1
        return recovered

    @staticmethod
    def _check_submission(db, owner: str, request_id: str, fingerprint: str) -> dict | None:
        """重复请求不占名额；饱和时不读取参考图，最终写事务内再检查一次。"""
        row = db.execute("SELECT * FROM jobs WHERE owner=? AND request_id=?", (owner, request_id)).fetchone()
        if row is not None:
            if row["fingerprint"] != fingerprint:
                raise ValueError("request_id 已用于不同参数，请为新请求使用新标识")
            return _metadata(row)
        if db.execute("SELECT count(*) FROM jobs WHERE status IN ('queued','running')").fetchone()[0] >= MAX_ACTIVE_JOBS:
            raise ValueError("图片作业并发已满，请稍后用原 request_id 重试")
        return None

    async def start(self, *, client_id: str, project_id: str | None, request_id: str, prompt: str,
                    size: str, quality: str, model: str | None, reference_paths: list[str]) -> dict:
        if not isinstance(client_id, str) or not _IDENTIFIER.fullmatch(client_id):
            raise ValueError("客户端标识无效")
        if project_id is not None and (not isinstance(project_id, str) or not _IDENTIFIER.fullmatch(project_id)):
            raise ValueError("项目标识无效")
        if not isinstance(request_id, str) or not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 20_000:
            raise ValueError("必须提供 request_id 和 1 至 20000 字符的非空提示词")
        if not isinstance(size, str) or not isinstance(quality, str) or (model is not None and
                (not isinstance(model, str) or not 1 <= len(model) <= 200)):
            raise ValueError("图片尺寸、质量或型号无效")
        names = _reference_names(client_id, reference_paths)
        payload = dict(project_id=project_id, prompt=prompt, size=size, quality=quality, model=model, reference_paths=names)
        fingerprint = describe_submission(request_id, f"mcp:{client_id}:image", payload)["sha256"]

        # 同实例逐一验图，避免同时解码大量输入；已有回执不再依赖参考图或当前网关配置。
        async with self._admission:
            if self._closed:
                raise ValueError("图片作业服务已关闭")
            with self._db(create=True) as db:
                db.execute("BEGIN")  # 同一快照读取幂等键和容量，不能把刚由对端受理的重试误判为满额。
                previous = self._check_submission(db, client_id, request_id, fingerprint)
            if previous is not None:
                return previous
            # 网关导入会加载服务器配置，不能放在模块顶层或构造器中。
            from app.services import art_image

            if size not in art_image.ALLOWED_SIZES or quality not in art_image.ALLOWED_QUALITIES:
                raise ValueError("不支持所选图片尺寸或质量")
            try:
                selected = art_image.model_candidates(model)[0]
            except (ValueError, RuntimeError):
                raise ValueError("图片型号不可用，请检查服务器已启用的型号") from None
            references = await asyncio.to_thread(_read_references, self.root, client_id, names) if names else []
            if self._closed:
                raise ValueError("图片作业服务已关闭")
            with ExitStack() as pending:
                with self._db() as db:
                    # 跨实例在写事务中二次判重，先查重再查容量；旧请求不占新名额。
                    db.execute("BEGIN IMMEDIATE")
                    previous = self._check_submission(db, client_id, request_id, fingerprint)
                    if previous is not None:
                        return previous
                    job_id, now = uuid4().hex, _now()
                    if not pending.enter_context(self._job_lock(job_id)):
                        raise ValueError("图片作业标识冲突，请稍后重试")
                    row = db.execute("""INSERT INTO jobs (id, owner, request_id, fingerprint, status, project_id, model,
                        size, quality, reference_count, created_at, updated_at) VALUES (?,?,?,?,'queued',?,?,?,?,?,?,?) RETURNING *""",
                        (job_id, client_id, request_id, fingerprint, project_id, selected, size, quality, len(names), now, now)).fetchone()
                    receipt = _metadata(row)

                # 落盘后无 await 地转交持锁权；即使协程第一步前被取消，完成回调也会释放锁。
                task = asyncio.create_task(self._run(receipt, prompt, references), name=f"image-{job_id}")
                self._tasks[job_id] = task
                pending.callback(self._tasks.pop, job_id, None)
                held = pending.pop_all()
                task.add_done_callback(lambda _: held.close())
                return receipt.copy()

    def _stop(self, job_id: str, status: str, error: str):
        with self._db() as db:
            db.execute("""UPDATE jobs SET status=?, error=?, updated_at=? WHERE id=? AND status IN ('queued','running')""",
                       (status, error, _now(), job_id))

    async def _run(self, receipt: dict, prompt: str, references: list):
        from app.services import art_image

        job_id = receipt["id"]
        failure = "图片网关调用失败，作业未重新派发"
        publication = None
        try:
            with self._db() as db:
                if not db.execute("UPDATE jobs SET status='running', updated_at=? WHERE id=? AND status='queued'",
                                  (_now(), job_id)).rowcount:
                    return
            options = dict(prompt=prompt, size=receipt["size"], quality=receipt["quality"], model=receipt["model"])
            data = (await art_image.edit(**options, references=references) if references
                    else await art_image.generate(**options))
            failure = "网关返回的不是符合请求尺寸的完整 PNG，未发布图片"
            info = await asyncio.to_thread(_png_info, data, receipt["size"])
            failure = "图片成果保存失败，未发布图片"
            publication = asyncio.create_task(asyncio.to_thread(self._publish, job_id, data, info))
            await asyncio.shield(publication)
        except asyncio.CancelledError:
            self._stop(job_id, "interrupted", _INTERRUPTED)
            # 线程不可强制取消。撤销 running 后等它清理临时文件，不能让发布越过关停边界。
            if publication is not None:
                await asyncio.gather(publication, return_exceptions=True)
            raise
        except Exception:
            # 上游异常可能包含认证信息、提示词或主机路径，只存固定阶段说明。
            self._stop(job_id, "failed", failure)

    def _publish(self, job_id: str, data: bytes, info: tuple[int, int, int, str]):
        # 先完整写入私有临时文件，再硬链接独占发布；只有事务提交后才能下载。
        target = self.store / f"{job_id}.png"
        with tempfile.NamedTemporaryFile(dir=self.store) as staged:
            staged.write(data)
            staged.flush()
            os.fsync(staged.fileno())
            linked = False
            try:
                with self._db() as db:
                    if db.execute("""UPDATE jobs SET status='completed', width=?, height=?, bytes=?, sha256=?, updated_at=?
                                     WHERE id=? AND status='running'""", (*info, _now(), job_id)).rowcount:
                        os.link(staged.name, target)
                        linked = True
            except BaseException:
                if linked:  # 只撤回本次新建的链接，绝不删除冲突的既有文件。
                    target.unlink(missing_ok=True)
                raise

    def get(self, job_id: str, client_id: str) -> dict:
        """只按不透明作业标识查询；项目授权留给 MCP，持有相同项目也不能跨 owner。"""
        if not isinstance(job_id, str) or not re.fullmatch(r"[a-f0-9]{32}", job_id):
            raise FileNotFoundError(_NOT_FOUND)
        with self._db() as db:
            row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
            if row is None:
                raise FileNotFoundError(_NOT_FOUND)
            if row["owner"] != client_id:
                raise PermissionError("无权访问该图片作业")
            return _metadata(row)

    def file(self, job_id: str, client_id: str) -> tuple[dict, Path]:
        record = self.get(job_id, client_id)
        if record["status"] != "completed":
            raise ValueError("只有已完成的图片作业可以下载")
        path = self.store / f"{job_id}.png"
        try:
            if path.is_symlink() or not path.is_file():
                raise FileNotFoundError
            with path.open("rb") as stream:
                if (os.fstat(stream.fileno()).st_size != record["bytes"]
                        or hashlib.file_digest(stream, "sha256").hexdigest() != record["sha256"]):
                    raise ValueError("图片文件与交付摘要不一致")
        except OSError:
            raise FileNotFoundError("已发布的图片文件不可用") from None
        return record, path

    async def shutdown(self) -> None:
        """先关闭受理入口，再取消并等待派发；尚未进入协程的 queued 作业也必须留下终态。"""
        self._closed = True
        async with self._admission:
            tasks = self._tasks.copy()
            for job_id, task in tasks.items():
                self._stop(job_id, "interrupted", _INTERRUPTED)
                task.cancel()
            if tasks:
                await asyncio.gather(*tasks.values(), return_exceptions=True)
