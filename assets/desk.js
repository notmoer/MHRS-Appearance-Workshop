'use strict';
(()=>{
const $=id=>document.getElementById(id),put=(p,t,txt,cls)=>{const x=document.createElement(t);if(txt!=null)x.textContent=txt;if(cls)x.className=cls;p.appendChild(x);return x},clear=p=>{p.textContent=''},say=(id,value)=>$(id).textContent=value;
const leaf=s=>s.split(/[\\/]/).pop(),act=(p,label,a,cls)=>{const x=put(p,'a',label,cls);x.href='action/'+a;return x};
let doc={},data=null,tab=0,module=0,img=-1,ns=true,order='012',banner=true,loaded=false,q='';
const labels=['模型概览','网格部件','骨骼编辑','材质处理','贴图引用','贴图匹配'],groups=['模型结构','外观资源','工程检查'],members=[[0,1,2],[3,4],[5]],icons=['▦','△','◇','▱','▧','↗'];
const matches=s=>!q||String(s).toLowerCase().includes(q);
function fold(parent,label,n){const t=put(parent,'details');t.open=true;const h=put(t,'summary',label);put(h,'small',n);return put(t,'div',null,'children')}
function hide(){for(const id of ['nav','outline'])$(id).classList.remove('drawer');$('shade').hidden=true}
for(const [btn,id] of [['navOpen','nav'],['dirOpen','outline']])$(btn).onclick=()=>{hide();$(id).classList.add('drawer');$('shade').hidden=false};$('shade').onclick=hide;
const resizeStage=()=>requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
function setupWidth(){
 const bar=$('widthGrip'),bench=$('bench');let value=140,drag=null;
 function show(n){
  value=Math.max(120,Math.min(220,Math.round(n)));
  const label=value/10+'%';bench.style.setProperty('--dirWidth',label);
  bar.setAttribute('aria-valuenow',String(value/10));bar.setAttribute('aria-valuetext',label);
  bar.firstElementChild.textContent=label;
 }
 const save=()=>{window.DirectoryLayout?.saveWidth(value);resizeStage()};
 show(window.DirectoryLayout?.widthTenths()??140);
 bar.onpointerdown=e=>{
  if(drag||e.button!==0||e.isPrimary===false)return;
  e.preventDefault();bar.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,from:value,w:bench.clientWidth};bar.classList.add('dragging');
 };
 function move(e){if(drag&&drag.id===e.pointerId&&drag.w)show(drag.from+(e.clientX-drag.x)*1000/drag.w)}
 bar.onpointermove=move;
 bar.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;move(e);drag=null;bar.classList.remove('dragging');save()};
 bar.onpointercancel=bar.onlostpointercapture=e=>{if(drag&&drag.id===e.pointerId){show(drag.from);drag=null;bar.classList.remove('dragging');resizeStage()}};
 bar.onkeydown=e=>{const n={ArrowLeft:value-5,ArrowRight:value+5,Home:120,End:220,Enter:140}[e.key];if(n!=null){e.preventDefault();show(n);save()}};
}
setupWidth();
function tools(open,pulse=false){
 const dock=$('boneDock'),menu=$('boneMenu');
 if(open&&!data)return;
 $('viewer').classList.toggle('hasTools',open);$('detail').classList.toggle('boneEditor',open);
 menu.classList.toggle('active',open);menu.setAttribute('aria-expanded',String(open));menu.classList.remove('pulse');
 if(open){
  $('panel').hidden=true;
  if(dock.hidden){dock.hidden=false;Fx.panel($('boneTools'),2,data);dock.scrollTop=0}
  if(pulse){void menu.offsetWidth;menu.classList.add('pulse');menu.focus({preventScroll:true})}
 }else if(!dock.hidden){Bones.leave();clear($('boneTools'));dock.hidden=true}
 resizeStage();
}
function full(){const on=$('viewer').classList.toggle('full');if(!on){tools(false);$('panel').hidden=true}say('expand',on?'收起':'⛶ 全屏');resizeStage()}
function jumpBones(){
 if(!data)return;hide();if(!$('viewer').classList.contains('full'))full();tools(true,true);
}
$('boneMenu').onclick=()=>tools($('boneDock').hidden);
$('expand').onclick=full;
window.deskBack=()=>{if(!$('layoutEditor').hidden)cancelLayout();else if(!$('shade').hidden)hide();else if(!$('panel').hidden)$('panel').hidden=true;else if(!$('boneDock').hidden)tools(false);else if($('viewer').classList.contains('full'))full();else if(img>=0)selectImage(-1);else return false;return true};
let draft=[],savedPalette=window.DirectoryLayout?.palette?.()||'base';
function palette(value){
 const v=['dusk','milk'].includes(value)?value:'base';document.body.dataset.palette=v;
 for(const button of $('palettes').children)button.setAttribute('aria-pressed',String(button.dataset.choice===v));
}
palette(savedPalette);
function editLink(){$('saveLayout').href=`action/layout-${draft.join('')}-${Number($('density').checked)}-${Number($('first3d').checked)}-${document.body.dataset.palette}`}
for(const button of $('palettes').children)button.onclick=()=>{palette(button.dataset.choice);editLink()};
function sortEditor(){const p=$('sorter');clear(p);draft.forEach((i,k)=>{
 const row=put(p,'div',null,'editline');put(row,'span',(k+1)+'  '+groups[i]);
 for(const delta of [-1,1]){const to=k+delta,b=put(row,'button',delta<0?'↑':'↓');b.disabled=to<0||to>2;b.onclick=()=>{[draft[k],draft[to]]=[draft[to],draft[k]];sortEditor()}}
});editLink()}
function editLayout(reset){palette(reset?'base':savedPalette);draft=(reset?'012':order).split('');$('density').checked=!reset&&document.body.classList.contains('dense');$('first3d').checked=reset||banner;sortEditor();$('layoutEditor').hidden=false}
$('editLayout').onclick=()=>editLayout(false);$('defaults').onclick=()=>editLayout(true);$('density').onchange=$('first3d').onchange=editLink;
function cancelLayout(){palette(savedPalette);$('layoutEditor').hidden=true}
$('cancelLayout').onclick=cancelLayout;
$('saveLayout').onclick=()=>{savedPalette=document.body.dataset.palette;$('layoutEditor').hidden=true};
function node(p,name,icon,on,count,fn){const x=put(p,'button',null,'node'+(on?' on':''));put(x,'i',icon);put(x,'span',name);put(x,'small',on?'✓':count);x.onclick=fn;return x}
function selectImage(i){img=i;module=0;tab=0;$('group').selectedIndex=0;hide();refresh()}
function tree(){const p=$('tree'),old=p.scrollTop;clear(p);
 if(!doc.file){put(p,'div','尚未导入素材','msg');return}
 const scope=$('scope').selectedIndex;
 if(scope!==2){const folder=fold(p,'模型文件',doc.models.length);doc.models.forEach((s,i)=>{if(!matches(s))return;const a=act(folder,'','model-'+i,'node'+(s===doc.file&&img<0?' on':''));put(a,'i','◇');const title=put(a,'span',leaf(s));if(s!==leaf(s))put(title,'em',s);if(s===doc.file){put(a,'small',img<0?'✓':'');a.onclick=e=>{e.preventDefault();selectImage(-1)}}})}
 if(scope!==1){const folder=fold(p,'贴图文件',doc.images.length);doc.images.forEach((s,i)=>{if(matches(s))node(folder,leaf(s),'▧',img===i,'',()=>selectImage(i)).title=s})}
 act(p,'清除私有缓存','clear','msg');p.scrollTop=old;
}
function textureStatus(){
 if(!doc.file)return '待导入';
 if(doc.nativeMesh)return `贴图 ${doc.nativeTextures} 张 · ${doc.nativeMatched}/${doc.nativeParts} 部件`;
 return !doc.refs.length?'无贴图引用':doc.missing?'缺图 '+doc.missing:'贴图已齐';
}
function header(){const pic=img>=0,file=pic?doc.images[img]:doc.file;
 say('total',doc.file?(doc.models.length+doc.images.length)+' 个文件':'0');say('name',file?leaf(file):'新建外观');say('source',!pic&&doc.nativeMesh?'游戏 MESH · '+textureStatus():file||'导入 PMX、MESH、PAK 或 ZIP');
 say('badge',!doc.file?'':pic?'贴图':doc.nativeMesh?'游戏 MESH':textureStatus());$('badge').classList.toggle('warn',!pic&&(!!doc.missing||!!doc.nativeMesh&&doc.nativeMatched<doc.nativeParts));
 $('save').classList.toggle('disabled',!doc.file||!!doc.missing);$('save').title='导出当前模型工程包';
 const p=$('keys');clear(p);if(!doc.file)return;
 const fields=pic?[['类型',leaf(file).split('.').pop()],['模型引用',doc.linked.filter(v=>v===file).length]]:doc.nativeMesh?[['模型格式','MESH'],['预览大小',doc.size+' B'],['带图部件',doc.nativeMatched+' / '+doc.nativeParts],['使用贴图',doc.nativeTextures+' 张']]:[['模型格式','PMX '+doc.version],['文件大小',doc.size+' B'],['目标槽位','pl279'],['贴图关联',(doc.refs.length-doc.missing)+' / '+doc.refs.length]];
 fields.forEach(([k,v])=>put(put(p,'div',k),'span',v));
}
function outline(){const p=$('sections'),old=p.scrollTop;clear(p);say('num',img>=0?'1 个模块':'6 个模块');say('chips',textureStatus());
 const filter=$('group');filter.disabled=img>=0;
 if(img>=0){node(p,'贴图概览','▧',true,'',hide);return}
 const count=['',data?data.parts.length:'—',data?activeBones().length:'—',data?data.parts.length:'—',doc.refs?doc.refs.length:'—',doc.refs?(doc.refs.length-doc.missing)+'/'+doc.refs.length:'—'];
 for(const i of order.split('').map(Number)){
  if(filter.selectedIndex&&i!==filter.selectedIndex-1)continue;
  const dir=fold(p,groups[i],members[i].length);for(const j of members[i]){
   const item=node(dir,labels[j],j===2?'↗':icons[j],module===j,count[j],()=>{module=j;hide();if(j===2){tab=0;tabs()}outline();detail();if(j===2)jumpBones()});
   item.dataset.module=String(j);
   if(j===2){item.disabled=!data;item.title='进入全屏 3D 预览 · 骨骼编辑'}
  }
 }p.scrollTop=old;
}
function table(p,rows){const t=put(p,'div',null,'table');if(!rows.length){put(t,'div','暂无对应数据','msg');return}
 let at=0;function page(){const end=Math.min(rows.length,at+80);for(;at<end;at++){
 const [key,type,val,unit='',go]=rows[at],r=put(t,'button',null,'field');put(r,'span',key);put(r,'small',type);put(r,'code',val);put(r,'small',unit+' ›');r.onclick=go||(()=>r.classList.toggle('reveal'))}
 if(at<rows.length){let b=put(t,'button','显示更多 · '+at+'/'+rows.length);b.onclick=()=>{b.remove();page()}}}page()
}
function activeBones(){return data&&Bones.active?Bones.active():[]}
window.boneCountChanged=()=>{if(!data)return;const n=activeBones().length;say('stats',`${data.tri.length/3} 面 · ${data.parts.length} 部件 · ${n} 骨骼`);for(const b of $('sections').querySelectorAll('button.node')){if(b.querySelector('span')?.textContent===labels[2])b.querySelector('small').textContent=n}};
function detail(){const p=$('content');clear(p);$('detail').scrollTop=0;
 const pic=img>=0;const desc=pic?'贴图概览':labels[module];say('crumb',desc);$('viewer').hidden=pic;
 const editingBones=!!data&&!pic&&tab===0&&module===2;
 $('detail').classList.toggle('editing',!!data&&!pic&&tab===0&&module===3);
 const previewOnly=editingBones&&!data.boneError;
 $('detail').classList.toggle('bonesOnly',previewOnly);
 $('viewer').classList.toggle('emptyStage',!doc.file);$('startHere').hidden=!!doc.file;$('resume').hidden=!doc.resume;p.hidden=!doc.file||previewOnly;
 if(previewOnly){resizeStage();return}
 if(!doc.file)return;
 const file=pic?doc.images[img]:doc.file,parts=data?data.parts:[],bones=activeBones();
 let rows=[];const refs=()=>doc.refs.map((r,i)=>[r,'引用',doc.linked[i]||'未匹配',String(i)]);
 const kind=doc.nativeMesh?'MESH':'PMX';
 const byPart=part=>part.tex<0?(doc.nativeMesh?'使用材质色':'无贴图'):doc.linked[part.tex]||'未匹配';
 const show=n=>()=>{module=n;$('group').selectedIndex=0;outline();detail();if(n===2)jumpBones()};
 if(pic){const indices=new Set();doc.linked.forEach((v,i)=>{if(v===file)indices.add(i)});
  rows=tab===0?[['文件名','贴图',leaf(file)],['模型引用','计数',indices.size,'项']]:tab===1?parts.filter(v=>indices.has(v.tex)).map(v=>[v.name,'部件',doc.file,'']):[['文件路径','ZIP',file],['当前模型',kind,doc.file]];
  table(p,rows);const image=put(p,'img',null,'previewImg');image.alt='此格式不支持预览';image.src='image/'+img;return}
 switch(module){
 case 0:rows=tab===1?refs():[['顶点数量','整数',doc.vertices,'个'],['三角面数量','整数',data?data.tri.length/3:'—','面'],['网格部件','列表',data?parts.length:'—','项',show(1)],['骨骼节点','层级',data?bones.length:'—','根',show(2)]];break;
 case 1:case 3:rows=parts.map((v,i)=>[v.name,module===1?'网格':'材质',tab===1?byPart(v):module===1?v.size/3:'RGBA '+[...v.rgb,v.opacity].map(x=>x.toFixed(2)).join(' '),tab===1?'':module===1?'面':'#'+i]);break;
 case 2:{const names=new Map(bones.map(v=>[v.id,v.name]));rows=bones.map(v=>[v.name,tab===1?'父骨':'坐标',tab===1?(names.get(v.parent)||'根节点'):Array.from(v.point,n=>n.toFixed(2)).join(', '),'#'+v.id]);break}
 case 4:case 5:rows=tab===1?parts.map(v=>[v.name,'材质',byPart(v)]):refs();if(module===5)rows.sort((a,b)=>Number(b[2]==='未匹配')-Number(a[2]==='未匹配'));break;
 }
 if(tab===2)rows=[['当前模块','目录',desc],['模块记录','数量',module===0?1:rows.length,'项'],['模型来源',kind,file],['制作平台','工程',ns?'NS / NSW':'PC / STM'],['目标槽位','标识','pl279']];
 if(q&&module!==0)rows=rows.filter(a=>matches(a.join(' ')));
 if(data&&!pic&&tab===0&&module===3)Fx.panel(p,module,data);
 if(data&&!pic&&module===0&&tab===0){act(p,doc.nativeMesh?'另存原生 MESH':'另存原生 PMX',doc.nativeMesh?'mesh':'pmx','soft');put(p,'div',doc.nativeMesh?'LOD0 · 原生八槽权重与绑定骨架。未编辑的权重不变。':'保留原贴图路径。请将另存文件放在原模型同一目录。','msg')}
 if(doc.nativeMesh&&[0,4,5].includes(module)&&tab!==2)put(p,'div',`当前 MESH：${doc.nativeMatched}/${doc.nativeParts} 个部件匹配贴图，共使用 ${doc.nativeTextures} 张。`+(doc.nativeMatched<doc.nativeParts?'未匹配部件使用材质色。':''),'msg');
 if(!editingBones)table(p,rows);if(module===5)act(p,'查看全部关联明细','links','soft');
 if(data&&data.boneError&&module===2)put(p,'div','无法读取骨架数据','msg');
 if(innerHeight<540&&module===0&&tab===0&&banner)$('detail').scrollTop=$('viewer').offsetTop-$('detail').offsetTop-2;
 requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
}
function tabs(){Array.from(document.querySelectorAll('#tabs button:not(#dirOpen)')).forEach((b,i)=>{b.classList.toggle('on',tab===i);b.onclick=()=>{tab=i;tabs();detail()}})}
function refresh(){header();tree();outline();tabs();detail()}
window.deskFeatures={
 state:()=>({file:!!doc.file,resume:!!doc.resume,mesh:!!doc.nativeMesh,missing:doc.missing,model:!!data,bones:!!data?.bones?.length&&!data.boneError,parts:data?.parts?.length||0,images:doc.images?.length}),
 layout:()=>editLayout(false),
 visit(n,sub=0){
  hide();if($('viewer').classList.contains('full'))full();else tools(false);
  $('panel').hidden=true;
  if(n==null)return;
  img=-1;tab=sub;module=n;$('group').selectedIndex=0;refresh();
 },
  bones(i){if($('boneDock').hidden||!$('viewer').classList.contains('full')){this.visit(2);if(!$('viewer').classList.contains('full'))full();tools(true)}Bones.openTool(i)},
 drawer(id){if(!$(id).getClientRects().length){$(id).classList.add('drawer');$('shade').hidden=false}}
};
$('scope').onchange=tree;['全部模块',...groups].forEach(v=>put($('group'),'option',v));$('group').onchange=()=>{const n=$('group').selectedIndex;if(n)module=members[n-1][0];outline();detail()};
$('summary').open=innerHeight>550;
window.statusDesk=(platform,busy,done,title,compact,sort,cover)=>{
  ns=platform;order=sort;banner=cover;document.body.classList.toggle('dense',compact);$('wait').hidden=!busy;say('wait',busy?title:'');$('ns').classList.toggle('on',ns);$('pc').classList.toggle('on',!ns);say('save',done?'✓ 已导出':'↑ 工程 ZIP');if(loaded){outline();if(tab===2)detail()}
 };
 window.focusModel=()=>{if(img>=0)selectImage(-1);hide()};
 window.motionLocate=ids=>{
  if(!data||!data.bones.length)return false;
  const active=activeBones().map(b=>b.id).sort((a,b)=>a-b);
  const stable=ids.map(i=>active[i]).filter(Number.isInteger);if(!stable.length)return false;
  img=-1;tab=0;module=2;q='';$('search').value='';$('group').selectedIndex=0;hide();refresh();
  jumpBones();requestAnimationFrame(()=>Bones.locate(stable));return true;
 };
 window.inspectModel=d=>{data=d;$('boneMenu').disabled=false;outline();detail();window.boneCountChanged();say('visible',d.parts.length+' 个部件')};
window.resumeBonePanel=()=>{if($('detail').classList.contains('boneEditor'))detail()};
fetch('meta').then(r=>r.json()).then(v=>{doc=v;Fx.load(v.edit);loaded=true;refresh();if(doc.file)window.loadStage(doc.nativeMesh?doc.file:null)}).catch(e=>{refresh();put($('content'),'div','读取资源失败：'+e.message,'msg')});
})();
