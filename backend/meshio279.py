"""Offline Rise MESH v4 and its LOD0 PMX proxy. Never edit the source archive."""
import io, os, struct, zipfile, zlib, colorsys, json, math
import numpy as np

MB = 1 << 20
MAX = 128 * MB
P = struct.pack
V = np.dtype([('p','<f4',3),('n','<f4',3),('uv','<f4',2),('type','u1'),('ids','<i2',4),('w','<f4',4),('edge','<f4')])
HEADER = b'PMX '+P('<f9B',2.,8,1,0,4,4,4,2,4,4)
AXES = np.array([1,1,-1],dtype='<f4')

def check(ok, reason='MESH 文件不完整或格式不支持'):
    if not ok: raise ValueError(reason)

def text(s):
    b = s.encode('utf-8')
    return P('<i',len(b))+b

def inflate(raw, size):
    for bits in (-15,15):
        try:
            dec=zlib.decompressobj(bits)
            data=dec.decompress(raw,size+1)
            if len(data)==size and dec.eof and not dec.unused_data: return data
        except zlib.error: pass
    raise ValueError('PAK 压缩流异常')

def entries(source, resources=False):
    kinds=(b'MESH',b'MDF\0',b'TEX\0') if resources else (b'MESH',)
    budget=768*MB
    def charge(n):
        nonlocal budget
        budget-=n
        check(budget>=0,'压缩包数据量过大，请拆分后导入')
    def read(f,o,n):
        f.seek(o); b=f.read(n); check(len(b)==n,'输入文件截断');return b
    def scan(f,length,label):
        sig=read(f,0,4)
        if sig in kinds:
            check(length<=MAX,'单个 MESH 超过 128 MB');charge(length)
            raw=read(f,0,length)
            yield (label,raw,None) if resources else (label,raw)
            return
        check(sig==b'KPKA','未识别的模型格式')
        _,major,minor,flags,count,_=struct.unpack('<4sBBHII',read(f,0,16))
        check(not(flags&8),'不支持加密 PAK'); stride=48 if major>=4 else 24
        end=16+stride*count;check(count<=32000 and end<=length,'PAK 条目异常或过多')
        table=read(f,16,end-16)
        for i in range(count):
            if stride==48: key,off,sz,want,attr,_=struct.unpack_from('<6Q',table,stride*i)
            else: off,sz,key=struct.unpack_from('<3Q',table,stride*i);want=sz;attr=0
            if sz<4 or sz>MAX or want>MAX or attr&0xff0000: continue
            check(end<=off<=length-sz,'PAK 条目越界')
            if attr&15==0:
                if read(f,off,4) not in kinds: continue
                charge(sz);data=read(f,off,sz)
            elif attr&15==1 and want>=4:
                charge(want+sz);data=inflate(read(f,off,sz),want)
                if data[:4] not in kinds:continue
            else:continue
            title=label+'#'+str(i)
            yield (title,data,key) if resources else (title,data)
    with open(source,'rb') as f:
        length=os.fstat(f.fileno()).st_size
        check(4<=length<=512*MB,'输入为空或超过 512 MB')
        if read(f,0,4)!=b'PK\x03\x04':
            yield from scan(f,length,'model');return
        with zipfile.ZipFile(f) as z:
            check(len(z.infolist())<=6000,'ZIP 条目过多')
            for m in z.infolist():
                name=m.filename.replace('\\','/')
                if m.is_dir() or '__MACOSX' in name.split('/') or name.split('/')[-1].startswith('._'):continue
                check(not(m.flag_bits&1),'不支持加密 ZIP')
                if m.file_size<4 or m.file_size>MAX or m.compress_type not in (0,8):continue
                with z.open(m) as member:
                    sig=member.read(4)
                    if sig not in kinds and sig!=b'KPKA':continue
                    charge(m.file_size);data=sig+member.read(m.file_size)
                    check(len(data)==m.file_size,'ZIP 条目截断')
                yield from scan(io.BytesIO(data),len(data),name)

