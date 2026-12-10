import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const rewardSave = require("../game/live-ops/reward-save.js");
const key = rewardSave.saveKey;
const marker = "mergeTownCourtyardGoalReceipt";
const decoration = "courtyard-limited-1";
const WED = Date.UTC(2026, 7, 19, 12) / 1000; // 2026-W34 (Mon 2026-08-17 .. Sun 2026-08-23)

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {getItem: name => map.get(name) ?? null, setItem: (name, value) => map.set(name, String(value)), map};
}

function saveObject(steps, extra = {}) {
  return {
    containers: [
      {key: "Zone", json: JSON.stringify({CurrentZoneId: "z1"})},
      {key: "Building", json: JSON.stringify({Buildings: steps.map((UpgradeStep, index) =>
        ({BuildingId: "z1_building_" + (index + 1), UpgradeStep}))})},
      {key: "Resources", json: JSON.stringify({Energy: 40})},
    ],
    lastSavedUnix: 1700000000,
    ...extra,
  };
}

const receipt = (week, baseline, claimed = false) => ({version: 2, week, baseline, decoration, claimed});

function setup(steps, extra, start = WED) {
  const clock = {now: start};
  const storage = memory({[key]: JSON.stringify(saveObject(steps, extra))});
  const open = () => rewardSave.create(storage, () => {}, () => [], {now: () => clock.now});
  return {clock, storage, open, api: open()};
}

// What the Unity side does: read its save, change the buildings, write it back.
function nativeSave(api, steps) {
  const native = JSON.parse(api.readGame(key));
  native.containers.find(row => row.key === "Building").json = JSON.stringify({Buildings: steps.map(
    (UpgradeStep, index) => ({BuildingId: "z1_building_" + (index + 1), UpgradeStep}))});
  native.lastSavedUnix += 5;
  api.writeGame(key, JSON.stringify(native));
}

const stored = storage => JSON.parse(storage.getItem(key))[marker];

test("week id is ISO 8601 and the week starts on Monday 00:00 UTC", () => {
  const week = seconds => setup([1, 1, 1, 1, 1], {}, seconds).api.courtyardGoal().week;
  assert.equal(week(Date.UTC(2026, 7, 17, 0, 0, 0) / 1000), "2026-W34");
  assert.equal(week(Date.UTC(2026, 7, 16, 23, 59, 59) / 1000), "2026-W33");
  assert.equal(week(Date.UTC(2026, 7, 23, 23, 59, 59) / 1000), "2026-W34");
  assert.equal(week(Date.UTC(2026, 7, 24, 0, 0, 0) / 1000), "2026-W35");
  assert.equal(week(Date.UTC(2026, 0, 1) / 1000), "2026-W01");
  assert.equal(week(Date.UTC(2025, 11, 29) / 1000), "2026-W01");
  assert.equal(week(Date.UTC(2027, 0, 3, 23) / 1000), "2026-W53");
  assert.equal(week(Date.UTC(2027, 0, 4) / 1000), "2027-W01");
});

test("old cumulative upgrades do not count: progress starts at 0 in a week with no receipt", () => {
  const {api} = setup([3, 3, 3, 1, 1]);
  assert.deepEqual({...api.courtyardGoal()}, {week: "2026-W34", progress: 0, target: 3, claimed: false, state: "locked"});
});

test("upgrades in the current week accumulate across native saves and the receipt carries the week id", () => {
  const {api, storage} = setup([3, 2, 1, 1, 1]);
  api.readGame(key);
  nativeSave(api, [3, 3, 1, 1, 1]);
  assert.deepEqual(stored(storage), receipt("2026-W34", 3));
  assert.equal(api.courtyardGoal().progress, 1);
  nativeSave(api, [3, 3, 2, 1, 1]);
  assert.equal(api.courtyardGoal().progress, 2);
  assert.equal(api.courtyardGoal().state, "locked");
  nativeSave(api, [3, 3, 3, 1, 1]);
  assert.equal(api.courtyardGoal().progress, 3);
  assert.equal(api.courtyardGoal().state, "available");
  nativeSave(api, [3, 3, 3, 3, 3]);
  assert.equal(api.courtyardGoal().progress, 3, "display is capped at min(progress, 3)");
  assert.equal(api.saveConflicted, false);
  assert.equal(stored(storage).week, "2026-W34");
});

test("Unity never sees the receipt and the state is identical after reopening", () => {
  const {api, storage, open} = setup([3, 2, 1, 1, 1]);
  api.readGame(key);
  nativeSave(api, [3, 3, 3, 1, 1]);
  assert.equal(marker in JSON.parse(api.readGame(key)), false);
  const before = {...api.courtyardGoal()};
  const raw = storage.getItem(key);
  assert.deepEqual({...open().courtyardGoal()}, before);
  assert.equal(storage.getItem(key), raw, "reading does not rewrite the save");
});

