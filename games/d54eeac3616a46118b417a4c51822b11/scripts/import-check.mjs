import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { run as runTests } from 'node:test';
import { tap } from 'node:test/reporters';
import { finished } from 'node:stream/promises';
import { chromium } from '../.game-agent/browser/node_modules/playwright/index.mjs';
import { baseline, ROOT, sourceState } from '../tools/reskin/reskin.mjs';
import { sha } from '../tools/reskin/images.mjs';
import { integration } from './reskin-integration.mjs';

// Keep the original CSP static check; follow it with a separate unrestricted local Unity run.
const staging = path.join(ROOT, '.game-agent/build');
const evidence = path.join(ROOT, 'evidence');
const report = { scope: 'Official staging bytes and read-only Chromium HTML/image checks; no gameplay, scripts, SDK or deployment', status: 'FAIL', staging: '.game-agent/build', files: [], browser: [] };
let server, browser;
try {
  const source = await sourceState(ROOT);
  report.sourceVerified = source.files.size;
  report.originalLogo = source.logo;
  const served = new Map();
  for (const f of baseline.files) {
    const p = path.join(staging, f.path);
    try {
      if (!(await lstat(p)).isFile()) throw new Error('not a regular file');
      const bytes = await readFile(p);
      const equal = bytes.length === f.size && sha(bytes) === f.sha256;
      report.files.push({path: f.path, status: equal ? 'match' : 'mismatch', bytes: bytes.length, sha256: sha(bytes)});
      if (equal) served.set(`/${f.path}`, bytes);
    } catch (e) { report.files.push({ path: f.path, status: e.code === 'ENOENT' ? 'missing' : 'invalid', reason: e.code ?? e.message }); }
  }
  const csp = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-src 'none'; script-src 'none'; connect-src 'none'";
  server = createServer((req, res) => {
    const mime = new Map([['/index.html', 'text/html'], ['/game/index.html', 'text/html'], ['/game/logo.png', 'image/webp']]);
    const bytes = mime.has(req.url) ? served.get(req.url) : null;
    if (!bytes) { res.writeHead(404).end(); return; }
    res.writeHead(200, {'Content-Type': mime.get(req.url), 'Content-Security-Policy': csp}).end(bytes);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({args: ['--no-sandbox']});
  for (const viewport of [{width: 1280, height: 720}, {width: 390, height: 844}]) {
    const page = await browser.newPage({viewport});
    try {
      assert.equal((await page.goto(`${url}/index.html`)).status(), 200);
      assert.match(await page.title(), /Merge Adventure/);
      assert.equal(await page.locator('iframe#iframe').count(), 1);
      assert.equal((await page.goto(`${url}/game/index.html`)).status(), 200);
      assert.equal(await page.locator('canvas#canvas').count(), 1);
      assert.equal(await page.locator('progress#progress').count(), 1);
      const observed = await page.locator('#webgl-loading img').evaluate(async img => {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let min = 255, max = 0;
        for (let i = 3; i < data.length; i += 4) { min = Math.min(min, data[i]); max = Math.max(max, data[i]); }
        return { src: img.getAttribute('src'), width: img.naturalWidth, height: img.naturalHeight, alphaExtrema: [min, max] };
      });
      assert.equal(observed.src, 'logo.png');
      assert.deepEqual([observed.width, observed.height], [source.logo.width, source.logo.height]);
      assert.equal(observed.alphaExtrema[0] < 255, source.logo.alpha);
      const screenshot = `import-static-${viewport.width}.png`;
      await mkdir(evidence, {recursive: true});
      await page.screenshot({path: path.join(evidence, screenshot)});
      report.browser.push({viewport, shellIframe: true, innerCanvas: true, logo: observed, screenshot: `evidence/${screenshot}`, scriptsBlocked: true});
    } finally { await page.close(); }
  }
  const incomplete = report.files.filter(f => f.status !== 'match');
  if (incomplete.length) report.stagingError = `Official staging is incomplete: ${incomplete.map(f => `${f.path} (${f.status})`).join(', ')}`;
  if (!report.stagingError) {
    report.integration = {scope: 'Actual offline browser run of original staging and isolated Logo-only candidate; never a full reskin or host ad test'};
    await integration(browser, new Map([...served].map(([url, bytes]) => [url.slice(1), bytes])), report.integration);
    report.status = 'PASS';
  }
} catch (error) {
  report.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await mkdir(evidence, {recursive: true});
  await writeFile(path.join(evidence, 'reskin-static.json'), JSON.stringify(report, null, 2) + '\n');
  await writeFile(path.join(evidence, 'import-browser.json'), JSON.stringify(report, null, 2) + '\n');
  if (report.stagingError) console.error(report.stagingError);
  console.log(JSON.stringify({status: report.status, sourceFiles: report.sourceVerified, originalLogo: report.originalLogo, stagedMatches: report.files.filter(f => f.status === 'match').length, browserViewports: report.browser.length}));
}

// Supplement the staging gate with the same discoverable tool regression suite.
const suite = runTests({files: [path.join(ROOT, 'tests/reskin.test.mjs')]});
suite.on('test:fail', () => { process.exitCode = 1; });
const output = suite.compose(tap);
let log = '';
output.on('data', chunk => { log += chunk; });
await finished(output);
await writeFile(path.join(evidence, 'reskin-node-tests.tap'), log);
console.log(log);
if (report.status !== 'PASS' || !/# pass [1-9]\d*\b/.test(log)) process.exitCode = 1;
