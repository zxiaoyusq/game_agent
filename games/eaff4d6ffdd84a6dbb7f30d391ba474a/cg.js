// live/cg.js — CrazyGames SDK v3 wrapper with a local stub, so the game behaves the same on localhost and on the portal.
//   CG.init()           loads + initialises the SDK when it is wanted (?sdk=1, a crazygames.com host, or the packed build); otherwise the stub is used
//   CG.save(o)/load()   progress: the SDK data module only (cloud for logged-in users, <= 1 MB); localStorage only without the SDK
//   CG.userName()       the CrazyGames username when the player is logged in ('' otherwise); CG.onUser(fn) on log in / out
//   CG.gameplayStart/Stop, CG.loadingStart/Stop, CG.happytime, CG.locale() ('en' | 'uk' ...)
//   CG.ad('rewarded' | 'midgame') -> Promise<bool> (true = watched to the end); CG.adsOk() false with an adblocker; CG.onAdStart / CG.onAdEnd mute and pause the game
(function () {
  'use strict';
  const CG = (window.CG = { env: 'stub', ready: false });
  const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js', KEY = 'chestcaptain.save.v1', q = new URLSearchParams(location.search);
  let sdk = null;

  const loadScript = (src, ms) => new Promise((res) => { let done = false; const fin = (ok) => { if (!done) { done = true; res(ok); } };
    const s = document.createElement('script'); s.src = src; s.onload = () => fin(true); s.onerror = () => fin(false); document.head.appendChild(s); setTimeout(() => fin(false), ms); });

  CG.init = async () => {
    const want = q.has('sdk') || /crazygames/i.test(location.hostname) || window.__CG_BUILD__;
    if (!want || q.has('nosdk')) return;
    // a slow connection gets 15 s for the SDK (with 3 s it was given up for the whole session: no loading / gameplay events, no cloud save)
    if (!(await loadScript(SDK_URL, 15000)) || !window.CrazyGames) return;
    try { await window.CrazyGames.SDK.init(); const env = window.CrazyGames.SDK.environment; if (env === 'disabled') return; sdk = window.CrazyGames.SDK; CG.env = env; CG.ready = true; } catch (e) { sdk = null; return; }
    CG.loadingStart();   // "loading started" right away, before anything else waits on the network
    // the CrazyGames account: its username becomes the captain's name (logged out: "Captain 1234", made by the game); not waited for
    try { if (sdk.user && sdk.user.isUserAccountAvailable) { sdk.user.getUser().then((u) => { CG.user = u; if (CG.onUser) CG.onUser(u); }).catch(() => {}); sdk.user.addAuthListener((u) => { CG.user = u; if (CG.onUser) CG.onUser(u); }); } } catch (e) { CG.user = null; }   // log in / out: only the name changes (the Data Module handles the progress)
    try { if (sdk.ad && sdk.ad.hasAdblock) sdk.ad.hasAdblock().then((b) => { CG.adblock = !!b; }).catch(() => {}); } catch (e) {}
    try { if (sdk.game && sdk.game.addSettingsChangeListener) sdk.game.addSettingsChangeListener(() => { if (CG.onSettings) CG.onSettings(); }); } catch (e) {}
  };
  CG.user = null; CG.onUser = null; CG.onSettings = null;
  CG.userName = () => (CG.user && CG.user.username) || '';
  CG.userPic = () => (CG.user && CG.user.profilePictureUrl) || '';
  // the signed CrazyGames user token (1 hour) for the arena server; '' for a guest or without the SDK
  CG.userToken = async () => { if (!sdk || !sdk.user || !CG.user) return ''; try { return (await sdk.user.getUserToken()) || ''; } catch (e) { return ''; } };
  CG.canLogin = () => !!(sdk && sdk.user && sdk.user.isUserAccountAvailable && !CG.user);
  CG.login = () => { try { return sdk.user.showAuthPrompt().catch(() => null); } catch (e) { return Promise.resolve(null); } };

  const readLocal = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
  // CrazyGames: progress lives only in the SDK's Data Module (cloud for logged-in players; older versions saved there too);
  // localStorage is used only without the SDK (localhost, other sites)
  const hasData = () => !!(sdk && sdk.data);
  CG.save = (o) => {
    const s = JSON.stringify(o);
    if (hasData()) { try { sdk.data.setItem('save', s); } catch (e) {} return; }
    try { localStorage.setItem(KEY, s); } catch (e) {}
  };
  CG.load = () => {
    if (hasData()) { try { return parse(sdk.data.getItem('save')); } catch (e) { return null; } }
    return parse(readLocal());
  };
  CG.clear = () => { if (hasData()) { try { sdk.data.clear(); } catch (e) { try { sdk.data.removeItem('save'); } catch (e2) {} } return; } try { localStorage.removeItem(KEY); } catch (e) {} };   // Settings → Reset: the Data Module's own clear()

  CG.log = [];   // the SDK calls made, newest last (for testing: the order of loading / gameplay events)
  const call = (m) => { CG.log.push(m); if (CG.log.length > 200) CG.log.shift(); try { if (sdk && sdk.game && sdk.game[m]) sdk.game[m](); } catch (e) {} };
  CG.gameplayStart = () => call('gameplayStart'); CG.gameplayStop = () => call('gameplayStop'); CG.loadingStart = () => { if (!CG._ls) { CG._ls = true; call('loadingStart'); } }; CG.loadingStop = () => call('loadingStop'); CG.happytime = () => call('happytime');
  // ads: one at a time; the game is muted and paused from adStarted until adFinished / adError; an error gives no reward
  CG.adblock = false; CG.adBusy = false; CG.onAdStart = null; CG.onAdEnd = null; CG.lastAd = -1e9; CG.lastMid = -1e9; CG.lastRw = -1e9; CG.lastStarted = false;
  CG.adsOk = () => !CG.adblock && (!!(sdk && sdk.ad) || CG.env === 'stub');
  CG.ad = (type) => new Promise((res) => {
    if (CG.adBusy || !CG.adsOk()) { res(false); return; }
    CG.adBusy = true; CG.lastStarted = false; let started = false;
    const end = (ok) => { if (!CG.adBusy) return; CG.adBusy = false; if (started) { CG.lastAd = performance.now(); if (type === 'rewarded') CG.lastRw = CG.lastAd; else CG.lastMid = CG.lastAd; } if (started && CG.onAdEnd) CG.onAdEnd(); res(ok); };   // lastAd: when the last ad of any kind ended (CrazyGames keeps 3 min between ads, rewarded ones included)
    const start = () => { started = true; CG.lastStarted = true; CG.lastAd = performance.now(); if (CG.onAdStart) CG.onAdStart(); };
    if (!sdk) { start(); setTimeout(() => end(true), 1200); return; }   // localhost: a fake 1.2 s ad
    try { sdk.ad.requestAd(type, { adStarted: start, adFinished: () => end(true), adError: () => end(false) }); } catch (e) { end(false); }
  });
  // invite a friend: the CrazyGames invite link (outside CrazyGames: this page with the same parameters), and the parameter a link carried
  CG.inviteLink = (params) => { try { if (sdk && sdk.game && sdk.game.inviteLink) return Promise.resolve(sdk.game.inviteLink(params)); } catch (e) {} return Promise.resolve(location.origin + location.pathname + '?' + new URLSearchParams(params)); };
  CG.inviteParam = (name) => { try { if (sdk && sdk.game && sdk.game.getInviteParam) return sdk.game.getInviteParam(name); } catch (e) {} return q.get(name); };
  CG.muteAudio = () => { try { return !!(sdk && sdk.game && sdk.game.settings && sdk.game.settings.muteAudio); } catch (e) { return false; } };   // the portal's own mute wins
  CG.locale = () => {
    let l = ''; try { l = (sdk && sdk.user && sdk.user.systemInfo && sdk.user.systemInfo.locale) || ''; } catch (e) {}   // CrazyGames: the player's language ("en-US", "de-DE" …), read after init; else ?lang, else the browser
    l = (l || q.get('lang') || navigator.language || 'en').toLowerCase();
    l = l.slice(0, 2); return ['en', 'es', 'pt', 'fr', 'de', 'tr', 'pl', 'uk'].includes(l) ? l : 'en';   // the languages the game has (langs.js), English otherwise
  };
})();
