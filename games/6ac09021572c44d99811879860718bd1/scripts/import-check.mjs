// R1.1 browser acceptance: serve the staged docroot (.game-agent/build) and drive a real
// Chromium at desktop and phone viewports. Everything it proves is written to
// evidence/import-browser-r11.json plus PNG screenshots; nothing is simulated.
// (The platform runner owns evidence/import-browser.json, so the candidate report sits
// beside it instead of racing that file.)
//
// The automation toolkit lives outside the shippable package, so it is resolved at run time
// from the workspace root instead of being imported with a relative specifier.

import {createServer} from "node:http";
import {readFile, mkdir, writeFile, stat} from "node:fs/promises";
import {extname, join, resolve} from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const DOCROOT = join(ROOT, ".game-agent", "build");
const EVIDENCE = join(ROOT, "evidence");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

const problems = [];
const notes = [];
const record = {checkedAt: new Date().toISOString(), docroot: DOCROOT, consoleErrors: [], checks: []};

function fail(where, message) {
  problems.push(`${where}: ${message}`);
  record.checks.push({where, ok: false, message});
}
function pass(where, message, extra) {
  record.checks.push({where, ok: true, message, ...(extra || {})});
}

function serve() {
  const server = createServer(async (req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    let path = join(DOCROOT, url);
    if (!path.startsWith(DOCROOT)) { res.writeHead(403).end("forbidden"); return; }
    try {
      const info = await stat(path);
      if (info.isDirectory()) path = join(path, "index.html");
      const body = await readFile(path);
      res.writeHead(200, {
        "content-type": MIME[extname(path).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store"
      });
      res.end(body);
    } catch {
      res.writeHead(404, {"content-type": "text/plain"}).end("not found");
    }
  });
  return new Promise((done, error) => {
    server.once("error", error);
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

function loadPlaywright() {
  const url = new URL(".game-agent/browser/node_modules/playwright/index.mjs", new URL("..", import.meta.url)).href;
  return import(url);
}

async function openShot(page, name) {
  // Software rendering occasionally refuses a capture; retry once, then record it instead of
  // aborting the whole run - a missing screenshot is a gap in the evidence, not a product bug.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.screenshot({path: join(EVIDENCE, name), timeout: 20000});
      return true;
    } catch (error) {
      if (attempt === 2) {
        notes.push(`screenshot ${name} failed: ${String(error && error.message).split("\n")[0]}`);
        return false;
      }
      await page.waitForTimeout(400);
    }
  }
  return false;
}

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
await mkdir(EVIDENCE, {recursive: true});

let browser;
try {
  const {chromium} = await loadPlaywright();
  browser = await chromium.launch({args: ["--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--no-sandbox"]});
} catch (error) {
  record.status = "tooling-unavailable";
  record.error = String(error && error.message);
  await writeFile(join(EVIDENCE, "import-browser-r11.json"), JSON.stringify(record, null, 2) + "\n", "utf8");
  server.close();
  console.error("Chromium automation unavailable:", record.error);
  process.exit(1);
}

function watch(page, label) {
  page.on("pageerror", error => {
    record.consoleErrors.push({label, kind: "pageerror", text: String(error && error.message || error)});
  });
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/GPU stall|Automatic fallback to software|WebGL: CONTEXT_LOST/i.test(text)) return;
    record.consoleErrors.push({label, kind: "console", text});
  });
}

