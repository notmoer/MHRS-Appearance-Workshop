"""In-process Android adapter. Only packaged scripts enter sys.path."""
import contextlib, gc, io, json, os, shutil, sys, uuid, zipfile
from pathlib import Path, PurePosixPath
os.environ.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1')
sys.dont_write_bytecode=True

LABELS=dict(TEMPLATE='核对 pl279 模板',INPUT='读取模型和贴图',DECIMATE='计算网格预算',RIG='对齐骨架与蒙皮',PHYSICS='核对局部物理链',MATERIAL='转换材质与 BC7 贴图',SEARCH='分析动作与接缝',STAGE='写入模型网格',BONES='生成骨骼映射',VERIFY='回读成品 · 检查 11 姿态',BUNDLE='整理预览与报告',PUBLISH='核对成品哈希')
notify=lambda s:None
def stage(key):notify(LABELS.get(key,key))

def readback(verify,argv):
    # Same verifier, new mesh decoded from the written PAK and loose ZIP.
    from types import SimpleNamespace
    prev=sys.argv
    try:
        sys.argv=['verify_output.py',*argv]
        return SimpleNamespace(returncode=verify.main(),stderr='')
    finally:sys.argv=prev

def remove_modules():
    for name,mod in list(sys.modules.items()):
        if '/engine_data/' in str(getattr(mod,'__file__','')):sys.modules.pop(name,None)
    gc.collect()

def draft_view(sample,ref,files,out):
    # Render the nearest fit in memory; no unpublished mesh is saved.
    try:
        import diagnose,surface
        from mesh_v4 import V4Mesh
        from PIL import Image
        mesh=V4Mesh(sample[0]);mesh.source_vertices=sample[1]
        target=out/'draft.png'
        preview=diagnose.check([mesh],ref,surface.decode(files),target)
        if preview.get('preview_ok'):
            with Image.open(target) as pic:pic.verify()
            return True
    except Exception:pass
    return False

def input_view(inp,selection,out):
    # Quick diagnostic silhouette of the edited PMX, never a published asset.
    import tempfile,numpy as np,pmx_parse
    from PIL import Image,ImageDraw
    with tempfile.TemporaryDirectory(dir=out) as work:
        path=inp
        if inp.suffix.lower()=='.zip':
            with zipfile.ZipFile(inp) as z:
                rec=next(i for i in z.infolist() if i.filename.replace('\\','/')==selection)
                if rec.file_size>100*1024**2:return None
                path=Path(work)/'input.pmx'
                with z.open(rec) as src,path.open('wb') as dst:shutil.copyfileobj(src,dst,131072)
        d=pmx_parse.parse(path)[0]
        pos=np.asarray(d['positions']).reshape(-1,3);faces=np.asarray(d['faces']).reshape(-1,3)
        if not len(faces) or len(faces)>400000 or not np.isfinite(pos).all():return None
        pos=pos-pos.min(0);pos-=pos.max(0)/2
        im=Image.new('RGB',(880,560),'#111b25');pen=ImageDraw.Draw(im)
        scale=min(498/max(np.ptp(pos[:,1]),.0001),400/max(np.ptp(pos[:,0]),np.ptp(pos[:,2]),.0001))
        for x,z,c in [(0,2,220),(2,0,660)]:
            xy=np.column_stack([c+pos[:,x]*scale,280-pos[:,1]*scale]).astype(int)
            points=xy[faces];a=points[:,1]-points[:,0];b=points[:,2]-points[:,0]
            area=np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0]);depth=pos[:,z][faces].mean(1)
            shade=(depth-depth.min())/max(np.ptp(depth),.0001)
            for i in np.argsort(depth):
                if area[i]:
                    t=int(95*shade[i]);pen.polygon(points[i].reshape(-1).tolist(),fill=(35+t,101+t,114+t))
        target=out/'input-preview.png';im.save(target);return str(target)

