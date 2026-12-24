"""Workflow fixtures only. No game, network, SDK or generated artwork."""
import base64
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("checklist", Path(__file__).parents[1]/"aha_checklist.py")
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


class FixedChecklist(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.p = Path(self.tmp.name)
        self.d = c.init(self.p, "level")
        (self.p/"test.txt").write_text("isolated test only",encoding="utf-8")

    def save(self):
        (self.p/c.LEDGER).write_text(json.dumps(self.d), encoding="utf-8")

    def sample(self, n):
        row = self.d["rows"][n-1]
        row.update(scope="fixture", status="浏览器已验", build="fixture", required=["浏览器已验"],
                   evidence={"浏览器已验":["test.txt"]}, result="fixture", ui=[], no_ui="test")
        return row

    def test_coverage_and_readme(self):
        self.assertEqual(c.load(self.p)["rows"], self.d["rows"])
        with self.assertRaises(ValueError):
            c.init(self.p,"runner")
        self.assertEqual(c.inspect(self.p)["numbered"],47)
        self.assertFalse(c.inspect(self.p)["ready"])
        self.d["rows"][30]=self.d["rows"][29]
        self.save()
        with self.assertRaises(ValueError):
            c.load(self.p)

    def test_runner_and_existing_project(self):
        run = self.p/"runner"
        self.assertEqual(c.init(run,"runner")["entry"],"lobby")
        self.assertEqual(self.d["entry"],"direct")
        p = self.p/"existing"
        p.mkdir()
        state = p/"reskin-state.json"
        state.write_text('{"old":true}',encoding="utf-8")
        (p/"README.md").write_text("old",encoding="utf-8")
        self.assertTrue(c.init(p,"level",resume=True)["resume"])
        self.assertEqual(state.read_text(), '{"old":true}')
        self.assertTrue((p/"README.md").read_text("utf-8").startswith("old"))
        with self.assertRaises(ValueError):
            c.init(self.p/"hybrid", "hybrid")

    def test_ui_requires_current_screen_confirmation(self):
        row = self.sample(31)
        row.update(ui=["rank"],status="原型")
        with self.assertRaises(ValueError):
            c.ui_gate(self.p,self.d,row)
        f = self.p/"fixture.png"
        f.write_bytes(base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="))
        draft = self.d["designs"]["rank"] = dict(batch="B",style_version="TEST",generator="GPT",
            image=f.name,sha256=c.sha(f),version="TEST")
        with self.assertRaises(ValueError):
            c.ui_gate(self.p,self.d,row)
        draft.update(approval=dict(source="TEST ONLY",version="TEST",sha256=c.sha(f)))
        with self.assertRaises(ValueError):
            c.ui_gate(self.p,self.d,row)
        source = self.p/"source.png"
        source.write_bytes(f.read_bytes()+b"fixture")
        self.d["designs"]["home"] = dict(batch="A", generator="GPT", image=source.name, version="TEST",
            sha256=c.sha(source),approval=dict(source="TEST ONLY",version="TEST",sha256=c.sha(source)))
        c.ui_gate(self.p,self.d,row)
        row["ui"].append("other")
        with self.assertRaises(ValueError):
            c.ui_gate(self.p,self.d,row)
        row["ui"].pop()
        f.write_bytes(f.read_bytes()+b"changed")
        with self.assertRaises(ValueError):
            c.ui_gate(self.p,self.d,row)

    def test_journey(self):
        for n in (10,11,15,16):
            self.sample(n)
        j=self.d["journey"]
        j.update(build="fixture",video="test.txt", **dict(zip(c.TIMES,[0,1000,2000,60000,61000,62000,63200])))
        c.journey(self.p,self.d)
        for key,value in (("payoff_ms",60001),("second_touch_ms",None),("grant_ms",None),("build","other")):
            old=j[key]
            j[key]=value
            with self.assertRaises(ValueError):
                c.journey(self.p,self.d)
            j[key]=old

    def test_cannot_replace_sdk_by_mock_or_skip_34(self):
        row=self.sample(35)
        self.sample(34)
        self.d["sdk"].update(dict.fromkeys(c.SDK,"test.txt"))
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)
        self.d["sdk"]["official"]=True
        # An official flag and nonempty text files are not an official template.
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)
        self.d["rows"][33].update(status="不适用",reason="fixture")
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)

    def test_evidence_and_exemptions(self):
        row=self.sample(39)
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)
        row.update(status="不适用")
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)
        row["reason"]="fixture"
        self.assertEqual(c.row_check(self.p,self.d,row),"不适用")
        row.update(status="阻塞",next="")
        with self.assertRaises(ValueError):
            c.row_check(self.p,self.d,row)

    def test_zip_limits(self):
        def make(name,size):
            with zipfile.ZipFile(self.p/name,"w") as z:
                z.writestr("x",b"a"*(size-100))
        make("a.zip",1000)
        make("b.zip",1100)
        self.d["package"].update(original="a.zip",final="b.zip",platform_limit=1100)
        c.budget(self.p,self.d)
        self.d["package"]["platform_limit"]=1099
        with self.assertRaises(ValueError):
            c.budget(self.p,self.d)
        self.d["package"]["platform_limit"]=2000
        make("b.zip",1101)
        with self.assertRaises(ValueError):
            c.budget(self.p,self.d)

    def test_claim_needs_natural_path_counterexample_and_neighbor(self):
        row=self.sample(43)
        row.update(status="真机已验",required=["真机已验","宿主已验"],
                   evidence={"真机已验":["test.txt"],"宿主已验":["host.txt"]})
        (self.p/"host.txt").write_text("host receipt",encoding="utf8")
        with zipfile.ZipFile(self.p/"game.zip","w") as z:
            z.writestr("game/demo.txt","fixture")
        self.d["package"]["final"]="game.zip"
        with self.assertRaisesRegex(ValueError,"verification"):
            c.row_check(self.p,self.d,row)
        row["verification"]="routes.json"
        def case(kind,area,steps,answer,layer):
            trace=row["evidence"][layer][0]
            return dict(kind=kind,area=area,steps=steps,expected=answer,observed=answer,
                        layer=layer,trace=trace,sha256=c.sha(self.p/trace))
        rows=[case("main","29",["大厅","活动","领取"],"库存+1","宿主已验"),
              case("edge","29",["大厅","活动","重进再点"],"库存不变","真机已验"),
              case("neighbor","24",["大厅","背包","装备"],"局内可用","真机已验")]
        payload=dict(build="fixture",zip_sha256=c.sha(self.p/"game.zip"),impacts=["29","24"],cases=rows)
        def audit(**patch):
            (self.p/"routes.json").write_text(json.dumps({**payload,**patch}),"utf8")
            return c.row_check(self.p,self.d,row)
        self.assertEqual(audit(),"有证据")
        for patch in [dict(build="old"),dict(zip_sha256="old"),dict(impacts=["29","24","31"]),
                      dict(cases=rows[:2]),dict(cases=rows[1:]),dict(cases=rows[::2])]:
            with self.assertRaises(ValueError):
                audit(**patch)
        for bad in [dict(steps=["发奖按钮"]),dict(observed="库存+2"),dict(kind="unknown"),
                    dict(trace="test.txt"),dict(layer="浏览器已验"),dict(sha256="stale")]:
            with self.assertRaises(ValueError):
                audit(cases=[{**rows[0],**bad},*rows[1:]])
        (self.p/"host.txt").write_text("different",encoding="utf8")
        with self.assertRaises(ValueError):
            audit()