class Mesh:
    def __init__(self,b):
        self.b=b
        def at(fmt,pos):
            check(0<=pos<=len(b)-struct.calcsize('<'+fmt))
            return struct.unpack_from('<'+fmt,b,pos)
        def q(pos):return at('Q',pos)[0]
        def u(pos):return at('I',pos)[0]
        def h(pos):return at('H',pos)[0]
        def name(indices,i,fallback):
            if not indices or not strings:return fallback
            start=q(strings+8*h(indices+2*i));end=b.find(b'\0',start,start+512)
            if end<=start:return fallback
            return b[start:end].decode('utf-8','replace') or fallback
        main,_,_,sk,_,_,_,md,_,materials,bones,_,strings=at('13Q',24)
        check(main>=128 and md>=128 and b[:4]==b'MESH')
        layout,vb,ib=at('QQQ',md)
        counts=layout-32;check(counts in (md+24,md+32))
        vl,il,n1,n2=at('IIHH',counts)
        check(0<n1<=n2<=16 and layout+n2*8<=vb and vb+vl==ib and ib+il<=len(b) and il%2==0)
        streams={};stride=0
        for i in range(n2):
            kind,width,off=at('HHI',layout+8*i)
            check(0<width<=64 and kind not in streams)
            streams[kind]=(width,off);stride+=width
        n=vl//stride;check(0<n<=1200000,'顶点数量异常或超过 120 万')
        last=0
        for width,off in sorted(streams.values(),key=lambda x:x[1]):
            check(last<=off and off+width*n<=vl);last=off+width*n
        def stream(k,dtype,cols):
            w,off=streams[k];check(w==np.dtype(dtype).itemsize*cols)
            return np.frombuffer(b,dtype,n*cols,vb+off).reshape(n,cols)
        check(0 in streams and streams[0][0]==12)
        self.vb=vb+streams[0][1];self.pos=stream(0,'<f4',3)
        self.norm=stream(1,'i1',8)[:,:3] if 1 in streams and streams[1][0]==8 else None
        self.uv=stream(2,'<f2',2) if 2 in streams else None
        self.skin=stream(4,'u1',16) if 4 in streams else None
        self.skin_offset=vb+streams[4][1] if self.skin is not None else None
        self.skeleton=sk;self.vertex_base=vb
        lods,mcount=at('BB',main);check(1<=lods<=32)
        lod=q(q(((main+8)&~3)+48));gc=u(lod);groups=q(lod+8);check(1<=gc<=256)
        indices=np.frombuffer(b,'<u2',il//2,ib)
        parts=[];faces=[];total=0;self.records=[]
        for j in range(gc):
            group=q(groups+j*8);mc=at('B',group+1)[0];base=((group+5)&~3)+12
            for k in range(mc):
                mat,count,start,v0=at('IIII',base+24*k)
                if not count:continue
                total+=count;check(total<=6000000 and len(parts)<4096,'模型过大，请拆分后导入')
                check(count%3==0 and start+count<=len(indices) and v0<n,'模型索引表越界')
                tri=indices[start:start+count].reshape(-1,3)
                check(v0+int(tri.max())<n,'局部顶点索引越界')
                faces.append(tri[:,[0,2,1]].astype('<u4')+v0)
                mat &= 255
                title=name(materials,mat,'Material_'+str(mat)) if mat<mcount else 'Material_'+str(mat)
                self.records.append(base+24*k)
                parts.append((title,mat,count))
        check(parts,'LOD0 没有三角面');self.parts=parts
        flat=np.concatenate(faces).reshape(-1)
        used=np.zeros(n,dtype=bool);used[flat]=True
        self.ids=np.flatnonzero(used).astype('<i4')
        self.tri=(np.cumsum(used,dtype='<i4')[flat]-1).astype('<i4')
        self.rig=[('Root',np.zeros(3),-1)];self.palette=None
        if sk and u(sk):
            nb,ns=at('II',sk);check(0<nb<=8192 and ns<=nb,'骨骼表异常')
            hierarchy,_,world,_=at('4Q',sk+16)
            check(world+64*nb<=len(b) and hierarchy+16*nb<=len(b))
            coords=np.frombuffer(b,'<f4',16*nb,world).reshape(nb,16)[:,12:15]
            check(np.isfinite(coords).all() and np.abs(coords).max()<1e6,'骨骼坐标异常')
            parents=np.frombuffer(b,'<i2',8*nb,hierarchy).reshape(nb,8)[:,1]
            check(np.all((parents>=-1)&(parents<nb)),'父骨索引异常')
            visited=set()
            for i in range(nb):
                j=i;chain=set()
                while j!=-1 and j not in visited:
                    check(j not in chain,'骨骼层级存在循环');chain.add(j);j=int(parents[j])
                visited.update(chain)
            self.rig=[(name(bones,i,'Bone_'+str(i)),coords[i]*AXES*10,int(parents[i])) for i in range(nb)]
            if ns and self.skin is not None:
                check(sk+48+ns*2<=len(b))
                self.palette=np.frombuffer(b,'<u2',ns,sk+48)
                check(self.palette.max()<nb,'蒙皮索引表异常')

    def pmx(self,out,title,links=None):
        put=out.write
        refs=list(dict.fromkeys(s for s in links or [] if s))
        put(HEADER+text(title)+text('')+text('MHRS LOD0 / MDF base color' if refs else 'MHRS LOD0 / Preview colors / no MDF or TEX')+text(''))
        put(P('<i',len(self.ids)))
        for i in range(0,len(self.ids),32768):
            ids=self.ids[i:i+32768];v=np.zeros(len(ids),V)
            pos=self.pos[ids];check(np.isfinite(pos).all() and np.abs(pos).max()<1e6,'顶点坐标异常')
            v['p']=pos*AXES*10;v['edge']=1;v['type']=2;v['w'][:,0]=1
            if self.norm is not None:v['n']=self.norm[ids]*AXES/127
            else:v['n'][:,1]=1
            if self.uv is not None:v['uv']=np.nan_to_num(self.uv[ids])
            if self.palette is not None:
                skin=self.skin[ids];order=np.argsort(-skin[:,8:].astype('<i2'),axis=1,kind='stable')[:,:4]
                joints=np.take_along_axis(skin[:,:8],order,axis=1)
                weights=np.take_along_axis(skin[:,8:],order,axis=1).astype('<f4')
                joints[weights==0]=0;check(joints.max()<len(self.palette),'权重骨骼索引无效')
                v['ids']=self.palette[joints];weights[weights.sum(axis=1)==0,0]=1
                v['w']=weights/weights.sum(axis=1,keepdims=True)
            put(v.tobytes())
        put(P('<i',len(self.tri)));put(self.tri.tobytes());put(P('<i',len(refs)))
        for ref in refs:put(text(ref))
        put(P('<i',len(self.parts)))
        for j,(label,mi,count) in enumerate(self.parts):
            index=refs.index(links[j]) if links and links[j] else -1
            c=(1.,1.,1.) if index>=0 else colorsys.hsv_to_rgb((mi*.618+.53)%1,.26,.88)
            put(text(label)+text(''))
            put(P('<11fB5f',*c,1,0,0,0,1,.34,.34,.34,1,0,0,0,1,1))
            put(P('<iiBBBii',index,-1,0,1,0,0,count))
        put(P('<i',len(self.rig)))
        for label,xyz,parent in self.rig:
            put(text(label)+text('')+P('<3fhiH3f',*xyz,parent,0,0x1e,0,.12,0))
        put(bytes(16))

def target(output,*sources):
    check(all(os.path.realpath(s)!=os.path.realpath(output) for s in sources),'输入输出不能相同')
    check(not os.path.islink(output) and (not os.path.exists(output) or os.path.getsize(output)==0),'目标文件已存在')

def convert(source,output):
    import tempfile,appearance279
    target(output,source);models=[];size=0
    with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(output))) as tmp, zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=1) as z:
        library=appearance279.Materials(entries(source,True),tmp)
        for i,(name,data) in enumerate(entries(source)):
            check(i<48,'同一压缩包中 MESH 太多，请拆分导入')
            m=Mesh(data);size+=len(m.ids)*V.itemsize+4*len(m.tri)
            check(size<=256*MB,'预览工程过大，请拆分导入')
            path='mesh_%03d.pmx'%(i+1)
            links,details=library.bind(name,m,z)
            with z.open(path,'w') as dest:m.pmx(dest,name,links)
            record=dict(source=name,path=path,vertices=len(m.ids),triangles=len(m.tri)//3,bones=len(m.rig),parts=len(m.parts))
            import hashlib
            record.update(links=links,materials=details,matched=sum(bool(t) for t in links),textures=len(set(filter(None,links))),mesh_sha256=hashlib.sha256(data).hexdigest())
            if m.skin is not None:
                # Full, byte-exact, original skin stream; no PMX truncation in sidecar or writeback.
                raw='original/mesh_%03d.skin8'%(i+1)
                with z.open(raw,'w') as dest:dest.write(memoryview(m.skin).cast('B'))
                z.writestr(raw+'.indices',m.ids.astype('<u4').tobytes())
                record.update(skin8=raw,skin8Format='original vertex order: 8x uint8 palette indices + 8x uint8 weights',
                              vertexMap=raw+'.indices',vertexMapFormat='uint32 LE, PMX index -> MESH index',
                              palette=m.palette.tolist() if m.palette is not None else [],
                              originalVertices=len(m.skin),previewInfluences=4,
                              moreThanFour=int(np.count_nonzero((m.skin[:,8:]!=0).sum(axis=1)>4)),
                               note='PMX 代理最多四影响；原生编辑按八槽写回，未涂顶点保留原始字节。')
            models.append(record)
            del m,data
        check(models,'未发现支持的 Rise MESH，请使用裸 MESH、ZIP 或未加密的原样 / Deflate PAK')
        info=dict(lod=0,textures=bool(library.previews),models=models,warnings=library.warnings)
        manifest=json.dumps(info,ensure_ascii=False).encode()
        check(len(manifest)<=4*MB,'材质引用过多，请拆包导入')
        z.writestr('mesh-preview.json',manifest)
        z.writestr('native-stats.tsv',''.join('{path}\t{triangles}\t{parts}\t{matched}\t{textures}\n'.format(**item) for item in models))
    return len(models)

def _index(value,n,kind):
    if isinstance(value,str) and value.isascii() and value.isdigit() and len(value)<=8:
        check(str(int(value))==value,kind+'编号格式错误');value=int(value)
    check(type(value) is int and 0<=value<n,kind+'编号越界')
    return value

def _roots(parent):
    """Resolve arbitrary bone order; reject cycles without recursive traversal."""
    roots={}
    for start in range(len(parent)):
        i=start;path=set()
        while i not in roots:
            check(i not in path and 0<=i<len(parent),'父骨关系成环或越界')
            path.add(i)
            if parent[i]==-1:break
            i=int(parent[i])
        root=roots.get(i,i)
        for j in path:roots[j]=root
    return roots

def _rig_tables(m,buf):
    sk=m.skeleton;n=len(m.rig)
    check(128<=sk<=len(buf)-48 and struct.unpack_from('<I',buf,sk)[0]==n,'没有可编辑的原生骨架')
    ns=struct.unpack_from('<I',buf,sk+4)[0]
    h,l,g,inv=struct.unpack_from('<4Q',buf,sk+16)
    segments=sorted([(h,16*n),(l,64*n),(g,64*n),(inv,64*n)])
    end=sk+48+2*ns
    for start,size in segments:
        check(end<=start and start%4==0 and start+size<=m.vertex_base,'不支持的骨架表布局或表区间重叠')
        end=start+size
    links=np.frombuffer(buf,'<i2',n*8,h).reshape(n,8)
    check(np.array_equal(links[:,0],np.arange(n)),'不支持非连续编号的骨架表')
    def matrices(offset):return np.frombuffer(buf,'<f4',n*16,offset).reshape(n,4,4)
    return links,matrices(l),matrices(g),matrices(inv)

def _validate_rig(tables):
    links,local,world,inverse=tables
    for mat in (local,world,inverse):
        check(np.isfinite(mat).all() and np.allclose(mat[:,:,3],[0,0,0,1],atol=1e-5),'骨架含无效仿射矩阵')
    parent=links[:,1];_roots(parent)
    w=world.astype(float);transforms=w[parent].copy();transforms[parent<0]=np.eye(4)
    check(np.allclose(local@transforms,w,atol=1.e-3),'局部矩阵与全局绑定姿态不一致')
    check(np.allclose(w@inverse,np.eye(4),atol=1.e-3) and np.allclose(inverse@w,np.eye(4),atol=1.e-3),'绑定矩阵与逆矩阵不一致')

def _bind(m,out,changes):
    original=_rig_tables(m,m.b);_validate_rig(original)
    links,local,world,inverse=_rig_tables(m,out)
    parent=links[:,1];n=len(parent);before=_roots(parent)
    for key,item in changes.items():
        i=_index(key,n,'骨骼')
        check(isinstance(item,dict) and item and not set(item)-{'parent','point'},'原生骨架只支持修改绑定位置和父骨')
        if 'parent' in item:
            p=item['parent'];check(type(p) is int and -1<=p<n,'父骨索引越界')
            check((parent[i]<0)==(p<0),'不能改变原生根骨集合')
            parent[i]=p
        if 'point' in item:
            xyz=item['point']
            check(isinstance(xyz,(list,tuple)) and len(xyz)==3 and all(type(x) in (float,int) and abs(x)<1e7 for x in xyz),'骨骼绑定坐标异常')
            # PMX flips Z; Three flips it back. The editor uses ten units per metre.
            if not np.array_equal(np.asarray(xyz,'<f4'),world[i,3,:3]*10):
                world[i,3,:3]=np.asarray(xyz,float)/10.
    check(_roots(parent)==before,'不支持跨根骨重挂')
    changed=parent!=original[0][:,1]
    if changed.any():
        # 0:id, 1:parent, 2:next sibling, 3:first child. Keep symmetry/flags.
        head={}
        for i in reversed(range(n)):
            p=int(parent[i]);links[i,2]=head.get(p,-1);head[p]=i
        links[:,3]=[head.get(i,-1) for i in range(n)]
    moved=np.any(world!=original[2],axis=(1,2))
    affected=moved|changed|((parent>=0)&moved[parent])
    try:
        if moved.any():inverse[moved]=np.linalg.inv(world[moved].astype(float))
        if affected.any():
            # Keep all untouched descendants in their original *absolute* rest pose.
            p=parent[affected];pw=world[p].astype(float);pw[p<0]=np.eye(4)
            local[affected]=world[affected].astype(float)@np.linalg.inv(pw)
    except np.linalg.LinAlgError as exc:raise ValueError('骨架矩阵奇异，无法安全回写') from exc
    return parent.copy(),world.copy(),bool(changed.any())

def _paint(m,out,changes):
    check(m.palette is not None and m.skin is not None,'原网格缺少可编辑的八槽蒙皮或调色板')
    palette={int(i):k for k,i in enumerate(m.palette)}
    check(len(palette)==len(m.palette)<=256,'调色板过大或存在重复骨骼')
    changes_out={}
    for key,row in changes.items():
        pmx=_index(key,len(m.ids),'PMX 顶点');vi=int(m.ids[pmx])
        check(vi not in changes_out,'重复编辑同一顶点')
        check(isinstance(row,(list,tuple)) and 1<=len(row)<=8,'原生蒙皮每个顶点限 1–8 个影响骨')
        weights={}
        for pair in row:
            check(isinstance(pair,(list,tuple)) and len(pair)==2,'权重表记录格式错误')
            bone,weight=pair
            check(type(weight) in (float,int) and 0<=weight<=1,'权重必须为 0–1 的有限数')
            if not weight:continue
            check(type(bone) is int and bone in palette,'权重目标骨不在原生蒙皮调色板内')
            slot=palette[bone];weights[slot]=weights.get(slot,0.)+weight
        total=sum(weights.values());check(abs(total-1.)<=1e-4,'顶点权重未归一化')
        # Largest remainder rounding: all original influences participate, never top-four.
        exact={k:v*255./total for k,v in weights.items()}
        quant={k:math.floor(v) for k,v in exact.items()}
        for k in sorted(weights,key=lambda k:(quant[k]-exact[k],k))[:255-sum(quant.values())]:quant[k]+=1
        order=sorted((k for k in quant if quant[k]),key=lambda k:(-quant[k],k))
        check(0<len(order)<=6 and sum(quant.values())==255,'八槽量化失败：新权重最多支持六根非零骨，不截断原始权重')
        buf=bytearray(16)
        for j,k in enumerate(order):buf[j]=k;buf[j+8]=quant[k]
        offset=m.skin_offset+vi*16;out[offset:offset+16]=buf
        changes_out[vi]=bytes(buf)
    return changes_out

def _verify(m,out,bind,paint,materials):
    # Reopen from the edited bytes, not the writer's array views.
    v=Mesh(out)
    check(np.array_equal(v.ids,m.ids) and np.array_equal(v.tri,m.tri) and len(v.rig)==len(m.rig) and len(v.parts)==len(m.parts),'网格拓扑或骨骼数量改变')
    check(np.array_equal(v.palette,m.palette) and np.array_equal(v.pos,m.pos),'原始骨骼调色板或源顶点被修改')
    check(all(new[1]==materials.get(i,old[1]) for i,(old,new) in enumerate(zip(m.parts,v.parts))),'材质编号回读不一致')
    if bind is not None:
        parent,expected,relinked=bind;tables=_rig_tables(v,out);_validate_rig(tables)
        links=tables[0];check(np.array_equal(parent,links[:,1]) and np.array_equal(expected,tables[2]),'绑定姿态回读不一致')
        if relinked:
            children={}
            for i,p in enumerate(parent):children.setdefault(int(p),[]).append(i)
            for i in range(len(parent)):
                check(links[i,3]==children.get(i,[-1])[0],'首子骨索引不一致')
            for group in children.values():
                check([int(links[i,2]) for i in group]==group[1:]+[-1],'兄弟骨索引不一致')
    if m.skin is not None:
        check(v.skin is not None and v.skin.shape==m.skin.shape,'蒙皮尺寸不一致')
        for first in range(0,len(m.skin),32768):
            changed=np.flatnonzero(np.any(v.skin[first:first+32768]!=m.skin[first:first+32768],axis=1))
            check(all(first+int(i) in paint for i in changed),'未编辑顶点的蒙皮被改变')
        for vi,row in paint.items():
            actual=v.skin[vi]
            check(actual.tobytes()==row and actual[8:].sum()==255 and actual[:8].max()<len(v.palette),'八槽回读失败')

class _ProxyCheck:
    def __init__(self,stream):self.stream=stream
    def write(self,expected):
        check(self.stream.read(len(expected))==expected,'代理 PMX 与原生网格不一致，请使用原始代理并清除试摆')

def writeback(source,edited,output,index=0,materials=None,bones=None,links=None):
    """Legacy PMX position edit, or stable original proxy + native bind/paint edits."""
    target(output,source,edited)
    check(type(index) is int and 0<=index<48,'MESH 序号越界')
    for i,(title,data) in enumerate(entries(source)):
        if i==index:break
    else:raise ValueError('找不到指定 MESH')
    m=Mesh(data);out=bytearray(data);rebind={}
    for key,opts in (materials or {}).items():
        mi=int(key);src=opts.get('source',-1)
        check(0<=mi<len(m.parts) and type(src)==int and -1<=src<len(m.parts),'材质改绑索引无效')
        if src>=0:out[m.records[mi]]=rebind[mi]=m.parts[src][1]
    if bones is not None:
        check(isinstance(bones,dict),'原生骨骼编辑格式无效')
        check(not any(bones.get(k) for k in ('added','deleted')),'原生 MESH 不支持增删骨，改动请保留在工程中')
        check(not any(bones.get(k) for k in ('physics','custom','pose')),'原生 MESH 不能写入试摆或动态链，请先保存工程并复位姿态和物理')
        bind,paint=bones.get('bind',{}),bones.get('paint',{})
        check(isinstance(bind,dict) and isinstance(paint,dict),'原生骨骼或笔刷数据格式无效')
        with open(edited,'rb') as f:
            m.pmx(_ProxyCheck(f),title,links);check(not f.read(1),'代理 PMX 尾部被修改')
        binding=_bind(m,out,bind) if bind else None
        painting=_paint(m,out,paint) if paint else {}
        _verify(m,out,binding,painting,rebind)
    else:
        _legacy_positions(edited,m,out)
    with open(output,'wb') as f:check(f.write(out)==len(out),'MESH 写入不完整')
    with open(output,'rb') as f:
        for start in range(0,len(out),MB):check(f.read(MB)==out[start:start+MB],'MESH 文件回读失败')
        check(not f.read(1),'MESH 文件长度异常')
    return len(m.ids)

def _legacy_positions(edited,m,out):
    with open(edited,'rb') as f:
        check(f.read(len(HEADER))==HEADER,'请使用导入时生成的 PMX 格式')
        def count():
            b=f.read(4);check(len(b)==4,'PMX 已截断');return struct.unpack('<I',b)[0]
        for _ in range(4):
            sz=count();check(sz<=MB);f.seek(sz,1)
        check(count()==len(m.ids),'顶点数量发生改变')
        dst=np.frombuffer(out,'<f4',m.pos.size,m.vb).reshape(-1,3)
        for j in range(0,len(m.ids),32768):
            ids=m.ids[j:j+32768];block=f.read(len(ids)*V.itemsize);check(len(block)==len(ids)*V.itemsize)
            v=np.frombuffer(block,V);p=v['p'];check(np.all(v['type']==2) and np.isfinite(p).all() and np.abs(p).max()<1e7,'PMX 顶点记录异常')
            old=m.pos[ids];dst[ids]=np.where(p==old*AXES*10,old,p*AXES/10)
        check(count()==len(m.tri) and f.read(4*len(m.tri))==m.tri.tobytes(),'面或顶点顺序发生改变，无法安全回写')

__all__=['convert','writeback']
