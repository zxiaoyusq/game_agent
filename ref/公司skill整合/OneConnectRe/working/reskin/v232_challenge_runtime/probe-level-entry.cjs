#!/usr/bin/env node
/** probe-level-entry.cjs — 只读取证：来源关卡 entry 的字段结构 + 挑战 patch 后运行期维度全局 */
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
  const s = await serve(ROOT); const base = 'http://127.0.0.1:' + s.address().port;
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await c.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [KEY, '3']);
    const p = await c.newPage();
    await p.route('https://www.hippoobox.com/**', r => r.abort());
    await p.goto(base + '/game.html?onlineDemo=1');
    await p.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    // 候选：来源关卡 32 的 entry 结构 + 挑战 patch 后的 entry 结构
    const pre = await p.evaluate(() => {
      const rows = window.oneConnectLevels.levels;
      const l32 = rows.find(r => r.level === 32);
      const keys = l32 ? Object.keys(l32) : [];
      const brief = {};
      keys.forEach(k => { const v = l32[k]; brief[k] = (v && typeof v === 'object') ? (Array.isArray(v) ? 'array[' + v.length + ']' : 'object{' + Object.keys(v).slice(0, 6).join(',') + '}') : v; });
      const cfg = window.oneConnectChallengeModel.configFor(0);
      return { count: rows.length, l32: brief, cfg: { sourceLevel: cfg.sourceLevel, typeCount: cfg.typeCount, maskRows: cfg.mask.length, maskCols: cfg.mask[0].length, cells: cfg.mask.reduce((a, r) => a + r.reduce((x, v) => x + v, 0), 0) } };
    });
    const entered = await p.evaluate(() => window.oneConnectChallengeRuntime.enter(Object.assign({ day: 0, challengeId: 'x', attemptId: 'y', seconds: 150, seed: 1 }, (function () { const c = window.oneConnectChallengeModel.configFor(0); return { mask: c.mask, typeCount: c.typeCount, sourceLevel: c.sourceLevel }; })())));
    const after = await p.evaluate(() => {
      const rows = window.oneConnectLevels.levels;
      const r32 = rows.find(r => r.level === 32);
      const brief = {}; Object.keys(r32 || {}).forEach(k => { const v = r32[k]; brief[k] = (v && typeof v === 'object') ? (Array.isArray(v) ? 'array[' + v.length + ']' : 'object{' + Object.keys(v).slice(0, 6).join(',') + '}') : v; });
      const rt = window.cr_getC2Runtime && cr_getC2Runtime();
      const g = {}; (rt.all_global_vars || []).forEach(v => { if (['ROWS_COUNT', 'COLUMNS_COUNT', 'ITEM_SIZE', 'ITEM_SPACING', 'BOARD_OFFSET_X', 'BOARD_OFFSET_Y', 'level', 'timer'].indexOf(v.name) >= 0) g[v.name] = v.data; });
      return { entry32: brief, globals: g };
    });
    console.log('== 来源关卡 32 原始 entry =='); console.log(JSON.stringify(pre.l32));
    console.log('== 挑战 config =='); console.log(JSON.stringify(pre.cfg));
    console.log('== enter() 结果 =='); console.log(JSON.stringify(entered));
    console.log('== patch 后 entry32 =='); console.log(JSON.stringify(after.entry32));
    console.log('== 运行期维度全局 =='); console.log(JSON.stringify(after.globals));
  } finally { await b.close(); s.close(); }
})().catch(e => { console.error('FATAL', e); process.exit(2); });
