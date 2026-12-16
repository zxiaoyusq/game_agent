"""原版动作、粒子和教学清点只依赖已冻结的来源。"""

import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from app.services.workflow.recovery_inventory import inventory


class RecoveryInventoryTests(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.workspace = Path(root.name)
        self.record = {"files": {}}

    def add(self, name, text):
        path = self.workspace / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode())
        self.record["files"][name] = hashlib.sha256(text.encode()).hexdigest()
        return path

    def test_unique_sorted_clips_effects_and_duration(self):
        spine = '{"skeleton":{},"animations":{"tap":{"bones":[{},{"time":1.5},{"time":0.5}]},"idle":{}}}'
        self.add("defold/b.spinejson", spine)
        self.add("defold/a.json", spine)
        self.add("defold/trail.particlefx", "emitters {}\nemitters {}")
        (self.workspace / "new.particlefx").write_text("")
        rows = inventory(self.workspace, self.record)
        self.assertEqual([row["name"] for row in rows], ["idle", "tap", "idle", "tap", "trail"])
        self.assertEqual(rows[1]["duration"], 1.5)
        self.assertEqual(len({row["id"] for row in rows}), 5)
        self.assertEqual(rows, inventory(self.workspace, {"files": dict(reversed(self.record["files"].items()))}))

    def test_invalid_animation_table_blocks_inventory(self):
        self.add("defold/invalid.spinejson", '{"animations": []}')
        with self.assertRaisesRegex(ValueError, "invalid.spinejson"):
            inventory(self.workspace, self.record)

    def test_behavior_by_file_and_kind(self):
        self.add("defold/monarch/game.lua", "go.animate()")
        self.add("defold/notes.lua", "-- gui.animate()\n--[[\nparticlefx.play()\n]]")
        self.add("defold/scene.lua", "msg.post(obj, msgs.PLAY_ANIMATION)\ngo.animate()\nparticlefx.play()")
        self.add("defold/panel.gui", 'nodes { id: "btn_hint" }')
        self.add("defold/view/v_howtoplay.lua", "return {}")
        self.add("defold/panel.gui_script", "msg.post(msgs.PATH_TUTOR_FINGER, msgs.SHOW)")
        rows = inventory(self.workspace, self.record)
        self.assertEqual([(row["name"], row["kind"]) for row in rows], [
            ("panel", "tutorial"), ("panel", "tutorial"),
            ("scene", "animation"), ("scene", "effect"), ("v_howtoplay", "tutorial")])
        self.assertEqual(rows[3]["line"], 3)

    def test_tutorial_steps_keep_original_numbers_and_independent_scenes(self):
        self.add("defold/config.lua", "-- M.TUTOR_OLD = 1\nM.TUTOR_FIRST = 0\nM.TUTOR_CHEST = 5 -- 可选\n"
                 "M.TUTOR_WAIT_BEFORE_SHOW = 3\nM.TUTORS = { M.TUTOR_FIRST }\nlocal TUTORIAL_LAST = 9")
        self.add("defold/map.gui_script", "if not data.get_tutorial_step_value(cfg.TUTOR_FIRST) then end")
        self.add("defold/box.lua", "local function show_soft_tutor(self) end")
        self.add("defold/level.lua", "modes[cfg.MODE_HOW_TO_PLAY] = load")
        rows = inventory(self.workspace, self.record)
        self.assertEqual([(r["name"], r.get("step"), r["line"]) for r in rows], [
            ("box", None, 1), ("TUTOR_FIRST", 0, 2), ("TUTOR_CHEST", 5, 3),
            ("TUTORIAL_LAST", 9, 6), ("level", None, 1), ("map", None, 1)])
        self.assertEqual(len({row["id"] for row in rows}), 6)

    def test_reject_modified_missing_unsafe_and_linked_files(self):
        path = self.add("defold/game.lua", "gui.animate()")
        for key in ("../game.lua", "/game.lua", "defold/../game.lua"):
            with self.assertRaises(ValueError):
                inventory(self.workspace, {"files": {key: ""}})
        path.write_text("return {}")
        with self.assertRaises(ValueError):
            inventory(self.workspace, self.record)
        path.unlink()
        with self.assertRaises(ValueError):
            inventory(self.workspace, self.record)
        target = self.workspace / "other"
        target.mkdir()
        (target / "game.lua").write_text("gui.animate()")
        path.symlink_to(target / "game.lua")
        with self.assertRaises(ValueError):
            inventory(self.workspace, self.record)
        path.unlink()
        path.parent.rmdir()
        path.parent.symlink_to(target, target_is_directory=True)
        with self.assertRaises(ValueError):
            inventory(self.workspace, self.record)