test("a claim is per week: claimed now, unclaimed and restarted from 0 in the next week", () => {
  const {api, storage, clock, open} = setup([3, 2, 1, 1, 1], {[marker]: receipt("2026-W34", 0)});
  assert.equal(api.courtyardGoal().state, "available");
  assert.equal(api.awardCourtyardGoal(), "awarded");
  assert.deepEqual(stored(storage), receipt("2026-W34", 0, true));
  assert.equal(api.courtyardGoal().state, "claimed");
  assert.equal(open().courtyardGoal().state, "claimed");
  assert.equal(api.awardCourtyardGoal(), "claimed");

  clock.now = Date.UTC(2026, 7, 24, 0, 0, 0) / 1000; // Monday 00:00 UTC, week W35
  const next = open();
  assert.deepEqual({...next.courtyardGoal()}, {week: "2026-W35", progress: 0, target: 3, claimed: false, state: "locked"});
  assert.equal(next.awardCourtyardGoal(), "unavailable");

  // Three upgrades in the new week make it claimable again, and only once.
  next.readGame(key);
  nativeSave(next, [3, 3, 2, 1, 1]);
  assert.deepEqual(stored(storage), receipt("2026-W35", 3));
  assert.equal(next.courtyardGoal().progress, 2);
  nativeSave(next, [3, 3, 3, 1, 1]);
  assert.equal(next.courtyardGoal().state, "available");
  assert.equal(next.awardCourtyardGoal(), "awarded");
  assert.equal(next.awardCourtyardGoal(), "claimed");
  assert.deepEqual(stored(storage), receipt("2026-W35", 3, true));
});

test("cross-week: a receipt stored for the previous week resets progress and the claim", () => {
  const {api, storage} = setup([3, 3, 3, 3, 1], {[marker]: receipt("2026-W33", 0, true)});
  assert.deepEqual({...api.courtyardGoal()}, {week: "2026-W34", progress: 0, target: 3, claimed: false, state: "locked"});
  assert.equal(api.awardCourtyardGoal(), "unavailable");
  assert.deepEqual(stored(storage), receipt("2026-W33", 0, true), "a read does not touch the save");
});

test("a legacy version 1 receipt has no week and counts as an earlier week", () => {
  const {api} = setup([3, 3, 3, 1, 1], {[marker]: {version: 1, decoration}});
  assert.equal(api.courtyardGoal().claimed, false);
  assert.equal(api.courtyardGoal().progress, 0);
});

test("a native save in a new week replaces the stale receipt and starts from the previous snapshot", () => {
  const {api, storage} = setup([3, 3, 1, 1, 1], {[marker]: receipt("2026-W33", 0, true)});
  api.readGame(key);
  nativeSave(api, [3, 3, 1, 1, 1]);
  assert.equal(stored(storage), undefined, "no upgrade this week and nothing to keep");
  nativeSave(api, [3, 3, 2, 1, 1]);
  assert.deepEqual(stored(storage), receipt("2026-W34", 4));
  assert.deepEqual({...api.courtyardGoal()}, {week: "2026-W34", progress: 1, target: 3, claimed: false, state: "locked"});
  assert.equal(api.saveConflicted, false);
});

test("a device clock moved back does not reopen a claim already made in a later week", () => {
  const {api, clock, storage} = setup([3, 3, 3, 1, 1], {[marker]: receipt("2026-W35", 0, true)});
  assert.equal(clock.now > 0, true);
  assert.equal(api.courtyardGoal().state, "claimed");
  assert.equal(api.awardCourtyardGoal(), "claimed");
  assert.deepEqual(stored(storage), receipt("2026-W35", 0, true));
});

test("a baseline above the current total (older save restored) is clamped, never negative", () => {
  const {api} = setup([2, 1, 1, 1, 1], {[marker]: receipt("2026-W34", 9)});
  assert.equal(api.courtyardGoal().progress, 0);
});

test("the claim conflicts with another tab instead of double claiming", () => {
  const {api, storage} = setup([3, 2, 1, 1, 1], {[marker]: receipt("2026-W34", 0)});
  api.readGame(key);
  const other = JSON.parse(storage.getItem(key));
  other[marker] = receipt("2026-W34", 0, true);
  storage.setItem(key, JSON.stringify(other));
  assert.equal(api.awardCourtyardGoal(), "claimed");
});
