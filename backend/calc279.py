"""Standalone pl279 bind products; no decimation, physical chain or PAK stage."""
import json
import os
import tempfile
import zipfile
from pathlib import Path


def calculate(pmx_path, template, out_zip, kind):
    if kind not in ('weights', 'lua'):
        raise ValueError('仅支持 weights 或 lua')
    src = Path(pmx_path).absolute()
    dst = Path(out_zip).absolute()
    if src.suffix.lower() != '.pmx' or not src.is_file() or src.is_symlink():
        raise ValueError('请提供已编辑的 PMX 文件')
    if dst.resolve() == src.resolve() or dst.is_symlink():
        raise ValueError('输出不能覆盖源模型或写入链接')
    import run_pipeline as pipe
    import geometry, bone_export
    import numpy as np
    from mesh_v4 import V4Mesh

    base = pipe.template_path(template)
    mesh = V4Mesh((base / Path(pipe.MESH).name).read_bytes())
    geometry.validate(mesh)
    dst.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dst.parent, prefix='.calc279-') as tmp:
        work = Path(tmp)
        pmx, data = pipe.select(src, work, None, mesh.skin_bone_names, None, dense=False)
        pipe.must(data['faces'], '没有可见三角面')
        digest = pipe.sha_file(pmx)
        report = {}
        pos, normal, joints, weights, rig = pipe.adapt(data, mesh, pipe.load_config(), work, None, report)
        count = len(data['weights'])
        pipe.must(joints.shape == weights.shape == (count, 8) and joints.dtype == weights.dtype == np.uint8
                  and joints.max() < mesh.skin_count and (weights.sum(1) == 255).all()
                  and ((weights > 0).sum(1) <= 6).all(), 'pl279 权重索引、通道数或权重和异常')
        mapping = json.loads((work / 'bone_map.json').read_bytes())
        mapped = sum(bool(row['target']) for row in mapping['bones'])
        summary = f"映射 {mapped}/{len(mapping['bones'])} 骨 · {count:,} 顶点 · {rig['used_palette']} 根带权骨"
        info = dict(kind=kind, slot='f/pl279', platform=pipe.verify.PLATFORM, runtime='UNVERIFIED',
                    source_sha256=digest, vertices=count, mapped=mapped, rig=rig,
                    stage='template_binding_before_physics_and_repair')
        files = ['bone_map.json', 'binding.json']
        if kind == 'weights':
            # Row i is original PMX vertex i. Each joint byte indexes the skin palette.
            np.savez(work / 'weights.npz', joints=joints, weights=weights,
                     skin_to_full=np.asarray(mesh.skin_to_full, dtype='<u2'),
                     bone_names=np.asarray(mesh.bone_names, dtype='U'))
            info.update(palette=list(mesh.skin_bone_names), vertex_order='source_pmx_zero_based',
                        weight_denominator=255, joint_index='palette_zero_based')
            files.append('weights.npz')
            summary += ' · 权重和全部为 255'
        else:
            # geometry.make preserves the template bind matrices. Do not pass off
            # the template's own vertex mass audit as a finished character mesh.
            spec = bone_export.export(work, mesh, pmx.stem, digest)
            checked = bone_export.verify(work, mesh, dict(bones=spec, source_sha256=digest))
            info.update(lua_folder=spec['folder'], reference_mesh_sha256=checked['mesh_sha256'],
                        offsets_sha256=spec['offsets_sha256'], offset_basis=checked['method'])
            files.extend('bones/' + spec['folder'] + '/' + part for part in bone_export.PARTS)
            summary += f" · LuaBoneSystem {checked['files']} 件，每件 {checked['keys_per_part']} 骨（模板绑定偏移）"
        pipe.dump(work / 'binding.json', info)
        target = work / 'product.zip'
        with zipfile.ZipFile(target, 'x', zipfile.ZIP_DEFLATED) as z:
            for rel in files:
                z.write(work / rel, rel)
        with zipfile.ZipFile(target) as z:
            pipe.must(z.namelist() == files and z.testzip() is None, '导出文件回读失败')
        os.replace(target, dst)
        return summary
"""End of standalone adapter."""
