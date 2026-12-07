/* Route Unity's advertising slots through the host SDK entry points. */
(function () {
  'use strict';
  const sdkProvider = {
    rewarded: () => new Promise(resolve => {
      window.playVideo(completed => resolve({ status: completed === true ? 'completed' : 'cancelled' }));
    }),
    interstitial: () => new Promise(resolve => {
      window.playInter(completed => resolve({ status: completed === true ? 'completed' : 'unavailable' }));
    })
  };
  let provider = sdkProvider;
  let queue = Promise.resolve();
  const normalize = result => {
    if (result === true) return { status: 'completed' };
    if (result === false) return { status: 'cancelled' };
    if (result && ['completed', 'cancelled', 'unavailable', 'failed'].includes(result.status)) return result;
    return { status: 'failed' };
  };
  function show(type, context = {}) {
    const run = async () => {
      window.dispatchEvent(new CustomEvent('game:ad-request', { detail: { type, context } }));
      let result;
      try {
        result = normalize(await provider[type](context));
      } catch (error) {
        console.warn('Advertisement provider failed:', error);
        result = { status: 'failed' };
      }
      window.dispatchEvent(new CustomEvent('game:ad-result', { detail: { type, result } }));
      return result;
    };
    const job = queue.then(run, run);
    queue = job.then(() => {}, () => {});
    return job;
  }
  const callbacks = {
    rewarded: 30055,
    cancelled: 30054,
    interstitial: 30047,
    rewardedFailed: 30052,
    interstitialFailed: 30045
  };
  window.GameAds = Object.freeze({
    setProvider(next) {
      if (next !== null && (!next || typeof next.rewarded !== 'function' || typeof next.interstitial !== 'function')) {
        throw new TypeError('An ad provider must implement rewarded(context) and interstitial(context).');
      }
      provider = next || sdkProvider;
    },
    showRewarded: context => show('rewarded', context),
    showInterstitial: context => show('interstitial', context),
    async __requestReward(objectName, methodName, failure) {
      const unity = window.unityInstance;
      const module = unity.Module;
      // The shop's RewardManager passes managed Unity strings, not UTF-8 pointers.
      function managedString(pointer) {
        const length = module.HEAPU32[(pointer + 8) >>> 2];
        const start = (pointer + 12) >>> 1;
        let value = '';
        for (let i = 0; i < length; i += 4096) {
          value += String.fromCharCode(...module.HEAPU16.subarray(start + i, start + Math.min(length, i + 4096)));
        }
        return value;
      }
      const target = managedString(objectName);
      const method = managedString(methodName);
      const result = await show('rewarded', { placement: 'shop' });
      if (result.status === 'completed') {
        // GetReward clears and invokes the game's registered reward action.
        unity.SendMessage(target, method);
      } else if (failure) {
        const heap = module.HEAPU32;
        module.asm.yo.get(heap[(failure + 12) >>> 2])(
          heap[(failure + 32) >>> 2], heap[(failure + 20) >>> 2]
        );
      }
    },
    async __request(instance, rewarded) {
      const module = window.unityInstance.Module;
      const source = module.HEAPU32[(instance + 68) >>> 2];
      const result = await show(rewarded ? 'rewarded' : 'interstitial', { placement: 'game' });
      module.HEAPU32[(instance + 68) >>> 2] = source;
      const table = module.asm.yo;
      let callback;
      if (rewarded) callback = result.status === 'completed' ? callbacks.rewarded : result.status === 'cancelled' ? callbacks.cancelled : callbacks.rewardedFailed;
      else callback = result.status === 'completed' ? callbacks.interstitial : callbacks.interstitialFailed;
      table.get(callback)(instance, 0, 0, 0, 0);
    }
  });
})();
