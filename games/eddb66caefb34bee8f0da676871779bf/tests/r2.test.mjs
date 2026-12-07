import test from 'node:test';
import assert from 'node:assert/strict';
import {openingRound,stepOpening} from '../src/opening-rules.js';
import {stations,shutter} from '../src/r2-rules.js';
import {tile} from '../src/sea-rules.js';
import {bankTraining,trainingCleared,trainingRecord,trainingKey,legacyKey} from '../src/r2-save.js';

const round=()=>openingRound({advanced:true});
const run=(w,n,i={})=>{for(let j=0;j<n;j++)stepOpening(w,i);};
const until=(w,i,f,n=150)=>{for(let j=0;j<n&&!f();j++)stepOpening(w,i);assert(f(),`stage=${w.stage} tick=${w.tick} pos=${w.units[0].x},${w.units[0].z}`);};
const north={mx:0,mz:-1}, aim=(u,v)=>{
  const dx=v.x-u.x,dz=v.z-u.z,a=Math.atan2(dx,dz)-Math.asin(.36/Math.hypot(dx,dz));
  return {hold:true,ax:Math.sin(a),az:Math.cos(a)};
};
function first(w){
  until(w,north,()=>w.stage==='spray');
  const shot=aim(...w.units);stepOpening(w,shot);const s=w.checkpoints.spray;
  assert(s.flightTicks>1);assert.equal(w.reserve.hp,100);assert.equal(w.version,0);
  run(w,s.flightTicks);assert.equal(w.stage,'combat');assert.equal(w.reserve.hp,75);
  assert.equal(w.checkpoints.hit.tick,s.tick+s.flightTicks);assert.equal(w.advanced.hits,1);assert.equal(w.advanced.defeats,0);
  return shot;
}
const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};};

test('R2 uses actual four hits, owned ink, gate collision, transit and three receivers to bank a reward',()=>{
  const w=round(),u=w.units[0],a=w.advanced,db=store();
  const shot=first(w);until(w,shot,()=>w.stage==='dive');assert.equal(a.hits,4);assert.equal(a.defeats,1);assert.equal(w.reserve.hp,0);
  assert(!bankTraining(db,w));assert.equal(db.getItem(trainingKey),null);
  run(w,55,north);assert(u.z>=9.75&&u.z<9.88);assert.equal(w.cells[tile(u.x,u.z)],0);
  run(w,15,{...north,dive:true});assert(!u.dive&&!w.entry);assert(u.z>=9.75);
  run(w,5,aim(u,{x:6,z:7.3}));assert.equal(w.cells[tile(u.x,u.z)],1);
  run(w,8,north);assert(!w.entry&&u.z>=9.75);
  until(w,{...north,dive:true},()=>Boolean(w.entry));stepOpening(w,{});
  assert(!u.dive&&!w.entry);assert(u.z>=9.75);assert.equal(w.events[0].type,'dive-release');
  until(w,{...north,dive:true},()=>w.stage==='calibrate');assert(!u.dive&&u.z<8);
  run(w,90,north);assert(u.z>=shutter[3]+.30&&u.z<shutter[3]+.43);
  run(w,12,aim(u,stations[2]));assert.equal(a.stations[2].charge,0);assert(!a.crossed);
  for(const [i,s] of stations.slice(0,2).entries()){
    until(w,aim(u,s),()=>a.stations[i].charge===s.capacity);assert.equal(a.gateOpen,i===1);
    if(i===0){run(w,8,north);assert(u.z>=shutter[3]+.30);}
  }
  run(w,14,aim(u,stations[2]));assert.equal(a.stations[2].charge,0);assert(!a.crossed);
  until(w,north,()=>a.crossed);assert(u.z<2.84);
  until(w,aim(u,stations[2]),()=>w.stage==='complete');assert(a.reward);assert.equal(a.stations[2].charge,2);
  assert(w.checkpoints.exit.tick<w.checkpoints.gate.tick&&w.checkpoints.gate.tick<w.checkpoints.transit.tick&&w.checkpoints.transit.tick<w.checkpoints.finish.tick);
  assert(bankTraining(db,w));assert(trainingCleared(db));assert.equal(trainingRecord(db).reward,a.reward);
});

test('return fire can cause a real failure; retry creates a clean world and v1 history is read-only',()=>{
  const w=round(),db=store();db.setItem(legacyKey,'complete');
  first(w);until(w,{},()=>w.stage==='failed',280);assert.equal(w.units[0].hp,0);assert.equal(w.reserve.hp,75);
  assert(!bankTraining(db,w));assert(trainingCleared(db));assert.equal(db.getItem(legacyKey),'complete');assert.equal(db.getItem(trainingKey),null);
  const next=round();assert.equal(next.stage,'move');assert.equal(next.units[0].hp,100);assert.equal(next.advanced.hits,0);assert.deepEqual(next.advanced.stations.map(s=>s.charge),[0,0,0]);
});
