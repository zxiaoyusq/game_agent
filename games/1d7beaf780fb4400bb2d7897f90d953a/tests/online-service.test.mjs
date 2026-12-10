import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const service = require("../game/live-ops/online-service.js");

function harness({online = true, ok = true, throws = false} = {}) {
  const state = {online, ok, throws, time: 0, urls: []};
  const api = service.create({
    isOnline: () => state.online,
    probe: async url => {
      state.urls.push(url);
      if (state.throws) throw new TypeError("network");
      return {ok: state.ok};
    },
    url: "live-ops/online-service.js",
    now: () => state.time,
  });
  return {state, api};
}

test("offline never probes and reports offline for every feature", async () => {
  const {api} = harness({online: false});
  for (const kind of ["rank", "gift", "album", "ad"]) assert.equal(await api.status(kind), "offline");
  assert.equal(api.probes, 0);
  assert.equal(api.peek(), "offline");
});

test("online with a good same-origin probe is ready", async () => {
  const {api, state} = harness();
  assert.equal(await api.status("rank"), "ready");
  assert.deepEqual(state.urls, ["live-ops/online-service.js"]);
});

test("online with a failing probe is preparing (HTTP error and network error)", async () => {
  assert.equal(await harness({ok: false}).api.check(), "preparing");
  assert.equal(await harness({throws: true}).api.check(), "preparing");
});

test("result is cached for 60 seconds, then probed again", async () => {
  const {api, state} = harness();
  await api.check();
  state.time = 59999;
  await api.check();
  assert.equal(api.probes, 1);
  state.time = 60000;
  await api.check();
  assert.equal(api.probes, 2);
});

test("concurrent callers for different features share one probe", async () => {
  const {api} = harness();
  const results = await Promise.all(["rank", "gift", "album", "ad"].map(kind => api.status(kind)));
  assert.deepEqual(results, ["ready", "ready", "ready", "ready"]);
  assert.equal(api.probes, 1);
});

test("invalidate (online/offline events) forces a new probe", async () => {
  const {api, state} = harness();
  await api.check();
  api.invalidate();
  assert.equal(api.peek(), null);
  state.ok = false;
  assert.equal(await api.check(), "preparing");
  assert.equal(api.probes, 2);
});

test("going offline overrides a cached ready result", async () => {
  const {api, state} = harness();
  await api.check();
  state.online = false;
  assert.equal(await api.check(), "offline");
  assert.equal(api.peek(), "offline");
});

test("unknown feature kinds are rejected", () => {
  assert.throws(() => harness().api.status("host"), RangeError);
});

test("service never inspects the AHA host", async () => {
  const {readFile} = await import("node:fs/promises");
  const source = await readFile(new URL("../game/live-ops/online-service.js", import.meta.url), "utf8");
  assert.equal(/a_bridge|AHA|bridgeCore/.test(source), false);
});
