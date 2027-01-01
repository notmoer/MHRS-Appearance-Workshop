'use strict';
const el=id=>document.getElementById(id);
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
async function start(nativeName){
 const T=window.THREE, canvas=el('screen');
 const response=await fetch('model');if(!response.ok)throw Error('预览文件不可用或 PMX 大于 96 MB');
 const data=parsePmx(await response.arrayBuffer());
 const source8=await window.nativeSkin7(nativeName,data);
 let renderer;try{renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})}catch(e){throw Error('WebGL 不可用，请更新 Android 系统 WebView 后重试')}
 renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.01,160);
 const orbit=new T.Group(),pivot=new T.Group();scene.add(orbit);orbit.add(pivot);
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(data.pos,3));geo.setAttribute('normal',new T.BufferAttribute(data.normal,3));geo.setAttribute('uv',new T.BufferAttribute(data.uv,2));geo.setIndex(new T.BufferAttribute(data.tri,1));
 geo.computeBoundingBox();const center=geo.boundingBox.getCenter(new T.Vector3()),size=geo.boundingBox.getSize(new T.Vector3());
 const scale=2/Math.max(size.x,size.y,size.z,.00001);pivot.scale.setScalar(scale);pivot.position.copy(center).multiplyScalar(-scale);
 const mats=data.parts.map((p,i)=>{
  geo.addGroup(p.start,p.size,i);
  return new T.MeshLambertMaterial({color:new T.Color(...p.rgb.map(v=>clamp(v,0,1))),opacity:clamp(p.opacity,0,1),side:T.DoubleSide,transparent:p.opacity<1,alphaTest:.025});
 });
 const mesh=new T.Mesh(geo,mats);pivot.add(mesh);
 scene.add(new T.HemisphereLight(0xffffff,0xe3edf9,2.15));const sun=new T.DirectionalLight(0xfff5e7,1.48);sun.position.set(2,4,5);scene.add(sun);
 const bones=new T.Group(),points=[],edges=[];pivot.add(bones);bones.visible=false;
 for(const b of data.bones){points.push(...b.point);if(data.bones[b.parent])edges.push(...b.point,...data.bones[b.parent].point)}
 function lineGeo(a){return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(a,3))}
 const lines=new T.LineSegments(lineGeo(edges),new T.LineBasicMaterial({color:0x8dffdc,depthTest:false,transparent:true,opacity:.87}));lines.renderOrder=5;
 const joints=new T.Points(lineGeo(points),new T.PointsMaterial({color:0xffcd78,depthTest:false,transparent:true,size:4,sizeAttenuation:false}));joints.renderOrder=6;bones.add(lines,joints);
 el('stats').textContent=`${data.tri.length/3} 面 · ${data.parts.length} 部件 · ${data.bones.length} 骨骼`;
 let pending=false,zoom=1,span=2.7;
 function draw(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;renderer.render(scene,camera)})}
 function update(){camera.zoom=zoom;camera.updateProjectionMatrix();draw()}
 function resize(){const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;
  span=1.29*scale*Math.max(size.y,size.x/camera.aspect,size.z,.00001);camera.position.z=span/(2*Math.tan(camera.fov*Math.PI/360))+.45*scale*size.z;update()}
 window.addEventListener('resize',resize);if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas);resize();
 const mod=el('model'),sk=el('skeleton'),only=el('only');sk.disabled=only.disabled=!data.bones.length;
 function sync(){mod.classList.toggle('active',mesh.visible);sk.classList.toggle('active',bones.visible);only.classList.toggle('active',bones.visible&&!mesh.visible);if(window.Brush7?.sync)Brush7.sync();window.Region2?.sync();draw()}
 mod.onclick=()=>{if(!bones.visible&&!data.bones.length)return;mesh.visible=!mesh.visible;if(!mesh.visible)bones.visible=true;sync()};
 sk.onclick=()=>{bones.visible=!bones.visible;if(!bones.visible)mesh.visible=true;sync()};
 only.onclick=()=>{const on=mesh.visible;mesh.visible=!on;bones.visible=on;sync()};
 el('wire').onclick=()=>{const on=el('wire').classList.toggle('active');for(const m of mats){m.wireframe=on;m.needsUpdate=true}draw()};
 const panel=el('panel');el('parts').onclick=()=>{panel.hidden=!panel.hidden};el('close').onclick=()=>{panel.hidden=true};
 const checks=data.parts.map((p,i)=>{const row=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=true;
  check.onchange=()=>{mats[i].visible=check.checked;mesh.visible=true;sync()};row.append(check,document.createTextNode(p.name.slice(0,128)+' · '+p.size/3+' 面'));el('list').appendChild(row);return check});
 el('all').onclick=()=>{checks.forEach((c,i)=>{c.checked=true;mats[i].visible=true});mesh.visible=true;sync()};
 function magnify(ratio){zoom=clamp(zoom*ratio,.28,18);update()}
 el('plus').onclick=()=>magnify(1.28);el('minus').onclick=()=>magnify(1/1.28);el('reset').onclick=()=>{orbit.rotation.set(0,0,0);orbit.position.set(0,0,0);zoom=1;update()};
 const touches=new Map();canvas.onpointerdown=e=>{if(Brush7.busy()||Region2.busy())return;canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,e)};
 canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>touches.delete(e.pointerId);
 canvas.onpointermove=e=>{if(Brush7.busy()||Region2.busy())return;const prev=touches.get(e.pointerId);if(!prev)return;const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;touches.set(e.pointerId,e);
  if(touches.size===1){orbit.rotation.order='XYZ';orbit.rotation.y+=dx*.009;orbit.rotation.x=clamp(orbit.rotation.x+dy*.009,-1.57,1.57)}
  else if(touches.size===2){const peer=Array.from(touches.values()).find(p=>p.pointerId!==e.pointerId);const dist=a=>Math.max(4,Math.hypot(peer.clientX-a.clientX,peer.clientY-a.clientY));
   const amount=span/(2*zoom*canvas.clientHeight);orbit.position.x+=dx*amount;orbit.position.y-=dy*amount;magnify(dist(e)/dist(prev))}draw()};
 canvas.addEventListener('webglcontextlost',()=>{el('error').textContent='显存不足，请返回后重新打开预览'});
 Fx.attach({data,mesh,pivot,lines,joints,bones,draw,sync,camera,canvas,source8});window.inspectModel(data);
 const refs=Array.from(new Set(data.parts.map(p=>p.tex).filter(i=>i>=0)));
 let failed=0,used=0;
 for(let n=0;n<refs.length;n++){
  const id=refs[n];el('state').textContent=`载入贴图 ${n+1} / ${refs.length}`;
  if(used>25000000){failed+=refs.length-n;break}
  const image=new Image();const ok=await new Promise(resolve=>{image.onload=()=>resolve(true);image.onerror=()=>resolve(false);image.src='tex/'+id});
  if(!ok){failed++;continue}used+=image.width*image.height;
  const map=new T.Texture(image);map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.wrapS=map.wrapT=T.RepeatWrapping;map.needsUpdate=true;
  data.parts.forEach((p,i)=>{if(p.tex===id){mats[i].map=map;mats[i].needsUpdate=true}});draw();
 }
 window.refreshMaterials();el('state').textContent=[failed?`${failed} 张贴图未显示，使用材质色`:'',data.boneError?'骨架数据无法读取':''].filter(Boolean).join(' · ');
}
window.loadStage=name=>start(name).catch(e=>{el('stats').textContent='3D 预览';el('state').textContent='';el('error').textContent=e.message+'\n仍可查看工程资源。'});
