import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const version = 'HARVEST-RUN-REACHABLE-V1';
const configured = 'https://preview.example.com/game/harvest-local-probe.txt';
const load = () => {
    const scope = { window: {}, URL, AbortController, performance, setTimeout, clearTimeout };
    const path = new URL('../game/harvest-local-net.js', import.meta.url);
    let source;
    try { source = readFileSync(path, 'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (source) runInNewContext(source, scope, { filename: path.pathname });
    assert.equal(typeof scope.window.HarvestLocalNet?.create, 'function', 'reachability gate must exist');
    return scope.window.HarvestLocalNet.create;
};
const marker = (body = version + '\n', extra = {}) => ({ status: 200, redirected: false, text: async () => body, ...extra });
const waitable = () => { let resolve; const promise = new Promise(ok => { resolve = ok; }); return { promise, resolve }; };

function clock() {
    let now = 0;
    let id = 0;
    const tasks = new Map();
    return {
        now: () => now,
        timers: {
            setTimeout(fn, delay) { const n = ++id; tasks.set(n, [fn, now + delay]); return n; },
            clearTimeout(n) { tasks.delete(n); }
        },
        elapse(ms) {
            now += ms;
            for (const [n, [fn, when]] of tasks) if (when <= now) { tasks.delete(n); fn(); }
        },
        pending: () => tasks.size,
    };
}

test('approved HTTPS marker opens reachability once without sending credentials', async () => {
    let request;
    const net = load()({url: configured, fetch: async (...args) => { request = args; return marker(); }});
    const states = [];
    const unsubscribe = net.subscribe(s => states.push(s));
    assert.equal(net.state(), 'unknown');
    assert.equal(await net.check(), true);
    assert.equal(net.state(), 'reachable');
    assert.deepEqual(states, ['checking', 'reachable']);
    const [url, opts] = request;
    assert.equal(url, configured);
    const { credentials, cache, redirect, referrerPolicy, signal } = opts;
    assert.deepEqual({ credentials, cache, redirect, referrerPolicy }, {credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    assert.ok(signal instanceof AbortSignal);
    unsubscribe(); unsubscribe(); net.invalidate();
    assert.deepEqual(states, ['checking', 'reachable']);
});

test('missing, plaintext, credentialed and non-public host URLs never make a request', async () => {
    const create = load();
    for (const url of [undefined, 'http://example.com/probe', 'https://localhost/probe', 'https://127.0.0.1/probe', 'https://[::1]/probe', 'https://192.168.1.9/probe', 'https://example.local/test', 'https://user:pw@example.com/test']) {
        const net = create({url, fetch: async () => { assert.fail('invalid URL caused fetch'); }});
        assert.equal(await net.check(), false, String(url));
        assert.equal(net.state(), 'unreachable');
    }
});

test('a 200 portal document, redirects, wrong status and rejected fetch fail closed', async () => {
    const create = load();
    for (const response of [marker('<html>Sign in</html>'), marker(version, {redirected:true}), marker(version, {status:304}), marker(version,{url:'https://other.example.com/probe'})]) {
        const net = create({url: configured, fetch: async () => response});
        assert.equal(await net.check(), false);
        assert.equal(net.state(), 'unreachable');
    }
    assert.equal(await create({url:configured,fetch:async()=>{throw Error('offline');}}).check(), false);
});

test('simultaneous checks use the same request and successful result expires at 60 seconds', async () => {
    const c = clock(); let calls = 0;
    const promise = waitable();
    const net = load()({url: configured, ...c, fetch: () => { calls++; return promise.promise; }});
    const one = net.check(), two = net.check();
    assert.equal(one, two);
    promise.resolve(marker());
    assert.equal(await one, true);
    assert.equal(c.pending(), 0);
    c.elapse(59_999); assert.equal(net.state(), 'reachable');
    assert.equal(await net.check(), true); assert.equal(calls, 1);
    c.elapse(1); assert.equal(net.state(), 'unknown');
    assert.equal(await net.check(), true); assert.equal(calls, 2);
});

test('timeout includes body reading and does not leave a queued operation', async () => {
    const c = clock(); const body = waitable(); let signal;
    const net = load()({url: configured, ...c, fetch: async (_url, opt) => { signal = opt.signal; return marker(version, {text: () => body.promise}); }});
    const operation = net.check();
    await Promise.resolve();
    c.elapse(2499); assert.equal(net.state(), 'checking');
    c.elapse(1);
    assert.equal(await operation, false);
    assert.ok(signal.aborted);
    assert.equal(c.pending(), 0);
    assert.equal(net.state(), 'unreachable');
    body.resolve(version);
});

test('invalidated probe cannot override a later success, including transports that ignore abort', async () => {
    const c = clock(); const late = waitable(); let calls = 0;
    const net = load()({url: configured, ...c, fetch: () => calls++ ? Promise.resolve(marker()) : late.promise});
    const old = net.check(); await Promise.resolve();
    net.invalidate();
    assert.equal(await old, false);
    assert.equal(net.state(), 'unknown');
    assert.equal(await net.check(), true);
    late.resolve(marker('captive portal'));
    await Promise.resolve();
    assert.equal(net.state(), 'reachable');
    assert.equal(c.pending(), 0);
});
