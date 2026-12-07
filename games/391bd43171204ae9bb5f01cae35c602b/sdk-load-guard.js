// Only a failed SDK download activates this fallback. Connectivity never gates SDK or ads.
window.addEventListener('error', function (event) {
  if (!event.target || !/adsdk_1\.8\.0\.0\.js/.test(event.target.src || '')) return;
  if (window.h5sdk) return;
  console.warn('Platform SDK failed to load; continuing without granting ad rewards.');
  window.h5sdk = {
    init: function () {}, gameLoadingCompleted: function () {}, athenaSend: function () {},
    adConfig: function () {}, adBreak: function (options) {
      if (options.adBreakDone) options.adBreakDone({breakStatus: 'unavailable'});
    }
  };
}, true);
