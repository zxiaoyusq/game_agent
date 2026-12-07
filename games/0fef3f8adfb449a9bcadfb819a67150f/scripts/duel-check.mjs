import assert from 'node:assert/strict';
import {mkdir,rm} from 'node:fs/promises';

const snap=p=>p.evaluate(()=>{
 const $=id=>document.getElementById(id),{state,tick,x,z}=$('app').dataset;
 return {state,tick:+tick,x:+x,z:+z,clock:$('clock').textContent,ink:$('ink').value,teal:+$('teal').textContent,coral:+$('coral').textContent,traction:$('tractionValue')?.value??null,badges:[...document.querySelectorAll('.car-status')].map(b=>b.hidden?null:b.querySelector('meter').value)};
});
const close=(q,r,threshold=.14)=>Math.hypot(q.x-r.x,q.z-r.z)<threshold;
const up=p=>({...p,y:p.y-32});
async function approach(p,touch,m){
 await touch('touchStart',[m]);await touch('touchMove',[up(m)]);
 await wait(p,()=>+document.querySelector('#app').dataset.z<=2.35);
 await touch('touchMove',[{...m,x:m.x-32}]);
 await wait(p,()=>+document.querySelector('#app').dataset.x<=3.25);
 await touch('touchMove',[m]);
}
const wait=(p,fn,arg,timeout=8000)=>p.waitForFunction(fn,arg,{timeout});

