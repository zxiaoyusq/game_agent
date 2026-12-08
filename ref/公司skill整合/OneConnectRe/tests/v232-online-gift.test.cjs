const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=process.argv[2]||'analysis/v232_online_candidate/game';
const day=Math.floor(Date.now()/86400000),values=new Map();let failWrite=false;
const w={localStorage:{getItem:k=>values.get(k)??null,setItem(k,v){if(failWrite)throw Error('storage');values.set(k,v);}},addEventListener(){},oneConnectHost:{emit(){}}};
vm.runInNewContext(fs.readFileSync(path.join(root,'daily-wallet.js'),'utf8'),{window:w,Date,Number,Set});
const wallet=w.oneConnectDaily,total=()=>['hammer','theme','shuffle','hint'].reduce((n,k)=>n+wallet.toolStock(k),0),receipt={verified:true,kind:'online_gift',day,id:'grant-1'};
assert.equal(typeof wallet.creditOnlineGift,'function','online gift atomic wallet credit');
assert.equal(wallet.creditOnlineGift({...receipt,verified:false}),false);assert.equal(total(),0);
failWrite=true;assert.equal(wallet.creditOnlineGift(receipt),false);assert.equal(total(),0);failWrite=false;
assert.equal(wallet.creditOnlineGift(receipt),true);assert.equal(total(),5);assert.equal(wallet.creditOnlineGift(receipt),false);assert.equal(wallet.creditOnlineGift({...receipt,id:'different'}),false);assert.equal(wallet.creditOnlineGift({...receipt,day:day-1,id:'old'}),false);assert.equal(total(),5);
assert.equal(typeof wallet.creditOnlineChallenge,'function','challenge grant must be an independent atomic wallet credit');
const challengeReceipt={verified:true,kind:'online_challenge',day,id:'challenge-1'};assert.equal(wallet.creditOnlineChallenge(challengeReceipt),true);assert.equal(wallet.creditOnlineChallenge(challengeReceipt),false);assert.equal(wallet.hasOnlineChallenge(challengeReceipt),true);assert.equal(wallet.creditOnlineChallenge({...challengeReceipt,id:'different'}),false);assert.equal(total(),6);assert.equal(wallet.spend(),true);assert.equal(total(),5);
assert.equal(typeof wallet.creditRaceMilestone,'function','weekly rewards require their own receipts');const race={verified:true,kind:'race_milestone',weekId:'week-2967',milestone:3,id:'race-3'};assert(wallet.creditRaceMilestone(race));assert(wallet.hasRaceMilestone(race));assert(!wallet.creditRaceMilestone({...race,id:'double'}));assert.equal(total(),7);assert(wallet.spend());assert(wallet.spend());assert.equal(total(),5);
const {create}=require(path.resolve(root,'online-gift-model.js'));
(async()=>{let connected=false,broken=false,opened=0,grants=0,activeDay=day+1;
const provider={async status(){if(broken)throw Error('network');return {connected,day:activeDay,eligible:true};},async openNetworkSettings(){opened++;return {opened:true};},async claim(d){grants++;return {verified:true,kind:'online_gift',day:d,id:'grant-'+d}}};
const c=create(provider,wallet);assert.equal(c.state().phase,'check');await c.check(false);assert.equal(c.state().phase,'offline');assert.equal(opened,0);await c.check(true);assert.equal(opened,1);connected=true;broken=true;await c.check(false);assert.equal(c.state().phase,'error');broken=false;await c.check(false);assert.equal(c.state().phase,'ready');const next=wallet.giftOffer('online',activeDay),expected=5+next.count;const a=c.claim(),b=c.claim();assert.equal(await b,false);assert.equal(await a,true);assert.equal(grants,1);assert.equal(total(),expected);assert.equal(c.state().phase,'claimed');await c.check(false);assert.equal(c.state().phase,'claimed');assert.equal(await c.claim(),false);assert.equal(total(),expected);
const missing=create(null,wallet);await missing.check(true);assert.equal(missing.state().phase,'unavailable');assert.equal(await missing.claim(),false);
// A service must prove the correct day and grant kind; recovery after a
// committed server claim must also be safe when the client write failed.
let serverDay=day+2,serverReceipt=null,invalid=true,requests=0;
const recovery=create({async status(){return {connected:true,day:serverDay,eligible:!serverReceipt,receipt:serverReceipt};},async claim(d){requests++;if(invalid)return {verified:true,kind:'online_gift',day:d-1,id:'stale'};serverReceipt={verified:true,kind:'online_gift',day:d,id:'server-'+d};return serverReceipt;}},wallet);
await recovery.check(false);const recovered=expected+wallet.giftOffer('online',serverDay).count;assert.equal(await recovery.claim(),false);assert.equal(total(),expected);assert.equal(recovery.state().phase,'error');invalid=false;
await recovery.check(false);failWrite=true;assert.equal(await recovery.claim(),false);assert.equal(total(),expected);assert.equal(recovery.state().phase,'error');failWrite=false;
await recovery.check(false);assert.equal(recovery.state().phase,'claimed');assert.equal(total(),recovered);assert.equal(requests,2);await recovery.check(false);assert.equal(total(),recovered);
serverDay=day+1;await recovery.check(false);assert.equal(recovery.state().phase,'error');assert.equal(total(),recovered);
const offline=create({async status(){return {connected:false};},async claim(){throw Error('unexpected claim');}},wallet);await offline.check(false);await offline.check(true);assert.equal(offline.state().manual,true);assert.equal(await offline.claim(),false);
console.log('V232 online gift wallet atomicity, day/receipt idempotency, provider gating and user-initiated settings PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
