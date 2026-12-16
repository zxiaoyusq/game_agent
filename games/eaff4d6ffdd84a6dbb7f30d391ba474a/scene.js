// live/scene.js — Chest Captain: the battle view (top half of the screen). A pure function of time t and the sim state.
// The ship is a cut-out rig (hull, sails, flag, three cannons, captain) bobbing on the sea; monsters swim in from the right.
// Everything that happens comes from sim events (S.ev) and entity timers: shots, hits, kills, flying loot, shakes.
(function () {
  'use strict';
  const TU = DATA.TUNE, S = (window.SCENE = {}), L = LIB, M = L.M, W = SIM.VIEW.W, H = SIM.VIEW.H, D = DATA, SH = SIM.SHIP;
  const HOR = 330;                                           // horizon (top of the sea) in view px
  const GLYPHS = '0123456789.,%!+-×/:ABCDEFGHIJKLMNOPQRSTUVWXYZai';
  const SPR = { hull: 148, sail: 300, flag: 42, cannon: 34, captain: 100 };           // display heights (px) of the ship parts
  const HULL_WL = 118, DECK = 36, MAST_X = 120, CAP = [74, 4];                         // waterline / deck / mast / captain's feet, in hull-sprite px
  const SUN = [860, 120];
  const TC = (i) => { const h = D.TIERS[i].col; return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; };

  // reflections of the ship and monsters: drawn upside down into a half-size target (reflRT), then laid over the sea with a ripple wobble,
  // broken horizontal streaks and a fade with depth. The main sea gets it from the REFL pass, the water strips in front of actors sample it too.
  const REFL_FN = `
uniform sampler2D u_ref; uniform float u_refAmt; uniform vec3 u_refTint;
vec4 reflAt(vec2 p){
  float w = sin(p.y * 0.22 - u_t * 2.6) * 2.5 + sin(p.y * 0.61 + u_t * 1.7 + p.x * 0.01) * 1.2;
  vec4 r = texture(u_ref, scr(vec2(p.x + w, p.y)));
  float streak = 0.72 + 0.28 * sin(p.y * 0.9 + fbm(vec2(p.x * 0.02, p.y * 0.1 - u_t * 0.5)) * 6.0);
  return vec4(r.rgb * u_refTint, r.a) * u_refAmt * streak * exp(-max(0.0, p.y - 600.0) / 150.0); }
`;
  const REFL = REFL_FN + `void main(){ o = reflAt(v_px); }`;
  // a foam-crested strip of sea drawn over the bottoms of hulls and monsters so they sit IN the water
  const WAVE = REFL_FN + `
uniform float u_x0, u_x1, u_y0, u_amp, u_ph, u_depth, u_useArt, u_scroll, u_artPar, u_wy; uniform vec3 u_col; uniform sampler2D u_art;
void main(){
  float x = v_px.x, y = v_px.y;
  float e = u_y0 + sin(x * 0.021 + u_t * 1.8 + u_ph) * u_amp + sin(x * 0.049 - u_t * 2.4 + u_ph * 1.7) * u_amp * 0.45;
  float d = y - e;
  float side = smoothstep(u_x0, u_x0 + 50.0, x) * (1.0 - smoothstep(u_x1 - 50.0, u_x1, x));
  float a = smoothstep(-0.5, 1.6, d) * side * (1.0 - smoothstep(u_depth, u_depth + 24.0, d));
  float foam = smoothstep(7.0, 0.5, d) * smoothstep(-1.2, 0.8, d);
  float n = fbm(vec2(x * 0.03 - u_t * 0.5, y * 0.08));
  vec3 col = u_col * (0.92 + 0.14 * n);
  if (u_useArt > 0.5) {                                // the same painted sea as the water pass (same sliding + ripple), so the cover blends in
    float dd = clamp((y - u_wy) / (u_res.y - u_wy), 0.0, 1.0);
    vec2 uv = vec2((x + seaOff(u_scroll)) / u_res.x, y / u_res.y);
    uv.x += (sin(y * 0.11 - u_t * 1.7) * 0.6 + sin(y * 0.037 + u_t * 1.1) * 0.4) * 0.0016 * dd;
    uv.y += (sin(x * 0.017 / mix(0.4, 1.0, dd) + u_t * 1.3) * 0.5 + sin(x * 0.041 - u_t * 0.8) * 0.5) * 0.0024 * dd;
    col = textureGrad(u_art, vec2(mirr(uv.x), clamp(uv.y, 0.0, 1.0)), dFdx(uv), dFdy(uv)).rgb;
    col = seaDetail(col, vec2(x, y), u_wy, u_scroll);
    foam *= 0.8;
  }
  vec4 rf = reflAt(vec2(x, y)); col = col * (1.0 - rf.a) + rf.rgb;
  col = mix(col, vec3(0.94, 1.0, 0.98), foam * (0.55 + 0.45 * n));
  o = vec4(col * a, a);
}`;
  // light rain for stormy locations: three depth layers of slanted streaks (far = fine, slow, faint)
  const RAIN = `
uniform float u_amt, u_wind;
float layer(vec2 p, float cw, float per, float speed, float len, float seed, float dens){
  p.x += p.y * u_wind; float col = floor(p.x / cw), fx = fract(p.x / cw);
  float r1 = hash(vec2(col, seed)), r2 = hash(vec2(col, seed + 7.3)), r3 = hash(vec2(col, seed + 1.9));
  float y = (p.y - u_t * speed * (0.85 + 0.3 * r1)) / per + r2 * 9.0, s = fract(y), k = floor(y);
  float on = step(hash(vec2(col, k + seed)), dens), w = 0.5 / cw;
  return on * smoothstep(w, 0.0, abs(fx - (0.25 + 0.5 * r3))) * smoothstep(0.0, len, s) * step(s, len); }
void main(){ vec2 p = v_px;
  float a = layer(p, 23.0, 240.0, 1300.0, 0.3, 1.0, 0.45) * 0.5 + layer(p, 14.0, 170.0, 1000.0, 0.26, 2.0, 0.5) * 0.32 + layer(p, 9.0, 120.0, 760.0, 0.22, 3.0, 0.55) * 0.2;
  a *= u_amt; o = vec4(vec3(0.82, 0.88, 0.96) * a, a); }`;
  const WCOL = [0.17, 0.71, 0.75];

  let reflRT = null, reflU = {};
  S.programs = () => { L.init(W, H, { wave: WAVE, rain: RAIN, refl: REFL }, { res: G.K || 1 }); L.glyphs(GLYPHS, { size: 76 }); L.SUN = SUN.slice(); reflRT = G.target(W / 2, H / 2, false, { view: [W, H] }); };

  // ---------------------------------------------------------------- helpers
  let waveCol = WCOL;
  let waveArt = null, waveU = {};                                                    // set per frame: the painted sea to sample (or null for the cartoon water)
  const wave = (x0, x1, y0, amp, ph, depth = 46) => G.draw(L.P.wave, Object.assign({ u_x0: x0, u_x1: x1, u_y0: y0, u_amp: amp, u_ph: ph, u_col: waveCol, u_depth: depth,
    u_art: waveArt ? G.tex(waveArt) : G.tex('bg_sky'), u_useArt: waveArt ? 1 : 0 }, waveU, reflU), G.xf(x0 - 10, y0 - 22, x1 - x0 + 20, depth + 64));
  const has = (n) => !!(window.ASSETS && ASSETS[n]) && G.has(n);                     // listed AND actually loaded (a file that failed to load falls back, never crashes the frame)
  // only the current location's backdrop lives on the GPU: load it when we arrive, free the previous one (each is ~12 MB of video memory)
  let bgCur = '', bgLoading = '';
  function wantBg(n) {
    if (n === bgCur || n === bgLoading || !(window.ASSETS && ASSETS[n]) || typeof G === 'undefined' || !G.load) return;
    if (G.has(n)) { if (bgCur && bgCur !== n) G.drop(bgCur); bgCur = n; return; }
    bgLoading = n; G.load(n, 'assets/' + n + (window.__AX || '.png') + '?v=' + (window.__V || 0), {}).then(() => { if (bgCur && bgCur !== n) G.drop(bgCur); bgCur = n; bgLoading = ''; }).catch(() => { bgLoading = ''; });
  }
  // a monster's own sprite (art/gen/mon_<id>.png) once it exists; until then its archetype's sprite tinted with the location colour
  const MON_FLIP = { boss_pumpkincap: 1, boss_frostadmiral: 1, boss_yetibosun: 1 };   // monster pictures that face right (all the others face left, the way they swim)
  const monSprite = (def) => { const own = def.boss ? 'boss_' + def.id : 'mon_' + def.id; if (has(own)) return [own, null]; if (def.alt && has(def.alt)) return [def.alt, [0.7, 1.15, 0.8]];   // an event monster still without art: a world-1 picture, tinted
    return [def.boss ? 'boss_kraken' : 'mon_' + def.base, def.tint]; };
  // number text from the glyph atlas with a tint / grade (L.text has neither)
  const num = (str, x, y, h, al, alpha, u) => {
    const k = h / L.GLYPH_H, gw = G.tex('glyphs').w; let w = 0; for (const c of str) w += (L.GLYPH[c] || [0, 0])[1] * k * 0.86;
    let cx = x - w * al;
    for (const c of str) { const g = L.GLYPH[c]; if (!g) { cx += h * 0.3; continue; }
      L.sprite('glyphs', cx, y - h / 2, { w: g[1] * k, h, src: [g[0], 0, g[0] + g[1] / gw, 1], u: Object.assign({ alpha }, u) }); cx += g[1] * k * 0.86; }
  };
  const lerp = (a, b, q) => a + (b - a) * q;
  const WHITE_NUM = { grade: [0, 1.32, 0, 1] }, RED_NUM = { tint: [1, 0.34, 0.26, 1] }, CYAN_NUM = { grade: [0.3, 1.2, 0, 1], tint: [0.5, 0.95, 1, 1] };

  function shakeOf(ST) {
    let a = 0; const GT = ST.t;
    for (const e of ST.ev) { const age = GT - e.t; if (age < 0 || age > 0.42) continue;
      const k = e.k === 'hurt' ? 5 : e.k === 'sunk' ? 14 : e.k === 'kill' && e.boss ? 16 : e.k === 'fire' ? 1.1 : 0; a += k * (1 - age / 0.42) * (1 - age / 0.42); }
    a = Math.min(a, 18); return [Math.sin(GT * 91) * a, Math.cos(GT * 73) * a * 0.7];
  }

  // ---------------------------------------------------------------- ship
  // the ship is built from the equipped gear: hull, sails, cannons and flag use the item art (it_<slot>_<a|b>_<tier>); an empty slot shows the Driftwood part (tier 0); the old default part only while that loads.
  // Every hull is measured once (where its deck rail is), so the deck, cannons, captain, mast and flag sit on it and about a third of the hull body is under water.
  const texWant = {}, hullDeck = { ship_hull: DECK / SPR.hull };
  const hullStern = {}, hullFloor = {}, sternFloor = {};
  function measureDeck(n) {
    // per column: the top of the rail, and (where the rail has a see-through gap) the deck floor below it
    const im = new Image(); im.onload = () => { try {
      const W = 160, H = Math.max(8, Math.round(160 * im.height / im.width)), c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(im, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data, A = (x, y) => px[(y * W + x) * 4 + 3] > 140;
      const med = (v, d) => { v.sort((p, q) => p - q); return v.length ? v[Math.floor(v.length * 0.5)] : d; };
      const scan = (x0, x1) => { const tops = [], floors = [];
        for (let x = Math.round(W * x0); x < Math.round(W * x1); x++) { let y = 0; while (y < H && !A(x, y)) y++; if (y >= H) continue; tops.push(y / H);
          let y2 = y; while (y2 < H && A(x, y2)) y2++; let y3 = y2; while (y3 < H && !A(x, y3)) y3++;
          if (y3 > y2 && y3 < H && (y3 - y) < H * 0.35) floors.push(y3 / H); }
        return [med(tops, 0.3), floors.length > 3 ? med(floors, null) : null]; };
      const [dt, df] = scan(0.35, 0.8), [st, sf] = scan(0.04, 0.2);
      hullDeck[n] = dt; hullFloor[n] = df === null ? dt + 0.06 : df; hullStern[n] = st; sternFloor[n] = sf === null ? st + 0.06 : sf;
    } catch (e) { hullDeck[n] = 0.3; hullStern[n] = 0.1; } };
    im.src = 'assets/' + n + (window.__AX || '.png') + '?v=' + (window.__V || 0);
  }
  // kit part sizes on every hull (ship-local px at HULL_W): fixed, so swapping sails / cannons / flag of another rarity keeps them in place and in scale.
  // canAspect: the reference cannon proportions (Driftwood) that set where the barrels sit; each cannon is anchored by its wheels.
  const PART = { sail: 362, cannon: 53.75, canAspect: 200 / 151, flag: 145 };
  // per-hull fine tuning (ship-local px, + = lower): where the mast foot and the cannons sit on that hull's deck. Iron (2) is the reference: no entry.
  const HULL_FIX = { 0: { mast: 20, cannon: 18, cannonX: 22, bowY: -5 }, 1: { mast: 24, cannon: 16, cannonX: 30, bowY: -6 }, 2: { cannon: -1 }, 3: { cannon: -3, bowY: -6 }, 4: { cannon: -5, bowY: -6, bowX: -22 }, 5: { cannon: -12, midY: 5 }, 6: { cannon: -3, bowX: -17, bowY: -2 }, 7: { bowX: -5, bowY: -5 }, 8: { cannon: -10, midY: 5 }, 9: { bowY: -7, bowX: -9 }, 10: { mast: 30, cannon: 18, bowX: -17 }, 11: { cannon: -4, bowY: -4 }, skin_frost: { mast: 24, cannon: 20 } };  // cannonX: + = toward the bow (right); bowY / bowX: the bow (right) cannon only; midY / midX: the cannon by the mast (left) only
  const KIT = { 0: 'cannon', 1: 'sail', 2: 'hull', 7: 'flag' };                     // gear slot -> ship-kit part (SHIP_PROMPTS.md: ship_<part>_<tier>)
  function gearTex(ST, slot) {
    const it = ST.equip && ST.equip[slot], tier = it ? it.tier : 0;                    // an empty slot shows the base ship: the Driftwood kit (ship_<part>_0)
    const pv = window.SKPREV, sk = pv && pv.pt === KIT[slot] ? pv.v : ST.prof && ST.prof.sk && ST.prof.sk[KIT[slot]], ns = !sk ? '' : /^t\d+$/.test(sk) ? 'ship_' + KIT[slot] + '_' + sk.slice(1) : 'ship_' + KIT[slot] + '_skin_' + sk;   // 't<N>': the look of rarity N   // a chosen part skin wins over the gear's rarity (when its art exists)
    const n = ns && window.ASSETS && ASSETS[ns] ? ns : 'ship_' + KIT[slot] + '_' + tier; if (!(window.ASSETS && ASSETS[n])) return null;   // no kit art for this rarity yet: the default part
    if (G.has(n) && (slot !== 2 || hullDeck[n] !== undefined)) return n;
    if (!texWant[n]) { texWant[n] = 1; G.load(n, 'assets/' + n + (window.__AX || '.png') + '?v=' + (window.__V || 0), {}).catch(() => {}); if (slot === 2) measureDeck(n); }
    return null;
  }
  // ---------------------------------------------------------------- captain: a cut-out rig from art/cp/captain_parts (joints in live/capmeta.js)
  // poses blend by state: idle (breathing), fire (raises the cutlass toward the enemies), sailing (spyglass to the eye), victory (cheer + hop), hurt (flinch)
  const CAP_H = 108;                                                                  // captain height on deck (px)
  const capReady = () => window.CAPMETA && ['cap_head', 'cap_torso', 'cap_arm_up', 'cap_arm_lo', 'cap_leg_up', 'cap_leg_lo', 'cap_cutlass', 'cap_spyglass'].every((n) => G.has(n) || (texWant[n] || (texWant[n] = 1, G.load(n, 'assets/' + n + (window.__AX || '.png') + '?v=' + (window.__V || 0), {}).catch(() => {})), false));
  function drawCaptain(ST, t, root, tint) {
    const C = CAPMETA, GT = ST.t, mp = (m, p) => M.ap(m, p);
    const lo = C.cap_leg_lo, up = C.cap_leg_up, to = C.cap_torso, hd = C.cap_head, au = C.cap_arm_up, al = C.cap_arm_lo, cu = C.cap_cutlass, sp = C.cap_spyglass;
    const HIPF = 0.3, KNEE = 0.82;                                                  // the thigh starts under the coat (30% above its hem); the shin tucks into the thigh
    const KL = 0.5, KA = 0.66;                                                     // chibi proportions like the reference: short legs, short arms
    const legRaw = ((lo.bot[1] - lo.top[1]) + (up.bot[1] - up.top[1]) * KNEE) * KL, coat = (to.bot[1] - to.neck[1]) * (1 - HIPF);
    const tall = legRaw + coat + hd.neck[1], K = CAP_H / tall;   // one scale for every part
    const fire = Math.exp(-(GT - ST.ship.fire) * 5), hurt = Math.max(0, 1 - (GT - ST.ship.hurt) / 0.35);
    const sail = ST.phase === 'gap' ? Math.min(1, (GT - ST.ph0) / 0.3) * Math.min(1, (TU.sailT - (GT - ST.ph0)) / 0.3) : 0;
    const win = ST.phase === 'victory' ? Math.min(1, (GT - ST.ph0) / 0.25) : 0;
    const br = Math.sin(t * 2.1), hop = win * Math.abs(Math.sin((GT - ST.ph0) * 7)) * 7;
    // joint angles (0 = the part as drawn; negative = rotates forward / up toward the enemies)
    let aS = 0.12 + 0.04 * br, aE = 0.05, aC = 0.25, aT = 0.02 * br, aH = 0.03 * Math.sin(t * 1.3);
    aS += (-1.25 - aS) * fire; aE += (-0.35 - aE) * fire; aC += (0.75 - aC) * fire;                      // command: the cutlass points at the enemies
    aS += (-1.55 - aS) * sail; aE += (-1.35 - aE) * sail; aH += (-0.08 - aH) * sail;                       // spyglass to the eye
    aS += (-2.05 - aS) * win; aE += (-0.25 - aE) * win; aC += (0.45 - aC) * win; aH += (-0.12 - aH) * win;  // cheer: the cutlass high
    aT += 0.16 * hurt; aH += 0.2 * hurt;
    const P = (n, m, piv, o, k = 1) => L.sprite(n, 0, 0, Object.assign({ m, h: C[n].h * K * k, pivot: [piv[0] * K * k, piv[1] * K * k], u: tint }, o || {}));
    const legLen = legRaw * K, hipUp = (to.bot[1] - to.neck[1]) * HIPF * K;
    const hip = M.mul(root, M.t(0, -legLen - hop));
    const leg = (dx, shade) => { const u = Object.assign({}, tint, shade ? { tint: [0.55, 0.55, 0.65, 0.6] } : {});
      const mUp = M.mul(hip, M.t(dx, 0)); P('cap_leg_up', mUp, up.top, { u }, KL);
      P('cap_leg_lo', M.mul(mUp, M.t((up.bot[0] - up.top[0]) * K * KL, (up.bot[1] - up.top[1]) * KNEE * K * KL)), lo.top, { u }, KL); };
    leg(-5, true);                                                                    // the far leg, a little behind and darker
    leg(4, false);
    const mT = M.of(hip, M.r(aT), M.t(0, hipUp), M.s(1, 1 + 0.012 * br));            // torso pivots at the hips (the coat hem hangs below them), breathes
    const toPt = (p) => [(p[0] - to.bot[0]) * K, (p[1] - to.bot[1]) * K];
    const neck = M.of(mT, M.t(...toPt(to.neck)), M.r(aH)), sh = M.of(mT, M.t(...toPt(to.shoulder)), M.r(aS));
    const elbow = M.of(sh, M.t((au.bot[0] - au.top[0]) * K * KA, (au.bot[1] - au.top[1]) * K * KA), M.r(aE));
    const hand = M.mul(elbow, M.t((al.hand[0] - al.elbow[0]) * K * KA, (al.hand[1] - al.elbow[1]) * K * KA));
    P('cap_torso', mT, to.bot);
    P('cap_head', neck, hd.neck);
    if (sail > 0.5) P('cap_spyglass', M.mul(hand, M.r(-aS - aE - aT + 0.05)), [sp.w * 0.55, sp.h * 0.5], null, KA);   // held level at the eye
    else P('cap_cutlass', M.mul(hand, M.r(aC)), cu.grip, null, 0.8);
    P('cap_arm_up', sh, au.top, null, KA);
    P('cap_arm_lo', elbow, al.elbow, null, KA);
  }
  // captain from the reference art (assets/captain_ref.png) as one sprite: breathes, leans toward the enemies on a volley, flinches when hit,
  // hops on a win, sways a little under sail. Feet at root. (The cut-out rig above stays as the fallback until the picture is loaded.)
  const CAPR_H = 76;                                                                  // captain height on deck (ship-local px, before SHIP_K)
  const capRefReady = () => G.has('captain_ref') || (texWant.captain_ref || (texWant.captain_ref = 1, G.load('captain_ref', 'assets/captain_ref' + (window.__AX || '.png') + '?v=' + (window.__V || 0), {}).catch(() => {})), false);
  function drawCaptainRef(ST, t, root, tint) {
    const GT = ST.t, w = L.hsz('captain_ref', CAPR_H);
    const fire = Math.exp(-(GT - ST.ship.fire) * 5), hurt = Math.max(0, 1 - (GT - ST.ship.hurt) / 0.35);
    const sail = ST.phase === 'gap' ? Math.min(1, (GT - ST.ph0) / 0.3) * Math.min(1, (TU.sailT - (GT - ST.ph0)) / 0.3) : 0;
    const win = ST.phase === 'victory' ? Math.min(1, (GT - ST.ph0) / 0.25) : 0, br = Math.sin(t * 2.1);
    const hop = win * Math.abs(Math.sin((GT - ST.ph0) * 7)) * 9;
    const rot = 0.08 * fire - 0.12 * hurt + 0.035 * sail * Math.sin(t * 3.2);         // + leans forward (toward the enemies), − flinches back
    const sx = 1 - 0.015 * br + 0.04 * hurt, sy = 1 + 0.025 * br - 0.05 * hurt + 0.06 * win * Math.abs(Math.sin((GT - ST.ph0) * 7));
    L.sprite('captain_ref', 0, 0, { m: M.of(root, M.t(0, -hop), M.r(rot), M.s(sx, sy)), h: CAPR_H, pivot: [w * 0.5, CAPR_H * 0.985], u: tint });
  }
  const HULL_W = 430, CUT = -20;                                                       // hull display width; the water line on the hull (ship-local y)
  const SHIP_K = 0.8;                                                                  // the whole ship (hull, rig, captain) drawn at 80%, so the battle fits a phone's view
  let shipMz = [[0, 0], [0, 0], [0, 0]], rivalMz = null;                                              // scene muzzle minus sim muzzle: shots and flashes start at the drawn cannon mouths
  function drawShip(ST, t, cx, cy, sailing, mirror, opt) {   // opt: { x } draws a rival ship there, facing left (the arena)
    sailing = sailing || 0;
    const GT = ST.t, sk = (ST.phase === 'sunk' ? GT - ST.ph0 : ST.phase === 'fade' && !ST.fadeDone && ST.fadeKind === 'sink' ? 2.8 : !opt && (ST.arenaOn || ST.hunt.on) && ST.hp <= 0 && ST.ship.sink > 0 ? GT - ST.ship.sink : 0), bob = SIM.bob(GT);   // the arena: my ship sinks when the rival wins
    const sinkY = L.SS(0.2, 2.4, sk) * 170, sinkRot = L.SS(0, 1.8, sk) * 0.4, kick = Math.exp(-(GT - ST.ship.fire) * 13);
    const rot = Math.sin(GT * 1.3 + 1.0) * 0.018 - 0.014 * kick + sinkRot - 0.03 * sailing * (1 + 0.4 * Math.sin(GT * 6));   // bow lifts a little while under way
    const ax = !opt && ST.arenaOn && (ST.phase === 'arena' || ST.phase === 'arenaEnd') ? -70 : 0;   // the arena: my ship a little further left
    let base = opt ? M.of(M.t(opt.x + cx, SH.y + bob + sinkY + cy), M.r(-rot), M.s(-SHIP_K, SHIP_K)) : M.of(M.t(SH.x + ax + cx, SH.y + bob + sinkY + cy), M.r(rot), M.s(SHIP_K, SHIP_K));
    if (mirror != null) base = M.of(M.t(0, 2 * mirror), M.s(1, -1), base);                // reflection: upside down about the sea surface (mirror = its y; a sinking hull goes below it)
    const hurt = Math.max(0, 1 - (GT - ST.ship.hurt) / 0.26), tint = hurt > 0 ? { tint: [1.55, 0.5, 0.45, hurt * 0.85] } : {};
    const loc = (lx, ly) => M.mul(base, M.t(lx, ly));                                 // ship-local: x from mid hull, y from the waterline
    const tHull = gearTex(ST, 2) || 'ship_hull', tSail = gearTex(ST, 1), tCan = gearTex(ST, 0), tFlag = gearTex(ST, 7);
    // hull layout: two thirds of the body (deck rail → keel) above the water line
    const kitT = (n) => (n && /^ship_[a-z]+_(\d+|skin_\w+)$/.test(n) ? n.split('_')[2] : null), SM = window.SHIPMETA || {};
    const tx = G.tex(tHull), A = tx.w / tx.h, df = hullDeck[tHull] === undefined ? 0.3 : hullDeck[tHull], kit = kitT(tHull) !== null;
    let hw = HULL_W, hh = hw / A; if (hh * (1 - df) > 230) { hh = 230 / (1 - df); hw = hh * A; }                // very tall hulls are scaled down
    const deck = CUT - hh * (1 - df) * (2 / 3), top = deck - hh * df, k = hw / 420;
    const yOf = (f) => top + hh * f;                                                 // hull-image fraction -> ship-local y
    const floor = kit ? yOf(hullFloor[tHull] === undefined ? df + 0.06 : hullFloor[tHull]) : deck;              // the deck floor behind the rail
    const sFloor = kit ? yOf(sternFloor[tHull] === undefined ? 0.16 : sternFloor[tHull]) : deck;                // the stern castle floor behind its rail
    const billow = 0.012 + 0.006 * Math.sin(t * 0.7) + 0.02 * sailing;
    // layers, back to front: flag, captain, mast with sails, cannons (on the deck, seen through the rail), hull
    if (tFlag) { const h = PART.flag * (hw / HULL_W), w = L.hsz(tFlag, h), sw2 = Math.sin(t * 2.2) * 0.02;   // a rigid pole: the whole flag only leans a little
      L.sprite(tFlag, 0, 0, { m: M.mul(loc(-hw * 0.46, sFloor + 4), M.r(sw2)), h, pivot: [w * 0.1, h], u: tint }); }
    const breathe = 1 + 0.02 * Math.sin(t * 3.1), pw = L.hsz('captain', SPR.captain);
    const rigOk = capReady();
    // kit hulls: the captain stands up on the stern castle (boots just behind the rail, the whole figure in view)
    if (kit) { if (capRefReady()) { const rail = yOf(hullStern[tHull] === undefined ? 0.1 : hullStern[tHull]); drawCaptainRef(ST, t, loc(-hw * 0.37, rail + 22), tint); } else if (rigOk) drawCaptain(ST, t, loc(-hw * 0.25, sFloor + 2), tint); else L.sprite('captain', 0, 0, { m: M.mul(loc(-hw * 0.3, sFloor + 2), M.s(1, breathe)), h: SPR.captain * 0.9, pivot: [pw / 2, SPR.captain], u: tint }); }
    const fix = HULL_FIX[tHull.replace(/^ship_hull_/, '')] || {};   // '3', 'skin_frost' …
    const sailH = tSail ? PART.sail * (hw / HULL_W) : SPR.sail, sailN = tSail || 'ship_sail', sw = L.hsz(sailN, sailH), mastX = kit ? -hw * 0.02 : -60 * k;
    L.sprite(sailN, 0, 0, { m: loc(mastX, (kit ? floor : deck) + (tSail ? 8 : 16) + (fix.mast || 0)), h: sailH, pivot: [sw / 2, sailH - 4], pad: 0.06, u: Object.assign({ sway: [billow, 2.6, t * 1.1, 1] }, tint) });
    const mz = [], cxs = kit ? [0.3, 0.05].map((f, j) => f * hw + (fix.cannonX || 0) + (j === 0 ? fix.bowX || 0 : fix.midX || 0)) : [190, 120, 50].map((x) => x * k);   // kit ships carry 2 cannons; the sim's 3 shot lanes alternate between them
    const drawCannons = () => {
      const nC = cxs.length, pos = [];
      cxs.forEach((x, j) => {
        let fired = -9; for (let i = 0; i < 3; i++) if (i % nC === j) fired = Math.max(fired, ST.ship.ft[i]);
        const rec = 13 * Math.exp(-(GT - fired) * 11);
        if (tCan) { const w = PART.cannon * (hw / HULL_W), h = w / L.hsz(tCan, 1), hr = w / PART.canAspect, base = floor + hr * (j === 1 ? 0.2 : -0.26) + (fix.cannon || 0) + (j === 0 ? fix.bowY || 0 : fix.midY || 0), ly = base - hr * 0.62; pos.push([x, ly]);   // every cannon kit: the same width, wheels on the same line (base) of this hull spot; ly = barrel height for shots
          L.sprite(tCan, 0, 0, { m: loc(x - rec, base), h, pivot: [w * 0.97, h], u: tint }); }
        else { const ly = deck - 6; pos.push([x, ly]); const cw = L.hsz('ship_cannon', SPR.cannon); L.sprite('ship_cannon', 0, 0, { m: loc(x - rec, ly), h: SPR.cannon, pivot: [cw, SPR.cannon * 0.39], u: tint }); } });
      for (let i = 0; i < 3; i++) mz.push(pos[i % nC]);
    };
    if (kit) drawCannons();                                                           // kit hulls: cannons stand behind the rail
    L.sprite(tHull, 0, 0, { m: loc(-hw / 2, top), w: hw, h: hh, u: tint });
    if (!kit) drawCannons();
    if (mirror == null && !opt) shipMz = mz.map(([lx, ly], i) => [SH.x + ax + lx * SHIP_K - SIM.MUZZLE[i][0], SH.y + ly * SHIP_K - SIM.MUZZLE[i][1]]);
    if (mirror == null && opt) rivalMz = mz.map(([lx, ly]) => [opt.x - lx * SHIP_K, SH.y + ly * SHIP_K]);   // the rival's cannon mouths in the world (it faces left)
    if (!kit) { if (capRefReady()) drawCaptainRef(ST, t, loc(-150 * k, deck + 6), tint); else if (rigOk) drawCaptain(ST, t, loc(-136 * k, deck + 6), tint); else L.sprite('captain', 0, 0, { m: M.mul(loc(-136 * k, deck + 6), M.s(1, breathe)), h: SPR.captain, pivot: [pw / 2, SPR.captain], u: tint }); }
    if (!tFlag) L.sprite('ship_flag', 0, 0, { m: loc(mastX + 4, deck + (tSail ? hh * 0.25 : 16) - sailH + 6), h: SPR.flag, pivot: [0, 0], flip: true, pad: 0.2, u: { sway: [0.1, 5.5, t * 5.0, 3] } });
    return { base, hw: hw * SHIP_K, hullBot: (top + hh) * SHIP_K, sinking: sk > 0 };
  }

  // ---------------------------------------------------------------- rare ships glow: from Cursed up every hull rarity has its own effect
  // back = true: the aura behind the ship; back = false: particles in front of it. Fades out while the ship sinks.
  // the Ghost skin (any of its parts on): tiny orange sparks drifting slowly around the hull, instead of the rarity's effect
  function skinFx(ST, t, cx, cy, back, n) {
    const GT = ST.t, sk = ST.phase === 'sunk' ? GT - ST.ph0 : ST.phase === 'fade' && !ST.fadeDone && ST.fadeKind === 'sink' ? 9 : 0, A = (1 - L.SS(0, 1, sk)) * (0.7 + 0.075 * n); if (A <= 0) return;
    const x0 = SH.x + cx - 30, wl = SH.y + cy + SIM.bob(GT) + CUT * SHIP_K, hw = 165, top = wl - 290, OR = [1, 0.55, 0.12], HI = [1, 0.85, 0.45];
    const sparks = (seed) => { for (let i = 0; i < 22; i++) { const sp = 0.035 + 0.02 * L.rnd(i, seed + 3), q = (t * sp + L.rnd(i, seed + 1)) % 1, cyc = Math.floor(t * sp + L.rnd(i, seed + 1));   // tiny sparks drifting up very slowly
      const x = x0 + (L.rnd(i, cyc + seed + 2) - 0.5) * hw * 1.8 + 10 * Math.sin(t * 0.3 + i * 2), y = wl - 25 - 70 * L.rnd(i, cyc + seed + 4) - q * 45, a = Math.sin(Math.PI * q) * A * (0.6 + 0.4 * Math.sin(t * 0.8 + i));
      L.glow(x, y, 5, OR, 0.7 * a, 2.4); L.glow(x, y, 1.6, HI, a, 2); } };
    const fog = (seed, n, k) => { for (let i = 0; i < n; i++) { const sp = 0.012 + 0.008 * L.rnd(i, seed), q = (t * sp + L.rnd(i, seed + 1)) % 1;   // slow mist banks drifting along the hull at the waterline
      const x = x0 - hw * 1.5 + q * hw * 3, y = wl - 10 - 22 * L.rnd(i, seed + 2) + 6 * Math.sin(t * 0.4 + i), a = Math.sin(Math.PI * q) * A * k;
      L.puff(x, y, 80 + 50 * L.rnd(i, seed + 3), [0.8, 0.9, 0.88], a, 300 + seed + i); } };
    if (back) { fog(60, 8, 0.75); sparks(10); return; }   // mist and sparks behind the ship, then in front
    fog(80, 6, 0.5); sparks(40);   // and a little in front
  }
  function shipFx(ST, t, cx, cy, back) {
    const skn = ST.prof && ST.prof.sk ? Object.values(ST.prof.sk).filter((v) => v === 'ghost').length : 0; if (skn && !L.NOFX) return skinFx(ST, t, cx, cy, back, skn);
    const hull = ST.equip[2], tier = hull ? hull.tier : 0; if (tier < 5 || L.NOFX) return;
    const GT = ST.t, sk = ST.phase === 'sunk' ? GT - ST.ph0 : ST.phase === 'fade' && !ST.fadeDone && ST.fadeKind === 'sink' ? 9 : 0, A = 1 - L.SS(0, 1, sk); if (A <= 0) return;
    const x0 = SH.x + cx - 30, wl = SH.y + cy + SIM.bob(GT) + CUT * SHIP_K, hw = 165, top = wl - 290;   // hull middle, waterline, half the hull's width, mast top (screen px)
    const C = D.TIERS[tier], hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), col = hex(C.col), hi = hex(C.hi);
    if (back) {                                                                       // a soft aura of the rarity's colour around the hull and the sails
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
      L.glow(x0, wl - 60, 210, col, 0.16 * pulse * A, 2.6); L.glow(x0, top + 130, 140, col, 0.1 * pulse * A, 2.8);   // gentle: on a bright sky a strong additive glow turns white
      return;
    }
    if (tier === 5) {                                                                 // Cursed: blood-red smoke curling up off the deck, ghost lights flickering
      for (let i = 0; i < 9; i++) { const q = (t * 0.22 + L.rnd(i, 1)) % 1, x = x0 + (L.rnd(i, 2) - 0.5) * hw * 1.6 + 20 * Math.sin(q * 6 + i), y = wl - 60 - q * 220;
        L.puff(x, y, 30 + 36 * q, [0.3, 0.02, 0.05], 0.42 * Math.sin(Math.PI * q) * A, 80 + i); }
      for (let i = 0; i < 4; i++) { const f = Math.max(0, Math.sin(t * (1.7 + i * 0.4) + i * 2)); L.glow(x0 + (L.rnd(i, 4) - 0.5) * hw * 1.3, wl - 60 - 150 * L.rnd(i, 5), 18, [1, 0.25, 0.3], 0.6 * f * A, 2.5); }
    } else if (tier === 6) {                                                          // Abyssal: bubbles streaming up the hull, a teal shimmer on the water
      for (let i = 0; i < 16; i++) { const q = (t * (0.35 + 0.2 * L.rnd(i, 3)) + L.rnd(i, 1)) % 1, x = x0 + (L.rnd(i, 2) - 0.5) * hw * 1.7 + 8 * Math.sin(q * 9 + i), y = wl + 10 - q * 230, r = 6 + 8 * L.rnd(i, 4);
        L.ring(x, y, r, r, hi, 0.95 * Math.sin(Math.PI * q) * A, 0.35); L.glow(x, y, r * 1.8, col, 0.35 * Math.sin(Math.PI * q) * A, 2.4); }
      for (let i = 0; i < 5; i++) { const q = (t * 0.5 + i / 5) % 1; L.ring(x0 + (i - 2) * 120, wl + 14, 40 + 60 * q, 8 + 10 * q, col, 0.4 * (1 - q) * A, 0.25); }
    } else if (tier === 7) {                                                          // Mythic: magic embers — small pink and violet flames flicker up off the rail and the sails, fine dust twinkles
      for (let i = 0; i < 18; i++) { const sp = 0.7 + 0.5 * L.rnd(i, 3), q = (t * sp + L.rnd(i, 1)) % 1, cyc = Math.floor(t * sp + L.rnd(i, 1));
        const x = x0 + (L.rnd(i, cyc + 2) - 0.5) * hw * 1.7 + 6 * Math.sin(q * 8 + i), y = (i % 3 ? wl - 55 : top + 70 + 120 * L.rnd(i, cyc + 4)) - q * 70, a = Math.sin(Math.PI * q) * A;
        const c = i % 2 ? [1, 0.45, 0.9] : [0.7, 0.45, 1]; L.glow(x, y, 20 * (1 - 0.4 * q), c, a, 2.4); L.glow(x, y, 6 * (1 - 0.4 * q), [1, 0.85, 1], a, 2); }
      for (let i = 0; i < 10; i++) { const f = Math.max(0, Math.sin(t * (2.5 + L.rnd(i, 7)) + i * 1.9)) ** 8; L.star(x0 + (L.rnd(i, 8) - 0.5) * hw * 1.6, top + 40 + 220 * L.rnd(i, 9), 11, [1, 0.8, 1], f * A); }
    } else if (tier === 8) {                                                          // Storm: little lightning arcs crackling on the mast and the rail
      const P = 0.9, k = Math.floor(t / P), ph = t - k * P;
      for (let n = 0; n < 2; n++) { if (ph > 0.25 + 0.1 * n) continue; const f = 1 - ph / (0.25 + 0.1 * n);
        let x = x0 + (L.rnd(k, n + 1) - 0.5) * hw * 1.4, y = top + 40 + 60 * L.rnd(k, n + 3);
        for (let s2 = 0; s2 < 6; s2++) { const nx = x + (L.rnd(k, s2 + 10 + n * 7) - 0.5) * 50, ny = y + 22 + 10 * L.rnd(k, s2 + 20);
          for (let u = 0; u <= 1; u += 0.2) { L.glow(x + (nx - x) * u, y + (ny - y) * u, 13, col, 0.85 * f * A, 2.4); L.glow(x + (nx - x) * u, y + (ny - y) * u, 4, [1, 1, 0.9], A * f, 2); }
          x = nx; y = ny; } }
      for (let i = 0; i < 8; i++) { const q = (t * 1.4 + L.rnd(i, 1)) % 1; L.glow(x0 + (L.rnd(i, 2) - 0.5) * hw * 1.7, top + 80 + q * 200, 7, hi, (1 - q) * A, 2); }
    } else if (tier === 9) {                                                          // Royal: golden glints running over the hull, banners of light
      for (let i = 0; i < 10; i++) { const f = Math.max(0, Math.sin(t * (2 + L.rnd(i, 6)) + i * 1.3)) ** 6; L.star(x0 + (L.rnd(i, 4) - 0.5) * hw * 1.7, wl - 30 - 230 * L.rnd(i, 5), 24, [1, 0.85, 0.4], f * A); L.glow(x0 + (L.rnd(i, 4) - 0.5) * hw * 1.7, wl - 30 - 230 * L.rnd(i, 5), 30, [1, 0.8, 0.35], 0.4 * f * A, 2.5); }
      for (let i = 0; i < 7; i++) { const q = (t * 0.3 + L.rnd(i, 1)) % 1; L.glow(x0 + (L.rnd(i, 2) - 0.5) * hw * 1.7, wl - 30 - q * 260, 10, i % 2 ? [1, 0.85, 0.4] : hi, 0.9 * Math.sin(Math.PI * q) * A, 2); }
    } else if (tier === 10) {                                                         // Pearl: iridescent pearls floating up, a soft rainbow sheen
      for (let i = 0; i < 12; i++) { const q = (t * (0.18 + 0.1 * L.rnd(i, 3)) + L.rnd(i, 1)) % 1, x = x0 + (L.rnd(i, 2) - 0.5) * hw * 1.7 + 14 * Math.sin(q * 5 + i), y = wl - 20 - q * 260, r = 7 + 7 * L.rnd(i, 4);
        const h = (t * 0.2 + i * 0.13) % 1, c = [0.75 + 0.25 * Math.sin(6.28 * h), 0.75 + 0.25 * Math.sin(6.28 * (h + 0.33)), 0.8 + 0.2 * Math.sin(6.28 * (h + 0.66))];
        const a = Math.sin(Math.PI * q) * A; L.glow(x, y, r * 2.2, c, 0.35 * a, 2.2); L.ring(x, y, r, r, [1, 1, 1], 0.8 * a, 0.35); L.glow(x - r * 0.35, y - r * 0.35, r * 0.5, [1, 1, 1], 0.7 * a, 2); }
    } else {                                                                          // Celestial: a little night sky around the ship — tiny stars twinkle around the sails, now and then a shooting star, golden dust
      for (let i = 0; i < 22; i++) { const x = x0 + (L.rnd(i, 11) - 0.5) * hw * 2.1, y = top - 10 + 250 * L.rnd(i, 12), f = 0.35 + 0.65 * Math.max(0, Math.sin(t * (1.2 + 1.5 * L.rnd(i, 13)) + i * 2.3)) ** 3;
        L.star(x, y, 6 + 6 * L.rnd(i, 14), i % 4 ? [1, 0.97, 0.85] : [1, 0.82, 0.4], f * A); }
      const P = 3.2, k = Math.floor(t / P), ph = t - k * P;
      if (ph < 0.7) { const q = ph / 0.7, sx = x0 + (L.rnd(k, 1) - 0.2) * hw * 1.6, sy = top - 20 + 60 * L.rnd(k, 2);   // the shooting star slides down-left with a fading tail
        for (let j = 0; j < 10; j++) { const u = q - j * 0.025; if (u < 0) break; L.glow(sx - u * 220, sy + u * 90, 7 - j * 0.5, [1, 0.92, 0.7], (1 - q) * (1 - j / 10) * A, 2.2); } }
      for (let i = 0; i < 10; i++) { const q = (t * 0.2 + L.rnd(i, 1)) % 1; L.glow(x0 + (L.rnd(i, 2) - 0.5) * hw * 1.8, wl - 20 - q * 240, 5, [1, 0.88, 0.5], 0.8 * Math.sin(Math.PI * q) * A, 2); }
    }
  }

  // ---------------------------------------------------------------- monsters
  const MON_SINK = 1.5, MON_DEPTH = 0.12;                                                // seconds a dead monster takes to sink; share of its height under the sea
  // the arena rival: the same ship drawing, mirrored, with its own rarity kit; it sinks when beaten
  function drawRival(e, ST, t, cx, cy, mirror) {
    const tier = e.rival.tier | 0, fake = { tier }, R = Object.create(ST);
    R.equip = ST.equip.map((it, i) => ([0, 1, 2, 7].includes(i) ? fake : it));
    const ft = [-9, -9, -9]; ft[(e.fn | 0) % 3] = e.fire; R.ship = { fire: e.fire, ft, hurt: e.hit, sink: -9, cd: 0, shot: 0 };   // the cannon that fired recoils
    R.phase = e.dead >= 0 ? 'sunk' : 'fight'; R.ph0 = e.dead;
    const x = e.x; drawShip(R, t + 1.3, cx, cy, 0, mirror, { x });
    if (mirror == null) wave(x - 200 + cx, x + 200 + cx, SH.y + cy + CUT * SHIP_K + SIM.bob(ST.t) * 0.5, 3.6, 1.7, e.dead >= 0 ? H : 58);
  }
  function drawEnemy(e, ST, t, cx, cy, mirror) {
    if (e.rival) return drawRival(e, ST, t, cx, cy, mirror ? SH.y + cy + CUT * SHIP_K + SIM.bob(ST.t) * 0.5 : null);
    const GT = ST.t, def = D.ENEMY[e.type], [name, tint] = monSprite(def), dead = e.dead >= 0, da = dead ? GT - e.dead : 0;
    const flip = MON_FLIP[name] === 1;   // art drawn facing right: mirrored so it swims head first toward the ship (no moonwalking)
    if (da > MON_SINK || e.x > W + 260) return;
    const h = def.h, w = L.hsz(name, h), ph = e.id * 1.7, lift = def.fly ? D.FLY_H : 0, bobY = Math.sin(t * 2.3 + ph) * (lift ? 12 : 4) + (def.boss ? Math.sin(t * 1.1) * 3 : 0);   // flyers hover higher and bob more
    const lunge = Math.max(0, 1 - (GT - (e.hit2 === undefined ? -9 : e.hit2)) / 0.28), hit = Math.max(0, 1 - (GT - e.hit) / 0.15);
    let sx = 1 + 0.12 * hit + 0.035 * Math.sin(t * 4 + ph), sy = 1 - 0.09 * hit + 0.035 * Math.cos(t * 4 + ph), a = 1, y = e.y + bobY + cy;
    const x = e.x - 34 * Math.sin(lunge * Math.PI) + cx;
    let rot = 0;
    if (dead) { const sq = L.SS(0.2, MON_SINK - 0.1, da); y += lift * L.SS(0, 0.45, da) + sq * sq * (h + 20); rot = L.SS(0, 0.9, da) * 0.38 * (e.id % 2 ? 1 : -0.7); a = 1 - L.SS(MON_SINK - 0.4, MON_SINK, da); }   // dying: tilts and sinks under the sea like the ship
    const u = { alpha: a }; if (tint) u.tint = [tint[0], tint[1], tint[2], 0.85]; if (hit > 0) { u.grade = [1, 1 + 0.5 * hit, 0.6 * hit, 1]; u.haze = [1, 1, 1]; }
    const wl = e.y + lift + cy - 12 + bobY * 0.4 * !lift, m = M.of(M.t(x, y + 8 + (lift ? 0 : MON_DEPTH * h)), M.r(rot), M.s(sx, sy));   // a flyer: no part under water   // wl: the sea line on the body; MON_DEPTH: how deep it sits
    if (mirror) { if (lift && !dead) return; L.sprite(name, 0, 0, { m: M.of(M.t(0, 2 * wl), M.s(1, -1), m), h, pivot: [w / 2, h - 2], pad: 0.05, flip, u }); return; }
    if (lift && !(dead && da > 0.45)) { L.sprite(name, 0, 0, { m, h, pivot: [w / 2, h - 2], pad: 0.05, flip, u }); L.ring(x, wl + 2, w * 0.32, 5, [0, 0, 0], 0.18 * a, 0.6); return; }   // in the air: the whole body and a faint shadow on the water
    const gl = G.gl, tg = L.T.comp, yb = Math.round((H - wl - 6) * tg.h / H);       // nothing below the sea line is drawn (the sinking body goes under)
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, yb, tg.w, tg.h - yb);
    L.sprite(name, 0, 0, { m, h, pivot: [w / 2, h - 2], pad: 0.05, flip, u });
    gl.disable(gl.SCISSOR_TEST);
    if (dead && da < MON_SINK - 0.3) for (let i = 0; i < 6; i++) { const q = ((da * 1.3 + L.rnd(i, e.id)) % 1); L.ring(x + (L.rnd(i, e.id + 3) - 0.5) * w * 0.8, wl + 4 - 26 * q, 5 + 5 * L.rnd(i, 7), 5 + 5 * L.rnd(i, 7), [1, 1, 1], 0.55 * (1 - q), 0.35); }
    wave(x - w * 0.62, x + w * 0.62, wl, 3.2, ph, dead ? 20 : 46);
  }
  function hpBar(x, y, w, f, c0, c1, bh = 7.5) {
    L.rrect(x - 2, y - 2, w + 4, bh + 4, 4, [0.06, 0.1, 0.16], [0.06, 0.1, 0.16], 0.85);
    if (f > 0.005) L.rrect(x, y, Math.max(6, w * f), bh, 3, c0, c1, 1);
  }

  // ---------------------------------------------------------------- loot flying to the HUD
  function fly(tex, size, x0, y0, x1, y1, age, dur, arc, delay, spin) {
    const a = age - delay; if (a < 0 || a > dur) return; const q = a / dur, e = q * q * (3 - 2 * q);
    const x = lerp(x0, x1, e), y = lerp(y0, y1, e) - Math.sin(Math.PI * q) * arc, s = size * (0.65 + 0.35 * Math.sin(Math.PI * Math.min(1, q * 1.4)));
    const wd = L.hsz(tex, s), m = M.of(M.t(x, y), M.r(spin * q * 6.28));
    L.sprite(tex, 0, 0, { m, h: s, pivot: [wd / 2, s / 2], u: { alpha: 1 - L.SS(0.85, 1, q) } });
  }

  // ---------------------------------------------------------------- location atmosphere (D.LOCS[].fx), drawn over the battle: front fog, lightning, wisps, snow, embers, bubbles, glow motes, spores
  const wrap = (v, m) => ((v % m) + m) % m;
  const snd = (n, k) => { if (window.AUDIO && AUDIO.sfx && snd[n] !== k) { snd[n] = k; AUDIO.sfx(n); } };   // a sound once per event (keyed by its cycle)
  function atmos(fx, t, HZ, SX) {
    if (!fx || L.NOFX) return;
    if (fx === 'mist') {                                                             // soft fog banks drifting IN FRONT of the ship and monsters, thicker low down
      L.fog(HZ + 30, 170, [0.0035, 0.045, 0.46, 0.42], [0.88, 0.92, 0.95], 21, t + SX * 0.002, 0.5);
      L.fog(SH.y - 70, 230, [0.003, 0.06, 0.44, 0.55], [0.9, 0.93, 0.96], 27, t + SX * 0.003, 0.4);
      L.fog(H - 190, 220, [0.0028, 0.08, 0.40, 0.7], [0.92, 0.95, 0.97], 33, t + SX * 0.004, 0.3);
      for (let i = 0; i < 6; i++) { const x = wrap(L.rnd(i, 4) * (W + 600) + t * (14 + 8 * L.rnd(i, 5)) - SX * 0.25, W + 600) - 300, y = SH.y + 10 + 150 * L.rnd(i, 6);
        L.puff(x, y, 120 + 60 * L.rnd(i, 7), [0.93, 0.95, 0.97], 0.22, 70 + i); }
    } else if (fx === 'storm') {                                                     // lightning: now and then the sky flickers white and a glow hits the horizon
      const P = 7.3, k = Math.floor(t / P), ph = t - k * P, x = 200 + 800 * L.rnd(k, 9);
      if (ph < 0.45) snd('thunder', 's' + k);
      if (ph < 0.45) { const f = (ph < 0.08 ? 1 : ph < 0.14 ? 0.25 : ph < 0.22 ? 0.85 : 1 - (ph - 0.22) / 0.23) * (0.6 + 0.4 * L.rnd(k, 3));
        L.solid(0, 0, W, H, [0.85, 0.9, 1], 0, 0, 0, 0.22 * f); L.glow(x, HZ - 60, 420, [0.75, 0.85, 1], 0.55 * f, 2.2); }
    } else if (fx === 'ghost') {                                                     // a pale green haze on the water and will-o'-wisps rising slowly
      L.fog(SH.y - 40, 200, [0.0035, 0.05, 0.47, 0.32], [0.55, 0.95, 0.7], 41, t, 0.2);
      for (let i = 0; i < 16; i++) { const sp = 18 + 14 * L.rnd(i, 1), q = wrap(L.rnd(i, 2) + t * sp / 700, 1), y = H - 40 - q * 640;
        const x = wrap(L.rnd(i, 3) * W - SX * 0.3, W) + 30 * Math.sin(t * 0.9 + i * 2.1), a = Math.sin(Math.PI * q) * (0.55 + 0.45 * Math.sin(t * 3 + i));
        L.glow(x, y, 26, [0.45, 1, 0.6], 0.55 * a, 3.2); L.glow(x, y, 7, [0.85, 1, 0.9], 0.9 * a, 2.5); }
    } else if (fx === 'snow') {                                                      // snowflakes in three depths, falling and drifting sideways
      for (let i = 0; i < 90; i++) { const d = L.rnd(i, 1), sp = 40 + 70 * d, r = 2.2 + 4.5 * d;
        const y = wrap(L.rnd(i, 2) * H + t * sp, H + 40) - 20, x = wrap(L.rnd(i, 3) * W - t * (10 + 18 * d) + 22 * Math.sin(t * (0.6 + d) + i) - SX * (0.1 + 0.4 * d), W + 40) - 20;
        L.glow(x, y, r * 2.2, [1, 1, 1], 0.35 + 0.45 * d, 4); }
    } else if (fx === 'embers') {                                                    // a red heat haze low down and fine black ash drifting down from the sky
      L.glow(W * 0.5, H + 120, 760, [1, 0.35, 0.1], 0.22, 2.4);
      for (let i = 0; i < 150; i++) { const d = L.rnd(i, 1), y = wrap(L.rnd(i, 5) * H + t * (26 + 34 * d), H + 30) - 15;
        const x = wrap(L.rnd(i, 7) * W - t * (6 + 10 * d) + 16 * Math.sin(t * (0.7 + d) + i) - SX * (0.1 + 0.3 * d), W + 20) - 10;
        L.puff(x, y, 3 + 4 * d, [0.06, 0.05, 0.05], 0.9, 90 + i); }
    } else if (fx === 'deep') {                                                      // tiny shooting stars: short bright streaks that cross fast and burn out in a blink
      for (let n = 0; n < 5; n++) { const P = 1.6 + n * 0.55, k = Math.floor((t + n * 0.9) / P), ph = (t + n * 0.9) - k * P, dur = 0.32;
        if (ph > dur || L.rnd(k, n + 13) < 0.35) continue;
        const q = ph / dur, x0 = 120 + 960 * L.rnd(k, n + 1), y0 = 30 + (HZ - 140) * L.rnd(k, n + 4), ang = 0.45 + 0.4 * L.rnd(k, n + 7), len = 150 + 110 * L.rnd(k, n + 9);
        const dir = L.rnd(k, n + 11) < 0.5 ? 1 : -1, hx = x0 + dir * Math.cos(ang) * len * q, hy = y0 + Math.sin(ang) * len * q, fade = (1 - q) * Math.min(1, q * 8);
        for (let s = 0; s < 8; s++) { const b = s / 8, tl = 55 * Math.min(1, q * 3); L.glow(hx - dir * Math.cos(ang) * tl * b, hy - Math.sin(ang) * tl * b, 3.5 * (1 - b) + 1, [0.85, 0.92, 1], 0.7 * fade * (1 - b), 2.2); }
        L.glow(hx, hy, 6, [1, 1, 1], fade, 2); }
    } else if (fx === 'spores') {                                                    // a crimson haze over the water and red lightning forking down from the sky
      L.fog(SH.y - 60, 220, [0.0035, 0.05, 0.47, 0.3], [0.9, 0.35, 0.45], 51, t, 0.2);
      const P = 4.7, k = Math.floor(t / P), ph = t - k * P;
      if (ph < 0.5) snd('thunder', 'l' + k);
      if (ph < 0.5) { const f = (ph < 0.07 ? 1 : ph < 0.13 ? 0.3 : ph < 0.2 ? 0.9 : 1 - (ph - 0.2) / 0.3), x0 = 220 + 760 * L.rnd(k, 2);
        L.solid(0, 0, W, H, [1, 0.25, 0.3], 0, 0, 0, 0.12 * f); }                   // the flash lights up everything; the bolt itself is in the sky (lairBolt, behind)
    }
  }
  // the Kraken's Lair red bolt: drawn right after the sea, so the tentacles in the background, the monsters and the ship stand in front of it
  function lairBolt(t, HZ) {
    const P = 4.7, k = Math.floor(t / P), ph = t - k * P; if (ph >= 0.5) return;
    const f = (ph < 0.07 ? 1 : ph < 0.13 ? 0.3 : ph < 0.2 ? 0.9 : 1 - (ph - 0.2) / 0.3), x0 = 220 + 760 * L.rnd(k, 2);
    let x = x0, y = -10; const yEnd = HZ - 10 - 40 * L.rnd(k, 5);
    for (let s = 0; s < 9 && y < yEnd; s++) { const nx = x + (L.rnd(k, s + 10) - 0.5) * 90, ny = Math.min(yEnd, y + (yEnd + 10) / 9 + 10 * L.rnd(k, s + 30));
      for (let u = 0; u <= 1; u += 0.08) { const px = x + (nx - x) * u, py = y + (ny - y) * u; L.glow(px, py, 16, [1, 0.2, 0.25], 0.55 * f, 2.6); L.glow(px, py, 4, [1, 0.85, 0.85], 0.9 * f, 2); }
      x = nx; y = ny; }
    L.glow(x, y, 120, [1, 0.25, 0.3], 0.5 * f, 2.4);
  }

  // the Kraken's Lair: giant tentacles rising out of the sea in the background. A few independent appearances, each at a new random spot and depth
  // (far = smaller, nearer the horizon, drifts slower when sailing; near = bigger, lower, faster), with a wobbly reflection and ripples at the base.
  function krakenBg(t, HZ, SX, wOpts) {
    const own = has('kraken_bg'), tex = own ? 'kraken_bg' : 'boss_kraken', gl = G.gl, tg = L.T.comp, sy = tg.h / H;
    const clip = (above, wl) => { gl.enable(gl.SCISSOR_TEST); const yb = Math.round((H - wl) * sy); if (above) gl.scissor(0, yb, tg.w, tg.h - yb); else gl.scissor(0, 0, tg.w, yb); };
    const shows = [];
    for (let n = 0; n < 2; n++) {                                                    // two independent slots, each shows up every ~25-35 s (sometimes skips)
      const P = 25 + n * 9, tt = t + n * 13.7, k = Math.floor(tt / P), ph = tt - k * P, life = 7.5;
      if (ph > life || L.rnd(k, n + 21) < 0.3) continue;
      const d = L.rnd(k, n + 1), up = L.SS(0, 2.2, ph) * (1 - L.SS(life - 2.4, life, ph));
      shows.push({ n, k, d, up, ph }); if (ph < 0.5) snd('kraken_rise', n + ':' + k);
    }
    shows.sort((a, b) => a.d - b.d);                                                 // far ones first
    for (const o of shows) {
      const { n, k, d, up } = o, kh = (own ? 95 : 80) + (own ? 150 : 120) * d, kw = L.hsz(tex, kh), par = 0.05 + 0.3 * d;
      const x = ((((260 + 820 * L.rnd(k, n + 3)) - SX * par) % (W + 500)) + W + 500) % (W + 500) - 250, wl = HZ + 6 + 70 * d;
      const ky = wl + kh * (1 - (own ? 0.95 : 0.72) * up) + Math.sin(t * 0.9 + n) * 3, flip = L.rnd(k, n + 5) < 0.5, rot = Math.sin(t * 0.6 + n * 2) * 0.03;
      const fade = 0.55 + 0.45 * d, u = own ? { tint: [0.3 + 0.1 * d, 0.06, 0.1, 0.55 - 0.35 * d], alpha: 0.65 + 0.3 * d } : { tint: [0.3, 0.06, 0.1, 0.88], alpha: 0.6 + 0.25 * d };
      const m = M.of(M.t(x, ky), M.r(rot));
      clip(true, wl); L.sprite(tex, 0, 0, { m, h: kh, pivot: [kw / 2, kh], flip, u });
      // reflection: mirrored about the sea line, rippling, darker and fading with depth
      clip(false, wl);
      const rm = M.of(M.t(0, 2 * wl), M.s(1, -1), m);
      if (!L.NOREFL) L.sprite(tex, 0, 0, { m: rm, h: kh, pivot: [kw / 2, kh], flip, pad: 0.06, u: { tint: [0.18, 0.03, 0.06, 0.75], alpha: 0.28 * fade * up, sway: [0.012, 9, t * 2.2, 1] } });
      gl.disable(gl.SCISSOR_TEST);
      for (let r = 0; r < 3; r++) { const q = ((t * 0.5 + r / 3 + n * 0.37) % 1); L.ring(x, wl + 2, kw * (0.35 + 0.4 * q), 4 + 6 * q * (0.5 + d), [1, 0.75, 0.75], 0.35 * up * (1 - q) * fade, 0.25); }
    }
  }

  // ---------------------------------------------------------------- render
  S.render = (t) => {
    const ST = S.state || SIM.at(t), GT = ST.t, [cx, cy] = shakeOf(ST);
    L.beginBG([0.66, 0.86, 0.96, 1]);
    const HV = ST.hunt && ST.hunt.on && !(ST.phase === 'fade' && ((ST.fadeKind === 'hunt' && !ST.fadeDone) || (ST.fadeKind === 'back' && ST.fadeDone)));   // a hunt on screen: its own sea
    const LOC = D.loc(HV ? D.huntLocStage(ST.hunt.on.h, ST.hunt.on.n) : ST.stage), bgOwn = 'bg_' + LOC.id, SX = ST.sailX || 0; wantBg(bgOwn);   // each location: its own backdrop (art/gen/bg_<id>.png) or the tinted default sky; SX = how far we sailed
    const BM = has(bgOwn) && window.BGMETA && BGMETA[LOC.id], HZ = BM ? Math.round(BM.hor * H) : HOR;   // own backdrops bring their horizon height and painted sea colour (tools/cut.py)
    const sailing = ST.phase === 'gap' ? Math.sin(Math.PI * Math.min(1, (GT - ST.ph0) / TU.sailT)) : 0;
    if (has(bgOwn)) { const ox = SX * 0.06, k0 = Math.floor(ox / W);                   // own backdrops drift slowly (far parallax), tiled left-right with every other copy mirrored: no seam
      for (let k = k0; k <= k0 + 1; k++) L.sprite(bgOwn, k * W - ox, 0, { w: W, h: H, flip: (k & 1) === 1 }); } else L.sprite('bg_sky', 0, 0, { w: W, h: H, u: { tint: [LOC.sky[0], LOC.sky[1], LOC.sky[2], 1] } });
    L.beginComp();
    const wOpts = { y: HZ, scroll: SX, sea: BM ? BM.sea : [0, 0, 0], seaAmt: BM ? 0.88 : 0, art: BM ? bgOwn : null, artPar: 0.06 };   // painted backdrops: their own sea slides and ripples
    L.water(t, wOpts); waveArt = wOpts.art; waveU = { u_scroll: SX, u_artPar: 0.06, u_wy: HZ, u_t: t };   // u_t: the strips' own clock (without it they froze: the big strip over a sinking hull stood still)
    const [sc, sa] = BM ? [BM.sea, 0] : LOC.sea; if (sa > 0) L.solid(0, HZ, W, H - HZ, sc, 0, 0, 0, sa);            // the location's sea colour
    waveCol = BM ? WCOL.map((v, i) => v + (Math.min(1, BM.sea[i] * 1.45 + 0.04) - v) * 0.85) : WCOL.map((v, i) => v + (sc[i] - v) * sa);   // foam around actors follows the sea colour
    if (LOC.fx === 'spores' && !L.NOFX) { lairBolt(t, HZ); krakenBg(t, HZ, SX, wOpts); }
    if (LOC.fog) { L.fog(HZ - 60, 120, [0.004, 0.03, 0.45, 0.55], [0.9, 0.93, 0.96], 3, t, 0.7); L.fog(SH.y - 40, 160, [0.005, 0.05, 0.5, 0.35], [0.9, 0.93, 0.96], 7, t, 0.7); }
    if (!BM) for (let i = 0; i < 5; i++) {                     // a few drifting cloud puffs over the default sky (painted backdrops have their own clouds; puffs on them read as stray glows) (after the water, so they do not reflect as blotches)
      const sp = 6 + 5 * L.rnd(i, 4), px = (((L.rnd(i, 1) * (W + 500) + t * sp - SX * 0.18) % (W + 500)) + (W + 500)) % (W + 500) - 250, py = 50 + L.rnd(i, 2) * 190;
      L.puff(px, py, 70 + 50 * L.rnd(i, 3), [1, 1, 1], 0.4, i * 3.1); L.puff(px + 50, py + 14, 56, [1, 1, 1], 0.3, i * 1.7); }
    if (!BM) L.glow(SUN[0], SUN[1], 240, [1, 0.93, 0.7], 0.2, 2.8);                  // the default sky's sun halo; painted backdrops bring their own sun

    const AX = ST.arenaOn && (ST.phase === 'arena' || ST.phase === 'arenaEnd') ? -70 : 0;   // the arena moves my ship a little left (drawShip does the same)
    // depth-sorted actors: monsters by waterline y, the ship at its own
    const items = ST.enemies.map((e) => ({ y: e.y, e })); items.push({ y: SH.y, ship: true }); items.sort((a, b) => a.y - b.y);
    // reflections first (upside down into reflRT), laid over the open sea here; the water strips in front of the actors sample the same picture
    // each actor is mirrored about its own sea surface and clipped to below it, so whatever has sunk under the water (a sinking ship, a dying monster) casts nothing
    G.bind(reflRT, [0, 0, 0, 0]); G.blend();
    const gl = G.gl, below = (ys) => { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, reflRT.w, Math.max(0, Math.min(reflRT.h, Math.ceil((H - ys) * reflRT.h / H)))); };
    if (!L.NOREFL) for (const it of items) {   // (low graphics: no reflections, the target stays clear)
      if (it.ship) { const ys = SH.y + cy + CUT * SHIP_K + SIM.bob(GT) * 0.5; below(ys); drawShip(ST, t, cx, cy, sailing, ys); }   // the same line as the water strip in front of the hull
      else { below(it.e.y + cy - 12); drawEnemy(it.e, ST, t, cx, cy, true); } }
    gl.disable(gl.SCISSOR_TEST);
    G.bind(L.T.comp);
    reflU = { u_ref: reflRT, u_refAmt: 0.5, u_refTint: waveCol.map((v) => (0.6 + 0.4 * v) * 0.82) };
    G.draw(L.P.refl, reflU, G.xf(0, HZ, W, H - HZ));
    let hw = 400;
    for (const it of items) {
      if (it.ship) {
        const sk = (ST.phase === 'sunk' ? GT - ST.ph0 : ST.phase === 'fade' && !ST.fadeDone && ST.fadeKind === 'sink' ? 2.8 : 0), bob = SIM.bob(GT), sinkY = L.SS(0.2, 2.4, sk) * 170;
        shipFx(ST, t, cx, cy, true); const shp = drawShip(ST, t, cx, cy, sailing); hw = shp.hw;
        const pad = shp.sinking ? 260 : 30;                       // a tilting, sinking hull reaches further out
        wave(SH.x + AX - shp.hw / 2 - pad + cx, SH.x + AX + shp.hw / 2 + pad + cx, SH.y + cy + CUT * SHIP_K + bob * 0.5, 3.6, 0.5, shp.sinking ? H : Math.max(58, shp.hullBot + 30));   // water in front of the hull (wavy edge + foam): about a third deep; a sinking ship goes fully under   // water in front of the hull (wavy edge + foam): the ship sits about a third deep
        shipFx(ST, t, cx, cy, false);                           // the rarity's particles in front of the hull
        if (sailing > 0.02) {                                   // under way: foam streaming along the waterline, a wake trailing behind
          const wl = SH.y + cy + CUT * SHIP_K + bob * 0.5;                // the visible waterline on the hull
          for (let i = 0; i < 22; i++) { const q = ((t * 1.3 + i / 22) % 1), x = SH.x + 200 * SHIP_K + cx - 640 * q;
            L.puff(x, wl + 4 + 6 * L.rnd(i, 5), 22 + 26 * q, [1, 1, 1], 0.32 * sailing * (1 - q * 0.8), i + 60); }
          for (let i = 0; i < 6; i++) { const q = ((t * 0.8 + i / 6) % 1); L.ring(SH.x - 120 * SHIP_K + cx - 420 * q, wl + 12 + 14 * q, 50 + 90 * q, 7 + 5 * q, [1, 1, 1], 0.35 * sailing * (1 - q), 0.35); }
        }
      } else drawEnemy(it.e, ST, t, cx, cy);
    }
    for (const e of ST.enemies) if (e.rival && e.dead < 0) hpBar(e.x - 80 + cx, SH.y + 14 + SIM.bob(GT) * 0.5 + cy, 160, Math.max(0, e.hp / e.hpMax), [0.95, 0.35, 0.3], [0.75, 0.12, 0.18]);   // the rival's bar, like the ship's
    // hp bars (only for damaged monsters; the boss has its own bar below)
    for (const e of ST.enemies) { const def = D.ENEMY[e.type]; if (e.dead >= 0 || def.boss || e.hp >= e.hpMax - 0.5 || e.x > W - 20) continue;
      hpBar(e.x - 34 + cx, e.y - def.h - 20 + cy, 68, e.hp / e.hpMax, [0.95, 0.3, 0.3], [0.75, 0.12, 0.18]); }
    if (ST.phase !== 'sunk' && !(ST.phase === 'fade' && !ST.fadeDone && ST.fadeKind === 'sink')) { const f = ST.hp / ST.st.hp, lo = f < 0.3; hpBar(SH.x - 80 + AX + cx, SH.y + 14 + SIM.bob(GT) * 0.5 + cy, 160, f, lo ? [1, 0.5, 0.3] : [0.45, 0.92, 0.45], lo ? [0.85, 0.2, 0.15] : [0.2, 0.7, 0.35], 11); }

    // shots in flight
    for (const sh0 of ST.shots) { const q = (GT - sh0.t0) / sh0.dur; if (q < 0 || q > 1) continue; const o = shipMz[sh0.n % 3] || [0, 0], sh = Object.assign({}, sh0, { x0: sh0.x0 + o[0], y0: sh0.y0 + o[1] }); const arc = 40 + 0.12 * Math.hypot(sh.x1 - sh.x0, sh.y1 - sh.y0);
      for (let k = 5; k >= 0; k--) { const qq = q - k * 0.035; if (qq < 0) continue; L.puff(lerp(sh.x0, sh.x1, qq) + cx, lerp(sh.y0, sh.y1, qq) - Math.sin(Math.PI * qq) * arc + cy, 7 + (5 - k) * 0.4, [0.95, 0.95, 1], 0.28 * (1 - k / 6), sh.n + k); }
      const bx = lerp(sh.x0, sh.x1, q) + cx, by = lerp(sh.y0, sh.y1, q) - Math.sin(Math.PI * q) * arc + cy, sz = sh.crit ? 30 : 22, bw = L.hsz('ball', sz);
      if (sh.crit) L.glow(bx, by, 40, [1, 0.8, 0.3], 0.8, 2.6);
      L.sprite('ball', 0, 0, { m: M.of(M.t(bx, by), M.r(q * 12)), h: sz, pivot: [bw / 2, sz / 2] }); }
    for (const sh0 of ST.eshots) { if (!sh0.ball) continue; const q = (GT - sh0.t0) / sh0.dur; if (q < 0 || q > 1) continue; const o = rivalMz ? rivalMz[sh0.n % 3] : [sh0.x0, sh0.y0], sh = Object.assign({}, sh0, { x0: o[0], y0: o[1] }), arc = 40 + 0.12 * Math.hypot(sh.x1 - sh.x0, sh.y1 - sh.y0);   // the arena rival: cannonballs from its cannons, like mine
      for (let k = 5; k >= 0; k--) { const qq = q - k * 0.035; if (qq < 0) continue; L.puff(lerp(sh.x0, sh.x1, qq) + cx, lerp(sh.y0, sh.y1, qq) - Math.sin(Math.PI * qq) * arc + cy, 7 + (5 - k) * 0.4, [0.95, 0.95, 1], 0.28 * (1 - k / 6), sh.n + k); }
      const bx = lerp(sh.x0, sh.x1, q) + cx, by = lerp(sh.y0, sh.y1, q) - Math.sin(Math.PI * q) * arc + cy, sz = sh.crit ? 30 : 22, bw = L.hsz('ball', sz);
      if (sh.crit) L.glow(bx, by, 40, [1, 0.8, 0.3], 0.8, 2.6);
      L.sprite('ball', 0, 0, { m: M.of(M.t(bx, by), M.r(-q * 12)), h: sz, pivot: [bw / 2, sz / 2] }); }
    for (const sh of ST.eshots) { if (sh.ball) continue; const q = (GT - sh.t0) / sh.dur; if (q < 0 || q > 1) continue; const x = lerp(sh.x0, sh.x1, q) + cx, y = lerp(sh.y0, sh.y1, q) - Math.sin(Math.PI * q) * 60 + cy;
      L.glow(x, y, 34, [0.5, 1, 0.55], 0.9, 2.4); L.puff(x, y, 11, [0.7, 1, 0.75], 0.7, sh.src); }

    // event FX
    for (const e of ST.events || ST.ev) { const age = GT - e.t; if (age < 0 || age > 2.6) continue;
      if (e.k === 'fire' && age < 0.7) { const o = shipMz[e.n % 3] || [0, 0], q = age / 0.14, x = e.x + o[0] + cx, y = e.y + o[1] + cy;
        if (q < 1) { L.glow(x + 6, y, 64 * (1 - 0.4 * q), [1, 0.82, 0.4], 1 - q, 2.4); L.star(x + 10, y, 34 * (1 - q * 0.5), [1, 0.95, 0.7], 1 - q); }
        for (let i = 0; i < 3; i++) L.puff(x + 18 + age * (60 + i * 26), y - age * (26 + i * 12) - i * 5, 12 + age * (34 + i * 10), [0.92, 0.92, 0.95], 0.4 * (1 - age / 0.7), e.id + i); }
      else if (e.k === 'rfire' && age < 0.7 && rivalMz) { const o = rivalMz[e.n % 3], q = age / 0.14, x = o[0] + cx, y = o[1] + cy;   // the rival's muzzle flash: smoke drifts left
        if (q < 1) { L.glow(x - 6, y, 64 * (1 - 0.4 * q), [1, 0.82, 0.4], 1 - q, 2.4); L.star(x - 10, y, 34 * (1 - q * 0.5), [1, 0.95, 0.7], 1 - q); }
        for (let i = 0; i < 3; i++) L.puff(x - 18 - age * (60 + i * 26), y - age * (26 + i * 12) - i * 5, 12 + age * (34 + i * 10), [0.92, 0.92, 0.95], 0.4 * (1 - age / 0.7), e.n + i); }
      else if (e.k === 'hit' && age < 0.9) { const q = age / 0.9, y0 = e.y - e.h * 0.45;
        if (age < 0.26) { const r = age / 0.26; L.star(e.x + cx, y0 + cy, 40 * (1 - r * 0.3), e.crit ? [1, 0.86, 0.3] : [1, 1, 1], 1 - r); L.ring(e.x + cx, y0 + cy, 20 + 46 * r, 20 + 46 * r, e.crit ? [1, 0.8, 0.3] : [1, 1, 1], 0.7 * (1 - r), 0.12); }
        const pop = 1 + 0.55 * Math.max(0, 1 - age / 0.12) * (e.crit ? 1.3 : 1), rise = 70 * (1 - (1 - q) * (1 - q)), jx = (L.rnd(e.id, 1) - 0.5) * 46;
        num(D.fmt(e.dmg) + (e.crit ? '!' : ''), e.x + jx + cx, y0 - 30 - rise + cy, (e.crit ? 46 : 30) * pop, 0.5, 1 - L.SS(0.55, 0.9, q), e.counter ? CYAN_NUM : e.crit ? {} : WHITE_NUM); }
      else if (e.k === 'splash' && age < 0.5) { const q = age / 0.5; L.ring(e.x + cx, e.y + cy, 12 + 44 * q, 5 + 14 * q, [1, 1, 1], 0.7 * (1 - q), 0.2);
        for (let i = 0; i < 5; i++) L.star(e.x + cx + (i - 2) * 11, e.y + cy - Math.sin(Math.PI * q) * (22 + i * 4), 8, [1, 1, 1], 0.9 * (1 - q)); }
      else if (e.k === 'kill') { const gx = W - 150, gy = 64;
        if (age < 0.7) { const q = age / 0.7; for (let i = 0; i < 5; i++) { const a = i * 1.257 + e.id; L.puff(e.x + cx + Math.cos(a) * 60 * q, e.y - 44 + cy + Math.sin(a) * 36 * q - 26 * q, 16 + 24 * q, [0.95, 1, 1], 0.5 * (1 - q), e.id + i); }
          L.ring(e.x + cx, e.y + cy, 30 + 90 * q, 8 + 18 * q, [1, 1, 1], 0.55 * (1 - q), 0.14); if (e.boss) L.glow(e.x + cx, e.y - 100 + cy, 300 * q, [1, 0.8, 0.5], 0.7 * (1 - q), 2.2); }
        const nc = Math.min(4, 1 + Math.floor(Math.log10(Math.max(1, e.gold)))); for (let i = 0; i < nc; i++) fly('coin', 28, e.x + cx, e.y - 40 + cy, gx, gy, age, 0.85, 90 + 30 * i, 0.04 * i, 1);
        for (let i = 0; i < Math.min(3, e.key); i++) fly('key', 36, e.x + cx, e.y - 40 + cy, W / 2 + (i - 1) * 24, H + 40, age, 0.9, 110, 0.1 + 0.07 * i, 0.5);
        for (let i = 0; i < Math.min(2, e.gem); i++) fly('gem', 30, e.x + cx, e.y - 40 + cy, gx + 70, gy, age, 0.95, 120, 0.12 + 0.08 * i, 0.3); }
      else if (e.k === 'hurt' && age < 0.9) { const q = age / 0.9, ar = ST.arenaOn && (ST.phase === 'arena' || ST.phase === 'arenaEnd'), hx = ar ? SH.x - 60 : SH.x + 120;   // the arena: where the rival's cannonball hit
        if (ar && age < 0.26) { const r = age / 0.26; L.star(hx + cx, SH.y - 70 + cy, 40 * (1 - r * 0.3), e.crit ? [1, 0.86, 0.3] : [1, 1, 1], 1 - r); L.ring(hx + cx, SH.y - 70 + cy, 20 + 46 * r, 20 + 46 * r, e.crit ? [1, 0.8, 0.3] : [1, 1, 1], 0.7 * (1 - r), 0.12); }
        num('-' + D.fmt(e.dmg) + (e.crit ? '!' : ''), hx + (L.rnd(e.id, 2) - 0.5) * 40 + cx, SH.y - 125 - 56 * q + cy, (e.crit ? 42 : 30) * (1 + 0.4 * Math.max(0, 1 - age / 0.12)), 0.5, 1 - L.SS(0.5, 0.9, q), RED_NUM); }
      else if (e.k === 'dodge' && age < 0.9) { const q = age / 0.9; num('MISS', SH.x + 96 + cx, SH.y - 125 - 50 * q + cy, 30, 0.5, 1 - L.SS(0.5, 0.9, q), CYAN_NUM); }
      else if (e.k === 'equip' && age < 0.9) { const q = age / 0.9, c = TC(e.tier); L.ring(SH.x + cx, SH.y - 70 + cy, 90 + 260 * q, 60 + 120 * q, c, 0.9 * (1 - q), 0.1); L.glow(SH.x + cx, SH.y - 90 + cy, 260 * (1 - q * 0.3), c, 0.5 * (1 - q), 2.6);
        for (let i = 0; i < 6; i++) L.star(SH.x + cx + (L.rnd(e.id, i) - 0.5) * 340, SH.y - 90 + cy - 90 * q * (0.5 + L.rnd(e.id, i + 9)), 14, c, 1 - q); }
      else if (e.k === 'levelup' && age < 1.2) { const q = age / 1.2; L.ring(SH.x + cx, SH.y - 80 + cy, 120 + 380 * q, 90 + 160 * q, [1, 0.9, 0.4], 0.9 * (1 - q), 0.08);
        for (let i = 0; i < 10; i++) { const a = i * 0.628; L.star(SH.x + cx + Math.cos(a) * (60 + 220 * q), SH.y - 80 + cy + Math.sin(a) * (40 + 100 * q), 16, [1, 0.95, 0.5], 1 - q); } }
      else if (e.k === 'clear' && age < 1.8) { const q = age / 1.8; for (let i = 0; i < 36; i++) { const x = L.rnd(i, e.id) * W, y = -30 + q * (H * 0.9) * (0.5 + L.rnd(i, 7)) + 40 * Math.sin(q * 9 + i);
          const c = [[1, 0.8, 0.3], [0.5, 0.9, 1], [1, 0.5, 0.6], [0.6, 1, 0.6]][i % 4]; L.star(x, y, 10 + 8 * L.rnd(i, 3), c, 1 - L.SS(0.7, 1, q)); } }
      else if (e.k === 'sunk' && age < 2.6) { for (let i = 0; i < 12; i++) { const q = ((age * 0.7 + L.rnd(i, 1)) % 1); L.ring(SH.x + cx - 120 + L.rnd(i, 2) * 300 + 12 * Math.sin(q * 9 + i), SH.y + cy - 60 * q - 10, 8 + 6 * L.rnd(i, 3), 8 + 6 * L.rnd(i, 3), [1, 1, 1], 0.55 * (1 - q), 0.35); } }
    }
    if (LOC.rain) {                                                                   // rain over the whole battle field + drops splashing on the sea
      G.draw(L.P.rain, { u_t: t, u_amt: LOC.rain, u_wind: -0.18 }, G.xf(0, 0, W, H));
      for (let i = 0; i < 26; i++) { const ph = (t * 1.6 + L.rnd(i, 1)) % 1, cyc = Math.floor(t * 1.6 + L.rnd(i, 1)), x = L.rnd(i, cyc + 2) * W, y = HZ + 20 + L.rnd(i, cyc + 5) * (H - HZ - 20);
        L.ring(x, y, 4 + 16 * ph, 1.5 + 4 * ph, [0.9, 0.95, 1], 0.5 * LOC.rain * (1 - ph), 0.3); }
    }
    atmos(LOC.fx, t, HZ, SX);
    L.finish(t, { bloom: [0.13, 0.11], vignette: 0.93, warm: 0.45, roll: 0.45 });
  };

  // QA hooks for <skill>/scripts/qa.mjs: states with worst-case situations (a boss on screen, a crowd, a sinking ship)
  S.QA = () => {
    const mk = (secs, f) => { const s = SIM.create(); s.auto = true; s.autoUp = true; for (let i = 0; i < secs * 120; i++) SIM.step(s); if (f) f(s); return s; };
    const boss = mk(40, (s) => { s.stage = 12; s.round = D.rounds(12); s.hp = s.st.hp * 0.4; SIM.startRound(s); for (let i = 0; i < 360; i++) SIM.step(s); });
    return { states: [['match', mk(24)], ['fight', mk(60)], ['boss', boss]], cycles: {}, sprites: {}, box: () => [0, 0, W, H] };
  };
})();
