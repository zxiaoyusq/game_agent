"""在无网络沙箱中将原生 Texture2D 写回 Unity WebGL 副本，完整复读后才交付候选文件。"""

import binascii
import json
import re
import struct
import sys
from pathlib import Path, PurePosixPath

import texture2ddecoder
import UnityPy
from UnityPy.files import SerializedFile
from UnityPy.streams import EndianBinaryReader

# -I 隔离模式不会自动加入脚本目录。这里仅加入平台只读挂载的可信工具目录。
sys.path.insert(0, str(Path(__file__).resolve().parent))
from unity_webdata import (BUNDLE_HEADER, MAX_BYTES, check_unityfs, decode_web, encode_web,
                           read_limited, replace_bundle, sha256, web_directory)

MAX_TARGETS = 8192
MAX_PIXELS = 64_000_000
MAX_PAYLOAD = 128 * 1024**2
CRUNCH_FORMATS = {28: 0, 29: 2}  # Unity TextureFormat 到 CRN 头部的 DXT1 / DXT5 标识。


def expected_digest(value: str, field: str) -> str:
    if not isinstance(value, str) or re.fullmatch(r"[0-9a-f]{64}", value) is None:
        raise ValueError(f"清单缺少合法的 SHA-256：{field}")
    return value


def check_digest(actual: str, expected: str, field: str) -> None:
    if actual != expected_digest(expected, field):
        raise ValueError(f"{field}的 SHA-256 与清单不一致")


def payload_path(directory: Path, relative: str) -> Path:
    """候选文件仅能来自服务端准备的只读清单目录，禁止越界、符号链接及主机路径。"""
    if not isinstance(relative, str) or not relative or "\\" in relative or "\0" in relative:
        raise ValueError("贴图文件必须使用清单内相对路径")
    path = PurePosixPath(relative)
    if path.is_absolute() or ".." in path.parts or not path.parts:
        raise ValueError("贴图候选路径超出清单目录")
    current = directory
    for component in path.parts:
        current = current / component
        if current.is_symlink():
            raise ValueError("候选路径含符号链接")
    return current


def crn_crc(data: bytes) -> bytes:
    # Crunch 使用初值和输出均取反的 CRC-CCITT。头部和数据体有各自的校验码。
    return (binascii.crc_hqx(data, 0xffff) ^ 0xffff).to_bytes(2, "big")


def check_crunch(data: bytes, width: int, height: int, mip_count: int, texture_format: int) -> int:
    if not data.startswith(b"Hx") or len(data) < 74:
        raise ValueError("候选缺少完整 Crunch 头")
    header_size = int.from_bytes(data[2:4], "big")
    dimensions = struct.unpack_from(">HHBBB", data, 12)
    if dimensions != (width, height, mip_count, 1, CRUNCH_FORMATS[texture_format]):
        raise ValueError("Crunch 内部的尺寸、mip、面数或 GPU 格式与 Texture2D 不符")
    if not 70 + 4 * mip_count <= header_size < len(data) or len(data) != int.from_bytes(data[6:10], "big"):
        raise ValueError("Crunch 文件长度异常")
    if data[4:6] != crn_crc(data[6:header_size]) or data[10:12] != crn_crc(memoryview(data)[header_size:]):
        raise ValueError("Crunch 的头部或数据 CRC 错误")
    levels = struct.unpack_from(f">{mip_count}I", data, 70)
    if levels != tuple(sorted(set(levels))) or levels[0] < header_size or levels[-1] >= len(data):
        raise ValueError("Crunch 的 mip 位移表损坏")
    return header_size


