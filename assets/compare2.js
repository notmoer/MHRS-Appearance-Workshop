'use strict';
(()=>{
 const names={bend:'弯腰',squat:'下蹲',roll:'翻滚'};
 let pose='squat';
 function el(p,t,text,c=''){const v=document.createElement(t);v.className=c;v.textContent=text;p.appendChild(v);return v}
 const pct=x=>(100*x).toFixed(2)+'%';
 window.compareMotion2=(s,back)=>{
  const card=document.getElementById('motionCard');card.textContent='';card.hidden=true;
  if(!s.motion?.after||!/^job-[a-f0-9]{32}$/.test(s.picture||''))return;
  card.hidden=false;
  const menu=el(card,'div','','poseMenu');el(menu,'strong','看动作');
  for(const [key,title] of Object.entries(names)){
   const b=el(menu,'button',title,key===pose?'primary':'soft');b.onclick=()=>{pose=key;window.compareMotion2(s,back)};
  }
  const pair=el(card,'div','','motionPair');
  const tip=el(card,'div',s.changed?'这是上次制作结果，重新制作后可定位骨骼。':'点红区查看关联骨骼 · 空心圈表示被遮挡。','motionNote');
  const action=el(card,'button','定位关联骨骼','primary');action.hidden=true;
  for(const [step,title] of [['before','首轮试算'],['after','最终试算']]){
   const d=s.motion[step][pose],p=el(pair,'div','');
   el(p,'b',title);const view=el(p,'div','','poseImage');
   const image=el(view,'img','');image.src=`motion/${s.picture}/${step}-${pose}.png`;image.alt=names[pose]+title;
   el(p,'div','平均变形 '+pct(d.mean));
   if(s.changed||!d.hotspots?.length)continue;
   view.onclick=event=>{
    const box=view.getBoundingClientRect(),x=(event.clientX-box.left)/box.width*100,y=(event.clientY-box.top)/box.height*100;
    const dist=h=>Math.hypot(x-h.x,y-h.y),hit=d.hotspots.reduce((a,b)=>dist(a)<dist(b)?a:b);
    if(dist(hit)>14){tip.textContent='请点图中的红区或标记圈。';action.hidden=true;return}
    const stable=Bones.active().map(b=>b.id).sort((a,b)=>a-b);
    const tags=hit.bones.map(i=>stable[i]).filter(Number.isInteger);
    if(!tags.length){tip.textContent='模型还未就绪，稍后重试。';return}
    tip.textContent=`${title} · 局部变形 ${pct(hit.error)} · `+tags.map(i=>'#'+i).join('、');
    action.hidden=false;action.onclick=()=>{back();window.motionLocate(hit.bones)};
   };
  }
  el(card,'small','红色表示相对静止姿态的边长变化，不代表一定穿模。离线试算，不模拟游戏碰撞。');
 };
})();
