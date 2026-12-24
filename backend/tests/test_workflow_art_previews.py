"""离线验证工作流生图的早交付、受保护下载与最终交接，不调用模型服务。"""

import asyncio
import hashlib
import io
import json
import random
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import get_args
from unittest.mock import AsyncMock, patch

import httpx
import httpx2
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from fastmcp.utilities.asgi_transport import StreamingASGITransport, run_asgi_lifespan
from langchain_core.utils.function_calling import convert_to_openai_tool
from PIL import Image
from starlette.applications import Starlette
from starlette.routing import Mount

from app.mcp.auth import MCPClient, MCPSettings
from app.mcp.server import create_mcp_app
from app.services import art_image
from app.services.workflow import engine
from app.services.workflow.production_tools import create_production_tools


def png(image: Image.Image) -> bytes:
    result = io.BytesIO()
    image.save(result, "PNG")
    return result.getvalue()


def sha(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def write_manifest(workspace: Path, name: str, digest: str) -> None:
    """在真实工作区放置报告和清单，让引擎自行完成或拒绝验收。"""
    directory = workspace / "workflow"
    directory.mkdir(exist_ok=True)
    (directory / "art.md").write_text("# 美术交接\n棋盘底图已放入资源目录。", encoding="utf-8")
    (directory / "art-manifest.json").write_text(json.dumps({"assets": [
        {"path": name, "sha256": digest, "usage": "棋盘底图", "source": "测试美术制作"},
    ]}, ensure_ascii=False), encoding="utf-8")


class OfflineGraph:
    """只替换付费决策；直接调用引擎绑定的生产工具，保留真实副本、校验、归档和恢复。"""

    def __init__(self, tools, step):
        self.tools = {tool.name: tool for tool in tools}
        self.step = step

    async def astream(self, inputs, config, stream_mode, version, subgraphs):
        await self.step(config["configurable"]["thread_id"], self.tools)
        yield {"type": "updates", "ns": (), "data": {}}

    async def aget_state(self, config):
        return SimpleNamespace(next=(), interrupts=(), values={"messages": []})


class ArtPreviewTests(unittest.IsolatedAsyncioTestCase):
    name = "public/assets/board.webp"

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.multiple(engine, ROOT=self.root, STORE=self.root / "state",
                                         KNOWLEDGE_DIR=self.root / "knowledge"))
        # 预览场景使用下方的离线生图服务，不依赖测试机器是否配有图片密钥。
        runtime = {"available": True, "capabilities": {"image_generation": True}}
        self.enterContext(patch.object(engine, "inspect_runtime", AsyncMock(return_value=runtime)))
        self.enterContext(patch.object(engine, "create_deep_agent",
                                      side_effect=lambda tools, **_: OfflineGraph(tools, self.step)))
        self.provider = self.enterContext(patch.object(art_image, "generate", new_callable=AsyncMock))
        self.provider.return_value = png(Image.new("RGB", (18, 12), "teal"))
        self.project = engine.create_project("预览测试", "", "games/demo", [])
        self.workspace = engine.resolve_workspace(self.project["workspace"])

    def start(self, mode):
        return engine.start_run(self.project["id"], "art", skill_mode="manual", execution_mode=mode)["id"]

    async def generate(self, tools, name):
        return json.loads(await tools["generate_art_image"].ainvoke({"prompt": "生成棋盘底图", "destination": name}))

    def attach_prototype(self):
        """完整流程用真实的已确认原型快照作为前置输入。"""
        self.project["stages"][0].update(status="running", run_id="prototype")
        engine.save("projects", self.project)
        engine.save("runs", {"id": "prototype", "stage": "prototype", "status": "running", "artifacts": [],
                             "project_id": self.project["id"], "events": [], "created_at": engine.now()})
        (self.workspace / "workflow").mkdir()
        (self.workspace / "workflow/prototype.md").write_text("# 原型交接", encoding="utf-8")
        artifacts = engine.collect_artifacts("prototype", self.workspace, {})
        engine.set_status("prototype", "awaiting_confirmation", artifacts=artifacts)
        engine.confirm_stage(self.project["id"], "prototype")

    async def test_running_standalone_preview_via_mcp_and_authenticated_download(self):
        ready, finish = asyncio.Event(), asyncio.Event()
        original = self.workspace / "unpublished.png"
        original.write_bytes(self.provider.return_value)
        generated = {}

        async def step(run_id, tools):
            workspace = engine.STORE / "inputs" / run_id / "standalone/workspace"
            # 单有事件、文件名和正确哈希不是签发预览的依据。
            engine.event(run_id, "image_generated", "只有事件", {"path": original.name, "sha256": sha(original.read_bytes())})
            generated.update(await self.generate(tools, self.name))
            ready.set()
            await finish.wait()
            write_manifest(workspace, self.name, generated["sha256"])

        self.step = step
        url = "https://art-preview.invalid/mcp"
        owner, other = "fixture-owner", "fixture-other"
        settings = MCPSettings(public_url=url, clients=[
            MCPClient(client_id="owner", token_sha256=sha(owner.encode()), project_ids=[self.project["id"]]),
            MCPClient(client_id="other", token_sha256=sha(other.encode()), project_ids=["other-project"]),
        ])
        service = create_mcp_app(settings)
        app = Starlette(routes=[Mount("/mcp", service)], lifespan=service.lifespan)

        def client(token):
            return Client(StreamableHttpTransport(url + "/", headers={"Authorization": f"Bearer {token}"},
                          httpx_client_factory=lambda **kw: httpx2.AsyncClient(transport=StreamingASGITransport(app), **kw)))

        async with run_asgi_lifespan(app), client(owner) as mcp, client(other) as limited, \
                httpx.AsyncClient(transport=httpx.ASGITransport(app)) as http:
            run_id = self.start("standalone")
            task = engine.WORKERS[run_id]
            try:
                await asyncio.wait_for(ready.wait(), 10)
                self.assertEqual(engine.load("runs", run_id)["status"], "running")
                listed = (await mcp.call_tool("query_artifacts", {"run_id": run_id, "limit": 1})).data
                self.assertEqual(listed["total"], 1)
                preview, = listed["items"]
                args = {"run_id": run_id, "artifact_id": preview["id"]}
                read = (await mcp.call_tool("query_artifacts", args)).data
                self.assertEqual(read, preview)
                self.assertIs(read["preview"], True)
                self.assertEqual((read["kind"], read["path"], read["provenance"]), ("image", self.name, "generated_asset"))
                self.assertNotIn("stored_path", read)
                self.assertNotIn("url", read)
                self.assertFalse((self.workspace / self.name).exists())
                copy = engine.STORE / "inputs" / run_id / "standalone/workspace" / self.name
                content = copy.read_bytes()
                self.assertNotEqual(content, self.provider.return_value)  # 输出是重新编码的 WebP，不是上游 PNG。
                self.assertEqual(read["sha256"], sha(content))
                self.assertEqual(generated["sha256"], read["sha256"])
                self.assertEqual(read["size"], len(content))
                link = read["download_url"]
                self.assertEqual(link, f"{url}/artifacts/{run_id}/{preview['id']}")
                self.assertEqual((await http.get(link)).status_code, 401)
                self.assertEqual((await http.get(link, headers={"Authorization": f"Bearer {other}"})).status_code, 403)
                for parameters in ({"run_id": run_id}, args):
                    self.assertTrue((await limited.call_tool("query_artifacts", parameters, raise_on_error=False)).is_error)
                headers = {"Authorization": f"Bearer {owner}"}
                first = await http.get(link, headers=headers)
                self.assertEqual(first.status_code, 200)
                self.assertEqual(first.content, content)
                self.assertTrue(first.headers["content-disposition"].startswith("attachment"))
            finally:
                finish.set()
                await asyncio.wait_for(task, 10)
            self.assertEqual(engine.load("runs", run_id)["status"], "completed")
            final = (await mcp.call_tool("query_artifacts", args)).data
            self.assertIs(final["preview"], False)
            self.assertEqual(final["download_url"], link)
            entries = (await mcp.call_tool("query_artifacts", {"run_id": run_id})).data["items"]
            self.assertEqual([item for item in entries if item["path"] == self.name], [final])
            copy.unlink()
            self.assertEqual((await http.get(link, headers=headers)).content, content)
            engine.artifact_file(run_id, preview["id"]).write_bytes(b"damaged")
            self.assertEqual((await http.get(link, headers=headers)).status_code, 409)
            self.assertTrue((await mcp.call_tool("query_artifacts", args, raise_on_error=False)).is_error)
        self.assertEqual(engine.get_project(self.project["id"])["stages"][1]["status"], "pending")

    async def test_failed_run_resumes_with_changed_path_and_hands_off_only_final_version(self):
        self.attach_prototype()
        removed = "assets/unused.png"

        async def initial(run_id, tools):
            await self.generate(tools, self.name)
            await self.generate(tools, removed)
            write_manifest(self.workspace, self.name, "0" * 64)

        self.step = initial
        run_id = self.start("workflow")
        await engine.WORKERS[run_id]
        failed = engine.load("runs", run_id)
        self.assertEqual(failed["status"], "failed")
        self.assertIn("sha256", failed["error"])
        candidates = {item["path"]: item for item in failed["artifacts"] if item.get("preview")}
        self.assertEqual(set(candidates), {self.name, removed})
        self.assertEqual(len([a for a in failed["artifacts"] if a["kind"] == "image"]), 2)
        originals = {name: engine.artifact_file(run_id, item["id"]).read_bytes() for name, item in candidates.items()}

        async def resume(run_id, tools):
            changed = io.BytesIO()
            Image.new("RGB", (32, 16), "orange").save(changed, "WEBP")
            (self.workspace / self.name).write_bytes(changed.getvalue())
            (self.workspace / removed).unlink()
            # 即使工作区中出现与旧快照存储路径完全相同的文件，也不能覆盖原下载。
            collision = self.workspace / candidates[self.name]["stored_path"]
            collision.parent.mkdir(parents=True)
            collision.write_bytes(b"overlap")
            write_manifest(self.workspace, self.name, sha(changed.getvalue()))

        self.step = resume
        engine.resume_run(run_id, request_id="resume-art")
        await engine.WORKERS[run_id]
        run = engine.resume_run(run_id, request_id="resume-art")
        self.assertEqual((run["status"], run["attempt"]), ("awaiting_confirmation", 2))
        for name, old in candidates.items():
            self.assertEqual(engine.artifact_file(run_id, old["id"]).read_bytes(), originals[name])
            self.assertIn(old, run["artifacts"])
        final, = [item for item in run["artifacts"] if item["path"] == self.name and not item.get("preview")]
        self.assertNotEqual(final["id"], candidates[self.name]["id"])
        self.assertNotEqual(final["provenance"], "generated_asset")
        self.assertEqual(final["sha256"], sha((self.workspace / self.name).read_bytes()))
        # 交接必须靠标记而非默认排序；被删除的旧候选也不是后续阶段的输入。
        run["artifacts"].sort(key=lambda item: not item.get("preview", False))
        engine.save("runs", run)
        project = engine.confirm_stage(self.project["id"], "art")
        engine.verify_confirmed_dependencies(project, "code")
        confirmed = engine.load("runs", run_id)
        confirmed["artifacts"].remove(final)
        engine.save("runs", confirmed)
        with self.assertRaisesRegex(ValueError, "缺少归档快照"):
            engine.verify_confirmed_dependencies(project, "code")

    async def test_collection_race_and_missing_copy_on_resume_preserve_only_the_original_preview(self):
        async def step(run_id, tools):
            result = await self.generate(tools, self.name)
            copy = engine.STORE / "inputs" / run_id / "standalone/workspace"
            write_manifest(copy, self.name, result["sha256"])

        self.step = step
        snapshot = engine.snapshot

        def change_after_scan(workspace):
            scanned = snapshot(workspace)
            if self.name in scanned:
                # 包括失败现场的二次扫描，每次扫描完成后都出现不同字节。
                (workspace / self.name).write_bytes(scanned[self.name].encode())
            return scanned

        with patch.object(engine, "snapshot", side_effect=change_after_scan):
            run_id = self.start("standalone")
            await engine.WORKERS[run_id]
        failed = engine.load("runs", run_id)
        self.assertEqual(failed["status"], "failed")
        self.assertIn("归档期间发生变化", failed["error"])
        self.assertIn("artifact_collection_failed", [event["type"] for event in failed["events"]])
        preview, = failed["artifacts"]
        self.assertIs(preview["preview"], True)
        original = engine.artifact_file(run_id, preview["id"]).read_bytes()
        self.assertEqual(sha(original), preview["sha256"])
        # 独立副本丢失不能转而归档原项目；恢复失败也不能清空之前的下载入口。
        copy = engine.STORE / "inputs" / run_id / "standalone/workspace"
        copy.rename(copy.with_name("removed"))
        (self.workspace / "private.txt").write_text("原项目资料", encoding="utf-8")
        engine.resume_run(run_id)
        await engine.WORKERS[run_id]
        retried = engine.load("runs", run_id)
        self.assertEqual(retried["status"], "failed")
        self.assertIn("副本已丢失", retried["error"])
        self.assertEqual(retried["artifacts"], [preview])
        self.assertEqual(engine.artifact_file(run_id, preview["id"]).read_bytes(), original)

        # 即使有同名同哈希的工作区字节，也不允许下载服务跟随被替换的运行根。
        archive = engine.STORE / "artifacts" / run_id
        archive.rename(archive.with_name("removed"))
        archive.symlink_to(self.workspace, target_is_directory=True)
        fake = self.workspace / preview["stored_path"]
        fake.parent.mkdir(parents=True)
        fake.write_bytes(original)
        with self.assertRaisesRegex(ValueError, "符号链接"):
            engine.artifact_file(run_id, preview["id"])

    async def test_large_preview_and_replayed_publication_use_encoded_bytes_not_live_path(self):
        run_id = "large-art"
        engine.save("runs", {"id": run_id, "project_id": self.project["id"], "stage": "art", "status": "running",
                             "events": [], "artifacts": []})
        name = "assets/large.png"
        image = Image.frombytes("RGB", (1400, 1250), random.Random(17).randbytes(1400 * 1250 * 3))
        self.provider.return_value = png(image)
        tools = {item.name: item for item in create_production_tools(self.workspace, engine.load("runs", run_id),
                 lambda *args: engine.event(run_id, *args))}
        publish = engine.publish_generated_preview
        expected = []

        def replace_then_publish(run_id, name, content):
            expected.append(content)
            (self.workspace / name).write_bytes(b"changed")
            publish(run_id, name, content)
            publish(run_id, name, content)

        with patch.object(engine, "publish_generated_preview", side_effect=replace_then_publish):
            result = await self.generate(tools, name)
        preview, = engine.load("runs", run_id)["artifacts"]
        self.assertEqual(engine.artifact_file(run_id, preview["id"]).read_bytes(), expected[0])
        self.assertEqual(result["sha256"], sha(expected[0]))
        self.assertGreater(len(expected[0]), 5_000_000)
        (self.workspace / name).write_bytes(expected[0])
        self.assertNotIn(name, engine.snapshot(self.workspace))
        # 老扫描规则会漏掉大图。未归档不能消失或冒充最终版；清单明确交接后才复用原快照。
        incomplete = engine.collect_artifacts(run_id, self.workspace, {})
        self.assertEqual(incomplete, [])
        engine.set_status(run_id, "failed", artifacts=incomplete)
        self.assertEqual(engine.load("runs", run_id)["artifacts"], [preview])
        write_manifest(self.workspace, name, result["sha256"])
        for _ in range(2):
            archived = engine.collect_artifacts(run_id, self.workspace, {})
            run = engine.set_status(run_id, "awaiting_confirmation", artifacts=archived)
            item, = [a for a in run["artifacts"] if a["path"] == name]
            self.assertEqual(item, {**preview, "preview": False})

    async def test_tool_schema_rejects_unknown_sizes_and_ephemeral_run_is_not_persisted(self):
        tools = {item.name: item for item in create_production_tools(self.workspace, {"stage": "art", "id": "temporary"},
                                                                     lambda *_: None)}
        generate = tools["generate_art_image"]
        schema = convert_to_openai_tool(generate)["function"]["parameters"]["properties"]
        for field, annotation in [("size", art_image.ImageSize), ("quality", art_image.ImageQuality)]:
            self.assertEqual(schema[field]["enum"], list(get_args(annotation)))
            with self.assertRaises(ValueError):
                await generate.ainvoke({"prompt": "棋盘", "destination": self.name, field: "invalid"})
        self.provider.assert_not_awaited()
        await self.generate(tools, self.name)
        self.assertTrue((self.workspace / self.name).is_file())
        self.assertFalse((engine.STORE / "runs/temporary.json").exists())
        self.assertFalse((engine.STORE / "artifacts/temporary").exists())
