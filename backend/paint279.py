"""Bake diffuse edits into a PMX project in memory (no extraction).

Only base colour, visibility, opacity and original material rebinding are baked.
Cel shading, outlines, emission, plating and reflections remain preview shaders.
"""
import io
import math
import re
import struct
import unicodedata
from pathlib import PurePosixPath

import numpy as np
from PIL import Image


_MIB = 1024 * 1024
_INDEX = {1: '<b', 2: '<h', 4: '<i'}
_FORMATS = ('PNG', 'JPEG', 'BMP', 'DDS', 'TGA', 'WEBP', 'TIFF', 'GIF')


def _check(ok, reason):
    if not ok:
        raise ValueError(reason)


def _tables(raw):
    """All offsets are in the original bytes. Do not touch morph/bone data."""
    _check(17 <= len(raw) <= 128 * _MIB and raw[:4] == b'PMX ', 'PMX 文件头或大小异常')
    version, count, enc, uv, vi, ti, mi, bi, morph, rigid = struct.unpack_from('<f9B', raw, 4)
    _check(round(version, 4) in (2.0, 2.1) and count == 8 and enc <= 1 and uv <= 4
           and all(n in _INDEX for n in (vi, ti, mi, bi, morph, rigid)), 'PMX 版本或索引参数无效')
    codec = 'utf-8' if enc else 'utf-16le'
    pos = 17

    def take(n):
        nonlocal pos
        _check(0 <= n <= len(raw) - pos, 'PMX 表数据截断')
        pos += n
        return pos - n

    def integer(limit):
        n = struct.unpack_from('<i', raw, take(4))[0]
        _check(0 <= n <= limit, 'PMX 表长度无效')
        return n

    def skip_text():
        take(integer(4 * _MIB))

    def index():
        return struct.unpack_from(_INDEX[ti], raw, take(ti))[0]

    for _ in range(4):
        skip_text()
    sizes = (bi, 2 * bi + 4, 4 * bi + 16, 2 * bi + 40, 4 * bi + 16)
    for _ in range(integer(2_000_000)):
        take(32 + uv * 16)
        kind = raw[take(1)]
        _check(kind < len(sizes), 'PMX 顶点权重类型无效')
        take(sizes[kind] + 4)
    indices = integer(30_000_000)
    _check(indices % 3 == 0, 'PMX 面索引数异常')
    take(indices * vi)
    tex_count_at = pos
    paths = []
    for _ in range(integer(8192)):
        size = integer(4096)
        start = take(size)
        paths.append(raw[start:pos].decode(codec))
    tex_end = pos
    records = []
    remaining = indices
    for _ in range(integer(4096)):
        skip_text()
        skip_text()
        diffuse_at = take(65)  # diffuse, specular, strength, ambient, flags, edge RGBA/size
        rgba = struct.unpack_from('<4f', raw, diffuse_at)
        tex_at = pos
        main = index()
        sphere = index()
        take(1)  # sphere mode
        shared = raw[take(1)]
        _check(shared in (0, 1), 'PMX Toon 类型异常')
        toon = None if shared else index()
        if shared:
            take(1)
        skip_text()
        n = integer(remaining)
        _check(n % 3 == 0, '材质面索引数异常')
        remaining -= n
        records.append((diffuse_at, rgba, tex_at, main, sphere, toon))
    _check(remaining == 0, 'PMX 材质面数与几何不一致')
    return codec, ti, tex_count_at, tex_end, paths, records


def _path(s):
    s = s.replace('\\', '/')
    p = PurePosixPath(s)
    _check(p.parts and not p.is_absolute() and '..' not in p.parts and ':' not in s
           and '\0' not in s and len(s) <= 1024, '工程内路径不安全')
    return p


def _key(p):
    return unicodedata.normalize('NFC', str(p)).casefold()


