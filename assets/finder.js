'use strict';
(()=>{
const $=id=>document.getElementById(id),input=$('search'),list=$('found'),note=$('findNote');
const desk=window.deskFeatures,studio=window.studioFeatures;
const catalog=[];
function add(title,path,selector,alias='',route={}){
 const item={title,path,selector,alias,...route};catalog.push(item);return item;
}
const open=add('导入素材','工作台','#object a[href="action/open"]','导入模型 打开文件 ZIP PMX MESH PAK 散件 贴图');
add('编辑排版','工作台','#editLayout','设置 布局 主题 配色 颜色');
add('工作台','分页','#pages button:first-child','主页');
add('外观制作','分页','#pages button:nth-child(2)','转换 生成',{page:1});
add('结果导出','分页','#pages button:last-child','查看结果',{page:2});
add('帮助','工作台','#top a[href="action/help"]','教程 说明');
add('继续上次工程','工作台','#resume','恢复工程',{need:'resume',module:0});
add('导出工程 ZIP','工作台','#save','工程包 保存 素材',{need:'project'});
for(const [title,selector,alias] of [
 ['暮蓝 × 杏橙','[data-choice=dusk]','深色 暗色 夜间 蓝色 橙色 暮蓝杏橙'],['杏奶 × 松石青','[data-choice=milk]','浅色 日间 亮色 杏奶松石青'],['默认配色','[data-choice=base]','原版'],['紧凑间距','#density','密度'],['优先查看模型','#first3d','3D'],['恢复默认排版','#defaults','重置'],['目录排序','#sorter button:nth-of-type(2)','顺序 上移 下移'],['保存排版','#saveLayout','保存布局']
])add(title,'编辑排版',selector,(selector.startsWith('[data-choice')?'主题 配色 颜色 ':'')+alias,{layout:true});
add('工程资源','工作台','#scope','筛选 模型文件 贴图文件',{drawer:'nav'});
add('对象摘要','工程资源','#summary summary','文件大小 模型格式',{drawer:'nav',need:'file'});
add('清除私有缓存','工程资源','#tree a[href="action/clear"]','清理',{drawer:'nav',need:'file'});
add('模型目录','工作台','#group','分组 筛选',{drawer:'outline'});
add('调整目录宽度','工作台','#widthGrip','拖动 分栏');
add('贴图概览','工程资源','#scope','贴图预览 图片 查看',{drawer:'nav',need:'images'});
const modules=['模型概览','网格部件','骨骼编辑','材质处理','贴图引用','贴图匹配'];
const mod=modules.map((title,i)=>add(title,'模型目录',`#sections [data-module="${i}"]`,['属性 顶点 三角面','网格列表','骨架 工具','材质编辑','贴图路径','缺图 未匹配'][i],{module:i,drawer:'outline',need:i===2?'bones':i===3?'model':'file'}));
for(const [sub,title] of ['属性','关联','信息'].entries())add('模型'+title,'工作台',`#tabs button:nth-child(${sub+2})`,'',{module:0,sub,need:'file'});
add('查看全部关联明细','贴图匹配','#content a[href="action/links"]','贴图 明细 关系',{module:5,need:'file'});
for(const ext of ['PMX','MESH'])add('另存原生 '+ext,'模型概览',`#content a[href="action/${ext.toLowerCase()}"]`,'导出模型 保存',{module:0,need:ext});
for(const [title,id,alias] of [['全屏预览','expand','放大视图'],['放大','plus','缩放'],['缩小','minus','缩放'],['复位视角','reset','镜头 重置'],['显示模型','model','显隐'],['显示骨骼','skeleton','骨架 显隐'],['只看骨骼','only','骨架'],['线框','wire','网格'],['部件显隐','parts','隐藏 显示全部']])add(title,'3D 预览','#'+id,alias,{module:0,need:'model'});
const bone=(tool,title,label=title,alias='',need='bones')=>add(title,'骨骼编辑 › '+['对齐','增删骨','效果','增删骨','原生','物理骨','刷区域','物理骨','权重修复'][tool],null,alias,{tool,label,need});
for(const [i,title,label,alias] of [[0,'姿势对齐','对齐','姿态'],[1,'新增骨骼','新增骨骼','添加骨 增删骨'],[3,'删除骨骼','删除骨骼','删骨 增删骨'],[2,'骨骼效果','效果','物理效果'],[7,'物理骨查询','物理骨查询','实际负责物理骨骼'],[5,'点部位选骨','点部位选骨','点选'],[4,'原生编辑','原生','蒙皮'],[6,'刷区域','刷区域','区域笔刷 物理范围'],[8,'选区权重修复','权重修复','修复工具 去除非物理作用']])bone(i,title,label,alias);
for(const [i,names] of [[0,'自动对齐 完成对齐 模型物理初始化 复位姿势 撤销 全部复位'],[1,'继承父骨权重 复位新增骨'],[3,'删除所选骨骼'],[2,'应用到所选 复位全部物理'],[4,'编辑此骨物理参数 绑定位置与层级 上移一级 转到父骨 应用绑定 恢复原绑定 复位试摆 试验骨链 从所选骨创建子链 启用笔刷'],[6,'点衣片 补选 减选 转视角 涂物理 仅留动态点 一键去除选取 固定 一半 恢复选区效果'],[7,'带权候选 实际命中'],[8,'恢复原生权重 清除物理作用']])for(const title of names.split(' '))bone(i,title);
bone(0,'女279空模','女279空模','279 模板 参考模型');
for(const axis of ['X','Y','Z'])bone(0,'旋转姿势 · '+axis,'绕 '+axis,'角度 试摆');
bone(0,'搜索骨名与编号','搜索骨名','查找骨骼').selector='#boneTools .bone-search';
bone(4,'调整父骨','调整父骨','改挂 绑定').selector='#boneTools select[aria-label="调整父骨"]';
bone(6,'恢复物理强度','恢复','100%');
bone(6,'区域笔刷大小','大小','半径');bone(6,'物理影响强度','影响','区域笔刷');
bone(4,'权重笔刷半径','半径','大小').section='.b7';bone(4,'权重笔刷力度','力度','强度').section='.b7';
bone(8,'修复异常权重','修复异常权重','未映射 bone map unmapped positive weight','pmxBones');
for(const title of ['计算权重','计算 Lua'])bone(0,title,title,'导出','pmxBones');
for(const mode of ['添加','擦除','平滑','恢复原值'])bone(4,'权重笔刷 · '+mode,mode,'手绘 蒙皮').section='.b7';
bone(4,'权重热图','权重热图','蒙皮 手绘 笔刷');
const effects=bone(2,'物理效果类型','骨骼效果','头发 裙摆 胸部 自定义 跟随父骨 恢复原设置 重力 阻尼 效果强度 根部减弱 过渡曲线');
effects.selector='#boneTools select[aria-label="骨骼效果"]';
for(const label of '显示此层 材质改绑 调色与透明度 叠加色 亮度 饱和度 对比度 不透明度 自发光 卡通与描边 卡通色阶 色阶数 描边 电镀与反射 启用电镀 金属度 粗糙度 清漆 重置此层 全层电镀 同步全层效果'.split(' '))add(label,'材质处理',null,'材质编辑',{module:3,label,section:'.layerFx',need:['材质改绑','全层电镀','同步全层效果'].includes(label)?'layers':'model'});
for(const [title,key,alias] of [['Switch · NS','ns','NSW 平台'],['PC · STM','pc','平台'],['工作台物理','mode-1','动态 制作方式'],['静态','mode-3','关闭物理 制作方式'],['高清','quality-0','画质 质量'],['均衡','quality-1','画质 质量'],['快速','quality-2','画质 质量']])add(title,'外观制作',`#setup a[href="action/${key}"]`,alias,{page:1});
const mode=add('制作方式','外观制作','#modes a','动态 静态',{page:1});
add('计算骨骼','外观制作','#nativeCalc','游戏 MESH PAK 散件 导出骨骼 骨架 权重 ZIP',{page:1,need:'nativeCalc'});
add('计算范围','外观制作 › 计算骨骼','#nativeScope','当前模型 全部模型 批量',{page:1,need:'nativeCalc'});
const make=add('开始制作','外观制作','#jobActions a[href="action/make"]','重新制作 转换 生成',{page:1,need:'make'});
for(const [i,title] of ['PAK','散件 ZIP','完整合集','报告'].entries())add('导出 '+title,'结果导出',`#jobActions a[href="action/file-${i}"]`,'成品 文件 下载',{page:2,need:'artifact',index:i});
add('制作结果预览','结果导出','#pictureLabel','图片 渲染',{page:2,need:'preview'});
add('制作记录','结果导出','#reportBody','风险 报错 诊断',{page:2,need:'result'});
for(const title of ['弯腰','下蹲','翻滚'])add('动作对比 · '+title,'结果导出',null,'看动作 姿态 定位关联骨骼',{page:2,need:'motion',label:title,section:'#motionCard'});

// A prerequisite only changes the destination, never activates the button.
function resolve(item,d,s){
 const need=item.need,fail=(reason,target=open)=>({target,reason});
 if(need==='resume'&&(!d.resume||d.file))return fail('需在空工作台有可恢复的工程');
 if(need==='nativeCalc'&&!(s.ready&&s.nativeMesh))return fail('请先导入游戏 MESH、PAK 或散件 ZIP，PMX 不适用');
 if(need==='images'&&!d.images)return fail('需导入含贴图的工程');
 if(need==='project'&&d.missing)return fail('请先检查未匹配贴图',mod[5]);
 if(['file','project','model','bones','layers','pmxBones','PMX','MESH'].includes(need)){
  if(!d.file)return fail('请先导入模型');
  if(need!=='file'&&need!=='project'&&!d.model)return fail('请等待模型载入或重新导入');
  if((need==='pmxBones'||need==='PMX')&&d.mesh)return fail('需导入 PMX 模型');
  if(need==='MESH'&&!d.mesh)return fail('需导入原生 MESH');
  if(['bones','pmxBones'].includes(need)&&!d.bones)return fail('需要含骨架的模型');
  if(need==='layers'&&d.parts<2)return fail('需要多个材质层',mod[3]);
 }
 if(['make','artifact','preview','motion','result'].includes(need)){
  const valid=need==='artifact'?s.status&&(item.index===3||['ok','risk'].includes(s.status))&&Number(s.files?.[item.index])>0:need==='preview'?s.status&&s.picture:need==='motion'?s.motion?.after&&s.picture:need==='result'?s.status:false;
  if(!valid){
   if(!s.ready)return fail('请先导入模型');
   if(!s.mode)return fail('请先选择制作方式',mode);
   if(need!=='make')return fail('需先制作并生成对应结果',make);
  }
 }
 const hints={'贴图概览':'请在资源中选择贴图','恢复原生权重':'先选衣片或补选顶点','清除物理作用':'先选受物理骨影响的区域','修复异常权重':'选区后检查 PMX 映射','实际命中':'需有对应的物理制作报告','涂物理':'请先选中动态顶点','删除所选骨骼':'请先选骨','应用到所选':'请先选骨','物理效果类型':'先选骨，再选具体效果'};
 return {target:item,reason:hints[item.title]||''};
}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·×›_-]/g,'');
function match(text){
 const words=text.trim().split(/\s+/).map(norm).filter(Boolean);
 if(!words.length)return catalog;
 return catalog.map(item=>{
  const title=norm(item.title),alias=norm(item.alias),path=norm(item.path);
  const scores=words.map(w=>title===w?10:title.startsWith(w)?8:title.includes(w)?6:alias.includes(w)?4:path.includes(w)?2:0);
  return {item,score:scores.every(Boolean)?scores.reduce((a,b)=>a+b,0):0};
 }).filter(r=>r.score).sort((a,b)=>b.score-a.score).map(r=>r.item);
}
let rows=[],index=0,last=null,timer,seq=0;
function close(){list.hidden=true;$('query').classList.remove('floating');input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}
function position(){
 if(list.hidden)return;
 const r=$('query').getBoundingClientRect(),v=window.visualViewport;
 const top=r.bottom+5,width=Math.min(innerWidth-16,Math.max(300,r.width));
 Object.assign(list.style,{width:width+'px',top:top+'px',left:Math.max(8,Math.min(innerWidth-width-8,r.left))+'px',maxHeight:Math.max(52,Math.min(380,(v?.height||innerHeight)-top-8))+'px'});
}
function highlight(el,message){
 clearTimeout(timer);last?.classList.remove('foundTarget');last=el;
 if(el){el.classList.add('foundTarget');el.scrollIntoView({block:'center',inline:'nearest'})}
 note.textContent=message;note.hidden=!message;
 timer=setTimeout(()=>{el?.classList.remove('foundTarget');note.hidden=true},2800);
}
function locate(r){
 if(r.selector)return document.querySelector(r.selector);
 const root=document.querySelector(r.section||'#boneTools');if(!root)return null;
 const labels=r.label==='女279空模'?[r.label,'隐藏空模']:r.label==='启用笔刷'?[r.label,'暂停 · 调整视角']:[r.label];
 const options=Array.from(root.querySelectorAll('button,a,summary,label,strong'));
 return options.find(el=>labels.includes(el.textContent.trim()))||options.find(el=>labels.some(l=>el.textContent.trim().startsWith(l)))||null;
}
function jump(item){
 const id=++seq,{target:r,reason}=resolve(item,desk.state(),studio.state());
 close();input.value='';input.blur();
 if(r.layout)desk.layout();else{
  if(r.page)desk.visit();studio.go(r.page||0);
  if(!r.page){if(r.tool!=null)desk.bones(r.tool);else desk.visit(r.module,r.sub);if(r.drawer)desk.drawer(r.drawer)}
 }
 requestAnimationFrame(()=>{
  if(seq!==id)return;
  let el=locate(r),why=reason;
  for(let p=el?.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
  if(!el?.getClientRects().length){
   el=document.querySelector(r.tool!=null?'#boneTools .bone-row:first-child .bone-on':r.module===3?'#content .atelier-edit select':r.layout?'#palettes button':r.page?'#pages [aria-selected=true]':'#group');
   why=why||'已定位到所属面板，请先检查可用条件';
  }
  if(r.layout&&$('viewer').classList.contains('full'))$('layoutEditor').scrollTop=0;
  highlight(el,why||(el?.disabled?'已定位，需先完成前置选择':''));
 });
}
function select(i){
 if(!rows.length)return;
 list.children[index]?.setAttribute('aria-selected','false');index=(i+rows.length)%rows.length;
 const el=list.children[index];el.setAttribute('aria-selected','true');input.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'});
}
function show(){
 const d=desk.state(),s=studio.state();rows=match(input.value);list.textContent='';index=0;
 rows.forEach((item,i)=>{
  const b=document.createElement('button'),name=document.createElement('b'),path=document.createElement('small');
  const {reason}=resolve(item,d,s);b.id='feature'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.tabIndex=-1;
  name.textContent=item.title;path.textContent=item.path+(reason?' · '+reason:'');b.append(name,path);
  b.onmousedown=e=>e.preventDefault();b.onclick=()=>jump(item);list.appendChild(b);
 });
 if(!rows.length){const p=document.createElement('p');p.textContent='未找到功能，试试「物理」「配色」或「导出」';list.appendChild(p);input.removeAttribute('aria-activedescendant')}
 list.hidden=false;input.setAttribute('aria-expanded','true');position();list.scrollTop=0;select(0);
}
input.onfocus=input.oninput=show;input.onclick=()=>{if(list.hidden)show()};
function focusSearch(){
 if($('viewer').classList.contains('full'))$('query').classList.add('floating');
 input.focus();input.select();if(list.hidden)show();
}
$('fullSearch').onclick=focusSearch;
input.onkeydown=e=>{
 if(e.isComposing||e.keyCode===229)return;
 if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){
  e.preventDefault();if(list.hidden)show();
  if(e.key==='Enter'){if(rows[index])jump(rows[index])}else select(index+(e.key==='ArrowDown'?1:-1));
 }
 if(e.key==='Tab')close();
};
const back=window.deskBack;window.deskBack=()=>{if(list.hidden)return back();close();input.blur();return true};
document.addEventListener('pointerdown',e=>{if(!list.hidden&&!list.contains(e.target)&&!$('query').contains(e.target))close()},true);
document.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&$('layoutEditor').hidden){e.preventDefault();focusSearch()}
 if(e.key==='Escape'){e.preventDefault();window.deskBack()}
});
window.addEventListener('resize',position);window.visualViewport?.addEventListener('resize',position);
})();
