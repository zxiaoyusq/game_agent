const assert=require('node:assert/strict');
const {create,requestSdk}=require('../analysis/v232_online_candidate/banner-refresh.js');
let now=0,id=0,tasks=new Map(),visible=true,busy=false,requests=[];
const scheduler=create({intervalMs:90000,now:()=>now,setTimeout:(fn,ms)=>{tasks.set(++id,{fn,at:now+ms});return id;},clearTimeout:i=>tasks.delete(i),visible:()=>visible,canRefresh:()=>!busy,refresh:(reason)=>{requests.push(reason);return true;}});
async function advance(ms){const until=now+ms;while(true){const item=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];if(!item||item[1].at>until)break;tasks.delete(item[0]);now=item[1].at;item[1].fn();await Promise.resolve();await Promise.resolve();}now=until;await Promise.resolve();}
(async()=>{
 scheduler.round('1');await advance(0);assert.deepEqual(requests,['round']);
 scheduler.round('1');await advance(0);assert.equal(requests.length,1,'duplicate round message must not refresh twice');
 await advance(89999);assert.equal(requests.length,1);await advance(1);assert.deepEqual(requests,['round','interval']);
 await advance(90000);assert.equal(requests.length,3,'recurring refresh while playing');
 scheduler.round('2');await advance(0);assert.equal(requests.at(-1),'round');
 visible=false;scheduler.visibility();await advance(300000);assert.equal(requests.length,4);
 visible=true;scheduler.visibility();await advance(89999);assert.equal(requests.length,4);await advance(1);assert.equal(requests.length,5);
 busy=true;scheduler.round('3');await advance(0);assert.equal(requests.length,5);busy=false;await advance(1000);assert.equal(requests.at(-1),'round');
 scheduler.home();await advance(300000);assert.equal(requests.length,6);
 let calls=[];const sdk={showBanner(){calls.push('show')},showBanner1(){calls.push('show1')}};
 assert(await requestSdk({h5sdk:sdk},5027342,'round'));assert(await requestSdk({h5sdk:sdk},5027342,'interval'));assert.deepEqual(calls,['show','show1']);
 const bridge={callBridge:(method,params,cb)=>{calls.push({method,params});cb({code:0});}};
 assert(await requestSdk({bridgeCore:bridge},5027342,'round'));assert.deepEqual(calls.at(-1),{method:'/ad/showBanner',params:{appKey:5027342}});
 assert.equal(await requestSdk({},5027342,'round'),false,'never manually refresh a third-party ad slot');
 console.log('Banner round de-duplication, recurring 90s, visibility, ad-busy and supported SDK/bridge paths PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
