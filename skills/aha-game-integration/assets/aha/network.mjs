/** 只读连接提示。宿主读取器由已核实的项目协议注入，不能把设备在线当成领奖资格。 */
export function networkState(host = globalThis, readConnection) {
  let online;
  try { online = host.navigator?.onLine; } catch { /* 受限环境可能无法读取设备信号。 */ }
  if (online === false) return 'offline';
  if (readConnection != null) {
    try { online = readConnection(); } catch { return 'unknown'; }
  }
  return online === true ? 'online' : online === false ? 'offline' : 'unknown';
}

/** 仅在没有现成监听时由页面注册一次，恢复前台也要刷新。销毁时调用返回的清理函数。 */
export function watchNetwork(host, onChange, readConnection) {
  const refresh = ({ type }) => {
    if (type === 'visibilitychange' && host.document?.hidden) return;
    onChange(networkState(host, readConnection), type);
  };
  const events = ['online', 'offline', 'pageshow', 'focus'].map(type => [host, type]);
  events.push([host.document, 'visibilitychange']);
  for (const [target, type] of events) target?.addEventListener?.(type, refresh);
  return () => {
    for (const [target, type] of events) target?.removeEventListener?.(type, refresh);
  };
}

/** 每个资格范围一份。仅核验玩家、活动、周期与档位组合键，不写入钱包或自动领取。 */
export function createVerifier({ verify, timeoutMs = 8000 } = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError('资格校验超时必须是正数');
  let pending;
  const result = status => ({ ok: status === 'verified', status });

  function invalidate() {
    pending?.finish('stale');
  }

  function check(key, state) {
    // 断网和切换身份立即作废旧请求。同一档位的重复点击复用在途校验，不缓存已完成的资格。
    if (state !== 'online') {
      invalidate();
      return Promise.resolve(result(state === 'offline' ? 'offline' : 'unknown'));
    }
    if (pending && pending.key === key) return pending.promise;
    invalidate();
    if (typeof key !== 'string' || !key.trim()) return Promise.resolve(result('invalid'));
    if (typeof verify !== 'function') return Promise.resolve(result('unavailable'));

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let settle;
    const promise = new Promise(resolve => { settle = resolve; });
    const request = { key, promise, finish };
    pending = request;
    const timer = setTimeout(() => finish('timeout'), timeoutMs);

    // 验证器即便不支持取消，超时或换期之后的迟到成功也不会污染新请求。
    function finish(status) {
      if (pending !== request) return;
      pending = undefined;
      clearTimeout(timer);
      settle(result(status));
      if (status === 'stale' || status === 'timeout') controller?.abort();
    }
    Promise.resolve()
      .then(() => pending === request && verify(key, { signal: controller?.signal }))
      .then(valid => finish(valid === true ? 'verified' : 'failed'), () => finish('failed'));
    return promise;
  }

  return { check, invalidate };
}
