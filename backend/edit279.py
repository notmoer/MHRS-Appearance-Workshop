import os,sys,struct,zipfile,uuid,shutil,json,math,tempfile
from pathlib import Path

def skirt(data,mat,ref,j,w,trial):
    import numpy as np
    # A skirt and shoes can be two disconnected islands of a single material.
    # Split on a large empty height interval, never on material number alone.
    bones={b['name']:b for b in data['bones']}
    if not {'下半身','MF_bottom_bon_l','MF_bottom_bon_r'}<=bones.keys():return
    xyz=np.asarray(data['positions']).reshape(-1,3);waist=bones['下半身']['pos'][1]
    tri=np.asarray(data['faces']).reshape(-1,3)
    for mi,m in enumerate(data['materials']):
        if '裙' not in m['name'] or '鞋' not in m['name']:continue
        group=mat==mi; ids=np.unique(tri[group]);ys=np.sort(xyz[ids,1]);
        if len(ys)<20:continue
        k=np.diff(ys).argmax();cut=(ys[k]+ys[k+1])*.5
        if ys[k+1]-ys[k]<np.ptp(xyz[:,1])*.15 or not ys[k+1]<waist<ys[-1]:continue
        high=xyz[:,1]>cut
        if np.any(np.ptp(high[tri[group]].astype(int),axis=1)):continue
        target=ids[high[ids]]
        if np.intersect1d(target,tri[~group]).size:continue
        selected=np.zeros(len(j),bool);selected[target]=True
        # Carry the same waist mount through shared stitches and ease its
        # influence down the adjacent clothing rather than snapping one row.
        locked=np.zeros(len(j),bool)
        for seam in data.get('_waist',([],[]))[0]:
            if selected[seam].any():locked[seam]=True
        rim=np.flatnonzero(~selected&locked)
        anchor=ref.skin_bone_names.index('Waist_00')
        amount=selected.astype(float); tags=np.full(len(j),-1);tags[tri.ravel()]=np.repeat(mat,3)
        names=np.asarray(ref.skin_bone_names)[j[:,0]]
        for layer in set(tags[rim]):
            edge=xyz[rim[tags[rim]==layer],1];axis=xyz[:,1]
            dist=np.maximum(0,np.maximum(edge.min()-axis,axis-edge.max()))
            width=np.ptp(xyz[:,1])*({'garment':.095,'expanded_wear':.14,'panel_rebind':.06,'panel_aligned':.18}.get(trial['strategy'],.10))
            t=np.clip(1-dist/width,0,1);local=(tags==layer)&np.isin(names,['Waist_00','Spine_00','Spine_01','L_Leg_00','R_Leg_00']);amount[local]=(t*t*(3-2*t))[local]
        for seam in data.get('_waist',([],[]))[0]:amount[seam]=amount[seam].max()
        inside=np.flatnonzero(amount>0)
        for start in range(0,len(inside),2000):
            ids=inside[start:start+2000];bone_ids=np.unique(np.r_[anchor,j[ids][w[ids]>0]])
            field=np.zeros((len(ids),len(bone_ids)))
            for i,b in enumerate(bone_ids):field[:,i]=((j[ids]==b)*w[ids]).sum(1)
            t=amount[ids];field*=1-t[:,None];field[:,bone_ids==anchor]+=255*t[:,None]
            order=np.argsort(-field,axis=1)[:,:6];packed=np.take_along_axis(field,order,axis=1)
            packed=np.rint(packed*255/packed.sum(1,keepdims=True)).astype(int);packed[:,0]+=255-packed.sum(1)
            j[ids]=0;w[ids]=0;j[ids,:order.shape[1]]=np.where(packed,bone_ids[order],0);w[ids,:order.shape[1]]=packed
        trial['separate_skirt']={'material':mi,'vertices':len(target),'height_split':float(cut),'anchor':'Waist_00'}

