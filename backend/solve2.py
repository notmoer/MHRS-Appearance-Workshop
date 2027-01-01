"""Two independent pl279 garment support trials, before physics50.split.

No files or validation decisions here. The original trial, source geometry,
physics selection, and template skeleton are not modified. Coordinates are
fitted metres and joint indices are palette indices, never source PMX IDs.
"""
import re
import numpy as np


_PANEL = re.compile(r'mantle|cape|cloak|skirt|披风|披風|斗篷|裙|マント|スカート', re.I)
_ROOT = re.compile(r'(?:mantle|cloak|skirt|cape|披风|披風|裙).*?(?:_0+|root|base|根)$', re.I)
_TRUNK = ('Waist_00', 'Spine_00', 'Spine_01')


def _panels(data, ref, tri, mat, j, w, locked, info):
    """Recover a fixed root even if PMX export flattened all parent links.

    Only use garment-only vertices on a material with an actual weighted
    strand. A chain label by itself or a point near the waist isn't enough.
    Restrict each connected island independently; never add dynamic bones.
    """
    import garment
    import parts50
    rows = data.get('_part_rows', [])
    markers = parts50.classify(rows)
    dynamic = {i for i, part in markers.items() if part == 'skirt'}
    if not dynamic:
        return False
    roots = {i for i, r in enumerate(rows) if i not in markers and
             not r.get('anchor') and r.get('target') in _TRUNK and
             _ROOT.search(r.get('name') or '')}
    if not roots:
        return False
    names = list(ref.skin_bone_names)
    waist = names.index('Waist_00')
    source = data['weights']
    tags = np.full(len(j), -1, np.int32)
    tags[tri.ravel()] = np.repeat(mat, 3)
    shared = np.zeros(len(j), bool)
    shared[tri.ravel()[tags[tri.ravel()] != np.repeat(mat, 3)]] = True
    eligible = ~locked & ~shared
    applied = False
    for mi, material in enumerate(data['materials']):
        if not _PANEL.search(material['name']):
            continue
        panel = tri[mat == mi]
        ids = np.unique(panel)
        if not len(ids):
            continue
        child = np.array([sum(v for i, v in source[k] if i in dynamic) for k in ids])
        fixed = np.array([sum(v for i, v in source[k] if i in roots) for k in ids])
        if not np.any(fixed > 0) or not np.any(child >= .5):
            continue
        # Independently test each piece, without welding near-coincident layers.
        local = np.searchsorted(ids, panel)
        labels = garment.islands(len(ids), local.ravel(), local[:, [1, 2, 0]].ravel())
        support = (child + fixed >= .5) & eligible[ids]
        high = np.bincount(labels, weights=support.astype(float))
        anchored = np.bincount(labels, weights=(fixed > 0).astype(float)) > 0
        moving = np.bincount(labels, weights=(child >= .5).astype(float)) >= 2
        good = anchored & moving & (high >= .70 * np.bincount(labels))
        # An isolated panel may have a separate UV island for its root strip.
        # Require the same verified root/child material and exclusively mantle
        # drivers for that case; never extend this rule to skin or body armour.
        if np.all(child + fixed >= .999) and np.all(eligible[ids]):
            good[:] = True
        take = support & good[labels]
        if not take.any():
            continue
        v = ids[take]
        j[v] = 0
        w[v] = 0
        j[v, 0] = waist
        w[v, 0] = 255
        info['mounts'].append(dict(material=int(mi), vertices=int(len(v)),
                                   root_vertices=int((fixed[take] > 0).sum()),
                                   restored=int((child[take] < .5).sum())))
        applied = True
    return applied


