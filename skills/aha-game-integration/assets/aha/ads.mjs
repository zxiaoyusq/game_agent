/** 同一管理器只拥有一条广告通道。SDK 必须由外层完成初始化，不自动加载或切换渠道。 */
export function createAdManager({ transport = 'native', client, getSdk = () => globalThis.h5sdk,
  enabled = false, pause = () => {}, resume = () => {}, requestTimeoutMs = 8000,
  watchdogMs = 120000, closeGraceMs = 300, cooldownMs = 45000, now = Date.now,
  sdkRewardEvent = 'adBreakDone', interstitialPolicy } = {}) {
  let active = false;
  let lastInterstitial = -Infinity;

  function show(type, name, settlement) {
    const skip = status => Promise.resolve({ status, rewarded: false });
    if (!enabled) return skip('disabled');
    let slot;
    if (interstitialPolicy) {
      // 在途时错过的结算不补弹。独立主动激励不检查插屏时长或间隔。
      if (active) {
        if (type === 'next') interstitialPolicy.invalidate(settlement?.id);
        return skip('busy');
      }
      if (type === 'next') {
        slot = interstitialPolicy.reserve(settlement, cooldownMs);
        if (slot.status !== 'ready') return skip(slot.status);
      } else if (settlement != null && !interstitialPolicy.invalidate(settlement)) {
        return skip('node_unavailable');
      }
    } else {
      if (active) return skip('busy');
      if (type === 'next' && now() - lastInterstitial < cooldownMs) return skip('cooldown');
    }
    if (!['native', 'sdk'].includes(transport)) return skip('invalid_transport');
    if (transport === 'sdk' && type === 'reward' && !['adBreakDone', 'adViewed'].includes(sdkRewardEvent)) {
      return skip('configuration_required');
    }
    active = true;

    return new Promise(resolve => {
      let finished = false;
      let displayed = false;
      let viewed = false;
      let dismissed = false;
      let tokenSent = false;
      let paused = false;
      let closeTimer;
      let requestTimer;
      let watchdog;

      // 每次请求独立闭包，任何迟到、重复回调都不能影响下一次请求或再次发奖。
      function finish(status, allowReward = false) {
        if (finished) return;
        finished = true;
        clearTimeout(requestTimer);
        clearTimeout(watchdog);
        clearTimeout(closeTimer);
        try { if (paused) resume(); } catch { /* 恢复函数异常不能挂住广告请求。 */ }
        active = false;
        resolve({ status, rewarded: type === 'reward' && allowReward && viewed && !dismissed });
      }

      function started() {
        // 每个请求最多采信一次开始事件，关闭后的乱序回执和结束事件都不能延长间隔。
        if (finished || displayed || closeTimer) return;
        displayed = true;
        clearTimeout(requestTimer);
        if (slot) slot.started();
        else if (type === 'next') lastInterstitial = now();
      }

      function beforeReward(showAd) {
        if (type !== 'reward' || finished || tokenSent) return;
        tokenSent = true;
        // showRewarded 只能由明确的“观看广告获取奖励”业务操作触发。
        try { showAd(); } catch { finish('error'); }
      }

      function afterAd() {
        if (finished || closeTimer) return;
        // 部分宿主只发送 afterAd；等待尾部事件后释放游戏，但没有完成证据仍不发奖。
        clearTimeout(requestTimer);
        closeTimer = setTimeout(() => finish(viewed && !dismissed ? 'viewed' : 'closed', true), closeGraceMs);
      }

      try {
        // 广告等待、播放都停表。恢复由游戏按前台、暂停及真实操作状态决定。
        interstitialPolicy?.setPlaying(false);
        paused = true;
        pause();
        requestTimer = setTimeout(() => finish('timeout'), requestTimeoutMs);
        watchdog = setTimeout(() => finish('timeout'), watchdogMs);
        if (transport === 'native') {
          if (slot && !slot.current()) { finish('window_lost'); return; }
          const result = client?.requestAd(type, name, requestTimeoutMs, event => {
            if (finished) return;
            if (event?.code === 1) started();
            else if (event?.code === 2) afterAd();
            else if (event?.code === 3) finish(viewed && !dismissed ? 'viewed' : dismissed ? 'dismissed' : 'done', true);
            else if (event?.code === 4 && type === 'reward') beforeReward(() => {
              const result = client.showReward(event.data?.adShowToken);
              if (result.status !== 'called') finish(result.status);
            });
            else if (event?.code === 5) { dismissed = true; afterAd(); }
            else if (event?.code === 6) viewed = true;
          });
          if (result?.status !== 'called') finish(result?.status || 'unavailable');
        } else {
          const sdk = getSdk();
          if (typeof sdk?.adBreak !== 'function') { finish('unavailable'); return; }
          if (slot && !slot.current()) { finish('window_lost'); return; }
          sdk.adBreak({ type, name,
            beforeAd: () => { if (!finished) started(); },
            afterAd,
            beforeReward,
            // 仅对明确以 adViewed 为完播证据的渠道启用，默认等待终态回执。
            adViewed: () => { if (!finished && sdkRewardEvent === 'adViewed') viewed = true; },
            adDismissed: () => { if (!finished) { dismissed = true; afterAd(); } },
            adBreakDone: info => {
              if (finished) return;
              // 同一请求只采信一种完播来源。取消、失败或过期请求都不能兑换奖励。
              const status = info?.breakStatus || 'done';
              if (status === 'viewed') {
                if (sdkRewardEvent === 'adBreakDone') viewed = true;
                // 旧接口在缺少开始事件时仍用完播兜底。新策略不以结束时间冒充开始时间。
                if (!slot && !displayed && type === 'next') lastInterstitial = now();
              }
              finish(status, status === 'viewed' || status === 'done');
            },
          });
        }
      } catch { finish('error'); }
    });
  }

  return {
    showInterstitial(name, settlement) { return show('next', name, settlement); },
    showRewarded(name, settlementId) { return show('reward', name, settlementId); },
  };
}
