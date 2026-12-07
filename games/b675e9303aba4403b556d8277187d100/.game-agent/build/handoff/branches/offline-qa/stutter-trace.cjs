#!/usr/bin/env node
"use strict";
/**
 * Segmented stutter trace for Harvest 93047.
 *
 * Reproduces and attributes the mild stutter reported in real play, WITHOUT
 * assuming a cause. Segments in one session, same route and canvas:
 *   idle -> straight-line -> harvest-start -> continuous-harvest -> cargo-growth
 *
 * Per segment it records effective frames, frame-time p50/p95/p99, long-frame
 * frequency, GL draw calls, and (for the harvest window) a CDP CPU profile whose
 * top self-time functions are the attribution evidence.
 *
 * It also runs a v157 mid-crop rendering A/B: the stubble/crop instance mesh and
 * the cargo mesh are hidden via `enabled = false` INSIDE THE PAGE ONLY, and the
 * same harvest segments are re-measured. Real harvest and cargo counters are never
 * touched - the vehicle keeps cutting and the hopper keeps filling.
 *
 *   node qa/stutter-trace.cjs --zip <zip> --label <name> --port 8961 [--expect-sha <sha>]
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { readZip } = require("../tools/lib/zip.cjs");

const args = {};
// Valued and valueless flags: a following "--x" means the current flag is boolean.
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) continue;
  const k = a.slice(2);
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) args[k] = true;
  else { args[k] = v; i++; }
}

const HERE = __dirname;
const ROOT = path.join(HERE, "..");
const ZIP = path.resolve(args.zip);
const LABEL = args.label ?? path.basename(ZIP).replace(/\.zip$/, "");
const PORT = Number(args.port ?? 0);
const EXPECT_SHA = args["expect-sha"] ?? null;
const PLAYWRIGHT = args.playwright ?? "C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright";
const OUT = path.resolve(args.out ?? path.join(HERE, "evidence"));
// Rendering mode. "software" is the original SwiftShader mode and stays the
// default so previous results remain replayable; "gpu" is the hardware path
// verified with the bundled Playwright Edge on this machine.
const MODE = args.gpu !== undefined || args.mode === "gpu" ? "gpu" : "software";
const GPU_ARGS = ["--enable-gpu", "--use-angle=d3d11", "--disable-background-networking", "--enable-precise-memory-info"];
const SOFTWARE_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-networking", "--enable-precise-memory-info", "--js-flags=--expose-gc"];
const [VW, VH] = (args.viewport ?? "1280x800").split("x").map(Number);
const { chromium } = require(PLAYWRIGHT);
const MIME = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".wasm": "application/wasm", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg", ".glb": "model/gltf-binary", ".svg": "image/svg+xml" };
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");

const POSE = () => {
  const c = window.CarMovement?.instance, t = window.Trunk?.instance, g = window.GameManager?.instance;
  if (!c) return null;
  const p = c.entity.getPosition(), f = c.entity.forward;
  return { x: +p.x.toFixed(3), z: +p.z.toFixed(3), vx: -f.x, vz: -f.z, cargo: t?.current ?? null, capacity: t?.max_capacity ?? null, money: g?.money ?? null, cutter: window.Cutter?.instance?.is_down ?? null };
};
const GRAPHICS = () => {
  const app = window.pc?.Application?.getApplication?.();
  const gl = app?.graphicsDevice?.gl;
  const dbg = gl && gl.getExtension("WEBGL_debug_renderer_info");
  const cv = app?.graphicsDevice?.canvas;
  const r = cv ? cv.getBoundingClientRect() : null;
  return {
    version: gl ? gl.getParameter(gl.VERSION) : null,
    vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
    dpr: window.devicePixelRatio,
    cssViewport: { innerW: window.innerWidth, innerH: window.innerHeight },
    // CSS box vs drawing buffer are different things and must not be conflated.
    cssCanvasRect: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
    backingStore: cv ? { w: cv.width, h: cv.height } : null,
  };
};
/** Wheel dust / cutter particle systems, for the start-stop cost A/B. */
const PARTICLES = () => {
  const app = window.pc?.Application?.getApplication?.();
  const out = [];
  app.root.forEach?.((n) => {
    const ps = n.particlesystem;
    if (ps || /dust|trail|particle|chaff|spray|smoke/i.test(n.name)) {
      out.push({ name: n.path ?? n.name, guid: n.getGuid?.() ?? null, hasPS: !!ps, enabled: n.enabled !== false, playing: ps ? ps.playing !== false : null, rate: ps?.rate ?? null, numParticles: ps ? (ps.numParticles ?? ps.particles?.length ?? null) : null });
    }
  });
  return { count: out.length, withParticleSystem: out.filter((o) => o.hasPS).length, list: out.slice(0, 12) };
};
const SET_PARTICLES = (on) => {
  const app = window.pc?.Application?.getApplication?.();
  let n = 0;
  app.root.forEach?.((e) => {
    if (e.particlesystem) { if (on) { try { e.particlesystem.reset?.(); e.particlesystem.play?.(); } catch {} } else { try { e.particlesystem.stop?.(); } catch {} } e.enabled = on; n++; }
  });
  return n;
};
/** Crop/stubble + cargo meshes, for the mid-crop A/B (page-local only). */
const MIDCROP = () => {
  const app = window.pc?.Application?.getApplication?.();
  const out = { stubble: [], cargo: [], harvest: [] };
  app.root.forEach?.((n) => {
    if (/stubble|residue|chaff/i.test(n.name) && n.render) out.stubble.push({ name: n.path ?? n.name, guid: n.getGuid?.() ?? null, enabled: n.enabled !== false });
    if (/^(pile|cargo|hopper)$/i.test(n.name) && n.render) out.cargo.push({ name: n.path ?? n.name, guid: n.getGuid?.() ?? null, enabled: n.enabled !== false });
    if (/^harvest/i.test(n.name) && n.render) out.harvest.push({ name: n.path ?? n.name, guid: n.getGuid?.() ?? null, enabled: n.enabled !== false });
  });
  return { counts: { stubble: out.stubble.length, cargo: out.cargo.length, harvest: out.harvest.length }, sample: { stubble: out.stubble.slice(0, 3), cargo: out.cargo.slice(0, 3), harvest: out.harvest.slice(0, 3) } };
};
const SET_MIDCROP = (on) => {
  const app = window.pc?.Application?.getApplication?.();
  let n = 0;
  app.root.forEach?.((e) => {
    if (/stubble|residue|chaff/i.test(e.name) && e.render) { e.enabled = on; n++; }
    if (/^(pile|cargo|hopper)$/i.test(e.name) && e.render) { e.enabled = on; n++; }
    if (/^harvest/i.test(e.name) && e.render) { e.enabled = on; n++; }
  });
  return n;
};

