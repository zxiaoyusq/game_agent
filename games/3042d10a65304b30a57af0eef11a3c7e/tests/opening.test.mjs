import test from 'node:test';
import assert from 'node:assert/strict';
import {openingRound,stepOpening,MOVE_DISTANCE,pontoon} from '../src/opening-rules.js';
import {LIMIT,walkable} from '../src/sea-rules.js';

const fire=(ax,az)=>({hold:true,ax,az});
const unlock=w=>{while(w.stage==='move')stepOpening(w,{mx:0,mz:-1});};
test('opening only advances on legal travel and actual spray/hit',()=>{
  const w=openingRound();
  for(let i=0;i<20;i++)stepOpening(w,fire(0,-1));
  assert.equal(w.units.length,1);assert.equal(w.stage,'move');assert.deepEqual(w.checkpoints,{});assert.equal(w.units[0].ink,100);
  unlock(w);assert.equal(w.stage,'spray');assert(w.checkpoints.move.distance>=MOVE_DISTANCE);assert.equal(w.units.length,2);
  stepOpening(w,{hold:true});assert.equal(w.stage,'spray');
  stepOpening(w,fire(0,1));assert.equal(w.stage,'practice');assert(w.checkpoints.spray.paintVersion>0);assert.equal(w.checkpoints.spray.ink,94);assert.equal(w.units[1].hp,100);
  for(let i=0;i<5;i++)stepOpening(w,fire(0,-1));
  assert.equal(w.stage,'marked');assert.equal(w.checkpoints.hit.hp,75);
  assert(w.checkpoints.move.tick<w.checkpoints.spray.tick&&w.checkpoints.spray.tick<w.checkpoints.hit.tick);
});
test('opening accepts direct first hit, stays within deck, has no match timeout',()=>{
  const w=openingRound();unlock(w);stepOpening(w,fire(0,-1));assert.equal(w.stage,'marked');assert.equal(w.checkpoints.hit.tick,w.checkpoints.spray.tick);
  for(let i=0;i<LIMIT+10;i++)stepOpening(w,{mx:1,mz:0});
  const {x,z}=w.units[0];assert(walkable(x,z,pontoon.surface));assert(!walkable(x+.13,z,pontoon.surface));assert(w.tick>LIMIT);assert(!w.result);
});
