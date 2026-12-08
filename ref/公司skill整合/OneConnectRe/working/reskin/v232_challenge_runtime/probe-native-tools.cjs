#!/usr/bin/env node
/**
 * probe-native-tools.cjs — 只读探针：列出 game 布局下 UI 图层的原生对象实例与屏幕坐标
 * 目的：为"挑战用真实指针点击驱动原生道具/进关"提供命中点与对象身份。
 * 只读：仅服务本分支候选 + 浏览器内读取 runtime；不改任何文件。
 * 运行：node probe-native-tools.cjs   → native-tools.json
 */
'use strict';
const PW = 'C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const { chromium } = require(PW);
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..', '..', 'analysis', 'v232_online_candidate', 'game');
const LEVEL_KEY = 'oneconnect.currentLevel.candidate.v1';
const PLAY_XY = { x: 195, y: 505 };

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
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const out = { root: ROOT, level: 8, ui: [], globals: null, errors: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [LEVEL_KEY, '8']);
    const page = await ctx.newPage();
    page.on('pageerror', e => out.errors.push(e.message));
    await page.route('https://www.hippoobox.com/**', r => r.abort());
    await page.goto(base + '/' + (process.argv[2] || 'game.html') + '?onlineDemo=1');
    await page.locator('#oc-loading').waitFor({ state: 'hidden', timeout: 60000 });
    await page.locator('canvas').click({ position: PLAY_XY, timeout: 15000 }).catch(e => out.errors.push('play: ' + e.message));
    for (let i = 0; i < 40; i++) {
      const n = await page.evaluate(() => { const r = window.cr_getC2Runtime && cr_getC2Runtime(); return r && r.running_layout && r.running_layout.name; });
      if (n === 'game') break;
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(1200);

    const dump = await page.evaluate(() => {
      const r = window.cr_getC2Runtime && cr_getC2Runtime();
      if (!r) return { error: 'no runtime' };
      const rect = r.canvas.getBoundingClientRect();
      const d = r.isRetina ? r.devicePixelRatio : 1;
      const toCss = (layer, x, y) => {
        try {
          const ax = layer.layerToCanvas(x, y, true) * d * rect.width / r.canvas.width;
          const ay = layer.layerToCanvas(x, y, false) * d * rect.height / r.canvas.height;
          return { x: rect.left + ax, y: rect.top + ay };
        } catch (e) { return null; }
      };
      const ui = [];
      Object.keys(r.types).forEach(tn => {
        const t = r.types[tn];
        (t.instances || []).forEach((o, idx) => {
          if (!o.layer || o.layer.name !== 'UI') return;
          const c = toCss(o.layer, o.x, o.y);
          ui.push({
            type: tn, idx, uid: o.uid, x: o.x, y: o.y, w: o.width, h: o.height,
            angle: o.angle, visible: o.visible, opacity: o.opacity, frame: o.cur_frame,
            iv: o.instance_vars ? Array.prototype.slice.call(o.instance_vars) : null,
            anim: o.animation ? o.animation.name : null,
            css: c
          });
        });
      });
      const g = {};
      (r.all_global_vars || []).forEach(v => { if (['level', 'timer', 'score', 'theme', 'tip', 'shuffle', 'ROWS_COUNT', 'COLUMNS_COUNT', 'ITEM_SIZE', 'ITEM_SPACING', 'BOARD_OFFSET_X', 'BOARD_OFFSET_Y'].indexOf(v.name) >= 0) g[v.name] = v.data; });
      const tiles = (r.types.t5 && r.types.t5.instances || []).slice(0, 4).map(o => ({ x: o.x, y: o.y, w: o.width, h: o.height, iv: o.instance_vars ? Array.prototype.slice.call(o.instance_vars) : null }));
      return { layout: r.running_layout.name, globals: g, ui: ui, tiles: tiles, uiLayerCount: ui.length, rect: { w: rect.width, h: rect.height } };
    });
    out.globals = dump.globals; out.ui = dump.ui || []; out.tiles = dump.tiles; out.layout = dump.layout; out.rect = dump.rect;
    console.log('layout:', dump.layout, '| canvas css:', dump.rect, '| UI 实例:', (dump.ui || []).length);
    console.log('globals:', JSON.stringify(dump.globals));
    (dump.ui || []).sort((a, b) => (a.css && b.css ? a.css.y - b.css.y || a.css.x - b.css.x : 0)).forEach(o => {
      console.log(`  ${o.type}#${o.idx} uid=${o.uid} css=(${o.css ? Math.round(o.css.x) + ',' + Math.round(o.css.y) : '?'}) wh=${o.w}x${o.h} vis=${o.visible} op=${o.opacity} frame=${o.frame} iv=${JSON.stringify(o.iv)} anim=${o.anim}`);
    });
    console.log('errors:', JSON.stringify(out.errors));
    await ctx.close();
  } finally {
    await browser.close(); server.close();
  }
  fs.writeFileSync(path.join(HERE, 'native-tools.json'), JSON.stringify(out, null, 1));
  console.log('报告: native-tools.json');
})().catch(e => { console.error('FATAL', e); process.exit(2); });
