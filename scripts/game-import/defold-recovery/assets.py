"""将 Defold v5 的二维 TextureSet、Basis UASTC 和 Spine 资源导出为可编辑素材。

只处理单页矩形图集，采用 Defold 预乘透明度与纵向翻转约定。没有原始编码前的像素，
图集的重打包间距也只能选定新值。遇到不支持的纹理布局时终止，不用占位图代替。
"""

import hashlib
import json
import math
import re
import struct
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageMath

from archive import fields


# Linux basis_universal@1.16.4-1 的原生程序。由工具安装者提供，不能使用游戏包内的可执行文件。
BASISU_SHA256 = "d93861f7ff4dd64ef80fb1d826c24740ec6f4a39b8bf21e4f295e25672bb5117"
MAX_PIXELS = 4096 ** 2
MAX_TOTAL_PIXELS = 100_000_000
MAX_FRAMES = 20_000
PLAYBACK = ("NONE", "ONCE_FORWARD", "ONCE_BACKWARD", "LOOP_FORWARD", "LOOP_BACKWARD",
            "LOOP_PINGPONG", "ONCE_PINGPONG")


def _name(value: str) -> str:
    """资源引用不能包含盘符、空目录、隐藏目录、转义字符或父目录。"""
    if (not value or len(value) > 800 or any(
            not re.fullmatch(r"[\w-][\w .-]*", part) or part.endswith((" ", ".")) or len(part.encode()) > 220
            for part in value.split("/"))):
        raise ValueError("美术资源名称或路径无效")
    return value


def _reference(value: bytes, suffix: str) -> str:
    if not isinstance(value, bytes) or not value.startswith(b"/") or not value.endswith(suffix.encode()):
        raise ValueError(f"资源引用必须为 {suffix} 的绝对工程路径")
    return _name(value[1:].decode("utf-8"))


def _read(path: Path, limit: int = 8_000_000) -> bytes:
    if not path.is_file() or path.is_symlink() or not 0 < path.stat().st_size <= limit:
        raise ValueError(f"资源缺失、过大或类型错误：{path.name}")
    return path.read_bytes()


