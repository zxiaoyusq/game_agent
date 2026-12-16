// Regression suite: the original campaign save/star rules plus this round's additions.
// Runs under the project's own runner (`node --test`) with no extra dependencies.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../app/core.js';

const memory = (seed = {}) => {
  const map = new Map(Object.entries(seed));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    dump: () => Object.fromEntries(map)
  };
};

const save = (over = {}) => JSON.stringify({
  version: 2, revision: 7, generation: 3,
  missions: {
    training: {unlocked: true, completed: true, medal: 3, best: {score: 0.97, line: 1}},
    watchtower: {unlocked: true, completed: true, medal: 1, best: {score: 0.55, line: 2}}
  },
  ...over
});

/* ---------------------------------------------------------------- original rules */

test('original save: generation wins, backup is only a fallback', () => {
  const store = memory({
    [core.SAVE_KEYS.progress]: save(),
    [core.SAVE_KEYS.backup]: save({generation: 1, missions: {}})
  });
  const report = core.readProgress(store);
  assert.equal(report.primary, 'valid');
  assert.equal(report.backup, 'valid');
  assert.equal(report.healthy, true);
  assert.equal(report.progress.generation, 3);
  assert.equal(core.totalStars(report.progress), 4);
});

test('original save: a corrupt primary still reads the backup and clears nothing', () => {
  const store = memory({[core.SAVE_KEYS.progress]: '{"version":2,', [core.SAVE_KEYS.backup]: save()});
  const report = core.readProgress(store);
  assert.equal(report.primary, 'corrupt');
  assert.equal(report.corrupt, true);
  assert.equal(core.totalStars(report.progress), 4);
  assert.equal(store.getItem(core.SAVE_KEYS.progress), '{"version":2,');
});

test('original save: a newer schema is never overwritten', () => {
  const report = core.readProgress(memory({[core.SAVE_KEYS.progress]: save({version: 3})}));
  assert.equal(report.blocked, true);
  assert.equal(report.progress, null);
});

test('original rules: medal thresholds and the campaign star gate', () => {
  assert.equal(core.medalFor(0.4999), 0);
  assert.equal(core.medalFor(0.5), 1);
  assert.equal(core.medalFor(0.8), 2);
  assert.equal(core.medalFor(0.95), 3);
  assert.deepEqual(core.MISSIONS.map((_, i) => core.starGate(i)), [0, 1, 2, 3, 4, 10, 12, 14, 16, 18]);
});

/* ---------------------------------------------------------------- B02 star guide */

test('B02: total stars are a strict sum of medals, capped at 30', () => {
  const all = {missions: Object.fromEntries(core.MISSIONS.map(m => [m.key, {unlocked: true, medal: 3}]))};
  assert.equal(core.totalStars(all), 30);
  assert.equal(core.starGap(all), 0);
  assert.equal(core.totalStars({missions: {training: {medal: 3, best: {score: 0.2}}}}), 3);
});

test('B02: the guide picks the closest star, preferring a mission that was not just played', () => {
  const progress = {
    version: 2, generation: 1,
    missions: {
      training: {unlocked: true, medal: 1, best: {score: 0.55}},
      watchtower: {unlocked: true, medal: 1, best: {score: 0.55}},
      chain: {unlocked: true, medal: 0, best: {score: 0.1}}
    }
  };
  const guide = core.starGuide({progress}, 'training');
  assert.equal(guide.kind, 'pick');
  assert.equal(guide.mission, 'watchtower');
  assert.equal(guide.target, 0.8);
  assert.ok(Math.abs(guide.distance - 0.25) < 1e-9);
});

test('B02: a missing star is the gap to the next threshold, from the unrounded score', () => {
  const progress = {version: 2, generation: 1, missions: {training: {unlocked: true, medal: 2, best: {score: 0.7999}}}};
  const guide = core.starGuide({progress}, null);
  assert.equal(guide.target, 0.95);
  assert.ok(Math.abs(guide.distance - 0.1501) < 1e-9);
  assert.equal(core.starGap(progress), 28);
});

/* ---------------------------------------------------------------- B03 feedback */

test('B03: 0.7999 never reads as 80% and the session goal needs 3 different contracts', () => {
  assert.equal(core.displayPercent(0.7999), 79);
  assert.equal(core.displayPercent(1), 100);
  assert.equal(core.medalFor(0.7999), 1);       // still one star: two stars need a real 0.8
  assert.equal(core.medalFor(0.8001), 2);
  const session = core.createSession(3);
  session.record('training');
  session.record('training');
  assert.equal(session.count, 1);
  assert.equal(session.complete, false);
  session.record('watchtower');
  session.record('chain');
  assert.equal(session.complete, true);
});

