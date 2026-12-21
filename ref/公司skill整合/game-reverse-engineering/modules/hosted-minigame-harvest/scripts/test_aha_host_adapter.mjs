import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCapabilities, LANGUAGES, normalizeLanguage, resolveLanguage, networkState, watchNetwork,
  createVerifier, adReady, createAdReceiptGate } from './aha_host_adapter.mjs';

const bridge = headers => ({top: {bridgeCore: {
  callBridgeSync(path, args) {
    assert.equal(path, '/api/headers');
    assert.deepEqual(args, {});
    return headers;
  }
}}});

test('13 supported languages, region suffixes, both RTL locales and header forms', () => {
  assert.deepEqual(LANGUAGES, 'en zh es pt fr ur hi ru ar id th tr bn'.split(' '));
  for (const code of LANGUAGES) {
    const host = bridge({'X-Language': ' ' + code.toUpperCase() + '_XX '});
    const dir = ['ar', 'ur'].includes(code) ? 'rtl' : 'ltr';
    assert.deepEqual(resolveLanguage({host, manual:'fr'}), {code, dir, source:'host'});
  }
  assert.equal(resolveLanguage({host:bridge('{"x-language":"pt-BR"}')}).code, 'pt');
  assert.equal(normalizeLanguage('zh-Hant-TW'), 'zh');
  for (const bad of ['in', 'xx', null, 12, 'constructor']) assert.equal(normalizeLanguage(bad), null);
});

test('standalone selections, unsupported managed locale and temporary bridge failure', () => {
  const selected = {host:{}, manual:'hi', stored:'tr'};
  assert.equal(resolveLanguage(selected).code, 'hi');
  assert.equal(resolveLanguage({...selected, manual:null}).code, 'tr');
  assert.equal(resolveLanguage({host:{}}).code, 'en');
  assert.equal(resolveLanguage({host:{}, previous:'ur', stored:'en'}).code, 'ur');
  assert.equal(resolveLanguage({...selected, host:bridge({'x-language':'xx'})}).code, 'en');
  for (const host of [bridge('{'), {get top() { throw Error('cross-origin'); }}]) {
    assert.equal(resolveLanguage({...selected, host, previous:'ar'}).source, 'previous');
    assert.equal(resolveLanguage({...selected, host}).code, 'hi');
  }
});

test('online / offline / unknown, visible resume, repeat disposal', () => {
  const host = Object.assign(new EventTarget(), {navigator:{}, document:new EventTarget()});
  assert.equal(networkState(host), 'unknown');
  assert.equal(networkState({get navigator() { throw Error(); }}), 'unknown');
  const seen = [];
  const dispose = watchNetwork(host, (state, reason) => seen.push([state, reason]));
  host.navigator.onLine = false;
  host.dispatchEvent(new Event('offline'));
  host.navigator.onLine = true;
  host.dispatchEvent(new Event('online'));
  host.document.hidden = true;
  host.document.dispatchEvent(new Event('visibilitychange'));
  host.document.hidden = false;
  host.document.dispatchEvent(new Event('visibilitychange'));
  host.dispatchEvent(new Event('pageshow'));
  host.dispatchEvent(new Event('focus'));
  dispose();
  dispose();
  host.dispatchEvent(new Event('online'));
  host.document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(seen, [['offline','offline'], ['online','online'], ['online','visibilitychange'],
    ['online','pageshow'], ['online','focus']]);
});

test('local virtual eligibility needs explicit opt-in and no verifier', async () => {
  const check = options => createVerifier(options).check('gift', 'online');
  assert.equal((await check({})).status, 'unavailable');
  assert.deepEqual(await check({allowLocal:true}), {ok:true, status:'local'});
  for (const verify of [false, () => false, () => 'true', () => { throw Error(); }, async () => { throw Error(); }]) {
    assert.equal((await check({verify, allowLocal:true})).ok, false);
  }
  const local = createVerifier({allowLocal:true});
  for (const state of ['offline', 'unknown', undefined]) assert.equal((await local.check('gift', state)).ok, false);
  assert.equal((await local.check('', 'online')).status, 'invalid');
});

