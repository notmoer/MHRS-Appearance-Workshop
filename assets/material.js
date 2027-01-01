'use strict';
// PMX layers / Three.js r160. Keep stage material identities and shared textures.
(()=>{
const defs={visible:true,source:-1,tint:'#ffffff',brightness:1,saturation:1,contrast:1,opacity:1,emission:0,cel:false,steps:4,outline:0,plate:false,metalness:.85,roughness:.24,coat:.5};
const layers=()=>window.Fx.data().materials, mesh=()=>window.Fx.mesh();
const limit=(n,max=1,min=0)=>Math.min(max,Math.max(min,Number(n)||0));
const states=new WeakMap();
function get(i){return Object.assign({},defs,layers()[i])}
function draw(){if(typeof window.Fx.draw==='function')window.Fx.draw();else window.dispatchEvent(new Event('resize'))}
const shaderHead=`
uniform vec3 fxTint;
uniform vec3 fxTone;
uniform vec3 fxPlate;
uniform vec2 fxCelGlow;
`;
const tone=`
#include <map_fragment>
vec3 fxC=pow(max(diffuseColor.rgb,vec3(0.0)),vec3(1.0/2.2))*fxTint;
fxC=mix(vec3(dot(fxC,vec3(.2126,.7152,.0722))),fxC,fxTone.y);
fxC=clamp((fxC-.5)*fxTone.z+.5,0.,1.);
diffuseColor.rgb=pow(min(fxC*fxTone.x,vec3(1.)),vec3(2.2));
`;
const surface=`
if(fxCelGlow.x>0.){
 float fxShade=clamp(dot(normal,normalize(vec3(.4,.75,.55)))*.5+.5,0.,1.);
 float fxSteps=max(2.,fxCelGlow.x);
 float fxLevel=min(fxSteps-1.,floor(fxShade*fxSteps))/(fxSteps-1.);
 outgoingLight=diffuseColor.rgb*(.27+.82*fxLevel);
}
if(fxPlate.x>=0.){
 // Studio-strip reflections: no cube map or extra texture allocation.
 vec3 fxEye=normalize(vViewPosition);
 vec3 fxRef=reflect(-fxEye,normal);
 float fxFall=pow(1.-clamp(dot(normal,fxEye),0.,1.),3.);
 float fxBlur=fxPlate.y;
 float fxStrip=exp(-abs(fxRef.y+.28*fxRef.x-.35)*mix(28.,2.,fxBlur));
 float fxSpec=pow(max(dot(fxRef,normalize(vec3(.6,.7,.5))),0.),mix(110.,5.,fxBlur));
 vec3 fxSky=mix(vec3(.08,.12,.2),vec3(.86,.92,1.),smoothstep(-.32,.35,fxRef.y));
 vec3 fxMetal=diffuseColor.rgb*(.26+fxSky+fxStrip*(1.3-fxBlur));
 outgoingLight=mix(outgoingLight,fxMetal,fxPlate.x)+vec3((.1+fxPlate.z)*(.7*fxSpec+.35*fxFall+.28*fxStrip)*(1.-.65*fxBlur));
}
outgoingLight+=fxCelGlow.y*diffuseColor.rgb;
#include <opaque_fragment>
`;
function attach(mat,T){
 const uniforms={fxTint:{value:new T.Vector3(1,1,1)},fxTone:{value:new T.Vector3(1,1,1)},fxPlate:{value:new T.Vector3(-1,0,0)},fxCelGlow:{value:new T.Vector2(0,0)}};
 const base=mat.onBeforeCompile;
 mat.onBeforeCompile=function(shader,renderer){
  if(base)base.call(this,shader,renderer);
  Object.assign(shader.uniforms,uniforms);
  shader.fragmentShader=shaderHead+shader.fragmentShader.replace('#include <map_fragment>',tone).replace('#include <opaque_fragment>',surface);
 };
 mat.customProgramCacheKey=()=> 'atelier-layer-fx-1';mat.needsUpdate=true;
 return uniforms;
}
function init(obj,T){
 const s={rows:obj.material.map(m=>({rgb:m.color.clone(),opacity:m.opacity,original:m.map,assigned:m.map,wasVisible:true})),shell:null};
 states.set(obj,s);return s;
}
function line(obj,s,i,width,T){
 if(!width&&!s.shell)return;
 if(!s.shell){
  const off=new T.MeshBasicMaterial({visible:false});
  s.shell=new T.Mesh(obj.geometry,s.rows.map(()=>off));s.shell.renderOrder=2;s.shell.name='材质描边';
  s.shell.raycast=()=>{};obj.add(s.shell);
 }
 const r=s.rows[i];
 if(width&&!r.edge){
  const edge=new T.MeshBasicMaterial({color:0x10131a,side:T.BackSide,depthWrite:false});
  r.edge=edge;s.shell.material[i]=edge;r.px={value:new T.Vector2()};
  edge.onBeforeCompile=shader=>{
   shader.uniforms.fxExpand=r.px;
   shader.vertexShader='uniform vec2 fxExpand;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    vec2 fxDir=(normalMatrix*normal).xy;
    gl_Position.xy+=fxExpand*fxDir/max(.001,length(fxDir))*gl_Position.w;`);
  };
  edge.onBeforeRender=(renderer)=>{
   const c=renderer.domElement;r.px.value.set(2*r.width/Math.max(1,c.clientWidth),2*r.width/Math.max(1,c.clientHeight));
  };
 }
 if(r.edge){r.width=width;r.edge.visible=width>0&&obj.material[i].visible&&obj.material[i].opacity>0}
}
function apply(obj,s,i,T){
 const v=get(i),m=obj.material[i],r=s.rows[i];
 const src=Number.isInteger(v.source)&&s.rows[v.source]||r;
 const map=src.original,alpha=limit(src.opacity)*limit(v.opacity),transparent=alpha<1;
 if(!!m.map!==!!map||m.transparent!==transparent)m.needsUpdate=true;
 m.color.copy(src.rgb);m.opacity=alpha;m.transparent=transparent;m.map=r.assigned=map;
 if(v.visible===false||r.wasVisible===false)m.visible=v.visible!==false;
 r.wasVisible=v.visible!==false;
 if(!r.u&&layers()[i])r.u=attach(m,T);
 if(r.u){
  const n=/^#[0-9a-f]{6}$/i.test(v.tint)?parseInt(v.tint.slice(1),16):0xffffff;
  r.u.fxTint.value.set((n>>16)/255,((n>>8)&255)/255,(n&255)/255);
  r.u.fxTone.value.set(limit(v.brightness,2),limit(v.saturation,2),limit(v.contrast,2));
  r.u.fxPlate.value.set(v.plate?limit(v.metalness):-1,limit(v.roughness),limit(v.coat));
  r.u.fxCelGlow.value.set(v.cel?Math.round(limit(v.steps,8,2)):0,limit(v.emission));
 }
 line(obj,s,i,limit(v.outline,3),T);
}
let frame=0;
window.refreshMaterials=function(){
 const T=window.THREE,obj=window.Fx&&mesh();
 if(!T||!obj||!Array.isArray(obj.material)||!window.Fx.data())return;
 const s=states.get(obj)||init(obj,T);
 // Original texture loading is async. Read all source maps before assigning any target.
 obj.material.forEach((m,i)=>{const r=s.rows[i];if(m.map!==r.assigned)r.original=m.map});
 for(let i=0;i<s.rows.length;i++)apply(obj,s,i,T);
 if(s.shell)s.shell.visible=s.rows.some(r=>r.edge&&r.edge.visible);
 draw();
};
function preview(i){
 if(frame)cancelAnimationFrame(frame);
 frame=requestAnimationFrame(()=>{
  frame=0;const obj=mesh(),s=states.get(obj);
  if(!s||!s.rows[i]){window.refreshMaterials();return}
  apply(obj,s,i,window.THREE);if(s.shell)s.shell.visible=s.rows.some(r=>r.edge&&r.edge.visible);draw();
 });
}
function make(p,t,text,cls){const x=document.createElement(t);if(cls)x.className=cls;if(text!=null)x.textContent=text;p.appendChild(x);return x}
function style(){
 if(document.getElementById('layerFxStyle'))return;
 const el=make(document.head,'style',`
 .layerFx{background:var(--panel,#171d25);border:1px solid var(--line);border-radius:8px;padding:8px 11px;margin-block:8px;line-height:1.45}
 .layerFx label{display:grid;grid-template-columns:6em minmax(0,1fr) 3.4em;align-items:center;gap:6px;border:0;min-height:35px;margin:0}
 .layerFx summary{padding:0;color:var(--mint);min-height:36px;background:none!important}
 .layerFx details{border-top:1px solid var(--line);margin-top:5px;padding-block:4px}
 .layerFx output{color:var(--mint);text-align:right;font-variant-numeric:tabular-nums}
 .layerFx select,.layerFx input:not([type=range]){grid-column:2/4;justify-self:end}
 .layerFx select{min-width:0;max-width:100%;text-overflow:ellipsis}
 .layerFx input{margin:0;padding:0;accent-color:var(--mint)}.layerFx input[type=range]{width:100%;height:32px;touch-action:pan-y}
 .layerFx input[type=color]{width:65px;height:28px}.layerFx input[type=checkbox]{width:21px;height:21px}
 .layerFx p{margin:5px 0;color:var(--muted);font-size:.91em;overflow-wrap:anywhere}
 .layerFx .layerOps{display:flex;gap:6px;flex-wrap:wrap;margin-block:6px}
 .layerFx button{font-size:.96em;min-height:34px;flex:auto;background:#24303d;color:var(--fg)}.layerFx button:active{background:var(--sel);color:var(--mint)}
 `);el.id='layerFxStyle';
}
window.paintMaterial=function(panel,index){
 const i=Number(index);if(!panel||!Number.isInteger(i)||i<0)return;
 style();const box=make(panel,'div',null,'layerFx');
 const obj=mesh(),n=obj&&Array.isArray(obj.material)?obj.material.length:0;
 function paint(){
  const open=Array.from(box.querySelectorAll('details')).map(x=>x.open);box.textContent='';
  const v=get(i);let group=box,num=0;
  function section(title){const d=make(box,'details');d.open=open[num]===undefined?num===0:open[num];num++;make(d,'summary',title);group=make(d,'div')}
  function set(key,value){v[key]=value;layers()[i]=Object.assign({},layers()[i],{[key]:value});preview(i)}
  function slider(key,title,max=1,step=.01,min=0){
   const row=make(group,'label',title),c=make(row,'input'),o=make(row,'output');
   c.type='range';c.min=min;c.max=max;c.step=step;c.value=limit(v[key],max,min);
   const show=()=>o.textContent=Number(c.value).toFixed(step===1?0:step===.1?1:2);show();
   c.oninput=()=>{show();set(key,+c.value)};c.onchange=()=>{c.oninput();window.Fx.save()};
  }
  function flag(key,title){const c=make(make(group,'label',title),'input');c.type='checkbox';c.checked=!!v[key];c.onchange=()=>{set(key,c.checked);window.Fx.save()}}
  function action(p,title,fn){const b=make(p,'button',title);b.type='button';b.onclick=fn;return b}
  function commit(){window.refreshMaterials();window.Fx.save();if(box.isConnected)paint()}
  function all(btn,patch){
   if(btn.dataset.ask!=='1'){
    const original=btn.textContent;btn.textContent='确认应用到全部？';btn.dataset.ask='1';
    setTimeout(()=>{btn.textContent=original;btn.dataset.ask=''},3000);return;
   }
   for(let j=0;j<n;j++)layers()[j]=Object.assign({},layers()[j],patch);commit();
  }
  flag('visible','显示此层');
  if(n>1){
   const select=make(make(box,'label','材质改绑'),'select'),names=document.querySelectorAll('#list label');
   make(select,'option','原始材质').value='-1';
   for(let j=0;j<n;j++)if(j!==i)make(select,'option','#'+j+'  '+(names[j]?names[j].textContent.slice(0,55):'材质')).value=String(j);
   select.value=String(v.source);select.onchange=()=>{set('source',Number(select.value));window.Fx.save()};
  }
  section('调色与透明度');
  const c=make(make(group,'label','叠加色'),'input');c.type='color';c.value=v.tint;c.oninput=()=>set('tint',c.value);c.onchange=()=>{c.oninput();window.Fx.save()};
  slider('brightness','亮度',2);slider('saturation','饱和度',2);slider('contrast','对比度',2);slider('opacity','不透明度');slider('emission','自发光');
  section('卡通与描边');flag('cel','卡通色阶');slider('steps','色阶数',8,1,2);slider('outline','描边 px',3,.1);
  make(group,'p','描边宽度为 0 时关闭。可与电镀叠加。');
  section('电镀与反射');flag('plate','启用电镀');slider('metalness','金属度');slider('roughness','粗糙度');slider('coat','清漆');
  make(box,'p','色阶、描边和反射为实时预览，游戏内表现以实际导出为准。');
  const ops=make(box,'div',null,'layerOps');
  action(ops,'重置此层',()=>{delete layers()[i];commit()});
  if(n>1){
   const plate=action(ops,'全层电镀',()=>all(plate,{plate:true,metalness:v.metalness,roughness:v.roughness,coat:v.coat}));
   const copy=action(ops,'同步全层效果',()=>{const patch=Object.assign({},v);delete patch.source;delete patch.visible;all(copy,patch)});
  }
 }
 paint();
};
})();