def prepare_native(original: bytes, candidate: bytes, texture) -> tuple[bytes, dict]:
    """仅处理能核对的原生编码。尽量保留上传字节，记录确有必要的 Unity Crunch 头兼容处理。"""
    width, height = texture.m_Width, texture.m_Height
    mip_count, texture_format = texture.m_MipCount, texture.m_TextureFormat
    if width <= 0 or height <= 0 or width * height > MAX_PIXELS or not 1 <= mip_count <= max(width, height).bit_length():
        raise ValueError("Texture2D 的尺寸或 mip 层数超过范围")
    if texture_format == 4:  # RGBA32 的每一级都必须完整。
        size = sum(max(1, width >> i) * max(1, height >> i) * 4 for i in range(mip_count))
        if not len(original) == len(candidate) == size:
            raise ValueError("RGBA32 原生字节数与全部 mip 尺寸不一致")
        return candidate, {}
    if texture_format not in CRUNCH_FORMATS:
        raise ValueError(f"当前支持 RGBA32、DXT1Crunched、DXT5Crunched，目标格式为 {texture_format}")
    check_crunch(original, width, height, mip_count, texture_format)
    header_size = check_crunch(candidate, width, height, mip_count, texture_format)
    # userData0 是标准 CRN 客户元数据。部分 Unity Crunch 独立编码器输出 0，现代 Player 要求 1。
    # 只对与本原件匹配、能由 Unity 版解码器读出完整 DXT 块的单级图补上标识。其他差异明确报错。
    original_tag, candidate_tag = original[25:29], candidate[25:29]
    if candidate_tag == original_tag:
        return candidate, {}
    if (candidate_tag, original_tag, mip_count) != (bytes(4), b"\0\0\0\1", 1):
        raise ValueError("候选 Crunch 用户标识与原件不同，无法确保此编码兼容")
    adjusted = bytearray(candidate)
    adjusted[25:29] = original_tag
    adjusted[4:6] = crn_crc(adjusted[6:header_size])
    result = bytes(adjusted)
    blocks = texture2ddecoder.unpack_unity_crunch(candidate)
    expected_size = ((width + 3) // 4) * ((height + 3) // 4) * (8 if texture_format == 28 else 16)
    if (len(blocks) != expected_size or memoryview(candidate)[header_size:] != memoryview(result)[header_size:]
            or blocks != texture2ddecoder.unpack_unity_crunch(result)):
        raise ValueError("Crunch 元数据调整后未能证明原生色块无损")
    return result, {"adjustment": "unity_crunch_userdata0_0_to_1", "gpu_blocks_sha256": sha256(blocks)}


def index_objects(environment) -> dict:
    result = {}
    for obj in environment.objects:
        key = obj.assets_file.name, obj.path_id
        if key in result:
            raise ValueError("UnityFS 内存在重复对象身份")
        result[key] = obj
    if not result or len(result) > 1_000_000:
        raise ValueError("UnityFS 未包含可处理数量的对象")
    return result


def member_bytes(member) -> bytes:
    if isinstance(member, SerializedFile):
        return member.reader.bytes
    if isinstance(member, EndianBinaryReader):
        return member.bytes
    raise ValueError("仅支持含普通资源文件的单层 UnityFS")


def metadata(obj) -> dict:
    # UnityPy 的类型树保留过滤、色彩空间、流地址和图集相关属性。仅这两个字段允许变化。
    fields = obj.read_typetree()
    fields.pop("image data")
    fields.pop("m_CompleteImageSize")
    return fields


def bundle_signature(bundle) -> tuple:
    return (bundle.version, bundle.version_engine, bundle.version_player, bundle.dataflags, bundle._block_info_flags,
            [(name, member.flags) for name, member in bundle.files.items()])


def apply_textures(environment, rows: list, directory: Path) -> tuple[bytes, dict]:
    """按导入容器与 path ID 定位对象，核对原 SHA，再只修改内嵌像素与大小字段。"""
    objects = index_objects(environment)
    raw_digests = {key: (obj.type, sha256(obj.get_raw_data())) for key, obj in objects.items()}
    changed = {}
    members = {}
    total = 0
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("container"), str) or type(row.get("path_id")) is not int:
            raise ValueError("每项必须给出容器名和整数 path_id")
        key = row["container"], row["path_id"]
        if key in changed or key not in objects or objects[key].type.name != "Texture2D":
            raise ValueError(f"目标不是唯一的原始 Texture2D：{key}")
        obj = objects[key]
        tex = obj.parse_as_object()
        properties = tex.m_TextureFormat, tex.m_Width, tex.m_Height, tex.m_MipCount
        if properties != (row.get("format"), row.get("width"), row.get("height"), row.get("mip_count")):
            raise ValueError(f"目标的格式、尺寸或 mip 与清单不一致：{key}")
        if row.get("name") is not None and row["name"] != tex.m_Name:
            raise ValueError(f"纹理名与清单不符：{key}")
        stream = tex.m_StreamData
        if (stream and (stream.path or stream.size)) or not tex.image_data or len(tex.image_data) != tex.m_CompleteImageSize:
            raise ValueError(f"当前仅支持完整内嵌的 Texture2D：{key}")
        check_digest(sha256(tex.image_data), row.get("original_sha256"), f"{key} 原件")
        candidate = read_limited(payload_path(directory, row.get("candidate_path")), min(MAX_PAYLOAD, MAX_BYTES - total))
        total += len(candidate)
        candidate_sha = sha256(candidate)
        check_digest(candidate_sha, row.get("candidate_sha256"), f"{key} 候选")
        native, details = prepare_native(tex.image_data, candidate, tex)
        proof = {"container": key[0], "path_id": key[1], "name": tex.m_Name, "format": properties[0],
                 "width": properties[1], "height": properties[2], "mip_count": properties[3],
                 "original_sha256": row["original_sha256"], "candidate_sha256": candidate_sha,
                 "applied_sha256": sha256(native), **details}
        changed[key] = metadata(obj), proof
        members[key[0]] = obj.assets_file
        tex.image_data = native
        tex.m_CompleteImageSize = len(native)
        tex.save()
    # UnityPy 默认连未修改的文件也重新序列化。对这些成员直接使用原始字节及目录标志。
    bundle = environment.file
    signature = bundle_signature(bundle)
    untouched = {}
    for name, member in list(bundle.files.items()):
        if name not in members:
            raw = member_bytes(member)
            untouched[name] = sha256(raw)
            reader = EndianBinaryReader(raw)
            reader.flags = member.flags
            bundle.files[name] = reader
    result = bundle.save(packer="original")
    state = dict(changed=changed, raw_digests=raw_digests, untouched=untouched, signature=signature,
                 references={name: member.externals for name, member in members.items()})
    return result, state


