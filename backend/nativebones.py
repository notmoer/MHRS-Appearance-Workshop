"""Read-only native LOD0 weight calculation. Import rig inside the platform session."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

import numpy as np
import meshio279
from meshio279 import check


_GUIDE = '''原生骨架 · 离线计算数据，不是 MOD，不回写 MESH，也不是 LuaBoneSystem 配置。
report.json 列出每项结果和失败原因。各成功目录含 bone_map.json（原骨号恒等映射）和 weights.npz。
读取：numpy.load(path, allow_pickle=False)。编号从 0 开始；parents 是完整骨表的父骨号，-1 为根。
local_bind / world_bind / inverse_bind 保留 MESH 行向量矩阵，平移在末行，单位米；未使用预览缩放或翻转。
source_skin8 为全顶点原始字节，前八列是调色板号，后八列是权重。lod0_ids 将计算行映射回原顶点。
original_joints / original_weights 是 LOD0 原始八槽，joints / weights 是重算八槽。只在权重大于零处查询
bone_names[skin_to_full[调色板号]]。重算每行权重和 255，最多 6 个非零影响，分数权重除以 255。
直接使用原骨架、原绑定点和原八槽作为输入，调用 PMX 制作的 rig 权重合并、区域检查、接缝平滑和量化。
不经过四影响预览，不做外来 PMX 别名匹配、人体拟合、pl279 表面转移或物理链生成。未识别的骨保留原编号，
不猜测其解剖区域；平滑尺度需要原骨表中唯一的 Head_00 和 L_Leg_02。极小网格仅标为疑似占位，不自动排除。
'''


def _json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2).encode('utf-8')


def _weights(rig, original, names, active, pivots, xyz, report):
    # Keep the PMX reduction and normalization order, but use native palette
    # slots instead of a name resolver. Only allocate Python tuples per batch.
    targets = [None] * len(names)
    keys = []
    for slot in active:
        label = names[slot]
        # _region classifies every L_/R_ prefix as a limb, including clothes.
        # Opaque native IDs keep unknown bones neutral and distinct.
        key = label if re.fullmatch(r'[LR]_(?:Arm|Leg)_0[0-3]|[LR]_Finger_\d+|Head_00|Neck_00', label) else 'slot:%d' % slot
        targets[slot] = key
        keys.append(key)
        pivots[key] = pivots[slot]
    check(len(set(keys)) == len(keys), '带权骨中有同名人体骨，无法确认区域')
    dense = np.empty((len(original), len(keys)), np.float32)
    repaired = merged = 0
    for start in range(0, len(original), 8192):
        part = slice(start, start + 8192)
        rows = ([(j, w / 255.) for j, w in zip(row[:8], row[8:]) if w]
                for row in original[part].tolist())
        reduced, counts = rig.reduce_skeleton(rows, targets, keys)
        stats = {}
        dense[part], conflict = rig._weights(reduced, keys, keys, pivots, xyz[part], stats)
        repaired += stats['cross_region_vertices_repaired']
        merged += counts['merged_influences']
    report.update(cross_region_vertices_repaired=repaired, merged_influences=merged)
    return dense, keys, conflict


def _model(data, record, report):
    import rig, seams
    mesh = meshio279.Mesh(data)
    ids, palette = mesh.ids, mesh.palette
    check(len(ids) == record['vertices'] and len(mesh.tri) // 3 == record.get('triangles', len(mesh.tri) // 3),
          '原始网格与预览索引不符，请重新导入')
    check(mesh.skin is not None and palette is not None, '缺少原生骨架、调色板或八槽蒙皮，不能猜测权重')
    check(len(np.unique(palette)) == len(palette) <= 256, '原生调色板过大或存在重复骨号')
    check(record.get('palette', palette.tolist()) == palette.tolist() and record.get('bones', len(mesh.rig)) == len(mesh.rig),
          '原始骨架与预览清单不符，请重新导入')
    tables = meshio279._rig_tables(mesh, data)
    meshio279._validate_rig(tables)
    links, local, world, inverse = tables
    names = [bone[0] for bone in mesh.rig]
    xyz = mesh.pos[ids].astype(float)
    check(np.isfinite(xyz).all() and np.abs(xyz).max() < 1e6, '原生顶点坐标异常')
    normal = None if mesh.norm is None else mesh.norm[ids].astype(float) / 127.
    faces = mesh.tri.reshape(-1, 3)
    materials = seams.material_ids(dict(faces=faces, materials=[dict(face_vertex_count=p[2]) for p in mesh.parts]))
    original = mesh.skin[ids]
    oj, ow = original[:, :8], original[:, 8:]
    check((ow.sum(1) == 255).all(), 'LOD0 原始八槽存在权重和不为 255 的顶点')
    active = np.unique(oj[ow > 0])
    check(active.max() < len(palette), 'LOD0 原始正权重骨号超出调色板')
    check(len(ids) * len(active) <= 16_000_000 and len(ids) <= 300000 and len(faces) <= 600000,
          '单项网格超出手机平滑计算内存预算')
    positions = world[:, 3, :3].astype(float)
    pivots = {int(slot): positions[palette[slot]] for slot in active}
    for key in ('Head_00', 'L_Leg_02'):
        check(names.count(key) == 1, '缺少或无法唯一确定原生平滑尺度骨：' + key)
        pivots[key] = positions[names.index(key)]
    height = float(pivots['Head_00'][1] - pivots['L_Leg_02'][1])
    check(height > 0, '原生头部与左脚踝的 Y 轴高度差无效，不能确定平滑尺度')
    report.update(height_m=height, bones=len(names), palette_size=len(palette), source_vertices=len(mesh.skin),
                  original_max_influences=int((ow > 0).sum(1).max()), original_used_palette=len(active))
    dense, keys, conflict = _weights(rig, original, [names[i] for i in palette], active, pivots, xyz, report)
    smooth = rig._smooth(dense, xyz, faces, keys, pivots, conflict, report, materials, normal)
    # rig._region counts opaque keys as 'trunk'; do not export that as anatomy.
    report.pop('regions', None)
    del dense
    check(np.isfinite(smooth).all() and (smooth >= 0).all() and np.allclose(smooth.sum(1), 1, atol=1e-5),
          '平滑后的权重无效')
    joints, weights = np.empty_like(oj), np.empty_like(ow)
    for start in range(0, len(ids), 8192):
        part = slice(start, start + 8192)
        _, joints[part], weights[part] = rig._pack(smooth[part], active)
    del smooth
    maximum = int((weights > 0).sum(1).max())
    check(joints.max() < len(palette) and (weights.sum(1) == 255).all() and maximum <= 6,
          '八槽量化校验失败：骨号、权重和或非零影响数异常')
    report.update(max_influences=maximum, weight_sum=255, used_palette=len(np.unique(joints[weights > 0])),
                  changed_rows=int(np.count_nonzero(((oj != joints) | (ow != weights)).any(1))))
    slots = {int(full): slot for slot, full in enumerate(palette)}
    mapping = dict(mode='native_identity', mesh_sha256=hashlib.sha256(data).hexdigest(),
                   skin_to_full=palette.tolist(), matrix_convention='MESH row vectors, metres',
                   bones=[dict(index=i, name=name, parent=int(links[i, 1]), target=i, palette=slots.get(i),
                               local_m=local[i, 3, :3].tolist(), world_m=world[i, 3, :3].tolist())
                          for i, name in enumerate(names)])
    buf = io.BytesIO()
    np.savez(buf, source_skin8=mesh.skin, lod0_ids=ids, original_joints=oj, original_weights=ow,
             joints=joints, weights=weights, skin_to_full=palette, bone_names=np.asarray(names, dtype='U'),
             parents=links[:, 1], local_bind=local, world_bind=world, inverse_bind=inverse)
    return _json(mapping), buf.getvalue()


def calculate(native_source, manifest, selection, dest, all_models):
    """Calculate the selected MESH or all manifest entries, never the preview PMX."""
    dest = Path(dest)
    meshio279.target(dest, native_source)
    models = manifest.get('models')
    check(isinstance(models, list) and 1 <= len(models) <= 48 and manifest.get('lod', 0) == 0,
          '无效的 LOD0 原生模型清单')
    for i, model in enumerate(models, 1):
        check(model.get('path') == 'mesh_%03d.pmx' % i, '预览清单顺序异常，请重新导入原始模型')
    wanted = [i for i, model in enumerate(models) if all_models or model['path'] == selection]
    check(wanted, '清单中找不到当前模型，请重新选择')
    results = []
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix='.nativebones-') as tmp:
        target = Path(tmp) / 'result.zip'
        with zipfile.ZipFile(target, 'x', zipfile.ZIP_DEFLATED, compresslevel=2) as out:
            for i, (source, data) in enumerate(meshio279.entries(native_source)):
                check(i < len(models), '原始网格数量与预览清单不符')
                if i not in wanted:
                    continue
                model = models[i]
                folder = Path(model['path']).stem
                info = dict(path=model['path'], source=source, vertices=model['vertices'],
                            possible_placeholder=model['vertices'] <= 5, ok=False)
                results.append(info)
                try:
                    check(model['source'] == source, '原始条目与预览清单不符，请重新导入')
                    if 'mesh_sha256' in model:
                        check(hashlib.sha256(data).hexdigest()==model['mesh_sha256'],'原始模型校验不一致，请重新导入')
                    info['materials']=model.get('materials',[])
                    mapping, arrays = _model(data, model, info)
                except (ValueError, IndexError, KeyError, ArithmeticError, MemoryError) as exc:
                    info['error'] = str(exc) or '手机内存不足，无法完成平滑计算'
                    if not all_models:
                        raise ValueError('%s 原生骨骼计算失败：%s' % (folder, info['error'])) from exc
                else:
                    out.writestr(folder + '/bone_map.json', mapping)
                    out.writestr(folder + '/weights.npz', arrays)
                    info.update(ok=True, folder=folder)
                    del mapping, arrays
                del data
                if not all_models:
                    break
            check(len(results) == len(wanted), '原始文件缺少预览清单中的模型，请重新导入')
            passed = sum(item['ok'] for item in results)
            vertices = sum(item['vertices'] for item in results if item['ok'])
            report = dict(mode='native_identity', lod=0, writeback=False, runtime='UNVERIFIED',
                          algorithm=['rig.reduce_skeleton', 'rig._weights', 'rig._smooth', 'rig._pack'],
                          succeeded=passed, failed=len(results) - passed, models=results)
            out.writestr('report.json', _json(report))
            out.writestr('使用说明.txt', _GUIDE.encode('utf-8'))
        with zipfile.ZipFile(target) as saved:
            check(len(saved.namelist()) == 2 * passed + 2 and saved.testzip() is None, '骨骼数据 ZIP 回读失败')
        os.replace(target, dest)
    summary = f'原生骨骼计算 {passed}/{len(results)} 项成功 · LOD0 {vertices:,} 顶点 · 未回写'
    if passed < len(results):
        summary += '；失败原因见 report.json'
    return summary
