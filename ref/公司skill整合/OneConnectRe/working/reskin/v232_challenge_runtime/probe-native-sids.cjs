#!/usr/bin/env node
/**
 * probe-native-sids.cjs — 只读探针：真实运行中捕获 C2 原生动作 SID 序列
 *
 * 目的：为"挑战复用原生运行时"确定接口 —— 自然点击 Play 进关时，究竟调用了哪些
 *      run_system / run_object（sid + 关键参数），以及原生盘面（t0.arr / t5 实例）如何建成。
 *
 * 只读：仅服务本分支候选目录 + 在浏览器内包装 cr.action.prototype.*；不改任何源码文件。
 * 运行：node probe-native-sids.cjs
 * 输出：native-sid-trace.json（本目录）+ 控制台摘要
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..', '..', 'analysis', 'v232_online_candidate', 'game');
const LEVEL_KEY = 'oneconnect.currentLevel.candidate.v1';
const PLAY_XY = { x: 195, y: 505 };            // 实机首页 Play 圆钮中心（390x844 下实测）

function serve(root) {
  const server = http.createServer((req, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

(async () => {
  if (!fs.existsSync(ROOT)) { console.error('缺少候选目录:', ROOT); process.exit(2); }
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = { root: ROOT, cases: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, '8']);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://www.hippoobox.com/**', r => r.abort());
    await page.goto(base + '/index.html?onlineDemo=1');
    let fl = page.frameLocator('#iframe');
    let child = page.frames().find(f => f !== page.mainFrame());
    // 兼容两种构建：release 壳（#iframe 内跑游戏）与候选直跑（index/game.html 即游戏本体）
    const hasIframe = await page.locator('#iframe').count().then(n => n > 0).catch(() => false);
    if (!hasIframe || !child) {
      console.log('[probe] 无 #iframe ⇒ 直接在当前页运行（候选直跑构建）');
      child = page;
      fl = { locator: (sel) => page.locator(sel) };
    }
    await fl.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });

    // ① 只读包装：记录 run_system / run_object 的 sid 调用序（含关键参数）
    await child.evaluate(() => {
      window.__sidTrace = [];
      const R = window.cr_getC2Runtime && window.cr_getC2Runtime();
      if (!R || !window.cr || !cr.action || !cr.action.prototype) { window.__sidTrace.push({ error: 'no runtime' }); return; }
      const rec = (kind) => (sid, self) => {
        let vars = {};
        try {
          (self.runtime.all_global_vars || []).forEach(v => {
            if (['level', 'timer', 'score', 'theme', 'tip', 'shuffle', 'ROWS_COUNT', 'COLUMNS_COUNT', 'ITEM_SIZE'].indexOf(v.name) >= 0) vars[v.name] = v.data;
          });
        } catch (e) {}
        window.__sidTrace.push({ kind, sid, vars, layout: self.runtime && self.runtime.running_layout && self.runtime.running_layout.name });
      };
      const os = cr.action.prototype.run_system;
      cr.action.prototype.run_system = function () { rec('system', this.sid, this); return os.apply(this, arguments); };
      const oo = cr.action.prototype.run_object;
      if (oo) cr.action.prototype.run_object = function () { rec('object', this.sid, this); return oo.apply(this, arguments); };
      window.__sidProbeInstalled = true;
    });

    // ② 真实指针点击原生 Play 按钮（自然进关）
    await fl.locator('canvas').click({ position: PLAY_XY, timeout: 15000 }).catch(e => errors.push('play click: ' + e.message));
    // ③ 等待进入 game 布局
    let layout = null;
    for (let i = 0; i < 40; i++) {
      layout = await child.evaluate(() => { const r = window.cr_getC2Runtime && window.cr_getC2Runtime(); return r && r.running_layout && r.running_layout.name; });
      if (layout === 'game') break;
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(1500);

    // ④ 原生盘面取证
    const board = await child.evaluate(() => {
      const R = window.cr_getC2Runtime && window.cr_getC2Runtime();
      if (!R) return null;
      const t0 = R.types.t0 && R.types.t0.instances[0];
      let arrInfo = null;
      try {
        if (t0 && t0.arr) {
          const keys = Object.keys(t0.arr).map(Number).filter(n => n >= 1);
          let cells = 0, sample = null;
          keys.forEach(k => { const col = t0.arr[k] || {}; Object.keys(col).map(Number).forEach(r => { if (r >= 1) { cells++; if (!sample) sample = { col: k, row: r, v: col[r] && col[r][0] }; } }); });
          arrInfo = { cols: keys.length, occupied: cells, sample };
        }
      } catch (e) { arrInfo = { error: String(e && e.message) }; }
      const counts = {};
      ['t5', 't26', 't38', 't18', 't24', 't25', 't36'].forEach(n => { counts[n] = R.types[n] && R.types[n].instances ? R.types[n].instances.length : 0; });
      return {
        layout: R.running_layout && R.running_layout.name,
        arrInfo, counts,
        domChallenge: !!document.querySelector('#oc-challenge'),
        domGridCells: document.querySelectorAll('#oc-challenge [data-cell]').length,
        challengeMode: !!window.oneConnectChallengeMode,
        levels: (window.oneConnectLevels && window.oneConnectLevels.levels || []).length
      };
    });

    const trace = await child.evaluate(() => (window.__sidTrace || []).slice(0, 400));
    // 统计 sid 频次与首次出现顺序
    const order = [], counts = {};
    trace.forEach(t => { if (t.sid === undefined) return; const k = t.kind + ':' + t.sid; if (!counts[k]) { counts[k] = 0; order.push({ k, vars: t.vars, layout: t.layout }); } counts[k]++; });
    out.cases.push({ name: 'menu→game by native Play click', layoutAfter: layout, board, errors, sidCounts: counts, sidFirstOrder: order.slice(0, 60) });
    console.log('layout after click:', layout);
    console.log('board:', JSON.stringify(board));
    console.log('errors:', JSON.stringify(errors));
    console.log('sid 种类:', Object.keys(counts).length);
    order.slice(0, 40).forEach(o => console.log('  ', o.k, JSON.stringify(o.vars), 'layout=' + o.layout));
    await ctx.close();
  } finally {
    await browser.close(); server.close();
  }
  fs.writeFileSync(path.join(HERE, 'native-sid-trace.json'), JSON.stringify(out, null, 1));
  console.log('报告: native-sid-trace.json');
})().catch(e => { console.error('FATAL', e); process.exit(2); });
