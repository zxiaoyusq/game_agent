const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../analysis/v232_online_candidate/game/playtime-reward-model.js');

function fixture(level = 6) {
  let time = 86400000, currentLevel = level;
  const values = new Map(), credits = new Map();
  const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
  const options = {storage, now: () => time, getLevel: () => currentLevel, random: () => .99, credit: grant => {
    if (credits.has(grant.grantId)) return true;
    credits.set(grant.grantId, grant);
    return true;
  }};
  const advance = seconds => {time += seconds * 1000;};
  const play = (service, seconds) => {
    service.beginRound();
    service.interact();
    while (seconds > 0) {
      const step = Math.min(10, seconds);
      advance(step);
      service.interact();
      seconds -= step;
    }
    service.endRound();
  };
  return {storage, options, create: extra => model.create({...options,...extra}), advance, play, credits, setLevel: v => {currentLevel = v;}};
}

test('feature opens after level five and generates persisted unlocked tools', () => {
  const f = fixture(5), service = f.create();
  f.play(service, 180);
  assert.equal(service.state().unlocked, false);
  assert.equal(service.state().activeSeconds, 0);
  f.setLevel(6);
  const state = service.state();
  assert.equal(state.unlocked, true);
  assert.deepEqual(state.tiers.map(t => t.count), [1,2,3]);
  assert.ok(state.tiers.every(t => ['hint','shuffle','theme'].includes(t.kind)));
  assert.deepEqual(f.create({random: () => 0}).state().tiers, state.tiers);
});

test('round time requires interaction and excludes idle time, pauses and lobby', () => {
  const f = fixture(), service = f.create();
  f.advance(60); service.tick();
  service.beginRound(); f.advance(20); service.tick();
  assert.equal(service.state().activeSeconds, 0);
  service.interact(); f.advance(18); service.tick();
  assert.equal(service.state().activeSeconds, 15);
  service.interact(); f.advance(4); service.pause('manual');
  service.pause('ad'); f.advance(60); service.resume('ad');
  f.advance(20); service.interact();
  assert.equal(service.state().activeSeconds, 19);
  service.resume('manual'); f.advance(5); service.tick();
  assert.equal(service.state().activeSeconds, 19);
  service.interact(); f.advance(3); service.pause('background');
  f.advance(90); service.resume('background'); service.interact();
  f.advance(4); service.endRound(); f.advance(500); service.tick();
  assert.equal(service.state().activeSeconds, 26);
});

test('cumulative daily tiers persist across sessions and never exceed ten minutes', () => {
  const f = fixture(), first = f.create();
  f.play(first, 180);
  assert.deepEqual(first.state().tiers.map(t => t.eligible), [true,false,false]);
  f.advance(300);
  const second = f.create();
  assert.equal(second.state().activeSeconds, 180);
  f.play(second, 120);
  assert.deepEqual(second.state().tiers.map(t => t.eligible), [true,true,false]);
  f.play(second, 1000);
  assert.equal(second.state().activeSeconds, 600);
  assert.deepEqual(second.state().tiers.map(t => t.eligible), [true,true,true]);
  const oldId = second.state().tiers[0].grantId;
  f.advance(86400);
  assert.equal(second.state().activeSeconds, 0);
  assert.notEqual(second.state().tiers[0].grantId, oldId);
});

test('duplicated resume observation cannot cancel valid interaction window', () => {
  const f = fixture(), service = f.create();
  service.beginRound(); service.interact();
  f.advance(3); service.resume('background');
  f.advance(3); service.resume('background');
  f.advance(3); service.tick();
  assert.equal(service.state().activeSeconds,9);
});

test('true double or free are mutually exclusive, cancellation preserves free', () => {
  const f = fixture(), service = f.create();
  assert.equal(service.claim(3,1), false);
  f.play(service, 600);
  const [first, second, third] = service.state().tiers;
  assert.equal(service.claim(3,2,{verified:false, grantId:first.grantId,id:'ad1'}), false);
  assert.equal(service.claim(3,2,{verified:true, grantId:second.grantId,id:'ad1'}), false);
  assert.equal(service.claim(3,1), true);
  assert.equal(service.claim(3,2,{verified:true, grantId:first.grantId,id:'ad1'}), false);
  assert.equal(service.claim(5,2,{verified:true, grantId:second.grantId,id:'ad2'}), true);
  assert.equal(service.claim(5,2,{verified:true, grantId:second.grantId,id:'ad2'}), false);
  assert.equal(service.claim(10,2,{verified:true, grantId:third.grantId,id:'ad2'}), false);
  assert.equal(service.claim(10,1), true);
  assert.deepEqual([...f.credits.values()].map(v => v.count), [1,4,3]);
  assert.ok([...f.credits.values()].every(v => v.source === 'playtime'));
  assert.equal(f.create().claim(5,1), false);
});

test('credit failure retains exact reserved grant for idempotent retry', () => {
  const f = fixture(); let calls = 0;
  const service = f.create({credit: grant => {calls++; f.credits.set(grant.grantId,grant); return false;}});
  f.play(service,180);
  const {grantId} = service.state().tiers[0];
  assert.equal(service.claim(3,2,{verified:true,grantId,id:'ad1'}), false);
  assert.equal(calls,1);
  const restarted = f.create();
  assert.equal(restarted.state().tiers[0].pending,true);
  assert.equal(restarted.claim(3,1),false);
  assert.equal(restarted.claim(3,2),true);
  assert.equal(f.credits.size,1);
  assert.equal(f.credits.get(grantId).count,2);
});
