"""Strict pl279-only CHAIN48 derivation. The original template stays immutable."""
import struct,hashlib,json
from pathlib import Path

BOUNDS={'strength':(20,150),'root':(0,90),'curve':(30,250),'gravity':(0,200),'damping':(0,200)}

def require(ok,msg):
    if not ok:raise ValueError(msg)

def parameters(raw):
    require(isinstance(raw,dict) and raw.keys()==BOUNDS.keys(),'请重新应用自定义物理参数')
    for k,(lo,hi) in BOUNDS.items():
        require(type(raw[k]) is int and lo<=raw[k]<=hi,'自定义参数超出范围：'+k)
    return raw

def gain(row,base,depth):
    if 'custom279' not in row:return base
    p=parameters(row['custom279'])
    t=depth**(p['curve']/100.)
    return min(.94,base*(p['strength']/100.)*(1-(1-t)*p['root']/100.)*(1+t-depth))

def u32(b,o):return struct.unpack_from('<I',b,o)[0]
def u64(b,o):return struct.unpack_from('<Q',b,o)[0]
def f32(b,o):return struct.unpack_from('<f',b,o)[0]

def options(rows,assignments):
    groups={}
    for m in assignments:
        row=rows[m['source']];cfg=row.get('custom279')
        if cfg is not None:parameters(cfg)
        pair=(cfg['gravity'],cfg['damping']) if cfg else (100,100)
        gid=m['chain'];require(type(gid) is int and 0<=gid<33,'无效物理链')
        require(groups.setdefault(gid,pair)==pair,f'物理链 #{gid} 绑定了不同的重力或阻尼。请将这一链上的骨骼一起选中，并统一重力、阻尼。')
    return {k:v for k,v in sorted(groups.items()) if v!=(100,100)}

def derive(base,groups):
    import chain50
    require(hashlib.sha256(base).hexdigest()==chain50.CHAIN_SHA256,'物理模板不是原始 pl279')
    if not groups:return base
    # Copy settings, not nodes. Identical custom groups may share a copy;
    # they must never share the original ID with unrelated hair/tail groups.
    settings=bytearray();indices={};newids={}
    for group,(gravity,damping) in groups.items():
        setting=u32(base,944+112*group+16);key=(setting,gravity,damping)
        if key not in indices:
            record=bytearray(base[112+168*setting:280+168*setting])
            require(setting<4 and u32(record,24)==setting and u64(record,0)==0,'不支持的物理设置记录')
            number=indices[key]=4+len(indices);struct.pack_into('<I',record,24,number)
            for off in (36,56,60,68,72):
                scale=gravity if off==36 else damping
                struct.pack_into('<f',record,off,f32(record,off)*scale/100.)
            settings.extend(record)
        newids[group]=indices[key]
    settings.extend(bytes(-len(settings)%16));shift=len(settings)
    out=bytearray(base[:784]+settings+base[784:]);out[73]=4+len(indices)
    for off in (24,40,48,64):struct.pack_into('<Q',out,off,u64(base,off)+shift)
    for group in range(33):
        old=944+112*group;new=old+shift
        for off in (0,8,104):struct.pack_into('<Q',out,new+off,u64(base,old+off)+shift)
        if group in newids:struct.pack_into('<I',out,new+16,newids[group])
    return bytes(out)

def audit(base,actual,groups):
    # Independently traverse the file. Check every unchanged byte by
    # reversing relocation and compare each derived float with its recipe.
    require(isinstance(actual,bytes) and len(actual)>=13000,'缺失 CHAIN48')
    count=actual[73];delta=((168*(count-4)+15)//16)*16
    require(4<=count<=37 and len(actual)==13000+delta and actual[72]==33,'CHAIN48 表尺寸异常')
    table=u64(actual,40);require(table==944+delta and u64(actual,56)==112,'CHAIN48 设置区异常')
    require(not any(actual[112+168*count:784+delta]),'CHAIN48 填充异常')
    restore=bytearray(actual[:784]+actual[784+delta:]);restore[73]=4
    for offset in (24,40,48,64):
        require(u64(actual,offset)==u64(base,offset)+delta,'CHAIN48 全局指针错误')
        restore[offset:offset+8]=base[offset:offset+8]
    used=set();cursor=table+112*33
    for gid in range(33):
        slot=table+112*gid;src=slot-delta;sid=u32(actual,slot+16);original=u32(base,src+16)
        end=cursor+32+80*u32(actual,slot+20)
        for off,pos in [(0,cursor),(8,cursor+32),(104,end)]:
            require(u64(actual,slot+off)==pos,'CHAIN48 链表指针错误')
            restore[src+off:src+off+8]=base[src+off:src+off+8]
        cursor=end
        if gid not in groups:
            require(sid==original,'未选链的设置发生变化');continue
        require(4<=sid<count,'自定义设置与原设置未隔离');used.add(sid)
        restore[src+16:src+20]=base[src+16:src+20]
        offset=112+sid*168;old=112+original*168;g,d=groups[gid]
        for i in range(0,168,4):
            expected=base[old+i:old+i+4]
            if i==24:expected=struct.pack('<I',sid)
            if i in (36,56,60,68,72):expected=struct.pack('<f',f32(base,old+i)*(g if i==36 else d)/100)
            require(actual[offset+i:offset+i+4]==expected,'链参数回读不一致')
    require(used==set(range(4,count)) and cursor==u64(actual,64) and restore==base,'物理链拓扑或未授权区域有变化')

def install(assets,rows,plan,status):
    groups=options(rows,plan['assignments']);key='f_wst279.chain.48'
    if not groups:return
    src=assets[key];dst=derive(src,groups);audit(src,dst,groups);assets[key]=dst
    status['chain_settings']=[dict(group=k,gravity=v[0],damping=v[1]) for k,v in groups.items()]

def check_assets(root,assets,blobs,prefix):
    rows=json.loads((Path(root)/'source_skeleton.json').read_bytes())['bones']
    assignments=json.loads((Path(root)/'physics_report.json').read_bytes())['plan']['assignments']
    groups=options(rows,assignments);key='f_wst279.chain.48'
    if groups:
        audit(assets[key],blobs.get(prefix+key),groups)
        assets=dict(assets);assets[key]=derive(assets[key],groups)
    return assets
