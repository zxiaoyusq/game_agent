"""Isolated schema fixtures, never game approvals or device screenshots."""
import base64
import copy
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

spec = importlib.util.spec_from_file_location("wb", Path(__file__).parents[1]/"render_workbench.py")
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
c=w.checklist


class VisualTests(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name)
        self.d=c.init(self.p,"level")
        self.s=w.new_state("Fixture",w.load_catalog(self.p/"sample"))
        self.s["visual"]={"build":"qa2","scope":"fixture only"}
        for f in ("ref","current","target","extra"):
            png=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=")
            (self.p/(f+".png")).write_bytes(png+f.encode())
        (self.p/"assets.json").write_text("{}",encoding="utf8")
        self.d["rows"][6]["ui"]=["home/main"]
        self.img=self.d["designs"]["home/main"]=dict(generator="GPT",version="A1",batch="A",image="target.png",
            sha256=c.sha(self.p/"target.png"), approval=dict(version="A1",sha256=c.sha(self.p/"target.png"),source="fixture"))
        self.row=dict(id="home/main",name="home",state="main",trigger="open",
            original="ref.png",original_build="base",original_source="fixture",original_sha256=c.sha(self.p/"ref.png"),
            current="current.png",build="qa2",capture="device",device="fixture",source="test",viewport="1x1",
            production="assets.json")
        self.s["screens"]=[self.row]
        self.review()

    def read(self):
        return c.visual_report(self.p,self.s,self.d)

    def review(self):
        self.row["review"]={"result":"PASS","note":"fixture","key":self.read()["rows"][0]["review_key"],
                            "checks":dict.fromkeys(c.visual.CHECKS,True)}

    def save(self):
        for name,state in [("reskin-state.json",self.s),(c.LEDGER,self.d)]:
            (self.p/name).write_text(json.dumps(state),'utf8')
        page=w.render(self.s,self.p)
        (self.p/"index.html").write_text(page,'utf8')
        return page

    def test_embed_all_and_refresh_same_html(self):
        page=self.save()
        self.assertTrue(self.read()["ready"])
        self.assertTrue(c.visual.verify_html(self.p,self.read()))
        for name in ("ref","current","target"):
            self.assertIn(base64.b64encode((self.p/(name+".png")).read_bytes()).decode(),page)
        self.s["visual"]["build"]="qa3"
        self.assertFalse(c.visual.verify_html(self.p,self.read()))
        self.assertFalse(self.read()["ready"])
        self.assertTrue(self.save()!=page)
        self.assertTrue(c.visual.verify_html(self.p,self.read()))

    def test_union_detects_missing_screen_and_duplicate(self):
        self.d["rows"][30]["ui"]=["rank/offline"]
        self.assertEqual(len(self.read()["rows"]),2)
        self.assertFalse(self.read()["inventory"])
        self.s["screens"].append(copy.deepcopy(self.row))
        self.assertIn("重复",self.read()["issues"][0])

    def test_new_screen_needs_explicit_reason_and_own_B_draft(self):
        self.d["rows"][30]["ui"]=["rank/new"]
        self.s["screens"].append(dict(id="rank/new",name="Rank",state="new",trigger="tap"))
        self.assertFalse(self.read()["inventory"])
        self.s["screens"][-1]["new_reason"]="new in this build"
        self.assertTrue(self.read()["inventory"])
        self.assertFalse(self.read()["ready"])
        self.d["designs"]["rank/new"]=dict(self.img)
        self.assertFalse(self.read()["inventory"])

    def test_current_must_be_device_and_independent(self):
        for k,v in [("current","target.png"),("current","ref.png"),("capture","browser"),
                    ("capture","emulator"),("original_sha256","bad"),("current","absent.png"),
                    ("production","missing")]:
            original=self.row[k]
            self.row[k]=v
            self.review()
            self.assertFalse(self.read()["ready"],k)
            self.row[k]=original

    def test_approval_change_and_manual_differences(self):
        self.row["review"]["checks"]["art"]=False
        self.assertFalse(self.read()["ready"])
        self.review()
        self.row["review"]["differences"]="wrong shadow"
        self.assertEqual(self.read()["rows"][0]["status"],"待修复")
        self.review()
        self.img["approval"]["version"]="A2"
        self.assertFalse(self.read()["rows"][0]["approved"])
        self.img["approval"]["version"]="A1"
        self.assertTrue(self.read()["ready"])
        self.row["current"]="extra.png"
        self.assertFalse(self.read()["ready"])
        self.review()
        self.assertTrue(self.read()["ready"])

    def test_missing_record_breaks_visual_pass_not_work_in_progress(self):
        self.d["rows"][6]["ui"].append("unseen")
        self.save()
        result=c.inspect(self.p,"final")
        self.assertIn("unseen",result["visual"]["missing"])
        self.assertFalse(result["ready"])
        self.assertNotIn("visual",c.inspect(self.p,"start"))
        self.s["delivery_target"]="h5"
        self.assertIn("s.screens.forEach",w.render(self.s,self.p))

    def test_strict_delivery_rejects_stale_html_and_preserves_device_name(self):
        self.save()
        row=self.read()["rows"][0]
        self.assertTrue(row["device_verified"])
        self.assertEqual(row["device"],"fixture")
        for expected in ("PASS","PENDING","FAIL"):
            report={"status":"FAIL" if expected=="FAIL" else "PASS","rows":[]}
            c.visual_audit(self.p,self.s,report)
            self.assertEqual(report["status"],expected)
            self.s["screens"][0]["next"]="changed"

    def test_production_record_change_invalidates_review(self):
        (self.p/"assets.json").write_text('{"v":2}',encoding="utf8")
        self.assertFalse(self.read()["ready"])
        self.review()
        self.assertTrue(self.read()["ready"])
