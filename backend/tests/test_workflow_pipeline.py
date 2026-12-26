"""真实构建和子任务回归所用的隔离工作区。"""

import asyncio
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.services.workflow import engine


def simple_plan(**values):
    return {"art_requirements": "保留用户选择的主题", "auto_publish": False,
            "stages": {name: {"prompt": "完成真实阶段", "skill_mode": "manual", "skill_paths": []}
                       for name, _ in engine.STAGES}, **values}


class PipelineTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.patches = [patch.object(engine, "ROOT", self.root), patch.object(engine, "STORE", self.root / "state"),
                        patch.object(engine, "KNOWLEDGE_DIR", self.root / "knowledge"),
                        patch.object(engine, "inspect_runtime", AsyncMock(return_value={"available": True}))]
        for item in self.patches:
            item.start()
        self.project = engine.create_project("任务执行测试", {"idea": "测试夹具"}, None, [])

    async def asyncTearDown(self):
        await engine.shutdown_workers()
        engine.WORKERS.clear()
        for item in reversed(self.patches):
            item.stop()
        self.temporary.cleanup()

    def prepare_fixture(self):
        """实际构建只写入临时目录。保留已有 test 和 check 脚本供另开的手动测试使用。"""
        workspace = engine.resolve_workspace(self.project["workspace"])
        (workspace / "scripts").mkdir()
        (workspace / "package.json").write_text(json.dumps({"scripts": {
            "build": "node scripts/build.mjs", "test": "node scripts/test.mjs", "check": "node scripts/check.mjs"}}))
        (workspace / "rules.mjs").write_text("export const move = (position, dice) => Math.min(10, position + dice);\n")
        (workspace / "scripts/build.mjs").write_text(
            "import{mkdirSync,writeFileSync}from'node:fs';mkdirSync('dist',{recursive:true});"
            "writeFileSync('dist/index.html','<!doctype html><title>测试</title><p>真实构建</p>');")
        (workspace / "scripts/test.mjs").write_text(
            "import assert from'node:assert/strict';import{move}from'../rules.mjs';"
            "assert.equal(move(2,3),5);assert.equal(move(9,6),10);")
        (workspace / "scripts/check.mjs").write_text(
            "import assert from'node:assert/strict';import{readFileSync}from'node:fs';"
            "assert.match(readFileSync('dist/index.html','utf8'),/<!doctype html>/);")
