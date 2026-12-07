import assert from 'node:assert/strict';
import {btn,go,until,drag,info} from './v7-browser.mjs';
import {runV8} from './v8-browser.mjs';

export const runV9=(chromium,args)=>runV8(chromium,{...args,evidenceGroup:`v9-${args.phase}`,extension:async({log,testcase,enter,built,packed,phase})=>{
  log.source='V9 code attempt 1 / uploaded V8 working copy';
  if(['short','all','route'].includes(phase))await testcase('inklock-390',packed,390,844,{},async(s,r)=>{await enter(s);await inklock(s,r);});
}});

const appState=p=>p.evaluate(()=>{
  const a=document.querySelector('#app').dataset,h=document.querySelector('#sluice');
  return {tick:+a.tick,x:+a.x,z:+a.z,owner:+a.sluiceOwner,charge:+a.sluiceCharge,transit:a.transit==='1',out:+a.out,hud:h.hidden?'':h.innerText};
});
const waitTicks=(p,t)=>until(p,t=>+document.querySelector('#app').dataset.tick>=t,t);
const waitRoute=(p,[type,after])=>until(p,([type,after])=>window.record.route.some(e=>e.type===type&&e.slot===0&&e.tick>after),[type,after]);

export async function inklock(s,r){
  const {p,touch}=s,m=await s.at('move',1),a=await s.at('aim',2),d=await s.at('dive',3);
  const drive=()=>touch('touchMove',[drag(m,0,-1),d]);
  const startDive=async()=>{await touch('touchStart',[m]);await touch('touchStart',[m,d]);await drive();};
  const snap=async name=>{const state=await appState(p),image=await s.shot(name);r.stages[name]={state,image};};
  r.stages={};await snap('closed');assert.equal(r.stages.closed.state.owner,0);
  await go(p,'Playing');
  await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);
  await until(p,()=>+document.querySelector('#app').dataset.z<12.58);await touch('touchEnd');
  r.approach=await appState(p);
  await touch('touchStart',[a]);await touch('touchMove',[drag(a,0,-1)]);
  await until(p,()=>window.record.route.some(e=>e.sources?.includes(0)&&e.charge>0));await touch('touchEnd');
  await snap('accumulating');assert(r.stages.accumulating.state.charge>0&&r.stages.accumulating.state.owner===0);
  await touch('touchStart',[a]);await touch('touchMove',[drag(a,0,-1)]);
  await until(p,()=>document.querySelector('#app').dataset.sluiceOwner==='1');await touch('touchEnd');
  await snap('enabled');assert.equal(r.stages.enabled.state.charge,6);assert.match(r.stages.enabled.state.hud,/hold Dive/);
  r.capture=(await p.evaluate(()=>window.record.route)).find(e=>e.captured&&e.owner===1);
  r.captureSnapshot=await p.evaluate(()=>window.record.rounds.at(-1));assert(r.capture&&r.captureSnapshot.stats[0].pulses>0);

  await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);
  await waitTicks(p,(await info(p)).tick+20);const blocked=await appState(p);
  await waitTicks(p,blocked.tick+6);await snap('surface-blocked');await touch('touchEnd');
  assert.equal(r.stages['surface-blocked'].state.z,blocked.z);assert(blocked.z>=11.7&&blocked.z<11.81&&!blocked.transit);

  await startDive();await until(p,()=>{const a=document.querySelector('#app').dataset;return a.transit==='1'&&+a.z<11.25;});
  const inside=await appState(p);await touch('touchCancel');await waitRoute(p,['eject',inside.tick]);
  await snap('cancel-ejected');assert.equal(r.stages['cancel-ejected'].state.z,11.75);
  assert.deepEqual((await info(p)).held,[]);

  await startDive();await until(p,()=>{const a=document.querySelector('#app').dataset;return a.transit==='1'&&+a.z<11.45;});
  await snap('underway');await waitRoute(p,['exit',inside.tick]);await touch('touchEnd');
  await snap('exit');assert(r.stages.underway.state.transit&&r.stages.exit.state.z<=9.25&&!r.stages.exit.state.transit);
  const exit=await info(p);await touch('touchStart',[m]);await touch('touchStart',[m,a]);
  // Strafe out of the channel instead of driving into the next pump wall.
  await touch('touchMove',[drag(m,1,0),drag(a,.7,-.7)]);
  await until(p,({x,ink})=>+document.querySelector('#app').dataset.x>x+.32&&document.querySelector('#ink').value<ink-.5,exit);
  await touch('touchEnd');await snap('exit-move-and-fire');
  const events=await p.evaluate(()=>window.record);r.route=events.route;r.input=events.input;
  assert(events.rounds.every(v=>v.scores.reduce((a,b)=>a+b,0)===418));
  assert(events.hits.every(h=>h.team!==h.target));
  assert(events.input.some(e=>e.who==='dive'&&e.type==='pointercancel'&&e.trusted));
  assert(events.input.some(e=>e.who==='aim'&&e.type==='pointermove'&&e.trusted));
  await btn(p,'Pause').tap();await go(p,'Paused');r.paused=await appState(p);
  await p.waitForTimeout(250);assert.deepEqual(await appState(p),r.paused);await s.shot('paused');
  await btn(p,'Resume').tap();await go(p,'Playing');
  await until(p,()=>window.record.route.some(e=>e.type==='pressure'&&e.contests>0),undefined,35000);
  r.contest=await p.evaluate(()=>window.record.route.find(e=>e.type==='pressure'&&e.contests>0));
  await snap('contested');
}
