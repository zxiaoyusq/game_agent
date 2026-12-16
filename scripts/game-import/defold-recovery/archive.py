"""从用户交付的 Defold v5 Web ZIP 离线读取资源。依赖 lz4、JDK 17 和指定版本的官方 Bob。

只读取包内清单、存档和同版 LiveUpdate 分包。不会运行游戏、访问宿主、修改脚本或执行 Lua。
"""

import hashlib
import io
import json
import os
import re
import shutil
import stat
import struct
import subprocess
import tempfile
import zipfile
from collections.abc import Iterator
from pathlib import Path

import lz4.block


# 固定工具版本。bob.jar 必须是服务端预装的可信工具，不能从运行包加载插件。
BOB_SHA256 = "a6c9ec8ae14e50dc4d718dddaf9edfd17eb8442e8397822fcd3e1db7f77b6b31"
MAX_ENTRIES = 50_000
MAX_BYTES = 500_000_000
MAX_TOTAL = 2_000_000_000
MAX_RESOURCE = 128_000_000
MAX_MODULE = 8_000_000
MODULES = {".luac", ".scriptc", ".gui_scriptc", ".render_scriptc"}
CONFIGS = {".guic", ".particlefxc"}


def _varint(buf: bytes, offset: int) -> tuple[int, int]:
    """protobuf 的无符号整数最多 10 个字节，拒绝截断和溢出。"""
    number = 0
    for shift in range(0, 70, 7):
        if offset >= len(buf):
            raise ValueError("资源描述中的整数不完整")
        value = buf[offset]
        offset += 1
        number |= (value & 127) << shift
        if value < 128 and number.bit_length() <= 64:
            return number, offset
    raise ValueError("资源描述中的整数过长")


def fields(buf: bytes) -> Iterator[tuple[int, int | bytes]]:
    """按顺序保留重复字段。定长数值返回原字节，交给对应的资源格式解析。"""
    if not isinstance(buf, (bytes, bytearray)):
        raise ValueError("预期为资源描述字节串")
    pos = 0
    while pos < len(buf):
        tag, pos = _varint(buf, pos)
        number, wire = divmod(tag, 8)
        if not 0 < number < 2**29:
            raise ValueError("资源描述的字段编号无效")
        if wire == 0:
            value, pos = _varint(buf, pos)
            yield number, value
            continue
        if wire == 2:
            length, pos = _varint(buf, pos)
        elif wire in (1, 5):
            length = 8 if wire == 1 else 4
        else:
            raise ValueError("不支持的资源描述字段类型")
        end = pos + length
        if end > len(buf):
            raise ValueError("资源描述的字段被截断")
        yield number, bytes(buf[pos:end])
        pos = end


def _name(value: str) -> str:
    """同时防止跨平台路径穿越、私密文件、目录覆盖和超长名称。"""
    if (not isinstance(value, str) or not value.isprintable() or not 0 < len(value) <= 1024
            or "\\" in value or ":" in value):
        raise ValueError("资源名称无效")
    for part in value.split("/"):
        if (part in ("", ".", "..", ".git", ".env", ".npmrc", "node_modules", "credentials.json")
                or part.startswith(".env.") or len(part.encode()) > 255):
            raise ValueError("资源路径越界或包含不允许的文件")
    return value


def _names(z: zipfile.ZipFile) -> set[str]:
    """所有路径在读取前统一校验。这些 ZIP 内容不会通过 extractall 落盘。"""
    if len(z.infolist()) > MAX_ENTRIES:
        raise ValueError("运行包条目过多")
    names, seen, size = set(), set(), 0
    for info in z.infolist():
        path = _name(info.filename.removesuffix("/"))
        mode = stat.S_IFMT(info.external_attr >> 16)
        if (path.casefold() in seen or mode not in (0, stat.S_IFREG, stat.S_IFDIR)
                or info.flag_bits & 1 or info.orig_filename != info.filename):
            raise ValueError("运行包包含重名、特殊文件或受保护的 ZIP 条目")
        seen.add(path.casefold())
        size += info.file_size
        if (info.file_size > MAX_BYTES or size > MAX_TOTAL
                or info.file_size > max(1, info.compress_size) * 1000):
            raise ValueError("运行包解压体积或压缩比超出上限")
        if not info.is_dir():
            names.add(path)
    return names


