#!/usr/bin/env node
/** probe-globals-and-shims.cjs — 只读：dump 全部 C2 全局量 + 需包装对象的方法名/形状 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..', '..', 'analysis', 'v232_online_candidate', 'game');
const KEY = 'oneconnect.currentLevel.candidate.v1';
const serve = (root) => new Promise(r => {
  const s = http.createServer((q, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});
(async () => {
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = {};
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await c.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [KEY, '8']);
    const p = await c.newPage();
    await p.route('https://www.hippoobox.com/**', r => r.abort());
    // 先对比两个入口页各自加载了哪些模块（决定 QA 用哪一页）
    const pageShapes = {};
    for (const entry of ['index.html', 'game.html']) {
      await p.goto(base + '/' + entry + '?onlineDemo=1');
      try { await p.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 30000 }); } catch (e) {}
      pageShapes[entry] = await p.evaluate(() => {
        const names = ['oneConnectDailyChallenge', 'oneConnectWeeklyRace', 'oneConnectHomeFeatureEntries', 'oneConnectDaily', 'oneConnectRoundSave', 'oneConnectLevelCycle'];
        const res = {};
        names.forEach(n => { res[n] = window[n] === undefined ? 'MISSING' : 'present'; });
        return res;
      });
    }
    out.pageShapes = pageShapes;
    console.log('== 入口页模块对比 =='); console.log(JSON.stringify(pageShapes, null, 1));
    await p.goto(base + '/game.html?onlineDemo=1');
    try { await p.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 30000 }); } catch (e) {}
    out.shapesAtMenu = await p.evaluate(() => {
      const names = ['oneConnectLevelCycle', 'oneConnectLevels', 'oneConnectProgress', 'oneConnectRoundSave', 'oneConnectDaily', 'oneConnectDailyChallenge', 'oneConnectWeeklyRace', 'oneConnectHammer', 'oneConnectToolReward', 'oneConnectHomeFeatureEntries'];
      const res = {};
      names.forEach(n => {
        const o = window[n];
        res[n] = o === undefined ? 'MISSING' : (typeof o === 'object' ? Object.keys(o).slice(0, 24) : typeof o);
      });
      return res;
    });
    await p.locator('canvas').click({ position: { x: 195, y: 505 } }).catch(() => {});
    for (let i = 0; i < 40; i++) { const n = await p.evaluate(() => (window.cr_getC2Runtime && cr_getC2Runtime().running_layout.name) || ''); if (n === 'game') break; await p.waitForTimeout(400); }
    await p.waitForTimeout(1200);
    out.inGame = await p.evaluate(() => {
      const r = window.cr_getC2Runtime && cr_getC2Runtime();
      const all = (r.all_global_vars || []).map(v => ({ n: v.name, t: typeof v.data, v: (typeof v.data === 'object' ? '[obj]' : v.data) }));
      const names = ['oneConnectLevelCycle', 'oneConnectProgress', 'oneConnectRoundSave', 'oneConnectDaily', 'oneConnectHammer', 'oneConnectToolReward'];
      const shapes = {};
      names.forEach(n => { const o = window[n]; shapes[n] = o === undefined ? 'MISSING' : (typeof o === 'object' ? Object.keys(o).slice(0, 24) : typeof o); });
      return { globals: all, shapes: shapes, layout: r.running_layout.name };
    });
    console.log('== menu shapes =='); console.log(JSON.stringify(out.shapesAtMenu, null, 1));
    console.log('== in-game globals (', out.inGame.globals.length, ') ==');
    console.log('  ' + out.inGame.globals.map(g => g.n + '=' + g.v).join('  '));
    console.log('== in-game shapes =='); console.log(JSON.stringify(out.inGame.shapes, null, 1));
    await c.close();
  } finally { await b.close(); server.close(); }
  fs.writeFileSync(path.join(HERE, 'globals-shapes.json'), JSON.stringify(out, null, 1));
  console.log('报告: globals-shapes.json');
})().catch(e => { console.error('FATAL', e); process.exit(2); });
