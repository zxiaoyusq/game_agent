// Run against the staged game, not a copy of live-ops: node scripts/perf-measure.mjs before|after
// Optional separate diagnostics: PERF_VARIANT=scale|no-cup|trace node scripts/perf-measure.mjs before
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {resolve, dirname, extname, sep} from 'node:path';
import {fileURLToPath, format, parse} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docroot = resolve(root, '.game-agent/build');
const out = resolve(root, 'evidence');
const phase = process.argv[2] ?? (await readFile(resolve(out, 'perf-before.json'), 'utf8').then(raw =>
  JSON.parse(raw).passed ? 'after' : 'before', () => 'before'));
const variant = process.env.PERF_VARIANT ?? 'normal';
assert(['before', 'after'].includes(phase), 'Usage: node scripts/perf-measure.mjs before|after');
assert(['normal', 'scale', 'no-cup', 'trace'].includes(variant));
const prefix = `perf-${phase}${variant === 'normal' ? '' : '-' + variant}`;
const locales = ['fr', 'ar', 'hi', 'ur', 'bn', 'sw', 'am', 'ha', 'id', 'fil', 'pt', 'zh', 'en'];
const viewports = [
  {name: 'mobile', width: 390, height: 844, mobile: true},
  {name: 'desktop', width: 1280, height: 800, mobile: false},
];
const repeats = 3;
const freshSessions = variant === 'trace' ? 1 : 3;
const budget = 1000 / 60;
const args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const diagnosticCSS = {
  scale: '@keyframes ops-arrive{from{transform:scale(calc(.97 * var(--ops-panel-scale)));opacity:0}to{transform:scale(var(--ops-panel-scale));opacity:1}}',
  'no-cup': '#merge-ops:has(dialog[open]) .ops-entry-cup{animation-play-state:paused!important}',
};

// Match the existing import server's MIME/Brotli behavior without running import-check as a side effect.
const server = createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(parse(req.url).pathname);
    if (pathname.endsWith(String.fromCharCode(47))) pathname += 'index.html';
    const file = resolve(docroot, '.' + pathname);
    if (!file.startsWith(docroot + sep)) throw new Error('outside docroot');
    const body = await readFile(file);
    const headers = {'Cache-Control': 'no-store', 'Content-Type': mime[extname(file)] ?? 'application/octet-stream'};
    if (file.endsWith('.unityweb')) {
      const wasm = body.subarray(0, 4).equals(Buffer.from([0, 97, 115, 109]));
      const data = body.subarray(0, 12).toString('latin1').startsWith('UnityWebData');
      if (!wasm && !data) headers['Content-Encoding'] = 'br';
      if (wasm) headers['Content-Type'] = 'application/wasm';
      if (file.endsWith('.js.unityweb')) headers['Content-Type'] = 'application/javascript';
    }
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

