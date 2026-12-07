import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

// Observe the exact camera matrices for the real draws; forward the original call unchanged.
export async function observeProjection(){
 const {PerspectiveCamera}=await import(new URL('./vendor/three.module.js',location.href));
 const camera=PerspectiveCamera.prototype, update=camera.updateMatrixWorld;
 const state=window.boundaryProbe={hits:[],input:[],projection:null,view:null};
 camera.updateMatrixWorld=function(...args){
  const value=update.apply(this,args);
  if(this.near===.16&&this.far===70){state.projection=[...this.projectionMatrix.elements];state.view=[...this.matrixWorldInverse.elements];}
  return value;
 };
 document.querySelector('#app').addEventListener('chroma-hit',e=>state.hits.push({...e.detail}));
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{
  const target=e.target.closest?.('#move,#aim');if(target)state.input.push({type,target:target.id,id:e.pointerId,trusted:e.isTrusted,pointer:e.pointerType});
 },true);
}
const wait=(p,fn,arg,timeout=9000)=>p.waitForFunction(fn,arg,{timeout});
const state=p=>p.evaluate(()=>{
 const $=id=>document.getElementById(id),d=$('app').dataset,b=window.boundaryProbe;
 return {tick:+d.tick,x:+d.x,z:+d.z,state:d.state,field:$('field').getBoundingClientRect().toJSON(),ink:$('ink').value,score:[+$('teal').textContent,+$('coral').textContent],badges:[...document.querySelectorAll('.car-status')].map(e=>e.hidden?null:e.querySelector('meter').value),projection:b.projection,view:b.view};
});
function sample(s){
 const {field:{width,height},view:v,projection:p}=s,w=Math.round(width),h=Math.round(height);
 assert(v?.length===16&&p?.length===16);assert(Math.abs(v[2])<1e-6&&Math.abs(v[4])<1e-6,'no camera yaw or roll');
 const eye=[0,1,2].map(k=>-v[k*4]*v[12]-v[k*4+1]*v[13]-v[k*4+2]*v[14]);
 const clip=(x,y,z)=>{const [a,b,c]=[0,1,2].map(k=>v[k]*x+v[k+4]*y+v[k+8]*z+v[k+12]);return [(1-a*p[0]/c)*w/2,(1+b*p[5]/c)*h/2];};
 let total=0,outside=0,top=0,bottom=0,far=0,near=0,left=0,right=0;
 for(let y=8;y<h-8;y++)for(let x=8;x<w-8;x++){
  const a=((x+.5)*2/w-1)/p[0],b=(1-(y+.5)*2/h)/p[5],d=[0,1,2].map(k=>v[k*4]*a+v[k*4+1]*b-v[k*4+2]);
  const t=-eye[1]/d[1],X=eye[0]+t*d[0],Z=eye[2]+t*d[2];total++;
  if(t>0&&X>=0&&X<=10&&Z>=0&&Z<=14)continue;
  outside++;if(y<h/2)top++;if(y>=h/2)bottom++;
  if(t<=0||Z<0)far++;else if(Z>14)near++;
  else if(X<0)left++;else if(X>10)right++;
 }
 const pct=n=>+(100*n/total).toFixed(3);
 const car=clip(s.x,.33,s.z),bodyPx=clip(s.x+.3,.33,s.z)[0]-clip(s.x-.3,.33,s.z)[0];
 assert(car[0]>15&&car[0]<w-15&&car[1]>18&&car[1]<h-18,`car projection ${car} in ${w}x${h}`);
 return {cssSample:[8,8,w-16,h-16],total,outside,outsidePct:pct(outside),topContributionPct:pct(top),bottomContributionPct:pct(bottom),farPct:pct(far),nearPct:pct(near),leftPct:pct(left),rightPct:pct(right),playerCenterPx:car,playerWidthProxyPx:bodyPx};
}
const displacement=(pt,x,y)=>({...pt,x:pt.x+x,y:pt.y+y});
const ground=(s,x,z)=>{const {view:v,projection:p,field:f}=s,y=.33,c=v[2]*x+v[6]*y+v[10]*z+v[14];return {x:f.x+(1-(v[0]*x+v[4]*y+v[8]*z+v[12])*p[0]/c)*f.width/2,y:f.y+(1+(v[1]*x+v[5]*y+v[9]*z+v[13])*p[5]/c)*f.height/2};};

