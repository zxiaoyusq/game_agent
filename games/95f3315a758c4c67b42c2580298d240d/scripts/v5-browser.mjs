import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {serve} from './serve.mjs';

const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const state=(p,name,timeout=12000)=>p.waitForFunction(name=>document.querySelector('#app').dataset.state===name,name,{timeout});
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const view=p=>p.evaluate(()=>{
 const $=id=>document.getElementById(id),{state,match,tick,x,z}=$('app').dataset;
 return {state,match,tick:+tick,x:+x,z:+z,clock:$('clock').textContent,ink:$('ink').value,score:['teal','coral','amber'].map(id=>$(id).textContent),traction:$('tractionValue').value,dive:$('dive').hasAttribute('data-active'),held:[...document.querySelectorAll('#controls [data-held]')].map(e=>e.id)};
});
const wait=(p,predicate,arg,timeout=9000)=>p.waitForFunction(predicate,arg,{timeout});
const up=(point,n=30)=>({...point,y:point.y-n});
export async function run(chromium,{root='dist',archive=root,out='evidence/chromium.json'}={}){
 const folder=`${dirname(out)}/v5`;
 await mkdir(folder,{recursive:true});
 const log={status:'running',root,archive,issues:[],views:[],input:'Trusted CDP touch and native DOM buttons; no writes to game state/time',renderer:'Chromium WebGL2 via ANGLE/SwiftShader'};
 let browser,built,packed,current,record,phase='startup';
 const capture=async(p,name,r)=>{const path=`${folder}/${name}.png`;await p.screenshot({path,timeout:15000});(r.screens??=[]).push(path);};
 try{
  if(existsSync('evidence/build.json'))log.fingerprints=JSON.parse(await readFile('evidence/build.json','utf8')).fingerprints;
  built=await serve(0,root);packed=archive===root?built:await serve(0,archive);
  browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  async function open(width,height,site,r){
   const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'zh-CN'});
   await context.route('**/*',route=>{if(route.request().url().startsWith(site.url))return route.continue();log.issues.push(`External: ${route.request().url()}`);return route.abort();});
   const p=current=await context.newPage();r.requests=[];
   p.on('pageerror',e=>log.issues.push(e.message));p.on('console',e=>{if(e.type()==='error')log.issues.push(e.text());});
   p.on('requestfailed',e=>log.issues.push(`${e.url()}: ${e.failure()?.errorText}`));
   p.on('response',e=>{r.requests.push([new URL(e.url()).pathname,e.status()]);if(e.status()>=400)log.issues.push(`${e.status()}: ${e.url()}`);});
   const ready=performance.now();await p.goto(site.url);await state(p,'Ready');r.readyMs=Math.round(performance.now()-ready);
   assert.equal(await p.locator('#app').getAttribute('data-three'),'170');assert.equal(await p.locator('html').getAttribute('lang'),'en');
   await p.evaluate(()=>{
    const app=document.querySelector('#app');window.observeRound={rounds:[],hits:[],inputs:[]};const o=window.observeRound;
    app.addEventListener('chroma-round',e=>o.rounds.push(e.detail));
    app.addEventListener('chroma-hit',e=>{const {team,target}=e.detail;if(o.hits.length<240||target===1&&o.hits.filter(h=>h.target===1).length<320)o.hits.push({...e.detail,team,target});});
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])app.addEventListener(type,e=>{
     const target=e.target.closest('#move,#aim,#dive')?.id;if(target)o.inputs.push({type,target,tick:+app.dataset.tick,id:e.pointerId,kind:e.pointerType,trusted:e.isTrusted,x:e.clientX,y:e.clientY});
    },true);
    for(const [key,value] of Object.entries({top:18,bottom:20,left:3,right:3}))app.style.setProperty(`--test-${key}`,`${value}px`);
   });
   const cdp=await context.newCDPSession(p);
   const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   async function mid(id,n){const b=await p.locator(`#${id}`).boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.52),id:n};}
   return {p,touch,mid,close:async()=>{await context.close();current=null;}};
  }
  async function controls(s,r,{duel=false}={}){
   const {p,touch,mid}=s,move=await mid('move',0),aim=await mid('aim',1),dive=await mid('dive',2);
   const before=await view(p);r.interaction={before};
   await touch('touchStart',[move]);await touch('touchStart',[move,aim]);await touch('touchMove',[up(move),up(aim)]);
   await wait(p,z=>+document.querySelector('#app').dataset.z<z-.08&&document.querySelector('#ink').value<98&&document.querySelectorAll('.pad[data-held]').length===2,before.z);
   r.interaction.spray=await view(p);assert.deepEqual(r.interaction.spray.held,['move','aim']);
   // Park the move stick but keep the spray down to leave measurable refill headroom.
   await touch('touchMove',[move,up(aim)]);
   await wait(p,()=>document.querySelector('#ink').value<=72);
   await touch('touchEnd');
   await touch('touchStart',[move]);await touch('touchStart',[move,dive]);await touch('touchMove',[up(move),dive]);
   await wait(p,()=>document.querySelector('#dive').hasAttribute('data-active'));
   r.interaction.dive=await view(p);assert(r.interaction.dive.dive);assert.deepEqual(r.interaction.dive.held,['move','dive']);
   await wait(p,ink=>document.querySelector('#dive').hasAttribute('data-active')&&document.querySelector('#ink').value>ink+.05,r.interaction.dive.ink);
   r.interaction.refilled=await view(p);
   await touch('touchCancel');await wait(p,()=>!document.querySelector('#controls [data-held],#dive[data-active]'));
   const stop=await view(p);await p.waitForTimeout(140);const stopped=await view(p);assert.equal(stopped.z,stop.z);assert.equal(stopped.x,stop.x);r.interaction.cancel=stopped;
   r.inputs=await p.evaluate(()=>window.observeRound.inputs);assert(r.inputs.some(e=>e.target==='aim'&&e.type==='pointermove'&&e.trusted&&e.kind==='touch'));assert(r.inputs.some(e=>e.target==='dive'&&e.type==='pointerdown'&&e.trusted));
   await capture(p,duel?'duel-playing':`trio-${r.width}-playing`,r);
  }
  async function drive(s,vector,ticks){
   const {p,touch,mid}=s,a=await mid('move',0),b=await mid('aim',1),start=(await view(p)).tick;
   const drag=(point,x,z)=>({...point,x:point.x+x*32,y:point.y+z*32});
   await touch('touchStart',[a]);await touch('touchStart',[a,b]);await touch('touchMove',[drag(a,...vector),drag(b,...vector)]);
   await wait(p,n=>+document.querySelector('#app').dataset.tick>=n,start+ticks,10000);await touch('touchEnd');
  }
  async function layout(p,w,h){
   const l=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,...Object.fromEntries(['hud','field','controls','move','aim','dive','pause','amberScore'].map(id=>[id,document.getElementById(id).getBoundingClientRect().toJSON()]))}));
   assert.equal(l.scroll,w);assert(l.hud.top>=30&&l.field.top>=l.hud.bottom&&l.field.bottom<=l.controls.top&&l.controls.bottom<=h-32);
   assert(l.move.right<=l.dive.left&&l.dive.right<=l.aim.left&&l.pause.height>=44&&l.dive.height>=44&&l.field.height>=300&&l.amberScore.width>0);return l;
  }
  // Short portrait passes first; the full pass runs alone at the default clock rate.
  for(const [width,height,site,full] of [[360,640,packed,false],[540,900,built,false],[390,844,built,true]]){
   record={width,height,source:site===packed?archive:root,full};log.views.push(record);phase=`${width} entry`;
   const s=await open(width,height,site,record),{p}=s;
   if(full)await capture(p,'mode-select',record);
   await button(p,'Three-Team Battle').tap();await state(p,'Countdown');record.spawn=await view(p);
   assert.equal(record.spawn.clock,'2:54');assert.deepEqual(record.spawn.score,['9','9','9']);
   record.layout=await layout(p,width,height);if(full)await capture(p,'trio-spawn',record);
   await state(p,'Playing');const started=performance.now();phase=`${width} touch`;await controls(s,record);
   phase=`${width} initial AI`;
   await wait(p,()=>window.observeRound.rounds.some(r=>r.stats.slice(1).every(m=>m.distance>.1&&m.pulses>0)&&r.scores.slice(1).every(v=>v>9)),null,20000);
   record.aiSample=await p.evaluate(()=>window.observeRound.rounds.find(r=>r.stats.slice(1).every(m=>m.distance>.1&&m.pulses>0)&&r.scores.slice(1).every(v=>v>9)));
   if(full){
    phase='390 pause/resume';await button(p,'Pause').tap();await state(p,'Paused');const frozen=await view(p);await p.waitForTimeout(230);assert.deepEqual(await view(p),frozen);await button(p,'Resume').tap();await state(p,'Playing');record.pausedAt=frozen.tick;
    phase='390 cross-team exchanges';
    await drive(s,[0,-1],94);await drive(s,[1,0],31);await drive(s,[0,-1],47);
    await wait(p,()=>window.observeRound.rounds.some(s=>[1,2,3].every(t=>s.transfers.some((row,from)=>from>0&&from!==t&&row[t]>0))),null,35000);
    record.contest=await p.evaluate(()=>window.observeRound.rounds.find(s=>[1,2,3].every(t=>s.transfers.some((row,from)=>from>0&&from!==t&&row[t]>0))));
    await capture(p,'trio-contest',record);
    phase='390 live clock';
    for(const [tick,dir] of [[1350,[-1,0]],[2700,[0,1]],[4050,[1,0]]]){
     await wait(p,n=>+document.querySelector('#app').dataset.tick>=n,tick,70000);await drive(s,dir,38);
    }
    await state(p,'Results',70000);record.wallRoundMs=Math.round(performance.now()-started);assert(record.wallRoundMs>=172000);
    phase='390 result';record.end=await view(p);record.label=await p.locator('#title').textContent();record.summary=await p.locator('#summary').innerText();
    record.events=await p.evaluate(()=>window.observeRound);const end=record.events.rounds.at(-1);
    assert.equal(end.tick,5220);assert.equal(record.end.tick,5220);assert.equal(record.end.clock,'0:00');
    const [neutral,...scores]=end.scores;assert.equal(neutral+scores.reduce((a,b)=>a+b),540);
    assert.deepEqual(record.end.score.map(Number),scores);assert.deepEqual([...record.summary.matchAll(/(\d+) tiles/g)].map(m=>+m[1]),[...scores,neutral]);
    const leaders=scores.flatMap((score,i)=>score===Math.max(...scores)?[i+1]:[]);
    assert.deepEqual(end.result.leaders,leaders);assert.equal(record.label,leaders.length>1?'Draw':['You Win','Coral Wins','Amber Wins'][leaders[0]-1]);
    assert(end.stats[0].distance>5&&end.stats[0].pulses>=3&&end.stats[0].painted>0&&end.stats[0].dives>0);
    assert(end.stats.slice(1).every(m=>m.distance>10&&m.pulses>10&&m.painted>0));
    assert(record.events.hits.some(h=>h.team!==h.target&&h.traction<100));
    assert.equal(await p.evaluate(()=>document.activeElement.id),'action');await capture(p,'trio-results',record);
    phase='390 reset';await button(p,'Play Again').tap();await state(p,'Countdown');record.restart=await view(p);
    const restarted=await p.evaluate(()=>window.observeRound.rounds.at(-1)),initial=record.events.rounds[0];
    assert(restarted.id>initial.id);assert.deepEqual(restarted,{...initial,id:restarted.id});assert.deepEqual(record.restart,record.spawn);
    await capture(p,'trio-restart',record);await state(p,'Playing');await wait(p,()=>+document.querySelector('#app').dataset.tick>=2);
    const resumed=await view(p);assert.equal(resumed.x,record.spawn.x);assert.equal(resumed.z,record.spawn.z);assert.equal(resumed.ink,100);
   }
   await s.close();
  }
  phase='V4 duel entry';record=log.duel={width:390,height:844,source:root};
  const s=await open(390,844,built,record);const {p}=s;
  await button(p,'Play').tap();await state(p,'Training');assert.match(await p.locator('#lessonText').innerText(),/Move the left stick/);
  await button(p,'Skip Tutorial').tap();await state(p,'Countdown');record.spawn=await view(p);
  assert.equal(record.spawn.clock,'1:00');assert.deepEqual(record.spawn.score,['9','9','']);assert(await p.locator('#amberScore').isHidden());
  await state(p,'Playing');const duelStart=performance.now();phase='V4 input';await controls(s,record,{duel:true});
  await wait(p,()=>+document.querySelector('#teal').textContent>9&&+document.querySelector('#coral').textContent>9);
  record.bothScored=await view(p);await button(p,'Pause').tap();await state(p,'Paused');const frozen=await view(p);await p.waitForTimeout(220);assert.deepEqual(await view(p),frozen);await button(p,'Resume').tap();await state(p,'Playing');record.pausedAt=frozen.tick;
  if(process.env.FULL_DUEL==='1'){
   phase='V4 live clock';await state(p,'Results',110000);record.wallRoundMs=Math.round(performance.now()-duelStart);record.end=await view(p);assert.equal(record.end.tick,1800);
   record.summary=await p.locator('#summary').innerText();assert.equal([...record.summary.matchAll(/(\d+) tiles/g)].reduce((a,m)=>a+Number(m[1]),0),536);
   await capture(p,'duel-results',record);await button(p,'Play Again').tap();await state(p,'Countdown');assert.deepEqual(await view(p),record.spawn);
  }
  await p.reload();await state(p,'Ready');assert.equal((await view(p)).tick,0);assert.equal(await p.evaluate(()=>localStorage.length),0);record.refreshReady=true;await s.close();
  assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){
  log.status='failed';log.phase=phase;log.error=e.stack;
  if(current&&record){try{record.diagnostic=await view(current);record.diagnosticEvents=await current.evaluate(()=>window.observeRound);await capture(current,`failed-${Date.now()}`,record);}catch{}}
  throw e;
 }finally{
  const data=JSON.stringify(log,null,2)+'\n';await writeFile(out,data);
  if(log.status==='failed'){
   const prior=await readdir(folder);const n=prior.filter(f=>f.endsWith('.json')).length+1;await writeFile(`${folder}/failure-${n}.json`,data);
  }
  console.log(JSON.stringify({status:log.status,phase:log.phase,error:log.error,issues:log.issues,views:log.views.map(r=>({width:r.width,source:r.source,wallRoundMs:r.wallRoundMs,end:r.end,label:r.label})),duel:log.duel&&{scored:log.duel.bothScored,end:log.duel.end}}));
  await browser?.close();await Promise.all([...new Set([built,packed])].filter(Boolean).map(site=>new Promise(ok=>site.server.close(ok))));
 }
}
