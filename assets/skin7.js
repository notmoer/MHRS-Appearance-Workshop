'use strict';
window.nativeSkin7=async(name,data)=>{
 if(!name)return null;
 const check=x=>{if(!x)throw Error('原生蒙皮与模型不匹配，不能用四槽预览代替。请重新导入原件。')};
 async function request(path){const r=await fetch(path);check(r.ok);return r}
 const info=await (await request('skin-meta')).json(),rec=info.models.find(x=>x.path===name),n=data.pos.length/3;
 check(rec&&rec.vertices===n&&rec.bones===data.bones.length);
 if(!rec.skin8)return {palette:[],joints:new Int32Array(n*8),weights:new Float32Array(n*8),rigid:true};
 const [map,raw]=await Promise.all(['skin-map','skin-weights'].map(async k=>(await request(k)).arrayBuffer()));
 check(map.byteLength===n*4&&raw.byteLength===16*rec.originalVertices);
 const ids=new DataView(map),bytes=new Uint8Array(raw),palette=rec.palette;
 check(Array.isArray(palette)&&palette.length>0&&palette.length<=256&&palette.every(i=>Number.isInteger(i)&&i>=0&&i<data.bones.length));
 const joints=new Int32Array(n*8),weights=new Float32Array(n*8);
 for(let v=0;v<n;v++){
   const src=ids.getUint32(4*v,true)*16;check(src+16<=bytes.length);
   for(let j=0;j<8;j++){const w=bytes[src+8+j];if(!w)continue;const id=bytes[src+j];check(id<palette.length);joints[v*8+j]=palette[id];weights[v*8+j]=w/255}
 }
 return {joints,weights,palette};
};
