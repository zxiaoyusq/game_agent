import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { baseline, LOGO, ROOT, run, sourceState } from '../tools/reskin/reskin.mjs';
import { sha, webp } from '../tools/reskin/images.mjs';
import { inspectUnity, writeCoverage } from './reskin-coverage.mjs';

const artwork = 'public/assets/calibration/B00-loading-800-rgb-input.png';
const originalHash = '93d136f41f52a1cd4abd3c17e046b3e0362871cac8ac17e17afe212cc7adafb0';
const workingHash = 'de7af39d25b7e741b566c8a7baf1794c12a6f805a9ec63021738e01d887d9f37';
const loadingDraftHash = 'ed94b4ad6266dc5e8f0455935a2398f3c3298200e74c980777a6ec4cb9a66224';
const assets = new Map(baseline.files.filter(({path}) => path.endsWith('.unityweb')).map(f => [`/${f.path}`, f.path.endsWith('.js.unityweb') ? 'application/javascript' : f.path.endsWith('.wasm.unityweb') ? 'application/wasm' : 'application/octet-stream']));
const dataPath = [...assets.keys()].find(p => p.endsWith('.data.unityweb'));
const evidence = path.join(ROOT, 'evidence');
const offlineAds = 'https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js';

function riffChunks(bytes) {
  webp(bytes);
  const chunks = new Map();
  for (let i = 12; i < bytes.length;) {
    const end = i + 8 + bytes.readUInt32LE(i + 4);
    const padded = end + (end % 2);
    chunks.set(bytes.toString('ascii', i, i + 4), bytes.subarray(i, padded));
    i = padded;
  }
  return chunks;
}

function graft(original, rgb) {
  const base = riffChunks(original), generated = riffChunks(rgb);
  // Chromium may include its default sRGB ICC profile. Use only its VP8 frame;
  // the original unprofiled WebP provides the container and alpha contract.
  assert.ok(generated.has('VP8 ') && !generated.has('ALPH'));
  assert.deepEqual([...base.keys()], ['VP8X', 'ALPH', 'VP8 ']);
  assert.notDeepEqual(base.get('VP8 '), generated.get('VP8 '));
  base.set('VP8 ', generated.get('VP8 '));
  const payload = Buffer.concat([Buffer.from('WEBP'), ...base.values()]);
  const header = Buffer.alloc(8);
  header.write('RIFF');
  header.writeUInt32LE(payload.length, 4);
  const result = Buffer.concat([header, payload]);
  assert.deepEqual(webp(result), webp(original));
  return result;
}

const toUri = (type, bytes) => `data:${type};base64,${bytes.toString('base64')}`;

async function encodeLogo(browser, source, draft) {
  const page = await browser.newPage();
  try {
    const encoded = await page.evaluate(async uri => {
      const image = new Image(); image.src = uri; await image.decode();
      if (image.width !== 800 || image.height !== 800) throw new Error('Unexpected generated dimensions');
      const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 800;
      canvas.getContext('2d', {alpha: false}).drawImage(image, 0, 0);
      const result = canvas.toDataURL('image/webp', 0.92);
      if (!result.startsWith('data:image/webp;base64,')) throw new Error('VP8 encoding unavailable');
      return result.split(',')[1];
    }, toUri('image/png', draft));
    const candidate = graft(source, Buffer.from(encoded, 'base64'));
    const decoded = await page.evaluate(async uris => {
      const pixels = async uri => {
        const image = new Image(); image.src = uri; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 800;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, 800, 800).data;
      };
      const [a, b, draft] = await Promise.all(uris.map(pixels));
      const alpha = new Uint8Array(800 * 800);
      let different = 0, min = 255, max = 0, translucent = 0, colorError = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i+3] !== b[i+3]) throw new Error(`Alpha differs at pixel ${i/4}`);
        if (draft[i+3] !== 255) throw new Error('Expected opaque RGB editor input');
        alpha[i/4] = b[i+3]; min = Math.min(min, b[i+3]); max = Math.max(max, b[i+3]);
        if (b[i+3] < 255) translucent++;
        if ([0,1,2].some(c => a[i+c] !== b[i+c])) different++;
        for (const c of [0,1,2]) colorError += Math.abs(b[i+c] - draft[i+c]);
      }
      return { different, min, max, translucent, meanRgbEncodingError: colorError / (800*800*3), alpha: Array.from(alpha) };
    }, [toUri('image/webp', source), toUri('image/webp', candidate), toUri('image/png', draft)]);
    const {alpha, ...metrics} = decoded;
    assert.ok(metrics.different > 320000 && metrics.meanRgbEncodingError < 10);
    const alphaSha256 = sha(Buffer.from(alpha));
    assert.equal(alphaSha256, 'b2a291cb2a5772e73a69a8e44becc77b2313043aa8f440f20ce4a15f81061642');
    return {candidate, metrics: {...metrics, alphaSha256, ...webp(candidate)}};
  } finally { await page.close(); }
}