test('B03: the result line separates retry, star gap, next and final contract', () => {
  const t = (key, vars = {}) => `${key}:${JSON.stringify(vars)}`;
  assert.equal(core.resultLine({won: false, score: 0.2, nextIndex: 1, progress: {}, t}).kind, 'retry');
  assert.equal(core.resultLine({won: true, score: 0.9, nextIndex: 5, progress: {missions: {}}, t}).kind, 'stars');
  assert.equal(core.resultLine({won: true, score: 0.9, nextIndex: -1, progress: {missions: {}}, t}).kind, 'complete');
  assert.equal(core.resultLine({won: true, score: 0.9, nextIndex: 1, progress: {missions: {training: {medal: 3}}}, t}).kind, 'next');
});

/* ---------------------------------------------------------------- C03 playtime */

test('C03: playtime counts sampled seconds, marks gaps unknown and stops the clock on a gap', () => {
  const saves = [];
  const clock = core.createPlaytime({dayKey: '2026-01-02', onSave: s => saves.push(s), saveEveryMs: 10000});
  clock.sample(0, true);
  clock.sample(1000, true);
  assert.equal(clock.state.seconds, 1);
  clock.sample(2500, true);
  assert.equal(clock.state.seconds, 2);
  const before = clock.state.seconds;
  clock.sample(2500 + 9000, true);            // 9 s hole: the gap itself is not playtime
  assert.equal(clock.state.seconds, before);
  assert.equal(clock.state.unknown, 1);
  clock.sample(2500 + 10000, true);           // the clock re-bases on the new sample
  assert.equal(clock.state.seconds, before + 1);
  assert.ok(saves.length >= 1);
});

test('C03: idle and hidden time never counts, tiers are 180/480/900', () => {
  let hidden = false;
  const clock = core.createPlaytime({dayKey: '2026-01-02', saveEveryMs: 1e9});
  clock.setHiddenProvider(() => hidden);
  clock.sample(0, true);
  clock.sample(2000, true);
  assert.equal(clock.state.seconds, 2);
  hidden = true;
  clock.sample(4000, true);                   // hidden segment is dropped
  assert.equal(clock.state.seconds, 2);
  hidden = false;
  clock.sample(40000, false);                 // 30 s without interaction: idle
  assert.equal(clock.state.idle, true);
  assert.equal(clock.state.seconds, 2);
  assert.deepEqual(core.TIER_SECONDS, [180, 480, 900]);
  assert.equal(clock.nextTier(), 180);
});

/* ---------------------------------------------------------------- C02 daily */

test('C02: the daily context carries its own ids and settles to the day it started', () => {
  const daily = core.createDaily({date: new Date(2026, 0, 2, 23, 40), runId: 'run-1'});
  assert.equal(daily.periodId, '2026-01-02');
  assert.equal(daily.challengeId, 'daily-2026-01-02');
  assert.equal(daily.runId, 'run-1');
  assert.equal(daily.settlesTo(new Date(2026, 0, 3, 0, 5)), '2026-01-02');
  assert.equal(daily.matches({periodId: '2026-01-02', challengeId: 'daily-2026-01-02'}), true);
  assert.equal(daily.matches({periodId: '2026-01-03', challengeId: 'daily-2026-01-03'}), false);
  assert.equal(core.weekKey(new Date(2026, 0, 4)), '2025-12-29');   // Sunday belongs to the Monday week
});

/* ---------------------------------------------------------------- B04 range tasks */

test('B04: only the first interaction counts and destroyed blocks are not an action', () => {
  const run = core.createTaskRun({map: 'refinery', runId: 'range-1'});
  assert.equal(run.recordAction('blocksDestroyed').reason, 'not-an-action');
  assert.equal(run.counted, false);
  assert.deepEqual(run.recordAction('interact'), {counted: true, map: 'refinery', runId: 'range-1'});
  assert.equal(run.recordAction('interact').reason, 'already-counted');
  const other = core.createTaskRun({map: 'paris', runId: 'range-2'});
  assert.equal(other.recordAction('interact').counted, true);
});

/* ---------------------------------------------------------------- E01/E02/E03 */

test('E01: exploration counts only the maps that exist', () => {
  const state = core.createExploration(['paris', 'moon', 'not-a-map']);
  assert.equal(state.state().found, 2);
  assert.equal(state.state().total, core.SANDBOX_MAPS.length);
  state.visit('not-a-map');
  assert.equal(state.state().found, 2);
});

test('E02: achievements cover contracts, stars, exploration and challenge days', () => {
  const progress = {
    missions: Object.fromEntries(core.MISSIONS.slice(0, 5).map(m => [m.key, {unlocked: true, medal: 2}]))
  };
  const list = core.achievementList({progress, explored: {found: 3, total: 11}, challengeDays: ['a', 'b']});
  const done = list.filter(a => a.done).map(a => a.id);
  assert.ok(done.includes('contracts-1'));
  assert.ok(done.includes('contracts-5'));
  assert.ok(!done.includes('contracts-10'));
  assert.ok(done.includes('stars-10'));
  assert.ok(!done.includes('stars-20'));
  assert.ok(done.includes('explore-3'));
  assert.ok(done.includes('days-1'));
  assert.ok(!done.includes('days-3'));
});

