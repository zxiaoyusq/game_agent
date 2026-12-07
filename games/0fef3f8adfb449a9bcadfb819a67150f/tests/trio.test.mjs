import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createTrio,stepTrio,trioCounts,TRIO_TOTAL,TRIO_WALLS,TRIO_SECONDS,trioSnapshot} from '../src/trio.js';
import {createTrioBots} from '../src/trio-bot.js';
import {clear,index,idle,HZ,TRACTION} from '../src/rules.js';

const logs=[];
const check=(name,fn)=>test(name,()=>{try{logs.push({name,status:'pass',details:fn()});}catch(e){logs.push({name,status:'fail',error:e.stack});throw e;}});
after(()=>{mkdirSync('evidence',{recursive:true});writeFileSync('evidence/trio-rules.json',JSON.stringify({fixtures:logs},null,2)+'\n');});
const east={...idle,hold:true,ax:1},west={...east,ax:-1};
function put(s,slots,x,z){for(const slot of slots)Object.assign(s.cars[slot],{x,z});}
check('three equal starts, nine distinct legal units and tunable 174 seconds',()=>{
  const s=createTrio(1);assert.equal(TRIO_SECONDS,174);assert.equal(s.limit,5220);assert.equal(createTrio(0,4).limit,4*HZ);assert.throws(()=>createTrio(0,0),RangeError);
  assert.deepEqual(trioCounts(s.cells),[TRIO_TOTAL-27,9,9,9]);assert.equal(new Set(s.cars.map(c=>`${c.x},${c.z}`)).size,9);
  assert.deepEqual(s.cars.map(c=>c.team),[1,1,1,2,2,2,3,3,3]);
  for(const c of s.cars){assert(clear(c.x,c.z,.2,TRIO_WALLS));assert.equal(s.cells[index(c.x,c.z)],c.team);}
});
check('ally pulses pool under one owner, single-side steals, two-/three-way clashes preserve start color',()=>{
  const spot=index(4.25,7.25);
  for(const [slots,prior,next] of [[[0,1],0,1],[[0,1],3,1],[[3],1,2],[[6],2,3],[[0,3],2,2],[[0,3,6],0,0],[[0,1,6],2,2]]){
    const s=createTrio(1);put(s,slots,4.25,7.25);s.cells[spot]=prior;const intents=[];for(const i of slots)intents[i]=east;
    stepTrio(s,intents);assert.equal(s.cells[spot],next);assert(slots.every(i=>s.cars[i].ink===95));
    assert.equal(trioCounts(s.cells).reduce((a,b)=>a+b),TRIO_TOTAL);
    if(next!==prior)assert(s.transfers[prior][next]>0);else assert(s.contested>0);
    if(slots.join()==='0,1')assert(s.stats[0].painted>0&&s.stats[1].painted===0);
  }
});
check('enemy-only traction, one application per victim, cover and recovery',()=>{
  const s=createTrio(1);put(s,[0],4,7.25);put(s,[1],4.6,7.25);put(s,[6],5.75,7.25);put(s,[3],6.75,7.25);
  const i=[];i[0]=east;i[3]=west;stepTrio(s,i);
  assert.equal(s.cars[6].traction,82);assert.equal(s.cars[6].hit.team,2);assert.equal(s.cars[6].hit.source,3);
  assert.equal(s.cars[1].hit.team,2);assert.equal(s.cars[0].hit.team,2);assert.equal(s.cars[3].hit.team,1);
  const c=s.cars[6],z=c.z;i.length=0;i[6]={...east,mz:1};stepTrio(s,i);
  assert(c.shot);assert(c.z>z&&c.z-z<2.8/HZ);
  while(s.tick<1+TRACTION.delay)stepTrio(s,[]);assert.equal(c.traction,82);
  while(s.tick<30)stepTrio(s,[]);assert.equal(c.traction,100);
  const cover=createTrio(1);put(cover,[0,1],3.75,6.25);put(cover,[6],6.25,6.25);stepTrio(cover,[east]);
  assert.equal(cover.cars[6].hit,null);assert.equal(cover.cars[1].hit,null);assert.equal(cover.cells[index(5.25,6.25)],-1);
});
check('Dive needs moving on own team, favors active aim, consumes no ink; stale/paused/restart',()=>{
  const s=createTrio(2),c=s.cars[0],d={...idle,mz:-1,dive:true};c.ink=50;
  s.paused=true;stepTrio(s,[d]);s.paused=false;stepTrio(s,[d],1);assert.equal(s.tick,0);
  stepTrio(s,[{...d,hold:true}]);assert(c.dive&&c.ink>51);
  stepTrio(s,[{...d,...east,mz:-1,dive:true}]);assert(c.shot&&!c.dive);
  s.cells[index(c.x,c.z)]=3;stepTrio(s,[d]);assert(!c.dive);
  const a=trioSnapshot(createTrio(3)),b=trioSnapshot(createTrio(4));assert.deepEqual(a,{...b,id:3});
  assert(a.cars.every(c=>c.ink===100&&c.traction===100&&c.next===0&&!c.dive&&!c.shot));
});
check('last legal tick counts; outright winners and two-/three-way leader ties; immutable end',()=>{
  for(const slot of [0,3,6,null]){
    const s=createTrio(1,1),i=[];for(let t=1;t<s.limit;t++)stepTrio(s,[]);assert.equal(s.result,null);
    if(slot!==null)i[slot]=east;stepTrio(s,i);assert.equal(s.result.winner,slot===null?null:slot/3+1);
    assert.equal(s.tick,HZ);assert(Object.isFrozen(s.result.scores));const end=trioSnapshot(s);stepTrio(s,[east]);assert.deepEqual(trioSnapshot(s),end);
  }
  const s=createTrio(1,1);s.cells[index(4.25,7.25)]=1;s.cells[index(5.25,7.25)]=3;
  for(let t=0;t<s.limit;t++)stepTrio(s,[]);assert.equal(s.result.label,'Draw');assert.deepEqual(s.result.leaders,[1,3]);
});
check('eight deterministic drivers move, paint and exchange enemy territory for all three teams',()=>{
  function replay(){const s=createTrio(4),drivers=createTrioBots();while(!s.result)stepTrio(s,[idle,...drivers.map(bot=>bot(s))]);return trioSnapshot(s);}
  const a=replay();assert.deepEqual(a,replay());for(const m of a.stats.slice(1))assert(m.distance>10&&m.pulses>10&&m.painted>0);
  for(let t=1;t<=3;t++)assert(a.transfers.some((row,from)=>from>0&&from!==t&&row[t]>0));
  return {scores:a.scores,transfers:a.transfers,stats:a.stats,contested:a.contested};
});
