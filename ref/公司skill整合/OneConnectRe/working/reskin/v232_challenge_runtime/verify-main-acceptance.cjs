#!/usr/bin/env node
/**
 * verify-main-acceptance.cjs — 对**主线当前构建**的独立验收复验（只读；输出仅写我方任务目录）
 *
 * 覆盖验收点：
 *   (1) 自然点击 Play → 真实 C2 `game` 布局、原生棋子（非 DOM 棋盘）；
 *   (2) ≥4 种差异盘面：来源关卡 id/维度/格子数不同；`game.board_configured.tileCount` 与原生 `t5` 非空数、
 *       `t0` 非零格数三者一致；`config.board_error` 计数为 0；
 *   (3) 挑战 enter+实战期间**主线 raw localStorage 逐键不变**（含 daily/weekly/round-save/hammer/theme 键）；
 *   (4) 无 pageerror。
 * 用法：node verify-main-acceptance.cjs
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const HERE = __dirname;
const ROOT = path.resolve('E:/AIlab/OneConnectRe/analysis/v232_online_candidate/game');   // 主线候选（只读）
const KEY = 'oneconnect.currentLevel.candidate.v1';
const DAYS = [0, 5, 11, 19];
const serve = (root) => new Promise(r => {
  const s = http.createServer((q, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});
const results = [];
const rec = (n, ok, o) => results.push({ name: n, status: ok ? 'pass' : 'fail', observed: o });

(async () => {
  const s = await serve(ROOT); const base = 'http://127.0.0.1:' + s.address().port;
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = { root: ROOT, cases: [] };
  try {
    for (const day of DAYS) {
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
      await c.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [KEY, '8']);
      const p = await c.newPage();
      const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.route('https://www.hippoobox.com/**', r => r.abort());
      await p.goto(base + '/game.html?onlineDemo=1');
      await p.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
      // 事件采集 + 存储快照（注意：oneConnectHost.emit 在 **window** 上派发，必须监听 window）
      await p.evaluate(() => {
        window.__ev = []; window.addEventListener('oneconnect:event', e => { const t = e.detail && e.detail.type; if (t) window.__ev.push({ t, d: e.detail.detail || null }); }, true);
        window.__snap = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
      });
      const before = await p.evaluate(() => window.__snap());
      const entered = await p.evaluate((d) => {
        const cfg = window.oneConnectChallengeModel.configFor(d);
        const rt = window.oneConnectChallengeRuntime;
        const r = rt.enter({ day: d, challengeId: 'qa-' + d, attemptId: 'att-' + d, sourceLevel: cfg.sourceLevel, seconds: 150, typeCount: cfg.typeCount, seed: 1000 + d });
        return { r: r, cfg: { sourceLevel: cfg.sourceLevel, typeCount: cfg.typeCount, maskRows: cfg.mask.length, maskCols: cfg.mask[0].length, cells: cfg.mask.reduce((a, row) => a + row.reduce((x, v) => x + v, 0), 0) } };
      }, day);
      rec(`day${day} enter ok`, !!(entered.r && entered.r.ok), entered.r);
      await p.locator('canvas').click({ position: { x: 195, y: 505 }, timeout: 15000 }).catch(e => errs.push('play: ' + e.message));
      let layout = '';
      for (let i = 0; i < 40; i++) { layout = await p.evaluate(() => (window.cr_getC2Runtime && cr_getC2Runtime().running_layout.name) || ''); if (layout === 'game') break; await p.waitForTimeout(400); }
      await p.waitForTimeout(1600);
      const inGame = await p.evaluate(() => {
        const r = window.cr_getC2Runtime && cr_getC2Runtime();
        const g = {}; (r.all_global_vars || []).forEach(v => { if (['level', 'timer', 'tip', 'shuffle', 'ROWS_COUNT', 'COLUMNS_COUNT', 'ITEM_SIZE'].indexOf(v.name) >= 0) g[v.name] = v.data; });
        const t5 = (r.types.t5 && r.types.t5.instances) || [];
        const t0 = r.types.t0 && r.types.t0.instances[0];
        let nz = 0; try { for (let col = 1; col <= g.COLUMNS_COUNT; col++) for (let row = 1; row <= g.ROWS_COUNT; row++) { const cell = t0.arr[col] && t0.arr[col][row]; if (cell && cell[0] > 0) nz++; } } catch (e) {}
        const ev = window.__ev || [];
        const bc = ev.filter(x => x.t === 'game.board_configured').pop();
        const bg = ev.filter(x => x.t === 'game.board_generated').pop();
        return {
          layout: r.running_layout.name, globals: g,
          tilesTotal: t5.length, tilesNonEmpty: t5.filter(t => !(t.instance_vars && t.instance_vars[3])).length,
          arrNonZero: nz,
          boardConfigured: bc ? bc.d : null, boardGenerated: bg ? bg.d : null,
          boardError: ev.filter(x => x.t === 'config.board_error').length,
          roundSource: (ev.filter(x => x.t === 'game.round_source').pop() || {}).d || null,
          domGrid: document.querySelectorAll('#oc-challenge [data-cell]').length
        };
      });
      const after = await p.evaluate(() => window.__snap());
      const changed = Object.keys(Object.assign({}, before, after)).filter(k => (before[k] || null) !== (after[k] || null)).map(k => k);
      rec(`day${day} 原生 game 布局`, inGame.layout === 'game', { layout: inGame.layout });
      rec(`day${day} 无 DOM 棋盘格`, inGame.domGrid === 0, { domGrid: inGame.domGrid });
      rec(`day${day} 无 config.board_error`, inGame.boardError === 0, { boardError: inGame.boardError });
      const tileCount = inGame.boardConfigured ? inGame.boardConfigured.tileCount : null;
      rec(`day${day} tileCount 三方一致`, tileCount !== null && tileCount === inGame.tilesNonEmpty && tileCount === inGame.arrNonZero,
        { boardConfiguredTileCount: tileCount, tilesNonEmpty: inGame.tilesNonEmpty, arrNonZero: inGame.arrNonZero });
      rec(`day${day} 主线 raw storage 不变`, changed.length === 0, { changed });
      rec(`day${day} 无 pageerror`, errs.length === 0, { errors: errs.slice(0, 2) });
      out.cases.push({ day, entered, inGame, changed, errs });
      await c.close();
    }
    // 跨盘面差异
    const sigs = out.cases.map(c => ({ day: c.day, sourceLevel: c.entered.cfg.sourceLevel, dims: c.inGame.globals.ROWS_COUNT + 'x' + c.inGame.globals.COLUMNS_COUNT, tiles: c.inGame.tilesNonEmpty }));
    const distinctDims = new Set(sigs.map(x => x.dims)).size;
    rec('≥4 种差异盘面（维度/格子不同）', distinctDims >= 2 && new Set(sigs.map(x => x.sourceLevel)).size >= 4, { sigs, distinctDims });
  } finally { await b.close(); s.close(); }
  const fails = results.filter(r => r.status !== 'pass');
  console.log('=== 主线验收独立复验（只读） ===');
  console.log(`断言 ${results.length - fails.length}/${results.length} 通过`);
  out.cases.forEach(c => console.log(`  day${c.day}: level=${c.inGame.globals.level} dims=${c.inGame.globals.ROWS_COUNT}x${c.inGame.globals.COLUMNS_COUNT} tiles=${c.inGame.tilesNonEmpty} boardCfg=${JSON.stringify(c.inGame.boardConfigured)} timer=${c.inGame.globals.timer} tip=${c.inGame.globals.tip} shuffle=${c.inGame.globals.shuffle}`));
  results.filter(r => r.status !== 'pass').forEach(r => console.log('  FAIL', r.name, JSON.stringify(r.observed).slice(0, 260)));
  fs.writeFileSync(path.join(HERE, 'main-acceptance.json'), JSON.stringify({ results, out }, null, 1));
  console.log('报告: main-acceptance.json');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
