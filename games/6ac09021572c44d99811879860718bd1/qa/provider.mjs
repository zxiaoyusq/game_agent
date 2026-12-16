// Node/browser-safe regression: no bare specifiers, the package stays static-only.
import {request,provider} from '../src/provider.js';
const eq=(a,b)=>{if(a!==b)throw Error(`expected ${b}, got ${a}`)};
const assert={equal:eq};
assert.equal(provider,null);
const mock=adBreak=>request({adBreak},30);
let count=0;
assert.equal(await mock(o=>{
  o.beforeReward(()=>count++);
  o.beforeReward(()=>count++);
  o.adBreakDone({breakStatus:'viewed'});
  o.adBreakDone({breakStatus:'dismissed'});
}),true);
assert.equal(count,1);
for(const status of ['dismissed','noFill','error',undefined]){
  assert.equal(await mock(o=>{
    o.beforeReward(()=>{});
    o.adBreakDone({breakStatus:status});
    o.adBreakDone({breakStatus:'viewed'});
  }),false);
}
assert.equal(await mock(o=>o.adBreakDone({breakStatus:'viewed'})),false);
assert.equal(await mock(()=>{throw Error('provider')}),false);
assert.equal(await mock(()=>Promise.reject(Error('rejected'))),false);
let late;
assert.equal(await mock(o=>{late=o}),false);
late.beforeReward(()=>count++);
late.adBreakDone({breakStatus:'viewed'});
assert.equal(count,1);
console.log("PASS: absent SDK, valid completion, duplicate callbacks, dismissal, no fill, missing proof, errors, reject, timeout, late response");
