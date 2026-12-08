/*!
 * challenge-runtime.js — V232 每日挑战「原生运行时」适配层（本任务新增，独立模块）
 *
 * 目标：让每日挑战**复用主线的原生 C2 运行时**（同一套加载/盘面/棋子/消除/道具/反馈动画），
 *       仅替换「关卡配置」；不再使用任何 DOM 棋盘。
 *
 * 工作原理（全部基于真实运行取证，见 v232_challenge_runtime/ISOLATION.md）：
 *   1) 合成关卡 entry：把挑战当日盘面作为 `window.oneConnectLevels.levels` 的**合成条目**注入，
 *      并在点击 Play 之前把 C2 全局 `level` 指向它 ⇒ 原生 `board-hooks.applyBoard()` 会按
 *      该 entry 的 `generator.mask` 用原生 t0/t5 建盘（无需修改 board-hooks.js）。
 *   2) 全局量快照/还原：挑战期间使用独立 `timer=150`、`tip=1`、`shuffle=1` 等；退出时**精确还原**
 *      主线原值（含 `level/score/liveScore/tmpScore/theme/pause`…）。
 *   3) 数据层垫片：挑战期间中和主线副作用入口（round-save / level-progress / daily.recordWin|claim /
 *      weekly race / 复活流程），退出还原；**保留** `oneConnectDaily.creditOnlineChallenge` 供领奖。
 *   4) 观测：通过既有事件通道（`game.match|game.hint|game.shuffle|game.level_start|round_ready|round_source`）
 *      记账，不包装 C2 动作（**运行期包装 cr.action.prototype 无效**，已在真机验证）。
 *   5) 原生道具：以真实指针点击**原生 UI 对象**（UI 图层底部工具按钮）驱动，不做 DOM 棋盘。
 *
 * 安全：不修改任何既有文件的行为（除本模块自身与 game.html 中一行 script 引入）；所有改动可逆，
 *       并提供 `snapshotMainline()/diffMainline()` 供 QA 断言"主线零污染"。
 */
