const {test}=require('node:test');
const assert=require('node:assert/strict');
const History=require('../analysis/v232_online_candidate/game/challenge-history-model.js');
const Challenge=require('../analysis/v232_online_candidate/game/online-challenge-model.js');
const DAY=86400000,ROUND='oneconnect.online.challenge.round.v1',WALLET='oneconnect.daily.v1';
function fixture(){
  let time=21000*DAY+1000;
  const data=new Map(),valid=new Set(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const make=()=>History.create({storage,now:()=>time,verifyAdReceipt:(r,d)=>valid.has(r.id)&&r.day===d});
  const advance=ms=>{time+=ms;};
  const receipt=(id,day)=>{valid.add(id);return {id,day};};
  return {data,storage,make,advance,receipt,now:()=>time};
}

test('today always starts offline and calendar rotates the real 24 layouts',async()=>{
  const f=fixture(),h=f.make(),day=h.today();
  assert.equal(day,21000);
  assert.equal(h.get(day).status,'ready');
  assert.equal(h.get(day-1).status,'locked');
  assert.equal(h.get(day+1).status,'future');
  assert.equal(new Set(h.calendar(24).map(x=>x.sourceLevel)).size,24);
  for(const entry of h.calendar(24))assert.equal(entry.sourceLevel,Challenge.configFor(entry.day).sourceLevel);
  const p=h.provider(day),status=await p.status();
  assert.equal(status.connected,true);
  assert.equal(status.seed,Math.imul(day,2654435761)>>>0);
  assert.equal((await p.start(status.challengeId)).challengeId,status.challengeId);
});

test('historical dates require one distinct verified ad receipt; failed and duplicate receipts do not unlock',async()=>{
  const f=fixture(),h=f.make(),day=h.today()-1;
  assert.equal((await h.provider(day).status()).connected,false);
  assert.equal(h.unlock(day,{id:'fake',day}),false);
  assert.equal(h.unlock(day,f.receipt('wrong',day-2)),false);
  const r=f.receipt('verified-1',day);
  assert.equal(h.unlock(day,r),true);
  assert.equal(h.unlock(day,r),false);
  assert.equal(h.unlock(day-1,{...r,day:day-1}),false);
  assert.equal(h.unlock(h.today()+1,f.receipt('future',h.today()+1)),false);
  const recovered=f.make();
  assert.equal(recovered.get(day).status,'ready');
  assert.equal((await recovered.provider(day).status()).connected,true);
  assert.equal(recovered.get(day-1).status,'locked');
});

test('per-date model integration saves rounds, retries timeout, and claims once after rollover without touching main wallet',async()=>{
  const f=fixture(),h=f.make(),day=h.today(),credited=new Set();
  f.data.set(WALLET,'{"tokens":9}');
  const make=(archive,d)=>Challenge.create({provider:archive.provider(d),storage:archive.roundStorage(d),now:f.now,
    generate:()=>({board:[[1,1]]}),credit:r=>{if(credited.has(r.id))return false;credited.add(r.id);return true;},credited:r=>credited.has(r.id)});
  let model=make(h,day);await model.check();assert(await model.start());
  f.advance(151000);model.tick();assert.equal(model.state().phase,'pending');assert(await model.submit());assert.equal(h.get(day).status,'ready');
  await model.check();assert(await model.start());assert(model.match([0,0],[0,1]));assert(await model.submit());assert.equal(h.get(day).status,'complete');
  f.advance(DAY);const resumed=f.make();assert.equal(resumed.get(day).status,'complete');
  const earlier=make(resumed,day);await earlier.check();assert(await earlier.claim());assert.equal(resumed.get(day).status,'claimed');
  assert.equal(await earlier.claim(),false);assert.equal(credited.size,1);assert.equal(f.storage.getItem(WALLET),'{"tokens":9}');
  const today=make(resumed,day+1);await today.check();assert.equal(today.state().phase,'ready');assert(await today.start());
  assert.equal(resumed.get(day+1).status,'playing');assert.equal(resumed.get(day).status,'claimed');
});

test('legacy round and latest wallet receipt migrate conservatively without rewriting original saves',()=>{
  const f=fixture(),day=21000-2,legacy={v:1,day,phase:'complete',challengeId:'daily-'+day,attemptId:'legacy',initial:[[1,1]],board:[[0,0]]};
  const wallet=JSON.stringify({onlineChallengeDay:day-1,onlineChallengeId:'daily-'+(day-1)+'-demo-grant'});
  f.data.set(ROUND,JSON.stringify(legacy));f.data.set(WALLET,wallet);
  const h=f.make();assert.equal(h.get(day).status,'complete');assert.deepEqual(JSON.parse(h.roundStorage(day).getItem(ROUND)),legacy);
  assert.equal(h.get(day-1).status,'claimed');assert.equal(h.get(day-2).status,'legacy-unknown');
  assert.equal(h.unlock(day-2,f.receipt('old',day-2)),false);
  assert.equal(f.storage.getItem(ROUND),JSON.stringify(legacy));assert.equal(f.storage.getItem(WALLET),wallet);
});

test('calendar month is UTC, padded to weeks, and supports all 13 project languages',()=>{
  const UI=require('../analysis/v232_online_candidate/game/challenge-history-ui.js');
  const leap=Date.UTC(2024,1,1)/DAY,cells=UI.monthDays(leap);
  assert.equal(cells.length%7,0);assert.equal(cells.filter(x=>x!==null).length,29);
  assert.equal(cells[4],leap);assert.equal(cells[32],leap+28);
  for(const lang of ['en','zh','es','pt','fr','ur','hi','ru','ar','id','th','tr','bn']){
    const copy=UI.copy(lang);assert.equal(copy.length,8);assert(copy.every(Boolean));
  }
});
