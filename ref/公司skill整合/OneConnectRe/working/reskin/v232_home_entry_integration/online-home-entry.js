/*!
 * online-home-entry.js — V232 首页三入口（每日挑战 / 每日礼物 / 周赛）
 * 独立自包含模块：经典 <script> 直接可用；不修改任何既有文件、不接管既有逻辑。
 *
 * 用法：游戏脚本加载后执行  window.oneConnectHomeFeatureEntries.install()
 *       加载前调用也安全（install 会等到 DOM/layout 可用再工作）。
 *
 * 依赖（缺失即安全降级，绝不伪装网络）：
 *   window.oneConnectProgress.get()                       -> 当前关卡（数字）
 *   window.oneConnectDailyChallenge.available()/open()    -> 主代理实现
 *   window.oneConnectWeeklyRace.available()/open()        -> 主代理实现
 *   window.oneConnectI18n.t(k) / .current() / .direction()（可选，缺省用内置 13 语表）
 *
 * 边界（刻意不做的）：
 *   · 不创建/移动/改样式 #oc-daily-entry（中间入口沿用既有实现与呼吸动画）
 *   · 不覆盖 logo、Play、结果/广告/设置/教程等弹窗（z-index 与既有入口同级）
 *   · 不修改 daily-panel.js / game.html / 玩法 / SDK / 钱包 / 排行榜
 */
