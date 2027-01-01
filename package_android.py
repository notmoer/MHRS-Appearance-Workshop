"""Assemble offline runtime with the source tree, never a previously signed APK."""
import hashlib
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED

out = Path(sys.argv[1])
so = (out / 'libspatial.so').read_bytes()
if so[:4] != b'\x7fELF' or so[18:20] != b'\xb7\x00':
    raise SystemExit('CC must target AArch64')

def bundle(folder, paths):
    buf = io.BytesIO()
    with ZipFile(buf, 'w', ZIP_DEFLATED) as archive:
        for f in sorted(paths):
            if not f.is_file() or '__pycache__' in f.parts or f.suffix == '.pyc':
                continue
            name = f.relative_to(folder).as_posix()
            raw = f.read_bytes()
            if f.suffix == '.py':
                compile(raw, name, 'exec')
            archive.writestr(name, raw)
    return buf.getvalue()

backend = Path('backend')
engine = backend / 'engine_data'
app = bundle(backend, backend.glob('*.py'))
metadata = 'assets/chaquopy/build.json'
with ZipFile('deps/python-arm64.zip') as rt, ZipFile(out/'base.apk', 'a', ZIP_DEFLATED) as apk:
    info = json.loads(rt.read(metadata))
    info['assets']['app.imy'] = hashlib.sha1(app).hexdigest()
    for name in rt.namelist():
        if name != metadata:
            apk.writestr(name, rt.read(name))
    apk.writestr(metadata, json.dumps(info).encode())
    apk.writestr('assets/chaquopy/app.imy', app)
    apk.writestr('assets/engine.zip', bundle(engine, engine.rglob('*')))
    apk.writestr('lib/arm64-v8a/libspatial.so', so)
    apk.write(out/'classes.dex', 'classes.dex')