(async () => {
  const zipBuf = fs.readFileSync(ZIP);
  const zipSha = sha256(zipBuf);
  if (EXPECT_SHA && zipSha !== EXPECT_SHA) throw new Error(`ZIP SHA mismatch: expected ${EXPECT_SHA}, got ${zipSha}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "harvest-stutter-"));
  for (const e of readZip(zipBuf)) { if (e.path.endsWith("/")) continue; const abs = path.join(tmp, e.path); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, e.data); }

  const server = http.createServer((req, res) => {
    try {
      const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const abs = path.resolve(tmp, `.${rel === "/" ? "/index.html" : rel}`);
      if (!abs.startsWith(tmp + path.sep)) return res.writeHead(403).end();
      const body = fs.readFileSync(abs);
      res.writeHead(200, { "Content-Type": MIME[path.extname(abs).toLowerCase()] ?? "application/octet-stream", "Content-Length": body.length, "Cache-Control": "no-store" });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(PORT || 0, "127.0.0.1", r));
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const logLines = [];
  const log = (s) => { logLines.push(`${new Date().toISOString()} ${s}`); console.log(s); };
  log(`serving ${path.basename(ZIP)} on ${origin} (independent port, isolated context)`);

  const browser = await chromium.launch({ channel: "msedge", headless: true, args: MODE === "gpu" ? GPU_ARGS : SOFTWARE_ARGS });
  log(`render mode: ${MODE}  args: ${JSON.stringify(MODE === "gpu" ? GPU_ARGS : SOFTWARE_ARGS)}`);
  // Isolated storage so no real save is touched.
  // Mobile-emulating context for a phone-sized CSS viewport, matching the pack's
  // own qa/garage/check-commerce.cjs (390x844 + isMobile + hasTouch).
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, serviceWorkers: "block", deviceScaleFactor: Number(args.dpr ?? 1), isMobile: VW < 500, hasTouch: VW < 500 });
  await ctx.addInitScript(() => {
    try {
      window.__glCounts = { draw: 0, frames: 0 };
      const wrap = (p) => { if (!p) return; for (const fn of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) { const o = p[fn]; if (typeof o !== "function") continue; p[fn] = function (...a) { window.__glCounts.draw++; return o.apply(this, a); }; } };
      wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
      wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = function (cb) { return raf((t) => { window.__glCounts.frames++; return cb(t); }); };
      window.__glReset = () => { window.__glCounts.draw = 0; window.__glCounts.frames = 0; };
    } catch {}
  });
  await ctx.route("**/*", (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort("internetdisconnected")));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
  const cdp = await ctx.newCDPSession(page);

  const t0 = Date.now();
  await page.goto(`${origin}/game/index.html`, { waitUntil: "load", timeout: 40000 });
  let frame = null;
  while (Date.now() - t0 < 45000 && !frame) { for (const f of page.frames()) if (await f.evaluate(() => !!window.CarMovement?.instance && !!window.GameManager?.instance).catch(() => false)) { frame = f; break; } if (!frame) await page.waitForTimeout(120); }
  if (!frame) throw new Error("gameplay frame not initialised");
  { let prev = await frame.evaluate(() => window.pc?.Application?.getApplication?.()?.frame ?? -1).catch(() => -1); const w = Date.now(); let tick = false; while (Date.now() - w < 30000 && !tick) { await page.waitForTimeout(300); const now = await frame.evaluate(() => window.pc?.Application?.getApplication?.()?.frame ?? -1).catch(() => -1); if (prev >= 0 && now > prev) tick = true; else prev = now; } }
  const startup = { readyMs: Date.now() - t0 };
  const graphics = await frame.evaluate(GRAPHICS);
  log(`renderer: ${graphics.renderer} | dpr ${graphics.dpr} | css viewport ${graphics.cssViewport?.innerW}x${graphics.cssViewport?.innerH} | css canvas ${graphics.cssCanvasRect?.w}x${graphics.cssCanvasRect?.h} | backing ${graphics.backingStore?.w}x${graphics.backingStore?.h} | ready ${startup.readyMs} ms`);

  const rep = {
    schema: "harvest-93047-stutter-trace/1", label: LABEL, generatedAt: new Date().toISOString(),
    subject: { zip: ZIP, zipSha256: zipSha, expectShaMatched: EXPECT_SHA ? zipSha === EXPECT_SHA : null, servedPort: port },
    environment: { renderMode: MODE, launchArgs: MODE === "gpu" ? GPU_ARGS : SOFTWARE_ARGS, renderer: graphics.renderer, isSoftware: /swiftshader|software|llvmpipe/i.test(String(graphics.renderer)), dpr: graphics.dpr, cssViewport: graphics.cssViewport, cssCanvasRect: graphics.cssCanvasRect, backingStore: graphics.backingStore, requestedViewport: `${VW}x${VH}`, note: "desktop experiment. CSS viewport, DPR and drawing-buffer size are recorded separately; desktop GPU numbers are listed SEPARATELY from any real device or host result." },
    startup, midCrop: null, segments: {}, cpuProfile: null, ab: null, errors,
  };

  // per-frame sampler that pushes deltas into a page-side buffer
  const START = () => { window.__ft = []; let last = performance.now(), stop = false; const tick = () => { const n = performance.now(); window.__ft.push(+(n - last).toFixed(2)); last = n; if (!stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick); window.__ftStop = () => { stop = true; const a = window.__ft.slice(); return a; }; return true; };
  const STOP = () => (window.__ftStop ? window.__ftStop() : []);
  const stats = (a) => {
    if (!a || !a.length) return null;
    const s = a.slice().sort((x, y) => x - y);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
    const median = q(0.5);
    return { frames: a.length, avgMs: +(a.reduce((n, v) => n + v, 0) / a.length).toFixed(2), p50: +median.toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), maxMs: +s[s.length - 1].toFixed(2), fps: +(1000 / (a.reduce((n, v) => n + v, 0) / a.length)).toFixed(1), longFrames: a.filter((v) => v > median * 2).length, longFramePct: +((100 * a.filter((v) => v > median * 2).length) / a.length).toFixed(1), longFrameOver16ms: a.filter((v) => v > 16.7).length, longFrameOver33ms: a.filter((v) => v > 33.4).length, longFrameOver50ms: a.filter((v) => v > 50).length };
  };

  const key = async (k, ms) => { await page.keyboard.down(k); await page.waitForTimeout(ms); await page.keyboard.up(k); };
  const go = async (x, z, radius, stopAtFull = false) => {
    let stuck = 0, last = null, rec = 0;
    for (let s = 0; s < 40; s++) {
      const st = await frame.evaluate(POSE); if (!st) return false;
      const d = Math.hypot(st.x - x, st.z - z);
      if (d <= radius || (stopAtFull && st.cargo >= st.capacity)) return true;
      if (last && Math.hypot(st.x - last.x, st.z - last.z) < 0.12) stuck++; else stuck = 0;
      last = { x: st.x, z: st.z };
      if (stuck >= 3) { await key("s", 700); await key(rec++ % 2 ? "a" : "d", 500); stuck = 0; last = null; continue; }
      const a = Math.atan2(z - st.z, x - st.x) - Math.atan2(st.vz, st.vx);
      const delta = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(delta) > 0.23) await key(delta < 0 ? "a" : "d", Math.min(600, Math.max(65, Math.round(Math.abs(delta) * 620))));
      else await key("w", Math.min(1700, Math.max(300, Math.round((d - radius / 2) * 134))));
      await page.waitForTimeout(90);
    }
    return false;
  };
  const gld = async (ms) => { await frame.evaluate(() => window.__glReset && window.__glReset()).catch(() => {}); await page.waitForTimeout(ms); const c = await frame.evaluate(() => window.__glCounts ?? null).catch(() => null); return c ? { drawCalls: c.draw, frames: c.frames, perFrame: c.frames ? +(c.draw / c.frames).toFixed(2) : null } : null; };

  // discover the field so no hardcoded waypoints are used
  const plots = await frame.evaluate(() => {
    const app = window.pc?.Application?.getApplication?.(); const out = [];
    app.root.forEach?.((n) => { const s = n.script; if (s && (s.harvest || s.plotField)) { const p = n.getPosition(), sc = n.getLocalScale(); out.push({ name: n.name, at: [+p.x.toFixed(2), +p.z.toFixed(2)], scale: [+sc.x.toFixed(1), +sc.z.toFixed(1)], area: +(sc.x * sc.z).toFixed(0) }); } });
    return out.sort((a, b) => b.area - a.area).slice(0, 3);
  });
  rep.field = plots[0] ?? null;
  rep.midCrop = await frame.evaluate(MIDCROP);
  log(`field: ${JSON.stringify(rep.field)}  midcrop counts: ${JSON.stringify(rep.midCrop.counts)}`);

  const runSegment = async (name, fn, ms) => {
    await frame.evaluate(START);
    const c0 = await frame.evaluate(POSE);
    const p = cdp.send("Profiler.enable").then(() => cdp.send("Profiler.setSamplingInterval", { interval: 250 })).then(() => cdp.send("Profiler.start")).catch(() => null);
    await p;
    await fn(ms);
    const a = await frame.evaluate(STOP);
    const prof = await cdp.send("Profiler.stop").then((r) => r.profile).catch(() => null);
    const c1 = await frame.evaluate(POSE);
    const g = await gld(600);
    const seg = { name, stats: stats(a), drawCalls: g, cargoBefore: c0?.cargo ?? null, cargoAfter: c1?.cargo ?? null, cutterDown: c0?.cutter ?? null, cpuTop: topSelf(prof) };
    rep.segments[name] = seg;
    log(`${name.padEnd(20)} frames=${seg.stats?.frames} p50=${seg.stats?.p50} p95=${seg.stats?.p95} p99=${seg.stats?.p99} long>${seg.stats ? Math.round(seg.stats.p50 * 2) : "?"}ms=${seg.stats?.longFrames}(${seg.stats?.longFramePct}%) draw=${g?.perFrame}/f cargo ${seg.cargoBefore}->${seg.cargoAfter} top=${seg.cpuTop?.[0]?.fn ?? "-"} ${seg.cpuTop?.[0]?.pct ?? ""}%`);
    return seg;
  };
  function topSelf(prof) {
    if (!prof || !prof.nodes) return null;
    const byId = new Map(prof.nodes.map((n) => [n.id, n]));
    const self = new Map();
    const total = prof.samples?.length ?? 0;
    for (const id of prof.samples ?? []) self.set(id, (self.get(id) ?? 0) + 1);
    return [...self.entries()].map(([id, c]) => { const n = byId.get(id); const f = n?.callFrame ?? {}; return { fn: f.functionName || "(anonymous)", url: (f.url || "").split("/").pop(), line: f.lineNumber, pct: total ? +((100 * c) / total).toFixed(1) : 0 }; })
      .filter((x) => x.fn !== "(anonymous)" || x.url)
      .sort((a, b) => b.pct - a.pct).slice(0, 12);
  }

  const plot = plots[0];
  // ---- A: baseline (mid-crop rendering ON)
  await runSegment("idle", async (ms) => { await page.waitForTimeout(ms); }, 3000);
  await runSegment("straight-line", async (ms) => { await key("w", ms); }, 3000);
  if (plot) {
    await go(plot.at[0], plot.at[1], Math.max(3, Math.min(8, plot.scale[0] / 8)));
    await runSegment("harvest-start", async (ms) => { await key("w", ms); }, 3000);
    await runSegment("continuous-harvest", async (ms) => {
      const t = Date.now();
      while (Date.now() - t < ms) { await go(plot.at[0] + (Math.random() * 2 - 1) * plot.scale[0] / 3, plot.at[1] + (Math.random() * 2 - 1) * plot.scale[1] / 3, 4, true); }
    }, 9000);
    await runSegment("cargo-growth", async (ms) => { await key("w", ms); }, 3000);
  }

  // ---- B: same segments with mid-crop rendering hidden in-page
  const hidden = await frame.evaluate(SET_MIDCROP, false);
  log(`A/B: mid-crop rendering nodes hidden = ${hidden} (page-local only; harvest/cargo counters untouched)`);
  await runSegment("B-idle", async (ms) => { await page.waitForTimeout(ms); }, 3000);
  await runSegment("B-straight-line", async (ms) => { await key("w", ms); }, 3000);
  if (plot) {
    await runSegment("B-harvest-start", async (ms) => { await key("w", ms); }, 3000);
    await runSegment("B-continuous-harvest", async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { await go(plot.at[0] + (Math.random() * 2 - 1) * plot.scale[0] / 3, plot.at[1] + (Math.random() * 2 - 1) * plot.scale[1] / 3, 4, true); } }, 9000);
  }
  await frame.evaluate(SET_MIDCROP, true);

  // ---- C: particle (wheel dust / cutter) start-stop cost
  rep.particles = await frame.evaluate(PARTICLES).catch(() => null);
  log(`particles: count=${rep.particles?.count} withParticleSystem=${rep.particles?.withParticleSystem} ${JSON.stringify(rep.particles?.list?.slice(0, 4) ?? [])}`);
  if (plot) {
    await runSegment("C-harvest-particles-on", async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { await go(plot.at[0] + (Math.random() * 2 - 1) * plot.scale[0] / 3, plot.at[1] + (Math.random() * 2 - 1) * plot.scale[1] / 3, 4, true); } }, 9000);
    const stopped = await frame.evaluate(SET_PARTICLES, false);
    log(`particle A/B: stopped/disabled ${stopped} particle systems (page-local)`);
    await runSegment("C-harvest-particles-off", async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { await go(plot.at[0] + (Math.random() * 2 - 1) * plot.scale[0] / 3, plot.at[1] + (Math.random() * 2 - 1) * plot.scale[1] / 3, 4, true); } }, 9000);
    await frame.evaluate(SET_PARTICLES, true);
    rep.particleAB = { toggledNodes: stopped, on: rep.segments["C-harvest-particles-on"]?.stats ?? null, off: rep.segments["C-harvest-particles-off"]?.stats ?? null };
  }

  // ---- D: later-state passes, repeated as the work order asks
  await runSegment("fill-to-full", async () => {
    const rows = [[-43, -1, 4], [-56, -1, 4], [-56, -53, 4], [-66, -53, 4], [-66, -1, 4], [-32, -1, 4]];
    for (const [x, z, r] of rows) { await go(x, z, r, true); const st = await frame.evaluate(POSE); if (st && st.cargo >= st.capacity) break; }
  }, 100);
  const fullState = await frame.evaluate(POSE);
  rep.fullHopper = { cargo: fullState?.cargo ?? null, capacity: fullState?.capacity ?? null, cutterDown: fullState?.cutter ?? null };
  log(`full hopper: cargo=${rep.fullHopper.cargo}/${rep.fullHopper.capacity} cutterDown=${rep.fullHopper.cutterDown}`);
  await runSegment("unload", async () => {
    for (const [x, z, r] of [[-40, -86, 4], [-20, -66, 7], [35, -87, 4]]) { for (let i = 0; i < 3; i++) if (await go(x, z, r)) break; }
    await page.waitForTimeout(1500);
  }, 100);
  const afterUnload = await frame.evaluate(POSE);
  rep.unload = { cargo: afterUnload?.cargo ?? null, money: afterUnload?.money ?? null };
  log(`unload: cargo=${rep.unload.cargo} money=${rep.unload.money}`);
  await runSegment("popup-first-open", async () => {
    await frame.evaluate(() => { const e = document.querySelector(".harvest-g4 .g4-entry"); if (e) e.click(); }).catch(() => {});
    await page.waitForTimeout(1800);
  }, 100);

  await ctx.close(); await browser.close(); server.close();

  const S = rep.segments;
  const pair = (a, b) => (S[a]?.stats && S[b]?.stats ? { on: { p50: S[a].stats.p50, p95: S[a].stats.p95, p99: S[a].stats.p99, longPct: S[a].stats.longFramePct, draw: S[a].drawCalls?.perFrame }, off: { p50: S[b].stats.p50, p95: S[b].stats.p95, p99: S[b].stats.p99, longPct: S[b].stats.longFramePct, draw: S[b].drawCalls?.perFrame } } : null);
  rep.ab = { hiddenNodes: hidden, continuousHarvest: pair("continuous-harvest", "B-continuous-harvest"), harvestStart: pair("harvest-start", "B-harvest-start"), straightLine: pair("straight-line", "B-straight-line") };
  rep.verdict = {
    stutterObserved: Object.values(S).some((s) => s.stats && s.stats.longFramePct > 10),
    midCropTogglesFrameTime: !!(rep.ab.continuousHarvest && Math.abs(rep.ab.continuousHarvest.on.p95 - rep.ab.continuousHarvest.off.p95) > 0.15 * rep.ab.continuousHarvest.on.p95),
    hottestSuspects: Object.entries(S).filter(([k]) => !k.startsWith("B-")).map(([k, v]) => ({ segment: k, top: (v.cpuTop ?? []).slice(0, 3) })),
    softwareWebglOnly: true,
    notVerified: ["real AHA host", "2-3 GB real device", "hardware GPU"],
  };
  fs.mkdirSync(OUT, { recursive: true });
  const jf = path.join(OUT, `stutter-trace-${LABEL}.json`);
  fs.writeFileSync(jf, `${JSON.stringify(rep, null, 2)}\n`);
  fs.writeFileSync(path.join(OUT, `stutter-trace-${LABEL}.log`), `${logLines.join("\n")}\n`);
  console.log("");
  console.log(`AB continuous-harvest: ${JSON.stringify(rep.ab.continuousHarvest)}`);
  console.log(`midCropTogglesFrameTime=${rep.verdict.midCropTogglesFrameTime}  stutterObserved=${rep.verdict.stutterObserved}`);
  console.log(`report ${jf}`);
})().catch((e) => { console.error(`stutter-trace: ${e.message}`); process.exitCode = 1; });