async function exercise(browser, files, expectedLogoSha, label, report) {
  const server = createServer((req, res) => {
    const url = req.url === '/' ? '/index.html' : req.url;
    const bytes = files.get(url.slice(1));
    if (!bytes) { res.writeHead(404).end(); return; }
    const headers = {'Content-Type': assets.get(url) ?? (url.endsWith('.html') ? 'text/html' : url === '/game/logo.png' ? 'image/webp' : 'application/javascript')};
    if (assets.has(url)) headers['Content-Encoding'] = 'br';
    res.writeHead(200, headers).end(bytes);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const viewport of [{width: 1280, height: 800}, {width: 390, height: 844}]) {
      const page = await browser.newPage({viewport});
      const row = {label, viewport, unityAssets: {}, errors: [], offlineAds: [], screenshots: []};
      report.views.push(row);
      let release; const hold = new Promise(resolve => {release = resolve;});
      try {
        await page.route('**/*', async route => {
          const req = route.request().url();
          if (req === offlineAds) { row.offlineAds.push({url: req, status: 'offline-simulation; no ad or reward validation'}); return route.abort('internetdisconnected'); }
          if (!req.startsWith(`${url}/`)) { row.errors.push(`Unexpected network request: ${req}`); return route.abort(); }
          if (req === `${url}${dataPath}`) await hold;
          return route.continue();
        });
        page.on('pageerror', error => row.errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('net::ERR_INTERNET_DISCONNECTED')) row.errors.push(msg.text()); });
        page.on('response', response => {
          const p = new URL(response.url()).pathname;
          if (assets.has(p)) row.unityAssets[p] = {status: response.status(), encoding: response.headers()['content-encoding'], type: response.headers()['content-type']};
          if (response.status() >= 400 && p !== '/favicon.ico') row.errors.push(`${response.status()} ${p}`);
        });
        const imageResponse = page.waitForResponse(r => r.url() === `${url}/game/logo.png`);
        assert.equal((await page.goto(url, {waitUntil: 'commit'})).status(), 200);
        const frame = page.frameLocator('#iframe');
        const logo = frame.locator('#webgl-loading img');
        await logo.waitFor({state: 'visible'});
        const response = await imageResponse;
        assert.equal(response.status(), 200);
        row.logoSha256 = sha(await response.body());
        assert.equal(row.logoSha256, expectedLogoSha);
        assert.deepEqual(await logo.evaluate(async img => {await img.decode(); return [img.naturalWidth, img.naturalHeight];}), [800, 800]);
        const save = async (target, stage) => {
          const name = `reskin-${label}-${viewport.width}-${stage}.png`;
          const png = await target.screenshot({path: path.join(evidence, name), timeout: 15000});
          row.screenshots.push({path: `evidence/${name}`, sha256: sha(png)});
          return sha(png);
        };
        await save(logo, 'logo');
        release();
        const inner = page.frames().find(f => f.url() === `${url}/game/index.html`);
        assert.ok(inner);
        await inner.waitForFunction(() => window.unityInstance && performance.getEntriesByName('merge-adventure-unity-initialized').length, null, {timeout: 45000});
        row.initializedMsIncludingQaLogoHold = Math.round(await inner.evaluate(() => performance.getEntriesByName('merge-adventure-unity-initialized')[0].startTime));
        await frame.locator('#webgl-loading').waitFor({state: 'hidden', timeout: 35000});
        await sleep(1800);
        const canvas = frame.locator('canvas');
        await save(canvas, 'first-chapter');
        if (viewport.width === 390 && label === 'isolated') {
          // Use the same direct-entry viewport and actions as the recorded original tutorial.
          await page.goto(`${url}/game/index.html`, {waitUntil:'domcontentloaded'});
          await page.waitForFunction(() => window.unityInstance && performance.getEntriesByName('merge-adventure-unity-initialized').length, null, {timeout:45000});
          row.directInitializedMs = Math.round(await page.evaluate(() => performance.getEntriesByName('merge-adventure-unity-initialized')[0].startTime));
          await page.locator('#webgl-loading').waitFor({state:'hidden', timeout:35000});
          await sleep(1500);
          const board = page.locator('#canvas');
          const box = await board.boundingBox();
          assert.ok(box);
          const pointer = (x, y) => [box.x + box.width*x, box.y + box.height*y];
          for (const [x,y,delay] of [[0.9,0.928,1300],[0.89,0.925,1700],[0.89,0.91,1700]]) {
            await page.mouse.click(...pointer(x,y));
            await sleep(delay);
          }
          const before = await save(board, 'before-first-merge');
          await page.mouse.move(...pointer(0.5,0.687));
          await page.mouse.down();
          await page.mouse.move(...pointer(0.5,0.619), {steps:12});
          await page.mouse.up();
          await sleep(1500);
          const after = await save(board, 'after-first-merge');
          assert.notEqual(before, after, 'Tutorial canvas did not change after drag');
          row.tutorial = {before, after, criterion:'canvas changed; confirm actual merge outcome from screenshots'};
          row.frameIntervals = await page.evaluate(async () => {
            const step = () => new Promise(resolve => requestAnimationFrame(resolve));
            let previous = await step();
            const deltas = [];
            for (let i = 0; i < 90; i++) { const now = await step(); deltas.push(now - previous); previous = now; }
            deltas.sort((a,b) => a-b);
            return {samples:deltas.length, medianMs:deltas[44], p95Ms:deltas[85], scope:'Chromium requestAnimationFrame presentation intervals after tutorial drag; not Unity CPU/GPU time or device performance'};
          });
        }
        for (const [file, type] of assets) assert.deepEqual(row.unityAssets[file], {status: 200, encoding: 'br', type});
        assert.deepEqual(row.errors, []);
        assert.equal(row.offlineAds.length, 1);
      } finally { release(); await page.close(); }
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
}

