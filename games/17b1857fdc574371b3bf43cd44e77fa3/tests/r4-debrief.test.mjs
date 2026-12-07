import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrio,stepTrio,TRIO_TOTAL,TEAMS} from '../src/trio.js';
import {trioDebrief} from '../src/trio-debrief.js';
import {HZ} from '../src/rules.js';

test('cannot present a round still in progress; settled ties share rank',()=>{
  const world=createTrio(42,1);
  for(let i=0;i<HZ;i++){assert.equal(trioDebrief(world),null);stepTrio(world,[]);}
  const d=trioDebrief(world);
  assert.equal(d.winner,null);assert.match(d.reason,/tied for first/);
  assert.deepEqual(d.teams.map(t=>[t.id,t.rank,t.tiles]),TEAMS.map(t=>[t.id,1,9]));
  assert.equal(d.unpainted+27,TRIO_TOTAL);
});
test('read-only debrief reports real ranks, scores and painting statistics',()=>{
  const world=createTrio(7,2);
  for(let i=0;i<2*HZ;i++)stepTrio(world,[null,{ax:1,az:0,hold:true}]);
  const before=JSON.stringify(world),d=trioDebrief(world);
  assert.equal(d.winner,world.result.winner);assert.equal(d.title,world.result.label);
  assert.equal(d.teams[0].players[0].slot,1);assert(d.teams[0].players[0].painted>0);
  for(const t of d.teams){
    assert.equal(t.tiles,world.result.scores[t.id]);
    for(const p of t.players){assert.equal(world.cars[p.slot].team,t.id);assert.equal(p.painted,world.stats[p.slot].painted);assert.equal(p.rank,1+t.players.filter(q=>q.painted>p.painted).length);}
  }
  assert.equal(JSON.stringify(world),before);
});
