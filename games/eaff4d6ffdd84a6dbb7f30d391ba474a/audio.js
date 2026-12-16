// live/audio.js — Chest Captain sound: procedural WebAudio sfx driven by the sim event bus (S.ev) + a looping sea-shanty and sea ambience.
// No audio files at all (nothing to download). The AudioContext starts on the first tap/key (browser autoplay rules); the iOS context
// is resumed on every gesture. AUDIO.tick(S) each frame plays new events; AUDIO.duck(on) silences everything while an ad plays;
// S.sfx / S.music switch the two buses. Throttles keep rapid AUTO opens and volleys from turning into noise.
(function () {
  'use strict';
  const AU = (window.AUDIO = { played: 0, ctx: null });
  let ctx = null, master, sfxBus, musBus, noiseBuf, lastEv = -1, ducked = false, hidden = false, sfxOn = true, musOn = true, muteAll = false;
  let sched = 0, nextT = 0, step = 0, loopN = 0, sea = null;
  const last = {};
  // real sound files (e.g. from Pixabay, see SOUNDS.md) in live/sfx/<name>.mp3 replace the procedural ones; missing files are simply skipped
  const EVM = () => (window.DATA && DATA.EVENT && DATA.EVENT.music) || 'music_ev';   // the running event's own theme
  const FILES = ['shot', 'hit', 'crit', 'kill', 'coin', 'key', 'gem', 'open', 'equip', 'sell', 'levelup', 'rank', 'boss', 'sunk', 'clear', 'hurt', 'dodge', 'chestdone', 'quest', 'click', 'music', 'music2', 'music_ev', 'music_fr', 'sea',
    'splash', 'msink', 'eshot', 'bossdie', 'hunt_start', 'hunt_win', 'hunt_fail', 'tick', 'buy', 'daily', 'popup', 'page', 'error', 'thunder', 'rain', 'kraken_rise', 'autoon', 'autooff'];   // the second line: file-only (silent until a file is added, SOUNDS.md)
  const VOL = { music: 0.55, sea: 0.5, click: 0.5, coin: 0.65, hit: 0.35, eshot: 0.4, key: 0.7, open: 0.55, sell: 0.45, levelup: 0.6,   // per-file mix: frequent sounds sit lower, rare big moments higher
    crit: 0.55, kill: 0.45, splash: 0.3, msink: 0.2, hurt: 0.75, dodge: 0.45, boss: 0.6, bossdie: 0.7, clear: 0.55, sunk: 0.6, thunder: 0.55, kraken_rise: 0.25, buy: 0.95, error: 0.6 }, BUF = {};
  let filesAsked = false, musicSrc = null, evMus = false;   // evMus: in the event's worlds its own theme loops instead of the playlist
  function loadFiles() {                                                       // sound files preloaded on the loading screen (window.__sfx) are used as they are, else fetched now
    if (filesAsked) return; filesAsked = true;
    fetch('sfx/list.json?v=' + (window.__V || 0)).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((have) => { HAVE = have; for (const n of FILES.filter((x) => have.includes(x))) (window.__sfx && window.__sfx[n] ? Promise.resolve(window.__sfx[n].slice(0)) : fetch('sfx/' + n + '.mp3?v=' + (window.__V || 0)).then((r) => (r.ok ? r.arrayBuffer() : null))).then((b) => b && ctx.decodeAudioData(b)).then((buf) => {
      if (!buf) return; BUF[n] = buf; if (n === 'music' || n === 'music2' || (n === EVM() && evMus)) startMusicFile(); if (n === 'sea' && sea && sea.s) { try { sea.s.stop(); } catch (e) {} sea = null; startSea(); } }).catch(() => {}); });
  }
  function playBuf(n, vol, bus, loop) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = BUF[n]; s.loop = !!loop;
    if (loop && s.buffer.duration > 1) { s.loopStart = 0.06; s.loopEnd = s.buffer.duration - 0.06; }   // skip the mp3 encoder padding at both ends: no click / squeak at the seam
    g.gain.value = vol === undefined ? (VOL[n] || 0.8) : vol;
    s.connect(g).connect(bus || sfxBus); s.start(); return s; }
  // music files play as a playlist: music → music2 → music …; with a single file it simply loops. A second file arriving later lets the current one finish first.
  let musicIdx = Math.random() < 0.5 ? 0 : 1, musicTm = 0, HAVE = [];   // the first theme of a session is picked at random
  const XF = 3;                                                                  // seconds the two themes overlap (crossfade)
  function startMusicFile(fadeIn) {
    if (musicSrc) { if (!evMus && musicSrc.loop && BUF.music && BUF.music2) { musicSrc.loop = false; schedNext(musicSrc); } return; }
    const list = evMus && HAVE.includes(EVM()) ? [EVM()] : ['music', 'music2'].filter((n) => HAVE.includes(n)); if (!list.length) return;
    const n = list[musicIdx % list.length]; if (!BUF[n]) return;   // wait until the picked theme is decoded (its load calls back here)
    const s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime, v = VOL.music;
    s.buffer = BUF[n]; s.loop = list.length === 1; s.connect(g).connect(musBus);
    g.gain.setValueAtTime(fadeIn ? 0 : v, t); if (fadeIn) g.gain.linearRampToValueAtTime(v, t + XF);
    s.start(); s._g = g; s._t0 = t; musicSrc = s; if (!s.loop) schedNext(s);
  }
  function schedNext(s) {                                                        // shortly before the end: the next theme fades in while this one fades out
    clearTimeout(musicTm); const left = s.buffer.duration - (ctx.currentTime - s._t0) % s.buffer.duration - XF;
    musicTm = setTimeout(() => { if (musicSrc !== s) return; const t = ctx.currentTime;
      s._g.gain.cancelScheduledValues(t); s._g.gain.setValueAtTime(s._g.gain.value, t); s._g.gain.linearRampToValueAtTime(0, t + XF); try { s.stop(t + XF + 0.05); } catch (e) {}
      musicSrc = null; musicIdx++; startMusicFile(true); }, Math.max(0, left) * 1000);
  }
  function setEvMusic(on) {   // into / out of the event: the playing theme fades out, the other one fades in
    if (on === evMus) return; evMus = on; if (!ctx || !HAVE.includes(EVM())) return; clearTimeout(musicTm);
    const s = musicSrc; if (s) { const t = ctx.currentTime; s._g.gain.cancelScheduledValues(t); s._g.gain.setValueAtTime(s._g.gain.value, t); s._g.gain.linearRampToValueAtTime(0, t + XF); try { s.stop(t + XF + 0.05); } catch (e) {} musicSrc = null; }
    startMusicFile(true);
  }
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = AU.ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); sfxBus = ctx.createGain(); musBus = ctx.createGain();
    sfxBus.gain.value = 0.75; musBus.gain.value = 0.3; master.gain.value = 0.9;
    sfxBus.connect(comp); musBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    ctx.onstatechange = () => { if (!hidden && ctx.state !== 'running') setTimeout(wake, 300); };
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  // back from another app: iOS leaves the context 'interrupted' (not 'suspended') and may refuse resume() without a tap,
  // so any state other than running is resumed, retried a few times, and on a tap a silent blip re-opens the output
  function wake(tap) {
    if (!ctx || hidden || ctx.state === 'running' || ctx.state === 'closed') return;
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    if (tap) { try { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(ctx.destination); b.start(0); } catch (e) {} }
  }
  function unlock() {
    if (!ensure()) return;
    wake(true);
    if (!sched) { nextT = ctx.currentTime + 0.15; sched = setInterval(schedule, 25); }
    if (!sea) startSea();
    loadFiles(); applyGains();
  }
  ['pointerdown', 'touchend', 'keydown'].forEach((e) => addEventListener(e, unlock, { passive: true, capture: true }));

  // ---------------------------------------------------------------- building blocks
  const now = () => ctx.currentTime;
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(f, dur, o = {}) {
    const t = o.t || now(), osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t); if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + dur); if (o.detune) osc.detune.value = o.detune;
    let node = osc; if (o.lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = o.lp; osc.connect(f2); node = f2; }
    if (o.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = o.vib; l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + (o.a || 0.005) + dur + 0.1); }
    env(g, t, o.a || 0.005, o.vol || 0.2, dur); node.connect(g).connect(o.bus || sfxBus); osc.start(t); osc.stop(t + (o.a || 0.005) + dur + 0.1);
  }
  function noise(dur, o = {}) {
    const t = o.t || now(), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = o.ft || 'lowpass'; f.frequency.setValueAtTime(o.f || 1000, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur); f.Q.value = o.q || 0.8;
    env(g, t, o.a || 0.003, o.vol || 0.2, dur); s.connect(f).connect(g).connect(o.bus || sfxBus); s.start(t, Math.random() * 1.5); s.stop(t + (o.a || 0.003) + dur + 0.1);
  }
  const arp = (notes, gap, o = {}) => notes.forEach((m, i) => tone(midi(m), o.len || 0.18, Object.assign({}, o, { t: (o.t || now()) + i * gap })));
  const ok = (name, ms) => { const t = performance.now(); if (last[name] && t - last[name] < ms) return false; last[name] = t; return true; };

  // ---------------------------------------------------------------- sound effects
  const SFX = {
    shot() { noise(0.3, { f: 1100, f2: 110, vol: 0.32 }); tone(120, 0.24, { f2: 42, vol: 0.38 }); },
    hit(crit) { noise(0.07, { ft: 'highpass', f: 1800, vol: 0.12 }); tone(crit ? 990 : 330, crit ? 0.14 : 0.07, { type: 'triangle', f2: crit ? 1480 : 180, vol: crit ? 0.14 : 0.08 }); },
    kill() { tone(260, 0.16, { f2: 820, vol: 0.14 }); noise(0.3, { ft: 'bandpass', f: 600, f2: 2400, q: 3, vol: 0.14 }); },
    coin() { const t = now(); tone(midi(83), 0.06, { type: 'square', vol: 0.045, t, lp: 4000 }); tone(midi(88), 0.14, { type: 'square', vol: 0.045, t: t + 0.055, lp: 4000 }); },
    key() { arp([88, 91, 95], 0.045, { type: 'triangle', vol: 0.07, len: 0.22 }); },
    gem() { arp([91, 96, 100], 0.05, { type: 'sine', vol: 0.08, len: 0.3 }); },
    open(tier, auto) {
      const v = auto ? 0.55 : 1, t = now();
      noise(0.22, { ft: 'bandpass', f: 260, f2: 900, q: 7, vol: 0.22 * v });                        // the lid creaks
      tone(150, 0.12, { type: 'triangle', f2: 90, vol: 0.16 * v, t: t + 0.05 });
      const scale = [72, 76, 79, 84, 88, 91, 96], n = Math.min(scale.length, 2 + Math.ceil(tier / 2));
      arp(scale.slice(0, n), 0.055, { type: 'triangle', vol: 0.07 * v, len: 0.2, t: t + 0.12 });
      if (tier >= 4 && !auto) { noise(0.6, { ft: 'highpass', f: 5000, vol: 0.05, t: t + 0.2 }); arp([84, 88, 91, 96], 0.07, { type: 'sine', vol: 0.06, len: 0.5, t: t + 0.45 }); }
      if (tier >= 8 && !auto) arp([96, 100, 103, 108], 0.06, { type: 'sine', vol: 0.05, len: 0.7, t: t + 0.75 });
    },
    equip() { tone(220, 0.32, { type: 'sawtooth', f2: 880, vol: 0.05, lp: 2500 }); tone(440, 0.32, { type: 'triangle', f2: 1760, vol: 0.08, t: now() + 0.03 }); },
    sell() { SFX.coin(); setTimeout(() => ctx && SFX.coin(), 70); },
    levelup() { arp([72, 76, 79, 84, 88], 0.07, { type: 'triangle', vol: 0.1, len: 0.28 }); },
    rank() { const t = now(); arp([67, 72, 76, 79], 0.12, { type: 'sawtooth', vol: 0.06, len: 0.2, lp: 2200, t }); [72, 76, 79, 84].forEach((m) => tone(midi(m), 1.1, { type: 'triangle', vol: 0.06, a: 0.04, t: t + 0.5 })); },
    boss() { const t = now(); tone(98, 0.7, { type: 'sawtooth', lp: 500, vol: 0.18, a: 0.06, t }); tone(92.5, 0.9, { type: 'sawtooth', lp: 450, vol: 0.16, a: 0.06, t: t + 0.5 }); noise(0.6, { f: 200, vol: 0.12, t }); },
    sunk() { tone(420, 1.4, { type: 'triangle', f2: 70, vol: 0.13 }); for (let i = 0; i < 6; i++) tone(500 + i * 90, 0.08, { f2: 1400, vol: 0.05, t: now() + 0.2 + i * 0.13 }); },
    clear() { arp([72, 76, 79, 84], 0.09, { type: 'triangle', vol: 0.1, len: 0.22 }); [76, 79, 84].forEach((m) => tone(midi(m), 0.8, { type: 'sine', vol: 0.05, a: 0.03, t: now() + 0.38 })); },
    hurt() { noise(0.12, { f: 420, vol: 0.18 }); tone(140, 0.1, { f2: 70, vol: 0.13 }); },
    dodge() { noise(0.18, { ft: 'bandpass', f: 600, f2: 3000, q: 2, vol: 0.1 }); },
    chestdone() { arp([79, 84, 88, 91], 0.08, { type: 'triangle', vol: 0.09, len: 0.3 }); },
    quest() { arp([84, 88, 91], 0.07, { type: 'sine', vol: 0.09, len: 0.3 }); },
    click() { tone(1150, 0.035, { type: 'triangle', f2: 800, vol: 0.05 }); },
  };
  function play(name, ...a) {
    if (!ctx || !sfxOn || muteAll || ducked || hidden || ctx.state !== 'running') return;
    let f = name; if (name === 'hit' && a[0] && BUF.crit) f = 'crit'; if (name === 'open' && a[0] >= 4 && BUF.open_rare && !a[1]) f = 'open_rare';
    try { if (BUF[f]) playBuf(f, name === 'open' && a[1] ? 0.45 : undefined); else SFX[name](...a); AU.played++; } catch (e) {}
    if (AU.trace) AU.trace.push([Math.round(performance.now()), f, !!BUF[f]]);   // debug: which sounds played (AUDIO.trace = [])
  }
  AU.sfx = play;
  addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button') && !e.target.closest('.chest') && ok('click', 40)) play('click'); }, true);

  // ---------------------------------------------------------------- music: an 8-bar shanty in D minor, 6/8 (Dm C Bb A | Dm C A Dm), every second pass without the tune
  const EIGHTH = 60 / (74 * 3);
  const CH = [[50, 57, [62, 65, 69]], [48, 55, [60, 64, 67]], [46, 53, [58, 62, 65]], [45, 52, [57, 61, 64]], [50, 57, [62, 65, 69]], [48, 55, [60, 64, 67]], [45, 52, [57, 61, 64]], [50, 57, [62, 65, 69]]];
  const MEL = [[69, 0, 3], [74, 3, 1], [77, 4, 1], [76, 5, 1], [76, 6, 2], [74, 8, 1], [72, 9, 3], [74, 12, 2], [70, 14, 1], [65, 15, 2], [67, 17, 1], [69, 18, 3], [73, 21, 3],
    [77, 24, 2], [76, 26, 1], [74, 27, 2], [69, 29, 1], [67, 30, 2], [72, 32, 1], [76, 33, 3], [76, 36, 2], [73, 38, 1], [69, 39, 2], [73, 41, 1], [74, 42, 6]];
  const COUNTER = [[62, 0, 6], [64, 6, 6], [65, 12, 6], [61, 18, 6], [62, 24, 6], [64, 30, 6], [61, 36, 6], [62, 42, 6]];
  function schedule() {
    if (!ctx || hidden) return;
    while (nextT < ctx.currentTime + 0.15) { playStep(step, nextT); nextT += EIGHTH; step = (step + 1) % 48; if (step === 0) loopN++; }
  }
  function playStep(s, t) {
    if (!musOn || muteAll || ducked || BUF.music || HAVE.includes('music') || HAVE.includes('music2')) return;                       // a music file, when present, replaces the procedural shanty
    const bar = Math.floor(s / 6), e = s % 6, ch = CH[bar], B = musBus;
    if (e === 0) { tone(midi(ch[0] - 12), EIGHTH * 2.6, { type: 'triangle', vol: 0.32, t, bus: B, a: 0.01 }); ch[2].forEach((m, i) => tone(midi(m), EIGHTH * 5.6, { type: 'sawtooth', lp: 900, vol: 0.022, a: 0.25, detune: (i - 1) * 6, t, bus: B }));
      tone(95, 0.22, { f2: 48, vol: 0.32, t, bus: B }); }
    if (e === 3) { tone(midi(ch[1] - 12), EIGHTH * 2.4, { type: 'triangle', vol: 0.24, t, bus: B, a: 0.01 }); tone(88, 0.18, { f2: 50, vol: 0.18, t, bus: B }); }
    noise(0.05, { ft: 'highpass', f: 6500, vol: e === 0 || e === 3 ? 0.05 : 0.025, t, bus: B });
    const tune = loopN % 2 === 0 ? MEL : COUNTER;
    for (const n of tune) if (n[1] === s) tone(midi(n[0] + (tune === COUNTER ? 12 : 0)), n[2] * EIGHTH * 0.92, { type: 'triangle', vol: tune === COUNTER ? 0.07 : 0.13, a: 0.02, vib: tune === COUNTER ? 0 : 4, t, bus: B });
  }
  function startSea() {                                   // soft surf: looping filtered noise with a slow swell (or sfx/sea.mp3)
    if (BUF.sea) { sea = { s: playBuf('sea', VOL.sea, musBus, true) }; return; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = 0.05; l.frequency.value = 0.11; lg.gain.value = 0.035;
    l.connect(lg).connect(g.gain); s.connect(f).connect(g).connect(musBus); s.start(); l.start(); sea = { s, g };
  }

  // ---------------------------------------------------------------- state, ducking, events
  function applyGains() {
    if (!ctx) return; const t = ctx.currentTime, quiet = ducked || muteAll;
    master.gain.setTargetAtTime(quiet ? 0 : 0.9, t, 0.05); musBus.gain.setTargetAtTime(musOn ? 0.3 : 0, t, 0.15); sfxBus.gain.setTargetAtTime(sfxOn ? 0.75 : 0, t, 0.05);
  }
  AU.duck = (on) => { ducked = !!on; applyGains(); };
  AU.visible = (v) => { if (hidden === !v) { if (v) wake(); return; } hidden = !v; if (!ctx) return;
    if (hidden) { try { ctx.suspend(); } catch (e) {} return; }
    wake(); [250, 1000, 2500].forEach((ms) => setTimeout(wake, ms)); nextT = Math.max(nextT, ctx.currentTime + 0.1);
    if (!musicSrc && BUF.music) startMusicFile(true); };
  AU.tick = (S) => {
    if (window.DATA) setEvMusic(DATA.isEv(S.stage) && !!DATA.EVENT.music);   // an event without its own theme keeps the usual playlist
    if (AU.ambient) AU.ambient(S);
    vibOn = S.vib !== 0; const so = !!S.sfx, mo = S.music !== 0, mute = !!(window.CG && CG.muteAudio && CG.muteAudio());
    if (so !== sfxOn || mo !== musOn || mute !== muteAll) { sfxOn = so; musOn = mo; muteAll = mute; applyGains(); }
    if (lastEv < 0) { lastEv = S.evId; return; }
    for (const e of S.ev) { if (e.id <= lastEv) continue; lastEv = e.id;
      switch (e.k) {
        case 'fire': if (ok('shot', 90)) play('shot'); break;
        case 'hit': if (!e.counter && ok('hit', 45)) play('hit', e.crit); break;   // a counter-attack lands the moment the ship is struck: let the ship's own sound be heard
        case 'kill': if (e.boss && BUF.bossdie) play('bossdie'); else if (ok('kill', 60)) play('kill'); if (!e.boss && ok('msink', 120)) setTimeout(() => play('msink'), 250);
          if (ok('coin', 90)) play('coin'); if (e.key && ok('key', 120)) play('key'); if (e.gem) play('gem'); break;   // bubbles follow as the body goes under (the boss has its own long death sound)
        case 'open': if (ok('open', e.auto ? 140 : 60)) play('open', e.tier, e.auto); break;
        case 'equip': if (ok('equip', 150)) play('equip'); break;
        case 'sell': play('sell'); break;
        case 'levelup': if (ok('lvl', 300)) play('levelup'); break;
        case 'spFeed': if (ok('spf', 120)) play('key'); break;
        case 'spUp': case 'spUnlock': play('levelup'); break;
        case 'rank': play('rank'); break;
        case 'round': if (e.boss) play('boss'); break;
        case 'sunk': play('sunk'); break;
        case 'clear': play('clear'); break;
        case 'hurt': if (ok('hurt', 140)) play('hurt'); break;
        case 'dodge': play('dodge'); break;
        case 'chestdone': play('chestdone'); break;
        case 'quest': play('quest'); break;
        case 'vault': play('gem'); play('coin'); break;
        case 'splash': if (ok('splash', 120)) play('splash'); break;
        case 'eatk': if (ok('eshot', 150)) play('eshot'); break;
        case 'rfire': play('shot'); break;   // the arena rival's cannon sounds like mine
        case 'huntStart': play('hunt_start'); break;
        case 'arenaStart': play('boss'); break;                                       // the arena: a horn into the duel, the rival's ship going down, the result
        case 'rivalSunk': play('bossdie'); setTimeout(() => play('msink'), 300); break;
        case 'arenaFight': if (e.res !== 'lose') play(e.res === 'win' ? 'clear' : 'hunt_fail'); break;   // a loss already sounded when my ship sank
        case 'huntWin': play(e.sweep ? 'buy' : 'hunt_win'); break;
        case 'huntFail': if (!e.sunk) play('hunt_fail'); break;   // a sunk ship already sounded
        case 'shopBuy': play('buy'); break;
        case 'login': play('daily'); break;
      }
      buzz(e); }
  };
  // phone vibration on the big moments (Android browsers; iPhones ignore it). Off together with the sound effects.
  const VIB = { levelup: 40, spUp: [30, 40, 60], spUnlock: [40, 60, 80], rank: [40, 60, 80], sunk: [80, 50, 120], clear: [30, 40, 30], chestdone: 30, shopBuy: 20, huntWin: [40, 60, 40], login: 30, autostop: [30, 40, 30] };
  let vibT = 0, vibOn = true;
  function buzz(e) {
    if (!vibOn || hidden || !navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;   // its own switch in Settings (not tied to the sound)
    let p = VIB[e.k]; if (e.k === 'open' && !e.auto) p = 15; else if (e.k === 'kill' && e.boss) p = 50; else if (e.k === 'huntWin' && e.sweep) p = 20;
    if (!p || (e.k === 'autostop' && e.why !== 'item')) return; const now = performance.now(); if (now - vibT < 150) return; vibT = now;
    try { navigator.vibrate(p); } catch (err) {}
  }
  // the last 10 seconds of a hunt tick; looping rain on rainy locations; AUTO on / off
  let lastTick = -1, rainSrc = null, autoWas = null;
  AU.ambient = (S) => {
    const H = S.phase === 'hunt' && S.hunt && S.hunt.on, sec = H ? Math.ceil(H.left) : -1;
    if (H && sec <= 10 && sec !== lastTick && sec > 0) play('tick'); lastTick = sec;
    const wet = !!(window.DATA && DATA.loc(S.stage).rain) && S.phase !== 'hunt';
    if (wet && !rainSrc && BUF.rain && ctx && sfxOn) { try { if (AU.trace) AU.trace.push([Math.round(performance.now()), "rain", true]); rainSrc = playBuf('rain', 0.3, undefined, true); } catch (e) {} }
    else if ((!wet || !sfxOn) && rainSrc) { try { rainSrc.stop(); } catch (e) {} rainSrc = null; }
    if (autoWas !== null && autoWas !== !!S.auto) play(S.auto ? 'autoon' : 'autooff'); autoWas = !!S.auto;
  };
  AU.reset = (S) => { lastEv = S ? S.evId : -1; };
})();
