const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=process.argv[2]||'analysis/v231_retention_candidate/game';
let day=Date.UTC(2026,10,24),data={},fail=false;
const storage={getItem:k=>Object.hasOwn(data,k)?data[k]:null,setItem(k,v){if(fail)throw Error('storage');data[k]=v;}};
function boot(){const w={localStorage:storage,oneConnectHost:{emit(){}},addEventListener(){}};vm.runInNewContext(fs.readFileSync(root+'/daily-wallet.js','utf8'),{window:w,Date:class extends Date{static now(){return day;}}});return w.oneConnectDaily;}
let d=boot();const total=()=>d.toolStock?['hammer','theme','shuffle','hint'].reduce((n,k)=>n+d.toolStock(k),0):d.state().tokens;let expected=d.giftOffer?d.giftOffer('daily').count:1;assert.equal(d.claim('daily'),true);assert.equal(d.claim('daily'),false);assert.equal(total(),expected);
d=boot();assert.equal(d.claim('daily'),false);assert.equal(total(),expected);
assert.equal(d.claim('challenge'),false);for(let n=0;n<3;n++)assert(d.recordWin(n+1));assert.equal(d.recordWin(3),false);assert.equal(d.claim('challenge'),true);expected++;assert.equal(total(),expected);
assert(d.spend());expected--;assert.equal(total(),expected);day+=86400000;expected+=d.giftOffer?d.giftOffer('daily').count:1;assert(d.claim('daily'));assert.equal(total(),expected);assert.equal(d.state().wins,0);
day-=86400000;assert.equal(d.claim('daily'),false);assert.equal(total(),expected);
day+=172800000;fail=true;assert.equal(d.claim('daily'),false);assert.equal(total(),expected);fail=false;expected+=d.giftOffer?d.giftOffer('daily').count:1;assert(d.claim('daily'));assert.equal(total(),expected);
assert.equal(d.creditVerifiedBonus(d.state().day-1),false);assert(d.creditVerifiedBonus(d.state().day));assert.equal(d.creditVerifiedBonus(d.state().day),false);expected++;assert.equal(total(),expected);
for(let theme=0;theme<4;theme++)assert(d.collectTheme(theme));assert.equal(d.collectTheme(3),false);assert.equal(d.state().collection,15);assert(d.claim('collection'));assert.equal(d.claim('collection'),false);expected++;assert.equal(total(),expected);day+=86400000;d=boot();assert.equal(d.state().collection,15);assert.equal(d.claim('collection'),false);
data['oneconnect.daily.v1']='broken';d=boot();assert.equal(d.claim('daily'),false);assert.equal(d.state().tokens,0);
console.log('V231 daily wallet persistence, clock rollback and failed writes PASS');
