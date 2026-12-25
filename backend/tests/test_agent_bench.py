"""在开发环境核对九组对照、七种注入、结果证据和付费入口。不会发出真实网络请求。"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import httpx2
from langchain_core.messages import AIMessage
from langchain_openai import ChatOpenAI

from app import config
from app.services.workflow import delegation
from scripts.agent_bench import __main__ as cli
from scripts.agent_bench import cases, harness, metrics, provider, suite, view


class BenchSafetyTests(unittest.TestCase):
    def test_no_implicit_permission_or_credentials(self):
        options = ["--mode", "live", "--model", "gpt-6.2-sol", "--max-api-calls", "216"]
        with redirect_stderr(StringIO()):
            for args in (options, ["--approve-paid"], options + ["--approve-paid", "--repeats", "2"],
                         ["--max-calls", "0"], ["--mode", "live", "--approve-paid"]):
                with self.assertRaises(SystemExit):
                    cli.arguments(args)
            with patch.dict(os.environ, GAME_BENCH_API_KEY="", GAME_BENCH_GATEWAY_URL=""):
                self.assertEqual(cli.main(options + ["--approve-paid"]), 2)
        with patch.object(provider.model_runtime, "get_chat_model") as factory:
            with self.assertRaises(ValueError):
                provider.PaidSession(approved=False, model="gpt-6.2-sol", maximum=10, output=100, timeout=1)
            factory.assert_not_called()

    def test_sanitized_environment_and_existing_directory(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "LLM_API_KEY_FILE": "/不存在", "LLM_GATEWAY_URL_OPENAI": "旧网关",
            "LANGSMITH_TRACING": "true", "GAME_DATABASE_URL": "旧库",
        }):
            root = Path(tmp)
            (root / "保留").write_text("原内容")
            cli.isolate(str(root / "隔离目录"), False)
            self.assertNotIn("LLM_API_KEY_FILE", os.environ)
            self.assertNotIn("LLM_GATEWAY_URL_OPENAI", os.environ)
            self.assertEqual(os.getenv("LANGSMITH_TRACING"), "false")
            self.assertFalse(os.getenv("GAME_DATABASE_URL"))
            with self.assertRaises(FileExistsError):
                cli.destination(root)
            with self.assertRaises(ValueError):
                cli.destination(root / "隔离目录/其他")
            self.assertEqual((root / "保留").read_text(), "原内容")

    def test_peak_usage_and_incomplete_cache(self):
        def span(start, duration):
            return dict(start_ms=start, duration_ms=duration)
        self.assertEqual(metrics.peak([span(1, 3), span(2, 3), span(4, 2), span(5, 0)]), 2)
        self.assertIsNone(metrics.tokens(AIMessage(content=""))["input_tokens"])
        raw = AIMessage(content="", response_metadata={"token_usage": {
            "prompt_tokens": 24, "completion_tokens": 8, "prompt_tokens_details": {"cached_tokens": 0}}})
        self.assertEqual(metrics.tokens(raw), dict(input_tokens=24, output_tokens=8,
                                                  cache_read_tokens=0, cache_write_tokens=None))
        meter = metrics.Meter(True, 0, 8)
        for cached in (0, None):
            call = meter.begin("model", "推理")
            call.update(usage=dict(input_tokens=20, output_tokens=4, cache_read_tokens=cached),
                        estimated_input=999, estimated_output=500)
            meter.finish(call)
        self.assertEqual(meter.report()["usage"], dict(input_tokens=40, output_tokens=8,
                                                       cache_read_tokens=None, cache_write_tokens=None))

    def test_rotation_and_html_escaping(self):
        trials = list(suite.schedule(3))
        self.assertEqual(len(set(trials)), 27)
        for case in cases.CASES:
            for n in (1, 2, 3):
                self.assertEqual({a for c, a, trial in trials if c == case and trial == n}, {0, 2, 4})
            self.assertEqual({a for c, a, _ in trials[::3] if c == case}, {0, 2, 4})
        payload = "</script><script>alert(1)</script>"
        html = view.render(dict(meta=dict(mode="live", model=payload, repeats=1), runs=[]))
        self.assertNotIn(payload, html)

    def test_unrelated_quickjs_call_does_not_prove_inspection(self):
        meter = metrics.Meter(False, 0, 24)
        paths = {f"inventory/pack-{i}.json": str(i) for i in range(1, 5)}
        assets = [dict(path=path, sha256=value) for path, value in paths.items()]
        events = [dict(type="assets_inspected", data=dict(assets=assets, analysis=None)),
                  dict(type="interpreter_read", data=dict(tool="inspect_assets", call_id="ok", success=True)),
                  dict(type="interpreter_completed", data=dict(call_id="ok", success=True))]
        run = dict(events=events, targets=[])
        _, failures, owners = harness._assess(run, meter, paths, paths, 0, "inventory")
        self.assertFalse(owners)
        self.assertIn("QuickJS", str(failures))
        events[0]["data"]["analysis"] = "ok"
        self.assertFalse(harness._assess(run, meter, paths, paths, 0, "inventory")[1])

    def test_cross_agent_rewrite_cannot_hide_behind_final_hash(self):
        meter = metrics.Meter(False, 2, 24)
        meter.dispatched, meter.batches = 2, [2]
        paths = cases.targets("levels")
        final = {p: str(i) for i, p in enumerate(paths)}
        writes = [dict(type="file_written", data=dict(path=p, sha256=final[p], call_id=str(i),
                                                      subagent_id="a" if i < 2 else "b"))
                  for i, p in enumerate(paths)]
        before = dict.fromkeys(paths, "旧值")
        run = dict(events=writes, targets=paths)
        with patch.object(harness.validation, "written_file_evidence", return_value=final):
            self.assertFalse(harness._assess(run, meter, before, final, 2, "levels")[1])
            writes.insert(0, dict(type="file_written", data=dict(path=paths[0], sha256="主图修改", call_id="x")))
            files, errors, _ = harness._assess(run, meter, before, final, 2, "levels")
            self.assertIn("跨执行者", str(errors))
            self.assertEqual(len(files[0]["writes"]), 2)

    @unittest.skipUnless(shutil.which("node") and shutil.which("bwrap"), "完整矩阵依赖隔离器和 Node")
    def test_offline_command_runs_matrix_and_faults(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "结果"
            # 从真实命令入口启动。失效的继承密钥文件不能影响离线执行。
            result = subprocess.run([sys.executable, "-B", "-m", "scripts.agent_bench", "--out", str(out),
                                     "--repeats", "1", "--latency-ms", "35"], text=True,
                                    cwd=Path(__file__).resolve().parents[1], capture_output=True, timeout=100,
                                    env={**os.environ, "LLM_API_KEY_FILE": "/不存在的文件"})
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            data = json.loads((out / "runs.json").read_text())
            meta, rows = data["meta"], data["runs"]
            self.assertTrue(meta["passed"])
            self.assertEqual(meta["api_calls"], 0)
            self.assertEqual(meta["forecast"]["calls"], 87)
            self.assertEqual(len(data["input_files"]), 12)
            self.assertEqual(len(rows), 9 + len(harness.FAULTS))
            self.assertIn("7/7", (out / "report.md").read_text())
            self.assertIn("单轮详情", (out / "report.html").read_text())
            for row in rows:
                self.assertIsNone(row["usage"])
                self.assertTrue(row["matched_expectation"])
                self.assertEqual(row["snapshot"], meta["snapshot"])
                self.assertTrue(all("duration_ms" in s for s in row["spans"]))
                if row["fault"]:
                    continue
                self.assertEqual(row["status"], "pass")
                self.assertEqual(row["skill_reads"], 1)
                self.assertEqual(row["eval_calls"], 4 if row["case"] == "inventory" else 0)
                self.assertEqual(row["child_count"], row["agents"])
                self.assertEqual(row["peak_children"], row["agents"])
                self.assertEqual(row["task_batches"], [row["agents"]] if row["agents"] else [])
                for role, tools in row["tools_by_role"].items():
                    self.assertFalse({"execute", "write_file", "generate_art_image"} & set(tools))
                    self.assertEqual("task" in tools, role == "main")
                    self.assertEqual("edit_file" in tools, row["case"] != "inventory")
                    self.assertEqual("eval" in tools, row["case"] != "modules")
                self.assertEqual(len(row["owners"]), 4)
                self.assertEqual(len(row["files"]), len(cases.targets(row["case"])))
                edits = {s["ticket"] for s in row["spans"] if s["name"] == "edit_file"}
                for item in row["files"]:
                    self.assertTrue(item["matched"])
                    self.assertIn(item["ticket"], edits)
                    self.assertNotEqual(item["after"], item["before"])
                    self.assertEqual(item["after"], item["receipt"])
                self.assertGreater(row["estimated"]["input_tokens"], 0)
            # 即使模型都给出了合格产物，条件变动也必须使对照失效。
            rows[1]["spec"]["prompt"] = "改动"
            rows[1]["tool_schemas"]["main"] = "改动"
            self.assertEqual(len(suite.check_inputs(meta, rows)), 2)
            rows[0]["spans"][0]["response_model"] = "A"
            rows[1]["spans"][0]["response_model"] = "B"
            self.assertEqual(len(suite.check_inputs(meta, rows)), 3)


class BenchTransportTests(unittest.IsolatedAsyncioTestCase):
    async def test_api_protocol_with_memory_transport_and_shared_cap(self):
        """复用真实 SDK 和回调，只以进程内响应替代网络。检查实报、缓存缺省及多轮上限。"""
        endpoint = "https://bench.invalid/v1"
        key = "dummy-key"
        self.enterContext(patch.dict(os.environ, GAME_BENCH_API_KEY=key, GAME_BENCH_GATEWAY_URL=endpoint,
                                     LLM_GATEWAY_URL_OPENAI=endpoint))
        self.enterContext(patch.object(config, "LLM_API_KEY", key))
        self.enterContext(patch.object(config, "LLM_OPENAI_API", "responses"))
        seen = []
        children = {}
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cases.prepare(root)
        files = sorted((root / "inventory").glob("*.json"))
        rows = [[p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest()[:8]] for p in files]

        def tool(name, i, **args):
            return dict(type="function_call", id=f"fc_{i}", call_id=f"call_{i}",
                        name=name, arguments=json.dumps(args), status="completed")

        def text(value):
            return dict(type="message", role="assistant", status="completed", id="msg_fake",
                        content=[dict(type="output_text", text=json.dumps(value), annotations=[])])

        def respond(request):
            payload = json.loads(request.content)
            seen.append(payload)
            scope = delegation.current.get()
            if scope:
                # 每个子图在各自的历史中往返两次，真实 QuickJS 读取并登记清单。
                if scope not in children:
                    i = children[scope] = len(children) * 2
                    paths = [f"inventory/{p.name}" for p in files[i:i+2]]
                    output = [tool("eval", 3, code="await tools.inspectAssets(" + json.dumps({"paths": paths}) + ")")]
                else:
                    i = children[scope]
                    output = [text(rows[i:i+2])]
            elif len(seen) == 1:
                output = [tool("task", i, subagent_type="general-purpose", description=f"盘点第 {i} 组")
                          for i in (1, 2)]
            else:
                output = [text({"packs": rows})]
            return httpx2.Response(200, json={
                "id": f"resp_{len(seen)}", "object": "response", "created_at": 1000, "model": "gpt-6.2-sol",
                "status": "completed", "output": output,
                "usage": {"input_tokens": 111, "output_tokens": 12, "total_tokens": 123,
                          "input_tokens_details": {"cached_tokens": 25}, "output_tokens_details": {"reasoning_tokens": 1}},
            })

        transport = httpx2.MockTransport(respond)
        self.enterContext(patch.object(provider, "AsyncClient",
                                      side_effect=lambda **kw: httpx2.AsyncClient(transport=transport, **kw)))

        def factory(model, **options):
            self.assertEqual(options["max_retries"], 0)
            self.assertFalse(options["http_async_client"].follow_redirects)
            return ChatOpenAI(model=model, api_key=key, base_url=endpoint, **options)

        self.enterContext(patch.object(provider.model_runtime, "get_chat_model", factory))
        paid = provider.PaidSession(approved=True, model="gpt-6.2-sol", maximum=6, output=1024, timeout=5)
        self.addAsyncCleanup(paid.http.aclose)
        first = await harness.trial(root, "inventory", 2, 1, paid=paid)
        self.assertEqual(first["status"], "pass", first["errors"])
        self.assertEqual(first["api_calls"], 6)
        self.assertEqual(first["eval_calls"], 2)
        self.assertEqual(first["usage"], dict(input_tokens=666, output_tokens=72, cache_read_tokens=150,
                                              cache_write_tokens=None))
        self.assertEqual(seen[0]["max_output_tokens"], 1024)
        self.assertFalse(seen[0]["store"])
        second = await harness.trial(root, "levels", 0, 2, paid=paid)
        self.assertEqual(second["status"], "invalid")
        self.assertEqual(len(seen), 6)
        self.assertEqual(paid.calls, 6)
        self.assertIsNone(second["usage"]["input_tokens"])
