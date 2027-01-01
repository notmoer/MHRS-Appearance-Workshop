const assert=require('node:assert/strict');global.window=global;require('../assets/three.js');const T=THREE;const buttons={},inputs=[];
class E{constructor(t){this.style={};this.classList={toggle(){}};this.isConnected=true;if(t==='input')inputs.push(this)}appendChild(c){buttons[c.textContent]=c}remove(){this.isConnected=false}setAttribute(){}getBoundingClientRect(){return {width:200,height:200,left:0,top:0}}}
global.document={body:new E(),createElement:t=>new E(t)};
const evt={},canvas=new E();canvas.addEventListener=(k,f)=>evt[k]=f;canvas.removeEventListener=k=>delete evt[k];
const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,-.7,-.4,0,-.1,-.4,0,.5,0,0,.1,-.4,0,.7,-.4,0,0,-.1,0,-.065,-.4,0,.065,-.4,0],3));g.setIndex([0,1,2,3,4,5,6,7,8]);g.addGroup(0,9,0);
const mesh=new T.Mesh(g,[new T.MeshBasicMaterial({side:T.DoubleSide})]),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);camera.position.z=3;camera.updateProjectionMatrix();
const S={mesh,camera,canvas,bones:new T.Group(),data:{parts:[{name:'cloth'}],joints:new Int32Array(36).fill(1),weights:Float32Array.from({length:36},(_,i)=>+(i%4===0))},sync(){},draw(){}};
let state={region:{6:77},physics:{1:'skirt'},paint:{}},picked;global.Bones={active:()=>[{id:1,name:'skirt1',parent:0,point:[0,0,0]}]};require('../assets/region2.js');Region2.init(S,{remap:()=>[0,1],state:()=>state,locate:a=>picked=a,commit:v=>state.region=v});
function tap(x,y){for(let type of ['pointerdown','pointerup'])evt[type]({type,pointerId:1,clientX:x,clientY:y,stopImmediatePropagation(){}})}
const click=n=>buttons[n].onclick();const setRadius=n=>{let size=inputs.find(b=>b.type==='range');size.value=n;size.oninput()};
Region2.panel(new E(),'pick');tap(50,106);click('确认选中 → 骨骼效果');assert.deepEqual(picked,[1]);
Region2.panel(new E(),'brush');assert(buttons['涂物理'].disabled);tap(50,106);tap(150,106);assert(!buttons['涂物理'].disabled);
click('减选');setRadius(8);tap(50,100);click('涂物理');click('固定');setRadius(100);tap(100,115);assert.deepEqual(state.region,{1:0,2:0,3:0,4:0,5:0,6:77});
click('补选');setRadius(8);tap(50,100);click('涂物理');tap(50,100);assert.equal(state.region[0],0);click('一键去除选取');assert(buttons['涂物理'].disabled);
const before=JSON.stringify(state.region);click('涂物理');assert.equal(before,JSON.stringify(state.region));tap(150,106);click('恢复选区效果');assert.deepEqual(state.region,{0:0,1:0,2:0,6:77});tap(150,106);assert(buttons['涂物理'].disabled);click('转视角');assert(!Region2.busy());Region2.leave();console.log('PASS: 3 disconnected pieces, multi-select, add/remove, filter, deselect, scoped reset, camera, original bone pick');

// One static vertex, one mixed, one driven only by slot 8. Stable ID 1 was deleted.
const elements=[];document.createElement=t=>{const el=new E(t);elements.push(el);return el};
const shown=text=>elements.some(e=>e.textContent===text);
const live=[{id:0,name:'body',point:[0,0,0]},{id:2,name:'hem',point:[1,0,0]}];
Bones.active=()=>live;
S.source8={joints:new Int32Array(72),weights:new Float32Array(72)};
S.source8.joints[23]=2;S.source8.weights[23]=1;S.source8.weights[0]=1;
state={physics:{2:'skirt'},paint:{1:[[0,.99],[2,.01]]},region:{0:27,1:0,2:35}};
const snapshot=JSON.stringify(state);
Region2.init(S,{remap:()=>[0,0,2],state:()=>state,commit:v=>state.region=v});
Region2.panel(new E(),'brush');tap(50,106);assert(shown('已选 3 · 可刷 2 · 非物理 1'));
Region2.prune();assert(shown('已选 2 · 可刷 2 · 非物理 0'));assert.equal(JSON.stringify(state),snapshot);
Region2.prune();assert(shown('已剔除 0 · 保留 2 个动态顶点 · 已刷效果未改变'));
const pageButtons=[new E(),new E(),new E()];document.getElementById=()=>({children:pageButtons,addEventListener(){}});
require('../assets/studio.js');const report={ready:true,model:'m',lastModel:'m',mode:1,fxCount:1,status:'ok',physicsHits:[{source:1,part:'skirt',vertices:17}]};
statusStudio(report);Region2.panel(new E(),'inspect');assert(shown('带权候选 2'));assert(shown('#2 hem'));
click('实际命中 1');assert(shown('裙摆 · 命中 17 点'));assert.equal(S.bones.children[0].geometry.attributes.position.count,1);
for(const change of [{changed:true},{lastModel:'other'},{mode:3},{status:'error'},{physicsHits:null}]){
 statusStudio({...report,...change});assert(!physicsReport().hits);assert.equal(S.bones.children.length,0);
}
statusStudio({...report,status:'risk'});assert(shown('动作验收未通过 · 整模实际命中 · 按成品权重统计'));
tap(50,106);assert(shown('cloth 邻域 · 3 顶点 · 带权不等于生效'));
Region2.panel(new E(),'brush');tap(50,106);assert(buttons['涂物理'].disabled);
tap(50,106);click('恢复选区效果');assert.deepEqual(state.region,{0:27});
state.physics={};Region2.panel(new E(),'brush');Region2.prune();assert(buttons['涂物理'].disabled);assert(shown('已剔除 3 · 保留 0 个动态顶点 · 已刷效果未改变'));
Region2.leave();console.log('PASS: mixed/static, slot 8, pruned selection, region safety, packed IDs, report gating, risk, local pick');
