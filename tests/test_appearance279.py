"""Optional local integration fixture: python3 -B tests/test_appearance279.py SAMPLE.pak DEST."""
from pathlib import Path
import hashlib, io, json, shutil, struct, subprocess, sys, zipfile
import numpy as np
from PIL import Image

HOME=Path(__file__).resolve().parents[1]/'backend'
sys.path[:0]=[str(HOME),str(HOME/'engine_data/switch/scripts')]
import appearance279,edit279,meshio279,pak_io,texpreview

def test_fixture(pak,out):
    raw=pak.read_bytes();digest=hashlib.sha256(raw).hexdigest()
    assert digest=='7f771dd2a41748d37ca011e02f8a2e09c0d13ec7f4e298657147c80eb7d39781'
    out.mkdir();base='natives/NSW/player/mod/f/pl279/'
    loc=[base+'f_'+p+'279.mesh.2109148288' for p in ('arm','leg','helm','wst','body')]
    loc.extend([base+'f_shadow.mesh.2109148288',base+'f_wst279.mdf2.23',base+'f_helm279.user.2'])
    allfiles={pak_io.path_hash(p):p for p in loc};items=[]
    for i in range(43):
        key,pos,n,_,flags,_=struct.unpack_from('<6Q',raw,16+48*i);assert flags&15==0
        data=raw[pos:pos+n];items.append((key,data))
        if data.startswith(b'MDF\0'):
            assert len(appearance279.mdf(data))==7
            for j in range(7):
                off=16+80*j;tex=struct.unpack_from('<Q',data,off+48)[0]
                for slot in range(struct.unpack_from('<I',data,off+20)[0]):
                    p=struct.unpack_from('<Q',data,tex+32*slot+16)[0]
                    ref=data[p:].decode('utf-16le',errors='ignore').split('\0')[0]
                    path='natives/NSW/'+ref+'.28';allfiles[pak_io.path_hash(path)]=path
    decoded=0
    for k,payload in items:
        if payload.startswith(b'TEX\0'):
            im=Image.open(io.BytesIO(texpreview.decode(payload)));im.load();decoded+=1
    assert decoded==35;print('TEX decoded:',decoded)
    with zipfile.ZipFile(out/'loose.zip','x',zipfile.ZIP_DEFLATED) as loose:
        for k,payload in items:
            if k in allfiles:loose.writestr('Mod/romfs/'+allfiles[k],payload)
        print('verified full file paths:',len(loose.namelist()));assert len(loose.namelist())==43
    with zipfile.ZipFile(out/'wrapped.zip','x',zipfile.ZIP_DEFLATED) as wrapped:wrapped.writestr('romfs/patch.pak',raw)
    java=out/'Check.java';java.write_text('''package studio.zhapi.atelier;
    import java.io.*; class Check{public static void main(String[] args)throws Exception{
    Pack p=new Pack(new File(args[0])); if(!p.preferredNative.equals("mesh_005.pmx"))throw new IOException();
    for(String m:p.models){p.select(m);boolean body=m.equals(p.preferredNative);
    if(p.missing!=0||p.nativeMatched!=(body?1:0)||p.nativeTextures!=p.refs.size()||p.linked.size()!=(body?1:0))throw new IOException(m);}
    System.out.println("PASS Java Pack: 6 models, linked body, no false matches");}}''')
    subprocess.run(['javac','-d',str(out),str(HOME.parent/'src/Pack.java'),str(java)],check=True)
    primary=None
    for case,src in [('pak',pak),('loose',out/'loose.zip'),('nested',out/'wrapped.zip')]:
        folder=out/case;folder.mkdir();origin=folder/'origin.bin';shutil.copyfile(src,origin);preview=folder/'source.zip'
        def run(kind,source,dest,platform='switch'):
            return edit279.process(str(HOME),'',str(source),platform,'mesh_005.pmx','{}',kind,str(dest))
        assert run('import',origin,preview).startswith('6 ')
        subprocess.run(['java','-cp',str(out),'studio.zhapi.atelier.Check',str(preview)],check=True)
        with zipfile.ZipFile(preview) as z:
            assert z.testzip() is None
            info=json.loads(z.read('mesh-preview.json'));assert info['textures'] and not info['warnings']
            models=info['models'];assert [m['matched'] for m in models]==[0,0,0,0,1,0]
            rec=models[4];assert rec['vertices']==61744 and rec['bones']==182
            png=z.read(rec['links'][0]);assert Image.open(io.BytesIO(png)).size==(1024,1024)
            if primary is None:primary=png
            assert primary==png and rec['links'][0].encode() in z.read(rec['path'])
        if case=='nested':continue
        platform='switch' if case=='pak' else 'pc'
        for kind in ('nativebones','nativeall'):
            dest=folder/(kind+'.zip');print(case,run(kind,preview,dest,platform));expected=6 if kind=='nativeall' else 1
            with zipfile.ZipFile(dest) as z:
                report=json.loads(z.read('report.json'));assert z.testzip() is None and report['succeeded']==expected and not report['failed'] and not report['writeback']
                assert len(z.namelist())==2+2*expected
                for model in report['models']:
                    prefix=model['folder']+'/';mapping=json.loads(z.read(prefix+'bone_map.json'))
                    with np.load(io.BytesIO(z.read(prefix+'weights.npz')),allow_pickle=False) as weights:
                        w=weights['weights'];j=weights['joints'];s=weights['source_skin8'];idx=weights['lod0_ids'];assert w.shape==j.shape==(model['vertices'],8) and w.dtype==j.dtype==np.uint8
                        assert (w.sum(1)==255).all() and ((w>0).sum(1)<=6).all() and j.max()<len(weights['skin_to_full'])
                        assert len(mapping['bones'])==len(weights['parents']) and np.array_equal(s[idx],np.hstack([weights['original_joints'],weights['original_weights']]))
                        assert weights['world_bind'].shape==(len(mapping['bones']),4,4)
                        assert np.isfinite(weights['world_bind']).all()
        assert src.read_bytes()==origin.read_bytes()
    assert hashlib.sha256(pak.read_bytes()).hexdigest()==digest
    print('PASS PAK/loose ZIP/nested PAK; native selected/all, original intact')

if __name__=='__main__':test_fixture(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
