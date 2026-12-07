import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {serve} from '../scripts/serve.mjs';
import {surface,walkable,seaCounts,seaRound} from '../src/sea-rules.js';
import {HZ} from '../src/rules.js';
import {installMeasure} from './sea-measure.mjs';
const exe=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const phase=(p,s,timeout=10000)=>p.waitForFunction(s=>document.querySelector('#sea')?.dataset.phase===s,s,{timeout});
const state=p=>p.evaluate(()=>window.readSea());
const drag=(p,dx,dy)=>({...p,x:Math.round(p.x+dx*33),y:Math.round(p.y+dy*33)});
const safe=(s,w)=>{const {bbox:b,safe:[top,bottom],foot,lane}=s.screen;
 assert(b&&b.x>=8&&b.x+b.w<=w-8&&b.y>=top+8&&b.y+b.h<=bottom-8,`${s.name} rig outside safe region: ${JSON.stringify(s.screen)}`);
 assert(foot[1]>top&&foot[1]<bottom&&lane.length>=2.5,`${s.name} needs visible feet and a walkable lane`);
};
async function setup(browser,root,width,height,rec){
 const {url,server}=await serve(0,root);
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 try{
  await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(rec.remote.push(r.request().url()),r.abort()));
  await installMeasure(ctx);
  await ctx.addInitScript(()=>{
   window.seaLog={inputs:[],combat:[]};
   for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{const id=e.target.id;if(['move','aim','dive'].includes(id))window.seaLog.inputs.push({id,type,trusted:e.isTrusted,kind:e.pointerType});},true);
   document.addEventListener('DOMContentLoaded',()=>document.querySelector('#sea')?.addEventListener('sea-combat',e=>window.seaLog.combat.push(e.detail)));
   window.readSea=()=>{const a=document.querySelector('#sea'),$=id=>document.getElementById(id);let data;
    a.addEventListener('sea-data',e=>{data=e.detail;},{once:true});a.dispatchEvent(new Event('sea-sample'));
    return {...a.dataset,...data,ink:$('ink').value,hp:$('health').value,clock:$('time').textContent,held:[...document.querySelectorAll('[data-held]')].map(e=>e.id),moveOffset:['--dx','--dy'].map(k=>$('move').style.getPropertyValue(k))};
   };
  });
  const p=await ctx.newPage();p.on('pageerror',e=>rec.failures.push(String(e)));p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|SwiftShader|GL Driver Message/.test(m.text()))rec.failures.push(m.text());});
  p.on('response',r=>{if(r.status()>=400)rec.failures.push(`${r.status()} ${r.url()}`);});
  const session=await ctx.newCDPSession(p),touch=(type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const at=async(id,i)=>{const b=await p.locator('#'+id).boundingBox();return {id:i,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.41)};};
  await p.goto(existsSync(`${root}/modes.html`)?`${url}modes.html`:url);await p.waitForFunction(()=>document.querySelector('#app').dataset.state==='Ready');
  await p.getByRole('link',{name:/Breakwater Run/}).tap();await phase(p,'countdown');
  if(width===360)await p.locator('#sea').evaluate(el=>{for(const [k,v] of Object.entries({top:18,bottom:20,left:4,right:5}))el.style.setProperty('--test-'+k,v+'px');});
  return {p,touch,at,close:async()=>{await ctx.close();server.close();}};
 }catch(e){await ctx.close();server.close();throw e;}
}
function collector(p,rec,label,out){
 return async (name,kind='any',arg={},timeout=12000)=>{
  const handle=await p.waitForFunction(({name,kind,arg})=>{
   const s=window.readSea(),u=s.units[0],m=s.motion;
   const travel=m?Math.hypot(m.to[0]-m.from[0],m.to[1]-m.from[1]):0;
   const spray=s.events?.find(e=>e.type==='spray'&&e.source===0);
   const hit=s.events?.find(e=>e.type==='hit'&&e.source===0);
   const west=kind==='west-move'||kind==='west-edge';
   if(west){const out=window.seaLog.combat.find(e=>e.type==='out'&&e.target===0&&e.tick>arg.since);if(out)return {out};}
   const ok=kind==='any'||kind==='idle'&&s.phase==='playing'&&!u.moving&&s.tick<15
    ||(kind==='move'||kind==='west-move')&&!u.out&&s.held.includes('move')&&m?.requested&&u.moving&&travel>.001&&((u.x-arg.x)*arg.dx>.45)
    ||kind==='west-edge'&&!u.out&&s.held.includes('move')&&m?.requested&&!u.moving&&travel===0&&u.x<1
    ||kind==='spray'&&s.held.includes('aim')&&u.firing&&spray&&s.scores[1]>arg.blue&&s.ink<arg.ink
    ||kind==='combat'&&hit&&spray&&u.firing&&!u.out&&Math.hypot(s.units[hit.target].x-u.x,s.units[hit.target].z-u.z)<4.4
    ||kind==='dual'&&s.held.length===2&&u.firing&&u.moving&&travel>.001&&u.z<arg.z-.30&&s.ink<96;
   if(!ok)return false;
   return {...s,name,screen:window.measureSea(u,true)};
  },{name,kind,arg},{timeout});
  const sample=await handle.jsonValue();await handle.dispose();
  if(sample.out)return sample;
  const {png,...screen}=sample.screen;sample.screen=screen;
  const exact=`${out}/${label}-${name}-arena.png`;
  await writeFile(exact,Buffer.from(png.split(',')[1],'base64'));rec.samples.push(sample);
  // The UI photo may advance; only the arena PNG is tied to the measured tick.
  const path=`${out}/${label}-${name}.png`;await p.screenshot({path,timeout:12000});rec.screens[name]={path,exact};
  return sample;
 };
}
function shot(s,hitRequired=false){
 const e=s.events.find(e=>e.type==='spray'&&e.source===0),hit=s.events.find(e=>e.type==='hit'&&e.source===0);
 assert.equal(e.tick,+s.tick);assert.equal(s.units[0].shot,e.tick);assert(Math.hypot(...s.units[0].outlet.map((v,i)=>v-e.from[i]))<.003);
 if(hitRequired){assert.equal(hit.tick,e.tick);assert.equal(hit.x,e.end[0]);assert.equal(hit.z,e.end[2]);assert.notEqual(s.units[hit.target].team,e.team);}
}
const clean=r=>{assert.deepEqual(r.remote,[]);assert.deepEqual(r.failures,[]);};
const record=(width,height)=>({viewport:[width,height],screens:{},failures:[],remote:[],samples:[]});
export async function runSea(chromium,{root='evidence/extracted-play',full=true,baseline='evidence/breakwater-before',out='evidence/breakwater'}={}){
 await mkdir(out,{recursive:true});const log={root,method:'Real-time Chromium from mode select; trusted CDP touch, no changed rules or clock; external requests blocked.',cases:[]};
 let browser;
 try{
  browser=await chromium.launch({executablePath:exe,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  let old;
  if(existsSync(`${baseline}/sea-view.js`)){
   const rec=log.baseline=record(390,844);rec.root=baseline;rec.sha256={};
   for(const file of ['sea.html','sea.css','sea-model.js','sea-view.js','sea.js'])rec.sha256[file]=createHash('sha256').update(await readFile(`${baseline}/${file}`)).digest('hex');
   const b=await setup(browser,baseline,390,844,rec);
   try{old=await collector(b.p,rec,'before-390',out)('idle','idle');clean(rec);}finally{await b.close();}
  }
  for(const [width,height] of [[390,844],[360,640]]){
   const rec=record(width,height);log.cases.push(rec);const s=await setup(browser,root,width,height,rec);
   try{
    const {p,touch,at}=s,snap=collector(p,rec,width,out),idle=await snap('idle','idle');safe(idle,width);
    rec.timing=await p.evaluate(async()=>{
     const frames=[],draw=[],calls=new Set();let last=await new Promise(requestAnimationFrame);
     for(let i=0;i<24;i++){const now=await new Promise(requestAnimationFrame),r=window.readSea();frames.push(now-last);draw.push(r.drawMs);calls.add(r.calls);last=now;}
     const q=(xs,f)=>xs.slice().sort((a,b)=>a-b)[Math.floor((xs.length-1)*f)];return {frames,medianMs:q(frames,.5),p95Ms:q(frames,.95),medianDrawMs:q(draw,.5),calls:[...calls]};
    });
    const m=await at('move',1),a=await at('aim',2);
    if(width===390){
     if(old){const o=old.screen,n=idle.screen;rec.comparison={old:o.bbox,new:n.bbox,height:n.bbox.h/o.bbox.h,width:n.bbox.w/o.bbox.w,pixelArea:n.bbox.pixels/o.bbox.pixels,oldWalk:o.walkOpen,newWalk:n.walkOpen};
      assert(rec.comparison.height>=1.48&&n.walkOpen>o.walkOpen);}
     const walk=async(dx)=>{
      await p.waitForFunction(()=>!window.readSea().units[0].out);
      const start=await state(p);await touch('touchStart',[m]);await touch('touchMove',[drag(m,dx,0)]);return {dx,x:+start.x};
     };
     // Let enemy crews approach in live play so this run exercises retreat,
     // rather than occasionally reaching the rail before the first player-out.
     await p.waitForFunction(()=>+window.readSea().tick>=40,null,{timeout:4000});
     // Keep the original 12 s edge budget; only a real player-out permits retry.
     // A held touch survives retreat but its old displacement does not.
     const deadline=performance.now()+12000,remaining=()=>{
      const ms=Math.ceil(deadline-performance.now());assert(ms>0,'West edge exhausted its 12 s budget');return ms;
     };
     const attempts=rec.westAttempts=[];
     let left,edge;
     try{
      await p.waitForFunction(()=>!window.readSea().units[0].out,null,{timeout:remaining()});
      for(let i=1;i<=4;i++){
       const start=await state(p),arg={dx:-1,x:+start.x,since:+start.tick};
       const attempt={number:i,start:{tick:+start.tick,x:+start.x,z:+start.z},outcome:'pending'};attempts.push(attempt);
       try{
        await touch('touchStart',[m]);await touch('touchMove',[drag(m,-1,0)]);
        const moved=await snap(left?`left-retry-${i}`:'left','west-move',arg,remaining());
        if(!moved.out){
         safe(moved,width);left??=moved;
         attempt.movement={tick:+moved.tick,x:moved.units[0].x,z:moved.units[0].z};
        }
        const next=moved.out?moved:await snap('edge','west-edge',arg,remaining());
        if(!next.out){
         const {x,z,hit}=next.units[0],step=3.65*(hit&&+next.tick-hit<10?.81:1)/HZ;
         assert.equal(z,start.units[0].z);assert(walkable(x,z)&&!walkable(x-step,z),'Expected the actual west collision');
         safe(next,width);edge=next;
         attempt.edge={tick:+edge.tick,x,z,blockedX:x-step};attempt.outcome='edge';break;
        }
        attempt.out=next.out;
        const h=await p.waitForFunction(out=>{
         const s=window.readSea(),u=s.units[0],returned=window.seaLog.combat.find(e=>e.target===0&&e.type==='return'&&e.tick>out);
         return returned&&!u.out&&+s.tick>returned.tick&&{returned,tick:+s.tick,x:u.x,z:u.z,hp:u.hp,shield:u.shield,held:s.held,offset:s.moveOffset,motion:s.motion,moving:u.moving,firing:u.firing,dive:u.dive};
        },next.out.tick,{timeout:remaining()});
        const revived=attempt.revived=await h.jsonValue();await h.dispose();
        assert.equal(revived.returned.tick,next.out.tick+64);assert.equal(revived.hp,100);assert(revived.shield>revived.tick);
        assert.deepEqual(revived.held,['move']);assert.deepEqual(revived.offset,['0px','0px']);
        assert(!revived.motion.requested&&!revived.moving&&!revived.firing&&!revived.dive);assert.deepEqual(revived.motion.from,revived.motion.to);
        attempt.outcome='revived';
       }catch(error){attempt.outcome='failed';attempt.error=error.message;throw error;}
       finally{console.log('Breakwater west attempt '+JSON.stringify(attempt));await touch('touchEnd');}
      }
      assert(left&&edge,'West edge not reached after four attempts');
      assert(attempts.some(a=>a.outcome==='revived'),'West edge reached without exercising live retreat/reentry');
     }finally{rec.leftTouch=await p.evaluate(()=>window.seaLog.inputs);}
     const west=rec.leftTouch.filter(e=>e.id==='move'&&e.trusted&&e.kind==='touch');
     let prev=0;
     for(const attempt of attempts){
      const down=west.findIndex((e,i)=>i>=prev&&e.type==='pointerdown');
      const move=west.findIndex((e,i)=>i>down&&e.type==='pointermove');
      const up=west.findIndex((e,i)=>i>down&&e.type==='pointerup');
      assert(down>=prev&&move>down&&up>move,`Attempt ${attempt.number} lacks a fresh trusted touch drag`);prev=up+1;
     }
     assert.equal(left.motion.tick,+left.tick);assert.notEqual(left.units[0].gait,left.motion.gaitFrom);assert.notDeepEqual(left.units[0].pose.stride,idle.units[0].pose.stride);
     assert.deepEqual(edge.motion.from,edge.motion.to);assert.deepEqual(edge.units[0].pose.stride,idle.units[0].pose.stride);assert(edge.camera.target[0]<idle.camera.target[0]-1);
     // Start the second direction in a fresh normal match: bots can tag out
     // the player while the test takes two screenshots at the western edge.
     await p.reload();await phase(p,'playing');
     const right=await snap('right','move',await walk(1));await touch('touchEnd');safe(right,width);
     const before=await state(p);await touch('touchStart',[a]);await touch('touchMove',[drag(a,-.08,-1)]);
     const fired=await snap('spray','spray',{blue:before.scores[1],ink:before.ink});shot(fired);safe(fired,width);
     assert.notDeepEqual(fired.units[0].pose.arms,idle.units[0].pose.arms);await touch('touchEnd');
     // Advance along the western lane with the same two-thumb input as a player.
     await touch('touchStart',[m]);await touch('touchStart',[m,a]);
     let steering=true;
     const drive=(async()=>{while(steering){const cur=await state(p),u=cur.units[0];
      if(u.out){await p.waitForTimeout(90);continue;}
      if(!cur.held.includes('aim')){await touch('touchEnd');await touch('touchStart',[m]);await touch('touchStart',[m,a]);}
      const open=v=>Array.from({length:14},(_,i)=>(i+1)/15).every(t=>surface(u.x+(v.x-u.x)*t,u.z+(v.z-u.z)*t));
      const enemies=cur.units.filter(v=>v.team!==u.team&&!v.out).map(v=>({...v,d:Math.hypot(v.x-u.x,v.z-u.z)})).sort((a,b)=>a.d-b.d);
      const v=enemies.find(v=>v.d<4.25&&v.d>1&&cur.tick>=v.shield&&open(v));let aim=a;
      if(v){const ang=Math.atan2(v.x-u.x,v.z-u.z)-Math.asin(Math.min(.95,.36/v.d));aim=drag(a,Math.sin(ang),Math.cos(ang));}
      const waypoint=u.z>8.5?[4,8.35]:u.z>6.7?[4.9,6.55]:[6,5];
      const dx=waypoint[0]-u.x,dz=waypoint[1]-u.z,d=Math.hypot(dx,dz);
      await touch('touchMove',[v||d<.1?m:drag(m,dx/d,dz/d),aim]);await p.waitForTimeout(90);
     }})();
     let combat;
     try{combat=await snap('combat','combat',{},18000);}finally{steering=false;await drive;await touch('touchEnd');}
     shot(combat,true);safe(combat,width);
     const hit=combat.events.find(e=>e.type==='hit'&&e.source===0),[ex,ey]=combat.screen.projected[hit.target];assert(ex>8&&ex<width-8&&ey>combat.screen.safe[0]&&ey<combat.screen.safe[1]);
     assert((await p.evaluate(t=>window.seaLog.combat.some(e=>e.type==='spray'&&e.team===2&&Math.abs(e.tick-t)<45),+combat.tick)));
     await p.getByRole('button',{name:'Pause',exact:true}).tap();await phase(p,'paused');const freeze=await snap('paused');
     await p.waitForTimeout(350);const still=await state(p);assert.equal(still.tick,freeze.tick);assert.deepEqual(still.camera,freeze.camera);
     await p.getByRole('button',{name:'Resume'}).tap();await phase(p,'playing');await p.waitForFunction(t=>+document.querySelector('#sea').dataset.tick>t,+freeze.tick);await snap('resumed');
     if(full){
      const start=performance.now(),initial=await state(p);
      const results=async(timeout,prior)=>{
       try{await phase(p,'results',timeout);return true;}catch(error){
        if(error.name!=='TimeoutError')throw error;
        const current=await state(p),proof=await snap(`results-wait-${(rec.waits?.length??0)+1}`);
        await p.waitForTimeout(1500);const next=await state(p);
        (rec.waits??=[]).push({elapsedMs:Math.round(performance.now()-start),priorTick:+prior.tick,tick:+current.tick,phase:current.phase,clock:current.clock,observedTick:+next.tick,observedPhase:next.phase,render:{frame:proof.frame,drawMs:proof.drawMs},scene:rec.screens[proof.name],diagnosis:+next.tick>+current.tick?'Tick advanced during follow-up: slow wall-clock progression, not stopped.':'No tick advance during follow-up; inspect phase and scene.'});
        if(next.phase==='results')return true;
        if(next.phase!=='playing'||+next.tick<=+current.tick)throw error;
        return false;
       }
      };
      if(!await results(95000,initial))assert(await results(95000,await state(p)),'The same match did not reach natural results after the slow-frame retry');
      const end=await snap('results');rec.resultsWaitMs=Math.round(performance.now()-start);assert.equal(end.clock,'0:00');assert.equal(end.tick,'1800');
      const tally=await p.locator('#tally').innerText();assert.deepEqual([...tally.matchAll(/(\d+) tiles/g)].map(m=>+m[1]),end.scores);
      rec.final={tick:+end.tick,clock:end.clock,scores:end.scores,tally};
      await p.getByRole('button',{name:'Run It Back'}).tap();const now=await snap('restart');assert.equal(now.tick,'0');assert.equal(now.round,'2');assert.deepEqual(now.scores,seaCounts(seaRound().cells));await phase(p,'playing');await p.waitForFunction(()=>+document.querySelector('#sea').dataset.tick>0);
     }
    }else{
     // Keep timing and the live two-finger checkpoint in separate rounds so
     // software-rendered sampling does not give the other crews a head start.
     await p.reload();await phase(p,'countdown');
     await p.locator('#sea').evaluate(el=>{for(const [k,v] of Object.entries({top:18,bottom:20,left:4,right:5}))el.style.setProperty('--test-'+k,v+'px');});
     await phase(p,'playing');
     rec.layout=await p.evaluate(()=>Object.fromEntries(['.hud','.console','#move','#aim','#dive','#freeze','canvas'].map(k=>[k,document.querySelector(k).getBoundingClientRect().toJSON()])));
     const l=rec.layout;assert(l['.hud'].top>=18&&l['.console'].bottom<=height-20&&l['#move'].left>=4&&l['#aim'].right<=width-5&&l['#freeze'].height>=44&&l['#dive'].height>=44);
     await touch('touchStart',[m]);await touch('touchStart',[m,a]);await touch('touchMove',[drag(m,0,-1),drag(a,.2,-1)]);
     const dual=await snap('two-finger','dual',{z:+idle.z});safe(dual,width);assert.notEqual(dual.units[0].pose.hipYaw,dual.units[0].pose.shoulderYaw);
     await touch('touchCancel');await p.waitForFunction(()=>{const s=window.readSea();return !s.held.length&&!s.units[0].firing&&!s.units[0].moving&&!s.motion?.requested;});
     const released=await snap('released');assert.deepEqual(released.held,[]);await p.waitForTimeout(220);const after=await state(p);assert.equal(after.x,released.x);assert.equal(after.z,released.z);
    }
    clean(rec);
   }finally{
    rec.touch=await s.p.evaluate(()=>window.seaLog.inputs);rec.combat=await s.p.evaluate(()=>window.seaLog.combat);await s.close();
   }
   assert(rec.touch.some(e=>e.id==='aim'&&e.trusted&&e.kind==='touch'));
   if(width===360)for(const id of ['move','aim'])assert(rec.touch.some(e=>e.id===id&&e.type==='pointercancel'&&e.trusted));
  }
  log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await browser?.close();await writeFile(`${out}/report.json`,JSON.stringify(log,null,2)+'\n');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {chromium}=await import('../.game-agent/browser/node_modules/playwright/index.mjs').catch(()=>import('playwright'));
 await runSea(chromium,{root:process.argv.includes('--dist')?'dist':undefined,full:!process.argv.includes('--short')});
}
