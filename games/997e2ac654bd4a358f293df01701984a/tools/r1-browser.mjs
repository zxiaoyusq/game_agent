import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';

export async function runR1(chromium,{baseline=false,root='.game-agent/build'}={}){
 const out=`evidence/r1-${baseline?'before':'after'}`;
 await mkdir(out,{recursive:true});
 const {url,server}=await serve(0,root);let browser;
 const report={baseline,root,method:'Chromium CDP trusted touch, DPR 1, natural game clock; read-only samples and PNGs captured at checkpoints',cases:[]};
 try{
  const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
  browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});report.browser=browser.version();
  for(const [width,height] of baseline?[[960,540]]:[[960,540],[390,844],[360,640]]){
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   const r={width,height,samples:{},shots:{},errors:[]};report.cases.push(r);
   await ctx.route('**/*',q=>q.request().url().startsWith(url)?q.continue():(r.errors.push(q.request().url()),q.abort()));
   const p=await ctx.newPage();p.on('pageerror',e=>r.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text());});p.on('response',x=>{if(x.status()>=400)r.errors.push(`${x.status()} ${x.url()}`);});
   await p.addInitScript(()=>{
    window.r1trace=[];
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']) document.addEventListener(type,e=>{const d=document.querySelector('#opening')?.dataset;window.r1trace.push({wall:performance.now(),type,id:e.pointerId,target:e.target.id,x:e.clientX,y:e.clientY,trusted:e.isTrusted,tick:Number(d?.tick),worldZ:Number(d?.z)});},true);
    document.addEventListener('opening-action',e=>window.r1trace.push({wall:performance.now(),...e.detail}),true);
   });
   const c=await ctx.newCDPSession(p),touch=(type,...touchPoints)=>c.send('Input.dispatchTouchEvent',{type,touchPoints});
   const until=(s)=>p.waitForFunction(stage=>document.querySelector('#opening').dataset.stage===stage,s);
   const sample=()=>p.evaluate(()=>{const app=document.querySelector('#opening');let s;app.addEventListener('opening-data',e=>s=e.detail,{once:true});app.dispatchEvent(new Event('opening-sample'));return {...s,wall:performance.now(),held:[...app.querySelectorAll('[data-held]')].map(e=>e.id)};});
   async function photo(name){r.samples[name]=await sample();const path=`${out}/${width}-${name}.png`;await p.screenshot({path});r.shots[name]=path;}
   const pad=async(id,n)=>{const b=await p.locator('#'+id).boundingBox();r[id]=b;return {id:n,x:b.x+b.width/2,y:b.y+b.height/2};};
   const shift=(pt,x,y)=>({...pt,x:pt.x+x,y:pt.y+y});
   const nav=performance.now();await p.goto(url,{waitUntil:'domcontentloaded'});await until('move');
   r.navToObservedOpeningMs=Math.round(performance.now()-nav);await photo('idle');
   const m=await pad('move',1),a=await pad('aim',2);if(await p.locator('#dive').isVisible())await pad('dive',3);
   await touch('touchStart',m);
   for(let j=1;j<=10;j++){
    await touch('touchMove',shift(m,0,-8.5*j));await p.waitForTimeout(36);
    if(!baseline&&await p.locator('#opening').getAttribute('data-stage')==='spray')break;
   }
   await until('spray');if(!baseline)await touch('touchEnd');await photo('move');if(baseline)await touch('touchEnd');
   await touch('touchStart',a);await touch('touchMove',shift(a,0,55));await until('practice');
   if(!baseline)await p.waitForFunction(()=>window.r1trace.filter(e=>e.type==='spray').length>=3);
   await photo('fire');await p.waitForTimeout(260);await touch('touchMove',a);await p.waitForTimeout(135);
   r.samples.centered=await sample();await touch('touchCancel');
   const s=await sample(),[u,v]=s.units,dx=v.x-u.x,dz=v.z-u.z,len=Math.hypot(dx,dz),angle=Math.atan2(dx,dz)-Math.asin(.36/len);
   await touch('touchStart',a);await touch('touchMove',shift(a,55*Math.sin(angle),55*Math.cos(angle)));await until('dive');await photo('hit');await touch('touchEnd');await p.waitForTimeout(160);await photo('release');
   r.trace=await p.evaluate(()=>window.r1trace);await ctx.close();
   const sprays=r.trace.filter(e=>e.type==='spray'),hit=r.trace.find(e=>e.type==='hit');
   const contactShot=sprays.find(e=>e.tick+e.flightTicks===hit.tick);
   const recenter=r.trace.find(e=>e.type==='pointermove'&&e.target==='aim'&&Math.abs(e.y-a.y)<1);
   const cancel=r.trace.find(e=>e.type==='pointercancel'&&e.target==='aim');
   const moveStart=r.trace.find(e=>e.type==='pointerdown'&&e.target==='move');
   r.timing={movePressWall:moveStart?.wall,moveFirstSeen:r.trace.find(e=>e.type==='pointermove'&&e.target==='move'&&e.worldZ<moveStart?.worldZ),moveUnlockedTick:r.samples.move.checkpoints.move.tick,pulseTicks:sprays.map(e=>e.tick),hitTick:hit.tick,contactShotTick:contactShot?.tick,contactFlightTicks:contactShot?.flightTicks,recenterWall:recenter?.wall,cancelWall:cancel?.wall,releasedTick:r.samples.release.tick};
   assert(sprays.length>=2);assert(r.samples.hit.checkpoints.hit.hp<100);assert(r.samples.release.paintVersion>=r.samples.fire.paintVersion);assert(!r.samples.release.units[0].firing);assert.deepEqual(r.samples.release.held,[]);assert(!r.samples.centered.units[0].firing);assert.deepEqual(r.errors,[]);
   if(!baseline){
    assert(contactShot&&contactShot.flightTicks>0);assert.equal(hit.hp,75);
    assert(sprays[1].tick-sprays[0].tick===5&&sprays[2].tick-sprays[1].tick===5);
    assert(moveStart?.trusted&&cancel?.trusted&&recenter?.trusted);
    assert(!sprays.some(e=>e.wall>recenter.wall&&e.wall<cancel.wall));
    for(const b of [r.move,r.aim,r.dive])assert(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=height);
   }
   if(width===960){assert(Math.abs(m.x-126)<=2&&Math.abs(m.y-397)<=2,`left center ${m.x},${m.y}`);assert(Math.abs(a.x-823)<=2&&Math.abs(a.y-397)<=2);}
   assert(r.dive&&r.dive.width>=44,'independent dive control visible at boot');
  }
  report.status='passed';
 }catch(e){report.status='failed';report.error=e.stack;throw e;}
 finally{await browser?.close();server.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
