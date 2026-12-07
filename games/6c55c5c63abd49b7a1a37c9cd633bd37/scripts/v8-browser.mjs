import assert from 'node:assert/strict';
import {runV7,go,until,btn,info,drag,direction,layout,controls,walk,stepToward} from './v7-browser.mjs';
import {ROUTES,WATER,TRIO_WALLS} from '../src/trio-map.js';
import {blocked} from '../src/rules.js';
import {TRIO_TOTAL} from '../src/trio.js';

// Read the actual rendered rig, canvas and HUD. This hook exists only in the
// camera measurement contexts, and does not write game or camera state.
const probe=`    if(trio&&!human.outUntil&&window.measureCamera){
      const v=new T.Vector3(),canvasBox=canvas.getBoundingClientRect(),lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
      const shell=rigs[trio][0].shell;shell.updateWorldMatrix(true,true);
      shell.traverse(m=>{if(!m.isMesh)return;const a=m.geometry.attributes.position;
        for(let i=0;i<a.count;i++){
          v.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld).project(camera);
          const x=canvasBox.left+(1+v.x)*canvasBox.width/2,y=canvasBox.top+(1-v.y)*canvasBox.height/2;
          lo[0]=Math.min(lo[0],x);lo[1]=Math.min(lo[1],y);hi[0]=Math.max(hi[0],x);hi[1]=Math.max(hi[1],y);
        }
      });
      const gap=id=>{const r=document.getElementById(id).getBoundingClientRect();
        return Math.max(r.left-hi[0],lo[0]-r.right,r.top-hi[1],lo[1]-r.bottom);};
      const controls=Object.fromEntries(['move','aim','dive','ink'].map(id=>[id,gap(id)]));
      const nearRail=v.set(camera.position.x,0,14).project(camera).y;
      const [dx,dz]=window.measureCamera.forward,wet=window.measureCamera.water;
      let visible=0;for(let d=.25;d<=7;d+=.25){
        const x=human.x+dx*d,z=human.z+dz*d;v.set(x,0,z).project(camera);
        if(x<.2||x>9.8||z<.2||z>13.8||wet.some(([a,b,c,d])=>x>=a&&x<c&&z>=b&&z<d)||
          blocked(human.x,human.z,x-human.x,z-human.z,walls)||Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))>1)break;
        visible=d;
      }
      window.measureCamera.frames.push({tick:s.tick,player:[human.x,human.z],box:[...lo,...hi],center:[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2],
        edgeGap:Math.min(lo[0],lo[1],innerWidth-hi[0],innerHeight-hi[1]),controlGap:Math.min(...Object.values(controls)),controls,
        belowSouthRailFraction:Math.max(0,Math.min(1,(1+nearRail)/2)),area:(hi[0]-lo[0])*(hi[1]-lo[1])/(innerWidth*innerHeight),visible,
        camera:camera.position.toArray()});
    }
`;
const ticks=(p,t,n)=>until(p,t=>+document.querySelector('#app').dataset.tick>=t,t+n,6000);
const data=(p,key)=>p.evaluate(key=>window.record[key],key);
async function edge(s,r){
  const {p,touch,w,h}=s; r.layout=await layout(p,w,h,false);
  const exit=direction(-1.5,-.5); // First west-approach leg, not straight into the splitter.
  const heading=d=>p.evaluate(d=>{window.measureCamera.forward=d;},d);
  await p.evaluate(({water,exit})=>{window.measureCamera={water,forward:exit,frames:[]};},{water:WATER,exit});
  const sample=async name=>{
    await s.shot(name);r.samples[name]=await p.evaluate(()=>window.measureCamera.frames.at(-1));
  };
  r.samples={};await sample('spawn');await go(p,'Playing');
  await heading([0,-1]);
  const m=await s.at('move',1);await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,1)]);
  await until(p,()=>+document.querySelector('#app').dataset.z>=13.65);
  await ticks(p,(await info(p)).tick,9);await sample('south-held');await touch('touchEnd');
  const parked=await info(p);await ticks(p,parked.tick,9);await sample('south-released');
  const stationary=await info(p);assert.deepEqual([stationary.x,stationary.z],[parked.x,parked.z]);
  const a=await s.at('aim',2);await touch('touchStart',[m]);await touch('touchStart',[m,a]);
  await touch('touchMove',[drag(m,0,-1),drag(a,-1,0)]);
  await until(p,()=>+document.querySelector('#app').dataset.z<12.23);
  await touch('touchMove',[m,drag(a,-1,0)]);await heading([-1,0]);
  await ticks(p,(await info(p)).tick,5);await sample('turn-and-spray');await touch('touchEnd');
  r.sideRoute=[];await walk(s,[[3.26,12.22]],r.sideRoute,{recover:true});
  await heading([0,-1]);await ticks(p,(await info(p)).tick,6);await sample('west-side');
  const frames=await p.evaluate(()=>window.measureCamera.frames);
  r.aggregate={frames:frames.length,offscreen:frames.filter(f=>f.edgeGap<0).length,minEdgeGap:Math.min(...frames.map(f=>f.edgeGap)),
    minControlGap:Math.min(...frames.map(f=>f.controlGap)),maxArea:Math.max(...frames.map(f=>f.area)),
    maxBelowRail:Math.max(...frames.map(f=>f.belowSouthRailFraction)),maxCenterY:Math.max(...frames.map(f=>f.center[1])),
    maxFrameDolly:Math.max(...frames.slice(1).map((f,i)=>Math.hypot(...f.camera.map((n,j)=>n-frames[i].camera[j]))))};
  r.worst={controls:frames.reduce((a,b)=>a.controlGap<b.controlGap?a:b),edge:frames.reduce((a,b)=>a.edgeGap<b.edgeGap?a:b)};
  assert(frames.length>30);assert.equal(r.aggregate.offscreen,0);assert(r.aggregate.minEdgeGap>=12);
  assert(r.aggregate.minControlGap>=6);assert(r.aggregate.maxArea<=.035);assert(r.aggregate.maxBelowRail<=.065);
  for(const [name,f] of Object.entries(r.samples))assert(f.visible>=1.75,`${name} only ${f.visible} walkable units`);
}

