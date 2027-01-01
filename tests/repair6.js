'use strict';
global.window=global;
const assert=require('node:assert/strict');
require('../assets/three.js');require('../assets/region2.js');require('../assets/bones.js');
const T=THREE,buttons={},fields=[];
class E {
 constructor(t){this.t=t;this.children=[];this.style={};this.isConnected=true;this.classList={toggle(){},add(){}};if(t==='select')fields.push(this)}
 appendChild(el){this.children.push(el);if(el.t==='button')buttons[el.textContent]=el}
 set textContent(x){this.valueText=x;for(const c of this.children)c.remove();this.children=[]}
 get textContent(){return this.valueText}
 remove(){this.isConnected=false;for(const c of this.children)c.remove()}
 setAttribute(){} getBoundingClientRect(){return {left:0,top:0,width:200,height:200}}
}
const canvas=new E(),events={};canvas.addEventListener=(k,f,capture)=>{if(capture)events[k]=f};
const tap=x=>{for(const k of ['pointerdown','pointerup'])events[k]({pointerId:1,clientX:x,clientY:106,stopImmediatePropagation(){}})};
const click=name=>{const b=buttons[name];assert(b?.isConnected&&!b.disabled,name);b.onclick()};
global.document={getElementById:()=>true,body:new E(),createElement:t=>new E(t)};
const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,-.7,-.4,0,-.1,-.4,0,.5,0,0,.1,-.4,0,.7,-.4,0],3));g.setIndex([0,1,2,3,4,5]);g.addGroup(0,6,0);g.computeVertexNormals();
const mesh=new T.Mesh(g,[new T.MeshBasicMaterial({side:T.DoubleSide})]),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);camera.position.z=3;camera.updateProjectionMatrix();
const bones=['root','waist','skirt'].map((name,i)=>({name,parent:i-1,point:[0,i,0]}));
const S={mesh,camera,canvas,bones:new T.Group(),lines:new T.LineSegments(),joints:new T.Points(),data:{bones,parts:[{name:'衣片'}],joints:new Int32Array(24).fill(2),weights:Float32Array.from({length:24},(_,i)=>+(i%4===0))},sync(){},draw(){}};
let save=true,req,platform='switch';window.repairContext279=()=>platform;
global.Project279={mapcheck:(json,id)=>req={...JSON.parse(json),id}};
const data={bones:{physics:{2:'skirt'},custom:{2:{gravity:50}},region:{0:52,4:77},paint:{0:[[0,.990591],[1,.009409]],4:[[1,1]]},pose:{1:new T.Matrix4().toArray()},bind:{},deleted:[],added:[],chains:[]}};
global.Fx={data:()=>data,save:()=>save};global.Brush7={leave(){}};
Bones.init(S);const panel=Bones.panel(new E());assert.equal(panel.children[0].children.length,8);
const start=structuredClone(data);
click('模型物理初始化');click('取消');assert.deepEqual(data,start);
click('模型物理初始化');click('确认初始化');assert.deepEqual(data.bones,{...start.bones,physics:{},custom:{},region:{}});click('撤销');assert.deepEqual(data,start);
click('刷区域');tap(50);click('权重修复');click('恢复原生权重');click('确认应用');assert(!data.bones.paint[0]);assert.deepEqual(data.bones.paint[4],[[1,1]]);click('撤销');assert.deepEqual(data,start);
click('清除物理作用');click('确认应用');assert.deepEqual(data.bones.region,{0:52,1:0,2:0,4:77});assert.deepEqual(data.bones.paint,start.bones.paint);click('撤销');
const result={count:6,total:2,stable:[0,1,2],bad:[[0,[[0,.990591,true],[1,.009409,false]]]],options:[[1,'Waist_00']]};
click('修复异常权重');assert.deepEqual(req.selection,[0,1,2]);click('点衣片');tap(150);mapAnswer279(req.id,result);assert(!buttons['预览转移']);tap(150);
const preview=()=>{click('修复异常权重');mapAnswer279(req.id,result);assert.equal(mesh.children[0].geometry.attributes.color.getX(0),1);fields.at(-1).value='1';click('预览转移')};
preview();platform='pc';click('确认应用');assert.deepEqual(data,start);platform='switch';
preview();save=false;click('确认应用');assert.deepEqual(data,start);save=true;
preview();click('确认应用');assert.deepEqual(data.bones.paint,{0:[[1,1]],4:[[1,1]]});click('撤销');assert.deepEqual(data,start);
console.log('PASS two rows, init/cancel/undo, preserve external rows, dynamic only, stale selection/platform, highlight, save rollback, confirmed redistribution');
