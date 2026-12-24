import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdManager } from '../assets/aha/ads.mjs';
import { createInterstitialPolicy } from '../assets/aha/interstitial.mjs';

// 本地替身分别推进墙上时钟和单调时钟。重开时清空内存，保留同一份玩家存档。
function fixture(start = new Date(2026, 0, 10, 10)) {
  let wall = start.getTime();
  let mono = 0;
  let value = null;
  const requests = [];
  const storage = { getItem: () => value, setItem: (_, text) => { value = text; } };
  const sdk = { adBreak: request => requests.push(request) };
  const f = {
    storage, requests, read: () => JSON.parse(value), now: () => wall,
    advance(seconds, realSeconds = seconds) { wall += seconds * 1000; mono += realSeconds * 1000; },
    restart(options) {
      mono = 0;
      f.policy = createInterstitialPolicy({ storage, key: 'test-only', now: f.now, monotonic: () => mono });
      f.ads = createAdManager({ enabled: true, transport: 'sdk', getSdk: () => sdk,
        interstitialPolicy: f.policy, requestTimeoutMs: 20, watchdogMs: 80, ...options });
    },
    play(seconds) {
      f.policy.setPlaying(true);
      f.advance(seconds);
      f.policy.setPlaying(false);
    },
    next(id, fields, name = 'clear') {
      return f.ads.showInterstitial(name, { id, successId: id, hasReward: true,
        creditedId: id, feedbackDone: true, isCurrent: () => true, ...fields });
    },
    async attempt(id, fields, name) {
      const count = requests.length;
      const pending = f.next(id, fields, name);
      if (requests.length > count) requests.at(-1).adBreakDone({ breakStatus: 'noAdPreloaded' });
      return (await pending).status;
    },
  };
  f.restart();
  return f;
}

test('广告默认关闭，旧接口仍可单独使用，开始与结束事件不会重复计算冷却', async () => {
  const f = fixture();
  assert.equal((await createAdManager({ interstitialPolicy: f.policy }).showInterstitial('next')).status, 'disabled');
  assert.equal(f.read(), null);
  let request;
  const ads = createAdManager({ enabled: true, transport: 'sdk', now: f.now,
    getSdk: () => ({ adBreak(value) { request = value; } }) });
  const first = ads.showInterstitial('next');
  request.beforeAd();
  f.advance(44);
  request.beforeAd();
  request.adBreakDone({ breakStatus: 'viewed' });
  assert.equal((await first).rewarded, false);
  assert.equal((await ads.showInterstitial('next')).status, 'cooldown');
  f.advance(1);
  const second = ads.showInterstitial('next');
  request.adBreakDone({ breakStatus: 'noAdPreloaded' });
  assert.equal((await second).status, 'noAdPreloaded');
});

test('首日从实际游玩开始，同日重进 200+159 秒拒绝，360 秒新窗口可请求', async () => {
  const f = fixture();
  f.policy.setPlaying(false);
  f.advance(86400);
  f.play(200);
  f.advance(3600);
  f.restart();
  f.play(159);
  assert.equal(await f.attempt('early'), 'playtime');
  f.play(1);
  assert.equal(await f.attempt('early'), 'duplicate');
  assert.equal(await f.attempt('first'), 'noAdPreloaded');
  assert.equal(f.requests.length, 1);
});

test('午夜按本地日拆段，次日 239/240 秒，第三日和跳过日期 179/180 秒', async () => {
  for (const days of [1, 2, 5]) {
    const f = fixture(new Date(2026, 0, 10, 23, 59, 50));
    f.play(1);
    f.advance((days - 1) * 86400);
    const limit = days === 1 ? 240 : 180;
    f.play(9 + limit - 1);
    f.restart();
    assert.equal(await f.attempt('early'), 'playtime');
    f.play(1);
    assert.equal(await f.attempt('on-time'), 'noAdPreloaded');
  }
});