async function opening(s,r,{naturalRetreat=false}={}){
  await go(s.p,'Playing');r.control=await controls(s,{extra:true});r.route=[];
  await walk(s,ROUTES.west.slice(0,3),r.route,{recover:true});
  r.playerCombat=(await data(s.p,'combat')).filter(e=>e.target===0);
  r.playerHits=(await data(s.p,'hits')).filter(e=>e.slot===0);
  await s.shot('west-cover-turn');
  if(!naturalRetreat){assert(!r.route.some(l=>l.interruptions?.length));assert(!r.playerCombat.some(e=>e.type==='out'));}
  else for(const leg of r.route)for(const interruption of leg.interruptions??[])assert.equal(interruption.events[1].integrity,100);
}

async function combat(s,r){
  const {p,touch}=s,m=await s.at('move',1),a=await s.at('aim',2);
  const signals=()=>p.evaluate(()=>({round:window.record.rounds.at(-1),outgoing:window.record.hits.find(e=>e.source===0),incoming:window.record.hits.find(e=>e.slot===0),out:window.record.combat.find(e=>e.target===0&&e.type==='out'),back:window.record.combat.find(e=>e.target===0&&e.type==='return')}));
  await touch('touchStart',[m]);await touch('touchStart',[m,a]);
  const start=(await info(p)).tick;
  try{while(true){
    const v=await info(p),e=await signals();Object.assign(r,{outgoing:e.outgoing,incoming:e.incoming,out:e.out,back:e.back,last:v});
    assert(v.tick<start+1400,'combat/reentry timed out');
    // The brief retreat window has priority over screenshots of earlier hits.
    // Hit events were installed before menu entry and are retained independently.
    if(e.out&&v.out&&!r.outImage){r.retreat=v;assert(v.held.includes('move'));r.outImage=await s.shot('player-out');}
    if(e.back&&!r.moved){
      r.returned=await info(p);assert(r.returned.held.includes('move'));assert.equal(r.returned.out,0);
      assert.equal(e.back.tick-e.out.tick,66);assert.equal(e.back.integrity,100);
      r.backImage=await s.shot('player-return');const {x,z}=r.returned;
      await touch('touchMove',[drag(m,0,-1),a]);
      await until(p,z=>+document.querySelector('#app').dataset.z<z-.26,z);
      r.moved=await info(p);assert(Math.hypot(r.moved.x-x,r.moved.z-z)>.26);r.moveImage=await s.shot('same-finger-moved');
      // Screenshots advance the live round. Resample before sending more input.
      continue;
    }
    if(e.outgoing&&r.moved)break;
    if(!v.out&&e.round){
      // Getting knocked out releases aim, but deliberately keeps movement.
      // Only recapture after the unbroken movement finger has proved reentry.
      // A second knockout can occur during recapture; retry on the next return.
      if(r.moved&&!e.outgoing&&!v.held.includes('aim')){
        const attempt={tick:v.tick,heldBefore:v.held};(r.recaptures??=[]).push(attempt);
        await touch('touchEnd');await touch('touchStart',[m]);await touch('touchStart',[m,a]);
        attempt.after=await info(p);
        await ticks(p,v.tick,1);
        continue;
      }
      const enemy=e.round.cars.map(c=>({...c,d:Math.hypot(c.x-v.x,c.z-v.z),visible:!blocked(v.x,v.z,c.x-v.x,c.z-v.z,TRIO_WALLS)}))
        .filter(c=>c.team!==1&&!c.outUntil&&!c.shieldUntil).sort((a,b)=>(a.d+(a.visible?0:2))-(b.d+(b.visible?0:2)))[0];
      if(enemy){
        const [x,z]=stepToward(v,enemy),chase=!enemy.visible||enemy.d>(e.outgoing?1.15:2.35);
        const fire=!e.outgoing&&enemy.visible&&enemy.d<3;
        await touch('touchMove',[chase?drag(m,...direction(x-v.x,z-v.z)):m,fire?drag(a,...direction(enemy.x-v.x,enemy.z-v.z)):a]);
      }
    }
    await ticks(p,v.tick,3);
  }}finally{await touch('touchEnd');}
  assert(r.outgoing?.integrity<100&&r.incoming&&r.out&&r.back&&r.outImage);
}

