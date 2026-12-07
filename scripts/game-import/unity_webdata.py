"""读写标准 Unity WebData 和 UnityFS，在重封装时保留目录、压缩类型及 WebGL 加载器标记。"""

import ctypes
import hashlib
import re
import struct
from dataclasses import dataclass
from pathlib import Path

import brotli
import lz4.block

MAX_BYTES = 512 * 1024**2
WEB_HEADER = b"UnityWebData1.0\0"
BUNDLE_HEADER = b"UnityFS\0"
BROTLI_TAG = b"UnityWeb Compressed Content (brotli)"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_limited(path: Path, limit: int) -> bytes:
    """沙箱只接收有限大小的普通文件，复查实际读取量以防文件在检查后发生变化。"""
    if path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError(f"缺少普通文件或文件超过处理上限：{path.name}")
    with path.open("rb") as stream:
        data = stream.read(limit + 1)
    if not data or len(data) > limit:
        raise ValueError(f"文件为空或超过处理上限：{path.name}")
    return data


def decode_web(source: bytes) -> tuple[bytes, str]:
    if source.startswith((WEB_HEADER, BUNDLE_HEADER)):
        return source, "none"
    decoder = brotli.Decompressor()
    result = bytearray()
    view = memoryview(source)
    for offset in range(0, len(source), 16384):
        chunk = view[offset:offset + 16384]
        # brotli 的输出切块上限避免单次调用中物化超大的解压结果。
        while True:
            result.extend(decoder.process(chunk, 1024**2))
            if len(result) > MAX_BYTES:
                raise ValueError("展开后的 Unity 数据超过处理上限")
            if decoder.can_accept_more_data():
                break
            chunk = b""
    # 最后一块输入可能已被消费，限长解码器仍有待输出的数据。
    while not decoder.is_finished():
        tail = decoder.process(b"", 1024**2)
        if not tail:
            break
        result.extend(tail)
        if len(result) > MAX_BYTES:
            raise ValueError("展开后的 Unity 数据超过处理上限")
    if not decoder.is_finished() or not result.startswith((WEB_HEADER, BUNDLE_HEADER)):
        raise ValueError("需要标准 UnityFS 或 UnityWebData 的原始或 Brotli 数据")
    codec = "unity-brotli" if BROTLI_TAG in source[:64] else "brotli"
    return bytes(result), codec


def encode_web(web: bytes, codec: str) -> bytes:
    if codec == "none":
        return web
    if codec == "brotli":
        return brotli.compress(web, quality=6)
    # Brotli 的 EMIT_METADATA 操作生成 Unity loader 能识别的自解压标记，不篡改压缩流头。
    library = ctypes.CDLL("libbrotlienc.so.1")
    pointer, size = ctypes.c_void_p, ctypes.c_size_t
    library.BrotliEncoderCreateInstance.argtypes = [pointer, pointer, pointer]
    library.BrotliEncoderCreateInstance.restype = pointer
    library.BrotliEncoderSetParameter.argtypes = [pointer, ctypes.c_int, ctypes.c_uint]
    library.BrotliEncoderCompressStream.argtypes = [pointer, ctypes.c_int, ctypes.POINTER(size),
                                                    ctypes.POINTER(pointer), ctypes.POINTER(size),
                                                    ctypes.POINTER(pointer), pointer]
    library.BrotliEncoderIsFinished.argtypes = [pointer]
    library.BrotliEncoderHasMoreOutput.argtypes = [pointer]
    library.BrotliEncoderDestroyInstance.argtypes = [pointer]
    library.BrotliEncoderDestroyInstance.restype = None
    state = library.BrotliEncoderCreateInstance(None, None, None)
    if not state:
        raise ValueError("无法创建 Brotli 编码器")
    try:
        if not library.BrotliEncoderSetParameter(state, 1, 6):  # BROTLI_PARAM_QUALITY
            raise ValueError("无法设置 Brotli 压缩质量")
        result = bytearray()
        for operation, data in ((3, BROTLI_TAG), (2, web)):  # EMIT_METADATA、FINISH
            input_buffer = ctypes.create_string_buffer(data)
            next_in = pointer(ctypes.addressof(input_buffer))
            available = size(len(data))
            output_buffer = ctypes.create_string_buffer(256 * 1024)
            while True:
                next_out = pointer(ctypes.addressof(output_buffer))
                free = size(len(output_buffer))
                if not library.BrotliEncoderCompressStream(state, operation, ctypes.byref(available),
                        ctypes.byref(next_in), ctypes.byref(free), ctypes.byref(next_out), None):
                    raise ValueError("Unity Brotli 编码失败")
                result.extend(output_buffer.raw[:len(output_buffer) - free.value])
                if len(result) > MAX_BYTES:
                    raise ValueError("重封装后的文件超出上限")
                if available.value == 0:
                    if operation == 3 and not library.BrotliEncoderHasMoreOutput(state):
                        break
                    if operation == 2 and library.BrotliEncoderIsFinished(state):
                        break
        return bytes(result)
    finally:
        library.BrotliEncoderDestroyInstance(state)


@dataclass(frozen=True)
class Member:
    header: int
    offset: int
    length: int

    def contents(self, web: bytes) -> bytes:
        return web[self.offset:self.offset + self.length]


