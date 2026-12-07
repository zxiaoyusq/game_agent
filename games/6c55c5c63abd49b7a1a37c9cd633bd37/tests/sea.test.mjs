import test from 'node:test';
import assert from 'node:assert/strict';
import {walkable,surface,DECK,COVER,TOTAL,LIMIT,muzzle,seaRound,stepSea,seaCounts,crewIntent} from '../src/sea-rules.js';
const fire={ax:0,az:-1,hold:true};
test('Breakwater deck counts, routes and solid edges',()=>{
 const w=seaRound();assert.deepEqual(seaCounts(w.cells),[TOTAL-36,18,18]);
 assert.equal(DECK.length,5);for(const [a,b] of COVER)assert(!walkable(a+.3,b+.3));
 for(const x of [2.5,9.4])for(let z=.5;z<17.6;z+=.25)assert(walkable(x,z));
 for(let i=0;i<160;i++)stepSea(w,[{mx:-1,mz:0}]);assert(w.units[0].x>=.8&&w.units[0].x<1);assert(surface(w.units[0].x,w.units[0].z));
});
test('live spray originates at nozzle, damages enemy only, and stamps collision',()=>{
 const w=seaRound(),[a,b,c,d]=w.units;Object.assign(a,{x:3,z:13.5});Object.assign(b,{x:2.64,z:11.4});Object.assign(c,{x:2.64,z:12.4});Object.assign(d,{x:7,z:6});
 for(let i=0;i<17;i++)stepSea(w,[fire]);
 const e=w.events.find(x=>x.type==='spray');assert(e||w.units[1].out);assert.deepEqual([b.hp,c.hp],[0,100]);assert.equal(a.ink,76);assert(w.version>0);
 for(let i=0;i<65;i++)stepSea(w,[]);assert.equal(b.hp,100);assert(!b.out);assert(b.shield>w.tick);
 stepSea(w,[fire]);assert.deepEqual(w.events.find(e=>e.type==='spray').from,muzzle(a));
});
test('cover and disengagement, active refill, pause, complete 2 v 2',()=>{
 const w=seaRound(),[a,b]=w.units;Object.assign(a,{x:5.9,z:12});Object.assign(b,{x:5.54,z:7.5});
 stepSea(w,[fire]);assert.equal(b.hp,100);assert(w.events.find(e=>e.type==='spray').end[2]>=10);
 Object.assign(a,{x:4.25,z:14.25,ink:50});stepSea(w,[{dive:true}]);assert(a.dive&&a.ink>51);
 w.paused=true;const before=structuredClone(w);stepSea(w,[fire]);assert.deepEqual(w,before);
 const round=seaRound();let combat=0;
 for(let i=0;i<LIMIT;i++){stepSea(round,[null,...round.units.slice(1).map(v=>crewIntent(round,v))]);combat+=round.events.filter(e=>e.type==='hit').length;}
 assert(combat>0);assert(round.units.every(u=>walkable(u.x,u.z)));assert.equal(round.result.scores.reduce((t,x)=>t+x),TOTAL);stepSea(round,[fire]);assert.equal(round.tick,LIMIT);assert.equal(seaRound().tick,0);
});
