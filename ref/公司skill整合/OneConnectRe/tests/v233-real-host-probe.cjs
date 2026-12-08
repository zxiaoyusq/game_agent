#!/usr/bin/env node
/**
 * V233 阶段1：真实宿主探测（**只读**，不伪造任何广告行为）
 *
 * 目的：区分「真实宿主/SDK 环境」与「mock」——在**不拦截** hippoobox 请求的前提下加载候选根包装页
 *       `analysis/v232_online_candidate/index.html`（它使用 One Connect 自有 app 5027342 + 官方
 *       `h5sdk.adConfig({preloadAdBreaks:'on'})`），记录：
 *         · SDK 脚本是否加载成功、`window.h5sdk` 与 `adBreak/adConfig` 是否存在
 *         · 子 iframe 是否启动、其 `oneConnectCombiSdkAdapter.rewardAvailable()` 结果
 *         · 包装页是否具备"广告容器"特征（如 AHA/MRAID bridge 注入）
 *       任何广告填充/展示**一律不去伪造**；无真实容器时明确标注未验证。
 * 运行：node tests/v233-real-host-probe.cjs
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', 'analysis', 'v232_online_candidate');   // 包装页所在目录（只读服务）
assert(fs.existsSync(path.join(ROOT, 'index.html')), 'wrapper index.html present');
assert(fs.existsSync(path.join(ROOT, 'game', 'host-adapter.js')), 'game build present');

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
  const out = { wrapper: base + '/index.html', sdkRequests: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    page.on('request', r => { const u = r.url(); if (/adsdk|hippoobox/i.test(u)) out.sdkRequests.push(u); });
    // 刻意**不拦截** hippoobox —— 观察真实 SDK 是否可加载
    await page.goto(base + '/index.html', { waitUntil: 'load', timeout: 60000 }).catch(e => out.gotoError = String(e.message));
    await page.waitForTimeout(6000);
    out.parent = await page.evaluate(() => {
      const h = window.h5sdk;
      const methods = h ? Object.keys(h).filter(k => typeof h[k] === 'function') : [];
      return {
        hasH5sdk: !!h,
        methods: methods,
        hasAdBreak: !!(h && typeof h.adBreak === 'function'),
        hasAdConfig: !!(h && typeof h.adConfig === 'function'),
        hasInit: !!(h && typeof h.init === 'function'),
        preloadish: methods.filter(k => /preload/i.test(k)),
        containerHints: {
          mraid: typeof window.mraid !== 'undefined',
          aha: typeof window.AHA !== 'undefined' || typeof window.aha !== 'undefined',
          androidBridge: typeof window.Android !== 'undefined' || typeof window.AndroidBridge !== 'undefined',
          webkitBridge: typeof window.webkit !== 'undefined' && !!(window.webkit.messageHandlers)
        },
        framePresent: !!document.getElementById('iframe')
      };
    });
    const frame = page.frames().find(f => f !== page.mainFrame());
    out.frame = frame ? await frame.evaluate(() => ({
      hasHost: !!window.oneConnectHost,
      adScoreSupported: !!(window.oneConnectHost && typeof window.oneConnectHost.adScore === 'function'),
      rewardAvailable: !!(window.oneConnectCombiSdkAdapter && window.oneConnectCombiSdkAdapter.rewardAvailable && window.oneConnectCombiSdkAdapter.rewardAvailable()),
      layout: (window.cr_getC2Runtime && window.cr_getC2Runtime().running_layout && window.cr_getC2Runtime().running_layout.name) || null
    })).catch(e => ({ error: String(e.message) })) : null;
    out.errors = errs.slice(0, 5);
    console.log(JSON.stringify(out, null, 1));
  } finally { await browser.close(); server.close(); }
  fs.writeFileSync(path.join(HERE, 'v233-real-host-probe.json'), JSON.stringify(out, null, 1));
})().catch(e => { console.error('FATAL', e); process.exit(2); });
