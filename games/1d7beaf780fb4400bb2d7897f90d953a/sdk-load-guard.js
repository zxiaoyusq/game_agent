// Only a failed SDK download activates this fallback. Connectivity never gates SDK or ads.
function mergeTownSdkFallback() {
  if (window.h5sdk) return;
  console.warn('Platform SDK failed to load; continuing without granting ad rewards.');
  window.h5sdk = {
    init: function () {}, gameLoadingCompleted: function () {}, athenaSend: function () {},
    adConfig: function () {}, adBreak: function (options) {
      if (options.adBreakDone) options.adBreakDone({breakStatus: 'unavailable'});
    }
  };
}
window.addEventListener('error', function (event) {
  if (!event.target || !/adsdk_1\.8\.0\.0\.js/.test(event.target.src || '')) return;
  mergeTownSdkFallback();
}, true);

// The platform SDK is inserted at runtime (same URL as the former static tag), so the page itself holds no remote resource tag.
// document.write keeps the original behaviour of the static tag: it blocks the parser, so the SDK (or the
// fallback above, once its error fires) exists before the later inline scripts call window.h5sdk.init().
// The trailing inline script covers a browser that blocks the written script without an error event.
document.write('<script src="https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js"><\/script><script>mergeTownSdkFallback();<\/script>');
