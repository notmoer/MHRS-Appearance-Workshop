'use strict';
(()=>{
 let request=0,pending=null;
 const defaults={strength:100,root:0,curve:100,gravity:100,damping:100};
 window.chainAnswer7=(id,result)=>{if(pending&&pending.id===id)pending.finish(result)};
 function scan(bones){
  if(pending)throw Error('正在核对物理链，请稍候');
  const json=JSON.stringify({bones});if(json.length>1500000)throw Error('编辑内容过大，请先保存工程。');
  return new Promise((resolve,reject)=>{
   const id=++request,timeout=setTimeout(()=>window.chainAnswer7(id,'同链检查超时，未保存。请稍后重试。'),90000);
   pending={id,finish(result){clearTimeout(timeout);pending=null;if(Array.isArray(result))resolve(result);else reject(Error(String(result).slice(0,220)))}};
   try{Project279.groups(json,id)}catch(e){window.chainAnswer7(id,'未能调用本地物理链检查')}
  });
 }
 function changes(next,targets,groups){
  const selected=new Set(targets),changes=[];
  for(const {group,ids} of groups){
   const chosen=ids.filter(i=>selected.has(i));if(!chosen.length)continue;
   const params=next.custom[chosen[0]]||defaults;
   for(const i of ids){
    if(selected.has(i))continue;
    const old=next.custom[i]||defaults;
    if(old.gravity===params.gravity&&old.damping===params.damping)continue;
    changes.push({group,id:i,old,gravity:params.gravity,damping:params.damping});
   }
  }
  return changes;
 }
 function ask(items){return new Promise(resolve=>{
  const names=new Map(Bones.active().map(b=>[b.id,b.name]));
  const put=(p,t,text,cls='')=>{const e=document.createElement(t);e.textContent=text;e.className=cls;p.appendChild(e);return e};
  const cover=put(document.body,'div','','chain-cover');cover.style.cssText='position:fixed;inset:0;background:#050a10c9;display:grid;place-items:center;z-index:9999;';
  const card=put(cover,'div','');card.style.cssText='width:min(91vw,510px);max-height:91vh;border:1px solid #465563;background:#16222d;padding:15px;border-radius:14px;display:flex;flex-direction:column;gap:9px;box-sizing:border-box';
  put(card,'strong','同一物理链 · 另有 '+items.length+' 根骨骼会改变');
  put(card,'div','只同步重力和阻尼。其他骨骼的强度、根部固定和过渡不变。').style.color='var(--muted)';
  const list=put(card,'div','');list.style.cssText='overflow:auto;min-height:38px;line-height:1.7';
  for(const c of items){put(list,'b',`链 ${c.group}  /  #${c.id} ${names.get(c.id)||''}`);put(list,'div',`重力 ${c.old.gravity}% → ${c.gravity}%　阻尼 ${c.old.damping}% → ${c.damping}%`).style.color='var(--mint)'}
  const footer=put(card,'div','');footer.style.cssText='display:flex;gap:10px;justify-content:flex-end';
  const done=ok=>{window.closeChain7=null;cover.remove();resolve(ok)};
  put(footer,'button','取消','soft').onclick=()=>done(false);put(footer,'button','确认同步','primary').onclick=()=>done(true);window.closeChain7=()=>done(false);
 })}
 window.confirmChain7=async(next,targets,confirm,cancel)=>{
  const enabled=Object.keys(next.physics).filter(i=>['skirt','hair','breast'].includes(next.physics[i])&&!next.deleted?.includes(+i));
  if(enabled.length<2||!enabled.some(i=>{const p=next.custom[i];return p&&(p.gravity!==100||p.damping!==100)})){confirm(next);return}
  const todo=changes(next,targets,await scan(next));
  if(todo.length){
   if(!(await ask(todo))){cancel('已取消，同链骨骼均未修改');return}
   for(const c of todo)next.custom[c.id]={...c.old,gravity:c.gravity,damping:c.damping};
  }
  confirm(next);
 };
})();
