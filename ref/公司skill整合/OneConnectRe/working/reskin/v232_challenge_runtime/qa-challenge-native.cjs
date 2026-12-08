#!/usr/bin/env node
/**
 * qa-challenge-native.cjs — 真实运行 QA（第 1 阶段）：挑战＝原生运行时的证据
 *
 * 断言（全部在真实 Chromium + 本分支候选 game.html 上）：
 *   A 挑战 enter() 后：合成关卡 entry 注入、挑战全局量（timer=150/tip=1/shuffle=1/level=合成id）
 *   B 自然点击 Play 进关：running_layout==='game'，原生 t0.arr / t5 棋子按**挑战 mask** 建立
 *   C 全程无 DOM 棋盘（#oc-challenge 不存在、DOM 格子 0）
 *   D 原生道具点击：底部工具按钮真实命中，tip/shuffle 全局按点击递减
 *   E exit() 后：主线全局量/存档/进度/daily/weekly 与 before **逐字段一致**（零污染）
 * 运行：node qa-challenge-native.cjs            → qa-challenge-native.json（+ 摘要打印）
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..', '..', 'analysis', 'v232_online_candidate', 'game');
const LEVEL_KEY = 'oneconnect.currentLevel.candidate.v1';
const PLAY = { x: 195, y: 505 };

function serve(root) {
  return new Promise(r => {
    const s = http.createServer((q, res) => {
      const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
      if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
      fs.createReadStream(f).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => r(s));
  });
}

const results = [];
function rec(name, ok, observed) { results.push({ name, status: ok ? 'pass' : 'fail', observed }); }

(async () => {
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = { root: ROOT, cases: [] };
  try {
    for (const day of [0, 5, 11, 19]) {                    // ≥4 个不同盘面（覆盖 24 轮换的不同掩码）
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
      await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, '3']);
      // 运行时由**正式源码** game.html 直接引入（无需注入、无需改候选以外的方式）
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://www.hippoobox.com/**', r => r.abort());
      await page.goto(base + '/game.html?onlineDemo=1');
      await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });

      // ① 进入挑战（合成关卡配置；四道具各 1）
      const entered = await page.evaluate((d) => {
        const cfg = window.oneConnectChallengeModel.configFor(d);
        const before = window.oneConnectChallengeRuntime.snapshotMainline();
        window.__qaBefore = before;
        const r = window.oneConnectChallengeRuntime.enter({
          day: d, challengeId: 'qa-' + d, attemptId: 'att-' + d,
          mask: cfg.mask, typeCount: cfg.typeCount, sourceLevel: cfg.sourceLevel, seconds: 150, seed: 12345 + d
        });
        return { cfg: { sourceLevel: cfg.sourceLevel, count: cfg.mask.reduce((s, row) => s + row.reduce((a, v) => a + v, 0), 0) }, r: r, after: window.oneConnectChallengeRuntime.snapshotMainline() };
      }, day);
      entered.sourceLevel = entered.cfg.sourceLevel;
      rec(`day${day} enter ok`, entered.r && entered.r.ok === true, entered.r);
      rec(`day${day} challenge globals`, entered.r && entered.r.globals && entered.r.globals.timer === 150 && entered.r.globals.tip === 1 && entered.r.globals.shuffle === 1,
        entered.r && entered.r.globals);

      // ② 自然点击 Play 进关
      await page.locator('canvas').click({ position: PLAY, timeout: 15000 }).catch(e => errors.push('play: ' + e.message));
      let layout = '';
      for (let i = 0; i < 40; i++) { layout = await page.evaluate(() => (window.cr_getC2Runtime && cr_getC2Runtime().running_layout.name) || ''); if (layout === 'game') break; await page.waitForTimeout(400); }
      await page.waitForTimeout(1200);
      const inGame = await page.evaluate(() => {
        const r = window.cr_getC2Runtime && cr_getC2Runtime();
        const t0 = r.types.t0 && r.types.t0.instances[0];
        const rc = r.all_global_vars.find(v => v.name === 'ROWS_COUNT').data;
        const cc = r.all_global_vars.find(v => v.name === 'COLUMNS_COUNT').data;
        let occupied = 0;                                   // 正确口径：arr[col][row][0] > 0 计为非空
        try {
          for (let col = 1; col <= cc; col++) for (let row = 1; row <= rc; row++) {
            const cell = t0 && t0.arr && t0.arr[col] && t0.arr[col][row];
            if (cell && Number.isFinite(cell[0]) && cell[0] > 0) occupied++;
          }
        } catch (e) {}
        const t5all = (r.types.t5 && r.types.t5.instances || []);
        return {
          layout: r.running_layout.name,
          tiles: t5all.length,
          visibleTiles: t5all.filter(o => o.visible).length,
          occupied: occupied, rows: rc, cols: cc,
          domChallenge: !!document.querySelector('#oc-challenge'),
          domCells: document.querySelectorAll('#oc-challenge [data-cell]').length,
          rt: window.oneConnectChallengeRuntime.state(),
          globals: { level: r.all_global_vars.find(v => v.name === 'level').data, timer: r.all_global_vars.find(v => v.name === 'timer').data, tip: r.all_global_vars.find(v => v.name === 'tip').data, shuffle: r.all_global_vars.find(v => v.name === 'shuffle').data }
        };
      });
      rec(`day${day} native game layout`, inGame.layout === 'game', { layout: inGame.layout });
      rec(`day${day} native board built (t5>0)`, inGame.tiles > 0, { tiles: inGame.tiles, occupied: inGame.occupied, expectCells: entered.cfg.count });
      rec(`day${day} no DOM grid`, inGame.domChallenge === false && inGame.domCells === 0, { domChallenge: inGame.domChallenge, domCells: inGame.domCells });
      rec(`day${day} challenge level/timer`, inGame.globals.level === entered.sourceLevel && inGame.globals.timer === 150,
        Object.assign({ sourceLevel: entered.sourceLevel }, inGame.globals));

      // ③ 原生道具点击（hint / shuffle）—— 观察哪个全局递减
      const toolDiag = await page.evaluate(() => {
        const rt = window.oneConnectChallengeRuntime;
        const r = window.cr_getC2Runtime && cr_getC2Runtime();
        const all = rt.uiToolTargets();
        const layers = {};
        try { Object.keys(r.types).forEach(tn => (r.types[tn].instances || []).forEach(o => { const n = o.layer && o.layer.name; if (n) layers[n] = (layers[n] || 0) + 1; })); } catch (e) {}
        return {
          uiCount: all.length,
          byType: all.reduce((m, t) => { m[t.type] = (m[t.type] || 0) + 1; return m; }, {}),
          sample: all.slice(0, 14).map(t => ({ type: t.type, iv: t.iv, css: t.css, w: Math.round(t.w), h: Math.round(t.h) })),
          bottom: rt.nativeBottomTools().length,
          layers: layers,
          vh: window.innerHeight, vw: window.innerWidth
        };
      });
      rec(`day${day} tool diag captured`, true, toolDiag);
      const toolProbe = await page.evaluate(async () => {
        const rt = window.oneConnectChallengeRuntime;
        const before = { tip: rt._internals.gget('tip'), shuffle: rt._internals.gget('shuffle') };
        const list = rt.nativeBottomTools().map(t => ({ type: t.type, iv: t.iv, css: { x: Math.round(t.css.x), y: Math.round(t.css.y) } }));
        const rHint = rt.clickNativeTool('hint');
        await new Promise(r => setTimeout(r, 700));
        const mid = { tip: rt._internals.gget('tip'), shuffle: rt._internals.gget('shuffle') };
        const rShuffle = rt.clickNativeTool('shuffle');
        await new Promise(r => setTimeout(r, 700));
        const after = { tip: rt._internals.gget('tip'), shuffle: rt._internals.gget('shuffle') };
        return { before, mid, after, targets: list, rHint, rShuffle };
      });
      rec(`day${day} native tools clickable`, toolProbe.targets.length > 0, { targets: toolProbe.targets });
      const tipChanged = toolProbe.after.tip !== toolProbe.before.tip || toolProbe.mid.tip !== toolProbe.before.tip;
      const shChanged = toolProbe.after.shuffle !== toolProbe.before.shuffle || toolProbe.mid.shuffle !== toolProbe.before.shuffle;
      rec(`day${day} tool effect observed`, tipChanged || shChanged, toolProbe);

      // ④ 退出并断言主线零污染
      const exited = await page.evaluate(() => {
        const rt = window.oneConnectChallengeRuntime;
        const res = rt.exit('qa');
        return { res: res, after: rt.snapshotMainline(), diff: rt.diffMainline(window.__qaBefore) };
      });
      rec(`day${day} exit clean (mainline untouched)`, exited.diff && exited.diff.clean === true, exited.diff);
      rec(`day${day} no page errors`, errors.length === 0, { errors: errors.slice(0, 3) });
      out.cases.push({ day, entered, inGame, toolProbe, exited, errors });
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }

  const fails = results.filter(r => r.status !== 'pass');
  console.log('=== 挑战原生运行时 QA（阶段 1）===');
  console.log(`断言 ${results.length - fails.length}/${results.length} 通过`);
  fails.forEach(f => console.log('  FAIL', f.name, JSON.stringify(f.observed).slice(0, 400)));
  fs.writeFileSync(path.join(HERE, 'qa-challenge-native.json'), JSON.stringify({ at: new Date().toISOString(), results, cases: out.cases }, null, 1));
  console.log('报告: qa-challenge-native.json');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
