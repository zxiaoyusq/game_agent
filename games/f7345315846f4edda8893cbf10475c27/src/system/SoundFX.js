import { Settings } from './Settings.js';

// Volumen y panorámica (-1 izquierda .. 1 derecha) de un sonido en 'pos' para quien escucha (de Rivals)
export function spatial(listener, pos, refDist = 9) {
  const dx = pos.x - listener.position.x, dz = pos.z - listener.position.z;
  const dist = Math.hypot(dx, dz);
  const volume = Math.min(1, refDist / Math.max(dist, 1));
  if (dist < 0.5) return { volume, pan: 0 };
  const rx = Math.cos(listener.yaw), rz = -Math.sin(listener.yaw);
  return { volume, pan: ((dx * rx + dz * rz) / dist) * 0.85 };
}

// Efectos de sonido con WebAudio (versión reducida del de Rivals Shooter).
// Si hay archivo (assets/audio/sfx + manifest.json) se usa una de sus variaciones al azar con un ligero
// cambio de tono; si no, se sintetiza un sonido parecido.
// Cadena: efectos (master) -> volumen de efectos -> salida;  música -> volumen de música -> salida.

// Volumen de cada sonido en la mezcla (los archivos vienen normalizados al mismo pico)
const MIX = {
  rifle_shot: 0.5, smg_shot: 0.42, pistol_shot: 0.48, revolver_shot: 0.6, shotgun_shot: 0.65, sniper_shot: 0.72,
  shotgun_pump: 0.38, sniper_bolt: 0.4, shell_drop: 0.14,
  knife_swing: 0.45, katana_swing: 0.5,
  reload_rifle: 0.42, reload_pistol: 0.45, reload_shotgun_shell: 0.4, reload_sniper: 0.42,
  empty_click: 0.4, equip: 0.3, scope_in: 0.35, scope_out: 0.3,
  bullet_impact: 0.28, land: 0.32, land_hard: 0.5, hit: 0.38, headshot: 0.5, kill: 0.62,
  // Arsenal cartoon (Sonidos DummySmash)
  bat_hit: 0.62, homerun: 0.75, pan_clong: 0.55, punch: 0.55, splat: 0.55, pop: 0.45, boing: 0.5, quack: 0.45,
  boom: 0.75, thud: 0.45, slam: 0.8, hook_fire: 0.45, hook_hit: 0.5, hook_pull: 0.4, whoosh: 0.32,
  portal_open: 0.4, portal_pass: 0.4, blackhole_suck: 0.55, laser_loop: 0.3, gravity_hold: 0.3, freeze: 0.45,
  shatter: 0.5, strike: 0.6, bowling_roll: 0.35, stab_wall: 0.5, shuriken: 0.4, confetti: 0.45, toaster: 0.35,
  minigun_spin: 0.4, gum: 0.45, wind: 0.5, gas: 0.35, time_slow: 0.5, glue: 0.45, inflate: 0.4, charge: 0.35,
  dash: 0.45, coin: 0.4, combo: 0.32, epic: 0.45, ui_click: 0.3, unlock: 0.5, backrooms_hum: 0.12, step: 0.18,
};
// Cuántas copias del mismo sonido pueden sonar a la vez (las más viejas se cortan)
const VOICES = { smg_shot: 6, rifle_shot: 6, bullet_impact: 4, shell_drop: 3, hit: 3, laser_loop: 1, gravity_hold: 1, minigun_spin: 1, charge: 1, bowling_roll: 2, splat: 6, pop: 6, thud: 4 };
const GUN_SAMPLE = { rifle: 'rifle_shot', smg: 'smg_shot', pistol: 'pistol_shot', revolver: 'revolver_shot', shotgun: 'shotgun_shot', sniper: 'sniper_shot' };
const SFX_DIR = 'assets/audio/sfx/';
const MAIN_VOLUME = 0.8;

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.samples = {}; // nombre -> [{ buffer, offset }]
    this.voices = {}; // nombre -> fuentes sonando
    this.reloadVoices = [];
    this.lastPlay = {};
    this.onUnlock = null;
    Settings.onChange(() => this.applyVolumes());
  }

  // Debe llamarse desde un gesto del usuario (un clic): los navegadores no dejan sonar audio antes
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.mainGain = ctx.createGain();
      this.mainGain.gain.value = MAIN_VOLUME;
      this.mainGain.connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.connect(this.mainGain);
      this.musicGain = ctx.createGain();
      this.musicGain.connect(this.mainGain);
      this.master = ctx.createGain(); // entrada de todos los efectos
      this.master.gain.value = 0.5;
      this.master.connect(this.sfxGain);

      // Reverberación: respuesta al impulso sintética (ruido que se apaga)
      this.reverb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.3);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
      }
      this.reverb.buffer = ir;
      this.reverbIn = ctx.createGain();
      this.reverbIn.gain.value = 0.28;
      this.reverbIn.connect(this.reverb).connect(this.master);

      const nlen = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < nlen; i++) data[i] = Math.random() * 2 - 1;
      this.applyVolumes();
      this.loadSamples();
    }
    // iOS: un sonido mudo dentro del gesto despierta el audio (también tras una interrupción)
    try { const b = this.ctx.createBufferSource(); b.buffer = this.ctx.createBuffer(1, 1, 22050); b.connect(this.ctx.destination); b.start(0); } catch { /* nada */ }
    if (this.ctx.state !== 'running') this.ctx.resume().then(() => this.onUnlock?.()).catch(() => {});
    else this.onUnlock?.();
  }

  get ready() {
    return this.ctx && this.ctx.state === 'running';
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(Settings.get('sfx'), t, 0.05);
    this.musicGain.gain.setTargetAtTime(Settings.get('music') * 0.5, t, 0.05);
  }

  // Carga todas las variaciones del manifiesto ({ nombre: cantidad }). Se mide dónde empieza
  // de verdad cada sonido (el MP3 trae un pequeño relleno inicial): así suena al instante.
  async loadSamples() {
    let manifest;
    try {
      manifest = await (await fetch(`${SFX_DIR}manifest.json`)).json();
    } catch { return; } // sin archivos: todo sintetizado
    await Promise.all(Object.entries(manifest).map(([name, n]) => this.loadSample(name, n)));
  }

  loadSample(name, count) {
    const jobs = [];
    for (let i = 1; i <= count; i++) {
      jobs.push(fetch(`${SFX_DIR}${name}_${i}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((data) => this.ctx.decodeAudioData(data))
        .then((buffer) => {
          const d = buffer.getChannelData(0);
          const lim = Math.min(d.length, Math.floor(buffer.sampleRate * 0.12));
          let first = 0;
          while (first < lim && Math.abs(d[first]) < 0.004) first++;
          if (first >= lim) first = 0;
          (this.samples[name] ??= []).push({ buffer, offset: Math.max(0, first - 20) / buffer.sampleRate });
        })
        .catch(() => {}));
    }
    return Promise.all(jobs);
  }

  has(name) {
    return !!this.samples[name]?.length;
  }

  // Reproduce una variación al azar. Devuelve la fuente (o null si no hay archivo, para sintetizar).
  play(name, { volume = 1, pan = 0, pitch = 0.04, rate = 1, reverb = 0, delay = 0, gap = 0 } = {}) {
    if (!this.ready) return null;
    const list = this.samples[name];
    if (!list?.length) return null;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    if (gap && t - (this.lastPlay[name] ?? -9) < gap) return null; // evita que una ráfaga sature
    this.lastPlay[name] = t;
    // Nunca la misma variación dos veces seguidas
    let k = Math.floor(Math.random() * list.length);
    if (list.length > 1 && k === this.voices[`${name}#last`]) k = (k + 1) % list.length;
    this.voices[`${name}#last`] = k;
    const { buffer, offset } = list[k];

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * pitch);
    const g = ctx.createGain();
    g.gain.value = Math.max(0.0001, volume * (MIX[name] ?? 0.5));
    src.connect(g).connect(this.out(pan));
    if (reverb) this.send(g, reverb);
    src.start(t, offset);

    // Límite de voces simultáneas por sonido
    const active = (this.voices[name] ??= []);
    active.push(src);
    src.onended = () => { const i = active.indexOf(src); if (i >= 0) active.splice(i, 1); };
    const max = VOICES[name] ?? 4;
    while (active.length > max) { try { active.shift().stop(); } catch { /* ya parada */ } }
    return src;
  }

  // Envía parte de un sonido a la reverberación
  send(node, amount) {
    const g = this.ctx.createGain();
    g.gain.value = amount;
    node.connect(g).connect(this.reverbIn);
  }

  // Salida con panorámica opcional
  out(pan) {
    if (!pan || !this.ctx.createStereoPanner) return this.master;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.master);
    return p;
  }

  noiseBurst({ duration, type = 'lowpass', freq, freqEnd, q = 1, gain, delay = 0, reverb = 0 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + duration);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(f).connect(g).connect(this.master);
    if (reverb) this.send(g, reverb);
    src.start(t, Math.random() * 0.5, duration + 0.05);
  }

  tone({ type = 'sine', freq, freqEnd, duration, gain, delay = 0 }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  click(delay = 0, gain = 0.3) {
    this.noiseBurst({ duration: 0.03, type: 'highpass', freq: 2500, gain, delay });
  }

  // Disparo del jugador (con su mecánica: corredera, cerrojo y casquillos)
  // volume < 1 y pan para disparos de los bots (según dónde suenan)
  shot(id, volume = 1, pan = 0) {
    if (!this.ready || volume < 0.03) return;
    const sample = GUN_SAMPLE[id];
    if (volume < 0.95) { if (sample) this.play(sample, { volume, pan, reverb: 0.3 }); return; }
    if (sample && this.play(sample, { reverb: 0.12 })) {
      if (id === 'shotgun') this.play('shotgun_pump', { delay: 0.38 });
      if (id === 'sniper') this.play('sniper_bolt', { delay: 0.5 });
      if (id !== 'shotgun' && id !== 'revolver' && Math.random() < 0.6) {
        this.play('shell_drop', { delay: 0.32 + Math.random() * 0.2, gap: 0.12, pitch: 0.1 });
      }
      return;
    }
    // Respaldo sintetizado
    const n = (o) => this.noiseBurst({ reverb: 0.35, ...o });
    if (id === 'shotgun' || id === 'sniper' || id === 'revolver') {
      n({ duration: 0.35, freq: 2600, freqEnd: 200, gain: 0.9 });
      this.tone({ freq: 95, freqEnd: 32, duration: 0.3, gain: 0.8 });
    } else {
      n({ duration: 0.14, freq: 4200, freqEnd: 600, gain: 0.65 });
      this.tone({ type: 'triangle', freq: 180, freqEnd: 50, duration: 0.12, gain: 0.5 });
    }
  }

  // Bala o golpe contra una pared, suelo u objeto
  // Casquillo rebotando en el suelo: "tin" metálico agudo
  tink(volume = 1) {
    if (!this.ready) return;
    const f = 3200 + Math.random() * 1400;
    this.tone({ type: 'sine', freq: f, freqEnd: f * 0.92, duration: 0.07, gain: 0.05 * volume });
    this.tone({ type: 'triangle', freq: f * 1.5, duration: 0.04, gain: 0.025 * volume, delay: 0.005 });
  }

  impact(volume = 1) {
    if (!this.ready) return;
    if (!this.play('bullet_impact', { volume, gap: 0.04, pitch: 0.1 })) {
      this.tone({ freq: 180, freqEnd: 70, duration: 0.08, gain: 0.3 * volume });
    }
  }

  // Acierto en un personaje (en la cabeza, con un "ding" metálico encima)
  hit(head) {
    if (!this.ready) return;
    if (head) {
      this.tone({ type: 'sine', freq: 2093, duration: 0.2, gain: 0.13 });
      this.tone({ type: 'sine', freq: 3136, duration: 0.24, gain: 0.07, delay: 0.015 });
    }
    if (this.play(head ? 'headshot' : 'hit', { gap: head ? 0.03 : 0.045, pitch: 0.03 })) return;
    this.tone({ freq: head ? 1900 : 1300, duration: 0.06, gain: 0.22 });
  }

  // Baja: si encadenas varias seguidas el sonido va subiendo de tono
  kill() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.killChain = now - (this.lastKill ?? -9) < 4 ? Math.min((this.killChain ?? 0) + 1, 4) : 0;
    this.lastKill = now;
    if (this.play('kill', { rate: 1 + this.killChain * 0.06, pitch: 0.01 })) return;
    this.tone({ type: 'triangle', freq: 880, duration: 0.1, gain: 0.3, delay: 0.05 });
    this.tone({ type: 'triangle', freq: 1320, duration: 0.18, gain: 0.3, delay: 0.13 });
  }

  // Mira telescópica
  scope(on) {
    if (!this.play(on ? 'scope_in' : 'scope_out', { pitch: 0.02 }) && on) this.click(0, 0.12);
  }

  land(hard) {
    this.play(hard ? 'land_hard' : 'land', { pitch: 0.06, gap: 0.1 });
  }

  // Recarga según el arma: id del arma, duración de la recarga y balas que faltan
  reloadStart(id = 'rifle', time = 1.8, missing = 1) {
    if (!this.ready) return;
    this.stopReload();
    const keep = (src) => { if (src) this.reloadVoices.push(src); return src; };
    let ok = false;
    if (id === 'rifle' || id === 'smg') ok = keep(this.play('reload_rifle', { rate: id === 'smg' ? 1.08 : 1, pitch: 0.02 }));
    else if (id === 'pistol' || id === 'revolver') ok = keep(this.play('reload_pistol', { rate: id === 'revolver' ? 0.9 : 1 }));
    else if (id === 'sniper') ok = keep(this.play('reload_sniper'));
    else if (id === 'shotgun' && this.has('reload_shotgun_shell')) {
      // Un cartucho tras otro durante la recarga
      const shells = Math.max(1, Math.min(missing, Math.floor((time - 0.5) / 0.32)));
      for (let i = 0; i < shells; i++) keep(this.play('reload_shotgun_shell', { delay: 0.15 + i * ((time - 0.55) / shells), pitch: 0.06 }));
      ok = true;
    }
    if (ok) return;
    this.click(0, 0.3);
    this.click(0.25, 0.2);
  }

  stopReload() {
    for (const src of this.reloadVoices) { try { src.stop(); } catch { /* ya parada */ } }
    this.reloadVoices = [];
  }

  reloadEnd(id = 'rifle') {
    if (!this.ready) return;
    this.reloadVoices = [];
    if (id === 'shotgun' && this.play('shotgun_pump')) return;
    if (id === 'sniper' && this.play('sniper_bolt')) return;
    if ((id === 'pistol' || id === 'revolver') && this.play('equip', { volume: 0.8, rate: 1.15 })) return;
    if ((id === 'rifle' || id === 'smg') && this.has('reload_rifle')) return; // el archivo ya incluye el final
    this.click(0, 0.35);
  }

  empty() {
    if (this.ready && !this.play('empty_click')) this.click(0, 0.4);
  }

  equip() {
    if (this.ready && !this.play('equip', { pitch: 0.05 })) this.click(0, 0.2);
  }

  // Tajo de arma blanca: katana o cuchillo
  swing(id = 'knife') {
    if (!this.ready) return;
    if (this.play(id === 'katana' ? 'katana_swing' : 'knife_swing', { pitch: 0.07 })) return;
    this.noiseBurst({ duration: 0.18, type: 'bandpass', freq: 900, freqEnd: 3500, q: 1.5, gain: 0.35 });
  }

  // ---------- ARSENAL: sonidos sintetizados (cartoon) ----------
  // Mazo contra el suelo: golpe grave + crujido (más bestia con METEORITO)
  slam(meteor = false) {
    if (!this.ready) return;
    if (this.play('slam', { rate: meteor ? 0.85 : 1, reverb: 0.2 })) return;
    this.tone({ freq: meteor ? 70 : 95, freqEnd: 28, duration: 0.6, gain: 0.9 });
    this.noiseBurst({ duration: 0.45, freq: 1800, freqEnd: 120, gain: 0.8, reverb: 0.5 });
    this.noiseBurst({ duration: 0.12, type: 'highpass', freq: 2500, gain: 0.3, delay: 0.02 });
    if (meteor) this.tone({ type: 'sawtooth', freq: 220, freqEnd: 40, duration: 0.8, gain: 0.25, delay: 0.03 });
  }

  // Ráfaga de aire
  whoosh(volume = 1) {
    if (this.play('whoosh', { volume, pitch: 0.08, gap: 0.05 })) return;
    this.noiseBurst({ duration: 0.45, type: 'bandpass', freq: 400, freqEnd: 2400, q: 0.8, gain: 0.55 * volume });
  }

  // Muelle del gancho
  hookFire() {
    if (this.play('hook_fire')) return;
    this.tone({ type: 'square', freq: 180, freqEnd: 720, duration: 0.18, gain: 0.12 });
    this.noiseBurst({ duration: 0.1, type: 'highpass', freq: 3000, gain: 0.15 });
  }

  // Puñetazo / bate: "tok" seco con cuerpo
  punch(volume = 1) {
    if (this.play('punch', { volume, pitch: 0.06, gap: 0.03 })) return;
    this.tone({ type: 'triangle', freq: 260, freqEnd: 90, duration: 0.14, gain: 0.55 * volume });
    this.noiseBurst({ duration: 0.08, freq: 3000, freqEnd: 600, gain: 0.5 * volume });
  }

  // ¡Pop! del chicle (y el disparo, más flojito)
  pop(volume = 1) {
    if (this.play('pop', { volume, pitch: 0.08, gap: 0.02 })) return;
    this.tone({ type: 'sine', freq: 900, freqEnd: 180, duration: 0.12, gain: 0.5 * volume });
    this.noiseBurst({ duration: 0.06, type: 'highpass', freq: 2000, gain: 0.35 * volume });
  }

  splat() {
    if (this.play('splat', { pitch: 0.08, gap: 0.02 })) return;
    this.noiseBurst({ duration: 0.15, type: 'lowpass', freq: 900, freqEnd: 200, gain: 0.45 });
    this.tone({ freq: 140, freqEnd: 70, duration: 0.12, gain: 0.25 });
  }

  // Portal: barrido de ciencia ficción (naranja sube, azul baja)
  portal(up = true, volume = 1) {
    if (this.play(up ? 'portal_open' : 'portal_pass', { volume, pitch: 0.05 })) return;
    this.tone({ type: 'sine', freq: up ? 300 : 1200, freqEnd: up ? 1200 : 300, duration: 0.25, gain: 0.22 * volume });
    this.tone({ type: 'triangle', freq: up ? 450 : 1800, freqEnd: up ? 1800 : 450, duration: 0.25, gain: 0.1 * volume, delay: 0.03 });
  }

  // Agujero negro: succión que sube y sube
  suck() {
    if (this.play('blackhole_suck')) return;
    this.tone({ type: 'sawtooth', freq: 60, freqEnd: 420, duration: 2, gain: 0.18 });
    this.noiseBurst({ duration: 2, type: 'bandpass', freq: 200, freqEnd: 3000, q: 2, gain: 0.3 });
  }

  boom() {
    if (this.play('boom', { reverb: 0.25, pitch: 0.05 })) return;
    this.tone({ freq: 80, freqEnd: 25, duration: 0.9, gain: 1 });
    this.noiseBurst({ duration: 0.8, freq: 2400, freqEnd: 80, gain: 0.9, reverb: 0.6 });
  }

  thunk() {
    if (this.play('thud', { pitch: 0.06, gap: 0.04 })) return;
    this.tone({ freq: 180, freqEnd: 70, duration: 0.08, gain: 0.35 });
    this.noiseBurst({ duration: 0.06, freq: 1500, gain: 0.3 });
  }

  // HOME RUN: "¡tok!" de madera y fanfarria ascendente
  homerun() {
    if (this.play('homerun', { pitch: 0.02 })) return;
    this.punch(1.3);
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'square', freq: f, duration: 0.16, gain: 0.12, delay: 0.1 + i * 0.09 }));
  }

  // Carga del bate (zumbido que sube)
  charge(frac) {
    if (!this.ready) return;
    // el archivo suena una vez al empezar a cargar (dura lo que tarda en cargarse el bate)
    if (this.has('charge')) { if (frac < 0.06 && !this.voices.charge?.length) this.play('charge', { pitch: 0 }); return; }
    this.tone({ type: 'triangle', freq: 300 + frac * 700, duration: 0.07, gain: 0.06 });
  }

  // Combo: cada nivel suena más agudo
  combo(level = 1) {
    if (this.play('combo', { rate: Math.pow(1.06, Math.min(level, 10)), pitch: 0 })) return;
    const base = 660 * Math.pow(1.12, Math.min(level, 8));
    this.tone({ type: 'square', freq: base, duration: 0.09, gain: 0.1 });
    this.tone({ type: 'square', freq: base * 1.5, duration: 0.14, gain: 0.1, delay: 0.07 });
  }

  // Sartén: "¡CLONG!" metálico
  clong() {
    if (this.play('pan_clong', { reverb: 0.15, pitch: 0.05 })) return;
    this.tone({ type: 'triangle', freq: 1250, duration: 0.5, gain: 0.3 });
    this.tone({ type: 'sine', freq: 1870, duration: 0.6, gain: 0.18, delay: 0.005 });
    this.tone({ type: 'square', freq: 640, freqEnd: 600, duration: 0.25, gain: 0.08 });
    this.noiseBurst({ duration: 0.06, type: 'highpass', freq: 3000, gain: 0.4 });
  }

  // Pato: "¡cuac!"
  quack(volume = 1) {
    if (this.play('quack', { volume, pitch: 0.1, gap: 0.05 })) return;
    this.tone({ type: 'sawtooth', freq: 520, freqEnd: 330, duration: 0.16, gain: 0.16 * volume });
    this.tone({ type: 'square', freq: 780, freqEnd: 420, duration: 0.12, gain: 0.06 * volume, delay: 0.01 });
  }

  // Mina trampolín: muelle
  boing() {
    if (this.play('boing', { pitch: 0.05 })) return;
    this.tone({ type: 'sine', freq: 180, freqEnd: 720, duration: 0.35, gain: 0.35 });
    this.tone({ type: 'triangle', freq: 260, freqEnd: 900, duration: 0.3, gain: 0.12, delay: 0.04 });
  }

  // Rayo hielo: cristalitos
  freeze() {
    if (this.play('freeze', { pitch: 0.04 })) return;
    [2093, 2637, 3136, 3951].forEach((f, i) => this.tone({ type: 'sine', freq: f, duration: 0.25, gain: 0.07, delay: i * 0.035 }));
    this.noiseBurst({ duration: 0.3, type: 'highpass', freq: 5000, gain: 0.2 });
  }

  // Minigun girando
  spin(frac) {
    if (this.has('minigun_spin')) { if (frac < 0.08 && !this.voices.minigun_spin?.length) this.play('minigun_spin', { pitch: 0 }); return; }
    this.tone({ type: 'sawtooth', freq: 90 + frac * 140, duration: 0.06, gain: 0.05 });
  }

  // STRIKE: bolos cayendo y una fanfarria que sube de tono con cada nivel
  strike(n = 2) {
    if (!this.ready) return;
    if (this.play('strike', { pitch: 0.03 })) return;
    this.noiseBurst({ duration: 0.25, type: 'bandpass', freq: 1800, freqEnd: 600, q: 1.2, gain: 0.5 });
    const base = 392 * Math.pow(1.122, Math.min(n - 2, 10));
    [1, 1.26, 1.5, 2].forEach((m, i) => this.tone({ type: 'square', freq: base * m, duration: 0.14, gain: 0.1, delay: 0.04 + i * 0.06 }));
    this.tone({ type: 'sawtooth', freq: base / 2, freqEnd: base * 2, duration: 0.4, gain: 0.08, delay: 0.02 });
  }

  // ---------- Sonidos nuevos (solo con archivo) ----------
  batHit() { if (!this.play('bat_hit', { pitch: 0.06 })) this.punch(1.2); }
  hookHit() { if (!this.play('hook_hit', { pitch: 0.05 })) this.thunk(); }
  hookPull() { this.play('hook_pull', { pitch: 0.04 }); }
  stabWall() { if (!this.play('stab_wall', { pitch: 0.06 })) this.thunk(); }
  shatter() { if (!this.play('shatter', { pitch: 0.06 })) this.freeze(); }
  shuriken() { this.play('shuriken', { pitch: 0.08, gap: 0.03 }); }
  confetti() { this.play('confetti', { pitch: 0.05 }); }
  toaster() { this.play('toaster', { pitch: 0.08, gap: 0.08 }); }
  gum() { this.play('gum', { pitch: 0.06 }); }
  wind() { if (!this.play('wind', { pitch: 0.05 })) this.whoosh(1.2); }
  gas() { this.play('gas', { pitch: 0.04 }); }
  timeSlow() { this.play('time_slow', { pitch: 0.02 }); }
  glue() { this.play('glue', { pitch: 0.06 }); }
  inflate() { this.play('inflate', { pitch: 0.06 }); }
  dash() { if (!this.play('dash', { pitch: 0.06 })) this.whoosh(1.2); }
  rollBall() { this.play('bowling_roll', { pitch: 0.05 }); }
  coin() { this.play('coin', { pitch: 0.06, gap: 0.05 }); }
  epic() { this.play('epic', { pitch: 0.02, gap: 0.6 }); }
  // Sonido de los carteles por niveles. La fanfarria (big) descansa ~9 s: si toca antes, suena la de nivel medio.
  // El tono sube con la racha de bajas (y vuelve a su sitio al morir).
  epicSting(tier = 'big', streak = 0) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const rate = Math.pow(1.045, Math.min(streak, 8));
    if (tier === 'big' && now - (this.lastFanfare ?? -99) < 9) tier = 'mid';
    if (tier === 'big') {
      this.lastFanfare = now;
      this.duck(0.5, 0.7); // el resto baja un momento para que la fanfarria destaque sin estar tan alta
      if (!this.play('epic', { pitch: 0, rate: Math.min(rate, 1.2) })) this.combo(6);
    } else if (tier === 'mid') {
      this.play('thud', { volume: 0.55, pitch: 0.05 });
      this.play('combo', { volume: 0.8, rate: rate * 1.12, pitch: 0, delay: 0.03 });
    } else {
      this.play('combo', { volume: 0.45, rate, pitch: 0.02, gap: 0.25 });
    }
  }
  // Baja el volumen general un momento (ducking) y lo devuelve suave
  duck(level = 0.5, time = 0.6) {
    const g = this.master?.gain;
    if (!g) return;
    const t = this.ctx.currentTime, base = this.duckBase ??= g.value;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(base * level, t + 0.05);
    g.linearRampToValueAtTime(base, t + time);
  }
  uiClick() { this.play('ui_click', { pitch: 0.05, gap: 0.03 }); }
  unlockSfx() { this.play('unlock'); }
  step() { this.play('step', { pitch: 0.1, gap: 0.12 }); }
  // Bucles (láser, gravedad, zumbido de las backrooms): start devuelve la fuente para pararla luego
  loop(name, volume = 1) {
    const src = this.play(name, { volume, pitch: 0 });
    if (src) src.loop = true;
    return src;
  }

  // Muerte: el cuerpo bombea (tres "bum" que suben) antes de implotar
  pump() {
    if (!this.ready) return;
    [0, 0.13, 0.26].forEach((d, i) => this.tone({ type: 'sine', freq: 110 + i * 40, freqEnd: 60 + i * 30, duration: 0.12, gain: 0.4, delay: d }));
    this.tone({ type: 'sine', freq: 300, freqEnd: 1400, duration: 0.42, gain: 0.08, delay: 0.05 });
  }
}