(function (root) {
  'use strict';

  var BASE_ID = 900000;                 // 合成挑战关卡 id 基址（远高于主线 292 关）
  var LAYOUT_GAME = 'game';
  var LAYOUT_MENU = 'menu';

  var state = {
    active: false, entry: null, levelId: null, day: null, challengeId: null, attemptId: null,
    seconds: 150, mask: null, typeCount: 0, sourceLevel: null,
    savedGlobals: null, shims: [], restored: false, events: [], counts: { match: 0, hint: 0, shuffle: 0, tools: {} },
    exitReason: null, enteredAtMs: null, playClickAtMs: null
  };

  function doc() { return (root && root.document) || (typeof document !== 'undefined' ? document : null); }
  function runtime() { try { return root.cr_getC2Runtime ? root.cr_getC2Runtime() : null; } catch (_) { return null; } }
  function gvar(name) {
    var r = runtime(); if (!r || !r.all_global_vars) return null;
    for (var i = 0; i < r.all_global_vars.length; i++) if (r.all_global_vars[i].name === name) return r.all_global_vars[i];
    return null;
  }
  function gget(name) { var g = gvar(name); return g ? g.data : undefined; }
  function gset(name, value) { var g = gvar(name); if (g) { g.data = value; return true; } return false; }
  function layoutName() { var r = runtime(); try { return r && r.running_layout ? r.running_layout.name : ''; } catch (_) { return ''; } }
  function levels() { try { return root.oneConnectLevels && root.oneConnectLevels.levels; } catch (_) { return null; } }

  /* ---------------- 主线快照 / 差异（QA 断言零污染） ---------------- */
  function dailyState() { try { return root.oneConnectDaily && root.oneConnectDaily.state ? root.oneConnectDaily.state() : null; } catch (_) { return 'ERR'; } }
  function weeklyState() { try { return root.oneConnectWeeklyRace && root.oneConnectWeeklyRace.state ? root.oneConnectWeeklyRace.state() : null; } catch (_) { return 'ERR'; } }
  function lsSnapshot() {
    var out = {};
    try {
      /* 逐键读取**原始字节**（QA 断言零污染时只比较字符串，不看导出 state） */
      ['oneconnect.currentLevel.candidate.v1', 'oneconnect.round.score-candidate.v1',
       'oneconnect.online.challenge.round.v1', 'oneconnect.theme-tool.candidate.v1', 'oneconnect.hammer.candidate.v1',
       'oneconnect.daily.v1', 'oneconnect.online.weekly.race.v1'].forEach(function (k) {
        try { out[k] = root.localStorage ? root.localStorage.getItem(k) : null; } catch (_) { out[k] = 'ERR'; }
      });
    } catch (_) {}
    return out;
  }
  /** 主线性状快照（供 before/after 比较） */
  function snapshotMainline() {
    return {
      at: Date.now(),
      layout: layoutName(),
      progress: (function () { try { return root.oneConnectProgress && root.oneConnectProgress.get ? root.oneConnectProgress.get() : null; } catch (_) { return 'ERR'; } })(),
      globals: { level: gget('level'), score: gget('score'), liveScore: gget('liveScore'), tmpScore: gget('tmpScore'), theme: gget('theme'), tip: gget('tip'), shuffle: gget('shuffle'), timer: gget('timer'), pause: gget('pause') },
      daily: dailyState(),
      weekly: weeklyState(),
      storage: lsSnapshot(),
      tiles: (function () { var r = runtime(); try { return r && r.types.t5 && r.types.t5.instances ? r.types.t5.instances.length : 0; } catch (_) { return -1; } })()
    };
  }
  function diffMainline(before, after) {
    var out = [];
    function cmp(path, a, b) {
      var sa = JSON.stringify(a), sb = JSON.stringify(b);
      if (sa !== sb) out.push({ path: path, before: a, after: b });
    }
    after = after || snapshotMainline();
    cmp('progress', before.progress, after.progress);
    ['level', 'score', 'liveScore', 'tmpScore', 'theme'].forEach(function (k) { cmp('globals.' + k, before.globals[k], after.globals[k]); });
    cmp('daily', before.daily, after.daily);
    cmp('weekly', before.weekly, after.weekly);
    Object.keys(before.storage || {}).forEach(function (k) { cmp('storage[' + k + ']', before.storage[k], (after.storage || {})[k]); });
    return { changed: out, clean: out.length === 0 };
  }

  /* ---------------- 合成关卡 entry ---------------- */
  function makeEntry(opts) {
    var src = null;
    var rows = levels() || [];
    for (var i = 0; i < rows.length; i++) if (rows[i] && rows[i].level === opts.sourceLevel) { src = rows[i]; break; }
    /* 继承来源关卡 entry 的**全部字段**（原生工具条/背景/其它关卡级行为依赖它们），
       仅覆盖挑战需要的三项：合成 id、盘面 generator、150 秒。 */
    var entry = {};
    if (src) for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) entry[k] = src[k];
    entry.level = opts.levelId;
    entry.challenge = true;
    entry.sourceLevel = opts.sourceLevel;
    entry.generator = { mask: opts.mask, typeCount: opts.typeCount, seed: opts.seed >>> 0 };
    entry.seconds = opts.seconds;
    if (entry.board) delete entry.board;              // 挑战以 generator 为准
    return entry;
  }
  function installEntry(entry) {
    var rows = levels();
    if (!rows) throw new Error('oneConnectLevels unavailable');
    state.entry = entry;
    state.levelsWasArray = Array.isArray(rows);
    rows.push(entry);
    // oneConnectLevelCycle.entry(level) 优先于 levels 查找（board-hooks L30）⇒ 需同时包装
    var cyc = root.oneConnectLevelCycle;
    if (cyc && typeof cyc.entry === 'function') {
      state.cycleOriginal = cyc.entry;
      cyc.entry = function (level) {
        if (level === entry.level) return entry;
        return state.cycleOriginal.apply(this, arguments);
      };
      state.shims.push(function () { cyc.entry = state.cycleOriginal; });
    }
  }
  function uninstallEntry() {
    var rows = levels();
    if (rows) { var i = rows.indexOf(state.entry); if (i >= 0) rows.splice(i, 1); }
    while (state.shims.length) { try { (state.shims.pop())(); } catch (_) {} }
    state.entry = null;
  }

  /* ---------------- 数据层垫片（可逆） ---------------- */
  function shim(obj, name, replacement) {
    if (!obj || typeof obj[name] !== 'function') return;
    var original = obj[name];
    obj[name] = replacement(original);
    state.shims.push(function () { obj[name] = original; });
  }
  function installShims() {
    // 主线回合存档：挑战期间不读不写（避免污染主线存档）
    var rs = root.oneConnectRoundSave;
    if (rs) {
      shim(rs, 'restore', function () { return function () { return null; }; });
      shim(rs, 'capture', function () { return function () { return false; }; });
      shim(rs, 'clear', function () { return function () { return false; }; });
      shim(rs, 'canRevive', function () { return function () { return false; }; });
      shim(rs, 'prepareRevive', function () { return function () { return false; }; });
    }
    // 主线进度推进
    shim(root.oneConnectProgress, 'recordCleared', function () { return function () { return false; }; });
    // 主线每日任务/奖励（保留 creditOnlineChallenge 用于挑战领奖）
    var dl = root.oneConnectDaily;
    if (dl) {
      shim(dl, 'recordWin', function () { return function () { return false; }; });
      shim(dl, 'claim', function () { return function () { return false; }; });
      shim(dl, 'creditWinBonus', function () { return function () { return false; }; });
      shim(dl, 'creditRaceMilestone', function () { return function () { return false; }; });
      /* —— 与主代理「礼物库存/道具库存」适配的**明确冲突点**（只包装、不改其文件）——
       * 挑战期主线额外赠礼与道具库存一律不参与：
       *   · toolStock(kind) → 0（挑战不使用主线库存；挑战自带四道具各 1）
       *   · spendTool(kind) → false（绝不消耗主线道具）
       *   · creditOnlineGift / creditVerifiedBonus → false（不发放主线赠礼）
       * 主代理若希望其在挑战模式返回其它值，可自行读取 `isActive()` 决定；本包装保证默认零消耗。 */
      shim(dl, 'toolStock', function () { return function () { return 0; }; });
      shim(dl, 'spendTool', function () { return function () { return false; }; });
      shim(dl, 'creditOnlineGift', function () { return function () { return false; }; });
      shim(dl, 'creditVerifiedBonus', function () { return function () { return false; }; });
    }
    // 主线锤子库存（旧 wallet.tokens 路径）——挑战期不消耗、不发放
    var hm = root.oneConnectHammer;
    if (hm) {
      shim(hm, 'credit', function () { return function () { return false; }; });
      shim(hm, 'use', function () { return function () { return false; }; });
    }
    // 周赛（避免积分/排名变动）
    ['open', 'startRound'].forEach(function (m) { shim(root.oneConnectWeeklyRace, m, function () { return function () { return false; }; }); });

    /* —— 事件宿主隔离（**关键**：对象 shim 绕不过内部闭包监听器）——
     * `daily-wallet.install` / `round-save.install` / 周赛 / result-bridge 等都在 install 时注册了
     * 内部闭包监听器；这里在**事件分发口**拦截，使它们在挑战期根本收不到主线胜负/结算事件：
     *   · 屏蔽并发为 `challenge.*`：game.level_win / game.level_fail / screen.SCREEN_BONUS
     *   · 保留：game.round_ready / game.round_source（建盘需要）/ game.match / game.hint / game.shuffle（挑战记账）
     * 不改任何 owner 文件；退出时精确还原 emit。
     */
    var host = root.oneConnectHost;
    if (host && typeof host.emit === 'function') {
      var origEmit = host.emit;
      var SHIELD = { 'game.level_win': 1, 'game.level_fail': 1, 'screen.SCREEN_BONUS': 1 };
      host.emit = function (type) {
        if (state.active && SHIELD[type]) {
          try { origEmit.call(host, 'challenge.' + String(type).replace(/^game\./, ''), arguments[1]); } catch (_) {}
          return;
        }
        return origEmit.apply(host, arguments);
      };
      state.shims.push(function () { host.emit = origEmit; });
    }
  }

  /* ---------------- 事件记账 ---------------- */
  function onEvent(e) {
    if (!state.active) return;
    var d = e && e.detail; if (!d || !d.type) return;
    var t = d.type;
    if (state.events.length < 400) state.events.push({ t: t, at: Date.now(), detail: d.detail || null });
    if (t === 'game.match') state.counts.match++;
    else if (t === 'game.hint') state.counts.hint++;
    else if (t === 'game.shuffle') state.counts.shuffle++;
    else if (t === 'game.level_start') state.counts.levelStart = (state.counts.levelStart || 0) + 1;
  }

  /* ---------------- 原生 UI 工具对象定位 + 真实点击 ---------------- */
  function uiToolTargets() {
    var r = runtime(); if (!r || !r.types) return [];
    var rect = null; try { rect = r.canvas.getBoundingClientRect(); } catch (_) {}
    var d = r.isRetina ? r.devicePixelRatio : 1;
    var out = [];
    Object.keys(r.types).forEach(function (tn) {
      var t = r.types[tn]; if (!t || !t.instances) return;
      t.instances.forEach(function (o, idx) {
        if (!o.layer || o.layer.name !== 'UI' || !o.visible) return;
        var css = null;
        try {
          var ax = o.layer.layerToCanvas(o.x, o.y, true) * d * rect.width / r.canvas.width;
          var ay = o.layer.layerToCanvas(o.x, o.y, false) * d * rect.height / r.canvas.height;
          css = { x: rect.left + ax, y: rect.top + ay };
        } catch (_) {}
        out.push({ type: tn, idx: idx, uid: o.uid, iv: o.instance_vars ? Array.prototype.slice.call(o.instance_vars) : [], w: o.width, h: o.height, css: css });
      });
    });
    return out;
  }
  /** 底部工具条（y > 70% 视口）的原生可点目标，按 x 排序 —— 与主代理/原版工具条一致 */
  function nativeBottomTools() {
    var vh = (root.innerHeight || 844);
    return uiToolTargets()
      .filter(function (t) { return t.css && t.css.y > vh * 0.70 && /^(t26|t24|t25)$/.test(t.type); })
      .sort(function (a, b) { return a.css.x - b.css.x; });
  }
  /** 用真实指针事件点击某个原生工具目标（模拟玩家操作；不使用 DOM 棋盘） */
  function clickNativeTool(kind) {
    var map = { 0: 'shuffle', 1: 'hint' };                       // iv 映射（真机取证：t26 iv=[1]/[0]）
    var desired = kind === 'shuffle' ? 1 : kind === 'hint' ? 0 : null;
    if (desired === null) return { ok: false, reason: 'unsupported_kind', kind: kind };
    var targets = nativeBottomTools();
    var hit = null;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.type === 't26' && t.iv && String(t.iv[0]) === String(desired)) { hit = t; break; }
    }
    if (!hit) return { ok: false, reason: 'target_not_found', kind: kind, available: targets.map(function (t) { return t.type + ':' + JSON.stringify(t.iv) + '@' + Math.round(t.css.x) + ',' + Math.round(t.css.y); }) };
    return dispatchPointer(hit.css);
  }
  function dispatchPointer(css) {
    var r = runtime(), d = doc();
    if (!r || !r.canvas || !d) return { ok: false, reason: 'no_canvas' };
    var opts = { bubbles: true, cancelable: true, clientX: css.x, clientY: css.y, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 };
    try {
      r.canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
      r.canvas.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, opts, { buttons: 0 })));
      r.canvas.dispatchEvent(new MouseEvent('click', Object.assign({}, opts, { buttons: 0 })));
      return { ok: true, at: css };
    } catch (e) { return { ok: false, reason: 'dispatch_failed', message: String(e && e.message) }; }
  }
  /** 自然点击进关：对首页 Play 圆钮派发真实指针事件（坐标可传，默认取实机实测中心） */
  function clickPlay(opts) {
    var vw = root.innerWidth || 390, vh = root.innerHeight || 844;
    var css = (opts && opts.at) || { x: Math.round(vw * 0.5), y: Math.round(vh * 0.598) };   // 实机 390x844 实测 (195,505)
    state.playClickAtMs = Date.now();
    return dispatchPointer(css);
  }

  /* ---------------- 生命周期 ---------------- */
  function enter(opts) {
    if (state.active) return { ok: false, reason: 'already_active' };
    opts = opts || {};
    if (!opts.mask) return { ok: false, reason: 'mask_required' };
    var day = Number.isInteger(opts.day) ? opts.day : 0;
    state.active = true; state.day = day; state.challengeId = opts.challengeId || null; state.attemptId = opts.attemptId || null;
    state.seconds = Number.isInteger(opts.seconds) ? opts.seconds : 150;
    state.mask = opts.mask; state.typeCount = opts.typeCount || 0; state.sourceLevel = opts.sourceLevel || null;
    state.levelId = BASE_ID + (day % 24);
    state.enteredAtMs = Date.now();
    state.events = []; state.counts = { match: 0, hint: 0, shuffle: 0, tools: {} };
    state.savedGlobals = {
      level: gget('level'), score: gget('score'), liveScore: gget('liveScore'), tmpScore: gget('tmpScore'),
      theme: gget('theme'), tip: gget('tip'), shuffle: gget('shuffle'), timer: gget('timer'), pause: gget('pause')
    };
    installEntry(makeEntry({ levelId: state.levelId, mask: state.mask, typeCount: state.typeCount, seconds: state.seconds, sourceLevel: state.sourceLevel, seed: opts.seed || 0 }));
    installShims();
    // 挑战关卡配置（仅替换关卡配置：时间与四道具各 1）
    gset('level', state.levelId);
    gset('timer', state.seconds);
    gset('tip', 1);
    gset('shuffle', 1);
    gset('score', 0); gset('liveScore', 0); gset('tmpScore', 0);
    gset('theme', 0);
    gset('pause', 0);
    if (doc() && doc().addEventListener) doc().addEventListener('oneconnect:event', onEvent, false);
    state.savedMainline = snapshotMainline();
    return { ok: true, levelId: state.levelId, seconds: state.seconds, globals: { tip: gget('tip'), shuffle: gget('shuffle'), timer: gget('timer'), level: gget('level') } };
  }

  function exit(reason) {
    if (!state.active) return { ok: false, reason: 'not_active' };
    state.exitReason = reason || 'exit';
    if (doc() && doc().removeEventListener) doc().removeEventListener('oneconnect:event', onEvent, false);
    // 还原全局量（仅还原挑战真正改过的量）
    if (state.savedGlobals) {
      ['level', 'score', 'liveScore', 'tmpScore', 'theme', 'tip', 'shuffle', 'timer', 'pause'].forEach(function (k) {
        if (state.savedGlobals[k] !== undefined) gset(k, state.savedGlobals[k]);
      });
    }
    while (state.shims.length) { try { (state.shims.pop())(); } catch (_) {} }
    var rows = levels(); if (rows && state.entry) { var i = rows.indexOf(state.entry); if (i >= 0) rows.splice(i, 1); }
    state.entry = null;
    var out = { ok: true, reason: state.exitReason, counts: state.counts, mainline: diffMainline(state.savedMainline) };
    state.active = false; state.savedGlobals = null; state.savedMainline = null;
    return out;
  }

  function stateOut() {
    return {
      active: state.active, layout: layoutName(), levelId: state.levelId, day: state.day, challengeId: state.challengeId,
      seconds: state.seconds, toolCounts: { tip: gget('tip'), shuffle: gget('shuffle') },
      counts: state.counts, events: state.events.length, exitReason: state.exitReason,
      nativeTools: nativeBottomTools().map(function (t) { return { type: t.type, iv: t.iv, css: t.css && { x: Math.round(t.css.x), y: Math.round(t.css.y) } }; })
    };
  }

  /** 共享判据：主代理的库存/赠礼适配可在挑战模式直接返回 0（**加载后即可安全调用**） */
  function isActive() { return state.active === true; }

  root.oneConnectChallengeRuntime = {
    /* —— 供主代理调用的明确共享接口（最先定义，加载后即可用）—— */
    isActive: isActive,
    active: isActive,                                          // 兼容别名
    /* —— 本任务模块 API —— */
    enter: enter, exit: exit, state: stateOut,
    clickPlay: clickPlay, clickNativeTool: clickNativeTool, nativeBottomTools: nativeBottomTools,
    uiToolTargets: uiToolTargets,                             // 诊断：列出 UI 图层全部对象（含不可见）
    snapshotMainline: snapshotMainline, diffMainline: diffMainline,
    _internals: { gget: gget, gset: gset, LAYOUT_GAME: LAYOUT_GAME, LAYOUT_MENU: LAYOUT_MENU, BASE_ID: BASE_ID }
  };
})(typeof window !== 'undefined' ? window : this);
