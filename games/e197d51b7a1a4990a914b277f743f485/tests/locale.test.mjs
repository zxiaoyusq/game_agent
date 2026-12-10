import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const locale = require("../game/live-ops/locale.js");
const read = path => readFile(new URL(path, import.meta.url), "utf8");

const expectedLocales = ["en", "fr", "ar", "hi", "ur", "bn", "sw", "am", "ha", "id", "fil", "pt", "zh"];
const newKeys = ["featurePreparing", "offlineHint", "courtyardGoal", "courtyardStages", "limitedDecoration",
  "limitedDecorationLocked", "limitedDecorationReady", "limitedDecorationClaimed", "goalLocked", "goalReady"];
const gateKeys = ["rankNeedsService", "giftNeedsHost", "unavailable", "adUnavailable"];

test("13 locales stay in their original order", () => {
  assert.deepEqual([...locale.locales], expectedLocales);
  assert.equal(locale.locales.length, 13);
});

test("columns stay {en:1,hi:2,ur:3}", async () => {
  const source = await read("../game/live-ops/locale.js");
  assert.match(source, /const columns = Object\.freeze\(\{ en: 1, hi: 2, ur: 3 \}\);/);
});

test("every locale translates every key, new keys included, with real text", () => {
  for (const code of locale.locales) {
    for (const key of [...newKeys, ...gateKeys, "offline", "connectToClaim", "claim", "claimed"]) {
      const text = locale.translate(code, key);
      assert.equal(typeof text, "string");
      assert.ok(text.trim().length > 0, `${code}.${key}`);
    }
  }
});

test("new keys are translated per language (not copied from English) outside en", () => {
  for (const code of locale.locales.filter(code => code !== "en")) {
    for (const key of ["featurePreparing", "offlineHint", "courtyardGoal", "limitedDecoration"]) {
      assert.notEqual(locale.translate(code, key), locale.translate("en", key), `${code}.${key}`);
    }
  }
});

test("featurePreparing is the neutral copy used by every gate key", () => {
  for (const code of locale.locales) {
    const neutral = locale.translate(code, "featurePreparing");
    for (const key of ["rankNeedsService", "giftNeedsHost", "adUnavailable"]) {
      assert.equal(locale.translate(code, key), neutral, `${code}.${key}`);
    }
  }
  assert.equal(locale.translate("zh", "featurePreparing"), "功能准备中");
});

test("old English keys are still present", () => {
  for (const key of ["activities", "tasks", "claim", "claimed", "courtyardProjects", "projectCost", "projectRegion",
    "renovationReward", "rewardReload", "saveConflict", "selectFlag", "you", "weeklyOrders"]) {
    assert.doesNotThrow(() => locale.translate("en", key), key);
  }
});

const forbidden = [/not connected/i, /unavailable/i, /open in the aha/i, /\bAHA\b/i, /\bbot\b/i, /\bfake\b/i,
  /\bdummy\b/i, /\bvirtual\b/i, /simulat/i, /机器人/, /模拟/, /虚拟/];

test("no locale string contains forbidden availability or host wording", () => {
  for (const code of locale.locales) {
    for (const key of Object.keys(locale.messages.en)) {
      const text = locale.translate(code, key);
      for (const pattern of forbidden) assert.doesNotMatch(text, pattern, `${code}.${key}: ${text}`);
    }
  }
});

test("source scan: locale.js and overlay_translations.js have no forbidden wording", async () => {
  for (const file of ["../game/live-ops/locale.js", "../game/live-ops/overlay_translations.js", "../game/live-ops/online-service.js"]) {
    const source = await read(file);
    // Unicode-aware word match so Portuguese "botão" is not mistaken for the English word "bot".
    for (const pattern of [/not connected/i, /Open in the AHA/i, /AHA app/i, /(?<![\p{L}\p{N}])bot(?![\p{L}\p{N}])/iu,
      /Temporarily unavailable/i, /Ad unavailable/i, /Leaderboard service/i]) {
      const hit = source.match(pattern);
      assert.ok(!hit, `${file} ${pattern} near: ${hit ? source.slice(Math.max(0, hit.index - 40), hit.index + 60) : ""}`);
    }
  }
});

test("rank opponents keep in-game character names", async () => {
  const source = await read("../game/live-ops/activities.js");
  for (const name of ["Ayesha", "Tunde", "Sana", "Ngozi", "Imran", "Wanjiru", "Rohit", "Chidi", "Farhana", "Amani"]) {
    assert.ok(source.includes(`"${name}"`), name);
  }
  assert.doesNotMatch(source, /\b(bot|dummy|fake|virtual)\b/i);
});