(function (root) {
  'use strict';

  var LANGS = ['en', 'zh', 'es', 'pt', 'fr', 'ur', 'hi', 'ru', 'ar', 'id', 'th', 'tr', 'bn'];
  var RTL = { ar: 1, ur: 1 };

  /* 13 语言文案：新入口标签 + 锁定提示（第 N 关开放）。文字不烘焙进图。 */
  var COPY = {
    challenge: { en: 'Challenge', zh: '每日挑战', es: 'Desafío', pt: 'Desafio', fr: 'Défi', ur: 'چیلنج', hi: 'चुनौती', ru: 'Челлендж', ar: 'تحدٍّ', id: 'Tantangan', th: 'ท้าทาย', tr: 'Görev', bn: 'চ্যালেঞ্জ' },
    weekly: { en: 'Weekly', zh: '周赛', es: 'Semanal', pt: 'Semanal', fr: 'Hebdo', ur: 'ہفتہ وار', hi: 'साप्ताहिक', ru: 'Неделя', ar: 'أسبوعي', id: 'Mingguan', th: 'รายสัปดาห์', tr: 'Haftalık', bn: 'সাপ্তাহিক' },
    /* {n} 会被替换成关卡号 */
    locked: {
      en: 'Unlocks at level {n}', zh: '第 {n} 关开放', es: 'Se abre en el nivel {n}', pt: 'Abre no nível {n}',
      fr: 'S’ouvre au niveau {n}', ur: 'لیول {n} پر کھلے گا', hi: 'स्तर {n} पर खुलेगा', ru: 'Откроется на уровне {n}',
      ar: 'يُفتح عند المستوى {n}', id: 'Terbuka di level {n}', th: 'เปิดที่ด่าน {n}', tr: 'Seviye {n}’de açılır',
      bn: 'লেভেল {n}-এ খুলবে'
    },
    daily: { en: 'Daily', zh: '每日', es: 'Diario', pt: 'Diário', fr: 'Quotidien', ur: 'روزانہ', hi: 'दैनिक', ru: 'Ежедневно', ar: 'يومي', id: 'Harian', th: 'รายวัน', tr: 'Günlük', bn: 'দৈনিক' }
  };

  var UNLOCK = { challenge: 5, weekly: 8 };            // 关卡门槛（任务规定）
  var DAILY_UNLOCK = 3;                                 // 既有每日礼物门槛（只读，用于一致性判断）
  var Z_INDEX = 21;                                     // 与 #oc-daily-entry 同级（低于弹窗 60/65）
  var TOAST_Z = 46;                                     // 提示条：低于弹窗，高于入口
  var POLL_MS = 250;

  var state = {
    installed: false, ready: false, container: null, toast: null, tile: null,
    style: null, booted: false, timer: null, lastSig: '', demoted: {}, log: []
  };

  /* ---------------- 小工具 ---------------- */
  function note(msg) { try { state.log.push(String(msg)); if (state.log.length > 40) state.log.shift(); } catch (_) {} }
  function doc() { return (root && root.document) || (typeof document !== 'undefined' ? document : null); }
  function runtime() {
    try { return (root && typeof root.cr_getC2Runtime === 'function') ? root.cr_getC2Runtime() : null; } catch (_) { return null; }
  }
  function layoutName() {
    var r = runtime();
    try { return r && r.running_layout ? r.running_layout.name : ''; } catch (_) { return ''; }
  }
  function isMenu() { return layoutName() === 'menu'; }
  function level() {
    try {
      var p = root.oneConnectProgress;
      if (p && typeof p.get === 'function') { var v = p.get(); return (typeof v === 'number' && isFinite(v)) ? v : 0; }
    } catch (_) {}
    return 0;
  }
  function lang() {
    try {
      var i18n = root.oneConnectI18n;
      if (i18n && typeof i18n.current === 'function') {
        var c = i18n.current();
        if (c && COPY.challenge[c]) return c;
      }
    } catch (_) {}
    return 'en';
  }
  function isRTL() {
    try {
      var i18n = root.oneConnectI18n;
      if (i18n && typeof i18n.direction === 'function') return i18n.direction() === 'rtl';
    } catch (_) {}
    return !!RTL[lang()];
  }
  function text(key, n) {
    var table = COPY[key] || {};
    var s = table[lang()] || table.en || key;
    return String(s).replace('{n}', String(n == null ? '' : n));
  }
  /** 宿主/主代理的可用性判定：缺 API 或抛错 ⇒ 视为不可用（隐藏），绝不伪装 */
  function available(kind) {
    try {
      var api = kind === 'challenge' ? root.oneConnectDailyChallenge : root.oneConnectWeeklyRace;
      if (!api || typeof api.available !== 'function') return false;
      return api.available() === true;
    } catch (_) { return false; }
  }
  function openFeature(kind) {
    try {
      var api = kind === 'challenge' ? root.oneConnectDailyChallenge : root.oneConnectWeeklyRace;
      if (!api || typeof api.open !== 'function') return false;
      api.open();
      return true;
    } catch (e) { note('open failed: ' + (e && e.message)); return false; }
  }
  /** 是否被其它界面占据（弹窗/教程/结果/广告）：只看已知覆盖层，避免误判 */
  function blocked() {
    var d = doc(); if (!d || !d.querySelector) return false;
    var ids = ['#oc-daily-panel', '#oc-tool-reward', '#oc-home-settings', '#oc-how-to-play', '#oc-star-dialog',
               '#oc-result-candidate', '#oc-tutorial', '#oc-seventh-guide', '#oc-third-guide', '#board-error-recovery',
               /* 主代理 P3 面板（在线挑战/周赛）：打开时同样不得显示新入口 */
               '#oc-challenge', '#oc-race', '#oc-online-gift', '#oc-reward-receipt'];
    for (var i = 0; i < ids.length; i++) {
      var el = null;
      try { el = d.querySelector(ids[i]); } catch (_) {}
      if (!el) continue;
      try {
        if (el.hasAttribute && el.hasAttribute('hidden')) continue;
        var cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
        return true;
      } catch (_) {}
    }
    return false;
  }

  /* ---------------- 样式（**复用项目真实 UI 资源**，不用自绘渐变当主要美术） ----------------
   * 底板：images/ui-blue-button.webp 九宫格（项目既有技法，见 result-panel/daily-panel 的 border-image 用法）
   * 锁  ：images/ui-lock.webp（实图，银白锁）
   * 图标：images/ui-challenge-entry.webp / ui-weekly-entry.webp（GPT 生成的独立透明控件）
   */
  function css() {
    return [
      '#oc-home-feature-entries{position:fixed;left:0;top:0;width:0;height:0;z-index:' + Z_INDEX + ';pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}',
      /* 根按钮**不占 border 宽度**（修正内部绝对定位被 14px 边框压缩的问题）：九宫格底板画在 ::before 上 */
      '#oc-home-feature-entries .oc-fe{position:fixed;transform:translate(-50%,-50%);box-sizing:border-box;border:0;padding:0;margin:0;background:transparent;',
      'color:#fff;cursor:pointer;pointer-events:auto;overflow:visible}',
      '#oc-home-feature-entries .oc-fe::before{content:"";position:absolute;inset:0;pointer-events:none;',
      'border:14px solid transparent;border-image:url("images/ui-blue-button.webp") 45% 20% fill / 14px 15px stretch}',
      /* 图标占上部 */
      '#oc-home-feature-entries .oc-fe .oc-fe-art{position:absolute;left:50%;top:36%;transform:translate(-50%,-50%);width:62%;height:48%;object-fit:contain;pointer-events:none}',
      /* 标签占底部带：默认单行；JS 按需缩小/换行，且始终限制在底部带内 ⇒ 不会覆盖图标 */
      '#oc-home-feature-entries .oc-fe .oc-fe-label{position:absolute;left:3%;right:3%;bottom:5%;height:26%;display:flex;align-items:center;justify-content:center;',
      'text-align:center;white-space:nowrap;overflow:hidden;font-weight:900;line-height:1;letter-spacing:-.2px;pointer-events:none;',
      'font-size:clamp(8px,2.3vw,10.5px);text-shadow:0 1px 2px #04143f,0 0 3px #04143f}',
      '#oc-home-feature-entries .oc-fe .oc-fe-label.is-wrap{white-space:normal;overflow-wrap:anywhere}',
      '#oc-home-feature-entries .oc-fe:disabled{cursor:default}',
      /* 锁：右上外缘 */
      '#oc-home-feature-entries .oc-fe .oc-lock{position:absolute;right:-9%;top:-9%;width:36%;height:36%;min-width:18px;min-height:18px;object-fit:contain;pointer-events:none;',
      'filter:drop-shadow(0 1px 2px #061027)}',
      /* 锁定态：主图稍降饱和度（底板不变） */
      '#oc-home-feature-entries .oc-fe.is-locked .oc-fe-art{filter:saturate(.5) brightness(.93)}',
      /* 通用提示条：沿**新手引导**同款 images/ui-tutorial-card.webp 九宫格，置于上方（top≈18%，动态文本） */
      '#oc-fe-toast{position:fixed;left:50%;transform:translateX(-50%);top:18%;z-index:' + TOAST_Z + ';max-width:min(86%,430px);box-sizing:border-box;',
      'padding:18px 22px;color:#fff;font:900 clamp(12px,3.5vw,16px)/1.28 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;display:none;',
      'border:18px solid transparent;border-image:url("images/ui-tutorial-card.webp") 22% fill / 18px stretch;',
      'text-shadow:0 1px 2px #04143f,0 0 4px #04143f}',
      '#oc-fe-toast[data-show="1"]{display:block}'
    ].join('');
  }

  /** 标签自适应：先缩小字号保持单行；实在放不下才允许在**底部带内**换行（不会覆盖图标） */
  function fitLabel(el, label) {
    try {
      if (!el || !label) return;
      label.classList.remove('is-wrap');
      label.style.fontSize = '';
      var base = 10, size = base;
      try { base = parseFloat(root.getComputedStyle(label).fontSize) || 10; size = base; } catch (_) {}
      var guard = 0;
      while (size > 8 && label.scrollWidth > label.clientWidth && guard++ < 12) { size -= 0.5; label.style.fontSize = size + 'px'; }
      if (label.scrollWidth > label.clientWidth) label.classList.add('is-wrap');
    } catch (_) {}
  }

  /* ---------------- DOM ---------------- */
  function ensureDom() {
    var d = doc(); if (!d || !d.body) return false;
    if (!state.style) {
      state.style = d.createElement('style');
      state.style.id = 'oc-home-feature-entries-style';
      state.style.textContent = css();
      d.head.appendChild(state.style);
    }
    if (!state.container) {
      state.container = d.createElement('div');
      state.container.id = 'oc-home-feature-entries';
      d.body.appendChild(state.container);
    }
    if (!state.toast) {
      state.toast = d.createElement('div');
      state.toast.id = 'oc-fe-toast';
      state.toast.setAttribute('role', 'status');
      state.toast.setAttribute('aria-live', 'polite');
      d.body.appendChild(state.toast);
    }
    return true;
  }
  function makeEntry(kind, iconSrc) {
    var d = doc();
    var b = d.createElement('button');
    b.type = 'button';
    b.id = 'oc-' + kind + '-entry';
    b.className = 'oc-fe';
    b.setAttribute('data-kind', kind);
    b.style.zIndex = String(Z_INDEX);                      // 与容器同级，便于层级断言/排查
    var img = d.createElement('img');                      // 入口主图标（GPT 生成的独立透明控件）
    img.className = 'oc-fe-art';
    img.src = iconSrc; img.alt = ''; img.decoding = 'async'; img.draggable = false;
    var label = d.createElement('span');
    label.className = 'oc-fe-label';
    var lock = d.createElement('img');                      // 锁：复用项目真实资源 images/ui-lock.webp
    lock.className = 'oc-lock';
    lock.src = 'images/ui-lock.webp';
    lock.alt = ''; lock.draggable = false; lock.hidden = true;
    lock.setAttribute('aria-hidden', 'true');
    b.appendChild(img); b.appendChild(label); b.appendChild(lock);
    b.addEventListener('click', function (ev) {
      try { ev.preventDefault(); ev.stopPropagation(); } catch (_) {}
      onEntryClick(kind);
    }, false);
    state.container.appendChild(b);
    return { root: b, img: img, label: label, lock: lock };
  }
  function ensureEntries() {
    if (!state.tile) {
      state.tile = {
        challenge: makeEntry('challenge', 'images/ui-challenge-entry.webp'),
        weekly: makeEntry('weekly', 'images/ui-weekly-entry.webp')
      };
    }
    return state.tile;
  }

  /* ---------------- 布局：以既有 #oc-daily-entry 为锚（不改它） ---------------- */
  function dailyRect() {
    var d = doc(); if (!d || !d.querySelector) return null;
    var el = null;
    try { el = d.querySelector('#oc-daily-entry'); } catch (_) {}
    if (!el) return null;
    try {
      if (el.hasAttribute && el.hasAttribute('hidden')) return null;
      var r = el.getBoundingClientRect();
      if (!r || r.width < 8 || r.height < 8) return null;
      return r;
    } catch (_) { return null; }
  }
  /** 二级锚：C2 的 t18 实例 uid===23（LEVEL 标牌）——与项目 daily-panel.js 同法，
   *  在 #oc-daily-entry 尚不可用时仍能落在 LEVEL 与 Play 之间。 */
  function levelSignAnchor() {
    try {
      var r = runtime();
      var insts = r && r.types && r.types.t18 && r.types.t18.instances;
      if (!insts || !insts.length) return null;
      var b = null;
      for (var i = 0; i < insts.length; i++) { var v = insts[i]; if (v && v.uid === 23 && v.visible) { b = v; break; } }
      if (!b || !b.layer || typeof b.layer.layerToCanvas !== 'function') return null;
      var a = null;
      try { a = r.canvas.getBoundingClientRect(); } catch (_) { return null; }
      if (!a || !r.canvas) return null;
      var d = r.isRetina ? r.devicePixelRatio : 1;
      var top = a.top + b.layer.layerToCanvas(b.x, b.y - Math.abs(b.height) / 2, false) * d * a.height / r.canvas.height;
      return { bottom: top, size: Math.max(48, Math.min(80, a.width * 0.17, a.height * 0.09)), rect: a };
    } catch (_) { return null; }
  }
  function place() {
    var d = doc(); if (!d || !d.documentElement) return false;
    var vw = root.innerWidth || d.documentElement.clientWidth || 0;
    var vh = root.innerHeight || d.documentElement.clientHeight || 0;
    if (!vw || !vh) return false;
    var anchor = dailyRect();
    var size, cx, cy;
    var landscape = vw > vh;
    if (anchor) {
      size = anchor.width;
      cx = anchor.left + anchor.width / 2;
      cy = anchor.top + anchor.height / 2;
    } else {
      var sign = levelSignAnchor();                          // ② 二级锚（C2 LEVEL 标牌）
      if (sign) {
        size = sign.size;
        cx = sign.rect.left + sign.rect.width / 2;
        cy = sign.bottom - size * 0.65;                       // 与 daily-panel.js 的公式一致
      } else {
        size = Math.max(48, Math.min(80, vw * 0.17, vh * 0.09));
        cx = vw * 0.5; cy = vh * 0.46 * (landscape ? 1 : 1);
      }
    }
    /* 横屏/窄高：缩小并上移，避免压到 Play 或 logo */
    if (landscape) {
      size = Math.max(44, Math.min(size, Math.min(vw, vh) * 0.155));
      cy = Math.min(cy, vh * 0.62);
    }
    size = Math.max(44, Math.min(size, 88));
    var gap = size * 1.24;                                   // 效果图实测 Δ/size≈1.13；取 1.24 保证紧凑且触点够大
    var maxGap = (vw - size * 2 - size) / 2 - 6;             // 双入口各自不越界
    if (maxGap > 0) gap = Math.min(gap, maxGap);
    var rtl = isRTL();
    var leftKind = rtl ? 'weekly' : 'challenge';
    var rightKind = rtl ? 'challenge' : 'weekly';
    var t = ensureEntries();
    setBox(t.challenge.root, (rtl ? cx + gap : cx - gap), cy, size);
    setBox(t.weekly.root, (rtl ? cx - gap : cx + gap), cy, size);
    state.lastSig = [vw, vh, Math.round(cx), Math.round(cy), Math.round(size), rtl ? 'rtl' : 'ltr'].join('|');
    return true;
  }
  function setBox(el, x, y, s) {
    el.style.width = s + 'px'; el.style.height = s + 'px';
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
  }

  /* ---------------- 状态刷新（可见性 / 锁 / 文案） ---------------- */
  function refresh() {
    if (!state.ready) return;
    var t = ensureEntries();
    var show = isMenu() && !blocked();
    var lv = level();
    var dailyPresent = !!dailyRect();                        // 仅作布局提示：每日入口是否已出现（其自身门槛由 daily-panel.js 管理）
    var list = [
      { kind: 'challenge', tile: t.challenge, need: UNLOCK.challenge, avail: available('challenge') },
      { kind: 'weekly', tile: t.weekly, need: UNLOCK.weekly, avail: available('weekly') }
    ];
    for (var i = 0; i < list.length; i++) {
      var it = list[i], el = it.tile.root;
      /* 显示规则（与规格一致）：
         · 只在真正 menu、且未被弹窗/教程占据时显示；
         · 仅取决于**本权益**的 available()（无授权服务 ⇒ 不显示，不伪装）；
         · **不受**每日礼物的 level>=3 门槛约束：未达本入口开放等级时**仍可见并带银白锁**。 */
      var canShow = show && it.avail;
      el.hidden = !canShow;
      el.style.display = canShow ? '' : 'none';
      if (!canShow) continue;
      var locked = lv < it.need;
      el.classList.toggle('is-locked', locked);
      el.disabled = false;                                   // 锁定时仍可点击（弹本地化提示），而非无响应
      el.setAttribute('aria-disabled', locked ? 'true' : 'false');
      el.title = locked ? text('locked', it.need) : text(it.kind);
      el.setAttribute('aria-label', locked ? text('locked', it.need) : text(it.kind));
      it.tile.label.textContent = text(it.kind);
      it.tile.lock.hidden = !locked;
      el.dir = isRTL() ? 'rtl' : 'ltr';
      fitLabel(el, it.tile.label);                            // 英语单行自适应；其他语言在底部带内换行
    }
    if (show) place();
  }

  function onEntryClick(kind) {
    if (!state.ready) return;
    if (!isMenu() || blocked()) return;
    var lv = level(), need = UNLOCK[kind] || 0;
    if (lv < need) { notify(text('locked', need)); return; }   // 未开放：共享提示条（本地化「第 N 关开放」），而非无响应
    if (!available(kind)) { notify(text('locked', need)); return; } /* 服务不可用时不伪装 */
    if (!openFeature(kind)) notify(text('locked', need));
  }

  /** 通用提示：**优先调用主代理共享接口** window.oneConnectCommonNotice.show(text)
   *  （新手引导上方的文字弹窗）；接口缺失时 fallback 到同款 ui-tutorial-card.webp、上方、定时消失。 */
  function notify(msg) {
    try {
      var shared = root.oneConnectCommonNotice;
      if (shared && typeof shared.show === 'function') { shared.show(msg); return 'shared'; }
    } catch (_) {}
    toast(msg);
    return 'fallback';
  }

  function toast(msg) {
    ensureDom();
    if (!state.toast) return;
    state.toast.textContent = msg;
    state.toast.setAttribute('data-show', '1');
    var d = doc();
    var vh = (root.innerHeight || (d && d.documentElement && d.documentElement.clientHeight) || 0);
    state.toast.style.top = Math.round(vh * 0.18) + 'px';      // 与新手引导文字条同区（上方 17~19%）
    state.toast.dir = isRTL() ? 'rtl' : 'ltr';
    if (state.timer) { try { root.clearTimeout(state.timer); } catch (_) {} }
    state.timer = (root.setTimeout || setTimeout)(function () {
      state.timer = null;
      try { state.toast.setAttribute('data-show', '0'); } catch (_) {}
    }, 1800);
  }

  /* ---------------- 生命周期 ---------------- */
  function tick() {
    try {
      if (!state.ready) return;
      var sig = [layoutName(), blocked() ? 1 : 0, level(), available('challenge') ? 1 : 0, available('weekly') ? 1 : 0, lang()].join('|');
      if (sig !== state.lastSig2) { state.lastSig2 = sig; refresh(); }
      place();                                                // 位置随布局/尺寸变化（含旋转/横屏）
    } catch (e) { note('tick: ' + (e && e.message)); }
  }
  function onResize() { try { refresh(); place(); } catch (_) {} }

  function boot() {
    if (state.booted) return true;
    var d = doc(); if (!d) return false;
    if (!d.body) {                                     // DOM 未就绪 ⇒ 等一次
      if (d.addEventListener) d.addEventListener('DOMContentLoaded', function () { try { boot(); } catch (_) {} }, { once: true });
      return false;
    }
    state.booted = true;
    ensureDom();
    state.ready = true;
    try { root.addEventListener('resize', onResize, false); } catch (_) {}
    try { root.addEventListener('orientationchange', onResize, false); } catch (_) {}
    if (d.addEventListener) d.addEventListener('visibilitychange', onResize, false);
    refresh();
    state.timer2 = (root.setInterval || setInterval)(tick, POLL_MS);
    return true;
  }

  var api = {
    install: function install(opts) {
      if (opts && typeof opts === 'object') {                 // 仅接受无副作用选项
        if (typeof opts.pollMs === 'number' && opts.pollMs >= 100) { /* 保留：仅调试用 */ }
      }
      if (state.installed) { boot(); refresh(); return true; }
      state.installed = true;
      note('install (level=' + level() + ', menu=' + isMenu() + ')');
      boot();
      return true;
    },
    uninstall: function uninstall() {
      try { if (state.timer2) root.clearInterval(state.timer2); } catch (_) {}
      state.timer2 = null;
      try { if (state.container && state.container.parentNode) state.container.parentNode.removeChild(state.container); } catch (_) {}
      try { if (state.toast && state.toast.parentNode) state.toast.parentNode.removeChild(state.toast); } catch (_) {}
      try { if (state.style && state.style.parentNode) state.style.parentNode.removeChild(state.style); } catch (_) {}
      state.container = state.toast = state.style = state.tile = null;
      state.ready = state.installed = state.booted = false;
      return true;
    },
    /* 诊断/测试用（无副作用） */
    state: function () {
      return {
        installed: state.installed, ready: state.ready, menu: isMenu(), blocked: blocked(),
        level: level(), lang: lang(), rtl: isRTL(), available: { challenge: available('challenge'), weekly: available('weekly') },
        unlock: { challenge: UNLOCK.challenge, weekly: UNLOCK.weekly }, dailyUnlock: DAILY_UNLOCK,
        log: state.log.slice(-8)
      };
    },
    toast: toast,
    notify: notify,                                          // 供测试/主代理核对：优先共享 oneConnectCommonNotice.show
    _copy: COPY, _langs: LANGS
  };

  root.oneConnectHomeFeatureEntries = root.oneConnectHomeFeatureEntries || api;   // 加载即可安全取用
})(typeof window !== 'undefined' ? window : this);