def verify_textures(bundle_data: bytes, state: dict) -> dict:
    """从最终输出重新解析，验证所有对象身份、图集/脚本原字节、资源引用与目标像素。"""
    check_unityfs(bundle_data)
    environment = UnityPy.load(bundle_data)
    bundle = environment.file
    current = index_objects(environment)
    if state["signature"] != bundle_signature(bundle) or current.keys() != state["raw_digests"].keys():
        raise ValueError("重读后 UnityFS 目录、编码标识或对象身份发生了变化")
    for name, old_sha in state["untouched"].items():
        check_digest(sha256(member_bytes(bundle.files[name])), old_sha, f"非目标文件 {name}")
    for name, externals in state["references"].items():
        if bundle.files[name].externals != externals:
            raise ValueError(f"重读后资源引用发生变化：{name}")
    for key, obj in current.items():
        original_type, original_sha = state["raw_digests"][key]
        if obj.type != original_type:
            raise ValueError(f"对象类型发生变化：{key}")
        if key not in state["changed"]:
            check_digest(sha256(obj.get_raw_data()), original_sha, f"非目标对象 {key}")
            continue
        old_meta, proof = state["changed"][key]
        tex = obj.parse_as_object()
        native = tex.get_image_data()
        check_digest(sha256(native), proof["applied_sha256"], f"{key} 写回载荷")
        if len(native) != tex.m_CompleteImageSize or metadata(obj) != old_meta:
            raise ValueError(f"重读后非像素属性发生变化：{key}")
        image = tex.image
        if image.size != (proof["width"], proof["height"]):
            raise ValueError(f"重读后贴图不能完整解码：{key}")
        proof["decoded_pixels_sha256"] = sha256(image.tobytes())
    proofs = [proof for _, proof in state["changed"].values()]
    return {"unity_version": bundle.version_engine, "object_count": len(current), "replaced_count": len(proofs),
            "preserved_object_count": len(current) - len(proofs), "preserved_bundle_file_count": len(state["untouched"]),
            "adjusted_crunch_count": sum("adjustment" in item for item in proofs), "textures": proofs}


