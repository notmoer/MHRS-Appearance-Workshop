"""Run with python3 tests/test_pack.py; needs only stdlib and a local JDK."""
import json
from pathlib import Path
from struct import pack
from subprocess import run
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile
import zlib

HERE = Path(__file__).resolve().parent


def png(rgb):
    def chunk(name, data):
        return pack('>I', len(data)) + name + data + pack('>I', zlib.crc32(name + data))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', pack('>2I5B', 1, 1, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes([0, *rgb]))) + chunk(b'IEND', b''))


def integer(n):
    return pack('<i', n)


def text(s, codec):
    raw = s.encode(codec)
    return integer(len(raw)) + raw


def triangle(codec, refs):
    """Construct an independent PMX with 1 triangle, 1 material and 1 root bone."""
    def label(s):
        return text(s, codec)
    v21 = codec == 'utf-16le'
    uv = int(v21)
    head = b'PMX ' + pack('<f9B', 2.1 if v21 else 2.0, 8, int(not v21), uv, 1, 1, 1, 1, 1, 1)
    head += label('三角') + label('triangle') + label('测试🌱') + label('test') + integer(3)
    for x, y in [(0, 0), (1, 0), (0, 1)]:
        head += pack('<8f', x, y, 0, 0, 0, 1, x, y) + bytes(16 * uv)
        head += pack('<BBf', 0, 0, 1)  # BDEF1, root, edge scale
    head += integer(3) + bytes([0, 1, 2]) + integer(len(refs))
    table = b''.join(label(s) for s in refs)
    mat = integer(1) + label('材质') + label('material')
    mat += pack('<11fB5f', 1, 1, 1, 1, 0, 0, 0, 1, .4, .4, .4, 1, 0, 0, 0, 1, 1)
    mat += bytes([0, 1, 1, 1, 0]) + label('不可修改') + integer(3)
    bone = integer(1) + label('根') + label('root') + pack('<3fbiH3f', 0, 0, 0, -1, 0, 30, 0, 1, 0)
    rest = bone + integer(0) * (4 + int(v21))
    return head, table, mat, rest


def exercise(work):
    codecs = {'u8': 'utf-8', 'u16': 'utf-16le'}
    images = [png(c) for c in [(255, 0, 0), (0, 255, 0), (0, 0, 255)]]
    refs = [r'.\TEX\色.png', r'old\面.PNG', 'sub/../tex/色.PNG']
    fixtures = {tag: triangle(codec, refs) for tag, codec in codecs.items()}
    with ZipFile(work / 'input.zip', 'x', ZIP_DEFLATED) as z:
        z.writestr('C/missing.pmx', b''.join(triangle('utf-8', ['absent.png', '色.png'])))
        z.writestr('B/u16.PMX', b''.join(fixtures['u16']))
        z.writestr('A/u8.pmx', b''.join(fixtures['u8']))
        z.writestr('A/tex/色.PNG', images[0])
        z.writestr('B/tex/色.PNG', images[1])
        z.writestr('extra/面.png', images[2])
    with ZipFile(work / 'incomplete.zip', 'x', ZIP_DEFLATED) as z:
        head, table, _, _ = triangle('utf-8', ['a.png', 'b.png'])
        z.writestr('a.png', images[0])
        z.writestr('b.png', images[1])
        z.writestr('a-no-material-body.pmx', head + table + integer(1))
        z.writestr('b-no-material-count.pmx', head + table)
    run(['javac', '-J-XX:-UsePerfData', '-J-Djava.io.tmpdir=.', '-encoding', 'UTF-8', '-d', '.',
         HERE.parent / 'src' / 'Pack.java', HERE / 'PackTest.java'], cwd=work, check=True)
    run(['java', '-XX:-UsePerfData', '-Djava.io.tmpdir=.', '-Dfile.encoding=UTF-8', '-cp', '.',
         'studio.zhapi.atelier.PackTest'], cwd=work, check=True)

    # Do not use Pack's offsets for checking whether the binary was preserved.
    t1, t2 = 'textures/t0001.png', 'textures/t0002.png'
    for i, (tag, codec) in enumerate(codecs.items()):
        head, _, mat, rest = fixtures[tag]
        paths = b''.join(text(s, codec) for s in [t1, t2, t1])
        for platform, target in [('NS', 'NSW / BC7-GOB'), ('PC', 'STM / BC7-linear')]:
            root = f'pl279_{platform}/'
            with ZipFile(work / f'{tag}-{platform}.zip') as z:
                expected = [root + s for s in ('model.pmx', t1, t2, 'project.json')]
                assert sorted(z.namelist()) == sorted(expected), z.namelist()
                assert z.testzip() is None
                assert z.read(root + t1) == images[i] and z.read(root + t2) == images[2]
                raw = z.read(root + 'model.pmx')
                assert raw == head + paths + mat + rest, (tag, platform, 'unexpected PMX bytes')
                project = json.loads(z.read(root + 'project.json'))
                assert project['format'] == 'atelier-project-v1' and project['slot'] == 'pl279'
                assert project['target'] == target and project['platform'] == platform
                assert project['model'] == 'model.pmx' and project['textures'] == 2
                assert project['gameReady'] is False
                print(f'PASS {codec} {platform}: prefix {len(head)}, material {len(mat)}, '
                      f'after material {len(rest)} bytes unchanged; paths + PNG + JSON OK')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run without Python optimization so assertions are active')
    with TemporaryDirectory(dir=HERE, prefix='pack-test-') as tmp:
        exercise(Path(tmp))
