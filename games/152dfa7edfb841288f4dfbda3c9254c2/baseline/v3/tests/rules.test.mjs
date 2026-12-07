import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {create,step,counts,index,targets,STEPS,idle,clear,HZ,TRACTION} from '../src/rules.js';
import {createBot} from '../src/bot.js';
const logs=[];
const check=(name,fn)=>test(name,()=>{try{fn();logs.push({name,status:'pass'});}catch(e){logs.push({name,status:'fail',message:e.message});throw e;}});
after(()=>{mkdirSync('evidence',{recursive:true});writeFileSync('evidence/rules.json',JSON.stringify({command:'npm test',node:process.version,fixtures:logs},null,2)+'\n');});
const up={...idle,hold:true,az:-1};
check('map, radius, symmetry, and line-of-sight',()=>{
 const s=create(1);assert.deepEqual(counts(s.cells),[518,9,9]);assert.equal(s.cells[9*20+5],-1);assert.equal(s.cells[18*20+14],-1);
 assert(!clear(.19,1));assert(!clear(2.32,5));assert(clear(2.3,5));assert(!targets(s.cells,2.25,5.25,1,0).includes(index(4.25,5.25)));
});
check('step-start ink, cooldown, recovery, normalized dive and exit',()=>{
 const s=create(1);const c=s.cars[0];c.ink=4.8;step(s,[up]);assert(!c.shot&&c.ink>5);step(s,[up]);assert(c.shot);
 step(s,[up]);assert(!c.shot);const ink=c.ink,z=c.z;step(s,[{...idle,dive:true,mz:-50}]);assert(c.dive&&Math.abs(z-c.z-.14)<1e-8);assert(c.ink>ink+1);
 step(s,[{...idle,mz:-1}]);assert(!c.dive);assert(c.ink>=0&&c.ink<=100);
});
check('independent dive: center is idle, own-color entry, aim priority, dry recovery and release',()=>{
 const s=create(1,true),c=s.cars[0];c.z=13.15;c.ink=0;
 step(s,[{...idle,mz:-1,hold:true}]);assert(!c.dive);
 step(s,[{...idle,mz:-1,dive:true}]);assert(!c.dive);
 step(s,[{...idle,mz:-1,dive:true}]);assert(c.dive&&c.ink>1);
 step(s,[{...up,mz:-1,dive:true}]);assert(!c.dive&&c.low);
 c.ink=100;step(s,[{...up,mz:-1,dive:true}]);assert(c.shot&&!c.dive);
 step(s,[{...idle,mz:-1,dive:true}]);assert(c.dive);
 step(s,[idle]);assert(!c.dive);
 c.z=13.7;step(s,[{...idle,mz:-1,dive:true}]);assert(!c.dive);
});
check('simultaneous contested tile preserves owner but costs both shooters',()=>{
 const s=create(1);const i=index(4.75,7.25);s.cells[i]=2;for(const c of s.cars){c.x=4.75;c.z=7.25;}
 step(s,[up,up]);assert.equal(s.cells[i],2);assert(s.cars.every(c=>c.ink===95));assert.equal(counts(s.cells).reduce((a,b)=>a+b),536);
});
check('label fixtures: draw, last-tick win, last-tick loss; frozen results',()=>{
 for(const [p,label] of [[-1,'Draw'],[0,'You Win'],[1,'You Lose']]){const s=create(1);s.tick=STEPS-1;const intents=[idle,idle];if(p>=0)intents[p]={...up,az:p?1:-1};step(s,intents);
 assert.equal(s.result.label,label);assert(Object.isFrozen(s.result));assert.equal(s.result.neutral+s.result.teal+s.result.coral,536);step(s,[up,up]);assert.equal(s.tick,STEPS);}
});
check('pause, stale ID rejection, deterministic 1800-step bot, clean restart',()=>{
 const s=create(3);s.paused=true;step(s,[up]);assert.equal(s.tick,0);s.paused=false;step(s,[up],2);assert.equal(s.tick,0);
 function replay(){const a=create(4),bot=createBot();for(let i=0;i<STEPS;i++)step(a,[idle,bot(a)]);assert(a.result.coral>35);return a;}
 assert.deepEqual(replay(),replay());assert.deepEqual(create(5).cells,create(6).cells);assert.equal(create(5).cars[1].ink,100);
});
const right={...idle,ax:1,hold:true},left={...right,ax:-1};
function duel(x,z,X,Z){const s=create(1);Object.assign(s.cars[0],{x,z});Object.assign(s.cars[1],{x:X,z:Z});return s;}
check('mutual spray uses one rule, post-move positions, and one event per legal pulse',()=>{
 const s=duel(4,7,6,7.39),[a,b]=s.cars;
 step(s,[right,{...left,mz:-1}]);assert.equal(a.traction,100-TRACTION.loss);assert.equal(b.traction,a.traction);
 assert.equal(a.hit.team,2);assert.equal(b.hit.team,1);assert.equal(b.hit.tick,1);assert(b.hit.x>a.x&&b.hit.x<b.x&&b.hit.z===a.z);
 assert(a.shot&&b.shot);assert.equal(a.ink,95);assert.equal(b.ink,95);
 step(s,[right,left]);assert.equal(b.traction,100-TRACTION.loss);assert.equal(b.hit.tick,1);
});
check('off-axis, behind, out-of-range, cover and dry spray cannot coat',()=>{
 for(const [x,z,X,Z,ink] of [[4,7,6,7.5,100],[4,7,3,7,100],[4,7,7.1,7,100],[2.25,5.25,4.25,5.25,100],[4,7,6,7,0]]){
  const s=duel(x,z,X,Z);s.cars[0].ink=ink;step(s,[right]);assert.equal(s.cars[1].hit,null);assert.equal(s.cars[1].traction,100);
 }
});
check('direct hits neither award tiles nor change ownership beyond regular spray',()=>{
 const s=duel(4,7,6,7),a=s.cars[0];
 for(const i of targets(s.cells,a.x,a.z,1,0))s.cells[i]=1;
 const cells=[...s.cells];step(s,[right]);assert.equal(s.cars[1].traction,82);assert.deepEqual(s.cells,cells);assert.equal(s.version,0);
 step(s,[idle]);assert.equal(s.cars[1].traction,82,'enemy floor itself is not a hit');
 const t=duel(4,7,6,7.5),u=duel(4,7,6,7);step(t,[right]);step(u,[right]);assert.deepEqual(t.cells,u.cells);assert.deepEqual(counts(t.cells),counts(u.cells));
});
check('coating slows but does not lock move or spray; recovers and resets',()=>{
 const s=duel(4,7,6,7);const [,b]=s.cars;step(s,[right]);
 const z=b.z;step(s,[idle,{...left,mz:-1}]);assert(b.shot);assert(b.z<z&&z-b.z<2.8/HZ);
 s.paused=true;step(s,[right]);assert.equal(s.tick,2);s.paused=false;
 while(s.tick<=TRACTION.delay)step(s,[]);assert.equal(b.traction,82);
 step(s,[]);assert.equal(b.traction,82+TRACTION.recovery);
 for(let i=0;i<40;i++)step(s,[]);assert.equal(b.traction,100);
 const after=b.z;step(s,[idle,{...idle,mz:-1}]);assert(Math.abs(after-b.z-2.8/HZ)<1e-8);
 assert(create(2).cars.every(c=>c.hit===null&&c.traction===100));
});
check('repeated pulses saturate at zero without immobilizing either move or Dive',()=>{
 const s=duel(4,7,6,7),b=s.cars[1];
 for(let i=0;i<26;i++)step(s,[right]);assert.equal(b.traction,0);
 s.cells[index(b.x,b.z)]=2;const z=b.z;step(s,[idle,{...idle,mz:-1,dive:true}]);assert(b.dive);assert(Math.abs(z-b.z-4.2*(1-TRACTION.maxSlow)/HZ)<1e-8);
});
check('tutorial thresholds advance in order and never affect a new round',()=>{
 const s=create(1,true);for(let i=0;i<17;i++)step(s,[{...idle,mz:-1}]);assert.equal(s.lesson,1);step(s,[up]);assert.equal(s.lesson,2);
 for(let i=0;i<15;i++)step(s,[{...idle,dive:true,mz:-1}]);assert.equal(s.lesson,3);assert.equal(s.result,null);assert.deepEqual(counts(create(2).cells),[518,9,9]);
});