def explain(details):
    actions={'bend':'弯腰','turn':'转身','squat':'下蹲','run':'奔跑','roll':'翻滚','draw':'拔刀','slash':'挥砍','sheathe':'收刀','cross_arms':'交叉手臂','arm_raise':'抬臂'}
    msg=['动作变形超出基线，可能出现拉伸或穿模。']
    for k,p in details['poses'].items():
        idx=p.get('worst_material');m=next((v.get('name','') for v in p.get('contributors',[]) if v.get('index')==idx),'')
        msg.append(f'{actions.get(k,k)} · 材质 #{idx} {m}')
    return '\n'.join(msg)+'\n请检查以上部位的蒙皮及接缝。'

region2={}

def apply_area(data,trace,selection):
    if not region2:return
    import numpy as np
    size=len(data['weights']);vi=data.get('_motion_vertices');values=np.full(size,100,np.uint8)
    if vi is not None:
        for i,old in enumerate(vi):values[i]=region2.get(str(int(old)),100)
    else:
        for key,v in region2.items():
            if int(key)>=size:raise ValueError('区域与模型不匹配，请重画区域')
            values[int(key)]=v
    trace['area']=values
    selection['region_used']=int(np.count_nonzero(values[np.unique(trace['vertex'])]!=100))

def compare_motion(first,last,ref,data,out,doc):
    try:
        import poses2
        notify('生成弯腰、下蹲和翻滚对照…')
        before=poses2.snapshot(*first,ref,data)
        after=poses2.snapshot(*last,ref,data) if first[0] is not last[0] else before
        poses2.save(before,after,out)
    except Exception as e:doc['comparison_error']=str(e)[:240]

