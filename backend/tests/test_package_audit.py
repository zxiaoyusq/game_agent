"""包体分析只检查当前快照，避免按单局观察、文件后缀或重复摘要删除游戏资产。"""

from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from PIL import Image

from app.services.workflow.package_audit import audit_assets


class PackageAuditTests(TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.files = {}
        # 同字节、不同路径也可能都被游戏使用。
        image = BytesIO()
        Image.new("RGBA", (7, 8), "green").save(image, "PNG")
        self.png = image.getvalue()
        self.cover = "public/assets/cover.png"
        self.unused = "public/assets/probe/copy.png"
        self.add(self.cover)
        self.add(self.unused)
        self.add("index.html", '<img src="/public/assets/cover.png?v=1">')

    def add(self, name, data=None):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        if isinstance(data, str):
            data = data.encode()
        self.files[name] = path.write_bytes(self.png if data is None else data)

    def test_templates_references_and_offline_evidence_preserve_all_branches(self):
        for relative in ("tiles/a.png", "tiles/b.png", "large/floor-1.png", "large/icons.png", "large/test.png",
                         "frames/box1.png", "回退.png", "seen.png", "spa.png", "hidden.png"):
            self.add("public/assets/" + relative)
        self.add("js/main.js", """
            const ROOT='public/assets/tiles/';
            const SHEETS='public/assets/large/';
            load(`${ROOT}${current}.png`);
            load(`${SHEETS}floor-${floor}.png`);
            load(`${SHEETS}icons.png`);
            load('public/assets/frames/box' + id + '.png');
        """)
        self.add("css/main.css", "body {background:url(../public/assets/%E5%9B%9E%E9%80%80.png?v=1)}")
        self.add("scenes/world.json", r'{"fallback":"public\/assets\/spa.png"}')
        self.add("tools/preview.html", f'<img src="{self.unused}">')
        self.add("tests/check.js", "test('public/assets/large/test.png')")
        summary = audit_assets(self.root, self.files, declared={self.cover, "public/assets/hidden.png"},
                               observed={"public/assets/seen.png"})
        self.assertEqual(summary["candidates"], ["public/assets/large/test.png", self.unused])
        self.assertEqual(len(summary["referenced"]), 10)
        self.assertEqual(summary["candidate_bytes"], len(self.png) * 2)
        self.assertEqual(summary["by_type"][".png"], {"count": 12, "bytes": len(self.png) * 12})
        self.assertEqual(summary["largest"][0]["path"], "js/main.js")
        self.assertEqual(len(summary["duplicates"][0]["paths"]), 12)
        self.assertEqual((self.root / self.unused).read_bytes(), self.png)

    def test_baked_asset_declaration_only_when_confirmed_in_runtime(self):
        baked = "public/baked/frame-02.png"
        self.add(baked)
        self.add("scripts/package-bake.mjs", f'bake("{self.unused}", "{baked}")')
        self.add("index.html", "<canvas/>")
        # 未签收的同名脚本属于工程资源，不能按文件名直接忽略。构建方签收后才在副本中去掉脚本。
        draft = audit_assets(self.root, self.files, declared={baked})
        self.assertIn(self.unused, draft["referenced"])
        self.files.pop("scripts/package-bake.mjs")
        self.assertFalse(audit_assets(self.root, self.files, declared={baked})["candidates"])
        self.add("index.html", "<script>draw(`public/baked/frame-${i}.png`)</script>")
        summary = audit_assets(self.root, self.files, declared={baked})
        self.assertEqual(summary["candidates"], [self.cover, self.unused])
        self.assertEqual(summary["referenced"], [baked])

    def test_ambiguous_paths_keep_their_whole_directory(self):
        self.add("public/assets/other.png")
        for expression in ("const dir='public/assets/'; load(dir+name)", "load('public/' + dir + file)",
                           "load('./public/' + dir + file)",
                           "load(`public/assets/${theme}/${name}`)", "load('public/assets/maps/../' + file)"):
            with self.subTest(expression=expression):
                self.add("main.js", expression)
                summary = audit_assets(self.root, self.files, declared={self.cover})
                self.assertFalse(summary["candidates"])

    def test_rechecking_a_project_ignores_references_from_excluded_validation_scripts(self):
        before = audit_assets(self.root, self.files, declared={self.cover})
        self.add("scripts/import-check.mjs", r"assert.ok(!paths.some(p => /^\/public\/assets\/(gen|probe)\//.test(p)))")
        self.add("scripts/assets.test.js", f"assert.ok(!requests.has('{self.unused}'))")
        after = audit_assets(self.root, self.files, declared={self.cover})
        self.assertEqual(before["candidates"], [self.unused])
        self.assertEqual(after["candidates"], before["candidates"])
        # 普通运行脚本仍然保留，避免把整个 scripts 目录当成测试。
        self.add("scripts/loader.mjs", f"load('{self.unused}')")
        self.assertFalse(audit_assets(self.root, self.files, declared={self.cover})["candidates"])

    def test_nested_resource_file_may_refer_to_neighboring_images(self):
        self.add("public/assets/probe/index.js", "load(`./${selected}.png`)")
        self.add("public/assets/draft.png")
        summary = audit_assets(self.root, self.files, declared={self.cover})
        self.assertIn(self.unused, summary["referenced"])
        self.assertEqual(summary["candidates"], ["public/assets/draft.png"])

    def test_absent_unconfirmed_or_stale_manifest_and_opaque_build(self):
        for declared in (None, set(), {self.unused}, {self.cover, "public/assets/deleted.png"}):
            with self.subTest(declared=declared):
                result = audit_assets(self.root, self.files, declared=declared, observed={self.cover})
                self.assertFalse(result["candidates"])
                self.assertTrue(result["reasons"])
        self.assertEqual(audit_assets(self.root, self.files)["unconfirmed"], [self.unused])
        self.add("engine.wasm", b"\0asm")
        blocked = audit_assets(self.root, self.files, declared={self.cover})
        self.assertFalse(blocked["candidates"])
        self.assertTrue(blocked["reasons"])

    def test_only_public_single_frame_images_may_be_excluded(self):
        for name in ("public/assets/levels/99.png", "public/assets/theme/ice.png", "public/assets/fallback.png",
                     "public/baked/old.png", "assets/draft.png", "public/assets/opaque.dat"):
            self.add(name)
        self.add("public/assets/bad.png", b"unknown")
        animation = BytesIO()
        Image.new("RGB", (5, 5), "red").save(animation, "PNG", save_all=True,
                                              append_images=[Image.new("RGB", (5, 5), "blue")])
        self.add("public/assets/anim.png", animation.getvalue())
        result = audit_assets(self.root, self.files, declared={self.cover})
        self.assertEqual(result["candidates"], [self.unused])
        self.assertEqual(result["unconfirmed"], ["public/assets/anim.png", "public/assets/bad.png"])

    def test_snapshot_rejects_symlinks_size_changes_and_bad_paths(self):
        (self.root / "linked").symlink_to(self.root / "public", target_is_directory=True)
        for invalid in ("linked/assets/cover.png", "/outside", "../outside", "public/./assets/cover.png"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                audit_assets(self.root, {invalid: len(self.png)})
        with self.assertRaises(ValueError):
            audit_assets(self.root, {self.cover: 0})