// Only genuine CDP touch and Playwright taps drive the match. The page code below
// observes output and trusted input events; it never writes to the simulation.
async function observe(p){
 await p.evaluate(()=>{
  const app=document.querySelector('#app');
  window.duelLog={hits:[],inputs:[]};
  app.addEventListener('chroma-hit',e=>window.duelLog.hits.push({...e.detail,ms:performance.now()}));
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])app.addEventListener(type,e=>{
   if(e.target.closest('#controls')&&window.duelLog.inputs.length<150)window.duelLog.inputs.push({type,id:e.pointerId,pointer:e.pointerType,trusted:e.isTrusted,x:e.clientX,y:e.clientY,tick:+app.dataset.tick,target:e.target.closest('#move,#aim,#dive')?.id});
  },true);
 });
}
const logs=p=>p.evaluate(()=>window.duelLog);
async function aimAt(touch,m,a,hit){
 const dx=hit.sourceX-hit.targetX,dz=hit.sourceZ-hit.targetZ,n=Math.hypot(dx,dz);
 assert(n>.01);const aim={...a,x:a.x+Math.round(36*dx/n),y:a.y+Math.round(36*dz/n)};
 await touch('touchMove',[m,aim]);return aim;
}
export async function duelCheck(open,{before,after,log}){
 const folder='evidence/duel';await mkdir(folder,{recursive:true});
 await rm(`${folder}/diagnostic-no-incoming.png`,{force:true});
 const record=log.duel={viewport:[390,844],input:'trusted Chromium CDP touch events; no game state writes',paths:{},before:{},after:{}};
 async function image(p,key,r){
  const path=`${folder}/${key}.png`;record.paths[key]=path;
  r[key]={beforeCapture:await snap(p)};await p.screenshot({path});r[key].afterCapture=await snap(p);
 }
 async function openRound(source,r,tag){
  const session=await open(390,844,source),{p}=session;
  await p.getByRole('button',{name:'Play',exact:true}).tap();await p.getByRole('button',{name:'Skip Tutorial',exact:true}).tap();
  await wait(p,()=>document.querySelector('#count').textContent==='2');await image(p,`${tag}-spawn`,r);
  await observe(p);await wait(p,()=>document.querySelector('#app').dataset.state==='Playing');
  return {...session,started:performance.now()};
 }
 const old=await openRound(before,record.before,'before');const {p,touch,mid}=old;
 const m=await mid('move',1),a=await mid('aim',2);
 await approach(p,touch,m);
 await touch('touchStart',[m,a]);await touch('touchMove',[m,up(a)]);
 await wait(p,()=>document.querySelector('#ink').value<98);await image(p,'before-spray',record.before);
 record.before.events=await logs(p);await touch('touchEnd');await old.context.close();
 const current=await openRound(after,record.after,'after'),{p:q,touch:send,mid:center}=current;
 const move=await center('move',1),aim=await center('aim',2);
 await approach(q,send,move);
 await send('touchStart',[move,aim]);
 try{await wait(q,()=>window.duelLog.hits.some(h=>h.target===1&&+document.querySelector('#app').dataset.tick-h.tick<=4),null,5000);}catch(e){record.after.events=await logs(q);await image(q,'diagnostic-no-incoming',record.after);throw e;}
 const first=(await logs(q)).hits.findLast(h=>h.target===1);record.after.firstIncoming=first;
 const aimed=await aimAt(send,move,aim,first);
 await wait(q,()=>window.duelLog.hits.some(h=>h.target===2)&&!document.querySelector('#traction').hidden&&document.querySelector('#traction').hasAttribute('data-coated'),null,3500);
 await image(q,'after-exchange',record.after);
 assert(record.after['after-exchange'].beforeCapture.badges.every(v=>v!==null&&v<100));
 const engaged=await snap(q),right={...move,x:move.x+32};await send('touchMove',[right,aimed]);
 await wait(q,x=>+document.querySelector('#app').dataset.x>x+.2&&document.querySelector('#move').hasAttribute('data-held')&&document.querySelector('#aim').hasAttribute('data-held'),engaged.x);
 record.after.heldDuringEscape=await snap(q);await send('touchMove',[right,aim]);
 await wait(q,()=>document.querySelector('#tractionValue').value==='100%'&&!document.querySelector('#traction').hasAttribute('data-coated'));
 await send('touchEnd');await wait(q,()=>!document.querySelector('#controls [data-held]'));await image(q,'after-recovered',record.after);
 record.after.events=await logs(q);
 assert(record.after.events.inputs.some(e=>e.type==='pointermove'&&e.trusted&&e.target==='aim'));
 assert(record.after.events.hits.some(h=>h.target===1&&h.team===2&&h.traction<100));
 assert(record.after.events.hits.some(h=>h.target===2&&h.team===1&&h.traction<100));
 // Both revisions now have real contact. The matched exchange is in boundary-check.
 assert(record.before.events.inputs.some(e=>e.type==='pointermove'&&e.trusted&&e.target==='aim'));
 const l=record.before['before-spawn'].beforeCapture,r=record.after['after-spawn'].beforeCapture;
 assert(l.tick===0&&r.tick===0&&close(l,r,.001)&&l.ink===r.ink&&l.teal===r.teal&&l.coral===r.coral);
 record.spawnMatched={tick:l.tick,x:l.x,z:l.z,clock:l.clock,ink:l.ink,teal:l.teal,coral:l.coral};
 await wait(q,()=>document.querySelector('#app').dataset.state==='Results',null,115000);
 record.after.wallRoundMs=Math.round(performance.now()-current.started);
 const end=record.after.result=await snap(q),summary=await q.locator('#summary').innerText();
 assert.equal(end.tick,1800);assert.equal(end.clock,'0:00');
 const [teal,coral,neutral]=[...summary.matchAll(/(\d+) tiles/g)].map(m=>+m[1]);
 assert.deepEqual([teal,coral],[end.teal,end.coral]);assert.equal(teal+coral+neutral,536);
 assert.equal(await q.locator('#title').textContent(),teal===coral?'Draw':teal>coral?'You Win':'You Lose');
 assert.equal(await q.evaluate(()=>document.activeElement.id),'action');
 record.after.summary=summary;await image(q,'after-results',record.after);
 await q.getByRole('button',{name:'Play Again',exact:true}).tap();
 await wait(q,()=>document.querySelector('#app').dataset.state==='Countdown');
 const restart=record.after.restart=await snap(q);assert(restart.tick===0&&restart.traction==='100%'&&restart.ink===100&&restart.teal===9&&restart.coral===9&&close(restart,r,.001));
 await image(q,'after-restart',record.after);await wait(q,()=>document.querySelector('#app').dataset.state==='Playing');
 await current.context.close();
}
