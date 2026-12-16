"""单图作业离线回归：真实图片与本机临时存储，仅图片网关使用替身。"""

import asyncio
import hashlib
import io
import json
import os
import shutil
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
import zlib
from collections import namedtuple
from contextlib import contextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from PIL import Image

from app import services
from app.services import image_jobs
from app.services.workflow import art_processing
from tests.offline_business import offline_images


def picture(size=(1024, 1024), fmt="PNG", **options):
    with io.BytesIO() as buffer, Image.new("RGB", size, "teal") as image:
        image.save(buffer, fmt, **options)
        return buffer.getvalue()


class ImageJobsTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        cls.png = picture()

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.store = self.root / "private-jobs"

        def candidates(model):
            if model not in (None, "fixture-1", "fixture-2"):
                raise ValueError("不可公开的网关配置")
            return [model or "fixture-1"]

        # 整个网关在延迟导入边界替换，测试不加载服务器配置或凭据。
        self.gateway = SimpleNamespace(
            ALLOWED_SIZES={"1024x1024", "3584x2016"}, ALLOWED_QUALITIES={"low", "medium", "high", "auto"},
            model_candidates=Mock(side_effect=candidates), generate=AsyncMock(return_value=self.png),
            edit=AsyncMock(return_value=self.png), ReferenceImage=namedtuple("ReferenceImage", "filename data content_type"))
        self.enterContext(patch.object(services, "art_image", self.gateway, create=True))
        self.jobs = self.service()
        self.args = dict(client_id="client-a", project_id=None, request_id="draw:1", prompt="仅用于测试的私有需求",
                         size="1024x1024", quality="high", model=None, reference_paths=[])

    def service(self, store=None):
        jobs = offline_images(self.root, store or self.store)
        self.addAsyncCleanup(jobs.shutdown)
        return jobs

    async def start(self, jobs=None, **changes):
        return await (jobs or self.jobs).start(**{**self.args, **changes})

    async def terminal(self, job_id, client="client-a", jobs=None):
        async with asyncio.timeout(5):
            while True:
                result = (jobs or self.jobs).get(job_id, client)
                if result["status"] not in {"queued", "running"}:
                    return result
                await asyncio.sleep(0.005)

    def hold_gateway(self):
        entered, release = asyncio.Event(), asyncio.Event()

        async def generate(**options):
            entered.set()
            await release.wait()
            return self.png

        self.gateway.generate.side_effect = generate
        return entered, release

    def source(self, name, data, client="client-a", digest=None):
        relative = Path("mcp-inputs") / client / (digest or hashlib.sha256(data).hexdigest()) / name
        path = self.root / "ref" / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return relative.as_posix()

    def test_fresh_import_constructor_and_empty_recovery_have_no_side_effects(self):
        # 全新解释器内拒绝任何写入或联网，能捕获间接导入生产配置产生的目录创建。
        script = '''
import os, sys
from pathlib import Path
def audit(event, args):
    if (event == "open" and args[2] & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC)
            or event in {"os.mkdir", "os.rename", "os.remove", "socket.connect"}):
        raise AssertionError("预检不应写盘或联网")
sys.addaudithook(audit)
from app.services.image_jobs import ImageJobs
root = Path(sys.argv[1])
jobs = ImageJobs(root, root / "jobs")
try:
    jobs.recover()
except RuntimeError as error:
    assert "PostgreSQL" in str(error)
else:
    raise AssertionError("无 PostgreSQL 配置时不能隐式切换存储")
assert "app.config" not in sys.modules and "app.services.art_image" not in sys.modules
'''
        subprocess.run([sys.executable, "-B", "-c", script, str(self.root)], check=True, timeout=10,
                       cwd=self.root, env={"PYTHONPATH": str(Path(__file__).resolve().parents[1])})
        self.assertEqual(self.jobs.recover(), 0)
        with self.assertRaises(FileNotFoundError):
            self.jobs.get("0" * 32, "client-a")
        self.assertEqual(list(self.root.iterdir()), [])

    async def test_concurrent_receipts_owner_and_download_digest(self):
        entered, release = self.hold_gateway()
        peer = self.service()
        first, *repeats = await asyncio.gather(self.start(), *(self.start(peer) for _ in range(8)))
        job_id = first["id"]
        self.assertEqual(first["status"], "queued")
        self.assertTrue(all(item["id"] == job_id for item in repeats))
        self.assertIsNone(first["project_id"])
        await asyncio.wait_for(entered.wait(), 2)
        self.assertEqual(self.jobs.get(job_id, "client-a")["status"], "running")
        with self.assertRaises(ValueError):
            self.jobs.file(job_id, "client-a")
        for method in (peer.get, peer.file):
            with self.assertRaises(PermissionError):
                method(job_id, "client-b")
            with self.assertRaises(FileNotFoundError):
                method("../../elsewhere", "client-a")
        for changes in ({"prompt": self.args["prompt"] + " "}, {"project_id": "project-1"}, {"quality": "low"},
                        {"size": "3584x2016"}, {"model": "fixture-1"}):
            with self.subTest(changes=changes), self.assertRaisesRegex(ValueError, "不同参数"):
                await self.start(**changes)
        # 导入/构造、显式恢复都不应改动另一实例正在付费的请求。
        observer = self.service()
        self.assertEqual(observer.recover(), 0)
        self.assertEqual(observer.get(job_id, "client-a")["status"], "running")
        release.set()
        result = await self.terminal(job_id)
        self.assertEqual(result["status"], "completed", result)
        metadata, path = observer.file(job_id, "client-a")
        self.assertEqual(metadata, result)
        self.assertEqual(path.read_bytes(), self.png)
        self.assertEqual((result["width"], result["height"], result["bytes"]), (1024, 1024, len(self.png)))
        self.assertEqual(result["sha256"], hashlib.sha256(self.png).hexdigest())
        self.assertEqual(result["content_type"], "image/png")
        self.assertEqual(result["model"], "fixture-1")
        self.assertFalse({"prompt", "owner", "client_id", "path", "request_id", "fingerprint"} & result.keys())
        self.assertNotIn(str(self.root), json.dumps(result, ensure_ascii=False))
        self.assertNotIn(self.args["prompt"].encode(), (self.store / "jobs.sqlite3").read_bytes())
        with self.assertRaises(PermissionError):
            observer.file(job_id, "client-b")
        self.gateway.generate.assert_awaited_once_with(prompt=self.args["prompt"], size="1024x1024", quality="high", model="fixture-1")
        self.gateway.edit.assert_not_awaited()

    async def test_two_event_loops_race_to_claim_the_same_request(self):
        # 屏障确保双方都读到“尚未提交”，实际竞争发生在持久写事务，不只是同一循环顺序执行。
        both_checked = threading.Barrier(2, timeout=4)

        def candidates(model):
            both_checked.wait()
            return ["fixture-1"]

        async def submit():
            jobs = offline_images(self.root, self.store)
            try:
                receipt = await jobs.start(**self.args)
                return await self.terminal(receipt["id"], jobs=jobs)
            finally:
                await jobs.shutdown()

        self.gateway.model_candidates.side_effect = candidates
        first, second = await asyncio.gather(*(asyncio.to_thread(asyncio.run, submit()) for _ in range(2)))
        self.assertEqual(first, second)
        self.assertEqual(first["status"], "completed")
        self.gateway.generate.assert_awaited_once()

    async def test_valid_uploaded_images_order_snapshot_and_restart_reuse(self):
        from app.services.workflow.reference_inputs import upload_reference

        async def chunks(content):
            yield content

        images = [picture((8, 9), "JPEG"), picture((3, 2))]
        names = []
        for index, (filename, data) in enumerate(zip(("私有原稿.jpg", "私有色板.png"), images)):
            record = await upload_reference(self.root, "client-a", filename, f"ref-{index}", chunks(data))
            names.append(record["reference_path"])
        ordered = [names[0], names[1], names[0], names[1]]
        args = dict(project_id="project-1", model="fixture-2", reference_paths=ordered)
        receipt = await self.start(**args)
        # 文件消失不改变已经验真的字节快照，也不阻止重启后用原参数取回回执。
        for name in names:
            (self.root / "ref" / name).unlink()
        result = await self.terminal(receipt["id"])
        self.assertEqual((result["status"], result["model"], result["reference_count"]), ("completed", "fixture-2", 4))
        self.gateway.edit.assert_awaited_once()
        references = self.gateway.edit.await_args.kwargs["references"]
        self.assertEqual([item.data for item in references], images * 2)
        self.assertEqual([item.content_type for item in references], ["image/jpeg", "image/png"] * 2)
        self.assertNotIn("私有", json.dumps(result, ensure_ascii=False))
        await self.jobs.shutdown()
        restarted = self.service()
        self.assertEqual(restarted.recover(), 0)
        self.gateway.model_candidates.side_effect = AssertionError("复用回执不能重新选择模型")
        self.assertEqual(await self.start(restarted, **{**args, "reference_paths": ["ref/" + p for p in ordered]}), result)
        with self.assertRaisesRegex(ValueError, "不同参数"):
            await self.start(restarted, **{**args, "reference_paths": ordered[::-1]})
        self.gateway.generate.assert_not_awaited()
        self.gateway.edit.assert_awaited_once()

    async def test_invalid_parameters_and_paths_never_dispatch(self):
        other = self.source("other.png", self.png, "client-b")
        valid = self.source("one.png", self.png)
        (self.root / "ref" / "public.png").write_bytes(self.png)
        missing = valid.removesuffix("one.png") + "missing.png"
        invalid = [dict(prompt=" \t"), dict(prompt="图" * 20_001), dict(project_id="/private/project"),
                   dict(client_id="../client-a"), dict(request_id="invalid/id"), dict(request_id=None),
                   dict(model="unavailable"), dict(size="1x1"), dict(quality="unknown"), dict(reference_paths=None),
                   dict(reference_paths=[valid] * 5)]
        for path in [missing, other, "ref/public.png", str(self.root / "ref" / valid), "file:///private/image.png",
                     "https://example.invalid/image.png", "C:\\input.png", valid.replace("/one.png", "/../one.png"),
                     valid.replace("/one.png", "/.secret.png"), valid.replace("/one.png", "/a\\b.png"),
                     valid.rsplit("/", 1)[0], self.source("one.txt", self.png), self.source("fake.png", b"invalid"),
                     self.source("fake.jpg", self.png), self.source("wrong.png", self.png, digest="a" * 64)]:
            invalid.append(dict(reference_paths=[path]))
        link = self.root / "ref" / valid.replace("one.png", "link.png")
        link.symlink_to(self.root / "ref" / valid)
        invalid.append(dict(reference_paths=[link.relative_to(self.root).as_posix()]))
        # 父目录也不能通过链接替换成另一个客户端的上传目录。
        alias = self.root / "ref" / "mcp-inputs/client-a" / ("b" * 64)
        alias.symlink_to((self.root / "ref" / other).parent, target_is_directory=True)
        invalid.append(dict(reference_paths=[(alias / "other.png").relative_to(self.root).as_posix()]))
        for index, changes in enumerate(invalid):
            with self.subTest(index=index), self.assertRaises((ValueError, PermissionError, FileNotFoundError)) as raised:
                await self.start(**changes)
            self.assertNotIn(str(self.root), str(raised.exception))
            self.assertNotIn("不可公开的网关配置", str(raised.exception))
        self.gateway.generate.assert_not_awaited()
        self.gateway.edit.assert_not_awaited()

    async def test_reference_size_bounds_and_multiframe_rejected(self):
        name = self.source("input.png", self.png)
        for key, limit in [("MAX_IMAGE_BYTES", len(self.png) - 1), ("MAX_IMAGE_PIXELS", 1_000_000), ("MAX_IMAGE_EDGE", 1000)]:
            with self.subTest(limit=key), patch.object(art_processing, key, limit), self.assertRaises(ValueError):
                await self.start(reference_paths=[name])
        with Image.new("RGB", (3, 2), "red") as extra:
            frames = picture((3, 2), save_all=True, append_images=[extra])
        with self.assertRaises(ValueError):
            await self.start(reference_paths=[self.source("frames.png", frames)])
        self.gateway.edit.assert_not_awaited()

    async def test_capacity_is_shared_but_request_ids_are_scoped_to_owner(self):
        _, release = self.hold_gateway()
        peer = self.service()
        first = await self.start(project_id="shared")
        other = await self.start(peer, client_id="client-b", project_id="shared")
        self.assertNotEqual(first["id"], other["id"])
        with self.assertRaises(PermissionError):
            peer.get(first["id"], "client-b")
        with self.assertRaisesRegex(ValueError, "并发"):
            await self.start(request_id="later")
        self.assertEqual((await self.start(peer, project_id="shared"))["id"], first["id"])
        release.set()
        await self.terminal(first["id"])
        await self.terminal(other["id"], "client-b")
        later = await self.start(request_id="later")
        self.assertEqual((await self.terminal(later["id"]))["status"], "completed")
        self.assertEqual(self.gateway.generate.await_count, 3)

    async def test_gateway_failure_is_private_and_not_replayed(self):
        self.gateway.generate.side_effect = RuntimeError(f"伪造认证串 /private/key {self.root} {self.args['prompt']}")
        first = await self.start()
        result = await self.terminal(first["id"])
        self.assertEqual(result["status"], "failed")
        self.assertIn("网关", result["error"])
        for value in ("伪造认证串", "/private/key", str(self.root), self.args["prompt"]):
            self.assertNotIn(value, json.dumps(result, ensure_ascii=False))
        with self.assertRaises(ValueError):
            self.jobs.file(first["id"], "client-a")
        await self.jobs.shutdown()
        restarted = self.service()
        self.assertEqual(restarted.recover(), 0)
        self.assertEqual(await self.start(restarted), result)
        self.gateway.generate.assert_awaited_once()
        self.assertEqual(list(self.store.glob("*.png")), [])

    async def test_invalid_output_or_wrong_canvas_is_never_published(self):
        # 修正块校验和但破坏像素压缩流：仅做容器 verify 会错过这种损坏。
        broken = bytearray(self.png)
        pos = broken.index(b"IDAT")
        length = struct.unpack_from(">I", broken, pos - 4)[0]
        broken[pos + 4] = 255
        struct.pack_into(">I", broken, pos + 4 + length, zlib.crc32(broken[pos:pos + 4 + length]))
        with Image.new("RGB", (1024, 1024), "red") as extra:
            frames = await asyncio.to_thread(picture, save_all=True, append_images=[extra])
        for index, content in enumerate((b"not a png", self.png[:-3], bytes(broken),
                                         picture(fmt="JPEG"), picture((1023, 1024)), frames)):
            with self.subTest(index=index):
                self.gateway.generate.return_value = content
                first = await self.start(request_id=f"invalid-{index}")
                result = await self.terminal(first["id"])
                self.assertEqual(result["status"], "failed")
                self.assertNotIn("sha256", result)
                with self.assertRaises(ValueError):
                    self.jobs.file(first["id"], "client-a")
                self.assertEqual(await self.start(request_id=f"invalid-{index}"), result)
        self.assertEqual(self.gateway.generate.await_count, 6)
        self.assertEqual(list(self.store.glob("*.png")), [])

    async def test_large_high_quality_output_has_separate_byte_limit(self):
        data = await asyncio.to_thread(picture, (3584, 2016), compress_level=0)
        self.assertGreater(len(data), art_processing.MAX_IMAGE_BYTES)
        self.gateway.generate.return_value = data
        first = await self.start(size="3584x2016")
        result = await self.terminal(first["id"])
        self.assertEqual((result["status"], result["width"], result["height"]), ("completed", 3584, 2016))
        self.assertEqual(result["sha256"], hashlib.sha256(data).hexdigest())
        with patch.object(image_jobs, "MAX_OUTPUT_BYTES", len(data) - 1):
            rejected = await self.start(size="3584x2016", request_id="over-limit")
            self.assertEqual((await self.terminal(rejected["id"]))["status"], "failed")
        with self.assertRaises(ValueError):
            self.jobs.file(rejected["id"], "client-a")
        self.assertEqual(self.gateway.generate.await_count, 2)

    async def test_immutable_publish_and_download_integrity(self):
        entered, release = self.hold_gateway()
        first = await self.start()
        await entered.wait()
        target = self.store / (first["id"] + ".png")
        target.write_bytes(b"already exists")
        release.set()
        self.assertEqual((await self.terminal(first["id"]))["status"], "failed")
        self.assertEqual(target.read_bytes(), b"already exists")
        next_job = await self.start(request_id="next")
        self.assertEqual((await self.terminal(next_job["id"]))["status"], "completed")
        _, path = self.jobs.file(next_job["id"], "client-a")
        path.write_bytes(b"x" * len(self.png))
        with self.assertRaisesRegex(ValueError, "摘要"):
            self.jobs.file(next_job["id"], "client-a")
        path.unlink()
        path.symlink_to(target)
        with self.assertRaises(FileNotFoundError):
            self.jobs.file(next_job["id"], "client-a")
        path.unlink()
        with self.assertRaises(FileNotFoundError):
            self.jobs.file(next_job["id"], "client-a")

    async def test_commit_failure_withdraws_only_the_new_png(self):
        connect = self.jobs._db
        linked = []

        @contextmanager
        def fail_completion_commit(**options):
            with connect(**options) as db:
                yield db
                if db.in_transaction and db.execute("SELECT 1 FROM jobs WHERE status='completed'").fetchone():
                    linked.extend(self.store.glob("*.png"))
                    raise sqlite3.OperationalError("模拟收据事务提交失败")

        with patch.object(self.jobs, "_db", fail_completion_commit):
            first = await self.start()
            result = await self.terminal(first["id"])
        self.assertEqual(result["status"], "failed")
        self.assertEqual(linked, [self.store / (first["id"] + ".png")])
        self.assertFalse(linked[0].exists())
        self.assertEqual(await self.start(), result)
        self.gateway.generate.assert_awaited_once()

    async def test_fsync_is_off_loop_and_shutdown_wins_before_publication(self):
        entered, release = threading.Event(), threading.Event()
        worker_threads = []
        original = os.fsync

        def slow_fsync(fd):
            worker_threads.append(threading.get_ident())
            entered.set()
            if not release.wait(3):
                raise TimeoutError("测试没有释放写入")
            original(fd)

        with patch.object(image_jobs.os, "fsync", slow_fsync):
            first = await self.start()
            try:
                self.assertTrue(await asyncio.to_thread(entered.wait, 2))
                self.assertNotIn(threading.get_ident(), worker_threads)
                self.assertEqual(self.jobs.get(first["id"], "client-a")["status"], "running")
                stopping = asyncio.create_task(self.jobs.shutdown())
                record = await self.terminal(first["id"])
                self.assertEqual(record["status"], "interrupted")
                self.assertFalse(stopping.done())
            finally:
                release.set()
            await stopping
        self.assertEqual(self.jobs.get(first["id"], "client-a"), record)
        self.assertEqual(list(self.store.glob("*.png")), [])
        self.assertEqual(await self.start(self.service()), record)
        self.gateway.generate.assert_awaited_once()

    async def test_recover_abandoned_queued_and_running_without_replay(self):
        entered, _ = self.hold_gateway()
        running = await self.start(request_id="running")
        await entered.wait()
        queued = await self.start(request_id="queued")
        # 无活动事务时复制已提交的磁盘快照，模拟进程突然消失；不接触任何真实服务。
        snapshot = self.root / "after-crash"
        shutil.copytree(self.store, snapshot)
        restarted = self.service(snapshot)
        self.assertEqual(restarted.get(queued["id"], "client-a")["status"], "queued")
        self.assertEqual(restarted.get(running["id"], "client-a")["status"], "running")
        self.assertEqual(restarted.recover(), 2)
        self.assertEqual(restarted.recover(), 0)
        # 原实例马上关停，第二项连协程第一步都没有执行，必须同样进入终态。
        await self.jobs.shutdown()
        for name, item in (("queued", queued), ("running", running)):
            retry = await self.start(restarted, request_id=name)
            self.assertEqual((retry["id"], retry["status"]), (item["id"], "interrupted"))
            self.assertEqual(self.jobs.get(item["id"], "client-a")["status"], "interrupted")
            with self.assertRaises(ValueError):
                restarted.file(item["id"], "client-a")
        self.gateway.generate.assert_awaited_once()
        with self.assertRaisesRegex(ValueError, "关闭"):
            await self.start(request_id="after-shutdown")

    async def test_recover_skips_live_jobs_even_when_the_same_store_has_orphans(self):
        entered, release = self.hold_gateway()
        old = await self.start()
        await entered.wait()
        snapshot = self.root / "mixed-workers"
        shutil.copytree(self.store, snapshot)
        live = self.service(snapshot)
        observer = self.service(snapshot)
        new = await self.start(live, request_id="active")
        self.assertEqual(observer.recover(), 1)
        self.assertEqual(observer.get(old["id"], "client-a")["status"], "interrupted")
        self.assertEqual(observer.get(new["id"], "client-a")["status"], "queued")
        self.assertEqual(observer.recover(), 0)
        release.set()
        self.assertEqual((await self.terminal(new["id"], jobs=live))["status"], "completed")
        self.assertEqual((await self.start(observer))["id"], old["id"])
        self.assertEqual(self.gateway.generate.await_count, 2)
