import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {btn,controls,go,info,layout,until} from '../scripts/v7-browser.mjs';
import {TRIO_SECONDS,TRIO_TOTAL} from '../src/trio.js';
import {HZ} from '../src/rules.js';

const saveKey='chroma-current:sea-training:v1';
export async function runR3(chromium,root){
 const out='evidence/r3';await mkdir(out,{recursive:true});
 const {url,server}=await serve(0,root);let browser;
 const log={root,status:'running',cases:[],method:'Byte-verified extracted offline ZIP, trusted mouse/touch, no virtual time or match writes, only legacy save fixture.'};
 const write=()=>writeFile(`${out}/browser.json`,JSON.stringify(log,null,2)+'\n');
 const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
 try{
  browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  for(const [w,h] of [[960,540],[360,640],[390,844]]){
   const mobile=w<500,c={viewport:[w,h],status:'running',shots:[],issues:[],requests:[]};log.cases.push(c);
   const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
   await ctx.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();c.issues.push(`external ${r.request().url()}`);return r.abort();});
   await ctx.addInitScript(()=>{
    window.record={rounds:[],input:[],results:0};
    addEventListener('DOMContentLoaded',()=>{
     const app=document.querySelector('#app');if(!app)return;
     app.addEventListener('chroma-round',e=>window.record.rounds.push(e.detail));
     new MutationObserver(records=>{for(const record of records)if(record.attributeName==='open'&&record.oldValue===null)window.record.results++;}).observe(document.querySelector('#debrief'),{attributes:true,attributeOldValue:true});
     for(const type of ['pointerdown','pointermove','pointercancel'])app.addEventListener(type,e=>{
      const who=e.target.closest('#move,#aim,#dive,#lobby-entry,#debrief-replay')?.id;
      if(who)window.record.input.push({who,type,trusted:e.isTrusted});
     },true);
     if(matchMedia('(pointer:coarse)').matches)for(const [k,v] of Object.entries({top:18,left:3,right:3,bottom:20}))app.style.setProperty(`--test-${k}`,`${v}px`);
    });
   });
   const p=await ctx.newPage();p.on('pageerror',e=>c.issues.push(e.message));
   p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/GPU stall|SwiftShader|GL Driver Message|AudioContext/.test(m.text()))c.issues.push(m.text());});
   p.on('response',r=>{c.requests.push([r.url().slice(url.length),r.status()]);if(r.status()>=400)c.issues.push(`${r.status()} ${r.url()}`);});
   p.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')c.issues.push(`${r.url()} ${r.failure()?.errorText}`);});
   const shot=async(name,page=p)=>{const path=`${out}/${w}-${name}.png`;await page.screenshot({path,timeout:10000});c.shots.push(path);return path;};
   const hit=sel=>mobile?p.locator(sel).tap():p.locator(sel).click();
   const storage=()=>p.evaluate(()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage)}));
   try{
    await p.goto(url);await until(p,()=>document.querySelector('#opening')?.dataset.stage==='move');
    await p.evaluate(key=>localStorage.setItem(key,'complete'),saveKey);
    await p.reload();await go(p,'Ready');assert.equal(p.url(),url+'modes.html');
    const legacySave={local:[[saveKey,'complete']],session:[]};
    assert.deepEqual(await storage(),legacySave);
    await hit('#lobby-entry');await until(p,()=>document.querySelector('#lobby-stage')?.dataset.renderer==='three-170');await shot('lobby');
    await hit('#battle');assert(await p.locator('#select').isVisible());
    for(const locked of await p.locator('.mode-card.locked').all())assert(await locked.isDisabled());
    await shot('modes');
    await p.locator('#team-brawl').evaluate(el=>el.click());assert(await p.locator('#select').isVisible());assert.deepEqual(await storage(),legacySave);
    await hit('#team-brawl');await go(p,'Countdown');
    assert.equal(await p.locator('#app').getAttribute('data-entry'),'lobby');assert(await p.locator('#panel').isHidden());
    const spawn=await info(p);assert.equal(spawn.clock,'2:54');assert.equal(spawn.tick,0);
    c.layout=await layout(p,w,h,mobile);
    const first=await p.evaluate(()=>window.record.rounds[0]);assert.equal(first.cars.length,9);
    for(const [id,key] of ['teal','coral','amber'].entries()){
     assert.equal(await p.locator(`#${key}Crew`).textContent(),`${first.cars.filter(car=>car.team===id+1).length} crew`);
     assert.equal(spawn.scores[id],first.scores[id+1]);
    }
    await go(p,'Playing');const start=performance.now();await shot('hud');
    if(w===390){
     const cdp=await ctx.newCDPSession(p);
     c.controls=await controls({p,shot,at:async(id,n)=>{const b=await p.locator(`#${id}`).boundingBox();return {id:n,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};},touch:(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})});
     await btn(p,'Pause').tap();await go(p,'Paused');const paused=await info(p);
     await p.waitForTimeout(250);assert.deepEqual(await info(p),paused);await btn(p,'Resume').tap();await go(p,'Playing');
     await go(p,'Results',255000);c.elapsedMs=Math.round(performance.now()-start);assert(c.elapsedMs>=172000);
     const end=await info(p);assert.equal(end.tick,TRIO_SECONDS*HZ);assert.equal(end.clock,'0:00');
     const {rounds,results}=await p.evaluate(()=>window.record);assert.equal(results,1);assert.equal(rounds.filter(r=>r.result).length,1);
     assert(rounds.every(r=>r.scores.reduce((a,b)=>a+b,0)===TRIO_TOTAL));
     const final=c.final=rounds.at(-1);assert(final.stats[0].pulses>0&&final.stats[0].distance>0);
     assert.deepEqual(end.scores,final.scores.slice(1));assert(await p.locator('#debrief').isVisible());assert(await p.locator('#panel').isHidden());
     assert.equal(await p.locator('#debrief-title').textContent(),final.result.label);
     assert.match(await p.locator('#debrief-reason').textContent(),final.result.winner===null?/tied for first/:/Most territory/);
     assert.match(await p.locator('.debrief-rewards').textContent(),/Pending rules/);
     const rendered=await p.locator('.debrief-team').evaluateAll(els=>els.map(el=>({team:+el.dataset.team,heading:el.querySelector('h2').firstChild.textContent,score:parseInt(el.querySelector('.debrief-score').textContent),players:[...el.querySelectorAll('li')].map(li=>({slot:+li.dataset.slot,label:li.firstChild.textContent,tiles:+li.lastChild.textContent}))})));
     c.rendered=rendered;
     assert.deepEqual(rendered.map(t=>t.score),final.scores.slice(1).sort((a,b)=>b-a));
     assert.equal(new Set(rendered.flatMap(t=>t.players.map(b=>b.slot))).size,9);
     for(const t of rendered){assert.equal(t.score,final.scores[t.team]);assert(t.heading.startsWith(`#${1+rendered.filter(q=>q.score>t.score).length} `));
      assert.deepEqual(t.players.map(b=>b.tiles),t.players.map(b=>b.tiles).sort((a,b)=>b-a));
      for(const b of t.players){assert.equal(final.cars[b.slot].team,t.team);assert.equal(final.stats[b.slot].painted,b.tiles);assert(b.label.startsWith(`#${1+t.players.filter(a=>a.tiles>b.tiles).length} `));}
     }
     await shot('results');await p.keyboard.press('Escape');assert(await p.locator('#debrief').isVisible());assert.equal(await p.evaluate(()=>window.record.results),1);
     assert.deepEqual(await storage(),legacySave);
     // Open the real return destination with Ctrl-click so the same final screen can also exercise Play Again.
     const [returned]=await Promise.all([ctx.waitForEvent('page'),p.getByRole('link',{name:'Return to Lobby'}).click({modifiers:['Control']})]);
     await returned.waitForURL(url+'reference-lobby.html');await until(returned,()=>document.querySelector('#lobby-stage')?.dataset.renderer==='three-170');
     await shot('return',returned);await returned.close();await p.bringToFront();
     await btn(p,'Play Again').tap();await go(p,'Countdown');assert.deepEqual(await info(p),spawn);
     const fresh=await p.evaluate(()=>window.record.rounds.at(-1));assert.notEqual(fresh.id,first.id);assert.deepEqual({...fresh,id:first.id},first);assert.deepEqual(await storage(),legacySave);
     await shot('restart');
    }
    assert.deepEqual(c.issues,[]);c.status='passed';
   }catch(e){c.status='failed';c.error=e.stack;await shot('failure').catch(()=>{});}
   finally{await ctx.close();await write();}
  }
  assert(log.cases.every(c=>c.status==='passed'),'one or more R3 browser cases failed');log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await browser?.close();await new Promise(ok=>server.close(ok));await write();}
}
