import test from 'node:test';
import assert from 'node:assert/strict';
import {openingRound,stepOpening,MOVE_DISTANCE,pontoon,BEACON_CAPACITY} from '../src/opening-rules.js';
import {LIMIT,tile,walkable} from '../src/sea-rules.js';

const fire=(ax,az)=>({hold:true,ax,az});
const unlock=w=>{while(w.stage==='move')stepOpening(w,{mx:0,mz:-1});};
function directHit(w){
  stepOpening(w,fire(0,-1));
  assert.equal(w.stage,'practice');
  const {flightTicks}=w.checkpoints.spray;
  for(let i=0;i<flightTicks;i++)stepOpening(w,{});
  assert.equal(w.stage,'dive');
}
test('opening only advances on legal travel and actual spray/hit',()=>{
  const w=openingRound();
  for(let i=0;i<20;i++)stepOpening(w,fire(0,-1));
  assert.equal(w.units.length,1);assert.equal(w.stage,'move');assert.deepEqual(w.checkpoints,{});assert.equal(w.units[0].ink,100);
  unlock(w);assert.equal(w.stage,'spray');assert(w.checkpoints.move.distance>=MOVE_DISTANCE);assert.equal(w.units.length,2);
  stepOpening(w,{hold:true});assert.equal(w.stage,'spray');
  stepOpening(w,fire(0,1));assert.equal(w.stage,'practice');assert.equal(w.checkpoints.spray.paintVersion,0);assert.equal(w.checkpoints.spray.ink,94);assert.equal(w.units[1].hp,100);
  for(let i=0;i<12&&w.stage==='practice';i++)stepOpening(w,fire(0,-1));
  assert(w.version>0);
  assert.equal(w.stage,'dive');assert.equal(w.checkpoints.hit.hp,75);
  assert(w.checkpoints.move.tick<w.checkpoints.spray.tick&&w.checkpoints.spray.tick<w.checkpoints.hit.tick);
});
test('opening accepts direct first hit, stays within deck, has no match timeout',()=>{
  const w=openingRound();unlock(w);directHit(w);assert.equal(w.checkpoints.hit.tick,w.checkpoints.spray.tick+w.checkpoints.spray.flightTicks);
  for(let i=0;i<LIMIT+10;i++)stepOpening(w,{mx:1,mz:0});
  const {x,z}=w.units[0];assert(walkable(x,z,pontoon.surface));assert(!walkable(x+.13,z,pontoon.surface));assert(w.tick>LIMIT);assert(!w.result);
});
test('hood requires friendly ink, active dive and travel; beacon counts only real spray contacts',()=>{
  const w=openingRound(),u=w.units[0],advance=(n,intent)=>{for(let i=0;i<n;i++)stepOpening(w,intent);};
  unlock(w);directHit(w);
  stepOpening(w,{dive:true});assert(!u.dive);
  advance(50,{mx:0,mz:-1});assert(u.z>=9.75&&u.z<9.88);assert(!w.entry);assert.equal(w.stage,'dive');
  advance(8,{mx:0,mz:-1,dive:true});assert(w.entry&&u.dive);const lip=w.entry;
  stepOpening(w,{});assert(!w.entry&&!u.dive);assert.equal(u.z,lip.z);assert(!w.checkpoints.exit);
  advance(8,{mx:0,mz:-1,dive:true});assert(w.entry);stepOpening(w,{...fire(0,-1),dive:true});assert(!w.entry&&!u.dive);assert.equal(u.z,lip.z);
  advance(16,{mx:0,mz:-1,dive:true});assert.equal(w.stage,'beacon');assert(w.checkpoints.exit.z<8);
  advance(20,fire(1,0));assert.equal(w.beacon.charge,0);
  for(let i=0;i<30&&w.stage==='beacon';i++){
    stepOpening(w,fire(0,-1));
    if(w.events.some(e=>e.type==='receiver'))assert(w.events.some(e=>e.type==='spray'&&e.tick===w.tick));
  }
  assert.equal(w.stage,'complete');assert.equal(w.beacon.charge,BEACON_CAPACITY);assert.deepEqual(w.checkpoints.beacon.map(e=>e.charge),[1,2,3]);
  const tick=w.tick;advance(20,{...fire(0,-1),mz:-1});assert.equal(w.tick,tick);
});

const forward={mx:0,mz:-1,dive:true};
function atMouth(x){
  const w=openingRound();unlock(w);directHit(w);assert.equal(w.stage,'dive');
  Object.assign(w.units[0],{x,z:9.79});
  return w;
}
const push=(w,intent=forward,n=28)=>{for(let i=0;i<n;i++)stepOpening(w,intent);};
for(const x of [5.65,5.756666666666665,5.799,5.8,6,6.2,6.24,6.34])test(`training ink fits the physical opening at x=${x}`,()=>{
  const w=atMouth(x);assert(walkable(x,8.75,pontoon.surface));
  push(w);
  assert.equal(w.stage,'beacon');assert.equal(w.units[0].x,x);
  assert(w.checkpoints.enter.tick<w.checkpoints.exit.tick);assert(w.checkpoints.exit.z<8);
});

test('training primer cannot open cover, dry or enemy ink, or replace active Dive',()=>{
  for(const x of [5.64,6.36]){
    const w=atMouth(x);assert(!walkable(x,8.75,pontoon.surface));
    push(w);assert.equal(w.stage,'dive');assert(w.units[0].z>=9.44);assert(!w.checkpoints.exit);
  }
  for(const x of [5.756666666666665,6.24]){
    const walking=atMouth(x);push(walking,{...forward,dive:false});assert(!walking.entry);assert(walking.units[0].z>=9.75);
    for(const ink of [0,2]){
      const w=atMouth(x);w.primer.forEach(i=>w.cells[i]=ink);
      push(w);assert(!w.checkpoints.enter);assert.equal(w.stage,'dive');assert(!w.units[0].dive);
    }
  }
});

test('losing friendly ink under either edge ejects to the safe lip',()=>{
  for(const x of [5.756666666666665,6.24])for(const ink of [0,2]){
    const w=atMouth(x),u=w.units[0];push(w,forward,5);assert(w.entry&&u.dive);
    const lip=w.entry;w.cells[tile(u.x,u.z)]=ink;
    push(w,forward,1);
    assert(!w.entry&&!u.dive&&!w.checkpoints.exit);assert.equal(w.stage,'dive');assert.equal(u.x,lip.x);assert.equal(u.z,lip.z);
  }
});
