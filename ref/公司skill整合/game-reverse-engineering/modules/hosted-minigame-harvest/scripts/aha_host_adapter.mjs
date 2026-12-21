// AHA H5 reference. No implicit network, ad requests, storage writes or grants.
export const LANGUAGES = Object.freeze('en zh es pt fr ur hi ru ar id th tr bn'.split(' '));

export function normalizeLanguage(value, aliases = {}) {
  const code = typeof value === 'string' && value.trim().toLowerCase().split(/[-_]/)[0];
  if (LANGUAGES.includes(code)) return code;
  if (!code || !aliases || !Object.prototype.hasOwnProperty.call(aliases, code)) return null;
  const target = aliases[code];
  return typeof target === 'string' && /^[a-z]{2,3}$/.test(target) ? target : null;
}

export function resolveLanguage({host = globalThis, manual, stored, previous, aliases} = {}) {
  const normalize = value => normalizeLanguage(value, aliases);
  const result = (code, source) => ({code, dir: ['ar', 'ur'].includes(code) ? 'rtl' : 'ltr', source});
  const fallback = () => normalize(manual) ? result(normalize(manual), 'manual')
    : normalize(stored) ? result(normalize(stored), 'stored') : result('en', 'default');
  try {
    const bridge = host?.top?.bridgeCore;
    if (typeof bridge?.callBridgeSync !== 'function') {
      const code = normalize(previous);
      return code ? result(code, 'previous') : fallback();
    }
    let headers = bridge.callBridgeSync('/api/headers', {});
    if (typeof headers === 'string') headers = JSON.parse(headers);
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw Error('Invalid headers');
    const key = Object.keys(headers).find(k => k.toLowerCase() === 'x-language');
    const code = key && normalize(headers[key]);
    return code ? result(code, 'host') : result('en', 'default');
  } catch {
    const code = normalize(previous);
    return code ? result(code, 'previous') : fallback();
  }
}

export function networkState(host = globalThis) {
  try {
    const value = host?.navigator?.onLine;
    return value === true ? 'online' : value === false ? 'offline' : 'unknown';
  } catch { return 'unknown'; }
}

// Recheck on resume even when onLine has not changed. Dispose on scene teardown.
export function watchNetwork(host, onChange) {
  const document = host?.document;
  function refresh({type}) {
    if (type === 'visibilitychange' && document?.hidden) return;
    onChange(networkState(host), type);
  }
  const events = [[host, 'online'], [host, 'offline'], [host, 'pageshow'],
    [host, 'focus'], [document, 'visibilitychange']];
  for (const [target, type] of events) target?.addEventListener?.(type, refresh);
  return () => {
    for (const [target, type] of events) target?.removeEventListener?.(type, refresh);
  };
}

// Supply only an approved, normalized synchronous connection reader for the
// current build. Raw SDK numbers/strings need a project-specific mapping first.
export function inspectCapabilities({host = globalThis, adHost, readConnection, verify} = {}) {
  const device = networkState(host);
  let languageBridge = false, hostNetwork = 'unknown';
  try { languageBridge = typeof host.top?.bridgeCore?.callBridgeSync === 'function'; } catch {}
  const hasReader = typeof readConnection === 'function';
  if (hasReader) {
    try {
      const value = readConnection();
      if (value === true || value === false) hostNetwork = value ? 'online' : 'offline';
    } catch {}
  }
  // An explicit offline signal wins. Do not silently fall back on reader failure.
  const connection = device === 'offline' || hostNetwork === 'offline' ? 'offline'
    : hasReader ? hostNetwork : device;
  return {languageBridge, device, hasReader, hostNetwork, connection,
    hasVerifier: typeof verify === 'function', rewardMethod: adReady(adHost ?? host)};
}

// One instance per qualification scope. Key includes account, activity and period.
// Verification is read-only. The caller owns durable claim deduplication and grants.
export function createVerifier({verify, allowLocal = false, timeoutMs = 8000} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw RangeError('Invalid timeout');
  const result = status => ({ok: status === 'verified' || status === 'local', status});
  let active;
  const invalidate = () => active?.finish('stale');
  function check(key, state) {
    if (state !== 'online' || typeof key !== 'string' || !key.trim()) {
      invalidate();
      return Promise.resolve(result(state === 'online' ? 'invalid' : state === 'offline' ? 'offline' : 'unknown'));
    }
    if (active?.key === key) return active.promise;
    invalidate();
    if (typeof verify !== 'function') {
      return Promise.resolve(result(verify == null && allowLocal === true ? 'local' : 'unavailable'));
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    const request = {key, promise, finish};
    active = request;
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    function finish(status) {
      if (active !== request) return;
      clearTimeout(timer);
      active = undefined;
      resolve(result(status));
      if (status === 'stale' || status === 'timeout') controller?.abort();
    }
    Promise.resolve().then(() => active === request && verify(key, {signal: controller?.signal}))
      .then(value => finish(value === true ? 'verified' : 'failed'), () => finish('failed'));
    return promise;
  }
  return {check, invalidate};
}

// Capability probe only. Actual initialization, availability and fill are SDK-specific.
export function adReady(host) {
  try { return typeof host?.h5sdk?.adBreak === 'function'; }
  catch { return false; }
}

// Bind finish to the trusted reward SDK's terminal callback, never raw messages.
// For a cancelled or timed-out request call finish(id) without a completion receipt.
export function createAdReceiptGate() {
  const used = new Set();
  let pending;
  return {
    begin(id) {
      if (pending || typeof id !== 'string' || !id.trim() || used.has(id)) return false;
      pending = id;
      used.add(id);
      return true;
    },
    finish(id, info) {
      if (!pending || pending !== id) return false;
      pending = undefined;
      return info?.breakStatus === 'viewed';
    }
  };
}
