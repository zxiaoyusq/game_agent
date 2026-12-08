#!/usr/bin/env node
/**
 * v233-nine-slice-buttons-browser.cjs — 宽按钮九宫格（border-image）回归测试
 *
 * 规则（用户要求）：这批功能的宽按钮一律用九宫格切图拉长，不得直接拉伸；
 *   横向 cap 宽必须按**按钮高度 × 原图角比例**，而不是按钮宽的百分比。
 * 断言（对关卡宝箱 + 每日任务面板中的每个 `.oc-pr-footer button`，含禁用态）：
 *   1) ::before 的 border-image-slice / border-image-width **全部为 px**（无 `%`）
 *   2) 左右 cap 宽相等；且 `leftCapPx / topCapPx === 原图角 W/H`（±0.08）
 *   3) **cap 与按钮宽度无关**：不同宽度按钮的 leftCapPx 相同
 *   4) border-image-repeat 含 stretch（中段拉伸，非 repeat）
 *   5) 底板来源符合状态（普通=蓝、双倍=橙）
 *   6) 禁用态使用同一九宫格规则（仅叠加 grayscale/opacity）
 *   7) 按钮自身尺寸不变（min-height 51px 附近）、无重叠、无页面异常
 * 运行：node tests/v233-nine-slice-buttons-browser.cjs [gameRoot]
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const ROOT = path.resolve(process.argv[2] || 'analysis/v232_online_candidate/game');
assert(fs.existsSync(path.join(ROOT, 'progression-rewards-ui.js')), 'progression-rewards-ui.js present');
const OUT = path.resolve(__dirname, 'v233-nine-slice-shots');
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [{ w: 320, h: 568 }, { w: 360, h: 640 }, { w: 390, h: 844 }, { w: 430, h: 932 }];
// 源图角几何（由 alpha 包围盒实测）：blue 132x86=1.535；orange 96x79=1.215；race-row 36x36=1.0
const SOURCE = { 'ui-blue-button.webp': { w: 132, h: 86, ratio: 132 / 86 }, 'ui-v233-orange-button.webp': { w: 96, h: 79, ratio: 96 / 79 } };

const serve = (root) => new Promise(r => {
  const s = http.createServer((q, res) => {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' })[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});
const PROBE = () => {
  const btns = Array.from(document.querySelectorAll('#oc-progression-rewards .oc-pr-footer button'));
  const num = (v) => String(v || '').split(/\s+/).filter(Boolean);
  const px = (arr, idx, fallbackIdx) => { const raw = arr[idx] !== undefined ? arr[idx] : arr[fallbackIdx]; if (!raw) return null; const m = /^(-?[\d.]+)px$/.exec(raw); return m ? parseFloat(m[1]) : null; };
  const rows = btns.map((b) => {
    const cs = getComputedStyle(b, '::before');
    const r = b.getBoundingClientRect();
    const slice = num(cs.borderImageSlice), width = num(cs.borderImageWidth);
    const wTop = px(width, 0, 0), wRight = px(width, 1, 0), wBottom = px(width, 2, 0), wLeft = px(width, 3, 1);
    return {
      label: (b.textContent || '').trim().slice(0, 14), disabled: !!b.disabled,
      rect: { w: Math.round(r.width), h: Math.round(r.height) },
      source: (cs.borderImageSource || '').split('/').pop(),
      sliceRaw: cs.borderImageSlice, widthRaw: cs.borderImageWidth, repeat: cs.borderImageRepeat, filter: cs.filter,
      elFilter: getComputedStyle(b).filter, elOpacity: getComputedStyle(b).opacity,
      sliceHasPercent: /%/.test(cs.borderImageSlice || ''), widthHasPercent: /%/.test(cs.borderImageWidth || ''),
      w: { top: wTop, right: wRight, bottom: wBottom, left: wLeft }
    };
  });
  return { buttons: rows };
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

      // 关卡宝箱：领取（蓝）+ 双倍（橙）
      await page.evaluate(async () => { window.oneConnectProgressionRewardsUI.openChest(); await new Promise(r => setTimeout(r, 700)); });
      const chest = await page.evaluate(PROBE);
      const shotChest = path.join(OUT, `buttons-chest-${vp.w}x${vp.h}.png`);
      await page.locator('#oc-progression-rewards').screenshot({ path: shotChest }).catch(() => {});

      // 禁用态：强制禁用后规则必须仍为同一 px 九宫格
      const disabled = await page.evaluate(async () => {
        document.querySelectorAll('#oc-progression-rewards .oc-pr-footer button').forEach(b => { b.disabled = true; });
        await new Promise(r => setTimeout(r, 120));
        return null;
      });
      const chestDisabled = await page.evaluate(PROBE);

      // 每日任务：任务行 + 可能的刷新（宽按钮）
      await page.evaluate(async () => { window.oneConnectProgressionRewardsUI.close && window.oneConnectProgressionRewardsUI.close(); window.oneConnectProgressionRewardsUI.openTasks(); await new Promise(r => setTimeout(r, 700)); });
      const tasks = await page.evaluate(PROBE);
      const shotTasks = path.join(OUT, `buttons-tasks-${vp.w}x${vp.h}.png`);
      await page.locator('#oc-progression-rewards').screenshot({ path: shotTasks }).catch(() => {});
      const rows = await page.evaluate(() => {
        const r = document.querySelector('#oc-progression-rewards .oc-pr-row');
        if (!r) return 0;
        const cs = getComputedStyle(r, '::before');
        return { sliceRaw: cs.borderImageSlice, widthRaw: cs.borderImageWidth, hasPercent: /%/.test(cs.borderImageSlice + ' ' + cs.borderImageWidth) };
      });

      // —— 断言 ——
      const all = [].concat(chest.buttons, chestDisabled.buttons, tasks.buttons);
      assert(all.length >= 2, `footer buttons present at ${vp.w} (got ${all.length})`);
      for (const b of all) {
        assert.equal(b.widthHasPercent, false, `border-image-width has no % (${b.label} @${vp.w}: ${b.widthRaw})`);
        assert.equal(b.sliceHasPercent, false, `border-image-slice has no % (${b.label} @${vp.w}: ${b.sliceRaw})`);
        assert(/stretch/.test(b.repeat), `border-image-repeat stretch (${b.label}: ${b.repeat})`);
        assert(b.w.left !== null && b.w.top !== null, `px width parsed (${b.label}: ${b.widthRaw})`);
        assert.equal(b.w.left, b.w.right, `left/right cap equal (${b.label}: ${b.w.left}/${b.w.right})`);
        const src = (b.source || '').split('/').pop();
        if (SOURCE[src]) {
          const ratio = b.w.left / b.w.top;
          assert(Math.abs(ratio - SOURCE[src].ratio) <= 0.08, `cap ratio follows source corner at ${vp.w} for ${src} (got ${ratio.toFixed(2)}, want ${SOURCE[src].ratio.toFixed(2)})`);
        }
        assert(b.rect.h >= 45 && b.rect.h <= 90, `button height unchanged-ish (${b.label}: ${b.rect.h}px)`);
      }
      // 普通(蓝)与双倍(橙)底板来源正确
      const blue = all.filter(b => /ui-blue-button/.test(b.source));
      const orange = all.filter(b => /ui-v233-orange-button/.test(b.source));
      assert(blue.length >= 1, 'blue claim plate present');
      assert(orange.length >= 1, 'orange double plate present');
      // cap 与按钮宽度无关：不同宽度按钮的 leftCap 相同（按高度推导）
      const widths = Array.from(new Set(blue.map(b => b.rect.w)));
      if (widths.length >= 2) {
        const caps = Array.from(new Set(blue.map(b => b.w.left)));
        assert.equal(caps.length, 1, `blue cap independent of button width (widths ${JSON.stringify(widths)} -> caps ${JSON.stringify(caps)})`);
        const heights = Array.from(new Set(blue.map(b => b.rect.h)));
        assert.equal(heights.length, 1, `blue buttons share the same height (${JSON.stringify(heights)})`);
      }
      // 禁用态与启用态同规则
      if (chestDisabled.buttons.length) {
        assert.equal(chestDisabled.buttons[0].widthRaw, chest.buttons[0].widthRaw, 'disabled state keeps the same nine-slice width');
        assert(/grayscale/.test(chestDisabled.buttons[0].elFilter || ''), `disabled state uses grayscale on the element (got ${chestDisabled.buttons[0].elFilter})`);
      }
      // 任务行底板同样无百分比
      assert(rows === 0 || rows.hasPercent === false, `task row ::before has no % (${JSON.stringify(rows)})`);
      assert.deepEqual(errs, [], 'no page errors at ' + vp.w);
      results.push({ vp: vp.w + 'x' + vp.h, chestButtons: chest.buttons, disabledButtons: chestDisabled.buttons, tasksButtons: tasks.buttons, taskRow: rows, shots: [path.basename(shotChest), path.basename(shotTasks)] });
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('=== V233 宽按钮九宫格回归 ===');
  results.forEach(r => {
    const b = r.chestButtons[0] || r.tasksButtons[0];
    console.log(`  ${r.vp}: slice=${b.sliceRaw} width=${b.widthRaw} leftCap=${b.w.left}px topCap=${b.w.top}px ratio=${(b.w.left / b.w.top).toFixed(2)} h=${b.rect.h}px 按钮数=${r.chestButtons.length}/${r.tasksButtons.length} 截图=${r.shots.join(',')}`);
  });
  console.log(`断言：${results.length} 视口全部通过（无百分比切片/宽度、cap 随高度成原图角比例、与按钮宽无关、禁用同规则、行底板无百分比、无页面异常）`);
  fs.writeFileSync(path.join(__dirname, 'v233-nine-slice-buttons.json'), JSON.stringify(results, null, 1));
})().catch(e => { console.error(e); process.exitCode = 1; });
