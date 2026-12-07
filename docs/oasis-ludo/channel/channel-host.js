/* 渠道壳拥有唯一一份 SDK。正文中的 initSdk 保留上传模板的游戏和广告位配置。 */
function createOasisChannel(initSdk) {
  'use strict';

  const iframe = document.getElementById('iframe');
  const footer = document.querySelector('.foot');
  const banner = footer.querySelector('ins');
  const slotByType = { next: 'MIAD_NEXT', reward: 'MIAD' };
  const adNames = { next: 'mynext', reward: 'myreward', preroll: 'mypreroll' };
  const requestTimeout = 8000;
  const displayTimeout = 120000;
  let initialized = false;
  let configured = false;
  let adsReady = false;
  let unavailable = false;
  let gameReady = false;
  let reported = false;
  let prerollDecided = false;
  let active = null;

  function updateBanner() {
    footer.hidden = unavailable || banner.getAttribute('data-ad-status') === 'unfilled';
    document.body.classList.toggle('no-banner', footer.hidden);
  }
  new MutationObserver(updateBanner).observe(banner, { attributes: true, attributeFilter: ['data-ad-status'] });
  (window.adsbygoogle = window.adsbygoogle || []).push({});

  function reportReady() {
    const sdk = window.h5sdk;
    if (!gameReady || !initialized || unavailable || reported || typeof sdk?.gameLoadingCompleted !== 'function') return;
    reported = true;
    try { sdk.gameLoadingCompleted(); } catch (error) { console.warn('渠道加载完成通知失败', error); }
  }

  function requestAd(type, callbacks) {
    if (!adsReady || unavailable || active) {
      callbacks?._failback(active ? 'busy' : 'notReady');
      return;
    }
    // 每次请求持有自己的回调对象。SDK 迟到时不能再通过全局槽找到下一位领奖者。
    const request = { timer: null, shown: false };
    const client = iframe.contentWindow.OasisAds;
    active = request;
    iframe.setAttribute('aria-busy', 'true');

    function finish(status) {
      if (active !== request) return;
      clearTimeout(request.timer);
      active = null;
      iframe.removeAttribute('aria-busy');
      if (type === 'preroll') client?.setPreroll(false);
      else if (status === 'viewed') callbacks._callback(status);
      else callbacks._failback(status);
    }
    function arm(milliseconds) {
      clearTimeout(request.timer);
      request.timer = setTimeout(() => finish('timeout'), milliseconds);
    }
    request.fail = finish;
    const options = {
      type, name: adNames[type],
      adBreakDone: info => finish(info?.breakStatus || 'unknown')
    };
    if (type === 'preroll') {
      // 开屏不使用 beforeAd，游戏大厅已经完成首帧渲染。
      client?.setPreroll(true);
      arm(displayTimeout);
    } else {
      arm(requestTimeout);
      options.beforeAd = () => { if (active === request) arm(displayTimeout); };
    }
    if (type === 'reward') {
      options.adDismissed = () => finish('dismissed');
      options.beforeReward = showAd => {
        if (active !== request || request.shown) return;
        request.shown = true;
        arm(displayTimeout);
        try { showAd(); } catch { finish('error'); }
      };
    }
    try { window.h5sdk.adBreak(options); } catch { finish('error'); }
  }

  function maybePreroll() {
    if (!gameReady || !adsReady || prerollDecided || unavailable) return;
    prerollDecided = true;
    // SDK 晚到时，已经开始操作的玩家继续游戏，开屏不会插到对局中。
    if (!active && !document.hidden && !iframe.contentWindow.OasisAds?.hasInteracted) requestAd('preroll');
  }

  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== iframe.contentWindow) return;
    if (event.data === 'gameLoadingCompleted') {
      gameReady = true;
      reportReady();
      maybePreroll();
      return;
    }
    if (event.data !== 'next' && event.data !== 'reward') return;
    const slot = slotByType[event.data];
    const callbacks = window[slot];
    if (typeof callbacks?._callback !== 'function' || typeof callbacks._failback !== 'function') return;
    delete window[slot];
    requestAd(event.data, callbacks);
  });

  function sdkFailed() {
    unavailable = true;
    adsReady = false;
    updateBanner();
    if (active) active.fail('sdkUnavailable');
  }
  function onConfigured() {
    if (configured || unavailable) return;
    configured = true;
    const sdk = window.h5sdk;
    try {
      sdk.athenaSend?.('game_start');
    } catch (error) { console.warn('渠道启动事件发送失败', error); }
    try {
      sdk.adConfig({ preloadAdBreaks: 'on', onReady() {
        adsReady = !unavailable && typeof sdk.adBreak === 'function';
        maybePreroll();
      } });
    } catch { sdkFailed(); }
  }
  function initialize() {
    try {
      const result = initSdk(window.h5sdk, onConfigured);
      Promise.resolve(result).then(() => {
        initialized = true;
        reportReady();
      }, sdkFailed);
    } catch { sdkFailed(); }
  }

  // 保留模板的 troubleShoot 诊断入口。平时隐藏，仍使用正式的渠道配置。
  const trouble = document.getElementById('trouble');
  if (new URLSearchParams(location.search).get('troubleShoot')) {
    trouble.hidden = false;
    trouble.addEventListener('click', () => requestAd('next', {
      _callback: () => console.info('诊断插屏完成'),
      _failback: reason => console.info('诊断插屏结束', reason)
    }));
  }
  // 沿用模板对原生容器的加载时序。广告脚本失败时，同源游戏仍然启动。
  function whenContainerReady(callback) {
    if (window.a_bridge && document.readyState !== 'complete') window.addEventListener('load', callback, { once: true });
    else callback();
  }
  whenContainerReady(() => { iframe.src = './game/index.html'; });
  return { sdkFailed, sdkLoaded() { whenContainerReady(initialize); } };
}