def preview_chains(raw,bones,base,folder):
    import run_pipeline as pipe,geometry,physics50,parts50,numpy as np
    from mesh_v4 import V4Mesh
    template=pipe.template_path(base/'template')
    ref=V4Mesh((template/Path(pipe.MESH).name).read_bytes());geometry.validate(ref)
    removed=set(bones.get('deleted',[]));fx={};reverse={}
    for key,part in bones.get('physics',{}).items():
        original=int(key)
        if original in removed or part not in ('hair','skirt','breast'):continue
        i=original-sum(v<original for v in removed);fx[str(i)]=part;reverse[i]=original
    if len(fx)<2:return '[]'
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        work=Path(tmp);source=work/'scan.pmx';source.write_bytes(raw)
        _,data=pipe.select(source,work,None,ref.skin_bone_names,None,dense=False)
        data['_leg_auto']=True
        pos,*_=pipe.adapt(data,ref,pipe.load_config(),work,None,{})
        rows=json.loads((work/'bone_map.json').read_bytes())['bones']
        if not any(row.get('weighted_vertices') and str(i) in fx for i,row in enumerate(rows)):return '[]'
        required=parts50.authorize(rows,json.dumps(fx),{})
        _,chains=physics50.load(ref,template,'builtin',{})
        trace=physics50.candidates(data,rows);trace['xyz']=pos.astype('<f4')
        plan=physics50.build_plan(rows,trace['xyz'],ref,chains,required,trace,np.asarray(data['faces']).reshape(-1,3))[0]
        groups={}
        for assignment in plan['assignments']:
            groups.setdefault(assignment['chain'],[]).append(reverse[assignment['source']])
        return json.dumps([dict(group=int(g),ids=ids) for g,ids in groups.items() if len(ids)>1])

def check_selection(raw,bones,base,folder,selection):
    """Read the edited PMX, before decimation, with the production palette and fit."""
    import run_pipeline as pipe,geometry,rig,numpy as np,re
    from mesh_v4 import V4Mesh
    if not isinstance(selection,list) or not 0<len(selection)<=60000 or any(type(i)!=int or i<0 for i in selection):
        raise ValueError('请选取 1 到 60000 个顶点')
    ref=V4Mesh((pipe.template_path(base/'template')/Path(pipe.MESH).name).read_bytes())
    geometry.validate(ref)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        work=Path(tmp);source=work/'selection.pmx';source.write_bytes(raw)
        _,data=pipe.select(source,work,None,ref.skin_bone_names,None,dense=False)
    count=len(data['weights']);chosen=set(selection)
    if len(chosen)!=len(selection) or max(chosen)>=count:raise ValueError('选区与模型不一致')
    world=rig.skeleton(ref)[1];dst={ref.bone_names[i]:world[i,:3,3] for i in ref.skin_to_full}
    audit={};targets,anchors,_=rig._map(data['bones'],dst,None,audit)
    fit=pipe.load_config()['fit'];src={k:np.asarray(data['bones'][i]['pos'],float) for k,i in anchors.items()}
    names=set(dst)&set(rig._fit(src,dst,{},fit.get('mode','balanced'),fit.get('width',1.)))
    deleted=set(bones.get('deleted',[]));n=len(targets)+len(deleted)
    stable=[i for i in range(n) if i not in deleted]
    if len(stable)!=len(targets):raise ValueError('删骨记录与当前模型不一致')
    options=[]
    for row in audit['bones']:
        i=row['index'];key=row['target'];sid=stable[i]
        if (key in names and anchors.get(key)==i and row['anchor'] and row['route']=='direct'
            and sid<n-len(bones.get('added',[])) and not bones.get('physics',{}).get(str(sid))
            and re.fullmatch(r'(?:[LR]_(?:Arm|Leg|Finger)|Waist|Head|Neck|Spine)_\d+',key)):
            options.append([sid,key])
    bad=[];total=0;size=0
    for vid,weights in enumerate(data['weights']):
        missing=False
        for i,w in weights:
            if not math.isfinite(w) or w<0 or (w>0 and not 0<=i<len(stable)):raise ValueError('无效骨号或权重，停止修复')
            if w>0 and targets[i] not in names:missing=True
        if not missing:continue
        total+=1
        if vid in chosen:
            pairs=[[stable[i],float(w),targets[i] not in names] for i,w in weights if w>0]
            size+=len(pairs)
            if size>30000:raise ValueError('异常权重过多，请缩小选区分批修复')
            bad.append([vid,pairs])
    return json.dumps(dict(count=count,stable=stable,options=options,bad=bad,total=total),allow_nan=False,separators=(',',':'))

