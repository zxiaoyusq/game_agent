"""在隔离进程中读 Unity 对象，将可复用资产、原生描述和逐项结果写入同一 ZIP。"""

import base64
import hashlib
import io
import json
import math
import sys
import zipfile
from collections import Counter
from importlib.metadata import version
from pathlib import Path

import UnityPy

IMAGES = {"Texture2D", "Sprite"}
NATIVE = {"Material", "AnimationClip", "AnimatorController", "Avatar", "SkinnedMeshRenderer",
          "SpriteAtlas", "ParticleSystem", "ParticleSystemRenderer"}
FORMATS = {**dict.fromkeys(IMAGES, "png"), "Mesh": "obj", **dict.fromkeys(NATIVE, "json")}
LIMIT = 512 * 1024**2


def describe_nonfinite(value):
    """保留曲线中的无穷切线等特殊浮点值，产物仍可直接用 JSON.parse 读取。"""
    if isinstance(value, float) and not math.isfinite(value):
        return {"unityFloat": str(value)}
    if isinstance(value, dict):
        return {k: describe_nonfinite(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [describe_nonfinite(v) for v in value]
    return value


def encode_json(value):
    # Unity 原生字段中的二进制用显式 Base64 对象保存，避免误当成浏览器能直接播放的动画。
    def binary(data):
        if isinstance(data, (bytes, bytearray, memoryview)):
            return {"base64": base64.b64encode(data).decode("ascii")}
        raise TypeError(type(data).__name__)
    return json.dumps(value, ensure_ascii=False, allow_nan=False, default=binary, separators=(",", ":")).encode()


def fix_texture_trailers(objects):
    """该地区版及其随包的内置资源给纹理附加 24 个零字节。只调整逐件核实后的内存读取视图。"""
    fixed = 0
    for obj in objects:
        if obj.type.name != "Texture2D" or obj.assets_file.unity_version not in {"2021.3.40f1c1", "2021.3.39f1"}:
            continue
        try:
            obj.parse_as_object()
        except ValueError as error:
            size = obj.byte_size
            if size > 24 and str(error) == f"Expected to read {size} bytes, but only read {size - 24} bytes":
                if obj.get_raw_data().endswith(bytes(24)):
                    obj.byte_size -= 24
                    fixed += 1
        except Exception:
            # 独立对象的实际解析错误由导出环节逐件登记。
            continue
    return fixed


def export_object(obj, kind):
    if kind in NATIVE:
        return encode_json(describe_nonfinite(obj.parse_as_dict()))
    asset = obj.parse_as_object()
    if kind == "Mesh":
        content = asset.export()
        if not isinstance(content, str) or "\nf " not in content or "\nv " not in content:
            raise ValueError("网格没有可交给 OBJLoader 的顶点和面")
        return content.encode()
    if kind == "Texture2D" and (not asset.m_Width or not asset.m_Height):
        raise ValueError("该纹理没有像素尺寸")
    image = asset.image
    if not all(image.size) or image.width * image.height > 64_000_000:
        raise ValueError("图像尺寸超出可导出范围")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def entry(archive, path, data):
    # 固定归档时间，内容相同的重试得到相同哈希；文件名不使用游戏内名称。
    info = zipfile.ZipInfo(path)
    archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=3)


def export(source_name):
    env = UnityPy.load(Path("/input.game").read_bytes())
    objects = env.objects
    if not objects:
        raise ValueError("容器中没有解析出 Unity 对象")
    trailers = fix_texture_trailers(objects)
    types = Counter(obj.type.name for obj in objects)
    collections, rows, counts = {}, [], Counter()
    used = 0
    with zipfile.ZipFile("/result", "w") as archive:
        for obj in objects:
            kind = obj.type.name
            if kind not in FORMATS:
                continue
            file = obj.assets_file
            if file not in collections:
                collections[file] = len(collections) + 1
            number = collections[file]
            row = {"type": kind, "collection": number, "path_id": str(obj.path_id)}
            rows.append(row)
            try:
                row["name"] = obj.peek_name()
            except Exception:
                row["name"] = None
            try:
                data = export_object(obj, kind)
                if used + len(data) > LIMIT:
                    raise ValueError("单次素材包达到输出大小上限")
            except Exception as error:
                row.update(status="failed", reason=str(error)[:240] or type(error).__name__)
                counts["failed"] += 1
                continue
            path = f"assets/{kind}/{number}_{obj.path_id}.{FORMATS[kind]}"
            entry(archive, path, data)
            row.update(path=path, bytes=len(data), sha256=hashlib.sha256(data).hexdigest(),
                       status="native_json" if kind in NATIVE else "exported")
            counts[row["status"]] += 1
            used += len(data)
        if not counts["exported"] and not counts["native_json"]:
            raise ValueError("没有成功导出的美术对象")
        summary = {"source": source_name, "unitypy": version("UnityPy"), "objects": len(objects),
                   "versions": sorted({str(obj.assets_file.unity_version) for obj in objects}),
                   "counts": dict(counts), "type_counts": dict(types), "padded_textures": trailers,
                   "inventory_only": {k: n for k, n in types.items() if k not in FORMATS}}
        files = [{"id": number, "name": f.name, "externals": [x.path for x in f.externals]} for f, number in collections.items()]
        entry(archive, "manifest.json", encode_json({**summary, "collections": files, "assets": rows}))
        entry(archive, "threejs-example.mjs", Path("/opt/game-agent/unity-three-example.mjs").read_bytes())
    # 给 Agent 的回执保持简短；完整逐项结果随 ZIP 交付，模型不必读取二进制归档。
    outputs = Counter(row["type"] for row in rows if row["status"] != "failed")
    failures = [row for row in rows if row["status"] == "failed"]
    examples = [{**row, "name": (row["name"] or "")[:100]} for row in failures[:20]]
    samples = {}
    for row in rows:
        if "path" in row and row["type"] not in samples:
            samples[row["type"]] = {"name": (row["name"] or "")[:100], "path": row["path"]}
    print(json.dumps({**summary, "files_by_type": dict(outputs), "sample_files": samples, "failed_examples": examples,
                      "delivery": "引用返回的 ZIP 路径。通过 query_artifacts 找到认证下载地址，归档中包含 manifest.json 和 threejs-example.mjs。"},
                     ensure_ascii=False))


if __name__ == "__main__":
    try:
        export(sys.argv[1])
    except Exception as error:
        sys.exit(f"Unity 资源导出失败：{error}")
