import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrio,stepTrio,TEAMS,TRIO_TOTAL} from '../src/trio.js';
import {HZ} from '../src/rules.js';
import {trioDebrief} from '../src/trio-debrief.js';

test('debrief appears only at the natural final tick and preserves shared first place',()=>{
  const world=createTrio(42,1);
  assert.equal(trioDebrief(world),null);
  for(let i=0;i<HZ;i++)stepTrio(world,[]);
  const report=trioDebrief(world);
  assert.equal(report.id,42);
  assert.equal(report.winner,null);
  assert.match(report.reason,/Teal \/ Coral \/ Amber tied for first/);
  assert.deepEqual(report.teams.map(t=>[t.id,t.rank,t.tiles]),TEAMS.map(t=>[t.id,1,9]));
  assert.equal(report.unpainted+27,TRIO_TOTAL);
  assert.deepEqual(report.teams.flatMap(t=>t.players.map(p=>p.slot)),world.cars.map((_,i)=>i));
  assert.equal(report.teams[0].players[0].name,'You');
  const result=world.result;
  stepTrio(world,[]);
  assert.equal(world.result,result);
  assert.deepEqual(trioDebrief(world),report);
});

test('winner and player ranks are derived from rule output and real paint telemetry',()=>{
  const world=createTrio(7,2);
  for(let i=0;i<2*HZ;i++)stepTrio(world,[null,{ax:1,az:0,hold:true}]);
  const report=trioDebrief(world);
  assert.equal(world.result.winner,1);
  assert.equal(report.title,world.result.label);
  assert.match(report.reason,/Most territory/);
  assert.equal(report.teams[0].id,1);
  assert.equal(report.teams[0].players[0].slot,1);
  assert(report.teams[0].players[0].painted>0);
  for(const team of report.teams){
    assert.equal(team.tiles,world.result.scores[team.id]);
    for(const p of team.players){
      assert.equal(world.cars[p.slot].team,team.id);
      assert.equal(p.painted,world.stats[p.slot].painted);
      assert.equal(p.rank,1+team.players.filter(q=>q.painted>p.painted).length);
    }
  }
});
