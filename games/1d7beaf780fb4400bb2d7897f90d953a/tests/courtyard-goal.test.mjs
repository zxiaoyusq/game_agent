import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const rewardSave = require("../game/live-ops/reward-save.js");
const key = rewardSave.saveKey;

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {getItem: name => map.get(name) ?? null, setItem: (name, value) => map.set(name, String(value)), map};
}

// Steps are UpgradeStep values for the five buildings of zone "z1"; upgrades = sum(max(0, step - 1)).
function saveWith(steps, extra = {}) {
  return JSON.stringify({
    containers: [
      {key: "Zone", json: JSON.stringify({CurrentZoneId: "z1"})},
      {key: "Building", json: JSON.stringify({Buildings: steps.map((UpgradeStep, index) =>
        ({BuildingId: "z1_building_" + (index + 1), UpgradeStep}))})},
      {key: "Resources", json: JSON.stringify({Energy: 40})},
    ],
    lastSavedUnix: 1700000000,
    ...extra,
  });
}

// Fixed clock inside 2026-W34. The default save carries this week's receipt with baseline 0, so the
// upgrades in `steps` count as made this week. Weekly rollover is covered in courtyard-goal-week.test.mjs.
const week34 = Date.UTC(2026, 7, 19, 12) / 1000;
const thisWeek = {mergeTownCourtyardGoalReceipt: {version: 2, week: "2026-W34", baseline: 0,
  decoration: "courtyard-limited-1", claimed: false}};
const clock = {now: () => week34};

function bridge(steps, extra = thisWeek) {
  const storage = memory({[key]: saveWith(steps, extra)});
  const api = rewardSave.create(storage, () => {}, () => [], clock);
  return {api, storage};
}

test("goal progress is min(upgrades,3)/3 for upgrades 0,1,2,3,5", () => {
  // [UpgradeStep per building, expected upgrades shown]: raw upgrades 0, 1, 2, 3, 5 -> 0, 1, 2, 3, 3.
  const cases = [[[1, 1, 1, 1, 1], 0], [[2, 1, 1, 1, 1], 1], [[3, 1, 1, 1, 1], 2],
    [[3, 2, 1, 1, 1], 3], [[3, 3, 3, 1, 1], 3]];
  for (const [steps, expected] of cases) {
    const goal = bridge(steps).api.courtyardGoal();
    assert.equal(goal.progress, expected, steps.join(","));
    assert.equal(goal.target, 3);
  }
});

test("states: locked below 3, available at 3, claimed after claim", () => {
  assert.equal(bridge([3, 1, 1, 1, 1]).api.courtyardGoal().state, "locked");
  const {api} = bridge([3, 2, 1, 1, 1]);
  assert.equal(api.courtyardGoal().state, "available");
  assert.equal(api.awardCourtyardGoal(), "awarded");
  assert.equal(api.courtyardGoal().state, "claimed");
});

test("locked goal cannot be claimed and writes nothing", () => {
  const {api, storage} = bridge([2, 1, 1, 1, 1]);
  const before = storage.getItem(key);
  assert.equal(api.awardCourtyardGoal(), "unavailable");
  assert.equal(storage.getItem(key), before);
});

test("claim is not repeatable and persists across a reload", () => {
  const {api, storage} = bridge([3, 3, 1, 1, 1]);
  assert.equal(api.awardCourtyardGoal(), "awarded");
  assert.equal(api.awardCourtyardGoal(), "claimed");
  const reopened = rewardSave.create(storage, () => {}, () => [], clock);
  assert.equal(reopened.courtyardGoal().state, "claimed");
  assert.equal(reopened.awardCourtyardGoal(), "claimed");
});

test("claim grants no energy and leaves the other receipts untouched", () => {
  const {api, storage} = bridge([3, 3, 1, 1, 1]);
  api.awardCourtyardGoal();
  const saved = JSON.parse(storage.getItem(key));
  assert.equal(JSON.parse(saved.containers.find(row => row.key === "Resources").json).Energy, 40);
  for (const marker of ["mergeTownDailyTaskReceipt", "mergeTownRenovationReceipt", "mergeTownReturnSupply",
    "mergeTownPostcardAlbumReceipt", "mergeTownRecipeCollectionReceipt"]) {
    assert.equal(saved[marker], undefined, marker);
  }
  assert.deepEqual(saved.mergeTownCourtyardGoalReceipt, {version: 2, week: "2026-W34", baseline: 0,
    decoration: "courtyard-limited-1", claimed: true});
  assert.equal(api.hasSaved, false);
});

