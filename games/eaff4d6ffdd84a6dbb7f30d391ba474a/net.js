// live/net.js — the online arena: talks to the arena server (server/, Cloudflare Workers). Everything here is optional: without a server address,
// a CrazyGames login or a connection, NET.on() is false and the game keeps its offline arena with bots.
//   NET.on()                 the online arena can be used now (a server address and a signed-in player)
//   NET.ship(S, force)       sends the ship (gear, levels, avatar, frame) when it changed; at most every 5 minutes unless forced
//   NET.arena() / fight(opp) / ticket() / claim(sn)   the server calls (promises of the JSON answer; { error } on failure)
(function (root) {
  'use strict';
  const q = new URLSearchParams(root.location ? root.location.search : '');
  // the server address: set at deploy time (API below); ?api=local for the local server; ?devuser=<id> signs in a test captain there
  const API = 'https://chest-captain.chest-captain-server.workers.dev';
  const BASE = q.get('api') === 'local' ? 'http://localhost:8787' : (q.get('api') || API);
  const DEVUSER = q.get('devuser');
  const N = {};
  let tok = '', tokT = 0, lastSnap = '', lastT = 0, down = 0;
  N.on = () => !!BASE && (!!DEVUSER || !!(root.CG && CG.user)) && Date.now() > down;
  N.guest = () => !!BASE && !DEVUSER && !!(root.CG && CG.canLogin && CG.canLogin());   // could sign in (CrazyGames) to play online
  async function token() {
    if (DEVUSER) return 'dev:' + DEVUSER + ':' + encodeURIComponent(q.get('devname') || 'Dev ' + DEVUSER);   // headers are Latin-1: the name travels encoded
    if (tok && Date.now() - tokT < 45 * 60e3) return tok;   // CrazyGames tokens live 1 hour
    tok = root.CG ? await CG.userToken() : ''; tokT = Date.now(); return tok;
  }
  async function call(method, path, body) {
    try {
      const t = await token(); if (!t) return { error: 'auth' };
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(BASE + path, { method, signal: ctl.signal, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      clearTimeout(timer);
      const j = await r.json().catch(() => ({ error: 'bad' })); if (r.status === 401) { tok = ''; }
      if (r.status >= 500) down = Date.now() + 60e3;   // the server is sick: the offline arena for a minute
      return j;
    } catch (e) { down = Date.now() + 30e3; return { error: 'net' }; }
  }
  // the ship as the server needs it: only what the power is made of (the same fields sim.statsOf reads), plus the look
  N.snapOf = (S) => ({ equip: S.equip, lvl: S.lvl, rank: S.rank, sp: S.sp, slotLv: S.slotLv, mapN: S.mapN || 0, skins: S.prof && S.prof.skins, chestStar: S.chestStar || 0, best: S.best });
  N.ship = async (S, force) => {
    if (!N.on()) return { error: 'off' };
    const body = { snap: N.snapOf(S), av: (S.prof && S.prof.av) || 0, frame: (S.prof && S.prof.frame) || 0 }, s = JSON.stringify(body);
    if (!force && (s === lastSnap || Date.now() - lastT < 300e3)) return { ok: true, same: true };   // a refresh sends it at most every 5 min (opening the arena always does)
    const r = await call('POST', '/v1/ship', body); if (r.ok) { lastSnap = s; lastT = Date.now(); } return r;
  };
  N.privacyUrl = (BASE || 'https://chest-captain.chest-captain-server.workers.dev') + '/privacy';   // the arena's privacy notice
  N.arena = () => call('GET', '/v1/arena');
  N.fight = (opp) => call('POST', '/v1/fight', { opp });
  N.ticket = () => call('POST', '/v1/ticket');
  N.claim = (sn) => call('POST', '/v1/claim', { sn });
  root.NET = N;
})(typeof window !== 'undefined' ? window : globalThis);
