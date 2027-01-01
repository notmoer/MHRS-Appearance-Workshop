"""In-memory previews of MHRS TEX.28 (2D BC7, linear STM or tiled NSW)."""

import io
import struct

import numpy as np
from PIL import Image


_HEADER = struct.Struct('<4sIHHHBBII8xI4x')
_MIP = struct.Struct('<QII')
_MAX_BYTES = 96 << 20
_MAX_SIDE = 8192
_MAX_PIXELS = 4096 * 4096  # decoded mip, not the source texture
_MAX_PREVIEW = 2048


def _gob_shape(rows, cols, exponent):
    # Tegra reduces block height for the smaller mip levels.
    bh = 1 << min(exponent, ((rows - 1) // 8).bit_length())
    return (rows + 8 * bh - 1) // (8 * bh), (cols + 3) // 4, bh


def _blocks(raw, record, tiled, exponent):
    w, h, offset, stored, size = record
    rows, cols = (h + 3) // 4, (w + 3) // 4
    data = raw[offset:offset + stored]
    if tiled:
        # NSW strips trailing zero bytes, including bytes in the last block.
        # Invert engine_data/switch/scripts/tex_io.py::_gobs before cropping.
        gy, gx, bh = _gob_shape(rows, cols, exponent)
        grid = np.frombuffer(data.ljust(size, b'\0'), dtype=np.uint8)
        grid = grid.reshape(gy, gx, bh, 2, 4, 2, 2, 16)
        grid = grid.transpose(0, 2, 4, 6, 1, 3, 5, 7).reshape(gy * bh * 8, gx * 4, 16)
        data = grid[:rows, :cols].tobytes()
    # A BC7 mode marker is a set bit within the first byte of each block.
    if not np.frombuffer(data, dtype=np.uint8)[::16].all():
        raise ValueError('invalid BC7 block or incomplete TEX mip')
    return data


def decode(raw: bytes, limit=1024) -> bytes:
    """Return an RGBA PNG; decode only the closest mip at least as large as requested."""
    if type(limit) is not int or not 1 <= limit <= _MAX_PREVIEW:
        raise ValueError(f'TEX preview limit must be 1..{_MAX_PREVIEW}')
    if not _HEADER.size <= len(raw) <= _MAX_BYTES:
        raise ValueError('truncated or oversized TEX')
    magic, version, width, height, depth, count, table, fmt, layout, exponent = _HEADER.unpack_from(raw)
    if magic != b'TEX\0' or version != 28 or depth != 1 or count != 1:
        raise ValueError('expected a single 2D TEX.28 image')
    if fmt not in (98, 99):
        raise ValueError(f'unsupported TEX format {fmt}; expected BC7')
    side = max(width, height)
    if not min(width, height) or side > _MAX_SIDE:
        raise ValueError('invalid or oversized TEX dimensions')
    levels, remainder = divmod(table, _MIP.size)
    end = _HEADER.size + table
    if remainder or not 1 <= levels <= side.bit_length() or end > len(raw):
        raise ValueError('invalid TEX mip table')

    # Linear mods can retain an NSW header. Check the entire pitch/size chain
    # rather than inferring the layout from the filename or platform alone.
    records = []
    linear = True
    for i in range(levels):
        off, field, size = _MIP.unpack_from(raw, _HEADER.size + i * _MIP.size)
        w, h = max(1, width >> i), max(1, height >> i)
        pitch = ((w + 3) // 4) * 16
        linear &= field == pitch and size == pitch * ((h + 3) // 4)
        records.append((w, h, off, field, size))
    if not linear and (layout != 1 or exponent > 4):
        raise ValueError('unsupported TEX layout or invalid linear pitch')

    selected = None
    for i, (w, h, off, field, size) in enumerate(records):
        stored = size if linear else field
        if not linear:
            gy, gx, bh = _gob_shape((h + 3) // 4, (w + 3) // 4, exponent)
            if size != gy * gx * bh * 512:
                raise ValueError(f'invalid TEX GOB size at mip {i}')
        if off < end or not 0 < stored <= size or off + stored > len(raw):
            raise ValueError(f'invalid TEX data range at mip {i}')
        end = off + stored
        if i == 0 or max(w, h) >= limit:
            selected = w, h, off, stored, size

    w, h = selected[:2]
    if w * h > _MAX_PIXELS:
        raise ValueError('TEX lacks a sufficiently small preview mip')
    blocks = _blocks(raw, selected, not linear, exponent)
    # Use the same BC7 decoder as Pillow's DDS plugin, including non-mode-6 mods.
    image = Image.frombytes('RGBA', (w, h), blocks, 'bcn', (7, 'BC7'))
    del blocks
    if max(w, h) > limit:
        target = tuple(max(1, round(n * limit / side)) for n in (width, height))
        if fmt == 98:
            # Packed material maps store independent data in the alpha channel.
            bands = [image.getchannel(c).resize(target, Image.Resampling.BOX) for c in 'RGBA']
            image = Image.merge('RGBA', bands)
        else:
            image = image.resize(target, Image.Resampling.BOX)
    out = io.BytesIO()
    image.save(out, 'PNG', compress_level=3)
    return out.getvalue()