async function pause(s,r){
  const {p}=s;await btn(p,'Pause').tap();await go(p,'Paused');r.pause=await info(p);
  await p.waitForTimeout(220);assert.deepEqual(await info(p),r.pause);await s.shot('paused');
  await btn(p,'Resume').tap();await go(p,'Playing');await ticks(p,r.pause.tick,1);
}
async function normal(s,r){
  const {p}=s;await s.shot('landing');const spawn=await info(p);assert.equal(spawn.clock,'2:54');
  await go(p,'Playing');const start=performance.now();r.checkpointFailures=[];
  for(const [name,fn] of [['opening',()=>opening(s,r,{naturalRetreat:true})],['combat',()=>combat(s,r.combat={})],['pause',()=>pause(s,r)]]){
    try{await fn();}catch(e){r.checkpointFailures.push({name,error:e.stack,state:await info(p)});await s.touch('touchCancel');await s.shot(`${name}-failed`);}
  }
  if((await info(p)).state==='Paused'){await btn(p,'Resume').tap();await go(p,'Playing');}
  await go(p,'Results',245000);r.wallRoundMs=Math.round(performance.now()-start);r.end=await info(p);r.summary=await p.locator('#summary').innerText();
  const proof=await p.evaluate(()=>window.record),final=proof.rounds.at(-1);
  r.scoring={final,hitCount:proof.hits.length,combatCount:proof.combat.length,conservedSamples:proof.rounds.length};
  r.routeEvents=proof.route;
  if(final.sluice)assert(proof.route.some(e=>e.captured),'no naturally captured Inklock in complete round');
  r.timeline=proof.rounds.filter(v=>v.tick%300===0).map(({tick,scores})=>({tick,scores}));
  assert.equal(r.end.tick,5220);assert.equal(r.end.clock,'0:00');assert(r.wallRoundMs>=172000);
  assert(proof.rounds.every(s=>s.scores.every(Number.isInteger)&&s.scores.reduce((a,b)=>a+b)===TRIO_TOTAL));assert(proof.hits.every(h=>h.team!==h.target));
  assert.deepEqual(final.scores.slice(1),r.end.scores);assert.deepEqual([...r.summary.matchAll(/(\d+) tiles/g)].map(m=>+m[1]),[...final.scores.slice(1),final.scores[0]]);
  assert(final.stats.every((b,i)=>b.painted&&b.distance>(i?10:1)));assert.deepEqual(final.result.leaders,final.scores.slice(1).flatMap((n,i,a)=>n===Math.max(...a)?[i+1]:[]));
  await s.shot('results');await btn(p,'Play Again').tap();await go(p,'Countdown');r.restart=await info(p);
  assert.deepEqual(r.restart,spawn);const fresh=await p.evaluate(()=>window.record.rounds.at(-1));assert.deepEqual({...fresh,id:0},{...proof.rounds[0],id:0});await s.shot('restart');
  assert.deepEqual(r.checkpointFailures,[]);
}
async function duel(s,r){
  const {p}=s;await btn(p,'Duel Trial').tap();await go(p,'Training');assert.match(await p.locator('#lessonText').innerText(),/Move the left stick/);
  await s.shot('training');await btn(p,'Skip Tutorial').tap();await go(p,'Countdown');assert(await p.locator('#amberScore').isHidden());assert.equal((await info(p)).clock,'1:00');
  await go(p,'Playing');const start=performance.now();r.control=await controls(s);
  await until(p,()=>['teal','coral'].every(k=>+document.getElementById(k).textContent>9));await s.shot('both-teams-scored');
  await go(p,'Results',95000);r.wallRoundMs=Math.round(performance.now()-start);r.end=await info(p);assert.equal(r.end.tick,1800);assert(r.wallRoundMs>=58500);
  r.summary=await p.locator('#summary').innerText();assert.equal([...r.summary.matchAll(/(\d+) tiles/g)].reduce((a,m)=>a+Number(m[1]),0),536);await s.shot('results');
  await btn(p,'Play Again').tap();await go(p,'Countdown');assert.equal((await info(p)).tick,0);await s.shot('restart');
}

