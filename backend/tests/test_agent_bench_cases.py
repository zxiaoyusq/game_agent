"""核对基准输入可复现、答案严格及隔离验收不回退到宿主执行。"""

import hashlib
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.workflow import import_runtime
from scripts.agent_bench import cases


class AgentBenchCaseTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cases.prepare(self.root)

    def test_reproducible_input_and_scope(self):
        other = Path(self.enterContext(tempfile.TemporaryDirectory()))
        cases.prepare(other)
        files = sorted(path.relative_to(self.root) for path in self.root.rglob("*") if path.is_file())
        self.assertEqual(len(files), 12)
        for path in files:
            self.assertEqual((self.root / path).read_bytes(), (other / path).read_bytes())
        for case in cases.CASES:
            self.assertEqual(len(cases.targets(case)), 0 if case == "inventory" else 4)
            for i in range(1, 5):
                self.assertIn(cases.unit(case, i), cases.instructions(case))

    async def test_inventory_uses_real_bytes_and_requires_exact_json(self):
        rows = []
        for path in sorted((self.root / "inventory").glob("*.json")):
            data = path.read_bytes()
            rows.append([len(data), hashlib.sha256(data).hexdigest()[:8]])
        answer = json.dumps({"packs": rows})
        self.assertEqual(await cases.verify("inventory", self.root, answer), [])
        for bad in ("盘点完成" + answer, json.dumps({"packs": rows[::-1]}), json.dumps(rows),
                    answer.replace("{", '{"packs":[],', 1), answer.replace(str(rows[0][0]), "0", 1)):
            self.assertTrue(await cases.verify("inventory", self.root, bad))

    async def test_levels_preserve_bonus_and_format(self):
        for path in cases.targets("levels"):
            file = self.root / path
            level = json.loads(file.read_bytes())
            level.update(moves=level["moves"] - 2, seconds=level["seconds"] + 5)
            file.write_text(json.dumps(level, indent=2) + "\n")
        self.assertEqual(await cases.verify("levels", self.root, ""), [])
        file = self.root / "levels/level-1.json"
        file.write_bytes(file.read_bytes().replace(b'"bonus": 21', b'"bonus": 19'))
        self.assertEqual(len(await cases.verify("levels", self.root, "")), 1)

    @unittest.skipUnless(shutil.which("bwrap") and shutil.which("node"), "需要隔离器及 Node")
    async def test_modules_execute_inside_sandbox_and_cover_negative_laps(self):
        expressions = ("Math.min(a+b,100)", "Math.min(b+1,5)*a", "Math.max(a-b,0)", "((a+b)%8+8)%8")
        for path, expression in zip(cases.targets("modules"), expressions, strict=True):
            file = self.root / path
            file.write_text(f"export const apply=(a,b)=>{expression};")
        self.assertEqual(await cases.verify("modules", self.root, ""), [])
        # 只加一圈会遗漏负向跨多圈，验收端须拒收该模块。
        (self.root / "modules/rule-4.mjs").write_text("export const apply=(a,b)=>(a+b+8)%8;")
        failures = await cases.verify("modules", self.root, "")
        self.assertEqual(len(failures), 1)
        self.assertIn("rule-4.mjs", failures[0])

    async def test_modules_fail_closed(self):
        with patch.object(import_runtime.shutil, "which", return_value=None), \
                patch.object(import_runtime, "execute_sandbox") as execute:
            failures = await cases.verify("modules", self.root, "")
            self.assertEqual(len(failures), 4)
            self.assertTrue(all("bubblewrap" in reason for reason in failures))
            execute.assert_not_called()

    async def test_module_verification_isolates_each_copy_and_limits_time(self):
        async def interrupted(command, *, timeout):
            self.assertGreater(timeout, 0)
            self.assertNotIn("--share-net", command)
            copy = Path(command[command.index("--bind") + 1])
            self.assertFalse(copy.is_relative_to(self.root))
            self.assertEqual(list(copy.iterdir()), [copy / "rule.mjs"])
            raise TimeoutError

        with patch.object(import_runtime.shutil, "which", return_value="/usr/bin/bwrap"), \
                patch.object(import_runtime, "execute_sandbox", interrupted):
            failures = await cases.verify("modules", self.root, "")
        self.assertEqual(len(failures), 4)
        self.assertTrue(all("超时" in reason for reason in failures))