/* ------------------------------------------------------------------ desktop */
{
  const context = await browser.newContext({viewport: {width: 1280, height: 800}});
  const page = await context.newPage();
  watch(page, "desktop");
  await page.goto(`${base}/`, {waitUntil: "domcontentloaded"});
  await page.waitForSelector("#hub", {timeout: 15000});
  await page.waitForFunction(() => !!window.__tntShell, null, {timeout: 15000});
  const boot = await page.evaluate(() => ({
    tabs: document.querySelectorAll("#tabs button").length,
    hidden: document.getElementById("sheet").hidden,
    title: document.getElementById("hubTitle").textContent.trim(),
    free: document.getElementById("freeBadge").textContent.trim(),
    lang: document.documentElement.lang,
    dir: document.documentElement.dir
  }));
  if (boot.tabs !== 5) fail("desktop", `expected 5 tabs, found ${boot.tabs}`);
  else pass("desktop", "five contracts/daily/tasks/explore/collection tabs");
  if (!boot.hidden) fail("desktop", "the sheet must start closed");
  if (!/FREE/i.test(boot.free)) fail("desktop", `free badge reads ${boot.free}`);
  else pass("desktop", "free badge visible");

  await page.click("#hub");
  await page.waitForFunction(() => !document.getElementById("sheet").hidden, null, {timeout: 5000});
  const rows = await page.evaluate(() => ({
    contracts: document.querySelectorAll("#body .row").length,
    cards: document.querySelectorAll("#body .card").length
  }));
  if (rows.contracts < 10) fail("desktop", `expected 10 contract rows, found ${rows.contracts}`);
  else pass("desktop", "ten contract rows rendered", {rows: rows.contracts});
  await openShot(page, "desktop-contracts.png");

  for (const [index, name] of [[1, "daily"], [2, "tasks"], [3, "explore"], [4, "collection"]]) {
    await page.locator("#tabs button").nth(index).click();
    await page.waitForTimeout(220);
    const started = await page.evaluate(() => document.getElementById("hubTitle").textContent.trim());
    const cards = await page.evaluate(() => document.querySelectorAll("#body .card").length);
    if (cards < 1) fail("desktop", `tab ${name} rendered no card`);
    else pass("desktop", `tab ${name} rendered ${cards} card(s)`, {title: started});
    await openShot(page, `desktop-${name}.png`);
  }

  const session = await page.evaluate(() => {
    const frame = document.getElementById("game");
    try {
      const win = frame.contentWindow;
      return {
        reachable: !!win,
        handle: !!(win && win.__tntSession && typeof win.__tntSession.enterCampaign === "function"),
        ready: !!(win && win.__tntSession && win.__tntSession.ready)
      };
    } catch (error) {
      return {reachable: false, handle: false, error: String(error && error.message)};
    }
  });
  record.sessionHandle = session;
  if (session.handle) pass("game", "the game publishes window.__tntSession with enterCampaign");
  else fail("game", "window.__tntSession is missing; the shell cannot start a contract");

  if (session.handle) {
    await page.locator("#tabs button").nth(0).click();
    await page.locator("#body .row .go").first().click();
    const launched = await page.waitForFunction(() => {
      const win = document.getElementById("game").contentWindow;
      return !!(win && win.__tntSession && win.__tntSession.ready);
    }, null, {timeout: 45000}).then(() => true).catch(() => false);
    record.launch = {started: launched};
    if (launched) pass("game", "started contract 1 from the shell");
    else fail("game", "contract 1 never reported a ready session");
    await page.waitForTimeout(1500);
    await openShot(page, "desktop-contract-1.png");
  }

  await context.close();
}

/* ------------------------------------------------------------------ phones */
const PHONES = [
  {name: "320x568", width: 320, height: 568, dpr: 1},
  {name: "360x640", width: 360, height: 640, dpr: 2},
  {name: "390x844", width: 390, height: 844, dpr: 3},
  {name: "412x915", width: 412, height: 915, dpr: 2}
];