export const runV8=(chromium,{phase='all',extension=null,...args}={})=>runV7(chromium,{...args,projectionProbe:probe,suite:async({log,testcase,enter,built,packed})=>{
  log.phase=phase;
  if(phase==='short'||phase==='all'){
    for(const [w,h] of [[360,640],[390,844],[540,900]])await testcase(`edge-${w}`,w===360?packed:built,w,h,{probe:true},async(s,r)=>{await enter(s);await edge(s,r);});
    await testcase('desktop',built,900,760,{mobile:false},async(s,r)=>{
      const {p}=s;await btn(p,'Duel Trial').click();await go(p,'Training');r.start=await info(p);
      await p.keyboard.down('w');await until(p,z=>+document.querySelector('#app').dataset.z<z-.25,r.start.z);await p.keyboard.up('w');
      const b=await p.locator('#field').boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height*.31);await p.mouse.down();
      await until(p,()=>document.querySelector('#ink').value<99);await p.mouse.up();r.after=await info(p);await s.shot('keyboard-mouse');
    });
    await testcase('newcomer-west',built,390,844,{},async(s,r)=>{await enter(s);await opening(s,r);});
    for(const name of ['west','east'])await testcase(`${name}-replay`,name==='east'?packed:built,390,844,{},async(s,r)=>{
      await enter(s);await go(s.p,'Playing');r.route=[];await walk(s,ROUTES[name],r.route,{recover:true});await s.shot('court');
      assert((await data(s.p,'input')).some(e=>e.trusted&&e.who==='move'&&e.pointer==='touch'));
    });
    await testcase('retreat-and-return',built,390,844,{},async(s,r)=>{await enter(s);await go(s.p,'Playing');await combat(s,r);});
  }
  if(extension)await extension({log,testcase,enter,built,packed,phase});
  if(['normal','full','all'].includes(phase))await testcase('normal-390',built,390,844,{},async(s,r)=>{assert.equal(await s.p.evaluate(()=>document.activeElement.matches('a.sea-entry')),true);await s.shot('default-entry');await enter(s);await normal(s,r);});
  if(['duel','full','all'].includes(phase))await testcase('duel',packed,390,844,{},duel);
}});
