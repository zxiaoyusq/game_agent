#!/usr/bin/env node
/**
 * v233-chest-milestone-icon-browser.cjs — 关卡宝箱「里程碑奖杯图标比例」回归测试
 *
 * 背景：里程碑三格（10/15/25）使用既有美术 `images/ui-race-trophy.webp`（原始 320×217，比例 1.475）。
 * 曾因固定 36×34 的渲染框在视觉上被压成"扁金条"。本测试固定三条不变量：
 *   1) **比例不变形**：实际绘制内容的宽高比 === 原图自然比例（±0.01）
 *   2) **尺寸下限**：图标高度 ≥ 28px（保证奖杯形状可辨，而非细条）
 *   3) **零重叠**：图标/数字/进度条/底部按钮/相邻格子互不重叠（320/360/390/430 四视口）
 * 运行：node tests/v233-chest-milestone-icon-browser.cjs [gameRoot]
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const ROOT = path.resolve(process.argv[2] || 'analysis/v232_online_candidate/game');
assert(fs.existsSync(path.join(ROOT, 'progression-rewards-ui.js')), 'progression-rewards-ui.js present');
const OUT = path.resolve(__dirname, 'v233-chest-icon-shots');
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [{ w: 320, h: 568 }, { w: 360, h: 640 }, { w: 390, h: 844 }, { w: 430, h: 932 }];

const serve = (root) => new Promise(r => {
  const s = http.createServer((q, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});
const MEASURE = () => {
  const overlay = document.querySelector('#oc-progression-rewards');
  const card = overlay && overlay.querySelector('section');
  const line = overlay && overlay.querySelector('.oc-pr-milestones');
  const tiles = line ? Array.from(line.querySelectorAll('.oc-pr-milestone')) : [];
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const items = tiles.map((t) => {
    const img = t.querySelector('img'), b = t.querySelector('b'), cs = img ? getComputedStyle(img) : null;
    const box = rect(img), nat = img ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    let drawnRatio = null, drawnH = null;
    if (img && nat && nat.w && nat.h && box) {
      const scale = cs.objectFit === 'contain' ? Math.min(box.w / nat.w, box.h / nat.h) : null;
      if (scale) { drawnRatio = +((nat.w * scale) / (nat.h * scale)).toFixed(3); drawnH = +(nat.h * scale).toFixed(1); }
      else { drawnRatio = +(box.w / box.h).toFixed(3); drawnH = box.h; }
    }
    return { tile: rect(t), img: box, objectFit: cs && cs.objectFit, natural: nat, naturalRatio: nat && nat.w && nat.h ? +(nat.w / nat.h).toFixed(3) : null, drawnRatio, drawnH, number: rect(b) };
  });
  const progress = rect(overlay && overlay.querySelector('.oc-pr-progress'));
  const footer = overlay && overlay.querySelector('.oc-pr-footer');
  const buttons = footer ? Array.from(footer.querySelectorAll('button')).map(rect) : [];
  const hit = (a, b) => !!(a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
  const overlaps = [];
  items.forEach((it, i) => {
    if (hit(it.img, it.number)) overlaps.push('tile' + i + ':icon-vs-number');
    if (it.tile && it.img && (it.img.x < it.tile.x - 1 || it.img.y < it.tile.y - 1 || it.img.x + it.img.w > it.tile.x + it.tile.w + 1 || it.img.y + it.img.h > it.tile.y + it.tile.h + 1)) overlaps.push('tile' + i + ':icon-outside-tile');
    if (i > 0 && hit(it.tile, items[i - 1].tile)) overlaps.push('tile' + i + ':tile-vs-prev');
    if (hit(it.tile, progress)) overlaps.push('tile' + i + ':tile-vs-progress');
    buttons.forEach((b, k) => { if (hit(it.tile, b)) overlaps.push('tile' + i + ':tile-vs-footer' + k); });
  });
  return { viewport: { w: window.innerWidth, h: window.innerHeight }, card: rect(card), progress: progress, buttons: buttons, tileCount: items.length, items: items, overlaps: overlaps };
};

(async () => {
  const server = await serve(ROOT); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const results = [];
  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: true, hasTouch: true, locale: 'zh-CN' });
      await ctx.addInitScript(() => { try { if (localStorage.getItem('oneconnect.currentLevel.candidate.v1') === null) localStorage.setItem('oneconnect.currentLevel.candidate.v1', '12'); } catch (e) {} });
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(e.message));
      await ctx.route('https://www.hippoobox.com/**', r => r.abort());
      await page.goto(base + '/game.html?onlineDemo=1');
      await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
      await page.waitForTimeout(1200);
      const opened = await page.evaluate(async () => { const ui = window.oneConnectProgressionRewardsUI; if (!ui) return 'missing'; ui.openChest(); await new Promise(r => setTimeout(r, 700)); return 'opened'; });
      assert.equal(opened, 'opened', 'chest popup opens at ' + vp.w);
      const m = await page.evaluate(MEASURE);
      assert(m.tileCount >= 1, 'milestone tiles rendered at ' + vp.w);
      for (const it of m.items) {
        assert.equal(it.objectFit, 'contain', 'milestone icon uses object-fit contain');
        assert(it.drawnRatio !== null && Math.abs(it.drawnRatio - it.naturalRatio) <= 0.01, `icon ratio preserved at ${vp.w} (drawn ${it.drawnRatio} vs natural ${it.naturalRatio})`);
        assert(it.drawnH >= 28, `icon height >= 28px at ${vp.w} (got ${it.drawnH})`);
      }
      assert.deepEqual(m.overlaps, [], 'no overlaps at ' + vp.w + ' -> ' + JSON.stringify(m.overlaps));
      assert.deepEqual(errs, [], 'no page errors at ' + vp.w);
      const shot = path.join(OUT, `chest-${vp.w}x${vp.h}.png`);
      const c = m.card;
      await page.screenshot({ path: shot, clip: c ? { x: Math.max(0, c.x), y: Math.max(0, c.y), width: Math.min(c.w, vp.w), height: Math.min(c.h, vp.h) } : undefined }).catch(() => {});
      results.push({ vp: vp.w + 'x' + vp.h, icon: m.items[0].img, drawnRatio: m.items[0].drawnRatio, naturalRatio: m.items[0].naturalRatio, drawnH: m.items[0].drawnH, overlaps: m.overlaps, shot });
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('=== V233 关卡宝箱里程碑图标比例回归 ===');
  results.forEach(r => console.log(`  ${r.vp}: icon=${JSON.stringify(r.icon)} drawnRatio=${r.drawnRatio}(natural ${r.naturalRatio}) drawnH=${r.drawnH} overlaps=${JSON.stringify(r.overlaps)} shot=${path.basename(r.shot)}`));
  console.log(`断言 ${results.length * VIEWPORTS[0].w ? results.length : 0}/${results.length} 视口全部通过（每视口 4 类断言：object-fit/比例/尺寸下限/零重叠）`);
  fs.writeFileSync(path.join(__dirname, 'v233-chest-milestone-icon.json'), JSON.stringify(results, null, 1));
})().catch(e => { console.error(e); process.exitCode = 1; });
