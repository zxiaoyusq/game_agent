#!/usr/bin/env node
/**
 * test-home-entry.cjs — V232 首页三入口 真实 Chromium 验证
 *
 * 运行：node test-home-entry.cjs            （默认全部场景 + 截图）
 *       node test-home-entry.cjs --no-shots （只跑断言，不截图）
 *
 * 说明：
 *  · 使用**本机已安装的 Chromium/Chrome/Edge**（headless + --dump-dom / --screenshot），
 *    无需 npm 依赖；主项目 Playwright 若可用可另接。
 *  · fixture（FAKE 控制器）位于 OneConnectRe/analysis/dsh_v232_home_fixture/（被 gitignore），
 *    本脚本会把**真实交付模块**复制进去，以真实 <script src> 方式加载。
 *  · 真实游戏未参与；fixture 页面显式标注 "NOT the real game"。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const MODULE = path.join(HERE, 'online-home-entry.js');
const FIXTURE = path.resolve(HERE, '..', '..', '..', 'analysis', 'dsh_v232_home_fixture');
const SHOTS = path.join(HERE, 'screenshots');
const NO_SHOTS = process.argv.includes('--no-shots');

const LANGS = ['en', 'zh', 'es', 'pt', 'fr', 'ur', 'hi', 'ru', 'ar', 'id', 'th', 'tr', 'bn'];
const VIEWPORTS = [
  { name: 'iphone-390x844', w: 390, h: 844 },
  { name: 'small-320x568', w: 320, h: 568 },
  { name: 'tall-412x915', w: 412, h: 915 },
  { name: 'landscape-844x390', w: 844, h: 390 }
];

function findBrowser() {
  const la = process.env.LOCALAPPDATA || '';
  const cands = [];
  for (const root of [path.join(la, 'ms-playwright'), path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')]) {
    try {
      if (fs.existsSync(root)) {
        for (const d of fs.readdirSync(root)) {
          for (const sub of ['chrome-win64', 'chrome-win']) {
            cands.push(path.join(root, d, sub, 'chrome.exe'));
          }
        }
      }
    } catch (_) {}
  }
  cands.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
  cands.push('C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe');
  cands.push('C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe');
  cands.push('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
  for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch (_) {} }
  return null;
}

function url(params) {
  const q = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return 'file:///' + path.join(FIXTURE, 'index.html').replace(/\\/g, '/') + '?' + q;
}

function runDump(browser, params) {
  const out = execFileSync(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--window-size=${params.w},${params.h}`,           // ★ 必须固定视口，否则 headless 默认 800x600 会误判横屏
    '--virtual-time-budget=3000', '--dump-dom', url(params)
  ], { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const m = out.match(/<pre id="out">([\s\S]*?)<\/pre>/);
  if (!m) throw new Error('未找到 #out（dump 长度 ' + out.length + '）');
  const txt = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
  if (txt.trim() === 'PENDING') throw new Error('页面未完成断言（PENDING）');
  return JSON.parse(txt);
}

function shot(browser, params, file) {
  execFileSync(browser, [
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--window-size=${params.w},${params.h}`, '--virtual-time-budget=3000',
    `--screenshot=${file}`, url(params)
  ], { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
}

function checkCase(name, data, extra) {
  const fails = data.results.filter(r => r.status !== 'pass');
  const extraFails = (extra || []).filter(Boolean);
  return { name, total: data.results.length, fails, extraFails, data };
}

function main() {
  const browser = findBrowser();
  if (!browser) {
    console.error('UNKNOWN: 未找到本机 Chromium/Chrome/Edge，可执行文件不可用 ⇒ 浏览器验证未完成');
    process.exit(2);
  }
  console.log('browser:', browser);
  if (!fs.existsSync(MODULE)) { console.error('缺少交付模块:', MODULE); process.exit(2); }
  if (!fs.existsSync(FIXTURE)) { console.error('缺少 fixture:', FIXTURE); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.copyFileSync(MODULE, path.join(FIXTURE, 'online-home-entry.js'));   // fixture 以真实 <script src> 加载交付模块
  console.log('fixture:', FIXTURE, '| 截图目录:', SHOTS, NO_SHOTS ? '(跳过)' : '');

  const cases = [];
  /* 1) 13 语言 × 4 视口（level=8 ⇒ 两端都解锁，验证文案/布局/RTL/横屏） */
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      cases.push({ name: `i18n+layout ${lang} ${vp.name}`, params: { lang, w: vp.w, h: vp.h, level: 8, layout: 'menu', avail: 'both' } });
    }
  }
  /* 2) 关卡门槛：1 / 3 / 5 / 8 */
  for (const lv of [1, 3, 5, 8]) {
    cases.push({ name: `level ${lv}`, params: { lang: 'en', w: 390, h: 844, level: lv, layout: 'menu', avail: 'both' } });
  }
  /* 3) 锁定提示的关键语言（含 RTL） */
  for (const lang of ['en', 'zh', 'ar']) {
    cases.push({ name: `locked-toast ${lang}`, params: { lang, w: 390, h: 844, level: 1, layout: 'menu', avail: 'both' } });
  }
  /* 4) menu 之外隐藏 / 弹窗隐藏 / 无授权服务隐藏 */
  cases.push({ name: 'hidden in game layout', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'game', avail: 'both' } });
  cases.push({ name: 'hidden while daily modal open', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'both', modal: 'daily' } });
  cases.push({ name: 'no authorized service ⇒ hidden', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'none' } });
  cases.push({ name: 'only challenge available', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'challenge' } });
  cases.push({ name: 'only weekly available', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'weekly' } });
  cases.push({ name: 'daily entry absent (anchor=0)', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'both', anchor: 0 } });
  /* 5) 通用提示：优先共享接口 vs fallback 新手引导文字条 */
  cases.push({ name: 'notice shared (oneConnectCommonNotice preferred)', params: { lang: 'en', w: 390, h: 844, level: 1, layout: 'menu', avail: 'both', notice: 'shared' } });
  cases.push({ name: 'notice fallback (ui-tutorial-card, top)', params: { lang: 'en', w: 390, h: 844, level: 1, layout: 'menu', avail: 'both', notice: 'fallback' } });
  cases.push({ name: 'notice fallback zh (tutorial-card, top)', params: { lang: 'zh', w: 390, h: 844, level: 1, layout: 'menu', avail: 'both', notice: 'fallback' } });

  const results = [];
  let hardFail = 0;
  for (const c of cases) {
    let data;
    try { data = runDump(browser, c.params); }
    catch (e) { results.push({ name: c.name, error: String(e.message) }); hardFail++; continue; }
    const extra = [];
    const by = new Map(data.results.map(r => [r.name, r]));
    if (c.name.startsWith('hidden in game') || c.name.startsWith('hidden while daily')) {
      const o = (by.get('challenge_visible_rule') || {}).observed || {};
      if (o.vis !== false) extra.push(`入口不应可见（当前 vis=${o.vis}）`);
    }
    if (c.name.startsWith('no authorized service')) {
      const o = (by.get('no_service_hides_both') || {}).observed;
      extra.push(!(o && o.ch === false && o.wk === false) && '无服务时不应显示入口');
    }
    if (c.name.startsWith('only challenge')) {
      extra.push((by.get('weekly_visible_rule') || {}).observed.vis === true && 'weekly 不可用时仍显示');
    }
    if (c.name.startsWith('only weekly')) {
      extra.push((by.get('challenge_visible_rule') || {}).observed.vis === true && 'challenge 不可用时仍显示');
    }
    const r = checkCase(c.name, data, extra);
    results.push(r);
    if (r.fails.length || r.extraFails.length) hardFail++;
  }

  /* 5) 代表截图（对照图） */
  const shotCases = [
    { tag: 'level1_locked_en', params: { lang: 'en', w: 390, h: 844, level: 1, layout: 'menu', avail: 'both' } },
    { tag: 'level3_en', params: { lang: 'en', w: 390, h: 844, level: 3, layout: 'menu', avail: 'both' } },
    { tag: 'level5_challenge_open_en', params: { lang: 'en', w: 390, h: 844, level: 5, layout: 'menu', avail: 'both' } },
    { tag: 'level8_both_open_zh', params: { lang: 'zh', w: 390, h: 844, level: 8, layout: 'menu', avail: 'both' } },
    { tag: 'level8_rtl_ar', params: { lang: 'ar', w: 390, h: 844, level: 8, layout: 'menu', avail: 'both' } },
    { tag: 'landscape_level8', params: { lang: 'en', w: 844, h: 390, level: 8, layout: 'menu', avail: 'both' } },
    { tag: 'no_service_hidden', params: { lang: 'en', w: 390, h: 844, level: 8, layout: 'menu', avail: 'none' } }
  ];
  if (!NO_SHOTS) {
    for (const s of shotCases) {
      const f = path.join(SHOTS, `v232-home-${s.tag}.png`);
      try { shot(browser, s.params, f); console.log('  shot:', path.basename(f)); }
      catch (e) { console.error('  截图失败', s.tag, e.message); hardFail++; }
    }
  }

  /* 汇总 */
  console.log('\n=== 汇总 ===');
  let totalAssert = 0, totalFail = 0;
  for (const r of results) {
    if (r.error) { console.log(`FAIL  ${r.name}  (运行错误: ${r.error})`); continue; }
    totalAssert += r.total; totalFail += r.fails.length;
    if (r.fails.length || r.extraFails.length) {
      console.log(`FAIL  ${r.name}  (${r.fails.length}/${r.total} 断言失败)`);
      for (const f of r.fails.slice(0, 4)) console.log(`        · ${f.name} ${JSON.stringify(f.observed)}`);
      for (const e of r.extraFails) if (e) console.log(`        · extra: ${e}`);
    }
  }
  const pass = results.filter(r => !r.error && !r.fails.length && !r.extraFails.length).length;
  console.log(`\n场景: ${pass}/${results.length} 通过 | 断言: ${totalAssert - totalFail}/${totalAssert} 通过 | 失败场景: ${hardFail}`);
  const json = { browser, ranAt: new Date().toISOString(), cases: results.map(r => ({ name: r.name, error: r.error || null, failures: r.fails ? r.fails.map(f => f.name) : [], extra: r.extraFails || [] })) };
  fs.writeFileSync(path.join(HERE, 'browser-test-report.json'), JSON.stringify(json, null, 1));
  console.log('报告: browser-test-report.json');
  process.exit(hardFail ? 1 : 0);
}

main();
