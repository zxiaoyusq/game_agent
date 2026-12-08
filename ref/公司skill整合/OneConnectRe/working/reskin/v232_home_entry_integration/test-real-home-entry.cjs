#!/usr/bin/env node
/**
 * test-real-home-entry.cjs — V232 首页三入口 **真实游戏** 浏览器 QA（Playwright）
 *
 * 与主代理 tests/v232-weekly-race-browser.cjs 同风格：
 *   单 chromium 实例 + 多 context/page；独立 HTTP server；外层 index.html 的 #iframe 内是真实游戏；
 *   context.addInitScript 注入本任务模块并 seed 当前等级；等待 #oc-loading 隐藏后再查 UI。
 *
 * 数据集：自有 fixture 内的**只读副本** OneConnectRe/analysis/dsh_v232_home_fixture/real
 *        （来自主候选 release_p3_art_r2；已把两张 GPT 图标放入 game/images/）。
 *        主工作区与主候选**不被修改**。
 *
 * 运行：node test-real-home-entry.cjs [--shots]
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const HERE = __dirname;
const MODULE = path.join(HERE, 'online-home-entry.js');
const ROOT = path.resolve(HERE, '..', '..', '..', 'analysis', 'dsh_v232_home_fixture', 'real');
const SHOTS = path.join(HERE, 'screenshots');
const WANT_SHOTS = process.argv.includes('--shots');

const LANGS = ['en', 'zh', 'es', 'pt', 'fr', 'ur', 'hi', 'ru', 'ar', 'id', 'th', 'tr', 'bn'];
const VIEWPORTS = [
  { name: '320x720', width: 320, height: 720 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '720x480-landscape', width: 720, height: 480 }
];
const LEVEL_KEY = 'oneconnect.currentLevel.candidate.v1';

function serve(root) {
  const server = http.createServer((req, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

const results = [];
function rec(name, ok, observed) { results.push({ name, status: ok ? 'pass' : 'fail', observed }); }

async function probeGame(child, cfg) {
  return child.evaluate((cfg) => {
    const api = window.oneConnectHomeFeatureEntries;
    const out = { api: !!api, menu: null, level: null, avail: {}, entries: {}, plate: {}, lock: {}, toast: null, opened: [] };
    if (!api) return out;
    const st = api.state();
    out.menu = st.menu; out.level = st.level; out.avail = st.available; out.blocked = st.blocked; out.rtl = st.rtl; out.lang = st.lang;
    const vis = (sel) => { const e = document.querySelector(sel); if (!e || e.hidden) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && e.getBoundingClientRect().width > 0; };
    const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
    for (const kind of ['challenge', 'weekly']) {
      const sel = '#oc-' + kind + '-entry';
      const e = document.querySelector(sel);
      const cs = e ? getComputedStyle(e) : null;
      const csb = e ? getComputedStyle(e, '::before') : null;      // 底板在 ::before 上（根按钮不占 border）
      out.entries[kind] = { visible: vis(sel), rect: rect(sel), locked: e ? e.classList.contains('is-locked') : null,
        label: e && e.querySelector('.oc-fe-label') ? e.querySelector('.oc-fe-label').textContent : null,
        gallery: e ? e.querySelector('.oc-fe-art') ? e.querySelector('.oc-fe-art').getAttribute('src') : null : null };
      out.plate[kind] = csb ? { borderImageSource: String(csb.borderImageSource || ''), backgroundImage: String(cs.backgroundImage || ''), zIndex: cs.zIndex } : null;
      const lk = e ? e.querySelector('.oc-lock') : null;
      out.lock[kind] = lk ? { src: lk.getAttribute('src'), hidden: !!lk.hidden } : null;
    }
    out.daily = rect('#oc-daily-entry');
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    out.dailyCyBand = [vh * 0.36, vh * 0.56];   // 无 daily 时（level<3）用 t18 锚落点带作参照
    out.bodyClasses = document.body.className;
    out.langApi = !!(window.oneConnectI18n && window.oneConnectI18n.set);
    out.controllers = { challenge: !!window.oneConnectDailyChallenge, weekly: !!window.oneConnectWeeklyRace };
    out.cfg = cfg;
    return out;
  }, cfg);
}

(async () => {
  if (!fs.existsSync(ROOT)) { console.error('缺少 fixture 真实副本:', ROOT); process.exit(2); }
  if (!fs.existsSync(MODULE)) { console.error('缺少模块:', MODULE); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const summary = [];
  try {
    /* ---------- A. 等级门槛 + 锁定/解锁 + 真实控制器打开（390x844, en） ---------- */
    for (const level of [1, 3, 5, 8]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
      const errors = [];
      await ctx.addInitScript({ path: MODULE });                  // 注入本任务模块（所有 frame，加载前即可用）
      await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, String(level)]);
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://www.hippoobox.com/**', r => r.abort());
      await page.goto(base + '/index.html?onlineDemo=1');
      const fl = page.frameLocator('#iframe');
      const child = page.frames().find(f => f !== page.mainFrame());
      await fl.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
      await child.evaluate(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, String(level)]);
      await child.evaluate(() => { window.oneConnectHomeFeatureEntries && window.oneConnectHomeFeatureEntries.install(); });
      await page.waitForTimeout(900);                              // 让轮询刷新一次 layout/状态
      const d = await probeGame(child, { level });
      const expCh = level >= 5, expWk = level >= 8;
      rec(`L${level} module present`, d.api, { menu: d.menu, level: d.level });
      rec(`L${level} entries visible`, d.entries.challenge.visible && d.entries.weekly.visible, { ch: d.entries.challenge.visible, wk: d.entries.weekly.visible });
      rec(`L${level} lock state`, d.entries.challenge.locked === !expCh && d.entries.weekly.locked === !expWk,
          { chLocked: d.entries.challenge.locked, expCh: !expCh, wkLocked: d.entries.weekly.locked, expWk: !expWk });
      rec(`L${level} plate is real art`, /ui-blue-button\.webp/.test(d.plate.challenge.borderImageSource) && !/gradient/.test(d.plate.challenge.backgroundImage),
          { bi: d.plate.challenge.borderImageSource.slice(0, 60), bg: d.plate.challenge.backgroundImage });
      rec(`L${level} lock uses ui-lock.webp`, /ui-lock\.webp/.test(String(d.lock.challenge.src)), { src: d.lock.challenge.src });
      rec(`L${level} icons are GPT controls`, /ui-challenge-entry\.webp/.test(String(d.entries.challenge.gallery)) && /ui-weekly-entry\.webp/.test(String(d.entries.weekly.gallery)),
          { ch: d.entries.challenge.gallery, wk: d.entries.weekly.gallery });
      const bandOk = (d.entries.challenge.rect && d.entries.challenge.rect.cy > d.dailyCyBand[0] && d.entries.challenge.rect.cy < d.dailyCyBand[1]);
      rec(`L${level} same row as daily (or t18 band)`,
          (d.daily && d.daily.cy > 0) ? Math.abs(d.entries.challenge.rect.cy - d.daily.cy) <= 3 : bandOk,
          { dailyCy: d.daily && d.daily.cy, chCy: d.entries.challenge.rect && d.entries.challenge.rect.cy, band: d.dailyCyBand });
      rec(`L${level} z below modals`, parseInt(d.plate.challenge.zIndex, 10) < 60, { z: d.plate.challenge.zIndex });
      rec(`L${level} no page errors`, errors.length === 0, { errors: errors.slice(0, 3) });

      // 点击**之前**拍自然首页（不做任何 DOM 隐藏/伪造，保留真实层级）：
      // 这是每个 level 唯一的首页截图文件 real-level<N>-en-390x844.png
      if (WANT_SHOTS) await page.screenshot({ path: path.join(SHOTS, `real-level${level}-en-390x844.png`) });

      if (!expCh) {                                                // 未开放：点击应弹本地化提示
        await child.evaluate(() => { document.querySelector('#oc-challenge-entry').click(); });
        await page.waitForTimeout(150);
        const t = await child.evaluate(() => { const e = document.querySelector('#oc-fe-toast'); return e ? { show: e.getAttribute('data-show'), text: e.textContent } : null; });
        rec(`L${level} locked click shows notice`, !!t && t.show === '1' && /5/.test(t.text), t);
      } else {                                                     // 已开放：点击应调用真实控制器
        const opened = await child.evaluate(() => {
          const before = { ch: !!document.querySelector('#oc-challenge'), wk: !!document.querySelector('#oc-race') };
          document.querySelector('#oc-challenge-entry').click();
          return { before: before, afterCh: !!document.querySelector('#oc-challenge'), state: window.oneConnectDailyChallenge && window.oneConnectDailyChallenge.state ? 'hasState' : 'noState' };
        });
        rec(`L${level} unlocked click acts`, opened.afterCh || opened.state === 'hasState', opened);
        // 点击后的"打开态"另存为独立文件，绝不复用首页文件名
        if (WANT_SHOTS) await page.screenshot({ path: path.join(SHOTS, `real-level${level}-challenge-open.png`) });
      }
      summary.push({ case: `level ${level}`, fails: results.filter(r => r.status === 'fail').length });
      await ctx.close();
    }

    /* ---------- B. 13 语言 × 4 视口（level 8，单 context 复用，快） ---------- */
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
      await ctx.addInitScript({ path: MODULE });
      await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, '8']);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('https://www.hippoobox.com/**', r => r.abort());
      await page.goto(base + '/index.html?onlineDemo=1');
      const fl = page.frameLocator('#iframe');
      const child = page.frames().find(f => f !== page.mainFrame());
      await fl.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
      await child.evaluate(() => { window.oneConnectHomeFeatureEntries && window.oneConnectHomeFeatureEntries.install(); });
      await page.waitForTimeout(600);
      const canSetLang = await child.evaluate(() => !!(window.oneConnectI18n && window.oneConnectI18n.set));
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(250);
        for (const lang of LANGS) {
          if (canSetLang) { await child.evaluate(c => window.oneConnectI18n.set(c), lang); await page.waitForTimeout(450); }   // > 模块 250ms 轮询，避免取到上一语言
          const d = await probeGame(child, { lang, vp: vp.name });
          const expect = await child.evaluate(l => {
            const c = window.oneConnectHomeFeatureEntries._copy;
            return { ch: c.challenge[l] || c.challenge.en, wk: c.weekly[l] || c.weekly.en };
          }, lang);
          const okLabels = d.entries.challenge.label === expect.ch && d.entries.weekly.label === expect.wk;
          const inside = ['challenge', 'weekly'].every(k => d.entries[k].rect && d.entries[k].rect.x >= -1 && d.entries[k].rect.y >= -1);
          const touch = ['challenge', 'weekly'].every(k => d.entries[k].rect && Math.min(d.entries[k].rect.w, d.entries[k].rect.h) >= 44);
          const rtlOk = (lang === 'ar' || lang === 'ur') ? (d.entries.challenge.rect.cx > d.entries.weekly.rect.cx) : (d.entries.challenge.rect.cx < d.entries.weekly.rect.cx);
          rec(`i18n ${lang} ${vp.name} labels`, okLabels, { got: d.entries.challenge.label, want: expect.ch, got2: d.entries.weekly.label, want2: expect.wk });
          rec(`layout ${lang} ${vp.name} inside+touch`, inside && touch, { ch: d.entries.challenge.rect, wk: d.entries.weekly.rect });
          rec(`rtl ${lang} ${vp.name}`, rtlOk, { chCx: d.entries.challenge.rect.cx, wkCx: d.entries.weekly.rect.cx, rtl: d.rtl });
          if (WANT_SHOTS && (lang === 'zh' || lang === 'ar') && vp.name === '390x844') {
            await page.screenshot({ path: path.join(SHOTS, `real-level8-${lang}-390x844.png`) });
          }
        }
      }
      if (WANT_SHOTS) {
        await page.setViewportSize({ width: 720, height: 480 }); await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(SHOTS, 'real-level8-landscape-720x480.png') });
      }
      rec('matrix no page errors', errors.length === 0, { errors: errors.slice(0, 3) });
      await ctx.close();
    }

    /* ---------- C. 无在线服务（去掉 onlineDemo）⇒ 不应显示新权益 ---------- */
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
      await ctx.addInitScript({ path: MODULE });
      await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, '8']);
      const page = await ctx.newPage();
      await page.route('https://www.hippoobox.com/**', r => r.abort());
      await page.goto(base + '/index.html');
      const fl = page.frameLocator('#iframe');
      const child = page.frames().find(f => f !== page.mainFrame());
      await fl.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
      await child.evaluate(() => { window.oneConnectHomeFeatureEntries && window.oneConnectHomeFeatureEntries.install(); });
      await page.waitForTimeout(700);
      const d = await probeGame(child, { onlineDemo: false });
      rec('no-service hides new entries', d.entries.challenge.visible === false && d.entries.weekly.visible === false,
          { ch: d.entries.challenge.visible, wk: d.entries.weekly.visible, avail: d.avail, controllers: d.controllers });
      if (WANT_SHOTS) await page.screenshot({ path: path.join(SHOTS, 'real-noservice-390x844.png') });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  const fails = results.filter(r => r.status !== 'pass');
  console.log('\n=== 真实游戏 QA 汇总 ===');
  console.log(`断言 ${results.length - fails.length}/${results.length} 通过`);
  for (const f of fails) console.log(`  FAIL ${f.name} ${JSON.stringify(f.observed)}`);
  fs.writeFileSync(path.join(HERE, 'real-qa-report.json'), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 1));
  console.log('报告: real-qa-report.json');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
