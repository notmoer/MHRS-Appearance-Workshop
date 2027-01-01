"""Resolve MHRS base maps by MDF material and exact asset reference. No file extraction by name."""
from pathlib import Path
from collections import defaultdict
import re
import struct


def mdf(raw):
    def value(fmt, off):
        return struct.unpack_from('<'+fmt, raw, off)[0]
    def string(off):
        if off < 16 or off % 2:
            raise ValueError('MDF 字符串偏移异常')
        for end in range(off, min(len(raw)-1,off+2048), 2):
            if raw[end:end+2]==b'\0\0':
                return raw[off:end].decode('utf-16-le')
        raise ValueError('MDF 路径截断')
    n=value('H',6)
    if not 0<n<=1024 or len(raw)<16+80*n:
        raise ValueError('MDF 材质数量或布局异常')
    materials=[]
    for i in range(n):
        off=16+80*i
        name=string(value('Q',off))
        count=value('I',off+20);table=value('Q',off+48)
        if count>128 or table+count*32>len(raw):
            raise ValueError('MDF 纹理表越界')
        slots=[]
        for j in range(count):
            rec=table+32*j
            kind=string(value('Q',rec));path=string(value('Q',rec+16)).replace('\\','/').lstrip('/')
            if kind.lower() in ('basedielectricmap','basecolormap','albedomap','basemap','basemetalmap','diffusemap'):
                if path and '..' not in path.split('/'):
                    slots.append((kind,path))
        materials.append((name,slots))
    return materials


def canonical(name):
    s=name.replace('\\','/').lower().strip('/')
    return s[s.index('natives/'):] if 'natives/' in s else s


class Materials:
    def __init__(self,entries,tmp):
        from pak_io import path_hash
        self.hash=path_hash
        self.warnings=[];self.previews={};self.used=0
        self.tables=[];self.meshes={};self.tex=defaultdict(list)
        # Resolve known slot paths only when the full path actually hashes to an entry.
        known={}
        for platform in ('nsw','stm'):
            base=f'natives/{platform}/player/mod/f/pl279/'
            for stem in ['f_shadow']+['f_'+k+'279' for k in ('arm','leg','helm','body','wst')]:
                for suffix in ['.mesh.2109148288','.mdf2.23']:
                    known[path_hash(base+stem+suffix)]=base+stem+suffix
        for i,(label,raw,key) in enumerate(entries):
            path=known.get(key) if key is not None else canonical(label)
            if raw[:4]==b'MESH':
                self.meshes[label]=path
            elif raw[:4]==b'MDF\0':
                try:
                    if len(self.tables)>=96:raise ValueError('MDF 数量过多')
                    self.tables.append((label,path,mdf(raw)))
                except (ValueError,struct.error) as exc:
                    if len(self.warnings)<32:self.warnings.append(label+': '+str(exc))
            elif raw[:4]==b'TEX\0':
                temp=Path(tmp)/str(i);temp.write_bytes(raw)
                self.tex[key if key is not None else path].append((label,temp))

    def find(self,ref,origin):
        path=canonical(ref)
        if path.startswith('natives/'):
            candidates=[path]
        else:
            platforms=[origin.split('/')[1]] if origin and origin.startswith('natives/') else ['nsw','stm']
            candidates=['natives/'+p+'/'+path for p in platforms]+[path]
        matches=set()
        for c in candidates:
            if c.endswith('.tex'):c+='.28'
            elif not re.search(r'\.tex\.\d+$',c):c+='.tex.28'
            for key in (c,self.hash(c)):
                matches.update(self.tex.get(key,()))
        if len(matches)!=1:
            raise ValueError('贴图路径有歧义' if matches else '包内缺少对应 TEX')
        return matches.pop()

    def bind(self,label,mesh,archive):
        origin=self.meshes[label]
        links=[];details=[]
        exact=re.sub(r'\.mesh(?:\.\d+)?$','.mdf2.23',origin) if origin else None
        paired=[t for t in self.tables if exact and t[1]==exact]
        for title,idx,count in mesh.parts:
            meta=dict(material=title,index=idx,source=origin or label)
            details.append(meta);links.append(None)
            if title.casefold()=='dummy' or (origin and origin.endswith('/f_shadow.mesh.2109148288')):
                meta['reason']='占位或阴影网格';continue
            if mesh.uv is None:
                meta['reason']='没有 UV';continue
            candidates=[]
            for tag,path,table in paired or self.tables:
                if origin and path and origin.startswith('natives/') and path.startswith('natives/') and origin.split('/')[1]!=path.split('/')[1]:continue
                for mat,slots in table:
                    # Case folding is safe for a verified same-stem pair only.
                    if (title==mat or (paired and title.casefold()==mat.casefold())) and slots:
                        candidates.extend((tag,path,kind,ref) for kind,ref in slots)
            if len(candidates)!=1:
                meta['reason']='材质名重复或多张底色' if candidates else '无匹配底色槽';continue
            tag,path,kind,ref=candidates[0]
            meta.update(mdf=tag,slot=kind,reference=ref)
            try:
                tex,temp=self.find(ref,path or origin)
                if temp not in self.previews:
                    from texpreview import decode
                    if len(self.previews)>=256:raise ValueError('已达预览图片数量上限')
                    png=decode(temp.read_bytes())
                    if self.used+len(png)>128*1024**2:raise ValueError('贴图预览数据超过 128 MB')
                    dest='textures/native_%03d.png'%(len(self.previews)+1)
                    archive.writestr(dest,png);self.previews[temp]=dest;self.used+=len(png)
                links[-1]=self.previews[temp];meta.update(tex=tex,preview=links[-1])
            except (ValueError,OSError,struct.error) as exc:
                meta['reason']=str(exc)
        return links,details
