// live/arena.js — the weekly arena: a league of 300 bots, seasons, matchmaking, the 15-round duel and the points.
// Nothing runs in the background: every bot is a few numbers made from the season's seed, its power is the player's power × its own
// factor (so the league grows with the player), its points are a formula of the time gone in the season. Cheap to show at any moment.
(function (root) {
  'use strict';
  const D = root.DATA;
  const A = {};
  A.N = 500;                                               // bots in a league
  A.START = 100;                                           // points at the start of a season
  A.TICKETS = 3;                                           // free fights a day (unused ones burn at midnight)
  A.STAGE = D.ARENA_STAGE;                                 // opens once battle 2-5 is reached
  A.WIN = { keys: 25, gold: 1500 };                        // paid for every win
  A.ROUNDS = 15;
  A.REROLLS = 3;                                           // free new rival lists a day
  const WEEK = 7 * 864e5, EPOCH = Date.UTC(2024, 0, 1);   // 1 Jan 2024 was a Monday: seasons run Monday 00:00 → next Monday 00:00 (GMT)
  // from Monday 26 Oct 2026 00:00 GMT the seasons are 3 days long (00:00 GMT); before that they were weekly. Season numbers keep counting on.
  const T3 = Date.UTC(2026, 9, 26), SN3 = Math.round((T3 - EPOCH) / WEEK), LEN3 = 3 * 864e5;
  A.season = (now) => (now < T3 ? Math.floor((now - EPOCH) / WEEK) : SN3 + Math.floor((now - T3) / LEN3));
  A.seasonStart = (sn) => (sn < SN3 ? EPOCH + sn * WEEK : T3 + (sn - SN3) * LEN3);
  A.seasonEnd = (sn) => (sn < SN3 ? EPOCH + (sn + 1) * WEEK : T3 + (sn - SN3 + 1) * LEN3);
  A.seasonH = (sn) => (A.seasonEnd(sn) - A.seasonStart(sn)) / 36e5;   // 168 (a week) or 72 (3 days)
  A.open = (S) => S.best >= A.STAGE;

  // a small seeded random (mulberry32) so a season's league is the same every time it is drawn
  const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // 400 everyday gamer nicknames (20 × 20); most bots are just "Captain1234", like real players who never set a name
  const NA = ['Shadow', 'Dark', 'Night', 'Silent', 'Crazy', 'Lucky', 'Iron', 'Ice', 'Fire', 'Storm', 'Ghost', 'Wild', 'Red', 'Blue', 'Golden', 'Toxic', 'Mad', 'Swift', 'Lazy', 'Epic'];
  const NB = ['Wolf', 'Hunter', 'Ninja', 'Dragon', 'Gamer', 'Pirate', 'Shark', 'Fox', 'Rider', 'Sniper', 'Knight', 'Viper', 'Tiger', 'Raven', 'Kraken', 'Panda', 'Legend', 'Pro', 'Boss', 'Cat'];
  A.NICKS = NA.flatMap((a) => NB.map((b) => a + b));
  const leagues = {};
  A.league = (sn) => {                                     // the season's bots: name, look, power factor, how fast they gather points
    const ck = sn + '|' + D.lang; if (leagues[ck]) return leagues[ck];   // per language: "Captain 1234" is translated
    const r = rng(sn * 7919 + 13), bots = [];
    for (let i = 0; i < A.N; i++) {
      const u = (i + r()) / A.N;                           // 0 … 1: how good this bot is over the week
      const nk = r(), name = nk < 0.35 ? A.NICKS[Math.floor(r() * A.NICKS.length)] + (r() < 0.4 ? Math.floor(r() * 99 + 1) : '') : D.t('hud.name') + ' ' + Math.floor(1000 + r() * 9000);   // ~1 in 3 has a nickname
      const m = Math.min(1, Math.max(0, u * 0.8 + r() * 0.2)), h0 = Math.exp(Math.log(0.02) + (Math.log(300) - Math.log(0.02)) * m), eff = 0.7 + r() * 0.6, dp = 0.03 + 3.9 * m * m, join = r() < 0.3 ? r() * 6 : 0;   // dp: hours it plays a day; hours already played (a newcomer … a veteran), how well its gear is built
      const skill = 0.3 + 0.44 * u + (r() - 0.5) * 0.06, fph = 0.5 + r() * 0.6 + u * 0.6, awake = 3 + r() * 3, wake = r() * (24 - awake);   // better bots win more and play more
      const _av = r(), _fr = r();   // still drawn: the rest of the league's numbers stay the same
      bots.push({ i, sn, name, h0, eff, dp, join, skill, fph, awake, wake, ph: r(), seed: (sn * 104729 + i * 7919) >>> 0, kit: 0 });
    }
    for (const b of bots) look(b, b.i / A.N);
    return (leagues[ck] = bots);
  };
  // a bot's look (its own seeded random, so the league's names and strength stay as they were): mostly the plain avatars, some Halloween ones,
  // the rare achievement avatar / Legend frame and the Golden frame only near the top; the Frozen Fleet avatars and frame show from December 1
  const winterOn = () => Date.now() >= ((D.EVDEFS && D.EVDEFS.frost && D.EVDEFS.frost.start) || Infinity) || (D.EVENT && D.EVENT.id === 'frost');
  function look(b, u) {
    const r = rng(b.seed ^ 0x9e3779b9), x = r(), z = r(), y = r(), w = r(), pick = r();
    const av = u > 0.85 && x < 0.12 ? 14 : x < 0.18 ? 6 + Math.floor(pick * 4) : Math.floor(pick * 6);   // ~2% the achievement avatar (strong bots), ~16% Halloween, the rest plain
    const fr = u > 0.97 && z < 0.7 ? 3 : u > 0.9 && z < 0.06 ? 7 : z < 0.22 ? 1 : z < 0.3 ? 5 : 0;   // Golden: the very top; Legend: a few strong bots; rope ~22%; pumpkin ~8%
    const avF = av !== 14 && y < 0.14 ? [10, 11, 12, 13, 15][Math.floor(r() * 5)] : -1, frF = fr !== 3 && fr !== 7 && w < 0.07 ? 6 : -1;   // winter: ~14% wear a Frozen Fleet avatar or the Navigator (the login avatar), ~7% the Frosty frame
    Object.defineProperty(b, 'av', { get: () => (avF >= 0 && winterOn() ? avF : av), enumerable: true });
    Object.defineProperty(b, 'fr', { get: () => (frF >= 0 && winterOn() ? frF : fr), enumerable: true });
  }
  // a bot plays its own fights through the week in real time (like a real player): every bot has its pace (fights an hour), its hour of the day
  // when it is online, and its skill (chance to win). Each fight is decided by a seeded random, so the table is the same for everyone at
  // a given moment and keeps moving while the player is away. The best bots end the week near 800-900 points, the median near 200.
  A.botFights = (b, h) => {                                // fights the bot has played by hour h of the season
    let n = 0; for (let d = 0; d * 24 < h; d++) { const on = Math.max(0, Math.min(h - d * 24, 24) - b.wake); n += Math.max(0, Math.min(on, b.awake)) * b.fph; }   // only while "online" each day
    return Math.floor(n * (b.sn >= SN3 ? 0.95 : 0.5) + b.ph); };   // 1st place ends a season at about 400-600 points (3-day seasons: ×0.95, the old weekly ones: ×0.5)
  A.botPts = (b, sn, now) => {
    const h = Math.max(0, Math.min(A.seasonH(sn), (now - A.seasonStart(sn)) / 36e5)), n = A.botFights(b, h), r = rng(b.seed);
    let p = A.START; for (let k = 0; k < n; k++) { const win = r() < b.skill; p = Math.max(0, p + (win ? 16 + Math.floor(r() * 11) : -(13 + Math.floor(r() * 9)))); }
    return p; };
  A.board = (S, now, sn) => {                              // the whole table, best first; the player is { me: true }
    sn = sn === undefined ? A.season(now) : sn;
    const rows = A.league(sn).map((b) => ({ b, pts: A.botPts(b, sn, now) }));
    rows.push({ me: true, pts: S.arena.pts });
    rows.sort((a, b) => b.pts - a.pts || (a.me ? -1 : b.me ? 1 : 0));
    return rows;
  };
  A.place = (S, now, sn) => A.board(S, now, sn).findIndex((r) => r.me) + 1;
  // four opponents near the player's points; a new set after each fight or a refresh
  // five rivals picked by POINTS from the whole league: about twice the player's points, ×1.5, about level, ×0.75 and ×0.5.
  // Their power is their own; the higher the slot, the smaller the chance of a rival weaker than the player (15% … 85%).
  A.SLOTS = [[2, 0.15], [1.5, 0.35], [1, 0.5], [0.75, 0.7], [0.5, 0.85]];   // [points × the player's, chance of a weaker ship]
  A.opponents = (S, now) => {
    const sn = A.season(now), rows = A.board(S, now, sn).filter((r) => !r.me), base = Math.max(30, S.arena.pts), my = Math.max(1, S.st.cp);
    const r = rng(sn * 31 + (S.arena.rs || 0) * 977 + 5), used = new Set(), out = [];
    for (const [k, pWeak] of A.SLOTS) {
      const free = rows.filter((q) => !used.has(q.b.i)); if (!free.length) break;
      const t = base * k; let band = [];
      for (const w of [0.12, 0.25, 0.4]) { band = free.filter((q) => Math.abs(q.pts - t) <= t * w); if (band.length >= 4) break; }   // widen the band until a few bots fit
      if (!band.length) band = free.slice().sort((a, b) => Math.abs(a.pts - t) - Math.abs(b.pts - t)).slice(0, 12);
      const weak = band.filter((q) => A.botCp(S, q.b, now) < my), strong = band.filter((q) => A.botCp(S, q.b, now) >= my);
      const wantWeak = r() < pWeak, pool = wantWeak ? (weak.length ? weak : strong) : (strong.length ? strong : weak);
      const q = pool[Math.floor(r() * pool.length)]; used.add(q.b.i); out.push({ b: q.b, pts: q.pts });
    }
    return out;   // in slot order: ×2, ×1.5, level, ×0.75, ×0.5
  };
  // a bot's own power, like a real player's: from the hours it has played (the game's power curve, measured by tools/playtest.cjs),
  // growing through the week while it plays. It does not depend on the player: a newcomer sees veterans with a thousand times more.
  const CURVE = [[0, 3e3], [0.2, 1.5e4], [1.7, 7e4], [3.3, 1.6e5], [6.5, 2.8e5], [8.5, 7.3e5], [17, 1.8e6], [24, 3.3e6], [33, 7.1e6], [46, 1.2e7], [60, 2.2e7], [72, 7.3e7], [80, 9.2e7], [107, 1.6e8], [126, 3.5e8], [145, 8.3e8], [188, 1.5e9], [200, 2.3e9], [253, 5.2e9], [264, 1.1e10], [400, 4e10]];
  A.cpAt = (h) => { for (let i = 1; i < CURVE.length; i++) if (h <= CURVE[i][0]) { const [h0, c0] = CURVE[i - 1], [h1, c1] = CURVE[i], q = (h - h0) / (h1 - h0); return Math.exp(Math.log(c0) + (Math.log(c1) - Math.log(c0)) * q); } return CURVE[CURVE.length - 1][1]; };
  const playedH = (b, h) => { let n = 0; for (let d = 0; d * 24 < h; d++) if (d >= b.join) n += Math.max(0, Math.min(Math.min(h - d * 24, 24) - b.wake, b.awake)) / b.awake * b.dp; return n; };   // a bot that joined late (day b.join) has played less   // hours of play this season (dp a day)
  A.botCp = (S, b, now) => { const h = Math.max(0, Math.min(A.seasonH(b.sn), ((now || (root.NOW ? root.NOW() : Date.now())) - A.seasonStart(b.sn)) / 36e5)); return Math.round(A.cpAt(b.h0 + playedH(b, h)) * b.eff); };
  A.botTier = (S, b, cp) => { const t = S.equip[2] ? S.equip[2].tier : 0, f = (cp || A.botCp(S, b)) / Math.max(1, S.st.cp); return Math.max(0, Math.min(11, t + Math.round(Math.log2(f) * 0.8))); };   // its ship's rarity

  // points: about ±20 against a rival with as many points; more points on the rival's side pay up to ×3, fewer down to ÷2.5 (and cost more to lose to)
  A.delta = (myPts, oppPts, res) => { const q = Math.max(1, oppPts) / Math.max(30, myPts);   // by POINTS: beating a rival with twice your points pays about 50, one with half about 8
    if (res === 'win') return Math.round(20 * Math.min(3, Math.max(0.4, Math.pow(q, 1.3))));
    if (res === 'lose') return -Math.round(20 * Math.min(2, Math.max(0.35, 1 / q)));
    return -10; };

  // the duel: up to 15 rounds, turn by turn: in each round the player fires first, then the rival answers (if it is still afloat).
  // Whoever sinks first loses; both afloat after round 15 is a draw. Damage is scaled so two equal ships sink in about 7 rounds.
  A.fight = (st, f, seed) => {
    const r = rng(seed), p = { hp: st.hp, max: st.hp, atk: st.atk, red: st.red, crit: st.crit, cd: st.critdmg, dodge: st.dodge || 0 };
    const o = { hp: st.hp * f, max: st.hp * f, atk: st.atk * f, red: st.red, crit: st.crit, cd: st.critdmg, dodge: st.dodge || 0 };
    const K = st.hp / (st.atk * (1 - st.red) * 7), log = [];
    const shot = (a, b) => { if (r() * 100 < Math.min(40, b.dodge)) return { d: 0, miss: true }; const c = r() * 100 < a.crit; return { d: Math.round(a.atk * K * (c ? a.cd / 100 : 1) * (1 - b.red) * (0.9 + 0.2 * r())), crit: c }; };
    let res = 'draw';
    for (let k = 1; k <= A.ROUNDS; k++) {
      const s1 = shot(p, o); o.hp -= s1.d;
      if (o.hp <= 0) { log.push({ k, me: s1, opp: null, php: Math.max(0, p.hp), ohp: 0 }); res = 'win'; break; }   // sunk by my shot: no answer
      const s2 = shot(o, p); p.hp -= s2.d;
      log.push({ k, me: s1, opp: s2, php: Math.max(0, p.hp), ohp: Math.max(0, o.hp) });
      if (p.hp <= 0) { res = 'lose'; break; }
    }
    return { res, log, pmax: p.max, omax: o.max };
  };

  // season rewards by place (the top 10 also win the Golden frame)
  A.REWARDS = [[1, 1, { gems: 800, keys: 1500, frame: 3 }], [2, 3, { gems: 500, keys: 1000, frame: 3 }], [4, 10, { gems: 300, keys: 600, frame: 3 }], [11, 25, { gems: 150, keys: 350 }], [26, 50, { gems: 80, keys: 200 }], [51, 1e9, { keys: 80 }]];   // the Golden frame for the top 10
  // the online arena (server/): 7 leagues of fleets of 30; rewards for a place in the fleet (Bronze; × the league), a gift for going up,
  // the Golden frame for 1st in Ruby / Legendary. The server pays by these same numbers (it runs this file).
  A.LEAGUES = 7; A.FLEET = 30; A.UPN = 6; A.DOWNAT = 24;
  A.LEAGUE_COL = ['#c98a52', '#b9c3d3', '#f3c64b', '#3fcf8e', '#4aa8ff', '#ff5a6e', '#c07bff'];
  A.leagueMul = (lg) => 1 + 0.5 * lg;
  A.NET_RW = [[1, 1, { gems: 450, keys: 900 }], [2, 3, { gems: 300, keys: 600 }], [4, 6, { gems: 180, keys: 350 }], [7, 15, { gems: 90, keys: 200 }], [16, 99, { keys: 120 }]];
  // three seasons a week, ending with the CrazyGames leaderboard week: Mon 09:00 → Wed 09:00 → Fri 09:00 → Mon 09:00 UTC (2, 2 and 3 days).
  // sn = week × 3 + part. The rewards above are for a whole week: a season pays its share (2/7 or 3/7), so a week pays the same as before.
  const NWEEK = 7 * 864e5, NEPOCH = Date.UTC(2024, 0, 1, 9), NOFF = [0, 2, 4, 7].map((d) => d * 864e5);   // 1 Jan 2024 09:00 UTC was a Monday
  A.netSeason = (now) => { const w = Math.floor((now - NEPOCH) / NWEEK), r = now - NEPOCH - w * NWEEK; return w * 3 + (r < NOFF[1] ? 0 : r < NOFF[2] ? 1 : 2); };
  A.netStart = (sn) => NEPOCH + Math.floor(sn / 3) * NWEEK + NOFF[sn % 3];
  A.netEnd = (sn) => NEPOCH + Math.floor(sn / 3) * NWEEK + NOFF[sn % 3 + 1];
  A.netFrac = (sn) => (A.netEnd(sn) - A.netStart(sn)) / NWEEK;
  A.netWeekEnd = (sn) => NEPOCH + (Math.floor(sn / 3) + 1) * NWEEK;
  A.netReward = (lg, place, moved, frac) => { const base = (A.NET_RW.find((q) => place >= q[0] && place <= q[1]) || [0, 0, {}])[2], m = A.leagueMul(lg) * (frac || 1), rw = {};
    for (const k in base) rw[k] = Math.max(10, Math.round(base[k] * m / 10) * 10);
    if (moved > 0) rw.gems = (rw.gems || 0) + Math.round(50 * (lg + 1) * (frac || 1) / 10) * 10;
    if (place === 1 && lg >= 5) rw.frame = 3;
    return rw; };
  A.rewardOf = (place) => (A.REWARDS.find((q) => place >= q[0] && place <= q[1]) || [0, 0, {}])[2];
  A.fmtLeft = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? D.t('ar.dh', { d, h }) : h ? D.t('ar.hm', { h, m }) : D.t('ar.m', { m: Math.max(1, m) }); };

  root.ARENA = A;
  if (typeof module !== 'undefined') module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