def _split_archive(z: zipfile.ZipFile, names: set[str]) -> dict:
    """按清单的连续偏移拼接分片，分片不得复用。不同语言或多游戏合包必须先选定版本。"""
    indexes = [p for p in names if Path(p).name == "archive_files.json"]
    if len(indexes) != 1 or z.getinfo(indexes[0]).file_size > 2_000_000:
        raise ValueError("需要唯一的 Defold 分片清单")
    prefix = indexes[0].removesuffix("archive_files.json")
    archive, used, total = {}, set(), 0
    for item in json.loads(z.read(indexes[0]))["content"]:
        name = _name(item["name"])
        if "/" in name or name in archive or type(item["size"]) is not int or item["size"] < 0:
            raise ValueError("存档清单名称或长度异常")
        total += item["size"]
        if total > MAX_BYTES or name != "game.arcd" and item["size"] > 32_000_000:
            raise ValueError("存档或描述清单超出解析上限")
        data = bytearray()
        for piece in item["pieces"]:
            key = prefix + _name(piece["name"])
            if (key not in names or key in used or type(piece["offset"]) is not int
                    or piece["offset"] != len(data)):
                raise ValueError("存档分片缺失、重复或偏移不连续")
            used.add(key)
            if len(data) + z.getinfo(key).file_size > min(item["size"], MAX_BYTES):
                raise ValueError("存档分片超过声明长度")
            data.extend(z.read(key))
        if len(data) != item["size"]:
            raise ValueError("存档拼接后长度不匹配")
        archive[name] = data
    if not {"game.arci", "game.arcd", "game.dmanifest", "game.public.der"} <= archive.keys():
        raise ValueError("存档缺少索引、数据、签名清单或包内公钥")
    return archive


def _records(parts: dict) -> dict:
    """校验 v5 的大端索引及每条压缩资源摘要。重复内容可共用摘要，元数据必须一致。"""
    idx, data = parts["game.arci"], parts["game.arcd"]
    version, count, entries, hashes, length = struct.unpack_from(">I12x4I", idx)
    if (version != 5 or count > MAX_ENTRIES or length not in (16, 20, 32, 64)
            or hashes < 48 or hashes + count * 64 > entries or entries + count * 16 > len(idx)):
        raise ValueError("归档索引无效或不属于支持的 Defold v5 格式")
    if hashlib.md5(idx[48:], usedforsecurity=False).digest() != idx[32:48]:
        raise ValueError("归档索引校验失败")
    result, total = {}, 0
    for index in range(count):
        start = hashes + index * 64
        digest = bytes(idx[start:start + length])
        offset, size, packed, flag = struct.unpack_from(">4I", idx, entries + index * 16)
        stored = packed if flag & 2 else size
        total += stored
        if (total > MAX_TOTAL or flag & ~3 or size > MAX_RESOURCE or stored > MAX_RESOURCE or offset + stored > len(data)
                or (not flag & 2 and packed != 0xffffffff)):
            raise ValueError("存档条目越界或标志无效")
        raw = memoryview(data)[offset:offset + stored]
        if _hash(raw, length) != digest:
            raise ValueError("存档条目摘要不符")
        if digest in result and result[digest] != (size, packed, flag, raw):
            raise ValueError("同一资源出现相互矛盾的存档记录")
        result[digest] = (size, packed, flag, raw)
    return result


def _hash(data, length: int) -> bytes:
    algorithm = {16: "md5", 20: "sha1", 32: "sha256", 64: "sha512"}.get(length)
    if not algorithm:
        raise ValueError("不支持该存档摘要长度")
    return hashlib.new(algorithm, data, usedforsecurity=False).digest()


