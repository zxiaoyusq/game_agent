// live/ui.js — Chest Captain: the DOM interface (HUD over the battle, the gear panel, popups).
// It reads the sim state every frame (writing the DOM only when a value changed) and talks to the game only through SIM.cmd(S, {...}).
// Pictures come from live/icons.js (SVG); a real PNG in art/gen/ with the matching asset name (window.ARTREAL) replaces its icon.
(function () {
  'use strict';
  const D = DATA, T = D.t, TU = D.TUNE, UI = (window.UI = {}), fmt = D.fmt;
  let S = null, el = {}, cache = {}, lastEv = 0, modalEl = null, modalKind = '', modalTick = null, lastModalTick = 0, lootTm = 0, modalDismiss = true, hintEl = null, hintKey = '';
  const REAL = new Set(window.ARTREAL || []);
  const $ = (s) => document.querySelector(s);
  const A = (n) => 'assets/' + n + (window.__AX || '.png') + '?v=' + (window.__V || 0);                  // cache-busted asset url (the page reloads when art changes)

  const h = (tag, p, ...kids) => {
    const e = document.createElement(tag);
    if (p) for (const k in p) { const v = p[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), (ev) => { try { return v(ev); } catch (er) { console.warn('ui handler', er); } }); else e.setAttribute(k, v); }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const picKeep = new Map();   // every picture the UI asks for keeps one Image loading to the end: a re-drawn window used to drop its <img> mid-load, and CrazyGames counted that cancelled request as a missing file
  // the pictures of the pages behind the bottom tabs (Hunts, Map, Shop, Arena) and the profile, loaded and decoded a few at a time once the game
  // runs: the first opening of a tab no longer waits for the network / the image decoder
  function preloadTabs() {
    const want = (window.ARTREAL || []).filter((n) => /^(bg_hunts|bg_map|hunt_card_|ui_|avatar|league_|rank_|map_)/.test(n) && window.ASSETS && ASSETS[n]);
    let i = 0; const step = () => { if (document.hidden) { setTimeout(step, 2000); return; }
      for (const n of want.slice(i, i + 6)) { const src = keepLoad(A(n)), im = picKeep.get(src); if (im && im.decode) im.decode().catch(() => {}); }
      i += 6; if (i < want.length) setTimeout(step, 350); };
    step();
  }
  const keepLoad = (src) => { if (!picKeep.has(src)) { const im = new Image(); im.decoding = 'async'; im.src = src; picKeep.set(src, im); } return src; };
  const pic = (asset, icon, cls) => { const e = REAL.has(asset) ? h('img', { src: keepLoad(A(asset)), alt: '' }) : ICONS.img(icon); if (cls) e.className = cls; return e; };
  const starCls = (it) => (it && it.s ? ' star' + Math.min(3, it.s) : '');   // a prestige piece: its tile gets the ★ frame (★ gold glow, ★★ double frame, ★★★ shimmering)
  const itemStar = (it) => (it && it.s ? h('i', { class: 'itstar', style: '--sc:' + D.TIERS[it.tier].hi + ';--sg:' + D.TIERS[it.tier].col }, '★'.repeat(it.s)) : '');   // '' not null: DOM append() would print "null" on the tile   // a prestige-chest piece: its ★ in the rarity colour
  const I = (icon, cls) => pic('ui_' + icon, icon, cls);                          // UI icon: SVG, or art/gen/ui_<name>.png once generated
  const coin = (c) => pic('coin', 'coin', c), gem = (c) => pic('gem', 'gem', c), key = (c) => pic('key', 'key', c);
  const itemPic = (slot, c, it) => (it && REAL.has(D.itemArt(it)) ? pic(D.itemArt(it), '', c) : pic('icon_' + D.SLOTS[slot].id, 'item_' + D.SLOTS[slot].id, c));   // per-rarity art of the item's kind, else the slot icon
  const chestPic = (open, c, pk) => (pk ? pkChestPic(open, c) : pic(open ? 'chest_open' : 'chest_closed', open ? 'chest_open' : 'chest_closed', c));
  const pkChestPic = (open, c) => { const pf = D.EVENT.chest || 'pchest', cl = REAL.has(pf + '_closed') ? pf + '_closed' : 'ui_pchest', n = open && REAL.has(pf + '_open') ? pf + '_open' : cl; return REAL.has(n) ? h('img', { src: keepLoad(A(n)), alt: '', class: (c || '') + ' pk' + (open && n === cl ? ' pkopen' : '') }) : chestPic(open, c); };   // the Pumpkin Chest on the chest bar (open: its own art, or the closed one lifted)   // the event's chest (Pumpkin / Frost)
  const pkIdle = () => S.pch > 0;   // Pumpkin Chests waiting: the chest bar shows one
  const rankImg = (r, c) => h('img', { src: REAL.has('rank_' + r) ? keepLoad(A('rank_' + r)) : ICONS.rank(r), class: c || '', alt: '' });
  const SKULL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c-4.7 0-8.3 3.4-8.3 7.9 0 2.6 1.2 4.5 3.1 5.7v2.4c0 .9.7 1.5 1.5 1.5h.9v1.5h1.6V20h2.4v1.5h1.6V20h.9c.8 0 1.5-.6 1.5-1.5v-2.4c1.9-1.2 3.1-3.1 3.1-5.7 0-4.5-3.6-7.9-8.3-7.9z" fill="#fff" stroke="#7a1638" stroke-width="1.6" stroke-linejoin="round"/><ellipse cx="8.6" cy="11.4" rx="2.1" ry="2.4" fill="#7a1638"/><ellipse cx="15.4" cy="11.4" rx="2.1" ry="2.4" fill="#7a1638"/><path d="M12 13.6l-1.3 2.4h2.6z" fill="#7a1638"/></svg>';
  const tstyle = (t) => '--c:' + D.TIERS[t].col + ';--hi:' + D.TIERS[t].hi + ';--lo:' + D.TIERS[t].lo;
  const tierCls = (t) => (t >= 4 ? ' glow' : '') + (t >= 6 ? ' shine' : '') + (t >= 8 ? ' sparkle' : '') + (D.TIERS[t].rainbow ? ' rainbow' : '');
  const upd = (k, v, fn) => { if (cache[k] !== v) { cache[k] = v; fn(v); } };       // touch the DOM only when a value changed
  const cmd = (c) => SIM.cmd(S, c);
  const rewardIcon = (r) => (r.gems ? gem() : r.gold ? coin() : key());
  const rewardAmt = (r) => '+' + fmt(r.gems || r.gold || r.keys || 0);

  // ---------------------------------------------------------------- ads (CrazyGames SDK through CG): rewarded buttons in menus, a midgame ad after a boss or every ~10 min
  const adsLeft = (what) => D.AD_LIM[what] - (S.shop.bought['ad_' + what] || 0);
  // the ad icon: the letters AD in red
  const adIc = () => h('i', { class: 'adic' }, 'AD');
  function watchAd(fn) {   // the reward only when the ad was watched to the end; an error / no fill gives nothing
    if (CG.adBusy) return; CG.ad('rewarded').then((ok) => { if (ok) fn(); else toast(T('ad.fail'), 'bad', 'clock'); });
  }
  function adBtn(label, fn, cls) {   // with an adblocker the button stays, greyed, with a short note (no popup)
    if (!CG.adsOk()) return h('button', { class: 'btn dark adbtn off ' + (cls || ''), disabled: 'disabled' }, h('span', {}, T('ad.off')));
    return h('button', { class: 'btn blue adbtn ' + (cls || ''), onclick: () => watchAd(fn) }, adIc(), h('span', {}, label));
  }
  function adGo(what, fn, icon, cls) {   // out of tries / tickets: the Enter button turns blue, "ticket ×1  ▶ (2/2)"; null when no ad is left today
    const n = adsLeft(what); if (n <= 0 || !CG.adsOk()) return null;
    return h('button', { class: 'btn blue adgo ' + (cls || ''), onclick: (e) => { e.stopPropagation(); watchAd(fn); } },
      adIc(), h('div', { class: 'adgo1' }, icon, h('b', {}, '×1')), h('small', { class: 'adgo2' }, '(' + n + '/' + D.AD_LIM[what] + ')'));
  }
  // a battle ends (won or lost): "Boss defeated!" / "Ship sunk!" over the middle of the whole screen (dimmed, no taps), then a midgame ad
  // may follow while the screen stays locked (CrazyGames keeps its own 3-minute cap). No ad while a menu or a reward window is open.
  let winN = 0;
  let midNext = 0;   // after a refused request (cooldown / no fill): wait a minute before asking again
  function breakAd(win, stage) {
    winN++;   // battles ended (won or lost) since the last midgame ad that really played
    const now = performance.now(), busyUI = (modalKind && modalKind !== 'compare') || paneOpen() || S.hunt.on || S.arenaOn || document.querySelector('.gotov');
    const adOk = winN >= D.MID_EVERY && window.CG && now - CG.lastAd >= D.MID_GAP * 1000 && now - CG.lastMid >= D.MID_MIN * 1000 && now - CG.lastRw >= D.MID_AFTER_RW * 1000 && now >= midNext && !busyUI && window.CG && CG.ready && CG.adsOk() && !CG.adBusy;   // due but a menu is open: it waits for the next battle's end (never skipped)
    const title = T(win ? 'ban.boss' : 'ban.lose'), sub = win ? T('ban.clear', { s: D.stageName(stage) }) : T('ban.loseSub');
    if (window.AUDIO) AUDIO.sfx(win ? 'clear' : 'error');
    if (!adOk) { banner(title, (win ? 'gold' : 'bad') + ' res', sub); return; }   // a battle with no ad: the banner in the middle of the battle, nothing is blocked
    bannerUntil = performance.now() + 1900;   // the ad battle: the whole screen is covered, "Ad break" under the title, then the ad
    const ov = h('div', { class: 'bigban ' + (win ? 'win' : 'lose') }, h('div', { class: 'bbin' }, h('b', {}, title), h('small', {}, sub), h('em', { class: 'bbad' }, T('ban.adBreak'))));
    document.querySelectorAll('.bigban').forEach((e) => e.remove()); $('#app').append(ov);
    const done = () => { ov.classList.add('gone'); setTimeout(() => ov.remove(), 250); };
    setTimeout(() => { if (S.opening || CG.adBusy) { done(); return; } ov.classList.add('dim');
      CG.ad('midgame').then(() => { if (CG.lastStarted) winN = 0; else midNext = performance.now() + 60000; done(); }, done); }, 1700);   // the count restarts only when an ad really played
  }



  // ---------------------------------------------------------------- the limited event: the centre tab opens its worlds and the time left
  const PUMPKIN = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 22 L32 10 L52 22 Z" fill="#2a2140" stroke="#10243a" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="17" r="3.2" fill="#f2c14e" stroke="#10243a" stroke-width="1.5"/><ellipse cx="32" cy="40" rx="25" ry="20" fill="#ff8a1f" stroke="#10243a" stroke-width="3"/><path d="M22 22 Q18 40 22 58 M42 22 Q46 40 42 58" fill="none" stroke="#d9620b" stroke-width="2.5"/><path d="M19 35 L26 31 L27 38 Z M45 35 L38 31 L37 38 Z" fill="#ffe27a" stroke="#10243a" stroke-width="2" stroke-linejoin="round"/><path d="M20 45 Q32 55 44 45 L40 47 L37 44 L34 48 L30 44 L27 48 L24 44 Z" fill="#ffe27a" stroke="#10243a" stroke-width="2" stroke-linejoin="round"/><path d="M41 31 L49 29" stroke="#10243a" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="25" cy="31" rx="7" ry="2" fill="#10243a" transform="rotate(-25 25 31)"/></svg>';
  const evIcon = (cls, icon) => { const ic = icon || D.EVENT.icon; if (ic !== 'ui_event_pumpkin' && REAL.has(ic)) return pic(ic, '', cls); if (REAL.has('ui_event_pumpkin')) return I('event_pumpkin', cls); const e = h('i', { class: 'evpk ' + (cls || '') }); e.innerHTML = PUMPKIN; return e; };   // the drawn icon once it exists, else a vector pumpkin
  const CANDY = '<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M10 12 L2 5 L3 19 Z M30 12 L38 5 L37 19 Z" fill="#ff8a1f" stroke="#10243a" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="12" r="9" fill="#ffb054" stroke="#10243a" stroke-width="2.4"/><path d="M14 8 Q20 14 26 8 M13 14 Q20 20 27 14" fill="none" stroke="#6b3fa0" stroke-width="2.4"/><circle cx="17" cy="8" r="1.8" fill="#fff"/></svg>';
  const candyIc = () => { const cu = 'ui_' + D.EVENT.cur; if (REAL.has(cu)) return h('i', { class: 'candy' }, pic(cu, '')); if (REAL.has('ui_candy')) return h('i', { class: 'candy' }, I('candy')); const e = h('i', { class: 'candy' }); e.innerHTML = CANDY; return e; };   // the event's currency: a wrapped candy   // the event's currency (candy / gingerbread)
  // ---------------------------------------------------------------- after Halloween: the winter teaser and "Winter preparations" (daily tasks → snowflakes → gifts)
  const SNOW = '<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="#10243a" stroke-width="7" stroke-linecap="round"><path d="M24 4v40M6.7 14l34.6 20M6.7 34l34.6-20"/></g><g stroke="#bfe9ff" stroke-width="3.6" stroke-linecap="round" fill="none"><path d="M24 4v40M6.7 14l34.6 20M6.7 34l34.6-20"/><path d="M18 8l6 5 6-5M18 40l6-5 6 5M7 21l8-1-3-7M41 27l-8 1 3 7M7 27l8 1-3 7M41 21l-8-1 3-7"/></g><circle cx="24" cy="24" r="4.5" fill="#fff" stroke="#10243a" stroke-width="2"/></svg>';
  const snowIc = (cls) => { if (REAL.has('ui_snow')) return I('snow', cls); const e = h('i', { class: 'snowic ' + (cls || '') }); e.innerHTML = SNOW; return e; };
  const prepReady = () => { if (!D.prepOn(NOW())) return false; SIM.prepSync(S); const P = S.prep; return D.PREP_TASKS.some((t, i) => !P.got.includes(i) && SIM.prepProg(S, i) >= t.n) || D.PREP_MS.some((m, i) => !P.ms.includes(i) && P.sn >= m.n); };
  const pRw = (r) => { const ks = Object.keys(r); return h('span', { class: 'prw' }, ks.map((k) => h('span', { class: 'prw1' }, k === 'gold' ? coin() : k === 'gems' ? gem() : k === 'keys' ? key() : ticket(), h('b', {}, k === 'gold' ? fmt(Math.round(D.goldPack(S.best) * r[k])) : fmt(r[k]))))); };
  function openPrep() {
    cmd({ k: 'prepSync' }); const P = S.prep, left = h('b', { class: 'evcd' }), day = h('small', { class: 'pday' });
    const tic = { kills: () => I('swords'), opened: () => key(), wins: () => I('star'), sold: () => coin(), ads: () => (REAL.has('ui_speed') ? I('speed') : adIc()) };
    const rows = D.PREP_TASKS.map((t, i) => { const v = SIM.prepProg(S, i), done = P.got.includes(i), can = !done && v >= t.n;
      return h('div', { class: 'prow' + (done ? ' done' : can ? ' can' : '') }, h('div', { class: 'pic' }, tic[t.k]()),
        h('div', { class: 'pmid' }, h('p', {}, T('prep.t.' + t.k, { n: fmt(t.n) })), h('div', { class: 'pbar' }, h('i', { style: 'width:' + Math.round(100 * v / t.n) + '%' }), h('span', {}, fmt(v) + ' / ' + fmt(t.n)))),
        done ? h('i', { class: 'pok' }, I('check')) : h('button', { class: 'btn ' + (can ? 'green' : 'dark') + ' pclaim', disabled: can ? null : 'disabled', onclick: () => { const r = cmd({ k: 'prepClaim', i, now: NOW() }); if (r.ok) { openPrep(); showGot(Object.keys(r.r).map((k) => [k === 'gold' ? coin() : k === 'gems' ? gem() : key(), r.r[k], k]).concat([[snowIc(), 1, 'snow']])); } } }, pRw(t.rw))); });
    const top = D.PREP_MS[D.PREP_MS.length - 1].n;
    const ms = D.PREP_MS.map((m, i) => { const got = P.ms.includes(i), can = !got && P.sn >= m.n;
      return h('button', { class: 'pms' + (got ? ' got' : can ? ' can' : ''), style: 'left:' + (100 * m.n / top) + '%', onclick: () => { if (!can) { toast(T('prep.need', { n: m.n }), '', snowIc()); return; } const r = cmd({ k: 'prepMs', i }); if (r.ok) { openPrep(); showGot(Object.keys(r.r).map((k) => [k === 'gold' ? coin() : k === 'gems' ? gem() : k === 'hunt' ? ticket() : key(), r.r[k], k])); } } },
        h('div', { class: 'pmsg' }, got ? I('check') : pRw(m.rw)), h('small', {}, String(m.n))); });
    const track = h('div', { class: 'ptrack' }, h('div', { class: 'ptbar' }, h('i', { style: 'width:' + Math.min(100, 100 * P.sn / top) + '%' })), ms);
    const bpLeft = bpReady() ? h('button', { class: 'btn purple evbpgo', onclick: () => openBP() }, evIcon(''), h('span', {}, T('bp.title')), h('div', { class: 'hdot' }, '!')) : null;   // Halloween gifts not taken yet
    const tick = () => { left.textContent = ARENA.fmtLeft(Math.max(0, D.PREP.end - NOW())); day.textContent = T('prep.daily', { t: untilMidnight() }); if (!D.prepOn(NOW())) closeModal(); };
    showModal('prep', h('div', { class: 'card evcard prepcard' }, xBtn(), h('div', { class: 'evhead' }, snowIc('evbig'), h('h2', {}, T('prep.title'))),
      h('div', { class: 'evtime' }, I('clock'), h('span', {}, T('prep.ends')), left), h('p', { class: 'psub' }, T('prep.sub')),
      h('div', { class: 'psn' }, snowIc(), h('b', {}, String(P.sn)), h('span', {}, T('prep.sn'))), track, day, h('div', { class: 'prows' }, rows), bpLeft), { tick, full: true });
    tick();
  }
  // the battle pass: 60 levels moved by the candy collected; each level is a gift, taken all at once
  const bpTaken = (i) => (S.evt.tk || []).includes(i), bpReady = () => { const n = D.bpLevel(S.evt.tot); for (let i = 0; i < n; i++) if (!bpTaken(i)) return true; return false; };
  const pchestPic = (c) => (D.EVENT.chest !== 'pchest' && REAL.has(D.EVENT.chest + '_closed') ? pic(D.EVENT.chest + '_closed', '', c) : REAL.has('ui_pchest') ? I('pchest', c) : h('i', { class: 'pchest ' + (c || '') }, chestPic(false), evIcon('')));   // the Pumpkin Chest (a chest with a pumpkin until its icon is drawn)
  const skinPic = (id, c) => { const [pt, set] = String(id).split(':'), n = 'ship_' + pt + '_skin_' + set;   // a part skin's own picture, or the skins icon until it is drawn
    return REAL.has(n) ? h('i', { class: 'skinph ' + (c || '') }, h('img', { src: keepLoad(A(n)), alt: '' })) : h('i', { class: 'skinph ' + (c || '') }, REAL.has('ui_skins') ? I('skins') : I('flag')); };
  const bpName = (w) => { const k = Object.keys(w)[0]; return k === 'skin' ? T('sk.p.' + w.skin.split(':')[0]) + ' · ' + T('sk.s.' + w.skin.split(':')[1]) : T('bp.n.' + k); };
  const bpChip = (w, cls) => { const k = Object.keys(w)[0], n = w[k], c = 'rtile bpt ' + (cls || '');   // the gift as a reward tile (an avatar / frame / chest / skin as itself)
    if (k === 'av') return h('div', { class: c + ' av' }, avatarPic('', n)); if (k === 'frame') return h('div', { class: c + ' fr' }, framedAv('frprev', n));
    if (k === 'pchest') return h('div', { class: c + ' pc' }, pchestPic()); if (k === 'skin') return h('div', { class: c + ' sk' }, skinPic(n));
    const ic = { keys: key, gold: coin, gems: gem, hunt: ticket, skip: () => I('skip') }[k]();
    return h('div', { class: c }, ic, h('b', {}, k === 'gold' ? fmt(Math.round(D.goldPack(S.best) * n)) : String(n))); };
  function openBP() {   // a showcase of the next big gift, the candy-cane bar, a strip of 60 gift cards
    const lv = D.bpLevel(S.evt.tot), prev = lv ? D.bpNeed(lv - 1) : 0, next = lv < D.BP_N ? D.bpNeed(lv) : prev, pct = lv >= D.BP_N ? 100 : Math.max(3, Math.round(100 * (S.evt.tot - prev) / (next - prev)));
    let hi = D.BP_RW.findIndex((_, i) => D.bpBig(i) && i >= lv); if (hi < 0) hi = D.BP_N - 1;
    const hw = D.BP_RW[hi], hero = h('div', { class: 'bphero' }, h('div', { class: 'bphglow' }), bpChip(hw, 'bphpic'),
      h('div', { class: 'bphtxt' }, h('small', {}, T('bp.goal', { n: hi + 1 })), h('b', {}, bpName(hw)), h('span', {}, hi >= lv ? T('bp.left', { n: hi + 1 - lv }) : T('bp.ready'))));
    const cards = D.BP_RW.map((w, i) => { const st = bpTaken(i) ? 'taken' : i < lv ? 'ready' : 'lock';
      return h('div', { class: 'bpcardi ' + st + (D.bpBig(i) ? ' big' : ''), onclick: st === 'ready' ? () => { if (cmd({ k: 'bpClaim', i }).ok) openBP(); } : null },
        h('div', { class: 'bpn' }, String(i + 1)), bpChip(w),
        h('div', { class: 'bpst' }, st === 'taken' ? h('i', { class: 'bpok' }, I('check')) : st === 'ready' ? h('span', { class: 'bprd' }, T('bp.take')) : h('i', { class: 'bplk' }, I('lock')))); });
    const strip = h('div', { class: 'bpstrip' }, cards);
    const claim = h('button', { class: 'btn green bpclaim', disabled: bpReady() ? null : 'disabled', onclick: () => { if (cmd({ k: 'bpClaim' }).ok) openBP(); } }, T('bp.claim'));
    const sx = modalKind === 'bp' && modalEl && modalEl.querySelector('.bpstrip') ? modalEl.querySelector('.bpstrip').scrollLeft : -1;   // re-drawn after a claim: stay where the player was
    showModal('bp', h('div', { class: 'card bpcard v3' }, xBtn(), h('h2', {}, T('bp.title')), hero,
      h('div', { class: 'bphead' }, h('div', { class: 'bpbig' }, h('small', {}, T('bp.lv')), h('b', {}, String(lv))),
        h('div', { class: 'bpprog' }, h('div', { class: 'bpbar' }, h('i', { style: 'width:' + pct + '%' }), h('span', {}, fmt(S.evt.tot) + (lv < D.BP_N ? ' / ' + fmt(next) : ''))),
          h('div', { class: 'bpsub' }, candyIc(), h('span', {}, lv < D.BP_N ? T('bp.next', { n: fmt(next - S.evt.tot) }) : T('bp.max'))))),
      h('div', { class: 'bpwhere' }, T('bp.where')),   // where candy comes from
      strip, claim), { full: true });
    if (sx >= 0) strip.scrollLeft = sx; else requestAnimationFrame(() => { const c = strip.children[Math.max(0, D.BP_RW.findIndex((_, i) => !bpTaken(i)))]; if (c) strip.scrollLeft = c.offsetLeft - strip.offsetLeft - 8; });   // open at the first gift not taken
  }
  // ship skins, part by part: the left-side button under What's new; each part shows its rarity look or a skin
  // the skins wardrobe: a bottom sheet over the live ship (the ship above shows the look being tried on), a tab per ship part,
  // rarity tiles (event skins first, then every rarity opened so far), and a detail bar with the bonus and Equip
  let skTab = 'hull', skSel = null, skSame = '';
  const SK_SLOT = { cannon: 0, sail: 1, hull: 2, flag: 7 }, SK_BI = { atk: 'swords', hp: 'power', def: 'power', gold: 'sack' };
  function openSkins(pt) {
    if (pt && pt !== skTab) { skTab = pt; skSel = null; } else if (!pt && !modalEl) skSel = null; pt = skTab;
    const own = S.prof.skins || [], sk = S.prof.sk || {}, cur = sk[pt] || '', top = S.prof.tmax || 0, it = S.equip[SK_SLOT[pt]];
    const partImg = (p, v) => { const n = !v ? 'ship_' + p + '_' + ((S.equip[SK_SLOT[p]] || {}).tier || 0) : /^t\d+$/.test(v) ? 'ship_' + p + '_' + v.slice(1) : 'ship_' + p + '_skin_' + v;
      return REAL.has(n) ? h('img', { src: keepLoad(A(n)), alt: '', draggable: 'false' }) : I('flag'); };
    const bonTxt = (o) => Object.keys(o).map((k) => '+' + o[k] + '% ' + T('sk.b.' + k)).join(' · ');
    // every look of this part: { v, name, col, ok, ev, lock, bon }
    const looks = [{ v: '', name: T('sk.auto'), col: it ? D.TIERS[it.tier].col : '#9aa3ad', ok: true, info: T('sk.autoS') }];
    for (const set of D.SKIN_SETS) { const id = pt + ':' + set, b = (D.SKIN_BONUS[set] || {})[pt];
      looks.push({ v: set, name: T('sk.s.' + set), col: '#ff8a2a', ok: own.includes(id), ev: true, bon: b, info: b ? bonTxt(b) : '', lock: T('sk.lock', { n: D.skinFrom(id) }) }); }
    for (let t = 0; t < D.NT; t++) looks.push({ v: 't' + t, name: T('tier.' + t), col: D.TIERS[t].col, ok: t <= top, rb: !!D.TIERS[t].rainbow, info: T('sk.tier'), lock: T('sk.tlock') });
    const sel = looks.find((l) => l.v === (skSel === null ? cur : skSel)) || looks[0];
    window.SKPREV = sel.v === cur ? null : { pt, v: sel.ok ? sel.v : '' };   // try it on: the ship above shows the selected look until Equip / close (a locked one: the gear's own look)
    const pick = (l) => { skSel = l.v; openSkins(); };
    const tile = (l) => h('button', { class: 'sktile' + (l.ev ? ' ev' : '') + (l.rb ? ' rb' : '') + (l.ok ? '' : ' lock') + (l === sel ? ' sel' : '') + (l.v === cur ? ' worn' : ''), style: '--tc:' + l.col, onclick: () => pick(l) },
      h('span', { class: 'skimg' }, partImg(pt, l.v)), l.ev ? h('em', { class: 'skrib' }, T('sk.evt')) : null,
      l.bon ? h('span', { class: 'skbadge' }, '+' + Object.values(l.bon)[0] + '%') : null,
      h('span', { class: 'sknm' }, l.name), l.v === cur ? h('i', { class: 'skchk' }, I('check')) : null, l.ok ? null : h('i', { class: 'sklock' }, I('lock')));
    const nOk = looks.filter((l) => l.ok).length, tb = D.skinBonus(own);
    const tot = ['atk', 'hp', 'def', 'gold'].filter((k) => tb[k]).map((k) => h('span', { class: 'skbc' }, I(SK_BI[k]), '+' + tb[k] + '%'));
    const btn = sel.v === cur ? h('button', { class: 'skeq done', disabled: true }, I('check'), T('sk.on'))
      : sel.ok ? h('button', { class: 'skeq', onclick: () => { if (cmd({ k: 'prof', p: { sk: Object.assign({}, sk, { [pt]: sel.v }) } }).ok) { skSel = null; openSkins(); } } }, T('sk.use'))
      : h('button', { class: 'skeq lockb', onclick: () => toast(sel.lock, '', 'lock') }, I('lock'), T('sk.locked'));
    const sheet = h('div', { class: 'card sksheet' },
      h('div', { class: 'skhead' }, h('h2', {}, T('sk.title')), h('button', { class: 'skx', onclick: closeModal }, I('close'))),
      h('div', { class: 'sktabs2' }, D.SKIN_PARTS.map((p) => h('button', { class: 'skt' + (p === pt ? ' on' : ''), onclick: () => openSkins(p) }, h('span', { class: 'sktimg' }, partImg(p, sk[p] || '')), h('b', {}, T('sk.p.' + p))))),
      h('div', { class: 'skcount' }, h('span', {}, T('sk.got', { n: nOk, m: looks.length })), h('div', { class: 'skbons', title: T('sk.bon') }, tot.length ? tot : null)),
      h('div', { class: 'skgrid2 skp-' + pt }, looks.map(tile)),
      h('div', { class: 'skdet skp-' + pt, style: '--tc:' + sel.col }, h('span', { class: 'skdimg' + (sel.ok ? '' : ' lock') }, partImg(pt, sel.v)),
        h('div', { class: 'skdtx' }, h('b', {}, sel.name), h('small', {}, sel.ok ? sel.info || '' : sel.lock)), btn));
    const g0 = modalEl && modalKind === 'skins' && modalEl.querySelector('.skgrid2'), y = g0 && skSame === pt ? g0.scrollTop : 0; skSame = pt;   // re-drawn: keep the grid where it was scrolled
    showModal('skins', sheet, { full: true });
    if (modalEl) { modalEl.classList.add('skmodal'); const g = modalEl.querySelector('.skgrid2'); if (g) g.scrollTop = y; }
  }




  // ---------------------------------------------------------------- notifications (glass pills under the voyage box) and banners
  function toast(text, cls, icon) {
    if ((cls === 'bad' || icon === 'lock') && window.AUDIO) AUDIO.sfx('error');            // every refusal (locked, not enough, sold out…) sounds the same
    const box = $('#toasts'); if (!box) return;
    const ic = typeof icon === 'string' ? I(icon) : icon;
    const t = h('div', { class: 'toast ' + (cls || '') }, ic || null, h('span', {}, text));
    box.replaceChildren(t);                                                         // one notice at a time: a new one replaces the last
    setTimeout(() => t.remove(), 2900);
  }
  let parkedId = -1;                                                                 // the chest item whose compare window was tucked away (park)
  let huntGot = null, isleBack = false;                                                                 // hunt reward waiting for the fade-in after the fight
  function fadeIn(e) {
    const f = $('#fade'); if (!f) return;
    f.innerHTML = ''; if (e.kind === 'arena' && S.arenaOn) f.append(h('small', {}, T('ar.title')), h('b', {}, 'VS ' + S.arenaOn.opp.name));   // into an arena duel: who the rival is
    else if (e.kind === 'arenaBack') f.append(h('small', {}, D.locName(e.stage) + ' · ' + D.diffName(D.diff(e.stage))), h('b', {}, T('hud.battle') + ' ' + D.stageName(e.stage)));
    else if (e.hunt) f.append(h('small', {}, T(D.huntDef(e.hh).name)), h('b', {}, T('hunt.stage', { s: D.huntName(e.hunt) })));   // into a hunt: the hunt's name instead of the battle's
    else f.append(h('small', {}, D.locName(e.stage) + ' · ' + D.diffName(D.diff(e.stage))), h('b', {}, T('hud.battle') + ' ' + D.stageName(e.stage)));
    f.style.setProperty('--fd', TU.fadeT + 's'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); $('#battle').classList.add('fading');
    clearTimeout(fadeIn.t); fadeIn.t = setTimeout(() => { f.classList.remove('on'); $('#battle').classList.remove('fading'); if (isleBack && !S.hunt.on) { isleBack = false; openIsle('map'); } if (huntGot) { const g = huntGot; huntGot = null; showGot(g); } }, TU.fadeT * 1000 + 450);
  }
  // "Power +452": a dark band across the battle with the power icon and the gain, little green arrows float up; gains close together add up
  let lastCp = null, cpEl = null, cpSum = 0, cpTm = 0;
  function showCp(d) {
    const box = $('#battle'); if (!box || !d) return;
    if (cpEl && cpEl.isConnected && (cpSum + d < 0) !== (cpSum < 0) && cpSum !== 0) { cpEl.remove(); cpEl = null; }   // the sign flipped: a fresh band
    if (!cpEl || !cpEl.isConnected) { cpSum = 0; cpEl = h('div', { class: 'cpup' }, I('power', 'cpi'), h('b'), h('div', { class: 'cpar' }, Array.from({ length: 7 }, (_, i) => h('i', { style: `left:${8 + i * 13}%;animation-delay:${(i * 0.13) % 0.6}s` })))); box.append(cpEl); }
    cpSum += d; cpEl.classList.toggle('down', cpSum < 0); cpEl.querySelector('b').textContent = (cpSum < 0 ? '−' : '+') + fmt(Math.abs(cpSum));
    cpEl.classList.remove('bump'); void cpEl.offsetWidth; cpEl.classList.add('bump', 'on');
    clearTimeout(cpTm); cpTm = setTimeout(() => { const e = cpEl; if (!e) return; e.classList.add('out'); setTimeout(() => e.remove(), 400); cpEl = null; }, 1700);
  }
  const HAND = '<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M14 4c2.2 0 4 1.8 4 4v14l2-.4c1.8-.3 3.4.8 3.7 2.5l.1.3 1.4-.2c1.7-.2 3.3.9 3.6 2.6l1.3-.1c1.9-.1 3.5 1.3 3.6 3.2l.3 6.2c.3 6.6-4.8 12-11.4 12h-3c-4 0-7.6-2.2-9.5-5.7L4.6 31.6c-.9-1.7-.3-3.8 1.4-4.7 1.5-.8 3.4-.4 4.4.9l-.4.4V8c0-2.2 1.8-4 4-4z" fill="#ffd9b8" stroke="#141820" stroke-width="2.4" stroke-linejoin="round"/></svg>';
  function banner(text, cls, sub) { const b = h('div', { class: 'banner ' + (cls || '') }, h('span', {}, text), sub ? h('small', {}, sub) : null); $('#battle').append(b);
    const fit = () => { const sp = b.firstChild, room = b.clientWidth * 0.82; if (sp.offsetWidth > room) b.style.fontSize = (parseFloat(getComputedStyle(b).fontSize) * room / sp.offsetWidth) + 'px'; };   // long words (other languages) shrink to fit, never cut at the edges
    fit(); requestAnimationFrame(fit); setTimeout(fit, 60);
    setTimeout(() => b.remove(), 1900); }

  // ---------------------------------------------------------------- popups live inside the panel, so the battle stays visible above
  function closeModal(instant) {
    window.SKPREV = null; if (!modalEl) return; const m = modalEl; modalEl = null; modalKind = ''; modalTick = null;   // (SKPREV: the skins window's try-on look)
    if (instant === true) { m.remove(); return; }                                    // (a ✕ button passes its click event here: that must still animate)
    m.classList.add('closing'); setTimeout(() => m.remove(), 180);                   // the card shrinks and fades, the backdrop fades
  }
  function showModal(kind, card, o) {
    o = o || {};
    if (S && S.pending && kind !== 'compare' && S.pending.id !== parkedId) park(true);   // an unresolved chest item is tucked away over the chest (tap it to decide later): it never blocks another window
    modalDismiss = o.dismiss !== false; modalTick = o.tick || null;
    if (modalEl && modalKind === kind) {                                             // the same popup re-drawn (tabs, language, timers): swap its card in place, no close/open animation
      card.style.animation = 'none'; modalEl.replaceChildren(card); return true;
    }
    closeModal(); modalKind = kind;
    modalEl = h('div', { class: 'modal full' + (kind === 'compare' ? ' see' : ''), onclick: (e) => { if (e.target !== modalEl) return; if (kind === 'compare' && S.pending) park(); else if (modalDismiss) closeModal(); } }, card);
    $('#app').append(modalEl); return true;                                          // every popup is centred on the whole game screen
  }
  const xBtn = () => h('button', { class: 'x', onclick: closeModal }, I('close'));
  // a purchase over 100 gems asks first: "Spend 380 gems on Pile of keys?" (back: what to reopen on Cancel, e.g. the upgrade window)
  function askGems(n, what, ok, back) {
    const no = () => { closeModal(); if (back) setTimeout(back, 200); };
    showModal('askgems', h('div', { class: 'card askg' }, h('h2', {}, T('buy.t')), h('div', { class: 'askgn' }, gem(), h('b', {}, fmt(n))), h('div', { class: 'askgq' }, T('buy.q', { n: fmt(n), what })),
      h('div', { class: 'btns' }, h('button', { class: 'btn dark', onclick: no }, T('buy.no')), h('button', { class: 'btn gold rec', onclick: () => { closeModal(); ok(); if (back) setTimeout(back, 200); } }, T('buy.yes')))), { full: true });
  }

  // ---------------------------------------------------------------- item cards + compare
  const delta = (d) => (d === 0 ? null : h('i', { class: d > 0 ? 'up' : 'dn' }, (d > 0 ? '▲ ' : '▼ ') + fmt(Math.abs(d))));
  function itemCard(it, other, cls) {                       // other: item to diff against (null = empty slot, undefined = no diff)
    const rows = ['atk', 'hp', 'def', 'spd'].map((k, i) => h('div', { class: 'row' }, h('span', { class: 'k' }, T('st.' + k)), h('b', {}, fmt(it.st[i])), other === undefined ? null : delta(it.st[i] - (other ? other.st[i] : 0))));
    const af = it.af.map((a) => h('div', { class: 'row aff' }, h('span', { class: 'k' }, T('af.' + a.id)), h('b', {}, '+' + a.v + '%')));
    return h('div', { class: 'icard ' + (cls || '') + (D.TIERS[it.tier].rainbow ? ' rainbow' : ''), style: tstyle(it.tier) },
      h('div', { class: 'ic' + (it.tier >= 6 ? ' shine' : '') + (it.tier >= 8 ? ' sparkle' : '') }, itemPic(it.slot, null, it)),
      h('div', {}, h('div', { class: 'nm' }, h('span', {}, D.itemName(it)), h('small', {}, T('item.lv', { n: it.lvl }))), h('div', { class: 'rows' }, rows, af)));
  }
  // compare popup like the reference: two dark rows (current / new) = tile + name + stats | affixes, then SELL / EQUIP
  function cmpRow(it, other, isNew, d) {
    if (!it) return h('div', { class: 'crow empty' }, h('div', { class: 'ctile' }, h('div', { class: 'ic empty' }), h('em', { class: 'tag' }, T('cmp.cur'))), h('div', { class: 'cnone' }, T('cmp.empty')));
    const arrow = (v) => (other === undefined || v === 0 ? null : h('i', { class: v > 0 ? 'up' : 'dn' }, v > 0 ? '▲' : '▼'));
    const rows = ['atk', 'hp', 'def', 'spd'].map((k, i) => h('div', { class: 'srow' }, h('span', {}, T('st.' + k)), h('b', {}, fmt(it.st[i])), arrow(it.st[i] - (other ? other.st[i] : 0))));
    const af = it.af.map((a) => h('div', { class: 'srow' }, h('span', {}, T('af.' + a.id)), h('b', {}, a.v + '%')));
    return h('div', { class: 'crow' + (isNew ? ' new' : ''), style: tstyle(it.tier) },
      h('div', { class: 'ctile' }, h('div', { class: 'ic' + tierCls(it.tier) + starCls(it) }, itemPic(it.slot, null, it), h('span', { class: 'lvt' }, T('item.lv', { n: it.lvl }))), h('em', { class: 'tag' + (isNew && it.id === offId ? ' off' : '') }, isNew ? T(it.id === offId ? 'cmp.off' : 'cmp.new') : T('cmp.cur'))),
      h('div', { class: 'cbody' },
        h('div', { class: 'cname' }, h('span', {}, '[' + T('tier.' + it.tier) + '] ' + D.itemName(it)),
          isNew ? h('b', { class: 'cpd ' + (d > 0 ? 'up' : d < 0 ? 'dn' : '') }, I('power'), (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d))) : null),
        h('div', { class: 'cstats' }, h('div', { class: 'cmain' }, rows), h('div', { class: 'caff' }, af))));
  }
  // "sell it anyway?" right inside the compare card (another window would tuck the item away)
  function sellAsk(card, d) {
    if (card.querySelector('.sask')) return;
    const box = h('div', { class: 'sask' }, h('div', { class: 'sabox' }, h('b', {}, T('cmp.askT')), h('p', {}, T('cmp.askTx', { n: fmt(d) })),
      h('div', { class: 'sabtns' }, h('button', { class: 'btn dark', onclick: () => box.remove() }, T('set.cancel')), h('button', { class: 'btn red', onclick: () => resolve(false) }, T('cmp.sell')))));
    card.append(box);
  }
  function openCompare(it) {
    const cur = S.equip[it.slot], d = SIM.cpDelta(S, it);
    const tip = S.best < D.EXTRA_UNLOCK ? h('div', { class: 'cmphint' }, T(cur && offId === it.id ? 'gd.cmpSell' : cur ? 'gd.cmpNew' : 'gd.cmpFirst').split(/(?<=[.!。])\s+/).map((x) => h('span', {}, x))) : null;   // until battle 1-10: what the two rows and the buttons mean
    const card = h('div', { class: 'card cmp2' }, cmpRow(cur, undefined, false, 0), cmpRow(it, cur || null, true, d), tip,
      h('div', { class: 'btns' },
        h('button', { class: 'btn red big' + (d > 0 ? '' : ' rec'), onclick: () => (d > 0 ? sellAsk(card, d) : resolve(false)) }, h('span', {}, T('cmp.sell'))),   // a piece that would make the ship stronger: ask first
        h('button', { class: 'btn blue big' + (d > 0 ? ' rec' : ''), onclick: () => (cur ? swap() : resolve(true)) }, h('span', {}, T(cur ? 'cmp.swap' : 'cmp.equip')))));
    showModal('compare', card, { dismiss: false });
  }
  // a tap beside the compare window tucks it away: the item keeps hanging over the chest, a tap on it (or the chest) brings the window back
  function park(instant) {
    parkedId = S.pending.id; closeModal(instant);
    if (!el.loot.querySelector('.lt[data-id="' + S.pending.id + '"]')) lootIn({ items: [S.pending] });   // (after a reload nothing hangs there yet)
  }
  // the tile over the chest follows a REPLACE: it now shows the piece that came off
  function lootSwap(oldId, it) {
    const t = el.loot.querySelector('.lt[data-id="' + oldId + '"]'); if (!t) return;
    const x = t.style.getPropertyValue('--x'), y = t.style.getPropertyValue('--y');
    t.dataset.id = it.id; t.className = 'lt' + tierCls(it.tier) + starCls(it); t.style.cssText = tstyle(it.tier); t.style.setProperty('--x', x); t.style.setProperty('--y', y);
    t.replaceChildren(itemPic(it.slot, null, it), h('span', { class: 'lvt' }, T('item.lv', { n: it.lvl })));
    t.classList.remove('swapin'); void t.offsetWidth; t.classList.add('swapin');
  }
  // REPLACE: the new piece goes on, the old one stays in hand in this same window (sell it, or swap back); nothing is sold until SELL
  let offId = -1;   // the piece that just came off the ship (after REPLACE it is the one offered, not a new drop)
  function swap() {
    if (!S.pending) { closeModal(); return; }
    const slot = S.pending.slot, newId = S.pending.id; if (!cmd({ k: 'swap' }).ok) return;
    lootSwap(newId, S.pending); offId = S.pending.id;
    if (S.tut <= 1) cmd({ k: 'tut', n: 2 });
    const b = el.slots[slot]; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); cache.inv = -1;
    openCompare(S.pending);
  }
  function resolve(equip) {
    if (!S.pending) { closeModal(); return; }
    const slot = S.pending.slot, id = S.pending.id, r = cmd({ k: equip ? 'equip' : 'sell' });
    if (r.ok) {
      if (equip && S.tut <= 1) cmd({ k: 'tut', n: 2 });
      if (equip) { const b = el.slots[slot]; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    }
    closeModal(); lootOut(id, equip ? 'equip' : 'sell'); cache.inv = -1;
  }
  // ---------------------------------------------------------------- Figurehead (level 15) and Captain (level 30): 30 levels × 10 stars, fed with pearls / pirate tokens from the hunts
  const SLOT_ORDER = [0, 1, 2, 3, 5, 4, 6, 7, 8, 9, 10, 11];                         // grid order: the Figurehead ends the top row, the Captain the bottom one
  const spArtOk = (n) => REAL.has(n) || !!(window.ASSETS && ASSETS[n]);
  function spPic(id, L, cls) {
    let n = D.spArt(id, L); if (!spArtOk(n)) n = id === 'cap' ? 'captain_ref' : 'icon_figurehead';   // the hats come later (SPECIAL_PROMPTS.md)
    return h('img', { src: keepLoad(A(n)), alt: '', class: cls || '' });
  }
  function spName(id, L) {
    const i = D.spLook(id, L);
    if (id === 'cap') return (D.HATS[D.lang] || D.HATS.en)[i];
    return D.itemName({ slot: D.SPECIAL.fig.slot, k: i < 12 ? 0 : 1, tier: i % 12 });   // the mermaid / dragon's own name
  }
  let spPrev = null;
  // the Figurehead / Hat: a red "!" on its slot when the materials buy a new star, or a level-up is waiting
  const spReady = (id) => { const o = S.sp[id]; if (!o || !o.lv || (o.lv >= D.SP_MAX && o.st >= D.SP_STARS)) return false; return o.st >= D.SP_STARS || S.mat[D.SPECIAL[id].mat] >= D.spStarCost(o.lv, id) - o.fed; };   // enough for a new star (or the stars are full: level up)
  // how many pearls / tokens to put in: −10 · − · amount · + · +10, MAX, then Apply (up to what the level's stars still take)
  function openSpAmount(id) {
    const c = D.SPECIAL[id], o = S.sp[id], cost = D.spStarCost(o.lv, id), room = (D.SP_STARS - o.st) * cost - o.fed, max = Math.min(S.mat[c.mat], room);
    if (max <= 0) { if (window.AUDIO) AUDIO.sfx('error'); const hd = D.HUNTS.find((d) => d.mat === c.mat); toast(T('sp.noMat', { h: hd ? T(hd.name) : '' }), 'bad', matPic(c.mat)); return; }
    let v = Math.min(max, cost - o.fed);
    const num = h('b', { class: 'amtv' }), gain = h('div', { class: 'amtgain' });
    const show = () => { num.textContent = fmt(v); let fed = o.fed + v, st = o.st; while (fed >= cost && st < D.SP_STARS) { fed -= cost; st++; } gain.textContent = st > o.st ? T('sp.amtStars', { n: st - o.st }) : T('sp.amtPart', { a: fed, b: cost }); };
    const step = (d) => h('button', { class: 'btn ' + (Math.abs(d) > 1 ? 'gold' : 'blue') + ' amtb', onclick: () => { v = Math.max(1, Math.min(max, v + d)); show(); } }, (d > 0 ? '+' : '−') + (Math.abs(d) > 1 ? Math.abs(d) : ''));
    const apply = () => { const r = cmd({ k: 'spFeed', id, n: v }); closeModal(true); openSpecial(id); if (!r.ok && window.AUDIO) AUDIO.sfx('error'); };
    show();
    showModal('spamt', h('div', { class: 'card amtcard' }, xBtn(), h('h2', {}, T('sp.amtTitle')),
      h('div', { class: 'amtic' }, matPic(c.mat), h('small', {}, T('mat.' + c.mat) + ' · ' + fmt(S.mat[c.mat]))),
      h('div', { class: 'amtrow' }, step(-10), step(-1), num, step(1), step(10)),
      h('div', { class: 'amtrow2' }, h('button', { class: 'btn dark amtmin', onclick: () => { v = 1; show(); } }, '1'), gain, h('button', { class: 'btn dark amtmax', onclick: () => { v = max; show(); } }, T('sp.amtMax'))),
      h('button', { class: 'btn green big amtok', onclick: apply }, T('sp.apply'))), { full: false });
  }
  function openSpecial(id, view) {
    const c = D.SPECIAL[id], o = S.sp[id], hunt = D.HUNTS.find((d) => d.mat === c.mat);
    if (!o.lv) { toast(T('sp.lock', { s: T('sp.' + id), n: c.lvl }), '', 'lock'); return; }
    const L = o.lv, max = L >= D.SP_MAX && o.st >= D.SP_STARS, cost = D.spStarCost(L, id), have = S.mat[c.mat];
    const V = Math.max(1, Math.min(D.SP_MAX, view || L));   // V: the level on show (the arrows browse all 30)
    // yours: now → after the next star; another level: from its first to its last star
    const cur = V === L ? D.spBonus(id, L, o.st) : D.spBonus(id, V, 0);
    const nx = V !== L ? D.spBonus(id, V, D.SP_STARS) : o.st < D.SP_STARS ? D.spBonus(id, L, o.st + 1) : L < D.SP_MAX ? D.spBonus(id, L + 1, 1) : null, vmax = !nx;
    const row = (lab, a, b, pct) => h('div', { class: 'sprow' }, h('span', {}, lab), h('b', {}, a + (pct ? '%' : '')), vmax ? null : h('i', {}, '»'), vmax ? null : h('b', { class: 'nx' }, b + (pct ? '%' : '')));
    const nextPerk = 5 * (Math.floor(V / 5) + 1), canUp = o.st >= D.SP_STARS && L < D.SP_MAX;
    const arr = (d) => h('button', { class: 'sparr ' + (d < 0 ? 'l' : 'r') + ((d < 0 ? V > 1 : V < D.SP_MAX) ? '' : ' off'), onclick: () => (d < 0 ? V > 1 : V < D.SP_MAX) && openSpecial(id, V + d) }, d < 0 ? '◀' : '▶');
    const was = spPrev && spPrev.id === id && spPrev.lv === L && spPrev.v === V ? spPrev : null;   // the same window redrawn after an investment: animate from where it was
    const stars = h('div', { class: 'spstars' }, Array.from({ length: D.SP_STARS }, (_, i) => h('i', { class: i < o.st ? 'on' : '' }, '★')));
    const pct = o.st >= D.SP_STARS ? 100 : 100 * o.fed / cost, pct0 = was ? (o.st > was.st ? 0 : was.pct) : pct;
    const feed = (all) => { const r = cmd({ k: 'spFeed', id, all }); if (!r.ok && r.why === 'mat' && window.AUDIO) AUDIO.sfx('error'); };
    const btns = max ? h('div', { class: 'spmax' }, T('sp.max'))
      : canUp ? h('div', { class: 'spbtns' }, h('button', { class: 'btn gold big', onclick: () => cmd({ k: 'spUp', id }) }, T('sp.up')))
      : h('div', { class: 'spbtns' }, h('button', { class: 'btn blue big', onclick: () => feed(false) }, T('sp.feed')), h('button', { class: 'btn green big', onclick: () => openSpAmount(id) }, T('sp.feedAll')));
    const evolve = spPrev && spPrev.id === id && spPrev.lv < L && spPrev.v === spPrev.lv && D.spArt(id, spPrev.lv) !== D.spArt(id, L);   // a new picture just earned: it bursts in
    const card = h('div', { class: 'card spcard sp-' + id + (evolve ? ' evolve' : '') }, xBtn(), h('h2', {}, T('sp.' + id)),
      h('div', { class: 'spart', style: spArtOk('bg_upgrade') ? 'background-image:url(' + A('bg_upgrade') + ')' : '' }, h('div', { class: 'sprays' }), spPic(id, V, 'spimg' + (id === 'cap' ? ' hat' : '')), h('div', { class: 'spname' }, spName(id, V)), h('div', { class: 'splv' + (V === L ? ' now' : '') }, T('sp.lv', { n: V }), h('small', {}, T(V === L ? 'sp.now' : 'sp.view'))), arr(-1), arr(1)),
      h('div', { class: 'sptbl' }, row(T('st.atk'), cur.atk, nx.atk, true), row(T('st.hp'), cur.hp, nx.hp, true), row(T('st.def'), cur.def, nx.def, true),
        h('div', { class: 'sprow perk' }, h('span', {}, T('sp.perk.' + c.perk)), h('b', {}, cur.perk + '%'), V < D.SP_MAX ? h('small', {}, T('sp.perkNext', { n: Math.min(D.SP_MAX, nextPerk) })) : null)),
      stars,
      max ? null : h('div', { class: 'spbar' }, h('i', { style: 'width:' + pct0 + '%', 'data-to': pct }), h('em', {}, o.st >= D.SP_STARS ? '10/10' : o.fed + '/' + cost)),
      h('div', { class: 'sphave' }, matPic(c.mat), h('b', {}, fmt(have)), h('span', {}, T('mat.' + c.mat))),
      btns);
    spPrev = { id, lv: L, v: V, st: o.st, pct };
    const live = was && document.querySelector('.modal .spcard');
    if (live) {   // the same level redrawn after an investment: update in place, so the picture, the rays and the stars already won keep running
      live.querySelectorAll('.spstars i').forEach((e, i) => { if (i < o.st && !e.classList.contains('on')) e.classList.add('on', 'new'); });
      for (const sel of ['.sptbl', '.sphave', '.spbtns', '.spmax']) { const a2 = live.querySelector(sel), b2 = card.querySelector(sel); if (a2 && b2) a2.replaceWith(b2); else if (a2 && !b2) a2.remove(); else if (!a2 && b2) live.append(b2); }
      const bar = live.querySelector('.spbar'), nb = card.querySelector('.spbar'); if (bar && nb) { bar.querySelector('em').replaceWith(nb.querySelector('em')); bar.querySelector('i').style.width = pct + '%'; } else if (bar && !nb) bar.remove();
    } else requestAnimationFrame(() => requestAnimationFrame(() => { const b = card.querySelector('.spbar i'); if (b) b.style.width = b.dataset.to + '%'; }));
    const key = [L, o.st, o.fed, have, D.lang].join('|');
    const tick = () => { const o2 = S.sp[id]; if ([o2.lv, o2.st, o2.fed, S.mat[c.mat], D.lang].join('|') !== key) openSpecial(id, o2.lv !== L ? o2.lv : V); };   // after an upgrade the window jumps to the new level
    if (live) { modalTick = tick; return; }
    showModal('special', card, { tick });
  }
  function openItem(i) {   // a worn piece: its card, the slot level (captain level 80+, one slot at a time, it takes time) and the reforge (chest level 20+)
    const it = S.equip[i]; if (!it) { toast(T('cmp.empty') + ': ' + T('slot.' + D.SLOTS[i].id), '', itemPic(i)); return; }
    if ((S.slotNew || []).includes(i)) cmd({ k: 'slotSeen', slot: i });
    const lv = S.slotLv[i], max = lv >= TU.slotMax, cost = D.slotCost(S.best, lv), can = S.gold >= cost, u = S.slotUpg, mine = u && u.i === i, open = S.lvl >= D.SLOT_LVL || S.reborn;
    let act;
    if (!open) act = h('div', { class: 'sulock' }, I('lock'), T('slot.lock', { n: D.SLOT_LVL }));
    else if (max) act = h('div', { class: 'spmax' }, T('sp.max'));
    else if (mine) act = h('div', { class: 'surun' }, h('div', { class: 'subar' }, h('i', { style: 'width:' + Math.round(100 * (1 - u.left / u.total)) + '%' }), h('em', {}, I('clock'), D.fmtTime(Math.max(0, u.left)))),
      h('button', { class: 'btn green sufin', onclick: () => { const r = cmd({ k: 'slotFinish' }); if (!r.ok && r.why === 'gems') toast(T('slot.noGems'), 'bad', gem()); } }, gem(), fmt(TU.finishGems(u.left))));
    else if (u) act = h('div', { class: 'sulock' }, I('clock'), T('slot.busy', { s: T('slot.' + D.SLOTS[u.i].id) }));
    else act = h('button', { class: 'btn ' + (can ? 'gold' : 'dark') + ' suup', onclick: () => { const r = cmd({ k: 'slotUp', slot: i }); if (!r.ok && r.why === 'gold') toast(T('slot.noGold'), 'bad', coin()); } }, T('sp.up'), h('span', { class: 'suc' }, coin(), fmt(cost)), h('small', { class: 'sut' }, I('clock'), D.durText(D.slotTime(lv))));
    const up = h('div', { class: 'slotup' + (open ? '' : ' locked') }, h('div', { class: 'sutxt' }, h('b', {}, T('slot.up', { n: lv }) + ' / ' + TU.slotMax), h('span', {}, T('slot.upBonus', { p: lv * TU.slotPct }) + (max || !open ? '' : '  »  ' + T('slot.upBonus', { p: (lv + 1) * TU.slotPct })))), act);
    const rf = it.af.length ? (D.rfOpen(S) ? h('button', { class: 'btn purple rfbtn', onclick: () => openReforge(i) }, '⚒ ', T('rf.title')) : h('div', { class: 'sulock' }, I('lock'), T('rf.lock', { n: D.RF_CHEST }))) : null;
    const key = () => [S.slotLv[i], S.gold >= D.slotCost(S.best, S.slotLv[i]), D.lang, S.lvl >= D.SLOT_LVL || !!S.reborn, D.rfOpen(S), S.slotUpg ? S.slotUpg.i + ':' + Math.ceil(S.slotUpg.left) : '-', S.equip[i] && S.equip[i].af.map((a) => a.id + a.v).join()].join('|'), k0 = key();
    showModal('item', h('div', { class: 'card' }, xBtn(), h('h2', {}, T('slot.' + D.SLOTS[i].id)), itemCard(it, undefined, ''), up, rf), { tick: () => { if (key() !== k0 || S.equip[i] !== it) openItem(i); } });
  }
  function openReforge(i, pick, res) {   // pick: the bonus chosen; res: the roll waiting for Keep / Back
    const it = S.equip[i]; if (!it) { closeModal(); return; } pick = pick || 0; const r = res || S.rfp;
    const qbar = (a) => h('div', { class: 'rfq' }, h('i', { style: 'width:' + Math.round(100 * D.afQual(a, it.tier)) + '%' }));
    const row = (a, k) => h('button', { class: 'rfrow' + (k === pick ? ' on' : ''), onclick: r ? null : () => openReforge(i, k) }, h('span', {}, T('af.' + a.id)), h('b', {}, '+' + a.v + '%'), qbar(a));
    let body;
    if (r) { const cmpRow = (a, cls, lab) => h('div', { class: 'rfcmp ' + cls }, h('small', {}, lab), h('span', {}, T('af.' + a.id)), h('b', {}, '+' + a.v + '%'), qbar(a));
      body = h('div', { class: 'rfres' + (r.perfect ? ' perfect' : '') }, r.perfect ? h('div', { class: 'rfperf' }, '★ ', T('rf.perfect')) : null, cmpRow(r.old, 'old', T('rf.was')), h('i', { class: 'rfarr' }, '↓'), cmpRow(r.nw, 'nw', T('rf.now')),
        h('div', { class: 'btns' }, h('button', { class: 'btn dark', onclick: () => { cmd({ k: 'rfBack' }); openReforge(i, r.ai); } }, T('rf.back')), h('button', { class: 'btn green', onclick: () => { cmd({ k: 'rfKeep' }); if (window.AUDIO) AUDIO.sfx('levelup'); openReforge(i, r.ai); } }, T('rf.keep')))); }
    else { const cost = D.rfCost(S.best, it), can = S.gold >= cost;
      body = h('div', {}, h('p', { class: 'rfhint' }, T('rf.pick')), h('div', { class: 'rflist' }, it.af.map(row)),
        h('button', { class: 'btn ' + (can ? 'gold' : 'dark') + ' rfgo', onclick: () => { const x = cmd({ k: 'reforge', slot: i, ai: pick }); if (!x.ok) { if (x.why === 'gold') toast(T('slot.noGold'), 'bad', coin()); return; } if (window.AUDIO) AUDIO.sfx(x.rfp.perfect ? 'levelup' : 'click'); openReforge(i, pick, x.rfp); } }, '⚒ ', T('rf.go'), h('span', { class: 'suc' }, coin(), fmt(cost)))); }
    showModal('item', h('div', { class: 'card rfcard' }, h('button', { class: 'x', onclick: () => { if (S.rfp) cmd({ k: 'rfBack' }); openItem(i); } }, I('close')), h('h2', {}, '⚒ ' + T('rf.title')),
      h('div', { class: 'rfitem', style: tstyle(it.tier) }, h('div', { class: 'slot' + tierCls(it.tier) + starCls(it), style: tstyle(it.tier) }, itemPic(it.slot, null, it)), h('b', {}, D.itemName(it))), body), {});
  }

  // ---------------------------------------------------------------- chest: tap to open + reveal
  function doOpen() {
    if (S.pending) { if (modalKind !== 'compare') openCompare(S.pending); return; }   // a parked item: its window again
    if (S.opening) return;   // a tap while the chest is still opening does nothing (it used to be remembered and opened the next chest by itself)
    if (pkIdle()) { cmd({ k: 'pchOpen' }); return; }   // Pumpkin Chests first: they need no key
    if (S.auto) cmd({ k: 'auto', on: false });                                       // opening by hand switches AUTO off
    const r = cmd({ k: 'open' });
    if (!r.ok) { if (r.why === 'nokeys') toast(T('chest.nokeys'), 'bad', key()); return; }
    if (S.tut === 0) cmd({ k: 'tut', n: 1 });
  }
  // like the reference: the chest shakes, opens, the item tiles rise out of it with rays behind; then each is sold / equipped / shown in the compare popup
  function lootIn(e) {
    clearTimeout(lootTm); const c = el.chest, L = el.loot, n = e.items.length, best = Math.max(...e.items.map((x) => x.tier));
    const size = n === 1 ? 62 : n <= 4 ? 46 : 40, rows = n <= 4 ? 1 : 2, perRow = Math.ceil(n / rows);
    c.style.cssText = tstyle(best); L.style.cssText = tstyle(best) + ';--s:calc(var(--u)*' + size + ')';
    L.innerHTML = ''; L.append(h('div', { class: 'rays' }));
    e.items.forEach((x, i) => { const r = Math.floor(i / perRow), j = i - r * perRow, cnt = Math.min(perRow, n - r * perRow);
      const t = h('div', { class: 'lt' + tierCls(x.tier) + starCls(x), 'data-id': x.id, style: tstyle(x.tier) + ';--x:calc(var(--s)*' + ((j - (cnt - 1) / 2) * 1.12).toFixed(2) + ');--y:calc(var(--s)*' + (-1.25 - (rows - 1 - r) * 1.12).toFixed(2) + ');transition-delay:' + (i * 90) + 'ms' },
        itemPic(x.slot, null, x), h('span', { class: 'lvt' }, T('item.lv', { n: x.lvl })));
      L.append(t); });
    L.style.setProperty('--ry', 'calc(var(--s)*' + (-1.25 - (rows - 1) * 0.56).toFixed(2) + ')');
    L.className = 'loot' + (e.pk ? ' pkl' : ''); c.classList.remove('shake', 'tick', 'open'); c.classList.toggle('pkc', !!e.pk); if (e.pk && el.chestImg.className.indexOf(' pk') < 0) el.chestImg.replaceWith(el.chestImg = chestPic(false, 'cimg', true)); void c.offsetWidth; c.classList.add('shake');
    lootTm = setTimeout(() => { c.classList.add('open'); el.chestImg.replaceWith(el.chestImg = chestPic(true, 'cimg', e.pk)); L.className = 'loot in'; if (e.pk) pkBurst(); }, 420);
  }
  // the Pumpkin Chest pops: orange sparks and candies burst out around the chest
  function pkBurst() {
    const r = el.chest.getBoundingClientRect(); if (!r.width || paneOpen()) return;
    let fx = document.getElementById('fx'); if (!fx) { fx = h('div', { id: 'fx' }); $('#app').append(fx); }
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.45, ring = h('div', { class: 'pkring', style: 'left:' + cx + 'px;top:' + cy + 'px' }); fx.append(ring); setTimeout(() => ring.remove(), 900);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3, d = 60 + Math.random() * 70, s = h('i', { class: 'pkspk' + (i % 3 ? '' : ' c'), style: 'left:' + cx + 'px;top:' + cy + 'px' }); fx.append(s);
      s.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d - 20}px)) scale(1) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.2}px),calc(-50% + ${Math.sin(a) * d + 30}px)) scale(.6)`, opacity: 0 }], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.4,1)' }).onfinish = () => s.remove(); }
  }
  // the tile breaks into four shards that spin away, and a handful of coins jumps out and falls down past the bottom of the screen
  function shatter(t) {
    const r = t.getBoundingClientRect(); if (!r.width || paneOpen()) return;   // a page (shop / hunts / map / arena) covers the chest: no shards flying over it
    let fx = document.getElementById('fx'); if (!fx) { fx = h('div', { id: 'fx' }); $('#app').append(fx); }   // inside #app, under the popups
    const H = window.innerHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([qx, qy], i) => {
      const s = t.cloneNode(true); s.className = 'lt shard'; s.removeAttribute('data-id');
      s.style.cssText += ';--s:' + r.width + 'px;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;clip-path:inset(' + (qy ? 50 : 0) + '% ' + (qx ? 0 : 50) + '% ' + (qy ? 0 : 50) + '% ' + (qx ? 50 : 0) + '%)';
      fx.append(s); const dx = (qx ? 1 : -1) * (18 + 10 * Math.random()), dy = (qy ? 1 : -1) * 14;
      s.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${(qx ? 1 : -1) * 35}deg)`, opacity: 1, offset: 0.35 }, { transform: `translate(${dx * 1.6}px,${dy + 160}px) rotate(${(qx ? 1 : -1) * 120}deg)`, opacity: 0 }],
        { duration: 700, easing: 'cubic-bezier(.3,.1,.7,1)' }).onfinish = () => s.remove(); });
    const n = 6 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const c = coin('fxcoin'); c.style.left = cx + 'px'; c.style.top = cy + 'px'; fx.append(c);
      const vx = (Math.random() - 0.5) * 220, up = 70 + Math.random() * 70, fall = H - cy + 80, T0 = 900 + Math.random() * 400, kf = [];
      for (let k = 0; k <= 10; k++) { const q = k / 10;                              // up for the first half, then gravity down past the screen edge
        kf.push({ transform: `translate(-50%,-50%) translate(${vx * q}px,${q < 0.5 ? -up * Math.sin(Math.PI * q) : -up + ((q - 0.5) * 2) ** 2 * (fall + up)}px) rotate(${q * 540}deg)` }); }
      c.animate(kf, { duration: T0, easing: 'linear', delay: i * 25 }).onfinish = () => c.remove();
    }
  }
  function lootOut(id, res, gold) {
    const L = el.loot, t = L.querySelector('.lt[data-id="' + id + '"]');
    if (t) { t.style.transitionDelay = '0ms'; if (res === 'sell') shatter(t); t.classList.add(res, 'gone'); }
    if (!L.querySelector('.lt:not(.gone)')) {                                       // every tile resolved: close the chest
      clearTimeout(lootTm);
      lootTm = setTimeout(() => {                                                   // smooth close: rays and glow fade out, the lid squashes shut, the closed chest settles
        const c = el.chest; L.classList.add('fading'); c.classList.remove('open', 'shake'); c.classList.add('closing');
        lootTm = setTimeout(() => { el.chestImg.replaceWith(el.chestImg = chestPic(false, 'cimg', pkIdle())); c.classList.toggle('pkc', pkIdle());
          lootTm = setTimeout(() => { c.classList.remove('closing'); L.className = 'loot'; L.innerHTML = ''; }, 420); }, 160);
      }, 380);
    }
  }
  // AUTO settings like the reference: tick the rarities to keep (with their current odds), a filter switch, chests per opening (1..8, unlocked by chest level)
  function openAuto() {
    if (S.chestLv < D.AUTO_CHEST) { toast(T('auto.lock', { n: D.AUTO_CHEST }), '', 'lock'); return; }
    if (S.auto) { cmd({ k: 'auto', on: false }); return; }                                  // while running the button is STOP
    const keep = S.autoCfg.keep.slice(); let filter = !!S.autoCfg.filter, equipUp = S.autoCfg.equipUp !== false, batch = Math.min(S.autoCfg.batch || 1, D.batchMaxS(S)), menu = false;
    const odds = D.chestTable(S.chestLv, S.rank), list = h('div', { class: 'klist' }), sw = h('button', { class: 'switch' }), sw2 = h('button', { class: 'switch' }), note = h('div', { class: 'anote' }), dd = h('div', { class: 'dd' }), tip = h('div', { class: 'atip' });
    const showTip = (txt) => { tip.textContent = txt; tip.classList.remove('on'); void tip.offsetWidth; tip.classList.add('on'); };
    const shown = D.TIERS.map((t, i) => i).filter((i) => odds[i] > 0 && D.TIERS[i].rank <= S.rank);   // at least one of the rarities on the list stays ticked
    if (!shown.some((i) => keep[i])) keep[shown[shown.length - 1]] = true;
    const draw = () => {
      list.innerHTML = '';
      D.TIERS.forEach((t, i) => { if (!(odds[i] > 0) || t.rank > S.rank) return;
        list.append(h('button', { class: 'krow' + (keep[i] ? ' on' : ''), style: tstyle(i), onclick: () => { if (keep[i] && shown.filter((j) => keep[j]).length === 1) { showTip(T('auto.needOne')); return; } keep[i] = !keep[i]; draw(); } },
          h('i', { class: 'cb' }), h('span', {}, T('tier.' + i)), h('b', {}, odds[i] + '%'))); });
      sw.className = 'switch' + (filter ? ' on' : ''); sw2.className = 'switch' + (equipUp ? ' on' : ''); note.textContent = T(equipUp ? 'auto.note' : 'auto.noteSell');
      dd.innerHTML = ''; dd.className = 'dd' + (menu ? ' open' : '');
      dd.append(h('button', { class: 'ddv', onclick: () => { menu = !menu; draw(); } }, h('b', {}, String(batch)), h('i', { class: 'tri' })));
      if (menu) dd.append(h('div', { class: 'ddl' }, D.BATCH.map((lv, k) => k + 1).reverse().map((n) => { const lv = D.BATCH[n - 1], locked = !S.chestStar && S.chestLv < lv;
        return h('button', { class: (locked ? 'lk' : '') + (n === batch ? ' sel' : ''), onclick: () => { if (locked) { showTip(T('auto.batchLock', { n: lv })); return; } batch = n; menu = false; draw(); } }, String(n), locked ? I('lock') : null); })));
    };
    sw.onclick = () => { filter = !filter; draw(); }; sw2.onclick = () => { equipUp = !equipUp; draw(); };
    draw();
    showModal('auto', h('div', { class: 'card acfg' }, h('h2', {}, T('auto.title')), h('div', { class: 'asub' }, T('auto.sub')),
      h('div', { class: 'kbox' }, h('div', { class: 'kh' }, T('auto.keep')), list, h('div', { class: 'frow' }, h('span', {}, T('auto.filter')), sw), h('div', { class: 'frow' }, h('span', {}, T('auto.equipUp')), sw2), note),
      h('div', { class: 'brow' }, h('span', {}, T('auto.batch')), dd), tip,
      h('button', { class: 'btn blue astart', onclick: () => {
        cmd({ k: 'autoCfg', cfg: { keep, filter, batch, equipUp } }); const r = cmd({ k: 'auto', on: true }); closeModal();
        if (!r.ok) toast(T('chest.nokeys'), 'bad', key()); else cmd({ k: 'hint', id: 'auto' }); } }, T('auto.start')),
      xBtn()));
  }

  // ---------------------------------------------------------------- chest upgrade (12 rarities, timer, speed-ups)
  const chestPresOk = () => (S.chestStar || 0) < D.STAR_MAX && S.chestLv >= D.CHEST_PRES_LV && !S.chestUp;
  const rebornOk = () => !S.reborn && S.rank === D.RANKS.length - 1 && S.lvl >= D.RANKS[S.rank].cap && S.xp >= TU.xpNeed(S.lvl);
  const lvText = () => (S.reborn ? T('pres.lv', { n: S.lvl - 99 }) : T('hud.lvl') + ' ' + S.lvl);
  const stars = (n, col) => h('span', { class: 'istar', style: col ? 'color:' + col : '' }, '★'.repeat(n));
  // "i" in the rank and chest windows: a short illustrated guide, page by page (the Isle tutorial's look); back returns to that window
  function openInfo(kind, pg) {
    pg = pg || 0; const R = D.RANKS.length - 1, top = D.NT - 1;
    const bar = (i, w) => h('div', { class: 'gbar', style: tstyle(i) }, h('i', { style: 'width:' + w + '%' }), h('span', {}, T('tier.' + i)));
    const P = kind === 'rank' ? [
      () => h('div', { class: 'itrow' }, rankImg(Math.max(0, S.rank - 1), 'grk'), h('i', { class: 'itarr' }, '→'), rankImg(Math.min(R, S.rank + 1), 'grk big')),
      () => h('div', { class: 'itrow itmv' }, h('div', { class: 'itchip' }, I('up'), h('small', {}, T('ginfo.rank.req1'))), h('div', { class: 'itchip' }, I('map'), h('small', {}, T('ginfo.rank.req2'))), h('div', { class: 'itchip' }, chestPic(false), h('small', {}, T('ginfo.rank.req3')))),
      () => h('div', { class: 'itrow' }, rankImg(R, 'grk big'), h('div', { class: 'gpres' }, h('b', {}, '★'), h('span', {}, T('pres.lv', { n: 1 })), h('span', {}, T('pres.lv', { n: 2 })), h('span', {}, '…')))]
      : [
      () => h('div', { class: 'itrow' }, h('div', { class: 'gchest' }, chestPic(false)), h('div', { class: 'gbars' }, bar(2, 60), bar(4, 30), bar(top, 10))),
      () => h('div', { class: 'itrow itmv' }, h('div', { class: 'itchip' }, coin(), h('small', {}, T('ginfo.chest.pay'))), h('div', { class: 'itchip' }, I('clock'), h('small', {}, T('ginfo.chest.wait'))), h('div', { class: 'itchip' }, REAL.has('ui_skip') ? I('skip') : I('speed'), h('small', {}, T('ginfo.chest.skip')))),
      () => h('div', { class: 'itrow' }, h('div', { class: 'gchest' }, chestPic(false), h('div', { class: 'presst' }, '★')), h('div', { class: 'gstars' }, [1, 2, 3].map((n) => h('div', {}, h('b', { style: 'color:' + D.TIERS[top].col }, '★'.repeat(n)), h('span', {}, '×' + Math.pow(D.STAR_MUL, n))))))];
    const N = P.length, back = () => (kind === 'rank' ? openRank() : openUpgrade());
    showModal('ginfo', h('div', { class: 'card ittut' }, h('button', { class: 'x', onclick: back }, I('close')), h('h2', {}, T(kind === 'rank' ? 'rank.title' : 'up.title')),
      h('div', { class: 'itpage' }, P[pg](), h('h3', {}, T('ginfo.' + kind + '.h' + (pg + 1))), h('p', {}, T('ginfo.' + kind + '.p' + (pg + 1), { n: D.CHEST_PRES_LV, m: D.STAR_MUL, a: T('tier.0'), b: T('tier.' + (D.NT - 1)) }))),
      h('div', { class: 'itdots' }, Array.from({ length: N }, (_, i) => h('i', { class: i === pg ? 'on' : '' }))),
      h('div', { class: 'itbtns' }, pg > 0 ? h('button', { class: 'btn dark', onclick: () => openInfo(kind, pg - 1) }, T('isle.tut.back')) : null,
        h('button', { class: 'btn gold', onclick: () => (pg < N - 1 ? openInfo(kind, pg + 1) : back()) }, T(pg < N - 1 ? 'isle.tut.next' : 'ginfo.ok')))), { full: true });
  }
  function openChestPres() {   // the chest at level 30: reborn at level 1 with one ★ more (its drops ×10)
    const now = S.chestStar || 0, nx = now + 1;
    showModal('upgrade', h('div', { class: 'card prescard' }, xBtn(), h('button', { class: 'cinfo', onclick: () => openInfo('chest'), title: 'i' }, 'i'), h('h2', {}, T('pres.chestT')),
      h('div', { class: 'preschest' }, chestPic(false), h('div', { class: 'presst' }, '★'.repeat(nx))),
      h('p', { class: 'presp' }, T('pres.chestInfo', { n: D.CHEST_PRES_LV, m: D.STAR_MUL, a: T('tier.0'), b: T('tier.' + (D.NT - 1)) })),
      h('div', { class: 'presex' }, h('span', { class: 'presold' }, T('tier.' + (D.NT - 1))), h('i', {}, '→'), h('span', { class: 'presnew', style: tstyle(D.NT - 1) }, stars(nx, D.TIERS[D.NT - 1].col), ' ', T('tier.' + (D.NT - 1)), h('b', {}, ' ×' + Math.pow(D.STAR_MUL, nx)))),
      h('p', { class: 'preswarn' }, T('pres.chestWarn')),
      h('button', { class: 'btn gold rec presgo', onclick: () => { if (cmd({ k: 'chestPres' }).ok) { if (window.AUDIO) AUDIO.sfx('levelup'); closeModal(); banner(T('pres.chestDone', { s: '★'.repeat(nx) }), 'gold'); } } }, T('pres.chestBtn'))), { full: true });
  }
  function openUpgrade(prev) {                                // prev: the odds before a level that just finished: the bars slide from them, once
    if (chestPresOk()) { openChestPres(); return; }
    const L0 = S.chestLv, up = S.chestUp, to = up ? up.to : L0 + 1, a = D.chestTable(L0, S.rank), b = D.chestTable(to, S.rank);
    const bw = (p) => 'width:calc((100% - var(--u)*4) * ' + p / 100 + ')';   // the bar sits inside the row's rim
    const rows = D.TIERS.map((t, i) => { const locked = t.rank > S.rank, was = prev ? prev[i] : a[i];
      return h('div', { class: 'tr' + (locked ? ' locked' : a[i] === 0 && b[i] === 0 ? ' zero' : '') + (b[i] > a[i] ? ' up' : '') + (prev && was !== a[i] ? ' moved' : ''), style: tstyle(i) },
        b[i] > a[i] && !locked ? h('div', { class: 'ghost', style: bw(b[i]) }) : null,   // where the next level takes this rarity
        h('div', { class: 'fill', style: bw(locked ? 0 : was), 'data-p': locked ? 0 : a[i] }), h('div', { class: 'nm' }, h('i'), T('tier.' + i)),
        h('div', { class: 'pc' }, locked ? [I('lock'), T('up.locked', { r: D.rankName(t.rank) })] : [h('s', { 'data-a': was, 'data-b': a[i] }, was + '%'), '›', h('b', {}, b[i] + '%')])); });
    if (prev) requestAnimationFrame(() => requestAnimationFrame(() => rows.forEach((r) => {   // only after a real level-up: bars and numbers move to the new odds
      const f = r.querySelector('.fill'); f.style.cssText = bw(+f.dataset.p);
      const e = r.querySelector('s[data-b]'); if (!e || +e.dataset.a === +e.dataset.b) return; const a0 = +e.dataset.a, b0 = +e.dataset.b, t0 = performance.now(), dec = String(b0).includes('.') ? 1 : 0;
      const g = (t) => { const q = Math.min(1, (t - t0) / 700); e.textContent = (a0 + (b0 - a0) * (1 - Math.pow(1 - q, 3))).toFixed(dec) + '%'; if (q < 1 && e.isConnected) requestAnimationFrame(g); }; requestAnimationFrame(g); })));
    const foot = h('div', { class: 'foot' });
    let fk = '';
    const renderFoot = () => {
      const u = S.chestUp, cost = D.chestCostS(S), steps = D.chestStepsS(S), paid = S.chestPaid || 0, k = u ? 'u' + Math.ceil(u.left) + '|' + (S.gems >= TU.finishGems(u.left)) + '|' + (S.skips || 0) + '|' + D.lang : 'i' + (S.gold >= cost) + '|' + paid;
      if (k === fk) return; fk = k; foot.innerHTML = '';
      if (u) {
        const ready = u.left <= 0, g = TU.finishGems(u.left);   // no progress bar: the timer, then "Ready!" and a free green Finish
        foot.append(h('div', { class: 'sub' }, T('up.busy', { n: u.to })),
          ready ? h('div', { class: 'timer ready' }, T('up.ready')) : h('div', { class: 'timer' }, I('clock'), D.fmtTime(u.left)),
          h('div', { class: 'btns ' + (ready ? 'one' : ['one', 'two', 'three'][(S.skips > 0 ? 1 : 0) + (adsLeft('chest') > 0 && CG.adsOk() ? 1 : 0)]) }, ready ? h('button', { class: 'btn green', onclick: () => { if (cmd({ k: 'chestFinish' }).ok) fk = ''; } }, T('up.finish'))
            : h('button', { class: 'btn gold ubt', disabled: S.gems < g ? 'disabled' : null, onclick: () => { const fin = () => { if (cmd({ k: 'chestFinish' }).ok) fk = ''; }; if (g > 100) askGems(g, T('up.finish'), fin, () => openUpgrade()); else fin(); } }, h('span', { class: 'bl1' }, T('up.finish')), h('span', { class: 'bl2' }, gem(), String(g))),   // every button: what (top) and the price / effect (bottom)
            !ready && S.skips > 0 ? h('button', { class: 'btn blue ubt skipbtn', onclick: () => { if (cmd({ k: 'chestSkip' }).ok) { fk = ''; if (window.AUDIO) AUDIO.sfx('buy'); } } }, h('span', { class: 'bl1' }, I('skip'), h('b', {}, '×' + S.skips)), h('span', { class: 'bl2' }, T('up.skip'))) : null,   // a time-skip ticket: −1 h
            !ready && adsLeft('chest') > 0 && CG.adsOk() ? adBtn([h('span', { class: 'bl1' }, T('ad.watch')), h('span', { class: 'bl2' }, T('up.skip'))], () => { if (cmd({ k: 'adRw', what: 'chest' }).ok) fk = ''; }, 'ubt') : null));   // −1 h for an ad, right of Finish
      } else {
        const ok = S.gold >= cost;
        if (steps > 1) foot.append(h('div', { class: 'upsteps' }, Array.from({ length: steps }, (_, i) => h('i', { class: i < paid ? 'on' : '' })), h('span', {}, T('up.part', { a: Math.min(paid + 1, steps), b: steps }))));   // paid in parts
        foot.append(h('div', { class: 'infoline' }, h('span', {}, I('clock'), D.durText(D.chestTimeS(S) * (1 - D.mapBonus(S.mapN).chestT / 100))), h('span', { class: ok ? '' : 'no' }, coin(), fmt(cost))),
          ok ? h('button', { class: 'btn gold', style: 'width:100%', onclick: () => { if (cmd({ k: 'chestUp' }).ok) { cmd({ k: 'hint', id: 'up' }); fk = ''; } } }, T('up.btn'))
             : h('button', { class: 'btn', style: 'width:100%', disabled: 'disabled' }, T('up.need', { n: fmt(cost - S.gold) })));
      }
    };
    renderFoot();
    const card = h('div', { class: 'card' }, xBtn(), h('button', { class: 'cinfo', onclick: () => openInfo('chest'), title: 'i' }, 'i'), h('h2', {}, T('up.title')),
      h('div', { class: 'head2' }, chestPic(false), S.chestStar ? h('b', { class: 'hstar' }, '★'.repeat(S.chestStar)) : null, h('span', {}, T('chest.lv')), h('b', {}, String(L0)), '›', h('b', {}, String(to))),   // a prestige chest: its ★ before the level
      h('div', { class: 'tbl' }, rows), h('div', { class: 'hint2' }, T('up.hint')), foot);
    const was = L0 + '|' + !!up;
    showModal('upgrade', card, { full: true, tick: () => { if (S.chestLv + '|' + !!S.chestUp !== was) openUpgrade(S.chestLv !== L0 ? a : null); else renderFoot(); } });
  }

  // ---------------------------------------------------------------- rank (promotion with tasks, like the reference)
  function openRank() {
    if (!(S.hints && S.hints.rank) && (SIM.rankReq(S) || {}).ok) cmd({ k: 'hint', id: 'rank' });
    const r = S.rank, nx = D.RANKS[r + 1], cur = SIM.statsOf(S.equip, S.lvl, r, S.sp, S.slotLv, S.mapN, S.prof.skins);
    if (!nx) { const ok = rebornOk(), need = TU.xpNeed(S.lvl);   // the Legend: rebirth into prestige levels, then they climb without end
      const body = S.reborn ? h('div', { class: 'presbox on' }, h('div', { class: 'presbig' }, '★'), h('b', {}, T('pres.lv', { n: S.lvl - 99 })), h('p', {}, T('pres.lvInfo')), h('div', { class: 'qbar' }, h('i', { style: 'width:' + Math.min(100, 100 * S.xp / need) + '%' }), h('em', {}, fmt(S.xp) + '/' + fmt(need) + ' XP')))
        : h('div', { class: 'presbox' }, h('div', { class: 'presbig' }, '★'), h('b', {}, T('pres.rebornT')), h('p', {}, T('pres.rebornInfo')), h('div', { class: 'qbar' }, h('i', { style: 'width:' + (S.lvl >= D.RANKS[r].cap ? Math.min(100, 100 * S.xp / need) : 100 * S.lvl / D.RANKS[r].cap) + '%' }), h('em', {}, S.lvl >= D.RANKS[r].cap ? fmt(S.xp) + '/' + fmt(need) + ' XP' : T('rank.lv', { a: S.lvl, b: D.RANKS[r].cap }))),
          h('button', { class: 'btn ' + (ok ? 'gold rec' : 'dark') + ' presgo', disabled: ok ? null : 'disabled', onclick: () => { if (cmd({ k: 'reborn' }).ok) { if (window.AUDIO) AUDIO.sfx('levelup'); banner(T('pres.rebornT'), 'gold'); openRank(); } } }, T('pres.rebornBtn')));
      showModal('rank', h('div', { class: 'card' }, xBtn(), h('button', { class: 'cinfo', onclick: () => openInfo('rank'), title: 'i' }, 'i'), h('h2', {}, T('rank.title')), h('div', { class: 'rankhead', style: 'grid-template-columns:1fr' }, h('div', {}, rankImg(r), h('b', {}, D.rankName(r)), h('small', { class: S.reborn ? 'prest' : '' }, S.reborn ? T('pres.lv', { n: S.lvl - 99 }) : T('rank.top')))), body), { full: true }); return; }
    const req = SIM.rankReq(S), nxt = SIM.statsOf(S.equip, S.lvl, r + 1, S.sp, S.slotLv, S.mapN, S.prof.skins);
    const reqCard = ([k, have, need, done]) => { const xpLeft = k === 'lvl' && have >= need && !done, txt = k === 'lvl' ? T('rank.reqLvl', { n: need }) : k === 'stage' ? T('rank.reqStage', { s: D.stageName(need - 1) }) : T('rank.reqChest', { n: need });
      const rw = D.rankReward(r + 1, k, S), can = req.claim.includes(k), got = done && !can, tk = Object.keys(rw).find((x) => x.startsWith('tk_')), ic = rw.keys ? key() : rw.gems ? gem() : rw.hunt ? ticket() : rw.skip ? I('skip') : rw.at ? aTicket() : tk ? hTicket(tk.slice(3)) : coin();
      return h('div', { class: 'req' + (done ? ' done' : '') + (can ? ' claim' : '') + (got ? ' got' : ''), onclick: can ? () => { cmd({ k: 'rankClaim', kind: k }); openRank(); } : null },
        h('div', { class: 'rtx' }, txt), xpLeft ? h('div', { class: 'qbar' }, h('i', { style: 'width:' + Math.min(100, 100 * S.xp / TU.xpNeed(S.lvl)) + '%' }), h('em', {}, S.xp + '/' + TU.xpNeed(S.lvl) + ' XP'))   // at the cap level: the XP still missing
          : h('div', { class: 'qbar' }, h('i', { style: 'width:' + Math.min(100, 100 * have / need) + '%' }), h('em', {}, Math.min(have, need) + '/' + need)),
        h('div', { class: 'rrw' }, ic, h('b', {}, fmt(rw.keys || rw.gems || rw.hunt || rw.skip || rw.at || (tk ? rw[tk] : 0) || rw.gold)), got ? I('check', 'ok') : null), can ? h('div', { class: 'hdot' }, '!') : null); };
    const card = h('div', { class: 'card rkcard' }, xBtn(), h('button', { class: 'cinfo', onclick: () => openInfo('rank'), title: 'i' }, 'i'), h('h2', {}, T('rank.title')),
      h('div', { class: 'rankhead' }, h('div', {}, rankImg(r), h('b', {}, D.rankName(r)), h('small', {}, T('rank.lv', { a: S.lvl, b: D.RANKS[r].cap }))),
        I('up', 'arrow right'), h('div', {}, rankImg(r + 1), h('b', {}, D.rankName(r + 1)), h('small', {}, T('rank.lv', { a: S.lvl, b: nx.cap })))),
      h('div', { class: 'rkst' }, ['atk', 'hp', 'def', 'spd'].map((k) => h('div', { class: 'rkrow' }, I(k === 'atk' ? 'sword' : k === 'hp' ? 'heart' : k === 'def' ? 'shield' : 'wind', 'rki'), h('span', {}, T('st.' + k)),
        h('b', {}, fmt(cur[k])), I('up', 'rka'), h('b', { class: 'nx' }, fmt(nxt[k])), h('em', {}, '+' + fmt(Math.max(0, nxt[k] - cur[k])))))),
      h('div', { class: 'reqs' }, req.rows.map(reqCard)),
      h('div', { class: 'hint2' }, T('rank.hint')),
      h('button', { class: 'btn rkgo ' + (req.ok ? 'gold rec' : 'dark off'), onclick: () => { if (!req.ok) { toast(T('rank.hint').split('!')[0] + '!', '', 'lock'); return; } if (cmd({ k: 'rankUp' }).ok) closeModal(); } }, req.ok ? null : I('lock', 'rkl'), T('rank.btn')));
    showModal('rank', card, { full: true });
  }

  // ---------------------------------------------------------------- offline income (collects all the time, also while the game is closed)
  // offline income like the reference: chest art over the card, collecting time, rates, the current reward as tiles, one COLLECT button (x2 for an ad comes later)
  const rtile = (ic, n) => h('div', { class: 'rtile' }, ic, h('b', {}, n));
  UI.openVault = () => {
    const tEl = h('b'), rG = h('span'), rK = h('span'), rC = h('span'), cRow = h('div', { class: 'vcandy' }, candyIc(), rC), cNote = h('div', { class: 'vcnote' }, T('vault.candyHalf')), tiles = h('div', { class: 'rtiles' });
    let done = false, last = '';
    const claim = (m) => { if (done) return; const pre = SIM.vaultReward(S); if (pre.gold <= 0 && pre.keys <= 0 && !pre.candy) { closeModal(); return; }
      done = true; const res = cmd({ k: 'vaultClaim', mult: m === 2 ? 2 : 1, now: NOW() }); if (!res.ok) { done = false; return; } const mm = m === 2 ? 2 : 1; res.r = { gold: res.r.gold * mm, keys: res.r.keys * mm, candy: res.r.candy || 0 }; closeModal(); showGot([[coin(), res.r.gold, 'gold'], [key(), res.r.keys, 'keys'], [candyIc(), res.r.candy, 'candy']].filter((x) => x[1] > 0)); };   // candy is never doubled
    const card = h('div', { class: 'card vcard' }, REAL.has('vault') ? pic('vault', '', 'vart') : chestPic(true, 'vart'), h('h2', {}, T('vault.title')),
      h('div', { class: 'vtime' }, T('vault.time') + ': ', tEl), h('div', { class: 'vmax' }, T('vault.max', { t: D.fmtTime(SIM.vaultCap(S)) })),
      h('div', { class: 'vrates' }, h('div', {}, coin(), rG), h('div', {}, key(), rK), cRow), cNote,
      h('div', { class: 'vnow' }, T('vault.now') + ':'), tiles,
      h('div', { class: 'vbtns' }, h('button', { class: 'btn green vclaim', onclick: () => claim(1) }, T('vault.claim')), NOW() - (S.vAdAt || 0) >= D.VAULT_AD_CD * 1000 ? adBtn(T('ad.x2'), () => claim(2), 'vclaim') : null));
    const tick = () => { const r = SIM.vaultReward(S); tEl.textContent = D.fmtTime(r.secs);
      rG.textContent = D.fmtRate(r.rate.gold * (1 + S.st.gold / 100)) + T('vault.rateG'); rK.textContent = D.fmtRate(r.rate.keys * 60) + T('vault.rateK');
      const cr = D.eventOn(NOW()) && (D.isEv(S.stage) || S.best >= D.EXTRA_UNLOCK) ? D.vaultCandy(S.stage) : 0; cRow.style.display = cr > 0 ? '' : 'none'; if (cr > 0) rC.textContent = D.fmtRate(cr) + T('vault.rateG'); cNote.textContent = T(D.isEv(S.stage) ? 'vault.candyNo2' : 'vault.candyHalf'); cNote.style.display = cr > 0 ? '' : 'none';   // in the campaign: "half the candy, sail to the event for more"   // in the event: candy a second, more on every lap
      const k = r.gold + '|' + r.keys + '|' + r.candy; if (k !== last) { last = k; tiles.innerHTML = ''; const c = D.eventOn(NOW()) && (D.isEv(S.stage) || S.best >= D.EXTRA_UNLOCK) ? r.candy : 0; tiles.append(rtile(coin(), fmt(r.gold)), rtile(key(), fmt(r.keys)), c > 0 ? rtile(candyIc(), fmt(c)) : ''); } };
    tick(); showModal('vault', card, { tick, full: true });
  };
  // "Received!": a glowing ribbon with stars, the reward tiles pop in; a tap anywhere closes it and the coins / keys fly to their counters
  function showGot(items, sub) {   // sub: what the reward is for (under "Received!")
    if (!items.length) return; if (window.AUDIO) AUDIO.sfx('popup');
    const tl = items.map(([ic, n, kind, lab], i) => { const t = rtile(ic, lab || fmt(n)); if (lab) t.classList.add('cos', kind === 'skin' ? 'sk' : kind); t.style.animationDelay = (0.25 + i * 0.12) + 's'; return t; });
    const stars = Array.from({ length: 14 }, (_, i) => h('i', { class: 'star', style: `left:${8 + ((i * 37) % 84)}%;top:${10 + ((i * 53) % 80)}%;animation-delay:${(i % 7) * 0.18}s;--z:${0.6 + (i % 3) * 0.3}` }));
    const box = h('div', { class: 'got' }, h('div', { class: 'ribbon' }, stars, h('b', {}, T('vault.got'))), sub ? h('div', { class: 'gsub' }, sub) : null, h('div', { class: 'rtiles' }, tl), h('div', { class: 'gnote' }, T('vault.close')));
    let closed = false;
    const close = () => { if (closed) return; closed = true;
      items.forEach(([, n, kind], i) => ['gold', 'gems', 'keys'].includes(kind) && flyTo(tl[i], kind === 'gold' ? el.gold : kind === 'gems' ? el.gems : el.keys, kind === 'gold' ? coin : kind === 'gems' ? gem : key, Math.min(10, 3 + Math.floor(Math.log10(n + 1) * 2))));
      ov.classList.add('closing'); setTimeout(() => ov.remove(), 260); };
    const ov = h('div', { class: 'gotov', onclick: close }, box); $('#app').append(ov);
    setTimeout(() => { if (!closed) ov.classList.add('ready'); }, 600);
  }
  function flyTo(from, to, mk, n) {
    if (!from || !to) return; const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    let fx = document.getElementById('fx'); if (!fx) { fx = h('div', { id: 'fx' }); $('#app').append(fx); }   // inside #app, under the popups
    for (let i = 0; i < n; i++) {
      const c = mk('fxcoin'); fx.append(c); const sx = a.left + a.width / 2 + (Math.random() - 0.5) * a.width, sy = a.top + a.height / 2 + (Math.random() - 0.5) * a.height, tx = b.left + b.width / 2, ty = b.top + b.height / 2;
      c.style.left = sx + 'px'; c.style.top = sy + 'px';
      c.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(-50%,-50%) translate(${(Math.random() - 0.5) * 60}px,${-20 - Math.random() * 30}px) scale(1.1)`, opacity: 1, offset: 0.3 },
        { transform: `translate(-50%,-50%) translate(${tx - sx}px,${ty - sy}px) scale(.6)`, opacity: 1 }], { duration: 650 + i * 40, easing: 'cubic-bezier(.5,0,.8,.6)' }).onfinish = () => { c.remove(); to.classList.remove('bump'); void to.offsetWidth; to.classList.add('bump'); setTimeout(() => to.classList.remove('bump'), 300); };   // taken off again: a leftover class replays the bump whenever the counter is moved (Shop)
    }
  }

  // ---------------------------------------------------------------- profile (tap the avatar): Profile tab (picture, name, id) + Settings tab
  const AVATARS = 17;                                                                  // avatar (the default) + avatar_1..avatar_5 (prompts in UI_STYLE_PROMPTS.md)
  const avName = (i) => (i ? 'avatar_' + i : 'avatar');
  const avatarPic = (c, i) => { i = i === undefined ? (S && S.prof ? S.prof.av : 0) : i; return REAL.has(avName(i)) ? pic(avName(i), '', c) : pic('avatar', 'avatar', c); };
  // the name: the CrazyGames username when logged in, else "Captain 4821" (4 digits made once per save); players cannot edit it (CrazyGames rule)
  const cgName = () => (window.CG && CG.userName ? CG.userName() : '');
  const playerName = () => cgName() || T('hud.name') + ' ' + ((S && S.prof && S.prof.num) || '');
  function ensureNum() { if (!S.prof.num) cmd({ k: 'prof', p: { num: String(1000 + Math.floor(Math.random() * 9000)) } }); }
  function ensureId() { if (!S.prof.id) { let id = ''; try { id = crypto.randomUUID(); } catch (e) { id = Date.now().toString(16) + '-' + Math.floor(Math.random() * 1e9).toString(16); } cmd({ k: 'prof', p: { id } }); } }
  // avatar frames: a coloured ring (CSS) around the round avatar; drawn art ui_frame_<id> is laid over it once it exists
  const frameOf = (id) => D.FRAMES.find((f) => f.id === id) || D.FRAMES[0];
  const FRART = { 1: [-15, -11, 130], 3: [-12.7, -14.6, 125], 5: [-10.7, -14.8, 120], 6: [-13, -13, 126], 7: [-12.2, -13, 126], 8: [-10.5, -12.4, 120] };   // 5: the vine ring overlaps the avatar's edge a little, so it is no bigger than the other frames   // frame art placed so its hole sits on the round avatar: [left %, top %, size %]
  function dressFrame(box, id) {
    const f = frameOf(id === undefined ? (S.prof.frame || 0) : id); box.classList.toggle('hasfr', f.id > 0); box.style.setProperty('--fr1', f.c[0]); box.style.setProperty('--fr2', f.c[1]);
    const old = box.querySelector('.frart'); if (old) old.remove(); if (f.id > 0 && REAL.has('ui_frame_' + f.id)) { const fa = pic('ui_frame_' + f.id, '', 'frart'), q = FRART[f.id]; if (q) fa.style.cssText = 'left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + '%!important;height:' + q[2] + '%!important'; box.append(fa); }
    return box;
  }
  const framedAv = (cls, id, avI) => dressFrame(h('div', { class: cls }, avatarPic('', avI)), id);   // an avatar inside a given frame (pickers, the day-7 card)
  function refreshWho() { if (!el.avBox) return; el.avBox.querySelector('.av').replaceWith(avatarPic('av')); dressFrame(el.avBox); el.pn.textContent = playerName(); }
  const avOk = (i) => i === 0 || (REAL.has(avName(i)) && (i < 6 || (S.prof.avs || []).includes(i)));   // 6+: event avatars, owned once won
  const seen = (k) => (S.prof.seen && S.prof.seen[k]) || [0];   // avatars / frames already tapped once (the default ones count as seen)
  const newAv = (i) => avOk(i) && !seen('av').includes(i), newFr = (id) => S.prof.frames.includes(id) && !seen('fr').includes(id);
  const markSeen = (k, id) => { if (seen(k).includes(id)) return; const sn = Object.assign({ av: [0], fr: [0] }, S.prof.seen || {}); sn[k] = sn[k].concat(id); cmd({ k: 'prof', p: { seen: sn } }); };
  const anyNewAv = () => Array.from({ length: AVATARS }, (_, i) => i).some(newAv), anyNewFr = () => D.FRAMES.some((f) => newFr(f.id));
  const newFrames = () => anyNewAv() || anyNewFr();   // something new in the avatar / frame pickers
  function openProfile(tab) {
    ensureId(); tab = tab || 'prof'; if (!(S.hints && S.hints.avatar)) cmd({ k: 'hint', id: 'avatar' });
    const tabs = h('div', { class: 'ptabs' }, ['prof', 'set'].map((t) => h('button', { class: t === tab || (t === 'set' && tab === 'reset') ? 'on' : '', onclick: () => { if (t !== tab) openProfile(t); } }, T(t === 'prof' ? 'prof.tab' : 'set.title'), t === 'prof' && newFrames() ? h('div', { class: 'hdot' }, '!') : null)));   // new avatars / frames: "!" on the Profile tab too
    let body;
    if (tab === 'prof') {
      const nameIn = h('div', { class: 'pname' }, playerName());   // CrazyGames: the name is never edited (the account's username, or "Captain 1234" for a guest)
      body = h('div', { class: 'pbox' },
        h('div', { class: 'pav' }, dressFrame(h('div', { class: 'avframe' }, avatarPic('pimg'))), h('button', { class: 'btn blue small pchg', onclick: () => openAvatars(!anyNewAv() && anyNewFr() ? 'fr' : 'av') }, T('prof.change'), newFrames() ? h('div', { class: 'hdot' }, '!') : null)),
        h('div', { class: 'pright' }, h('div', { class: 'plab' }, T('prof.name')), h('div', { class: 'pfield ro' }, nameIn)));
    } else body = tab === 'reset' ? resetBody() : settingsBody();
    showModal('profile', h('div', { class: 'card pcard' }, h('h2', {}, T(tab === 'prof' ? 'prof.title' : 'set.title')), h('div', { class: 'pmain' }, body), tabs, h('div', { class: 'setver' }, 'v' + D.VERSION + ' · Cozy Wyvern'), xBtn()), { full: true });   // the same card size for Profile and Settings; version + maker under the tabs
  }
  function settingsBody() {
    const sw = (on, set) => h('div', { class: 'toggle' }, h('button', { class: on ? 'sel' : '', onclick: () => { set(true); openProfile('set'); } }, T('set.on')), h('button', { class: on ? '' : 'sel', onclick: () => { set(false); openProfile('set'); } }, T('set.off')));
    const langName = ((D.LANGS || []).find((x) => x[0] === D.lang) || [0, 'English'])[1];
    return h('div', { class: 'sbody' }, h('div', { class: 'setrow' }, h('span', { class: 'lab' }, REAL.has('ui_globe') ? pic('ui_globe') : null, T('set.lang')),
        h('div', { class: 'langwrap' }, h('button', { class: 'btn blue langbtn', onclick: (e) => e.currentTarget.parentNode.classList.toggle('open') }, h('span', {}, langName), h('i', { class: 'tri' })),
          h('div', { class: 'ldrop' }, (D.LANGS || [['en', 'English'], ['uk', 'Українська']]).map(([l, name]) => h('button', { class: 'lrow' + (D.lang === l ? ' sel' : ''), onclick: () => {
            if (D.lang !== l) { D.setLang(l); cmd({ k: 'lang', l }); UI.rebuild(true); } openProfile('set'); } }, h('span', {}, name), D.lang === l ? I('check') : null))))),   // the current language; tap: the list drops down under it
      h('div', { class: 'setrow' }, h('span', { class: 'lab' }, I('speaker'), T('set.sound')), sw(!!S.sfx, (v) => cmd({ k: 'sfx', on: v }))),
      h('div', { class: 'setrow' }, h('span', { class: 'lab' }, I('note'), T('set.music')), sw(S.music !== 0, (v) => cmd({ k: 'music', on: v }))),
      h('div', { class: 'setrow' }, h('span', { class: 'lab' }, I('stats'), T('set.gfx')), sw(!S.gfx, (v) => { cmd({ k: 'gfx', low: !v }); if (window.LIB) LIB.setLow(!v); })),   // high graphics: fog, rays, reflections
      h('div', { class: 'setrow' }, h('span', { class: 'lab' }, I('vibrate'), T('set.vib')), sw(S.vib !== 0, (v) => { cmd({ k: 'vib', on: v }); if (v && navigator.vibrate) try { navigator.vibrate(30); } catch (e) {} })),
      h('div', { class: 'setbtns' }, h('button', { class: 'btn blue howbtn', onclick: () => UI.openGuide() }, T('gd.how')), h('button', { class: 'btn red resetbtn', onclick: () => openProfile('reset') }, T('set.reset'))));
  }
  function resetBody() {                                                             // a confirm step before wiping the save
    return h('div', { class: 'sbody rconf' }, h('div', { class: 'rq' }, T('set.resetQ')), h('div', { class: 'rt' }, T('set.resetTxt')),
      h('div', { class: 'btns' }, h('button', { class: 'btn blue', onclick: () => openProfile('set') }, T('set.cancel')),
        h('button', { class: 'btn red', onclick: () => { closeModal(); if (UI.resetGame) { UI.resetGame(); toast(T('set.resetDone'), 'good', 'star'); } } }, T('set.resetYes'))));
  }
  const openSettings = () => openProfile('set');
  // avatar picker: Avatar tab (6 pictures; the ones not drawn yet are locked) and an empty Frame tab for later
  let avScroll = { av: 0, fr: 0 };   // where each picker list was scrolled (a pick re-draws the window)
  function openAvatars(tab) {
    let body;
    const all = Array.from({ length: AVATARS }, (_, i) => i), got = (S.prof.avs || []).filter((i) => i < AVATARS && avOk(i));   // owned first, in the order they were won (the newest last of them), then the locked ones
    const avOrder = all.filter((i) => avOk(i) && !got.includes(i)).concat(got, all.filter((i) => !avOk(i)));
    const frOrder = S.prof.frames.map(frameOf).filter((f, k, arr) => arr.indexOf(f) === k).concat(D.FRAMES.filter((f) => !S.prof.frames.includes(f.id)));
    if (tab === 'av') body = h('div', { class: 'avgrid' }, avOrder.map((i) => { const ok = avOk(i), sel = S.prof.av === i;
      return h('button', { class: 'avopt' + (sel ? ' sel' : '') + (ok ? '' : ' lock'), onclick: () => { if (!ok) { toast(T(i === 14 ? 'av.lockAch' : i === 15 ? 'av.lockLogin' : i === 16 ? 'av.lockIsle' : 'prof.locked'), '', 'lock'); return; } markSeen('av', i); cmd({ k: 'prof', p: { av: i } }); refreshWho(); openAvatars('av'); } },
        ok ? avatarPic('', i) : I('lock'), sel ? h('i', { class: 'avsel' }, I('check')) : null, newAv(i) ? h('div', { class: 'hdot' }, '!') : null); }));
    else body = h('div', { class: 'avgrid frgrid' }, frOrder.map((f) => { const own = S.prof.frames.includes(f.id), sel = (S.prof.frame || 0) === f.id;
      return h('button', { class: 'avopt fropt' + (sel ? ' sel' : '') + (own ? '' : ' lock'), onclick: () => { if (!own) { toast(T(f.arena ? 'fr.lockA' : f.ev ? 'fr.lockE' : f.ach ? 'fr.lockAch' : f.isle ? 'av.lockIsle' : 'fr.lock'), '', 'lock'); return; } markSeen('fr', f.id); cmd({ k: 'prof', p: { frame: f.id } }); refreshWho(); openAvatars('fr'); } },
        framedAv('frprev', f.id), h('small', {}, T('fr.' + f.id)), own ? null : h('i', { class: 'frlock' }, I('lock')), sel ? h('i', { class: 'avsel' }, I('check')) : null, newFr(f.id) ? h('div', { class: 'hdot' }, '!') : null); }));
    const tabs = h('div', { class: 'ptabs' }, ['av', 'fr'].map((t) => h('button', { class: t === tab ? 'on' : '', onclick: () => { if (t !== tab) openAvatars(t); } }, T(t === 'av' ? 'prof.avatars' : 'prof.frames'), (t === 'fr' ? anyNewFr() : anyNewAv()) ? h('div', { class: 'hdot' }, '!') : null)));
    showModal('profile', h('div', { class: 'card pcard' }, h('h2', {}, T(tab === 'av' ? 'prof.avatars' : 'prof.frames')), h('div', { class: 'pmain' }, body), tabs, h('div', { class: 'setver', style: 'visibility:hidden' }, 'v'), h('button', { class: 'x', onclick: () => openProfile('prof') }, I('close'))), { full: true });
    const key = tab === 'av' ? 'av' : 'fr'; body.scrollTop = avScroll[key]; body.addEventListener('scroll', () => { avScroll[key] = body.scrollTop; }, { passive: true });
  }
  function openStats() {
    const st = S.st, pct = (v) => (Math.round(v * 10) / 10) + '%';
    const c = (icon, label, val, col, sub, wide) => h('div', { class: 'stc' + (wide ? ' wide' : ''), style: col ? '--sc:' + col : '' }, typeof icon === 'string' ? I(icon) : icon, h('small', {}, label), h('b', {}, val, sub ? h('span', { class: 'sub2' }, '  ' + sub) : null));
    showModal('stats', h('div', { class: 'card' }, xBtn(), h('h2', {}, T('stats.title')),
      h('div', { class: 'pwr' }, I('power'), h('div', {}, h('small', {}, T('hud.cp')), h('b', {}, fmt(st.cp)))),
      h('div', { class: 'lbl' }, T('stats.main')),
      h('div', { class: 'stgrid' }, c('sword', T('st.atk'), fmt(st.atk), '#ffa066'), c('heart', T('st.hp'), fmt(st.hp), '#7dff9a'), c('shield', T('st.def'), fmt(st.def), '#7cc8ff', pct(st.red * 100)),
        c('wind', T('st.spd'), fmt(st.spd), '#ffe066', (1 / st.interval).toFixed(2) + '/s')),
      h('div', { class: 'lbl' }, T('stats.extra')),
      h('div', { class: 'stgrid' }, c('star', T('af.crit'), pct(st.crit), '#ffd04d'), c(pic('ui_critdmg', 'power'), T('af.critdmg'), pct(st.critdmg), '#ff9a5a'), c('wind', T('af.dodge'), pct(st.dodge), '#9fe3ff'),
        c('swords', T('af.counter'), pct(st.counter), '#ff8a8e'), c(pic('ui_vamp', 'heart'), T('af.vamp'), pct(st.vamp), '#ff6b8a'), c(coin(), T('af.gold'), '+' + pct(st.gold), '#ffd04d'),
        c(rankImg(S.rank), T('stats.rank') + ' · ' + D.rankName(S.rank), '+' + Math.round((D.rankMul(S.rank) - 1) * 100) + '%', '#fff3b0', '', true))));
  }
  function claimQuest() {
    const q = SIM.questState(S);
    if (!q.done) { toast(D.questText(q.q), '', 'scroll'); return; }
    cmd({ k: 'questClaim' });
  }

  // ---------------------------------------------------------------- build
  // ---------------------------------------------------------------- dev cheat menu (live preview, or ?cheat in a build): the gear button on the battle field or the ` key
  const CHEATS = !window.__STATIC__ || (/[?&]cheat\b/.test(location.search) && !window.__CG_BUILD__);   // never on CrazyGames
  const cheatSel = { slot: 0, tier: 4, kind: 0, star: 0, lvl: 0, diff: 0, loc: 0, bat: 1 };
  const cheatReload = () => { const u = new URL(location.href); u.searchParams.delete('fresh'); location.href = u.toString(); };   // keeps the save (?fresh would drop it)
  function openCheat() {
    const ch = (what, n, extra) => { cmd(Object.assign({ k: 'cheat', what, n }, extra || {})); openCheat(); };
    const sel = (key, opts, f) => h('select', { onchange: (e) => { cheatSel[key] = +e.target.value; if (f) f(); else openCheat(); } },
      opts.map(([v, label]) => { const o = h('option', { value: v }, label); if (cheatSel[key] === v) o.selected = true; return o; }));
    const num = (val, f) => h('input', { type: 'number', min: 0, value: val, onchange: (e) => f(Math.max(0, Math.floor(+e.target.value || 0))) });
    const b = (label, f, cls) => h('button', { class: 'btn ' + (cls || 'dark'), onclick: f }, label);
    const row = (title, ...kids) => h('div', { class: 'chrow' }, h('small', {}, title), h('div', { class: 'chk' }, kids));
    const c = cheatSel, lvl = c.lvl || S.lvl, preview = { slot: Math.max(0, c.slot), tier: c.tier, k: c.kind, s: c.star || 0 };
    const item = h('div', { class: 'chitem', style: tstyle(c.tier) },
      h('div', { class: 'slot' + tierCls(c.tier), style: tstyle(c.tier) }, itemPic(preview.slot, null, preview)),
      h('div', {}, h('b', {}, D.itemName(preview)), h('small', {}, T('tier.' + c.tier) + (c.slot < 0 ? ' · ×12' : '') + ' · ' + T('hud.lvl') + ' ' + lvl)));
    const res = (what, icon, amts) => row(icon, amts.map((a) => b('+' + fmt(a), () => ch(what, a))));
    const stage = c.diff * D.WORLD * D.NLOC + c.loc * D.WORLD + (c.bat - 1);
    showModal('cheat', h('div', { class: 'card cheat' }, h('h2', {}, 'Чит-меню'), h('button', { class: 'x', onclick: closeModal }, I('close')),
      h('div', { class: 'chsec' }, 'Ресурси'),
      res('gold', coin(), [1e5, 1e9, 1e15]), res('gold', coin(), [1e21, 1e27, 1e33]), res('gems', gem(), [100, 1e3, 1e5]), res('keys', key(), [10, 100, 1e3]),
      h('div', { class: 'chsec' }, 'Острів у тумані'),
      h('div', { class: 'btns' }, b(localStorage.getItem('cc_isle') === '1' ? 'Острів: вимкнути' : 'Острів: увімкнути зараз', () => { try { if (localStorage.getItem('cc_isle') === '1') localStorage.removeItem('cc_isle'); else localStorage.setItem('cc_isle', '1'); } catch (e) {} cheatReload(); }, 'blue'), b('+10 ходів', () => ch('isleMv', 0))),
      h('div', { class: 'chsec' }, 'Предмет'),
      item,
      row('Слот', sel('slot', [[-1, 'Усі 12 слотів'], ...D.SLOTS.map((s, i) => [i, T('slot.' + s.id)])])),
      row('Рідкість', sel('tier', D.TIERS.map((_, i) => [i, (i + 1) + '. ' + T('tier.' + i)]))),
      row('★ (престиж)', sel('star', [[0, 'без ★'], [1, '★ ×10'], [2, '★★ ×100'], [3, '★★★ ×1000']])),
      row('Варіант', sel('kind', [[0, 'A'], [1, 'B']]), h('span', { class: 'chl' }, 'Рів.'), num(lvl, (v) => { c.lvl = v; openCheat(); })),
      h('div', { class: 'btns' }, b('В порівняння', () => { cmd({ k: 'cheat', what: 'item', slot: c.slot, tier: c.tier, kind: c.kind, star: c.star, lvl }); closeModal(); }, 'blue'),
        b('Одразу спорядити', () => ch('item', 0, { slot: c.slot, tier: c.tier, kind: c.kind, star: c.star, lvl, equip: true }))),
      h('div', { class: 'chsec' }, 'Престиж (скриня ' + ('★'.repeat(S.chestStar || 0) || 'без ★') + ' рів. ' + S.chestLv + ' · ' + (S.reborn ? 'престиж рів. ' + (S.lvl - 99) : 'рів. ' + S.lvl) + ')'),
      h('div', { class: 'btns' }, b('Скриня рів. 30', () => ch('chest', 30)), [0, 1, 2, 3].map((k) => b(k ? '★'.repeat(k) : 'Без ★', () => ch('chestStar', k), (S.chestStar || 0) === k ? 'gold' : 'dark'))),
      h('div', { class: 'btns' }, b('Легенда 100 + повний досвід', () => { ch('rank', D.RANKS.length - 1); ch('lvl', 100); ch('xpFull', 0); }), b('Переродитися', () => ch('reborn', 0)), b('Престиж +10 рівнів', () => ch('reborn', 10)), b('Скасувати переродження', () => ch('unreborn', 0))),
      h('div', { class: 'btns' }, b('Заповнити досвід', () => ch('xpFull', 0)), b('Відкрити вікно звань', () => { closeModal(); openRank(); }), b('Відкрити вікно скрині', () => { closeModal(); openUpgrade(); })),
      h('div', { class: 'chsec' }, 'Карта скарбів (вузлів: ' + (S.mapN || 0) + ' / ' + D.MAPN.length + ')'),
      h('div', { class: 'btns' }, b('Скинути', () => ch('mapN', 0)), b('+10 вузлів', () => ch('mapN', (S.mapN || 0) + 10)), b('До 100 рівня (161)', () => ch('mapN', 161)), b('Уся карта', () => ch('mapN', D.MAPN.length))),
      h('div', { class: 'chsec' }, 'Досягнення й завдання (виконано: ' + (S.ach || []).length + ' / ' + D.ACH.length + ')'),
      h('div', { class: 'btns' }, b('Усі досягнення', () => ch('achAll', 0)), b('Скинути досягнення', () => ch('achReset', 0)), b('Набити лічильники', () => ch('grind', 0)), b('+10 000 валюти івенту', () => ch('candy', 10000))),
      h('div', { class: 'chsec' }, 'Прогрес'),
      row(T('hud.lvl') + ' ' + S.lvl + ' (макс ' + D.RANKS[S.rank].cap + ')', num(S.lvl, (v) => ch('lvl', v))),
      row('Звання', sel('rank', D.RANKS.map((_, i) => [i, D.rankName(i)]), () => ch('rank', cheatSel.rank))),
      row(T('chest.lv') + ' ' + S.chestLv, num(S.chestLv, (v) => ch('chest', v))),
      row('Бій', sel('diff', Array.from({ length: 8 }, (_, i) => [i, D.diffName(i)])), sel('loc', D.LOCS.map((l, i) => [i, (i + 1) + '. ' + T('loc.' + l.id)])),
        sel('bat', Array.from({ length: D.WORLD }, (_, i) => [i + 1, String(i + 1)]))),
      h('div', { class: 'btns' }, b('Перейти: ' + D.stageName(stage), () => { cmd({ k: 'cheat', what: 'stage', n: stage }); closeModal(); }, 'blue'), b('До боса', () => { cmd({ k: 'cheat', what: 'boss' }); closeModal(); })),
      h('div', { class: 'btns' }, b('Перемогти раунд', () => ch('win')), b('Повне HP', () => ch('heal'))),
      h('div', { class: 'btns' }, b('+1000 перлин і жетонів', () => ch('mat', 1000)), b('Фігура й Капітан: рів. 1', () => ch('spLv', 1)), b('… рів. 15', () => ch('spLv', 15)), b('… рів. 30', () => ch('spLv', 30)), b('… рів. 50', () => ch('spLv', 50))),
      h('div', { class: 'btns' }, b('Спроби полювання: 3', () => ch('huntTries')), b('Квитки арени +3', () => ch('arenaTk')), b('Усі косметичні предмети', () => ch('cosmetics')), b('Батл пас: 100 рівень', () => ch('bp100')), b('Гарбузові скрині +3', () => ch('pch')), b('Відкрити Полювання', () => { S.best = Math.max(S.best, D.HUNT_UNLOCK); openCheat(); })),
      h('div', { class: 'btns' }, b('Відкрити Крамницю', () => { S.best = Math.max(S.best, D.SHOP_UNLOCK); openCheat(); }), b('Щоденний вхід знову', () => { S.shop.login.last = -1; S.v.cur++; openCheat(); })),
      h('div', { class: 'chsec' }, 'Івент (зараз: ' + D.EVENT.id + ')'),
      h('div', { class: 'btns' }, ...['night', 'frost'].map((id) => b(id === 'night' ? 'Ніч привидів' : 'Крижаний флот', () => { try { localStorage.setItem('cc_ev', id); } catch (e) {} cheatReload(); }, D.EVENT.id === id ? 'blue' : ''))),
      h('div', { class: 'btns one' }, b('Івент за датою (як у гравців)', () => { try { localStorage.removeItem('cc_ev'); } catch (e) {} cheatReload(); })),
      h('div', { class: 'btns one' }, b('Зняти все спорядження', () => ch('strip'), 'red')),
      h('div', { class: 'chsec' }, 'Звуки (натисни, щоб послухати)'),
      h('div', { class: 'chsnd' }, ['shot', 'hit', 'crit', 'splash', 'kill', 'msink', 'coin', 'key', 'eshot', 'hurt', 'dodge', 'boss', 'bossdie', 'sunk', 'clear', 'open', 'sell', 'levelup'].map((n) =>
        h('button', { class: 'btn dark', onclick: () => window.AUDIO && AUDIO.sfx(n) }, n)))
    ), { full: true });
  }
  if (CHEATS) addEventListener('keydown', (e) => { if (e.code === 'Backquote' && S) { if (modalKind === 'cheat') closeModal(); else openCheat(); } });

  // ---------------------------------------------------------------- Hunts (bottom tab 2): a pane over the gear panel with the hunt cards; a card opens the stage picker
  let huntOpen = false, huntSel = {}, huntCur = 'gold', huntDay = -1;
  const huntSt = (hk) => (hk === 'gold' ? S.hunt : hk === 'isle' ? { best: 9, tries: 1 } : S.hunt.x[hk]);
  const huntArt = (n) => !!(window.ASSETS && ASSETS[n]);                              // optional painted art (HUNT_PROMPTS.md): ui_huntkey, bg_hunts, hunt_card_1
  const matPic = (m) => (huntArt('mat_' + m) ? h('img', { src: keepLoad(A('mat_' + m)), alt: '' }) : I(m));   // sea pearl / pirate token (SPECIAL_PROMPTS.md), drawn icons until the art comes
  const rwChip = (ic, v) => h('div', { class: 'hrw' }, ic, h('b', {}, fmt(v)));
  const rwChips = (r) => [r.gold ? rwChip(coin(), r.gold) : null, r.gems ? rwChip(gem(), r.gems) : null, r.pearl ? rwChip(matPic('pearl'), r.pearl) : null, r.medal ? rwChip(matPic('medal'), r.medal) : null, r.keys ? rwChip(key(), r.keys) : null].filter(Boolean);
  const hTicket = (hk) => (hk === 'gold' ? ticket() : huntArt('ui_ticket_' + hk) ? h('img', { src: keepLoad(A('ui_ticket_' + hk)), alt: '' }) : I('clock'));   // each hunt's own entry ticket (diving helmet / ghost lantern)
  const ticket = () => (huntArt('ui_huntkey') ? h('img', { src: keepLoad(A('ui_huntkey')), alt: '' }) : key());
  // ---------------------------------------------------------------- the Events page (the centre tab): a card per event like the hunts,
  // its dates and state; a tap opens a short summary; the event on now has its button (Set sail / Open), the next one a countdown
  let evOpen = false, evExp = '', evSec = -1, evFresh = false;
  const fmtDay = (t) => new Date(t).toLocaleDateString(D.lang || 'en', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const evArch = (e) => { const now = NOW(), E = D.EVDEFS[e.id]; return e.id !== D.EVENT.id && (now >= e.end || (!!E && E.start < D.EVENT.start)); };   // an event that is over (or older than the running one): the archive
  const evsList = () => { const now = NOW(); return D.EVENTS.filter((e) => !evArch(e) && (now < e.end || (e.id === D.EVENT.id && bpReady()))); };
  const evsArch = () => D.EVENTS.filter(evArch);   // over: gone (the running one stays while its gifts wait)   // over: gone (Halloween stays while gifts wait)
  const evsReady = () => (D.eventOn(NOW()) && bpReady()) || prepReady() || (!D.eventOn(NOW()) && bpReady());
  function closeOtherPanes() { if (huntOpen) { huntOpen = false; renderHunts(); } if (shopOpen) { shopOpen = false; renderShop(); } if (mapOpen) { mapOpen = false; renderMap(); } if (arOpen) { arOpen = false; renderArena(); } }
  function closeEvents() { if (evOpen) { evOpen = false; renderEvents(); } }
  function toggleEvents() {
    if (S.best < D.EXTRA_UNLOCK) { toast(T('ev.lock'), '', 'lock'); return; }
    if (window.AUDIO) AUDIO.sfx('page');
    evOpen = !evOpen; if (evOpen) { closeOtherPanes(); evFresh = true; } renderEvents();
  }
  function evCard(e) {
    const arch = evArch(e), now = NOW(), live = !arch && now >= e.start && now < e.end, past = arch || now >= e.end, open = evExp === e.id, inEv = D.isEv(S.stage);
    const icon = e.mystery ? h('i', { class: 'eic eq' }, '?') : e.icon && REAL.has(e.icon) ? evIcon('eic', e.icon) : e.id === 'night' ? evIcon('eic', 'ui_event_pumpkin') : snowIc('eic');
    const art = REAL.has(e.card) || huntArt(e.card) ? h('img', { src: keepLoad(A(e.card)), class: 'eart', alt: '' })
      : h('div', { class: 'ebg ebg-' + e.id }, e.fb && huntArt(e.fb) ? h('img', { src: keepLoad(A(e.fb)), class: 'eart', alt: '' }) : null, h('div', { class: 'ebgic' }, e.mystery ? h('b', { class: 'ebq' }, '?') : evIcon('', e.icon)));   // until its picture is drawn
    const st = past ? 'ended' : live ? (e.soon ? 'soon' : 'now') : 'next';
    const stop = (f) => (ev) => { ev.stopPropagation(); f(); };
    let btn;
    const cur = e.id === D.EVENT.id;
    if (cur && live) btn = h('button', { class: 'btn ' + (inEv ? 'blue' : 'gold') + ' ego', onclick: stop(() => { const r = cmd(inEv ? { k: 'evBack' } : { k: 'evGo', now: NOW() }); if (r.ok) { evOpen = false; renderEvents(); } else toast(S.arenaOn || S.hunt.on ? T('ar.busy') : '…', 'bad', 'clock'); }) }, T(inEv ? 'ev.back' : 'ev.go'));
    else if (arch) btn = null;   // the archive: no button
    else if (cur && past) btn = h('button', { class: 'btn purple ego', onclick: stop(() => openBP()) }, T('bp.title'), h('div', { class: 'hdot' }, '!'));
    else if (e.id === 'prep' && live) btn = h('button', { class: 'btn gold ego', onclick: stop(() => openPrep()) }, T('evs.open'), prepReady() ? h('div', { class: 'hdot' }, '!') : null);
    else if (!live) btn = h('div', { class: 'btn dark ego ewait' }, I('clock'), h('b', { class: 'ecd', 'data-t': e.start }, ARENA.fmtLeft(Math.max(0, e.start - now))));
    else btn = h('div', { class: 'btn dark ego ewait' }, I('clock'), h('b', {}, T('evs.soon')));
    const pts = !arch && e.soon ? [T('evs.info')] : (T('evs.' + e.id + '.how') || '').split('|').filter(Boolean);   // the coming events: "Info coming soon"
    let extra = null;
    if (arch) { const m = (S.evHist || {})[e.id], E = D.EVDEFS[e.id] || {};   // the archive: "this event is over" and what the player did there
      const cic = REAL.has('ui_' + E.cur) ? pic('ui_' + E.cur, '') : candyIc(), far = m && m.best >= 0 ? D.diffName(Math.floor(m.best / (D.WORLD * D.EVN))) + ' ' + D.stageName(m.best % (D.WORLD * D.EVN)) : '—';
      pts.length = 0; pts.push(T('evs.over'));
      extra = m ? h('div', { class: 'erow' }, h('div', { class: 'echip' }, I('up'), h('b', {}, String(m.lvl))), h('div', { class: 'echip' }, I('map'), h('b', {}, far)), h('div', { class: 'echip' }, cic, h('b', {}, fmt(m.tot))), h('div', { class: 'echip' }, I('star'), h('b', {}, m.bp + ' / ' + D.BP_N)))
        : h('div', { class: 'enone' }, T('evs.notPlayed')); }
    else if (cur && (live || past)) { const pos = inEv ? S.stage - D.EVB : S.evt.st, lap = Math.floor(pos / (D.WORLD * D.EVN));
      extra = h('div', { class: 'erow' }, h('div', { class: 'echip' }, T('ev.lap') + ': ', h('b', {}, D.diffName(lap))), h('div', { class: 'echip' }, candyIc(), h('b', {}, fmt(S.evt.tot))),
        h('button', { class: 'btn purple ebp', onclick: stop(() => openBP()) }, evIcon(''), h('span', {}, T('bp.title')), bpReady() ? h('div', { class: 'hdot' }, '!') : null)); }
    else if (e.id === 'prep' && live) { SIM.prepSync(S); extra = h('div', { class: 'erow' }, h('div', { class: 'echip' }, snowIc(''), h('b', {}, String(S.prep.sn)), h('span', {}, T('prep.sn')))); }
    return h('div', { class: 'ecard st-' + st + (open ? ' open' : ''), 'data-id': e.id, onclick: () => toggleEvCard(e.id) },
      h('div', { class: 'etop' }, art, h('div', { class: 'eshade' }),
        h('div', { class: 'etitle' }, icon, h('span', {}, T(e.name))), h('div', { class: 'estate' }, T('evs.st.' + st)),
        h('div', { class: 'edate' }, e.mystery ? T('evs.from', { d: fmtDay(e.start) }) : fmtDay(e.start) + ' – ' + fmtDay(e.end - 864e5)), btn, h('i', { class: 'emore' }, '▼')),
      h('div', { class: 'edetw' }, h('div', { class: 'edet' }, h('div', { class: 'epts' }, pts.map((t) => h('p', {}, t))), extra)));   // always there: opening / closing only slides it (CSS grid rows 0fr → 1fr)
  }
  function toggleEvCard(id) {   // a tap opens the summary, a second tap closes it; one open at a time; no re-draw, so it slides
    evExp = evExp === id ? '' : id; if (window.AUDIO) AUDIO.sfx('click');
    for (const c of el.evPane.querySelectorAll('.ecard')) c.classList.toggle('open', c.dataset.id === evExp);
  }
  function renderEvents() {
    const p = el.evPane; if (!p) return;
    if (!evOpen) { if (p.classList.contains('on') && !p.classList.contains('closing')) { p.classList.add('closing'); setTimeout(() => { p.classList.remove('on', 'closing'); }, 220); } return; }
    if (!p.classList.contains('on')) { p.classList.add('enter'); clearTimeout(p._en); p._en = setTimeout(() => p.classList.remove('enter'), 700); } p.classList.remove('closing'); p.classList.add('on');
    p.style.backgroundImage = huntArt('bg_events') ? 'url(' + A('bg_events') + ')' : huntArt('bg_hunts') ? 'url(' + A('bg_hunts') + ')' : '';
    placePane(p); const sy = p.scrollTop; p.innerHTML = '';
    const list = evsList(), now = NOW();
    if (evFresh || (evExp && !list.some((e) => e.id === evExp) && !evsArch().some((e) => e.id === evExp))) { const cur = list.find((e) => now >= e.start && now < e.end && !e.soon); evExp = cur ? cur.id : ''; }   // on opening the page: the event on now starts opened
    const cards = list.map(evCard); if (evFresh) cards.forEach((c, i) => { c.classList.add('ein'); c.style.animationDelay = (0.05 + i * 0.08) + 's'; }); evFresh = false;   // the cards rise in one by one
    const arch = evsArch().map(evCard);
    p.append(h('h3', {}, T('evs.title')), ...cards, ...(arch.length ? [h('h3', { class: 'earch' }, T('evs.archive')), ...arch] : [])); p.scrollTop = sy;
    for (const t of p.querySelectorAll('.etitle span')) { let f = parseFloat(getComputedStyle(t).fontSize); for (let i = 0; i < 12 && t.scrollWidth > t.clientWidth + 1; i++) { f *= 0.93; t.style.fontSize = f + 'px'; } }   // a long name (German …) shrinks to fit beside the state badge
  }
  function toggleHunts() {
    if (S.best < D.HUNT_UNLOCK) { toast(T('hunt.lockTab'), '', 'lock'); return; }
    if (window.AUDIO) AUDIO.sfx('page');
    huntOpen = !huntOpen; if (huntOpen) closeEvents(); if (arOpen && huntOpen) { arOpen = false; renderArena(); } if (huntOpen && shopOpen) { shopOpen = false; renderShop(); } if (huntOpen && mapOpen) { mapOpen = false; renderMap(); } renderHunts();
  }
  function renderHunts() {
    const p = el.huntPane; if (!p) return;
    if (!huntOpen) { if (p.classList.contains('on') && !p.classList.contains('closing')) { p.classList.add('closing'); setTimeout(() => { p.classList.remove('on', 'closing'); }, 220); } return; }   // fades out
    if (!p.classList.contains('on')) { p.classList.add('enter'); clearTimeout(p._en); p._en = setTimeout(() => p.classList.remove('enter'), 700); } p.classList.remove('closing'); p.classList.add('on');
    p.style.backgroundImage = huntArt('bg_hunts') ? 'url(' + A('bg_hunts') + ')' : '';
    placePane(p);   // a page over the game (the panel only on PC), the tab bar stays below it
    p.innerHTML = '';
    const cards = D.HUNTS.map((d) => { const hs = huntSt(d.id), open = D.huntOpen(S, d.id);
      return h('div', { class: 'hcard' + (open ? '' : ' hlocked'), onclick: () => (open ? openHunt(d.id, Infinity) :   // opens on the newest stage open
 toast(T('hunt.lockLvl', { n: d.lvl }), '', 'lock')) },
        huntArt(d.card) ? h('img', { src: keepLoad(A(d.card)), class: 'hart', alt: '' }) : [h('div', { class: 'hbg' }), h('img', { src: keepLoad(A('boss_' + (d.boss || 'kraken'))), class: 'hboss', alt: '' }), h('img', { src: keepLoad(A('ship_hull_2')), class: 'hship', alt: '' })],
        h('div', { class: 'htitle' }, d.mat ? matPic(d.mat) : coin(), T(d.name)),
        h('button', { class: 'hinfo', title: T('hunt.hint'), onclick: (e) => { e.stopPropagation(); huntInfo(d); } }, 'i'),   // (i) in the card's top-right corner
        open ? h('div', { class: 'htries' }, hTicket(d.id), hs.tries + '/' + D.HUNT.tries) : h('div', { class: 'htries' }, I('lock'), T('hunt.lockLvl', { n: d.lvl })),
        open && hs.tries < 1 && adGo('hunt', () => cmd({ k: 'adRw', what: 'hunt', h: d.id }).ok && renderHunts(), hTicket(d.id), 'henter') ? adGo('hunt', () => cmd({ k: 'adRw', what: 'hunt', h: d.id }).ok && renderHunts(), hTicket(d.id), 'henter')
          : open ? h('button', { class: 'btn gold henter' }, T('hunt.enter'), hs.tries > 0 ? h('div', { class: 'hdot' }, '!') : null) : null); });
    p.append(h('h3', {}, T('hunt.title')), ...cards);
  }
  // (i) on a hunt card: what this hunt is, one sentence per paragraph
  function huntInfo(d) {
    showModal('hinfo', h('div', { class: 'card hicard' }, h('h2', {}, T('hunt.hint')), h('div', { class: 'hititle' }, d.mat ? matPic(d.mat) : coin(), T(d.name)),
      h('div', { class: 'hitext' }, T('hunt.info.' + d.id).split(/\n+|(?<=[.!?])\s+/).filter(Boolean).map((t) => h('p', {}, t))), h('button', { class: 'btn green big hiok', onclick: () => closeModal() }, T('ar.ok'))), { dismiss: true });
  }
  function openHunt(hk, n) {
    if (D.huntDef(hk).kind === 'tiers') return openTierHunt(hk);
    // a hunt stage never goes past the main battle reached
    const hs = huntSt(hk), best = hs.best; const top = Math.min(best + 1, D.HUNT.max, S.best + 1); n = Math.max(1, Math.min(top, n)); huntSel[hk] = n; huntCur = hk; const r = D.huntRewardOf(hk, n, n > best), done = n <= best, can = hs.tries > 0;
    const arrow = (d, on) => h('button', { class: 'harr' + (on ? '' : ' off'), onclick: () => on && openHunt(hk, n + d) }, d < 0 ? '◀' : '▶');
    const btn = h('button', { class: 'btn hgo' + (done ? ' gold' : ''), disabled: can ? null : 'disabled', onclick: () => {
      if (done) { cmd({ k: 'huntSweep', n, h: hk }); } else { const res = cmd({ k: 'huntStart', n, h: hk }); if (!res.ok) toast(S.arenaOn ? T('ar.busy') : '…', 'bad', 'clock'); } } }, T(done ? 'hunt.sweep' : 'hunt.enter'));
    showModal('hunt', h('div', { class: 'card hmodal' }, h('h2', {}, T(D.huntDef(hk).name)), h('button', { class: 'x', onclick: closeModal }, I('close')),
      D.huntDef(hk).kind === 'horde' ? h('div', { class: 'hhint' }, T('hunt.hordeHint')) : null,
      h('small', { class: 'hlab' }, T('hunt.diff')),
      h('div', { class: 'hstage' }, arrow(-1, n > 1), h('b', {}, T('hunt.stage', { s: D.huntName(n) })), arrow(1, n < top)),
      h('small', { class: 'hlab' }, T('hunt.reward')),
      h('div', { class: 'hrews' }, rwChips(r)),
      h('div', { class: 'htries2' }, hTicket(hk), hs.tries + '/' + D.HUNT.tries),
      can ? btn : huntNo(hk, () => openHunt(hk, n)) || btn));
  }
  // the Graveyard: no stages — enter (30 s on the ghost) or auto-clear for the record's reward
  function openTierHunt(hk) {
    const hs = huntSt(hk), best = hs.best, can = hs.tries > 0; huntCur = hk;
    const go = h('button', { class: 'btn hgo', disabled: can ? null : 'disabled', onclick: () => { const res = cmd({ k: 'huntStart', n: 1, h: hk }); if (!res.ok) toast(S.arenaOn ? T('ar.busy') : '…', 'bad', 'clock'); } }, T('hunt.enter'));
    const sweep = best > 0 ? h('button', { class: 'btn hgo gold', disabled: can ? null : 'disabled', onclick: () => cmd({ k: 'huntSweep', n: best, h: hk }) }, T('hunt.sweep')) : null;
    showModal('hunt', h('div', { class: 'card hmodal' }, h('h2', {}, T(D.huntDef(hk).name)), h('button', { class: 'x', onclick: closeModal }, I('close')),
      h('div', { class: 'hhint' }, T('hunt.tierHint')),
      h('small', { class: 'hlab' }, best > 0 ? T('hunt.record', { n: best }) : T('hunt.reward')),
      h('div', { class: 'hrews' }, rwChips(D.huntRewardOf(hk, Math.max(1, best)))),
      h('div', { class: 'htries2' }, hTicket(hk), hs.tries + '/' + D.HUNT.tries),
      can ? h('div', { class: 'hbtns2' }, go, sweep) : huntNo(hk, () => openTierHunt(hk)) || h('div', { class: 'hbtns2' }, go, sweep)));
  }
  function huntNo(hk, again) {   // out of tries: +1 for an ad (twice a day over all hunts), else the note
    return adGo('hunt', () => { if (cmd({ k: 'adRw', what: 'hunt', h: hk }).ok) { renderHunts(); if (modalKind === 'hunt') again(); } }, hTicket(hk), 'hgo');   // null: no ad left, the greyed Enter stays
  }
  function huntTick() {
    const day = Math.floor((NOW() - new Date().getTimezoneOffset() * 60000) / 864e5);   // local calendar day (by the game's clock): tries refresh at midnight
    if (day !== huntDay) { huntDay = day; cmd({ k: 'huntDay', day }); cmd({ k: 'shopDay', day }); }
    const open = S.best >= D.HUNT_UNLOCK;
    upd('tabHunt', open + '|' + huntOpen + '|' + D.lang, () => { const t = el.tabHunt; t.innerHTML = ''; t.className = 'tab' + (open ? (huntOpen ? ' mid hx' : '') : ' mid');
      if (!open) t.append(I('lock', 'ti')); else if (huntOpen) t.append(I('close', 'ti')); else t.append(pic('icon_spyglass', 'map', 'ti'), h('span', {}, T('tab.hunts')), el.huntDot); });
    upd('huntDot', D.HUNTS.some((d) => D.huntOpen(S, d.id) && huntSt(d.id).tries > 0), (v) => (el.huntDot.style.display = v ? '' : 'none'));
    upd('huntPane', D.HUNTS.map((d) => huntSt(d.id).tries + ':' + huntSt(d.id).best + ':' + D.huntOpen(S, d.id)).join('|') + '|' + D.lang, () => renderHunts());
    shopTick();
  }

  // ---------------------------------------------------------------- Shop (bottom tab 5): a page over the game with three sub-tabs: resources for gems, offers (empty for now), daily login
  let shopOpen = false, shopTab = 'res';
  const paneOpen = () => shopOpen || huntOpen || mapOpen || arOpen || evOpen;   // a full page covers the chest: no item popup, no sell effects over it
  const loginReady = () => S.shop.login.last !== S.shop.day;
  const freeReady = () => S.best >= D.SHOP_UNLOCK && D.SHOP.some((o) => o.cost === 0 && !o.ad && !(o.ev && !D.eventOn(NOW())) && !(S.shop.bought[o.id] || 0));   // a free card not taken today
  function toggleShop() {
    if (S.best < D.SHOP_UNLOCK) { toast(T('shop.lock'), '', 'lock'); return; }
    if (window.AUDIO) AUDIO.sfx('page');
    shopOpen = !shopOpen; if (shopOpen) closeEvents(); if (arOpen && shopOpen) { arOpen = false; renderArena(); } if (shopOpen && huntOpen) { huntOpen = false; renderHunts(); } if (shopOpen && mapOpen) { mapOpen = false; renderMap(); } if (shopOpen) shopTab = 'res'; renderShop();
  }
  function openShopAt(tab) { if (S.best < D.SHOP_UNLOCK) { toast(T('shop.lock'), '', 'lock'); return; } closeModal(); if (!shopOpen) toggleShop(); shopTab = 'res'; renderShop(); }
  // the gold + gem counters stay on screen over the shop page: the same nodes are lifted out of the HUD into a fixed spot, then put back
  let curHome = null;
  function floatCur(on) {
    if (on && !curHome) { const c = el.gold && el.gold.closest('.cur'); if (!c) return; const r = c.getBoundingClientRect(), probe = h('i', { style: 'position:absolute;visibility:hidden;width:calc(var(--hu)*100)' });
      c.append(probe); const hu = probe.getBoundingClientRect().width / 100; probe.remove();   // the HUD unit in px, measured where it lives (outside the battle box its cq units would mean something else)
      curHome = { node: c, parent: c.parentNode, next: c.nextSibling }; c.classList.add('float'); c.style.cssText = `--hu:${hu}px;top:${r.top}px;right:${innerWidth - r.right}px`; $('#app').append(c); }   // exactly the same size and place
    else if (!on && curHome) { const { node, parent, next } = curHome; curHome = null; node.classList.remove('float'); node.style.cssText = '';
      if (parent.isConnected && !parent.querySelector('.cur')) parent.insertBefore(node, next && next.parentNode === parent ? next : null); else node.remove(); }
  }
  function placePane(p) { const tb = $('.tabbar'); if (tb) p.style.bottom = Math.max(0, innerHeight - tb.getBoundingClientRect().top) + 'px';
    const pn = $('#panel'), wide = innerWidth > innerHeight * 1.2; p.style.left = wide && pn ? pn.getBoundingClientRect().left + 'px' : '';   // PC / landscape: the page covers the panel only, the battle stays in view
  }
  function renderShop() {
    const p = el.shopPane; if (!p) return;
    if (!shopOpen) { if (p.classList.contains('on') && !p.classList.contains('closing')) { p.classList.add('closing'); setTimeout(() => { p.classList.remove('on', 'closing'); if (!shopOpen) floatCur(false); }, 220); } else floatCur(false); return; }   // the counters go home once the page has faded (under it they would flash)
    if (!p.classList.contains('on')) { p.classList.add('enter'); clearTimeout(p._en); p._en = setTimeout(() => p.classList.remove('enter'), 700); } p.classList.remove('closing'); p.classList.add('on'); placePane(p); p.style.backgroundImage = huntArt('bg_hunts') ? 'url(' + A('bg_hunts') + ')' : '';
    p.innerHTML = ''; floatCur(true);
    const head = h('div', { class: 'shead' }, h('h3', {}, T('shop.title')));
    if (shopTab === 'res') { const n = h('div', { class: 'snote' }); n.innerHTML = T('shop.limitNote'); head.append(n); }
    let body;
    if (shopTab === 'res') {
      const stack = (mk, n) => h('div', { class: 'sstk s' + n }, Array.from({ length: n }, () => mk()));   // a bigger pack shows a bigger pile
      const card = (o) => {
        const had = S.shop.bought[o.id] || 0, left = o.limit ? o.limit - had : 99, lockLv = o.hunt && !D.huntOpen(S, o.hunt) ? D.huntDef(o.hunt).lvl : 0, lockAr = o.arena && !ARENA.open(S), gp = o.costs ? o.costs[Math.min(had, o.costs.length - 1)] : o.cost;
        const cdLeft = o.cd ? Math.max(0, ((S.shop.cdAt || {})[o.id] || 0) + o.cd * 1000 - NOW()) : 0;   // a cooldown card (gems for an ad): the time until it is back
        const amt = D.shopAmt(o, S.best), bonus = D.shopBonus(o), free = o.cost === 0, adNow = !!o.ad && left > 0 && cdLeft <= 0;   // the ad gift: its own card, always the AD button
        const icon = o.give === 'candy' && !(o.img && REAL.has('ui_' + o.img)) ? h('div', { class: 'sbig scandy' + (o.cost ? ' s3' : '') }, candyIc(), o.cost ? candyIc() : null, o.cost ? candyIc() : null) : o.give === 'arena' ? h('div', { class: 'sbig' }, aTicket()) : o.img && REAL.has('ui_' + o.img) ? h('div', { class: 'sbig' }, I(o.img)) : o.give === 'gold' ? stack(coin, o.pack || 1) : o.give === 'keys' ? stack(key, o.pack || 1) : o.give === 'gems' ? stack(gem, 1) : hTicket(o.hunt);   // the big packs get their own picture once it is drawn
        const name = o.ad ? T('shop.adGift') : free ? T('shop.gift') : D.t('shop.n.' + o.id) !== 'shop.n.' + o.id ? T('shop.n.' + o.id) : T(o.give === 'gold' ? 'shop.coins' : o.give === 'keys' ? 'shop.keys' : 'shop.tk.' + o.hunt);
        const price = lockLv ? h('div', { class: 'sprice btn dark' }, I('lock'), h('b', {}, T('shop.lockLvl', { n: lockLv })))
          : adNow ? (CG.adsOk() ? h('div', { class: 'sprice btn blue' }, adIc(), h('b', {}, T('ad.watch'))) : h('div', { class: 'sprice btn dark adoff' }, h('b', {}, T('ad.off'))))
          : o.ad && cdLeft > 0 ? h('div', { class: 'sprice btn dark' }, I('clock'), h('b', { class: 'cdownT', 'data-t': Date.now() + cdLeft }, D.fmtTime(cdLeft / 1000)))
          : o.ad ? h('div', { class: 'sprice btn dark' }, I('clock'), h('b', { class: 'cdown' }, untilMidnight()))   // both ad gifts taken today
          : free ? (left > 0 ? h('div', { class: 'sprice btn green' }, h('b', {}, T('shop.free'))) : h('div', { class: 'sprice btn dark' }, I('clock'), h('b', { class: 'cdown' }, untilMidnight())))   // taken today: the time until the new day
          : left <= 0 ? h('div', { class: 'sprice btn dark' }, I('clock'), h('b', { class: 'cdown' }, untilMidnight()))   // today's limit used up: the time until it refreshes
          : lockAr ? h('div', { class: 'sprice btn dark' }, I('lock'), h('b', {}, D.stageName(D.ARENA_STAGE)))
          : h('div', { class: 'sprice btn gold' }, gem(), h('b', {}, String(gp)));
        return h('button', { class: 'scard ' + o.bg + (left <= 0 && !free ? ' sold' : '') + (free && left > 0 && !adNow ? ' glow' : '') + (lockLv || lockAr ? ' slock' : ''), onclick: () => {
            if (lockLv) { toast(T('shop.locked', { n: lockLv }), '', 'lock'); return; } if (lockAr) { toast(T('ar.lockC', { s: D.stageName(D.ARENA_STAGE) }), '', 'lock'); return; }
            if (left <= 0) { toast(T(free ? 'shop.freeDone' : 'shop.sold'), '', 'lock'); return; } if (cdLeft > 0) { toast(T('shop.cdWait', { t: D.fmtTime(cdLeft / 1000) }), '', 'clock'); return; }
            if (adNow) { if (CG.adsOk()) watchAd(() => { if (cmd({ k: 'shopBuy', id: o.id, ad: true, now: NOW() }).ok) renderShop(); }); return; }
            const buy = () => { const r = cmd({ k: 'shopBuy', id: o.id, now: NOW() }); if (!r.ok && r.why === 'gems') shopNote(T('shop.noGems')); if (r.ok && o.give === 'arena' && window.NET && NET.on()) netRefresh(true); };   // an arena ticket goes to the server at once
            if (gp > 100 && S.gems >= gp) askGems(gp, name, buy); else buy(); } },
          bonus > 0 ? h('div', { class: 'sbadge' + (o.best ? ' best' : '') }, o.best ? T('shop.best') : '+' + bonus + '%') : null,
          h('div', { class: 'sname' }, name), h('div', { class: 'sbody' }, h('div', { class: 'sic' }, icon), h('div', { class: 'samt' }, '×' + fmt(amt)),
            o.limit && !lockLv ? h('div', { class: 'slim' }, T('shop.limit', { n: Math.max(0, left) })) : o.cd ? h('div', { class: 'slim' }, T('shop.hourly')) : null),
          price); };
      const secIc = { free: () => I('gift'), keys: key, gold: coin, tickets: ticket, candy: () => evIcon(''), gems: gem };
      body = h('div', { class: 'ssecs' }, D.SHOP_SECS.filter((sec) => sec !== 'candy' || D.eventOn(NOW())).map((sec) => [h('div', { class: 'ssec' }, secIc[sec](), h('span', {}, T('shop.sec' + sec[0].toUpperCase() + sec.slice(1)))),
        h('div', { class: 'sgrid' }, D.SHOP.filter((o) => o.sec === sec).map(card))]));
    } else body = h('div', { class: 'ssoon' }, I('gift'), h('div', {}, T('shop.soon')));
    const st = (id, icon, label, dot) => h('button', { class: 'stab' + (shopTab === id ? ' on' : ''), onclick: () => { shopTab = id; renderShop(); } }, I(icon), h('span', {}, label), dot ? h('div', { class: 'hdot' }, '!') : null);
    p.append(head, body);   // one page only (the Offers tab had nothing in it)
  }
  // daily login: a 7-day track in its own window, opened from the button under the avatar
  // "What's new": once per new version, for players who had played before
  // the guide's moving pictures: a real battle clip (slide 1) and the real compare window acting out REPLACE, then SELL (slide 3)
  const gdVideo = (n) => { const v = h('video', { src: 'vid/' + n + '.mp4?v=' + (window.__V || 0), playsinline: '', loop: '', autoplay: '', preload: 'auto' }); v.muted = true; v.defaultMuted = true; v.play && v.play().catch(() => {}); return v; };
  function gdSwap() {
    const old = { id: -901, slot: 0, tier: 1, k: 0, lvl: 3, st: [6, 30, 3, 4], af: [] }, nw = { id: -902, slot: 0, tier: 3, k: 1, lvl: 5, st: [14, 62, 6, 6], af: [{ id: 'crit', v: 3 }] };
    const row = (it, other, isNew, d, off) => { const keep = offId; offId = off ? it.id : -1; const r = cmpRow(it, other, isNew, d); offId = keep; return r; };
    const rows = h('div', { class: 'gdrows' }), sell = h('div', { class: 'btn red big' }, h('span', {}, T('cmp.sell'))), swp = h('div', { class: 'btn blue big' }, h('span', {}, T('cmp.swap')));
    const tap = h('i', { class: 'gdtap' }), gold = h('b', { class: 'gdgold' }, coin(), '+25'), box = h('div', { class: 'gdcmp' }, h('div', { class: 'cmp2' }, rows, h('div', { class: 'btns' }, sell, swp)), tap, gold);
    const at = (el) => { const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(); tap.style.left = (r.left + r.width / 2 - b.left) + 'px'; tap.style.top = (r.top + r.height / 2 - b.top) + 'px'; tap.classList.remove('go'); void tap.offsetWidth; tap.classList.add('go'); el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 260); };
    const steps = [
      [0, () => { box.classList.remove('sold', 'fade'); rows.replaceChildren(row(old, undefined, false, 0), row(nw, old, true, 40)); }],
      [1500, () => at(swp)],
      [1800, () => rows.classList.add('swap')],
      [2300, () => { rows.classList.remove('swap'); rows.replaceChildren(row(nw, undefined, false, 0), row(old, nw, true, -40, true)); }],
      [3500, () => at(sell)],
      [3800, () => box.classList.add('sold')],
      [5200, () => box.classList.add('fade')],
      [5600, null]];
    const run = () => { if (!box.isConnected && box._t) return; box._t = 1; for (const [t, f] of steps) setTimeout(() => { if (!box.isConnected) return; if (f) f(); else run(); }, t); };
    steps[0][1](); setTimeout(run, 50); return box;
  }
  // the guide: what the game is about, step by step (first start; again from Settings → How to play). Pictures from the game itself.
  UI.openGuide = (then, step) => {
    step = step || 0; const N = 4, done = () => { cmd({ k: 'hint', id: 'guide' }); closeModal(); if (then) setTimeout(then, 250); };
    const pics = [
      h('div', { class: 'gdpic gd0 gdvid' }, gdVideo('guide_battle')),
      h('div', { class: 'gdpic gd1' }, chestPic(false), h('span', { class: 'gdkey' }, key(), '×1')),
      h('div', { class: 'gdpic gd2' }, gdSwap()),
      h('div', { class: 'gdpic gd3' }, I('up'), coin(), rankImg(1))];
    const dots = h('div', { class: 'gddots' }, Array.from({ length: N }, (_, i) => h('i', { class: i === step ? 'on' : '' })));
    const body = h('div', { class: 'card gdcard' }, h('h2', {}, T('gd.t' + step)), pics[step], h('div', { class: 'gdtx' }, T('gd.x' + step)), dots,
      h('div', { class: 'gdbtns' }, step < N - 1 ? h('button', { class: 'btn dark gdskip', onclick: done }, T('gd.skip')) : null,
        h('button', { class: 'btn gold rec gdnext', onclick: () => (step < N - 1 ? UI.openGuide(then, step + 1) : done()) }, T(step < N - 1 ? 'gd.next' : 'news.ok'))));
    showModal('guide', body, { dismiss: false });
  };
  UI.openInvite = () => openInvite();
  UI.openNews = (then) => {
    const rows = Array.from({ length: D.NEWS }, (_, i) => h('div', { class: 'nrow' }, h('i', {}, '★'), h('span', {}, T('news.' + (i + 1)))));
    const ok = () => { closeModal(); if (then) setTimeout(then, 250); };
    const g = S.pgift && S.pgift.v === D.VERSION ? S.pgift : null;   // the patch gift (players from before this version): claimed right here
    const gift = g ? h('div', { class: 'ngift' + (g.got ? ' ngot' : '') }, I('gift', 'ngi'), h('div', { class: 'ngtx' }, h('b', {}, T('patch.gift')), h('span', {}, gem(), '+' + D.PATCH_GIFT.gems, D.PATCH_GIFT.keys ? [' ', key(), '+' + D.PATCH_GIFT.keys] : null)),
      g.got ? h('div', { class: 'ngdone' }, I('check'), T('login.got')) : h('button', { class: 'btn green ngbtn', onclick: () => { if (cmd({ k: 'patchGift' }).ok) UI.openNews(then); } }, T('login.claim'))) : null;
    showModal('news', h('div', { class: 'card ncard' }, h('h2', {}, T('news.title', { v: D.VERSION })), h('div', { class: 'nlist nscroll' }, rows), gift,
      h('button', { class: 'btn gold rec nbtn', onclick: ok }, T('news.ok'))), { dismiss: true });
  };
  // invite a friend: the player's CrazyGames invite link; sharing / copying it gives a gift once a day, a friend who comes from it gets a welcome gift
  function openInvite() {
    ensureId(); const done = !!S.shop.bought.invite, box = h('div', { class: 'invlink' }, '…');
    CG.inviteLink({ ref: String(S.prof.id).slice(0, 12) }).then((u) => { box.textContent = u; box.dataset.u = u; }).catch(() => {});
    // the gift comes only once the link really went out: the share sheet finished, or (link copied) the player left for another app / tab
    // and came back. A tap alone gives nothing.
    const claim = () => { if (!S.shop.bought.invite) cmd({ k: 'inviteClaim' }); };
    const share = async () => { const u = box.dataset.u; if (!u) return;
      if (navigator.share) { try { await navigator.share({ title: 'Chest Captain', text: T('inv.msg'), url: u }); closeModal(); claim(); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      let ok = false; try { await navigator.clipboard.writeText(u); ok = true; } catch (e) {}
      if (!ok) { const r = document.createRange(); r.selectNodeContents(box); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { ok = document.execCommand('copy'); } catch (e2) {} sel.removeAllRanges(); }
      if (!ok) return; toast(T('inv.copied2'), 'gold', 'check');
      if (S.shop.bought.invite) return;
      const back = () => { if (document.hidden) { left = true; return; } if (left) { document.removeEventListener('visibilitychange', back); closeModal(); claim(); } };
      let left = false; document.addEventListener('visibilitychange', back); };
    const rw = (r) => h('div', { class: 'invrw' }, gem(), h('b', {}, '+' + r.gems), r.keys ? [key(), h('b', {}, '+' + r.keys)] : null);
    showModal('invite', h('div', { class: 'card invcard' }, xBtn(), h('h2', {}, T('inv.title')), h('div', { class: 'invic' }, REAL.has('ui_invite') ? I('invite') : I('gift')),
      h('div', { class: 'invtx' }, T('inv.you')), rw(D.INVITE_RW), h('div', { class: 'invtx' }, T('inv.friend')), rw(D.INVITED_RW), box,
      h('button', { class: 'btn gold invbtn2', onclick: share }, T(done ? 'inv.again' : 'inv.share')), done ? h('div', { class: 'invnote cdown2' }, T('login.next', { t: untilMidnight() })) : null), { full: true });
  }
  // the daily window: 4 tabs (the 7-day login, daily tasks, weekly tasks, achievements), the tab bar at the bottom like the Profile
  let dTab = 'login';
  const dTasksReady = (w) => { SIM.tSync(S); const q = w ? S.qw : S.qd, set = w ? D.TASKS_W : D.TASKS_D, ms = w ? D.TASKS_W_MS : D.TASKS_D_MS;
    return set.some((t, i) => !q.got.includes(i) && SIM.tProg(S, w, i) >= t.n) || ms.some((m, i) => !q.ms.includes(i) && q.pts >= m.n); };
  const achReady = () => D.ACH.some((a, i) => !(S.ach || []).includes(i) && SIM.achVal(S, a.k) >= a.n) || D.ACH_MS.some((m, i) => !(S.achMs || []).includes(i) && (S.ach || []).length >= m.n);
  const dailyReady = () => loginReady() || dTasksReady(0) || dTasksReady(1);
  const TROPHY = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 10h28v14c0 9-6 16-14 16s-14-7-14-16z" fill="#ffc93c" stroke="#10243a" stroke-width="3.5" stroke-linejoin="round"/><path d="M18 16H9c0 9 4 14 11 15M46 16h9c0 9-4 14-11 15" fill="none" stroke="#10243a" stroke-width="3.5" stroke-linecap="round"/><path d="M28 40h8v8h-8z" fill="#d58b13" stroke="#10243a" stroke-width="3"/><path d="M19 48h26v8H19z" fill="#a8693a" stroke="#10243a" stroke-width="3.5" stroke-linejoin="round"/><path d="M23 14v9c0 5 3 9 6 10" fill="none" stroke="#fff3b0" stroke-width="3" stroke-linecap="round"/><path d="M32 18l2.4 4.8 5.3.8-3.8 3.7.9 5.2-4.8-2.5-4.8 2.5.9-5.2-3.8-3.7 5.3-.8z" fill="#fff" stroke="#10243a" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const trophyIc = (cls) => { if (REAL.has('ui_trophy')) return I('trophy', cls); const e = h('i', { class: 'trophy ' + (cls || '') }); e.innerHTML = TROPHY; return e; };   // the drawn icon once it exists
  const rwKind = (k) => (k === 'gold' ? coin() : k === 'gems' ? gem() : k === 'keys' ? key() : k === 'hunt' ? ticket() : k === 'skip' ? I('skip') : gem());
  const rwAmt = (k, v) => (k === 'gold' ? fmt(Math.round(D.goldPack(S.best) * v)) : fmt(v));
  const gotRw2 = (r, sub) => showGot(Object.keys(r).filter((k) => r[k] > 0).map((k) => [k === 'pchest' ? pchestPic() : rwKind(k), r[k], k]), sub);
  function evSummary(c) {   // the last event is over: what the player did there, and the gifts that were waiting
    const E = D.EVDEFS[c.from] || {}, m = c.sum || {}, curIc = REAL.has('ui_' + E.cur) ? pic('ui_' + E.cur, '') : candyIc();
    const far = m.best >= 0 ? D.diffName(Math.floor(m.best / (D.WORLD * D.EVN))) + ' ' + D.stageName(m.best % (D.WORLD * D.EVN)) : '—';
    const line = (ic, lab, v) => h('div', { class: 'esrow' }, h('i', { class: 'esic' }, ic), h('span', {}, lab), h('b', {}, v));
    const items = Object.keys(c.r || {}).filter((k) => c.r[k] > 0).map((k) => rtile(k === 'pchest' ? pchestPic() : rwKind(k), fmt(c.r[k])));
    showModal('evsum', h('div', { class: 'card essum' }, h('div', { class: 'eshead' }, E.icon && REAL.has(E.icon) ? pic(E.icon, '', 'esbig') : evIcon('esbig'), h('div', {}, h('small', {}, T('ev.sumTitle')), h('h2', {}, T(E.name || 'ev.title')))),
      h('div', { class: 'esrows' }, line(I('up'), T('ev.sumLvl'), String(m.lvl || S.lvl)), line(I('map'), T('ev.sumFar'), far), line(curIc, T('ev.sumCur@' + c.from), fmt(m.tot || 0)), line(I('star'), T('ev.sumBp'), (m.bp || 0) + ' / ' + D.BP_N)),
      items.length ? h('div', { class: 'essub' }, T('ev.carry')) : null, items.length ? h('div', { class: 'rtiles' }, items) : null,
      h('button', { class: 'btn gold big esok', onclick: () => closeModal() }, T('ar.ok'))), { full: true });
  }
  const gotRw = (r) => showGot(Object.keys(r).filter((k) => r[k] > 0).map((k) => [rwKind(k), r[k], k]));
  const TK_IC = { invite: () => (REAL.has('ui_invite') ? I('invite') : I('gift')), kills: () => I('swords'), opened: () => key(), wins: () => I('star'), sold: () => coin(), ads: () => (REAL.has('ui_speed') ? I('speed') : adIc()), vaults: () => I('sack'), hunts: () => ticket(), days: () => I('daily7'),
    best: () => I('map'), lvl: () => I('up'), rank: () => rankImg(Math.min(S.rank + 1, D.RANKS.length - 1)), chest: () => chestPic(false), hunt: () => ticket(), map: () => I('tmap'), candy: () => candyIc(), arena: () => (REAL.has('ui_arenatk') ? I('arenatk') : I('swords')) };
  const ACH_IC = (k) => { const n = 'ach_' + (k === 'hunts' ? 'hunt' : k); return REAL.has(n) ? pic(n, '') : TK_IC[k](); };   // the Google Flow icons (achievements and tasks)   // a drawn achievement icon per kind once it exists
  const tkGo = (k) => { closeModal(); if (k === 'invite') openInvite(); else if (k === 'ads') { if (!shopOpen) toggleShop(); } else if (k === 'vaults') UI.openVault(); else if (k === 'hunts' || k === 'hunt') { if (!huntOpen) toggleHunts(); } else if (k === 'map') { if (!mapOpen) toggleMap(); } else if (k === 'arena') { if (!arOpen) toggleArena(); } else if (k === 'candy') { if (!evOpen) toggleEvents(); } };   // "Go": where the task is done
  // smooth tasks: the window is re-drawn after every claim, so the bars, the points and the rows animate from where they were (FLIP)
  function tkSnap() {
    const m = modalKind === 'daily' && modalEl; if (!m) return null; const o = { bars: {}, tops: {}, pts: null, can: {} };
    m.querySelectorAll('[data-k]').forEach((e) => { const k = e.dataset.k, b = e.querySelector('.pbar i'); if (b) o.bars[k] = b.style.width; o.tops[k] = e.getBoundingClientRect().top; if (e.classList.contains('can')) o.can[k] = 1; });
    const tb = m.querySelector('.tkbar i'); if (tb) o.tk = tb.style.width; const pt = m.querySelector('.qpts b'); if (pt) o.pts = +pt.textContent; o.tab = dTab; return o;
  }
  function tkAnim(o) {
    const m = modalEl; if (!m || dTab === 'login') return; const same = o && o.tab === dTab;
    const grow = (el, from, to) => { el.style.transition = 'none'; el.style.width = from; void el.offsetWidth; el.style.transition = ''; el.style.width = to; };
    m.querySelectorAll('[data-k]').forEach((e, n) => { const k = e.dataset.k, b = e.querySelector('.pbar i');
      if (b) { const to = b.style.width; grow(b, same && o.bars[k] !== undefined ? o.bars[k] : '0%', to); }   // a new tab: every bar fills up from zero
      if (same && o.tops[k] !== undefined) { const dy = o.tops[k] - e.getBoundingClientRect().top; if (Math.abs(dy) > 2) e.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' }); }   // a done task slides down to its place
      else if (!same && e.classList.contains('qrow')) e.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: Math.min(n, 8) * 35, easing: 'ease-out', fill: 'backwards' });
      if (same && e.classList.contains('can') && !o.can[k]) e.classList.add('popnew'); });   // a milestone just reached pops
    const tb = m.querySelector('.tkbar i'); if (tb) grow(tb, same && o.tk !== undefined ? o.tk : '0%', tb.style.width);
    const pt = m.querySelector('.qpts b'); if (pt && same && o.pts !== null && +pt.textContent !== o.pts) { const a = o.pts, z = +pt.textContent, t0 = performance.now();   // the activity points count up
      pt.classList.add('bump'); const step = () => { const q = Math.min(1, (performance.now() - t0) / 600); pt.textContent = String(Math.round(a + (z - a) * (1 - Math.pow(1 - q, 3)))); if (q < 1) requestAnimationFrame(step); }; step(); }
  }
  function tkClaim(btn, p, done) {   // the row flashes green, "+N ★" flies up to the activity points, then the claim
    const row = btn.closest('.qrow'), pts = modalEl && modalEl.querySelector('.qpts'); if (!row || btn.disabled) { done(); return; } btn.disabled = true; row.classList.add('claiming');
    if (pts) { const a = btn.getBoundingClientRect(), z = pts.getBoundingClientRect(), f = h('div', { class: 'tkfly' }, '+' + p + ' ', I('star')); document.body.append(f);
      f.style.left = a.left + a.width / 2 + 'px'; f.style.top = a.top + 'px';
      f.animate([{ transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 }, { transform: 'translate(-50%,-110%) scale(1.15)', opacity: 1, offset: 0.25 }, { transform: `translate(calc(-50% + ${z.left + z.width / 2 - a.left - a.width / 2}px), calc(-50% + ${z.top + z.height / 2 - a.top}px)) scale(.7)`, opacity: .9 }], { duration: 620, easing: 'cubic-bezier(.5,0,.6,1)' }).onfinish = () => f.remove(); }
    setTimeout(done, 380);
  }
  function tasksBody(w) {
    SIM.tSync(S); const q = w ? S.qw : S.qd, set = w ? D.TASKS_W : D.TASKS_D, ms = w ? D.TASKS_W_MS : D.TASKS_D_MS, top = ms[ms.length - 1].n;
    const msEl = ms.map((m, i) => { const got = q.ms.includes(i), can = !got && q.pts >= m.n, k = Object.keys(m.rw)[0];
      return h('button', { class: 'qms' + (got ? ' qdone' : can ? ' can' : ''), 'data-k': 'ms' + w + '-' + i, style: 'left:' + (100 * m.n / top) + '%', onclick: () => { if (!can) { toast(T('tk.need', { n: m.n }), '', 'star'); return; } const r = cmd({ k: 'taskMs', w, i }); if (r.ok) { openDaily(dTab); gotRw(r.r); } } },
        h('div', { class: 'qmsg' }, got ? I('check') : rwKind(k), got ? null : h('b', {}, rwAmt(k, m.rw[k]))), h('small', {}, String(m.n))); });
    const head = h('div', { class: 'qhead' }, h('div', { class: 'qpts' }, REAL.has('ach_wins') ? pic('ach_wins', '', 'qptsic') : null, h('b', {}, String(q.pts)), h('small', {}, T('tk.act'))),
      h('div', { class: 'qtrack' }, h('div', { class: 'tkbar' }, h('i', { style: 'width:' + Math.min(100, 100 * q.pts / top) + '%' })), msEl));
    const left = w ? (() => { const d = new Date(NOW()), m = new Date(d); m.setHours(24, 0, 0, 0); m.setDate(m.getDate() + ((8 - m.getDay()) % 7)); return D.fmtTime(Math.max(0, (m - d) / 1000)); })() : untilMidnight();   // weekly: until Monday 00:00
    const rows = set.map((t, i) => ({ t, i, v: SIM.tProg(S, w, i), got: q.got.includes(i) })).sort((a, b) => (a.got - b.got) || ((b.v >= b.t.n) - (a.v >= a.t.n))).map(({ t, i, v, got }) => { const done = v >= t.n;
      return h('div', { class: 'qrow' + (got ? ' qdone' : done ? ' can' : ''), 'data-k': 't' + w + '-' + i }, h('div', { class: 'qic' }, ACH_IC(t.k)),
        h('div', { class: 'qmid' }, h('p', {}, T('tk.' + t.k, { n: fmt(t.n) })), h('div', { class: 'pbar' }, h('i', { style: 'width:' + Math.round(100 * v / t.n) + '%' }), h('span', {}, fmt(v) + ' / ' + fmt(t.n)))),
        h('div', { class: 'qright' }, h('small', { class: 'qrws' }, t.rw ? [gem(), fmt(t.rw.gems), ' '] : null, '+' + t.p + ' ', I('star')),   // one plate: the gems (if any) and the activity
          got ? h('i', { class: 'pok' }, I('check')) : done ? h('button', { class: 'btn green qbtn', onclick: (ev) => tkClaim(ev.currentTarget, t.p, () => { const r = cmd({ k: 'taskClaim', w, i }); if (r.ok) { if (window.AUDIO) AUDIO.sfx('coin'); openDaily(dTab); if (r.r) gotRw(r.r); } }) }, T('q.claim'))
            : h('button', { class: 'btn blue qbtn', onclick: () => tkGo(t.k) }, T('tk.go')))); });
    return h('div', { class: 'qbody' }, head, h('div', { class: 'qreset' }, T(w ? 'tk.resetW' : 'tk.resetD', { t: left })), h('div', { class: 'qlist' }, rows));
  }
  function achBody() {
    const own = S.ach || [], rows = D.ACH.map((a, i) => ({ a, i, v: SIM.achVal(S, a.k), got: own.includes(i) }));
    rows.sort((x, y) => (x.got - y.got) || ((y.v >= y.a.n) - (x.v >= x.a.n)) || (y.v / y.a.n - x.v / x.a.n));
    const name = (a) => T('ach.' + a.k, { n: fmt(a.n), s: a.n - 1 >= D.WORLD * D.NLOC ? D.fullStage(a.n - 1) : D.stageName(Math.max(0, a.n - 1)), r: D.rankName(a.n) });   // past Easy 10-10 the difficulty is named too
    const tierOf = (i) => D.ACH.slice(0, i).filter((x) => x.k === D.ACH[i].k).length;   // 0 bronze, 1 silver, 2 gold, 3 ruby, 4 diamond
    const list = rows.map(({ a, i, v, got }) => { const done = v >= a.n, k = Object.keys(a.rw)[0], tr = tierOf(i);
      return h('div', { class: 'qrow ach' + (got ? ' qdone' : done ? ' can' : '') }, h('div', { class: 'qic tier' + tr }, ACH_IC(a.k), h('i', { class: 'qtier' }, ['I', 'II', 'III', 'IV', 'V'][tr])),
        h('div', { class: 'qmid' }, h('p', {}, name(a)), h('div', { class: 'pbar' }, h('i', { style: 'width:' + Math.min(100, Math.round(100 * v / a.n)) + '%' }), h('span', {}, a.k === 'best' || a.k === 'rank' ? Math.min(100, Math.floor(100 * v / a.n)) + '%' : fmt(Math.min(v, a.n)) + ' / ' + fmt(a.n)))),
        h('div', { class: 'qright' }, h('small', { class: 'qrw' }, rwKind(k), rwAmt(k, a.rw[k])),
          got ? h('i', { class: 'pok' }, I('check')) : h('button', { class: 'btn ' + (done ? 'green' : 'dark') + ' qbtn', disabled: done ? null : 'disabled', onclick: () => { const r = cmd({ k: 'achClaim', i }); if (r.ok) { openAch(); gotRw(r.r); } } }, T('q.claim')))); });
    const msGot = S.achMs || [], ms = D.ACH_MS.map((m, i) => { const got = msGot.includes(i), can = !got && own.length >= m.n;   // 25 / 50 done: the exclusive avatar and frame
      return h('button', { class: 'achms' + (got ? ' got' : can ? ' can' : ''), onclick: () => { if (!can) { toast(got ? T('ach.msGot') : T('ach.msNeed', { n: m.n }), '', got ? 'check' : 'lock'); return; }
        const r = cmd({ k: 'achMs', i }); if (!r.ok) return; openAch(); refreshWho(); showGot([m.rw.av ? [avatarPic('', m.rw.av), 1, 'av', T('bp.n.av')] : [framedAv('frprev gotfr', m.rw.frame), 1, 'frame', T('fr.' + m.rw.frame)]]); } },
        h('div', { class: 'achmsic' }, m.rw.av ? avatarPic('', m.rw.av) : framedAv('frprev', m.rw.frame)), h('div', { class: 'achmst' }, h('b', {}, String(m.n)), h('small', {}, T(m.rw.av ? 'ach.msAv' : 'ach.msFr'))),
        got ? h('i', { class: 'pok' }, I('check')) : can ? h('div', { class: 'hdot' }, '!') : h('i', { class: 'achmslk' }, I('lock'))); });
    const msBar = h('div', { class: 'achmsbox' }, h('div', { class: 'achmsbar' }, h('i', { style: 'width:' + Math.min(100, 100 * own.length / D.ACH_MS[D.ACH_MS.length - 1].n) + '%' })), h('div', { class: 'achmsrow' }, ms));
    return h('div', { class: 'qbody' }, h('div', { class: 'achhead' }, trophyIc(), h('b', {}, own.length + ' / ' + D.ACH.length), h('span', {}, T('ach.done'))), msBar, h('div', { class: 'qlist' }, list));
  }
  // ---------------------------------------------------------------- Isle in the Mist (D.ISLE): the 10×10 fog map and its tasks, from the button under the battle pass
  let isleTab = 'map', isleFx = -1;
  const isleTaskReady = () => !!(S.isle && S.isle.base) && D.isleOn(NOW()) && D.ISLE_TASKS.some((t, i) => !S.isle.got.includes(i) && SIM.isleProg(S, i) >= t.n);
  const isleReady = () => D.isleOn(NOW()) && !!S.isle && ((S.isle.mv > 0 && S.isle.open.length < D.ISLE.n * D.ISLE.n) || isleTaskReady());
  const isleArt = (n, fb) => (REAL.has(n) ? pic(n, '') : I(fb));
  const isleMvIc = () => (REAL.has('ui_isle_mv') ? pic('ui_isle_mv', '') : I('wind'));   // a move: the sail / wind
  let isleBusy = false;
  const isleXY = (i) => [i % D.ISLE.n, Math.floor(i / D.ISLE.n)];
  const isleFace = (sh, x) => { const ox = parseFloat(sh.style.getPropertyValue('--x')); if (x < ox) sh.classList.add('left'); else if (x > ox) sh.classList.remove('left'); };   // the ship turns to where it sails (no moonwalking backwards)
  function isleShipTo(i) { const sh = modalEl && modalEl.querySelector('.isship'), cp = modalEl && modalEl.querySelector('.iscomp'); if (cp) cp.classList.add('hide'); if (!sh) return; const [x, y] = isleXY(i); isleFace(sh, x); sh.style.setProperty('--x', x); sh.style.setProperty('--y', y); }
  function isleRefresh() {   // the map changes in place (no re-built window): changed cells swap, the old mist fades out over the new one, the ship keeps gliding
    const board = modalKind === 'isle' && modalEl && modalEl.querySelector('.isleboard'); if (!board || isleTab !== 'map') { openIsle('map'); return; }
    const fresh = isleBoard(), oc = board.querySelectorAll('.ic'), nc = fresh.querySelectorAll('.ic');
    oc.forEach((c, k) => { const n = nc[k]; if (n && (c.className !== n.className || c.innerHTML !== n.innerHTML)) c.replaceWith(n); });
    const ob = board.querySelectorAll('.isfogs .fb'), nb = fresh.querySelectorAll('.isfogs .fb');   // only the puffs of newly opened cells melt away (nothing is re-made, so nothing blinks)
    ob.forEach((f, k) => { if (nb[k]) { f.classList.toggle('gone', nb[k].classList.contains('gone')); f.style.setProperty('--br', nb[k].style.getPropertyValue('--br')); } });
    const oc2 = board.querySelectorAll('.isfogs .fc'), nc2 = fresh.querySelectorAll('.isfogs .fc'); oc2.forEach((f, k) => { if (nc2[k]) { f.classList.toggle('gone', nc2[k].classList.contains('gone')); f.style.setProperty('--br', nc2[k].style.getPropertyValue('--br')); } });
    const ocp = board.querySelector('.iscomp'), ncp = fresh.querySelector('.iscomp'); if (ocp) { ocp.classList.add('hide'); setTimeout(() => ocp.remove(), 300); } if (ncp) { ncp.classList.add('hide'); board.append(ncp); requestAnimationFrame(() => requestAnimationFrame(() => ncp.classList.remove('hide'))); }
    const sh = board.querySelector('.isship'), [x, y] = isleXY(S.isle.pos); if (sh) { isleFace(sh, x); sh.style.setProperty('--x', x); sh.style.setProperty('--y', y); }
    const mv = modalEl.querySelector('.islemvs b'); if (mv) mv.textContent = String(S.isle.mv);
    if (S.isle.won && !modalEl.querySelector('.isleprize.got')) openIsle('map');
  }
  function isleTap(i) {   // an opened cell: sail there over open water (free); a closed one next to the ship: a move opens it
    if (isleBusy) return; const I2 = S.isle, STEP = 320;
    if (I2.open.includes(i)) { if (i === I2.pos) return; const r = cmd({ k: 'isleSail', i, now: NOW() }); if (!r.ok) return; isleBusy = true;
      const sh = modalEl && modalEl.querySelector('.isship'); if (sh) sh.style.setProperty('--t', (STEP / 1000) + 's');
      r.path.slice(1).forEach((c, k) => setTimeout(() => isleShipTo(c), k * STEP)); setTimeout(() => { isleBusy = false; isleRefresh(); }, (r.path.length - 1) * STEP + 120); return; }
    if (!D.isleNear(I2.pos, i)) { toast(T('isle.far'), '', 'anchor'); return; }
    if (I2.mv < 1) { toast(T('isle.noMv'), 'bad', 'clock'); if (isleTaskReady()) openIsle('tasks'); return; }
    if (S.hunt.on || S.arenaOn || S.phase === 'fade' || S.phase === 'sunk' || S.phase === 'victory') { toast(T('ar.busy'), 'bad', 'clock'); return; }
    isleBusy = true; const cell = modalEl && modalEl.querySelectorAll('.isleboard .ic')[i]; if (cell) cell.classList.add('opening');
    setTimeout(() => { const r = cmd({ k: 'isleMove', i, now: NOW() });
      if (!r.ok) { isleBusy = false; isleRefresh(); return; }
      if (window.AUDIO) AUDIO.sfx(r.kind === 'M' ? 'boss' : 'splash');
      if (r.kind === 'M') { isleRefresh(); setTimeout(() => { isleBusy = false; toast(T('isle.fight'), 'bad', 'swords'); closeModal(); }, 650); return; }   // the monster shows, then the fight
      const sh = modalEl && modalEl.querySelector('.isship'); if (sh) sh.style.setProperty('--t', '.6s');
      isleRefresh(); setTimeout(() => { isleBusy = false; }, 650); }, 200);
  }
  function isleRevealed(e) {   // what the opened cell held
    if (e.kind === 'W') setTimeout(() => showGot(Object.keys(e.r).filter((k) => e.r[k] > 0).map((k) => [rwKind(k), e.r[k], k]), T('isle.wreck')), 650);
    if (e.kind === 'I') { setTimeout(() => { banner(T('isle.found'), 'gold'); refreshWho(); showGot([[avatarPic('', e.r.av), 1, 'av', T('bp.n.av')], [framedAv('frprev gotfr', e.r.frame), 1, 'frame', T('fr.' + e.r.frame)], [gem(), e.r.gems, 'gems']], T('isle.prize')); }, 750); }
  }
  function isleBoard() {
    const I2 = S.isle, N = D.ISLE.n, board = h('div', { class: 'isleboard', style: '--n:' + N + (REAL.has('isle_fogtex') ? ';--fogtex:url(' + keepLoad(A('isle_fogtex')) + ')' : '') }, REAL.has('isle_board') ? pic('isle_board', '', 'isbg') : null, h('div', { class: 'isgrid' }),
      h('div', { class: 'isfogs' }, Array.from({ length: N * N }, (_, i) => { const [x, y] = isleXY(i), shutAt = (a, b) => a < 0 || b < 0 || a >= N || b >= N || (!I2.open.includes(b * N + a) && !I2.seen.includes(b * N + a)), shut = shutAt(x, y);   // the mist: a soft puff over every closed cell; neighbours melt into one sheet
        const cr = (dx, dy) => (shutAt(x + dx, y) && shutAt(x, y + dy) && shutAt(x + dx, y + dy) ? '0' : '36%');   // a corner stays square only inside the mist; by open water it is round (no sharp tips)
        return h('i', { class: 'fb' + (shut ? '' : ' gone'), style: '--x:' + x + ';--y:' + y + ';--s:' + 1.32 + ';--br:' + [cr(-1, -1), cr(1, -1), cr(1, 1), cr(-1, 1)].join(' ') }); }).concat(
        Array.from({ length: N * N }, (_, i) => { const [x, y] = isleXY(i), sa = (a, b) => a < 0 || b < 0 || a >= N || b >= N || (!I2.open.includes(b * N + a) && !I2.seen.includes(b * N + a)), sh = sa(x, y), cr = (dx, dy) => (sa(x + dx, y) && sa(x, y + dy) && sa(x + dx, y + dy) ? '0' : '38%'); return h('i', { class: 'fc' + (sh ? '' : ' gone'), style: '--x:' + x + ';--y:' + y + ';--br:' + [cr(-1, -1), cr(1, -1), cr(1, 1), cr(-1, 1)].join(' ') }); }))));   // the textured cores lie over all the soft rims, so the texture runs on unbroken
    for (let i = 0; i < N * N; i++) { const k = D.isleKind(i), open = I2.open.includes(i), seen = I2.seen.includes(i), can = !open && D.isleNear(I2.pos, i);
      let inner = null, cls = 'ic';
      if (open) { cls += ' o' + (i !== I2.pos ? ' sail' : ''); if (k === 'W') inner = isleArt('isle_wreck', 'chest'); else if (k === 'I') inner = isleArt('isle_island', 'map'); else if (i === D.ISLE_START && I2.pos !== i) inner = I('anchor'); }
      else if (seen) { cls += ' m' + (can ? ' can' : ''); inner = REAL.has('mon_' + D.isleMon(i)) ? pic('mon_' + D.isleMon(i), '') : I('swords'); }
      else { cls += ' f' + (can ? ' can' : ''); inner = can ? h('i', { class: 'isq' }, '?') : null; }
      const [x, y] = isleXY(i);
      board.append(h('button', { class: cls, style: '--x:' + x + ';--y:' + y, onclick: () => isleTap(i) }, inner)); }
    board.append(h('div', { class: 'isgrid2' }));   // the same cells, faint, over the mist too
    const [px, py] = isleXY(I2.pos);
    board.append(h('div', { class: 'isship', style: '--x:' + px + ';--y:' + py }, REAL.has('isle_ship') ? pic('isle_ship', '') : I('anchor')));
    if (!I2.won) { const iy = D.ISLE_MAP.findIndex((r) => r.includes('I')), ix = D.ISLE_MAP[iy].indexOf('I'), ang = Math.atan2(iy - py, ix - px) * 180 / Math.PI;   // a compass needle from the ship toward the island
      board.append(h('div', { class: 'iscomp', style: '--x:' + px + ';--y:' + py + ';--a:' + ang + 'deg' }, h('i'))); }
    isleFx = -1; return board;
  }
  function isleTasks(slide) {
    const I2 = S.isle, ic = (k) => (k === 'islem' ? (REAL.has('mon_walrus') ? pic('mon_walrus', '') : I('swords')) : k === 'islew' ? isleArt('isle_wreck', 'chest') : ACH_IC(k));
    const rows = D.ISLE_TASKS.map((t, i) => ({ t, i, v: SIM.isleProg(S, i), got: I2.got.includes(i) })).sort((a, b) => (a.got - b.got) || ((b.v >= b.t.n) - (a.v >= a.t.n)));
    return h('div', { class: 'qlist islelist' + (slide || '') }, rows.map(({ t, i, v, got }) => { const done = v >= t.n;
      return h('div', { class: 'qrow' + (got ? ' qdone' : done ? ' can' : '') }, h('div', { class: 'qic' }, ic(t.k)),
        h('div', { class: 'qmid' }, h('p', {}, T('isle.t.' + t.k, { n: fmt(t.n) })), h('div', { class: 'pbar' }, h('i', { style: 'width:' + Math.round(100 * v / t.n) + '%' }), h('span', {}, fmt(v) + ' / ' + fmt(t.n)))),
        h('div', { class: 'qright' }, h('small', { class: 'qrws' }, '+' + t.mv + ' ', isleMvIc()),
          got ? h('i', { class: 'pok' }, I('check')) : done ? h('button', { class: 'btn green qbtn', onclick: () => { if (cmd({ k: 'isleTask', i, now: NOW() }).ok) { if (window.AUDIO) AUDIO.sfx('coin'); toast(T('isle.mvGot', { n: t.mv }), 'gold', 'star'); openIsle('tasks'); } } }, T('q.claim'))
            : h('button', { class: 'btn blue qbtn', onclick: () => tkGo(t.k === 'islem' || t.k === 'islew' ? '' : t.k) }, T('tk.go')))); }));
  }
  function openIsle(tab) {
    if (!D.isleOn(NOW())) { toast(T('isle.over'), '', 'clock'); return; }
    if (S.isle && !S.isle.tut) { cmd({ k: 'isleTut' }); openIsleTut(0, true); return; }   // the first time: the tutorial, then the map
    cmd({ k: 'isleSync', now: NOW() }); const prevTab = isleTab; isleTab = tab || isleTab; const I2 = S.isle, slide = modalKind === 'isle' && prevTab !== isleTab ? (isleTab === 'tasks' ? ' slideL' : ' slideR') : '';   // switching tabs: the page slides in from its side
    const head = h('div', { class: 'islehead' }, h('div', { class: 'islemvs' }, isleMvIc(), h('b', {}, String(I2.mv)), h('span', {}, T('isle.moves'))),
      h('div', { class: 'isleend' }, I('clock'), h('span', {}, T('isle.ends', { t: ARENA.fmtLeft(Math.max(0, D.ISLE.end - NOW())) }))), h('button', { class: 'isinfo', onclick: () => openIsleTut(0), title: T('isle.how') }, 'i'));
    const prize = h('div', { class: 'isleprize' + (I2.won ? ' got' : '') }, h('span', {}, T(I2.won ? 'isle.found' : 'isle.goal')), avatarPic('isav', D.ISLE.prize.av), framedAv('frprev isfr', D.ISLE.prize.frame), h('b', {}, gem(), String(D.ISLE.prize.gems)));
    const body = isleTab === 'map' ? h('div', { class: 'islemap' + slide }, prize, isleBoard()) : isleTasks(slide);
    const tabs = h('div', { class: 'ptabs' }, ['map', 'tasks'].map((t) => h('button', { class: t === isleTab ? 'on' : '', onclick: () => { if (t !== isleTab) openIsle(t); } }, T(t === 'map' ? 'isle.tabMap' : 'isle.tabTasks'), t === 'tasks' && isleTaskReady() ? h('div', { class: 'hdot' }, '!') : null)));
    showModal('isle', h('div', { class: 'card dcard isle' }, xBtn(), h('h2', {}, T('isle.title')), head, h('div', { class: 'dmain' }, body), tabs), { full: true });
  }
  // the Isle in the Mist tutorial: 5 pages with small drawn examples; the "i" button opens it again
  function openIsleTut(pg, first) {
    const N = 5, P = D.ISLE.prize, art = (n, fb) => (REAL.has(n) ? pic(n, '') : I(fb));
    const mini = (cells) => h('div', { class: 'itmini' }, cells.map((c) => h('div', { class: 'itc ' + c[0] }, c[1] || null)));   // a 3×3 piece of the map
    const ship = () => art('isle_ship', 'anchor'), q = () => h('b', {}, '?');
    const pics = [
      () => h('div', { class: 'itrow' }, h('div', { class: 'itbig' }, art('isle_island', 'map')), h('div', { class: 'itprize' }, avatarPic('itav', P.av), framedAv('frprev itfr', P.frame), h('b', {}, gem(), String(P.gems)))),
      () => h('div', { class: 'itrow' }, mini([['f can', q()], ['f can', q()], ['f can', q()], ['f can', q()], ['o', ship()], ['f can', q()], ['f can', q()], ['f can', q()], ['f can', q()]]), h('i', { class: 'itarr' }, '→'),
        mini([['f', null], ['f', null], ['f', null], ['o', null], ['o', null], ['o', ship()], ['f', null], ['f', null], ['f', null]])),
      () => h('div', { class: 'itrow' }, h('div', { class: 'itcard good' }, art('isle_wreck', 'chest'), h('small', {}, T('isle.tut.wreck'))), h('div', { class: 'itcard bad' }, REAL.has('mon_walrus') ? pic('mon_walrus', '') : I('swords'), h('small', {}, T('isle.tut.mon')))),
      () => h('div', { class: 'itrow itmv' }, h('div', { class: 'itchip' }, isleMvIc(), h('b', {}, '5'), h('small', {}, T('isle.tut.start'))), h('div', { class: 'itchip' }, I('daily7'), h('b', {}, '+1'), h('small', {}, T('isle.tut.day'))), h('div', { class: 'itchip' }, I('scroll'), h('b', {}, '+' + D.ISLE_TASKS.reduce((a, t) => a + t.mv, 0)), h('small', {}, T('isle.tut.tasks')))),
      () => h('div', { class: 'itrow' }, h('div', { class: 'itchip' }, isleMvIc(), h('b', {}, '1')), h('i', { class: 'itarr' }, '='), h('div', { class: 'itchip' }, gem(), h('b', {}, String(D.ISLE.leftGems))))];
    const next = () => { if (pg < N - 1) openIsleTut(pg + 1, first); else { closeModal(); setTimeout(() => openIsle('map'), 120); } };
    showModal('isletut', h('div', { class: 'card ittut' }, first ? null : h('button', { class: 'x', onclick: () => openIsle('map') }, I('close')), h('h2', {}, T('isle.title')),
      h('div', { class: 'itpage', key: pg }, pics[pg](), h('h3', {}, T('isle.tut.h' + (pg + 1))), h('p', {}, T('isle.tut.p' + (pg + 1), { g: D.ISLE.leftGems, d: fmtDay(D.ISLE.end - 864e5).replace(/\.$/, '') }))),
      h('div', { class: 'itdots' }, Array.from({ length: N }, (_, i) => h('i', { class: i === pg ? 'on' : '' }))),
      h('div', { class: 'itbtns' }, pg > 0 ? h('button', { class: 'btn dark', onclick: () => openIsleTut(pg - 1, first) }, T('isle.tut.back')) : null, h('button', { class: 'btn gold', onclick: next }, T(pg < N - 1 ? 'isle.tut.next' : 'isle.tut.go')))), { full: true });
  }
  function openAch() {   // achievements: their own window, from their own button
    const sy = modalKind === 'ach' && modalEl && modalEl.querySelector('.qlist') ? modalEl.querySelector('.qlist').scrollTop : 0;
    showModal('ach', h('div', { class: 'card dcard dcard2 achcard' }, xBtn(), h('h2', {}, T('dt.ach')), h('div', { class: 'dmain' }, achBody())), { full: true });
    const ql = modalEl && modalEl.querySelector('.qlist'); if (ql && sy) ql.scrollTop = sy;
  }
  function openDaily(tab) {
    dTab = tab || dTab || 'login'; if (dTab === 'login' && typeof tab !== 'string' && !loginReady()) dTab = dTasksReady(0) ? 'day' : dTasksReady(1) ? 'week' : 'login';   // opened from the button: the tab with something to take
    let body;
    if (dTab === 'login') {
    const L = S.shop.login, k = L.n, today = L.last === S.shop.day, base = today ? Math.floor((k - 1) / 7) * 7 : Math.floor(k / 7) * 7, done = k - base;   // days of this week already taken
    const item = ([ic, n]) => h('div', { class: 'lit' }, ic, h('b', {}, typeof n === 'number' ? fmt(n) : n));
    const cards = D.LOGIN.map((g, i) => { const d = base + i, got = d < k, now = !today && d === k, big = i === 6;
      const fr = g.frame ? D.loginFrame(S) : 0, la = g.frame && !fr ? D.loginAv(S, NOW()) : 0;   // day 7: the frame (or the login avatar) it will give
      const rw = [g.gold ? [coin(), Math.round(D.goldPack(S.best) * g.gold)] : null, g.keys ? [key(), g.keys] : null, g.gems ? [gem(), g.gems + (g.frame && !fr && !la ? 100 : 0)] : null, g.hunt ? [ticket(), g.hunt] : null].filter(Boolean);
      const band = h('div', { class: 'lband' }, got ? [I('check'), T('login.got')] : now ? T('login.today') : big ? T('login.big') : T('login.day', { n: i + 1 }));
      const inner = big ? h('div', { class: 'lbig' }, fr ? h('div', { class: 'lfrbox' }, framedAv('frprev lfr', fr), h('small', {}, T('fr.' + fr))) : la ? h('div', { class: 'lfrbox' }, framedAv('frprev lfr', 0, la), h('small', {}, T('bp.n.av'))) : null, h('div', { class: 'lrw' }, rw.map(item)))
        : h('div', { class: 'lrw' }, rw.map(item));
      return h('div', { class: 'lcard' + (got ? ' got' : '') + (now ? ' now' : '') + (big ? ' big' : '') }, band, inner, big ? null : h('div', { class: 'lnum' }, String(i + 1))); });
    const pips = h('div', { class: 'lpips' }, D.LOGIN.map((_, i) => h('i', { class: i < done ? 'on' : i === done && !today ? 'cur' : '' })), h('b', {}, done + '/7'));
    const head = h('div', { class: 'lhead' }, pips, today ? h('span', { class: 'lnext' }, I('clock'), h('b', { class: 'cdown2' }, T('login.next', { t: untilMidnight() }))) : h('span', { class: 'lsub' }, T('login.sub')));
    body = h('div', { class: 'login v2' }, head, h('div', { class: 'lgrid' }, cards),
      h('button', { class: 'btn ' + (today ? 'dark' : 'gold rec') + ' lbtn', disabled: today ? 'disabled' : null, onclick: () => { if (cmd({ k: 'loginClaim', now: NOW() }).ok) { openDaily('login'); refreshWho(); } } }, T(today ? 'login.done' : 'login.claim')));
    } else body = tasksBody(dTab === 'week' ? 1 : 0);
    if (dTab === 'ach') dTab = 'login';
    const dot = { login: loginReady(), day: dTasksReady(0), week: dTasksReady(1) };
    const tabs = h('div', { class: 'ptabs dtabs' }, ['login', 'day', 'week'].map((t) => h('button', { class: t === dTab ? 'on' : '', onclick: () => { if (t !== dTab) openDaily(t); } }, T('dt.' + t), dot[t] ? h('div', { class: 'hdot' }, '!') : null)));
    const sy = modalKind === 'daily' && modalEl && modalEl.querySelector('.qlist') && dTab !== 'login' ? modalEl.querySelector('.qlist').scrollTop : 0;
    const snap = tkSnap();
    showModal('daily', h('div', { class: 'card dcard dcard2' }, xBtn(), h('h2', {}, T(dTab === 'login' ? 'login.title' : 'dt.' + dTab)), h('div', { class: 'dmain' }, body), tabs), { full: true });
    const ql = modalEl && modalEl.querySelector('.qlist'); if (ql && sy) ql.scrollTop = sy;
    tkAnim(snap);
  }
  const NOW = () => (window.NOW ? window.NOW() : Date.now());   // the game's clock (index.html): server time, immune to the device clock
  const untilMidnight = () => { const d = new Date(NOW()), m = new Date(d); m.setHours(24, 0, 0, 0); return D.fmtTime(Math.max(0, (m - d) / 1000)); };   // the shop day turns at local midnight (like the hunt tries)
  // a red notice dropping in at the top of the shop page (a toast would sit behind the page)
  function shopNote(text) {
    const p = el.shopPane; if (!p) return; const old = document.querySelector('.snotice'); if (old) old.remove();
    const r = p.getBoundingClientRect(), probe = h('i', { style: 'position:absolute;visibility:hidden;width:calc(var(--u)*100)' }); p.append(probe); const u = probe.getBoundingClientRect().width / 100; probe.remove();   // the shop's own size unit, in px
    const n = h('div', { class: 'snotice', style: `--u:${u}px;left:${r.left + r.width / 2}px;top:${r.top + r.height * 0.2}px` }, gem(), h('span', {}, text));   // fixed on the screen: it stays put while the page scrolls under it
    $('#app').append(n); if (window.AUDIO) AUDIO.sfx('error');
    setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 300); }, 1600);
  }
  // ---------------------------------------------------------------- treasure map: a page over the game, a red dashed trail of nodes bought one after another
  let mapOpen = false;
  const mapOpenOk = () => D.mapOpen(S);
  const mbText = (kind, v) => (kind === 'sxp' ? T('mb.sxp') : kind === 'vaultH' ? T('mb.vaultH', { n: v }) : '+' + v + '% ' + T(kind === 'atk' || kind === 'hp' || kind === 'def' ? 'st.' + kind : 'mb.' + kind));
  const nodeText = (o) => (o.kind === 'boost' ? Object.keys(o.b).map((k) => mbText(k, o.b[k])).join(', ') : mbText(o.kind, o.v));
  const nodeIcon = (o) => (o.kind === 'boost' ? chestPic(false) : I(o.kind === 'atk' ? 'sword' : o.kind === 'hp' ? 'heart' : 'shield'));
  const nodeLock = (o) => (S.rank < o.rank ? T('map.needRank', { r: D.rankName(o.rank) }) : (o.lvl > 100 || o.pres) && (!S.reborn || S.lvl < o.lvl) ? T('map.needPres', { n: o.lvl - 99 }) : S.lvl < o.lvl ? T('map.needLvl', { n: o.lvl }) : '');   // past 100: a prestige level
  // ---- map layout, in % of the map width (1cqw). The painted sheet repeats every MAPMASK.tile; stops, treasure islands and sea life go only
  // where the sheet is open water (tools/mapmask.py), never on top of each other, and the route stretches down until it finds room.
  const ISL = { map_isle2: [0.501, 0.438, 350 / 383], map_isle3: [0.358, 0.473, 252 / 384], map_isle: [0.441, 0.702, 299 / 384] }, IW = 44;   // [x, y of the red X as a fraction, height / width]; width in %
  const isleOf = (r) => (REAL.has('map_isle2') ? (r % 2 && REAL.has('map_isle3') ? 'map_isle3' : 'map_isle2') : 'map_isle');
  const SEA = [['map_d_tentacle', 'sway', 13, 1.76], ['map_d_serpent', 'bob', 24, 0.7], ['map_d_wreck', 'tilt', 19, 0.84], 
    ['map_d_tentacle2', 'sway', 14, 1.41], ['map_d_bottle', 'bob', 12, 0.89], ['map_d_shark', 'swim', 15, 0.85], ['map_d_wreck2', 'tilt', 20, 0.92], ['map_d_whale', 'bob', 17, 1.01], ['map_ship', 'sail', 15, 1.09]];   // [art, animation, width %, height / width]
  const WAX = (() => { let d = ''; for (let k = 0; k <= 72; k++) { const a = k / 72 * Math.PI * 2, r = 44 + 2.6 * Math.sin(a * 11) + 1.4 * Math.sin(a * 5 + 1); d += (k ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(1) + ' ' + (50 + r * Math.sin(a)).toFixed(1); } return d + 'Z'; })();
  const MARK = {   // the mark pressed into the wax
    atk: '<path d="M30 72 L64 34 L72 28 L68 37 L35 76 Z" /><path d="M27 61 L41 75" stroke-width="5"/><path d="M33 70 L24 79" stroke-width="6"/>',
    hp: '<path d="M50 74 C24 57 22 38 34 32 C43 28 48 33 50 39 C52 33 57 28 66 32 C78 38 76 57 50 74 Z"/>',
    def: '<path d="M50 24 L71 31 L70 52 C68 64 60 71 50 76 C40 71 32 64 30 52 L29 31 Z"/><path d="M50 33 L50 67" stroke-width="3.5" opacity=".55"/>',
  };
  const waxSeal = (kind) => '<svg viewBox="0 0 100 100" class="wax"><defs><radialGradient id="wx" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#d9493c"/><stop offset=".55" stop-color="#a91f1d"/><stop offset="1" stop-color="#6d1012"/></radialGradient></defs>'
    + '<path d="' + WAX + '" fill="url(#wx)" stroke="#4e0b0c" stroke-width="2.5"/><circle cx="50" cy="51" r="31" fill="#8e1718" opacity=".55"/><circle cx="50" cy="50" r="31" fill="none" stroke="#e46a5c" stroke-width="2" opacity=".55"/>'
    + '<ellipse cx="36" cy="27" rx="13" ry="6" fill="#fff" opacity=".28" transform="rotate(-28 36 27)"/></svg>';
  let mapL = null;
  // the route points: the stops are placed in cqw (1% of the chart's exact width), so the line uses the exact, untransformed width too (a rounded or mid-animation width drifted it off the stops)
  // the route in the chart's own units: x in % of its width, y in the same units (the chart keeps its aspect ratio 100 : h), so the drawn line and the stops (cqw) always agree, also after a resize
  const mapPts = (trail, L) => ({ pts: L.x.map((xx, i) => [+xx.toFixed(3), +L.y[i].toFixed(3)]) });
  const mapD = (a) => a.map((q, i) => { if (!i) return 'M' + q[0] + ' ' + q[1]; const p0 = a[i - 1], my = (p0[1] + q[1]) / 2; return 'C' + p0[0] + ' ' + my + ' ' + q[0] + ' ' + my + ' ' + q[0] + ' ' + q[1]; }).join(' ');
  function mapLayout() {
    if (mapL) return mapL;
    const M = window.MAPMASK, TL = M ? M.tile : 1e9, occ = [];
    const cellFree = (x, y) => { if (x < 1 || x > 99) return false; if (!M) return true; const r = Math.floor((((y % TL) + TL) % TL) / 2), c = Math.floor(x / 2); return M.bits[Math.min(M.r - 1, r) * M.c + Math.min(M.c - 1, c)] === '1'; };
    const hit = (a) => occ.some((q) => a.x0 < q.x1 && a.x1 > q.x0 && a.y0 < q.y1 && a.y1 > q.y0);
    const fits = (a) => { if (hit(a)) return false; for (let yy = a.y0; yy <= a.y1 + 0.01; yy += 2) for (let xx = a.x0; xx <= a.x1 + 0.01; xx += 2) if (!cellFree(xx, yy)) return false; return true; };
    const box = (cx, cy, w, ht) => ({ x0: cx - w / 2, x1: cx + w / 2, y0: cy - ht / 2, y1: cy + ht / 2 });
    const x = [], y = [], isl = [], deco = []; let cy = 10, px = 50;
    // a regular stop on open water as near as possible to the height it should have (y0), never above ymin
    const stop = (i, y0, ymin, ymax) => {
      const want = 50 + 24 * Math.sin(i * 0.95);         // a wavy route, pulled to the nearest open spot
      for (let dy = 0; dy < 400; dy += 2) for (const ty of dy ? [y0 + dy, y0 - dy] : [y0]) {
        if (ty < ymin || ty > ymax) continue;
        let best = -1; for (let c = 18; c <= 82; c += 2) if (Math.abs(c - px) <= 40 && fits(box(c, ty + 3, 15, 20)) && (best < 0 || Math.abs(c - want) < Math.abs(best - want))) best = c;
        if (best < 0) continue;
        x[i] = best; y[i] = ty; occ.push(box(best, ty + 3, 15, 20)); px = best; return ty;
      }
      x[i] = 50; y[i] = y0; return y0;
    };
    // the chart in sections: each treasure island goes first (where the whole island fits), then the stops before it share the space evenly
    let i0 = 0;
    D.MAPN.forEach((o, i) => {
      if (o.kind !== 'boost' && i < D.MAPN.length - 1) return;
      const last = o.kind !== 'boost', m = i - i0 + (last ? 1 : 0);   // regular stops in this section
      let top = cy + (m + 1) * 26, place = null;
      if (!last) { const name = isleOf(o.rank), q = ISL[name], ih = IW * q[2];
        for (let ty = cy + (m + 1) * 26 + 10; ty < cy + 2000 && !place; ty += 2) for (const ax of [50, 47, 53, 44, 56, 41, 59, 38, 62]) {
          const l = ax - q[0] * IW, t = ty - q[1] * ih; if (fits({ x0: l, x1: l + IW, y0: t - 9, y1: t + ih + 9 })) { place = { name, ax, ty, l, t, ih }; break; } }
        if (place) { top = place.t - 12; occ.push({ x0: place.l, x1: place.l + IW, y0: place.t - 9, y1: place.t + place.ih + 9 }); } }   // the island is claimed before its stops are placed
      const step = Math.max(24, (top - cy) / (m + 1));
      let yy = cy; for (let k = 0; k < m; k++) yy = stop(i0 + k, Math.max(yy + 24, cy + step * (k + 1)), yy + 22, last ? 1e9 : top - (m - k - 1) * 22);
      if (!last && place) { x[i] = place.ax; y[i] = place.ty; isl[i] = { name: place.name, l: place.l, t: place.t, w: IW, ht: place.ih }; cy = place.t + place.ih + 4; px = place.ax; }
      else if (!last) { x[i] = 50; y[i] = yy + 60; cy = yy + 90; }
      else cy = yy;
      i0 = i + 1;
    });
    for (let i = 1; i < x.length; i++) for (let t = 0.2; t < 0.85; t += 0.2) occ.push(box(x[i - 1] + (x[i] - x[i - 1]) * t, y[i - 1] + (y[i] - y[i - 1]) * t, 7, 7));   // keep the route itself clear
    const H = cy + 30, kinds = SEA.filter((q) => REAL.has(q[0]));
    if (kinds.length) for (let ty = 30, k = 0; ty < H - 20; ty += 28) {   // sea life in the free water beside the route
      const q = kinds[k % kinds.length], w = q[2], ht = w * q[3], hs = ((ty * 2654435761) >>> 0) % 997;
      const xs = []; for (let c = 8 + w / 2; c <= 92 - w / 2; c += 3) if (fits(box(c, ty, w + 4, ht + 4))) xs.push(c);
      if (!xs.length) continue;
      const c = xs[hs % xs.length]; deco.push({ x: +c.toFixed(1), y: ty, w, k: q[0], a: q[1], fl: hs % 2 }); occ.push(box(c, ty, w + 4, ht + 4)); k++; ty += 22;
    }
    return (mapL = { x, y, isl, deco, h: H });
  }
  function toggleMap() {
    if (!mapOpenOk()) { toast(T('map.lock', { s: D.stageName(D.MAP_STAGE) }), '', 'lock'); return; }
    if (window.AUDIO) AUDIO.sfx('page');
    if (!(S.hints && S.hints.map)) cmd({ k: 'hint', id: 'map' });
    mapOpen = !mapOpen; if (mapOpen) closeEvents(); if (arOpen && mapOpen) { arOpen = false; renderArena(); } if (mapOpen && huntOpen) { huntOpen = false; renderHunts(); } if (mapOpen && shopOpen) { shopOpen = false; renderShop(); } renderMap(true);
  }
  const mapSt = (i, n) => (i < n ? 'done' : i === n ? (nodeLock(D.MAPN[i]) ? 'next lock' : 'next') : 'far');
  function mapNode(o, i, L, n) {                            // one stop on the chart: a wax seal (a stat) or a treasure chest (a big reward)
    const s0 = mapSt(i, n), pos = '--y:' + L.y[i] + ';--x:' + L.x[i];
    const tap = () => { const m = S.mapN || 0; if (i === m && !nodeLock(o)) buyMap(); else toast(nodeText(o) + (i >= m && nodeLock(o) ? ' · ' + nodeLock(o) : ''), '', i < m ? 'check' : nodeLock(o) ? 'lock' : 'star'); };
    if (o.kind === 'boost') return h('button', { class: 'mtreas ' + s0, 'data-i': i, 'data-s': s0, style: pos, onclick: tap }, h('i', { class: 'mglow' }), chestPic(i < n, 'mchest'), s0 === 'next lock' ? h('i', { class: 'mlk' }, I('lock')) : null);
    return h('button', { class: 'mseal w k-' + o.kind + ' ' + s0, 'data-i': i, 'data-s': s0, style: pos, onclick: tap, html: waxSeal(o.kind) }, h('span', { class: 'mic' }, nodeIcon(o)), h('b', {}, '+' + o.v + '%'),   // the game's own stat icon on the wax
      s0 === 'next lock' ? h('em', {}, I('lock'), nodeLock(o)) : null);
  }
  function mapFoot() {
    const n = S.mapN || 0, o = D.MAPN[n], lk = o ? nodeLock(o) : '', can = o && !lk && S.gold >= o.cost;
    return o ? h('div', { class: 'mfoot' }, h('div', { class: 'mfic ' + (o.kind === 'boost' ? 'boost' : 'k-' + o.kind) }, o.kind === 'boost' ? chestPic(false) : nodeIcon(o)),
        h('div', { class: 'mftx' }, h('small', {}, T(o.kind === 'boost' ? 'map.treasure' : 'map.next')), h('b', {}, nodeText(o))),
        lk ? h('div', { class: 'mflock' }, I('lock'), h('span', {}, lk))
          : h('button', { class: 'btn ' + (can ? 'gold rec' : 'dark') + ' mbuy', onclick: buyMap }, coin(), h('b', {}, fmt(o.cost))))
      : h('div', { class: 'mfoot' }, h('b', { class: 'mfdone' }, T('map.done')));
  }
  // an open map is updated in place (a purchase, gold, level, rank): only the stops whose state changed are rebuilt, so nothing else blinks
  function patchMap() {
    const p = el.mapPane, trail = p && p.querySelector('.mtrail'); if (!trail || p._lang !== D.lang) return false;
    const n = S.mapN || 0, L = mapLayout();
    trail.querySelectorAll('[data-i]').forEach((e) => { const i = +e.dataset.i, s0 = mapSt(i, n); if (e.dataset.s !== s0) e.replaceWith(mapNode(D.MAPN[i], i, L, n)); });
    trail.querySelectorAll('[data-r]').forEach((e) => { const s0 = mapSt(+e.dataset.r, n); e.classList.remove('done', 'next', 'lock', 'far'); e.classList.add(...s0.split(' ')); });
    const ft = p.querySelector('.mfoot'); if (ft) ft.replaceWith(mapFoot());
    const at = Math.min(n, D.MAPN.length - 1), side = L.x[at] > 50 ? -1 : 1, shipX = L.x[at] + side * (D.MAPN[at].kind === 'boost' ? 30 : 16), shipY = L.y[at], sh = trail.querySelector('.mship');
    if (sh && p._ship && (p._ship.x !== shipX || p._ship.y !== shipY)) { sh.classList.add('go'); sh.style.setProperty('--x', shipX); sh.style.setProperty('--y', shipY); p._ship = { x: shipX, y: shipY }; }
    const svg = trail.querySelector('svg'), { pts } = mapPts(trail, L);
    const dn = svg && svg.querySelector('.mp-done'); if (dn) dn.setAttribute('d', mapD(pts.slice(0, Math.max(1, n + 1))));
    return true;
  }
  function renderMap(scroll) {
    const p = el.mapPane; if (!p) return;
    if (!mapOpen) { if (p.classList.contains('on') && !p.classList.contains('closing')) { p.classList.add('closing'); setTimeout(() => { p.classList.remove('on', 'closing'); if (!mapOpen) floatCur(false); }, 220); } else floatCur(false); return; }
    const was = p.classList.contains('on') && !p.classList.contains('closing');   // already showing: a refresh, not a new opening
    if (!p.classList.contains('on')) { p.classList.add('enter'); clearTimeout(p._en); p._en = setTimeout(() => p.classList.remove('enter'), 700); } p.classList.remove('closing'); p.classList.add('on'); placePane(p);
    p.style.backgroundImage = huntArt('bg_hunts') ? 'url(' + A('bg_hunts') + ')' : '';   // the same backdrop as Hunts and Shop
    if (scroll) p._toCur = true;   // scroll to the current node once laid out (a re-render in between must not cancel it)
    const ck = [S.mapN || 0, D.lang, S.lvl, S.rank, S.reborn ? 1 : 0].join('|');   // the chart (267 stops, islands, the route) is kept between openings: rebuilt only when something on it changed
    if (!was && p._mc && p._mc.k === ck && !(p._fx && performance.now() - p._fx.t < 1400)) {
      if (p.firstChild !== p._mc.nodes[0]) p.replaceChildren(...p._mc.nodes); const f = p.querySelector('.mfoot');   // still in the pane: nothing to re-attach (re-attaching re-lays the whole chart out) if (f) f.replaceWith(mapFoot()); floatCur(true);
      const sc = p.querySelector('.mscroll'); if (p._toCur && p._mc.toY != null) { p._toCur = false; sc.scrollTop = p._st = p._mc.toY; } else if (p._st) sc.scrollTop = p._st; return; }
    p.innerHTML = ''; floatCur(true);
    const n = S.mapN || 0, L = mapLayout(), last = D.MAPN.length - 1;
    const st = (i) => mapSt(i, n);
    const seal = REAL.has('map_seal'), kids = [];
    const at = Math.min(n, D.MAPN.length - 1), side = L.x[at] > 50 ? -1 : 1, shipX = L.x[at] + side * (D.MAPN[at].kind === 'boost' ? 30 : 16), shipY = L.y[at];
    L.deco.forEach((d, j) => (Math.abs(d.x - shipX) < (d.w + 15) / 2 && Math.abs(d.y - shipY) < 18 ? null : kids.push(h('i', { class: 'msea a-' + d.a, style: '--y:' + d.y + ';--x:' + d.x + ';--w:' + d.w + ';--d:' + (-(j * 0.73) % 3).toFixed(2) + 's' + (d.fl ? ';--fl:-1' : '') }, pic(d.k, '', '')))));   // (not the one right under the "you are here" ship)
    D.MAPN.forEach((o, i) => { const s0 = st(i);
      if (o.kind === 'boost') { const g = L.isl[i];   // the island under the route, the chest on its X above the route, the ribbon under the island
        if (g) kids.push(h('i', { class: 'misle2', style: '--x:' + g.l + ';--y:' + g.t + ';--w:' + g.w }, pic(g.name, '', '')),
          h('div', { class: 'mreg ' + s0, 'data-r': i, style: '--x:' + (g.l + g.w / 2) + ';--y:' + (g.t - 4) }, T('reg.' + o.rank)),   // the place name, written on the chart above the island
          h('div', { class: 'mbon ' + s0, 'data-r': i, style: '--x:' + (g.l + g.w / 2) + ';--y:' + (g.t + g.ht + 1) }, nodeText(o))); }
      kids.push(mapNode(o, i, L, n)); });
    if (REAL.has('map_ship')) {   // "you are here": after a purchase the ship sails from the old stop to the new one
      const now = performance.now(); if (p._ship && (p._ship.x !== shipX || p._ship.y !== shipY)) p._sail = { from: p._ship, t: now };   // a re-render while it sails starts it from the same old stop
      const from = p._sail && now - p._sail.t < 400 ? p._sail.from : null, sh = h('i', { class: 'mship', style: '--y:' + (from ? from.y : shipY) + ';--x:' + (from ? from.x : shipX) }, pic('map_ship', '', ''));
      kids.push(sh); p._ship = { x: shipX, y: shipY };
      if (from) requestAnimationFrame(() => requestAnimationFrame(() => { sh.classList.add('go'); sh.style.setProperty('--x', shipX); sh.style.setProperty('--y', shipY); }));
    }   // "you are here"
    const trail = h('div', { class: 'mtrail' + (REAL.has('bg_map') ? ' art' : ''), style: '--h:' + L.h }, kids);
    trail.insertAdjacentHTML('afterbegin', '<svg class="mpath" xmlns="http://www.w3.org/2000/svg"></svg>');   // a real SVG element (h() makes HTML ones)
    if (REAL.has('bg_map')) trail.style.backgroundImage = 'url(' + A('bg_map') + ')';
    const scr = h('div', { class: 'mscroll', onscroll: () => { if (!p._toCur) p._st = scr.scrollTop; } }, trail);   // the scroll position lives on the pane: a re-render (buy, level up) keeps it
    const foot = mapFoot(); p._lang = D.lang;
    p.append(h('div', { class: 'mhead' }, h('h3', {}, T('map.title')), h('button', { class: 'mstatbtn', onclick: openMapStats, title: T('map.stats') }, I('stats'), h('span', {}, T('map.statsBtn')))), scr, foot);
    p._mc = { k: ck, nodes: [...p.childNodes], toY: null };
    const fxDt = p._fx ? performance.now() - p._fx.t : 1e9;
    if (fxDt < 1400) {   // just bought: that stop pops (a treasure's chest shakes and opens), the next one appears; survives a re-render meanwhile
      const q = (i) => trail.querySelector('[data-i="' + i + '"]'), b = q(p._fx.i), nx = q(p._fx.i + 1);
      if (b && b.classList.contains('mtreas')) {
        if (fxDt < 450) { b.querySelector('.mchest').replaceWith(chestPic(false, 'mchest')); b.classList.add('shake');
          clearTimeout(p._fxTm); p._fxTm = setTimeout(() => { const c = el.mapPane.querySelector('.mtreas[data-i="' + p._fx.i + '"]'); if (!c) return; c.classList.remove('shake'); c.querySelector('.mchest').replaceWith(chestPic(true, 'mchest')); c.classList.add('open'); if (window.AUDIO) AUDIO.sfx('open'); }, 450 - fxDt); }
        else b.classList.add('open');
      } else if (b && fxDt < 400) b.classList.add('pop');
      if (nx && fxDt < 400) { nx.classList.add('reveal'); if (nx.classList.contains('mtreas')) trail.querySelectorAll('.mreg.next,.mbon.next').forEach((e) => e.classList.add('reveal')); }
    }
    if (!p._toCur && p._st) scr.scrollTop = p._st;   // right away, so the view never jumps to the top
    requestAnimationFrame(() => {                         // the route: red dots through the stops (red dashes where it is walked)
      if (!scr.isConnected) return;
      const svg = trail.querySelector('svg'), { pts } = mapPts(trail, L), d = mapD;   // one calculation for the whole route and the walked part (they used to differ: two lines)
      svg.setAttribute('viewBox', '0 0 100 ' + L.h); svg.setAttribute('preserveAspectRatio', 'none'); svg.removeAttribute('width'); svg.removeAttribute('height');   // scales with the chart by itself
      svg.innerHTML = '<path vector-effect="non-scaling-stroke" d="' + d(pts) + '" class="mp-halo"/><path vector-effect="non-scaling-stroke" d="' + d(pts) + '" class="mp-far"/><path vector-effect="non-scaling-stroke" d="' + d(pts.slice(0, Math.max(1, n + 1))) + '" class="mp-done"/>';   // a pale paper halo under red dashes (strong where walked)
      const toY = Math.max(0, pts[Math.min(n, pts.length - 1)][1] * trail.clientWidth / 100 - scr.clientHeight * 0.45); if (p._mc) p._mc.toY = toY;
      if (p._toCur) { p._toCur = false; scr.scrollTop = p._st = toY; } });
  }
  // everything the map has given so far, in one window (like Captain's Stats)
  function openMapStats() {
    const n = S.mapN || 0, mb = D.mapBonus(n), c = (icon, label, val, col, on) => h('div', { class: 'stc' + (on ? '' : ' off'), style: '--sc:' + col }, typeof icon === 'string' ? I(icon) : icon, h('small', {}, label), h('b', {}, on ? val : '—'));
    showModal('mapstats', h('div', { class: 'card mscard' }, xBtn(), h('h2', {}, T('map.stats')),
      h('div', { class: 'msprog' }, h('div', { class: 'msbar' }, h('i', { style: 'width:' + (100 * n / D.MAPN.length) + '%' })), h('span', {}, T('map.nodes', { a: n, b: D.MAPN.length }))),
      h('div', { class: 'lbl' }, T('stats.main')),
      h('div', { class: 'stgrid' }, c('sword', T('st.atk'), '+' + mb.atk + '%', '#ffa066', mb.atk), c('heart', T('st.hp'), '+' + mb.hp + '%', '#7dff9a', mb.hp), c('shield', T('st.def'), '+' + mb.def + '%', '#7cc8ff', mb.def), c('star', T('af.crit'), '+' + mb.crit + '%', '#ffd04d', mb.crit)),
      h('div', { class: 'lbl' }, T('map.treasures')),
      h('div', { class: 'stgrid' }, c(coin(), T('mbn.gold'), '+' + mb.gold + '%', '#ffd04d', mb.gold), c(coin(), T('mbn.sell'), '+' + mb.sell + '%', '#ffb84d', mb.sell), c(key(), T('mbn.keys'), '+' + mb.keys + '%', '#ffe07a', mb.keys),
        c('clock', T('mbn.chestT'), '+' + mb.chestT + '%', '#9fe3ff', mb.chestT), c('sack', T('mbn.vaultH'), '+' + mb.vaultH + ' ' + T('mbn.h'), '#c9a0ff', mb.vaultH))), { full: true });
  }
  // the purchase on the chart: the seal is stamped into the wax (a treasure chest shakes and opens), a gold ring and sparks burst out,
  // the bonus floats up, then the next stop appears and the ship sails on
  function mapFx(i) {
    const p = el.mapPane, trail = p && p.querySelector('.mtrail'); if (!trail) return;
    const b = trail.querySelector('[data-i="' + i + '"]'), nx = trail.querySelector('[data-i="' + (i + 1) + '"]'), o = D.MAPN[i]; if (!b) return;
    const burst = h('div', { class: 'mburst' + (o.kind === 'boost' ? ' big' : ''), style: b.getAttribute('style') }, h('i', { class: 'mbring' }), h('i', { class: 'mbring r2' }),
      Array.from({ length: 12 }, (_, k) => h('i', { class: 'mbspark', style: '--a:' + (k * 30 + (k % 2) * 12) + 'deg;--d:' + (0.8 + (k % 3) * 0.25) })),
      h('b', { class: 'mbtxt' }, o.kind === 'boost' ? T('map.treasure') : '+' + o.v + '%'));
    trail.append(burst); setTimeout(() => burst.remove(), 1600);
    if (o.kind === 'boost') { b.querySelector('.mchest').replaceWith(chestPic(false, 'mchest')); b.classList.add('shake');
      setTimeout(() => { if (!b.isConnected) return; b.classList.remove('shake'); b.querySelector('.mchest').replaceWith(chestPic(true, 'mchest')); b.classList.add('open'); if (window.AUDIO) AUDIO.sfx('open'); }, 450); }
    else b.classList.add('stamp');
    if (nx) setTimeout(() => { if (!nx.isConnected) return; nx.classList.add('reveal'); if (nx.classList.contains('mtreas')) trail.querySelectorAll('[data-r="' + (i + 1) + '"]').forEach((e) => e.classList.add('reveal')); }, 380);
  }
  function buyMap() {
    const r = cmd({ k: 'mapBuy' });
    if (r.ok) { if (window.AUDIO) AUDIO.sfx('buy'); const i = (S.mapN || 1) - 1; if (patchMap()) { el.mapPane._upk = mapKey(); mapFx(i); } else { el.mapPane._fx = { i, t: performance.now() }; renderMap(); } }
    else if (r.why === 'gold') toast(T('slot.noGold'), 'bad', coin()); else if (r.why === 'lock') { const o = D.MAPN[S.mapN || 0]; toast(nodeLock(o), '', 'lock'); }
  }
  const mapKey = () => { const o = D.MAPN[S.mapN || 0]; return (S.mapN || 0) + '|' + (S.gold >= (o ? o.cost : Infinity)) + '|' + S.lvl + '|' + S.rank + '|' + D.lang; };
  function mapTick() {
    const open = mapOpenOk(), o = D.MAPN[S.mapN || 0], ready = open && o && !nodeLock(o) && S.gold >= o.cost;
    upd('tabMap', open + '|' + mapOpen + '|' + D.lang, () => { const t = el.tabMap; t.innerHTML = ''; t.className = 'tab' + (open ? (mapOpen ? ' mid hx' : '') : ' mid');
      if (!open) t.append(I('lock', 'ti')); else if (mapOpen) t.append(I('close', 'ti')); else t.append(I('tmap', 'ti'), h('span', {}, T('map.tab')), el.mapDot); });
    const xtra = S.best >= D.EXTRA_UNLOCK, evOn = D.eventOn(NOW()) && (xtra || D.isEv(S.stage)), inEv = D.isEv(S.stage);   // a new player sees the event (and the daily gift, What's new, skins) only after battle 1-10
    upd('invDot', !S.shop.bought.invite, (v) => el.invDot && (el.invDot.style.display = v ? '' : 'none'));
    upd('xtra', xtra, (v) => { [el.dBtn, el.skBtn, el.nBtn, el.achBtn].forEach((b) => b && (b.style.display = v ? '' : 'none')); if (el.invBtn) el.invBtn.style.display = 'none'; });   // the invite button is gone (players arriving from an old link still get their welcome gift)
    if (inEv && !evOn && S.phase !== 'fade') cmd({ k: 'evBack' });   // the event is over: home to the campaign
    upd('evHud', inEv && !S.hunt.on && !S.arenaOn, (v) => { el.evBack.style.display = v ? '' : 'none'; $('#battle').classList.toggle('evmode', v); });   // evmode: the boss HP bar moves above the back button upd('evCandyOn', evOn, (v) => (el.evHud.style.display = v ? '' : 'none'));
    { const io = D.isleOn(NOW()) && S.best >= D.EXTRA_UNLOCK; upd('isleOn', io + '|' + evOn, () => { el.isleBtn.style.display = io ? '' : 'none'; el.isleBtn.classList.toggle('solo', !evOn); });
      if (io) { upd('isleMv', S.isle.mv, (v) => (el.isleMv.textContent = v)); upd('isleDot', isleReady(), (v) => (el.isleDot.style.display = v ? '' : 'none')); } }
    upd('evBp', evOn, (v) => (el.evBp.style.display = v ? '' : 'none')); upd('bpDot', evOn && bpReady(), (v) => (el.bpDot.style.display = v ? '' : 'none'));
    upd('evCandy', S.evt.candy, (v) => (el.evCandy.textContent = fmt(v)));
    const evsOn = xtra && evsList().length > 0, nightIc = D.eventOn(NOW());
    upd('tabEv', evsOn + '|' + nightIc + '|' + evOpen + '|' + D.lang, () => { const t = el.tabEv; t.innerHTML = ''; t.className = 'tab' + (evsOn ? (evOpen ? ' mid hx' : ' evtab') : ' mid'); el.evsDot = null;
      if (!evsOn) t.append(I('lock', 'ti')); else if (evOpen) t.append(I('close', 'ti')); else t.append(nightIc ? evIcon('ti') : snowIc('ti'), h('span', {}, T('evs.tab')), el.evsDot = h('div', { class: 'hdot' }, '!')); });
    if (evsOn && el.evsDot && !(S.t - (el.evsT || -9) < 1)) { el.evsT = S.t; el.evsDot.style.display = evsReady() ? '' : 'none'; }   // checked once a second
    upd('mapDot', !!ready, (v) => (el.mapDot.style.display = v ? '' : 'none'));
    if (mapOpen) { const k = mapKey(), p = el.mapPane; if (p._upk !== k) { p._upk = k; if (!patchMap()) renderMap(); } }   // in place when it can: no blinking
  }
  // ---------------------------------------------------------------- Arena (live/arena.js): weekly league of 300 bots, 15-round duels for points
  let arOpen = false, arRf = 0, pickCache = null;
  const aTicket = () => (REAL.has('ui_arenatk') ? I('arenatk') : I('swords'));
  const shipBox = (tier, flip) => { const t = Math.max(0, Math.min(11, tier)), part = (n) => (REAL.has('ship_' + n + '_' + t) ? pic('ship_' + n + '_' + t, '', 'sp-' + n) : null);   // a ship from the kit art of one rarity
    return h('div', { class: 'aship' + (flip ? ' flip' : '') }, part('flag'), part('sail'), part('hull')); };
  const myTier = () => (S.equip[2] ? S.equip[2].tier : 0);
  function toggleArena() {
    if (!ARENA.open(S)) { toast(T('ar.lockC', { s: D.stageName(D.ARENA_STAGE) }), '', 'lock'); return; }
    if (window.AUDIO) AUDIO.sfx('page');
    arOpen = !arOpen; if (arOpen && window.NET && NET.on()) netRefresh(true); if (arOpen) { closeEvents(); if (huntOpen) { huntOpen = false; renderHunts(); } if (shopOpen) { shopOpen = false; renderShop(); } if (mapOpen) { mapOpen = false; renderMap(); } } renderArena();
  }
  function renderArena() {
    const p = el.arPane; if (!p) return;
    if (!arOpen) { if (p.classList.contains('on') && !p.classList.contains('closing')) { p.classList.add('closing'); setTimeout(() => { p.classList.remove('on', 'closing'); if (!arOpen) floatCur(false); }, 220); } else floatCur(false); return; }
    const was = p.classList.contains('on') && !p.classList.contains('closing');   // already showing: a refresh, not a new opening
    if (was) { p.classList.remove('enter'); clearTimeout(p._en); }   // a refresh redraws in place: the rows never fly in a second time
    if (!p.classList.contains('on')) { p.classList.add('enter'); clearTimeout(p._en); p._en = setTimeout(() => p.classList.remove('enter'), 700); } p.classList.remove('closing'); p.classList.add('on'); placePane(p);
    p.style.backgroundImage = huntArt('bg_hunts') ? 'url(' + A('bg_hunts') + ')' : '';
    const keep = was && p.querySelector('.arlist.board') ? p.querySelector('.arlist.board').scrollTop : -1;   // a redraw while open keeps the scroll
    p.innerHTML = ''; floatCur(true);
    if (netArena()) { arenaNetPane(p, keep); return; }   // signed in: the real fleet from the server (bots only fill empty seats)
    const now = NOW(), a = S.arena, sn = ARENA.season(now), rows = ARENA.board(S, now, sn), mi = rows.findIndex((r) => r.me);
    const head = h('div', { class: 'arhead' }, h('div', { class: 'arseason' }, I('clock'), h('div', {}, h('small', {}, T('ar.seasonEnds')), h('b', { class: 'arcd' }, ARENA.fmtLeft(ARENA.seasonEnd(sn) - now)))),
      h('button', { class: 'btn blue small arrwbtn', onclick: openArenaRewards }, I('gift'), h('span', {}, T('ar.rewards'))));
    const row = (r, i) => h('div', { class: 'arow' + (r.me ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') }, h('b', { class: 'arn' }, String(i + 1)),
      r.me ? framedAv('frprev arav2') : framedAv('frprev arav2', r.b.fr, r.b.av), h('div', { class: 'arnm' }, h('span', {}, r.me ? playerName() : r.b.name, r.me ? null : h('em', { class: 'arbot' }, T('arn.bot'))), h('small', {}, I('power'), fmt(r.me ? S.st.cp : ARENA.botCp(S, r.b)))),
      h('b', { class: 'arpt' }, I('swords'), fmt(r.pts)));
    const list = h('div', { class: 'arlist board' }, rows.slice(0, 50).map(row));
    const mine = h('div', { class: 'armine' }, row(rows[mi], mi));
    const go = h('button', { class: 'btn gold arfightbig', onclick: openArenaPick }, I('swords'), h('span', {}, T('ar.fight')), h('div', { class: 'arbadge' + (a.tk ? '' : ' none') }, String(a.tk)));
    p.append(h('h3', {}, T('ar.title')), head, list, mine, go);
    if (window.NET && NET.guest()) p.append(h('button', { class: 'btn blue arlogin', onclick: () => CG.login().then(() => { if (NET.on()) netRefresh(true); }) }, I('swords'), h('span', {}, T('arn.login'))));   // a guest: sign in for the real fleet
    if (keep >= 0) list.scrollTop = keep; else requestAnimationFrame(() => { const me = list.querySelector('.arow.me'); if (me) me.scrollIntoView({ block: 'center' }); });   // in the top 50: show the player's own row
  }
  // the rival picker: five random players near your points, tickets, 3 free new lists a day
  function openArenaPick() {
    const now = NOW(), a = S.arena, left = ARENA.REROLLS - (a.rr || 0);
    if (!pickCache || pickCache.rs !== a.rs || pickCache.sn !== ARENA.season(now)) pickCache = { rs: a.rs, sn: ARENA.season(now), list: ARENA.opponents(S, now) };   // the same five rivals until a fight or a new list
    const pts = new Map(ARENA.board(S, now).filter((r) => !r.me).map((r) => [r.b.i, r.pts]));
    const opp = pickCache.list.map((r) => Object.assign({}, r, { pts: pts.get(r.b.i) ?? r.pts })).map((r) => { const cp = ARENA.botCp(S, r.b), q = cp / S.st.cp, cls = q > 1.15 ? 'hard' : q < 0.87 ? 'easy' : 'even', wp = ARENA.delta(S.arena.pts, r.pts, 'win');
      return h('div', { class: 'aropp ' + cls }, h('div', { class: 'arslot' }, framedAv('frprev arav', r.b.fr, r.b.av)),
        h('div', { class: 'aroi' }, h('b', {}, r.b.name, h('em', { class: 'arbot' }, T('arn.bot'))), h('div', { class: 'arst' }, h('span', { class: 'arcp' }, I('power'), fmt(cp)), h('span', { class: 'arpp' }, I('swords'), fmt(r.pts)))),
        h('button', { class: 'btn ' + (a.tk > 0 ? 'green' : 'dark') + ' arfight', onclick: () => { closeModal(true); arenaFight(r.b, cp, r.pts); } }, h('span', {}, T('ar.fight')), h('small', {}, '+' + wp + ' ' + T('ar.pts')))); });
    const chip = (cls, ...kids) => h('div', { class: 'archip ' + cls }, ...kids);
    const top = h('div', { class: 'artk' }, chip('atk', aTicket(), h('b', {}, a.tk + '/' + ARENA.TICKETS), h('button', { class: 'plus', onclick: () => { closeModal(); toggleArena(); openShopAt('res'); } }, '+')),
      chip('apt', I('swords'), h('b', {}, fmt(a.pts))), chip('apw', I('power'), h('b', {}, fmt(S.st.cp))));
    const rr = h('button', { class: 'btn ' + (left > 0 ? 'green' : 'dark') + ' arref', onclick: () => { if (cmd({ k: 'arenaRefresh' }).ok) openArenaPick(); else toast(T('ar.noRr'), 'bad', 'lock'); } }, T('ar.refresh'), h('small', {}, left + '/' + ARENA.REROLLS));
    showModal('arpick', h('div', { class: 'card arcard pick' }, xBtn(), h('h2', {}, T('ar.pick')), top, h('div', { class: 'aropps' }, opp),
      h('div', { class: 'arsub' }, T('ar.winRw', { k: ARENA.WIN.keys, g: fmt(ARENA.WIN.gold) })), rr), { full: true });
  }
  function arenaTick() {
    const open = ARENA.open(S), now = NOW();
    upd('tabArena', open + '|' + arOpen + '|' + D.lang, () => { const t = el.tabArena; t.innerHTML = ''; t.className = 'tab' + (open ? (arOpen ? ' mid hx' : '') : ' mid');
      if (!open) t.append(I('lock', 'ti')); else if (arOpen) t.append(I('close', 'ti')); else t.append(I('swords', 'ti'), h('span', {}, T('ar.tab')), el.arDot); });
    const net = netArena();
    upd('arDot', open && (net && arNet ? !arNet.closing && (arNet.tickets > 0 || (arNet.rewards || []).length > 0) : S.arena.tk > 0),   // closing: { closing: 1 } has no tickets or rewards
      (v) => (el.arDot.style.display = v ? '' : 'none'));
    if (net && open && arSeen() && !document.hidden) {   // nothing while the game is in a background tab
      if (now - arShipT > 1200e3) { arShipT = now; NET.ship(S).then((r) => { if (r && r.error === 'ship') arNetErr = Date.now(); }); }   // the ship for rivals' attacks: every 20 min (and whenever the arena opens)
      if (now - arNetT > (arOpen ? 90e3 : 1800e3)) netRefresh(false);   // the fleet moves: fresh every 1.5 min while the page is open, every 30 min for the red dot
      if (arOpen) { const cd = el.arPane.querySelector('.arcdn'); if (cd && arNet && arNet.ends) cd.textContent = ARENA.fmtLeft(arNet.ends - Date.now()); } }
    const day = Math.floor((now - new Date().getTimezoneOffset() * 60000) / 864e5); if (S.arena.day !== day) cmd({ k: 'arenaDay', day });
    const sn = ARENA.season(now); if (S.arena.sn !== sn) {   // a new week: the last season pays out by place, points start over
      const old = S.arena.sn, place = old >= 0 ? ARENA.place(S, ARENA.seasonEnd(old) - 1, old) : 0; cmd({ k: 'arenaSeason', sn, place, rw: old >= 0 ? ARENA.rewardOf(place) : null }); }
    if (arOpen && !net) { upd('arPane', S.arena.pts + '|' + S.arena.tk + '|' + (S.arena.w + S.arena.l + S.arena.d) + '|' + D.lang + '|' + Math.floor(now / 60000), () => renderArena());   // the league moves in real time: redrawn every minute
      const cd = el.arPane.querySelector('.arcd'); if (cd) cd.textContent = ARENA.fmtLeft(ARENA.seasonEnd(sn) - now); }
  }
  function openArenaBoard() {
    const now = NOW(), rows = ARENA.board(S, now), mi = rows.findIndex((r) => r.me);
    const row = (r, i) => h('div', { class: 'arow' + (r.me ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') }, h('b', { class: 'arn' }, '#' + (i + 1)),
      r.me ? framedAv('frprev arav2') : framedAv('frprev arav2', r.b.fr, r.b.av), h('span', {}, r.me ? playerName() : r.b.name), h('b', {}, fmt(r.pts)));
    const list = rows.slice(0, 50).map(row); if (mi >= 50) list.push(h('div', { class: 'ardots' }, '…'), row(rows[mi], mi));
    showModal('arboard', h('div', { class: 'card arcard' }, xBtn(), h('h2', {}, T('ar.board')), h('div', { class: 'arlist' }, list)), { full: true });
  }
  function openArenaRewards() {
    // fixed columns: frame · gems · keys (an empty cell keeps the rest in line)
    const rw = (r) => [h('div', { class: 'arrwc f' }, r.frame ? framedAv('frprev arav2', r.frame) : null), h('div', { class: 'arrwc' }, r.gems ? [gem(), h('b', {}, fmt(r.gems))] : null), h('div', { class: 'arrwc' }, r.keys ? [key(), h('b', {}, fmt(r.keys))] : null)];
    const rows = ARENA.REWARDS.map(([a, b, r]) => h('div', { class: 'arrw' }, h('b', { class: 'arn' }, a === b ? '#' + a : b > 1e8 ? '#' + a + '+' : '#' + a + '–' + b), h('div', { class: 'arrwi' }, rw(r))));
    showModal('arrewards', h('div', { class: 'card arcard' }, xBtn(), h('h2', {}, T('ar.rewards')), h('div', { class: 'arsub' }, T('ar.rwNote')), h('div', { class: 'arlist' }, rows),
      h('div', { class: 'arsub' }, T('ar.winRw', { k: ARENA.WIN.keys, g: fmt(ARENA.WIN.gold) }))), { full: true });
  }
  // the duel: my ship on the left, the opponent on the right, both fire once a round; skip shows the end at once
  function arenaFight(b, cp, pts) {   // the duel plays on the battle field (like a hunt): the arena page closes, the black screen, then 15 rounds
    if (S.arena.tk < 1) { toast(T('ar.noTk'), 'bad', 'lock'); return; }
    const f = ARENA.fight(S.st, cp / Math.max(1, S.st.cp), (Date.now() & 0xffffff) ^ (S.arena.rs * 7919)), delta = ARENA.delta(S.arena.pts, pts, f.res);
    const r = cmd({ k: 'arenaGo', fight: f, delta, win: ARENA.WIN, opp: { name: b.name, tier: ARENA.botTier(S, b, cp), av: b.av, fr: b.fr, cp } });
    if (!r.ok) { toast(T(r.why === 'busy' ? 'ar.busy' : 'ar.noTk'), 'bad', 'lock'); return; }
    if (arOpen) { arOpen = false; renderArena(); }
  }
  // ---------------------------------------------------------------- the online arena (live/net.js ↔ server/): leagues of fleets of 30 real captains
  let arNet = null, arNetT = 0, arNetBusy = false, arNetErr = 0, arShipT = 0, arFighting = false;
  const netFrac = () => (arNet && arNet.frac) || 2 / 7, netDays = () => Math.round(netFrac() * 7);   // this season's share of a week (2 or 3 days)
  const arSeen = () => !!(S.hints && S.hints.arena2);   // the player opened the online arena (and saw its privacy notice): only then is the ship sent in the background
  const privLink = () => h('a', { class: 'arpriv', href: NET.privacyUrl, target: '_blank', rel: 'noopener' }, T('arn.privLink'));
  function netArena() { return !!(window.NET && NET.on() && !(arNetErr && Date.now() - arNetErr < 120e3)); }   // online now (the server took this ship and answers)
  const lgName = (lg) => T('arn.lg' + lg);
  // a league's emblem: the painted art (league_<n>) when it is there, else a vector shield in the league's colour (anchor; a gem from Emerald, a crown for Legendary)
  function lgIcon(lg, cls) {
    if (REAL.has('league_' + lg)) return pic('league_' + lg, '', 'lgic ' + (cls || ''));
    const c = ARENA.LEAGUE_COL[lg], id = 'lgg' + lg, d = document.createElement('div'); d.className = 'lgic ' + (cls || '');
    d.innerHTML = '<svg viewBox="0 0 64 74"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".18" stop-color="' + c + '"/><stop offset="1" stop-color="' + c + '" stop-opacity=".55"/></linearGradient></defs>'
      + '<path d="M32 6 L58 15 V37 C58 55 46 65 32 71 C18 65 6 55 6 37 V15 Z" fill="#141820"/><path d="M32 9 L55 17 V37 C55 53 44 62 32 67.5 C20 62 9 53 9 37 V17 Z" fill="' + c + '"/><path d="M32 9 L55 17 V37 C55 53 44 62 32 67.5 C20 62 9 53 9 37 V17 Z" fill="url(#' + id + ')"/>'
      + '<path d="M32 14 L50 20.5 V37 C50 50 41.5 57.5 32 62 C22.5 57.5 14 50 14 37 V20.5 Z" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>'
      + '<g fill="none" stroke="#1b1f28" stroke-width="4" stroke-linecap="round"><circle cx="32" cy="25" r="3.6"/><path d="M32 29 V54 M24 34 H40 M20 45 C21 52 27 55 32 55 C37 55 43 52 44 45"/></g>'
      + (lg >= 3 ? '<path d="M32 1 L37 6 L32 11 L27 6 Z" fill="#fff" stroke="#141820" stroke-width="2"/>' : '')
      + (lg >= 6 ? '<path d="M18 13 L22 3 L27 9 L32 1 L37 9 L42 3 L46 13 Z" fill="#ffd23e" stroke="#141820" stroke-width="2.4" stroke-linejoin="round"/>' : '') + '</svg>';
    return d;
  }
  const lgBadge = (lg, cls) => h('button', { class: 'arlg ' + (cls || ''), style: '--lc:' + ARENA.LEAGUE_COL[lg], onclick: () => openLeagues() }, lgIcon(lg), h('b', {}, lgName(lg)));
  // every league: its emblem, name, the reward multiplier and what 1st place wins; a tap shows that league's whole reward table
  function openLeagues() {
    const cur = arNet ? arNet.league : 0, rows = [];
    for (let lg = ARENA.LEAGUES - 1; lg >= 0; lg--) { const r1 = ARENA.netReward(lg, 1, 0, netFrac());
      rows.push(h('button', { class: 'lgrow' + (lg === cur ? ' cur' : ''), style: '--lc:' + ARENA.LEAGUE_COL[lg], onclick: () => openNetRewards(lg) }, lgIcon(lg, 'big'),
        h('div', { class: 'lgnm' }, h('b', {}, lgName(lg)), h('small', {}, lg === cur ? T('arn.you') : '×' + ARENA.leagueMul(lg) + ' ' + T('arn.mul'))),
        h('div', { class: 'lgrw' }, h('small', {}, T('arn.first')), h('div', {}, r1.frame ? framedAv('frprev arav3', r1.frame) : null, gem(), h('b', {}, fmt(r1.gems)), key(), h('b', {}, fmt(r1.keys)))))); }
    showModal('arleagues', h('div', { class: 'card arcard' }, xBtn(), h('h2', {}, T('arn.leagues')), h('div', { class: 'arsub' }, T('arn.rwNote', { u: ARENA.UPN, d: ARENA.DOWNAT + 1, s: netDays() })), h('div', { class: 'arlist lglist' }, rows)), { full: true });
    requestAnimationFrame(() => { const c = document.querySelector('.lgrow.cur'); if (c) c.scrollIntoView({ block: 'center' }); });
  }
  // the arena guide: shown once when the online arena first opens, and from the "i" button
  function openArenaGuide(pg) {
    pg = pg || 0; const chip = (ic, tx, cls) => h('div', { class: 'itchip ' + (cls || '') }, ic, h('small', {}, tx));
    const P = [
      () => h('div', { class: 'itrow lgline' }, Array.from({ length: ARENA.LEAGUES }, (_, i) => lgIcon(i))),
      () => h('div', { class: 'itrow itmv' }, chip(aTicket(), T('arg.c1')), chip(I('swords'), T('arg.c2')), chip(I('power'), T('arg.c3'))),
      () => h('div', { class: 'itrow itmv' }, chip(h('b', { class: 'argbig up' }, '+'), T('arg.c4')), chip(h('b', { class: 'argbig dn' }, '−'), T('arg.c5')), chip(lgIcon(0), T('arg.c6'))),
      () => h('div', { class: 'itrow' }, lgIcon(1, 'big'), h('b', { class: 'argbig up' }, '▲'), lgIcon(2, 'big'))];
    const N = P.length;
    showModal('ginfo', h('div', { class: 'card ittut' }, xBtn(), h('h2', {}, T('ar.title')),
      h('div', { class: 'itpage' }, P[pg](), h('h3', {}, T('arg.h' + (pg + 1))), h('p', {}, T('arg.p' + (pg + 1), { u: ARENA.UPN, d: ARENA.DOWNAT + 1 })), pg === 0 && window.NET ? h('small', { class: 'arprivn' }, T('arn.privNote'), ' ', privLink()) : null),
      h('div', { class: 'itdots' }, Array.from({ length: N }, (_, i) => h('i', { class: i === pg ? 'on' : '' }))),
      h('div', { class: 'itbtns' }, pg > 0 ? h('button', { class: 'btn dark', onclick: () => openArenaGuide(pg - 1) }, T('isle.tut.back')) : null,
        h('button', { class: 'btn gold', onclick: () => (pg < N - 1 ? openArenaGuide(pg + 1) : closeModal()) }, T(pg < N - 1 ? 'isle.tut.next' : 'ginfo.ok')))), { full: true });
  }
  async function netRefresh(force) {
    if (arNetBusy) return; arNetBusy = true; arNetT = NOW();
    try {
      const sh = await NET.ship(S, force); if (sh && sh.error === 'ship') arNetErr = Date.now();   // the server refused this ship: the offline arena (no online play)
      let a = await NET.arena();
      if (a && !a.error && (S.arena.xt || 0) > 0 && a.extraLeft > 0) {   // tickets bought in the shop / won go to the server
        let n = 0; for (let i = 0; i < Math.min(S.arena.xt, a.extraLeft); i++) { const r = await NET.ticket(); if (!r.ok) break; n++; }
        if (n) { cmd({ k: 'arenaXt', n }); a = await NET.arena(); } }
      if (a && a.error === 'closing') { const was = arNet && arNet.closing; arNet = { closing: 1 }; arNetErr = 0; if (was) return; }   // the last season is being tallied: a few minutes
      else if (a && !a.error) { const k = JSON.stringify([a.rows, a.tickets, a.pairs, a.league, a.sn, a.rewards.length, a.hits.length]), same = arNet && arNet._k === k;
        a._k = k; arNet = a; arNetErr = 0; if (a.rewards.length && !modalEl) openNetWeek(a.rewards[0]); if (same) return; }
      else if (!arNet) arNetErr = Date.now();
    } finally { arNetBusy = false; }
    if (arOpen) renderArena();
  }
  function arenaNetPane(p, keep) {
    const a = arNet;
    if (!a) { p.append(h('h3', {}, T('ar.title')), h('div', { class: 'arload' }, T('arn.loading'))); if (!arNetBusy) netRefresh(true); return; }
    if (a.closing) { p.append(h('h3', {}, T('ar.title')), h('div', { class: 'arload' }, T('arn.closing'))); return; }
    const head = h('div', { class: 'arhead' }, lgBadge(a.league),
      h('div', { class: 'arseason' }, I('clock'), h('div', {}, h('small', {}, T('ar.seasonEnds')), h('b', { class: 'arcdn' }, ARENA.fmtLeft(a.ends - Date.now())))));
    const wait = (S.arena.xt || 0) > 0 && !a.extraLeft ? S.arena.xt : 0;   // bought tickets the server takes tomorrow (10 extra a day at most)
    if ((S.arena.xt || 0) > 0 && a.extraLeft > 0 && !arNetBusy) setTimeout(() => netRefresh(true), 0);   // bought tickets not yet on the server: send them now
    const tk = h('div', { class: 'artk net' }, h('div', { class: 'archip atk' }, aTicket(), h('b', {}, String(a.tickets)), wait > 0 ? h('small', { class: 'tkwait' }, T('arn.tkWait', { n: wait })) : null, h('button', { class: 'plus', onclick: () => { arOpen = false; renderArena(); openShopAt('res'); } }, '+')),
      h('button', { class: 'btn dark small arhits', onclick: openNetHits }, I('scroll'), h('span', {}, T('arn.hits')), newHits(a) ? h('div', { class: 'hdot' }, '!') : null),
      h('button', { class: 'btn blue small arrwbtn', onclick: openNetRewards }, I('gift'), h('span', {}, T('ar.rewards'))));
    const rows = [];
    a.rows.forEach((r, i) => {
      const place = i + 1, me = r.id === a.me, used = (a.pairs && a.pairs[r.id]) || 0, can = !me && a.tickets > 0 && used < a.pair;
      if (place === a.down + 1) rows.push(h('div', { class: 'arzone dn' }, T('arn.dn')));
      rows.push(h('div', { class: 'arow net' + (me ? ' me' : '') + (place <= a.up ? ' upz' : place > a.down ? ' dnz' : '') + (i < 3 ? ' top' + (i + 1) : '') }, h('b', { class: 'arn' }, String(place)),
        framedAv('frprev arav2', r.frame, r.av),
        h('div', { class: 'arnm' }, h('span', {}, r.bot ? T('hud.name') + ' ' + r.num : r.name, r.bot ? h('em', { class: 'arbot' }, T('arn.bot')) : null), h('small', {}, I('power'), fmt(r.cp))),
        h('b', { class: 'arpt' }, I('swords'), fmt(r.pts)),
        me ? h('i', { class: 'arfx' }) : h('button', { class: 'btn ' + (can ? 'green' : 'dark') + ' small arhit', onclick: () => netFight(r) }, I('swords'))));
      if (place === a.up) rows.push(h('div', { class: 'arzone up' }, T('arn.up')));
    });
    const list = h('div', { class: 'arlist board net' }, rows);
    p.append(h('div', { class: 'arttl' }, h('h3', {}, T('ar.title')), h('button', { class: 'cinfo', onclick: () => openArenaGuide(0), title: 'i' }, 'i')), head, tk, list, h('div', { class: 'arsub' }, T('ar.winRw', { k: ARENA.WIN.keys, g: fmt(ARENA.WIN.gold) }), ' · ', privLink()));
    if (!(S.hints && S.hints.arena2) && !modalEl) { cmd({ k: 'hint', id: 'arena2' }); setTimeout(() => openArenaGuide(0), 300); }   // the first time: how leagues work
    if (keep >= 0) list.scrollTop = keep; else requestAnimationFrame(() => { const me = list.querySelector('.arow.me'); if (me) me.scrollIntoView({ block: 'center' }); });
  }
  async function netFight(r) {
    const a = arNet; if (!a || arFighting) return;
    if (S.hunt.on || S.arenaOn || ['fade', 'sunk', 'victory', 'hunt'].includes(S.phase)) { toast(T('ar.busy'), 'bad', 'lock'); return; }   // checked before the server takes a ticket
    if (a.tickets < 1) { toast(T('ar.noTk'), 'bad', 'lock'); return; }
    if (((a.pairs && a.pairs[r.id]) || 0) >= a.pair) { toast(T('arn.pair'), 'bad', 'lock'); return; }
    arFighting = true; const res = await NET.fight(r.id); arFighting = false;
    if (!res || res.error) { toast(T(res && res.error === 'pair' ? 'arn.pair' : res && res.error === 'tickets' ? 'ar.noTk' : 'arn.offline'), 'bad', 'lock'); netRefresh(false); return; }
    a.tickets--; a.pairs[r.id] = ((a.pairs && a.pairs[r.id]) || 0) + 1; arNetT = 0;   // fresh table after the duel
    const name = r.bot ? T('hud.name') + ' ' + r.num : r.name;
    const go = cmd({ k: 'arenaGo', net: true, fight: res.fight, delta: res.da, win: ARENA.WIN, opp: { name, tier: ARENA.botTier(S, {}, r.cp), av: r.av, fr: r.frame, cp: r.cp } });
    if (!go.ok || go.paid) { toast((res.da >= 0 ? '+' : '') + res.da + ' ' + T('ar.pts'), res.da >= 0 ? 'good' : 'bad', 'swords'); return; }   // paid: the ship was busy, the result (and a win's reward) without the replay
    if (arOpen) { arOpen = false; renderArena(); }
  }
  // attacks on me since I last looked at the list: a "!" on the button (the time of the newest one seen is kept on this device)
  const hitsSeen = () => { try { return +localStorage.getItem('cc_hitsSeen') || 0; } catch (e) { return 0; } };
  const newHits = (a) => !!(a && a.hits && a.hits.length && a.hits[0].t > hitsSeen());
  function openNetHits() {
    const a = arNet, now = Date.now();
    if (a.hits.length) { try { localStorage.setItem('cc_hitsSeen', String(a.hits[0].t)); } catch (e) {} document.querySelectorAll('.arhits .hdot').forEach((e) => e.remove()); }
    const rows = a.hits.length ? a.hits.map((x) => h('div', { class: 'arow hit ' + x.res }, framedAv('frprev arav2', x.frame, x.av),
      h('div', { class: 'arnm' }, h('span', {}, x.name || T('hud.name')), h('small', {}, T(x.res === 'win' ? 'arn.hitWin' : x.res === 'lose' ? 'arn.hitLose' : 'ar.draw') + ' · ' + T('arn.ago', { t: ARENA.fmtLeft(now - x.t) }))),
      h('b', { class: 'arpt ' + (x.pts >= 0 ? 'up' : 'dn') }, (x.pts > 0 ? '+' : '') + x.pts))) : [h('div', { class: 'arsub' }, T('arn.noHits'))];
    showModal('arhits', h('div', { class: 'card arcard' }, xBtn(), h('h2', {}, T('arn.hits')), h('div', { class: 'arlist' }, rows)), { full: true });
  }
  function openNetRewards(lgArg) {
    const lg = lgArg === undefined || typeof lgArg !== 'number' ? (arNet ? arNet.league : 0) : lgArg;
    const rw = (r) => [h('div', { class: 'arrwc f' }, r.frame ? framedAv('frprev arav2', r.frame) : null), h('div', { class: 'arrwc' }, r.gems ? [gem(), h('b', {}, fmt(r.gems))] : null), h('div', { class: 'arrwc' }, r.keys ? [key(), h('b', {}, fmt(r.keys))] : null)];
    const rows = ARENA.NET_RW.map(([a, b]) => h('div', { class: 'arrw' }, h('b', { class: 'arn' }, a === b ? '#' + a : b > 50 ? '#' + a + '+' : '#' + a + '–' + b), h('div', { class: 'arrwi' }, rw(ARENA.netReward(lg, a, 0, netFrac())))));
    showModal('arrewards', h('div', { class: 'card arcard' }, xBtn(), h('h2', {}, T('ar.rewards')), lgBadge(lg, 'big'), h('div', { class: 'arsub' }, T('arn.rwNote', { u: ARENA.UPN, d: ARENA.DOWNAT + 1, s: netDays() })), h('div', { class: 'arlist' }, rows),
      h('div', { class: 'arsub' }, T('arn.upGift'))), { full: true });
  }
  function openNetWeek(w) {   // a finished week: place, the new league, the reward (paid into the save once the server marks it claimed)
    const nl = w.league + w.moved, rw = w.rw, moveTx = w.moved > 0 ? T('arn.moveUp', { l: lgName(nl) }) : w.moved < 0 ? T('arn.moveDn', { l: lgName(nl) }) : T('arn.stay', { l: lgName(nl) });
    const items = h('div', { class: 'afrw' }, rw.gems ? [gem(), h('b', {}, fmt(rw.gems))] : null, rw.keys ? [key(), h('b', {}, fmt(rw.keys))] : null, rw.frame ? framedAv('frprev arav2', rw.frame) : null);
    let busy = false;
    const take = async () => { if (busy) return; busy = true; const r = await NET.claim(w.sn); busy = false;
      if (r && r.ok) { cmd({ k: 'arenaNetRw', rw: r.rw, place: r.place }); if (window.AUDIO) AUDIO.sfx('levelup'); closeModal(); if (w.moved > 0) banner(moveTx, 'gold'); arNet.rewards = arNet.rewards.filter((x) => x.sn !== w.sn); if (arNet.rewards.length) setTimeout(() => openNetWeek(arNet.rewards[0]), 400); }
      else { closeModal(); toast(T('arn.offline'), 'bad', 'lock'); } };
    showModal('arweek', h('div', { class: 'card afcard res' }, h('b', { class: 'afr win' }, T('arn.weekT')), lgBadge(nl, 'big' + (w.moved > 0 ? ' upm' : '')),
      h('div', { class: 'afd ' + (w.moved >= 0 ? 'up' : 'dn') }, T('arn.place', { n: w.place }) + ' · ' + moveTx), items,
      h('button', { class: 'btn gold afok', onclick: take }, T('arn.claim'))));
  }
  function arenaResult(e) {
    const o = S.arenaOn ? S.arenaOn.opp : null;
    showModal('arres', h('div', { class: 'card afcard res' }, h('b', { class: 'afr ' + e.res }, T('ar.' + e.res)), o ? h('div', { class: 'afvs' }, h('div', { class: 'afvp' }, framedAv('frprev arav'), h('span', {}, playerName())), h('i', {}, 'VS'), h('div', { class: 'afvp' }, framedAv('frprev arav', o.fr, o.av), h('span', {}, o.name))) : null,
      h('div', { class: 'afd ' + (e.delta >= 0 ? 'up' : 'dn') }, (e.delta >= 0 ? '+' : '') + e.delta + ' ' + T('ar.pts')),
      e.win ? h('div', { class: 'afrw' }, key(), h('b', {}, fmt(e.win.keys)), coin(), h('b', {}, fmt(e.win.gold))) : null,
      h('button', { class: 'btn gold afok', onclick: () => closeModal() }, T('ar.ok'))), { dismiss: true });
  }
  function shopTick() {
    const sec = Math.floor(NOW() / 1000); if (evOpen && sec !== evSec) { evSec = sec; let zero = false; for (const e of document.querySelectorAll('.ecd')) { const l = +e.dataset.t - NOW(); if (l <= 0) zero = true; e.textContent = ARENA.fmtLeft(Math.max(0, l)); } if (zero) renderEvents(); }   // the Events page countdowns
    if (shopOpen) for (const e of document.querySelectorAll('.cdown')) e.textContent = untilMidnight();
    if (shopOpen) for (const e of document.querySelectorAll('.cdownT')) { const l = +e.dataset.t - Date.now(); if (l <= 0) { renderShop(); break; } e.textContent = D.fmtTime(l / 1000); }
    for (const e of document.querySelectorAll('.cdown2')) e.textContent = T('login.next', { t: untilMidnight() });   // the daily window's timer
    const open = S.best >= D.SHOP_UNLOCK;
    upd('tabShop', open + '|' + shopOpen + '|' + D.lang, () => { const t = el.tabShop; t.innerHTML = ''; t.className = 'tab' + (open ? (shopOpen ? ' mid hx' : '') : ' mid');
      if (!open) t.append(I('lock', 'ti')); else if (shopOpen) t.append(I('close', 'ti')); else t.append(I('shop', 'ti'), h('span', {}, T('tab.shopName')), el.shopDot); });
    upd('avFrame', S.prof.frame || 0, () => el.avBox && dressFrame(el.avBox));
    upd('avDot', newFrames() + '|' + REAL.size, (v) => { if (!el.avDot) { el.avDot = h('div', { class: 'hdot avdot' }, '!'); el.avBox.append(el.avDot); } el.avDot.style.display = newFrames() ? '' : 'none'; });   // the HUD avatar wears the chosen frame
    if (!(S.t - (el.dDotT || -9) < 1)) { el.dDotT = S.t; if (S.isle && (D.isleOn(NOW()) || (S.isle.base && !S.isle.paid))) cmd({ k: 'isleSync', now: NOW() });   // a move a day; the moves left become gems at the end
      upd('dDot', dailyReady(), (v) => (el.dDot.style.display = v ? '' : 'none')); upd('achDot', achReady(), (v) => (el.achDot.style.display = v ? '' : 'none')); }   // the login, a task or an achievement to take (checked once a second)
    upd('nDot', !!(S.pgift && S.pgift.v === D.VERSION && !S.pgift.got), (v) => el.nDot && (el.nDot.style.display = v ? '' : 'none'));
    upd('shopDot', freeReady(), (v) => (el.shopDot.style.display = v ? '' : 'none'));
    upd('shopPane', S.gems + '|' + JSON.stringify(S.shop) + '|' + S.best + '|' + S.lvl + '|' + D.lang, () => renderShop());
  }

  addEventListener('resize', () => { if (evOpen) renderEvents(); if (huntOpen) renderHunts(); if (shopOpen) renderShop(); });
  UI.build = (keepModal) => {
    if (!keepModal) closeModal(true);
    document.querySelectorAll('#app > .cur').forEach((f) => f.remove()); curHome = null;                       // a counter lifted over the shop belongs to the old HUD                                                                // popups live in #app, not in hud/panel: close them, never orphan them
    if (!$('#fade')) $('#battle').insertBefore(h('div', { id: 'fade' }), $('#hud'));      // black screen between battles (under the HUD, like the reference)
    const hud = $('#hud'), panel = $('#panel'); hud.innerHTML = ''; panel.innerHTML = ''; el = {}; cache = {}; if (!keepModal) { modalEl = null; modalTick = null; } hintEl = null; hintKey = '';
    el.cp = h('b'); el.gold = h('b'); el.gems = h('b'); el.stT = h('div', { class: 'st' }); el.stR = h('div', { class: 'rd' }); el.rkHud = h('img', { class: 'rk', alt: '' });
    el.bossIn = h('i'); el.boss = h('div', { class: 'bossbar' }, el.bossIn);
    el.evCandy = h('b'); el.evHud = h('div', { class: 'evhud' }, candyIc(), el.evCandy); el.evBack = h('button', { class: 'evback', onclick: () => cmd({ k: 'evBack' }) }, '‹ ', h('span', {}, T('ev.back')));   // in the event: candy under the battle name, Back at the bottom of the sea   // in the event: back to the campaign, the candy count
    el.rmT = h('span'); el.rematch = h('button', { class: 'rematch', onclick: () => cmd({ k: 'rematch' }) }, I('swords'), el.rmT);   // after an auto-retreat: back to the battle that was lost
    el.pips = h('div', { class: 'pips' }); el.pipEls = []; for (let i = 0; i < D.ROUNDS; i++) { const p = h('i'); p.innerHTML = SKULL; el.pipEls.push(p); el.pips.append(p); }   // the skull shows only on the boss pip (CSS)
    el.vRing = h('div', { class: 'ring' }); el.vDot = h('div', { class: 'hdot' }, '!'); el.vKeys = h('span');
    const sbtn = (icon, label, f, extra) => h('button', { class: 'sbtn', onclick: f }, extra, icon, h('span', { class: 'lbl' }, label));
    const chip = (ic, b, tab) => h('div', { class: 'chip' }, ic, b, h('button', { class: 'plus', onclick: () => openShopAt(tab) }, '+'));   // coins → Resources, gems → Offers
    hud.append(
      h('div', { class: 'hrow' },
        h('div', { class: 'who' }, el.avBox = h('div', { class: 'avatar', onclick: () => openProfile('prof') }, avatarPic('av'), el.rkHud),
          h('div', { class: 'plate', onclick: openStats }, el.pn = h('div', { class: 'pn' }, playerName()), h('div', { class: 'cp' }, I('power'), h('span', {}, T('hud.cp') + ': '), el.cp))),
        h('div', { class: 'cur' }, chip(coin(), el.gold, 'res'), chip(gem(), el.gems, 'offers'))),
      h('div', { class: 'stagebox' }, el.stT, el.stR, el.pips, el.rematch), el.boss,   // the boss bar sits at the bottom of the battle, clear of the battle name
      h('button', { class: 'vaultbtn', onclick: UI.openVault, title: T('vault.title') }, I('sack'), el.vDot),
      el.spdBtn = h('button', { class: 'spdbtn', onclick: () => { if (S.spdT > 0) { toast(T('spd.on', { t: Math.ceil(S.spdT / 60) }), 'gold', 'clock'); return; }
        if (adsLeft('speed') <= 0) { toast(T('spd.limit', { n: D.AD_LIM.speed, t: untilMidnight() }), '', 'clock'); return; } watchAd(() => { if (cmd({ k: 'adRw', what: 'speed' }).ok) toast(T('spd.got'), 'gold', 'clock'); }); } },
        REAL.has('ui_speed') ? I('speed', 'spdic') : null, el.spdX = h('b', {}, '×2'), el.spdS = h('small', {}), el.spdAd = adIc(), el.spdN = h('i', { class: 'spdn' })),
      el.dBtn = h('button', { class: 'dailybtn', onclick: () => openDaily(), title: T('login.title') }, I('daily7'), el.dDot = h('div', { class: 'hdot' }, '!')),
      el.evBp = h('button', { class: 'dailybtn bpbtn', onclick: () => openBP(), title: T('bp.title') }, evIcon(''), el.bpDot = h('div', { class: 'hdot' }, '!'), el.evHud), el.evBack,   // the candy count hangs centred under the pumpkin
      el.isleBtn = h('button', { class: 'dailybtn islebtn', onclick: () => openIsle(), title: T('isle.title') }, REAL.has('ui_isle') ? I('isle') : I('map'), el.isleDot = h('div', { class: 'hdot' }, '!'), el.isleMv = h('b', { class: 'islemv' })),   // Isle in the Mist: under the battle pass
      el.skBtn = h('button', { class: 'dailybtn skinbtn', onclick: () => openSkins(), title: T('sk.title') }, REAL.has('ui_skins') ? I('skins') : I('flag')),   // ship skins, under What's new   // the battle pass: on the right, level with the daily gift
      el.achBtn = h('button', { class: 'dailybtn achbtn', onclick: () => openAch(), title: T('dt.ach') }, trophyIc(), el.achDot = h('div', { class: 'hdot' }, '!')),   // achievements (where the invite button was)
      el.nBtn = h('button', { class: 'dailybtn newsbtn', onclick: () => UI.openNews(), title: T('news.title', { v: D.VERSION }) }, I('scroll'), el.nDot = h('div', { class: 'hdot' }, '!')),   // "What's new" (and the patch gift) any time
      CHEATS ? h('button', { class: 'cheatbtn', onclick: openCheat, title: 'Cheats (`)' }, I('gear')) : '');

    const pi = h('div', { id: 'pi' });
    el.rkImg = h('img', { alt: '' }); el.rkDot = h('div', { class: 'dot' }, '!'); el.lv = h('div', { class: 'lv' }); el.xpi = h('i'); el.xpt = h('em'); el.xpBar = h('div', { class: 'bar', onclick: () => toast(T('xp.how'), '', 'stats') }, el.xpi, el.xpt);
    const xpbar = h('div', { class: 'xpbar' }, h('div', { class: 'xp' }, el.rkBtn = h('button', { class: 'rkbtn', onclick: openRank }, el.rkImg, el.rkDot, null), el.lv, el.xpBar, h('button', { class: 'stbtn', onclick: openStats, title: T('stats.btn') }, I('stats'))));   // its own strip, like the tab bar
    el.slots = []; const sl = h('div', { class: 'slots' });
    for (const i of SLOT_ORDER) { const sp = D.SLOTS[i].special, b = h('button', { class: 'slot empty' + (sp ? ' sp' : ''), onclick: () => (sp ? openSpecial(sp) : openItem(i)) }); el.slots[i] = b; sl.append(b); }   // the two special slots sit at the right end of each row
    pi.append(h('div', { class: 'gearbox' }, sl));                                   // stats live in their own popup (openStats)
    // chest bar: task (left) · chest + AUTO (centre) · chest level (right)
    el.qT = h('div', { class: 'qt' }); el.qI = h('i'); el.qE = h('em'); el.qR = h('div', { class: 'qr' });
    el.q = h('button', { class: 'card2 qcard', onclick: claimQuest }, h('div', { class: 'qh' }, I('scroll'), T('q.title')), el.qT, h('div', { class: 'qbar' }, el.qI, el.qE), el.qR, h('div', { class: 'qclaim' }, T('q.claim')));
    el.chestImg = chestPic(false, 'cimg'); el.keys = h('span'); el.keyIc = h('i', { class: 'kic' }, key());
    el.loot = h('div', { class: 'loot' });
    el.chest = h('button', { class: 'chest', onclick: doOpen }, h('div', { class: 'halo' }), h('div', { class: 'glow' }), el.chestImg, el.loot, h('div', { class: 'keys' }, el.keyIc, el.keys));
    el.autoT = h('span'); el.btnAuto = h('button', { class: 'btn dark auto', onclick: openAuto }, h('i', { class: 'spin' }), I('auto', 'ai'), el.autoT);
    el.cmid = h('div', { class: 'cmid' }, el.chest);
    el.clvT = h('b'); el.clvS = h('span', { class: 'cs' }); el.clvDot = h('div', { class: 'dot' }, '!');
    el.clv = h('button', { class: 'card2 clv', onclick: () => openUpgrade() }, el.clvT, el.clvS, el.clvDot);   // like the reference: "Level X" + "Upgrade" (or the timer), no picture, no bar
    pi.append(h('div', { class: 'chestbar' }, el.q, el.cmid, h('div', { class: 'rcol' }, el.btnAuto, el.clv)));   // like the reference: AUTO round button + the orange level button
    const locked = () => toast(T('tab.locked'), '', 'lock');
    const tab = () => h('button', { class: 'tab mid', onclick: locked }, I('lock', 'ti'));          // a grey lock until its mode ships (arena, fleet, shop …)
    el.huntDot = h('div', { class: 'hdot' }, '!'); el.tabHunt = h('button', { class: 'tab mid', onclick: toggleHunts });   // Hunts: unlocks after battle 1-3
    const oldPane = $('.huntpane'); if (oldPane) oldPane.remove(); el.huntPane = h('div', { class: 'huntpane' }); $('#app').append(el.huntPane);
    el.arDot = h('div', { class: 'hdot' }, '!'); el.tabArena = h('button', { class: 'tab mid', onclick: toggleArena });   // Arena: opens after battle 2-5
    const oldAr = $('.arpane'); if (oldAr) oldAr.remove(); el.arPane = h('div', { class: 'huntpane arpane' }); $('#app').append(el.arPane);
    el.tabEv = h('button', { class: 'tab mid', onclick: () => (S.best < D.EXTRA_UNLOCK ? toast(T('ev.lock'), '', 'lock') : evsList().length ? toggleEvents() : locked()) });
    const oldEv = $('.evspane'); if (oldEv) oldEv.remove(); el.evPane = h('div', { class: 'huntpane evspane' }); $('#app').append(el.evPane);   // the event: a pirate pumpkin while it runs, the lock otherwise
    el.mapDot = h('div', { class: 'hdot' }, '!'); el.tabMap = h('button', { class: 'tab mid', onclick: toggleMap });   // Treasure map: opens with the first promotion
    const oldMap = $('.mappane'); if (oldMap) oldMap.remove(); el.mapPane = h('div', { class: 'huntpane mappane' }); $('#app').append(el.mapPane);
    el.shopDot = h('div', { class: 'hdot' }, '!'); el.tabShop = h('button', { class: 'tab mid', onclick: toggleShop });   // Shop: unlocks after battle 1-10
    const oldShop = $('.shoppane'); if (oldShop) oldShop.remove(); el.shopPane = h('div', { class: 'huntpane shoppane' }); $('#app').append(el.shopPane);
    el.hbT = h('b'); el.hbS = h('div', { class: 'hbs' }); el.hbTime = h('div', { class: 'hbtime' }); el.hbBar = h('i'); el.hbRw = h('div', { class: 'hrews' });
    el.huntBox = h('div', { class: 'huntbox' }, h('div', { class: 'hbcard' }, h('div', { class: 'hbtop' }, coin(), el.hbT), el.hbS, el.hbTime, h('div', { class: 'hbbar' }, el.hbBar),
      h('small', { class: 'hlab' }, T('hunt.reward')), el.hbRw, h('button', { class: 'btn dark hbquit', onclick: () => cmd({ k: 'huntQuit' }) }, T('hunt.quit'))));
    pi.append(el.huntBox);
    panel.append(xpbar, pi, h('nav', { class: 'tabbar' }, h('div', { class: 'tabs' }, el.tabArena, el.tabHunt, el.tabEv, el.tabMap, el.tabShop)));
  };
  UI.skipEvents = () => { if (S) lastEv = S.evId; };   // after a catch-up in the background: those battles show nothing now
  UI.rebuild = (keepModal) => { UI.build(keepModal); if (S) { lastEv = S.evId; UI.tick(S); } };
  UI.init = (state) => { S = state; D.setLang(S.lang || (window.CG ? CG.locale() : 'en'));   // the player's choice, else the CrazyGames / browser language when we have it, else English
  ensureNum(); setTimeout(preloadTabs, 6000); if (window.CG) CG.onUser = () => { refreshWho(); arNet = null; arNetErr = 0; if (arOpen) { if (window.NET && NET.on()) netRefresh(true); renderArena(); } }; UI.build(); lastEv = S.evId; UI.tick(S); };   // CG.onUser: signed in (or the account arrived late): the arena switches to the real fleet at once
  UI.setState = (state) => { lastCp = null; S = state; D.setLang(S.lang || (window.CG ? CG.locale() : 'en')); closeModal(); UI.build(); lastEv = S.evId; UI.tick(S); };

  // ---------------------------------------------------------------- per-frame sync
  function renderSlots() {
    S.equip.forEach((it, i) => { const b = el.slots[i]; b.innerHTML = ''; const sp = D.SLOTS[i].special;
      // special slots are framed like an item of their picture's rarity
      if (sp) { const o = S.sp[sp], t = D.spTier(sp, o.lv); b.className = 'slot sp' + (o.lv ? tierCls(t) : ' empty splock'); b.style.cssText = o.lv ? tstyle(t) : ''; b.append(spPic(sp, o.lv)); if (o.lv) b.append(h('span', { class: 'lvt' }, T('item.lv', { n: o.lv }))); if (spReady(sp)) b.append(h('div', { class: 'hdot' }, '!')); return; }
      if (it) { b.className = 'slot' + tierCls(it.tier) + starCls(it); b.style.cssText = tstyle(it.tier); b.append(itemPic(i, null, it), h('span', { class: 'lvt', style: 'color:' + D.TIERS[it.tier].hi }, T('item.lv', { n: it.lvl }))); }
      else { b.className = 'slot empty'; b.style.cssText = ''; b.append(itemPic(i)); }
      // the slot's own upgrade level
      if (TU.slotOn && S.slotLv[i] > 0) b.append(h('span', { class: 'slv' }, '+' + S.slotLv[i]));
      if (S.slotUpg && S.slotUpg.i === i) b.append(h('i', { class: 'slbusy' }, I('auto')));   // upgrading: a blue bubble with a turning icon (like AUTO)
      else if ((S.slotNew || []).includes(i)) b.append(h('div', { class: 'hdot' }, '!')); });   // done: the red "!" until the slot is opened
  }
  function hint(kind, host, text, cls) {
    const k = kind ? kind + '|' + text : '';
    if (k === hintKey) return; hintKey = k; if (hintEl) { hintEl.remove(); hintEl = null; }
    if (kind) { hintEl = h('div', { class: 'hint' + (cls ? ' ' + cls : '') }, text); host.append(hintEl); }
  }
  // an event monster's candy: "+N" pops up over it, then the candy flies into the battle-pass pumpkin on the right
  let candyFlying = 0;
  function candyFly(e) {
    const cv = document.getElementById('c'), to = el.evBp; if (!cv || !to || !to.offsetParent || document.hidden || candyFlying >= 8 || paneOpen() || (modalKind && modalKind !== 'compare')) return;   // never over an open page or window
    const r = cv.getBoundingClientRect(), cs = getComputedStyle(cv), W = SIM.VIEW.W, H = SIM.VIEW.H;
    const k = cs.objectFit === 'contain' ? Math.min(r.width / W, r.height / H) : Math.max(r.width / W, r.height / H);
    const pos = (cs.objectPosition || '50% 50%').split(' ').map((v) => (/%$/.test(v) ? parseFloat(v) / 100 : 0.5));
    const x0 = r.left + (r.width - W * k) * pos[0] + e.x * k, y0 = r.top + (r.height - H * k) * (pos[1] === undefined ? 0.5 : pos[1]) + (e.y - 60) * k;
    const t = to.getBoundingClientRect(), x1 = t.left + t.width / 2, y1 = t.top + t.height / 2;
    const f = h('div', { class: 'candyfly' }, candyIc(), h('b', {}, '+' + e.candy)); f.style.left = x0 + 'px'; f.style.top = y0 + 'px'; f.style.setProperty('--hu', getComputedStyle(to).getPropertyValue('--hu') || '1.5px'); document.body.append(f); candyFlying++;
    const dx = x1 - x0, dy = y1 - y0;
    const a = f.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-130%) scale(1.15)', opacity: 1, offset: 0.12 }, { transform: 'translate(-50%,-150%) scale(1)', opacity: 1, offset: 0.45 },
      { transform: 'translate(calc(-50% + ' + dx * 0.5 + 'px),calc(-150% + ' + (dy * 0.5 - 40) + 'px)) scale(.8)', opacity: 1, offset: 0.72 }, { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.4)', opacity: 0.2 }], { duration: 1100, easing: 'ease-in-out' });
    const done = () => { f.remove(); candyFlying--; to.classList.remove('bump'); void to.offsetWidth; to.classList.add('bump'); }; a.onfinish = done; a.oncancel = done;
  }
  function handleEvents() {
    let stopToast = false;
    for (const e of S.ev) { if (e.id <= lastEv) continue; lastEv = e.id;
      if (e.k === 'kill' && e.candy && S.t - e.t < 1) candyFly(e);
      if (e.k === 'clear') breakAd(true, e.stage);   // a battle won: "Boss defeated!", taps locked, then the midgame ad (never a surprise)
      else if (e.k === 'sunk' && !S.hunt.on && !S.arenaOn) breakAd(false);   // the ship sank: the same flow
      if (e.k === 'levelup') toast(T('toast.lvl', { n: e.lvl }), 'gold', 'star');
      else if (e.k === 'cap') toast(T('toast.cap'), 'gold', rankImg(S.rank));
      else if (e.k === 'diff') { banner(D.diffName(e.d), 'gold'); toast(T('toast.diff', { d: D.diffName(e.d) }), 'gold', 'star'); }
      else if (e.k === 'fade') fadeIn(e);
      else if (e.k === 'huntStart') { evOpen = false; renderEvents(); huntOpen = false; closeModal(); renderHunts(); }
      else if (e.k === 'isleMove') isleRevealed(e);
      else if (e.k === 'isleLeft') showGot([[gem(), e.gems, 'gems']], T('isle.leftGot', { n: e.mv }));
      else if (e.k === 'huntWin' && e.h === 'isle') { banner(T('hunt.win'), 'gold'); huntGot = [[coin(), e.r.gold || 0, 'gold'], [key(), e.r.keys || 0, 'keys']].filter((x) => x[1] > 0); isleBack = true; }
      else if (e.k === 'huntFail' && e.h === 'isle') { banner(T('isle.lose'), 'bad'); isleBack = true; }
      else if (e.k === 'huntWin') { const items = [[coin(), e.r.gold || 0, 'gold'], [gem(), e.r.gems || 0, 'gems'], [matPic('pearl'), e.r.pearl || 0, 'pearl'], [matPic('medal'), e.r.medal || 0, 'medal'], [key(), e.r.keys || 0, 'keys']].filter((x) => x[1] > 0);
        if (e.sweep) showGot(items); else { banner(T('hunt.win'), 'gold'); huntGot = items; }   // after a fight the reward shows once the screen has faded back in (fadeIn)
        renderHunts(); if (modalKind === 'hunt') openHunt(huntCur, huntSel[huntCur] || 1); }
      if ((e.k === 'rank' || e.k === 'spUp' || (e.k === 'clear' && e.stage % D.WORLD === D.WORLD - 1)) && window.CG) CG.happytime();   // CrazyGames: a moment of joy (promotion, upgrade, a voyage done)
      if (e.k === 'retreat') toast(T('toast.retreat'), 'bad', 'anchor');
      else if (e.k === 'spUnlock') toast(T('sp.unlocked', { s: T('sp.' + e.sp) }), 'gold', spPic(e.sp, 1));
      else if (e.k === 'huntFail' && e.h !== 'isle') banner(T(e.quit ? 'hunt.quitDone' : 'hunt.fail'), 'bad');
      else if (e.k === 'rankClaim') showGot([[coin(), e.r.gold || 0, 'gold'], [gem(), e.r.gems || 0, 'gems'], [key(), e.r.keys || 0, 'keys'], [ticket(), e.r.hunt || 0, 'hunt'], [hTicket('pearl'), e.r.tk_pearl || 0, 'tk'], [hTicket('medal'), e.r.tk_medal || 0, 'tk'], [I('skip'), e.r.skip || 0, 'skip'], [aTicket(), e.r.at || 0, 'at']].filter((x) => x[1] > 0));
      else if (e.k === 'bpGot' && e.ids) { const r = e.r; if (r.frame) refreshWho();   // the battle pass: every gift taken flies in, cosmetics as themselves
        const sum = {}, one = []; for (const i of e.ids) { const w = D.BP_RW[i]; for (const k in w) { if (k === 'av' || k === 'frame' || k === 'skin') one.push([k, w[k]]); else sum[k] = (sum[k] || 0) + (k === 'gold' ? Math.round(D.goldPack(S.best) * w[k]) : w[k]); } }
        const cos = one.map(([k, v]) => [k === 'av' ? avatarPic('', v) : k === 'frame' ? framedAv('frprev gotfr', v) : skinPic(v), 1, k, k === 'av' ? T('bp.n.av') : k === 'frame' ? T('fr.' + v) : T('sk.p.' + v.split(':')[0])]);
        showGot(cos.concat([[pchestPic(), sum.pchest || 0, 'pchest'], [coin(), sum.gold || 0, 'gold'], [gem(), sum.gems || 0, 'gems'], [key(), sum.keys || 0, 'keys'], [ticket(), sum.hunt || 0, 'hunt'], [I('skip'), sum.skip || 0, 'skip'],
          [hTicket('pearl'), sum.tk_pearl || 0, 'tk'], [hTicket('medal'), sum.tk_medal || 0, 'tk'], [aTicket(), sum.at || 0, 'at']].filter((x) => x[1] > 0)), one.some((x) => x[0] === 'skin') ? T('bp.newSk') : ''); }
      else if (e.k === 'shopBuy' || e.k === 'login' || e.k === 'bpGot') { const r = e.r; if (r.av) toast(T('bp.newAv'), 'gold', 'star'); if (r.skin) toast(T('bp.newSk'), 'gold', 'star'); if (r.frame) { toast(T('login.frame') + ': ' + T('fr.' + r.frame), 'gold', 'star'); refreshWho(); } showGot([[coin(), r.gold || 0, 'gold'], [gem(), r.gems || 0, 'gems'], [key(), r.keys || 0, 'keys'], [pchestPic(), r.pchest || 0, 'pchest'], [candyIc(), r.candy || 0, 'candy'], [ticket(), r.hunt || 0, 'hunt'], [hTicket('pearl'), r.tk_pearl || 0, 'tk'], [hTicket('medal'), r.tk_medal || 0, 'tk'], [aTicket(), r.at || 0, 'at']].filter((x) => x[1] > 0)); renderShop(); }
      else if (e.k === 'patchGift') showGot([[gem(), e.r.gems || 0, 'gems'], [key(), e.r.keys || 0, 'keys']].filter((x) => x[1] > 0), T('patch.giftFor', { v: D.VERSION }));
      else if (e.k === 'inviteGot') showGot([[gem(), e.r.gems || 0, 'gems'], [key(), e.r.keys || 0, 'keys']].filter((x) => x[1] > 0), T(e.joined ? 'inv.joined' : 'inv.gotSub'));
      else if (e.k === 'arenaSeason') { const r = e.r; if (r.frame) toast(T('login.frame') + ': ' + T('fr.' + r.frame), 'gold', 'star'); showGot([[gem(), r.gems || 0, 'gems'], [key(), r.keys || 0, 'keys']].filter((x) => x[1] > 0), T('ar.seasonGot', { n: e.place })); refreshWho(); }
      else if (e.k === 'arenaFight') { banner(T('ar.' + e.res), e.res === 'win' ? 'gold' : 'bad'); setTimeout(() => arenaResult(e), 900); }
      else if (e.k === 'round' && e.boss) banner(T('hud.boss'));
      else if (e.k === 'rank') { banner(D.rankName(e.rank), 'gold'); toast(T('toast.rank', { r: D.rankName(e.rank) }), 'gold', rankImg(e.rank)); }
      else if (e.k === 'autostop' && e.why === 'item' && stopToast) { /* several kept at once: one toast is enough */ }
      else if (e.k === 'autostop' && e.why === 'item') { stopToast = true; toast(T('auto.kept'), 'gold', 'auto'); }   // AUTO waits for a kept item: say so (it looked like XP / progress stopped)
      else if (e.k === 'autostop') { stopToast = true; }
      else if (e.k === 'open') lootIn(e);
      else if (e.k === 'opened' && e.res !== 'keep') {
        lootOut(e.item, e.res, e.gold);   // e.id is the event's own sequence number
        if (e.res === 'equip') { const b = el.slots[e.slot]; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } } }   // loot results show on the chest, not as toasts
  }
  let gpOn = null, gpWant = null, gpSince = 0, gpArmed = false, bannerUntil = 0;
  UI.armGameplay = () => { gpArmed = true; };   // index.html: loading is over (gameplay events may start)
  UI.tick = (state) => {
    S = state; if (!el.cp) return; handleEvents();
    if (S.evtCarry && !modalEl && !document.querySelector('.gotov')) { const c = S.evtCarry; cmd({ k: 'evtCarryDone' }); setTimeout(() => evSummary(c), 600); }   // the last event's gifts that were waiting: shown once
    if (el.spdBtn) { const on = S.spdT > 0, sec = Math.ceil(S.spdT || 0), m = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), left = Math.max(0, adsLeft('speed')), out = !on && left <= 0;   // ×2 speed: shown after battle 1-10; "3/4" ads left today; used up: grey until midnight (never hidden)
      upd('spd', (S.best >= D.EXTRA_UNLOCK) + '|' + on + '|' + m + '|' + left + '|' + CG.adsOk(), () => { el.spdBtn.style.display = S.best >= D.EXTRA_UNLOCK && (on || CG.adsOk() || out) ? '' : 'none'; el.spdBtn.classList.toggle('on', on); el.spdBtn.classList.toggle('out', out);
        el.spdS.replaceChildren(on ? document.createTextNode(m) : ''); el.spdS.style.display = on ? '' : 'none'; el.spdAd.style.display = on || out ? 'none' : ''; el.spdN.textContent = on ? '' : left + '/' + D.AD_LIM.speed; el.spdN.style.display = on ? 'none' : ''; }); }
    // CrazyGames: gameplay runs only while the player is in a battle with nothing over it; any popup, page, reward window, a sinking ship
    // or a battle won (victory, the fade to the next one) is a stop. Sent only when it changes.
    // Nothing is sent before the game is up and its first popups are closed (the first call is a start); the item window after a chest is not a stop (too often).
    const play = ['fight', 'gap', 'hunt', 'arena'].includes(S.phase) && (!modalEl || modalKind === 'compare') && !paneOpen() && !document.querySelector('.gotov') && !(bannerUntil > performance.now());
    // sent only once the state has held for 1.2 s (the SDK throttles calls under ~1 s apart and logs an error for each)
    if (play !== gpWant) { gpWant = play; gpSince = performance.now(); }
    if (gpArmed && gpWant !== gpOn && (gpOn !== null || gpWant) && performance.now() - gpSince > 1200 && window.CG) { gpOn = gpWant; if (gpOn) CG.gameplayStart(); else CG.gameplayStop(); }
    const HU = S.phase === 'hunt' || S.phase === 'huntEnd' ? S.hunt.on : null;
    const st = S.st, need = TU.xpNeed(S.lvl), cost = D.chestCostS(S), NR = D.rounds(S.stage), boss = !!HU || S.round === NR, cap = SIM.capOf(S), capped = S.lvl >= cap && S.xp >= need;
    // power up: a green band, down (a weaker piece put on): a red one
    upd('cp', fmt(st.cp), (v) => (el.cp.textContent = v)); if (lastCp !== null && st.cp !== lastCp) showCp(st.cp - lastCp); lastCp = st.cp;
    upd('gold', fmt(S.gold), (v) => (el.gold.textContent = v)); upd('gems', fmt(S.gems), (v) => (el.gems.textContent = v));
    upd('rank', S.rank, (v) => { const src = REAL.has('rank_' + v) ? keepLoad(A('rank_' + v)) : ICONS.rank(v); el.rkHud.src = src; el.rkImg.src = src; });
    // an arena duel locks the whole bottom panel; a hunt locks the tabs (its own card with Quit stays usable)
    upd('duelLock', !!S.arenaOn + '|' + !!S.hunt.on + '|' + D.lang, () => { const pn = $('#panel'); if (!pn) return; pn.classList.toggle('duel', !!S.arenaOn); pn.dataset.msg = T('ar.duelLock');
      pn.classList.toggle('hlock', !S.arenaOn && !!S.hunt.on); const tb = pn.querySelector('.tabbar'); if (tb) tb.dataset.msg = T('hunt.lock'); });
    const AO = S.arenaOn && (S.phase === 'arena' || S.phase === 'arenaEnd' || (S.phase === 'fade' && S.fadeKind === 'arena' && S.fadeDone)) ? S.arenaOn : null;   // the duel on the field: its own title
    upd('stT', AO ? T('ar.title') + ' · ' + T('ar.round', { n: Math.max(1, AO.k), m: ARENA.ROUNDS }) : HU ? T(D.huntDef(HU.h).name) + (D.huntDef(HU.h).kind === 'tiers' || D.huntDef(HU.h).noStage ? '' : ' · ' + T('hunt.stage', { s: D.huntName(HU.n) })) : (D.isEv(S.stage) ? '\u{1F383}' : '') + D.locName(S.stage) + ' ' + D.stageName(S.stage), (v) => { if (v.startsWith('\u{1F383}')) el.stT.replaceChildren(evIcon('stev'), v.slice(2)); else el.stT.textContent = v; });   // in the event: the event's icon before the battle name (its 2-7 is not the campaign's 2-7)
    const HK = HU ? D.huntDef(HU.h).kind : '', huWave = (X) => (D.huntDef(X.h).noStage ? T('hunt.wave', { n: (X.wave || 0) + 1, m: D.huntDef(X.h).waves.length + 1 }) : (X.wave || 0) >= D.huntDef(X.h).waves.length ? T('hunt.bossWave') : T('hunt.wave', { n: (X.wave || 0) + 1, m: D.huntDef(X.h).waves.length }));
    upd('stR', AO ? 'VS ' + AO.opp.name : HU ? (HK === 'horde' ? huWave(HU) : D.fmtTime(Math.max(0, HU.left)) + (HK === 'tiers' ? ' · ' + T('hunt.bars', { n: D.tiersOf(HU.dmg || 0) }) : '')) : D.diffName(D.diff(S.stage)) + ' · ' + (boss ? T('hud.boss') : T('hud.round') + ' ' + S.round + '/' + NR), (v) => (el.stR.textContent = v));
    upd('stRhot', !!HU && HK !== 'horde' && HU.left < 10, (v) => el.stR.classList.toggle('hot', v)); upd('pipsOff', !!HU || !!AO, (v) => (el.pips.style.display = v ? 'none' : ''));
    for (const f of [huntTick, mapTick, arenaTick]) { try { f(); } catch (e) { if (!f._err) { f._err = 1; console.error(e); } } }   // one broken part never freezes the rest of the screen (timers, buttons)
    upd('rematch', S.wall >= 0 && !HU && !AO ? D.stageName(S.wall) + '|' + D.lang : '', (v) => { el.rematch.style.display = v ? '' : 'none'; if (v) el.rmT.textContent = T('hud.rematch', { s: D.stageName(S.wall) }); });
    { const on = !!S.hunt.on && !(S.phase === 'fade' && S.fadeKind === 'hunt' && !S.fadeDone), H = S.hunt.on;   // switches under the black screen
      upd('huntBox', on, (v) => { el.huntBox.classList.toggle('on', v); $('#pi').classList.toggle('hunting', v); });
      if (on) { const kind = D.huntDef(H.h).kind, bars = kind === 'tiers' ? D.tiersOf(H.dmg || 0) : 0;
        upd('hbN', H.h + H.n + '|' + bars + '|' + D.lang, () => { const r = D.huntRewardOf(H.h, kind === 'tiers' ? bars : H.n, H.n > huntSt(H.h).best);   // the Graveyard: the reward grows with every bar broken
          el.hbT.textContent = T(D.huntDef(H.h).name); el.hbS.textContent = kind === 'tiers' ? T('hunt.bars', { n: bars }) : D.huntDef(H.h).noStage ? T('isle.mon') : T('hunt.stage', { s: D.huntName(H.n) }); el.hbRw.innerHTML = ''; el.hbRw.append(...rwChips(r)); });
        if (kind === 'horde') { upd('hbTime', 'w' + H.wave, () => { el.hbTime.textContent = huWave(H); el.hbTime.classList.remove('hot'); }); el.hbBar.style.width = Math.min(100, 100 * (H.wave || 0) / (D.huntDef(H.h).waves.length + 1)) + '%'; }   // no clock: the bar shows the waves
        else { upd('hbTime', Math.ceil(Math.max(0, H.left)), (v) => { el.hbTime.textContent = D.fmtTime(v); el.hbTime.classList.toggle('hot', v <= 10); });
          el.hbBar.style.width = Math.max(0, 100 * H.left / D.HUNT.time) + '%'; }
        upd('hbQuit', S.phase === 'hunt', (v) => (el.huntBox.querySelector('.hbquit').disabled = !v)); } }
    upd('pips', S.round + '|' + S.phase + '|' + NR, () => el.pipEls.forEach((p, i) => { p.style.display = i < NR ? '' : 'none'; p.className = (i === NR - 1 ? 'boss ' : '') + (i < S.round - 1 ? 'done' : i === S.round - 1 ? 'cur' : ''); }));
    { const b = boss ? S.enemies.find((e) => e.dead < 0 && D.ENEMY[e.type].boss) : null; upd('bossOn', !!b, (v) => (el.boss.style.display = v ? 'block' : 'none')); if (b) { if (b.inf) { const k = D.tiersOf((HU && HU.dmg) || 0), lo = D.tierNeed(k), hi = D.tierNeed(k + 1); el.bossIn.style.width = Math.max(0, 100 * (1 - ((HU.dmg || 0) - lo) / (hi - lo))) + '%'; }   // the ghost: the current HP bar, a fresh full one after each break
      else el.bossIn.style.width = Math.max(0, 100 * b.hp / b.hpMax) + '%'; } }
    upd('lv', lvText(), (v) => { el.lv.textContent = v; el.lv.classList.toggle('pres', !!S.reborn); });   // reborn: "Prestige lv. N" under the Legend
    upd('xp', S.xp + '/' + need + '|' + capped + '|' + !!(SIM.rankReq(S) || {}).ok, () => { el.xpi.style.width = Math.min(100, 100 * S.xp / need) + '%'; el.xpBar.classList.toggle('max', capped); el.xpt.textContent = capped ? ((SIM.rankReq(S) || {}).ok ? T('rank.go') : T('hud.max') + ' · ' + T('rank.capHit')) : fmt(S.xp) + ' / ' + fmt(need) + ' XP'; });
    { const rq = SIM.rankReq(S) || {}; upd('rkdot2', !!(rq.claim && rq.claim.length) || !!rq.ok || rebornOk(), (v) => (el.rkDot.style.display = v ? '' : 'none')); }
    upd('rkdot', !!(SIM.rankReq(S) || {}).ok || rebornOk(), (v) => { el.rkBtn.classList.toggle('ready', v); el.xpBar.classList.toggle('ready', v); });   // full bar + all tasks done: the rank button pulses with a pointing hand
    upd('keys', pkIdle() ? 'p' + S.pch : fmt(S.keys), (v) => (el.keys.textContent = '×' + (pkIdle() ? S.pch : v)));
    upd('pkIdle', pkIdle(), (v) => { el.keyIc.replaceChildren(v ? pchestPic() : key()); el.chest.classList.toggle('pkbar', v);   // the key counter becomes the Pumpkin Chest counter
      if (!S.opening && !el.chest.classList.contains('open')) { el.chestImg.replaceWith(el.chestImg = chestPic(false, 'cimg', v)); el.chest.classList.toggle('pkc', v); } });
    upd('auto', S.auto + '|' + D.lang + '|' + (S.chestLv >= D.AUTO_CHEST), () => { const lk = S.chestLv < D.AUTO_CHEST; el.btnAuto.classList.toggle('on', S.auto); el.btnAuto.classList.toggle('dark', !S.auto); el.btnAuto.classList.toggle('locked', lk);
      el.autoT.textContent = lk ? T('hud.lvl') + ' ' + D.AUTO_CHEST : S.auto ? T('chest.stop') : T('chest.auto'); });
    upd('idle', S.keys > 0 && !S.auto && !S.pending && !S.opening, (v) => el.chest.classList.toggle('idle', v));
    // task
    const q = SIM.questState(S);
    upd('quest', S.quest + '|' + q.cur + '|' + q.done + '|' + D.lang, () => { el.qT.textContent = D.questText(q.q); el.qI.style.width = (100 * q.cur / q.need) + '%'; el.qE.textContent = fmt(q.cur) + ' / ' + fmt(q.need);
      el.qR.innerHTML = ''; el.qR.append(rewardIcon(q.q[2]), rewardAmt(q.q[2])); el.q.classList.toggle('done', q.done); });
    // chest level card
    const u = S.chestUp;
    upd('clv', S.chestLv + '|' + (u ? Math.ceil(u.left) : 'idle') + '|' + (S.gold >= cost) + '|' + D.lang + '|' + (S.chestStar || 0), () => { el.clvT.textContent = '★'.repeat(S.chestStar || 0) + (S.chestStar ? ' ' : '') + T('chest.lvl', { n: u ? u.to - 1 : S.chestLv }); el.clv.classList.toggle('busy', !!u); el.clv.classList.toggle('pres', chestPresOk());
      el.clvS.innerHTML = ''; if (u && u.left <= 0) el.clvS.append(T('up.ready')); else if (u) el.clvS.append(I('clock'), D.fmtTime(u.left)); else el.clvS.append(T(chestPresOk() ? 'pres.chestBtn' : 'chest.upg'));
      el.clvDot.style.display = (!u && S.gold >= cost) || (u && u.left <= 0) ? '' : 'none'; });   // ready: "Ready!" + the red dot until collected
    // side buttons
    upd('vdot', S.vault >= 60, (v) => { el.vDot.style.display = v ? '' : 'none'; el.vDot.parentNode.classList.toggle('ready', v); });
    upd('spReady', spReady('fig') + '|' + spReady('cap'), () => { cache.inv = -1; });   // pearls / tokens arrived or ran out: the slots' "!" follows
    if (cache.inv !== S.v.inv) { cache.inv = S.v.inv; renderSlots(); }
    if (S.pending && !modalEl && !paneOpen() && S.pending.id !== parkedId) openCompare(S.pending);   // waits while another window or page is open   // a chest item waiting (reload, AUTO stop)
    if (modalTick) { const now = performance.now(); if (now - lastModalTick > 250) { lastModalTick = now; modalTick(); } }
    // tutorial hints, each shown once: open the first chest -> upgrade the chest (as soon as the gold is there) -> try AUTO (once it unlocks) -> rank up
    const HS = S.hints || {}, tutDone = (id) => HS[id] || (id === 'up' ? S.tut >= 4 : S.tut >= 3);   // older saves: what the old step-by-step tutorial already showed
    if ((S.tut === 0 || S.opened < 3) && S.keys > 0 && !S.pending && !S.opening && !modalEl) hint('open', el.cmid, T('tut.open'));   // the first three chests: "tap the chest" stays
    else if (!tutDone('up') && S.tut >= 1 && S.gold >= cost && !S.chestUp && !S.opening && !modalEl) hint('up', el.clv, T('tut.up'), 'hr');
    else if (!tutDone('auto') && S.chestLv >= D.AUTO_CHEST && !S.chestUp && !S.auto && !S.opening && !modalEl) hint('auto', el.btnAuto, T('tut.auto'), 'hr ha');
    else if (!HS.map && mapOpenOk() && !mapOpen && !modalEl && !S.opening) hint('map', el.tabMap, T('tut.map'), 'hr hm');   // once: the treasure map has just opened
    else if ((SIM.rankReq(S) || {}).ok && !(S.hints && S.hints.rank) && !modalEl) hint('rank', el.rkBtn, T('tut.rank'), 'hl');   // once: the first time a promotion is ready
    else hint(null);
  };

  window.UI._debug = { get S() { return S; }, get mid() { return { winN, midNext: Math.round(midNext), sinceAd: Math.round(performance.now() - (window.CG ? CG.lastAd : 0)) }; }, toggleArena, arenaFight, banner, toggleMap, get modal() { return modalKind; }, openCheat, openHunt, toggleHunts, toggleShop, openProfile, openAvatars, openCompare, openUpgrade, openSettings, openRank, openAuto, openStats, doOpen, toast, claimQuest, showGot, candyIc, openAch };
})();
