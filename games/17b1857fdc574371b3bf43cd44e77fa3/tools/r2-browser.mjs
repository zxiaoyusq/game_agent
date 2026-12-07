import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {legacyKey,trainingKey} from '../src/r2-save.js';
import {stations,shutter} from '../src/r2-rules.js';

export async function runR2(chromium,{root,out='evidence/r2',viewports=[[390,844],[360,640],[960,540]],legacy=false,afterVictory}={}){
  await mkdir(out,{recursive:true});
  const {server,url}=await serve(0,root);
  const report={root,method:'CDP trusted touch on extracted offline ZIP, unmodified requestAnimationFrame clock, read-only model samples',status:'running',cases:[]};
  const persist=()=>writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');
  let browser;
  try{
    const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
    browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
    report.browser=browser.version();
    for(const [width,height] of viewports){
      const r={viewport:[width,height],errors:[],shots:{},status:'running'};report.cases.push(r);await persist();
      const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
      await ctx.route('**/*',q=>q.request().url().startsWith(url)?q.continue():(r.errors.push(q.request().url()),q.abort()));
      await ctx.addInitScript(()=>{
        const log=window.r2trace={input:[],actions:[]};
        for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>log.input.push({type,id:e.target.id,kind:e.pointerType,trusted:e.isTrusted,tick:+document.querySelector('#opening')?.dataset.tick}),true);
        document.addEventListener('opening-action',e=>log.actions.push({...e.detail,wall:performance.now()}),true);
      });
      const page=await ctx.newPage();page.setDefaultTimeout(10000);
      page.on('pageerror',e=>r.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')r.errors.push(m.text());});page.on('response',res=>{if(res.status()>=400)r.errors.push(`${res.status()} ${res.url()}`);});
      const cdp=await ctx.newCDPSession(page);
      const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const sample=()=>page.evaluate(()=>{
        const app=document.querySelector('#opening');let state;
        app.addEventListener('opening-data',e=>state=e.detail,{once:true});app.dispatchEvent(new Event('opening-sample'));
        return {...state,cue:document.querySelector('#cue').textContent,held:[...document.querySelectorAll('[data-held]')].map(e=>e.id)};
      });
      const shot=async(name)=>{
        const state=await sample(),path=`${out}/${width}-${name}.png`;
        r.shots[name]={state,path};await page.screenshot({path,timeout:8000});await persist();return state;
      };
      const stage=s=>page.locator(`#opening[data-stage="${s}"]`).waitFor();
      const wait=(predicate,arg)=>page.waitForFunction(predicate,arg,{timeout:8500});
      const key=k=>page.evaluate(k=>localStorage.getItem(k),k);
      const point=async(id,n)=>{
        const b=await page.locator(`#${id}`).boundingBox();assert(b&&b.width>=44&&b.height>=44);
        assert(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=height);
        return {id:n,x:b.x+b.width/2,y:b.y+b.height/2};
      };
      const drag=(pt,dx,dy)=>({...pt,x:pt.x+dx,y:pt.y+dy});
      const end=()=>touch('touchEnd');
      let m,a;
      const steer=async(dx,dz,d,travel=55)=>{
        await touch('touchStart',m);if(d)await touch('touchStart',m,d);
        await touch('touchMove',drag(m,dx*travel,dz*travel),...(d?[d]:[]));
      };
      const fire=async(target)=>{
        const {units:[u]}=await sample(),dx=target.x-u.x,dz=target.z-u.z;
        const angle=Math.atan2(dx,dz)-Math.asin(.36/Math.hypot(dx,dz));
        await touch('touchStart',a);await touch('touchMove',drag(a,55*Math.sin(angle),55*Math.cos(angle)));
      };
      const ticks=async(n)=>{const {tick}=await sample();await wait(t=>+document.querySelector('#opening').dataset.tick>=t,tick+n);};
      async function unlock(capture){
        m=await point('move',1);a=await point('aim',2);await point('dive',3);
        if(width===960){assert(Math.abs(m.x-126)<2&&Math.abs(m.y-397)<2);assert(Math.abs(a.x-823)<2&&Math.abs(a.y-397)<2);}
        // A short analog deflection keeps release latency from carrying the
        // player into point-blank range before the R1 flight check.
        await touch('touchStart',m);await touch('touchMove',drag(m,0,-14));await stage('spray');await end();
        if(capture){const moved=await sample();assert(moved.checkpoints.move.distance>=.73);await shot('moved');}
        if(capture){
          await touch('touchStart',a);await touch('touchMove',drag(a,0,55));await stage('practice');
          await wait(()=>window.r2trace.actions.filter(e=>e.type==='spray').length>=3);
          await touch('touchMove',a);await ticks(4);assert(!(await sample()).units[0].firing);
          await touch('touchCancel');await ticks(3);assert.deepEqual((await sample()).held,[]);
        }
        const {units:[,v]}=await sample();await fire(v);await stage('combat');await end();
        const first=await sample(),trace=await page.evaluate(()=>window.r2trace);
        const hit=first.checkpoints.hit,contact=trace.actions.find(e=>e.type==='spray'&&e.source===0&&e.tick+e.flightTicks===hit.tick);
        assert(contact?.flightTicks>1);assert.equal(hit.hp,75);assert.equal(hit.source,0);
        if(capture){
          const p=trace.actions.filter(e=>e.type==='spray');assert.equal(p[1].tick-p[0].tick,5);assert.equal(p[2].tick-p[1].tick,5);
          r.firstHit={hit,contact};await shot('first-hit');
        }
      }
      try{
        if(legacy){
          await page.goto(url+'reference-lobby.html');
          await page.evaluate(k=>localStorage.setItem(k,'complete'),legacyKey);
          await page.goto(url+'index.html');await page.waitForURL('**/reference-lobby.html');
          assert.equal(await key(trainingKey),null);assert.equal(await key(legacyKey),'complete');
          await page.getByRole('link',{name:'Practice again',exact:true}).tap();
        }
        const navStart=performance.now();
        if(!legacy)await page.goto(url+'index.html');
        await stage('move');r.readyMs=Math.round(performance.now()-navStart);
        assert.equal(await key(trainingKey),null);
        const idle=await sample();r.coldStart=!legacy;
        const starting=await point('move',1);
        await touch('touchStart',starting);await touch('touchMove',drag(starting,0,-14));
        await wait(z=>+document.querySelector('#opening').dataset.z<z-.03,idle.units[0].z);
        r.firstMovementMs=Math.round(performance.now()-navStart);
        await end();await shot('idle');await page.reload();await stage('move');
        if(width===390&&!legacy&&!afterVictory){
          await unlock(false);await stage('failed');const failed=await shot('failed');
          assert.equal(failed.units[0].hp,0);assert.equal(failed.advanced.defeats,0);assert.equal(await key(trainingKey),null);
          r.failedTrace=await page.evaluate(()=>window.r2trace);
          await page.locator('#retry').tap();await stage('move');assert.equal((await sample()).units[0].hp,100);
          await page.reload();await stage('move');assert.equal(await key(trainingKey),null);
        }
        await unlock(true);
        const {units:[,v]}=await sample();await fire(v);await stage('dive');await end();
        const defeated=await shot('defeated');assert.equal(defeated.advanced.hits,4);assert.equal(defeated.advanced.defeats,1);assert(defeated.units[1].out);
        assert.equal(await key(trainingKey),null);
        const d=await point('dive',3);
        await steer(0,-1,d);
        await wait(()=>+document.querySelector('#opening').dataset.z<9.88);await ticks(8);await end();await ticks(2);
        const dry=await shot('dry-blocked');assert(!dry.inside&&!dry.own&&dry.units[0].z>=9.75);
        await fire({x:6,z:7.3});await wait(()=>document.querySelector('#opening').dataset.own==='1');await end();
        await steer(0,-1);await ticks(8);await end();
        const wet=await shot('wet-standing-blocked');assert(wet.own&&!wet.inside&&wet.units[0].z>=9.75);
        await steer(0,-1,d,15);await wait(()=>document.querySelector('#opening').dataset.inside==='1');await end();
        await wait(()=>document.querySelector('#opening').dataset.inside==='0');
        const released=await shot('released');assert(released.units[0].z>=9.75&&!released.units[0].dive);
        await steer(0,-1,d);await stage('calibrate');await end();await shot('deck-signals');
        await steer(0,-1);await wait(z=>+document.querySelector('#opening').dataset.z<z,shutter[3]+.44);await ticks(10);await end();
        const blocked=await shot('gate-blocked');assert(!blocked.advanced.gateOpen&&blocked.units[0].z>=shutter[3]+.30);
        await fire(stations[2]);await ticks(12);await end();assert.equal((await sample()).advanced.stations[2].charge,0);
        await fire(stations[0]);await wait(()=>document.querySelector('#opening').dataset.charge==='2,0,0');await end();
        await steer(0,-1);await ticks(7);await end();assert((await sample()).units[0].z>=shutter[3]+.30);
        await fire(stations[1]);await wait(()=>document.querySelector('#opening').dataset.gate==='1');await end();
        await fire(stations[2]);await ticks(12);await end();
        const open=await shot('gate-open');assert(!open.advanced.crossed&&open.advanced.stations[2].charge===0);assert.equal(await key(trainingKey),null);
        await steer(0,-1);await wait(()=>document.querySelector('#opening').dataset.crossed==='1');await end();
        const crossed=await shot('through');assert(crossed.units[0].z<2.84&&crossed.advanced.crossed);
        await fire(stations[2]);await stage('complete');await end();
        const result=await shot('result');assert.deepEqual(result.advanced.stations.map(s=>s.charge),[2,2,2]);
        assert.match(await page.locator('#result-detail').innerText(),/4 hits.*1 rival defeated.*3\/3 signals\s+Reward: Tide Service Pin/);
        const proof=r.save=await key(trainingKey);assert.equal(JSON.parse(proof).reward,'Tide Service Pin');
        r.trace=await page.evaluate(()=>window.r2trace);
        // Chromium may emit a mouse hover when a new page gets focus; it
        // neither starts nor steers any of the touch controls.
        const input=r.trace.input.filter(e=>!(e.kind==='mouse'&&e.type==='pointermove'));
        assert(input.length>25&&input.every(e=>e.trusted&&e.kind==='touch'));
        assert.equal(r.trace.actions.filter(e=>e.type==='hit'&&e.source===0).length,4);
        assert.equal(r.trace.actions.filter(e=>e.type==='node-charge').length,6);
        assert(r.trace.actions.some(e=>e.type==='dive-release'));
        await page.locator('#next').tap();await page.waitForURL('**/reference-lobby.html');
        assert.equal(ctx.pages().length,1);assert.equal(await key(trainingKey),proof);
        r.status='tutorial-passed';await persist();
        await afterVictory?.({page,ctx,cdp,url,record:r,proof,out});
        await page.goto(url+'index.html');await page.waitForURL('**/reference-lobby.html');
        await page.getByRole('link',{name:'Practice again',exact:true}).tap();await stage('move');assert.equal(await key(trainingKey),proof);
        if(width===390){await unlock(false);await ticks(13);await page.locator('#restart').tap();await stage('move');assert.equal((await sample()).advanced.hits,0);assert.equal(await key(trainingKey),proof);}
        assert.equal(await key(legacyKey),legacy?'complete':null);assert.deepEqual(r.errors,[]);r.status='passed';
      }catch(e){r.status='failed';r.error=e.stack;r.atFailure=await sample().catch(()=>null);r.traceAtFailure=await page.evaluate(()=>window.r2trace).catch(()=>null);throw e;}
      finally{await ctx.close();await persist();}
    }
    if(legacy)report.legacy='v1 preserved; v2 earned only by completing the drill through Practice again';
    report.status='passed';
  }catch(e){report.status='failed';report.error=e.stack;throw e;}
  finally{await browser?.close();server.close();await persist();}
}