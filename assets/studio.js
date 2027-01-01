'use strict';
(()=>{
 const $=id=>document.getElementById(id), pages=Array.from($('pages').children);
 let page=0, state={mode:0,quality:1,platform:'NS',files:[]};
 function add(parent,tag,text,cls=''){
   const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.appendChild(el);return el;
 }
 function link(parent,text,action,cls='soft'){
   const a=add(parent,'a',text,cls);a.href='action/'+action;return a;
 }
 function mark(id,value){Array.from($(id).children).forEach((el,i)=>{el.classList.toggle('on',value===i);el.setAttribute('aria-pressed',String(i===value))})}
 let allNative=false;
 function scope(all){
   allNative=all;mark('nativeScope',all?1:0);
   $('nativeCalc').href=all?'action/nativeall':'action/nativebones';
 }
 Array.from($('nativeScope').children).forEach((b,i)=>b.onclick=()=>scope(i===1));
 function size(n){return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'}
 function exportsFor(s,actions){
   const labels=['PAK','散件 ZIP','完整合集','报告'];
   labels.forEach((label,i)=>{
      const n=Number((s.files||[])[i]),available=!!s.status&&(s.status==='ok'||s.status==='risk'||i===3)&&Number.isFinite(n)&&n>0;
     const text='导出 '+label;
     const btn=available?link(actions,text,'file-'+i,(i===0||i===3&&s.status!=='ok')?'primary':'soft'):add(actions,'button',text,'soft');
     if(!available)btn.disabled=true;
     add(btn,'small',available?size(n):'不可用');
   });
 }
 function preview(s){
   const area=$('resultPreview'),label=$('pictureLabel'),old=$('rendered');
   const picture=s.status&&typeof s.picture==='string'&&/^[a-z0-9_-]+$/i.test(s.picture)?s.picture:'';
   const input=s.previewOnly||s.draft||s.status!=='ok';
    const title=s.status==='risk'?'导出预览 · 动作未通过':s.previewOnly?'输入模型轮廓 · 非成品':s.draft?'试算制作效果 · 非成品':input?'诊断预览 · 非成品':'制作结果预览';
   const key=picture?picture+'|'+title:'';
   if(!s.reveal&&key&&key===old._previewKey&&!old.hidden)return;
   old.classList.remove('enlarged');old.hidden=true;old._previewKey='';
   old.onload=old.onerror=null;old.removeAttribute('src');
   area.hidden=!picture;label.textContent='';
   if(!picture)return;
   // Discard late image events from a previous job, even when the URL was reused.
   const img=document.createElement('img');img.id='rendered';img.hidden=true;img.alt=title;img._previewKey=key;
   old.replaceWith(img);label.textContent=title+' · 加载中…';label.classList.toggle('amber',input);
   img.onload=()=>{img.hidden=false;label.textContent=title+' · 点按放大'};
   img.onerror=()=>{img.hidden=true;label.textContent='预览图读取失败'};
   img.onclick=()=>img.classList.toggle('enlarged');
   img.src='picture/'+picture;
 }
 function paint(){
   const s=state,make=page===1,info=$('jobInfo'),actions=$('jobActions'),body=$('reportBody');
   info.textContent='';actions.textContent='';body.textContent='';
   $('phase').textContent=make?'外观制作':'结果导出';
   $('setup').hidden=!make;$('delivery').hidden=make;
   actions.classList.toggle('exports',!make);
   if(make){
     add(info,'b',s.ready?s.model:'尚未导入素材');
     add(info,'p',s.ready?s.platform+'  /  '+(s.mode===1?'工作台物理':s.mode===3?'静态':'待选方式')+'  /  '+['高清','均衡','快速'][s.quality]:'支持 PMX、MESH、PAK 或 ZIP');
     $('nativeTools').hidden=!(s.ready&&s.nativeMesh);
     if(!$('nativeTools').hidden){
       add(info,'p',`当前 MESH · ${s.nativeMatched}/${s.nativeParts} 个部件匹配贴图，共使用 ${s.nativeTextures} 张。`);
       $('nativeScope').children[1].textContent=`全部模型 (${s.nativeModelCount})`;
       scope(allNative);
     }
     mark('formats',s.platform==='NS'?0:1);mark('modes',s.mode===1?0:s.mode===3?1:-1);mark('qualities',s.quality);
     const n=Number.isInteger(s.fxCount)&&s.fxCount>=0?s.fxCount:null;
     $('hintMode').textContent=s.mode===1?'只使用「工作台 → 骨骼编辑 → 骨骼效果」指定的动态效果，未指定的骨骼按静态处理。':s.mode===3?'所有骨骼按静态处理，不使用工作台动态效果。':s.nativeMesh?'仅制作 pl279 外观时需要选择制作方式。':'请先选择制作方式。';
     $('fxCount').textContent=!s.ready?'':n===null?'工作台动态效果：暂无统计':'工作台动态效果：'+n+' 项'+(s.mode===1&&!n?' · 本次全部静态':'');
     $('hintQuality').textContent=['保留更多贴图细节，制作耗时和内存占用较高。','兼顾贴图质量与内存占用。','降低贴图开销，适合大模型试做。'][s.quality];
     $('issue').textContent=s.missing?'有 '+s.missing+' 项贴图未匹配，建议先回工作台检查。':'';
     if(!s.ready)link(actions,'↓ 导入素材','open','primary');
     else if(!s.mode)add(actions,'button',s.nativeMesh?'制作外观需选方式':'请先选制作方式','soft').disabled=true;
     else link(actions,s.status?'重新制作':'开始制作','make','primary');
     return;
   }
   exportsFor(s,actions);preview(s);window.compareMotion2(s,()=>go(0));
   const ok=s.status==='ok';
   const risks=Array.isArray(s.risks)?[...new Set(s.risks.filter(r=>typeof r==='string'&&r.trim()))]:[];
   body.classList.toggle('failed',!!s.status&&!ok);body.classList.toggle('warning',ok&&!!risks.length);
   if(!s.status){
     add(info,'b','暂无制作记录');add(body,'strong','等待制作');
     add(body,'p','在「外观制作」完成转换后，即可在这里查看预览、导出成品或报告。工作台的工程 ZIP 仅用于整理素材。');
     add(actions,'button','去制作 →','primary').onclick=()=>go(1);return;
   }
   add(info,'b',s.lastModel||s.model||'上次制作');add(info,'p',s.recipe||'');
    add(body,'strong',ok?(risks.length?'制作完成 · 请检查风险':'制作完成'):s.status==='risk'?'动作未通过 · 可导出':'制作中断 · 未生成完整文件',ok&&!risks.length?'mint':'amber');
   if(s.changed)add(body,'p','当前模型、参数或编辑已改变。以下是上一次制作的结果。','amber');
   if(!ok)add(body,'p',s.message||'制作未完成，请检查模型与参数后重试。','message');
   if(risks.length){
     const list=add(body,'ul','','riskList');
     risks.forEach(r=>add(list,'li',r));
   }
   if(ok&&s.message)add(body,'p',s.message,'message');
   if(!ok)add(actions,'button','返回制作','soft').onclick=()=>go(1);
 }
 function go(n){
    const was=page;page=n;window.focusModel();$('rendered').classList.remove('enlarged');
    if(n&&$('detail').classList.contains('boneEditor')){Brush7.leave();Bones.leave()}
    if(!n&&was&&window.resumeBonePanel)window.resumeBonePanel();
   pages.forEach((b,i)=>b.setAttribute('aria-selected',String(i===n)));
   $('studio').hidden=n===0;$('bench').classList.toggle('subpage',!!n);
   if(n){paint();if(was!==n||state.reveal){$('paper').scrollTop=0;$('rail').scrollTop=0}}
   else requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
 }
 pages.forEach((b,i)=>b.onclick=()=>go(i));
 const back=window.deskBack;
  window.deskBack=()=>{
    if(window.closeChain7){window.closeChain7();return true}
    if($('rendered').classList.contains('enlarged')){$('rendered').classList.remove('enlarged');return true}
   if(!$('layoutEditor').hidden||!$('shade').hidden)return back();
   if(page){go(0);return true}return back();
 };
 $('nav').addEventListener('click',e=>{if(page&&e.target.closest('.node'))go(0)},true);
  window.studioFeatures={go,state:()=>state};
 window.repairContext279=()=>JSON.stringify([state?.platform,state?.model]);
 window.physicsReport=()=>{
   const s=state;
   if(!s.ready||!s.status)return {hint:'请先用工作台物理制作。'};
   if(s.changed||s.model!==s.lastModel)return {hint:'模型、参数或编辑已改变，请重新制作。'};
   if(!['ok','risk'].includes(s.status))return {hint:'本次制作未完成，无成品命中数据。'};
   if(s.mode!==1||!s.fxCount)return {hint:'本次为静态制作，无动态骨。'};
   if(!Array.isArray(s.physicsHits))return {hint:'没有可核对的命中明细，请重新制作。'};
   return {hits:s.physicsHits,risk:s.status==='risk'};
 };
 window.statusStudio=s=>{if(!s.nativeMesh||s.model!==state.model)allNative=false;state={...s};pages[2].classList.toggle('available',!!s.status);if(s.reveal){go(2);state.reveal=false}else if(page)paint();else window.Region2?.refreshReport?.()};
 let timer=0;
 window.showWork=(msg)=>{clearInterval(timer);const t=Date.now(),paintTime=()=>{$('wait').textContent=msg+'  ·  '+Math.floor((Date.now()-t)/1000)+' 秒'};paintTime();timer=setInterval(()=>{if($('wait').hidden)clearInterval(timer);else paintTime()},1000)};
})();
