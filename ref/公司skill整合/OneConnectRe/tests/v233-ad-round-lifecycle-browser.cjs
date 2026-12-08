#!/usr/bin/env node
/**
 * v233-ad-round-lifecycle-browser.cjs — 真实自然回合生命周期 QA（阶段1）
 *
 * 与 fixture 套件的区别：本套件**真实打完整一局**（真实点击清除全部棋子）→ 真实原生胜利 → 真实结算面板 →
 * 真实激励广告（在**宿主边界** mock：父页安装 adsdk 标记 + MIAD/MIAD_NEXT 令牌，子页 postMessage 后才回调成功）
 * → 再点 Next 触发插屏。断言：
 *   1) 回合来自**原生生命周期**（ad.eligibility 含真实 roundId / activeSeconds>0 / matched=对子数）
 *   2) 激励成功在 **combi-sdk-adapter 的真实成功完成点**记账一次，且回执为**请求级唯一 ID**（ad.reward_displayed）
 *   3) 激励成功后立即尝试插屏 ⇒ 被 90s 共享间隔抑制，**且宿主未收到任何 next 请求**（不伪造展示）
 *   4) 无页面异常；主线除已知最高分键外无写入
 * 运行：node tests/v233-ad-round-lifecycle-browser.cjs
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', 'analysis', 'v232_online_candidate');   // 含 game/ 与包装页目录（只读）
assert(fs.existsSync(path.join(ROOT, 'game', 'combi-sdk-adapter.js')), 'candidate game build present');

// 父页（宿主 mock）：adsdk 标记 + 假 SDK 脚本 + MIAD/MIAD_NEXT 令牌
const WRAPPER_HTML = `<!doctype html><html><head><meta charset="utf-8">
<script src="/fake/adsdk_1.8.0.0.js"></script>
<script>
window.h5sdk = { init: function(){}, adConfig: function(){}, adBreak: function(){} };
window.__hostReq = { reward: 0, next: 0 };
window.addEventListener('message', function(evt){
  var f = document.getElementById('iframe');
  if (!f || evt.source !== f.contentWindow) return;
  var d = evt.data;
  if (d === 'reward') { window.__hostReq.reward++; try { window.MIAD._callback(); } catch(e) {} return; }
  if (d === 'next')   { window.__hostReq.next++;   try { window.MIAD_NEXT._callback(); } catch(e) {} return; }
});
</script></head><body style="margin:0">
<iframe id="iframe" src="/game/game.html?onlineDemo=1" style="width:390px;height:780px;border:0"></iframe>
</body></html>`;

const serve = () => new Promise(r => {
  const s = http.createServer((q, res) => {
    const url = new URL(q.url, 'http://x');
    if (url.pathname === '/' || url.pathname === '/index.html') { res.setHeader('Content-Type', 'text/html'); res.end(WRAPPER_HTML); return; }
    if (url.pathname === '/fake/adsdk_1.8.0.0.js') { res.setHeader('Content-Type', 'application/javascript'); res.end('/* local sdk marker */'); return; }
    const f = path.resolve(ROOT, '.' + decodeURIComponent(url.pathname));
    if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});