test('E03: three different challenge days pay two medallions', () => {
  assert.deepEqual(core.weeklyProgress(['a', 'a']), {days: 1, complete: false, reward: 0});
  assert.deepEqual(core.weeklyProgress(['a', 'b', 'c']), {days: 3, complete: true, reward: 2});
});

test('C01: medallions are daily 1 + up to 3 tiers + 2 weekly, and unlock titles at 1/5/12', () => {
  assert.equal(core.dailyMedallions({dailyCleared: true, tiers: 3, weekly: true}), 6);
  assert.equal(core.dailyMedallions({dailyCleared: false, tiers: 1, weekly: false}), 1);
  assert.equal(core.collectionState(0).title, null);
  assert.equal(core.collectionState(1).title, 'RANGE HAND');
  assert.equal(core.collectionState(4).title, 'RANGE HAND');
  assert.deepEqual(core.collectionState(4).next, {need: 5, name: 'DEMOLITION CREW'});
  assert.equal(core.collectionState(5).title, 'DEMOLITION CREW');
  assert.equal(core.collectionState(12).title, 'BLAST FOREMAN');
  assert.equal(core.collectionState(12).border, 'gold');
  assert.equal(core.collectionState(1).border, 'brass');
});

/* ---------------------------------------------------------------- C04 ledger */

test('C04: the claim id is unique per player, generation, campaign, period and tier', () => {
  const base = {player: 'local', saveGeneration: 3, campaign: 'daily', periodId: '2026-01-02', tier: 'tier-1'};
  const id = core.claimId(base);
  assert.equal(id, core.claimId({...base}));
  assert.notEqual(id, core.claimId({...base, tier: 'tier-2'}));
  assert.notEqual(id, core.claimId({...base, periodId: '2026-01-03'}));
  assert.notEqual(id, core.claimId({...base, saveGeneration: 4}));
  assert.notEqual(id, core.claimId({...base, campaign: 'main'}));
});

test('C04: a claim is only reported done after the write resolves, and a failed write stays pending', async () => {
  let fail = false;
  const written = [];
  const ledger = core.createLedger({
    write: async record => {
      await Promise.resolve();
      if (fail) throw new Error('quota');
      written.push(record);
    }
  });
  const record = {player: 'local', saveGeneration: 3, campaign: 'daily', periodId: '2026-01-02', tier: 'tier-1'};
  const ok = await ledger.claim(record);
  assert.equal(ok.ok, true);
  assert.equal(ok.id, core.claimId(record));
  assert.deepEqual(written.map(r => r.claimId), [core.claimId(record)]);
  assert.equal((await ledger.claim(record)).duplicate, true);   // same claim never doubles up
  assert.equal(written.length, 1);
  fail = true;
  const bad = await ledger.claim({...record, tier: 'tier-2'});
  assert.equal(bad.ok, false);
  assert.equal(ledger.pending.length, 1);
  assert.equal(ledger.pending[0].claimId, core.claimId({...record, tier: 'tier-2'}));
});

/* ---------------------------------------------------------------- F03 flags */

test('F03: every switch exists and shutdown is the reverse of the documented order', () => {
  const flags = core.defaultFlags();
  for (const name of ['portraitShell', 'localeBridge', 'evergreen', 'starGuide', 'sessionGoal', 'sandboxTasks',
    'exploration', 'daily', 'playtime', 'collection', 'hostReward', 'trial', 'resultExtra',
    'onlineGift', 'onlineTime', 'weekly', 'stageChest']) {
    assert.equal(typeof flags[name], 'boolean', name);
  }
  assert.equal(flags.trial, false);
  assert.equal(flags.onlineGift, false);
  assert.equal(flags.onlineTime, false);
  assert.equal(flags.stageChest, false);
  const allOn = Object.fromEntries(core.FLAG_ORDER.map(name => [name, true]));
  assert.deepEqual(core.shutdownPlan(allOn), [...core.FLAG_ORDER].reverse());
  // With the shipped defaults the four unproven switches never enter the plan; the rest
  // close from the last feature added back to the portrait shell.
  const plan = core.shutdownPlan(flags);
  assert.equal(plan[0], 'weekly');
  assert.equal(plan[plan.length - 1], 'portraitShell');
  assert.deepEqual(plan, ['weekly', 'resultExtra', 'hostReward', 'collection', 'playtime', 'daily',
    'exploration', 'sandboxTasks', 'sessionGoal', 'starGuide', 'evergreen', 'localeBridge', 'portraitShell']);
  assert.ok(!plan.includes('trial') && !plan.includes('stageChest'));
  const off = core.withFlag(flags, 'starGuide', false);
  assert.equal(off.starGuide, false);
  assert.equal(flags.starGuide, true);
  assert.throws(() => core.withFlag(flags, 'notAFlag', true));
});