def _options(layer):
    def value(key, hi):
        v = layer.get(key, 1)
        _check(type(v) in (float, int) and math.isfinite(v), '无效的材质参数：' + key)
        return max(0., min(hi, v))
    color = layer.get('tint', '#ffffff')
    _check(isinstance(color, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', color), '材质叠加色格式错误')
    shade = (bytes.fromhex(color[1:]), value('brightness', 2.), value('saturation', 2.), value('contrast', 2.))
    alpha = value('opacity', 1.) if layer.get('visible', True) is not False else 0.
    return shade, alpha


def _tone(rgb, shade):
    """Match the layer controls in display space, not the preview lighting."""
    tint, brightness, saturation, contrast = shade
    rgb *= np.frombuffer(tint, dtype=np.uint8).astype(np.float32) / 255.
    if saturation != 1.:
        grey = rgb[..., 0] * .2126 + rgb[..., 1] * .7152 + rgb[..., 2] * .0722
        rgb *= saturation
        rgb += grey[..., None] * (1. - saturation)
    rgb -= .5
    rgb *= contrast
    rgb += .5
    np.clip(rgb, 0., 1., out=rgb)
    rgb *= brightness
    return np.clip(rgb, 0., 1., out=rgb)


class _Buffer(io.BytesIO):
    def __init__(self, limit):
        super().__init__()
        self.limit = limit

    def write(self, buf):
        _check(self.tell() + len(buf) <= self.limit, '烘焙贴图总量超过 96 MiB，请减少图层或缩小贴图')
        return super().write(buf)


class _Textures:
    def __init__(self, z, name):
        self.z = z
        self.base = _path(name).parent
        self.entries = {}
        self.extras = {}
        self.budget = 96 * _MIB
        self.pixels = 96 * _MIB
        self.read_budget = 256 * _MIB
        _check(len(z.infolist()) <= 5000, '工程文件数量过多')
        for info in z.infolist():
            p = _path(info.filename)
            k = _key(p)
            _check(k not in self.entries and not info.flag_bits & 1
                   and (info.external_attr >> 16) & 0o170000 != 0o120000, '工程包含重名、加密或链接条目')
            self.entries[k] = info
        # Never shadow existing input, even on case-insensitive filesystems.
        occupied = set()
        for k in self.entries:
            occupied.add(k)
            occupied.update(str(parent) for parent in PurePosixPath(k).parents)
        i = 0
        while _key(self.base / ('paint279_%d' % i)) in occupied:
            i += 1
        self.folder = 'paint279_%d' % i

    def clone(self, slot, path, diffuse, shade):
        entry = self.entries.get(_key(self.base / _path(path)))
        _check(entry is not None and not entry.is_dir(), '未找到材质贴图：' + path)
        _check(0 < entry.file_size <= min(48 * _MIB, self.read_budget), '源贴图过大或烘焙读取总量超过限制')
        self.read_budget -= entry.file_size
        _check(len(self.extras) + len(self.entries) < 5000, '新增贴图后工程条目过多')
        with self.z.open(entry) as stream, Image.open(stream, formats=_FORMATS) as src:
            size = src.width * src.height
            _check(0 < size <= min(16 * _MIB, self.pixels) and max(src.size) <= 8192,
                   '贴图过大：单图上限 1678 万像素，合计上限约 1 亿像素')
            self.pixels -= size
            image = src.convert('RGBA')
        with image, _Buffer(self.budget) as out:
            # Process in bands so an entire 4K image never becomes a float tensor.
            step = max(1, 131072 // image.width)
            for y in range(0, image.height, step):
                with image.crop((0, y, image.width, min(image.height, y + step))) as band:
                    pixels = np.array(band, dtype=np.uint8, copy=True)
                rgb = pixels[..., :3].astype(np.float32)
                rgb *= diffuse / 255.
                pixels[..., :3] = np.rint(_tone(rgb, shade) * 255.)
                with Image.fromarray(pixels) as painted:
                    image.paste(painted, (0, y))
            image.save(out, format='PNG', compress_level=3)
            data = out.getvalue()
        self.budget -= len(data)
        relative = self.folder + '/m%04d.png' % slot
        self.extras[str(self.base / relative)] = data
        return relative


def bake(z, name, raw, materials):
    """Return (PMX bytes, {archive-relative PNG name: bytes}); never mutate inputs."""
    if not materials:
        return raw, {}
    _check(isinstance(materials, dict) and len(materials) <= 4096, '材质编辑表无效')
    codec, width, count_at, end, paths, rows = _tables(raw)
    changes = {}
    new_paths = []
    textures = None
    for key, layer in materials.items():
        _check(isinstance(key, str) and re.fullmatch(r'0|[1-9][0-9]{0,3}', key)
               and int(key) < len(rows) and isinstance(layer, dict), '材质索引与当前模型不一致')
        slot = int(key)
        source = layer.get('source', -1)
        _check(type(source) is int and -1 <= source < len(rows), '改绑材质不存在')
        if source == -1:
            source = slot
        shade, opacity = _options(layer)
        recolor = shade != (b'\xff\xff\xff', 1., 1., 1.)
        if not recolor and opacity == 1. and source == slot:
            continue  # Defaults and preview-only edits are byte-exact no-ops.
        _, original, _, tex, _, _ = rows[source]  # Always bind to the *original* source.
        _check(all(math.isfinite(v) for v in original), '材质漫反射数值无效')
        _check(-1 <= tex < len(paths), '材质贴图索引越界')
        rgb = original[:3]
        alpha = min(1., max(0., original[3])) * opacity
        if recolor and alpha > 0:
            diffuse = np.clip(np.asarray(rgb, dtype=np.float32), 0., 1.)
            if tex == -1:
                rgb = _tone(diffuse, shade)
            else:
                if textures is None:
                    textures = _Textures(z, name)
                relative = textures.clone(slot, paths[tex], diffuse, shade)
                tex = len(paths) + len(new_paths)
                new_paths.append(relative.encode(codec))
                rgb = (1., 1., 1.)  # tex_build multiplies PMX diffuse into the base map.
        # Keep image alpha intact: diffuse alpha is multiplied once, and zero culls faces.
        changes[slot] = ((*rgb, alpha), tex)
    if not changes:
        return raw, {}
    total = len(paths) + len(new_paths)
    _check(total <= 8192, '新增贴图后超出引擎纹理表上限')
    # Only material records contain texture indices. Promote all three index fields
    # when crossing the signed-byte limit; shared Toon is always one unsigned byte.
    new_width = 2 if width == 1 and total > 128 else width
    view = memoryview(raw)
    out = io.BytesIO()
    out.write(view[:12])  # global[3] at absolute offset 12
    out.write(bytes([new_width]))
    out.write(view[13:count_at])
    out.write(struct.pack('<i', total))
    out.write(view[count_at + 4:end])
    for text in new_paths:
        out.write(struct.pack('<i', len(text)))
        out.write(text)
    cursor = end
    for i, (rgba_at, rgba, tex_at, main, sphere, toon) in enumerate(rows):
        if i in changes:
            rgba, main = changes[i]
            out.write(view[cursor:rgba_at])
            out.write(struct.pack('<4f', *rgba))
            cursor = rgba_at + 16
        if i in changes or width != new_width:
            out.write(view[cursor:tex_at])
            out.write(struct.pack(_INDEX[new_width], main))
            cursor = tex_at + width
            if width != new_width:
                out.write(struct.pack(_INDEX[new_width], sphere))
                cursor += width
                if toon is not None:
                    out.write(view[cursor:cursor + 2])
                    out.write(struct.pack(_INDEX[new_width], toon))
                    cursor += 2 + width
    out.write(view[cursor:])
    return out.getvalue(), textures.extras if textures else {}
