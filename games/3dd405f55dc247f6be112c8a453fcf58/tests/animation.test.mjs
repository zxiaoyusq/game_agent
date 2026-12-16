import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readEmitters,compactEmitters,drawParticleCycle} from '../h5/effects.mjs';
const read=p=>readFileSync(new URL('../defold/sources/game/'+p,import.meta.url),'utf8');
const routes=['match_1fx/match_1fx','match_2fx/match_2fx','match_3fx/match_3fx','ice/ice_crash','unknown_crash/unknown_crash'];
const projected=p=>JSON.parse(readFileSync(new URL('../h5/'+p+'.json',import.meta.url),'utf8'));
test('particle projection preserves emitter timing, frame IDs and rendered properties',()=>{
  assert.deepEqual(projected('particles'),routes.map(p=>compactEmitters(readEmitters(read('particles/'+p+'.particlefx')))));
});
test('bomb barker retains the three source emitters and overlaps bounded loop cycles',()=>{
  const emitters=readEmitters(read('particles/bomb_barker/bomb_barker.particlefx'));
  assert.deepEqual(emitters.map(e=>[e.frame,e.duration,e.loop,e.add,e.props.EMITTER_KEY_SPAWN_RATE.points[0][1]]),
    [['anim',.3,true,true,20],['part_ice',.1,true,true,33],['anim',.3,true,false,5]]);
  const ages=[], particles=[{start:0,life:.5}], cycle={period:.3,particles,end:.5};
  const draw=(p,t)=>{assert.equal(p,particles);ages.push(Math.round(t*100));return t<.5?1:0;};
  assert.equal(drawParticleCycle(draw,cycle,.15),1); // A newly shown tile has no older births.
  assert.deepEqual(ages.splice(0),[15]);
  assert.equal(drawParticleCycle(draw,cycle,30.15),2); // Later cycles retain the previous tail.
  assert.deepEqual(ages,[15,45]);
});
test('tutorial projection preserves tap timelines, bones, and mesh data',()=>{
  const a=JSON.parse(read('animations/finger/finger.spinejson'));
  assert.deepEqual(projected('finger'),{skeleton:a.skeleton,bones:a.bones,slots:a.slots,skins:a.skins,
    animations:{finger_tap:a.animations.finger_tap}});
});
