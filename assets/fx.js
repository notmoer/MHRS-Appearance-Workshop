'use strict';
window.Fx=(()=>{
 let state,stage,pick=0,protection=null,checking=false;
 async function checkBones(){
   if(protection!==null||checking)return;
   checking=true;
   try{
     const res=await fetch('bone-protection');if(!res.ok)throw Error();
     const info=await res.json();if(!info||typeof info!=='object'||Array.isArray(info))throw Error();
     protection=info;if(document.getElementById('detail').classList.contains('boneEditor'))Bones.refresh();
   }catch(e){document.getElementById('state').textContent='未能核对骨骼依赖，原骨暂不可删除。重新进入骨骼编辑可重试。'}
   finally{checking=false}
 }
 function save(){
  const value=JSON.stringify(state);
  if(value.length>1500000||!window.Project279||!Project279.store(value)){
   document.getElementById('error').textContent='未能保存编辑，数据超限或空间不足';return false;
  }
  document.getElementById('save').textContent='↑ 工程 ZIP';if(window.boneCountChanged)window.boneCountChanged();return true;
 }
 function panel(p,n,data){
   if(n===2){Bones.panel(p);checkBones();return}
   const block=document.createElement('section');block.className='atelier-edit';p.appendChild(block);
   const title=document.createElement('strong');title.textContent='材质处理';block.appendChild(title);
   const sel=document.createElement('select');block.appendChild(sel);
   data.parts.forEach((m,k)=>sel.add(new Option(`${k+1} · ${m.name}`,k)));
   const work=document.createElement('div');block.appendChild(work);sel.value=pick;
   sel.onchange=()=>{pick=+sel.value;work.textContent='';paintMaterial(work,pick)};sel.onchange();
   const note=document.createElement('p');note.className='msg';note.textContent='改绑、基础调色与透明度用于制作；卡通、描边、自发光及电镀为实时预览效果。';block.appendChild(note);
 }
  return {protected:()=>protection,load(v){state=v||{};state.bones=state.bones||{};state.materials=state.materials||{}},data:()=>state,mesh:()=>stage&&stage.mesh,draw:()=>stage&&stage.draw(),save,panel,attach(s){stage=s;Brush7.init(s);Bones.init(s);refreshMaterials()}};
})();
