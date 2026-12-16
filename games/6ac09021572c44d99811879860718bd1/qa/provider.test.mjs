// A05: the shipped in-game reward mirror (patches/provider.js.txt) is exercised as the module
// that actually gets packaged, not a copy. It has no imports, so it can be loaded straight from
// its own text into a stubbed window and driven through the shell postMessage contract.

import test from "node:test";
import assert from "node:assert/strict";
import {readFile, writeFile, mkdtemp} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

const source = await readFile(new URL("../patches/provider.js.txt", import.meta.url), "utf8");
const dir = await mkdtemp(join(tmpdir(), "tnt-provider-"));
const copy = join(dir, "provider.mjs");
await writeFile(copy, source, "utf8");
let instance = 0;

// No snapshot is delivered by boot(): the first tnt:state a run sees is the one that decides whether
// the whole session is free, so each test has to publish it deliberately. A query string gives every
// boot its own module instance, so one test cannot leak its module state into the next.
function shell() {
  const outbox = [];
  const handlers = [];
  const parent = {postMessage: message => outbox.push(message)};
  const win = {
    parent,
    addEventListener: (type, fn) => { if (type === "message") handlers.push(fn) },
    postMessage: message => outbox.push(message)
  };
  globalThis.window = win;
  const deliver = (data, from = parent) => handlers.forEach(fn => fn({source: from, data}));
  const load = () => import(`${pathToFileURL(copy).href}?boot=${++instance}`);
  return {outbox, deliver, load, parent, win};
}

test("A05: with no host the game is free and never asks for a rewarded break", async () => {
  const s = shell();
  const mod = await s.load();
  s.deliver({type: "tnt:state", mode: "standalone", online: "unknown", activity: "unavailable", ads: "unavailable", free: true, freeReason: "no-host", language: null});
  assert.equal(mod.provider, false);
  const snap = mod.snapshot();
  assert.equal(snap.mode, "standalone");
  assert.equal(snap.free, true);
  assert.equal(await mod.request(), false);
  // only the handshake is posted, no reward request
  assert.deepEqual(s.outbox.filter(m => m.type === "tnt:reward-request"), []);
  assert.equal(s.outbox[0].type, "tnt:hello");
});

test("A05: a ready host flips the capability on and a single reward round trip settles once", async () => {
  const s = shell();
  const mod = await s.load();
  s.deliver({type: "tnt:state", mode: "host", online: "online", activity: "verified", ads: "ready", free: false, freeReason: "host", language: "de"});
  assert.equal(mod.provider, true);
  assert.equal(mod.snapshot().language, "de");
  const pending = mod.request();
  const ask = s.outbox.filter(m => m.type === "tnt:reward-request").at(-1);
  assert.ok(ask && ask.id, "the shell is asked with a request id");
  s.deliver({type: "tnt:reward-result", id: ask.id, ok: true});
  s.deliver({type: "tnt:reward-result", id: ask.id, ok: false});   // a late second answer is ignored
  assert.equal(await pending, true);
  assert.equal(await mod.request(null, 30), false, "an unanswered break resolves false");
});

test("A05: a failed or unanswered break resolves false and never rewrites the HUD capability", async () => {
  const s = shell();
  const mod = await s.load();
  s.deliver({type: "tnt:state", mode: "host", online: "offline", activity: "rejected", ads: "ready", free: false, freeReason: "host", language: null});
  const failed = mod.request();
  s.deliver({type: "tnt:reward-result", id: s.outbox.at(-1).id, ok: false});
  assert.equal(await failed, false);
  const timedOut = mod.request(null, 40);
  assert.equal(await timedOut, false);
  assert.equal(mod.provider, true, "a failed break does not disable the route");
});

test("A05: a break that started free stays free even if the SDK shows up later", async () => {
  const s = shell();
  const mod = await s.load();
  s.deliver({type: "tnt:state", mode: "standalone", online: "unknown", activity: "unavailable", ads: "unavailable", free: true, freeReason: "no-host", language: null});
  s.deliver({type: "tnt:state", mode: "host", online: "online", activity: "verified", ads: "ready", free: false, freeReason: "host", language: null});
  assert.equal(mod.provider, false, "a late SDK cannot turn the run's FREE into an ad");
  assert.equal(await mod.request(), false);
});

test("A05: messages from any window other than the shell are ignored", async () => {
  const s = shell();
  const mod = await s.load();
  s.deliver({type: "tnt:state", mode: "host", online: "online", activity: "verified", ads: "ready", free: false, freeReason: "host", language: null}, {postMessage() {}});
  assert.equal(mod.provider, false, "a foreign snapshot cannot publish capabilities");
  s.deliver({type: "tnt:state", mode: "host", online: "online", activity: "verified", ads: "ready", free: false, freeReason: "host", language: null});
  assert.equal(mod.provider, true, "only the real shell can publish a snapshot");
});
