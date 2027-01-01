'use strict';
function parsePmx(buffer){
 const view=new DataView(buffer);let off=0;
 function take(n){if(n<0||off+n>view.byteLength)throw Error('PMX 数据不完整');off+=n;return off-n}
 const u=()=>view.getUint8(take(1)), i=()=>view.getInt32(take(4),true),f=()=>{let n=view.getFloat32(take(4),true);if(!Number.isFinite(n))throw Error('PMX 坐标异常');return n};
 const index=n=>n===1?view.getInt8(take(1)):n===2?view.getInt16(take(2),true):i();
 const count=(max,title)=>{const n=i();if(n<0||n>max)throw Error(title+'数量超出预览范围');return n};
 if(i()!==0x20584d50||![2,2.1].includes(Math.round(f()*10)/10)||u()!==8)throw Error('不是 PMX 2.x');
 const codec=new TextDecoder(u()?'utf-8':'utf-16le'),extra=u(),vi=u(),ti=u();take(1);const bi=u();take(2);
 if(extra>4||![vi,ti,bi].every(n=>[1,2,4].includes(n)))throw Error('PMX 索引大小无效');
 function text(){const len=count(1048576,'文本');return codec.decode(new Uint8Array(buffer,take(len),len))}
 for(let j=0;j<4;j++)text();
 const nv=count(1200000,'顶点'),pos=new Float32Array(nv*3),normal=new Float32Array(nv*3),uv=new Float32Array(nv*2);
 const weights=[bi,2*bi+4,4*bi+16,2*bi+40,4*bi+16];
 const joints=new Int32Array(nv*4),influence=new Float32Array(nv*4);
 for(let j=0;j<nv;j++){
  pos[j*3]=f();pos[j*3+1]=f();pos[j*3+2]=-f();
  normal[j*3]=f();normal[j*3+1]=f();normal[j*3+2]=-f();
  uv[j*2]=f();uv[j*2+1]=f();take(16*extra);let w=u();if(w>4)throw Error('未知的权重类型');
  const k=4*j,n=[1,2,4,2,4][w];for(let s=0;s<n;s++)joints[k+s]=index(bi);
  if(n===1)influence[k]=1;else if(n===2){influence[k]=f();influence[k+1]=1-influence[k];if(w===3)take(36)}else for(let s=0;s<4;s++)influence[k+s]=f();take(4);
 }
 const ni=count(9000000,'面索引');if(!ni||ni%3)throw Error('没有可预览的三角面');
 const tri=nv>65535?new Uint32Array(ni):new Uint16Array(ni);
 function vertex(){let v=vi===1?u():vi===2?view.getUint16(take(2),true):view.getUint32(take(4),true);if(v>=nv)throw Error('无效的面索引');return v}
 for(let j=0;j<ni;j+=3){tri[j]=vertex();tri[j+2]=vertex();tri[j+1]=vertex()}
 const nt=count(2048,'贴图');for(let j=0;j<nt;j++)text();
 const nm=count(2048,'材质'),parts=[];let start=0;
 for(let j=0;j<nm;j++){
  let name=text(),en=text();const rgb=[f(),f(),f()],opacity=f();take(28+1+20);
  const tex=index(ti);take(ti+1);take(u()?1:ti);text();const size=count(ni,'材质面');
  if(size%3||start+size>ni)throw Error('材质面分组与模型不符');
  parts.push({name:name||en||'部件 '+(j+1),rgb,opacity,tex:tex>=0&&tex<nt?tex:-1,start,size});start+=size;
 }
 if(start<ni)parts.push({name:'其余网格',rgb:[.7,.8,.8],opacity:1,tex:-1,start,size:ni-start});
 const bones=[];let boneError=false;
 try{
  const nb=count(16384,'骨骼');for(let j=0;j<nb;j++){
   let name=text(),other=text();name=(name||other||'骨骼 '+j).slice(0,100);const point=[f(),f(),-f()],parent=index(bi);take(4);const flags=view.getUint16(take(2),true);
   take(flags&1?bi:12);if(flags&0x300)take(bi+4);if(flags&0x400)take(12);if(flags&0x800)take(24);if(flags&0x2000)take(4);
   if(flags&32){take(bi+8);const n=count(16384,'IK');for(let k=0;k<n;k++){take(bi);if(u())take(24)}}
   bones.push({point,parent,name});
  }
 }catch(e){bones.length=0;boneError=true}
  return {pos,normal,uv,tri,parts,bones,boneError,joints,weights:influence};
}
if(typeof module!=='undefined')module.exports=parsePmx;
