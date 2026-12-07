import {test} from 'node:test';
import assert from 'node:assert/strict';
import {idle,index} from '../src/rules.js';
import {createTrio,stepTrio,trioCounts,TRIO_TOTAL} from '../src/trio.js';
import {canTravel} from '../src/trio-map.js';
import {trioHop,createTrioBots} from '../src/trio-bot.js';
import {SLUICE,createSluice,contested,sluiceAccess} from '../src/sluice.js';

const [north,south]=SLUICE.mouths,fire={...idle,hold:true,az:-1},dive={...idle,mz:-1,dive:true};
const at=(car,p)=>Object.assign(car,{x:p.x,z:p.z});
const run=(s,intent,n)=>{const events=[];for(let i=0;i<n;i++){stepTrio(s,[intent]);events.push(...s.route);}return events;};
const capture=()=>{const s=createTrio(1);run(s,fire,21);return s;};

test('only actual exposed intake pulses count; allied pulses pool and never damage a teammate',()=>{
  const s=createTrio(1),[p,ally]=s.cars;
  at(ally,p);stepTrio(s,[fire,fire]);assert.equal(s.sluice.charge,1);assert.equal(ally.integrity,100);
  run(s,fire,19);assert.equal(s.sluice.charge,5);assert.equal(s.sluice.owner,0);
  stepTrio(s,[fire]);assert(s.route.some(e=>e.captured));assert.equal(s.sluice.owner,1);
  assert(sluiceAccess(s,1,1));assert(!sluiceAccess(s,1,0));
  assert.equal(trioCounts(s.cells).reduce((a,b)=>a+b),TRIO_TOTAL);
  assert.equal(s.cells[index(4.75,10.25)],-1);
  const shadow=createTrio(2);at(shadow.cars[0],{x:5.75,z:10.25});stepTrio(shadow,[{...fire,ax:-1}]);assert.equal(shadow.sluice.charge,0);
});

test('rival pulses erode control, simultaneous multi-crew pulses freeze; full new hold takes six',()=>{
  const s=capture();at(s.cars[3],{x:3.75,z:9.25});at(s.cars[6],{x:6.25,z:9.25});
  const intents=[fire,,, {...fire,ax:1,az:0},,,{...fire,ax:-1,az:0}];
  run(s,idle,3);stepTrio(s,intents);assert.equal(s.sluice.owner,1);assert.equal(s.sluice.charge,6);assert(contested(s.sluice,s.tick));
  assert.equal(s.route.find(e=>e.type==='pressure').mask,14);
  intents[0]=intents[6]=idle;s.cars[6].outUntil=s.tick+80;
  for(let i=0;i<24;i++)stepTrio(s,intents);
  assert.equal(s.sluice.owner,0);assert.equal(s.sluice.charge,0);
  for(let i=0;i<24;i++)stepTrio(s,intents);
  assert.equal(s.sluice.owner,2);assert.equal(s.sluice.charge,6);
  assert.deepEqual(createTrio(2).sluice,createSluice());
});

test('closed, wrong ink, aim priority and surface movement all block; true Dive crosses and resumes on deck',()=>{
  const closed=createTrio(1);at(closed.cars[0],south);closed.cells[south.tile]=1;
  assert(!run(closed,dive,10).some(e=>e.type==='enter'));assert(canTravel(closed.cars[0].x,closed.cars[0].z));
  const s=capture(),c=s.cars[0];at(c,south);
  run(s,{...dive,dive:false},8);assert(c.z>=11.7&&!c.transit);
  s.cells[south.tile]=2;run(s,dive,8);assert(c.z>=11.7&&!c.transit&&!c.dive);
  s.cells[south.tile]=1;run(s,{...dive,hold:true,ax:1},8);assert(!c.transit);
  const route=run(s,dive,19);assert.deepEqual(route.filter(e=>e.slot===0).map(e=>e.type),['enter','exit']);
  assert(c.z<=north.z&&canTravel(c.x,c.z));const z=c.z;run(s,{...dive,dive:false},3);assert(c.z<z&&!c.transit&&!c.dive);
});

test('touch release and hostile repaint return a submerged hull; pause freezes; reopening leaves no stale state',()=>{
  for(const interrupt of ['release','repaint','owner']){
    const s=capture(),c=s.cars[0];at(c,south);run(s,dive,7);assert(c.transit&&!canTravel(c.x,c.z));
    const z=c.z;s.paused=true;stepTrio(s,[idle]);assert.equal(c.z,z);s.paused=false;
    if(interrupt==='repaint')s.cells[south.tile]=3;
    if(interrupt==='owner')s.sluice.owner=0;
    const route=run(s,interrupt==='release'?idle:dive,12);assert(route.some(e=>e.type==='eject'));assert(!c.transit&&canTravel(c.x,c.z));
    assert.equal(c.z,south.z);
  }
});

test('exit can be hostile and a hit at the mouth cannot leave a hull stuck; return is at its berth',()=>{
  const s=capture(),c=s.cars[0];at(c,south);s.cells[north.tile]=2;
  assert(run(s,dive,18).some(e=>e.type==='exit'&&e.slot===0));assert(!c.transit);
  at(s.cars[3],{x:3.75,z:c.z});c.integrity=25;
  stepTrio(s,[idle,,, {...fire,ax:1,az:0}]);assert(c.outUntil&&!c.transit&&canTravel(c.x,c.z));
  run(s,idle,66);assert.equal(c.outUntil,0);assert.deepEqual([c.x,c.z],c.home.slice(0,2));
});

test('BOT graph uses the same team and ink permission, with legacy route as fallback',()=>{
  const s=capture(),to=i=>i===north.tile;
  assert.equal(trioHop(s,1,south.tile,to,1),north.tile);
  s.cells[south.tile]=3;
  for(const team of [1,2,3])assert.notEqual(trioHop(s,team,south.tile,to,1),north.tile);
  const natural=createTrio(2),bots=createTrioBots(),events=[];
  while(!natural.result){stepTrio(natural,[idle,...bots.map(b=>b(natural))]);events.push(...natural.route);}
  assert(events.some(e=>e.type==='enter'&&e.slot>0));assert(events.some(e=>e.type==='exit'&&e.slot>0));
});