test('未开始、加载、后台、闲置、广告期间均停表，激励不写入插屏时间', async () => {
  const f = fixture();
  f.advance(1000);
  assert.equal(await f.attempt('loading'), 'playtime');
  f.play(120);
  f.advance(800);
  f.policy.setPlaying(true);
  f.advance(239);
  const pending = f.ads.showRewarded('gift');
  f.requests[0].beforeAd();
  f.advance(60);
  f.requests[0].adBreakDone({ breakStatus: 'viewed' });
  assert.equal((await pending).rewarded, true);
  f.advance(60);
  assert.equal(await f.attempt('idle'), 'playtime');
  assert.equal(f.read().shown, null);
  f.play(1);
  assert.equal(await f.attempt('clear'), 'noAdPreloaded');
});

test('跨点位重开保留真实开始时间，早关、重复、迟到和结束不延期，119/120 秒分别判定', async () => {
  const f = fixture();
  f.play(360);
  const first = f.next('one');
  f.advance(10);
  const started = f.now();
  const request = f.requests[0];
  request.beforeAd();
  f.advance(15);
  request.beforeAd();
  request.adDismissed();
  request.adBreakDone({ breakStatus: 'dismissed' });
  await first;
  f.restart();
  f.advance(104);
  request.beforeAd();
  assert.equal(await f.attempt('two', {}, 'win'), 'cooldown');
  f.advance(1);
  assert.equal(await f.attempt('three', {}, 'win'), 'noAdPreloaded');
  assert.equal(f.read().shown, started);
  assert.equal(f.requests.length, 2);
});

test('原生只用本次 code=1，一次真实开始跨午夜保留，前日有效时长不结转', async () => {
  const f = fixture(new Date(2026, 0, 10, 23, 53));
  let emit;
  f.restart({ transport: 'native', client: { requestAd(type, name, timeout, callback) {
    emit = callback;
    return { status: 'called' };
  } } });
  f.play(410);
  const pending = f.next('native');
  const started = f.now();
  emit({ code: 1 });
  f.advance(11);
  emit({ code: 1 });
  emit({ code: 3 });
  assert.equal((await pending).rewarded, false);
  f.restart();
  f.play(239);
  assert.equal(await f.attempt('tomorrow'), 'playtime');
  assert.equal(f.read().shown, started);
  f.play(1);
  assert.equal(await f.attempt('another'), 'noAdPreloaded');
});

test('无填充、跳过、超时和未展示的迟到回执不写间隔，结算跨点位和重启不重试', async () => {
  const f = fixture();
  f.play(360);
  assert.equal(await f.attempt('one'), 'noAdPreloaded');
  const second = f.next('two');
  f.requests[1].adBreakDone({ breakStatus: 'frequencyCapped' });
  await second;
  assert.equal((await f.next('three')).status, 'timeout');
  f.requests[2].beforeAd();
  f.requests[2].adBreakDone({ breakStatus: 'viewed' });
  assert.equal(f.read().shown, null);
  f.restart();
  for (const id of ['one', 'two', 'three']) assert.equal(await f.attempt(id, {}, 'other'), 'duplicate');
  assert.equal(f.requests.length, 3);
});

test('核实成功、奖励归属、反馈与当前窗口，无奖励成功须明确标记', async () => {
  const f = fixture();
  f.play(360);
  assert.equal((await f.ads.showInterstitial('next')).status, 'invalid_settlement');
  for (const [id, fields] of Object.entries({ fail: { successId: null }, other: { successId: 'else' },
    pending: { creditedId: null }, wrong: { creditedId: 'else' }, missing: { hasReward: undefined },
    animation: { feedbackDone: false }, tutorial: { isCurrent: () => false },
    unknown: { isCurrent: () => { throw Error('模拟资格异常'); } } })) {
    assert.match(await f.attempt(id, fields), /^(invalid_settlement|window_lost)$/);
    assert.equal(await f.attempt(id), 'duplicate');
  }
  assert.equal(f.requests.length, 0);
  assert.equal(await f.attempt('free', { hasReward: false, creditedId: null }), 'noAdPreloaded');
});

