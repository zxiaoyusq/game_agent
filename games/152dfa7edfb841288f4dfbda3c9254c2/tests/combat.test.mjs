import {test} from 'node:test';
import assert from 'node:assert/strict';
import {COMBAT,createTrio,stepTrio,trioSnapshot} from '../src/trio.js';
import {idle} from '../src/rules.js';

const east={...idle,hold:true,ax:1};
test('trio hull: four pulses, allied immunity, out lockout, exact return and shield',()=>{
  const s=createTrio(8),[a,ally,,,enemy]=s.cars;
  Object.assign(a,{x:4,z:7.25});Object.assign(ally,{x:4.45,z:7.25});Object.assign(enemy,{x:5.25,z:7.25});
  const frames=[];const shoot=(inputs=[east])=>{stepTrio(s,inputs);if(s.combat.length)frames.push(...s.combat);};
  for(let i=1;i<=13;i++){
    shoot();assert.equal(ally.integrity,100);assert.equal(enemy.integrity,100-COMBAT.damage*Math.ceil(i/4));
  }
  assert.equal(enemy.outUntil,13+COMBAT.outTicks);assert.equal(s.stats[0].knockouts,1);
  const origin=[enemy.x,enemy.z],use=[east];use[4]={...east,mx:1,dive:true};
  while(s.tick<enemy.outUntil-1){shoot(use);assert.deepEqual([enemy.x,enemy.z],origin);assert(!enemy.shot&&!enemy.dive);}
  shoot(use);assert.equal(s.tick,79);assert.deepEqual([enemy.x,enemy.z,enemy.face],enemy.home);assert.equal(enemy.ink,100);assert.equal(enemy.integrity,100);
  Object.assign(a,{x:enemy.x-1,z:enemy.z,ink:100,next:0});
  while(s.tick<108){shoot();assert.equal(enemy.integrity,100);}
  a.next=0;shoot();assert.equal(enemy.integrity,75);
  assert.deepEqual(frames.filter(e=>e.target===4),[{type:'out',tick:13,target:4,source:0},{type:'return',tick:79,target:4,integrity:100}]);
  assert.deepEqual(trioSnapshot(createTrio(9)),{...trioSnapshot(createTrio(10)),id:9});
});
test('hull recovery only starts after 45 ticks out of enemy contact',()=>{
  const s=createTrio(1),a=s.cars[0],b=s.cars[3];Object.assign(a,{x:4,z:7.25});Object.assign(b,{x:5,z:7.25});
  stepTrio(s,[east]);while(s.tick<46)stepTrio(s,[]);assert.equal(b.integrity,75);
  stepTrio(s,[]);assert.equal(b.integrity,77);while(s.tick<60)stepTrio(s,[]);assert.equal(b.integrity,100);
});
