import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {installMeasure} from './sea-measure.mjs';
const exe=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const sample=()=>{const a=document.querySelector('#opening');let s;a.addEventListener('opening-data',e=>s=e.detail,{once:true});a.dispatchEvent(new Event('opening-sample'));return {...s,held:[...a.querySelectorAll('[data-held]')].map(e=>e.id),cue:document.querySelector('#cue').textContent};};
const drag=(p,x,y)=>({...p,x:Math.round(p.x+34*x),y:Math.round(p.y+34*y)});
export async function runOpening(chromium,{root='evidence/extracted-play',baseline=false,comparison=false}={}){
 const out=baseline?'evidence/opening-before':comparison?'evidence/maritime-before':'evidence/opening';
 await mkdir(out,{recursive:true});const {url,server}=await serve(0,root);
 const report={root,method:'Fresh Chromium touch contexts, natural clock and CDP Input.dispatchTouchEvent; read-only telemetry and optional two-pass body-pixel probe.',cases:[]};let browser;
 try{
  browser=await chromium.launch({executablePath:exe,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});report.browser=browser.version();
  for(const [width,height] of baseline?[[390,844]]:[[390,844],[360,640]]){
   const r={width,height,status:'running',shots:{},steps:[],issues:[]};report.cases.push(r);
   await rm(`${out}/${width}-10-beacon-progress.png`,{force:true});
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   await ctx.route('**/*',route=>route.request().url().startsWith(url)?route.continue():(r.issues.push(route.request().url()),route.abort()));
   await installMeasure(ctx);
   await ctx.addInitScript(()=>{
    window.trace={input:[],events:[]};
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>window.trace.input.push({type,target:e.target.id,id:e.pointerId,trusted:e.isTrusted,kind:e.pointerType,x:e.clientX,y:e.clientY}),true);
    document.addEventListener('DOMContentLoaded',()=>document.querySelector('#opening')?.addEventListener('opening-action',e=>{
     const event={...e.detail};
     if(event.type==='receiver'){
      const app=e.currentTarget;let state;
      app.addEventListener('opening-data',e=>state=e.detail,{once:true});
      app.dispatchEvent(new Event('opening-sample'));
      Object.assign(event,{stage:state.stage,charge:state.beacon.charge});
     }
     window.trace.events.push(event);
    }));
   });
   const p=await ctx.newPage();p.on('pageerror',e=>r.issues.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/GPU stall|SwiftShader|GL Driver Message/.test(m.text()))r.issues.push(m.text());});p.on('response',x=>{if(x.status()>=400)r.issues.push(`${x.status()} ${x.url()}`);});
   const cdp=await ctx.newCDPSession(p),touch=async(type,touchPoints=[])=>{r.steps.push({type,touchPoints});await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});};
   const until=(fn,arg,timeout=10000)=>p.waitForFunction(fn,arg,{timeout});
   const state=()=>p.evaluate(sample),stage=s=>until(s=>document.querySelector('#opening')?.dataset.stage===s,s);
   const photo=async(name,s)=>{const path=`${out}/${width}-${name}.png`;await p.screenshot({path,timeout:12000});r.shots[name]={path,state:s};};
   const shot=async(name,measure=false)=>{const s=await state();await photo(name,s);if(measure)r.shots[name].pixels=await p.evaluate(u=>window.measureSea(u,false),s.units[0]);return s;};
   const ticks=async n=>until(t=>+document.querySelector('#opening').dataset.tick>=t,(await state()).tick+n);
   const force=(key,op,v)=>until(([k,o,n])=>o==='<'?+document.querySelector('#opening').dataset[k]<n:+document.querySelector('#opening').dataset[k]>n,[key,op,v]);
   const box=id=>p.locator('#'+id).boundingBox(),at=(b,id)=>({id,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)});
   try{
    const nav=performance.now();await p.goto(url);await stage('move');
    const first=await shot('01-first',true),px=r.shots['01-first'].pixels;
    assert.equal(await p.evaluate(()=>localStorage.getItem('chroma-current:sea-training:v1')),null);
    assert.deepEqual(first.checkpoints,{});assert.equal(first.units.length,1);assert(first.render.textures<=(baseline||comparison?1:2));assert(px.bbox.h>=48&&px.bbox.h<=82,JSON.stringify(px.bbox));
    r.firstTiming=await p.evaluate(async()=>{
      const data=[],frames=[];let last=await new Promise(requestAnimationFrame);
      for(let i=0;i<24;i++){const now=await new Promise(requestAnimationFrame);frames.push(now-last);last=now;
       const a=document.querySelector('#opening');a.addEventListener('opening-data',e=>data.push(e.detail.render),{once:true});a.dispatchEvent(new Event('opening-sample'));
      }
      const q=(xs,f)=>xs.slice().sort((a,b)=>a-b)[Math.floor((xs.length-1)*f)];return {frames,medianMs:q(frames,.5),p95Ms:q(frames,.95),medianDrawMs:q(data.map(x=>x.drawMs),.5),calls:[...new Set(data.map(x=>x.calls))]};
    });
    assert(px.total.water>0&&px.total.walk>0&&px.lane.length>=3);assert(px.bbox.y>=20&&px.bbox.y+px.bbox.h<px.safe[1]-20);
    assert.equal(await p.locator('header, time, dialog, #actions:not([hidden])').count(),0);assert.match(first.cue,/left stick/);
    if(!baseline&&!comparison){assert(await p.locator('#dive').isVisible());assert.equal(await p.locator('#dive').getAttribute('aria-disabled'),'true');}
     assert.equal(await p.evaluate(()=>document.elementFromPoint(innerWidth/2,innerHeight-60).id),'arena');
    const l=await box('move'),rr=await box('aim'),m=at(l,1),a=at(rr,2);r.layout={left:l,right:rr};
    assert(l.x>=16&&rr.x+rr.width<=width-16&&l.x+l.width<rr.x&&l.y+l.height<=height-20&&rr.y+rr.height<=height-20&&[l,rr].every(b=>b.width>=44&&b.height>=44));
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,0,-1)]);
    if(!comparison&&!baseline){const s=await state();assert.deepEqual(s.held,['aim']);assert(!s.units[0].firing&&s.paintVersion===0);}
    await touch('touchEnd');
    await touch('touchStart',[m]);await touch('touchMove',[{...m,y:m.y-4}]);await p.waitForTimeout(130);await touch('touchEnd');
    const idle=await state();assert.equal(idle.stage,'move');assert.deepEqual(idle.checkpoints,{});assert.equal(idle.units[0].z,first.units[0].z);assert.equal(idle.paintVersion,0);
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);await stage('spray');await touch('touchEnd');
    r.scriptedNavToFirstMoveMs=Math.round(performance.now()-nav); // includes diagnostic warm-up and deliberate no-op touches
    const moved=await shot('02-move');assert.match(moved.cue,/right stick/);assert(moved.units[0].z<first.units[0].z-.7);assert.notEqual(moved.units[0].gait,first.units[0].gait);assert(moved.camera.target[1]<first.camera.target[1]);
    await touch('touchStart',[a]);await p.waitForTimeout(130);await touch('touchEnd');assert.equal((await state()).stage,'spray');
    await touch('touchStart',[m]);await touch('touchStart',[m,a]);await touch('touchMove',[drag(m,1,0),drag(a,0,1)]);
    await stage('practice');await p.waitForFunction(()=>{const a=document.querySelector('#opening');let s;a.addEventListener('opening-data',e=>s=e.detail,{once:true});a.dispatchEvent(new Event('opening-sample'));return s.paintVersion>0;});const fired=await shot('03-spray');await touch('touchCancel');
    assert.deepEqual(fired.held,['move','aim']);assert(fired.units[0].moving&&fired.units[0].x>moved.units[0].x);assert(fired.checkpoints.spray.ink<100&&fired.paintVersion>0);assert.equal(fired.units[1].hp,100);
    // CDP completion need not coincide with delivery or the next simulation tick.
    await until(()=>!document.querySelector('#opening [data-held]'));
    const cancelled=await state();await ticks(1);
    const stopped=await state();assert.equal(stopped.units[0].x,cancelled.units[0].x);assert(!stopped.units[0].firing);
    await ticks(5);const stable=await state();assert.deepEqual(stable.held,[]);assert.equal(stable.units[0].x,stopped.units[0].x);assert(!stable.units[0].firing);
    const [u,v]=stable.units,dx=v.x-u.x,dz=v.z-u.z,len=Math.hypot(dx,dz),angle=Math.atan2(dx,dz)-Math.asin(.36/len);
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,Math.sin(angle),Math.cos(angle))]);await stage('dive');await touch('touchEnd');
    const hit=await shot('04-hit');assert.equal(hit.checkpoints.hit.hp,75);assert.equal(hit.checkpoints.hit.target,1);assert(hit.units[1].hp<100);assert(hit.checkpoints.hit.tick>hit.checkpoints.spray.tick);
    const d=at(await box('dive'),3);
    assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y).closest('#dive')?.id,d),'dive');
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,1,0)]);
    await force('x','>',8.3);await ticks(10);
    const edge=await shot('05-edge',true);assert(edge.units[0].x>=8.3&&edge.units[0].x<8.46&&!edge.units[0].moving);assert(edge.camera.target[0]>7&&edge.camera.target[0]<=7.281);
    const epx=r.shots['05-edge'].pixels;assert(epx.bbox.x>=8&&epx.bbox.x+epx.bbox.w<width-8);await touch('touchEnd');
    await touch('touchStart',[d]);await ticks(4);const wrong=await shot('06-dry-dive');assert(!wrong.own&&!wrong.units[0].dive&&!wrong.inside);assert.match(wrong.cue,/blue strip/);await touch('touchEnd');
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,-1,0)]);await force('x','<',6.12);await touch('touchEnd');
    await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);await force('z','<',9.89);await ticks(8);
    // At the lip the north input is physically blocked. A one-pixel lateral
    // component allows precise non-centred steering using only the left stick.
    const target=width===390?5.756666666666665:6.243333333333334;
    const current=(await state()).units[0].x,dir=Math.sign(target-current);
    if(Math.abs(target-current)>.011){
     await touch('touchMove',[drag(m,dir/34,-1)]);
     await until(([x,sgn])=>sgn*(x-Number(document.querySelector('#opening').dataset.x))<=.011,[target,dir],25000);
    }
    await touch('touchMove',[drag(m,0,-1)]);await ticks(3);
    const blocked=await shot('07-surface-blocked');assert(blocked.own&&!blocked.inside&&!blocked.units[0].moving&&!blocked.units[0].dive&&blocked.units[0].z>=9.75);await touch('touchEnd');
    const x=blocked.units[0].x;
    assert(Math.abs(x-target)<.028,`expected non-centred x=${target}, got ${x}`);
    assert(width===390?x<5.8:x>6.2);
    r.approach={target,x,z:blocked.units[0].z,move:drag(m,0,-1),dive:d};
    const enter=async()=>{await touch('touchStart',[m]);await touch('touchStart',[m,d]);await touch('touchMove',[drag(m,0,-1),d]);await force('inside','>',0);};
    if(baseline){
     await enter();await ticks(12);const stuck=await shot('08-stuck');await ticks(12);const held=await state();
     assert(stuck.own&&stuck.inside&&stuck.units[0].dive&&!stuck.units[0].moving);assert.deepEqual(stuck.held,['move','dive']);
     assert(stuck.units[0].z>9.45&&stuck.units[0].z<9.60);
     assert.deepEqual([held.units[0].x,held.units[0].z],[stuck.units[0].x,stuck.units[0].z]);assert.equal(held.stage,'dive');assert(!held.checkpoints.exit);
     r.stalled={fromTick:stuck.tick,toTick:held.tick,x:held.units[0].x,z:held.units[0].z};
     r.trace=await p.evaluate(()=>window.trace);assert(r.trace.input.some(e=>e.target==='dive'&&e.type==='pointerdown'&&e.trusted&&e.kind==='touch'));
     await touch('touchCancel');assert.deepEqual(r.issues,[]);r.status='reproduced';
     console.log(`opening original 390×844: reproduced at x=${held.units[0].x}, z=${held.units[0].z}`);
     continue;
    }
    await enter();await touch('touchEnd');await force('inside','<',1);
    const released=await state();assert.equal(released.units[0].z,blocked.units[0].z);assert(!released.units[0].dive);
    await enter();await touch('touchCancel');await force('inside','<',1);
    const ejected=await state();assert.equal(ejected.units[0].z,blocked.units[0].z);assert.deepEqual(ejected.held,[]);assert(!ejected.units[0].dive);
    // Headless tabs can all retain focus. Transfer real DOM focus to a
    // test-only child document without releasing the trusted game touches.
    await p.evaluate(()=>{
     window.focusLoss=[];window.addEventListener('blur',e=>window.focusLoss.push(e.isTrusted));
     const f=document.createElement('iframe');f.id='focus-probe';f.srcdoc='<button type="button">Focus probe</button>';f.style='position:fixed;inset:4px auto auto 4px;width:124px;height:48px;border:0;z-index:10';document.body.append(f);
    });
    const f=await p.frameLocator('#focus-probe').getByRole('button').boundingBox(),focus=at(f,4);
    await touch('touchStart',[m]);await touch('touchStart',[m,d]);await touch('touchMove',[m,d]);await force('diving','>',0);
    await touch('touchStart',[m,d,focus]);
    // Browser focus transfer without ending either game touch.
    r.trustedBlur=await p.evaluate(()=>{document.querySelector('#focus-probe').contentDocument.querySelector('button').focus();return window.focusLoss.includes(true);});
    assert.equal(r.trustedBlur,true);await ticks(3);
    const blurred=await state();assert.deepEqual(blurred.held,[]);assert(!blurred.units[0].dive);assert.equal(blurred.units[0].z,ejected.units[0].z);
    await touch('touchEnd');await p.locator('#focus-probe').evaluate(el=>el.remove());
    await enter();await touch('touchMove',[m,d]);const dipped=await shot('08-diving');assert(dipped.units[0].dive&&dipped.own&&dipped.inside);
    await touch('touchMove',[drag(m,0,-1),d]);await stage('beacon');await touch('touchEnd');const exit=await shot('09-exit');assert(exit.checkpoints.exit.z<8&&!exit.inside);assert(!await p.locator('#dive').isVisible());
    assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y).id,d),'arena');
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,1,0)]);await ticks(6);await touch('touchEnd');assert.equal((await state()).beacon.charge,0);
    const start=await state(),b=start.beacon,bu=start.units[0],bl=Math.hypot(b.x-bu.x,b.z-bu.z),ba=Math.atan2(b.x-bu.x,b.z-bu.z)-Math.asin(.36/bl);
    assert.equal(b.charge,0);r.miss={charge:b.charge,tick:start.tick};
    assert((await p.evaluate(()=>window.trace.events)).some(e=>e.type==='spray'&&e.source===0&&e.tick>exit.tick));
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,Math.sin(ba),Math.cos(ba))]);await force('charge','>',0);
    // Release the real touch after the first observed receiver contact so
    // the intermediate state can remain on screen during the screenshot.
    await touch('touchEnd');await ticks(1);
    const sampled=await state();r.progressSample=sampled.beacon.charge;
    assert.equal(sampled.stage,'beacon','must capture a real 1/3 or 2/3 charge');
    const png=await p.screenshot({timeout:12000}),after=await state();
    assert.equal(after.beacon.charge,sampled.beacon.charge);
    const name='10-beacon-progress',path=`${out}/${width}-${name}.png`;
    await writeFile(path,png);r.shots[name]={path,state:sampled};
    await touch('touchStart',[a]);await touch('touchMove',[drag(a,Math.sin(ba),Math.cos(ba))]);
    await stage('complete');await touch('touchEnd');
    const done=await shot('11-complete');assert.deepEqual(done.checkpoints.beacon.map(e=>e.charge),[1,2,3]);assert.deepEqual(done.held,[]);assert(!await p.locator('#move').isVisible());
    assert.equal(exit.units[0].x,x);assert.equal(exit.checkpoints.exit.x,x);assert.equal(done.beacon.charge,3);
    assert.equal(await p.evaluate(()=>localStorage.getItem('chroma-current:sea-training:v1')),'complete');
    r.trace=await p.evaluate(()=>window.trace);
    const receivers=r.trace.events.filter(e=>e.type==='receiver'&&e.source===0);
    r.receiver=receivers;
    assert.deepEqual(receivers.map(e=>[e.charge,e.stage]),[[1,'beacon'],[2,'beacon'],[3,'complete']]);
    assert(receivers.every((e,i)=>e.tick===done.checkpoints.beacon[i].tick&&e.tick>(receivers[i-1]?.tick??start.tick)));
    assert.equal(done.tick,receivers[2].tick);
    for(const id of ['move','aim','dive'])assert(r.trace.input.some(e=>e.type==='pointercancel'&&e.target===id&&e.trusted&&e.kind==='touch'));
    for(const id of ['move','aim'])assert(r.trace.input.some(e=>e.type==='pointermove'&&e.target===id&&e.trusted&&e.kind==='touch'));
    for(const tick of [fired.checkpoints.spray.tick,...done.checkpoints.beacon.map(e=>e.tick)])assert(r.trace.events.some(e=>e.type==='spray'&&e.tick===tick));
    assert(r.trace.events.some(e=>e.type==='hit'&&e.tick===hit.checkpoints.hit.tick));
    const lobby=()=>until(()=>document.querySelector('#app')?.dataset.state==='Ready');
    await p.getByRole('link',{name:'Continue to lobby'}).tap();await lobby();assert(p.url().endsWith('/modes.html'));
    r.touchFocus=await p.evaluate(()=>({coarse:matchMedia('(pointer:coarse)').matches,entry:document.activeElement.matches('a.sea-entry'),trioOutline:getComputedStyle(document.querySelector('#trio')).outlineStyle,entryOutline:getComputedStyle(document.activeElement).outlineStyle}));
    if(!comparison)assert.deepEqual(r.touchFocus,{coarse:true,entry:true,trioOutline:'none',entryOutline:'none'});await photo('12-lobby',{url:p.url(),focus:r.touchFocus});
    await p.getByRole('link',{name:/Breakwater Run/}).tap();await until(()=>document.querySelector('#sea')?.dataset.phase==='playing');
    const sea=()=>p.locator('#sea').evaluate(el=>({...el.dataset}));const match=await sea(),sm=at(await box('move'),1);
    await touch('touchStart',[sm]);await touch('touchMove',[drag(sm,0,-1)]);await until(z=>+document.querySelector('#sea').dataset.z<z-.25,+match.z);await touch('touchEnd');await photo('13-normal-2v2',await sea());
    await p.goto(url);await lobby();await p.reload();await lobby();r.persistedReload=true;
    await p.close();const reopened=await ctx.newPage();
    await reopened.goto(url);await reopened.waitForFunction(()=>document.querySelector('#app')?.dataset.state==='Ready');await reopened.close();r.persistedReopen=true;
    const replay=await ctx.newPage();await replay.goto(url+'modes.html');await replay.getByRole('link',{name:'Practice sea training again'}).tap();
    await replay.waitForFunction(()=>document.querySelector('#opening')?.dataset.stage==='move');const reset=await replay.evaluate(sample);
    assert.deepEqual(reset.checkpoints,{});assert.equal(reset.units[0].z,first.units[0].z);assert.equal(await replay.locator('#dive').getAttribute('aria-disabled'),'true');
    const replayPath=`${out}/${width}-14-retrain.png`;await replay.screenshot({path:replayPath});r.shots['14-retrain']={path:replayPath,state:reset};
    await replay.reload();await replay.waitForFunction(()=>document.querySelector('#opening')?.dataset.stage==='move');assert.deepEqual((await replay.evaluate(sample)).checkpoints,{});
    assert.deepEqual(r.issues,[]);r.status='passed';console.log(`opening ${width}×${height}: ${px.bbox.h}px body; real touch through to 2v2 and replay`);
   }catch(e){r.status='failed';r.error=e.stack;await p.screenshot({path:`${out}/${width}-failure.png`}).catch(()=>{});throw e;}
   finally{await ctx.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
  }
  report.status='passed';
 }catch(e){report.status='failed';report.error=e.stack;throw e;}
 finally{await browser?.close();server.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {chromium}=await import('../.game-agent/browser/node_modules/playwright/index.mjs').catch(()=>import('playwright'));
 const baseline=process.argv.includes('--baseline');
 const root=process.argv.includes('--dist')?'dist':'evidence/extracted-play';
 await runOpening(chromium,{root:baseline?await (await import('./opening-baseline.mjs')).openingBaseline(root):root,baseline});
}
