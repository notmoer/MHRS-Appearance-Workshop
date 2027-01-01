"""Write PMX 2.x bind/skin edits; bake preview transforms only for conversion."""
import math
import re
import struct as st
import unicodedata


_MOUNTS = {
    'hair': 'Head_00 頭 头 head 头部 J_Bip_C_Head',
    'skirt': 'Waist_00 腰 下半身 hips pelvis waist lowerbody J_Bip_C_Hips',
    'breast': 'Spine_01 上半身2 上半身3 upperbody2 chest spine1 spine2 upperchest 胸 J_Bip_C_Chest J_Bip_C_UpperChest',
}


def _key(name):
    return re.sub(r'[\s_.:+-]', '', unicodedata.normalize('NFKC', name).lower()).removeprefix('mixamorig')


def _numbers(v, n):
    if not isinstance(v, (list, tuple)) or len(v) != n or not all(
            type(x) in (int, float) and abs(x) <= 1e12 for x in v):
        raise ValueError('无效的骨骼矩阵或坐标')
    return tuple(map(float, v))


def _indexed(mapping, limit):
    if not isinstance(mapping, dict):
        raise ValueError('骨骼编辑表格式错误')
    result = {}
    for k, v in mapping.items():
        if not re.fullmatch(r'0|[1-9][0-9]{0,4}', str(k)) or int(k) >= limit or int(k) in result:
            raise ValueError('编辑骨骼编号无效，请重新载入模型')
        result[int(k)] = v
    return result


def _paint_table(mapping, nv):
    # Vertex IDs come from the original PMX, not UV-split render geometry.
    if not isinstance(mapping, dict) or len(mapping) > nv:
        raise ValueError('顶点权重表格式错误')
    result = {}
    for key, row in mapping.items():
        if not re.fullmatch(r'0|[1-9][0-9]{0,6}', str(key)) or int(key) >= nv or int(key) in result:
            raise ValueError('手绘顶点编号超出原始 PMX 范围')
        result[int(key)] = row
    return result


def _paint_row(row, nearest, total):
    if not isinstance(row, (list, tuple)) or not 1 <= len(row) <= 4:
        raise ValueError('每个手绘顶点必须绑定 1 到 4 根骨骼')
    merged = {}
    for pair in row:
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise ValueError('手绘顶点权重格式错误')
        bone, value = pair
        if type(bone) is not int or not 0 <= bone < total:
            raise ValueError('手绘顶点引用了不存在的骨骼')
        if type(value) not in (float, int) or not 0 <= value <= 1.000001:
            raise ValueError('手绘权重必须是 0 到 1 之间的有限值')
        if value:
            live = nearest[bone]
            if live < 0:
                raise ValueError('已删除的手绘骨没有保留的父骨')
            merged[live] = merged.get(live, 0.0) + value
    if not merged:
        raise ValueError('手绘顶点的权重不能全部为零')
    amount = sum(merged.values())
    return tuple(merged), tuple(x/amount for x in merged.values())


def _check(parents):
    # Iterative so long valid chains never hit Python's recursion limit.
    color = bytearray(len(parents))
    for i in range(len(parents)):
        chain = []
        while i != -1:
            if not 0 <= i < len(parents):
                raise ValueError('PMX 父骨索引无效')
            if color[i] == 2:
                break
            if color[i] == 1:
                raise ValueError('骨骼父子关系构成循环，请检查物理挂点')
            chain.append(i)
            color[i] = 1
            i = parents[i]
        for j in chain:
            color[j] = 2


def _point(m, x, y, z):
    # PMX -> preview (flip Z), column-major affine transform, then back.
    return (m[0]*x + m[4]*y - m[8]*z + m[12],
            m[1]*x + m[5]*y - m[9]*z + m[13],
            -m[2]*x - m[6]*y + m[10]*z - m[14])


def _skin(data, start, ids, weights, pose, count):
    x, y, z, u, v, t = st.unpack_from('<6f', data, start)
    dx = dy = dz = du = dv = dt = total = 0.0
    changed = False
    for idx, w in zip(ids, weights):
        if not math.isfinite(w):
            raise ValueError('PMX 权重非有限值')
        if w <= 0 or not 0 <= idx < count:
            continue
        total += w
        m = pose.get(idx)
        if m is None:
            continue
        changed = True
        a, b, c = _point(m, x, y, z)
        dx += (a-x)*w
        dy += (b-y)*w
        dz += (c-z)*w
        du += (m[0]*u + m[4]*v - m[8]*t - u)*w
        dv += (m[1]*u + m[5]*v - m[9]*t - v)*w
        dt += (-m[2]*u - m[6]*v + m[10]*t - t)*w
    if changed:
        u, v, t = u+du/total, v+dv/total, t+dt/total
        length = math.hypot(u, v, t) or 1.0
        st.pack_into('<6f', data, start, x+dx/total, y+dy/total, z+dz/total,
                     u/length, v/length, t/length)


