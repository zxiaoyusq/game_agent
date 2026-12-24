/** 用当地年月日计算日历日序号，夏令时切换日也只差一天。 */
function localDay(time) {
  const date = new Date(time);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

const validId = id => typeof id === 'string' && id.trim().length > 0;

// 同日跨会话只恢复已结清的有效时长。缺失和损坏是两种状态，不能覆盖损坏的旧账。
function restore(saved) {
  if (saved === null) {
    return { first: null, day: null, seen: null, played: 0, shown: null, nodes: Object.create(null) };
  }
  const data = JSON.parse(saved);
  const { seen, day, first, played, shown, nodes } = data;
  if (seen === null ? day !== null : !Number.isSafeInteger(seen) || day !== localDay(seen)) return;
  if (first === null ? played !== 0 : !Number.isInteger(first) || day === null || first > day) return;
  if (!Number.isSafeInteger(played) || played < 0) return;
  if (shown !== null && (!Number.isSafeInteger(shown) || shown < 0 || shown > seen)) return;
  if (!nodes || typeof nodes !== 'object' || Array.isArray(nodes)
    || Object.values(nodes).some(value => value !== 'next' && value !== 'closed')) return;
  // 结算 ID 由业务提供，避免与对象原型属性重名。
  data.nodes = Object.assign(Object.create(null), nodes);
  return data;
}

/** 可选的插屏时钟和结算账本。每个游戏、玩家只由一个广告管理器持有，不自行监听或请求。 */
export function createInterstitialPolicy({ storage, key, now = Date.now,
  monotonic = () => performance.now() } = {}) {
  let state;
  let saved;
  let sample;
  let playing = false;
  let shownAt;
  let pendingId;

  try {
    storage ??= globalThis.localStorage;
    saved = storage.getItem(key);
    if (validId(key)) state = restore(saved);
  } catch { /* 禁用存储、读取失败或旧账异常时只停用插屏。 */ }

  // 写入失败、存档被外部改写或静默丢失时，停止本实例，避免退回内存版绕过间隔。
  function save() {
    if (!state) return false;
    try {
      if (storage.getItem(key) === saved) {
        const next = JSON.stringify(state);
        if (next !== saved) storage.setItem(key, next);
        if (storage.getItem(key) === next) {
          saved = next;
          return true;
        }
      }
    } catch { /* 配额不足等错误不打断游戏。 */ }
    state = undefined;
    return false;
  }

  // 只结算上次明确标为有效的区间。跨午夜仅保留今日部分，避免把后台或前日时长带入。
  function tick() {
    if (!state) return false;
    try {
      const time = now();
      const day = localDay(time);
      const point = Math.floor(monotonic());
      if (Number.isSafeInteger(time) && Number.isInteger(day) && Number.isSafeInteger(point)
        && time >= state.seen && day >= state.day && (sample === undefined || point >= sample)) {
        const elapsed = playing ? point - sample : 0;
        if (day !== state.day) {
          const midnight = new Date(time).setHours(0, 0, 0, 0);
          state.played = Math.min(elapsed, time - midnight);
        } else {
          state.played += elapsed;
        }
        state.day = day;
        state.seen = time;
        sample = point;
        return true;
      }
    } catch { /* 时钟不可读时丢弃该段，主线继续。 */ }
    playing = false;
    return false;
  }

  function setPlaying(active) {
    if (!tick()) return false;
    playing = active === true;
    if (playing) state.first ??= state.day;
    return save();
  }

  // 主动选择激励或离开结算时关闭插屏机会。仅已占用插屏的结算拒绝同节点激励。
  function invalidate(id) {
    if (!validId(id) || !state) return false;
    if (pendingId === id) pendingId = undefined;
    if (state.nodes[id]) return state.nodes[id] !== 'next';
    state.nodes[id] = 'closed';
    return save();
  }

  function reserve(node, cooldownMs = 0) {
    const id = node?.id;
    if (!validId(id)) return { status: 'invalid_settlement' };
    if (!state) return { status: 'policy_unavailable' };
    if (state.nodes[id]) return { status: 'duplicate' };

    // 业务层从成功记录和账本读取两个关联 ID。无奖励须显式声明，窗口条件每次实时重查。
    function check() {
      if (!tick()) return 'policy_unavailable';
      if (node.id !== id || node.successId !== id || node.feedbackDone !== true
        || !(node.hasReward === false || (node.hasReward === true && node.creditedId === id))) {
        return 'invalid_settlement';
      }
      try {
        if (node.isCurrent(id) !== true) return 'window_lost';
      } catch { return 'window_lost'; }
      const age = state.day - state.first;
      const required = age === 0 ? 360000 : age === 1 ? 240000 : 180000;
      if (state.first === null || state.played < required) return 'playtime';
      const interval = Math.max(120000, cooldownMs);
      if (!Number.isFinite(interval)) return 'policy_unavailable';
      if (state.shown !== null && (state.seen - state.shown < interval
        || (shownAt !== undefined && sample - shownAt < interval))) return 'cooldown';
      return 'ready';
    }

    // 先提交结算再交给唯一广告通道。资格不足、窗口丢失或无填充都不排队补弹。
    const status = check();
    state.nodes[id] = status === 'ready' ? 'next' : 'closed';
    if (!save()) return { status: 'policy_unavailable' };
    if (status !== 'ready') return { status };
    pendingId = id;
    return {
      status,
      current() {
        return pendingId === id && check() === 'ready' && save();
      },
      started() {
        // 仅由当前请求的首次真实展示回执调用，结束时间及激励不改写插屏间隔。
        if (!tick()) { state = undefined; return; }
        state.shown = state.seen;
        shownAt = sample;
        save();
      },
    };
  }

  return { setPlaying, invalidate, reserve };
}
