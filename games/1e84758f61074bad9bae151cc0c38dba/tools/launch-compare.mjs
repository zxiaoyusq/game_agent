import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {installMeasure} from './sea-measure.mjs';

const viewports=[[960,540],[390,844],[360,640]];
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking'];
const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
const state=()=>{
 const app=document.getElementById('opening');let value;
 app.addEventListener('opening-data',e=>value=e.detail,{once:true});app.dispatchEvent(new Event('opening-sample'));
 if(!value)throw Error(`Opening telemetry unavailable: ${app.dataset.stage}`);
 const p=id=>{const e=document.getElementById(id),{x,y,width,height}=e.getBoundingClientRect();return {x,y,width,height,hidden:e.hidden,pointerEvents:getComputedStyle(e).pointerEvents};};
 return {...value,held:[...app.querySelectorAll('[data-held]')].map(e=>e.id),cue:document.getElementById('cue').textContent,
  layout:Object.fromEntries(['move','aim','dive','player-plate','target','cue'].map(id=>[id,p(id)]))};
};
function gameplay(s){
 const {stage,tick,units,checkpoints,beacon,inside,own,paintVersion,held}=s;
 return {stage,tick,units:units.map(({outlet,pose,...u})=>u),checkpoints,beacon,inside,own,paintVersion,held};
}
function clock(){
 let time=1000,handle=0;const jobs=new Map();
 Object.defineProperty(performance,'now',{value:()=>time});
 window.requestAnimationFrame=cb=>{jobs.set(++handle,cb);return handle;};
 window.cancelAnimationFrame=id=>jobs.delete(id);
 window.launchFrame=()=>{
  time+=1000/30;const ready=[...jobs.keys()];
  for(const id of ready){const cb=jobs.get(id);jobs.delete(id);if(cb)cb(time);}
 };
 const trace=window.launchTrace={actions:[],pointer:[]};
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{if(e.pointerType==='touch')trace.pointer.push({type,target:e.target.id,trusted:e.isTrusted,kind:e.pointerType,x:e.clientX,y:e.clientY,tick:+document.getElementById('opening')?.dataset.tick});},true);
 document.addEventListener('opening-action',e=>trace.actions.push(e.detail),true);
}
export async function compareLaunch(chromium,before,after,{portraitPass=false}={}){
 const out=portraitPass?'evidence/portrait-compare':'evidence/launch-compare';await mkdir(out,{recursive:true});
 const report={status:'running',mode:'Matched 30 Hz rAF delivery outside production; trusted Chromium CDP touch; runtime renderer and unmodified game rules. Each PNG is taken with no intervening game ticks. Natural browser regression is separate.',args,dpr:1,cases:[]};
 let browser;
 try{
  browser=await chromium.launch({executablePath,args});report.browser=browser.version();
  for(const [w,h] of viewports){
   const pair={viewport:[w,h],runs:{}};report.cases.push(pair);
   for(const [variant,root] of [['before',before],['after',after]]){
    const r=pair.runs[variant]={root,shots:{},frames:[],inputs:[],issues:[]};
    const {url,server}=await serve(0,root);
    const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    try{
     await ctx.route('**/*',route=>route.request().url().startsWith(url)?route.continue():(r.issues.push(route.request().url()),route.abort()));
     await installMeasure(ctx);
     await ctx.addInitScript(clock);
     const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p);
     p.on('pageerror',e=>r.issues.push(e.message));p.on('console',m=>{if(m.type()==='error')r.issues.push(m.text());});p.on('response',a=>{if(a.status()>=400)r.issues.push(`${a.status()} ${a.url()}`);});
     await p.goto(url);await p.locator('#opening[data-stage="move"]').waitFor();
     let s=await p.evaluate(state);
     const tick=async()=>{
      const prev=s.tick;await p.evaluate(()=>window.launchFrame());s=await p.evaluate(state);
      assert.equal(s.tick,prev+1);r.frames.push(s);return s;
     };
     const snap=async name=>{
      const path=`${out}/${w}x${h}-${variant}-${name}.png`;
      s=await p.evaluate(state);
      const capture=!portraitPass||name==='01-idle'||name==='06-hit';
      if(capture){await p.screenshot({path});assert.equal((await p.evaluate(state)).tick,s.tick);}
      r.shots[name]={...(capture?{path}:{}),state:s};
     };
     const touch=async(type,...touchPoints)=>{
      r.inputs.push({type,tick:s.tick,touchPoints});
      const n=await p.evaluate(()=>window.launchTrace.pointer.length);
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const kind={touchStart:'pointerdown',touchMove:'pointermove',touchEnd:'pointerup',touchCancel:'pointercancel'}[type];
      const point=touchPoints[0];
      // Chromium may coalesce touchmove until its own compositor frame. The
      // game's virtual rAF must not run until the trusted event was delivered.
      await p.waitForFunction(({n,kind,point})=>window.launchTrace.pointer.slice(n).some(e=>e.type===kind&&(!point||Math.abs(e.x-point.x)<2&&Math.abs(e.y-point.y)<2)),{n,kind,point},{polling:10,timeout:4000});
     };
     const at=(id,n)=>{const {x,y,width,height}=s.layout[id];return {x:Math.round(x+width/2),y:Math.round(y+height/2),id:n};};
     const shift=(pt,x,y)=>({...pt,x:pt.x+x,y:pt.y+y});
     const move=at('move',1),aim=at('aim',2);
     await tick();await snap('01-idle');
     assert.deepEqual(s.checkpoints,{});assert.equal(s.units.length,1);
     const gl=await p.evaluate(()=>{const g=document.querySelector('canvas').getContext('webgl2'),d=g.getExtension('WEBGL_debug_renderer_info');return d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);});r.backend=gl;
     r.idlePixels=await p.evaluate(u=>window.measureSea(u,false),s.units[0]);
     await touch('touchStart',move);await tick();await snap('02-guide');
     assert.deepEqual(s.held,['move']);assert(!s.units[0].moving);
     await touch('touchMove',shift(move,0,-55));
     for(let i=0;i<4;i++)await tick();await snap('03-stride');assert(s.units[0].moving&&s.units[0].z<14.1);
     for(let i=0;i<14&&s.stage==='move';i++)await tick();assert.equal(s.stage,'spray');await touch('touchEnd');await tick();
     await touch('touchStart',aim);await touch('touchMove',shift(aim,48,22));
     for(let i=0;i<13;i++)await tick();await snap('04-miss');
     assert.equal(s.stage,'practice');assert.equal(s.units[1].hp,100);assert(s.paintVersion>0);assert(s.units[0].firing);
     await touch('touchMove',aim);await tick();assert(!s.units[0].firing);
     await touch('touchCancel');for(let i=0;i<8;i++)await tick();
     const [u,v]=s.units,dx=v.x-u.x,dz=v.z-u.z,a=Math.atan2(dx,dz)-Math.asin(.36/Math.hypot(dx,dz));
     await touch('touchStart',aim);await touch('touchMove',shift(aim,Math.round(55*Math.sin(a)),Math.round(55*Math.cos(a))));await tick();await snap('05-aligned');
     assert.equal(s.units[1].hp,100);assert(s.units[0].firing);
     const shot=(await p.evaluate(()=>window.launchTrace.actions)).at(-1);assert.equal(shot.type,'spray');assert.equal(shot.tick,s.tick);assert(shot.flightTicks>1);
     assert(s.units[0].outlet.every((x,i)=>Math.abs(x-shot.from[i])<1e-6),'visible outlet must coincide with the recorded ray');
     for(let i=0;i<shot.flightTicks;i++)await tick();
     await snap('06-hit');assert.equal(s.checkpoints.hit.tick,shot.tick+shot.flightTicks);assert.equal(s.units[1].hp,75);assert.equal(s.stage,'dive');
     if(portraitPass)r.hitPixels=await p.evaluate(us=>us.map((u,i)=>window.measureSea(u,false,i)),s.units);
     await touch('touchEnd');for(let i=0;i<3;i++)await tick();await snap('07-release');
     assert(!s.units[0].firing);assert.deepEqual(s.held,[]);
     r.trace=await p.evaluate(()=>window.launchTrace);
     assert(r.trace.pointer.filter(e=>e.type==='pointerdown'||e.type==='pointermove').every(e=>e.trusted&&e.kind==='touch'));
     assert(r.trace.pointer.some(e=>e.type==='pointercancel'&&e.target==='aim'&&e.trusted));
     assert.deepEqual(r.issues,[]);
    }finally{await ctx.close();await new Promise(ok=>server.close(ok));}
   }
   const {before:a,after:b}=pair.runs;
   assert.deepEqual(b.inputs,a.inputs);assert.deepEqual(b.trace,a.trace);
   assert.deepEqual(b.frames.map(gameplay),a.frames.map(gameplay));
   for(const n of Object.keys(a.shots))for(const id of ['move','aim','dive'])assert.deepEqual(b.shots[n].state.layout[id],a.shots[n].state.layout[id]);
   for(const r of [a,b]){
    for(const name of ['01-idle','04-miss','05-aligned','06-hit','07-release']){
     const f=r.shots[name].state,{x,y,width,height,hidden}=f.layout['player-plate'];
     assert(!hidden&&x>=8&&x+width<=w-8&&y>=12&&y+height<h-48,`${name}: health plate in view`);
    }
   }
   if(portraitPass){
    const visual=r=>({bowY:r.idlePixels.bowY,topWaterLuma:r.idlePixels.topWaterLuma,playerPixels:r.idlePixels.bbox.pixels,
     blue:r.idlePixels.teamPixelShare,red:r.hitPixels[1].teamPixelShare,
     separation:r.hitPixels[0].projected[0][1]-r.hitPixels[0].projected[1][1],
     waterShare:r.idlePixels.total.water/Object.values(r.idlePixels.total).reduce((a,b)=>a+b,0)});
    pair.visual={before:visual(a),after:visual(b)};
    const {before:pre,after:post}=pair.visual;
    console.log(`Portrait visuals ${w}×${h}:`,pair.visual);
    assert(post.topWaterLuma>pre.topWaterLuma+10,'top water is visibly brighter');
    assert(post.blue>pre.blue&&post.red>pre.red,'strong team color covers more of both rigs');
    if(w<h){
     assert(post.bowY<pre.bowY-10&&post.separation>pre.separation+3,'use more of the vertical field');
     assert(post.playerPixels>pre.playerPixels&&post.waterShare>.24,'give the player more area while keeping open water');
    }else assert.deepEqual(b.frames.map(f=>f.camera),a.frames.map(f=>f.camera),'desktop framing is unchanged');
   }else assert(b.idlePixels.bbox.pixels<a.idlePixels.bbox.pixels,'candidate opening silhouette must occupy fewer pixels');
   pair.identical={inputs:true,trace:true,fixedTickGameplay:true,controlRects:true};
   console.log(`Launch compare ${w}×${h}: ${a.frames.length} matched world frames, body pixels ${a.idlePixels.bbox.pixels}→${b.idlePixels.bbox.pixels}, first hit tick ${b.shots['06-hit'].state.tick}`);
  }
  report.status='passed';
 }catch(e){report.status='failed';report.error=e.stack;throw e;}
 finally{await browser?.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