_CORE = set('全ての親 全亲 全親 センター グルーブ 操作中心 中心 root center groove master pelvis hips waist lowerbody 上半身 上半身1 上半身2 上半身3 下半身 腰 腰部 胸 脊椎 脊柱 脖子 首 颈 頸 头 頭 头部 head neck chest spine spine1 spine2 upperchest upperbody upperbody1 upperbody2 upperbody3'.split())
_LIMBS = '肩 腕 上腕 大臂 ひじ 肘 小臂 前腕 手首 手腕 手 足 腿 大腿 ひざ 膝 小腿 足首 脚踝 脚 つま先 足先 脚尖 shoulder clavicle arm upperarm elbow forearm lowerarm wrist hand upleg upperleg thigh leg knee calf shin lowerleg foot ankle toe toes toebase'.split()
for _side in ('左','右','left','right','l','r'):
    for _term in _LIMBS:
        _CORE.update((_side+_term,_term+_side))


def _essential(name):
    key = re.sub(r'^jbip(?=[clr])', '', _key(name))
    return (key in _CORE or key.startswith('c') and key[1:] in _CORE
            or re.fullmatch(r'(?:(?:waist|head|neck|spine)|[lr](?:arm|leg))\d{1,3}', key))


def protected(raw):
    """Return original (stable) IDs; never accept lock data from the editor."""
    return _process(raw, {}, True)


def modify(raw, bones, native=False) -> bytes:
    """Return a new PMX. Native exports never bake poses or game-specific mounts."""
    return _process(raw, bones, False, native)