test('single flight, changed period, late success, offline and invalidation', async () => {
  const calls = [];
  const service = createVerifier({verify:(key, {signal}) => new Promise(done => calls.push({key, signal, done}))});
  const first = service.check('day1', 'online');
  assert.equal(service.check('day1', 'online'), first);
  await Promise.resolve();
  const second = service.check('day2', 'online');
  assert.equal((await first).status, 'stale');
  assert.equal(calls[0].signal.aborted, true);
  calls[0].done(true);
  calls[1].done(true);
  assert.deepEqual(await second, {ok:true, status:'verified'});
  assert.equal(calls.length, 2);
  const third = service.check('day2', 'online');
  assert.equal((await service.check('day2','offline')).status, 'offline');
  assert.equal((await third).status, 'stale');
  const fourth = service.check('day2', 'online');
  service.invalidate();
  assert.equal((await fourth).status, 'stale');
});

test('timeout settles even when verifier ignores abort and resolves later', async () => {
  let late;
  const service = createVerifier({timeoutMs:8, allowLocal:true,
    verify:() => new Promise(done => { late = done; })});
  const pending = service.check('gift', 'online');
  assert.deepEqual(await pending, {ok:false, status:'timeout'});
  late(true);
  assert.equal((await pending).ok, false);
});

test('SDK capability never calls SDK, trusted terminal result consumed once', () => {
  let invoked = false;
  assert.equal(adReady({h5sdk:{adBreak(){invoked=true;}}}), true);
  assert.equal(invoked, false);
  assert.equal(adReady({get h5sdk() { throw Error(); }}), false);
  const gate = createAdReceiptGate();
  const viewed = {breakStatus:'viewed'};
  assert.equal(gate.finish('a', viewed), false);
  assert.equal(gate.begin('a'), true);
  assert.equal(gate.begin('b'), false);
  assert.equal(gate.finish('a'), false);
  assert.equal(gate.begin('a'), false);
  assert.equal(gate.begin('b'), true);
  assert.equal(gate.finish('a', viewed), false);
  assert.equal(gate.finish('b', {breakStatus:'dismissed'}), false);
  assert.equal(gate.begin('c'), true);
  assert.equal(gate.finish('c', viewed), true);
  assert.equal(gate.finish('c', viewed), false);
});

test('capabilities: do not call ads or trust failure as online', () => {
  let calls = 0;
  const host = {...bridge({}), navigator: {onLine: true}, h5sdk: {adBreak(){ calls++; }}};
  const snapshot = inspectCapabilities({host, verify(){ calls++; }, readConnection: () => false});
  assert.deepEqual(snapshot, {device:'online', languageBridge:true, hasReader:true, hostNetwork:'offline',
    connection:'offline', hasVerifier:true, rewardMethod:true});
  assert.equal(inspectCapabilities({host, readConnection: () => {throw Error();}}).connection, 'unknown');
  assert.equal(inspectCapabilities({host, readConnection: () => 'true'}).connection, 'unknown');
  host.navigator.onLine = false;
  assert.equal(inspectCapabilities({host, readConnection: () => true}).connection, 'offline');
  assert.equal(calls, 0);
});

test('language: keep verified project extensions without changing the baseline', () => {
  const aliases = {fil:'fil', tl:'fil'};
  const host = bridge({'X-Language':'tl-PH'});
  assert.equal(resolveLanguage({host}).code, 'en');
  assert.equal(resolveLanguage({host, aliases}).code, 'fil');
  assert.equal(resolveLanguage({host:{}, previous:'fil', aliases}).code, 'fil');
  assert.equal(resolveLanguage({host:{}, manual:'tl', aliases}).code, 'fil');
  assert.equal(normalizeLanguage('ar', {ar:'en'}), 'ar');
  assert.equal(normalizeLanguage('xx', {xx:'?'}), null);
  assert.equal(normalizeLanguage('constructor', aliases), null);
});