def _local(data, ref, pos, tri, mat, j, w, sk, locked):
    """Optimize one scalar per free vertex, holding all other slots fixed.

    No neighbour can donate its joint IDs to a different layer or limb. Only
    existing top-two compatible palette slots exchange weight. Connected edge
    lengths in fitted space are the strain denominator. UV duplicates,
    non-manifold material borders, the sagittal plane and leg cuffs are fixed.
    """
    import diagnose
    import parts50
    n = len(j)
    if n > 110000:
        return 0
    palette = np.asarray(ref.skin_bone_names)
    p = np.asarray(pos, dtype='<f4').astype(float)
    # Anatomical mask is independent of project names, scale and material IDs.
    allowed = np.isin(palette, _TRUNK + ('L_Leg_00','L_Leg_01','R_Leg_00','R_Leg_01'))
    can = (w[:, 1] > 0) & ~locked & np.all(allowed[j] | (w == 0), axis=1)
    left = np.isin(palette, ('L_Leg_00','L_Leg_01'))
    right = np.isin(palette, ('R_Leg_00','R_Leg_01'))
    L = (left[j] & (w > 0)).any(1)
    R = (right[j] & (w > 0)).any(1)
    pelvis = sk.bind[sk.idx['Waist_00'], :3, 3]
    upper = sk.bind[sk.idx['L_Leg_00'], :3, 3]
    span = np.linalg.norm(upper - sk.bind[sk.idx['L_Leg_01'], :3, 3])
    side = (p[:,0] - pelvis[0]) * np.sign(upper[0] - pelvis[0])
    can &= (~L | (side > 0)) & (~R | (side < 0))
    can &= (p[:,1] > pelvis[1] - 1.12 * span) & (p[:,1] < pelvis[1] + .55 * span)
    tags = np.full(n, -1, np.int32)
    tags[tri.ravel()] = np.repeat(mat, 3)
    can[tri.ravel()[tags[tri.ravel()] != np.repeat(mat, 3)]] = False
    _, inv, copies = np.unique(p, axis=0, return_inverse=True, return_counts=True)
    can &= copies[inv.reshape(-1)] == 1
    moving = parts50.classify(data.get('_part_rows', []))
    for i in np.flatnonzero(can):
        if any(k in moving and x > 0 for k,x in data['weights'][i]):
            can[i] = False
    raw = np.stack([tri.ravel(), tri[:, [1,2,0]].ravel()], axis=1)
    raw = raw[can[raw].any(1)]
    if not len(raw):return 0
    edges, count = np.unique(np.sort(raw,axis=1),axis=0,return_counts=True)
    a, b = edges.T
    length = np.linalg.norm(p[a]-p[b],axis=1)
    boundary = (tags[a]!=tags[b]) | (side[a]*side[b]<0) | (length < 1e-7) | (length>.28*span)
    can[edges[boundary].ravel()] = False
    usable = can[a] | can[b]
    a,b,count,length = a[usable],b[usable],count[usable],length[usable]
    if not len(a):return 0
    # Vertex colouring gives disjoint update blocks, so each edge is charged
    # exactly once per endpoint. A small rest penalty bounds accumulated drift.
    adj = {i:[] for i in np.flatnonzero(can)}
    for x,y in zip(a,b):
        if can[x] and can[y]:adj[x].append(y);adj[y].append(x)
    color = np.full(n,-1,int)
    for i, neighbours in adj.items():
        used={color[v] for v in neighbours}; c=0
        while c in used:c+=1
        color[i]=c
    blocks=[]
    for c in range(color.max()+1):
        rows=np.flatnonzero(color==c);take=(color[a]==c)|(color[b]==c)
        x,y=a[take],b[take];u=np.where(color[x]==c,x,y);v=np.where(x==u,y,x)
        blocks.append((rows,u,v,np.searchsorted(rows,u),length[take,None],count[take,None]))
    z=w[:,1].astype(float);initial=z.copy();total=w[:,:2].sum(1).astype(float)
    xyz=np.column_stack([p,np.ones(n)]);terms=[]
    for key,importance in (('roll',1.4),('squat',1.2),('bend',.6),('turn',.35),('run',.5),('slash',.2)):
        transforms=sk.fk(diagnose.POSES[key])[1][sk.palette]
        q=np.zeros_like(p)
        for col in range(6):
            q+=np.einsum('nij,nj->ni',transforms[j[:,col]],xyz)*(w[:,col,None]/255.)
        delta=np.einsum('nij,nj->ni',transforms[j[:,1]]-transforms[j[:,0]],xyz)/255.
        terms.append((q-z[:,None]*delta,delta,importance))
    lo=np.maximum(1,initial-32);hi=np.minimum(total-1,initial+32)
    for step in (12,6,3,2,1,1):
        for rows,u,v,index,d,mult in blocks:
            cand=np.clip(z[rows,None]+step*np.array([0,-1,1,-2,2]),lo[rows,None],hi[rows,None])
            cost=.25*((cand-initial[rows,None])/255.)**2
            for q,delta,factor in terms:
                base=q[u]-q[v]-delta[v]*z[v,None]
                strain=abs(np.linalg.norm(base[:,None,:]+cand[index,:,None]*delta[u,None,:],axis=2)/d-1.)
                np.add.at(cost,index,(strain+7*np.maximum(strain-.2,0)**2)*factor*mult)
            z[rows]=cand[np.arange(len(rows)),cost.argmin(1)]
    take=z!=initial
    w[take,1]=z[take];w[take,0]=total[take]-z[take]
    order=np.argsort(-w[take].astype(int),axis=1,kind='stable')
    j[take]=np.take_along_axis(j[take],order,axis=1)
    w[take]=np.take_along_axis(w[take],order,axis=1)
    return int(take.sum())


def improve(data,ref,pos,mat,jj,ww,sk,variant):
    """Propose only; caller still performs physical split and all checks."""
    if variant not in (0,1):raise ValueError('unsupported local trial')
    info=dict(variant=int(variant),mounts=[],local=0)
    oldj=jj.copy();oldw=ww.copy();tri=np.asarray(data['faces']).reshape(-1,3)
    locked=np.zeros(len(jj),bool)
    for group in data.get('_waist',([],[]))[0]:locked[group]=True
    for group,_ in data.get('_cuff_lock',[]):locked[group]=True
    _panels(data,ref,tri,np.asarray(mat),jj,ww,locked,info)
    # A mixed shoe/skirt material is never treated as one layer. Reuse the
    # tested disconnected high-island handler, prior to the physical split.
    if any('裙' in m['name'] and '鞋' in m['name'] for m in data['materials']):
        import edit279,relax
        info['strategy']='garment' if variant==0 else 'expanded_wear'
        edit279.skirt(data,mat,ref,jj,ww,info)
        if 'separate_skirt' in info and '_waist' in data:
            info['seam_vertices']=int(relax.seam_transition(data,pos,jj,ww,sk))
        for group,_ in data.get('_cuff_lock',[]):
            jj[group]=oldj[group];ww[group]=oldw[group]
    if variant==1:
        info['local']=_local(data,ref,pos,tri,np.asarray(mat),jj,ww,sk,locked)
    if (np.any(ww.sum(1)!=255) or np.any((ww>0).sum(1)>6) or np.any(jj>=len(ref.skin_bone_names)) or
            any(np.any(jj[g]!=jj[g[0]]) or np.any(ww[g]!=ww[g[0]]) for g in data.get('_waist',([],[]))[0])):
        jj[:]=oldj;ww[:]=oldw;info['reverted']='support_or_seam_mismatch'
    info['changed']=int(np.count_nonzero((jj!=oldj).any(1)|(ww!=oldw).any(1)))
    return info