def _write(path: Path, content: bytes | Image.Image) -> None:
    """仅在新建的临时工程中创建文件，避免覆盖其他处理步骤交付的同名物料。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as stream:
        if isinstance(content, bytes):
            stream.write(content)
        else:
            content.save(stream, format="PNG")


def _attributes(data: bytes) -> dict:
    """只解析字段数有限的单条记录，防止恶意标签集合膨胀为超大字典。"""
    result = {}
    for i, (tag, value) in enumerate(fields(data)):
        if i >= 256:
            raise ValueError("资源记录包含过多属性")
        result[tag] = value
    return result


def _basis_header(data: bytes, width: int, height: int) -> int:
    """在调用解码器前交叉核对 Basis v0x13 头、各级切片的尺寸、偏移和块数。"""
    if (len(data) < 100 or data[:6] != b"sB\x13\x00M\x00" or int.from_bytes(data[8:12], "little") != len(data) - 77
            or data[17:21] != b"\x01\x00\x00\x01" or data[23] != 0 or int.from_bytes(data[65:69], "little") != 77):
        raise ValueError("需要单张二维 UASTC Basis 纹理")
    levels = int.from_bytes(data[14:17], "little")
    pos = 77 + 23 * levels
    if not 1 <= levels <= max(width, height).bit_length() or pos > len(data):
        raise ValueError("Basis 切片数量无效")
    for i in range(levels):
        image, level, _, w, h, bx, by, offset, length, _ = struct.unpack_from("<3sBBHHHHIIH", data, 77 + 23 * i)
        if (image != bytes(3) or level != i or (w, h) != (max(1, width >> i), max(1, height >> i))
                or (bx, by) != ((w + 3) // 4, (h + 3) // 4) or length != bx * by * 16 or offset != pos):
            raise ValueError("Basis 切片与纹理尺寸或位置不匹配")
        pos += length
    if pos != len(data):
        raise ValueError("Basis 数据长度与声明不符")
    return levels


def _unpack(data: bytes, size: tuple[int, int], basisu: Path) -> Image.Image:
    """受限进程仅挂载可信二进制、系统库和单张贴图，不挂载工作区，不传入环境凭据。"""
    levels = _basis_header(data, *size)
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary)
        (work / "sheet.basis").write_bytes(data)
        command = ["/usr/bin/bwrap", "--unshare-all", "--die-with-parent", "--new-session", "--clearenv"]
        for path in ("/usr", "/lib", "/lib64"):
            if Path(path).exists():
                command += ["--ro-bind", path, path]
        command += ["--ro-bind", str(basisu), "/basisu", "--bind", temporary, "/out", "--chdir", "/out",
                    "--", "/usr/bin/prlimit", "--cpu=30", "--as=1073741824", "--fsize=134217728", "--core=0",
                    "--", "/basisu", "-unpack", "-no_ktx", "-format_only", "13", "-no_multithreading", "sheet.basis"]
        try:
            subprocess.run(command, check=True, timeout=45, env={}, stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError("Basis 校验或解码失败，请检查纹理和隔离环境") from error

        def layer(kind: str, mode: str) -> Image.Image:
            suffix = "_0" if levels > 1 else ""
            path = work / f"sheet_unpacked_{kind}_UASTC_4x4{suffix}_0000.png"
            if path.is_symlink() or not path.is_file():
                raise ValueError("Basis 缺少所需图层")
            with Image.open(path, formats=["PNG"]) as image:
                if image.size != size:
                    raise ValueError("Basis 解码后的图层尺寸不符")
                return image.convert(mode)

        rgb, alpha = layer("rgb", "RGB"), layer("a", "L")
        # 还原直通透明度。ImageMath 的整除在分母为零时返回零，半透明边缘按整数四舍五入。
        colors = [ImageMath.lambda_eval(lambda v: (v["c"] * 255 + v["a"] / 2) / v["a"],
                                        c=channel, a=alpha).convert("L") for channel in rgb.split()]
        return Image.merge("RGBA", (*colors, alpha)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)


def _texture(path: Path, basisu: Path, budget: dict) -> Image.Image:
    """只认 TextureImage 中明确标注为 Basis UASTC 且尺寸未缩放的二维图层。"""
    header, layer = {}, None
    for tag, value in fields(_read(path, 32_000_000)):
        if tag == 1 and layer is None:
            candidate = _attributes(value)
            if candidate.get(9) == 3:
                layer = candidate
        elif tag in (2, 3):
            header[tag] = value
    if header != {2: 1, 3: 1} or not layer or layer.get(5) not in (1, 2):
        raise ValueError("当前仅支持二维 RGB 或 RGBA 的 Basis UASTC 纹理")
    w, h = layer[1], layer[2]
    if (not 0 < w <= 8192 or not 0 < h <= 8192 or w * h > MAX_PIXELS
            or (w, h) != (layer[3], layer[4]) or w * h > budget["textures"]):
        raise ValueError("图集尺寸超限或纹理经过缩放")
    budget["textures"] -= w * h
    return _unpack(layer[8], (w, h), basisu)


def _crop(sheet: Image.Image, coords: bytes, index: int, budget: dict) -> tuple[Image.Image, dict]:
    """以左下为 UV 原点，按四角顺序区分原向和顺时针打包。只接受精确矩形。"""
    points = []
    for u, v in struct.iter_unpack("<ff", coords[index * 32:(index + 1) * 32]):
        x, y = u * sheet.width, v * sheet.height
        if not (math.isfinite(x) and math.isfinite(y) and abs(x - round(x)) < .01 and abs(y - round(y)) < .01):
            raise ValueError("纹理坐标未对齐像素")
        points.append((round(x), round(y)))
    xs, ys = zip(*points)
    left, right, bottom, top = min(xs), max(xs), min(ys), max(ys)
    if not (0 <= left < right <= sheet.width and 0 <= bottom < top <= sheet.height):
        raise ValueError("纹理坐标越界")
    rotated = points == [(left, top), (right, top), (right, bottom), (left, bottom)]
    if not rotated and points != [(left, bottom), (left, top), (right, top), (right, bottom)]:
        raise ValueError("图集含不支持的旋转或裁切")
    budget["frames"] -= (right - left) * (top - bottom)
    if budget["frames"] < 0:
        raise ValueError("所有帧图像素总数超限")
    box = (left, sheet.height - top, right, sheet.height - bottom)
    image = sheet.crop(box)
    if rotated:
        image = image.transpose(Image.Transpose.ROTATE_90)
    return image, {"index": index, "box": box, "packed_clockwise": rotated,
                   "width": image.width, "height": image.height}


def _animation(data: bytes, indices: list[int], coords: bytes, tiles: int, budget: dict) -> dict:
    values = _attributes(data)
    name, start, end = _name(values[1].decode()), values[4], values[5]
    if "/" in name or not 0 <= start < end <= len(indices) or end - start > budget["references"]:
        raise ValueError("动画名称或帧范围异常")
    budget["references"] -= end - start
    for i in range(start, end):
        tile = indices[i]
        if (not 0 <= tile < tiles
                or coords[i * 32:(i + 1) * 32] != coords[tile * 32:(tile + 1) * 32]):
            raise ValueError("帧索引与图集 UV 不一致")
    playback = values.get(7, 1)
    if (not 0 <= playback < len(PLAYBACK) or not 0 <= values.get(6, 30) < 2**32
            or any(values.get(tag, 0) not in (0, 1) for tag in (8, 9))
            or not 0 < values[2] <= 8192 or not 0 < values[3] <= 8192):
        raise ValueError("播放模式或翻转参数不受支持")
    return {"id": name, "indices": indices[start:end], "width": values[2], "height": values[3],
            "fps": values.get(6, 30), "playback": "PLAYBACK_" + PLAYBACK[playback],
            "flip_horizontal": values.get(8, 0), "flip_vertical": values.get(9, 0)}


def _atlas(destination: Path, relative: str, basisu: Path, budget: dict) -> dict:
    """拆分帧图，恢复动画帧序列并重新建立可编辑 atlas 引用。内置素材单独归档。"""
    root = destination / "decoded"
    values, indices, raw = {}, [], []
    for tag, value in fields(_read(root / relative)):
        if tag == 2:
            raw.append(value)
        elif tag == 22:
            indices.append(value)
        elif tag in (1, 6, 18, 21, 25):
            values[tag] = value
        elif tag == 24 and value != 0:
            raise ValueError("不支持多页图集")
        if max(len(indices), len(raw)) > MAX_FRAMES * 2:
            raise ValueError("帧记录过多")
    tiles, coords = values[6], values[18]
    if (values.get(21) or values.get(25) or not raw or not 0 < tiles <= len(indices)
            or len(indices) * 32 != len(coords) or tiles > budget["count"]):
        raise ValueError("不支持多页、非矩形、超限或缺少帧数据的图集")
    budget["count"] -= tiles
    animations = [_animation(row, indices, coords, tiles, budget) for row in raw]
    if len({item["id"].casefold() for item in animations}) != len(animations):
        raise ValueError("同一图集动画重名")
    # 单图动画的标识通常就是原图名。纯动画帧没有独立名称，按原始索引补名并记录映射。
    singles = {item["indices"][0]: item for item in animations if len(item["indices"]) == 1
               and item["playback"] == "PLAYBACK_NONE" and not item["flip_horizontal"] and not item["flip_vertical"]}
    texture = _reference(values[1], ".texturec")
    sheet = _texture(root / texture, basisu, budget)
    builtin = relative.startswith("builtins/")
    editable = destination / ("index" if builtin else "defold")
    atlas = Path(re.sub(r"\.[at]\.texturesetc$", ".atlas", relative))
    if atlas.suffix != ".atlas":
        raise ValueError("仅支持 .a.texturesetc 与 .t.texturesetc")
    frames, lines = [], []
    for index in range(tiles):
        single = singles.get(index)
        name = single["id"] if single else f"_frame_{index:05d}"
        file = atlas.parent / "images" / atlas.stem / (name + ".png")
        image, frame = _crop(sheet, coords, index, budget)
        if single and image.size != (single["width"], single["height"]):
            raise ValueError("帧尺寸与图集声明不一致")
        path = editable / file
        _write(path, image)
        frames.append({**frame, "id": name, "file": file.as_posix(), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        if single:
            lines.append(f'images {{\n  image: "/{file.as_posix()}"\n}}\n')

    for item in animations:
        if item is singles.get(item["indices"][0]):
            continue
        lines.append(f'animations {{\n  id: "{item["id"]}"\n')
        for index in item["indices"]:
            lines.append(f'  images {{\n    image: "/{frames[index]["file"]}"\n  }}\n')
        for field in ("playback", "fps", "flip_horizontal", "flip_vertical"):
            lines.append(f'  {field}: {item[field]}\n')
        lines.append("}\n")
    lines.append("extrude_borders: 2\n")
    _write(editable / atlas, "".join(lines).encode())
    return {"source": relative, "texture": texture, "root": editable.name, "file": atlas.as_posix(),
            "width": sheet.width, "height": sheet.height, "frames": frames, "animations": animations}


def _spine_references(obj: dict) -> list:
    """兼容按名称分组及新版数组存放的皮肤，提取需要图集帧的区域和网格附件。"""
    skins = obj.get("skins", [])
    if isinstance(skins, dict):
        skins = [{"name": name, "attachments": slots} for name, slots in skins.items()]
    result = []
    for skin in skins:
        for slot, items in skin.get("attachments", {}).items():
            for key, item in items.items():
                kind = item.get("type", "region")
                if kind in ("boundingbox", "path", "clipping", "point"):
                    continue
                if kind not in ("region", "mesh", "linkedmesh") or len(result) >= MAX_FRAMES:
                    raise ValueError("Spine 附件类型不支持或数量超限")
                asset = _name(item.get("path") or item.get("name") or key)
                result.append({"skin": skin.get("name"), "slot": slot, "attachment": key, "type": kind, "image": asset})
    return result


def _spine(destination: Path, relative: str, atlases: dict, exported: dict) -> dict:
    """保留 Spine JSON 原字节，重建场景对骨骼与图集的路径引用，不执行动画或包内脚本。"""
    root = destination / "decoded"
    scene = _attributes(_read(root / relative, 16_384))
    skeleton = _reference(scene[1], ".spinejsonc")
    atlas = atlases.get(_reference(scene[2], ".a.texturesetc"))
    if not atlas or atlas["root"] != "defold":
        raise ValueError("Spine 场景引用的图集缺失")
    if skeleton not in exported:
        data = _read(root / skeleton)
        obj = json.loads(data)
        if not isinstance(obj.get("bones"), list) or not isinstance(obj.get("animations"), dict):
            raise ValueError("Spine JSON 缺少骨骼或动画")
        exported[skeleton] = {"file": skeleton[:-1], "sha256": hashlib.sha256(data).hexdigest(),
                              "version": obj.get("skeleton", {}).get("spine"), "animations": list(obj["animations"]),
                              "references": _spine_references(obj)}
        _write(destination / "defold" / skeleton[:-1], data)
    names = {item["id"] for item in atlas["animations"]}
    if any(row["image"] not in names for row in exported[skeleton]["references"]):
        raise ValueError("Spine 骨骼附件未在对应图集中找到")
    output = f'spine_json: "/{skeleton[:-1]}"\natlas: "/{atlas["file"]}"\n'
    _write(destination / "defold" / relative[:-1], output.encode())
    return {"file": relative[:-1], "skeleton": skeleton[:-1], "atlas": atlas["file"]}


def extract_assets(destination: Path, basisu: Path) -> dict:
    """在受控临时目录中解析已解压的资源。返回计数，完整像素来源及动画映射写入 index/art.json。"""
    if destination.is_symlink() or not (destination / "decoded").is_dir():
        raise ValueError("需要普通目录中的 decoded 资源")
    destination = destination.resolve()
    basisu = basisu.resolve(strict=True)
    if (basisu.is_relative_to(destination)
            or hashlib.sha256(_read(basisu, 4_000_000)).hexdigest() != BASISU_SHA256):
        raise ValueError("请配置受信任的 basis_universal@1.16.4-1 Linux 可执行文件")
    # 临时目录不允许符号链接，防止输入引用或输出子目录透过链接指向外部路径。
    if any(p.is_symlink() for p in destination.rglob("*")):
        raise ValueError("恢复目录内不能包含符号链接")
    decoded = destination / "decoded"
    sets = sorted(_name(p.relative_to(decoded).as_posix()) for p in decoded.rglob("*.texturesetc"))
    scenes = sorted(_name(p.relative_to(decoded).as_posix()) for p in decoded.rglob("*.spinescenec"))
    if not 1 <= len(sets) <= 128 or len(scenes) > 2048:
        raise ValueError("没有可处理的图集或资源数量超限")
    budget = {"textures": MAX_TOTAL_PIXELS, "frames": MAX_TOTAL_PIXELS, "count": MAX_FRAMES,
              "references": MAX_FRAMES * 2}
    skeletons = {}
    try:
        atlases = {name: _atlas(destination, name, basisu, budget) for name in sets}
        spine = [_spine(destination, name, atlases, skeletons) for name in scenes]
    except (KeyError, AttributeError, IndexError, TypeError, RecursionError, struct.error) as error:
        raise ValueError("Defold 美术资源缺少必要字段或格式错误") from error
    game = [a for a in atlases.values() if a["root"] == "defold"]
    if not game:
        raise ValueError("仅找到引擎内置图集，无法建立游戏美术工程")
    result = {"atlases": len(game), "images": sum(len(a["frames"]) for a in game),
              "rotated": sum(f["packed_clockwise"] for a in game for f in a["frames"]),
              "builtin_atlases": len(sets) - len(game),
              "builtin_images": sum(len(a["frames"]) for a in atlases.values() if a["root"] == "index"),
              "spine_scenes": len(spine), "spine_animations": sum(len(s["animations"]) for s in skeletons.values()),
              "spine_references": sum(len(s["references"]) for s in skeletons.values())}
    index = {"summary": result, "atlases": list(atlases.values()), "spine": spine, "skeletons": list(skeletons.values())}
    _write(destination / "index/art.json", (json.dumps(index, ensure_ascii=False, indent=2) + "\n").encode())
    return result
