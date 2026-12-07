/* 仅在渠道版子页面加载。奖励和存档仍由原游戏按钮处理。 */
(function () {
  'use strict';

  const parentOrigin = location.origin;
  let readySent = false;
  let interacted = false;
  let disposed = false;
  let pending = null;
  let preroll = false;
  let held = null;
  let sequence = 0;

  function host() {
    try {
      if (parent !== window && parent.location.origin === parentOrigin &&
          parent.document.getElementById('iframe')?.contentWindow === window) return parent;
    } catch { /* 直接打开游戏或父页跨域时，走无广告分支。 */ }
    return null;
  }

  function pauseSound(id) {
    if (!held) return;
    const audio = cc.audioEngine;
    if (audio.getState(id) === audio.AudioState.PLAYING) {
      audio.pause(id);
      held.sounds.add(id);
    }
  }
  function syncPause() {
    if (!window.cc?.director) return;
    const director = cc.director;
    if (pending || preroll) {
      if (!held) held = { resumeDirector: !director.isPaused(), sounds: new Set() };
      if (!director.isPaused()) director.pause();
      const manager = window.__require('AudioManager').default.getInstance();
      manager._audioMusicIDs.forEach(pauseSound);
      manager._audioEffectIDs.forEach(pauseSound);
    } else if (held && !document.hidden) {
      const state = held;
      held = null;
      // 只恢复此次广告暂停的棋局和声源。设置里的静音状态由 AudioManager 继续管理。
      if (state.resumeDirector && director.isPaused()) director.resume();
      const audio = cc.audioEngine;
      for (const id of state.sounds) {
        if (audio.getState(id) === audio.AudioState.PAUSED) audio.resume(id);
      }
    }
  }
  document.addEventListener('visibilitychange', syncPause);

  function markReady() {
    if (readySent) return;
    readySent = true;
    cc.game.on(cc.game.EVENT_SHOW, () => setTimeout(syncPause, 0));
    host()?.postMessage('gameLoadingCompleted', parentOrigin);
  }

  function request(type, onComplete, onUnavailable) {
    if (pending || preroll || disposed) return;
    const owner = host();
    const slot = type === 'reward' ? 'MIAD' : 'MIAD_NEXT';
    const scene = cc.director.getScene();
    const request = { id: ++sequence, timer: null };
    pending = request;

    function finish(success, status) {
      if (pending !== request) return;
      clearTimeout(request.timer);
      if (owner && owner[slot] === callbacks) delete owner[slot];
      pending = null;
      syncPause();
      if (disposed || cc.director.getScene() !== scene) return;
      // 插屏结束后继续原来的开局或退局操作。只有成功观看激励才进入原奖励逻辑。
      if (type === 'next' || success) onComplete?.();
      else onUnavailable?.(status);
    }
    const callbacks = Object.freeze({
      requestId: request.id,
      _callback: () => finish(true, 'viewed'),
      _failback: status => finish(false, status)
    });
    request.cancel = () => finish(false, 'unload');
    if (!owner) { finish(false, 'unavailable'); return; }
    // 注册在发消息之前。父页在接单时取走对象，所有迟到结果仍指向原来的闭包。
    syncPause();
    owner[slot] = callbacks;
    request.timer = setTimeout(() => finish(false, 'timeout'), 130000);
    try { owner.postMessage(type, parentOrigin); } catch { finish(false, 'error'); }
  }

  function markInteraction() { interacted = true; }
  for (const event of ['pointerdown', 'touchstart', 'keydown']) {
    window.addEventListener(event, markInteraction, { capture: true, once: true, passive: true });
  }
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    disposed = true;
    pending?.cancel();
  });
  // Banner 始终由模板的底部广告位管理，游戏内沿用原调用接口。
  window.showBanner = window.closeBanner = function () {};
  window.OasisAds = Object.freeze({
    markReady, request, pauseSound,
    get hasInteracted() { return interacted; },
    setPreroll(value) { preroll = value; syncPause(); }
  });
})();