def run(home,lib,source,platform,mode,quality,selection,effects,listener):
    global notify
    notify=listener.accept
    args=sys.argv;paths=sys.path[:];savein=sys.stdin;risks=[];out=None
    os.environ.pop('ATELIER279_FX',None)
    try:
        os.environ['MHRS_SPATIAL_LIB']=lib
        if platform not in ('pc','switch') or mode not in ('1','3') or quality not in ('low','balanced','high'):raise ValueError('请先选择平台、制作方式和画质')
        fx=json.loads(effects or '{}') if mode=='1' else {}
        if not isinstance(fx,dict):raise ValueError('骨骼效果无效，请回工作台检查。')
        global region2
        region2=fx.pop('_region',{})
        if not isinstance(region2,dict) or len(region2)>60000 or any(not i.isdecimal() or len(i)>8 or type(v)!=int or not 0<=v<=100 for i,v in region2.items()):raise ValueError('区域笔刷超限或数据不正确，请检查工程。')
        import tune279
        for k,v in fx.items():
            if isinstance(v,dict):tune279.parameters(v.get('params'));v=v.get('part')
            if not k.isdecimal() or v not in ('hair','skirt','breast'):raise ValueError('骨骼效果无效，请回工作台检查。')
        if mode=='1' and not fx:
            mode='3';risks.append('未指定动态骨骼，本次按静态制作。需要摆动时，请在「骨骼编辑」选骨并应用效果。')
        if fx:os.environ['ATELIER279_FX']=json.dumps(fx)
        inp=Path(source).resolve(strict=True);root=Path(home).resolve()/'engine_data'/platform
        if not inp.is_file() or inp.suffix.lower() not in ('.zip','.pmx'):raise ValueError('请选择 PMX 或包含贴图的 ZIP')
        out=inp.parent/('job-'+uuid.uuid4().hex)
        notify('检查输入文件与可用空间')
        remove_modules();sys.path.insert(0,str(root/'scripts'))
        from core.archive import inspect_zip
        size=inp.stat().st_size
        if inp.suffix.lower()=='.zip':
            index=inspect_zip(inp,max_total=2*1024**3,max_single=512*1024**2)
            if not index['ok']:raise ValueError('压缩包检查失败：'+'；'.join(index['issues'][:2]))
            size=index['total_size']
            names=[PurePosixPath(i['name'].replace('\\','/')) for i in index['entries']]
            models=sorted(str(n) for n in names if n.suffix.lower()=='.pmx' and '__MACOSX' not in n.parts and not n.name.startswith('._'))
            if not models:raise ValueError('ZIP 中没有 PMX 主模型，请勿嵌套压缩包')
            if selection and selection not in models:raise ValueError('选择的模型已不存在')
            if len(models)>1 and not selection:return json.dumps(dict(status='select',models=models))
        if shutil.disk_usage(inp.parent).free<size+768*1024**2:raise ValueError('剩余空间不足，请清理后再试')
        sys.stdin=io.StringIO('')
        sys.argv=['run_pipeline.py','--motion-risk','--max-trials','8','--choice',mode,'--quality',quality,'--input',str(inp),'--out',str(out),'--template',str(root/'template')]
        if mode=='1':sys.argv+=['--chain-backend','builtin']
        if selection:sys.argv+=['--select='+selection]
        if mode=='1':sys.argv+=['--seam-action','export']
        import run_pipeline
        with contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            code=run_pipeline.main()
        pr=out/'pipeline_report.json'
        if not pr.is_file():raise ValueError('未生成制作报告，请检查模型和制作选项')
        a=json.loads(pr.read_bytes());leg=a.get('leg_review') or {}
        control=a.get('control_repair') or {}
        if control.get('blocked'):
            first=control['rejected'][0]
            risks.append(f"操作中心：{control['blocked']} 个顶点无法安全修复。顶点 {first['vertex']}：{first['reason']}。请在「权重修复」核对。")
        bound=a.get('workbench_physics') or {}
        if bound.get('chain_settings'):risks.append('已独立写入自定义重力／阻尼。离线检查不能模拟游戏物理，请先单独试穿。')
        for item in bound.get('unavailable',[])[:10]:
            risks.append('骨骼 #'+str(item.get('source'))+' 未生效：'+str(item.get('reason','未匹配')))
        if leg.get('status') in ('EXPORT_UNVERIFIED','SKIPPED','UNRESOLVED'):
            risks.append((leg.get('reason') or '双侧腿缝未完整验证')+'。腿部接缝可能错位，建议实机检查下蹲与翻滚。')
        if (a.get('leg_collision') or {}).get('status')=='REVIEW_REQUIRED':risks.append('腿部碰撞需复查，裙摆可能穿模。')
        risk=(code==5 and a.get('stage')=='RISK_EXPORT' and a.get('risk_export') is True
              and a.get('ok') is False and a.get('publishable') is False)
        if not risk and (code!=0 or not (a['ok'] and a['publishable'] and a['stage']=='PUBLISH')):
            message=str(a.get('error') or '离线验收未通过')[:500]+'\n'+str(a.get('suggestion') or '')[:240]
            if (out/'repair_report.json').is_file():
                details=json.loads((out/'repair_report.json').read_bytes()).get('best_diagnostic') or {}
                if details.get('poses'):
                    if a['stage']=='SEARCH':message=explain(details)
            picture=None;draft=False
            try:
                from PIL import Image
                for name in ('draft.png','preview.png'):
                    if not (out/name).is_file():continue
                    with Image.open(out/name) as img:img.verify()
                    picture=str(out/name);draft=True;break
            except Exception:pass
            if draft:risks.append('下图是本次试算效果，未通过全部验收，不能作为可安装成品。')
            else:
                try:picture=input_view(inp,selection,out)
                except Exception:pass
            with zipfile.ZipFile(out/'Reports.zip','x',zipfile.ZIP_DEFLATED) as z:
                for p in [pr,out/'verification.json',out/'repair_report.json',out/'diagnosis.json',out/'bone_map.json',out/'draft.png',out/'input-preview.png',out/'preview.png']:
                    if p.is_file():z.write(p,p.name)
            return json.dumps(dict(status='error',message=message,preview=picture or '',previewOnly=bool(picture) and not draft,draft=draft,risks=risks,report=str(out/'Reports.zip')))
        vr=out/'verification.json';ver=json.loads(vr.read_bytes());diag=ver['diagnostics']
        failed={k:p for k,p in diag['poses'].items() if not p['ok']}
        if len(diag['poses'])!=11:raise ValueError('姿态回读不完整')
        if risk:
            if not failed or ver['gate']['publishable'] is not False or ver['gate'].get('motion_only_failure') is not True or diag['poses_ok']:raise ValueError('未通过状态与回读不一致')
            risks.append('动作验证未通过，可能出现拉伸或穿模。导出文件名将标注「未通过」。')
        elif not (ver['ok'] and ver['gate']['publishable'] and diag['poses_ok'] and not failed):raise ValueError('回读验收未通过')
        candidate=out/('risk' if risk else 'candidate')
        def single(pattern):
            item,=candidate.glob(pattern)
            if not item.is_file() or item.stat().st_size<=0:raise ValueError('缺少交付文件')
            return str(item)
        text=('Switch / NSW' if platform=='switch' else 'PC / STM')+'  ·  '+format(ver['triangles'],',')+f' 面\n{11-len(failed)}/11 姿态通过 · 未实机验证'
        if control.get('repaired'):
            text+=f"\n操作中心 · 已按原有骨骼比例修复 {control['repaired']} 个顶点（未改原模型）"
        if risk:
            labels={'turn':'转身','bend':'弯腰','squat':'下蹲','run':'奔跑','roll':'翻滚','slash':'挥砍','draw':'拔刀','sheathe':'收刀'}
            text+='\n未通过：'+'、'.join(labels.get(k,k) for k in failed)
            details=json.loads((out/'repair_report.json').read_bytes()).get('best_diagnostic') or {}
            for k,p in details.get('poses',{}).items():
                if k in failed and 'worst_material' in p:text+=f"\n{labels.get(k,k)} · 材质 #{p['worst_material']}"
        if fx:text+=f"\n工作台物理 · 生效 {bound.get('applied',0)} / 指定 {len(fx)} 根骨骼"
        if diag.get('skirt_bake'):
            b=diag['skirt_bake'];text+=f"\n裙腿交叉面：{b['before']} → {b['after']} 对"
        motion=None;images=[out/(step+'-'+pose+'.png') for step in ('before','after') for pose in ('bend','squat','roll')]
        if (out/'motion.json').is_file() and all(p.is_file() for p in images):
            motion=json.loads((out/'motion.json').read_bytes())
        else:risks.append('本次动作对照图未生成，可查看姿态指标。')
        if region2 and fx:text+=f"\n区域笔刷 · {bound.get('region_used',0)} 个带权顶点应用局部强度"
        with zipfile.ZipFile(out/'Reports.zip','x',zipfile.ZIP_DEFLATED) as z:
            for p in [pr,vr,out/'repair_report.json',out/'diagnosis.json',out/'bone_map.json',out/'preview.png',out/'motion.json',*images]:
                if p.is_file():z.write(p,p.name)
        return json.dumps(dict(status='risk' if risk else 'ok',message=text,risks=risks,motion=motion,
                               physicsHits=bound.get('sources') if fx else None,
                               pak=single('*.pak'),zip=single('*.zip'),bundle=single('delivery/*.zip'),preview=str(out/'preview.png'),report=str(out/'Reports.zip')))
    except (Exception,SystemExit) as ex:
        error=dict(status='error',message=f'{type(ex).__name__}: {ex}'[:480],risks=risks)
        if out and (out/'pipeline_report.json').is_file():error['report']=str(out/'pipeline_report.json')
        return json.dumps(error)
    finally:
        os.environ.pop('ATELIER279_FX',None);notify=lambda s:None;region2={}
        sys.argv=args;sys.path[:]=paths;sys.stdin=savein;remove_modules()
