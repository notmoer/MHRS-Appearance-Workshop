"""Make the private import copy unambiguous before either consumer selects a PMX."""
import stat
import struct
import unicodedata
import zipfile
import zlib
from pathlib import Path

MIB = 1 << 20
UTF8 = 0x800


def _unicode_name(extra, raw):
    # Info-ZIP Unicode Path (0x7075) is authoritative only for matching bytes.
    answer = None
    pos = 0
    while pos + 4 <= len(extra):
        tag, size = struct.unpack_from('<HH', extra, pos)
        pos += 4
        field = extra[pos:pos + size]
        pos += size
        if tag != 0x7075 or len(field) < 6 or field[0] != 1:
            continue
        if int.from_bytes(field[1:5], 'little') != zlib.crc32(raw):
            continue
        text = field[5:].decode('utf-8')
        if answer is not None and text != answer:
            raise ValueError('ZIP 中存在冲突的 Unicode 路径，请以 UTF-8 重新打包')
        answer = text
    return answer


def _path(name, directory):
    path = name.replace('\\', '/')
    parts = path.split('/')
    if (not name or '\ufffd' in name or any(ord(c) < 32 for c in name)
            or len(name) >= 1024 or ':' in name or path.startswith('/')
            or '..' in parts or directory != path.endswith('/')):
        raise ValueError('ZIP 路径不安全或名称已损坏，请检查后用 UTF-8 重新打包')
    clean = '/'.join(s for s in parts if s and s != '.')
    if not clean:
        raise ValueError('ZIP 存在空路径')
    return clean + ('/' if directory else '')


def _legacy_codec(names):
    # One legacy encoding for the entire archive keeps repeated directories
    # consistent. Prefer GB18030 on ties. Kana are strong evidence for CP932.
    choices = []
    for codec in ('gb18030', 'cp932', 'cp437'):
        score = 0
        try:
            for raw in names:
                text = raw.decode(codec)
                if text.encode(codec) != raw:
                    raise ValueError('not round-trippable')
                for c in text:
                    if '\u3041' <= c <= '\u30ff':
                        score += 6
                    elif '\u4e00' <= c <= '\u9fff':
                        score += 2
                    elif '\uff61' <= c <= '\uff9f' or unicodedata.category(c) in ('Co','Cn'):
                        score -= 2
        except ValueError:
            continue
        choices.append((codec, score))
    if not choices:
        raise ValueError('无法识别 ZIP 文件名，请用 UTF-8 重新打包')
    return max(choices, key=lambda pair: pair[1])[0]


def _plan(items):
    if len(items) > 5000:
        raise ValueError('ZIP 条目超过制作上限 5000 项')
    size = 0
    pending = []
    legacy = []
    for info in items:
        size += info.file_size
        if size > 1024*MIB or info.file_size > 512*MIB:
            raise ValueError('解压后单文件上限 512 MB，总计 1 GB')
        if info.file_size > 200 * info.compress_size:
            raise ValueError('ZIP 压缩比过高，请改用普通压缩')
        if info.flag_bits & 1 or stat.S_ISLNK(info.external_attr >> 16):
            raise ValueError('不支持加密条目或符号链接')
        if info.is_dir() and info.file_size:
            raise ValueError('ZIP 目录中含有异常数据')
        text = info.orig_filename
        if '\x00' in text:
            raise ValueError('ZIP 文件名含空字符')
        if not info.flag_bits & UTF8:
            raw = text.encode('cp437')
            alt = _unicode_name(info.extra, raw)
            if alt is not None:
                _path(text, info.is_dir())
                text = alt
            else:
                try:
                    text = raw.decode('utf-8')
                except UnicodeDecodeError:
                    legacy.append(raw)
                    text = raw
        pending.append(text)
    codec = _legacy_codec(legacy) if legacy else None
    seen = set()
    result = []
    rewrite = False
    for info, text in zip(items, pending):
        if isinstance(text, bytes):
            text = text.decode(codec)
        path = _path(text, info.is_dir())
        key = unicodedata.normalize('NFC', path.rstrip('/')).casefold()
        if key in seen:
            raise ValueError('ZIP 内存在重名路径，请整理后重新导入')
        seen.add(key)
        rewrite |= (path != info.filename or (not info.flag_bits & UTF8 and not path.isascii()))
        result.append((info, path))
    return result, rewrite


def normalize_archive(source, dest):
    """Write a new archive only when needed. Caller promotes it after success."""
    source, dest = Path(source), Path(dest)
    try:
        with zipfile.ZipFile(source) as z:
            plan, rewrite = _plan(z.infolist())
            if not rewrite:
                return False
            with zipfile.ZipFile(dest, 'x', zipfile.ZIP_DEFLATED, compresslevel=2) as out:
                for entry, path in plan:
                    count = 0
                    with z.open(entry) as src, out.open(path, 'w') as target:
                        while True:
                            buf = src.read(128*1024)
                            if not buf:
                                break
                            count += len(buf)
                            if count > entry.file_size:
                                raise ValueError('ZIP 条目实际长度超出声明')
                            target.write(buf)
                    if count != entry.file_size or out.getinfo(path).CRC != entry.CRC:
                        raise ValueError('ZIP 条目校验失败')
            with zipfile.ZipFile(dest) as check:
                if check.namelist() != [name for _, name in plan]:
                    raise ValueError('ZIP 路径转换失败')
                _plan(check.infolist())
            return True
    except UnicodeError as exc:
        raise ValueError('ZIP 文件名编码异常，请以 UTF-8 重新打包') from exc
    except (zipfile.BadZipFile, zlib.error) as exc:
        raise ValueError('ZIP 损坏或条目校验失败，请检查原始压缩包') from exc