def _extras(z: zipfile.ZipFile, names: set[str], manifest: bytes, needed: set[bytes]) -> dict:
    """只读同一 ZIP 内、清单字节一致的 LiveUpdate 分包。缺失分包在索引中显式标出。"""
    result, total = {}, 0
    for path in sorted(names):
        if not path.lower().endswith(".zip"):
            continue
        with zipfile.ZipFile(io.BytesIO(z.read(path))) as sub:
            items = _names(sub)
            if ("liveupdate.game.dmanifest" not in items
                    or sub.getinfo("liveupdate.game.dmanifest").file_size != len(manifest)
                    or sub.read("liveupdate.game.dmanifest") != manifest):
                continue
            for key in needed:
                if key.hex() not in items:
                    continue
                length = sub.getinfo(key.hex()).file_size
                total += length
                if not 16 <= length <= MAX_RESOURCE + 16 or total > MAX_BYTES:
                    raise ValueError("分包资源体积超限")
                buf = sub.read(key.hex())
                size, flags = struct.unpack_from(">IB", buf)
                raw = buf[16:]
                if _hash(raw, len(key)) != key:
                    raise ValueError("分包条目摘要不符")
                result[key] = (size, len(raw) if flags & 2 else 0xffffffff, flags, raw)
    return result


def _read_modules(bob: Path, inputs: Path, outputs: Path) -> None:
    """Bob 在独立网络及文件系统中验证清单签名、读取脚本和界面、粒子描述。"""
    if not shutil.which("bwrap") or not shutil.which("java"):
        raise ValueError("需要 bubblewrap 和 JDK 17 才能隔离读取 Bob 资源")
    with bob.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != BOB_SHA256:
            raise ValueError("需要已校验的 Defold 1.5.0 官方 Bob 工具")
    command = ["bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--clearenv"]
    for path in ("/usr/lib", "/lib", "/lib64", "/etc/java-17-openjdk", "/etc/ld.so.cache", "/etc/localtime"):
        if Path(path).exists():
            command += ["--ro-bind", path, path]
    helper = Path(__file__).resolve().with_name("BobReader.java")
    java = Path(shutil.which("java")).resolve()
    command += ["--ro-bind", str(bob.resolve()), "/bob.jar", "--ro-bind", str(helper), "/BobReader.java",
                "--ro-bind", str(inputs.resolve()), "/in", "--bind", str(outputs.resolve()), "/out",
                "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--chdir", "/in",
                "--setenv", "HOME", "/tmp", "--setenv", "LANG", "C.UTF-8", "--", str(java),
                "-Duser.home=/tmp", "-Djava.awt.headless=true", "-XX:ActiveProcessorCount=2", "-Xmx384m",
                "-cp", "/bob.jar", "/BobReader.java"]
    try:
        result = subprocess.run(command, env={}, stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    except subprocess.TimeoutExpired as error:
        raise ValueError("Bob 读取模块超时") from error
    if result.returncode:
        tail = result.stderr.decode(errors="replace")[-600:]
        raise ValueError("Bob 读取模块或验证包内签名失败：" + tail)


def _resources(parts: dict) -> list:
    """签名清单中资源路径必须唯一，不能依赖 ZIP 文件名或脚本内容反推。"""
    manifest = dict(fields(parts["game.dmanifest"]))
    if manifest.get(4) != 5 or manifest[3] != parts["game.arci"][32:48]:
        raise ValueError("签名清单与存档索引版本不符")
    entries, names, total = [], set(), 0
    for number, value in fields(manifest[1]):
        if number != 3:
            continue
        entry = dict(fields(value))
        digest = dict(fields(entry[1]))[1]
        # 未校验长度的整数不能传入 bytes()，否则错误的字段类型会触发大块内存分配。
        if not isinstance(digest, bytes) or not isinstance(entry[2], bytes):
            raise ValueError("清单资源的摘要或路径字段类型不正确")
        name = entry[2].decode()
        if not name.startswith("/"):
            raise ValueError("清单未提供可还原的资源路径")
        name = _name(name[1:])
        if name.casefold() in names:
            raise ValueError("清单中资源路径重名")
        names.add(name.casefold())
        size, packed, flags = entry[4], entry[5], entry[6]
        total += size
        if (size > MAX_RESOURCE or total > MAX_TOTAL or len(names) > MAX_ENTRIES or flags & ~15
                or flags & 3 not in (1, 2) or len(digest) not in (16, 20, 32, 64)):
            raise ValueError("清单条目不受支持或累积展开体积过大")
        entries.append((name, digest, size, packed, flags))
    return entries


def _save(path: Path, data: bytes):
    """允许原始自定义 Lua 与编译模块的脚本文本映射到同一路径，但内容须完全一致。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_bytes() == data:
        return
    with path.open("xb") as stream:
        stream.write(data)


def _config_text(data: bytes, row: dict) -> bytes:
    """仅转换资源引用字段，界面文案、节点名、动画名中的扩展名保持原样。"""
    unresolved = set()

    def reference(match):
        field, path = match.groups()
        _name(path[1:])
        builtin = path.startswith("/builtins/")
        if path.endswith((".a.texturesetc", ".t.texturesetc")):
            suffix = ".tilesource" if builtin and path.endswith(".t.texturesetc") else ".atlas"
            path = path[:-len(".a.texturesetc")] + suffix
        elif path.endswith((".gui_scriptc", ".particlefxc", ".spinescenec")):
            path = path[:-1]
        elif builtin and path.endswith((".fontc", ".materialc")):
            path = path[:-1]
        else:
            # 自定义字体、材质等暂时仅有原运行时引用，不猜测编辑器来源。
            unresolved.add(path)
        return field + path + '"'

    text = re.sub(r'^(\s*(?:script|texture|tile_source|particlefx|font|material|path): ")(/[^"\n]+)"',
                  reference, data.decode(), flags=re.M)
    row["runtime_only_references"] = sorted(unresolved)
    return text.encode()


def _materialize(parts: dict, main: dict, extra: dict, entries: list, destination: Path, bob: Path) -> dict:
    """按验证结果生成可追溯索引。仅保留现有文本，缺失的资源和字节码明确标记。"""
    rows = []
    bob_files = []
    with tempfile.TemporaryDirectory() as tmp:
        inputs, outputs = Path(tmp) / "input", Path(tmp) / "output"
        inputs.mkdir()
        outputs.mkdir()
        for name in ("game.dmanifest", "game.public.der"):
            (inputs / name).write_bytes(parts[name])
        for index, (name, digest, size, packed, flags) in enumerate(entries):
            source = main if flags & 1 else extra
            row = {"path": name, "archive_hash": digest.hex(), "bytes": size,
                   "location": "main" if flags & 1 else "extra", "sha256": None,
                   "editable_path": None, "editable_sha256": None, "compiled_path": None}
            if len(digest) == 20:
                row["archive_sha1"] = digest.hex()
            rows.append(row)
            if digest not in source:
                if flags & 1:
                    raise ValueError("主包缺少清单引用的资源：" + name)
                row["status"] = "missing_extra"
                continue
            actual, compressed, storage, data = source[digest]
            if (actual, compressed, storage) != (size, packed, flags >> 2):
                raise ValueError("资源长度或存储标志与清单不一致：" + name)
            if Path(name).suffix in MODULES | CONFIGS:
                if size > MAX_MODULE or len(data) > MAX_MODULE:
                    raise ValueError("脚本模块过大：" + name)
                (inputs / f"{index}.raw").write_bytes(data)
                bob_files.append(index)
                continue
            if storage & 1:
                row["status"] = "unsupported"
                continue
            if storage & 2:
                data = lz4.block.decompress(data, uncompressed_size=size)
            if len(data) != size:
                raise ValueError("解压后的资源长度不正确：" + name)
            _save(destination / "decoded" / name, data)
            row.update(sha256=hashlib.sha256(data).hexdigest(), status="decoded")
            if Path(name).suffix in {".lua", ".json"}:
                bytes(data).decode("utf-8")
                _save(destination / "defold" / name, data)
                row.update(editable_path=name, editable_sha256=row["sha256"])
        _read_modules(bob, inputs, outputs)
        for index in bob_files:
            row = rows[index]
            name = row["path"]
            data = (outputs / f"{index}.bin").read_bytes()
            _save(destination / "compiled" / name, data)
            _save(destination / "decoded" / name, data)
            row.update(sha256=hashlib.sha256(data).hexdigest(), compiled_path="compiled/" + name)
            if Path(name).suffix in CONFIGS:
                text = _config_text((outputs / f"{index}.config").read_bytes(), row)
                _save(destination / "defold" / name[:-1], text)
                row.update(editable_path=name[:-1], editable_sha256=hashlib.sha256(text).hexdigest(), status="decoded")
                continue
            source = outputs / f"{index}.txt"
            if not source.is_file():
                row["status"] = "bytecode_only"
                continue
            script = source.read_bytes()
            filename = (outputs / f"{index}.name").read_text()
            # 模块内路径仅提供原始线索。真实落盘目录始终取已审核清单内的相对路径。
            _save(destination / "defold" / name[:-1], script)
            row.update(editable_path=name[:-1], editable_sha256=hashlib.sha256(script).hexdigest(),
                       source_filename=filename, status="decoded")
    if "game.projectc" in parts:
        data = parts["game.projectc"]
        data.decode("utf-8")
        _save(destination / "compiled/game.projectc", data)
        _save(destination / "defold/game.project", data)
    editable = {r["editable_path"] for r in rows if r["editable_path"]}
    return {"archive_version": 5, "files": rows, "decoded_files": sum(bool(r["sha256"]) for r in rows),
            "code_files": sum(n.endswith((".lua", ".script", ".gui_script", ".render_script")) for n in editable),
            "compiled_modules": sum(Path(rows[i]["path"]).suffix in MODULES for i in bob_files),
            "level_files": sum(n.startswith("custom/levels/") for n in editable),
            "config_files": sum(bool(r["editable_path"] and Path(r["path"]).suffix not in MODULES) for r in rows),
            "gui_files": sum(n.endswith(".gui") for n in editable),
            "particlefx_files": sum(n.endswith(".particlefx") for n in editable),
            "extra_files": sum(r["location"] == "extra" and bool(r["sha256"]) for r in rows),
            "unresolved": sum(r["status"] != "decoded" for r in rows)}


def extract(runtime: Path, destination: Path, bob: Path) -> dict:
    """只读已上传的 ZIP；所有输出校验通过后移交给新目录。失败不保留半成品。"""
    if runtime.is_symlink() or not runtime.is_file():
        raise ValueError("原始运行包必须是普通文件")
    if destination.is_symlink() or destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise ValueError("恢复目标必须是新的空目录")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp, runtime.open("rb") as stream:
        if not 0 < os.fstat(stream.fileno()).st_size <= MAX_BYTES:
            raise ValueError("原始运行包为空或超过 500 MB")
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        stream.seek(0)
        staging = Path(tmp) / "result"
        staging.mkdir()
        try:
            with zipfile.ZipFile(stream) as z:
                names = _names(z)
                parts = _split_archive(z, names)
                main = _records(parts)
                entries = _resources(parts)
                needed = {key for _, key, _, _, flags in entries if flags & 2}
                extra = _extras(z, names, parts["game.dmanifest"], needed) if needed else {}
            stream.seek(0)
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("读取期间原始运行包已变化")
            index = _materialize(parts, main, extra, entries, staging, bob)
        except (KeyError, TypeError, IndexError, struct.error, zipfile.BadZipFile, lz4.block.LZ4BlockError) as error:
            raise ValueError("存档损坏或结构不受支持") from error
        index.update(runtime_sha256=digest, bob_sha256=BOB_SHA256)
        if "game.projectc" in parts:
            index["project_sha256"] = hashlib.sha256(parts["game.projectc"]).hexdigest()
        (staging / "source-index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
        staging.replace(destination)
        return index
