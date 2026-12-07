import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';

export async function exchangeBrowser(chromium,{root}){
 const out='evidence/saltglass-exchange';await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
 const {server,url}=await serve(0,root);
 const report={root,method:'New Chromium profiles, trusted CDP touches and real events on unmodified clock. Read-only model ticks bracket compositor captures; coordinates are world landmarks projected to CSS pixels.',cases:[]};
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
  report.browser=browser.version();
  for(const [width,height] of [[390,844],[360,640]]){
   const c={viewport:[width,height],shots:{},errors:[]};report.cases.push(c);
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
   const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const end=()=>touch('touchEnd');
   try{
    await ctx.route('**/*',q=>q.request().url().startsWith(url)?q.continue():(c.errors.push(q.request().url()),q.abort()));
    page.on('pageerror',e=>c.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')c.errors.push(m.text());});page.on('response',res=>{if(res.status()>=400)c.errors.push(`${res.status()} ${res.url()}`);});
    await ctx.exposeBinding('liftVisualTouch',end);
    await ctx.addInitScript(()=>{
     const trace=window.exchangeTrace={events:[],input:[],both:[],frameMs:[],blueCount:0,lifts:2};
     const state=window.exchangeSample=()=>{
      const app=document.querySelector('#opening');let data;
      app.addEventListener('opening-data',e=>data=e.detail,{once:true});app.dispatchEvent(new Event('opening-sample'));
      return data;
     };
     document.addEventListener('opening-action',e=>{
      const a=e.detail;trace.events.push({...a,ms:performance.now()});
      if(a.type==='spray'&&a.source===0&&++trace.blueCount<=trace.lifts)void window.liftVisualTouch();
     },true);
     const appTick=()=>+document.querySelector('#opening')?.dataset.tick;
     for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{
      if(e.pointerType==='touch')trace.input.push({type,id:e.target.id,x:e.clientX,y:e.clientY,tick:appTick(),ms:performance.now(),trusted:e.isTrusted});
     },true);
     let last,lastTick;requestAnimationFrame(function frame(ms){
      const tick=appTick();if(Number.isFinite(tick)&&last!==undefined)trace.frameMs.push(ms-last);last=ms;
      if(tick!==lastTick&&document.querySelector('#opening')?.dataset.stage==='combat'&&trace.events.some(e=>e.team===2&&e.type==='spray')){
       const s=state();if(s.streams.some(e=>e.team===1&&e.tail<.7)&&s.streams.some(e=>e.team===2&&e.tail<.7))trace.both.push({tick:s.tick,streams:s.streams});
      }
      lastTick=tick;requestAnimationFrame(frame);
     });
    });
    const stage=s=>page.locator(`#opening[data-stage="${s}"]`).waitFor({timeout:10000});
    const wait=(predicate,arg)=>page.waitForFunction(predicate,arg,{timeout:8500});
    const sample=()=>page.evaluate(()=>{
     const s=window.exchangeSample();const box=id=>{
      const el=document.getElementById(id),b=el.getBoundingClientRect();
      return el.hidden||!b.width||Number(getComputedStyle(el).opacity)===0?null:[b.left,b.top,b.width,b.height];
     };
     return {...s,wall:performance.timeOrigin+performance.now(),cue:document.querySelector('#cue').textContent,hud:Object.fromEntries(['cue','restart','r2-progress','player-plate','target','dive'].map(id=>[id,box(id)]))};
    });
    const point=async(id,n)=>{
     const b=await page.locator('#'+id).boundingBox();assert(b.width>=44&&b.height>=44&&b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=height);
     return {id:n,x:b.x+b.width/2,y:b.y+b.height/2};
    };
    const drag=(p,x,y)=>({...p,x:p.x+x,y:p.y+y});
    const aimed=(p,u,v)=>{const dx=v.x-u.x,dz=v.z-u.z,a=Math.atan2(dx,dz)-Math.asin(.36/Math.hypot(dx,dz));return drag(p,55*Math.sin(a),55*Math.cos(a));};
    const captures=[];
    const shot=async(name,live=false)=>{
     const path=`${out}/${width}x${height}-${name}.png`,before=await sample(),slot=c.shots[name]={path,before};
     const pending=cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,optimizeForSpeed:true})
      .then(async({data})=>{slot.after=await sample();await writeFile(path,Buffer.from(data,'base64'));})
      .catch(error=>{slot.error=error.message;});
     captures.push(pending);
     if(!live)await pending;
     return before;
    };
    // Taking a screenshot can be slower than the remaining combat input window.
    // The live captures above do not block the next steering or aim action.
    await page.goto(url);await stage('move');await shot('00-opening');
    const m=await point('move',1),a=await point('aim',2),d=await point('dive',3);c.controls={m,a,d};
    await touch('touchStart',m);await touch('touchMove',drag(m,0,-14));await stage('spray');await end();
    const {units:[u,v]}=await sample();const atRival=aimed(a,u,v);
    await touch('touchStart',a);await touch('touchMove',atRival);await stage('combat');
    const first=await shot('01-first-hit');assert.equal(first.units[1].hp,75);
    await wait(()=>window.exchangeTrace.input.filter(e=>e.type==='pointerup'&&e.id==='aim').length>=1);
    await touch('touchStart',a);
    // Rival's warning and first return are model-driven. Arm the thumb a few
    // ticks before return fire; the real first follow-up pulse lifts the touch.
    await wait(t=>+document.querySelector('#opening').dataset.tick>=t,first.checkpoints.hit.tick+94);
    await touch('touchMove',atRival);
    await wait(()=>window.exchangeTrace.both.length>0);
    const exchange=await shot('02-exchange',true);
    await wait(()=>window.exchangeTrace.input.filter(e=>e.type==='pointerup'&&e.id==='aim').length>=2);
    const released=await shot('03-released',true);assert.equal(released.stage,'combat');
    await wait(()=>{const t=window.exchangeTrace,blue=t.events.filter(e=>e.type==='spray'&&e.source===0).at(-1);return blue&&+document.querySelector('#opening').dataset.tick>=blue.tick+6;});
    const settled=await shot('04-settled',true);assert(!settled.units[0].firing&&!settled.streams.some(e=>e.team===1));
    // Now finish naturally before the next damage cycle and approach the lip.
    await touch('touchStart',a);await touch('touchMove',atRival);await stage('dive');await end();
    const defeated=await shot('05-defeat');assert.equal(defeated.advanced.defeats,1);assert(defeated.camera.close>.9);
    await touch('touchStart',m);await touch('touchMove',drag(m,0,-55));
    await wait(()=>+document.querySelector('#opening').dataset.z<9.88);await end();
    const dry=await shot('06-lip');assert(!dry.own&&dry.camera.close<.1);
    await touch('touchStart',a);await touch('touchMove',aimed(a,dry.units[0],{x:6,z:7.3}));
    await wait(()=>document.querySelector('#opening').dataset.own==='1');await end();
    const wet=await shot('07-wet-trough');assert(wet.own);
    await touch('touchStart',m);await touch('touchStart',m,d);await touch('touchMove',drag(m,0,-15),d);
    await wait(()=>document.querySelector('#opening').dataset.inside==='1');
    const under=await shot('08-under-grate');assert(under.inside&&under.units[0].dive);
    await stage('calibrate');await end();const gate=await shot('09-gate');assert(!gate.advanced.gateOpen);
    await Promise.all(captures);
    for(const [name,s] of Object.entries(c.shots))assert(s.after,`${name}: ${s.error}`);
    c.trace=await page.evaluate(()=>window.exchangeTrace);
    const {events,input,both,frameMs}=c.trace;
    const hit=first.checkpoints.hit,firstSpray=events.find(e=>e.type==='spray'&&e.source===0);
    const blue=events.filter(e=>e.type==='spray'&&e.source===0&&e.tick<=released.tick).at(-1);
    const red=events.find(e=>e.type==='spray'&&e.source===1),up=input.filter(e=>e.type==='pointerup'&&e.id==='aim')[1];
    assert(firstSpray.tick+firstSpray.flightTicks===hit.tick&&hit.hp===75);
    assert(red&&blue&&Math.abs(red.tick-blue.tick)<=8&&events.some(e=>e.type==='hit'&&e.source===1&&e.tick===red.tick));
    assert(events.some(e=>e.type==='hit'&&e.source===0&&e.tick===blue.tick));
    assert(up&&input.every(e=>e.trusted));
    assert(!events.some(e=>e.type==='spray'&&e.source===0&&e.ms>up.ms&&e.tick<=settled.tick));
    assert(events.some(e=>e.type==='dive-enter')&&events.some(e=>e.type==='dive-exit'));
    const {before,after}=c.shots['02-exchange'];
    const merged=[...both,{tick:before.tick,streams:before.streams},{tick:after.tick,streams:after.streams}];
    const overlap=merged.find(s=>s.tick>=before.tick-1&&s.tick<=after.tick&&[0,1].every(i=>s.streams.some(e=>e.source===i&&e.tail<.7)));
    assert(after.tick-before.tick<=42,'Exchange readback exceeded one return-fire cycle');
    assert(overlap,`No simultaneous beams in screenshot bracket ${before.tick}–${after.tick}; overlap ticks ${both.map(e=>e.tick)}`);
    for(const s of [first,exchange,settled]){
     assert.equal(s.camera.close,1);assert.equal(s.hud['r2-progress'],null);assert.equal(s.hud.dive,null);
     assert.match(s.cue,/^(Spray the rival|Dodge incoming fire)$/);
     for(const [x,y] of s.actors.flatMap(a=>[a.head,a.feet,a.muzzle]))assert(x>0&&x<width&&y>0&&y<height,'Both rigs and muzzles must be on screen');
    }
    const measure=s=>({bowY:s.landmarks.bow[1],sternY:s.landmarks.stern[1],topWaterPct:+(s.landmarks.bow[1]/height*100).toFixed(1),actorHeights:s.actors.map(a=>+(a.feet[1]-a.head[1]).toFixed(1)),lip:s.landmarks.lip,grate:s.landmarks.grate,gate:s.landmarks.gate,close:s.camera.close,span:s.camera.span});
    const f=measure(first),x=measure(exchange),diff=(a,b)=>+(a-b).toFixed(1);
    assert(x.topWaterPct<=23&&Math.abs(x.bowY-f.bowY)<=22);
    assert(x.actorHeights.every((h,i)=>h>=f.actorHeights[i]*.9));
    for(const p of [wet.landmarks.lip,wet.landmarks.grate,gate.landmarks.gate])assert(p[0]>0&&p[0]<width&&p[1]>55&&p[1]<height);
    c.paired={firstSpray,hit,blue,red,release:up,overlap};c.measures=Object.fromEntries(Object.entries(c.shots).map(([name,s])=>[name,measure(s.before)]));
    c.delta={exchangeMinusHit:{bowY:diff(x.bowY,f.bowY),sternY:diff(x.sternY,f.sternY),waterPercentagePoints:diff(x.topWaterPct,f.topWaterPct),actorHeightPx:x.actorHeights.map((h,i)=>diff(h,f.actorHeights[i]))}};
    const sorted=[...frameMs].sort((a,b)=>a-b),renders=Object.values(c.shots).flatMap(s=>[s.before.render,s.after.render]);
    c.render={maxCalls:Math.max(...renders.map(r=>r.calls)),maxTriangles:Math.max(...renders.map(r=>r.triangles)),maxTextures:Math.max(...renders.map(r=>r.textures)),rafMedianMs:sorted[Math.floor(sorted.length*.5)],rafP95Ms:sorted[Math.floor(sorted.length*.95)]};
    assert.deepEqual(c.errors,[]);c.status='passed';
   }catch(error){c.status='failed';c.error=error.stack;c.trace??=await page.evaluate(()=>window.exchangeTrace).catch(()=>null);throw error;}
   finally{await ctx.close();}
  }
  report.status='passed';
 }catch(error){report.status='failed';report.error=error.stack;throw error;}
 finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
