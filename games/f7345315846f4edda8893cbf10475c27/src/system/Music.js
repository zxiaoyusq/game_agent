// Música de fondo (de Rivals Shooter): una lista de temas en orden aleatorio, uno tras otro, con fundidos.
// Los temas se escuchan en streaming (<audio>) y pasan por WebAudio para respetar el volumen de Música.
const TRACKS = ['headphones', 'turn_it_up', 'no_money'];
const DIR = 'assets/audio/music/';
const FADE = 0.8; // s

export class Music {
  constructor(sound) {
    this.sound = sound;
    this.playing = false;
    this.order = [];
    this.audio = null;
  }

  // Siguiente tema: baraja la lista y no repite el último al empezar una vuelta nueva
  nextTrack() {
    if (!this.order.length) {
      const last = this.current;
      this.order = [...TRACKS].sort(() => Math.random() - 0.5);
      if (this.order[0] === last && this.order.length > 1) this.order.push(this.order.shift());
    }
    this.current = this.order.shift();
    return `${DIR}${this.current}.mp3`;
  }

  setup() {
    const s = this.sound;
    if (this.audio || !s.ctx) return;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.addEventListener('ended', () => {
      this.audio.src = this.nextTrack();
      if (this.playing) this.audio.play().catch(() => {});
    });
    this.src = s.ctx.createMediaElementSource(this.audio);
    this.out = s.ctx.createGain();
    this.out.gain.value = 0;
    this.src.connect(this.out).connect(s.musicGain);
    this.audio.src = this.nextTrack();
  }

  // level: 1 en los menús; más bajo jugando para que se oigan bien los disparos
  start(level = 1) {
    const s = this.sound;
    if (!s.ready) return;
    this.setup();
    const ctx = s.ctx, g = this.out.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(level * 1.6, ctx.currentTime + FADE);
    clearTimeout(this.pauseTimer);
    if (!this.playing) {
      this.playing = true;
      this.audio.play().catch(() => {});
    }
  }

  // Fundido a silencio; se pausa al terminar y al volver sigue por donde iba
  stop() {
    if (!this.playing || !this.out) return;
    this.playing = false;
    const ctx = this.sound.ctx, g = this.out.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0, ctx.currentTime + FADE * 0.6);
    clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => { if (!this.playing) this.audio.pause(); }, FADE * 600 + 50);
  }
}
