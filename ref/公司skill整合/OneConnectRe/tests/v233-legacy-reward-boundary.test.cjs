const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root='analysis/v232_online_candidate/game/';
function setup(tokens=0,winBonus=false){
  let clock=Date.UTC(2026,10,25,23,59,59),sdkCallback,requests=0,options,shown;
  const key='oneconnect.daily.v1',storage=new Map([[key,JSON.stringify({v:1,day:Math.floor(clock/864e5),tokens,daily:true,challenge:false,bonus:false,winBonus,levels:[]})]]);
  const acts=Object.create({callback(){}}),r={running_layout:{name:'game'},all_global_vars:[{name:'level',data:6},{name:'score',data:100}],types:{t5:{instances:[]}}};
  const window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},addEventListener(){},cr_getC2Runtime:()=>r,oneConnectProgress:{get:()=>7},oneConnectCombiSdkAdapter:{rewardAvailable:()=>true,requestReward(cb){requests++;sdkCallback=cb;return true;}},oneConnectResultPanelCandidate:{create(doc,o){options=o;return {show(s){shown=s},hide(){}}}}};
  const cr=window.cr={plugins_:{Famobi:function(){}}};cr.plugins_.Famobi.prototype.acts=acts;
  const context={window,cr,document:{addEventListener(){}},Date:class extends Date{static now(){return clock}},console};
  for(const file of ['daily-wallet.js','result-bridge-candidate.js'])vm.runInNewContext(fs.readFileSync(root+file,'utf8'),context);
  const w=window.oneConnectDaily;w.install();window.oneConnectResultBridgeCandidate.install();acts.callback('levelSuccess');
  return {w,shown,options,nextDay(){clock+=2000},reply(ok){sdkCallback(ok)},requests:()=>requests,storage,key};
}
test('verified win ad begun before rollover grants once and leaves new day entitlement untouched',()=>{
  const s=setup();let result=[];assert.equal(s.shown.optionalReward,true);s.options.optionalReward(ok=>result.push(ok));s.nextDay();s.reply(true);s.reply(true);
  assert.deepEqual(result,[true]);assert.equal(s.w.state().tokens,1);assert.equal(s.w.state().winBonus,false);assert.equal(s.w.creditWinBonus(s.w.state().day),true);assert.equal(s.w.state().tokens,2);
});
test('failed win ad across rollover grants nothing',()=>{
  const s=setup();let result;s.options.optionalReward(ok=>result=ok);s.nextDay();s.reply(false);assert.equal(result,false);assert.equal(s.w.state().tokens,0);assert.equal(s.w.state().winBonus,false);
});
test('full stock blocks win ad even on direct action, and daily ad eligibility',()=>{
  const s=setup(999);assert.equal(s.shown.optionalReward,false);assert.equal(s.w.canStartHammerBonus('daily'),false);let result;s.options.optionalReward(ok=>result=ok);assert.equal(result,false);assert.equal(s.requests(),0);
});
test('stale or already-claimed day cannot obtain a new win reward or credit directly',()=>{
  const s=setup(0,true);assert.equal(s.w.canStartHammerBonus('win'),false);assert.equal(s.w.beginWinBonus(),null);const day=s.w.state().day;s.nextDay();assert.equal(s.w.creditWinBonus(day),false);assert.equal(s.w.canStartHammerBonus('win'),true);
});
test('successful settlement cannot double-credit day already claimed by another wallet actor',()=>{
  const s=setup();const cb=s.w.beginWinBonus(),day=s.w.state().day;assert.equal(s.w.creditWinBonus(day),true);s.nextDay();assert.equal(s.w.creditWinBonus(s.w.state().day),true);assert.equal(cb(true),false);assert.equal(s.w.state().tokens,2);
});
test('capacity 998 permits the old daily +1 once but not another one at capacity 999',()=>{
  const s=setup(998),day=s.w.state().day;assert.equal(s.w.canStartHammerBonus('daily'),true);assert.equal(s.w.creditVerifiedBonus(day),true);assert.equal(s.w.state().tokens,999);assert.equal(s.w.canStartHammerBonus('daily'),false);assert.equal(s.w.canStartHammerBonus('win'),false);
});
