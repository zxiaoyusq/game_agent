"""Synthetic, offline parent-template regressions. No real app IDs or game assets."""
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("checklist", Path(__file__).parents[1]/"aha_checklist.py")
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


class TemplateAudit(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name)
        self.d=c.init(self.p,"level")
        self.shell=b'<iframe src="./game/index.html"></iframe><script>window.h5sdk.init(1234,"")</script>'
        self.original={"index.html":self.shell, "readme.md":b"game/ only",
                       "game/index.html":b"example","game/index.js":b"demo()"}
        self.pack("original.zip",self.original)
        self.dump("receipt.json",dict(platform_id=17,sha256=c.sha(self.p/"original.zip")))
        self.build={"index.html":self.shell,"game/index.html":b'<script src="app.js"></script>',
                    "game/app.js":b"// fixture"}
        self.pack("build.zip",self.build)
        (self.p/"trace.txt").write_text("fixture only",encoding="utf8")
        self.d["sdk"].update(official=True,aha_id="17",git_id="22",revision="test",app_id="1234",
            intro="trace.txt",bridge="trace.txt",init="trace.txt",template="original.zip",
            receipt="receipt.json",candidate="build.zip",matrix="matrix.json")
        self.d["package"]["final"]="build.zip"
        self.matrix={"zip_sha256":c.sha(self.p/"build.zip")}
        for env in c.template_gate.ENVIRONMENTS:
            self.matrix[env]=dict(sdk_requests=1,init_count=1,app_id="1234",game_ready=True,
                                  mode="isolated",evidence="trace.txt")
        self.dump("matrix.json",self.matrix)
        for key in (34,35,37,45):
            self.d["rows"][key-1].update(scope="test",status="宿主已验",build="TEST",
                required=["宿主已验"],evidence={"宿主已验":["trace.txt"]},result="fixture only",
                ui=[],no_ui="test")
        self.d["interstitial"].update(enabled=False,reason="fixture without interstitial")

    def pack(self, name, files):
        with zipfile.ZipFile(self.p/name,"w") as z:
            for path,data in files.items():
                z.writestr(path,data)

    def dump(self, name, doc):
        (self.p/name).write_text(json.dumps(doc),encoding="utf8")

    def check(self, n):
        return c.row_check(self.p,self.d,self.d["rows"][n-1])

    def test_verified_both_builds(self):
        for key in (34,35,37,45):
            self.assertEqual(self.check(key),"有证据")
        self.assertEqual(c.sdk_gate(self.p,self.d)["root_sha256"],hashlib.sha256(self.shell).hexdigest())

    def test_same_id_modified_parent_blocks_34_and_ads(self):
        for patch in (b"\r\n", b"<script>if(location.hostname==='test.invalid') boot()</script>",
                      b"<style>.foot{display:none}</style>"):
            self.pack("build.zip",dict(self.build,**{"index.html":self.shell+patch}))
            for key in (34,35,37,45):
                with self.assertRaisesRegex(ValueError,"根 index.html"):
                    self.check(key)

    def test_optimization_cannot_change_params_source_or_prior_archive(self):
        entry = self.p/"index.html"
        entry.write_bytes(self.shell)
        args=(self.p/"original.zip",self.p/"receipt.json",self.p/"build.zip","17","1234")
        verify=c.template_gate.optimization
        self.assertTrue(verify(*args,self.p/"build.zip",entry)["entry_verified"])
        entry.write_bytes(self.shell.replace(b"1234",b"9999"))
        with self.assertRaisesRegex(ValueError,"打包前"):
            verify(*args,entry=entry)
        self.pack("before.zip",self.build|{"index.html":self.shell+b"<!-- modified -->"})
        with self.assertRaisesRegex(ValueError,"根 index"):
            verify(*args,before=self.p/"before.zip")
        for patch in (b"parent.h5sdk = {}",b"h5sdk.adConfig=override",
                      b"el.setAttribute('data-ad-frequency-hint','20s')",b"window.h5sdk.adConfig({})"):
            self.pack("build.zip",self.build|{"game/app.js":patch})
            with self.assertRaises(ValueError):
                self.check(34)

    def test_project_identity_and_receipt(self):
        for key in ("aha_id","app_id"):
            value=self.d["sdk"][key]
            self.d["sdk"][key]="42"
            with self.assertRaises(ValueError):
                self.check(34)
            self.d["sdk"][key]=value
        self.dump("receipt.json",dict(platform_id=17,sha256="invalid"))
        with self.assertRaisesRegex(ValueError,"SHA-256"):
            self.check(34)

    def test_wrong_layout_duplicate_sdk_and_example_block(self):
        for delta in ({"public/banner.webp":b"stub"},{"INDEX.HTML":self.shell},
                      {"game/../index.html":b"other"},{"game/index.html":b"example"},
                      {"game/index.js":b"demo()"},{"game/app.js":b"window.parent.h5sdk.adBreak({})"},
                      {"game/app.js":b"window.h5sdk.init(1234)"}):
            self.pack("build.zip",self.build|delta)
            with self.assertRaises(ValueError):
                self.check(34)
        self.pack("build.zip",{"index.html":self.shell})
        with self.assertRaises(ValueError):
            self.check(34)

    def test_all_four_modes_and_build_binding(self):
        for key in c.template_gate.ENVIRONMENTS:
            for field,value in (("init_count",0),("init_count",2),("sdk_requests",0),
                                ("game_ready",False),("evidence","missing"),("app_id","other")):
                record=dict(self.matrix)
                record[key]=record[key]|{field:value}
                self.dump("matrix.json",record)
                with self.assertRaises(ValueError):
                    self.check(37)
        self.dump("matrix.json",self.matrix|{"zip_sha256":"old"})
        with self.assertRaisesRegex(ValueError,"最终 ZIP"):
            self.check(45)

    def test_clean_candidate_does_not_clear_rewritten_final(self):
        self.pack("final.zip",self.build|{"index.html":self.shell+b" "})
        self.d["package"]["final"]="final.zip"
        self.assertEqual(self.check(34),"有证据")
        for key in (37,45):
            with self.assertRaisesRegex(ValueError,"根 index.html"):
                self.check(key)

    def test_workbench_compares_actual_delivery_zip(self):
        self.dump(c.LEDGER,self.d)
        for digest,status in [(self.matrix["zip_sha256"],"PASS"),("wrong","FAIL")]:
            report={"rows":[],"status":"PASS"}
            c.sdk_audit(self.p,digest,report)
            self.assertEqual(report["status"],status)
            self.assertEqual(report["rows"][-1]["status"],status)
        self.d["rows"][33].update(status="不适用",reason="bypass")
        with self.assertRaises(ValueError):
            self.check(34)
        (self.p/c.LEDGER).unlink()
        report={"rows":[],"status":"PASS"}
        c.sdk_audit(self.p,self.matrix["zip_sha256"],report)
        self.assertEqual(report["status"],"PENDING")

    def test_real_conditions_required_for_speed_claim(self):
        row=self.d["rows"][38]
        row.update(scope="test",status="真机已验",build="TEST",ui=[],no_ui="timing",
                   required=["真机已验"],evidence={"真机已验":["trace.txt"]},result="fixture")
        self.d["package"]["original"]="original.zip"
        self.assertEqual(self.check(34),"有证据")
        with self.assertRaisesRegex(ValueError,"verification"):
            self.check(39)
        row["verification"]="timing.json"
        (self.p/"before.txt").write_text("before",encoding="utf8")
        def run(name, samples, trace):
            return dict(zip_sha256=c.sha(self.p/name), device="test phone",network="weak",
                        cache="cold",cpu="same",route="home/play",clock="launch",samples=samples,trace=trace)
        candidate=run("build.zip",[[900,1200],[920,1220]],"trace.txt")
        data=dict(build="TEST",before=run("original.zip",[[1100,1400],[1120,1430]],"before.txt"),
                  after=candidate)
        self.dump("timing.json",data)
        self.assertEqual(self.check(39),"有证据")
        for k,v in [("device","desktop"),("network","wifi"),("cache","warm"),("cpu","faster"),
                    ("clock","ready"),("route","skip"),("zip_sha256","old"),("trace","before.txt"),
                    ("samples",[[10,9],[10,11]]),("samples",[[900,1800],[930,1900]]),
                    ("samples",[[1,2]]),("samples",[[True,2],[1,2]])]:
            with self.subTest(k=k,v=v):
                self.dump("timing.json",dict(data,after={**candidate,k:v}))
                with self.assertRaises(ValueError):
                    self.check(39)
