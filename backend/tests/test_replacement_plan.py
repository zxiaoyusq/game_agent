"""用独立的假项目验证交接清单、逐件校验和失败时的原子性。"""

import hashlib
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from zipfile import ZipFile

from app.services.workflow.replacement_plan import prepare_replacement_plan


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class ReplacementPlanTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.work = self.root / "work"
        self.work.mkdir()
        (self.work / "data.bin").write_bytes(b"original-data")
        (self.work / "load.html").write_bytes(b"old-html")
        self.output = self.root / "candidates"
        self.source = digest(b"original-data")
        self.original_zip = digest(b"original-zip")
        self.project = "project-a"
        self.approved = {}
        self.resolved = []
        self.web = [
            {"path": "load.html", "bytes": 8, "sha256": digest(b"new-html"), "replaceOriginalSha256": digest(b"old-html")},
            {"path": "web/logo.webp", "bytes": 4, "sha256": digest(b"logo"), "replaceOriginalSha256": None},
        ]
        texture = {
            "originalTexture": "level.assets::20", "name": "屋顶", "size": [16, 8],
            "unityTextureFormat": 29, "mipCount": 1, "originalNativeSha256": digest(b"old-native"),
            "batch": "skin-5", "candidateZipMember": "native/a.crn", "candidateNativeBytes": 7,
            "candidateNativeSha256": digest(b"new-crn"), "disposition": "verified-native-candidate",
        }
        self.counts = {"verified-native-candidate": 1, "retain-original": 1, "awaiting-review": 1}
        self.index = {
            "sourceUnityDataSha256": self.source, "originalTexture2DCount": 3, "counts": self.counts,
            "textures": [texture, {"originalTexture": "level.assets::22", "disposition": "retain-original"},
                         {"originalTexture": "other.assets::20", "disposition": "awaiting-review"}],
        }
        self.native_manifest = {"batch": "skin-5", "sourceUnityDataSha256": self.source}
        self.web_manifest = {"batch": "page-2", "originalZipSha256": self.original_zip, "files": self.web}
        native = self.packet("a.zip", self.native_manifest, {"native/a.crn": b"new-crn"})
        web = self.packet("b.zip", self.web_manifest, {"load.html": b"new-html", "web/logo.webp": b"logo"}, kind="web")
        self.plan = {
            "existingIsolatedProject": self.project, "textureIndex": "art/index.json", "counts": self.counts,
            "sourceOriginalZipSha256": self.original_zip, "sourceUnityDataSha256": self.source,
            "sourceDataByteStages": {"compressedDataSha256": self.source, "webDataSha256": digest(b"outer"),
                                     "innerUnityFsSha256": digest(b"inner")},
            "canonicalApplyPackets": [native, web], "webLayerChanges": deepcopy(self.web),
            "supersededOrLineageOnly": [{"factoryReferencePath": "excluded.zip"}],
        }

    def archive(self, filename, contents):
        path = self.root / filename
        with ZipFile(path, "w") as archive:
            for member, content in contents.items():
                archive.writestr(member, json.dumps(content).encode() if isinstance(content, dict) else content)
        self.approved[filename] = path
        return path

    def packet(self, filename, manifest, members, kind="native"):
        path = self.archive(filename, {"manifest.json": manifest, **members})
        return {"factoryReferencePath": filename, "batch": manifest["batch"], "type": kind,
                "sha256": digest(path.read_bytes()), "byteCount": path.stat().st_size, "zipEntryCount": len(members) + 1}

    def resolve(self, reference):
        # 模拟 MCP 的客户端私有收据，未登记的相对路径即使指向本机文件也不能使用。
        self.resolved.append(reference)
        if reference not in self.approved:
            raise PermissionError("无权引用该文件")
        return self.approved[reference]

    def verify_archive(self, value):
        if value != self.original_zip:
            raise ValueError("原包归属或哈希不符")

    def prepare(self, **overrides):
        self.archive("plan.zip", {"apply-plan.json": self.plan, "art/index.json": self.index})
        args = dict(project_id=self.project, plan_reference="plan.zip", source_data=self.work / "data.bin",
                    workspace=self.work, output_directory=self.output, verify_source_archive=self.verify_archive,
                    resolve_reference=self.resolve)
        return prepare_replacement_plan(**(args | overrides))

    def test_prepares_only_approved_members_and_leaves_workspace_unchanged(self):
        self.output.mkdir()  # 既支持不存在的输出路径，也支持调用方预先建立的空目录。
        result = self.prepare()
        worker = json.loads((self.output / "worker.json").read_text())
        self.assertEqual(worker["source_sha256"], self.source)
        self.assertEqual(worker["web_data_sha256"], digest(b"outer"))
        self.assertEqual(worker["unityfs_sha256"], digest(b"inner"))
        self.assertEqual(len(worker["textures"]), 1)
        texture = worker["textures"][0]
        self.assertEqual((texture["container"], texture["path_id"], texture["name"]), ("level.assets", 20, "屋顶"))
        self.assertEqual((self.output / texture["candidate_path"]).read_bytes(), b"new-crn")
        self.assertEqual([item["path"] for item in result["web_files"]], ["load.html", "web/logo.webp"])
        self.assertEqual(result["web_files"][0]["original_sha256"], digest(b"old-html"))
        self.assertIsNone(result["web_files"][1]["original_sha256"])
        for row in result["web_files"]:
            self.assertEqual(digest((self.output / row["candidate_path"]).read_bytes()), row["sha256"])
        self.assertEqual(self.resolved, ["plan.zip", "a.zip", "b.zip"])
        self.assertEqual((self.work / "load.html").read_bytes(), b"old-html")
        self.assertFalse((self.work / "web").exists())

    def test_mismatched_project_original_archive_and_data_refuse_before_packet_access(self):
        for changes, label in [
            ({"project_id": "project-b"}, "隔离项目"),
            ({"verify_source_archive": lambda _: self.verify_archive(digest(b"other"))}, "原包"),
        ]:
            with self.subTest(label=label):
                self.resolved.clear()
                with self.assertRaisesRegex(ValueError, label):
                    self.prepare(**changes)
                self.assertEqual(self.resolved, ["plan.zip"])
        (self.work / "data.bin").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "Unity 数据"):
            self.prepare()
        self.assertFalse(self.output.exists())

    def test_package_authorization_and_integrity_fail_without_partial_files(self):
        del self.approved["b.zip"]
        with self.assertRaises(PermissionError):
            self.prepare()
        self.assertFalse(self.output.exists())
        self.approved["b.zip"] = self.root / "b.zip"
        self.plan["canonicalApplyPackets"][1]["sha256"] = digest(b"unexpected")
        with self.assertRaisesRegex(ValueError, "ZIP 哈希"):
            self.prepare()
        self.assertFalse(self.output.exists())

    def test_duplicate_objects_even_with_different_decisions_are_rejected(self):
        self.index["textures"][1]["originalTexture"] = self.index["textures"][0]["originalTexture"]
        with self.assertRaisesRegex(ValueError, "重复声明"):
            self.prepare()
        self.assertFalse(self.output.exists())

    def test_candidate_hash_packet_baseline_and_receipt_selection_are_validated(self):
        texture = self.index["textures"][0]
        for field, value, message in [("candidateNativeSha256", digest(b"unrelated"), "候选资源"),
                                      ("candidateNativeBytes", 8, "字节数"), ("batch", "old", "未取得")]:
            with self.subTest(field=field):
                old, texture[field] = texture[field], value
                with self.assertRaisesRegex(ValueError, message):
                    self.prepare()
                texture[field] = old
                self.assertFalse(self.output.exists())
        self.native_manifest["sourceUnityDataSha256"] = digest(b"other-data")
        self.plan["canonicalApplyPackets"][0] = self.packet("a.zip", self.native_manifest, {"native/a.crn": b"new-crn"})
        with self.assertRaisesRegex(ValueError, "不同的 Unity"):
            self.prepare()

    def test_web_requires_correct_before_image_and_no_clobber_for_new_files(self):
        (self.work / "load.html").write_bytes(b"another revision")
        with self.assertRaisesRegex(ValueError, "网页目标与交接基线不符"):
            self.prepare()
        (self.work / "load.html").write_bytes(b"old-html")
        (self.work / "web").mkdir()
        (self.work / "web/logo.webp").write_bytes(b"concurrent content")
        with self.assertRaisesRegex(ValueError, "目标已经存在"):
            self.prepare()
        self.assertEqual((self.work / "web/logo.webp").read_bytes(), b"concurrent content")
        self.assertFalse(self.output.exists())

    def test_untrusted_paths_and_linked_workspace_targets_are_rejected(self):
        self.index["textures"][0]["candidateZipMember"] = "../escape"
        with self.assertRaises(ValueError):
            self.prepare()
        self.index["textures"][0]["candidateZipMember"] = "native/a.crn"
        (self.work / "web").symlink_to(self.root)
        with self.assertRaisesRegex(ValueError, "符号链接"):
            self.prepare()
        self.assertFalse(self.output.exists())

    def test_web_manifest_must_agree_and_existing_output_is_preserved(self):
        self.web_manifest["files"] = self.web[:1]
        self.plan["canonicalApplyPackets"][1] = self.packet("b.zip", self.web_manifest, {"load.html": b"new-html"}, kind="web")
        with self.assertRaisesRegex(ValueError, "未取得对应候选包"):
            self.prepare()
        self.output.mkdir()
        (self.output / "previous.txt").write_text("已完成的上一轮")
        with self.assertRaisesRegex(ValueError, "输出目录"):
            self.prepare()
        self.assertEqual((self.output / "previous.txt").read_text(), "已完成的上一轮")
