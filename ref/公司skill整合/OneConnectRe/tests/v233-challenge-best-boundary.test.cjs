const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const root='analysis/v232_online_candidate/game/';
test('only two native best writes are suppressed in challenge, mainline writes still work',()=>{
  let active=false;function Action(){}Action.prototype.run_system=function(){this.calls++;return 'system';};Action.prototype.run_object=function(){this.calls++;return 'object';};
  const w={cr:{action:Action},setInterval(){},oneConnectChallengeRuntime:{isActive:()=>active}};w.window=w;
  vm.runInNewContext(fs.readFileSync(root+'event-hooks.js','utf8'),w);w.oneConnectInstrumentation.install();
  const system=Object.assign(new Action(),{sid:654926110026025,calls:0}),object=Object.assign(new Action(),{sid:698286259389762,calls:0}),other=Object.assign(new Action(),{sid:42,calls:0});
  assert.equal(system.run_system(),'system');assert.equal(object.run_object(),'object');assert.equal(system.calls,1);assert.equal(object.calls,1);
  active=true;system.run_system();object.run_object();assert.equal(system.calls,1);assert.equal(object.calls,1);assert.equal(other.run_system(),'system');assert.equal(other.run_object(),'object');assert.equal(other.calls,2);
  active=false;assert.equal(system.run_system(),'system');assert.equal(object.run_object(),'object');assert.equal(system.calls,2);assert.equal(object.calls,2);
});
test('challenge mainline snapshot observes native best global and physical localforage key',()=>{
  const physical='localforage/onet-connect-classic:candidate.connectBest',values=new Map([[physical,'124']]),runtime={all_global_vars:[{name:'best',data:124}],running_layout:{name:'menu'}};
  const w={window:null,famobi_gameID:'onet-connect-classic',localStorage:{getItem:k=>values.get(k)??null},cr_getC2Runtime:()=>runtime};w.window=w;
  vm.runInNewContext(fs.readFileSync(root+'challenge-runtime.js','utf8'),w);const native=w.oneConnectChallengeRuntime,before=native.snapshotMainline();
  assert.equal(before.globals.best,124);assert.equal(before.storage[physical],'124');runtime.all_global_vars[0].data=500;values.set(physical,'500');
  const diff=native.diffMainline(before);assert.equal(diff.clean,false);assert(diff.changed.some(x=>x.path==='globals.best'));assert(diff.changed.some(x=>x.path==='storage['+physical+']'));
});
