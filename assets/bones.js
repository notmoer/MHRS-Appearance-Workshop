'use strict';
// Preview coordinates are (PMX x,y,-z); pose stores absolute bind-to-preview matrices, column-major.
(()=>{
let S,T,rest,normal,marker,ref,loading,box,note,tab=0,pick=0,query='',last='',pending=false,undo=[],epoch=0;
const selected=new Set();let batchUI=null,detach=null,effect='hair',page=0,fxRequest=null;
const orig=()=>S.data.bones, vec=a=>new T.Vector3().fromArray(a), mat=a=>a?new T.Matrix4().fromArray(a):new T.Matrix4();
function edit(){const f=window.Fx.data();return f.bones||(f.bones={})}
const batchTab=()=>tab===2||tab===3;
const regionTab=()=>tab>=5&&tab<=8;
const brushing=()=>!!window.Brush7?.active?.()||!!window.Region2?.busy?.();
let countLabel=null,undoButton=null;
function state(){const b=edit();return {...b,added:b.added||[],physics:b.physics||{},custom:b.custom||{},pose:b.pose||{},deleted:Array.isArray(b.deleted)?b.deleted:[],bind:b.bind||{},paint:b.paint||{},chains:Array.isArray(b.chains)?b.chains:[],region:b.region||{}}}
function restPoint(i,b){return b.bind?.[i]?.point??(i<orig().length?orig()[i].point:b.added[i-orig().length].point)}
function point(i,b){return vec(restPoint(i,b)).applyMatrix4(mat(b.pose[i]))}
function list(b){return orig().concat(b.added).map((bone,id)=>{const record=b.bind?.[id];return record?{...bone,parent:record.parent??bone.parent,point:record.point??bone.point}:bone})}
// IDs never change. A removed parent is bypassed without editing source records.
function hierarchy(b){
 const all=list(b),dead=new Set(b.deleted),ids=[],parents=[];
 for(let i=0;i<all.length;i++){
  if(dead.has(i))continue;ids.push(i);
  let p=all[i].parent,limit=all.length;
  while(all[p]&&dead.has(p)&&--limit>0)p=all[p].parent;
  parents[i]=limit>0&&p!==i&&all[p]?p:-1;
 }
 return {all,ids,dead,parents};
}
function active(){if(!S)return [];const b=state(),{all,ids,parents}=hierarchy(b);return ids.map(id=>({...all[id],id,parent:parents[id],point:point(id,b).toArray()}))}
function tidy(b){const {all,ids,dead}=hierarchy(b);if(!all[pick]||dead.has(pick))pick=ids[0]??-1;for(const id of selected)if(dead.has(id)||!all[id])selected.delete(id)}
function say(s){last=s;if(note)note.textContent=s}
function geom(a){return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(a,3))}
function replace(obj,a){const g=obj.geometry;obj.geometry=geom(a);g.dispose()}
function mark(b){
 const indices=batchTab()?[...selected]:pick>=0?[pick]:[],pts=[];
 marker.visible=!!(!regionTab()&&indices.length&&box&&box.isConnected);
 if(marker.visible){for(const i of indices)pts.push(...point(i,b).toArray());replace(marker,pts)}S.draw()
}
function skeleton(b){const pts=[],lines=[],{all,ids,parents}=hierarchy(b),points=all.map((_,i)=>point(i,b).toArray());
 for(const i of ids){pts.push(...points[i]);if(parents[i]>=0)lines.push(...points[i],...points[parents[i]])}
 replace(S.lines,lines);replace(S.joints,pts);mark(b)
}
function leave(){if(tab===4)window.Brush7?.leave?.();window.Region2?.leave?.();if(S&&marker){marker.visible=false;S.draw()}}
function locate(sourceIds){
 if(!S||!Array.isArray(sourceIds))return 0;
 const b=state(),{ids}=hierarchy(b),valid=new Set(ids),array=[...new Set(sourceIds.filter(i=>valid.has(i)))];
 if(!array.length){say('这些骨骼已不在当前骨架中');return 0}
 leave();selected.clear();for(const i of array)selected.add(i);
 pick=array[0];query='';page=Math.floor(ids.indexOf(pick)/60);tab=2;S.bones.visible=true;
 last=`已定位 ${array.length} 根 · 核对后再应用效果`;render();mark(b);S.sync();
 const model=S.mesh;
 const focus=()=>{
  if(S.mesh!==model||!box?.isConnected||tab!==2||pick!==array[0])return;
  const row=box.querySelector?.('.bone-results .picked');row?.scrollIntoView?.({block:'nearest'});
  if(!S.canvas?.clientWidth)return;
  const pts=array.map(i=>point(i,b));
  if(typeof S.focusBones==='function')S.focusBones(pts.map(p=>p.toArray()));
  else if(S.pivot?.parent&&S.camera){
   const center=new T.Box3().setFromPoints(pts).getCenter(new T.Vector3());S.bones.localToWorld(center);
   const orbit=S.pivot.parent;orbit.position.x-=center.x;orbit.position.y-=center.y;S.draw();
  }
 };
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(focus);else focus();return array.length;
}
function commitRegion(region,msg){
 const b=state(),next={...b,region};const json=JSON.stringify(next);
 if(json.length>1500000||JSON.stringify({...Fx.data(),bones:next}).length>1500000)throw Error('编辑记录超限，请减少涂刷或清除旧区域。');
 const previous=Fx.data().bones;Fx.data().bones=next;
 try{if(Fx.save()===false)throw Error('保存失败，本次涂刷已取消。')}
 catch(e){Fx.data().bones=previous;throw e}
 remember(JSON.stringify(b));say(msg);
}
function regionPanel(p){
 if(!window.Region2||!skinnable()){el(p,'div','未能读取蒙皮数据。','bone-hint');return}
 window.Region2.panel(p,tab===5?'pick':tab===7?'inspect':tab===8?'repair':'brush');
}
function hit(x,y){
 const {camera,canvas,bones}=S;if(!camera||!canvas||!bones.visible)return -1;
 const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return -1;
 const b=state(),{ids}=hierarchy(b);let best=-1,r2=14*14,depth=Infinity;
 camera.updateMatrixWorld();bones.updateWorldMatrix(true,false);
 for(const i of ids){const v=point(i,b).applyMatrix4(bones.matrixWorld).project(camera);
  if(v.z < -1||v.z>1||Math.abs(v.x)>1||Math.abs(v.y)>1)continue;
  const dx=rect.left+(v.x+1)*rect.width/2-x,dy=rect.top+(1-v.y)*rect.height/2-y,d2=dx*dx+dy*dy;
  if(d2<r2||(d2===r2&&v.z<depth)){best=i;r2=d2;depth=v.z}
 }return best;
}
function bindCanvas(canvas){
 if(detach){detach();detach=null}if(!canvas||!canvas.addEventListener)return;
 const fingers=new Set();let tap=null;
   const down=e=>{if(regionTab()){tap=null;return}fingers.add(e.pointerId);tap=!brushing()&&fingers.size===1&&e.button===0&&box&&box.isConnected&&S.bones.visible?{x:e.clientX,y:e.clientY,id:e.pointerId}:null};
 const move=e=>{if(tap&&tap.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)tap=null};
 const cancel=e=>{fingers.delete(e.pointerId);if(tap&&tap.id===e.pointerId)tap=null};
 const up=e=>{move(e);const ok=tap&&tap.id===e.pointerId&&fingers.size===1;cancel(e);if(!ok||!box||!box.isConnected)return;
   if(brushing())return;const i=hit(e.clientX,e.clientY);if(i<0)return;
   if(batchTab()){if(batchUI)batchUI.toggle(i,true)}else{pick=i;query='';say('已选 #'+i+' '+list(state())[i].name);render()}
 };
 const events={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:cancel};
 for(const k in events)canvas.addEventListener(k,events[k]);detach=()=>{for(const k in events)canvas.removeEventListener(k,events[k])};
}
function skinSource(){const src=S.source8||S.data;return {w:src.weights,j:src.joints,slots:S.source8?8:4}}
function skinnable(){const {w,j,slots}=skinSource();return w&&j&&w.length===rest.length/3*slots&&j.length===w.length}
// Stable source id -> surviving recipient. Painted rows are final weights,
// not source weights, so they do not transfer through inheritance twice.
function remap(b=state(),inherit=true){
 const {all,dead}=hierarchy(b),map=new Int32Array(all.length);
 for(let i=0;i<all.length;i++){
  let k=i,n=all.length;while(dead.has(k)&&all[k]&&n-->0)k=all[k].parent;
  map[i]=all[k]&&!dead.has(k)?k:-1;
 }
 if(inherit)b.added.forEach((bone,offset)=>{if(bone.inherit&&!dead.has(orig().length+offset)&&!dead.has(bone.parent))map[bone.parent]=orig().length+offset});
 return map;
}
function weightsAt(index){
 if(!S||!skinnable()||!Number.isInteger(index)||index<0||index>=rest.length/3)return [];
 const {w,j,slots}=skinSource(),b=state(),row=b.paint[index],map=remap(b,!row),acc=new Map();let sum=0;
 for(let h=0;h<(row?row.length:slots);h++){
  const id=map[row?row[h][0]:j[index*slots+h]],a=row?row[h][1]:w[index*slots+h];if(!(a>0)||!(id>=0))continue;
  acc.set(id,(acc.get(id)||0)+a);sum+=a;
 }
 return Array.from(acc,([id,a])=>[id,a/sum]);
}
function updateCount(b=state()){
 if(!countLabel||tab!==4||!S)return;
 const {w,j,slots}=skinSource(),map=remap(b),stable=remap(b,false);let total=0;
 if(skinnable())for(let k=0,v=0;k<w.length;k+=slots,v++){
  const row=b.paint[v];
  if(row){if(row.some(([id,a])=>a>0&&stable[id]===pick))total++;continue}
  for(let h=k;h<k+slots;h++)if(w[h]>0&&map[j[h]]===pick){total++;break}
 }
 countLabel.textContent=`${slots} 槽蒙皮 · 影响 ${total.toLocaleString()} 个顶点`+(total?'':' · 零权重：旋转此骨不会直接带动网格，可先刷权重。');
 countLabel.classList.toggle('rig-warning',total===0);
}
function skin(b){
 const g=S.mesh.geometry,pa=g.getAttribute('position'),na=g.getAttribute('normal'),p=pa.array,n=na.array,{w,j,slots}=skinSource();
 p.set(rest);n.set(normal);
 if(Object.keys(b.pose).length&&skinnable()){
   const transforms=list(b).map((_,i)=>b.pose[i]),map=remap(b),stable=remap(b,false);
   for(let i=0,k=0;i<p.length;i+=3,k+=slots){
   let x=rest[i],y=rest[i+1],z=rest[i+2],u=normal[i],v=normal[i+1],t=normal[i+2],dx=0,dy=0,dz=0,du=0,dv=0,dt=0,weight=0,changed=false;
    const row=b.paint[i/3];
    for(let h=0;h<(row?row.length:slots);h++){
     const id=row?stable[row[h][0]]:map[j[k+h]],a=row?row[h][1]:w[k+h];if(!(a>0)||!(id>=0&&id<transforms.length))continue;weight+=a;const m=transforms[id];if(!m)continue;changed=true;
    dx+=(m[0]*x+m[4]*y+m[8]*z+m[12]-x)*a;dy+=(m[1]*x+m[5]*y+m[9]*z+m[13]-y)*a;dz+=(m[2]*x+m[6]*y+m[10]*z+m[14]-z)*a;
    du+=(m[0]*u+m[4]*v+m[8]*t-u)*a;dv+=(m[1]*u+m[5]*v+m[9]*t-v)*a;dt+=(m[2]*u+m[6]*v+m[10]*t-t)*a;
   }
   if(!changed)continue;
   p[i]=x+dx/weight;p[i+1]=y+dy/weight;p[i+2]=z+dz/weight;
   u+=du/weight;v+=dv/weight;t+=dt/weight;const len=Math.hypot(u,v,t)||1;n[i]=u/len;n[i+1]=v/len;n[i+2]=t/len;
  }
 }
 pa.needsUpdate=na.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();S.draw();
}
function refresh(){if(!S||!window.Fx)return;const b=state();tidy(b);skin(b);skeleton(b);updateCount(b);S.sync();if(tab===3&&batchUI&&batchUI.locks==null&&window.Fx.protected&&window.Fx.protected())render()}
function init(stage){
 if(S===stage){refresh();return}
 if(S&&ref)S.pivot.remove(ref.group);
 S=stage;T=window.THREE;epoch++;ref=loading=fxRequest=null;undo=[];pending=false;last=query='';tab=pick=page=0;selected.clear();batchUI=null;effect='hair';bindCanvas(S.canvas);
 rest=S.mesh.geometry.getAttribute('position').array.slice();normal=S.mesh.geometry.getAttribute('normal').array.slice();
  marker=new T.Points(geom([0,0,0]),new T.PointsMaterial({color:0xff668f,size:10,sizeAttenuation:false,depthTest:false,transparent:true}));marker.renderOrder=9;marker.visible=false;S.bones.add(marker);
  window.Region2?.init?.(S,{state,remap,locate,change,commit:commitRegion,revert,effects:()=>{leave();tab=2;page=0;query=last='';render()}});
  if(window.Fx&&window.Fx.data()){const b=state();if(b.added.length||Object.keys(b.pose).length||b.deleted.length||Object.keys(b.bind).length)refresh()}
 if(box&&box.isConnected)render();
}
function remember(old){
 undo.push(old);if(undo.length>8)undo.shift();while(undo.length>1&&undo.reduce((sum,s)=>sum+s.length,0)>4800000)undo.shift();
 if(undoButton)undoButton.disabled=false;
}
function paintChanged(oldPaint){
 const b=state();remember(JSON.stringify({...b,paint:oldPaint||{}}));refresh();
}
function change(fn,msg,redraw=true){
   if(brushing())window.Brush7?.leave?.();
 const b=state(),old=JSON.stringify(b);
 try{
  const next=JSON.parse(old);fn(next);
  if(JSON.stringify(next)===old){say(typeof msg==='function'?msg():msg);return}
    if(JSON.stringify({...Fx.data(),bones:next}).length>1500000)throw Error('工程过大，未保存。请缩小选区。');
    window.Fx.data().bones=next;
    let saved=false;
    try{saved=window.Fx.save()!==false}finally{if(!saved){window.Fx.data().bones=b;tidy(b)}}
    if(!saved){say('未能保存，本次修改已取消');render();return}
    remember(old);
   if(redraw){S.bones.visible=true;refresh()}say(typeof msg==='function'?msg():msg);render();
 }catch(e){say(e.message||'无法修改骨架')}
}
function revert(){if(brushing())window.Brush7.leave();if(!undo.length)return say('暂无可撤销操作');const prev=state();window.Fx.data().bones=JSON.parse(undo[undo.length-1]);if(window.Fx.save()===false){window.Fx.data().bones=prev;return say('撤销未能保存')}
 undo.pop();refresh();say('已撤销上一步骨骼编辑');render()}
function children(b){const {all,ids,parents}=hierarchy(b),res=all.map(()=>[]);for(const i of ids)if(parents[i]>=0)res[parents[i]].push(i);return res}
function rotate(b,index,q,tree){
 const c=point(index,b),delta=new T.Matrix4().makeTranslation(c.x,c.y,c.z).multiply(new T.Matrix4().makeRotationFromQuaternion(q)).multiply(new T.Matrix4().makeTranslation(-c.x,-c.y,-c.z));
 const stack=[index],seen=new Set();
 while(stack.length){const i=stack.pop();if(seen.has(i))continue;seen.add(i);
   b.pose[i]=mat(b.pose[i]).premultiply(delta).toArray();
  for(const j of tree[i])stack.push(j);
 }
}
function manual(axis,degrees){if(!skinnable())return say('缺少蒙皮数据，无法旋转');if(pick<0||pick>=list(state()).length||state().deleted.includes(pick))return say('请选择有效骨骼');
 if(!Number.isFinite(degrees)||!degrees||Math.abs(degrees)>180)return say('输入 ±180° 范围内的非零角度');
 const v=new T.Vector3();v.setComponent(axis,1);const q=new T.Quaternion().setFromAxisAngle(v,degrees*Math.PI/180);
 change(b=>rotate(b,pick,q,children(b)),`已绕 ${'XYZ'[axis]} 旋转 ${degrees}°`)
}
function resetPose(){change(b=>{b.pose={}},'已复位试摆，保留绑定、权重和骨链')}
const canon=s=>String(s).normalize('NFKC').toLowerCase().replace(/[._\-\s:]/g,'');
function anchors(){
 const dict=new Map(),out={},dead=new Set(state().deleted);orig().forEach((bone,i)=>{if(dead.has(i))return;const k=canon(bone.name);if(!dict.has(k))dict.set(k,i)});
 function take(key,names){for(const s of [key,...names]){let i=dict.get(canon(s));if(i!==undefined){out[key]=i;return}}}
 take('Head_00',['頭','头','头部','Head','J_Bip_C_Head']);take('Waist_00',['腰','下半身','Hips','Pelvis','J_Bip_C_Hips']);
 for(const side of ['L','R']){
  const cn=side==='L'?'左':'右',en=side==='L'?'Left':'Right';
  function sideBone(key,jp,eng){const a=jp.map(s=>cn+s);for(const s of eng)a.push(en+s,s+side,side+s,'J_Bip_'+side+'_'+s,'mixamorig:'+en+s);take(side+'_'+key,a)}
  sideBone('Arm_01',['腕','手臂','上臂','大臂'],['UpperArm','Arm']);sideBone('Arm_02',['ひじ','肘','小臂','前臂'],['LowerArm','ForeArm','Elbow']);sideBone('Arm_03',['手首','手腕','腕关节','手'],['Hand','Wrist']);
  sideBone('Leg_00',['足','脚','大腿','腿'],['UpperLeg','UpLeg','Thigh']);sideBone('Leg_01',['ひざ','膝','小腿'],['LowerLeg','Leg','Knee']);sideBone('Leg_02',['足首','脚踝','踝'],['Foot','Ankle']);sideBone('Leg_03',['つま先','爪先','脚尖'],['ToeBase','Toes']);
 }return out;
}
const middle=(a,b)=>a&&b?a.clone().lerp(b,.5):null;
function fit(data){
  const map=anchors(),src={},dst={},bind=state();for(const k of Object.keys(map))src[k]=vec(restPoint(map[k],bind));
 for(const [k,v] of Object.entries(data.bones))if(Array.isArray(v[0])&&v[0].length===3)dst[k]=vec(v[0]);
 const mid=(o,key)=>middle(o['L_'+key],o['R_'+key]);
 const raw=new T.Box3().setFromArray(data.pos),model=new T.Box3().setFromArray(rest);
 const hip1=mid(src,'Leg_00'),hip2=mid(dst,'Leg_00');
 const o=hip1&&hip2?hip1:src.Waist_00&&dst.Waist_00?src.Waist_00:model.getCenter(new T.Vector3());
 const g=hip1&&hip2?hip2:src.Waist_00&&dst.Waist_00?dst.Waist_00:raw.getCenter(new T.Vector3());
 const foot1=mid(src,'Leg_02'),foot2=mid(dst,'Leg_02');
 let scale=(model.max.y-model.min.y)/(raw.max.y-raw.min.y);
 if(src.Head_00&&dst.Head_00&&foot1&&foot2&&src.Head_00.y>foot1.y&&dst.Head_00.y>foot2.y)scale=(src.Head_00.y-foot1.y)/(dst.Head_00.y-foot2.y);
 if(!(scale>0&&isFinite(scale)))throw Error('模板尺寸不正确');
 let sx=1,sz=1;for(const key of ['Arm_01','Leg_00']){const l='L_'+key,r='R_'+key;if(src[l]&&src[r]&&dst[l]&&dst[r]){sx=Math.sign((src[l].x-src[r].x)*(dst[l].x-dst[r].x))||1;break}}
 const toe1=mid(src,'Leg_03'),toe2=mid(dst,'Leg_03');if(toe1&&toe2&&foot1&&foot2)sz=Math.sign((toe1.z-foot1.z)*(toe2.z-foot2.z))||1;
 const units=new T.Vector3(sx*scale,scale,sz*scale),shift=o.clone().sub(g.clone().multiply(units));
 const group=new T.Group(),geo=geom(data.pos);geo.setIndex(data.tri);
 const fill=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x68beff,side:T.DoubleSide,transparent:true,opacity:.23,depthWrite:false,depthTest:false}));fill.renderOrder=2;group.add(fill);
 const edge=[];for(const [k,v] of Object.entries(data.bones))if(dst[k]&&dst[v[1]])edge.push(...dst[k].toArray(),...dst[v[1]].toArray());
 const line=new T.LineSegments(geom(edge),new T.LineBasicMaterial({color:0x80baff,transparent:true,opacity:.74,depthTest:false,depthWrite:false}));line.renderOrder=3;group.add(line);
 group.position.copy(shift);group.scale.copy(units);for(const v of Object.values(dst))v.multiply(units).add(shift);
 group.visible=false;S.pivot.add(group);return {group,map,dst};
}
async function reference(auto){
 if(pending)return;if(!auto&&ref){ref.group.visible=!ref.group.visible;S.draw();say(ref.group.visible?'蓝色为 pl279 参考模型':'已隐藏参考模型');render();return}
 const id=epoch;pending=true;say('载入 pl279 参考模型…');
 try{
  if(!ref){if(!loading)loading=fetch('empty279.json').then(r=>{if(!r.ok)throw Error('无法载入女 279 空模');return r.json()});const raw=await loading;if(id!==epoch)return;ref=fit(raw);loading=null}
  ref.group.visible=true;S.draw();
  if(!auto){say('蓝色为 pl279 参考模型');return}
  if(!skinnable())throw Error('缺少蒙皮数据，无法自动对齐');
  const {map,dst}=ref;let count=0;
  change(b=>{
   const tree=children(b);
   for(const side of ['L','R'])for(const pair of [['Arm_01','Arm_02'],['Arm_02','Arm_03'],['Leg_00','Leg_01'],['Leg_01','Leg_02']]){
     const [a,z]=pair.map(s=>side+'_'+s),i=map[a],j=map[z];if(i===undefined||j===undefined||!dst[a]||!dst[z]||b.deleted.includes(i)||b.deleted.includes(j))continue;
     const {parents}=hierarchy(b);let at=j,steps=0;while(at>=0&&at!==i&&steps++<parents.length)at=parents[at];if(at!==i)continue;
    const from=point(j,b).sub(point(i,b)),to=dst[z].clone().sub(dst[a]);if(Math.min(from.lengthSq(),to.lengthSq())<1e-10)continue;
    const q=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());if(Math.abs(q.w)<1-1e-12)rotate(b,i,q,tree);count++;
   }
   if(!count)throw Error('未识别可自动对齐的四肢骨链，请手动旋转');
  },()=>`已匹配 ${count}/8 段四肢，参考模型已隐藏`);
  if(count){ref.group.visible=false;S.draw()}
 }catch(e){if(id===epoch){loading=null;say(e.message)}}finally{if(id===epoch){pending=false;render()}}
}
function el(p,tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;p.appendChild(n);return n}
const row=p=>el(p,'div',null,'bone-row');
function btn(p,label,fn,active=false){const n=el(p,'button',label,active?'bone-on':'soft');n.type='button';n.onclick=fn;return n}
function field(p,name,value){const n=el(p,'input');n.type='number';n.step='any';n.value=value;n.placeholder=name;n.setAttribute('aria-label',name);return n}
function opt(p,text,val){const n=el(p,'option',text);n.value=String(val);return n}
function selector(p,b){
 const {all,ids,parents}=hierarchy(b);if(!ids.length)return;
 const r=row(p),filter=el(r,'input');filter.type='search';filter.placeholder='搜索骨名 / #编号';filter.value=query;filter.className='bone-search';const menu=el(r,'select');menu.setAttribute('aria-label','选择骨骼');
 function fill(){menu.textContent='';const q=query.trim().toLowerCase();let count=0;
  if(q)opt(menu,'选择搜索结果','');
   for(const i of ids){if(count>=180)break;if(!q||all[i].name.toLowerCase().includes(q)||('#'+i)===q){opt(menu,`#${i} ${all[i].name}`,i);count++}}
   if(!q){if(ids.indexOf(pick)>=180)opt(menu,`#${pick} ${all[pick].name}`,pick);menu.value=String(pick)}else if(!count)menu.options[0].textContent='没有匹配骨骼';
 }
 filter.oninput=()=>{query=filter.value;fill()};fill();menu.onchange=()=>{if(menu.value==='')return;pick=Number(menu.value);query='';S.bones.visible=true;S.sync();render()};
 const pt=point(pick,b).toArray().map(v=>+v.toFixed(3));el(p,'div',`#${pick} ${all[pick].name} · 父骨 ${all[parents[pick]]?.name||'无'} · (${pt.join(', ')})`,'bone-hint');mark(b);
}
function align(p,b){
 let r=row(p);btn(r,ref&&ref.group.visible?'隐藏空模':'女279空模',()=>reference(false),!!ref&&ref.group.visible);btn(r,'自动对齐',()=>reference(true));btn(r,'完成对齐',()=>{if(ref)ref.group.visible=false;S.draw();say('姿势已保留，可随时显示参考模型');render()});
 const initRow=row(p),area=el(p,'div');area.hidden=true;
 const counts=[b.physics,b.custom,b.region].map(x=>Object.keys(x).length);
 btn(initRow,'模型物理初始化',()=>{
  if(!counts.some(Boolean))return say('当前没有需要重置的工作台物理');
  area.hidden=false;area.textContent='';const card=el(area,'div',null,'bone-confirm');
  el(card,'div',`全模清除 ${counts[0]} 个骨骼效果、${counts[1]} 组参数和 ${counts[2]} 个区域点。保留手绘权重、姿势、骨架和独立链草稿。`);
  const actions=row(card);btn(actions,'取消',()=>area.hidden=true);
  btn(actions,'确认初始化',()=>change(next=>{next.physics={};next.custom={};next.region={}},'已重置全模工作台物理 · 可撤销'));
 });
 if(orig().length){selector(p,b);r=row(p);const degrees=field(r,'旋转角度',5);degrees.min=-180;degrees.max=180;el(r,'span','°');
  for(let i=0;i<3;i++)btn(r,'绕 '+ 'XYZ'[i],()=>manual(i,Number(degrees.value)));
  btn(row(p),'复位姿势',resetPose);el(p,'div','负角反向。旋转会带动下级骨与已绑定顶点，原生另存不烘焙试摆。','bone-hint');
 }else el(p,'div','当前模型没有可旋转的原骨骼。','bone-hint');
}
function addPanel(p,b){
 const {all,ids}=hierarchy(b),n=orig().length;el(p,'div',ids.length?'选择父骨，再填写局部偏移（PMX 单位，预览坐标系）':'无原骨骼，将创建根骨。','bone-hint');selector(p,b);
 let r=row(p);const name=el(r,'input');name.type='text';name.placeholder='新骨骼名称';name.maxLength=64;
 const label=el(r,'label'),inherit=el(label,'input');inherit.type='checkbox';inherit.disabled=pick<0||pick>=n;el(label,'span','继承父骨权重');
 r=row(p);const xyz=['X','Y','Z'].map(k=>{el(r,'span',k);return field(r,k,0)});
 r=row(p);btn(r,'新增骨骼',()=>{
  const s=name.value.trim(),v=xyz.map(x=>Number(x.value));if(!s||/[\x00-\x1f]/.test(s))return say('请填写有效骨名');if(all.some(x=>canon(x.name)===canon(s)))return say('骨骼名称已存在');
  if(v.some(x=>!Number.isFinite(x)||Math.abs(x)>1e5)||xyz.some(x=>x.value===''))return say('请填写有效的 X / Y / Z');
    const parent=ids.length?pick:-1,local=vec(v);
    if(inherit.checked&&ids.some(i=>i>=n&&all[i].inherit&&b.added[i-n].parent===parent))return say('该父骨的权重已被继承');
   const abs=parent<0?local:local.add(vec(restPoint(parent,b)));
   change(next=>{next.added.push({name:s,parent,point:abs.toArray(),inherit:!inherit.disabled&&inherit.checked});if(next.pose[parent])next.pose[all.length]=next.pose[parent].slice();pick=all.length;query=''},'已新增 '+s);
 },true);
  btn(r,'复位新增骨',()=>change(next=>{
    if(Object.values(next.paint).some(weights=>weights.some(([i,a])=>i>=n&&a>0)))throw Error('新增骨已有手绘权重，请先单独删除该骨以转交给父骨。');
    if(Object.entries(next.bind).some(([id,bind])=>Number(id)<n&&bind.parent>=n))throw Error('有原骨挂在新增骨下，请先调整父级。');
    next.added=[];next.chains=[];next.deleted=next.deleted.filter(i=>i<n);for(const map of [next.physics,next.custom,next.pose,next.bind])for(const k of Object.keys(map))if(Number(k)>=n)delete map[k];pick=0;query=''
  },'已清空新增骨及关联设置')).disabled=!b.added.length;
  el(p,'div',`已新增 ${ids.filter(i=>i>=n).length} 根 · 仅原骨可提供继承权重。`,'bone-hint');
}
const mounts={hair:'Head_00 頭 头 head 头部 J_Bip_C_Head',skirt:'Waist_00 腰 下半身 hips pelvis waist lowerbody J_Bip_C_Hips',breast:'Spine_01 上半身2 上半身3 upperbody2 chest spine1 spine2 upperchest 胸 J_Bip_C_Chest J_Bip_C_UpperChest'};
const effects={hair:'头发',skirt:'裙摆',breast:'胸部',custom:'自定义',parent:'跟随父骨','':'恢复原设置'};
const params=[['strength','效果强度',20,150,100],['root','根部减弱',0,90,0],['curve','过渡曲线',30,250,100],['gravity','重力',0,200,100],['damping','阻尼',0,200,100]];
function customValues(raw){
 const values={};for(const [key,,lo,hi,base] of params){const v=raw?.[key];values[key]=Number.isInteger(v)&&v>=lo&&v<=hi?v:base}return values;
}
function effectEditor(p,actions,b,all,counts){
 const menu=el(actions,'select');menu.setAttribute('aria-label','骨骼效果');
 const mixed=opt(menu,'多种设置 · 重新选择','mixed');mixed.disabled=mixed.hidden=true;
 for(const [value,label] of Object.entries(effects))opt(menu,label,value);
 const panel=el(p,'div',null,'bone-custom');panel.hidden=true;
 const title=el(panel,'strong'),top=row(panel);el(top,'span','基础效果');
 const base=el(top,'select');base.setAttribute('aria-label','自定义基础效果');
 opt(base,'请选择类型','').disabled=true;
 for(const key of Object.keys(mounts))opt(base,effects[key],key);
 const help=el(panel,'div','','bone-hint');
  const controls={};let signature=null,following=false;
 for(const [key,text,min,max] of params){
  const label=el(panel,'label',null,'bone-tune');el(label,'span',text);
  const slider=el(label,'input');slider.type='range';slider.min=min;slider.max=max;slider.step=1;slider.setAttribute('aria-label',text);
  const value=el(label,'output');
  const show=()=>{value.textContent=key==='curve'?(Number(slider.value)/100).toFixed(2)+'×':slider.value+'%';slider.setAttribute('aria-valuetext',value.textContent)};
  slider.oninput=()=>{show();effect='custom';sync()};controls[key]={slider,show};
 }
 function load(values){for(const [key,c] of Object.entries(controls)){c.slider.value=String(values[key]);c.show()}}
 el(panel,'div','重力与阻尼为同链参数，100% 为原生值。仅在「工作台物理」制作时生效，3D 不模拟。','bone-hint');
 const footer=row(panel),defaults=btn(footer,'参数默认值',()=>{load(customValues());effect='custom';sync()});
 const save=btn(footer,'应用到所选',()=>commit(),true);
 const apply=btn(actions,'应用到所选',()=>commit(),true);
 const message=el(p,'div','','bone-status');message.setAttribute('role','status');message.hidden=true;
 function report(text){message.hidden=!text;message.textContent=text;say(text)}
 async function commit(){
  const targets=[...selected],kind=effect==='custom'?base.value:effect;
  if(fxRequest||!targets.length||effect==='mixed'||(effect==='custom'&&!mounts[kind]))return;
  const dynamic=!!mounts[kind],custom=effect==='custom',values={};
  if(custom)for(const [key,c] of Object.entries(controls))values[key]=Number(c.slider.value);
  const id=epoch,source=JSON.stringify(state()),next=JSON.parse(source);
  const msg=`已对 ${targets.length} 根应用「${custom?'自定义 · ':''}${effects[kind]}」`;
  try{
   for(const i of targets){
    if(kind)next.physics[i]=kind;else delete next.physics[i];
    if(custom)next.custom[i]={...values};else delete next.custom[i];
   }
   validateMounts(next);
  }catch(e){report(e.message||'骨骼效果无效');return}
  if(!dynamic){change(s=>Object.assign(s,next),msg,false);return}
  if(typeof window.confirmChain7!=='function'){report('同链检查尚不可用，请重新进入工作台。');return}
  const request={};fxRequest=request;sync();report('正在核对物理链…');
  function finish(finalBones,reason){
   if(fxRequest!==request)return;
   fxRequest=null;
   if(id!==epoch)return;
   if(batchUI&&batchUI.editor)batchUI.editor.sync();
   if(!finalBones){report(reason||'已取消，未更改骨骼效果');return}
   if(source!==JSON.stringify(state())){report('编辑记录已变化，未覆盖新设置。请重新应用。');return}
   try{
    if(!finalBones.physics||!finalBones.custom)throw Error('返回的物理设置不完整');
    validateMounts(finalBones);
    message.hidden=true;change(s=>Object.assign(s,finalBones),msg,false);
   }catch(e){report(e.message||'无法应用同链物理设置')}
  }
  try{await window.confirmChain7(next,targets,finalBones=>finish(finalBones),reason=>finish(null,typeof reason==='string'?reason:''))}
  catch(e){finish(null,e?.message||'同链检查失败，未保存修改')}
 }
 function sync(){
  const multiple=effect==='mixed',waiting=!!fxRequest,kind=base.value;
  mixed.hidden=!multiple;menu.value=effect;menu.disabled=waiting||!selected.size;
  panel.hidden=!selected.size||(!multiple&&effect!=='custom'&&!mounts[effect]);
  apply.disabled=save.disabled=waiting||multiple||!selected.size||(!panel.hidden&&!mounts[kind]);apply.hidden=!panel.hidden;
  defaults.disabled=base.disabled=waiting;
  for(const {slider} of Object.values(controls))slider.disabled=waiting;
  const zero=[...selected].filter(i=>counts[i]===0).length;
  help.textContent=(multiple?'所选设置不同，请指定统一基础效果后再批量应用。':!mounts[kind]?(following?'当前跟随父骨，改为动态前请选择类型。':'请明确选择头发、裙摆或胸部，不会默认分配。'):'调整后点「应用到所选」保存。')+(zero?` ${zero} 根零权重骨不会直接带动网格。`:'');
  help.classList.toggle('rig-warning',!!zero);
 }
 function readSelection(){
  const key=[...selected].join(',');
  if(signature!==key){
   signature=key;message.hidden=true;
   const choices=new Set();let kind='',values=null;
   for(const i of selected){
    kind=b.physics[i]||'';values=mounts[kind]&&b.custom[i]?customValues(b.custom[i]):null;
    choices.add(JSON.stringify([kind,values]));if(choices.size>1)break;
   }
   const current=selected.values().next().value;
   title.textContent=selected.size===1?`#${current} ${all[current].name} · 参数`:`批量参数 · ${selected.size} 根`;
   following=choices.size===1&&kind==='parent';
   effect=choices.size>1?'mixed':(values||!mounts[kind])?'custom':kind;
   base.value=choices.size===1&&mounts[kind]?kind:'';load(values&&choices.size===1?values:customValues());
  }
  sync();
 }
 function reveal(){if(!panel.hidden)title.scrollIntoView?.({block:'start'})}
 menu.onchange=()=>{effect=menu.value;if(mounts[effect]){base.value=effect;load(customValues())}sync();reveal()};
 base.onchange=()=>{effect='custom';sync()};
 return {apply,readSelection,sync,reveal};
}
function validateMounts(b){
 const {all,ids,parents}=hierarchy(b),byName=new Map(),norm=s=>canon(s).replace(/\+/g,'').replace(/^mixamorig/,'');
 for(const i of ids){const k=norm(all[i].name);if(!byName.has(k))byName.set(k,i)}
 for(const i of ids){const type=b.physics[i];if(!type)continue;
  if(type==='parent'){if(parents[i]<0)throw Error(`#${i} 是根骨，无法跟随父骨`);continue}
  if(!mounts[type])throw Error('未知物理设置');
  const anchor=mounts[type].split(' ').map(s=>byName.get(norm(s))).find(j=>j!==undefined);
  if(anchor===undefined)throw Error(`找不到${effects[type]}挂点，请检查头、腰或胸部主骨`);
  if(mounts[b.physics[anchor]])throw Error(`请先取消挂点 #${anchor} ${all[anchor].name} 的模板效果`);
  parents[i]=anchor;
 }
 const visited=new Set();for(const i of ids){if(visited.has(i))continue;const path=new Set();let j=i;
  while(j>=0&&!visited.has(j)){if(path.has(j))throw Error(`设置会形成父骨循环，请取消 #${j} ${all[j].name} 的选择`);path.add(j);j=parents[j]}
  for(const k of path)visited.add(k);
 }
}
function batch(p,b){
 const {all,ids}=hierarchy(b),deleting=tab===3,n=orig().length,locks=deleting&&window.Fx.protected?window.Fx.protected():null;
 const counts=new Uint32Array(all.length);
 if(!deleting&&skinnable()){
  const {w,j,slots}=skinSource(),map=remap(b),direct=remap(b,false),seen=new Int32Array(all.length).fill(-1);
  for(let i=0,v=0;i<w.length;i+=slots,v++){
   const painted=b.paint[v];
   for(let s=0;s<(painted?painted.length:slots);s++){
    const id=painted?direct[painted[s][0]]:map[j[i+s]],amount=painted?painted[s][1]:w[i+s];
    if(amount>0&&id>=0&&seen[id]!==v){counts[id]++;seen[id]=v}
   }
  }
  const weighted=ids.filter(i=>counts[i]>0&&/mune|breast|胸/i.test(all[i].name));
  if(weighted.length)el(p,'div','胸部带权候选：'+weighted.slice(0,6).map(i=>`#${i} ${all[i].name}（${counts[i]}）`).join('、'),'bone-hint');
 }
  const reason=i=>!deleting?'':all[i].parent<0?'根骨不可删':i>=n?'':locks?(locks[i]||''):'原骨保护信息不可用';
 if(deleting)for(const i of selected)if(reason(i))selected.delete(i);
 if(!ids.length){el(p,'div','暂无可选骨骼。可新增一根骨骼或撤销删除。','bone-hint');return}
 const bar=row(p),filter=el(bar,'input');filter.type='search';filter.placeholder='骨名或 #编号';filter.value=query;filter.className='bone-search';
  const count=el(bar,'span','');let filtered=[],checks=[],confirm=null,apply,editor;
 const tools=row(p),allBtn=btn(tools,'全选筛选结果',()=>{for(const i of filtered)if(!reason(i))selected.add(i);update()});
 const clearBtn=btn(tools,'清空选择',()=>{selected.clear();update()});
 const result=el(p,'div',null,'bone-results'),pager=row(p),size=60;
 const prev=btn(pager,'上一页',()=>{page--;fill()}),position=el(pager,'span'),next=btn(pager,'下一页',()=>{page++;fill()});
 function update(){
  if(confirm){confirm.remove();confirm=null}
  for(const [i,input,label] of checks){input.checked=selected.has(i);label.classList.toggle('picked',input.checked)}
  count.textContent=`已选 ${selected.size} · 匹配 ${filtered.length}`;apply.disabled=clearBtn.disabled=!selected.size;
  if(editor)editor.readSelection();
  allBtn.disabled=!filtered.some(i=>!reason(i)&&!selected.has(i));
  S.bones.visible=true;mark(b);S.sync();
 }
 function toggle(i,via3D=false){
  if(reason(i))return say(`#${i} ${all[i].name} 不可删：${reason(i)}`);
  if(selected.has(i))selected.delete(i);else selected.add(i);pick=i;
  if(via3D){say(`${selected.has(i)?'选中':'取消'} #${i} ${all[i].name}`);const offset=filtered.indexOf(i);
   if(offset>=0){const index=Math.floor(offset/size);if(page!==index){page=index;fill()}const item=checks.find(v=>v[0]===i);if(item)result.scrollTop=item[2].offsetTop}
  }update();if(editor&&selected.size===1)editor.reveal();
 }
 function fill(){
  const term=query.trim().toLowerCase();filtered=ids.filter(i=>!term||String(all[i].name).toLowerCase().includes(term)||'#'+i===term);
  const pages=Math.ceil(filtered.length/size);page=Math.max(0,Math.min(pages-1,page));pager.hidden=pages<2;
  prev.disabled=page===0;next.disabled=page+1>=pages;position.textContent=`${page+1}/${pages}`;
  result.textContent='';checks=[];
  for(const i of filtered.slice(page*size,page*size+size)){
   const label=el(result,'label'),input=el(label,'input');input.type='checkbox';input.disabled=!!reason(i);input.onchange=()=>toggle(i);
    el(label,'span',`#${i} ${all[i].name}`);const hint=reason(i)||(b.physics[i]?(b.custom[i]?'自定义 · ':'')+effects[b.physics[i]]:'');
    if(!deleting||hint)el(label,'small',[hint,deleting?'':counts[i]?counts[i]+' 顶点':'零权重'].filter(Boolean).join(' · '),!deleting&&!counts[i]?'rig-warning':'');
   checks.push([i,input,label]);
  }
  if(!filtered.length)el(result,'div','没有匹配骨骼','bone-hint');result.scrollTop=0;update();
 }
 filter.oninput=()=>{page=0;query=filter.value;fill()};
 const actions=row(p);
 if(deleting){
  apply=btn(actions,'删除所选骨骼',()=>{
   if(!selected.size||confirm)return;const remove=[...selected];
   confirm=el(p,'div',null,'bone-confirm');
   el(confirm,'div',`确认删除 ${remove.length} 根？${remove.slice(0,4).map(i=>'#'+i+' '+all[i].name).join('、')}${remove.length>4?'…':''}`);
    el(confirm,'div','子骨和手绘权重移交最近保留的父骨；不足两节的试验链将解除。只改工程副本，可撤销。','bone-hint');
   const r=row(confirm);btn(r,'取消',()=>{confirm.remove();confirm=null});
   btn(r,'确认删除',()=>change(next=>{
    if(remove.some(i=>reason(i)))throw Error('包含受保护的骨骼，请重新选择');
    next.deleted=[...new Set(next.deleted.concat(remove))].sort((a,z)=>a-z);
     for(const i of remove){delete next.pose[i];delete next.physics[i];delete next.custom[i]}
     reconcileRemoved(next);validateMounts(next);
   },`已删除 ${remove.length} 根，点「撤销」恢复`)).className='bone-danger';
   if(confirm.scrollIntoView)confirm.scrollIntoView({block:'nearest'});
  });apply.className='bone-danger';
  el(p,'div',`已删除 ${b.deleted.length} 根 · 受保护的骨骼不可勾选。`,'bone-hint');
 }else{
  editor=effectEditor(p,actions,b,all,counts);apply=editor.apply;
  btn(row(p),'复位全部物理',()=>change(next=>{next.physics={};next.custom={}},'已复位全部物理设置',false));
  el(p,'div',`已指定 ${Object.keys(b.physics).length} 根 · 效果用于计算，不实时模拟。`,'bone-hint');
 }
 batchUI={toggle,locks,editor};fill();
}
function rootOf(parents,index){
 let limit=parents.length+1;
 while(parents[index]>=0){if(--limit<=0)throw Error('绑定父级形成循环');index=parents[index]}
 return index;
}
function rearrange(b,index,entry){
 const before=hierarchy(b),old=before.parents[index];
 if(entry){
  if(entry.parent!==undefined&&entry.parent!==b.bind[index]?.parent){
   const target=entry.parent;
   if(old<0||target<0||!before.ids.includes(target)||target===index)throw Error('根骨不可改挂，父级必须为有效的其他骨骼');
   if(S.source8&&rootOf(before.parents,target)!==rootOf(before.parents,index))throw Error('MESH 父级必须在同一棵骨架树内');
  }
  b.bind[index]=entry;
 }else delete b.bind[index];
 const now=hierarchy(b);
 if(now.all[index].parent===index)throw Error('不能挂到自身');
 rootOf(now.parents,index);validateMounts(b);
 for(const c of b.chains)if(c.ids?.includes(index)){
  const pos=c.ids.indexOf(index);
  if(pos>0&&now.parents[index]!==c.ids[pos-1])throw Error('请先解除试验骨链再重排其中节点');
  if(!pos)c.parent=now.parents[index];
 }
}
function reconcileRemoved(b){
 const map=remap(b,false),dead=new Set(b.deleted);
 for(const [key,weights] of Object.entries(b.paint)){
  if(!weights.some(([id])=>dead.has(id)))continue;
  const acc=new Map();let sum=0;
  for(const [id,a] of weights){const target=map[id];if(!(target>=0))throw Error('手绘顶点缺少存活的父级');acc.set(target,(acc.get(target)||0)+a);sum+=a}
  if(!(sum>0))throw Error('手绘权重为空');
  b.paint[key]=Array.from(acc,([id,a])=>[id,a/sum]);
 }
 const {parents}=hierarchy(b);
 b.chains=b.chains.map(c=>{const ids=(c.ids||[]).filter(i=>!dead.has(i));return {...c,parent:parents[ids[0]]??-1,ids}}).filter(c=>c.ids.length>=2);
}
function chainPanel(p,b){
 const {all,ids}=hierarchy(b),wrap=el(p,'details');el(wrap,'summary','试验骨链 · '+b.chains.length);
 el(wrap,'div','独立工程试验：创建连续子骨，不会写入游戏物理链。原生 PMX 可另存新增骨；MESH 不支持增删骨。','bone-hint');
 const name=el(row(wrap),'input');name.type='text';name.maxLength=48;name.placeholder='骨链前缀';name.value='Chain_'+(b.chains.length+1);
 const len=row(wrap);el(len,'span','节数');const count=field(len,'新链节数',4);count.min=2;count.max=32;count.step=1;
 el(wrap,'div','每节位移 · 绑定坐标 XYZ','bone-hint');const offset=row(wrap),xyz=['X','Y','Z'].map((a,i)=>field(offset,'每节 '+a,i===1?-.3:0));
 function settings(panel,s){
  const fields=[];
  for(const [k,label,lo,hi,defaultValue] of [['gravity','重力 Y',-100,100,-9.8],['damping','阻尼',0,1,.3],['stiffness','刚度',0,1,.5]]){
   const r=row(panel);el(r,'span',label);const input=field(r,label,s?.[k]??defaultValue);input.min=lo;input.max=hi;fields.push({k,label,lo,hi,input});
  }
  return ()=>{const obj={};for(const {k,label,lo,hi,input} of fields){const v=Number(input.value);if(!input.value||!Number.isFinite(v)||v<lo||v>hi)throw Error(`${label} 范围 ${lo} 至 ${hi}`);obj[k]=v}return obj};
 }
 const options=settings(wrap);
 btn(row(wrap),'从所选骨创建子链',()=>change(next=>{
  const prefix=name.value.trim(),size=Number(count.value),step=xyz.map(x=>Number(x.value)),params=options();
  if(!prefix||prefix.length>48||/[\x00-\x1f]/.test(prefix))throw Error('请填写有效前缀');
  if(!Number.isInteger(size)||size<2||size>32||next.added.length+size>256)throw Error('每链 2–32 节，新增骨总数上限 256');
  if(xyz.some(x=>!x.value)||step.some(v=>!Number.isFinite(v))||Math.hypot(...step)<1e-6)throw Error('请设置非零的每节位移');
   const keys=new Set(all.map(v=>canon(v.name))),origin=Array.from(restPoint(pick,next)),parent=pick,chain=[];
  for(let i=1;i<=size;i++){
   const title=prefix+'_'+String(i).padStart(2,'0'),id=all.length+i-1,pt=origin.map((v,k)=>v+i*step[k]);
   if(keys.has(canon(title)))throw Error('重名：'+title+'，请更换前缀');
   if(pt.some(v=>Math.abs(v)>1e5))throw Error('骨链坐标超限');
   next.added.push({name:title,parent:chain.length?id-1:parent,point:pt,inherit:false});chain.push(id);
   if(next.pose[parent])next.pose[id]=next.pose[parent].slice();
  }
  next.chains.push({name:prefix,parent,ids:chain,...params});pick=chain[0];query='';
 },'试验骨链已建立。新增骨为零权重，按需刷入权重。'),true).disabled=!ids.length;
 b.chains.forEach((chain,k)=>{
  const d=el(wrap,'details');el(d,'summary',`${chain.name} · ${chain.ids.length} 节`);
  el(d,'div',`#${chain.parent} → `+chain.ids.map(i=>'#'+i).join(' → '),'bone-hint');
  const opts=settings(d,chain),r=row(d);
  btn(r,'保存试验参数',()=>change(next=>{Object.assign(next.chains[k],opts())},'已保存工程骨链参数',false));
  btn(r,'解除链（保留骨）',()=>change(next=>{next.chains.splice(k,1)},'已解除试验链，骨骼和权重保留',false));
 });
}
function nativePanel(p,b){
 const {ids,all,parents}=hierarchy(b),game=!!S.source8;
 if(!ids.length){el(p,'div','无骨架，请先添加骨骼。','bone-hint');return}
 selector(p,b);const index=pick,current=parents[index],xyz=restPoint(index,b);
 countLabel=el(p,'div','','bone-hint');updateCount(b);
 btn(row(p),'编辑此骨物理参数',()=>{
  leave();selected.clear();selected.add(index);pick=index;tab=2;page=Math.floor(ids.indexOf(index)/60);query='';last='';render();
  batchUI?.editor?.reveal();
 },true);
 const exportLink=el(row(p),'a',game?'另存原生 MESH':'另存原生 PMX','soft');exportLink.href=game?'action/mesh':'action/pmx';
 exportLink.onclick=()=>{if(window.Brush7)window.Brush7.leave()};
 el(p,'div',game?'MESH 保留八槽，仅支持同树改挂；不写入增删骨和试验链。':'PMX 保留绑定与蒙皮，不烘焙试摆和游戏物理。','bone-hint');
 if(window.Brush7)window.Brush7.panel(p,index);
 const editor=el(p,'details');editor.open=true;el(editor,'summary','绑定位置与层级');
 el(editor,'div','修改绑定点，不搬移网格。坐标为试摆前的预览空间绝对位置。','bone-hint');
 const fields=['X','Y','Z'].map((a,k)=>{const r=row(editor);el(r,'span',a);const input=field(r,'绑定 '+a,xyz[k]);input.step='any';return input});
 const r=row(editor);el(r,'span','父级');const parent=el(r,'select');parent.setAttribute('aria-label','调整父骨');
 const excluded=new Set(),stack=[index],tree=children(b);
 while(stack.length){const i=stack.pop();if(excluded.has(i))continue;excluded.add(i);for(const j of tree[i])stack.push(j)}
 if(current<0){opt(parent,'根骨 · 不可改挂',-1);parent.disabled=true}
 else for(const i of ids)if(!excluded.has(i))opt(parent,`#${i} ${all[i].name}`,i);
 parent.value=String(current);
 const ties=row(editor),up=btn(ties,'上移一级',()=>{parent.value=String(parents[current])});up.disabled=current<0||parents[current]<0;
 btn(ties,'转到父骨',()=>{pick=current;query='';render()}).disabled=current<0;
 if(tree[index].length){const kids=el(row(editor),'select');opt(kids,`前往子骨 · ${tree[index].length} 根`,'');for(const id of tree[index])opt(kids,`#${id} ${all[id].name}`,id);kids.onchange=()=>{if(kids.value!==''){pick=Number(kids.value);query='';render()}}}
 const buttons=row(editor);
 btn(buttons,'应用绑定',()=>change(next=>{
  const values=fields.map(v=>Number(v.value));if(fields.some(v=>!v.value)||values.some(v=>!Number.isFinite(v)||Math.abs(v)>1e5))throw Error('请填写有效绑定坐标');
  const entry={...next.bind[index]};if(values.some((v,k)=>v!==xyz[k]))entry.point=values;
  if(!parent.disabled&&Number(parent.value)!==current)entry.parent=Number(parent.value);
  if(Object.keys(entry).length)rearrange(next,index,entry);
 },'已更新绑定。若已有试摆，请复位姿势后重新试摆。'),true);
 btn(buttons,'恢复原绑定',()=>change(next=>rearrange(next,index,null),'已恢复原绑定')).disabled=!b.bind[index];
 const turn=row(editor),degrees=field(turn,'试摆角度',5);for(let axis=0;axis<3;axis++)btn(turn,'绕 '+'XYZ'[axis],()=>manual(axis,Number(degrees.value)));
 btn(row(editor),'复位试摆',resetPose);
 chainPanel(p,b);
}
function open(i){leave();tab=i;query='';page=0;last='';render();const dock=box.closest?.('#boneDock');if(dock)dock.scrollTop=0}
function render(){if(!box||!box.isConnected)return;if(tab===4)window.Brush7?.leave?.();window.Region2?.leave?.();box.textContent='';countLabel=null;
 if(!S||!window.Fx||!window.Fx.data()){el(box,'div','请先导入并载入可预览的 PMX 模型。','bone-hint');return}
 const b=state();batchUI=null;tidy(b);let r=row(box);
 const tools=[['对齐',0],['增删骨',1,3],['物理骨',7,5],['效果',2],['原生',4],['刷区域',6],['权重修复',8]];
 for(const [title,first,other] of tools)btn(r,title,()=>open(first),tab===first||tab===other);
  undoButton=btn(r,'撤销',revert);undoButton.disabled=!undo.length;
 if([1,3,5,7].includes(tab)){
  const modes=row(box),items=tab===1||tab===3?[[1,'新增骨骼'],[3,'删除骨骼']]:[[7,'物理骨查询'],[5,'点部位选骨']];
  for(const [i,text] of items)btn(modes,text,()=>open(i),tab===i);
 }
 if(tab===8&&!last)last='选区权重修复 · 先选衣片或手涂，再选择处理方式。';
 note=el(box,'div',last||(batchTab()?'勾选列表或点按 3D 骨点多选，筛选时保留选择。':tab===7?'轻点模型查看局部候选，粉色标记当前列表。':regionTab()?(tab===5?'轻点模型表面，识别实际带权骨。':'只调物理强度，不改原始蒙皮。'):'选择骨骼后在预览中以粉色标记。'),'bone-status');note.setAttribute('role','status');
 [align,addPanel,batch,batch,nativePanel,regionPanel,regionPanel,regionPanel,regionPanel][tab](box,b);r=row(box);for(const [id,label] of [['weights','计算权重'],['lua','计算 Lua']]){const a=el(r,'a',label,'soft');a.href='action/'+id;a.onclick=()=>{if(!regionTab())leave()}}
 btn(r,'全部复位',()=>{
   if(r.querySelector('.rig-reset'))return;
   const confirm=el(r,'div',null,'bone-confirm rig-reset');el(confirm,'div','将清空所有试摆、绑定、物理、权重和新增骨链。');
    btn(confirm,'取消',()=>confirm.remove());btn(confirm,'确认清空',()=>change(next=>{next.pose={};next.physics={};next.custom={};next.added=[];next.deleted=[];next.paint={};next.region={};next.bind={};next.chains=[];selected.clear();pick=0;query='';if(ref)ref.group.visible=false;S.draw()},'已复位所有骨骼编辑'));
 });
}
function panel(p){if(!document.getElementById('bone-ui-style')){const style=el(document.head,'style',`.bone-ui{display:grid;gap:7px;min-width:0;padding:6px 0;color:var(--fg,#e7edf4)}.bone-ui .bone-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.bone-ui .bone-row>*{flex:1 1 auto;min-width:0}.bone-ui .bone-row>span{flex:none;color:var(--muted)}.bone-ui .bone-row :is(input,select){height:var(--ctl,34px);width:55px;padding:0 6px;background:var(--panel);border:1px solid var(--line);border-radius:6px}.bone-ui .bone-row select{flex:2 1 120px}.bone-ui .bone-row .bone-search{flex-basis:105px}.bone-ui .bone-row label{border:0;gap:5px;min-height:30px;white-space:nowrap}.bone-ui .bone-row input[type=checkbox]{width:17px;height:17px;flex:none}.bone-ui .bone-on{background:var(--sel);color:var(--mint);font-weight:600}.bone-ui .bone-status,.bone-ui .bone-hint{color:var(--muted);font-size:.92em;line-height:1.5;overflow-wrap:anywhere}.bone-ui .bone-status{color:var(--mint)}.bone-ui button,.bone-ui a{padding:0 7px;min-height:var(--ctl,34px)}`);style.id='bone-ui-style'}
 if(!document.getElementById('bone-multi-style')){const style=el(document.head,'style',`.bone-ui .bone-results{position:relative;max-height:clamp(104px,32vh,225px);overflow:auto;overscroll-behavior:contain;background:var(--panel);border-radius:7px;border:1px solid var(--line)}.bone-results label{display:flex;align-items:center;min-height:34px;padding:3px 5px;gap:6px;border-bottom:1px solid var(--line);font-size:.92em;white-space:normal}.bone-results label.picked{color:var(--mint);background:var(--sel)}.bone-results input[type=checkbox]{accent-color:var(--mint);width:17px;height:17px;flex:none;margin:0}.bone-results label span{flex:1;overflow-wrap:anywhere}.bone-results small{color:var(--muted);max-width:44%;overflow-wrap:anywhere}.bone-ui .bone-danger{color:#ff9a9f;background:#532933;border:1px solid #ff9a9f66}.bone-ui .bone-confirm{background:#2b222d;border-radius:7px;border:1px solid #ff9a9f66;padding:7px;overflow-wrap:anywhere;display:grid;gap:6px}.bone-ui button:disabled{opacity:.5}.bone-ui .bone-row[hidden]{display:none}`);style.id='bone-multi-style'}
 if(!document.getElementById('bone-tune-style')){const style=el(document.head,'style',`.bone-ui .bone-custom{min-width:0;display:grid;gap:5px;padding:7px;background:var(--panel);border-radius:9px;border:1px solid var(--line)}.bone-ui .bone-tune{display:grid;grid-template-columns:auto minmax(36px,1fr) 4em;align-items:center;gap:6px;min-height:34px;font-size:.94em}.bone-tune input[type=range]{display:block;min-width:0;width:100%;height:32px;padding:0;margin:0;accent-color:var(--mint);touch-action:pan-y}.bone-tune output{color:var(--mint);text-align:right;font-variant-numeric:tabular-nums}.bone-ui .bone-custom[hidden],.bone-ui button[hidden]{display:none}`);style.id='bone-tune-style'}
 if(!document.getElementById('rig7-style'))el(document.head,'style',`.bone-ui details{min-width:0;display:block;border:1px solid var(--line);border-radius:8px;padding:7px}.bone-ui summary{color:var(--mint);padding:7px 0;cursor:pointer}.bone-ui details>*+*{margin-top:6px}.bone-ui .rig-warning{color:#ffc876}.bone-ui .rig-reset{flex-basis:100%}`).id='rig7-style';
 if(box&&box.isConnected)box.remove();box=el(p,'div',null,'bone-ui');render();return box;
}
 window.Bones={init,panel,refresh,openTool:i=>{if(i!==tab&&Number.isInteger(i)&&i>=0&&i<=8)open(i)},rotate:manual,auto:()=>reference(true),resetPose,leave,active,paintChanged,revert,remap,weightsAt,locate};
})();