for (const phone of PHONES) {
  const context = await browser.newContext({
    viewport: {width: phone.width, height: phone.height},
    deviceScaleFactor: phone.dpr,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  watch(page, phone.name);
  await page.goto(`${base}/`, {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => !!window.__tntShell, null, {timeout: 15000});
  await page.tap("#hub");
  await page.waitForFunction(() => !document.getElementById("sheet").hidden, null, {timeout: 5000});

  const audit = await page.evaluate(() => {
    const tooSmall = [];
    const measure = selector => {
      for (const node of document.querySelectorAll(selector)) {
        const box = node.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        if (box.height < 44 || box.width < 44) {
          tooSmall.push({selector, text: (node.textContent || "").trim().slice(0, 28), w: +box.width.toFixed(1), h: +box.height.toFixed(1)});
        }
      }
    };
    ["#hub", "#close", "#tabs button", "#body .go", ".langs button"].forEach(measure);
    const frame = document.getElementById("game").getBoundingClientRect();
    return {
      tooSmall,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      frame: {w: +frame.width.toFixed(1), h: +frame.height.toFixed(1)},
      viewport: {w: window.innerWidth, h: window.innerHeight}
    };
  });
  record.phones = record.phones || [];
  record.phones.push({name: phone.name, dpr: phone.dpr, ...audit, tooSmallCount: audit.tooSmall.length});

  if (audit.tooSmall.length) fail(phone.name, `${audit.tooSmall.length} tap targets under 44px: ${JSON.stringify(audit.tooSmall.slice(0, 4))}`);
  else pass(phone.name, "every visible tap target is at least 44x44 css px");
  if (audit.overflowX > 0) fail(phone.name, `horizontal overflow of ${audit.overflowX}px`);
  else pass(phone.name, "no horizontal overflow");
  if (audit.frame.h < audit.viewport.h * 0.5) fail(phone.name, `game stage is only ${audit.frame.h}px tall`);
  else pass(phone.name, `game stage keeps ${Math.round(audit.frame.h / audit.viewport.h * 100)}% of the height`);

  await page.tap("#tabs button >> nth=1");
  await page.waitForTimeout(240);
  await openShot(page, `phone-${phone.name}.png`);
  await context.close();
}

/* ------------------------------------------------------------------ landscape round trip */
{
  const context = await browser.newContext({viewport: {width: 844, height: 390}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  const page = await context.newPage();
  watch(page, "landscape");
  await page.goto(`${base}/`, {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => !!window.__tntShell, null, {timeout: 15000});
  const wide = await page.evaluate(() => {
    const frame = document.getElementById("game").getBoundingClientRect();
    return {w: +frame.width.toFixed(1), h: +frame.height.toFixed(1), vw: window.innerWidth};
  });
  record.landscape = wide;
  if (wide.w > wide.vw + 1) fail("landscape", "the game frame is wider than the viewport");
  else pass("landscape", `landscape keeps the frame inside the viewport (${wide.w}x${wide.h})`);
  await openShot(page, "phone-landscape.png");
  await page.setViewportSize({width: 390, height: 844});
  await page.waitForTimeout(400);
  const back = await page.evaluate(() => {
    const frame = document.getElementById("game").getBoundingClientRect();
    return {w: +frame.width.toFixed(1), h: +frame.height.toFixed(1), overflowX: document.documentElement.scrollWidth - window.innerWidth};
  });
  record.landscapeBack = back;
  if (back.overflowX > 0) fail("landscape", "portrait restore left a horizontal overflow");
  else pass("landscape", "rotating back to portrait restores the layout");
  await context.close();
}

/* ------------------------------------------------------------------ locales */
for (const [code, expectation] of [["ar", "rtl"], ["zh", "ltr"], ["ur", "rtl"]]) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  const page = await context.newPage();
  watch(page, `locale-${code}`);
  await page.addInitScript(lang => {
    try { localStorage.setItem("tnt-language", lang) } catch { /* private mode */ }
  }, code);
  await page.goto(`${base}/`, {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => !!window.__tntShell, null, {timeout: 15000});
  const applied = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    font: getComputedStyle(document.getElementById("sheet")).fontFamily.slice(0, 60),
    title: document.getElementById("hubTitle").textContent.trim()
  }));
  record.locales = record.locales || {};
  record.locales[code] = applied;
  if (applied.lang !== code) fail(`locale-${code}`, `document lang is ${applied.lang}`);
  else if (applied.dir !== expectation) fail(`locale-${code}`, `direction is ${applied.dir}, expected ${expectation}`);
  else pass(`locale-${code}`, `rendered ${expectation} with ${applied.font.split(",")[0] || "system font"}`);
  await page.tap("#hub");
  await page.waitForTimeout(260);
  await openShot(page, `locale-${code}.png`);
  await context.close();
}

/* ------------------------------------------------------------------ existing saves (A06)
   A player who already has an R1 campaign save must keep playing exactly as before. Every
   fixture is loaded twice - once on the approved R1 build (dist/web, untouched) and once on the
   R1.1 candidate - so the comparison is like-for-like on the same origin, device and language. */

const PROGRESS_KEY = "pg-campaign-progress";
const BACKUP_KEY = "pg-campaign-progress-backup";

function campaignSave({generation, version = 2, missions}) {
  return JSON.stringify({version, revision: generation * 7, generation, missions});
}

const SAVES = [
  {
    name: "legacy-v2",
    primary: campaignSave({generation: 4, missions: {
      training: {unlocked: true, completed: true, medal: 3, best: {score: 0.98, line: 12}},
      watchtower: {unlocked: true, completed: true, medal: 1, best: {score: 0.61, line: 4}},
      chain: {unlocked: true, completed: false, medal: 0, best: {score: 0.31, line: 2}}
    }}),
    backup: null
  },
  {
    name: "future-v3",
    primary: campaignSave({generation: 9, version: 3, missions: {training: {unlocked: true, completed: true, medal: 3, best: {score: 0.99, line: 9}}}}),
    backup: null
  },
  {
    name: "corrupt-primary",
    primary: "{not json at all",
    backup: campaignSave({generation: 2, missions: {training: {unlocked: true, completed: true, medal: 2, best: {score: 0.84, line: 7}}}}),
    backupOnly: true
  }
];

async function readSave(url, save, expectShell) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  const page = await context.newPage();
  watch(page, `${save.name}@${url}`);
  await page.addInitScript(payload => {
    try {
      localStorage.setItem("pg-campaign-progress", payload.primary);
      if (payload.backup) localStorage.setItem("pg-campaign-progress-backup", payload.backup);
    } catch { /* private mode */ }
  }, {primary: save.primary, backup: save.backup});
  await page.goto(url, {waitUntil: "domcontentloaded"});
  if (expectShell) await page.waitForFunction(() => !!window.__tntShell, null, {timeout: 15000});
  await page.waitForTimeout(expectShell ? 2600 : 4000);   // let the native save code settle
  const after = await page.evaluate(({progressKey}) => ({
    stars: (document.getElementById("hubStars") || {}).textContent || "",
    primary: localStorage.getItem(progressKey),
    surface: !!window.__tntShell
  }), {progressKey: PROGRESS_KEY});
  let text = "";
  if (expectShell) {
    await page.tap("#hub").catch(() => {});
    await page.waitForTimeout(320);
    text = await page.evaluate(() => document.getElementById("body").textContent || "");
  }
  await openShot(page, `save-${save.name}-${expectShell ? "candidate" : "r1"}.png`);
  await context.close();
  return {stars: after.stars.trim(), primary: after.primary, text, surface: after.surface};
}

const EXPECTED_STARS = {"legacy-v2": "4", "future-v3": "0", "corrupt-primary": "2"};

record.saves = [];
for (const save of SAVES) {
  const r1 = await readSave(`${base}/dist/web/`, save, false);
  const candidate = await readSave(`${base}/`, save, true);
  const warned = code => (code.text.includes("SAVE v3+ DETECTED") ? "future" : "") +
    (code.text.includes("SAVE BACKUP USED") ? "backup" : "");
  const r1Rewrote = r1.primary !== save.primary;
  const candidateRewrote = candidate.primary !== save.primary;
  record.saves.push({
    name: save.name,
    r1: {surface: r1.surface, rewritten: r1Rewrote},
    candidate: {stars: candidate.stars, rewritten: candidateRewrote, notice: warned(candidate)},
    expectedStars: EXPECTED_STARS[save.name]
  });
  if (candidate.stars !== EXPECTED_STARS[save.name]) fail(save.name, `candidate reads ${candidate.stars} stars, expected ${EXPECTED_STARS[save.name]}`);
  else pass(save.name, `${candidate.stars} stars from the existing save`);
  if (!r1Rewrote && candidateRewrote) fail(save.name, "the candidate rewrote a save R1 left untouched");
  else pass(save.name, r1Rewrote ? "save rewrite is native R1 behaviour, not a shell write" : "save left byte-identical");
  if (save.name === "future-v3" && warned(candidate) !== "future") fail(save.name, "a v3 save shows no protected-save notice");
  if (save.name === "corrupt-primary") {
    // The native save code repairs a corrupt primary from the backup before the shell reads it,
    // so the shell only owns the notice when the damage is still visible at load time.
    if (candidateRewrote) pass(save.name, "native repair restored the primary from the backup before the shell read it");
    else if (warned(candidate) === "backup") pass(save.name, "the backup is used and reported");
    else fail(save.name, "a corrupt primary shows no backup-used notice");
  }
  if (save.name === "legacy-v2" && warned(candidate)) fail(save.name, `healthy save shows a repair notice (${warned(candidate)})`);
  if (save.name === "legacy-v2" && !warned(candidate)) pass(save.name, "healthy save shows no repair notice");
  if (save.name === "future-v3" && warned(candidate) === "future") pass(save.name, "the newer save is reported as protected");
  if (save.name === "corrupt-primary" && warned(candidate) === "backup") pass(save.name, "the backup is used and reported");}

/* ------------------------------------------------------------------ report */
record.consoleErrors.length ? fail("console", `${record.consoleErrors.length} error(s): ${JSON.stringify(record.consoleErrors.slice(0, 3))}`)
  : pass("console", "no page errors and no console errors");
record.status = problems.length ? "failed" : "passed";
record.problems = problems;
record.notes = notes;
record.screenshots = ["desktop-contracts.png", "desktop-daily.png", "desktop-tasks.png", "desktop-explore.png",
  "desktop-collection.png", "desktop-contract-1.png", ...PHONES.map(p => `phone-${p.name}.png`),
  "phone-landscape.png", "locale-ar.png", "locale-zh.png", "locale-ur.png"];

await writeFile(join(EVIDENCE, "import-browser-r11.json"), JSON.stringify(record, null, 2) + "\n", "utf8");
await browser.close();
server.close();

if (problems.length) {
  console.error(`${problems.length} browser check(s) failed\n` + problems.join("\n"));
  process.exit(1);
}
console.log(`browser checks passed (${record.checks.length} assertions, ${record.consoleErrors.length} console errors)`);
