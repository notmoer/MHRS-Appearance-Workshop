'use strict';
// Dynamic influence masks are separate from the original 4/8-slot skin weights.
window.Region2=(()=>{
 let S,T,api,ui,mode,enabled=false,ring,status,detail,overlay,views,colors,weights,cache,stroke,detach,queued,frame,preview;
 let radius=28,level=45,previousVisible=true,highlight=-1;
  const MAX=60000;
  const mask=new Set();
  let tool='piece',chooser,applyButton,selectionCount,clearButton,dynamicCount=0;
  let inspectVertices,inspectLabel,showHits=false,visibleKey=null;
   const kinds={hair:'头发',skirt:'裙摆',breast:'胸部'};
   let repairing=false,review=null,requestId=0,scan=null;
   const anomalies=new Set();
  const dynamic=(b,id)=>Object.prototype.hasOwnProperty.call(kinds,b.physics[id]);
  const selecting=()=>tool==='add'||tool==='subtract';
 const entered=()=>!!ui?.isConnected;
 const busy=()=>entered()&&enabled&&mode==='brush';
 const statusText=t=>{if(status)status.textContent=t};
 function add(p,t,x,c){const a=document.createElement(t);if(x!=null)a.textContent=x;if(c)a.className=c;p.appendChild(a);return a}
 function button(p,x,fn){const b=add(p,'button',x,'soft');b.type='button';b.onclick=fn;return b}
 const row=p=>add(p,'div',null,'bone-row');
 const mat=i=>Array.isArray(S.mesh.material)?S.mesh.material[i]:S.mesh.material;
 const visible=i=>{const m=mat(i);return !!m&&m.visible!==false&&m.opacity!==0};
 function readWeights(b){
  const src=S.source8||S.data,slots=S.source8?8:4,map=api.remap(b),stable=api.remap(b,false);
  return (i,fn)=>{
   const painted=b.paint[i];
   for(let h=0;h<(painted?painted.length:slots);h++){
    const id=painted?stable[painted[h][0]]:map[src.joints[i*slots+h]],w=painted?painted[h][1]:src.weights[i*slots+h];
    if(id>=0&&Number.isFinite(w)&&w>0)fn(id,w);
   }
  };
 }
  function init(stage,hooks){
   leave();mask.clear();if(detach)detach();S=stage;api=hooks;T=window.THREE;
  if(!S.canvas?.addEventListener)return;
  const events={pointerdown:down,pointerup:up,pointermove:move,pointercancel:cancel,lostpointercapture:cancel};
  for(const key in events)S.canvas.addEventListener(key,events[key],true);
  detach=()=>{for(const key in events)S.canvas.removeEventListener(key,events[key],true)};
 }
 function disposeLayer(){
  if(overlay){S.mesh.remove(overlay);overlay.geometry.dispose();for(const material of views)material.dispose()}
  if(preview){S.bones.remove(preview);preview.geometry.dispose();preview.material.dispose()}
  preview=overlay=colors=views=null;highlight=-1;
 }
  function leave(){
   invalidate();review=null;repairing=false;
   if(!ui)return;resetStroke();disposeLayer();ring?.remove();enabled=false;weights=ui=ring=cache=detail=status=null;
   chooser=applyButton=selectionCount=clearButton=inspectVertices=visibleKey=null;showHits=false;
  S.bones.visible=previousVisible;S.sync();S.draw();
 }
 const visibility=()=>S.mesh.geometry.groups.map(g=>Number(visible(g.materialIndex))).join('');
 function sync(){
  if(overlay)views.forEach((m,i)=>m.visible=visible(highlight>=0?highlight:i));
  if(entered()&&mode==='inspect'&&visibleKey!==null&&visibleKey!==visibility())inspectScope();
 }
 function overlayStart(pickIndices,material=-1){
  disposeLayer();const g=new T.BufferGeometry(),base=S.mesh.geometry;
  highlight=material;
  g.setAttribute('position',base.getAttribute('position'));
  if(pickIndices)g.setIndex(pickIndices);
  else{
   g.setIndex(base.getIndex());for(const group of base.groups)g.addGroup(group.start,group.count,group.materialIndex);
   colors=new T.BufferAttribute(new Float32Array(g.getAttribute('position').count*3),3);g.setAttribute('color',colors);
  }
  const make=()=>new T.MeshBasicMaterial({color:pickIndices?0x49ffd6:0xffffff,side:T.DoubleSide,vertexColors:!pickIndices,toneMapped:false,depthTest:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,transparent:!!pickIndices,opacity:pickIndices ? 0.63 : 1,depthWrite:!pickIndices});
  views=Array.from({length:g.groups.length?S.mesh.material.length:1},make);
  overlay=new T.Mesh(g,g.groups.length?views:views[0]);overlay.renderOrder=3;overlay.frustumCulled=false;overlay.raycast=()=>{};S.mesh.add(overlay);
  if(!pickIndices)sync();S.draw();
 }
 function markCandidates(items){
  if(preview){S.bones.remove(preview);preview.geometry.dispose();preview.material.dispose();preview=null}
  const points=[];for(const item of items)if(item.checked)points.push(...item.bone.point);
  if(points.length){
   const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3));
   preview=new T.Points(g,new T.PointsMaterial({color:0xff6d9c,size:10,sizeAttenuation:false,depthTest:false,transparent:true}));
   preview.renderOrder=10;S.bones.add(preview);S.bones.visible=true;
  }S.sync();S.draw();
 }
 // The report uses packed source indices; the editor keeps stable IDs with holes.
 function inspect(){
  const b=api.state(),bones=Bones.active(),live=new Map(bones.map(o=>[o.id,o]));
  const report=window.physicsReport?.()||{hint:'暂无制作报告。'},hits=new Map();
  for(const item of report.hits||[]){
   const bone=bones[item?.source];
   if(!bone||!Number.isInteger(item.source)||!Number.isInteger(item.vertices)||item.vertices<=0||
      !dynamic(b,bone.id)||b.physics[bone.id]!==item.part||hits.has(bone.id)){
    statusText('报告与当前骨架不一致，请重新制作。');detail.textContent='';markCandidates([]);return;
   }
   hits.set(bone.id,item.vertices);
  }
  const counts=new Map(),read=readWeights(b),seen=new Map();
  for(const i of inspectVertices)read(i,id=>{
   if(!live.has(id)||seen.get(id)===i)return;
   seen.set(id,i);counts.set(id,1+(counts.get(id)||0));
  });
  const candidates=[...counts.keys()].sort((x,y)=>Number(dynamic(b,y))-Number(dynamic(b,x))||counts.get(y)-counts.get(x));
  detail.textContent='';const tabs=row(detail);
  const toggle=(label,value)=>{const t=button(tabs,label,()=>{showHits=value;inspect()});t.className=showHits===value?'bone-on':'soft';t.setAttribute('aria-pressed',String(showHits===value))};
  toggle(`带权候选 ${counts.size}`,false);toggle(`实际命中 ${report.hits?hits.size:'—'}`,true);
  const ids=showHits?[...hits.keys()]:candidates;
  statusText(showHits?(report.hint||`${report.risk?'动作验收未通过 · ':''}整模实际命中 · 按成品权重统计`):`${inspectLabel} · ${inspectVertices.size} 顶点 · 带权不等于生效`);
  if(!showHits&&report.hint)add(detail,'div',report.hint,'bone-hint');
  const list=add(detail,'div',null,'bone-results physics-list');
  if(!ids.length)add(list,'div',showHits?'暂无实际命中':'当前范围没有带权骨','bone-hint');
  const mark=arr=>markCandidates(arr.map(id=>({checked:true,bone:live.get(id)})));
  let offset=0;
  function more(){
   for(const id of ids.slice(offset,offset+60)){
    const bone=live.get(id),line=button(list,'',()=>{mark([id]);S.focusBones?.([bone.point])});
    add(line,'span',`#${id} ${bone.name}`);
    const tag=dynamic(b,id)?kinds[b.physics[id]]:'未指定';
    add(line,'small',showHits?`${tag} · 命中 ${hits.get(id)} 点`:`${tag} · ${counts.get(id)} 点`);
   }
   offset+=60;if(offset<ids.length){const next=button(list,'显示更多',()=>{next.remove();more()})}
  }
  more();mark(ids);
  if(ids.length)add(detail,'div','点一行定位骨点，不会修改骨骼效果。','bone-hint');
 }
 function refreshReport(){if(entered()&&mode==='inspect'&&inspectVertices)inspect()}
 function inspectScope(){
  inspectVertices=new Set(mask);inspectLabel='刷区域选区';visibleKey=null;
  if(!mask.size){
   visibleKey=visibility();
   inspectLabel='可见部件';const g=S.mesh.geometry,tri=g.getIndex().array;
   const groups=g.groups.length?g.groups:[{start:0,count:tri.length,materialIndex:0}];
   for(const group of groups)if(visible(group.materialIndex))for(let k=group.start;k<group.start+group.count;k++)inspectVertices.add(tri[k]);
  }
  inspect();
 }
 // Restrict the flood to a connected patch in the clicked material. Nearer
 // vertices contribute more, so a single skin material does not select all limbs.
 function pickSurface(x,y){
  if(mode==='pick'){disposeLayer();S.draw();detail.textContent=''}const {camera,mesh,canvas}=S,rect=canvas.getBoundingClientRect();
  if(!mesh.visible)return statusText('请先显示模型');
  camera.updateMatrixWorld();mesh.updateWorldMatrix(true,false);
  const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),camera);
  const hit=ray.intersectObject(mesh,false).find(h=>visible(h.face.materialIndex||0));
  if(!hit)return statusText('没有点到可见模型，请放大后再试');
  const g=mesh.geometry,mi=hit.face.materialIndex||0,tri=g.getIndex().array,pa=g.getAttribute('position'),p=pa.array;
  const group=g.groups.find(v=>v.materialIndex===mi&&hit.faceIndex*3>=v.start&&hit.faceIndex*3<v.start+v.count)||{start:0,count:tri.length};
  const end=group.start+group.count,seed=hit.faceIndex*3;if(seed<group.start||seed>=end)return statusText('没有识别到部件');
  const center=mesh.worldToLocal(hit.point.clone());if(!g.boundingSphere)g.computeBoundingSphere();
  const r=Math.max(.00001,g.boundingSphere.radius*.19),r2=r*r;
  const head=new Int32Array(pa.count).fill(-1),next=new Int32Array(group.count);
  for(let k=group.start;k<end;k++){const i=tri[k];next[k-group.start]=head[i];head[i]=k}
  const seenV=new Uint8Array(pa.count),seenF=new Uint8Array(group.count/3),queue=[seed];seenF[(seed-group.start)/3]=1;
  const selectedFaces=[],vertices=[],scores=new Map(),b=api.state(),read=readWeights(b);
  for(let q=0;q<queue.length;q++){
   const t=queue[q];selectedFaces.push(tri[t],tri[t+1],tri[t+2]);
   for(let k=t;k<t+3;k++){
    const i=tri[k];if(seenV[i])continue;seenV[i]=1;
    const d=(p[i*3]-center.x)**2+(p[i*3+1]-center.y)**2+(p[i*3+2]-center.z)**2;
    if(d>r2&&t!==seed)continue;
    vertices.push(i);const proximity=(t===seed?2:1)/(1+12*d/r2);
    if(mode==='pick')read(i,(id,w)=>{let item=scores.get(id);if(!item){item={id,total:0,peak:0,count:0};scores.set(id,item)}item.total+=w*proximity;item.count++;item.peak=Math.max(item.peak,w)});
    if(d<=r2)for(let e=head[i];e>=0;e=next[e-group.start]){
     const f=Math.floor((e-group.start)/3);if(!seenF[f]){seenF[f]=1;queue.push(group.start+3*f)}
    }
   }
  }
  overlayStart(selectedFaces,mi);const name=S.data.parts?.[mi]?.name||`材质 #${mi}`;
  if(mode==='inspect'){visibleKey=null;inspectVertices=new Set(vertices);inspectLabel=name+' 邻域';showHits=false;inspect();return}
  const live=new Map(Bones.active().map(b=>[b.id,b])),all=Array.from(scores.values()).filter(item=>live.has(item.id)).sort((a,b)=>b.total-a.total);
  if(!all.length)return statusText(`${name} · 无带权骨，请在原生编辑中先绘制权重`);
  const sum=all.reduce((v,item)=>v+item.total,0),items=all.slice(0,60);
  const keys=/^(?:全ての親|センター|グルーブ|上半身[0-9０-９]*|下半身|首|頭|头|腰|頭部|root|hips|waist|head|neck|spine|pelvis|chest|[lr](?:arm|leg|hand|foot)|[左右](?:腕|ひじ|足|肩|手首|ひざ|足首))(?:[_ .-]?\d+)?$/i;
  for(const item of items){item.bone=live.get(item.id);item.lock=item.bone.parent<0||keys.test(item.bone.name);item.checked=!item.lock&&(item.total>=sum*.025||item.peak>=.35)}
  if(!items.some(i=>i.checked)){const first=items.find(i=>!i.lock);if(first)first.checked=true}
  statusText(`${name} · 邻域 ${vertices.length} 顶点 · ${all.length} 根带权骨${all.length>60?'（显示前60）':''} · 已排除零权重`);
  const line=add(detail,'div','','bone-hint'),list=add(detail,'div',null,'bone-results'),go=button(detail,'确认选中 → 骨骼效果',()=>api.locate(items.filter(i=>i.checked).map(i=>i.id)));
  function update(){const n=items.filter(i=>i.checked).length;go.disabled=!n;line.textContent=`可选 ${items.filter(i=>!i.lock).length} · 已选 ${n} · 百分比为局部贡献，主骨不推荐`;markCandidates(items)}
  for(const item of items){const l=add(list,'label'),check=add(l,'input');check.type='checkbox';check.disabled=item.lock;check.checked=item.checked;l.classList.toggle('picked',item.checked);
   add(l,'span',`#${item.id} ${item.bone.name}`);add(l,'small',`${item.lock?'主骨 · ':''}${(item.total/sum*100).toFixed(1)}%`);
   check.onchange=()=>{item.checked=check.checked;l.classList.toggle('picked',item.checked);update()};
  }
  update();
 }
  function color(i,value,selected=mask.has(i)){
   if(repairing&&anomalies.has(i)){colors.setXYZ(i,1,.008,.025);return}
   if(!selected){colors.setXYZ(i,.038,.067,.094);return}
   if(!weights[i]){colors.setXYZ(i,.86,.42,.075);return}
   if(tool!=='paint'){colors.setXYZ(i,.055,.91,.58);return}
   const s=Math.max(0,Math.min(1,weights[i]*value*.01));
  colors.setXYZ(i,Math.min(1,Math.max(0,(s-.35)*2)),.045+.64*(1-Math.abs(2*s-1)),Math.max(.01,1-s*1.8));
 }
 function heat(){
   const b=api.state(),read=readWeights(b);weights=new Float32Array(S.mesh.geometry.getAttribute('position').count);
  let count=0;
  for(let i=0;i<weights.length;i++){
   let sum=0,amount=0;read(i,(id,w)=>{sum+=w;if(dynamic(b,id))amount+=w});
   if(amount>0){weights[i]=Math.min(1,amount/sum);count++}
  }
   if(!count&&!repairing)button(ui,'前往骨骼效果',()=>api.effects());
  overlayStart();for(let i=0;i<weights.length;i++)color(i,b.region[i]??100);colors.needsUpdate=true;
   statusText(`动态范围 ${count} 顶点 · 已标记 ${Object.keys(b.region).length}`);return true;
  }
  function updateSelection(){
   if(!chooser)return;
   dynamicCount=0;for(const i of mask)if(weights[i]>0)dynamicCount++;
   selectionCount.textContent=`已选 ${mask.size} · 可刷 ${dynamicCount} · 非物理 ${mask.size-dynamicCount}`;
   clearButton.disabled=!mask.size;if(applyButton)applyButton.disabled=!dynamicCount;
   for(const [key,b] of Object.entries(chooser)){
    b.className=key===tool?'bone-on':'soft';b.setAttribute('aria-pressed',String(key===tool));
   }
  }
  function repaint(){
   const region=api.state().region;
   for(let i=0;i<weights.length;i++)color(i,region[i]??100);
   colors.needsUpdate=true;S.draw();updateSelection();
  }
  function choose(key){
   if(key==='paint'&&!dynamicCount)return statusText('请先选中受指定物理骨影响的顶点');
   undoPreview();tool=key;enabled=key!=='orbit';repaint();
   statusText(({piece:'点衣片可连续多选，再点同一片取消。',add:'手涂补选 · 只选当前可见表面',subtract:'手涂减选 · 不会擦除物理效果',paint:'正在涂刷 · 只会修改选区内可见顶点',orbit:'已暂停选择和涂刷 · 拖动旋转，双指缩放'})[key]);
  }
  function invalidate(){
   if(scan)clearTimeout(scan.timer);scan=null;anomalies.clear();
   if(review)review.textContent='';
  }
  function prepareReview(){
   undoPreview();invalidate();choose('orbit');
   if(mask.size)return true;
   statusText('请先点衣片或补选需要处理的区域');return false;
  }
  const stamp=()=>JSON.stringify([window.repairContext279?.(),api.state()]);
  function confirmEdit(summary,apply,token=stamp()){
   const panel=add(review,'div',null,'bone-confirm');add(panel,'div',summary);
   const actions=row(panel);button(actions,'取消',()=>{invalidate();repaint();statusText('已取消，没有修改')});
   button(actions,'确认应用',()=>{
    if(!entered()||!panel.isConnected||token!==stamp())return statusText('选区或模型已变化，请重新检查');
    api.change(apply,'处理完成 · '+summary+' · 可撤销');
   });
  }
  function localEdit(fix){
   if(!prepareReview())return;
   const b=api.state(),ids=[...mask].filter(i=>fix?weights[i]>0&&b.region[i]!==0:i in b.paint);
   if(!ids.length)return statusText(fix?'没有可固定的动态顶点':'选区内没有手绘蒙皮覆盖');
   if(fix&&Object.keys(b.region).length+ids.filter(i=>!(i in b.region)).length>MAX)return statusText('超过 60000 个区域顶点，未修改');
   const label=fix?'物理强度设为 0%，保留蒙皮':'撤销手绘覆盖，仍遵循当前骨架继承';
   confirmEdit(`${ids.length} 点 · ${label}`,next=>{for(const i of ids){if(fix)next.region[i]=0;else delete next.paint[i]}});
  }
  function diagnose(){
   if(!prepareReview())return;
   if(S.source8||!window.Project279?.mapcheck)return statusText('仅支持工作台 PMX 映射检查');
   if(mask.size>MAX)return statusText('请缩小到 60000 个顶点以内');
   const b=api.state(),serial=++requestId,token=stamp();
   scan={serial,token,timer:setTimeout(()=>{if(scan?.serial===serial){invalidate();statusText('检查超时，请重新检查')}},60000)};
   statusText('正在核对当前平台的 PMX 映射…');
   try{Project279.mapcheck(JSON.stringify({bones:b,selection:[...mask]}),serial)}
   catch(e){invalidate();statusText('无法启动映射检查')}
  }
  function transfer(pairs,target){
   const merged=new Map();let total=0;
   for(const [source,w,bad] of pairs){
    if(!Number.isFinite(w)||w<=0)throw Error('权重异常，未修改');
    const id=bad?target:source;merged.set(id,(merged.get(id)||0)+w);total+=w;
   }
   if(!merged.size||merged.size>4||!Number.isFinite(total))throw Error('不符合 PMX 蒙皮约束');
   return [...merged].map(([id,w])=>[id,w/total]);
  }
  window.mapAnswer279=(serial,result)=>{
   if(!entered()||!repairing||scan?.serial!==serial)return;
   const {token}=scan;invalidate();
   if(typeof result==='string')return statusText(result);
   const live=Bones.active();
   if(token!==stamp()||result.count!==weights.length||result.stable.length!==live.length||
      live.some((b,i)=>b.id!==result.stable[i])||result.bad.some(([i])=>!mask.has(i)))return statusText('选区或模型已变化，请重新检查');
   const {bad,total,options}=result;
   statusText(`未映射正权重 · 选区 ${bad.length} 点 / 全模 ${total} 点`);
   if(!bad.length)return;
   const sources=new Set();for(const [i,pairs] of bad){anomalies.add(i);for(const [id,,missing] of pairs)if(missing)sources.add(id)}
   repaint();const names=new Map(live.map(b=>[b.id,b.name]));
   add(review,'div','红色异常点 · '+[...sources].slice(0,8).map(i=>`#${i} ${names.get(i)}`).join('、'),'bone-hint');
   if(!options.length){add(review,'div','没有可用的直接人体锚点，已停止修复');return}
   add(review,'div','只转移未映射权重。若跨身体部位请分区处理；修复行转为 BDEF。','bone-hint');
   const select=add(row(review),'select');select.setAttribute('aria-label','目标人体骨');
   add(select,'option','请选择目标人体骨').value='';
   for(const [id,key] of options)add(select,'option',`#${id} ${names.get(id)} → ${key}`).value=String(id);
   select.value='';const preview=button(row(review),'预览转移',()=>{
    const chosen=options.find(([id])=>String(id)===select.value);if(!chosen)return statusText('必须先选择并核对左右侧');
    select.disabled=preview.disabled=true;
    const [target,key]=chosen;
    confirmEdit(`把 ${bad.length} 个异常点的未映射权重转到 #${target} ${names.get(target)} → ${key}，保留其他有效权重`,next=>{
     for(const [i,pairs] of bad)next.paint[i]=transfer(pairs,target);
    },token);
   });
  };
  function repairPanel(){
   const actions=row(ui);
   button(actions,'恢复原生权重',()=>localEdit(false));button(actions,'清除物理作用',()=>localEdit(true));
   button(actions,'修复异常权重',diagnose).disabled=!!S.source8;
   review=add(ui,'div',null,'bone-custom');
   add(ui,'div',S.source8?'八槽 MESH 不能使用 PMX 异常映射修复。':'青绿为动态点，橙色为其他选中点。修复前请核对部位与左右侧。','bone-hint');
  }
  function prune(){
   if(mode!=='brush'||!entered()||!chooser)return;
   undoPreview();const before=mask.size;
   if(!before)return statusText('请先点衣片或补选，再去除非物理作用');
   for(const i of mask)if(!(weights[i]>0))mask.delete(i);
   if(!mask.size&&tool==='paint')choose('piece');else repaint();
   statusText(`已剔除 ${before-mask.size} · 保留 ${mask.size} 个动态顶点 · 已刷效果未改变`);
  }
  function togglePiece(e){
   const {camera,mesh,canvas}=S,r=canvas.getBoundingClientRect();
   if(!mesh.visible||!r.width||!r.height)return statusText('请先显示模型');
   camera.updateMatrixWorld();mesh.updateWorldMatrix(true,false);
   const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),camera);
   const hit=ray.intersectObject(mesh,false).find(h=>visible(h.face.materialIndex||0));
   if(!hit)return statusText('未点到可见衣片，请放大或调整视角');
   const geo=mesh.geometry,tri=geo.getIndex().array,mi=hit.face.materialIndex||0,seed=hit.faceIndex*3;
   const group=geo.groups.find(g=>g.materialIndex===mi&&seed>=g.start&&seed<g.start+g.count)||(geo.groups.length?null:{start:0,count:tri.length});
   if(!group)return statusText('没有识别到衣片');
   // An island is limited to linked triangles of this material, not all meshes with the same name.
   const start=group.start,end=start+group.count,head=new Int32Array(weights.length).fill(-1),links=new Int32Array(group.count);
   for(let k=start;k<end;k++){const i=tri[k];links[k-start]=head[i];head[i]=k}
   const seen=new Uint8Array(group.count/3),vertices=new Uint8Array(weights.length),queue=[seed],ids=[];
   seen[(seed-start)/3]=1;
   for(let j=0;j<queue.length;j++)for(let k=queue[j];k<queue[j]+3;k++){
    const id=tri[k];if(vertices[id])continue;vertices[id]=1;ids.push(id);
    for(let a=head[id];a>=0;a=links[a-start]){const ix=Math.floor((a-start)/3);if(!seen[ix]){seen[ix]=1;queue.push(start+ix*3)}}
   }
   invalidate();const eligible=repairing?ids:ids.filter(i=>weights[i]>0);
   const remove=(eligible.length?eligible:ids).every(i=>mask.has(i));
   for(const i of ids)if(remove)mask.delete(i);else mask.add(i);
   repaint();statusText(`${remove?'取消':'选中'} · ${S.data.parts[mi]?.name||'衣片'} · ${ids.length} 顶点`);
  }
 // Project and rasterize visible triangles at the current CSS-pixel resolution.
 // Front-depth tests are evaluated at each vertex, including subpixel triangles.
 function project(rect){
  const {mesh,camera}=S,g=mesh.geometry,attr=g.getAttribute('position'),p=attr.array,tri=g.getIndex().array;
  if(!mesh.visible||!rect.width||!rect.height)throw Error('请先显示模型');
  mesh.updateWorldMatrix(true,false);camera.updateMatrixWorld();sync();
  const m=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld).elements;
  const w=rect.width,h=rect.height,key=[w,h,attr.version,...m,...views.map(a=>+a.visible)].join(':');if(cache?.key===key)return cache;
  const tile=10,cols=Math.ceil(w/tile),rows=Math.ceil(h/tile),bins=new Array(cols*rows),faces=new Array(cols*rows),screen=new Float32Array(p.length),seen=new Int8Array(attr.count);
  for(let o=0;o<p.length;o+=3){
   const x=p[o],y=p[o+1],z=p[o+2],q=m[3]*x+m[7]*y+m[11]*z+m[15];if(!(q>0)){screen[o]=NaN;continue}
   screen[o]=w*.5*(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/q);screen[o+1]=h*.5*(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/q);screen[o+2]=(m[2]*x+m[6]*y+m[10]*z+m[14])/q;
  }
  const groups=g.groups.length?g.groups:[{start:0,count:tri.length,materialIndex:0}];let allocated=0;
  for(const group of groups){if(!visible(group.materialIndex))continue;
   for(let t=group.start;t<group.start+group.count;t+=3){
    const a=tri[t]*3,b=tri[t+1]*3,c=tri[t+2]*3;
    const x0=Math.max(0,Math.floor(Math.min(screen[a],screen[b],screen[c])/tile)),x1=Math.min(cols-1,Math.floor(Math.max(screen[a],screen[b],screen[c])/tile));
    const y0=Math.max(0,Math.floor(Math.min(screen[a+1],screen[b+1],screen[c+1])/tile)),y1=Math.min(rows-1,Math.floor(Math.max(screen[a+1],screen[b+1],screen[c+1])/tile));
    if(!(x1>=x0&&y1>=y0))continue;
    allocated+=(x1-x0+1)*(y1-y0+1);if(allocated>2300000)throw Error('当前模型过密，请在「部件」隐藏无关网格');
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const cell=x+y*cols;(faces[cell]||(faces[cell]=[])).push(t)}
    for(let k=t;k<t+3;k++){
     const i=tri[k],x=screen[i*3],y=screen[i*3+1];if(seen[i]||x<0||x>=w||y<0||y>=h||Math.abs(screen[i*3+2])>1)continue;
     seen[i]=1;const cell=Math.floor(y/tile)*cols+Math.floor(x/tile);(bins[cell]||(bins[cell]=[])).push(i);
    }
   }
  }
  function front(i,cell){
   if(seen[i]!==1)return seen[i]===2;
   const x=screen[i*3],y=screen[i*3+1],z=screen[i*3+2];
   for(const t of faces[cell]||[]){
    const a=tri[t]*3,b=tri[t+1]*3,c=tri[t+2]*3;
    if(a===3*i||b===3*i||c===3*i||Math.min(screen[a+2],screen[b+2],screen[c+2])>=z-1e-7)continue;
    const ux=screen[b]-screen[a],uy=screen[b+1]-screen[a+1],vx=screen[c]-screen[a],vy=screen[c+1]-screen[a+1],det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-10)continue;
    const r=((x-screen[a])*vy-(y-screen[a+1])*vx)/det,s=(ux*(y-screen[a+1])-uy*(x-screen[a]))/det;
    if(r< -1e-6||s< -1e-6||r+s>1.000001)continue;
    const depth=screen[a+2]*(1-r-s)+screen[b+2]*r+screen[c+2]*s;
    if(depth>=-1&&depth<z-1e-7){seen[i]=-1;return false}
   }
   seen[i]=2;return true;
  }
  return cache={key,screen,tile,cols,rows,bins,front};
 }
 function dab(x,y){
  const {screen,tile,cols,rows,bins,front}=stroke.view;
  const l=Math.max(0,Math.floor((x-radius)/tile)),r=Math.min(cols-1,Math.floor((x+radius)/tile)),top=Math.max(0,Math.floor((y-radius)/tile)),end=Math.min(rows-1,Math.floor((y+radius)/tile));
  for(let v=top;v<=end;v++)for(let u=l;u<=r;u++){
   const cell=v*cols+u;for(const i of bins[cell]||[]){
    if(stroke.touched.has(i)||(screen[3*i]-x)**2+(screen[3*i+1]-y)**2>radius*radius||!front(i,cell))continue;
     if(stroke.tool==='paint'&&(!weights[i]||!mask.has(i)))continue;
     stroke.touched.add(i);color(i,stroke.value,stroke.tool!=='subtract');
   }
  }
 }
 function drawAt(x,y){
  const {rect,prev}=stroke;ring.style.left=x+'px';ring.style.top=y+'px';ring.hidden=false;
  const dx=prev?x-prev.x:0,dy=prev?y-prev.y:0,n=Math.min(32,Math.max(1,Math.ceil(Math.hypot(dx,dy)/(radius*.6))));
  for(let k=n-1;k>=0;k--)dab(x-rect.left-dx*k/n,y-rect.top-dy*k/n);
   stroke.prev={x,y};colors.needsUpdate=true;statusText(`本笔 ${stroke.touched.size} 顶点 · ${selecting()?'选区':stroke.value+'%'}`);S.draw();
 }
 function resetStroke(){if(frame)cancelAnimationFrame(frame);frame=queued=stroke=null;if(ring)ring.hidden=true}
 function undoPreview(){
  if(stroke?.touched&&colors){const old=api.state().region;for(const i of stroke.touched)color(i,old[i]??100);colors.needsUpdate=true;S.draw()}
  resetStroke();
 }
 function down(e){
  if(!entered()||!enabled)return;
   if(mode!=='brush'||tool==='piece'){
    if(mode==='brush')e.stopImmediatePropagation();
    if(stroke||e.isPrimary===false){resetStroke();return}
    stroke={id:e.pointerId,x:e.clientX,y:e.clientY};if(mode==='brush')S.canvas.setPointerCapture?.(e.pointerId);return;
  }
  e.stopImmediatePropagation();if(stroke||e.isPrimary===false){undoPreview();return}
  try{
    if(tool==='paint'&&!dynamicCount)return statusText('请先选择动态顶点');
    const rect=S.canvas.getBoundingClientRect();stroke={id:e.pointerId,tool,value:level,touched:new Set(),rect,view:project(rect)};S.canvas.setPointerCapture?.(e.pointerId);drawAt(e.clientX,e.clientY);
  }catch(err){undoPreview();statusText(err.message)}
 }
 function move(e){
  if(!stroke||stroke.id!==e.pointerId)return;
   if(mode!=='brush'||tool==='piece'){if(Math.hypot(e.clientX-stroke.x,e.clientY-stroke.y)>6)resetStroke();return}
  e.stopImmediatePropagation();queued={x:e.clientX,y:e.clientY};if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(stroke&&queued)drawAt(queued.x,queued.y);queued=null});
 }
 function cancel(e){if(stroke&&stroke.id===e.pointerId)undoPreview()}
 function up(e){
  if(!stroke||stroke.id!==e.pointerId)return;
   if(mode!=='brush'||tool==='piece'){
    const tap=Math.hypot(e.clientX-stroke.x,e.clientY-stroke.y)<=6;resetStroke();
    if(tap)try{if(mode!=='brush')pickSurface(e.clientX,e.clientY);else togglePiece(e)}catch(err){statusText(err.message)}return;
  }
  e.stopImmediatePropagation();
  try{
    drawAt(e.clientX,e.clientY);
    if(selecting()){
     invalidate();for(const i of stroke.touched)if(tool==='add')mask.add(i);else mask.delete(i);
     resetStroke();if(repairing)repaint();else updateSelection();statusText(repairing?'选区已更新，请选择修复方式':dynamicCount?'选区已更新 · 点「涂物理」开始':'选区内没有可刷动态顶点');return;
    }
    const values={...api.state().region},amount=stroke.value;let changed=0;
    for(const i of stroke.touched){if(!mask.has(i)||(values[i]??100)===amount)continue;changed++;if(amount===100)delete values[i];else values[i]=amount}
   const count=Object.keys(values).length;if(count>MAX)throw Error(`已超出 ${MAX} 个区域顶点，本笔未保存。`);
   if(changed)api.commit(values,`已修改 ${changed} 个动态顶点`);
   statusText(changed?`已保存 ${count} 个区域顶点 · 本笔 ${changed}`:'没有改变动态顶点');resetStroke();
  }catch(err){undoPreview();statusText(err.message)}
 }
 function slider(parent,label,min,max,value,unit,onchange){
  const line=add(parent,'label',null,'bone-tune');add(line,'span',label);const input=add(line,'input');input.type='range';input.min=min;input.max=max;input.value=value;input.setAttribute('aria-label',label);
  const out=add(line,'output',value+unit);input.oninput=()=>{out.textContent=input.value+unit;onchange(+input.value)};
  return input;
 }
 function panel(p,kind){
  leave();repairing=kind==='repair';mode=repairing?'brush':kind;enabled=mode!=='brush';previousVisible=S.bones.visible;S.mesh.visible=true;S.bones.visible=false;S.sync();
  ui=add(p,'div',null,'bone-custom');status=add(ui,'div','','bone-status');status.setAttribute('role','status');
  if(mode==='inspect'){detail=add(ui,'div');inspectScope();return}
  if(mode==='pick'){
   statusText('轻点表面找骨，拖动仍可旋转。');add(ui,'div','按命中材质的连通邻域和实际蒙皮排序。粉色为推荐骨点；确认只选择，不会自动应用。','bone-hint');
   detail=add(ui,'div');return;
  }
   tool='piece';if(!heat())return;
   const modes=row(ui);chooser={};
   for(const [key,label] of [['piece','点衣片'],['add','补选'],['subtract','减选'],['orbit','转视角']])chooser[key]=button(modes,label,()=>choose(key));
   selectionCount=add(ui,'div','','bone-status');
   const selections=row(ui);if(!repairing){applyButton=chooser.paint=button(selections,'涂物理',()=>choose('paint'));button(selections,'仅留动态点',prune)}
   clearButton=button(selections,'一键去除选取',()=>{undoPreview();invalidate();mask.clear();choose('piece');statusText('选区已清空 · 已刷效果未改变')});
   choose('piece');
  ring=add(document.body,'div');ring.style.cssText='position:fixed;z-index:500;pointer-events:none;transform:translate(-50%,-50%);border:1.5px solid white;border-radius:50%;box-shadow:0 0 0 1px #09141c99';ring.hidden=true;
  const size=r=>{radius=r;ring.style.width=ring.style.height=2*r+'px'};size(radius);
  if(repairing){ring.style.pointerEvents='none';repairPanel();slider(ui,'大小',4,100,radius,'px',size);return}
  const legend=add(ui,'div');legend.style.cssText='height:6px;border-radius:4px;background:linear-gradient(to right,#093bff,#18cbb8,#ff321a)';
   add(ui,'div','青绿可刷，橙色为非物理顶点。点「仅留动态点」只剔除橙色。涂刷时蓝色固定、红色摆动。','bone-hint');
  ring.style.pointerEvents='none';
  slider(ui,'大小',4,100,radius,'px',size);const factor=slider(ui,'影响',0,100,level,'%',v=>level=v);
  const presets=row(ui);for(const [n,title] of [[0,'固定'],[50,'一半'],[100,'恢复']])button(presets,title,()=>{factor.value=n;factor.oninput()});
   const actions=row(ui);button(actions,'恢复选区效果',()=>{
    undoPreview();if(!mask.size)return statusText('请先选择区域');
    const values={...api.state().region};let changed=0;for(const i of mask)if(weights[i]>0&&i in values){delete values[i];changed++}
    if(!changed)return statusText('选区内没有已刷效果');
    try{api.commit(values,'已恢复选区内效果');repaint();statusText('仅选区内强度已恢复为 100%')}
   catch(err){statusText(err.message)}
  });
   add(ui,'div','去除选取不改效果。恢复选区效果只重置选中的区域，不影响其他衣片。','bone-hint');
 }
 return {init,panel,busy,leave,sync,prune,refreshReport};
})();