export async function integration(browser, staged, report) {
  const base = await sourceState(ROOT);
  assert.equal(sha(base.files.get(LOGO)), originalHash);
  report.unityReadOnly = inspectUnity(base.files.get(dataPath.slice(1)));
  const working = await readFile(path.join(ROOT, artwork));
  assert.equal(sha(working), workingHash);
  assert.equal(sha(await readFile(path.join(ROOT, 'public/assets/calibration/B00-loading-hi-flare.png'))), loadingDraftHash);
  const {candidate, metrics} = await encodeLogo(browser, base.files.get(LOGO), working);
  const directory = await mkdtemp(path.join(ROOT, 'reskin-integration-'));
  const prefix = path.basename(directory);
  const args = ['--request', `${prefix}/request.json`];
  const reviewed = [...args, '--review', `${prefix}/review.json`];
  const files = async out => new Map(await Promise.all(baseline.files.map(async f => [f.path, await readFile(path.join(directory, out, f.path))])));
  const logo = {path: 'evidence/reskin-isolated-logo.webp', sha256: sha(candidate), bytes: candidate.length, metrics, status: 'encoded-not-yet-browser-verified'};
  report.isolatedLoading = logo;
  try {
    await writeFile(path.join(directory, 'logo.webp'), candidate);
    await writeFile(path.join(directory, 'request.json'), JSON.stringify({items: [{id: LOGO, replacement: `${prefix}/logo.webp`}]}));
    const plan = await run(['plan', ...args]);
    assert.equal(plan.items[0].status, 'isolated-logo-replacement');
    await writeFile(path.join(directory, 'review.json'), JSON.stringify(plan));
    assert.deepEqual(await run(['audit', ...reviewed]), plan);
    assert.equal((await run(['make', ...reviewed, '--out', `${prefix}/candidate`])).logoSha256, logo.sha256);
    assert.equal((await run(['verify', ...reviewed, '--out', `${prefix}/candidate`])).files, 11);
    assert.equal((await run(['rollback', '--out', `${prefix}/rollback`])).logoSha256, originalHash);
    assert.equal((await run(['verify', '--out', `${prefix}/rollback`])).files, 11);
    const isolated = await files('candidate'), restored = await files('rollback');
    report.isolatedFiles = [...isolated].map(([p, bytes]) => {
      const original = base.files.get(p);
      assert.ok(original.equals(staged.get(p)), `staging differs: ${p}`);
      assert.equal(bytes.equals(original), p !== LOGO, p);
      assert.ok(restored.get(p).equals(original), `rollback differs: ${p}`);
      return {path:p, original:sha(original), candidate:sha(bytes), rollback:sha(restored.get(p)), change:p === LOGO ? 'HiModels B00 VP8 RGB with original ALPH' : 'unchanged'};
    });
    report.views = [];
    await exercise(browser, staged, originalHash, 'baseline', report);
    await exercise(browser, isolated, logo.sha256, 'isolated', report);
    logo.status = 'isolated-replaced-browser-verified';
    await writeFile(path.join(ROOT, logo.path), candidate);
  } finally {
    await rm(directory, {recursive:true, force:true});
    report.coverage = await writeCoverage({logoSha256: originalHash}, logo);
  }
}