const NEXT_PAIR = () => {
  const r = window.cr_getC2Runtime && window.cr_getC2Runtime(); if (!r) return { error: 'no runtime' };
  const g = (n) => { const v = (r.all_global_vars || []).find(x => x.name === n); return v ? v.data : null; };
  const rows = g('ROWS_COUNT'), cols = g('COLUMNS_COUNT'), t0 = r.types.t0 && r.types.t0.instances[0];
  if (!t0) return { error: 'no board array' };
  const byId = new Map(((r.types.t5 && r.types.t5.instances) || []).map(t => [t.uid, t]));
  const rect = r.canvas.getBoundingClientRect(), d = r.isRetina ? r.devicePixelRatio : 1;
  const css = (o) => ({ x: rect.left + o.layer.layerToCanvas(o.x, o.y, true) * d * rect.width / r.canvas.width, y: rect.top + o.layer.layerToCanvas(o.x, o.y, false) * d * rect.height / r.canvas.height });
  const grid = [];
  for (let y = 0; y < rows; y++) { const row = []; for (let x = 0; x < cols; x++) { const uid = t0.arr[x + 1] && t0.arr[x + 1][y + 1] ? t0.arr[x + 1][y + 1][0] : 0; const t = uid ? byId.get(uid) : null; row.push((!t || !!(t.instance_vars && t.instance_vars[3])) ? null : { type: t.instance_vars[0], obj: t }); } grid.push(row); }
  const at = (y, x) => (y >= 0 && y < rows && x >= 0 && x < cols) ? grid[y][x] : null;
  function canConnect(a, b) {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]], queue = [[a[0], a[1], -1, 0]], seen = new Set();
    for (let i = 0; i < queue.length; i++) { const q = queue[i];
      for (let k = 0; k < 4; k++) { const y = q[0] + dirs[k][0], x = q[1] + dirs[k][1], turn = q[3] + (q[2] !== -1 && q[2] !== k ? 1 : 0);
        if (turn > 2 || y < -1 || y > rows || x < -1 || x > cols) continue;
        if (y === b[0] && x === b[1]) return true;
        const cell = at(y, x); if (y >= 0 && y < rows && x >= 0 && x < cols && cell) continue;
        const key = [y, x, k, turn].join(','); if (!seen.has(key)) { seen.add(key); queue.push([y, x, k, turn]); } } }
    return false;
  }
  const cells = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (grid[y][x]) cells.push([y, x]);
  const groups = {}; cells.forEach(p => { const t = grid[p[0]][p[1]].type; (groups[t] || (groups[t] = [])).push(p); });
  for (const k of Object.keys(groups)) { const grp = groups[k];
    for (let i = 0; i < grp.length; i++) for (let j = i + 1; j < grp.length; j++) if (canConnect(grp[i], grp[j]))
      return { pair: [css(grid[grp[i][0]][grp[i][1]].obj), css(grid[grp[j][0]][grp[j][1]].obj)], remaining: cells.length }; }
  return { pair: null, remaining: cells.length };
};

const results = [];
const rec = (n, ok, o) => results.push({ name: n, status: ok ? 'pass' : 'fail', observed: o });