def process(home,lib,source,platform,name,edit,kind,dest):
    import mobile
    paths=sys.path[:];base=Path(home)/'engine_data'/platform
    try:
        os.environ['MHRS_SPATIAL_LIB']=lib;mobile.remove_modules();sys.path.insert(0,str(base/'scripts'))
        if kind=='import':
            import meshio279
            return str(meshio279.convert(source,dest))+' 个网格模型'
        if kind in ('nativebones','nativeall'):
            import nativebones
            origin=Path(source).with_name('origin.bin')
            if not origin.is_file():raise ValueError('请先导入原始游戏模型')
            with zipfile.ZipFile(source) as preview:
                if preview.getinfo('mesh-preview.json').file_size>4*1024**2:raise ValueError('模型清单过大')
                manifest=json.loads(preview.read('mesh-preview.json'))
            return nativebones.calculate(origin,manifest,name,Path(dest),kind=='nativeall')
        changes=json.loads(edit);bones=changes.get('bones',{});materials=changes.get('materials',{})
        with zipfile.ZipFile(source) as z:
            try:
                f=z.getinfo(name)
            except KeyError:
                raise ValueError('ZIP 中找不到已选模型。请重新导入原 ZIP；如文件名乱码，请用 UTF-8 文件名重新打包。') from None
            if not 0<f.file_size<=192*1024**2:raise ValueError('PMX 大小超过编辑上限')
            raw=z.read(f)
            if kind=='protected':
                import pose279
                return json.dumps(pose279.protected(raw),ensure_ascii=False)
            native_source=Path(source).with_name('origin.bin')
            if kind=='meshproject':
                import meshio279
                index=int(Path(name).stem.split('_')[-1])-1
                if not native_source.is_file():raise ValueError('缺少原生 MESH')
                data=next(payload for i,(_,payload) in enumerate(meshio279.entries(native_source)) if i==index)
                meshio279.Mesh(data)
                with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as out:
                    out.writestr('atelier7/source.mesh',data)
                    out.writestr('atelier7/atelier-edits.json',edit.encode('utf-8'))
                return '原生工程'
            if kind=='pmx':
                import pose279
                if native_source.is_file():raise ValueError('游戏网格须使用原生 MESH 另存，不能以代理 PMX 代替。')
                result=pose279.modify(raw,bones,native=True)
                Path(dest).write_bytes(result)
                if Path(dest).read_bytes()!=result:raise ValueError('PMX 文件未完整写入')
                pose279.protected(result)
                return '已校验 PMX 骨架及权重。仅写入原生骨骼、层级与笔刷修改；不烘焙试摆、游戏物理或材质。请放在原模型同一目录以匹配贴图。'
            if bones.get('chains') and kind in ('mesh','apply'):
                raise ValueError('独立链是工程草稿，尚不能导出游戏动态链。请先导出工程 ZIP，再移除独立链，或使用 PMX 原生另存保留新骨。')
            if kind!='mesh' and native_source.is_file() and (bones.get('paint') or bones.get('bind')):
                raise ValueError('八槽编辑请在原生编辑页另存 MESH。不能使用四槽预览代理重新制作。')
            if kind!='mesh' and bones and any(bones.get(k) for k in ('pose','added','physics','deleted','bind','paint')):
                import pose279
                raw=pose279.modify(raw,bones)
            if kind=='mapcheck':
                if native_source.is_file():raise ValueError('原生 MESH 不使用 PMX 映射修复')
                return check_selection(raw,bones,base,Path(source).parent,changes.get('selection'))
            if kind=='groupcheck':return preview_chains(raw,bones,base,Path(source).parent)
            if kind in ('weights','lua','mesh'):
                with tempfile.TemporaryDirectory(dir=Path(dest).parent) as tmp:
                    pm=Path(tmp)/Path(name.replace('\\','/')).name;pm.write_bytes(raw)
                    if kind=='mesh':
                        import meshio279
                        index=int(pm.stem.split('_')[-1])-1
                        if not native_source.is_file():raise ValueError('请导入原始游戏网格')
                        links=json.loads(z.read('mesh-preview.json'))['models'][index].get('links')
                        count=meshio279.writeback(str(native_source),str(pm),dest,index,materials,bones=bones,links=links)
                        return f'原生 MESH · LOD0 {count} 顶点。已回读骨架、八槽蒙皮与材质改绑；未验证游戏兼容性。'
                    import calc279
                    return calc279.calculate(str(pm),str(base/'template'),dest,kind)
            if kind!='apply':raise ValueError('未知编辑操作')
            extras={}
            if materials:
                import paint279
                raw,extras=paint279.bake(z,name,raw,materials)
            with zipfile.ZipFile(dest,'w',zipfile.ZIP_STORED,allowZip64=True) as out:
                for fi in z.infolist():
                    if fi.is_dir():continue
                    if fi.filename==name:out.writestr(name,raw);continue
                    with z.open(fi) as src,out.open(fi.filename,'w') as target:shutil.copyfileobj(src,target,131072)
                for path,pixels in extras.items():out.writestr(path,pixels)
        return '已应用编辑'
    finally:
        sys.path[:]=paths;mobile.remove_modules()