test("Unity never sees the receipt marker", () => {
  const {api, storage} = bridge([3, 3, 1, 1, 1]);
  api.awardCourtyardGoal();
  const seen = JSON.parse(api.readGame(key));
  assert.equal("mergeTownCourtyardGoalReceipt" in seen, false);
});

test("a native save write after the claim keeps the receipt and raises no conflict", () => {
  const {api, storage} = bridge([3, 3, 1, 1, 1]);
  api.readGame(key);
  api.awardCourtyardGoal();
  const native = JSON.parse(api.readGame(key));
  native.lastSavedUnix += 5;
  api.writeGame(key, JSON.stringify(native));
  assert.equal(api.saveConflicted, false);
  assert.equal(JSON.parse(storage.getItem(key)).mergeTownCourtyardGoalReceipt.claimed, true);
  assert.equal(JSON.parse(storage.getItem(key)).mergeTownCourtyardGoalReceipt.week, "2026-W34");
  assert.equal(api.courtyardGoal().state, "claimed");
});

test("a second tab that changed the receipt triggers the save conflict path, not a double claim", () => {
  const {api, storage} = bridge([3, 3, 1, 1, 1]);
  api.readGame(key);
  const other = JSON.parse(storage.getItem(key));
  other.mergeTownCourtyardGoalReceipt = {...thisWeek.mergeTownCourtyardGoalReceipt, claimed: true};
  storage.setItem(key, JSON.stringify(other));
  assert.equal(api.awardCourtyardGoal(), "claimed");
  const stale = bridge([3, 3, 1, 1, 1]);
  stale.api.readGame(key);
  stale.storage.setItem(key, saveWith([3, 3, 1, 1, 1], {...thisWeek, changedElsewhere: true}));
  assert.equal(stale.api.awardCourtyardGoal(), "reload");
  assert.equal(stale.api.saveConflicted, true);
});

test("existing energy reward receipts still round-trip (renovation bitmask)", () => {
  const {api} = bridge([3, 3, 3, 3, 3], {...thisWeek, mergeTownRenovationReceipt: {version: 1, amount: 15, regions: 1}});
  assert.equal(api.courtyardGoal().state, "available");
  assert.equal(api.awardCourtyardGoal(), "awarded");
  assert.equal(api.courtyardGoal().state, "claimed");
});

test("activities.js: no price node, goal block, three states and zone tabs are wired", async () => {
  const source = await readFile(new URL("../game/live-ops/activities.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /data-project-cost|dataset\.projectCost|t\("projectCost"/);
  assert.match(source, /ops-project-regions/);
  assert.match(source, /data-project-stage|projectStage/);
  assert.match(source, /locked: "goalLocked", available: "goalReady", claimed: "claimed"/);
  assert.match(source, /courtyardGoal\?\.\(\)\.state === "available"/);
});

test("a_bridge is only read for language sync, never for availability", async () => {
  const source = await readFile(new URL("../game/live-ops/activities.js", import.meta.url), "utf8");
  const uses = source.split("\n").map((line, index) => [index + 1, line]).filter(([, line]) => line.includes("a_bridge"));
  assert.equal(uses.length, 1);
  assert.match(source.split("\n").slice(0, 55).join("\n"), /a_bridge/);
  assert.doesNotMatch(source, /giftNeedsHost|rankNeedsService/);
  assert.doesNotMatch(source, /Open in the AHA|not connected/i);
});

test("index.html loads online-service.js before activities.js and a failed load does not block them", async () => {
  const source = await readFile(new URL("../game/index.html", import.meta.url), "utf8");
  assert.ok(source.indexOf("load('online-service.js')") > 0);
  assert.ok(source.indexOf("load('online-service.js')") < source.indexOf("load('activities.js')"));
  assert.match(source, /if \(stylesReady && localeReady\) return load\('activities\.js'\)/);
});

test("root shell has no remote script tag and the SDK URL is unchanged in the guard", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
  const guard = await readFile(new URL("../sdk-load-guard.js", import.meta.url), "utf8");
  assert.ok(guard.includes("https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"));
  assert.match(guard, /breakStatus: 'unavailable'/);
});