test('请求前复核窗口，转场、切后台或开始操作后不补弹，失败仍恢复', async () => {
  const f = fixture();
  let current = true;
  let resumes = 0;
  f.restart({ pause() { current = false; }, resume() { resumes++; } });
  f.play(360);
  assert.equal(await f.attempt('hidden', { isCurrent: () => current }), 'window_lost');
  current = true;
  f.policy.invalidate('left');
  for (const id of ['left', 'hidden']) assert.equal(await f.attempt(id), 'duplicate');
  assert.equal(f.requests.length, 0);
  assert.equal(resumes, 1);
});

test('通道就绪前显式失效立即跳过，过期的结算不能在恢复后重新请求', async () => {
  const f = fixture();
  f.restart({ getSdk() {
    f.policy.invalidate('expired');
    return { adBreak: request => f.requests.push(request) };
  } });
  f.play(360);
  assert.equal(await f.attempt('expired'), 'window_lost');
  f.restart();
  assert.equal(await f.attempt('expired'), 'duplicate');
  assert.equal(f.requests.length, 0);
});

test('插屏忽略误投的激励展示令牌，先关闭后到达的开始事件不能回填时间', async () => {
  const f = fixture();
  f.play(360);
  let count = 0;
  const pending = f.next('close');
  f.requests[0].beforeReward(() => count++);
  f.requests[0].afterAd();
  f.requests[0].beforeAd();
  f.requests[0].adBreakDone({ breakStatus: 'viewed' });
  assert.equal((await pending).rewarded, false);
  assert.equal(count, 0);
  assert.equal(f.read().shown, null);
});

test('同一结算激励与插屏双向互斥，在途时错过的窗口不排队，其他激励独立', async () => {
  const f = fixture();
  f.play(360);
  const reward = f.ads.showRewarded('gift', 'one');
  assert.equal(await f.attempt('busy'), 'busy');
  f.requests[0].adBreakDone({ breakStatus: 'dismissed' });
  await reward;
  assert.equal(await f.attempt('one'), 'duplicate');
  assert.equal(await f.attempt('busy'), 'duplicate');
  const next = f.next('two');
  assert.equal((await f.ads.showRewarded('gift')).status, 'busy');
  f.requests[1].beforeAd();
  f.requests[1].adBreakDone({ breakStatus: 'viewed' });
  await next;
  f.restart();
  assert.equal((await f.ads.showRewarded('gift', 'two')).status, 'node_unavailable');
  const other = f.ads.showRewarded('gift', 'three');
  f.requests[2].adBreakDone({ breakStatus: 'viewed' });
  assert.equal((await other).rewarded, true);
});

test('时钟回拨或异常保守跳过，拨快设备时间不能绕过同会话单调时钟', async () => {
  const f = fixture();
  f.play(360);
  const pending = f.next('clear');
  f.requests[0].beforeAd();
  f.requests[0].adBreakDone({ breakStatus: 'viewed' });
  await pending;
  f.advance(3600, 1);
  assert.equal(await f.attempt('fast'), 'cooldown');
  f.advance(-1800, 120);
  assert.equal(await f.attempt('back'), 'policy_unavailable');
  f.restart();
  assert.equal(await f.attempt('restart'), 'policy_unavailable');
  f.advance(1800);
  assert.equal(await f.attempt('back'), 'duplicate');
  assert.equal(f.policy.setPlaying(false), true);
  f.advance(5, -1);
  assert.equal(await f.attempt('mono'), 'policy_unavailable');
});

test('存储禁用、损坏、写入丢失或被其他实例覆盖时不请求，独立激励可继续', async () => {
  for (const mode of ['read', 'broken', 'silent', 'full', 'stale']) {
    const f = fixture();
    f.play(360);
    if (mode === 'read') f.storage.getItem = () => { throw Error('访问受限'); };
    if (mode === 'broken') f.storage.setItem('test-only', '{');
    if (mode === 'silent') f.storage.setItem = () => {};
    if (mode === 'full') f.storage.setItem = () => { throw Error('配额不足'); };
    f.restart();
    if (mode === 'stale') f.storage.setItem('test-only', '{}');
    assert.equal(await f.attempt('closed'), 'policy_unavailable');
    assert.equal(f.requests.length, 0);
    const reward = f.ads.showRewarded('gift');
    f.requests[0].adBreakDone({ breakStatus: 'viewed' });
    assert.equal((await reward).rewarded, true);
  }
});
