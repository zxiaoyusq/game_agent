/** 按上传文档解析版本，兼容 V6.1.49.8_debug；不把版本代码当成版本名称。 */
export function versionAtLeast(actual, minimum) {
  const parse = value => String(value || '').match(/(?:^|V)(\d+\.\d+\.\d+(?:\.\d+)?)/i)?.[1].split('.').map(Number);
  const left = parse(actual);
  const right = parse(minimum);
  if (!left || !right) return false;
  for (let index = 0; index < 4; index++) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference) return difference > 0;
  }
  return true;
}

/** 复用已配置的桥接入口，只取指定字段，不缓存或转发完整设备头。 */
function readHeader(bridge, name) {
  const raw = bridge.callBridgeSync('/api/headers', {});
  const headers = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new TypeError('宿主头格式无效');
  const key = Object.keys(headers).find(key => key.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

// 保留项目已确认的扩展词典，别名不得覆盖基础语言。
const languages = 'en zh es pt fr ur hi ru ar id th tr bn'.split(' ');
function languageCode(value, aliases) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toLowerCase().split(/[-_]/)[0];
  if (languages.includes(code)) return code;
  if (!code || !aliases || !Object.prototype.hasOwnProperty.call(aliases, code)) return null;
  const alias = aliases[code];
  return typeof alias === 'string' && /^[a-z]{2,3}$/.test(alias) ? alias : null;
}

/** 默认关闭。called 仅表示调用未抛错，不代表原生支持该协议或服务器已收到。 */
export function createAhaClient({ enabled = false, appKey = '', eventId = null, version = '', getBridge = () => globalThis.bridgeCore } = {}) {
  let readySent = false;

  function access(minimum, asynchronous = false) {
    if (!enabled) return { status: 'disabled' };
    try {
      const bridge = getBridge();
      if (typeof bridge?.callBridgeSync !== 'function' || (asynchronous && typeof bridge.callBridge !== 'function')) return { status: 'unavailable' };
      // 每次重新探测，允许宿主延迟注入；不采集或记录 headers 中的设备标识。
      const actual = version || readHeader(bridge, 'x-versionname');
      if (!versionAtLeast(actual, minimum)) return { status: 'unsupported' };
      return { status: 'available', bridge };
    } catch { return { status: 'error' }; }
  }

  function invoke(path, payload, minimum, callback) {
    const state = access(minimum, !!callback);
    if (!state.bridge) return { status: state.status };
    try {
      const value = callback
        ? state.bridge.callBridge(path, payload, callback)
        : state.bridge.callBridgeSync(path, payload);
      return { status: 'called', value };
    } catch { return { status: 'error' }; }
  }

  function event(path, name, data, extra = {}) {
    if (!Number.isSafeInteger(eventId) || eventId <= 0 || typeof name !== 'string' || !name) return { status: 'configuration_required' };
    try {
      return invoke(path, { eventName: name, eventId, eventData: JSON.stringify(data), ...extra }, '6.1.2');
    } catch { return { status: 'invalid_data' }; }
  }

  return {
    /** 仅在游戏启动或安全恢复点调用。受管语言不可用时避免因瞬时故障反复切换。 */
    resolveLanguage({ previous, manual, stored, aliases } = {}) {
      const result = (code, source) => ({ code, source, dir: ['ar', 'ur'].includes(code) ? 'rtl' : 'ltr' });
      if (enabled) {
        try {
          const bridge = getBridge();
          if (typeof bridge?.callBridgeSync === 'function') {
            const code = languageCode(readHeader(bridge, 'x-language'), aliases);
            return code ? result(code, 'host') : result('en', 'default');
          }
        } catch { /* 宿主暂时不可达或返回损坏，沿用上次受管语言。 */ }
      }
      for (const [source, value] of Object.entries({ previous, manual, stored })) {
        const code = languageCode(value, aliases);
        if (code) return result(code, source);
      }
      return result('en', 'default');
    },
    track(name, data = {}) { return event('/event/proxySend', name, data); },
    registerPageDuration(name, data = {}) { return event('/event/regPageDurTime', name, data, { pickDatas: [1] }); },
    loadingCompleted({ offline = false } = {}) {
      if (readySent) return { status: 'duplicate' };
      const result = offline
        ? invoke('/gameAbility/gameLoadProgress', { progress: 100 }, '6.1.31.0')
        : invoke('/load/jsLoadProgress', { node: 'gameLoadingCompleted', tmp: Date.now() }, '6.1.19.0');
      if (result.status === 'called' && result.value !== false) readySent = true;
      return result;
    },
    /** 持续订阅不能包装成单次 Promise；原文无反注册协议，dispose 仅使回调失效。 */
    onLifecycle(onChange) {
      let active = true;
      const activity = invoke('/lifecycle/activity', {}, '5.1.49', result => {
        if (!active || result?.code !== 0) return;
        const status = result.data?.status;
        if (status === 2) onChange('activity', false);
        else if ([3, 4, 5].includes(status)) onChange('activity', true);
      });
      const game = invoke('/game/registerCallback', {}, '6.1.31.0', result => {
        if (!active || result?.code !== 0) return;
        const method = result.data?.method;
        if (['pause', 'continue'].includes(method)) onChange('game', method === 'pause');
      });
      return { activity: activity.status, game: game.status, dispose() { active = false; } };
    },
    showBanner(onResult = () => {}) {
      if (!appKey) return { status: 'configuration_required' };
      return invoke('/ad/showBanner', { appKey: String(appKey) }, '6.1.14', onResult);
    },
    onBannerClosed(onClose) {
      if (!appKey) return { status: 'configuration_required' };
      return invoke('/ad/closeEventObserver', { appKey: String(appKey) }, '6.1.25.0', result => {
        if (result?.code === 0) onClose();
      });
    },
    /** 广告流 code 不是通用成功码：1/2/3/4/5/6 分别是六类生命周期事件。 */
    requestAd(type, name, timeout, onEvent) {
      if (!['next', 'reward'].includes(type)) return { status: 'invalid_type' };
      if (!appKey) return { status: 'configuration_required' };
      const minimum = type === 'reward' ? '6.1.8' : '5.1.49';
      const state = access(minimum, true);
      if (!state.bridge) return { status: state.status };
      if (type === 'next' && access('6.1.12').status === 'available') {
        const shield = invoke('/ad/shouldShieldAdForUser', {}, '6.1.12');
        if (shield.status !== 'called' || typeof shield.value !== 'boolean') return { status: 'shield_unknown' };
        if (shield.value) return { status: 'shielded' };
      }
      return invoke('/ad/adBreak', { appKey: String(appKey), type, name, timeout }, minimum, onEvent);
    },
    showReward(adShowToken) {
      if (typeof adShowToken !== 'string' || !adShowToken) return { status: 'invalid_token' };
      // 此接口无响应，但调用形式仍为异步，不能换成 callBridgeSync。
      const state = access('6.1.8', true);
      if (!state.bridge) return { status: state.status };
      try {
        state.bridge.callBridge('/ad/showAdFn', { adShowToken });
        return { status: 'called' };
      } catch { return { status: 'error' }; }
    },
  };
}
