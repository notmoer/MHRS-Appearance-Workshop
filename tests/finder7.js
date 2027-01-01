'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
global.window=global;global.innerWidth=860;global.innerHeight=400;global.requestAnimationFrame=f=>f();global.addEventListener=()=>{};global.dispatchEvent=()=>{};
class E{
 constructor(){this.style={setProperty(){}};this.children=[];this.dataset={};this.hidden=true;this.classList={set:new Set(),add(k){this.set.add(k)},remove(k){this.set.delete(k)},contains(k){return this.set.has(k)},toggle(k,v){if(v)this.add(k);else this.remove(k)}}}
 set textContent(t){this.t=t;this.children=[]}get textContent(){return this.t||''}
 setAttribute(k,v){this[k]=v}removeAttribute(k){delete this[k]}
 get firstElementChild(){return this.children[0]}
 append(...xs){this.children.push(...xs)}appendChild(x){this.append(x)}
 scrollIntoView(){this.seen=true}getBoundingClientRect(){return {width:210,left:535,bottom:42}}getClientRects(){return [1]}
 focus(){this.onfocus?.()}blur(){}select(){}addEventListener(){}
}
const nodes={},$=id=>nodes[id]??=new E();
global.document={body:$('body'),getElementById:$,createElement:()=>new E(),addEventListener(){},querySelector:$};
global.fetch=()=>new Promise(()=>{});global.DirectoryLayout={widthTenths:()=>140,palette:()=> 'milk'};
$('widthGrip').append(new E());for(const choice of ['base','dusk','milk']){const b=new E();b.dataset.choice=choice;$('palettes').append(b)}
require('../assets/desk.js');assert.equal(document.body.dataset.palette,'milk');$('editLayout').onclick();$('palettes').children[1].onclick();assert.equal($('saveLayout').href,'action/layout-012-0-1-dusk');window.deskBack();assert.equal(document.body.dataset.palette,'milk');
$('editLayout').onclick();$('defaults').onclick();assert.equal(document.body.dataset.palette,'base');$('cancelLayout').onclick();assert.equal(document.body.dataset.palette,'milk');
$('editLayout').onclick();$('palettes').children[1].onclick();$('saveLayout').onclick();$('editLayout').onclick();assert.equal(document.body.dataset.palette,'dusk');$('cancelLayout').onclick();
const d={},s={},calls=[];
global.deskFeatures={state:()=>d,layout:()=>calls.push('layout'),visit:n=>calls.push('visit'+n),bones:n=>calls.push('bones'+n),drawer:id=>calls.push(id)};
global.studioFeatures={state:()=>s,go:n=>calls.push('page'+n)};
const src=fs.readFileSync('assets/finder.js','utf8');assert(!src.includes('.click('));vm.runInThisContext(src.replace('const back=window.deskBack','window.testF={catalog,match,resolve};const back=window.deskBack'));
const {catalog,match,resolve}=testF;
for(const r of catalog){assert(match(r.title).includes(r),r.title);assert(r.label||r.selector,r.title)}
fs.writeFileSync('lab/index7.json',JSON.stringify(catalog));
const search=q=>{$('search').value=q;$('search').oninput();return $('found').children[0]};
assert.match(search('权重修复').children[1].textContent,/先导入/);assert.equal(calls.length,0);$('found').children[0].onclick();assert($('found').hidden);assert($('#object a[href="action/open"]').classList.contains('foundTarget'));
Object.assign(d,{file:true,model:true,bones:true,parts:2});Object.assign(s,{ready:true,mode:1});
const repair=new E();repair.textContent='修复异常权重';repair.onclick=()=>assert.fail('must not execute repair');$('#boneTools').querySelectorAll=()=>[repair];
search('unmapped').onclick();assert.equal(calls.at(-1),'bones8');assert(repair.classList.contains('foundTarget'));
d.mesh=true;assert.match(search('修复异常权重').children[1].textContent,/PMX/);d.mesh=false;
assert.match(search('计算骨骼').children[1].textContent,/PMX 不适用/);
d.mesh=true;Object.assign(s,{nativeMesh:true,mode:0});
search('计算骨骼').onclick();assert.equal(calls.at(-1),'page1');assert($('#nativeCalc').seen);
search('全部模型').onclick();assert.equal(calls.at(-1),'page1');assert($('#nativeScope').seen);
d.mesh=false;Object.assign(s,{nativeMesh:false,mode:1});
search('导出 PAK').onclick();assert.equal(calls.at(-1),'page1');assert($('#jobActions a[href="action/make"]').seen);
Object.assign(s,{status:'ok',files:[555]});search('PAK 导出').onclick();assert.equal(calls.at(-1),'page2');assert($('#jobActions a[href="action/file-0"]').seen);
search('松石青').onclick();assert.equal(calls.at(-1),'layout');assert($('[data-choice=milk]').seen);
assert.equal(search('不存在的功能').textContent.includes('未找到'),true);assert(window.deskBack());assert($('found').hidden);
// Calculation must not depend on the PMX recipe, model renderer, or a selected production mode.
$('pages').append(new E(),new E(),new E());$('nativeScope').append(new E(),new E());
require('../assets/studio.js');
const game={ready:true,nativeMesh:true,model:'mesh_005.pmx',nativeModelCount:5,nativeMatched:2,nativeParts:3,nativeTextures:1,mode:0,platform:'NS',quality:1};
statusStudio(game);studioFeatures.go(1);assert.equal($('nativeTools').hidden,false);assert.equal($('nativeCalc').href,'action/nativebones');
$('nativeScope').children[1].onclick();statusStudio({...game,platform:'PC'});assert.equal($('nativeCalc').href,'action/nativeall');
statusStudio({...game,model:'mesh_003.pmx'});assert.equal($('nativeCalc').href,'action/nativebones');
statusStudio({...game,nativeMesh:false,model:'m.pmx',mode:1});assert.equal($('nativeTools').hidden,true);assert.equal($('jobActions').children[0].href,'action/make');
console.log('PASS',catalog.length,'catalog entries; palette preview/cancel/default/save, safe fallback, bones, native calculation, page 1/2, highlight, no results');