export async function boundaryCheck(open,{before,after,log}){
 const dir='evidence/boundary';await mkdir(dir,{recursive:true});
 const r=log.boundary={baseline:'Imported V3, byte snapshot baseline/v3 (see origin.json)',metric:'One ray per CSS pixel center, field inset 8px all sides (ignore rounded corners), actual Three.js projection/view; outside if forward ray misses y=0 or intersects outside [0,10]×[0,14]. Floor-plane proxy, not RGB/semantic segmentation: ignores HUD, actors, rail height, obstacles; top/bottom values contribute to whole-window percentage. Edges assigned Z before X.',input:'Trusted Chromium CDP two-pointer input, no game-state writes',views:[]};
 async function start(w,h,source){
  const session=await open(w,h,source,true,observeProjection),{p}=session;
  await p.getByRole('button',{name:'Play',exact:true}).tap();await p.getByRole('button',{name:'Skip Tutorial',exact:true}).tap();
  await wait(p,()=>document.querySelector('#count').textContent==='2');return session;
 }
 async function capture(p,w,label,tag,out){
  const s=await state(p),path=`${dir}/${w}-${label}-${tag}.png`;
  out[tag]={...s,...sample(s),path};await p.screenshot({path});
  const end=await state(p);out[tag].afterCapture={tick:end.tick,x:end.x,z:end.z,badges:end.badges};
  assert.equal(end.x,s.x);assert.equal(end.z,s.z);
  return s;
 }
 async function route(w,h,source,label,out){
  const {p,context,mid,touch}=await start(w,h,source);
  try{
   await capture(p,w,label,'spawn',out);
   await wait(p,()=>document.querySelector('#app').dataset.state==='Playing');
   const m=await mid('move',1),a=await mid('aim',2);
   await touch('touchStart',[m]);await touch('touchStart',[m,a]);
   const move=(x,y,axis,limit,sign)=> (async()=>{
    await touch('touchMove',[displacement(m,x,y),a]);
    await wait(p,({axis,limit,sign})=>sign*(+document.querySelector('#app').dataset[axis]-limit)>=0,{axis,limit,sign});
   })();
   const shot=async tag=>{
    await touch('touchMove',[m,a]);await p.waitForTimeout(240);
    assert(await p.locator('#move').getAttribute('data-held')!==null&&await p.locator('#aim').getAttribute('data-held')!==null);
    await capture(p,w,label,tag,out);
   };
   await move(-32,0,'x',.32,-1);await move(0,32,'z',13.68,1);await shot('near-left');
   if(w===390){await move(32,0,'x',9.68,1);await shot('near-right');await move(0,-32,'z',.32,-1);await shot('far-right');await move(-32,0,'x',.32,-1);}
   else await move(0,-32,'z',.32,-1);
   await shot('far-left');
   await move(0,32,'z',6.85,1);await move(32,0,'x',4.62,1);
   await touch('touchMove',[m,a]);
   // A live browser may overshoot while awaiting CDP. Re-center with normal touch pulses.
   for(const [axis,goal] of [['x',4.75],['z',7.3]]){
    for(let n=0;n<12;n++){
     const delta=goal-(await state(p))[axis];if(Math.abs(delta)<=.14)break;
     const d=Math.sign(delta)*32;
     await touch('touchMove',[displacement(m,axis==='x'?d:0,axis==='z'?d:0),a]);
     await p.waitForTimeout(Math.min(80,Math.max(0,Math.abs(delta)*325-25)));
     await touch('touchMove',[m,a]);
    }
    assert(Math.abs((await state(p))[axis]-goal)<.22,`${w} ${label} mid ${axis}`);
   }
   await shot('mid');
   await touch('touchEnd');await wait(p,()=>!document.querySelector('#controls [data-held]'));
   out.input=await p.evaluate(()=>window.boundaryProbe.input);
   for(const target of ['move','aim'])assert(out.input.some(e=>e.target===target&&e.trusted&&e.pointer==='touch'));
  }finally{await context.close();}
 }
 async function duel(source,label,out){
  const {p,context,mid,touch}=await start(390,844,source);
  try{
   await wait(p,()=>document.querySelector('#app').dataset.state==='Playing');
   const m=await mid('move',1),a=await mid('aim',2);
   await touch('touchStart',[m]);await touch('touchMove',[displacement(m,0,-32)]);
   await wait(p,()=>+document.querySelector('#app').dataset.z<=2.35);
   await touch('touchMove',[displacement(m,-32,0)]);
   await wait(p,()=>+document.querySelector('#app').dataset.x<=3.25);
   await touch('touchMove',[m]);await touch('touchStart',[m,a]);
   await wait(p,()=>window.boundaryProbe.hits.some(e=>e.target===1));
   const incoming=await p.evaluate(()=>window.boundaryProbe.hits.findLast(e=>e.target===1));
   const dx=incoming.sourceX-incoming.targetX,dz=incoming.sourceZ-incoming.targetZ,n=Math.hypot(dx,dz);
   const aim=displacement(a,Math.round(36*dx/n),Math.round(36*dz/n));
   await touch('touchMove',[m,aim]);
   await wait(p,()=>window.boundaryProbe.hits.some(e=>e.target===2)&&document.querySelector('#traction').hasAttribute('data-coated')&&[...document.querySelectorAll('.car-status')].every(e=>!e.hidden),undefined,4000);
   const s=await capture(p,390,label,'exchange',out);assert(s.badges.every(b=>b!==null&&b<100));
   out.hits=await p.evaluate(()=>window.boundaryProbe.hits);
   out.input=await p.evaluate(()=>window.boundaryProbe.input);assert(out.input.some(e=>e.target==='aim'&&e.type==='pointermove'&&e.trusted));
   const enemy=out.hits.findLast(e=>e.target===2);out.rivalOnHitPx=ground(s,enemy.targetX,enemy.targetZ);
   assert(out.rivalOnHitPx.x>s.field.x+15&&out.rivalOnHitPx.x<s.field.right-15&&out.rivalOnHitPx.y>s.field.y+18&&out.rivalOnHitPx.y<s.field.bottom-18);
   await touch('touchEnd');
  }finally{await context.close();}
 }
 const pairs=[[390,844],[360,640],[540,900]];
 r.views=pairs.map(viewport=>({viewport,before:{},after:{},deltas:{}}));
 const runs=await Promise.allSettled(r.views.map(async view=>{
  const [w,h]=view.viewport;
  await route(w,h,before,'v3',view.before);await route(w,h,after,'framing',view.after);
  if(w===390){view.exchange={before:{},after:{}};await duel(before,'v3',view.exchange.before);await duel(after,'framing',view.exchange.after);}
  const cases=Object.entries(view.before).filter(([,v])=>v.path).map(([k,b])=>[k,b,view.after[k]]);
  if(view.exchange)cases.push(['exchange',view.exchange.before.exchange,view.exchange.after.exchange]);
  for(const [key,b,a] of cases){
   assert.deepEqual(b.field,a.field);assert(Math.hypot(a.x-b.x,a.z-b.z)<.45,`${key} unmatched coords: ${a.x}/${a.z} vs ${b.x}/${b.z}`);
   const d=view.deltas[key]=+(a.outsidePct-b.outsidePct).toFixed(3);
   if(key.startsWith('far')||key==='exchange')assert(d < -8,`${w} ${key} outside delta ${d}`);
   else assert(d<3,`${w} ${key} outside delta ${d}`);
   assert(a.playerWidthProxyPx>=.82*b.playerWidthProxyPx,`${w} ${key} car shrank`);
  }
 }));
 for(const item of runs)if(item.status==='rejected')throw item.reason;
}
