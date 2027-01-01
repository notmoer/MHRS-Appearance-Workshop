"""Conservative pre-decimation correction of stray MMD view-control weights."""
import math
import re

HUMAN = re.compile(r'(?:[LR]_(?:Arm|Leg|Finger)|Waist|Head|Neck|Spine)_\d+')


def _view(b):
    english = ' '.join((b.get('en_name') or '').lower().split())
    return (b.get('name', '').strip() == '操作中心' and english in ('', 'view cnt')
            and b['parent'] == -1 and b['match'] == 'control'
            and b['route'] == 'unmapped' and b['target'] is None and not b['anchor'])


def repair(rows, mapping, valid_names):
    """Copy only changed rows; all rejected rows still face strict rig checks."""
    controls = {b['index'] for b in mapping if _view(b)}
    info = dict(repaired=0, blocked=0, samples=[], rejected=[],
                source_indices=sorted(controls), stage='before_decimation', source_modified=False)
    if not controls:
        return rows, info
    trusted = {b['target'] for b in mapping if b['anchor'] and b['route']=='direct'
               and b['target'] in valid_names and HUMAN.fullmatch(b['target'])}
    allowed = {b['index'] for b in mapping if b['target'] in trusted and
               b['route'] in ('direct','parent') and b['match'] != 'control'}
    output = rows
    for vertex, row in enumerate(rows):
        if not any(i in controls and w > 0 for i, w in row):
            continue
        reason = ''
        if any(not 0 <= i < len(mapping) or not math.isfinite(w) or w < 0 for i,w in row):
            reason = '骨号或权重无效'
        else:
            rest = [(i,float(w)) for i,w in row if i not in controls and w > 0]
            dropped = math.fsum(w for i,w in row if i in controls)
            remaining = math.fsum(w for _,w in rest)
            if len(controls) != 1:
                reason = '控制骨名称不唯一'
            elif not rest or any(i not in allowed for i,_ in rest):
                reason = '其余影响缺少可靠人体锚点'
            elif not math.isclose(remaining+dropped,1.0,abs_tol=1e-5):
                reason = '权重总和异常'
            elif dropped >= remaining:
                reason = '控制骨占比不低于 50%'
        if reason:
            info['blocked'] += 1
            if len(info['rejected']) < 32:
                info['rejected'].append(dict(vertex=vertex,reason=reason))
            continue
        fixed = [(i,w/remaining) for i,w in rest]
        if output is rows:
            output = list(rows)
        output[vertex] = fixed
        info['repaired'] += 1
        if len(info['samples']) < 32:
            info['samples'].append(dict(vertex=vertex,removed=dropped,
                redistributed=[dict(bone=int(i),target=mapping[i]['target'],before=w,after=new)
                               for (i,w),(_,new) in zip(rest,fixed)]))
    return output, info


def prepare(data, ref, cfg, overrides, rig):
    if not any(b['name'].strip() == '操作中心' and b['parent']==-1 for b in data['bones']):
        return None
    import numpy as np
    world = rig.skeleton(ref)[1]
    dst = {ref.bone_names[i]:world[i,:3,3] for i in ref.skin_to_full}
    audit = {}
    try:
        _,anchors,_ = rig._map(data['bones'],dst,overrides,audit)
        if not any(_view(b) for b in audit['bones']):
            return None
        fit = cfg['fit']
        src = {key:np.asarray(data['bones'][i]['pos'],float) for key,i in anchors.items()}
        matrices = rig._fit(src,dst,{},fit.get('mode','balanced'),fit.get('width',1.))
    except ValueError:
        # Preserve the original mapper's diagnostic and strict rejection.
        return None
    rows, info = repair(data['weights'],audit['bones'],set(dst).intersection(matrices))
    if not info['repaired'] and not info['blocked']:
        return None
    data['weights'] = rows
    return info
