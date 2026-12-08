#!/usr/bin/env node
/**
 * V233 阶段1 浏览器 mock 套件：插屏积分制的接线与遥测
 * 覆盖：关卡保护 / 6-12 累计 / 13+ 有意义失败 / 成功回执才扣 100 / 90s 内重复请求被拒 /
 *       失败(未填充)不扣分 / 离线跳过 / 挑战局跳过 / 区分真实 AHA 宿主与 mock
 * 运行：node tests/v233-ad-score-browser.cjs [rootDir]
 * 说明：本套件使用**注入的本地 mock provider**，因此明确标注 provider=mock；
 *       真实 AHA/Combi 宿主的能力在此环境**未验证**（rewardAvailable 应为 false）。
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const ROOT = path.resolve(process.argv[2] || 'analysis/v232_online_candidate/game');
assert(fs.existsSync(path.join(ROOT, 'ad-score-policy.js')), 'ad-score-policy.js present');
assert(fs.existsSync(path.join(ROOT, 'host-adapter.js')), 'host-adapter.js present');
const results = [];
const rec = (n, ok, o) => { results.push({ name: n, status: ok ? 'pass' : 'fail', observed: o }); };

const serve = (root) => new Promise(r => {
  const s = http.createServer((q, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});

(async () => {
  const server = await serve(ROOT); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = { root: ROOT, provider: 'mock', realHostVerified: false };
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, ['oneconnect.currentLevel.candidate.v1', '13']);
    await ctx.addInitScript(() => {
      // 仅在**键不存在**时预置积分 50（避免每次导航覆盖测试中途写入的状态）
      try { if (localStorage.getItem('oneconnect.ads.score.v1') === null) localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 50, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
    });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route('https://www.hippoobox.com/**', r => r.abort());
    await page.goto(base + '/game.html?onlineDemo=1');
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => {
      window.__ev = {}; window.addEventListener('oneconnect:event', e => { const t = e.detail && e.detail.type; if (t) (window.__ev[t] = window.__ev[t] || []).push(e.detail.detail || {}); }, true);
      window.__mockMode = 'success';
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok, fail) { window.__adCalls = (window.__adCalls || 0) + 1; if (kind !== 'Interstitial') { fail('unsupported'); return; } if (window.__mockMode === 'success') ok(); else fail('not viewed'); } });
    });
    out.mockAdAvailable = await page.evaluate(() => typeof window.oneConnectHost.setAdProvider === 'function');
    out.realHost = await page.evaluate(() => ({ rewardAvailable: !!(window.oneConnectCombiSdkAdapter && window.oneConnectCombiSdkAdapter.rewardAvailable && window.oneConnectCombiSdkAdapter.rewardAvailable()), hasParentSdk: !!(window.parent && window.parent.h5sdk) }));

    const playRound = async (level, outcome, seconds, matched, challenge) => page.evaluate(([lvl, oc, secs, m, ch]) => {
      const host = window.oneConnectHost;
      // 挑战模式：**只 monkey-patch isActive**（保留运行时其它 API，避免破坏 layout/hammer 的 toolStock 调用）
      const rt = window.oneConnectChallengeRuntime;
      if (rt) { if (ch) { rt.__origIsActive = rt.__origIsActive || rt.isActive; rt.isActive = function () { return true; }; } else if (rt.__origIsActive) { rt.isActive = rt.__origIsActive; delete rt.__origIsActive; } }
      host.emit('game.level_start', { level: lvl, score: 0 });
      for (let i = 0; i < m; i++) host.emit('game.match', { level: lvl, score: i });
      return new Promise(res => setTimeout(() => {
        host.emit('game.round_final', { kind: oc, level: lvl, activeSeconds: secs, matched: m });
        host.showInterstitialFor(oc,'result_exit').then(r => res(r));
      }, 60));
    }, [level, outcome, seconds, matched, challenge]);

    // 1) 关卡 5 受保护
    let r = await playRound(5, 'win', 60, 8, false);
    const ev1 = await page.evaluate(() => window.__ev['ad.eligibility'] || []);
    rec('关卡5受保护（eligible=false, protected_level）', r.status === 'skipped' && r.reason === 'protected_level', { r, eligibility: ev1.slice(-1) });

    // 2) 13+ 胜利：50→100 ⇒ eligible ⇒ mock success 扣 100
    r = await playRound(13, 'win', 60, 8, false);
    const s2 = await page.evaluate(() => window.oneConnectHost.adScore().score);
    rec('13+胜利达标并成功展示后扣100', r.status === 'returned' && s2 === 0, { r, score: s2 });

    // 3) 90 秒内第二个请求被拒（共享间隔）：预置 score=100 且 lastShownAtMs=now（间隔刚被占用）后重载
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 100, lastShownAtMs: Date.now(), rounds: [], shown: [] })); } catch (e) {}
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => {
      window.__ev = {}; window.addEventListener('oneconnect:event', e => { const t = e.detail && e.detail.type; if (t) (window.__ev[t] = window.__ev[t] || []).push(e.detail.detail || {}); }, true);
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok) { window.__adCalls = (window.__adCalls || 0) + 1; if (kind === 'Interstitial') ok(); } });
    });
    const before3 = await page.evaluate(() => (window.__adCalls || 0));
    const diag3 = await page.evaluate(() => ({ seed: localStorage.getItem('oneconnect.ads.score.v1'), snap: window.oneConnectHost.adScore(), now: Date.now() }));
    r = await playRound(13, 'win', 60, 8, false);
    const after3 = await page.evaluate(() => (window.__adCalls || 0));
    rec('90s 内重复请求被拒（interval，且未再请求 SDK）', r.status === 'skipped' && r.reason === 'interval' && after3 === before3, { r, before: before3, after: after3, diag: diag3 });

    // 4) 失败(未填充)不扣分：显式预置 score=100 且无间隔占用，然后让 SDK 返回失败
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 100, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => {
      window.__ev = {}; window.addEventListener('oneconnect:event', e => { const t = e.detail && e.detail.type; if (t) (window.__ev[t] = window.__ev[t] || []).push(e.detail.detail || {}); }, true);
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok, fail) { window.__adCalls = (window.__adCalls || 0) + 1; fail('not viewed'); } });
    });
    const s4Before = await page.evaluate(() => window.oneConnectHost.adScore().score);
    r = await playRound(13, 'win', 60, 8, false);
    const s4After = await page.evaluate(() => window.oneConnectHost.adScore().score);
    const noDed = await page.evaluate(() => window.__ev['ad.no_deduction'] || []);
    rec('未填充/失败不扣分（仅本轮 +50，广告未扣）', r.status !== 'returned' && s4Before === 100 && s4After === 150 && noDed.length >= 1,
      { r, before: s4Before, after: s4After, noDeduction: noDed.slice(-1) });

    // 5) 离线跳过
    await page.evaluate(() => { try { Object.defineProperty(navigator, 'onLine', { configurable: true, get: function () { return false; } }); } catch (e) {} });
    r = await playRound(13, 'win', 60, 8, false);
    rec('离线跳过（offline，不请求 SDK）', r.status === 'skipped' && r.reason === 'offline', r);

    // 6) 挑战局跳过（保持既有隔离）
    await page.evaluate(() => { try { Object.defineProperty(navigator, 'onLine', { configurable: true, get: function () { return true; } }); } catch (e) {} });
    r = await playRound(13, 'win', 60, 8, true);
    rec('挑战局跳过（daily_challenge）', r.status === 'skipped' && r.reason === 'daily_challenge', r);

    // 6.5) 预加载能力：只探测、绝不调用（事件在模块加载时发射 ⇒ 读宿主自身遥测缓冲）
    const preloadLog = await page.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'ad.preload'));
    rec('宿主日志含 ad.preload 且 mock 环境标为不可用（不调用）', preloadLog.length >= 1 && preloadLog[0].detail.available === false && preloadLog[0].detail.called === false,
      { record: preloadLog[0] || null });
    const stubDetect = await page.evaluate(() => {
      window.__preloadCalls = 0;
      window.h5sdk = { init: function () {}, adConfig: function () {}, adBreak: function () {}, preloadAd: function () { window.__preloadCalls++; } };
      const cap = window.oneConnectHost.adPreloadCapability();
      return { cap: cap, calls: window.__preloadCalls };
    });
    rec('桩 SDK 能力探测识别 perType 且零调用', stubDetect.cap.available === true && stubDetect.cap.perType.indexOf('preloadAd') >= 0 && stubDetect.calls === 0 && stubDetect.cap.official.adConfig === true,
      stubDetect);

    // 6.6) 横竖屏切换不重复请求
    const beforeRot = await page.evaluate(() => ({ calls: window.__adCalls || 0, snap: window.oneConnectHost.adScore() }));
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(700);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    const afterRot = await page.evaluate(() => ({ calls: window.__adCalls || 0, snap: window.oneConnectHost.adScore() }));
    rec('横竖屏切换不重复请求（SDK 调用与积分均不变）', afterRot.calls === beforeRot.calls && afterRot.snap.score === beforeRot.snap.score && afterRot.snap.lastShownAtMs === beforeRot.snap.lastShownAtMs,
      { before: beforeRot, after: afterRot });

    // 6.7) 重复结算 / 复活：同一 roundId 二次结算不得重复加分或重复扣分
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 100, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => {
      window.__ev = {}; window.addEventListener('oneconnect:event', e => { const t = e.detail && e.detail.type; if (t) (window.__ev[t] = window.__ev[t] || []).push(e.detail.detail || {}); }, true);
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok) { window.__adCalls = (window.__adCalls || 0) + 1; if (kind === 'Interstitial') ok(); } });
      // 仅发一次 level_start（同一 round），随后两次 round_final ⇒ 模拟重复结算/复活
      window.oneConnectHost.emit('game.level_start', { level: 13, score: 0 });
      window.oneConnectHost.emit('game.match', { level: 13 });
    });
    const firstSettle = await page.evaluate(() => { window.oneConnectHost.emit('game.round_final', { kind: 'win', level: 13 }); return window.oneConnectHost.showInterstitialFor('win','result_exit'); });
    const afterFirst = await page.evaluate(() => window.oneConnectHost.adScore().score);
    const secondSettle = await page.evaluate(() => { window.oneConnectHost.emit('game.round_final', { kind: 'win', level: 13 }); return window.oneConnectHost.showInterstitialFor('win','result_exit'); });
    const afterSecond = await page.evaluate(() => window.oneConnectHost.adScore().score);
    const elig = await page.evaluate(() => window.__ev['ad.eligibility'] || []);
    rec('重复结算：首次成功扣100、二次被同一结果去重（不再加分/不再扣分/不再请求 SDK）',
      firstSettle.status === 'returned' && firstSettle.deducted === true && afterFirst === 50 && secondSettle.status === 'skipped' && secondSettle.reason === 'result_already_handled' && afterSecond === 50 &&
      elig.length >= 2 && elig[elig.length - 1].reason === 'result_already_handled' && elig[elig.length - 1].eligible === false && (elig[elig.length - 1].added === undefined || elig[elig.length - 1].added === 0),
      { firstSettle, afterFirst, secondSettle, afterSecond, lastEligibility: elig[elig.length - 1] || null, note: 'seed 100 + win 50 - 100 = 50；同结果二次请求被 result_already_handled 拒绝且零额外计分' });

    // 6.8) Banner/事件总线无回归（静态：combi-sdk-adapter 未被我改动；运行时：事件仍正常分发）
    const busOK = await page.evaluate(() => {
      try {
        window.oneConnectHost.emit('game.round_source', { level: 13, resumed: false, configured: true });
        window.oneConnectHost.emit('screen.SCREEN_HOME', {});
        return typeof window.oneConnectCombiSdkAdapter !== 'undefined';
      } catch (e) { return false; }
    });
    rec('Banner 适配器存在且事件总线可用（真实包装页未验证）', busOK === true, { busOK });

    // 6.9) 边界1：game.level_fail 仅置 pending 且**无限期**（不因 6s 等任意超时结算）；复活沿用同一 roundId 且只记 win
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 50, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
      const h = window.oneConnectHost;
      h.emit('game.round_source', { level: 13, resumed: false, configured: true });
      for (let i = 0; i < 4; i++) h.emit('game.match', { level: 13 });
      h.emit('game.level_fail', { level: 13 });
    });
    await page.waitForTimeout(8000);                       // 远超任何"宽限超时"：仍不得结算
    const pending = await page.evaluate(() => window.oneConnectHost.adRound());
    rec('边界1a：pending fail 超过 8s 仍未结算（无任意超时）', !!pending.current && !pending.current.closed && pending.settled === null, pending);
    const revived = await page.evaluate(() => {
      const h = window.oneConnectHost;
      h.emit('game.round_source', { level: 13, resumed: true, configured: false });   // 复活/继续 ⇒ 清除 pending、同一 roundId
      h.emit('screen.SCREEN_BONUS', { level: 13 });                                    // 原生胜利
      return window.oneConnectHost.adRound();
    });
    // 计分发生在插屏判定时（recordRound 在 v233Interstitial 内）⇒ 调用一次以核对"同一 roundId 记 win"
    const reviveAttempt = await page.evaluate(() => window.oneConnectHost.showInterstitialFor('win','result_exit'));
    const reviveElig = await page.evaluate(() => (window.oneConnectHost.events() || []).filter(e => e.type === 'ad.eligibility').slice(-1)[0] || null);
    const scoreRevive = await page.evaluate(() => window.oneConnectHost.adScore());
    rec('边界1b：复活沿用同一 roundId 且记 win（绝不先失败后胜利）',
      !!revived.settled && revived.settled.kind === 'win' && revived.settled.roundId === pending.current.id &&
      !!reviveElig && reviveElig.detail.roundId === pending.current.id && reviveElig.detail.added === 50 && reviveElig.detail.trigger === 'win',
      { settled: revived.settled, attempt: reviveAttempt, eligibility: reviveElig ? reviveElig.detail : null, score: scoreRevive.score });

    // 6.10) 边界2+3：早期失败面板动作 ⇒ 同步结算为 fail（不等超时）；同一结果二次请求被拒且不再请求 SDK
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 100, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok, fail) { window.__adCalls = (window.__adCalls || 0) + 1; fail('not viewed'); } });
      const h = window.oneConnectHost;
      h.emit('game.round_source', { level: 13, resumed: false, configured: true });
      h.emit('game.match', { level: 13 });
      h.emit('game.level_fail', { level: 13 });            // pending（本局无有效时长/无消除 ⇒ 不应计分）
    });
    const early = await page.evaluate(() => {
      const before = window.oneConnectHost.adRound();
      const promise = window.oneConnectHost.showInterstitialFor('fail','result_exit');   // 玩家离开失败结果 ⇒ 同步落定
      const after = window.oneConnectHost.adRound();
      return { beforeSettled: before.settled, afterSettled: after.settled, promise: promise };
    });
    await page.waitForTimeout(400);
    const earlyScore = await page.evaluate(() => window.oneConnectHost.adScore());
    rec('边界2：早期失败动作同步落定为 fail（settled 立即出现）',
      !!early.afterSettled && early.afterSettled.kind === 'fail' && early.beforeSettled === null,
      { after: early.afterSettled, score: earlyScore.score });
    const dupCallsBefore = await page.evaluate(() => (window.__adCalls || 0));
    const dup = await page.evaluate(() => window.oneConnectHost.showInterstitialFor('fail','result_exit'));
    const dupCallsAfter = await page.evaluate(() => (window.__adCalls || 0));
    rec('边界3：同一结果二次请求被拒（result_already_handled）且零额外 SDK 请求',
      !!dup && dup.reason === 'result_already_handled' && dupCallsAfter === dupCallsBefore,
      { dup: dup, before: dupCallsBefore, after: dupCallsAfter });

    // 6.11) 真实奖励回执（适配器唯一完成点所用同一 API）后**立即**插屏 ⇒ 共享 90s 间隔抑制，且不请求 SDK
    await page.evaluate(() => {
      try { localStorage.setItem('oneconnect.ads.score.v1', JSON.stringify({ v: 1, score: 100, lastShownAtMs: null, rounds: [], shown: [] })); } catch (e) {}
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    const crossEntry = await page.evaluate(async () => {
      window.__adCalls = 0;
      window.oneConnectHost.setAdProvider({ showAd: function (kind, ok, fail) { window.__adCalls++; fail('not viewed'); } });
      const h = window.oneConnectHost;
      h.emit('game.round_source', { level: 13, resumed: false, configured: true });
      h.emit('game.match', { level: 13 });
      h.emit('screen.SCREEN_BONUS', { level: 13 });
      // 任意入口的真实奖励成功 ⇒ 必须占用同一共享间隔
      const note = h.noteAdDisplayed('rewarded', 'rw-cross-entry-1');
      const early = await h.showInterstitialFor('win');
      const attempt = await h.showInterstitialFor('win','result_exit');
      return { note: note, early:early, attempt: attempt, calls: window.__adCalls };
    });
    await page.waitForTimeout(300);
    const crossCalls = await page.evaluate(() => window.__adCalls);
    rec('native analytics is deferred until actual result exit',crossEntry.early&&crossEntry.early.reason==='deferred_result_exit',{early:crossEntry.early});
    rec('真实奖励回执后立即插屏被 90s 共享间隔抑制（跨入口同一时钟，零 next 请求）',
      !!crossEntry.attempt && crossEntry.attempt.status === 'skipped' && crossEntry.attempt.reason === 'interval' && crossCalls === 0,
      { note: crossEntry.note, attempt: crossEntry.attempt, before: crossEntry.calls, after: crossCalls });

    // 7) 区分真实宿主与 mock
    rec('环境为 mock（真实 AHA/Combi 宿主未验证）', out.realHost.rewardAvailable === false, out.realHost);
    rec('无页面异常（预加载探测后）', errs.length === 0, { errors: errs.slice(0, 3) });
    rec('无页面异常', errs.length === 0, { errors: errs.slice(0, 3) });
    out.events = await page.evaluate(() => Object.keys(window.__ev || {}));
    out.errors = errs;
  } finally { await browser.close(); server.close(); }
  const fails = results.filter(x => x.status !== 'pass');
  console.log('=== V233 阶段1 浏览器 mock 套件（provider=mock）===');
  console.log(out.realHost);
  results.forEach(x => console.log('  ', x.status.toUpperCase(), x.name, JSON.stringify(x.observed).slice(0, 220)));
  console.log(`断言 ${results.length - fails.length}/${results.length}`);
  fs.writeFileSync(path.join(__dirname, 'v233-ad-score-browser.json'), JSON.stringify({ results, out }, null, 1));
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
