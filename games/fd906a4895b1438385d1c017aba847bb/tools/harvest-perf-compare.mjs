// Factory diagnostic only. Served and sampled by scripts/import-check.mjs; not an offline member.
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { cpus, platform, release, totalmem } from 'node:os';
import assert from 'node:assert/strict';

const quantile = (a,p) => a.length ? [...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1] : null;
function summarize(frames) {
 const ms=frames.map(f=>f[1]);
 return {n:ms.length,p95:quantile(ms,.95),p99:quantile(ms,.99),slowOver33:ms.filter(t=>t>1000/30).length,drawP95:quantile(frames.map(f=>f[2]).filter(Number.isFinite),.95),heapP95:quantile(frames.map(f=>f[3]).filter(Number.isFinite),.95)};
}
export async function compareSample(browser,origin,out,archive,files) {
 const tag=archive.sha256==='44838067c81758b74ff9371a9f11991653a521867b6c09fcc9b0223a24d1f19a'?'baseline':'candidate';
 const dir=join(out,'perf-'+tag);
 await mkdir(dir,{recursive:true});
 const data={archive,uncompressedBytes:Object.values(files).reduce((n,f)=>n+f.size,0),browser:browser.version(),host:{platform:platform(),kernel:release(),cpu:cpus()[0]?.model,ramBytes:totalmem()},conditions:{width:390,height:844,dpr:1,headless:true,swiftShader:true,network:'isolated runner; loopback HTTP identity; HTTPS blocked via CDP before request',cache:'fresh context for cold; normal reload retaining cache and native saves; prove hits from Resource Timing or CDP',measure:'top navigation timeOrigin to first >=.15 world-unit displacement after splash release and native CDP touch; steady samples across two touches; native unload via position-only fixture'},runs:[]};
 const save=()=>writeFile(join(dir,'raw.json'),JSON.stringify(data,null,2)+'\n');
 for(let n=1;n<=3;n++) {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
  let run;
  try {
   await context.addInitScript(()=>{
    performance.setResourceTimingBufferSize(1000);
    if(window===window.top) return;
    const elapsed=()=>performance.now();
    const read=()=>{
     const car=window.CarMovement?.instance,p=car?.entity.getPosition();
     return {x:p?.x,z:p?.z,allow:car?.allow_input,cargo:window.Trunk?.instance?.current,harvest:window.Trunk?.instance?.harvestedUnits||0,money:window.GameManager?.instance?.money};
    };
    const s=window.__perfR3={read,gate:null,engine:null,move:null,base:null,segment:null,frames:[],long:[],hud:null};
    try { new PerformanceObserver(l=>s.long.push(...l.getEntries().map(x=>[x.startTime,x.duration]))).observe({type:'longtask',buffered:true}); } catch {}
    let prev;
    function tick(t) {
     const r=read(), app=window.pc?.Application?.getApplication();
     if(s.engine===null && Number.isFinite(r.x) && r.allow && window.Controls?.instance) s.engine=elapsed();
     if(!s.gate && s.engine!==null && !document.querySelector('#application-splash-wrapper') && ['ready','fallback'].includes(document.documentElement.dataset.harvestStartup)) {
      s.gate={ms:elapsed(),phase:document.documentElement.dataset.harvestStartup};
      const skin=window.HarvestUiSkin?.report?.(), placement=window.HarvestHudPlacement?.report?.();
      const pick=p=>({id:p.id,applied:p.applied,glyph:p.glyph,reason:p.reason});
      s.hud={placement:!!placement,cash:skin?.upper?.cash?.applied,track:skin?.upper?.track?.applied,drive:skin?.pieces?.filter(p=>/^drive_/.test(p.id)).map(pick),driveGlyphs:skin?.driveGlyphs,drivePlates:skin?.drivePlates,utility:skin?.utilityHud,panels:['.hg-entry-plate','.hg-entry-glyph','.hg-entry-dot','.hg-task-entry'].map(sel=>{const e=document.querySelector(sel);return [sel,e?.hidden,e?.style.backgroundImage,e&&getComputedStyle(e).display];})};
     }
     if(s.base && s.move===null && Math.hypot(r.x-s.base.x,r.z-s.base.z)>=.15) s.move=elapsed();
     if(s.segment && prev!==undefined) s.frames.push([s.segment,t-prev,app?.stats?.drawCalls?.total??null,performance.memory?.usedJSHeapSize??null]);
     prev=t; requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
   });
   const page=await context.newPage(), cdp=await context.newCDPSession(page);
   await cdp.send('Network.enable');
   // Block external requests without routing local URLs (Playwright routing disables HTTP cache).
   await cdp.send('Fetch.enable',{patterns:[{urlPattern:'https://*',requestStage:'Request'}]});
   cdp.on('Fetch.requestPaused',e=>cdp.send('Fetch.failRequest',{requestId:e.requestId,errorReason:'BlockedByClient'}).catch(()=>{}));
   cdp.on('Network.requestWillBeSent',e=>run?.network.push([e.requestId,e.request.url,e.type,e.timestamp]));
   cdp.on('Network.requestServedFromCache',e=>run?.cache.push(e.requestId));
   cdp.on('Network.loadingFailed',e=>run?.failedRequests.push([e.requestId,e.errorText,e.blockedReason]));
   page.on('pageerror',e=>run?.errors.push(String(e)));
   const touch=async (down)=>cdp.send('Input.dispatchTouchEvent',{type:down?'touchStart':'touchEnd',touchPoints:down?[{x:328,y:750}]:[]});
   for(const phase of ['cold','reload']) {
    run={n,phase,network:[],cache:[],failedRequests:[],errors:[]}; data.runs.push(run);
    try {
     const options={waitUntil:'commit',timeout:20000};
     if(phase==='cold') await page.goto(origin+'/index.html',options);
     else await page.reload(options);
     const iframe=await page.waitForSelector('#iframe');
     const frame=await iframe.contentFrame();
     await frame.waitForFunction(()=>window.__perfR3?.gate,undefined,{timeout:25000});
     const outerOrigin=await page.evaluate(()=>performance.timeOrigin);
     const read=()=>frame.evaluate(()=>__perfR3.read());
     const shot=label=>page.screenshot({path:join(dir,`${n}-${phase}-${label}.png`),timeout:12000,animations:'disabled'});
     const start=await frame.evaluate(()=>{const s=__perfR3;s.segment='drive1';return s.base=s.read();});
     await touch(true);
     await page.waitForTimeout(1300);
     await touch(false);
     const first=await read();
     await frame.evaluate(()=>{__perfR3.segment=null;});
     if(n===1) await shot('farm');
     await frame.evaluate(()=>{__perfR3.segment='drive2';});
     await touch(true);
     await page.waitForTimeout(1200);
     await touch(false);
     const second=await read();
     await frame.evaluate(()=>{__perfR3.segment=null;});
     const snapshot=f=>f.evaluate(()=>({origin:performance.timeOrigin,entries:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].map(e=>({name:e.name,start:e.startTime,end:e.responseEnd,transfer:e.transferSize,encoded:e.encodedBodySize,decoded:e.decodedBodySize}))}));
     run.outer=await snapshot(page);run.child=await snapshot(frame);
     run.sample=await frame.evaluate(()=>{const {engine,gate,move,frames,long,hud}=__perfR3; const d=pc.Application.getApplication().graphicsDevice;return {engine,gate,move,frames,long,hud,renderer:d.unmaskedRenderer??d.renderer??null,canvas:[d.width,d.height]};});
     run.start=start;run.first=first;run.second=second;
     const offset=run.child.origin-outerOrigin;
     run.toEngineMs=offset+run.sample.engine;run.toGateMs=offset+run.sample.gate.ms;run.toMoveMs=run.sample.move===null?null:offset+run.sample.move;
     run.frames=summarize(run.sample.frames.filter(x=>x[1]<1000));
     const entries=[...run.outer.entries,...run.child.entries].filter(e=>e.name.startsWith(origin));
     run.requestSummary={count:entries.length,unique:new Set(entries.map(e=>e.name)).size,bodyBytes:entries.reduce((x,e)=>x+e.encoded,0),wireBytes:entries.reduce((x,e)=>x+e.transfer,0),zeroTransfer:entries.filter(e=>!e.transfer&&e.decoded>0).length};
     assert.ok(run.toMoveMs!==null && second.harvest>start.harvest && second.cargo>0,'touch/cutter/cargo');
     if(phase==='reload') assert.ok(start.money>=data.runs.at(-2).sale.money,'native money save restored');
     // Verify real modal pause/release; native velocity can coast, so compare input permission rather than assume a physics freeze.
     await frame.locator('.hg-task-entry').click();
     await frame.waitForFunction(()=>HarvestG4Ui.isTaskOpen());
     run.pause=await read(); assert.equal(run.pause.allow,false);
     await frame.evaluate(()=>HarvestG4Ui.closeTask());
     run.resume=await read(); assert.equal(run.resume.allow,true);
     await frame.evaluate(()=>{
      window.__perfSales=[];
      window.addEventListener('harvest:delivery-settled',e=>__perfSales.push(e.detail.units));
      const car=CarMovement.instance.entity,barn=Barn.instance.entity.getPosition();
      car.rigidbody.teleport(barn.x,car.getPosition().y,barn.z);car.rigidbody.linearVelocity=pc.Vec3.ZERO;
     });
     await frame.waitForFunction(()=>__perfSales.length===1&&Trunk.instance.current===0,undefined,{timeout:12000});
     run.sale=await frame.evaluate(()=>({units:__perfSales[0],money:GameManager.instance.money,saved:localStorage.getItem('money')}));
     assert.ok(run.sale.units>0&&run.sale.money>second.money&&Number(run.sale.saved)===run.sale.money);
     if(n===1) await shot('sold');
     assert.deepEqual(run.errors,[]);run.ok=true;
    } catch(e) { run.error=String(e);run.ok=false; }
    console.log('harvest-perf '+JSON.stringify({tag,n,phase,ok:run.ok,error:run.error,engine:run.toEngineMs,gate:run.toGateMs,startup:run.sample?.gate.phase,move:run.toMoveMs,frames:run.frames,requests:run.requestSummary,harvest:[run.first?.harvest,run.second?.harvest],sale:run.sale,hud:run.sample?.hud&&{cash:run.sample.hud.cash,track:run.sample.hud.track,drive:run.sample.hud.drive,utility:run.sample.hud.utility?.installed.length}}));
    await save();
   }
  } finally { await context.close(); }
 }
 data.ok=data.runs.every(r=>r.ok)&&(data.runs.filter(r=>r.phase==='reload').every(r=>r.requestSummary?.zeroTransfer>0 || r.cache.length));
 await save();
 return {tag,ok:data.ok,runs:data.runs.length,uncompressedBytes:data.uncompressedBytes};
}