def run(source_file: Path, manifest_file: Path, output_dir: Path) -> dict:
    if not output_dir.is_dir() or any(output_dir.iterdir()):
        raise ValueError("输出必须是本轮专用的空目录")
    manifest = json.loads(read_limited(manifest_file, 8 * 1024**2))
    rows = manifest.get("textures") if isinstance(manifest, dict) else None
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_TARGETS:
        raise ValueError("清单未提供可处理数量的贴图")
    source = read_limited(source_file, MAX_BYTES)
    source_sha = sha256(source)
    check_digest(source_sha, manifest.get("source_sha256"), "原始 Unity 数据文件")
    web, codec = decode_web(source)
    del source
    web_sha = sha256(web)
    if "web_data_sha256" in manifest:
        check_digest(web_sha, manifest["web_data_sha256"], "解压后的 WebData")
    members = web_directory(web)
    names = [name for name, entry in members.items() if web.startswith(BUNDLE_HEADER, entry.offset, entry.offset + entry.length)]
    if len(names) != 1:
        raise ValueError("当前写入器需要一个可唯一识别的内层 UnityFS")
    name = names[0]
    bundle = members[name].contents(web)
    bundle_sha = sha256(bundle)
    if "unityfs_sha256" in manifest:
        check_digest(bundle_sha, manifest["unityfs_sha256"], "原始 UnityFS")
    check_unityfs(bundle)
    replacement, state = apply_textures(UnityPy.load(bundle), rows, manifest_file.parent)
    new_web = replace_bundle(web, members, name, replacement)
    output = encode_web(new_web, codec)
    if len(output) > MAX_BYTES:
        raise ValueError("最终交付文件超过处理上限")
    # 解压的是即将交付的实际字节，检查每个未修改外层成员，然后再解析 Texture2D。
    reopened, reopened_codec = decode_web(output)
    reopened_members = web_directory(reopened)
    if reopened != new_web or codec != reopened_codec or list(members) != list(reopened_members):
        raise ValueError("重读后外层目录、压缩方式或载荷不一致")
    for other, entry in members.items():
        if other != name and entry.contents(web) != reopened_members[other].contents(reopened):
            raise ValueError(f"重读后其他 WebData 资源发生变化：{other}")
    report = verify_textures(reopened_members[name].contents(reopened), state)
    report.update(source_sha256=source_sha, web_data_sha256=web_sha, unityfs_sha256=bundle_sha,
                  output_sha256=sha256(output), output_bytes=len(output), codec=codec,
                  preserved_web_member_count=len(members) - 1)
    candidate_file = output_dir / "candidate.unityweb"
    report_file = output_dir / "report.json"
    try:
        candidate_file.write_bytes(output)
        report_file.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        # 输出都在本轮独占的暂存目录；空间耗尽等异常不能留下可以被误取的半成品。
        candidate_file.unlink(missing_ok=True)
        report_file.unlink(missing_ok=True)
        raise
    return {key: value for key, value in report.items() if key != "textures"}


if __name__ == "__main__":
    try:
        if len(sys.argv) != 4:
            raise ValueError("需要原始数据、清单和独立的输出目录")
        print(json.dumps(run(*(Path(arg) for arg in sys.argv[1:])), ensure_ascii=False))
    except Exception as error:
        print(json.dumps({"error": f"Unity 纹理写回失败：{str(error)[:500]}"}, ensure_ascii=False))
        sys.exit(1)
