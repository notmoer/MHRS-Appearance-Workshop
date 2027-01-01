"""Run with python3 -B tests/test_zipnames.py; no JDK, Pillow or NumPy needed."""
import os
from pathlib import Path
from struct import pack
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo
from zlib import crc32

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent / 'backend'
sys.path[:0] = [str(HERE), str(BACKEND)]
from test_pack import png, triangle
import edit279
from zipnames import normalize_archive


def unflagged(path, entries, compression=ZIP_DEFLATED):
    """Replace equal-length ASCII placeholders in both headers, leaving bit 11 clear."""
    names = []
    with ZipFile(path, 'x') as archive:
        for i, (raw, payload, extra) in enumerate(entries):
            marker = f'@{i:03d}@'.encode().ljust(len(raw), b'~')
            info = ZipInfo(marker.decode('ascii'))
            info.extra = extra
            archive.writestr(info, payload, compress_type=compression)
            names.append((marker, raw))
    data = path.read_bytes()
    for marker, raw in names:
        if len(marker) != len(raw) or data.count(marker) != 2:
            raise AssertionError('ambiguous ZIP fixture placeholder')
        data = data.replace(marker, raw)
    path.write_bytes(data)


def unicode_path(raw, name):
    payload = pack('<BI', 1, crc32(raw)) + name.encode('utf-8')
    return pack('<HH', 0x7075, len(payload)) + payload


def models(folder, model, texture):
    files = {}
    for suffix, codec, color in [('A', 'utf-8', (255, 0, 0)), ('B', 'utf-16le', (0, 255, 0))]:
        root = folder + suffix + '/'
        files[root + model] = b''.join(triangle(codec, [texture, texture]))
        files[root + texture] = png(color)
    return files


class ZipNamesTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name)
        self.source = self.work / 'source.zip'
        self.dest = self.work / 'normalized.zip'

    def check_converted(self, expected):
        original = self.source.read_bytes()
        self.assertIs(normalize_archive(self.source, self.dest), True)
        self.assertEqual(self.source.read_bytes(), original)
        with ZipFile(self.dest) as z:
            self.assertCountEqual(z.namelist(), expected.keys())
            for name, payload in expected.items():
                if not name.isascii():
                    self.assertTrue(z.getinfo(name).flag_bits & 0x800, name)
                self.assertEqual(z.read(name), payload, name)

    def test_gbk_multi_model_apply(self):
        texture = '贴图/皮肤.png'
        files = models('模型', '角色.pmx', texture)
        unflagged(self.source, [(n.encode('gbk'), data, b'') for n, data in files.items()])
        self.check_converted(files)
        selected = '模型B/角色.pmx'
        applied = self.work / 'applied.zip'
        edited = files[selected].replace('test'.encode('utf-16le'), 'edit'.encode('utf-16le'))
        self.assertNotEqual(edited, files[selected])

        # Stand in for the optional image stack, not ZIP lookup or apply/writeback.
        def bake(z, name, raw, materials):
            self.assertEqual(name, selected)
            self.assertEqual(raw, files[selected])
            self.assertEqual(z.read(name.rsplit('/', 1)[0] + '/' + texture), png((0, 255, 0)))
            return edited, {}

        with patch.dict(os.environ), patch.dict(sys.modules, paint279=SimpleNamespace(bake=bake)):
            edit279.process(BACKEND, '', self.dest, 'pc', selected, '{"materials":{"0":{}}}',
                            kind='apply', dest=applied)
        with ZipFile(applied) as z:
            self.assertEqual(z.read(selected), edited)
            self.assertEqual(z.read('模型B/' + texture), png((0, 255, 0)))
            self.assertEqual(z.read('模型A/' + texture), png((255, 0, 0)))
            self.assertEqual(z.read('模型A/角色.pmx'), files['模型A/角色.pmx'])

    def test_cp932_with_kana(self):
        files = models('モデル', 'さくら.pmx', 'テクスチャ/からだ.png')
        unflagged(self.source, [(n.encode('cp932'), data, b'') for n, data in files.items()])
        self.check_converted(files)

    def test_utf8_without_flag(self):
        files = models('模型', 'さくら.pmx', '贴图/花🌸.png')
        unflagged(self.source, [(n.encode('utf-8'), data, b'') for n, data in files.items()])
        self.check_converted(files)

    def test_standard_utf8_no_copy(self):
        files = models('模型', 'さくら.pmx', '贴图/花🌸.png')
        files['readme.txt'] = b'ascii'
        with ZipFile(self.source, 'x', ZIP_DEFLATED) as z:
            for name, data in files.items():
                z.writestr(name, data)
        original = self.source.read_bytes()
        self.assertIs(normalize_archive(self.source, self.dest), False)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.source.read_bytes(), original)

    def test_unicode_path_overrides_legacy_name(self):
        raw = '旧名称.pmx'.encode('gbk')
        name = '桜のモデル.pmx'
        data = b''.join(triangle('utf-8', ['a.png', 'a.png']))
        unflagged(self.source, [(raw, data, unicode_path(raw, name)),
                                (b'a.png', png((1, 2, 3)), b'')])
        self.check_converted({name: data, 'a.png': png((1, 2, 3))})

    def test_duplicate_legacy_names(self):
        raw = '模型/贴图.png'.encode('gbk')
        unflagged(self.source, [(raw, b'first', b''), (raw, b'second', b'')])
        with self.assertRaises((ValueError, BadZipFile, RuntimeError)):
            normalize_archive(self.source, self.dest)

    def test_unsafe_paths(self):
        for i, name in enumerate(('../模型.pmx', '/模型.pmx', 'C:/模型.pmx', r'目录\..\模型.pmx')):
            with self.subTest(name=name):
                source = self.work / f'unsafe{i}.zip'
                unflagged(source, [(name.encode('gbk'), b'model', b'')])
                with self.assertRaises((ValueError, BadZipFile, RuntimeError)):
                    normalize_archive(source, self.work / f'out{i}.zip')

    def test_corrupt_payload_crc(self):
        raw = '模型/贴图.png'.encode('gbk')
        payload = png((1, 2, 3))
        unflagged(self.source, [(raw, payload, b'')], ZIP_STORED)
        blob = self.source.read_bytes()
        self.assertEqual(blob.count(payload), 1)
        self.source.write_bytes(blob.replace(payload, payload[:-1] + bytes([payload[-1] ^ 1])))
        with self.assertRaises((ValueError, BadZipFile, RuntimeError)):
            normalize_archive(self.source, self.dest)


if __name__ == '__main__':
    unittest.main(verbosity=2)
