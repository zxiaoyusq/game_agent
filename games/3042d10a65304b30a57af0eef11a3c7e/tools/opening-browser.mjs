import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {installMeasure} from './sea-measure.mjs';
const out='evidence/opening',exe=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const sample=()=>{const a=document.querySelector('#opening');let s;a.addEventListener('opening-data',e=>s=e.detail,{once:true});a.dispatchEvent(new Event('opening-sample'));return {...s,held:[...a.querySelectorAll('[data-held]')].map(e=>e.id),cue:document.querySelector('#cue').textContent};};
const drag=(p,x,y)=>({...p,x:Math.round(p.x+34*x),y:Math.round(p.y+34*y)});
export async function runOpening(chromium,{root='evidence/extracted-play'}={}){
 await mkdir(out,{recursive:true});const {url,server}=await serve(0,root);
 const report={root,method:'Fresh Chromium touch contexts, natural clock and CDP Input.dispatchTouchEvent; read-only telemetry and optional two-pass body-pixel probe.',cases:[]};let browser;
 try{
  browser=await chromium.launch({executablePath:exe,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});report.browser=browser.version();
  for(const [width,height] of [[390,844],[360,640]]){
   const r={width,height,status:'running',shots:{},steps:[],issues:[]};report.cases.push(r);
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   await ctx.route('**/*',route=>route.request().url().startsWith(url)?route.continue():(r.issues.push(route.request().url()),route.abort()));
   await installMeasure(ctx);
   await ctx.addInitScript(()=>{
    window.trace={input:[],events:[]};
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>window.trace.input.push({type,target:e.target.id,id:e.pointerId,trusted:e.isTrusted,kind:e.pointerType,x:e.clientX,y:e.clientY}),true);
    document.addEventListener('DOMContentLoaded',()=>document.querySelector('#opening')?.addEventListener('opening-action',e=>window.trace.events.push(e.detail)));
   });
   const p=await ctx.newPage();p.on('pageerror',e=>r.issues.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/GPU stall|SwiftShader|GL Driver Message/.test(m.text()))r.issues.push(m.text());});p.on('response',x=>{if(x.status()>=400)r.issues.push(`${x.status()} ${x.url()}`);});
   const cdp=await ctx.newCDPSession(p),touch=async(type,touchPoints=[])=>{r.steps.push({type,touchPoints});await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});};
   const until=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:10000});
   const state=()=>p.evaluate(sample),stage=s=>until(s=>document.querySelector('#opening')?.dataset.stage===s,s);
   const shot=async(name,measure=false)=>{const s=await state(),path=`${out}/${width}-${name}.png`;await p.screenshot({path,timeout:12000});r.shots[name]={path,state:s};if(measure)r.shots[name].pixels=await p.evaluate(u=>window.measureSea(u,false),s.units[0]);return s;};
   const box=id=>p.locator('#'+id).boundingBox(),at=(b,id)=>({id,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)});
   try{
    await p.goto(width===360?url+'index.html':url);await stage('move');
    const first=await shot('01-first',true),px=r.shots['01-first'].pixels;
    assert.deepEqual(first.checkpoints,{});assert.equal(first.units.length,1);assert(first.render.textures<=1);assert(px.bbox.h>=48&&px.bbox.h<=82,JSON.stringify(px.bbox));
    assert(px.total.water>0&&px.total.walk>0&&px.lane.length>=3);assert(px.bbox.y>=20&&px.bbox.y+px.bbox.h<px.safe[1]-20);
    assert.equal(await p.locator('header, time, dialog, #dive, #actions:not([hidden])').count(),0);assert.match(first.cue,/left stick/);
    const l=await box('move'),rr=await box('aim'),m=at(l,1),a=at(rr,2);r.layout={left:l,right:rr};
    assert(l.x>=16&&rr.x+rr.width<=width-16&&l.x+l.width<rr.x&&l.y+l.height<=height-20&&rr.y+rr.height<=height-20&&[l,rr].every(b=>b.width>=44&&b.height>=44));
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,0,-1)]);await touch('touchEnd');
    await touch('touchStart',[m]);await touch('touchMove',[{...m,y:m.y-4}]);await p.waitForTimeout(130);await touch('touchEnd');
    const idle=await state();assert.equal(idle.stage,'move');assert.deepEqual(idle.checkpoints,{});assert.equal(idle.units[0].z,first.units[0].z);assert.equal(idle.paintVersion,0);
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);await stage('spray');await touch('touchEnd');
    const moved=await shot('02-move');assert.match(moved.cue,/right stick/);assert(moved.units[0].z<first.units[0].z-.7);assert.notEqual(moved.units[0].gait,first.units[0].gait);assert(moved.camera.target[1]<first.camera.target[1]);
    await touch('touchStart',[a]);await p.waitForTimeout(130);await touch('touchEnd');assert.equal((await state()).stage,'spray');
    await touch('touchStart',[m]);await touch('touchStart',[m,a]);await touch('touchMove',[drag(m,1,0),drag(a,0,1)]);
    await stage('practice');const fired=await shot('03-spray');await touch('touchCancel');
    assert.deepEqual(fired.held,['move','aim']);assert(fired.units[0].moving&&fired.units[0].x>moved.units[0].x);assert(fired.checkpoints.spray.ink<100&&fired.paintVersion>0);assert.equal(fired.units[1].hp,100);
    const stopped=await state();await p.waitForTimeout(170);const stable=await state();assert.deepEqual(stable.held,[]);assert.equal(stable.units[0].x,stopped.units[0].x);assert(!stable.units[0].firing);
    const [u,v]=stable.units,dx=v.x-u.x,dz=v.z-u.z,len=Math.hypot(dx,dz),angle=Math.atan2(dx,dz)-Math.asin(.36/len);
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,Math.sin(angle),Math.cos(angle))]);await stage('marked');await touch('touchEnd');
    const hit=await shot('04-hit');assert.equal(hit.checkpoints.hit.hp,75);assert.equal(hit.checkpoints.hit.target,1);assert(hit.units[1].hp<100);assert(hit.checkpoints.hit.tick>hit.checkpoints.spray.tick);
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,1,0)]);
    await until(()=>+document.querySelector('#opening').dataset.x>8.3);await p.waitForTimeout(230);
    const edge=await shot('05-edge',true);assert(edge.units[0].x>=8.3&&edge.units[0].x<8.46&&!edge.units[0].moving);assert(edge.camera.target[0]>7&&edge.camera.target[0]<=7.281);
    const epx=r.shots['05-edge'].pixels;assert(epx.bbox.x>=8&&epx.bbox.x+epx.bbox.w<width-8);await touch('touchEnd');
    r.trace=await p.evaluate(()=>window.trace);
    for(const id of ['move','aim'])for(const type of ['pointermove','pointercancel'])assert(r.trace.input.some(e=>e.type===type&&e.target===id&&e.trusted&&e.kind==='touch'));
    assert(r.trace.events.some(e=>e.type==='spray'&&e.tick===fired.checkpoints.spray.tick));assert(r.trace.events.some(e=>e.type==='hit'&&e.tick===hit.checkpoints.hit.tick));
    await p.getByRole('link',{name:'Other modes'}).tap();await until(()=>document.querySelector('#app')?.dataset.state==='Ready');assert(p.url().endsWith('/modes.html'));r.modes=true;
    assert.deepEqual(r.issues,[]);r.status='passed';console.log(`opening ${width}×${height}: ${px.bbox.h}px body; touch, ink, target and edge passed`);
   }catch(e){r.status='failed';r.error=e.stack;await p.screenshot({path:`${out}/${width}-failure.png`}).catch(()=>{});throw e;}
   finally{await ctx.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
  }
  report.status='passed';
 }catch(e){report.status='failed';report.error=e.stack;throw e;}
 finally{await browser?.close();server.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
