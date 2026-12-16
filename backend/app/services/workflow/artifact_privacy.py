"""交付时按原始回执识别平台私有字节，保留用户的同名游戏文件。"""

import hashlib
from dataclasses import dataclass, field
from pathlib import Path

from app.services import documents


@dataclass
class RetiredArtifacts:
    """只存经迁移核对的路径与摘要；工程重新上传后也能识别原先的私有字节。"""

    files: dict[str, set[str]] = field(default_factory=dict)
    archives: set[str] = field(default_factory=set)

    @classmethod
    def load(cls, store: Path) -> "RetiredArtifacts":
        path = store / "retired-artifacts.json"
        try:
            data = documents.read(path)
        except FileNotFoundError:
            return cls()
        return cls({name: set(values) for name, values in data["files"].items()}, set(data["archives"]))

    @classmethod
    def load_current(cls) -> "RetiredArtifacts":
        """扫描工作区时使用服务端的已核实回执，工作区内的文件不能覆盖这些规则。"""
        from app.services.workflow import engine
        return cls.load(engine.STORE)

    def game_inputs(self, hashes: dict[str, str]) -> dict[str, str]:
        """从文件级清单去除路径和字节均已确认的私有工件，保留同名不同字节的游戏资源。"""
        if not self.files and not self.archives:
            return hashes
        return {name: digest for name, digest in hashes.items() if not self.matches(name, digest)}

    def matches(self, name: str, digest: str) -> bool:
        return digest in self.files.get(name, ()) or (name.lower().endswith(".zip") and digest in self.archives)

    def matches_file(self, name: str, path: Path) -> bool:
        """只对命中候选路径或可能是旧交付包的文件追加读取，普通美术资源直接通过。"""
        if name not in self.files and not (self.archives and name.lower().endswith(".zip")):
            return False
        with path.open("rb") as stream:
            return self.matches(name, hashlib.file_digest(stream, "sha256").hexdigest())
