"""Conservative V5 source-bone classification for fitted physical parts.

This labels only weighted, non-anchor bones attached to the expected static
target.  The target is a gate, not evidence by itself; semantic source names
or a small source-name grammar are required as independent evidence.
"""
import re
import unicodedata


_TARGET = {"hair": "Head_00", "skirt": "Waist_00", "breast": "Spine_01"}

# Explicit human/face/body names must never become simulated accessories just
# because their target happens to be a suitable static mount.
_HUMAN = re.compile(
    r"(?:^|[^a-z])(?:eye|eyelid|brow|眉|目|瞳|mouth|lip|嘴|舌|tongue|"
    r"jaw|face|cheek|nose|鼻|teeth|牙|head|hips?|下半身|腰|pelvis)(?:$|[^a-z])",
    re.I,
)
_CONTROLLER = re.compile(r"(?:ctrl|control|操作|コントロール|全ての親|センター)", re.I)
_DECOR = re.compile(
    r"(?:accessor|ornament|jewel|jewelry|earring|髪飾|髮飾|饰品|飾り|"
    r"ribbon|リボン|帽子|hat|髪留|髮留|飾|饰|装飾|xiongshi|cefashi|qunhua|发光|发带|发夹|发卡|胸针|胸带|胸甲|护胸|胸口|胸骨|发射|chair|hairpin|hairclip|hairband)", re.I
)


def _norm(value):
    return unicodedata.normalize("NFKC", value or "").casefold()


def _evidence(row):
    """Classify from the source name and tightly scoped source-name families."""
    name = _norm(row.get("name"))
    text = name

    if _HUMAN.search(text) or _CONTROLLER.search(text) or _DECOR.search(text):
        return None

    hair = bool(re.search(
        r"hair|髪|髮|发|發|かみ|後髪|前髪|もみあげ|cefa|suifa|houfa", text
    ))
    skirt = bool(re.search(r"skirt|スカート|裙|裙片|qun(?:\s*pian)?", text))
    breast = bool(re.search(r"breast|bust|胸|乳房", text))

    # Obfuscated PMX names seen in the four fixtures. Their grammatical
    # pattern is source-side evidence; do not rely on the often wrong en_name.
    # qz_* is the consistent ring/grid family used for skirt segments.
    skirt = skirt or bool(re.fullmatch(r"qz_\d+_\d+", name))

    # Some sources use hf_N_M for hair despite an erroneous
    # English alias "Skirt_N_M". Restrict this exception to its real mount.
    hair = hair or bool(re.fullmatch(r"hf_\d+_\d+", name))
    # Retain the narrow DJ strand grammar; anchors and target gates still apply.
    hair = hair or bool(re.match(r'dj_(?:bobb?|mae|moni|side)(?:_|$)',name))
    breast = breast or bool(re.match(r'dj_mune(?:_|$)',name))

    found = [part for part, yes in (("hair", hair), ("skirt", skirt), ("breast", breast)) if yes]
    return found[0] if len(found) == 1 else None


def classify(rows):
    """Map eligible source-bone indices to hair, skirt, or breast.

    Invalid or incomplete rows are ignored. ``index`` is the source index
    (falling back to list position only when absent); duplicate indices are
    ignored rather than allowing order-dependent classification.
    """
    if not isinstance(rows, list):
        raise TypeError("rows must be a list of dicts")
    # Persist selection in source_skeleton for independent replay without env.
    selected = any(isinstance(r, dict) and 'workbench_fx' in r for r in rows)
    out = {}
    seen = set()
    for pos, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        index = row.get("index", pos)
        if type(index) is not int or index < 0 or index in seen:
            continue
        seen.add(index)
        if row.get("anchor") is True or row.get("weighted_vertices", 0) <= 0:
            continue
        # Existing mapping diagnostics sometimes flag controllers separately.
        if _norm(row.get("match")) == "control":
            continue
        part = _evidence(row)
        if selected and row.get('workbench_fx') != part:
            continue
        if part and row.get("target") == _TARGET[part]:
            out[index] = part
    return out


def authorize(rows,raw,status):
    import json
    status.update(policy='workbench_only',requested=0,matched=0,applied=0,unavailable=[])
    settings=json.loads(raw or '{}')
    if not isinstance(settings,dict) or not settings:
        raise ValueError('工作台未指定动态骨骼，请使用静态制作')
    status['requested']=len(settings)
    chosen={}
    for key,part in settings.items():
        if isinstance(part,dict) and key.isdecimal() and int(key)<len(rows):
            import tune279
            rows[int(key)]['custom279']=tune279.parameters(part.get('params'));part=part.get('part')
        if not re.fullmatch(r'0|[1-9][0-9]{0,4}',key) or not isinstance(part,str) or part not in _TARGET:
            raise ValueError('工作台骨骼编号或效果无效')
        chosen[int(key)]=part
    for i,row in enumerate(rows):row['workbench_fx']=chosen.get(i)
    matched=classify(rows)
    status['matched']=len(matched)
    for i,part in chosen.items():
        if i in matched:continue
        if i>=len(rows):why='编号超出重排后的骨架'
        elif not rows[i].get('weighted_vertices'):why='无有效顶点权重'
        elif rows[i].get('anchor'):why='人体主骨不可作为物理骨'
        elif rows[i].get('target')!=_TARGET[part]:why='静态挂点不符，要求 '+_TARGET[part]
        else:why='名称与效果不符或属于控制骨'
        status['unavailable'].append(dict(source=i,part=part,reason=why))
    status['required']=sorted(set(chosen.values()))
    if not matched:raise ValueError('指定物理骨均不可用：'+status['unavailable'][0]['reason'])
    return status['required']


def summarize(status,ctx,mesh,source,rows):
    # Track overlap with actual nonzero template weights on emitted vertices.
    import numpy as np
    import physics50 as phy
    trace=ctx['trace']; plan=ctx['plan'][0]
    assigned={a['source']:a for a in plan['assignments']}
    skin=mesh.streams[4];indices=np.full((len(trace['xyz']),8),-1,dtype='i4')
    indices[source]=np.where(skin[:,8:]>0,skin[:,:8].astype('i4'),-1)
    k=trace['bone'];vertices=trace['vertex'][np.argsort(k)];offset=0;applied=[]
    for i,size in enumerate(np.bincount(k)):
        if not size:continue
        vs=vertices[offset:offset+size];offset+=size;part=rows[i]['workbench_fx']
        if i in assigned:
            targets=[mesh.skin_bone_names.index(n) for n in assigned[i]['targets']]
            vs=vs[phy.region(part,trace['xyz'][vs])]
            hit=int(np.isin(indices[vs],targets).any(axis=1).sum())
            if hit:
                applied.append(dict(source=i,part=part,vertices=hit));continue
            why='成品未检测到分配权重，请检查挂点、槽位容量与权重精度'
        else:why='蒙皮位置不在所选模板链的有效范围'
        status['unavailable'].append(dict(source=i,part=part,reason=why))
    status.update(applied=len(applied),sources=applied,transfer=ctx['stats'])