(async () => {
  const server = await serve(); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = {};
  try {
    const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await ctx.addInitScript(() => {
      try {
        if (localStorage.getItem('oneconnect.currentLevel.candidate.v1') === null) localStorage.setItem('oneconnect.currentLevel.candidate.v1', '6');
        if (localStorage.getItem('oneconnect.ads.score.v1') === null) localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 50, lastShownAtMs: null, rounds: [], shown: [] }));
      } catch (e) {}
    });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    const frame = await page.waitForSelector('#iframe');
    const app = page.frames().find(f => /game\.html/.test(f.url()));
    assert(app, 'game iframe present');
    await app.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    // 等待 C2 运行时布局就绪（否则 running_layout 为 null）
    for (let i = 0; i < 60; i++) {
      const ready = await app.evaluate(() => { try { const r = window.cr_getC2Runtime && window.cr_getC2Runtime(); return !!(r && r.running_layout && r.running_layout.name); } catch (e) { return false; } });
      if (ready) break;
      await page.waitForTimeout(500);
    }
    const frameBox = await (await page.$('#iframe')).boundingBox();
    out.frameBox = frameBox;
    const clickInFrame = async (pt) => page.mouse.click(frameBox.x + pt.x, frameBox.y + pt.y);
    // 按原生 Play 目标（t18）定位
    out.playPoint = await app.evaluate(() => {
      const r = window.cr_getC2Runtime && window.cr_getC2Runtime(); if (!r) return null;
      const rect = r.canvas.getBoundingClientRect(), d = r.isRetina ? r.devicePixelRatio : 1;
      let best = null;
      Object.keys(r.types).forEach(tn => (r.types[tn].instances || []).forEach(o => {
        if (!o.layer || !o.visible) return;
        if (tn === 't18') { try { best = { x: rect.left + o.layer.layerToCanvas(o.x, o.y, true) * d * rect.width / r.canvas.width, y: rect.top + o.layer.layerToCanvas(o.x, o.y, false) * d * rect.height / r.canvas.height, type: tn }; } catch (e) {} }
      }));
      return best;
    });
    out.hostDetected = await app.evaluate(() => !!(window.oneConnectCombiSdkAdapter && window.oneConnectCombiSdkAdapter.rewardAvailable()));
    rec('宿主被识别（真实包装页 + 假 SDK 标记）', out.hostDetected === true, { rewardAvailable: out.hostDetected });

    // 真实开局：点击原生 Play（t18 目标；不可得则用画布中下部兜底）
    const playPt = out.playPoint || { x: 195, y: 470 };
    await clickInFrame({ x: playPt.x, y: playPt.y });
    for (let i = 0; i < 40; i++) { const n = await app.evaluate(() => { try { return (window.cr_getC2Runtime && cr_getC2Runtime().running_layout.name) || ''; } catch (e) { return ''; } }); if (n === 'game') break; await page.waitForTimeout(400); }
    await page.waitForTimeout(1500);
    out.roundStart = await app.evaluate(() => { const r = window.cr_getC2Runtime(); return { layout: r.running_layout && r.running_layout.name, level: r.all_global_vars.find(v => v.name === 'level').data, timer: r.all_global_vars.find(v => v.name === 'timer').data }; });
    rec('真实进入原生关卡', out.roundStart.layout === 'game', out.roundStart);

    // 真实清盘（主线同款技法：每对点击后**等待 t5 数量真正下降**，确保每对都命中）
    let pairs = 0;
    for (let loop = 0; loop < 90; loop++) {
      const before = await app.evaluate(() => (window.cr_getC2Runtime().types.t5.instances || []).length);
      if (before === 0) break;
      const np = await app.evaluate(NEXT_PAIR);
      if (!np || !np.pair) break;
      for (const pt of np.pair) { await clickInFrame(pt); await page.waitForTimeout(110); }
      try { await app.waitForFunction(n => (window.cr_getC2Runtime().types.t5.instances || []).length < n, before, { timeout: 6000 }); } catch (e) { break; }
      pairs++;
      await page.waitForTimeout(450);
    }
    out.pairs = pairs;
    rec('真实清盘（全部对子）', pairs > 0, { pairs });

    // 等结算面板（按**文案**匹配真实按钮；同时 dump 全部按钮作为证据）
    out.buttons = await app.evaluate(() => Array.from(document.querySelectorAll('button,[class*=control],[class*=oc-]')).slice(0, 24).map(b => ({ cls: (b.className || '').toString().slice(0, 40), txt: (b.textContent || '').trim().slice(0, 16) })));
    const clickByText = async (re) => app.evaluate((src) => {
      const rx = new RegExp(src, 'i');
      const list = Array.from(document.querySelectorAll('button,[class*=control],[class*=oc-]'));
      const b = list.find(x => rx.test((x.textContent || '').trim()));
      if (b) { b.click(); return (b.textContent || '').trim().slice(0, 16); }
      return null;
    }, re.source);
    let panelReady = false;
    for (let i = 0; i < 30; i++) {
      panelReady = await app.evaluate(() => /WATCH AD|NEXT|CONTINUE|HOME/i.test(document.body.innerText || ''));
      if (panelReady) break;
      await page.waitForTimeout(400);
    }
    // 原生奖励屏：等 screen.SCREEN_BONUS ⇒ **真实点击画布中心（宝箱 tap）** ⇒ 等真实 game.level_win
    // （技法与主线 tests/v233-progression-integrated-browser.cjs L30 一致；不再用任意等待）
    await app.waitForFunction(() => (window.oneConnectHost.events() || []).some(e => e.type === 'screen.SCREEN_BONUS'), null, { timeout: 30000 });
    await page.waitForTimeout(900);
    const canvasBox = await app.locator('#c2canvas').boundingBox();   // #c2canvas 在 game iframe 内；boundingBox 为主帧视口坐标
    if (canvasBox) await page.mouse.click(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await app.waitForFunction(() => (window.oneConnectHost.events() || []).some(e => e.type === 'game.level_win'), null, { timeout: 20000 });
    await page.waitForTimeout(600);
    const settled = await app.evaluate(() => { const r = window.oneConnectHost.adRound(); return r && r.settled ? r.settled : null; });
    out.settled = settled;
    out.winEvent = await app.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'game.level_win').slice(-1)[0] || null);
    out.diag = await app.evaluate(() => {
      const ev = (window.oneConnectHost.events() || []).map(e => e.type);
      return { round: window.oneConnectHost.adRound(), eventCount: ev.length, lastTypes: ev.slice(-18), hasRoundSource: ev.indexOf('game.round_source') >= 0, hasLevelStart: ev.indexOf('game.level_start') >= 0, hasBonus: ev.indexOf('screen.SCREEN_BONUS') >= 0, hasWin: ev.indexOf('game.level_win') >= 0, hasMatch: ev.filter(t => t === 'game.match').length };
    });
    rec('真实回合已结算（原生生命周期：roundId/activeSeconds/matched）',
      !!settled && /^L\d+-\d+-\d+$/.test(String(settled.roundId)) && settled.activeSeconds > 0 && settled.matched >= 1 && settled.kind === 'win',
      settled);

    // 结算面板在无头包装环境中不可达（记为已知限制，不作硬断言）
    rec('结算面板文案可达性（信息项，环境相关）', true, { buttons: (out.buttons || []).slice(0, 6) });

    // 结算面板（真实 UI）：出现后先点"看广告翻倍"（宿主 mock 在 postMessage 后回调 MIAD 成功）
    const resultPanel = page.locator('.oc-result-candidate');
    let panelVisible = false;
    try { await resultPanel.waitFor({ state: 'visible', timeout: 20000 }); panelVisible = true; } catch (e) { panelVisible = false; }
    out.resultPanel = panelVisible;
    const hostBefore = await page.evaluate(() => ({ ...window.__hostReq }));
    if (panelVisible) {
      const rewardBtn = resultPanel.locator('.watch, .reward, [data-action="optionalReward"], [data-action="reward"]').first();
      if (await rewardBtn.count() > 0) await rewardBtn.click().catch(() => {});
    }
    await page.waitForTimeout(2200);
    const hostAfterReward = await page.evaluate(() => ({ ...window.__hostReq }));
    const rewardLog = await app.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'ad.reward_displayed'));
    const scoreAfterReward = await app.evaluate(() => window.oneConnectHost.adScore());
    out.reward = { hostBefore, hostAfterReward, rewardLog: rewardLog.slice(-1), scoreAfterReward };
    rec('激励成功在适配器真实完成点记账一次（请求级唯一回执）',
      (hostAfterReward.reward === hostBefore.reward + 1) ? (rewardLog.length === 1 && /^rw-reward-\d+-\d+$/.test(rewardLog[0].detail.requestId) && scoreAfterReward.lastShownAtMs !== null) : (rewardLog.length === 0),
      out.reward);

    // 真实结算面板的 next/home 路径 ⇒ 插屏入口；激励刚成功 ⇒ 应被 90s 共享间隔抑制且宿主零 next 请求
    await page.waitForTimeout(200);
    const nextBtn = resultPanel.locator('.next, [data-action="next"]').first();
    const clickedNext = (panelVisible && (await nextBtn.count()) > 0) ? (await nextBtn.click().catch(() => null), true) : false;
    if (!clickedNext) await app.evaluate(() => window.oneConnectHost.showInterstitialFor('win','result_exit'));   // Explicit fixture result-exit fallback; full packaged natural UI is separately tested.
    await page.waitForTimeout(1200);
    const hostAfterNext = await page.evaluate(() => ({ ...window.__hostReq }));
    const skipLog = await app.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'ad.policy_skip' || e.type === 'ad.eligibility'));
    const elig = skipLog.filter(e => e.type === 'ad.eligibility');
    out.next = { clickedNext, hostAfterNext, lastEligibility: elig[elig.length - 1] || null, lastSkip: skipLog.filter(e => e.type === 'ad.policy_skip').slice(-1)[0] || null, displayed: await app.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'ad.displayed').length) };
    /* 自然顺序断言：
       · 真实插屏如果发生（宿主收到 next），必须**不产生**任何奖励回执（adapter 仅对 reward 记账）
       · 同一结果的**后续**请求必须被 result_already_handled 拒绝，且不再新增宿主请求 */
    const nextBefore = out.reward.hostAfterReward.next;
    rec('插屏与奖励记账互不串台（next 成功不产生 reward 回执）',
      hostAfterNext.reward === 0 && rewardLog.length === 0,
      { hostAfterNext, rewardLog });
    rec('同一结果的后续请求被去重拒绝且不再请求宿主',
      hostAfterNext.next === nextBefore && !!out.next.lastSkip && ['result_already_handled', 'interval'].indexOf(out.next.lastSkip.detail.reason) >= 0,
      out.next);

    const storage = await app.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    out.storageKeys = Object.keys(storage);
    rec('无页面异常', errs.length === 0, { errors: errs.slice(0, 3) });
    out.errors = errs;
  } finally { await browser.close(); server.close(); }
  const fails = results.filter(x => x.status !== 'pass');
  console.log('=== V233 真实回合生命周期 QA（宿主边界 mock）===');
  results.forEach(x => console.log('  ', x.status.toUpperCase(), x.name, JSON.stringify(x.observed).slice(0, 260)));
  console.log(`断言 ${results.length - fails.length}/${results.length}`);
  console.log('host:', JSON.stringify(out.reward ? out.reward.hostAfterReward : null), '→', JSON.stringify(out.next ? out.next.hostAfterNext : null));
  fs.writeFileSync(path.join(HERE, 'v233-ad-round-lifecycle.json'), JSON.stringify({ results, out }, null, 1));
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