function collect() {
  const allFrames = [];
  const longTasks = [];
  const input = [];
  if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw new Error('Long Task API unavailable');
  const addTasks = entries => {
    for (const x of entries) longTasks.push({start: x.startTime, duration: x.duration, name: x.name});
  };
  const observer = new PerformanceObserver(list => addTasks(list.getEntries()));
  observer.observe({entryTypes: ['longtask']});
  let last = null;
  let raf;
  let armed = null;
  let ended = null;
  function frame(t) {
    if (last !== null) allFrames.push({start: last, end: t, duration: t - last});
    last = t;
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  function onInput(event) {
    if (!armed || ended !== null || event.type !== armed.event || !event.target.closest?.(armed.selector)) return;
    ended = performance.now();
    input.push({type: event.type, at: ended, trusted: event.isTrusted});
  }
  for (const type of ['click', 'change']) window.addEventListener(type, onInput, true);
  window.__mergePerf = {
    arm(config) {
      if (armed) throw new Error('previous sample not stopped');
      armed = config;
      ended = config.event === null ? performance.now() : null;
    },
    finish() {
      addTasks(observer.takeRecords());
      if (!armed || ended === null) throw new Error('expected input was not delivered');
      const start = ended;
      const end = start + armed.ms;
      if (last < end) throw new Error('measurement has not reached its last frame');
      const result = {start, end, input: input.splice(0), visibility: document.visibilityState,
        frames: allFrames.filter(x => x.end > start && x.start < end),
        tasks: longTasks.filter(x => x.duration > 50 && x.start + x.duration > start && x.start < end)};
      armed = null;
      ended = null;
      allFrames.splice(0);
      longTasks.splice(0);
      return result;
    },
    get until() { return ended === null ? null : ended + armed.ms; },
    stop() {
      observer.disconnect();
      cancelAnimationFrame(raf);
      for (const type of ['click', 'change']) window.removeEventListener(type, onInput, true);
    },
  };
}

function summary(samples) {
  const durations = samples.flatMap(x => x.frames.map(f => f.duration)).sort((a, b) => a - b);
  assert(durations.length, 'empty rAF sample');
  const pct = p => durations[Math.ceil(p * durations.length) - 1];
  const missed = durations.reduce((n, d) => n + Math.max(0, Math.round(d / budget) - 1), 0);
  return {samples: samples.length, frames: durations.length, p50Ms: pct(.5), p95Ms: pct(.95), maxMs: durations.at(-1),
    longTasksOver50Ms: samples.reduce((n, x) => n + x.tasks.length, 0),
    maxLongTaskMs: Math.max(0, ...samples.flatMap(x => x.tasks.map(t => t.duration))),
    estimatedDroppedFrameRatio: missed / (missed + durations.length)};
}

const entry = '#merge-ops [data-open]';
const dialog = '#merge-ops dialog';
const close = dialog + ' [data-close]';
const picker = '#merge-town-language-select';
const open = dialog + '[open]';
const giftTile = `${open} .ops-hub-hit[aria-label="Daily Online Gift"]`;
const click = (frame, s) => () => frame.locator(s).click({timeout: 10000});
const wait = (frame, s) => frame.locator(s).waitFor({state: 'visible', timeout: 20000});
const rest = (page, ms) => page.waitForTimeout(ms); // deliberately outside input windows

async function sample(frame, cell, scenario, detail, ms, selector, action, event = 'click') {
  await frame.evaluate(config => window.__mergePerf.arm(config), {ms, selector, event: action ? event : null});
  await action?.();
  await frame.waitForFunction(() => window.__mergePerf.until !== null && performance.now() >= window.__mergePerf.until,
    null, {timeout: 20000});
  // Include the frame that straddles the window boundary, regardless of rAF callback order.
  await frame.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const data = await frame.evaluate(() => window.__mergePerf.finish());
  assert.equal(data.visibility, 'visible');
  if (event === 'click' && action) assert.equal(data.input[0]?.trusted, true, 'expected a real browser click');
  cell.samples.push({scenario, detail, ...data, metrics: summary([data])});
}

async function saveTrace(cdp, dest) {
  const completed = new Promise(done => cdp.once('Tracing.tracingComplete', done));
  await cdp.send('Tracing.end');
  const {stream} = await completed;
  const buffers = [];
  try {
    let eof;
    do {
      const result = await cdp.send('IO.read', {handle: stream});
      buffers.push(Buffer.from(result.data, result.base64Encoded ? 'base64' : 'utf8'));
      eof = result.eof;
    } while (!eof);
  } finally { await cdp.send('IO.close', {handle: stream}); }
  await writeFile(dest, Buffer.concat(buffers));
}

async function runCell(browser, base, vp, rate, cell) {
  const context = await browser.newContext({viewport: {width: vp.width, height: vp.height}, isMobile: vp.mobile,
    hasTouch: vp.mobile, locale: 'en-US', deviceScaleFactor: 1, reducedMotion: 'no-preference'});
  try {
    await context.route(/hippoobox\.com/, route => route.abort('internetdisconnected'));
    // Mirror import-check: the sandbox only has loopback; use the real same-origin probe with a consistent online flag.
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', {configurable: true, get: () => true}));
    const page = await context.newPage();
    page.on('pageerror', e => cell.errors.push(e.message));
    await page.goto(base, {waitUntil: 'load', timeout: 120000});
    const frame = await (await page.locator('#iframe').elementHandle()).contentFrame();
    assert(frame, 'missing Unity iframe');
    await frame.waitForFunction(() => document.querySelector('#webgl-loading')?.style.display === 'none' &&
      document.querySelector('.ops-entry-cup') && window.MergeTownOverlay, null, {timeout: 180000});
    // Unseeded original game: dismiss Chapter 1 opener if needed. Coordinates were verified in both viewports.
    await rest(page, 2400);
    if (!(await frame.locator(entry).isVisible())) {
      const x = vp.width * (vp.mobile ? .899 : .966), y = vp.height * (vp.mobile ? .869 : .852);
      if (vp.mobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    }
    await wait(frame, entry);
    if (diagnosticCSS[variant]) await frame.addStyleTag({content: diagnosticCSS[variant]});
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', {rate});
    await frame.evaluate(collect);
    await rest(page, 1400);
    if (variant === 'trace') await cdp.send('Tracing.start', {transferMode: 'ReturnAsStream', categories:
      'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,disabled-by-default-devtools.timeline.stack,disabled-by-default-v8.cpu_profiler,cc,v8'});
    const shot = suffix => page.screenshot({path: resolve(out, `${prefix}-${vp.name}-${rate}x-s${cell.number}-${suffix}.png`)});

    for (let i = 0; i < repeats; i++) {
      await sample(frame, cell, 'open', i === 0 ? 'first-open' : `reopen-${i}`, 1200, entry, click(frame, entry));
      await wait(frame, open);
      assert.equal(await frame.locator(open).getAttribute('data-ops-view'), 'home');
      if (i === 0) {
        await shot('home');
        cell.postOpen = await frame.locator(open).evaluate(el => {
          const style = getComputedStyle(el), cup = document.querySelector('.ops-entry-cup');
          const css = getComputedStyle(cup);
          return {transform: style.transform, panelScale: style.getPropertyValue('--ops-panel-scale'),
            cupAnimation: css.animationName, cupPlayState: css.animationPlayState, cupFilter: css.filter,
            contentImages: [...el.querySelectorAll('[data-content] img')].map(img => ({src: img.getAttribute('src'), ready: img.complete && img.naturalWidth > 0}))};
        });
      }
      await rest(page, 400);
      await sample(frame, cell, 'close', `home-${i + 1}`, 900, close, click(frame, close));
      assert.equal(await frame.locator(open).count(), 0);
      await rest(page, 550);
    }
    await click(frame, entry)();
    await wait(frame, giftTile);
    await frame.waitForFunction(() => document.getElementById('merge-ops').dataset.adStatus === 'ready');
    await rest(page, 450);
    for (let i = 0; i < repeats; i++) {
      await sample(frame, cell, 'switch-view', `home-to-gift-${i + 1}`, 900, giftTile, click(frame, giftTile));
      assert.equal(await frame.locator(open).getAttribute('data-ops-view'), 'gift');
      await frame.locator(`${open} [data-content]`).getByRole('button', {name: 'Town Activities', exact: true}).click();
      await wait(frame, giftTile);
      await rest(page, 420);
    }
    await click(frame, close)();
    await rest(page, 500);
    await sample(frame, cell, 'idle', 'courtyard-en', 3500, null, null);
    // The panel select only contains en/hi/ur and is hidden. Use the real Unity settings companion row.
    if (vp.mobile) await page.touchscreen.tap(28, 65);
    else await page.mouse.click(28, 69);
    await wait(frame, picker);
    assert.deepEqual((await frame.locator(`${picker} option`).evaluateAll(els => els.map(el => el.value))).sort(), [...locales].sort());
    for (const locale of locales) {
      await sample(frame, cell, 'switch-language', locale, 1000, picker,
        () => frame.locator(picker).selectOption(locale), 'change');
      const state = await frame.evaluate(() => ({saved: localStorage.getItem('merge-town.operations.locale.v1'),
        ops: document.getElementById('merge-ops').lang, locale: window.MergeTownOverlay.stats.locale,
        stats: {...window.MergeTownOverlay.stats, rows: undefined}, direction: document.getElementById('merge-town-settings-language').dir}));
      assert.equal(state.saved, locale);
      assert.equal(state.ops, locale);
      assert.equal(state.locale, locale);
      assert.equal(state.direction, ['ar', 'ur'].includes(locale) ? 'rtl' : 'ltr');
      cell.samples.at(-1).overlay = state;
      if (locale === 'hi') {
        await shot('settings-hi');
        await sample(frame, cell, 'idle', 'settings-hi', 3500, null, null);
      }
      await rest(page, 250);
    }
    await frame.evaluate(() => window.__mergePerf.stop());
    if (variant === 'trace') await saveTrace(cdp, resolve(out, `${prefix}-${vp.name}-${rate}x.json`));
    assert.equal(cell.errors.length, 0, cell.errors.join('\n'));
  } finally { await context.close(); }
}

const sha = body => createHash('sha256').update(body).digest('hex');
const evidence = {phase, variant, scriptSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  node: process.version, host: `${process.platform}/${process.arch}`, launchArgs: args,
  frameMetric: 'rAF intervals overlapping capture window; nearest-rank percentiles',
  dropMetric: 'estimated missing 60 Hz slots / (observed intervals + missing slots)',
  taskMetric: 'Long Task API entries strictly >50ms overlapping capture window',
  utcStarted: new Date().toISOString(), dpr: 1, repeats, freshSessions, locales, buildFiles: {}, cells: [], passed: false};
await mkdir(out, {recursive: true});
const report = resolve(out, `${prefix}.json`);
let browser;
try {
  const build = await readdir(resolve(docroot, 'game/Build'));
  for (const file of ['index.html', 'game/index.html', ...build.sort().map(x => 'game/Build/' + x),
    ...['activities.css', 'activities.js', 'overlay.js', 'locale.js', 'overlay_translations.js', 'settings_language.js'].map(x => 'game/live-ops/' + x)]) {
    evidence.buildFiles[file] = sha(await readFile(resolve(docroot, file)));
  }
  const {chromium} = await import('../.game-agent/browser/node_modules/playwright/index.mjs');
  await new Promise((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  browser = await chromium.launch({args});
  evidence.browser = browser.version();
  const base = format({protocol: 'http', hostname: '127.0.0.1', port: server.address().port, slashes: true});
  const previous = await readFile(report, 'utf8').then(JSON.parse, () => null);
  if (previous?.scriptSha256 === evidence.scriptSha256 && previous.browser === evidence.browser &&
      JSON.stringify(previous.buildFiles) === JSON.stringify(evidence.buildFiles)) {
    evidence.cells = previous.cells.filter(cell => cell.passed);
  }
  for (const vp of viewports) for (const rate of [1, 4, 6]) {
    if (evidence.cells.some(cell => cell.viewport.name === vp.name && cell.rate === rate)) continue;
    const cell = {viewport: vp, rate, samples: [], errors: [], passed: false};
    evidence.cells.push(cell);
    cell.sessions = [];
    for (let i = 1; i <= freshSessions; i++) {
      const session = {number: i, samples: [], errors: [], passed: false};
      try {
        await runCell(browser, base, vp, rate, session);
        session.passed = true;
      } catch (e) { session.errors.push(e.stack || String(e)); }
      cell.sessions.push({number: i, passed: session.passed, postOpen: session.postOpen, errors: session.errors});
      cell.errors.push(...session.errors.map(error => `session ${i}: ${error}`));
      cell.samples.push(...session.samples.map(sample => ({session: i, ...sample})));
      await writeFile(report, JSON.stringify(evidence, null, 2));
    }
    cell.passed = cell.sessions.every(x => x.passed) && cell.samples.length === freshSessions * (3 * repeats + locales.length + 2);
    cell.metrics = Object.fromEntries([...new Set(cell.samples.map(x => x.scenario))].map(scenario =>
      [scenario, summary(cell.samples.filter(x => x.scenario === scenario))]));
    for (const [name, match] of Object.entries({firstOpen: x => x.scenario === 'open' && x.detail === 'first-open',
      reopen: x => x.scenario === 'open' && x.detail !== 'first-open'})) {
      const selected = cell.samples.filter(match);
      if (selected.length) cell.metrics[name] = summary(selected);
    }
    await writeFile(report, JSON.stringify(evidence, null, 2));
    console.log(vp.name, `${rate}x`, cell.passed ? 'PASS' : cell.errors.join(' | '), cell.metrics.open ?? 'no open sample');
  }
  evidence.passed = evidence.cells.length === 6 && evidence.cells.every(x => x.passed);
} catch (e) { evidence.error = e.stack || String(e); }
finally {
  await browser?.close();
  if (server.listening) await new Promise(done => server.close(done));
  await writeFile(report, JSON.stringify(evidence, null, 2));
}
process.exitCode = evidence.passed ? 0 : 1;