def web_directory(web: bytes) -> dict[str, Member]:
    """核对目录偏移和每段边界；Unity 自己的内部文件名只作为键使用。"""
    if web.startswith(BUNDLE_HEADER):
        return {"": Member(0, 0, len(web))}
    if not web.startswith(WEB_HEADER) or len(web) < 20:
        raise ValueError("原包缺少标准 Unity WebData 文件头")
    end = struct.unpack_from("<I", web, 16)[0]
    if not 20 <= end <= min(len(web), 4 * 1024**2):
        raise ValueError("WebData 目录大小无效")
    cursor = 20
    members = {}
    while cursor < end:
        if cursor + 12 > end or len(members) >= 8192:
            raise ValueError("WebData 目录损坏或条目过多")
        offset, length, name_size = struct.unpack_from("<III", web, cursor)
        start = cursor + 12
        if not 0 < name_size <= 4096 or start + name_size > end or not end <= offset <= len(web) - length:
            raise ValueError("WebData 条目的位置或长度无效")
        name = web[start:start + name_size].decode("utf-8")
        if name in members:
            raise ValueError("WebData 存在重复成员名")
        members[name] = Member(cursor, offset, length)
        cursor = start + name_size
    last_end = end
    for member in sorted(members.values(), key=lambda item: (item.offset, item.length)):
        if member.offset < last_end:
            raise ValueError("WebData 中的条目相互重叠")
        last_end = member.offset + member.length
    return members


def replace_bundle(web: bytes, members: dict[str, Member], target: str, replacement: bytes) -> bytes:
    """仅修改目标和受大小变化影响的偏移，保留原目录顺序、其他文件及未归属的填充字节。"""
    if web.startswith(BUNDLE_HEADER):
        return replacement
    old = members[target]
    delta = len(replacement) - old.length
    if len(web) + delta > MAX_BYTES:
        raise ValueError("重封装的 Unity WebData 超出上限")
    result = bytearray(web[:old.offset])
    result.extend(replacement)
    result.extend(memoryview(web)[old.offset + old.length:])
    struct.pack_into("<I", result, old.header + 4, len(replacement))
    for member in members.values():
        if member.offset >= old.offset + old.length:
            struct.pack_into("<I", result, member.header, member.offset + delta)
    return bytes(result)


def check_unityfs(bundle: bytes) -> None:
    """在 UnityPy 展开 UnityFS 前限制块目录、未压缩总量及压缩种类；沙箱另有内存和 CPU 上限。"""
    if not bundle.startswith(BUNDLE_HEADER) or not 12 < len(bundle) <= MAX_BYTES:
        raise ValueError("内层必须是标准 UnityFS")
    version = struct.unpack_from(">I", bundle, 8)[0]
    engine_start = bundle.index(b"\0", 12, 268) + 1
    cursor = bundle.index(b"\0", engine_start, engine_start + 256) + 1
    match = re.match(rb"(\d+)\.(\d+)\.(\d+)", bundle[engine_start:cursor - 1])
    if not match or version not in {6, 7, 8, 9}:
        raise ValueError("当前写入器无法确认此 UnityFS 版本")
    engine = tuple(map(int, match.groups()))
    declared, compressed, expanded, flags = struct.unpack_from(">QIII", bundle, cursor)
    if declared != len(bundle) or flags & ~0x3ff or not 20 <= expanded <= 16 * 1024**2:
        raise ValueError("UnityFS 目录大小或标识不受支持")
    if not (0 < compressed <= len(bundle)):
        raise ValueError("UnityFS 块目录超出文件范围")
    old_flags = engine < (2020,) or (engine[0] == 2020 and engine < (2020, 3, 34)) or (
        engine[0] == 2021 and engine < (2021, 3, 2)) or (engine[0] == 2022 and engine < (2022, 1, 1))
    if old_flags and flags & 0x200:
        raise ValueError("当前写入器仅支持明文 UnityFS")
    start = cursor + 20
    if version >= 7 or (engine[0] == 2019 and engine >= (2019, 4, 15)):
        start = (start + 15) & ~15
    table_start = len(bundle) - compressed if flags & 0x80 else start
    if table_start < start or table_start + compressed > len(bundle):
        raise ValueError("UnityFS 的块目录位置不合法")
    table = bundle[table_start:table_start + compressed]
    codec = flags & 0x3f
    if codec in {2, 3}:
        table = lz4.block.decompress(table, uncompressed_size=expanded)
    elif codec != 0:
        raise ValueError("写入器支持未压缩及 LZ4/LZ4HC 的 UnityFS")
    if len(table) != expanded:
        raise ValueError("UnityFS 块目录长度不符")
    count = struct.unpack_from(">I", table, 16)[0]
    if not 0 < count <= 65536 or 24 + count * 10 > len(table):
        raise ValueError("UnityFS 压缩块数量无效")
    total = packed = 0
    for unpacked, length, flag in struct.iter_unpack(">IIH", table[20:20 + count * 10]):
        if flag & 0x3f not in {0, 2, 3}:
            raise ValueError("UnityFS 存在不支持的压缩块")
        total += unpacked
        packed += length
    if total > MAX_BYTES or packed > len(bundle) - start - compressed:
        raise ValueError("UnityFS 压缩或展开后的资源超出上限")
    node_cursor = 20 + count * 10
    nodes = struct.unpack_from(">I", table, node_cursor)[0]
    if not 0 < nodes <= 8192:
        raise ValueError("UnityFS 内部文件数量无效")
    node_cursor += 4
    for _ in range(nodes):
        offset, length, _flags = struct.unpack_from(">QQI", table, node_cursor)
        if offset + length > total:
            raise ValueError("UnityFS 内部文件超出资源边界")
        node_cursor = table.index(b"\0", node_cursor + 20, node_cursor + 20 + 4096) + 1
