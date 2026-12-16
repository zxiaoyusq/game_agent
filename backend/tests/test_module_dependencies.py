"""静态核对应用内的双向导入，包含函数内部的延迟导入，不启动应用。"""

import ast
import unittest
from importlib.util import resolve_name
from pathlib import Path


# 按模块全名记录尚未解除的双向依赖。每解除一对就移除相应条目，避免以后重新引入。
KNOWN_PAIRS = {
    ("app.services.workflow.artifact_privacy", "app.services.workflow.engine"),
    ("app.services.workflow.codex_model", "app.services.workflow.model_runtime"),
    ("app.services.workflow.engine", "app.services.workflow.unity_writeback"),
    ("app.services.workflow.import_runtime", "app.services.workflow.publishing"),
    ("app.services.workflow.import_runtime", "app.services.workflow.standalone"),
    ("app.services.workflow.import_runtime", "app.services.workflow.unity_writeback"),
    ("app.services.workflow.import_runtime", "app.services.workflow.workspace"),
    ("app.services.workflow.publishing", "app.services.workflow.validation"),
}


def module_dependencies(root: Path) -> dict[str, set[str]]:
    files = {".".join(path.relative_to(root.parent).with_suffix("").parts).removesuffix(".__init__"): path
             for path in root.rglob("*.py")}
    graph = {}
    for name, path in files.items():
        package = name if path.stem == "__init__" else name.rpartition(".")[0]
        imports = set()
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"), filename=str(path))):
            if isinstance(node, ast.Import):
                imports.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom):
                # 同时处理从模块引入函数、从包引入子模块两种写法，别名不影响归属。
                base = resolve_name("." * node.level + (node.module or ""), package)
                imports.add(base)
                imports.update(f"{base}.{alias.name}" for alias in node.names)
        graph[name] = imports.intersection(files)
    return graph


class ModuleDependencyTests(unittest.TestCase):
    def test_workflow_boundaries(self):
        graph = module_dependencies(Path(__file__).resolve().parents[1] / "app")
        pairs = {(a, b) for a, imports in graph.items() for b in imports if a < b and a in graph[b]}
        self.assertEqual(pairs, KNOWN_PAIRS, "请解除新增的双向依赖，并从清单移除已消除的依赖")
        # 即使将来引擎改由其他入口调用，也不允许底层模块反向引用编排层。
        base = "app.services.workflow."
        orchestrators = {base + name for name in ("engine", "pipeline", "task_controls")}
        for module in ("agent_runner", "runs", "ownership", "handoff", "run_requests", "projects"):
            with self.subTest(module=module):
                self.assertFalse(graph[base + module] & orchestrators, "底层模块不能直接导入引擎或调度器")
        # 读取删除回执的项目列表和恢复过程不应再导入删除执行器。
        self.assertFalse(graph["app.services.game_deletion_receipts"] & orchestrators)
        self.assertNotIn("app.services.produced_game_deletion", graph[base + "engine"])
        self.assertNotIn(base + "pipeline", graph[base + "engine"])
        self.assertNotIn(base + "task_controls", graph[base + "pipeline"])
