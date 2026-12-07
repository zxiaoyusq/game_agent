import test from 'node:test';
import assert from 'node:assert/strict';
import {openingRound,stepOpening} from '../src/opening-rules.js';

test('opening assigns partial stick less travel than full and stops on neutral',()=>{
  const partial=openingRound(),full=openingRound();
  for(let i=0;i<5;i++){
    stepOpening(partial,{mx:0,mz:-.45});
    stepOpening(full,{mx:0,mz:-1});
  }
  const p=partial.units[0],f=full.units[0];
  assert(p.z<14.4&&p.z>f.z+.04,`partial z=${p.z}, full z=${f.z}`);
  const z=p.z;stepOpening(partial,{});assert.equal(p.z,z);
});

test('first shot flies before damage and wet ink; release stops new pulses, not a pulse in flight',()=>{
  const w=openingRound();
  while(w.stage==='move')stepOpening(w,{mx:0,mz:-1});
  stepOpening(w,{hold:true,ax:0,az:-1});
  const first=w.checkpoints.spray;
  assert(first.flightTicks>1);assert.equal(w.version,0);assert.equal(w.reserve.hp,100);
  for(let i=1;i<first.flightTicks;i++){
    stepOpening(w,{});assert(!w.units[0].firing);assert.equal(w.reserve.hp,100);assert.equal(w.version,0);
  }
  stepOpening(w,{});assert.equal(w.stage,'dive');assert(w.version>0);assert.equal(w.reserve.hp,75);
  assert.equal(w.checkpoints.hit.tick,first.tick+first.flightTicks);
  assert(!w.events.some(e=>e.type==='spray'));
});
