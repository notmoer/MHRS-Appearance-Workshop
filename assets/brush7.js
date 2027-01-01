'use strict';
// Per-vertex edits use stable bone and source vertex IDs. Source buffers stay immutable.
window.Brush7=(()=>{
 let S,T,owner,ui,info,status,ring,overlay,colors,views,source,slots,cap,palette,remap,stable,live,target=-1;
 let mode='add',radius=24,power=35,on=false,stroke=null,raster=null,frame=0,next=null,total=0,detach=null;
 const limit=6000;
 const busy=()=>!!(on&&ui&&ui.isConnected);
 const data=()=>window.Fx.data().bones;
 const stored=()=>data().paint||{};
 const say=text=>{if(status)status.textContent=text};
 function element(parent,tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;parent.appendChild(node);return node}
 function button(parent,label,fn){const b=element(parent,'button',label);b.type='button';b.onclick=fn;return b}
 function css(){
  if(document.getElementById('brush7-skin'))return;
  element(document.head,'style',`
   .b7{display:grid;gap:7px;min-width:0;padding:8px;color:#ccdce5;background:#13212c;border:1px solid var(--line);border-radius:9px}.b7 strong{color:var(--mint)}
   .b7 .b7row{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.b7 .b7row button{flex:1;min-width:40px;padding:3px 5px;min-height:35px;background:#233745;font-size:12px;border-radius:6px}.b7 button[aria-pressed=true]{background:var(--mint);color:#112328}
   .b7 label{display:grid;grid-template-columns:auto minmax(34px,1fr) 46px;gap:5px;align-items:center;font-size:12px}.b7 input[type=range]{display:block;height:34px;width:100%;margin:0;padding:0;touch-action:pan-y;accent-color:var(--mint)}.b7 output{text-align:right;color:var(--mint);font-variant-numeric:tabular-nums}
   .b7 small{display:block;font-size:11px;white-space:normal;line-height:1.5;overflow-wrap:anywhere}.b7 .b7warn{color:#ffd293}.b7 .b7bar{height:6px;margin:4px 0;border-radius:6px;background:linear-gradient(90deg,#152955,#00afff,#00e597,#ffdd28,#fc4517)}
   .b7-ring{pointer-events:none;position:fixed;z-index:400;border:1.5px solid white;border-radius:50%;box-shadow:0 0 0 1px #17242b90,0 0 6px #18222966;transform:translate(-50%,-50%);background:#6de4da17}.b7-ring[hidden]{display:none}
  `).id='brush7-skin';
 }
 function slider(title,min,max,value,unit,change){
  const l=element(ui,'label');element(l,'span',title);const input=element(l,'input');input.type='range';input.min=min;input.max=max;input.step=1;input.value=value;
  const out=element(l,'output',value+unit);input.oninput=()=>{out.textContent=input.value+unit;change(+input.value)};
 }
 const ramp=[[.007,.023,.09],[0,.43,1],[0,.78,.31],[1,.72,.018],[.98,.06,.008]];
 function color(i,v){const f=Math.max(0,Math.min(4,v*4)),n=Math.min(3,Math.floor(f)),t=f-n;for(let k=0;k<3;k++)colors.array[i*3+k]=ramp[n][k]*(1-t)+ramp[n+1][k]*t}
 function rawValue(i){let sum=0,hit=0;for(let k=i*slots;k<(i+1)*slots;k++){const v=source.weights[k],id=remap[source.joints[k]];if(v>0&&id>=0){sum+=v;if(id===target)hit+=v}}return sum?hit/sum:0}
 function value(i){
  const row=stroke?.changes.has(i)?stroke.changes.get(i):stored()[i];if(!row)return rawValue(i);
  let sum=0,hit=0;for(const [id,w] of row)if(w>0&&stable[id]>=0){sum+=w;if(stable[id]===target)hit+=w}return sum?hit/sum:0;
 }
 function counts(){if(info)info.textContent=`影响 ${total.toLocaleString()} 顶点 · ${stroke?'本笔 '+stroke.changes.size:'已编辑 '+Object.keys(stored()).length}`}
 function refresh(){
  if(!overlay)return;
  const paint=stored();total=0;
  for(let i=0;i<colors.count;i++){const v=paint[i]?value(i):rawValue(i);if(v>0)total++;color(i,v)}
  colors.needsUpdate=true;counts();sync();S.draw();
 }
 function visible(m){return !!m&&m.visible!==false&&m.opacity!==0}
 function sync(){
  if(!overlay)return;
  const parts=S.mesh.material;for(let i=0;i<views.length;i++)views[i].visible=visible(Array.isArray(parts)?parts[i]:parts);
 }
 function heat(){
  const base=S.mesh.geometry,g=new T.BufferGeometry();g.setAttribute('position',base.getAttribute('position'));g.setIndex(base.getIndex());
  colors=new T.BufferAttribute(new Float32Array(base.getAttribute('position').count*3),3);g.setAttribute('color',colors);
  for(const group of base.groups)g.addGroup(group.start,group.count,group.materialIndex);
  const make=()=>new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,depthTest:true,depthWrite:true,polygonOffset:true,polygonOffsetUnits:-1,toneMapped:false});
  views=Array.from({length:Array.isArray(S.mesh.material)?S.mesh.material.length:1},make);
  overlay=new T.Mesh(g,g.groups.length?views:views[0]);overlay.frustumCulled=false;overlay.renderOrder=2;overlay.raycast=()=>{};S.mesh.add(overlay);refresh();
 }
 // Cache screen-space bins while view, geometry and visibility are unchanged.
 // Occlusion is evaluated at each vertex's exact projected coordinates rather
 // than at the cursor or at a fixed number of rays across the brush disk.
 function project(rect){
  const {mesh,camera}=S,g=mesh.geometry,pa=g.getAttribute('position'),tri=g.getIndex().array;
  mesh.updateWorldMatrix(true,false);camera.updateMatrixWorld();sync();
  const m=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld).elements;
  const key=[rect.width,rect.height,pa.version,...m,...views.map(v=>+v.visible)].join(':');if(raster?.key===key)return raster;
  const w=rect.width,h=rect.height,n=pa.count,tile=Math.max(4,Math.min(14,Math.ceil(Math.sqrt(w*h*12/n)))),cols=Math.ceil(w/tile),rows=Math.ceil(h/tile);
  const verts=new Array(cols*rows),faces=new Array(cols*rows),xyz=new Float32Array(3*n),seen=new Int8Array(n),p=pa.array;
  if(!w||!h||!mesh.visible)throw Error('请先显示模型');
  for(let k=0;k<p.length;k+=3){
   const a=p[k],b=p[k+1],c=p[k+2],q=m[3]*a+m[7]*b+m[11]*c+m[15];
   if(q<=0){xyz[k]=NaN;continue}
   xyz[k]=(1+(m[0]*a+m[4]*b+m[8]*c+m[12])/q)*w*.5;
   xyz[k+1]=(1-(m[1]*a+m[5]*b+m[9]*c+m[13])/q)*h*.5;
   xyz[k+2]=(m[2]*a+m[6]*b+m[10]*c+m[14])/q;
  }
  let size=0;const groups=g.groups.length?g.groups:[{start:0,count:tri.length,materialIndex:0}];
  for(const gr of groups){
   if(!views[gr.materialIndex]?.visible)continue;
   for(let t=gr.start;t<gr.start+gr.count;t+=3){
    const a=3*tri[t],b=3*tri[t+1],c=3*tri[t+2];
    const x0=Math.max(0,Math.floor(Math.min(xyz[a],xyz[b],xyz[c])/tile)),x1=Math.min(cols-1,Math.floor(Math.max(xyz[a],xyz[b],xyz[c])/tile));
    const y0=Math.max(0,Math.floor(Math.min(xyz[a+1],xyz[b+1],xyz[c+1])/tile)),y1=Math.min(rows-1,Math.floor(Math.max(xyz[a+1],xyz[b+1],xyz[c+1])/tile));
    if(!(x1>=x0&&y1>=y0))continue;
    size+=(x1-x0+1)*(y1-y0+1);if(size>2300000)throw Error('模型过密，请先在「部件」隐藏无关网格');
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const k=x+y*cols;(faces[k]||(faces[k]=[])).push(t)}
    for(let k=t;k<t+3;k++){
     const i=tri[k];if(seen[i])continue;const x=xyz[3*i],y=xyz[3*i+1];
     if(x>=0&&x<w&&y>=0&&y<h&&Math.abs(xyz[3*i+2])<=1){const j=Math.floor(x/tile)+Math.floor(y/tile)*cols;(verts[j]||(verts[j]=[])).push(i);seen[i]=1}
    }
   }
  }
  function tileAt(i){return Math.floor(xyz[3*i]/tile)+cols*Math.floor(xyz[3*i+1]/tile)}
  function front(i){
   if(seen[i]!==1)return seen[i]===2;
   const x=xyz[i*3],y=xyz[i*3+1],z=xyz[i*3+2];
   for(const t of faces[tileAt(i)]||[]){
    const a=3*tri[t],b=3*tri[t+1],c=3*tri[t+2];if(a===i*3||b===i*3||c===i*3)continue;
    if(Math.min(xyz[a+2],xyz[b+2],xyz[c+2])>=z-1e-7)continue;
    const ux=xyz[b]-xyz[a],uy=xyz[b+1]-xyz[a+1],vx=xyz[c]-xyz[a],vy=xyz[c+1]-xyz[a+1],det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-9)continue;
    const r=((x-xyz[a])*vy-(y-xyz[a+1])*vx)/det,s=(ux*(y-xyz[a+1])-uy*(x-xyz[a]))/det;
    if(r< -1e-6||s< -1e-6||r+s>1.000001)continue;
    const depth=xyz[a+2]*(1-r-s)+xyz[b+2]*r+xyz[c+2]*s;
    if(depth>=-1&&depth<z-1e-7){seen[i]=-1;return false}
   }
   seen[i]=2;return true;
  }
  function around(i){
   const near=new Set();for(const t of faces[tileAt(i)]||[]){
    if(tri[t]!==i&&tri[t+1]!==i&&tri[t+2]!==i)continue;
    for(let q=t;q<t+3;q++){const j=tri[q];if(j!==i&&seen[j]>0&&front(j))near.add(j)}
   }return near;
  }
  return raster={key,xyz,tile,rows,cols,verts,front,around};
 }
 function weights(i){
  const a=new Map(),row=stroke.changes.has(i)?stroke.changes.get(i):stored()[i];let sum=0;
  for(let k=0;k<(row?row.length:slots);k++){
   const id=row?stable[row[k][0]]:remap[source.joints[i*slots+k]],v=row?row[k][1]:source.weights[i*slots+k];
   if(!(v>0)||!Number.isFinite(v)||!live.has(id))continue;
   a.set(id,(a.get(id)||0)+v);sum+=v;
  }
  if(sum)for(const [id,v] of a)a.set(id,v/sum);
  return a;
 }
 // Other influences retain their relative share. Erasing the sole influence
 // requires a real surviving parent: never bind to an arbitrary unrelated bone.
 function modify(i,amount){
  const a=weights(i),initial=a.get(target)||0;let v=initial;
  if(mode==='add')v+=amount*(1-v);
  else if(mode==='erase')v*=1-amount;
  else{
   const near=raster.around(i);if(!near.size)return;
   let average=0;for(const j of near)average+=value(j);v+=(average/near.size-v)*amount;
  }
  if(Math.abs(v-initial)<1e-7)return;
  if(v<1e-5)v=0;if(v>.99999)v=1;
  a.delete(target);
  if(v<1&&!a.size){
   let parent=live.get(target)?.parent,steps=live.size;
   while(live.has(parent)&&palette&&!palette.has(parent)&&--steps)parent=live.get(parent).parent;
   if(initial===0)v=1;
   else if(live.has(parent)&&parent!==target&&steps>0)a.set(parent,1);
   else{stroke.skip++;return}
  }
  const row=[];if(v>0)row.push([target,v]);
  if(v<1){let sum=0;for(const w of a.values())sum+=w;for(const [id,w] of a)row.push([id,(1-v)*w/sum])}
  if(!row.length||row.length>cap||row.some(([id,x])=>!(x>0&&Number.isFinite(x))||palette&&!palette.has(id))){stroke.skip++;return}
  row.sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
  const unit=palette?255:1000000;let left=unit;
  for(const item of row){item[1]=Math.max(1,Math.round(item[1]*unit));left-=item[1]}
  row[0][1]+=left;for(const item of row)item[1]/=unit;
  const after=row.find(t=>t[0]===target)?.[1]||0;
  if(Math.abs(initial-after)<1e-7)return;
  return [row,after,initial];
 }
 function dab(x,y){
  if(!stroke)return;
  const r=stroke.rect,px=x-r.left,py=y-r.top;
  ring.style.left=x+'px';ring.style.top=y+'px';ring.hidden=false;
  if(stroke.last&&Math.hypot(x-stroke.last[0],y-stroke.last[1])<Math.max(1,radius*.09))return;
  const {xyz,cols,rows,tile,verts,front}=raster,staged=[];stroke.last=[x,y];
  scan:for(let by=Math.max(0,Math.floor((py-radius)/tile));by<=Math.min(rows-1,Math.floor((py+radius)/tile));by++){
   for(let bx=Math.max(0,Math.floor((px-radius)/tile));bx<=Math.min(cols-1,Math.floor((px+radius)/tile));bx++){
    for(const i of verts[bx+by*cols]||[]){
     if(stroke.changes.size+staged.length>=limit){stroke.full=true;break scan}
     const dx=xyz[3*i]-px,dy=xyz[3*i+1]-py,d=(dx*dx+dy*dy)/(radius*radius);
     if(d>=1||!front(i))continue;
     if(mode==='restore'){
      if(stored()[i]&&!stroke.changes.has(i))staged.push([i,null,rawValue(i),value(i)]);
     }else{
      const change=modify(i,power*.01*(1-d)**2);if(change)staged.push([i,...change]);
     }
    }
   }
  }
  // Delay applying a smooth dab until all neighbours have been read.
  for(const [i,row,after,before] of staged){stroke.changes.set(i,row);color(i,after);total+=(after>0)-(before>0)}
  if(staged.length){colors.needsUpdate=true;counts();S.draw()}
 }
 function cancelFrame(){if(frame)cancelAnimationFrame(frame);frame=0;next=null}
 function finish(commit){
  if(!stroke)return;cancelFrame();ring.hidden=true;const st=stroke;stroke=null;
  if(!commit){refresh();say('本笔已取消');return}
  const n=st.changes.size;
  if(!n){counts();say(st.skip?'无法分配：槽已满、无可用父骨或超出调色板。':'未改动顶点。可放大模型或增大半径。');return}
  const b=data(),before=stored();if(before!==st.before){refresh();say('工程已切换，取消本笔');return}
  const nextPaint={...before};for(const [i,row] of st.changes){if(row)nextPaint[i]=row;else delete nextPaint[i]}
  b.paint=nextPaint;let ok=false;try{ok=window.Fx.save()===true}catch(_){}
  if(!ok){b.paint=before;refresh();say('保存失败，已还原本笔。请缩小笔刷范围或减少工程编辑。');return}
  counts();say(`已保存 ${n} 个顶点${st.full?' · 已到单笔上限，请放大后分笔涂抹':''}${st.skip?' · 已跳过满槽或无可用父骨处':''}`);
  if(window.Bones.paintChanged)window.Bones.paintChanged(before);else window.Bones.refresh();
 }
 function consume(e){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
 function down(e){
  if(!busy())return;consume(e);
  if(stroke||e.isPrimary===false||e.button>0){finish(false);return}
  try{
   const r=S.canvas.getBoundingClientRect();raster=project(r);S.canvas.setPointerCapture?.(e.pointerId);
   stroke={id:e.pointerId,rect:r,before:stored(),changes:new Map(),skip:0,full:false};
   ring.style.width=ring.style.height=radius*2+'px';dab(e.clientX,e.clientY);
  }catch(e){finish(false);say(e.message||'热图拾取失败')}
 }
 function move(e){if(!busy())return;consume(e);if(!stroke||stroke.id!==e.pointerId)return;
  next=[e.clientX,e.clientY];if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(stroke&&next)dab(...next);next=null});
 }
 function up(e){if(!busy())return;consume(e);if(!stroke||stroke.id!==e.pointerId)return;
  const valid=e.type==='pointerup';if(valid)dab(e.clientX,e.clientY);finish(valid);
 }
 function leave(){
  on=false;cancelFrame();stroke=null;raster=null;
  if(ring)ring.remove();ring=null;
  if(overlay){S.mesh.remove(overlay);overlay.geometry.dispose();views.forEach(v=>v.dispose());overlay=colors=views=null;S.draw()}
  if(ui)ui.remove();ui=info=status=owner=null;target=-1;
 }
 function init(stage){
  leave();if(detach)detach();S=stage;T=window.THREE;const canvas=S.canvas;if(!canvas?.addEventListener)return;
  const events={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up};
  for(const [key,fn] of Object.entries(events))canvas.addEventListener(key,fn,{capture:true,passive:false});
  detach=()=>{for(const [key,fn] of Object.entries(events))canvas.removeEventListener(key,fn,true)};
 }
 function panel(parent,boneId){
  leave();css();owner=parent;target=Number(boneId);ui=element(parent,'section',null,'b7');
  if(!S||!S.mesh||!S.camera||!S.canvas){element(ui,'small','等待模型载入…');return}
  live=new Map(window.Bones.active().map(b=>[b.id,b]));
  if(!live.has(target)){element(ui,'small','请选择一根有效骨骼');return}
  source=S.source8||S.data;slots=S.source8?8:4;cap=S.source8?6:4;palette=S.source8?new Set(S.source8.palette):null;
  const n=S.mesh.geometry.getAttribute('position').count;
  if(source.joints?.length!==n*slots||source.weights?.length!==n*slots){element(ui,'small','权重源与顶点数不匹配，已停用笔刷');return}
  if(palette&&!palette.has(target)){element(ui,'small','此骨骼不在原 MESH 调色板内，不能写入权重。','b7warn');return}
  if(!data().paint)data().paint={};
  remap=window.Bones.remap();stable=window.Bones.remap(undefined,false);
  element(ui,'strong','权重热图 · #'+target);info=element(ui,'small');element(ui,'div',null,'b7bar');
  element(ui,'small','蓝 0　→　绿 0.5　→　红 1　·　最多 '+cap+' 根影响');
  const toggleRow=element(ui,'div',null,'b7row');
  const toggle=button(toggleRow,'启用笔刷',()=>{
   if(on)finish(false);on=!on;toggle.textContent=on?'暂停 · 调整视角':'启用笔刷';toggle.setAttribute('aria-pressed',String(on));
   if(on){S.mesh.visible=true;S.sync();say('单指涂抹前景 · 松手保存 · 多指取消当前笔画')}
   else say('可旋转模型或选择其他骨骼');
  });
  button(toggleRow,'撤销上一步',()=>{finish(false);window.Bones.revert()});
  const modes=element(ui,'div',null,'b7row'),buttons=[];
  for(const [key,label] of [['add','添加'],['erase','擦除'],['smooth','平滑'],['restore','恢复原值']]){
   const b=button(modes,label,()=>{finish(false);mode=key;for(const [k,v] of buttons)v.setAttribute('aria-pressed',String(k===mode));say(mode==='restore'?'涂抹恢复该顶点全部原始权重。':on?'单指涂抹，松手保存':'请先启用笔刷')});
   buttons.push([key,b]);b.setAttribute('aria-pressed',String(key===mode));
  }
  slider('半径',4,100,radius,' px',v=>{radius=v});slider('力度',1,100,power,'%',v=>{power=v});
  status=element(ui,'small','启用笔刷后单指涂抹；恢复原值会重置涂过顶点的全部影响。','b7warn');
  ring=element(document.body,'div',null,'b7-ring');ring.hidden=true;heat();
 }
  window.Brush7={init,panel,leave,busy,active:busy,sync,refresh};return window.Brush7;
})();
