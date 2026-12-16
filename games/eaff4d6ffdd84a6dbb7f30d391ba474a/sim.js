// live/sim.js — Chest Captain: deterministic game logic (auto-battle, chest keys, loot, ranks, quests, chest upgrades, offline income, save/load).
// Contract (references/engine.md §6): fixed 120 Hz steps, plain JSON-able state, no DOM / Date / Math.random, events in S.ev.
// The scene draws from this state; the DOM UI reads it and talks to it only through SIM.cmd(S, {k: ...}). Real time that passed
// while the game was closed comes in through SIM.cmd(S, {k: 'elapse', secs}).
(function (root) {
  'use strict';
  const D = root.DATA || require('./data.js');
  const TU = D.TUNE;
  const DT = 1 / 120, L = 90, VIEW = { W: 1200, H: 880 };
  const SHIP = { x: 395, y: 612 };                          // ship anchor: x = mid hull, y = waterline
  const LANES = [588, 626, 664];                            // enemy waterline y per lane (3 lanes, nearer = lower)
  const MUZZLE = [[SHIP.x + 190, SHIP.y - 104], [SHIP.x + 120, SHIP.y - 100], [SHIP.x + 50, SHIP.y - 96]];   // cannon mouths on the deck (one origin for shots and art)
  const bob = (t) => Math.sin(t * 1.6) * 5;                 // ship heave: the sim and the scene share it, so shots leave the barrels
  const muzzle = (n, t) => [MUZZLE[n % 3][0], MUZZLE[n % 3][1] + bob(t)];
  const EMPTY = () => new Array(D.NS).fill(null);

  // ---------------------------------------------------------------- random (mulberry32 on S.rng)
  const rnd = (S) => { const a = (S.rng = (S.rng + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ev = (S, e) => { e.t = S.t; e.id = ++S.evId; S.ev.push(e); if (S.ev.length > 90) S.ev.shift(); };

  // ---------------------------------------------------------------- stats and power
  function statsOf(equip, lvl, rank, sp, sl, mp, sk) {
    const b = TU.heroBase(lvl, rank || 0), rm = 1; let atk = b[0], hp = b[1], def = b[2], spd = b[3];
    const x = { crit: 5, critdmg: 150, dodge: 0, counter: 0, vamp: 0, gold: 0 };
    equip.forEach((it, i) => { if (!it) return; const m = 1 + (TU.slotOn ? TU.slotPct * ((sl && sl[i]) || 0) / 100 : 0);   // slot level: + slotPct% to that piece's stats
      atk += it.st[0] * m; hp += it.st[1] * m; def += it.st[2] * m; spd += it.st[3]; for (const a of it.af) x[a.id] += a.v; });
    if (sp) for (const id in D.SPECIAL) { const L = sp[id] ? sp[id].lv : 0; if (!L) continue; const b = D.spBonus(id, L, sp[id].st); atk *= 1 + b.atk / 100; hp *= 1 + b.hp / 100; def *= 1 + b.def / 100; x[D.SPECIAL[id].perk] += b.perk; }   // Figurehead / Captain
    if (mp) { const mb = D.mapBonus(mp); atk *= 1 + mb.atk / 100; hp *= 1 + mb.hp / 100; def *= 1 + mb.def / 100; x.crit += mb.crit; x.gold += mb.gold; }   // the treasure map
    if (sk) { const kb = D.skinBonus(sk); atk *= 1 + kb.atk / 100; hp *= 1 + kb.hp / 100; def *= 1 + kb.def / 100; x.gold += kb.gold; }   // owned event part skins: a small bonus
    for (const a of D.AFFIX) x[a.id] = Math.min(a.cap, x[a.id]);
    atk = Math.round(atk * rm); hp = Math.round(hp * rm); def = Math.round(def * rm);
    const st = Object.assign({ atk, hp, def, spd }, x), K = 200 + 0.5 * def;   // (was 60 + 14·level: a level-up made the same DEF count for less and the power dropped)
    st.interval = 1.25 / (1 + 1.2 * spd / (spd + 500));      // seconds between volleys: SPD has diminishing returns (never faster than ~0.57 s)
    st.red = Math.min(TU.redCap, def / (def + K));          // damage reduction for the stats screen / power (in battle it is measured against the hit itself: hurtShip)
    const off = atk * (1 + (st.crit / 100) * (st.critdmg / 100 - 1)) / st.interval;
    const ehp = hp / (1 - st.red) / (1 - Math.min(0.75, st.dodge / 100)) * (1 + st.vamp / 60);
    st.cp = Math.round(Math.sqrt(off * ehp) * 6);           // one number for "how strong": geometric mean of damage rate and effective HP
    return st;
  }
  const vaultCap = (S) => TU.vaultCap + 3600 * D.mapBonus(S.mapN).vaultH;   // offline income limit (+hours from the map)
  function recalc(S) { const r = S.st ? S.hp / S.st.hp : 1; S.st = statsOf(S.equip, S.lvl, S.rank, S.sp, S.slotLv, S.mapN, S.prof && S.prof.skins); S.hp = Math.min(S.st.hp, Math.max(1, r * S.st.hp)); S.v.inv++; }
  function statsWith(S, slot, item) { const eq = S.equip.slice(); eq[slot] = item; return statsOf(eq, S.lvl, S.rank, S.sp, S.slotLv, S.mapN, S.prof && S.prof.skins); }
  const cpDelta = (S, item) => statsWith(S, item.slot, item).cp - S.st.cp;
  const sellValue = (S, it) => Math.round(TU.sell(it.tier, it.lvl) * (1 + (it.s || 0)) * (1 + S.st.gold / 100) * (1 + D.mapBonus(S.mapN).sell / 100));
  const sellXp = (S, it) => Math.round(TU.sellXp(it.tier, it.lvl) * (1 + (it.s || 0)) * (1 + D.mapBonus(S.mapN).sxp / 100));   // map: ×2, then ×4
  const odds = (S) => D.chestTable(S.chestLv, S.rank);
  const defCfg = () => ({ keep: D.TIERS.map((_, i) => i >= 4), filter: false, batch: 1, equipUp: true });   // equipUp: a stronger piece of an unticked rarity goes on by itself (off: everything unticked is sold)
  const batchOf = (S) => Math.max(1, Math.min(S.autoCfg.batch || 1, D.batchMaxS(S)));

  // ---------------------------------------------------------------- items and the chest
  function makeItem(S, tier, slot, star) {   // star: a prestige chest's ★ (stats ×10 each)
    let up = 0, r = rnd(S); for (const w of TU.itemLvlUp) { if (r < w) break; r -= w; up++; }   // now and then a piece is a level or three above the captain
    const ilvl = S.lvl + Math.min(3, up), sd = D.SLOTS[slot], roll = 0.92 + rnd(S) * 0.16, m = D.itemMul(tier, star || 0) * TU.lvlMul(ilvl) * roll, ms = D.itemSpd(tier, star || 0) * TU.lvlMul(ilvl) * roll;
    const st = sd.base.map((v, i) => (v ? Math.max(1, Math.round(v * (i === 3 ? ms : m))) : 0));
    const af = [], used = {}, at = star ? D.NT - 1 : tier, n = Math.min(D.AFFIX.length, (at >= 8 ? 3 : at >= 4 ? 2 : at >= 2 ? 1 : 0) + (star ? 1 : 0));   // a ★ piece: bonuses of the top rarity, and one more
    for (let i = 0; i < n; i++) { let a; do { a = D.AFFIX[Math.floor(rnd(S) * D.AFFIX.length)]; } while (used[a.id]); used[a.id] = 1;
      af.push({ id: a.id, v: Math.round(a.base * (1 + 0.45 * at) * (0.8 + rnd(S) * 0.4) * 10) / 10 }); }
    const it = { id: S.nextId++, slot, tier, k: rnd(S) < 0.5 ? 0 : 1, lvl: ilvl, st, af }; if (star) it.s = star; return it;   // k: which of the slot's two kinds (see items.js)
  }
  function rollItem(S) {
    const tbl = odds(S); let r = rnd(S) * 100, acc = 0, tier = 0;
    for (let i = 0; i < D.NT; i++) { acc += tbl[i]; if (r < acc) { tier = i; break; } }
    let slot = D.GEAR[Math.floor(rnd(S) * D.GEAR.length)];
    if (S.pity >= TU.pity) {                                // pity: after N non-upgrades the next item is a rarer piece for the weakest slot, once
      let lo = 99, cand = [];
      for (const i of D.GEAR) { const q = S.equip[i] ? S.equip[i].tier : -1; if (q < lo) { lo = q; cand = [i]; } else if (q === lo) cand.push(i); }
      let hi = 0; for (let i = 0; i < D.NT; i++) if (tbl[i] > 0) hi = i;                  // pity never beats the chest's own best tier
      if (lo + 1 <= hi) { slot = cand[Math.floor(rnd(S) * cand.length)]; tier = Math.max(tier, lo + 1); }
      else {                                                 // every slot already has the chest's best rarity: refresh the oldest one at the captain's level instead
        let old = null; for (const i of D.GEAR) { const it = S.equip[i]; if (it && it.tier === hi && it.lvl < S.lvl && (!old || it.lvl < S.equip[old].lvl)) old = i; }
        if (old !== null) { slot = old; tier = hi; } }
      S.pity = 0;                                           // (it used to stay armed when every slot already had the best tier: then every drop came out top rarity)
    }
    return makeItem(S, tier, slot, S.chestStar || 0);   // a prestige chest: every piece has its ★
  }
  function openChest(S, auto, n) {                          // n chests at once (AUTO batch, unlocked by chest level)
    const items = [];
    for (let i = 0; i < n; i++) {
      S.keys--; S.opened++; S.v.cur++;
      const it = rollItem(S), d = cpDelta(S, it); S.pity = d > 0 ? 0 : S.pity + 1; items.push(it);
    }
    for (const it of items) seeTier(S, it.tier);
    S.opening = { items, t: TU.openT, auto: !!auto };       // the chest plays its opening (lid, loot rising) before anything is decided
    ev(S, { k: 'open', items: items.map((it) => ({ id: it.id, tier: it.tier, slot: it.slot, k: it.k, lvl: it.lvl })), auto: !!auto });
    return items;
  }
  function openPumpkin(S) {   // the Pumpkin Chest: one piece a rarity above the chest's best, for the weakest slot; it plays the chest's opening, kept for the player
    const tbl = odds(S); let hi = 0; for (let i = 0; i < D.NT; i++) if (tbl[i] > 0) hi = i;
    let lo = 99, cand = []; for (const i of D.GEAR) { const q = S.equip[i] ? S.equip[i].tier : -1; if (q < lo) { lo = q; cand = [i]; } else if (q === lo) cand.push(i); }
    const it = makeItem(S, Math.min(D.NT - 1, hi + 1), cand[Math.floor(rnd(S) * cand.length)]); S.pch--; seeTier(S, it.tier); S.v.cur++;
    S.opening = { items: [it], t: TU.openT, auto: false, pk: true };
    ev(S, { k: 'open', items: [{ id: it.id, tier: it.tier, slot: it.slot, k: it.k, lvl: it.lvl }], auto: false, pk: true });
  }
  // AUTO rule: a ticked rarity is kept for the player (with the filter: only if it beats the equipped piece); otherwise a better piece is equipped, the rest is sold
  const keepIt = (cfg, it, d) => !!cfg.keep[it.tier] && (!cfg.filter || d > 0);
  function finishOpen(S) {
    const o = S.opening, cfg = S.autoCfg; S.opening = null; let kept = 0;
    for (const it of o.items) {
      const d = cpDelta(S, it);
      if (!o.auto || keepIt(cfg, it, d)) { S.pendQ.push(it); kept++; ev(S, { k: 'opened', res: 'keep', item: it.id, tier: it.tier, slot: it.slot }); if (o.auto) ev(S, { k: 'autostop', why: 'item', tier: it.tier, slot: it.slot, up: d > 0 }); }
      else if (d > 0 && cfg.equipUp !== false) { equipItem(S, it); ev(S, { k: 'opened', res: 'equip', item: it.id, tier: it.tier, slot: it.slot }); }
      else { const r = sellItem(S, it, true); ev(S, { k: 'opened', res: 'sell', item: it.id, tier: it.tier, slot: it.slot, gold: r.gold }); }
    }
    if (kept) { nextPending(S); S.v.auto++; }               // AUTO pauses on kept items; it resumes after the player decides on all of them
    S.autoT = TU.autoPace;
  }
  const evtNew = () => ({ id: D.EVENT.id, st: 0, best: -1, candy: 0, tot: 0, got: 0, tk: [], back: null, wall: -1, vc: 0 });   // the event: where the player is, the record, candy to spend / collected in all
  const arenaNew = () => ({ sn: -1, pts: 100, tk: 3, day: -1, w: 0, l: 0, d: 0, rs: 0, rr: 0 });   // rr: rival-list refreshes used today   // the weekly arena (live/arena.js): season, points, today's tickets, wins / losses / draws
  // the winter preparations (between the events): 5 daily tasks, each one done gives a snowflake; snowflakes open the milestone gifts
  const prepNew = () => ({ day: -1, base: null, got: [], sn: 0, ms: [] });
  // daily / weekly tasks (counters from the start of the day / week) and the achievements (counters for the whole game)
  const tqNew = () => ({ id: -1, base: {}, got: [], pts: 0, ms: [] });
  const tVal = (S, k) => (k === 'kills' ? S.kills : k === 'opened' ? S.opened : k === 'sold' ? S.sold : k === 'wins' ? S.wins || 0 : k === 'ads' ? S.ads || 0 : k === 'vaults' ? S.vaultN || 0
    : k === 'hunts' ? S.huntsDone || 0 : k === 'days' ? S.days || 0 : k === 'invite' ? S.invN || 0 : 0);
  const achVal = (S, k) => (k === 'best' ? S.best : k === 'lvl' ? S.lvl : k === 'rank' ? S.rank : k === 'chest' ? S.chestLv : k === 'hunt' ? S.hunt.best || 0 : k === 'map' ? S.mapN || 0
    : k === 'candy' ? (S.evt ? S.evt.tot : 0) : k === 'arena' ? (S.arena ? Math.max(S.arena.wAll || 0, (S.arena.w || 0) + (S.arena.wn || 0)) : 0) : tVal(S, k));
  const tSet = (w) => (w ? D.TASKS_W : D.TASKS_D), tMs = (w) => (w ? D.TASKS_W_MS : D.TASKS_D_MS);
  // every milestone gift whose points are reached and not taken yet: given now; returns them summed (null if none)
  function msAuto(S, w) { const q = w ? S.qw : S.qd; if (!q || !q.ms) return null; let sum = null;
    tMs(w).forEach((m, i) => { if (q.ms.includes(i) || q.pts < m.n) return; const r = prepRw(S, m.rw); giveRw(S, r); q.ms.push(i); sum = sum || {}; for (const k in r) if (typeof r[k] === 'number') sum[k] = (sum[k] || 0) + r[k]; });
    if (sum) S.v.cur++; return sum; }
  function tSync(S) {   // a new day / week (Monday): the counters start from here, the points and gifts reset
    const d = S.shop.day, wk = Math.floor((d + 3) / 7);
    for (const [key, id, set] of [['qd', d, D.TASKS_D], ['qw', wk, D.TASKS_W]]) { const q = S[key] || (S[key] = tqNew()); if (q.id === id) continue;
      msAuto(S, key === 'qw' ? 1 : 0);   // gifts reached but not taken are given before the reset, never lost (feedback: players thought Claim was enough)
      Object.assign(q, tqNew(), { id }); for (const t of set) q.base[t.k] = tVal(S, t.k) - (t.k === 'days' ? 1 : 0); }   // the day the week starts on counts as a day played
  }
  const tProg = (S, w, i) => { const q = w ? S.qw : S.qd, t = tSet(w)[i]; return q ? Math.max(0, Math.min(t.n, tVal(S, t.k) - (q.base[t.k] || 0))) : 0; };
  const prepVal = (S, k) => (k === 'kills' ? S.kills : k === 'opened' ? S.opened : k === 'sold' ? S.sold : k === 'wins' ? S.wins || 0 : k === 'ads' ? S.ads || 0 : 0);
  function prepSync(S) { if (!S.prep) S.prep = prepNew(); const P = S.prep; if (P.day === S.shop.day && P.base) return P;   // a new day: the counters start from here
    P.day = S.shop.day; P.base = {}; for (const t of D.PREP_TASKS) P.base[t.k] = prepVal(S, t.k); P.got = []; return P; }
  const prepProg = (S, i) => { const P = prepSync(S), t = D.PREP_TASKS[i]; return Math.min(t.n, prepVal(S, t.k) - (P.base[t.k] || 0)); };
  const prepRw = (S, rw) => (rw.gold ? Object.assign({}, rw, { gold: Math.round(D.goldPack(S.best) * rw.gold) }) : rw);
  function giveRw(S, rw) { S.gold += rw.gold || 0; S.keys += rw.keys || 0; S.gems += rw.gems || 0; S.hunt.tries += rw.hunt || 0; S.skips = (S.skips || 0) + (rw.skip || 0); if (S.arena) { S.arena.tk += rw.at || 0; if (rw.at) S.arena.xt = (S.arena.xt || 0) + rw.at; }   // xt: bought / won tickets (the online arena takes them to the server)
    if (rw.frame && !S.prof.frames.includes(rw.frame)) S.prof.frames.push(rw.frame);
    if (rw.skin) { S.prof.skins = (S.prof.skins || []).filter((x) => x.includes(':')); if (!S.prof.skins.includes(rw.skin)) { S.prof.skins.push(rw.skin); recalc(S); } }   // a ship-part skin '<part>:<set>'
    if (rw.candy && S.evt) { S.evt.candy += rw.candy; S.evt.tot += rw.candy; }
    if (rw.pchest) S.pch = (S.pch || 0) + rw.pchest;   // Pumpkin Chests wait on the chest bar; the player opens them (cmd pchOpen)
    if (rw.av) { S.prof.avs = S.prof.avs || []; if (!S.prof.avs.includes(rw.av)) S.prof.avs.push(rw.av); }   // an event avatar
    for (const k in S.hunt.x) S.hunt.x[k].tries += rw['tk_' + k] || 0; }
  function nextPending(S) { S.pending = S.pendQ.length ? S.pendQ.shift() : null; S.v.inv++; }
  function sellItem(S, it, quiet) {
    const g = sellValue(S, it), x = sellXp(S, it); S.gold += g; S.sold++; S.v.cur++;
    if (!quiet) ev(S, { k: 'sell', gold: g, xp: x, tier: it.tier });
    addXp(S, x); return { gold: g, xp: x };
  }
  function seeTier(S, t) { if (S.prof && t > (S.prof.tmax || 0)) S.prof.tmax = t; }   // the best rarity ever opened: every look up to it can be put on the ship
  function equipItem(S, it) {
    seeTier(S, it.tier);
    const old = S.equip[it.slot]; S.equip[it.slot] = it; recalc(S); S.v.cur++;
    ev(S, { k: 'equip', slot: it.slot, tier: it.tier });
    return old ? sellItem(S, old, true) : { gold: 0, xp: 0 };                        // the replaced piece is sold (gold + XP)
  }

  // ---------------------------------------------------------------- level (XP only from selling), rank cap
  const capOf = (S) => (S.reborn && S.rank === D.RANKS.length - 1 ? Infinity : D.RANKS[S.rank].cap);   // reborn Legend: prestige levels without end
  function addXp(S, xp) {
    const cap = capOf(S); S.xp += xp; let up = 0;
    while (S.lvl < cap && S.xp >= TU.xpNeed(S.lvl)) { S.xp -= TU.xpNeed(S.lvl); S.lvl++; up++; }
    if (S.lvl >= cap && S.xp >= TU.xpNeed(S.lvl)) { S.xp = TU.xpNeed(S.lvl); if (!S.capped) { S.capped = 1; ev(S, { k: 'cap' }); } }
    if (up) { recalc(S); ev(S, { k: 'levelup', lvl: S.lvl }); spUnlock(S); }
  }
  function spUnlock(S) { for (const id in D.SPECIAL) { const c = D.SPECIAL[id], o = S.sp[id]; if (!o.lv && S.lvl >= c.lvl) { o.lv = 1; o.st = 0; o.fed = 0; recalc(S); S.v.cur++; ev(S, { k: 'spUnlock', sp: id }); } } }   // (sp, not id: every event's id is its sequence number)
  function rankReq(S) {
    const nx = D.RANKS[S.rank + 1]; if (!nx) return null;
    const cap = D.RANKS[S.rank].cap;   // the level task needs the cap level with its XP bar full (level 5 alone is not enough: its 150 XP too)
    const rows = [['lvl', S.lvl, cap, S.lvl >= cap && S.xp >= TU.xpNeed(S.lvl)], ['stage', S.best, nx.req.stage], ['chest', S.chestLv, nx.req.chest]];
    rows.forEach((r) => { if (r[3] === undefined) r[3] = r[1] >= r[2]; });
    return { rows, gems: [S.gems, 0], ok: rows.every((r) => r[3]), claim: rows.filter((r) => r[3] && !S.rclaim[(S.rank + 1) + ':' + r[0]]).map((r) => r[0]) };
  }

  // ---------------------------------------------------------------- quests
  // tasks: a cycle (D.QCYCLE); S.q = { c: round, p: place in the round, k: kind, need, base: the counter when it started }
  function questVal(S, k) {
    switch (k) { case 'open': return S.opened; case 'sell': return S.sold; case 'kills': return S.kills; case 'hunt': return S.hunt.best || 0; case 'lvl': return S.lvl; case 'stage': return S.best; }
    return 0;
  }
  function questNew(S) {                                    // the task at S.q.p: counters start from now, "next battle / level" from where the player is
    const q = S.q;
    for (let guard = 0; guard < 20; guard++) {
      const k = D.QCYCLE[q.p];
      const skip = (k === 'hunt' && !D.huntOpen(S, 'gold')) || (k === 'lvl' && S.lvl >= D.RANKS[S.rank].cap);   // no hunts yet / level capped by the rank: skip that one
      if (!skip) { q.k = k; q.need = k === 'stage' ? S.best + 1 : k === 'lvl' ? S.lvl + 1 : k === 'hunt' ? D.qHuntStep(q.hm || 0) : D.qNeed(k, q.c); q.base = k === 'stage' || k === 'lvl' || k === 'hunt' ? 0 : questVal(S, k); return; }   // hunt: a stage milestone, already done if it was reached before
      q.p++; if (q.p >= D.QCYCLE.length) { q.p = 0; q.c++; }
    }
  }
  const questState = (S) => { const q = S.q, cur = q.base ? questVal(S, q.k) - q.base : questVal(S, q.k), done = cur >= q.need, one = q.k === 'stage' || q.k === 'lvl' || q.k === 'hunt';
    return { q: [q.k, q.need, D.qReward(q.k, q.c)], cur: one ? (done ? 1 : 0) : Math.min(cur, q.need), need: one ? 1 : q.need, done, n: S.quest + 1 }; };   // a battle / a level is one step: 0/1 → 1/1

  // ---------------------------------------------------------------- chest upgrade timer, offline income
  function slotDone(S) { const u = S.slotUpg; S.slotLv[u.i] = u.to; S.slotUpg = null; S.slotNew = (S.slotNew || []).filter((x) => x !== u.i).concat(u.i); recalc(S); S.v.cur++; ev(S, { k: 'slotUp', slot: u.i, lv: u.to }); }   // slotNew: a red "!" on the slot until it is opened
  function finishChest(S) { const to = S.chestUp.to; S.chestLv = to; S.chestUp = null; S.v.chest++; S.v.cur++; ev(S, { k: 'chestdone', lv: to }); }
  function tickTimers(S, secs) {
    if (S.chestUp) S.chestUp.left = Math.max(0, S.chestUp.left - secs);   // at 0 it waits as "ready": the player collects it (Finish is then free)
    if (S.slotUpg) { S.slotUpg.left -= secs; if (S.slotUpg.left <= 0) slotDone(S); }   // a slot level finishes by itself (also offline)
    if (S.boostT > 0) S.boostT = Math.max(0, S.boostT - secs);
    const add = Math.min(vaultCap(S), S.vault + secs) - S.vault; S.vault += add;
    if (add > 0 && S.evt && (D.isEv(S.stage) || S.best >= D.EXTRA_UNLOCK)) S.evt.vc = (S.evt.vc || 0) + add * D.vaultCandy(S.stage);   // offline candy piles up as it is earned, at the rate of where the ship is then (moving in / out of the event never re-prices it)
  }
  const vaultReward = (S) => { const r = D.vaultRate(D.isEv(S.stage) ? S.best : Math.max(S.best, S.stage)); return { secs: S.vault, gold: Math.floor(S.vault * r.gold * (1 + S.st.gold / 100)), keys: Math.floor(S.vault * r.keys), candy: Math.floor((S.evt && S.evt.vc) || 0), rate: r }; };   // candy only while the ship is in the event

  // ---------------------------------------------------------------- battle
  function spawnEnemy(S, type, i) {
    const def = D.ENEMY[type], hp = TU.enemyHp(S.stage, S.round) * def.hp, lane = def.boss ? 1 : Math.floor(rnd(S) * 3);
    S.enemies.push({ id: S.eid++, type, x: VIEW.W + 70 + i * 80, y: LANES[lane] + (def.boss ? 22 : 0) - (def.fly ? D.FLY_H : 0), hp, hpMax: hp, atk: TU.enemyAtk(S.stage, S.round) * def.atk,
      cd: def.aspd * (0.3 + rnd(S) * 0.5), hit: -9, born: S.t, dead: -1 });
  }
  function fadeTo(S, stage, kind) { S.phase = 'fade'; S.ph0 = S.t; S.fadeTo = stage; S.fadeDone = 0; S.fadeKind = kind || ''; ev(S, { k: 'fade', stage, retry: kind === 'sink', kind: S.fadeKind, hunt: kind === 'hunt' ? S.hunt.on.n : 0, hh: kind === 'hunt' ? S.hunt.on.h : '' }); }
  function enterStage(S, stage) {
    if (S.wall >= 0 && stage >= S.wall) S.wall = -1;                                 // back at (or past) the wall: the retreat is over
    const up = stage > S.stage; S.stage = stage; if (D.isEv(stage)) S.evt.best = Math.max(S.evt.best, stage - D.EVB); else S.best = Math.max(S.best, S.stage);
    S.round = 1; S.hp = S.st.hp; S.v.stage++; S.sailX = 0;   // (the event keeps its own record) the screen is black here: the sea and backdrop start over, the scroll never grows huge
    S.enemies.length = 0; S.shots.length = 0; S.eshots.length = 0;
    if (up && (D.isEv(S.stage) ? (S.stage - D.EVB) % (D.WORLD * D.EVN) === 0 && S.stage > D.EVB : S.stage % (D.WORLD * D.NLOC) === 0)) ev(S, { k: 'diff', d: D.diff(S.stage) });
  }
  function startRound(S) {
    S.enemies.length = 0; S.shots.length = 0; S.eshots.length = 0; S.phase = 'fight'; S.ph0 = S.t;
    const boss = S.round === D.rounds(S.stage), roster = D.roster(S.stage), n = boss ? 2 : Math.min(5, 2 + Math.floor((S.round + 1) / 2)), list = [];
    if (boss) list.push(D.bossOf(S.stage));
    for (let i = 0; i < n; i++) list.push(roster[Math.floor(rnd(S) * roster.length)]);
    list.forEach((type, i) => spawnEnemy(S, type, i));
    ev(S, { k: 'round', r: S.round, boss });
  }
  function killEnemy(S, e) {                                // monsters give gold and a small chance of a key (no XP: XP comes from selling loot)
    const def = D.ENEMY[e.type]; e.dead = S.t; S.kills++;
    if (S.phase === 'hunt') { ev(S, { k: 'kill', x: e.x, y: e.y, id: e.id, type: e.type, gold: 0, key: 0, gem: 0, boss: !!def.boss }); return; }   // the hunt pays its own reward (a wave monster dies like a monster, the boss like a boss)   // the hunt pays its own reward
    const gold = Math.max(def.boss ? 10 : 2, Math.round(TU.killGold(S.stage) * def.gold * (1 + S.st.gold / 100))); S.gold += gold;   // early battles: a kill is never worth 0
    let key = 0, gem = 0;
    if (def.boss) { key = TU.bossKeys; gem = TU.bossGems; } else { if (rnd(S) < TU.keyChance * (S.boostT > 0 ? 2 : 1)) key = 1; if (rnd(S) < TU.gemChance) gem = 1; }
    if (key) S.keyAcc += key * (TU.keyMul - 1 + D.mapBonus(S.mapN).keys / 100);   // the +15%: whole keys pile up in the trickle
    S.keys += key; S.gems += gem; S.v.cur++;
    let candy = 0; if (D.isEv(S.stage)) { candy = Math.round(D.candy(S.stage, def.boss ? 'boss' : 'kill', rnd(S)) * (1 + D.mapBonus(S.mapN).evc / 100)); S.evt.candy += candy; S.evt.tot += candy; }   // only event monsters drop candy (the campaign gets candy only through the offline income)
    ev(S, { k: 'kill', x: e.x, y: e.y, id: e.id, type: e.type, gold, key, gem, candy, boss: !!def.boss });
  }
  function hitEnemy(S, e, dmg, crit, counter) {
    if (D.isEv(S.stage) && !counter) dmg *= 1 + D.EV_DMG;   // the event bonus
    dmg = Math.max(1, Math.round(dmg)); e.hit = S.t; if (e.inf) { if (S.hunt.on) S.hunt.on.dmg += dmg; } else e.hp -= dmg;   // the Graveyard ghost only counts the damage
    ev(S, { k: 'hit', x: e.x, y: e.y, dmg, crit: !!crit, counter: !!counter, id: e.id, h: D.ENEMY[e.type].h });
    if (S.st.vamp > 0) S.hp = Math.min(S.st.hp, S.hp + dmg * S.st.vamp / 100);
    if (e.hp <= 0 && e.dead < 0) killEnemy(S, e);
  }
  function hurtShip(S, dmg, src) {
    const st = S.st;
    if (st.dodge > 0 && rnd(S) < st.dodge / 100) { ev(S, { k: 'dodge' }); return; }
    const red = Math.min(TU.redCap, st.def / (st.def + TU.defK * dmg));   // DEF equal to defK × the hit blocks half of it; never more than redCap
    const d = Math.max(1, Math.round(dmg * (1 - red))); S.hp -= d; S.ship.hurt = S.t; ev(S, { k: 'hurt', dmg: d });
    if (st.counter > 0 && src && src.dead < 0 && rnd(S) < st.counter / 100) hitEnemy(S, src, st.atk * 0.6, false, true);
    if (S.hp <= 0 && S.phase === 'hunt') { S.hp = 0; S.ship.sink = S.t; ev(S, { k: 'sunk' }); huntEnd(S, false); return; }   // lost a hunt: the ship sinks, then the black screen
    if (S.hp <= 0 && S.phase === 'fight') { S.hp = 0; S.phase = 'sunk'; S.ph0 = S.t; S.ship.sink = S.t; ev(S, { k: 'sunk' }); }
  }
  function fire(S, tgt) {
    const st = S.st, crit = rnd(S) < st.crit / 100, dmg = st.atk * (0.9 + rnd(S) * 0.2) * (crit ? st.critdmg / 100 : 1), n = S.ship.shot++;
    const m = muzzle(n, S.t), def = D.ENEMY[tgt.type], x1 = tgt.x, y1 = tgt.y - def.h * 0.45, dist = Math.hypot(x1 - m[0], y1 - m[1]);
    S.shots.push({ x0: m[0], y0: m[1], x1, y1, t0: S.t, dur: 0.28 + dist / 1500, tid: tgt.id, dmg, crit, n });
    S.ship.fire = S.t; S.ship.ft[n % 3] = S.t; ev(S, { k: 'fire', n, x: m[0], y: m[1] });
  }
  function battle(S) {
    const st = S.st, t = S.t;
    let front = null; for (const e of S.enemies) if (e.dead < 0 && e.x < VIEW.W - 30 && (!front || e.x < front.x)) front = e;
    S.ship.cd = Math.max(0, S.ship.cd - DT); if (front && S.ship.cd <= 0) { S.ship.cd = st.interval; fire(S, front); }   // reloading never stores up: one volley when a wave arrives, not two
    let pm = null, pr = null;                               // melee and ranged queues: each monster holds behind the one in front
    const ord = S.enemies.filter((e) => e.dead < 0).sort((a, b) => a.x - b.x);
    for (const e of ord) {
      const def = D.ENEMY[e.type], want = SHIP.x + def.range, prev = def.ranged ? pr : pm, stop = Math.max(want, prev ? prev.x + (prev.w + def.w) * 0.43 : 0);
      if (e.x > stop) e.x = Math.max(stop, e.x - def.spd * DT);
      if (def.ranged) pr = { x: e.x, w: def.w }; else pm = { x: e.x, w: def.w };
      if (e.x <= want + 36) { e.cd -= DT;
        if (e.cd <= 0) { e.cd += def.aspd; e.atk_t = t;
          if (def.ranged) ev(S, { k: 'eatk' });
          if (def.ranged) S.eshots.push({ x0: e.x - 30, y0: e.y - def.h * 0.6, x1: SHIP.x + 120, y1: SHIP.y - 40, t0: t, dur: 0.7, dmg: e.atk, src: e.id });
          else { e.hit2 = t; hurtShip(S, e.atk, e); } } }
    }
    for (let i = S.shots.length - 1; i >= 0; i--) { const sh = S.shots[i]; if (t < sh.t0 + sh.dur) continue; S.shots.splice(i, 1);
      const e = S.enemies.find((q) => q.id === sh.tid); if (e && e.dead < 0) hitEnemy(S, e, sh.dmg, sh.crit); else ev(S, { k: 'splash', x: sh.x1, y: sh.y1 + 40 }); }
    for (let i = S.eshots.length - 1; i >= 0; i--) { const sh = S.eshots[i]; if (t < sh.t0 + sh.dur) continue; S.eshots.splice(i, 1);
      hurtShip(S, sh.dmg, S.enemies.find((q) => q.id === sh.src)); }
    for (let i = S.enemies.length - 1; i >= 0; i--) if (S.enemies[i].dead >= 0 && t - S.enemies[i].dead > 1.6) S.enemies.splice(i, 1);   // dead ones stay while they sink (scene MON_SINK)
  }
  function stageClear(S) {
    S.wins = (S.wins || 0) + 1; S.keys += TU.clearKeys; S.keyAcc += TU.clearKeys * (TU.keyMul - 1 + D.mapBonus(S.mapN).keys / 100); S.gems += TU.clearGems; S.v.cur++; S.phase = 'victory'; S.ph0 = S.t;
    let candy = 0; if (D.isEv(S.stage)) { candy = Math.round(D.candy(S.stage, 'clear') * (1 + D.mapBonus(S.mapN).evc / 100)); S.evt.candy += candy; S.evt.tot += candy; }
    ev(S, { k: 'clear', stage: S.stage, keys: TU.clearKeys, gems: TU.clearGems, candy });
  }

  // ---------------------------------------------------------------- AUTO: one chest per autoPace seconds; worse loot is sold, a better / rare one stops AUTO and waits for the player
  function autoStep(S) {
    if (S.opening) { S.opening.t -= DT; if (S.opening.t <= 0) finishOpen(S); return; }
    if (!S.auto || S.pending || S.hunt.on) return;
    S.autoT -= DT; if (S.autoT > 0) return;
    if (S.keys < 1) { S.auto = false; S.v.auto++; ev(S, { k: 'autostop', why: 'nokeys' }); return; }
    openChest(S, true, Math.min(S.keys, batchOf(S)));                                                            // decided in finishOpen, then autoPace (1 s) before the next one
  }

  // ---------------------------------------------------------------- one fixed step
  // battleOnly: an extra step of the ×2 boost — only the campaign battle moves (no timers, key trickle, chests, AUTO, hunts, arena)
  const BATTLE_PH = { fight: 1, gap: 1, victory: 1, sunk: 1, fade: 1 };
  function step(S, battleOnly) {
    if (battleOnly && (!BATTLE_PH[S.phase] || S.hunt.on || S.arenaOn || (S.phase === 'fade' && S.fadeKind && S.fadeKind !== 'sink'))) return S;
    S.t += DT; if (!battleOnly) { S.steps++; S.playT += DT; }   // (steps count real steps only: helpers and scripts run on them)
    const t = S.t, ph = S.phase;
    if (!battleOnly) {
    S.keyAcc += DT * TU.keyTrickle * (S.boostT > 0 ? 2 : 1) * (S.playT < TU.newbieT ? TU.newbieKeyK : 1); if (S.keyAcc >= 1) { const k = Math.floor(S.keyAcc); S.keyAcc -= k; S.keys += k; S.v.cur++; }
    tickTimers(S, DT);
    autoStep(S);
    if (S.steps % 60 === 0) {                               // demo / economy-script helpers (never set by the page)
      if (S.autoUp && !S.chestUp) cmd(S, { k: 'chestUp' });
      if (S.autoUp && S.chestUp && S.chestUp.left <= 0) cmd(S, { k: 'chestFinish' });
      if (S.autoRank) cmd(S, { k: 'rankUp' });
      if (S.autoQuest && questState(S).done) cmd(S, { k: 'questClaim' });
      if (S.autoVault && S.vault > 600) cmd(S, { k: 'vaultClaim', mult: 1 });
      if (S.autoPlay && !S.auto && S.keys > 0 && !S.hunt.on) { if (S.pending) cmd(S, { k: cpDelta(S, S.pending) > 0 ? 'equip' : 'sell' }); else { S.auto = true; S.autoT = 0; } }
    }
    }
    if (ph === 'fight' || ph === 'gap' || ph === 'victory') S.hp = Math.min(S.st.hp, S.hp + S.st.hp * TU.regen * (ph === 'fight' ? 1 : 5) * DT);
    if (ph === 'fight') {
      battle(S);
      if (S.phase === 'fight' && !S.enemies.some((e) => e.dead < 0)) { if (S.round >= D.rounds(S.stage)) stageClear(S); else { S.phase = 'gap'; S.ph0 = t; } }
    } else if (ph === 'gap') { battle(S); const q = (t - S.ph0) / TU.sailT, dx = TU.sailV * Math.sin(Math.PI * Math.min(1, q)) * DT; S.sailX += dx;
      for (const e of S.enemies) { const d = Math.max(0, Math.min(1, (e.y - 422) / (VIEW.H - 422))); e.x -= dx * (0.35 + 0.65 * d); }   // what is left behind (a sinking monster) drifts away with the sea at its depth
      if (q >= 1) { S.round++; startRound(S); } }   // the ship sails on to the next round (eased in and out)
    else if (ph === 'victory') { battle(S); if (t - S.ph0 > 1.8) { S.fails = 0;
      if (S.wall >= 0 && S.stage + 1 >= S.wall) { S.farmWins = (S.farmWins || 0) + 1;   // on retreat: farm, and go back by itself after a few wins or once the ship is clearly stronger (an idle player never gets stuck)
        if (S.farmWins >= TU.autoRematch || S.st.cp >= (S.wallCp || 0) * 1.1) cmd(S, { k: 'rematch' }); else fadeTo(S, S.stage); }
      else fadeTo(S, S.stage + 1); } }   // after a retreat the ship farms the battle before the wall (Rematch takes it back)
    else if (ph === 'hunt') { battle(S); const H = S.hunt.on, kind = D.huntDef(H.h).kind;
      if (S.phase === 'hunt') {
        if (kind === 'horde') { if (!S.enemies.some((e) => e.dead < 0)) { if (H.wave >= D.huntDef(H.h).waves.length) huntEnd(S, true); else { H.wave++; hordeWave(S); } } }   // no clock: wave after wave, the boss last
        else { H.left -= DT; if (kind === 'tiers') { if (H.left <= 0) huntEnd(S, D.tiersOf(H.dmg) > 0); } else if (!S.enemies.some((e) => e.dead < 0)) huntEnd(S, true); else if (H.left <= 0) huntEnd(S, false); } } }
    else if (ph === 'arena') arenaStep(S);
    else if (ph === 'arenaEnd') { arenaLand(S); if (t - S.ph0 > 2.6) fadeTo(S, S.arenaOn.back, 'arenaBack'); }
    else if (ph === 'huntEnd') { if (t - S.ph0 > (S.hp <= 0 ? 2.8 : 1.7)) fadeTo(S, S.stage, 'back'); }   // a sinking ship gets the time to go under
    else if (ph === 'sunk') { if (t - S.ph0 > 2.8) { S.fails = (S.fails || 0) + 1;
      if (S.fails >= TU.retreatAfter && S.stage > (D.isEv(S.stage) ? D.EVB : 0)) {   // never back out of the event's first battle (it used to fall to battle 99999)
        S.wall = S.stage; S.fails = 0; S.farmWins = 0; S.wallCp = S.st.cp; ev(S, { k: 'retreat', wall: S.wall }); fadeTo(S, S.stage - 1, 'sink'); }   // auto-retreat: back one battle to grow stronger
      else fadeTo(S, S.stage, 'sink'); } }
    else if (ph === 'fade') {                               // the battle screen goes black, shows the next battle's name, then lights up and the round starts
      if (!S.fadeDone && t - S.ph0 >= TU.fadeIn) { S.fadeDone = 1; if (S.fadeKind === 'hunt') huntSetup(S); else if (S.fadeKind === 'arena') arenaSetup(S); else { if (S.fadeKind === 'arenaBack') { const A2 = S.arenaOn; if (A2 && A2.auto && S.keys >= 1) { S.auto = true; S.autoT = TU.autoPace; S.v.auto++; } S.arenaOn = null; } if (S.fadeKind === 'back') { if (S.hunt.on.auto && S.keys >= 1) { S.auto = true; S.autoT = TU.autoPace; S.v.auto++; } S.hunt.on = null; } enterStage(S, S.fadeTo); } }
      if (t - S.ph0 >= TU.fadeT) { if (S.fadeKind === 'hunt') { S.phase = 'hunt'; S.ph0 = t; } else if (S.fadeKind === 'arena') { S.phase = 'arena'; S.ph0 = t; S.arenaOn.next = t + 0.6; } else startRound(S); S.fadeKind = ''; }
    }
    return S;
  }

  // ---------------------------------------------------------------- commands from the UI
  function cmd(S, c) {
    switch (c.k) {
      // no chests during a hunt or an arena duel
      case 'pchOpen': if (S.hunt.on || S.arenaOn || S.pending || S.opening || !(S.pch > 0)) return { ok: false }; if (S.auto) S.auto = false; openPumpkin(S); return { ok: true };
      case 'open': { if (S.hunt.on) return { ok: false, why: 'hunt' }; if (S.arenaOn) return { ok: false, why: 'arena' }; if (S.pending || S.opening) return { ok: false, why: 'pending' }; if (S.keys < 1) return { ok: false, why: 'nokeys' };
        const it = openChest(S, false, Math.min(S.keys, batchOf(S)))[0]; return { ok: true, item: it }; }   // a tap opens as many chests at once as AUTO does (unlocked by chest level, chosen in AUTO settings); each item is shown in turn
      case 'equip': { const it = S.pending; if (!it) return { ok: false }; nextPending(S); S.autoT = TU.autoPace; return Object.assign({ ok: true }, equipItem(S, it)); }
      case 'swap': { const it = S.pending; if (!it) return { ok: false }; const old = S.equip[it.slot]; if (!old) return cmd(S, { k: 'equip' });   // put the new piece on, keep the old one in hand (not sold)
        S.equip[it.slot] = it; recalc(S); S.pending = old; S.v.cur++; S.v.inv++; ev(S, { k: 'equip', slot: it.slot, tier: it.tier }); return { ok: true, swapped: true }; }
      case 'sell': { const it = S.pending; if (!it) return { ok: false }; nextPending(S); S.autoT = TU.autoPace; return Object.assign({ ok: true }, sellItem(S, it)); }
      // in an arena duel AUTO is not switched on now: it comes back on after the duel
      case 'auto': if (c.on && S.hunt.on) return { ok: false, why: 'hunt' }; if (c.on && S.arenaOn) { S.arenaOn.auto = true; return { ok: true }; } if (c.on && S.chestLv < D.AUTO_CHEST) return { ok: false, why: 'locked' }; S.auto = !!c.on && (S.keys >= 1 || !c.on) && !(c.on && S.pending); S.autoT = TU.autoPace; S.v.auto++; return { ok: S.auto === !!c.on };
      case 'autoCfg': Object.assign(S.autoCfg, c.cfg || {}); S.autoCfg.batch = Math.max(1, Math.min(S.autoCfg.batch, D.batchMaxS(S))); S.v.auto++; return { ok: true };
      case 'chestUp': { if (S.chestUp) return { ok: false, why: 'busy' }; if ((S.chestStar || 0) < D.STAR_MAX && S.chestLv >= D.CHEST_PRES_LV) return { ok: false, why: 'pres' }; const cost = D.chestCostS(S); if (S.gold < cost) return { ok: false, why: 'gold' };
        if ((S.chestPaid || 0) + 1 < D.chestStepsS(S)) { S.gold -= cost; S.chestPaid = (S.chestPaid || 0) + 1; S.v.chest++; S.v.cur++; ev(S, { k: 'chestpay', n: S.chestPaid }); return { ok: true, part: S.chestPaid }; }   // a part paid, more to go
        S.chestPaid = 0;
        const tm = D.chestTimeS(S) * (1 - D.mapBonus(S.mapN).chestT / 100); S.gold -= cost; S.chestUp = { left: tm, total: tm, to: S.chestLv + 1, ads: 0 }; S.v.chest++; S.v.cur++; ev(S, { k: 'chestup', lv: S.chestLv + 1 }); return { ok: true }; }
      case 'chestPres': { if ((S.chestStar || 0) >= D.STAR_MAX || S.chestLv < D.CHEST_PRES_LV || S.chestUp) return { ok: false };   // chest prestige: back to level 1, its drops get a ★ more
        S.chestStar = (S.chestStar || 0) + 1; S.chestLv = 1; S.chestPaid = 0; S.chestUp = null; S.v.chest++; S.v.cur++; ev(S, { k: 'chestPres', star: S.chestStar }); return { ok: true }; }
      case 'reborn': { if (S.reborn || S.rank !== D.RANKS.length - 1 || S.lvl < D.RANKS[S.rank].cap || S.xp < TU.xpNeed(S.lvl)) return { ok: false };   // the Legend at its last level: prestige levels from here on
        S.reborn = 1; S.capped = 0; S.xp = 0; S.v.cur++; ev(S, { k: 'reborn' }); return { ok: true }; }
      case 'chestSkip': { const u = S.chestUp; if (!u || u.left <= 0 || !(S.skips > 0)) return { ok: false }; S.skips--; u.left = Math.max(0, u.left - D.SKIP_SECS); S.v.chest++; S.v.cur++; ev(S, { k: 'chestskip' }); return { ok: true }; }   // a time-skip ticket: 1 hour off
      case 'chestFinish': { const u = S.chestUp; if (!u) return { ok: false }; const g = u.left <= 0 ? 0 : TU.finishGems(u.left); if (S.gems < g) return { ok: false, why: 'gems' }; S.gems -= g; finishChest(S); return { ok: true }; }
      case 'rankClaim': { const r = rankReq(S); if (!r || !r.claim.includes(c.kind)) return { ok: false }; const rw = D.rankReward(S.rank + 1, c.kind, S); S.rclaim[(S.rank + 1) + ':' + c.kind] = 1;
        giveRw(S, rw); S.v.cur++; ev(S, { k: 'rankClaim', r: rw }); return { ok: true, r: rw }; }
      case 'rankUp': { const r = rankReq(S); if (!r || !r.ok) return { ok: false };
        if (r.claim.length) { const sum = {}; for (const k of r.claim) { const rw = D.rankReward(S.rank + 1, k, S); S.rclaim[(S.rank + 1) + ':' + k] = 1; for (const x in rw) sum[x] = (sum[x] || 0) + rw[x]; }   // task rewards not taken yet come with the promotion
          giveRw(S, sum); ev(S, { k: 'rankClaim', r: sum }); }
        S.rank++; S.capped = 0; recalc(S); S.v.cur++; ev(S, { k: 'rank', rank: S.rank }); addXp(S, 0); return { ok: true }; }
      case 'questClaim': { const q = questState(S); if (!q.done) return { ok: false }; const r = q.q[2]; S.keys += r.keys || 0; S.gems += r.gems || 0; S.gold += r.gold || 0; S.quest++; if (S.q.k === 'hunt') S.q.hm = (S.q.hm || 0) + 1; S.q.p++; if (S.q.p >= D.QCYCLE.length) { S.q.p = 0; S.q.c++; } questNew(S); S.v.cur++; ev(S, { k: 'quest', r }); return { ok: true, r }; }
      case 'vaultClaim': { const r = vaultReward(S); let m = 1; if (c.mult === 2) { if (!c.now || c.now - (S.vAdAt || 0) < D.VAULT_AD_CD * 1000) return { ok: false, why: 'cd' }; S.vAdAt = c.now; m = 2; S.ads = (S.ads || 0) + 1; } S.gold += r.gold * m; S.keys += r.keys * m; if (r.candy && D.eventOn(c.now || 0) && (D.isEv(S.stage) || S.best >= D.EXTRA_UNLOCK)) { S.evt.candy += r.candy; S.evt.tot += r.candy; } else r.candy = 0; S.vault = 0; S.evt.vc = 0; S.vaultN = (S.vaultN || 0) + 1; S.v.cur++; ev(S, { k: 'vault', gold: r.gold * m, keys: r.keys * m, candy: r.candy }); return { ok: true, r }; }   // the ad doubles gold and keys, never the candy
      case 'elapse': { const s = Math.max(0, Math.min(c.secs || 0, 30 * 24 * 3600)); tickTimers(S, s); return { ok: true }; }
      case 'addKeys': S.keys += c.n; S.v.cur++; return { ok: true };
      case 'addGems': S.gems += c.n; S.v.cur++; return { ok: true };
      case 'boost': S.boostT = Math.max(S.boostT, c.sec); return { ok: true };
      case 'tut': S.tut = c.n; return { ok: true };
      // arena (the numbers come from live/arena.js in the UI; the sim keeps the state and pays)
      // the patch gift: for captains who played before this version (set by index.html), once
      case 'inviteClaim': { const b = S.shop.bought; if (b.invite) return { ok: false, why: 'done' }; b.invite = 1; S.invN = (S.invN || 0) + 1; S.v.cur++; return { ok: true, r: {} }; }   // shared today: the daily task "Invite a friend" pays (20 gems + activity)   // shared the invite link today
      case 'invited': { if (S.invited) return { ok: false }; S.invited = 1; const r = Object.assign({}, D.INVITED_RW); giveRw(S, r); S.v.cur++; ev(S, { k: 'inviteGot', r, joined: true }); return { ok: true, r }; }   // came from a friend's link
      case 'patchGift': { const g = S.pgift; if (!g || g.got) return { ok: false }; g.got = true; const r = Object.assign({}, D.PATCH_GIFT); giveRw(S, r); ev(S, { k: 'patchGift', r }); S.v.cur++; return { ok: true, r }; }
      case 'arenaDay': { const a = S.arena; if (c.day < a.day) { a.day = c.day; return { ok: true }; }   // the game's clock was ahead (an old build): back to the real day, no refill
        if (c.day > a.day) { a.day = c.day; a.xt = a.xt || 0; a.tk = 3 + a.xt; a.rr = 0; S.v.cur++; } return { ok: true }; }   // bought tickets (xt) are kept: 3 free a day on top
      case 'arenaXt': { const a = S.arena, n = Math.min(a.xt || 0, c.n | 0); a.xt = (a.xt || 0) - n; a.tk = Math.max(0, a.tk - n); S.v.cur++; return { ok: true, n }; }   // bought tickets moved to the server
      case 'arenaNetRw': { giveRw(S, c.rw || {}); ev(S, { k: 'arenaSeason', place: c.place, r: c.rw, net: true }); S.v.cur++; return { ok: true }; }   // a finished online week's reward   // unused tickets burn at midnight
      case 'arenaSeason': { const a = S.arena; if (c.sn === a.sn) return { ok: false };
        // the clock was ahead (an old build): still this season, points kept
        if (a.sn >= 0 && c.sn < a.sn) { a.sn = c.sn; S.v.cur++; return { ok: true }; } const played = a.sn >= 0 && a.w + a.l + a.d > 0;
        if (played && c.rw) { giveRw(S, c.rw); ev(S, { k: 'arenaSeason', place: c.place, r: c.rw }); }
        Object.assign(a, { sn: c.sn, pts: 100, w: 0, l: 0, d: 0, rs: 0, wn: 0 }); S.v.cur++; return { ok: true }; }
      case 'arenaFight': { const a = S.arena; if (a.tk < 1) return { ok: false, why: 'tk' }; a.tk--; a.pts = Math.max(0, a.pts + (c.delta | 0)); a.rs++;
        if (c.res === 'win') { a.w++; a.wAll = (a.wAll || 0) + 1; S.keys += c.win.keys; S.gold += c.win.gold; } else if (c.res === 'lose') a.l++; else a.d++;
        S.v.cur++; ev(S, { k: 'arenaFight', res: c.res, delta: c.delta }); return { ok: true }; }
      case 'arenaGo': { const a = S.arena; if (S.best < D.ARENA_STAGE) return { ok: false, why: 'lock' }; if (a.tk < 1 && !c.net) return { ok: false, why: 'tk' };   // net: the server took the ticket and counted the points
        if (S.hunt.on || S.arenaOn || S.phase === 'fade' || S.phase === 'sunk' || S.phase === 'victory' || S.phase === 'hunt') {   // busy: an offline duel waits; an online one already happened on the server, so it is paid at once
          if (!c.net) return { ok: false, why: 'busy' }; arenaPay(S, { delta: c.delta | 0, res: c.fight.res, win: c.fight.res === 'win' ? c.win : null, net: 1 }); S.v.cur++; return { ok: true, paid: true }; }
        if (!c.net) { a.tk--; a.xt = Math.min(a.xt || 0, a.tk); } a.pend = { delta: c.delta | 0, res: c.fight.res, win: c.fight.res === 'win' ? c.win : null, net: c.net ? 1 : 0 };   // saved: a reload mid-duel still counts the fight
        S.arenaOn = { f: c.fight, opp: c.opp, delta: c.delta, win: c.win, k: 0, next: 0, auto: S.auto, back: S.stage, net: c.net ? 1 : 0 }; S.auto = false; S.v.auto++; S.v.cur++;
        ev(S, { k: 'arenaStart' }); fadeTo(S, S.stage, 'arena'); return { ok: true }; }   // the duel plays on the battle field: black screen first, like a hunt
      case 'arenaRefresh': if ((S.arena.rr || 0) >= 3) return { ok: false }; S.arena.rr = (S.arena.rr || 0) + 1; S.arena.rs++; S.v.cur++; return { ok: true };
      case 'mapBuy': { const o = D.MAPN[S.mapN || 0]; if (!o || !D.mapOpen(S)) return { ok: false };   // the next node on the treasure map
        if (S.lvl < o.lvl || S.rank < o.rank || (o.pres && !S.reborn)) return { ok: false, why: 'lock' }; if (S.gold < o.cost) return { ok: false, why: 'gold' };
        S.gold -= o.cost; S.mapN = (S.mapN || 0) + 1; recalc(S); S.v.cur++; ev(S, { k: 'mapBuy', i: S.mapN - 1 }); return { ok: true }; }
      case 'hint': S.hints = S.hints || {}; S.hints[c.id] = 1; return { ok: true };   // one-time hints already shown
      case 'lang': S.lang = c.l; return { ok: true };
      case 'prof': if (c.p && c.p.frame !== undefined && !S.prof.frames.includes(c.p.frame)) return { ok: false }; if (c.p && c.p.sk) for (const k in c.p.sk) { const v = c.p.sk[k]; if (!v) continue; if (/^t\d+$/.test(v) ? +v.slice(1) > (S.prof.tmax || 0) : !(S.prof.skins || []).includes(k + ':' + v)) return { ok: false }; }   // only owned part skins   // only a frame the player owns
        Object.assign(S.prof, c.p || {}); S.v.cur++; return { ok: true };   // name, avatar, frame (the id is made once by the UI)
      case 'sfx': S.sfx = c.on ? 1 : 0; return { ok: true };
      case 'music': S.music = c.on ? 1 : 0; return { ok: true };
      case 'vib': S.vib = c.on ? 1 : 0; return { ok: true };
      case 'gfx': S.gfx = c.low ? 1 : 0; if (c.auto) S.gfxAuto = 1; return { ok: true };   // 1: low graphics (gfxAuto: the game lowered it itself once)
      case 'cheat': return cheat(S, c);
      case 'huntDay': if (c.day < S.hunt.day) { S.hunt.day = c.day; return { ok: true }; } if (c.day > S.hunt.day) { S.hunt.day = c.day; S.hunt.tries = D.HUNT.tries; for (const k in S.hunt.x) S.hunt.x[k].tries = D.HUNT.tries; S.v.cur++; } return { ok: true };
      case 'adRw': { const lim = D.AD_LIM[c.what], b = S.shop.bought, kk = 'ad_' + c.what, n = b[kk] || 0; if (!lim || n >= lim) return { ok: false, why: 'limit' };   // a rewarded ad was watched (counted in the shop's daily purchases, so it refreshes at midnight)
        if (c.what === 'hunt') { if (!D.huntOpen(S, c.h)) return { ok: false }; (c.h === 'gold' ? S.hunt : S.hunt.x[c.h]).tries++; }
        else if (c.what === 'arena') { if (S.best < D.ARENA_STAGE) return { ok: false }; S.arena.tk++; S.arena.xt = (S.arena.xt || 0) + 1; }
        else if (c.what === 'speed') { S.spdT = Math.max(0, S.spdT || 0) + D.SPEED_SECS; }   // ×2 battle speed (real seconds, counted down by the page loop)
        else if (c.what === 'chest') { const u = S.chestUp; if (!u || u.left <= 0) return { ok: false }; u.left = Math.max(0, u.left - D.SKIP_SECS); S.v.chest++; ev(S, { k: 'chestskip' }); }
        b[kk] = n + 1; S.ads = (S.ads || 0) + 1; S.v.cur++; return { ok: true }; }
      case 'shopDay': if (c.day < S.shop.day) { S.shop.day = c.day; prepSync(S); tSync(S); return { ok: true }; } if (c.day > S.shop.day) { if (S.shop.day >= 0) S.days = (S.days || 1) + 1; S.shop.day = c.day; S.shop.bought = {}; S.v.cur++; } prepSync(S); tSync(S); return { ok: true };   // the winter tasks count from the start of the day
      case 'shopBuy': { const o = D.SHOP.find((x) => x.id === c.id); if (!o || S.best < D.SHOP_UNLOCK) return { ok: false }; if (o.hunt && !D.huntOpen(S, o.hunt)) return { ok: false, why: 'lock' }; if (o.arena && S.best < D.ARENA_STAGE) return { ok: false, why: 'lock' };
        const had = S.shop.bought[o.id] || 0, cost = o.costs ? o.costs[Math.min(had, o.costs.length - 1)] : o.cost; if (o.limit && had >= o.limit) return { ok: false, why: 'limit' }; if (o.ad && !c.ad) return { ok: false, why: 'ad' }; if (o.cd) { const cdAt = S.shop.cdAt || (S.shop.cdAt = {}); if (!c.now || c.now - (cdAt[o.id] || 0) < o.cd * 1000) return { ok: false, why: 'cd' }; cdAt[o.id] = c.now; } if (o.ev && !D.eventOn(c.now || 0)) return { ok: false, why: 'lock' };   // the ad gift: only after a watched ad
        if (S.gems < cost) return { ok: false, why: 'gems' };
        S.gems -= cost; S.shop.bought[o.id] = had + 1; if (o.ad) S.ads = (S.ads || 0) + 1; const r = {};
        if (o.give === 'gold') r.gold = D.shopAmt(o, S.best); else if (o.give === 'keys') r.keys = D.shopAmt(o, S.best); else if (o.give === 'candy') r.candy = o.n; else if (o.give === 'gems') r.gems = o.n; else if (o.give === 'arena') r.at = o.n; else if (o.hunt === 'gold') r.hunt = o.n; else r['tk_' + o.hunt] = o.n;
        giveRw(S, r); S.v.cur++; ev(S, { k: 'shopBuy', id: o.id, r }); return { ok: true, r }; }
      case 'loginClaim': { const L = S.shop.login; if (L.last === S.shop.day) return { ok: false };   // on the main screen from the very start
        const g = D.LOGIN[L.n % D.LOGIN.length], r = { gold: g.gold ? Math.round(D.goldPack(S.best) * g.gold) : 0, keys: g.keys || 0, gems: g.gems || 0, hunt: g.hunt || 0 };
        if (g.frame) { const f = D.loginFrame(S), a = f ? 0 : D.loginAv(S, c.now || 0); if (f) { S.prof.frames.push(f); r.frame = f; } else if (a) { giveRw(S, { av: a }); r.av = a; } else r.gems += 100; }   // day 7: the next frame not owned yet (all owned: more gems)
        S.gold += r.gold; S.keys += r.keys; S.gems += r.gems; S.hunt.tries += r.hunt; L.n++; L.last = S.shop.day; S.v.cur++; ev(S, { k: 'login', r }); return { ok: true, r }; }
      case 'huntStart': { const n = c.n | 0, hk = c.h || 'gold', hs = huntSt(S, hk); if (!D.huntOpen(S, hk) || S.hunt.on || S.arenaOn || n < 1 || n > hs.best + 1 || n > D.HUNT.max || n > S.best + 1) return { ok: false }; if (hs.tries < 1) return { ok: false, why: 'tries' };   // never past the main battle reached
        if (S.phase === 'fade' || S.phase === 'sunk' || S.phase === 'victory') return { ok: false, why: 'busy' };
        S.hunt.on = { n, h: hk, left: D.HUNT.time, auto: S.auto }; S.auto = false; S.v.auto++; S.v.cur++; ev(S, { k: 'huntStart', n, h: hk }); fadeTo(S, S.stage, 'hunt'); return { ok: true }; }   // black screen first, like a battle change
      case 'spFeed': return spFeed(S, c.id, !!c.all, c.n | 0);
      case 'evGo': { const E = S.evt; if (!D.eventOn(c.now || 0) || D.isEv(S.stage) || S.hunt.on || S.arenaOn || S.phase === 'fade' || S.phase === 'sunk') return { ok: false };   // into the event's worlds: the campaign waits where it was
        E.back = { stage: S.stage, wall: S.wall, fails: S.fails, farmWins: S.farmWins, wallCp: S.wallCp }; S.wall = E.wall ?? -1; S.fails = 0; S.farmWins = 0; S.v.cur++;
        ev(S, { k: 'evGo' }); fadeTo(S, D.EVB + Math.max(0, E.st)); return { ok: true }; }
      case 'evtCarryDone': S.evtCarry = null; return { ok: true };
      case 'prepSync': prepSync(S); return { ok: true };
      case 'taskClaim': { tSync(S); const q = c.w ? S.qw : S.qd, t = tSet(c.w)[c.i]; if (!t || q.got.includes(c.i) || tProg(S, c.w, c.i) < t.n) return { ok: false };
        q.got.push(c.i); q.pts += t.p; let r = null; if (t.rw) { r = prepRw(S, t.rw); giveRw(S, r); } const ms = msAuto(S, c.w ? 1 : 0); if (ms) { r = r ? Object.assign({}, r) : {}; for (const k in ms) r[k] = (r[k] || 0) + ms[k]; } S.v.cur++; return { ok: true, p: t.p, r, ms: !!ms }; }   // the points reach a gift: it comes with this claim
      case 'taskMs': { tSync(S); const q = c.w ? S.qw : S.qd, m = tMs(c.w)[c.i]; if (!m || q.ms.includes(c.i) || q.pts < m.n) return { ok: false };
        const r = prepRw(S, m.rw); giveRw(S, r); q.ms.push(c.i); S.v.cur++; return { ok: true, r }; }
      case 'achClaim': { const a = D.ACH[c.i]; if (!a || (S.ach || []).includes(c.i) || achVal(S, a.k) < a.n) return { ok: false };
        const r = prepRw(S, a.rw); giveRw(S, r); (S.ach || (S.ach = [])).push(c.i); S.v.cur++; return { ok: true, r }; }
      case 'achMs': { const m = D.ACH_MS[c.i], got = S.achMs || (S.achMs = []); if (!m || got.includes(c.i) || (S.ach || []).length < m.n) return { ok: false };   // 25 / 50 achievements: the exclusive avatar / frame
        giveRw(S, m.rw); got.push(c.i); S.v.cur++; return { ok: true, r: m.rw }; }
      case 'prepClaim': { if (!D.prepOn(c.now || 0)) return { ok: false }; const P = prepSync(S), t = D.PREP_TASKS[c.i]; if (!t || P.got.includes(c.i) || prepProg(S, c.i) < t.n) return { ok: false };
        const r = prepRw(S, t.rw); giveRw(S, r); P.got.push(c.i); P.sn++; S.v.cur++; return { ok: true, r }; }
      case 'prepMs': { const P = prepSync(S), m = D.PREP_MS[c.i]; if (!m || P.ms.includes(c.i) || P.sn < m.n) return { ok: false };   // milestones stay claimable after the end
        const r = prepRw(S, m.rw); giveRw(S, r); P.ms.push(c.i); S.v.cur++; return { ok: true, r }; }
      case 'bpClaim': { const E = S.evt, n = D.bpLevel(E.tot), tk = E.tk || (E.tk = []);   // one gift (c.i), or every level reached and not taken yet
        const take = (c.i !== undefined ? [c.i | 0] : Array.from({ length: n }, (_, i) => i)).filter((i) => i >= 0 && i < n && !tk.includes(i)); if (!take.length) return { ok: false };
        const r = {}; for (const i of take) { tk.push(i); const w = D.BP_RW[i]; if (w.av || w.frame || w.skin) giveRw(S, w);   // one of a kind: given at once, so several in one claim all count
          for (const k in w) r[k] = k === 'gold' ? (r.gold || 0) + Math.round(D.goldPack(S.best) * w.gold) : k === 'av' || k === 'frame' || k === 'skin' ? w[k] : (r[k] || 0) + w[k]; }
        E.got = tk.length; giveRw(S, r); S.v.cur++; ev(S, { k: 'bpGot', r, ids: take }); return { ok: true, r }; }
      case 'evBack': { const E = S.evt, b = E.back; if (!D.isEv(S.stage) || S.hunt.on || S.arenaOn || S.phase === 'fade') return { ok: false };
        E.st = S.stage - D.EVB; E.wall = S.wall; const st = b ? b.stage : S.best; if (b) { S.wall = b.wall; S.fails = b.fails; S.farmWins = b.farmWins; S.wallCp = b.wallCp; } else S.wall = -1; E.back = null; S.v.cur++;
        ev(S, { k: 'evBack' }); fadeTo(S, st); return { ok: true }; }
      case 'rematch': { if (!(S.wall >= 0) || S.hunt.on || S.arenaOn || S.phase === 'fade' || S.phase === 'sunk') return { ok: false }; const w = S.wall; S.wall = -1; S.fails = 0; ev(S, { k: 'rematch', stage: w }); fadeTo(S, w); return { ok: true }; }
      case 'slotUp': { const i = c.slot | 0, lv = S.slotLv[i]; if (!TU.slotOn || !D.GEAR.includes(i) || lv >= TU.slotMax) return { ok: false }; if (S.lvl < D.SLOT_LVL && !S.reborn) return { ok: false, why: 'lock' }; if (S.slotUpg) return { ok: false, why: 'busy' };
        const cost = D.slotCost(S.best, lv); if (S.gold < cost) return { ok: false, why: 'gold' }; const t = D.slotTime(lv);
        S.gold -= cost; S.slotUpg = { i, to: lv + 1, left: t, total: t }; S.slotNew = (S.slotNew || []).filter((x) => x !== i); S.v.cur++; S.v.inv++; ev(S, { k: 'slotStart', slot: i }); return { ok: true }; }   // one slot at a time, it takes time
      case 'slotSeen': if ((S.slotNew || []).includes(c.slot | 0)) { S.slotNew = S.slotNew.filter((x) => x !== (c.slot | 0)); S.v.inv++; } return { ok: true };
      case 'slotFinish': { const u = S.slotUpg; if (!u) return { ok: false }; const g = TU.finishGems(u.left); if (S.gems < g) return { ok: false, why: 'gems' }; S.gems -= g; slotDone(S); return { ok: true }; }
      case 'reforge': { const it = S.equip[c.slot | 0], ai = c.ai | 0; if (!it || !it.af[ai] || !D.rfOpen(S) || S.rfp) return { ok: false };   // a new roll for one bonus; the player keeps it or goes back
        const cost = D.rfCost(S.best, it); if (S.gold < cost) return { ok: false, why: 'gold' }; S.gold -= cost; it.rf = (it.rf || 0) + 1;
        const others = it.af.filter((_, k) => k !== ai).map((a) => a.id), pool = D.AFFIX.filter((a) => !others.includes(a.id)), d = pool[Math.floor(rnd(S) * pool.length)], perfect = rnd(S) < D.RF_PERFECT;
        const v = Math.round(d.base * (1 + 0.45 * it.tier) * (perfect ? 1.2 : 0.8 + rnd(S) * 0.4) * 10) / 10;
        S.rfp = { slot: c.slot | 0, iid: it.id, ai, old: Object.assign({}, it.af[ai]), nw: { id: d.id, v }, perfect }; S.v.cur++; return { ok: true, rfp: S.rfp }; }
      case 'rfKeep': { const r = S.rfp, it = r && S.equip[r.slot]; S.rfp = null; if (!it || it.id !== r.iid) return { ok: false }; it.af[r.ai] = r.nw; recalc(S); S.v.cur++; return { ok: true }; }
      case 'rfBack': S.rfp = null; S.v.cur++; return { ok: true };
      case 'spUp': { const o = S.sp[c.id]; if (!o || !o.lv || o.lv >= D.SP_MAX || o.st < D.SP_STARS) return { ok: false }; o.lv++; o.st = 0; o.fed = 0; recalc(S); S.v.cur++; ev(S, { k: 'spUp', sp: c.id, lv: o.lv }); return { ok: true }; }
      case 'isleSync': isleSync(S, c.now); return { ok: true };
      case 'isleMove': return isleMove(S, c);
      case 'isleTut': if (!S.isle) S.isle = isleNew(); S.isle.tut = 1; return { ok: true };
      case 'isleSail': { const I = isleSync(S, c.now), p = I.open.includes(c.i | 0) ? islePath(I, c.i | 0) : null; if (!p || S.hunt.on) return { ok: false };   // sailing over opened water is free
        I.pos = c.i | 0; S.v.cur++; return { ok: true, path: p }; }
      case 'isleTask': { const I = isleSync(S, c.now), t = D.ISLE_TASKS[c.i]; if (!t || !I.base || I.got.includes(c.i) || isleProg(S, c.i) < t.n || !(D.isleOn(c.now || 0))) return { ok: false };
        I.got.push(c.i); I.mv += t.mv; S.v.cur++; return { ok: true, mv: t.mv }; }
      case 'huntQuit': if (S.phase !== 'hunt') return { ok: false }; huntEnd(S, false, true); return { ok: true };
      case 'huntSweep': { const n = c.n | 0, hk = c.h || 'gold', hs = huntSt(S, hk); if (n < 1 || n > hs.best || hs.tries < 1) return { ok: false }; hs.tries--; const r = huntPay(S, n, hk); ev(S, { k: 'huntWin', n, h: hk, r, sweep: true }); return { ok: true, r }; }
    }
    return { ok: false };
  }

  // ---------------------------------------------------------------- hunts: one big monster against the clock; a try is spent only on a win
  function huntX() { const o = {}; for (const d of D.HUNTS) if (d.id !== 'gold') o[d.id] = { best: 0, tries: D.HUNT.tries }; return o; }
  function spNew() { const o = {}; for (const id in D.SPECIAL) o[id] = { lv: 0, st: 0, fed: 0 }; return o; }   // lv 0 = still locked; st: stars of the level (0..10); fed: material in the current star
  // Figurehead / Captain: "invest" fills one star (all = as many as the material allows); with 10 stars "upgrade" takes the next level
  // n: exactly that many materials (the amount picker); all: as many as the level's stars take; else: up to the next star
  function spFeed(S, id, all, n) {
    const c = D.SPECIAL[id], o = S.sp[id]; if (!o.lv || o.st >= D.SP_STARS) return { ok: false };   // level 30 fills its stars too (the last bonus steps)
    const cost = D.spStarCost(o.lv, id), budget = n > 0 ? Math.floor(n) : all ? Infinity : cost - o.fed; let used = 0;
    while (o.st < D.SP_STARS && used < budget) { const give = Math.min(cost - o.fed, S.mat[c.mat], budget - used); if (give <= 0) break; S.mat[c.mat] -= give; o.fed += give; used += give;
      if (o.fed >= cost) { o.fed = 0; o.st++; } }
    if (!used) return { ok: false, why: 'mat' }; S.v.cur++; recalc(S); ev(S, { k: 'spFeed', sp: id, used, st: o.st }); return { ok: true, used };   // each star raises the bonus
  }
  const huntSt = (S, h) => (!h || h === 'gold' ? S.hunt : S.hunt.x[h]);           // { best, tries } of one hunt
  function huntPay(S, n, h, first) { S.huntsDone = (S.huntsDone || 0) + 1; const r = D.huntRewardOf(h, n, first); S.gold += r.gold || 0; S.gems += r.gems || 0; S.keys += r.keys || 0; for (const m in S.mat) S.mat[m] += r[m] || 0; S.v.cur++; return r; }
  // ---------------------------------------------------------------- arena duel on the battle field: the rival ship on the right, both fire once a round (the log is decided by live/arena.js)
  function arenaPay(S, pd) {                               // a duel's result: points, the win / loss count, the win reward
    const a = S.arena; if (!pd.net) a.pts = Math.max(0, a.pts + (pd.delta | 0)); a.rs++;   // online: the points live on the server
    if (pd.net) { if (pd.res === 'win') { a.wn = (a.wn || 0) + 1; a.wAll = (a.wAll || 0) + 1; if (pd.win) { S.keys += pd.win.keys; S.gold += pd.win.gold; } } return; }   // online: wins counted apart (the offline league's own payout only sees offline fights)
    if (pd.res === 'win') { a.w++; a.wAll = (a.wAll || 0) + 1; if (pd.win) { S.keys += pd.win.keys; S.gold += pd.win.gold; } } else if (pd.res === 'lose') a.l++; else a.d++;
  }
  function arenaSetup(S) {
    const A2 = S.arenaOn; S.hp = S.st.hp; S.sailX = 0; S.enemies.length = 0; S.shots.length = 0; S.eshots.length = 0; S.v.stage++;
    S.enemies.push({ id: S.eid++, type: 'rival', rival: A2.opp, x: VIEW.W - 370, y: SHIP.y, hp: A2.f.omax, hpMax: A2.f.omax, atk: 0, cd: 9, hit: -9, born: S.t, dead: -1, fire: -9, hurt: -9 });
  }
  function arenaLand(S) {                                   // shots in flight land: the numbers come from the log
    const t = S.t, e = S.enemies.find((q) => q.rival);
    for (let i = S.shots.length - 1; i >= 0; i--) { const sh = S.shots[i]; if (t < sh.t0 + sh.dur) continue; S.shots.splice(i, 1); const g = sh.ar; if (!e) continue;
      if (g.miss) ev(S, { k: 'splash', x: sh.x1, y: sh.y1 + 40 }); else { e.hp = g.hp; e.hit = t; ev(S, { k: 'hit', x: e.x, y: e.y, dmg: g.d, crit: !!g.crit, id: e.id, h: 150 }); }
      if (e.hp <= 0 && e.dead < 0) { e.dead = t; ev(S, { k: 'rivalSunk' }); } }
    for (let i = S.eshots.length - 1; i >= 0; i--) { const sh = S.eshots[i]; if (t < sh.t0 + sh.dur) continue; S.eshots.splice(i, 1); const g = sh.ar;
      if (g.miss) { ev(S, { k: 'dodge' }); if (sh.ball) ev(S, { k: 'splash', x: sh.x1 - 40, y: SHIP.y + 30 }); } else { S.hp = Math.max(0, g.hp); S.ship.hurt = t; ev(S, { k: 'hurt', dmg: g.d, crit: !!g.crit }); }
      if (S.hp <= 0 && S.ship.sink < S.ship.hurt - 1) { S.ship.sink = t; ev(S, { k: 'sunk' }); } }
  }
  function arenaStep(S) {
    const A2 = S.arenaOn, t = S.t, e = S.enemies.find((q) => q.rival); arenaLand(S);
    if (t < A2.next) return;
    const g = A2.sub ? A2.f.log[A2.k - 1] : A2.f.log[A2.k];
    if (!g) { if (S.shots.length || S.eshots.length) return;   // the last volleys land, then the result
      const a = S.arena, res = A2.f.res; arenaPay(S, a.pend || { delta: A2.delta, res, win: res === 'win' ? A2.win : null, net: A2.net }); a.pend = null;
      S.phase = 'arenaEnd'; S.ph0 = t; S.v.cur++; ev(S, { k: 'arenaFight', res, delta: A2.delta, win: res === 'win' ? A2.win : null }); return; }
    if (!A2.sub) {                                          // the player's turn: my volley
      A2.k++; A2.sub = 1; A2.next = t + 0.9;
      if (S.hp > 0 && e) { const n = S.ship.shot++, m = muzzle(n, t), x1 = e.x - 40, y1 = e.y - 70;
        S.shots.push({ x0: m[0], y0: m[1], x1, y1, t0: t, dur: 0.28 + Math.hypot(x1 - m[0], y1 - m[1]) / 1500, tid: e.id, dmg: 0, crit: !!g.me.crit, n, ar: { d: g.me.d, crit: g.me.crit, miss: g.me.miss, hp: g.ohp } });
        S.ship.fire = t; S.ship.ft[n % 3] = t; ev(S, { k: 'fire', n, x: m[0], y: m[1] }); }
      if (!g.opp) { A2.sub = 0; A2.k = A2.f.log.length; }   // the rival sank: no answer
      return; }
    A2.sub = 0; A2.next = t + 0.9;                          // the rival's turn: its answer, then the next round
    if (e && g.opp) { const n = e.fn = ((e.fn | 0) + 1), x0 = e.x - 150, y0 = e.y - 100, x1 = SHIP.x - 60, y1 = SHIP.y - 70; e.fire = t;   // its volley: a cannonball from one of its cannons, like mine
      S.eshots.push({ x0, y0, x1, y1, t0: t, dur: 0.28 + Math.hypot(x1 - x0, y1 - y0) / 1500, dmg: 0, src: e.id, ball: true, n, crit: !!g.opp.crit, ar: { d: g.opp.d, crit: g.opp.crit, miss: g.opp.miss, hp: g.php } }); ev(S, { k: 'rfire', n }); }
  }
  // ---------------------------------------------------------------- Isle in the Mist: the fog map (data: D.ISLE)
  const isleNew = () => ({ v: 2, base: null, mv: D.ISLE.mv0, days: 0, open: [D.ISLE_START], seen: [], pos: D.ISLE_START, got: [], m: 0, w: 0, won: 0, paid: 0 });
  const isleVal = (S, k) => { const I = S.isle; return k === 'islem' ? I.m : k === 'islew' ? I.w : tVal(S, k) - ((I.base && I.base[k]) || 0); };
  const isleProg = (S, i) => Math.min(D.ISLE_TASKS[i].n, Math.max(0, isleVal(S, D.ISLE_TASKS[i].k)));
  function isleSync(S, now) {   // the counters start with the event; a move for every day begun; at the end the moves left become gems
    if (!now) return S.isle; if (!S.isle) S.isle = isleNew(); const I = S.isle;
    if (D.isleOn(now)) { if (!I.base) { I.base = {}; for (const k of ['kills', 'opened', 'wins']) I.base[k] = tVal(S, k); }
      const d = D.isleDays(now); if (d > I.days) { I.mv += d - I.days; I.days = d; S.v.cur++; } }
    else if (now >= D.ISLE.end && I.base && !I.paid) { I.paid = 1; const g = I.mv * D.ISLE.leftGems; if (g > 0) { S.gems += g; ev(S, { k: 'isleLeft', mv: I.mv, gems: g }); } I.mv = 0; S.v.cur++; }
    return I; }
  const isleCells = () => D.ISLE.n * D.ISLE.n;
  function islePath(I, to) {   // the shortest way over opened water from the ship to an opened cell (diagonal steps too), or null
    const prev = { [I.pos]: -1 }, q = [I.pos];
    while (q.length) { const a = q.shift(); if (a === to) break; for (let b = 0; b < isleCells(); b++) if (prev[b] === undefined && I.open.includes(b) && D.isleNear(a, b)) { prev[b] = a; q.push(b); } }
    if (prev[to] === undefined) return null; const p = []; for (let c = to; c !== -1; c = prev[c]) p.unshift(c); return p; }
  function isleGift(S, rw) { const r = prepRw(S, rw); giveRw(S, r); return r; }
  function isleMove(S, c) {
    const I = isleSync(S, c.now), i = c.i | 0; if (!D.isleOn(c.now || 0) || i < 0 || i >= isleCells() || I.open.includes(i) || !D.isleNear(I.pos, i)) return { ok: false };
    if (S.hunt.on || S.arenaOn || S.phase === 'fade' || S.phase === 'sunk' || S.phase === 'victory') return { ok: false, why: 'busy' };
    if (I.mv < 1) return { ok: false, why: 'mv' }; I.mv--; S.v.cur++;
    const kind = D.isleKind(i);
    if (kind === 'M') { if (!I.seen.includes(i)) I.seen.push(i);   // a monster: the fight starts (3 waves in the Frost Sea)
      S.hunt.on = { n: 1, h: 'isle', cell: i, st: D.isleStage(Math.max(0, (S.wall >= 0 ? Math.min(S.best, S.wall) : S.best) - 1), i), boss: D.isleMon(i), left: D.HUNT.time, auto: S.auto }; S.auto = false; S.v.auto++;   // st: the last battle the player actually beat (best is the one still in front)
      ev(S, { k: 'huntStart', n: 1, h: 'isle' }); fadeTo(S, S.stage, 'hunt'); return { ok: true, kind }; }
    I.open.push(i); I.pos = i; let r = null;
    if (kind === 'W') { r = isleGift(S, D.ISLE_WRECK[I.w % D.ISLE_WRECK.length]); I.w++; }
    if (kind === 'I') { const P = D.ISLE.prize; r = { gems: P.gems, av: P.av, frame: P.frame }; giveRw(S, r); I.won = 1; }
    ev(S, { k: 'isleMove', i, kind, r }); return { ok: true, kind, r }; }
  function huntSetup(S) {                                   // under the black screen: the sea clears, the hunt's monsters come
    const H = S.hunt.on, n = H.n, h = H.h, hd = D.huntDef(h), type = D.huntBossOf(h, n), def = D.ENEMY[type];
    S.hp = S.st.hp; S.sailX = 0; S.enemies.length = 0; S.shots.length = 0; S.eshots.length = 0; S.v.stage++;
    if (hd.kind === 'horde') { H.wave = 0; hordeWave(S); return; }                   // Pearl Abyss: waves, then the boss
    if (hd.kind === 'tiers') { H.dmg = 0;                                           // Ship Graveyard: a ghost that never fights back and never dies
      S.enemies.push({ id: S.eid++, type, x: VIEW.W + 70, y: LANES[1] + 22, hp: 1, hpMax: 1, atk: 0, cd: 1e9, hit: -9, born: S.t, dead: -1, inf: true, passive: true }); return; }
    const hp = D.huntHpOf(h, n);
    S.enemies.push({ id: S.eid++, type, x: VIEW.W + 70, y: LANES[1] + 22, hp, hpMax: hp, atk: D.huntAtkOf(h, n), cd: def.aspd, hit: -9, born: S.t, dead: -1 });
  }
  function hordeWave(S) {                                   // the next wave (wave = waves.length: the boss)
    const H = S.hunt.on, hd = D.huntDef(H.h), st = H.st !== undefined ? H.st : D.hordeStage(H.n), mons = D.loc(D.huntLocStage(H.h, H.n)).mons, boss = H.boss || hd.boss, isle = H.h === 'isle', hk = isle ? 1 : TU.hordeHpK, ak = isle ? 0.9 : TU.hordeAtkK, bk = isle ? 1.2 : 1.5;   // the monsters of the hunt's own sea (the isle: the battle it was tuned to, and gentler than the Pearl Abyss)
    if (H.wave >= hd.waves.length) { const def = D.ENEMY[boss], hp = TU.enemyHp(st, 7) * def.hp * bk * hk;
      S.enemies.push({ id: S.eid++, type: boss, x: VIEW.W + 70, y: LANES[1] + 22, hp, hpMax: hp, atk: TU.enemyAtk(st, 7) * def.atk * ak, cd: def.aspd, hit: -9, born: S.t, dead: -1 }); ev(S, { k: 'round', boss: true }); return; }
    for (let i = 0; i < hd.waves[H.wave]; i++) { const type = mons[Math.floor(rnd(S) * 6)][0], def = D.ENEMY[type], hp = TU.enemyHp(st, 3) * def.hp * hk, lane = Math.floor(rnd(S) * 3);
      S.enemies.push({ id: S.eid++, type, x: VIEW.W + 70 + i * 80, y: LANES[lane], hp, hpMax: hp, atk: TU.enemyAtk(st, 3) * def.atk * ak, cd: def.aspd * (0.3 + rnd(S) * 0.5), hit: -9, born: S.t, dead: -1 }); }
  }
  function huntEnd(S, won, quit) {
    let n = S.hunt.on.n; S.phase = 'huntEnd'; S.ph0 = quit ? S.t - 1.2 : S.t;
    if (S.hunt.on.h === 'isle') { const I = S.isle, i = S.hunt.on.cell;   // the isle: a win opens the cell (a small gift), a loss sends the ship back to the start
      if (won) { if (!I.open.includes(i)) I.open.push(i); I.seen = I.seen.filter((x) => x !== i); I.pos = i; I.m++; const r = isleGift(S, D.ISLE_KILL); S.huntsDone = (S.huntsDone || 0) + 1; S.v.cur++; ev(S, { k: 'huntWin', n, h: 'isle', r }); }
      else { I.pos = D.ISLE_START; S.v.cur++; ev(S, { k: 'huntFail', n, h: 'isle', quit: !!quit, sunk: S.hp <= 0 }); }
      return; }
    if (D.huntDef(S.hunt.on.h).kind === 'tiers') { n = D.tiersOf(S.hunt.on.dmg); won = n > 0; }   // the Graveyard: the bars broken are the result (none: the try is kept)
    const h = S.hunt.on.h, hs = huntSt(S, h);
    // first: the one-time gems of every 5th treasure stage
    if (won) { const first = n > hs.best; hs.tries--; hs.best = Math.max(hs.best, n); const r = huntPay(S, n, h, first); ev(S, { k: 'huntWin', n, h, r }); }
    else ev(S, { k: 'huntFail', n, quit: !!quit, sunk: S.hp <= 0 });
  }

  // ---------------------------------------------------------------- dev cheats (the cheat menu in ui.js): resources, any item, level / rank / chest / battle jumps
  function cheatItem(S, slot, tier, k, lvl, star) {
    const keep = S.lvl; S.lvl = Math.max(1, lvl || S.lvl); const it = makeItem(S, tier, slot, star || 0); S.lvl = keep;
    it.k = k ? 1 : 0; return it;
  }
  function cheat(S, c) {
    const n = +c.n || 0;
    switch (c.what) {
      case 'gold': S.gold = Math.max(0, S.gold + n); break;
      case 'gems': S.gems = Math.max(0, S.gems + n); break;
      case 'keys': S.keys = Math.max(0, S.keys + n); break;
      case 'item': {                                       // c.slot (-1 = every slot), c.tier, c.kind (0/1), c.lvl, c.equip (straight onto the ship) or into the compare popup
        const slots = c.slot < 0 ? D.GEAR : [c.slot];
        for (const s of slots) { const it = cheatItem(S, s, c.tier, c.kind, c.lvl, c.star);
          if (c.equip) { S.equip[s] = it; ev(S, { k: 'equip', slot: s, tier: it.tier }); } else S.pendQ.push(it); }
        if (c.equip) recalc(S); else if (!S.pending) nextPending(S);
        break; }
      case 'strip': S.equip = EMPTY(); recalc(S); break;
      case 'lvl': S.lvl = Math.max(1, Math.min(n, D.RANKS[S.rank].cap)); S.xp = 0; S.capped = 0; recalc(S); spUnlock(S); break;
      case 'rank': S.rank = Math.max(0, Math.min(n, D.RANKS.length - 1)); S.capped = 0; recalc(S); S.lvl = Math.min(S.lvl, D.RANKS[S.rank].cap); recalc(S); break;
      case 'chest': S.chestLv = Math.max(1, n); S.chestUp = null; S.v.chest++; break;
      case 'stage': fadeTo(S, Math.max(0, n)); break;
      case 'boss': S.round = D.rounds(S.stage); startRound(S); break;
      case 'win': for (const e of S.enemies.slice()) if (e.dead < 0) hitEnemy(S, e, e.hp + 1, false); break;
      case 'heal': S.hp = S.st.hp; break;
      case 'huntTries': S.hunt.tries = D.HUNT.tries; for (const k in S.hunt.x) S.hunt.x[k].tries = D.HUNT.tries; break;
      case 'arenaTk': S.arena.tk += 3; S.v.cur++; break;
      case 'pch': S.pch = (S.pch || 0) + 3; S.v.cur++; break;
      case 'isleMv': if (S.isle) { S.isle.mv += 10; S.v.cur++; } break;
      case 'bp100': if (S.evt) { S.evt.tot = Math.max(S.evt.tot, D.bpNeed(D.BP_N - 1)); S.v.cur++; } break;   // the battle pass at level 100 (its gifts are still taken by hand)
      case 'cosmetics': for (const w of D.BP_RW) if (w.av || w.frame || w.skin) giveRw(S, w); for (const f of D.FRAMES) if (!S.prof.frames.includes(f.id)) S.prof.frames.push(f.id); S.v.cur++; break;   // every avatar, frame and skin
      case 'mat': S.mat.pearl += n; S.mat.medal += n; S.v.cur++; break;
      case 'spLv': for (const id in D.SPECIAL) { S.sp[id].lv = Math.max(0, Math.min(D.SP_MAX, n)); S.sp[id].st = 0; S.sp[id].fed = 0; } recalc(S); break;
      case 'huntBest': S.hunt.best = Math.max(0, n); break;
      case 'chestStar': S.chestStar = Math.max(0, Math.min(D.STAR_MAX, n)); S.v.chest++; S.v.cur++; break;   // prestige cheats
      case 'reborn': { const L = D.RANKS.length - 1; S.rank = L; S.reborn = 1; S.capped = 0; S.lvl = Math.max(D.RANKS[L].cap, S.lvl) + Math.max(0, n); S.xp = 0; recalc(S); spUnlock(S); S.v.cur++; break; }   // n: prestige levels to add
      case 'unreborn': S.reborn = 0; S.lvl = Math.min(S.lvl, D.RANKS[S.rank].cap); S.xp = 0; recalc(S); S.v.cur++; break;
      case 'xpFull': S.xp = TU.xpNeed(S.lvl); addXp(S, 0); S.v.cur++; break;
      case 'mapN': S.mapN = Math.max(0, Math.min(D.MAPN.length, n)); recalc(S); S.v.cur++; break;
      case 'achAll': S.ach = D.ACH.map((_, i) => i); S.v.cur++; break;   // every achievement taken (the 25 / 50 gifts become claimable)
      case 'achReset': S.ach = []; S.achMs = []; S.v.cur++; break;
      case 'grind': S.kills += 5000; S.opened += 600; S.wins = (S.wins || 0) + 60; S.sold += 400; S.ads = (S.ads || 0) + 20; S.vaultN = (S.vaultN || 0) + 12; S.huntsDone = (S.huntsDone || 0) + 10; S.invN = (S.invN || 0) + 1; S.days = (S.days || 0) + 7; S.v.cur++; break;   // the counters behind tasks / achievements / the isle
      case 'candy': if (S.evt) { S.evt.candy += n; S.evt.tot += n; S.v.cur++; } break;
      default: return { ok: false };
    }
    S.v.cur++; S.v.inv++; S.v.auto++; return { ok: true };
  }

  // ---------------------------------------------------------------- state, save, load
  function create(seed) {
    const S = { t: 0, steps: 0, wt0: 0, playT: 0, ev: [], evId: 0, rng: seed === undefined ? 20251019 : seed | 0, v: { inv: 1, cur: 1, stage: 1, chest: 1, auto: 1 },
      lvl: 1, xp: 0, rank: 0, capped: 0, gold: TU.startGold, gems: 0, keys: TU.startKeys, keyAcc: 0, chestLv: 1, chestUp: null, pch: 0, equip: EMPTY(), pending: null, opening: null, nextId: 1,
      auto: false, autoT: 0, autoCfg: defCfg(), sailX: 0, pendQ: [], prof: { name: '', id: '', av: 0, frame: 0, frames: [0] }, pity: 0, opened: 0, sold: 0, kills: 0, quest: 0, vault: 0, boostT: 0, stage: 0, round: 1, best: 0,
      prep: prepNew(), isle: isleNew(), qd: tqNew(), qw: tqNew(), ach: [], vaultN: 0, days: 1, wins: 0, ads: 0, evt: evtNew(), gift: { keysAt: 0 }, hunt: { day: -1, tries: D.HUNT.tries, best: 0, on: null, x: huntX() }, sp: spNew(), mat: { pearl: 0, medal: 0 }, slotLv: new Array(D.NS).fill(0), rclaim: {}, shop: { day: -1, bought: {}, login: { n: 0, last: -1 } }, tut: 0, hints: {}, wall: -1, fails: 0, q: null, huntsDone: 0, mapN: 0, skips: 0, arena: arenaNew(), verSeen: '', lang: '', sfx: 1, music: 1, vib: 1,
      phase: 'fight', ph0: 0, hp: 1, ship: { cd: 0.6, shot: 0, fire: -9, ft: [-9, -9, -9], hurt: -9, sink: -9 }, enemies: [], shots: [], eshots: [], eid: 1, st: null };
    S.q = { c: 0, p: 0 }; questNew(S);
    recalc(S); S.hp = S.st.hp; startRound(S); return S;
  }
  const SAVE_KEYS = ['rng', 'nextId', 'pch', 'lvl', 'xp', 'rank', 'capped', 'gold', 'gems', 'keys', 'keyAcc', 'chestLv', 'chestUp', 'equip', 'pending', 'pendQ', 'prof', 'opening', 'auto', 'autoCfg', 'pity', 'opened', 'sold', 'kills',
    'quest', 'prep', 'qd', 'qw', 'ach', 'achMs', 'isle', 'chestStar', 'reborn', 'slotUpg', 'slotNew', 'vaultN', 'days', 'invN', 'evtCarry', 'evHist', 'wins', 'ads', 'vault', 'boostT', 'spdT', 'invited', 'stage', 'best', 'gift', 'hunt', 'shop', 'rclaim', 'chestPaid', 'tut', 'hints', 'sp', 'mat', 'slotLv', 'lang', 'sfx', 'music', 'vib', 'wall', 'fails', 'farmWins', 'wallCp', 'q', 'huntsDone', 'playT', 'verSeen', 'mapN', 'skips', 'arena', 'pgift', 'gfx', 'gfxAuto', 'vAdAt', 'evt'];
  const NULLABLE = { pending: 1, opening: 1, chestUp: 1 };
  function serialize(S) { const o = { v: 1 }; for (const k of SAVE_KEYS) o[k] = S[k]; return o; }
  function load(o) {
    const S = create(o && o.rng); if (!o || o.v !== 1) return S;
    for (const k of SAVE_KEYS) if (o[k] !== undefined && (o[k] !== null || NULLABLE[k])) S[k] = o[k];
    if (!Array.isArray(S.equip)) S.equip = EMPTY();
    while (S.equip.length < D.NS) S.equip.push(null);                                  // saves from the 8-slot version
    S.autoCfg = Object.assign(defCfg(), S.autoCfg || {});
    if (S.autoCfg.stopTier !== undefined) { S.autoCfg.keep = D.TIERS.map((_, i) => i >= S.autoCfg.stopTier); delete S.autoCfg.stopTier; delete S.autoCfg.stopBetter; }   // old saves: "stop on rarity X+"
    if (S.opening && S.opening.it) S.opening = { items: [S.opening.it], t: S.opening.t, auto: S.opening.auto };
    if (!Array.isArray(S.pendQ)) S.pendQ = [];
    S.arena = Object.assign(arenaNew(), S.arena || {}); if (!S.arena.wAll) S.arena.wAll = (S.arena.w || 0) + (S.arena.wn || 0);   // arena wins for the achievement: kept over seasons from now on
    if (!S.arena.m14) { S.arena.m14 = 1; S.arena.xt = Math.max(S.arena.xt || 0, S.arena.tk || 0); }   // once: tickets left from the old arena (and the free ones not used) move to the online arena if (S.arena.pend) { arenaPay(S, S.arena.pend); S.arena.pend = null; }   // the game closed mid-duel: the fight still counts
    S.prof = Object.assign({ name: '', id: '', av: 0, frame: 0 }, S.prof || {}); if (!Array.isArray(S.prof.frames)) S.prof.frames = [0]; for (const it of S.equip || []) if (it && it.tier > (S.prof.tmax || 0)) S.prof.tmax = it.tier;
    S.hunt = Object.assign({ day: -1, tries: D.HUNT.tries, best: 0 }, S.hunt || {}); S.hunt.on = null;
    S.isle = S.isle && S.isle.v === 2 ? Object.assign(isleNew(), S.isle) : isleNew();   // v2: the 8×8 map (a 10×10 test save starts over)   // Isle in the Mist (a fight in progress is lost with the reload: the ship is back at its cell)   // a hunt in progress is not resumed after a reload
    if (S.evt && S.evt.id === D.EVENT.id && S.evt.vc === undefined) S.evt.vc = (S.vault || 0) * D.vaultCandy(S.stage || 0);   // saves from before: the waiting offline time at today's rate
    if (S.evt && S.evt.id && S.evt.id !== D.EVENT.id) {   // a new event began: the last one's battle-pass gifts not taken yet are given now (nothing is lost), the ship sails home
      const old = S.evt, tbl = D.BP_OF && D.BP_OF[old.id], r = {}; let n = 0;
      if (tbl) { const tk = old.tk || []; n = 0; while (n < tbl.length && (old.tot || 0) >= D.bpNeed(n)) n++;
        for (let i = 0; i < n; i++) { if (tk.includes(i)) continue; const w = tbl[i]; if (w.av || w.frame || w.skin) giveRw(S, w);
          for (const k in w) if (k !== 'av' && k !== 'frame' && k !== 'skin') r[k] = (r[k] || 0) + (k === 'gold' ? Math.round(D.goldPack(S.best) * w.gold) : w[k]); } }
      if (Object.keys(r).length) giveRw(S, r);
      if ((old.tot || 0) > 0 || (old.best || -1) >= 0) { const sum = { tot: old.tot || 0, bp: Math.min(n || 0, tbl ? tbl.length : 0), best: old.best === undefined ? -1 : old.best, lvl: S.lvl, got: (old.tk || []).length };   // the event's results: shown once (a summary card), kept for later
        S.evtCarry = { from: old.id, r, sum }; S.evHist = Object.assign({}, S.evHist, { [old.id]: sum }); }
      if (D.isEv(S.stage || 0)) { const b = old.back; S.stage = b && b.stage < D.EVB ? b.stage : S.best; S.wall = b && b.wall !== undefined && b.wall < D.EVB ? b.wall : -1; S.fails = 0; S.farmWins = 0; }
      S.evt = evtNew(); }
    if (!S.evt || S.evt.id !== D.EVENT.id) S.evt = evtNew(); else { const had = Array.isArray(S.evt.tk); S.evt = Object.assign(evtNew(), S.evt); if (!had) S.evt.tk =  Array.from({ length: S.evt.got || 0 }, (_, i) => i); }   // taken gifts: a list (older saves kept a count)   // a new event starts from zero
    S.hunt.x = Object.assign(huntX(), S.hunt.x || {}); S.sp = Object.assign(spNew(), S.sp || {}); S.mat = Object.assign({ pearl: 0, medal: 0 }, S.mat || {});
    if (!Array.isArray(S.slotLv)) S.slotLv = []; while (S.slotLv.length < D.NS) S.slotLv.push(0); S.slotLv = S.slotLv.map((v) => Math.min(TU.slotMax, v || 0)); S.rfp = null;   // a reforge left open: the old bonus stays
    for (const id in D.SPECIAL) { const sl = D.SPECIAL[id].slot, it = S.equip[sl]; if (it) { S.gold += TU.sell(it.tier, it.lvl); S.equip[sl] = null; } }   // old saves: a figurehead / lantern on the ship is sold, the slot now belongs to the upgrade
    const sp = (it) => it && D.SLOTS[it.slot].special; if (sp(S.pending)) S.pending = null; S.pendQ = S.pendQ.filter((it) => !sp(it));
    for (const id in D.SPECIAL) if (!S.sp[id].lv && S.lvl >= D.SPECIAL[id].lvl) S.sp[id].lv = 1;   // already past the level when this arrived
    S.rclaim = S.rclaim || {}; S.shop = Object.assign({ day: -1, bought: {} }, S.shop || {}); S.shop.login = Object.assign({ n: 0, last: -1 }, S.shop.login || {});
    S.lvl = Math.min(S.lvl, capOf(S));
    if (!S.q || !S.q.k) { S.q = { c: 0, p: 0 }; questNew(S); }
    // repair (v1.2.2): 3 losses at the event's very first battle used to retreat to battle 99999, outside the event: the best battle became 99999,
    // kill gold, gold packs and the vault paid for it. Back to where the ship was before the event; the gold is capped
    if (S.best >= D.EVB - 5000 && S.best < D.EVB) { const b = S.evt && S.evt.back, ok = b && b.stage < D.EVB - 5000;
      const real = Math.max(ok ? b.stage : 0, (S.hunt.best || 0) - 1, 0); S.best = real;
      if (!D.isEv(S.stage)) { S.stage = ok ? b.stage : real; S.wall = ok && b.wall !== undefined && b.wall < D.EVB - 5000 ? b.wall : -1; S.fails = 0; S.farmWins = 0; if (S.evt) S.evt.back = null; }
      const cap = 200 * D.goldPack(real); if (!(S.gold <= cap)) S.gold = cap;
      if (S.q && S.q.k === 'stage') questNew(S); S.fixed99 = 1; }
    else if (S.q.k === 'hunt' && S.q.base) questNew(S);                              // a hunt task from the old "play N hunts" kind becomes a stage milestone                      // saves from the old task list start the new cycle
    if (!(S.wall >= -1)) S.wall = -1;
    S.round = 1; recalc(S); S.hp = S.st.hp; S.enemies.length = 0; S.shots.length = 0; S.eshots.length = 0; startRound(S); return S;
  }

  // ---------------------------------------------------------------- attract / offline-render replay: the game plays itself
  let cache = null;
  function at(t) {
    const q = Math.min(t, 600), n = Math.round(q / DT);
    if (!cache || cache.steps > n) { const S = create(); Object.assign(S, { autoPlay: true, autoUp: true, autoRank: true, autoQuest: true, autoVault: true }); S.autoCfg.keep = D.TIERS.map(() => false); S.autoCfg.batch = 8; cache = S; }
    while (cache.steps < n) step(cache);
    return cache;
  }
  const spawn = (worldT) => Object.assign(create(), { wt0: worldT });

  root.SIM = { capOf, isleProg, isleSync, tProg, tSync, achVal, prepProg, prepSync, vaultCap, DT, L, VIEW, SHIP, LANES, MUZZLE, bob, muzzle, create, step, at, spawn, cmd, startRound, load, serialize, statsOf, statsWith, cpDelta, sellValue, sellXp,
    odds, rankReq, questState, vaultReward, demoCheck: () => true, outOfPlay: () => false };
  if (typeof module !== 'undefined') module.exports = root.SIM;
})(typeof window !== 'undefined' ? window : globalThis);