def _process(raw, bones, inspect, native=False):
    if bones is None:
        return bytes(raw)
    if not isinstance(bones, dict):
        raise ValueError('骨骼设置格式错误')
    added = bones.get('added', [])
    if not isinstance(added, list):
        raise ValueError('新增骨骼格式错误')
    remove = bones.get('deleted', [])
    if not isinstance(remove, list) or not all(type(i) is int for i in remove):
        raise ValueError('删除列表必须为骨骼编号数组')
    deleted = set(remove)
    if not (inspect or added or deleted or bones.get('bind') or bones.get('paint')
            or not native and (bones.get('pose') or bones.get('physics'))):
        return bytes(raw)
    if len(raw) < 17 or raw[:4] != b'PMX ' or raw[8] != 8 or round(st.unpack_from('<f', raw, 4)[0], 4) not in (2.0, 2.1):
        raise ValueError('需要 PMX 2.0 或 2.1')
    enc, extra, vi, ti, mi, bi, oi, ri = raw[9:17]
    if enc > 1 or extra > 4 or any(k not in (1, 2, 4) for k in (vi, ti, mi, bi, oi, ri)):
        raise ValueError('PMX 索引宽度异常')
    codec = 'utf-8' if enc else 'utf-16-le'
    fmt = {1: 'b', 2: 'h', 4: 'i'}[bi]
    index = st.Struct('<'+fmt)
    p = 17

    def take(n):
        nonlocal p
        if n < 0 or p+n > len(raw):
            raise ValueError('PMX 数据不足')
        p += n
        return p-n

    def count(maximum):
        n = st.unpack_from('<i', raw, take(4))[0]
        if not 0 <= n <= maximum:
            raise ValueError('PMX 条目数或字符串长度异常')
        return n

    def text(decode=False):
        start = take(count(4*1024**2))
        if decode:
            return raw[start:p].decode(codec, errors='replace')

    def string(value):
        buf = value.encode(codec)
        return st.pack('<i', len(buf)) + buf

    for _ in range(4):
        text()
    nv = count(2000000)
    first = p
    base = 32+16*extra
    sizes = (bi, 2*bi+4, 4*bi+16, 2*bi+40, 4*bi+16)
    for _ in range(nv):
        take(base)
        kind = raw[take(1)]
        if kind > 4:
            raise ValueError('未知 PMX 权重类型')
        take(sizes[kind]+4)
    take(count(30000000)*vi)
    for _ in range(count(8192)):
        text()
    for _ in range(count(65536)):
        text(); text()
        take(65 + 2*ti + 1)
        shared = raw[take(1)]
        if shared > 1:
            raise ValueError('PMX 材质 toon 索引异常')
        take(1 if shared else ti)
        text(); take(4)
    count_pos = p
    original = count(16384)
    total = original + len(added)
    if any(i < 0 or i >= total for i in deleted):
        raise ValueError('删除骨骼编号超出范围，请重新载入模型')
    if total-len(deleted) > min(16384, 1 << (bi*8-1)) or total > 32768:
        raise ValueError('新增后超过原 PMX 骨索引容量，不能无损保留尾部')
    records, names, parents = [], [], []
    locks, refs = {}, []
    def ref(reason=None):
        at = take(bi)
        target = index.unpack_from(raw, at)[0]
        if target != -1 and (inspect or deleted):
            if not 0 <= target < original:
                raise ValueError('PMX 骨骼引用越界，无法安全删除')
            if reason:
                locks.setdefault(target, reason)
            if deleted:
                refs.append((at, target))
    for i in range(original):
        start = p
        name, en = text(True), text(True)
        names.append((name, en))
        pos = take(12)
        parents.append(index.unpack_from(raw, take(bi))[0])
        take(4)
        flags = st.unpack_from('<H', raw, take(2))[0]
        if parents[-1] == -1:
            locks[i] = '根骨不能删除'
        elif any(_essential(s) for s in (name,en)):
            locks[i] = '人体主骨或 pl279 对齐挂点'
        if flags & 1:
            ref()
        else:
            take(12)
        if flags & 0x300:
            locks.setdefault(i, '使用附加旋转或位移')
            ref('被附加旋转或位移引用'); take(4)
        if flags & 0x400: take(12)
        if flags & 0x800: take(24)
        if flags & 0x2000:
            locks.setdefault(i, '外部父骨关联'); take(4)
        if flags & 32:
            locks.setdefault(i, 'IK 控制器')
            ref('IK 目标骨'); take(8)
            for _ in range(count(16384)):
                ref('IK 链关节')
                if raw[take(1)]: take(24)
        records.append((start, pos, p))
    tail = p
    _check(parents)
    frames = []
    if inspect or deleted:
        # Everything after rigid bodies references rigid, material or vertex
        # indices, never a bone. Preserve it verbatim (including PMX 2.1).
        stride = {0:oi+4,1:vi+12,3:vi+16,4:vi+16,5:vi+16,6:vi+16,
                  7:vi+16,8:mi+113,9:oi+4,10:ri+25}
        for _ in range(count(100000)):
            text(); text(); take(1); kind = raw[take(1)]
            items = count(2000000)
            if kind == 2:
                for _ in range(items):
                    ref('骨骼形态键引用'); take(28)
            elif kind in stride:
                take(items*stride[kind])
            else:
                raise ValueError('未知 PMX 变形类型，无法安全删除')
        for _ in range(count(100000)):
            text(); text(); take(1)
            at = p; entries = count(2000000); dropped = []
            for _ in range(entries):
                tag = raw[take(1)]
                if tag == 0:
                    if deleted and index.unpack_from(raw, p)[0] in deleted:
                        dropped.append(p-1)
                    ref()
                elif tag == 1:
                    take(oi)
                else:
                    raise ValueError('PMX 显示枠格式异常')
            if dropped:
                frames.append((at, entries-len(dropped), dropped))
        for _ in range(count(100000)):
            text(); text(); ref('物理刚体绑定'); take(61)
        if inspect:
            return locks
        for i in sorted(deleted):
            if i in locks:
                raise ValueError(f'禁止删除 {names[i][0]}：{locks[i]}')
    bind = _indexed(bones.get('bind', {}), total)
    paint = _paint_table(bones.get('paint', {}), nv)
    pose = {} if native else _indexed(bones.get('pose', {}), total)
    pose = {i:v for i,v in pose.items() if i not in deleted}
    for i in pose:
        m = _numbers(pose[i], 16)
        if any(abs(m[j]) > 1e-6 for j in (3, 7, 11)) or abs(m[15]-1) > 1e-6:
            raise ValueError('姿势需要仿射矩阵')
        pose[i] = m
    physics = {} if native else _indexed(bones.get('physics', {}), total)
    physics = {i:v for i,v in physics.items() if i not in deleted}
    occupied = {_key(name or en) for name, en in names}
    inherit, points, bound = {}, [], {}
    for i, record in bind.items():
        if not isinstance(record, dict) or set(record) - {'parent', 'point'}:
            raise ValueError('骨骼绑定编辑格式错误')
        if 'parent' in record:
            parent = record['parent']
            if type(parent) is not int or not -1 <= parent < total:
                raise ValueError('绑定父骨编号超出范围')
        if 'point' in record:
            x, y, z = _numbers(record['point'], 3)
            bound[i] = (x, y, -z)
    for i, item in enumerate(added, original):
        if not isinstance(item, dict):
            raise ValueError('新增骨骼记录异常')
        name, parent = item.get('name'), item.get('parent')
        if type(parent) is not int or not -1 <= parent < total:
            raise ValueError('新增骨骼的父骨不存在')
        if i in deleted:
            if parent < 0:
                raise ValueError('根骨不能删除')
            parents.append(parent); names.append(('', '')); points.append(None)
            continue
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 64 or re.search(r'[\x00-\x1f]', name) or _key(name) in occupied:
            raise ValueError('新增骨骼名称无效或重复')
        occupied.add(_key(name))
        names.append((name, ''))
        parents.append(parent)
        if i in bound:
            points.append(bound[i])
        else:
            x, y, z = _numbers(item.get('point'), 3)
            points.append((x, y, -z))
        if item.get('inherit') and parent not in deleted:
            if not 0 <= parent < original or parent in inherit:
                raise ValueError('仅可继承原骨权重，且同一父骨只能指定一次')
            inherit[parent] = i

    # Apply the complete, stable-ID hierarchy before walking a deleted chain.
    # Reject cycles even if a conversion mount would have hidden one.
    for i, record in bind.items():
        if 'parent' in record:
            parents[i] = record['parent']
    _check(parents)
    if any(parents[i] == -1 for i in deleted):
        raise ValueError('根骨不能删除')

    # Keep original IDs through the edit pass. Compute the nearest surviving
    # ancestor once per removed bone, including chains of appended bones.
    retained = [i for i in range(total) if i not in deleted]
    dst = {i:n for n,i in enumerate(retained)}
    nearest = {-1:-1, **{i:i for i in retained}}
    for i in deleted:
        chain = []
        while i not in nearest:
            chain.append(i); i = parents[i]
        for j in chain:
            nearest[j] = nearest[i]
    parents = [nearest[i] for i in parents]
    source_parent=parents.copy()
    # parts50 rejects ambiguous names, human/controller words and accessories.
    # Give explicit overrides a single semantic token, without old aliases.
    anchors = {}
    for i, pair in enumerate(names):
        if i in deleted or physics.get(i) in _MOUNTS:
            continue
        for name in pair:
            if name:
                anchors.setdefault(_key(name), i)
    renamed = {}
    for i, part in physics.items():
        if part == 'parent':
            if parents[i] < 0:
                raise ValueError('根骨没有可跟随的父骨')
            continue
        if part not in _MOUNTS:
            raise ValueError('未知骨骼物理类型')
        anchor = next((anchors[_key(s)] for s in _MOUNTS[part].split() if _key(s) in anchors), None)
        if anchor is None:
            raise ValueError('未找到对应挂点骨骼：'+_MOUNTS[part].split()[0])
        # Keep the strand depth. A retained garment root must not be left on
        # the chest while its first weighted child snaps to the waist.
        parent=source_parent[i]
        if physics.get(parent)!=part:
            parents[i]=anchor
            if (part=='skirt' and 0<=parent<original and parent not in physics and
                    re.fullmatch(r'dj_mantle_[lr]_00',names[parent][0].lower()) and
                    re.fullmatch(r'dj_mantle_[lr]_01',names[i][0].lower()) and
                    source_parent[parent]>=0 and source_parent[parent] != anchor):
                parents[parent]=anchor
                parents[i]=parent
        label = f'{part}_279_{i}'
        while _key(label) in occupied:
            label += '_1'
        renamed[i] = label
        occupied.add(_key(label))
    _check(parents)

    # Inherit is an explicit transfer from the original source. A following
    # child then passes that weight up, never back through inheritance again.
    follow = {}
    for i, part in physics.items():
        if part != 'parent': continue
        path = []
        while physics.get(i) == 'parent' and i not in follow:
            path.append(i)
            i = parents[i]
        for j in path:
            follow[j] = follow.get(i, i)
    remap = {}
    pose_target = {}
    for i in range(original):
        j = inherit.get(i, nearest[i])
        if j != i:
            pose_target[i] = j
        dest = dst[follow.get(j, j)]
        if dest != i:
            remap[i] = dest

    view = memoryview(raw)
    if pose or remap or deleted or paint:
        # Separate input and output cursors: BDEF, SDEF and QDEF have different sizes.
        out = bytearray(view[:first])
        formats = {n: st.Struct('<'+str(n)+fmt) for n in (1, 2, 4)}
        at = first
        for vertex in range(nv):
            src = at
            start = len(out)
            kind = raw[src+base]
            off = src+base+1
            at = off+sizes[kind]+4
            if vertex in paint:
                # Brush assignments supersede inherit and follow-parent.
                ids, weights = _paint_row(paint[vertex], nearest, total)
                mapped = tuple(dst[i] for i in ids)
                out.extend(view[src:src+base])
                if pose:
                    _skin(out, start, ids, weights, pose, total)
                if len(ids) == 1:
                    out.append(0); out.extend(index.pack(mapped[0]))
                elif len(ids) == 2:
                    out.append(1); out.extend(formats[2].pack(*mapped))
                    out.extend(st.pack('<f', weights[0]))
                else:
                    pad = 4-len(ids)
                    out.append(2); out.extend(formats[4].pack(*(mapped+(0,)*pad)))
                    out.extend(st.pack('<4f', *(weights+(0.0,)*pad)))
                out.extend(view[at-4:at])  # edge scale
                continue
            out.extend(view[src:at])
            if not (pose or remap or deleted):
                continue
            n = (1, 2, 4, 2, 4)[kind]
            ids = formats[n].unpack_from(raw, off)
            if pose and pose_target:
                pose_ids = tuple(pose_target.get(i, i) for i in ids)
            else:
                pose_ids = ids
            if pose and any(i in pose for i in pose_ids):
                if n == 1:
                    weights = (1.0,)
                elif n == 2:
                    w = st.unpack_from('<f', raw, off+2*bi)[0]
                    weights = (w, 1-w)
                else:
                    weights = st.unpack_from('<4f', raw, off+4*bi)
                _skin(out, start, pose_ids, weights, pose, total)
            if remap or deleted:
                if deleted and any(i < -1 or i >= original for i in ids):
                    raise ValueError('PMX 顶点骨骼索引超出范围')
                mapped = [remap.get(old, old) for old in ids]
                if mapped != list(ids):
                    dst_off = start+base+1
                    formats[n].pack_into(out, dst_off, *mapped)
                    if n == 2 and mapped[0] == mapped[1] and mapped[0] >= 0:
                        st.pack_into('<f', out, dst_off+2*bi, 1.0)
                    elif n == 4 and len(set(mapped)) < 4:
                        weights = list(st.unpack_from('<4f', raw, off+4*bi))
                        for k, key in enumerate(mapped):
                            target = mapped.index(key)
                            if key >= 0 and target != k:
                                weights[target] += weights[k]; weights[k] = 0.0
                        st.pack_into('<4f', out, dst_off+4*bi, *weights)
        out.extend(view[at:count_pos])
    else:
        out = bytearray(view[:count_pos])
    out.extend(st.pack('<i', len(retained)))
    patched = bytearray(memoryview(raw)[count_pos:]) if deleted else None
    if deleted:
        for at, target in refs:
            # Only bone-tail visual links and discarded frame entries can
            # point to deleted IDs. Never turn a tail into a self-reference.
            index.pack_into(patched, at-count_pos, dst.get(target, -1))
    def section(start, end):
        if deleted:
            return memoryview(patched)[start-count_pos:end-count_pos]
        return memoryview(raw)[start:end]
    dst[-1] = -1
    for i, (start, pos, end) in enumerate(records):
        if i in deleted: continue
        if i in renamed:
            out.extend(string(renamed[i]) + string(''))
        else:
            out.extend(section(start,pos))
        if i in bound or i in pose:
            pt = bound[i] if i in bound else st.unpack_from('<3f', raw, pos)
            if i in pose:
                pt = _point(pose[i], *pt)
            out.extend(st.pack('<3f', *pt))
        else:
            out.extend(section(pos,pos+12))
        out.extend(index.pack(dst[parents[i]]))
        out.extend(section(pos+12+bi,end))
    for i, pt in enumerate(points, original):
        if i in deleted: continue
        if i in pose:
            pt = _point(pose[i], *pt)
        out.extend(string(renamed.get(i, names[i][0])) + string(''))
        out.extend(st.pack('<3f', *pt) + index.pack(dst[parents[i]]))
        out.extend(st.pack('<iH3f', 0, 0x001e, 0.0, 0.1, 0.0))
    for frame, size, dropped in frames:
        out.extend(section(tail,frame)); out.extend(st.pack('<i',size)); tail=frame+4
        for at in dropped:
            out.extend(section(tail,at)); tail=at+1+bi
    out.extend(section(tail,len(raw)))
    return bytes(out)
