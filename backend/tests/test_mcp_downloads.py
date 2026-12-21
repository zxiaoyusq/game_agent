"""验证失败工单的预览取件、临时下载头的有效范围和撤权后的行为。"""

import hashlib
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

import httpx

from app.mcp.downloads import DownloadTickets, HEADER, LIFETIME_SECONDS
from app.services.workflow import engine
from tests import test_mcp


class DownloadTests(unittest.IsolatedAsyncioTestCase):
    asyncSetUp = test_mcp.MCPTests.asyncSetUp
    asyncTearDown = test_mcp.MCPTests.asyncTearDown
    hold_execution = test_mcp.MCPTests.hold_execution
    client = test_mcp.MCPTests.client
    call = test_mcp.MCPTests.call

    def failed_run(self):
        """从同一个失败副本归档不同版本，特意在中间放一张外部参考图。"""
        run_id = "failed-art"
        run = {"id": run_id, "project_id": self.project["id"], "stage": "art", "status": "running",
               "execution_mode": "standalone", "events": [], "artifacts": [], "attempt": 1}
        engine.save("runs", run)
        for name in ("one", "ref", "two"):
            engine.publish_generated_preview(run_id, f"public/assets/{name}.png", name.encode())
        run = engine.load("runs", run_id)
        run["artifacts"][1]["provenance"] = "reference_asset"
        run.update(status="failed", error="HTTP 503")
        engine.save("runs", run)
        return run

    async def test_take_failed_previews_without_long_term_token_or_full_replay(self):
        run = self.failed_run()
        run_id = run["id"]
        args = {"run_id": run_id, "generated_images_only": True, "temporary_download": True, "limit": 1}
        async with self.client() as client, self.client(self.restricted_token) as other, \
                httpx.AsyncClient(transport=httpx.ASGITransport(self.app)) as web:
            state = await self.call(client, "get_run", run_id=run_id)
            self.assertNotIn("delivery", state)
            self.assertEqual(state["artifact_access"]["generated_image_count"], 2)
            self.assertNotIn(HEADER, str(state))
            denied = await other.call_tool("query_artifacts", args, raise_on_error=False)
            self.assertTrue(denied.is_error)
            with patch("app.services.workflow.run_store.load", side_effect=AssertionError("不应读取历史事件")):
                normal = await self.call(client, "query_artifacts", run_id=run_id)
                self.assertNotIn(HEADER, str(normal))
                self.assertEqual(normal["total"], 3)
                first = await self.call(client, "query_artifacts", **args)
                second = await self.call(client, "query_artifacts", **args, offset=first["next_offset"])
                self.assertEqual((first["total"], first["has_more"], second["has_more"]), (2, True, False))
                a, b = first["items"][0], second["items"][0]
                self.assertEqual([a["name"], b["name"]], ["one.png", "two.png"])
                self.assertNotIn(self.token, str(first))
                headers, url = a["download_headers"], a["download_url"]
                self.assertFalse(urlsplit(url).query)
                self.assertEqual(url, normal["items"][0]["download_url"])
                self.assertEqual((await web.get(url)).status_code, 401)
                self.assertEqual((await web.get(b["download_url"], headers=headers)).status_code, 401)
                self.assertEqual((await web.get(url, headers={"Authorization": "Bearer " + headers[HEADER]})).status_code, 401)
                self.assertEqual((await web.get(url, headers={**headers, "Authorization": "Bearer " + self.token})).status_code, 401)
                response = await web.get(url, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(hashlib.sha256(response.content).hexdigest(), a["sha256"])
                self.assertEqual((await web.get(url, headers={**headers, "Range": "bytes=0-1"})).content, b"on")
            with patch("app.services.workflow.remote.require_project", side_effect=PermissionError):
                self.assertEqual((await web.get(url, headers=headers)).status_code, 403)
            direct = await self.call(client, "query_artifacts", **args, artifact_id=a["id"])
            self.assertEqual((await web.get(url, headers=direct["download_headers"])).content, b"one")
            reference = await client.call_tool("query_artifacts", {**args, "artifact_id": run["artifacts"][1]["id"]},
                                               raise_on_error=False)
            self.assertTrue(reference.is_error)
            # 即使同一产物 ID 对应的快照和元数据一起更新，旧凭据也不能领取新版。
            new = run["artifacts"][2]
            run["artifacts"][0] = {**new, "id": a["id"]}
            engine.save("runs", run)
            self.assertEqual((await web.get(url, headers=headers)).status_code, 409)
        self.assertEqual(engine.load("runs", run_id)["status"], "failed")

    async def test_expiry_and_application_isolation(self):
        now = 10
        tickets = DownloadTickets(timer=lambda: now)
        resource = ("artifact", "run", "id")
        client = test_mcp.load_settings(self.config).clients[0]
        item = {"sha256": "a" * 64}
        ticket = tickets.attach(item, client, resource)["download_headers"][HEADER]
        self.assertNotIn("download_headers", item)
        self.assertIsNone(DownloadTickets().lookup(ticket, resource))
        self.assertIsNone(tickets.lookup(ticket, ("image", "id")))
        self.assertIsNone(tickets.lookup(ticket, ("artifact", "another", "id")))
        self.assertEqual(tickets.lookup(ticket, resource).client_id, client.client_id)
        now += LIFETIME_SECONDS
        self.assertIsNone(tickets.lookup(ticket, resource))
