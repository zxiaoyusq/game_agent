const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.join(__dirname, '../analysis/v232_online_candidate');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function setup() {
  let now = 0, seq = 0;
  const timers = new Map(), calls = [], listeners = {};
  const setTimeout = (fn, ms) => { timers.set(++seq, { fn, due: now + ms }); return seq; };
  const clearTimeout = id => timers.delete(id);
  const advance = ms => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
      if (!next) break;
      const [id, timer] = next;
      timers.delete(id); now = timer.due; timer.fn();
    }
    now = end;
  };
  const location = {origin: 'https://example.test'}, navigator = {onLine: true};
  const child = {location, navigator, setTimeout, clearTimeout, addEventListener(){}, oneConnectToolRewardCandidate:{setProvider(){}}};
  const parent = {location, navigator, setTimeout, clearTimeout, document:{querySelector:()=>({}),getElementById:()=>({contentWindow:child}),addEventListener(){}}, h5sdk:{adBreak: config => calls.push(config)}, addEventListener:(type,fn) => {listeners[type]=fn;}};
  parent.postMessage = (data, origin) => listeners.message({data,origin,source:child});
  child.parent = parent; child.top = parent;
  vm.runInNewContext(read('game/host-adapter.js'), {window:child});
  vm.runInNewContext(read('game/combi-sdk-adapter.js'), {window:child,setTimeout,clearTimeout});
  const wrapper = read('index.html');
  vm.runInNewContext(wrapper.slice(wrapper.indexOf('     var sdkInitialized = false;'), wrapper.indexOf('     var sdkLoading = false;')), {window:parent,document:parent.document,navigator,location,console});
  assert(child.oneConnectCombiSdkAdapter.install());
  return {advance,calls,child,parent,request:()=>child.oneConnectHost.showAd('Interstitial')};
}

test('missing SDK callback releases both navigation and Combi busy token within four seconds', async () => {
  const h = setup();
  let status;
  const first = h.request().then(result => {status=result.status;});
  assert.equal(h.calls.length,1);
  h.advance(4000); await Promise.resolve();
  assert.notEqual(status,undefined,'navigation promise settled within 4s');
  assert.notEqual(status,'returned','unshown ad cannot be recorded');
  assert.equal(h.parent.MIAD_NEXT,undefined,'host busy token released');
  assert(h.child.oneConnectCombiSdkAdapter.rewardAvailable(),'other ad entry points unlocked');
  const second = h.request();
  assert.equal(h.calls.length,2);
  let lateShow=false;
  h.calls[0].beforeReward(()=>{lateShow=true;});
  assert.equal(lateShow,false,'expired request cannot launch via a delayed beforeReward');
  h.calls[0].beforeAd(); // delayed callback from old request, not the new request
  h.calls[0].adBreakDone({breakStatus:'viewed'});
  assert(h.parent.MIAD_NEXT,'late callback does not release newer busy token');
  h.calls[1].adBreakDone({breakStatus:'viewed'});
  assert.equal((await second).status,'returned');
  await first;
  assert.equal(h.child.oneConnectHost.events().filter(e=>e.type==='ad.returned').length,1);
});

test('SDK beforeAd extends watchdog so a legitimately visible long interstitial completes', async () => {
  const h = setup(); let status;
  const result = h.request().then(r=>{status=r.status;});
  h.advance(2000);
  h.calls[0].beforeAd();
  h.advance(60000); await Promise.resolve();
  assert.equal(status,undefined,'do not resume navigation in a visible ad');
  assert(h.parent.MIAD_NEXT);
  h.calls[0].adBreakDone({breakStatus:'viewed'});
  await result;
  assert.equal(status,'returned');
  assert.equal(h.parent.MIAD_NEXT,undefined);
});

test('direct provider with no callback also resolves by short watchdog', async () => {
  const h = setup();
  h.child.oneConnectHost.setAdProvider({showAd(kind,ok,fail){}});
  let status;
  h.request().then(r=>{status=r.status;});
  h.advance(4000); await Promise.resolve();
  assert.equal(status,'timeout');
});
