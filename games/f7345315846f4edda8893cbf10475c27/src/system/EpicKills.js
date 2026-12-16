import { t } from './i18n/index.js';

// Carteles épicos (el estilo del "¡AL VACÍO!") para todo: cada baja busca su frase según CÓMO ha sido
// (arma, cabeza, en el aire, estampado, congelado, de lejos, venganza...) y se suman las rachas y multibajas.
// Para no saturar: cola con prioridad y como mucho un cartel cada ~1 s (los de más nivel se cuelan).

// Frases por arma: clave de idioma (título + '.s' subtítulo)
const BY_WEAPON = {
  bate_home_run: 'w.bat', sarten_rebote: 'w.pan', guante_muelle: 'w.glove', bazuca_bolos: 'w.bowl', pato_kamikaze: 'w.duck', tridente: 'w.trident',
  francotirador_chincheta: 'w.tack', lanzalasers_prisma: 'w.laser', rayo_hielo: 'w.ice', granada_agujero_negro: 'w.hole', granada_tiempo: 'w.time',
  pistola_chicle: 'w.gum', escopeta_confeti: 'w.confetti', lanzaglobos: 'w.balloon', mina_trampolin: 'w.mine', canon_viento: 'w.wind', shurikens: 'w.shuri',
  minigun_tostadora: 'w.toast', espada_grande: 'w.sword', katana: 'w.katana', knife: 'w.knife', mazo_sismico: 'w.hammer', hoja_cinetica: 'w.blade',
  pistola_portales: 'w.portal', sniper: 'w.sniper', shotgun: 'w.shotgun', gancho_boxeo: 'w.hook',
};
// Rachas sin morir y multibajas (ventana de 3 s): clave y color
const STREAK = { 3: ['k.s3', '#7fe3ff'], 5: ['k.s5', '#ffb627'], 8: ['k.s8', '#ff5ad8'], 12: ['k.s12', '#ff3b3b'], 20: ['k.s20', '#ffffff'] };
const MULTI = { 2: ['k.m2', '#7fe3ff'], 3: ['k.m3', '#ffb627'], 4: ['k.m4', '#ff5ad8'], 5: ['k.m5', '#ff3b3b'] };
// Nivel del sonido de cada cartel: 'small' (ding suave), 'mid' (golpe + ding) o 'big' (fanfarria)
const TIER = { 'k.m4': 'big', 'k.m5': 'big', 'k.s8': 'big', 'k.s12': 'big', 'k.s20': 'big', 'k.revenge': 'big',
  'k.m2': 'mid', 'k.m3': 'mid', 'k.s3': 'mid', 'k.s5': 'mid', 'k.first': 'mid', 'k.impact': 'mid', 'k.airduel': 'mid' };
const line = (key, color, prio) => [t(key), t(key + '.s'), color, prio, TIER[key] ?? 'small'];

export class EpicKills {
  constructor({ show }) {
    this.show = show; // (title, sub, color) => void
    this.queue = [];
    this.cool = 0;
    this.streak = 0;
    this.multi = 0; this.multiT = 0;
    this.first = true;
    this.lastKiller = null;
  }

  push(title, sub, color, prio, tier = 'small') {
    this.queue.push({ title, sub, color, prio, tier });
    this.queue.sort((a, b) => b.prio - a.prio);
    if (this.queue.length > 3) this.queue.length = 3;
  }

  // Tú has eliminado a alguien. info: { victim, source, zone, airborne, frozen, dist, impact, myAir }
  kill(info) {
    this.streak++;
    this.multi = this.multiT > 0 ? this.multi + 1 : 1;
    this.multiT = 3;
    const out = [];
    if (this.first) { this.first = false; out.push(line('k.first', '#ff4d6d', 3)); }
    if (info.victim && info.victim === this.lastKiller) { this.lastKiller = null; out.push(line('k.revenge', '#ff3b3b', 6)); }
    if (this.multi >= 2) { const [k, c] = MULTI[Math.min(this.multi, 5)]; out.push(line(k, c, 5 + this.multi)); }
    if (STREAK[this.streak]) { const [k, c] = STREAK[this.streak]; out.push(line(k, c, 7)); }
    // Cómo ha sido (de más raro a más normal)
    if (info.impact) out.push(line('k.impact', '#ffb627', 2));
    else if (info.frozen) out.push(line('k.frozen', '#9fe8ff', 2));
    else if (info.myAir && info.airborne) out.push(line('k.airduel', '#7fe3ff', 3));
    else if (info.airborne) out.push(line('k.air', '#7fe3ff', 2));
    else if (info.dist > 45) out.push([`${Math.round(info.dist)} M!`, t('k.far.s'), '#ffe14d', 2, 'mid']);
    else if (info.zone === 'head') out.push(line('k.head', '#ffd23c', 1));
    else if (BY_WEAPON[info.source]) out.push(line(BY_WEAPON[info.source], '#ffe14d', 1));
    // El mejor de esta baja va a la cola; los demás (multi/racha) también si son gordos
    out.sort((a, b) => b[3] - a[3]);
    out.forEach(([a, b, c, p, tier], i) => { if (i === 0 || p >= 5) this.push(a, b, c, p, tier); });
  }

  died(killer) { this.streak = 0; this.multi = 0; this.lastKiller = killer ?? null; }

  update(dt) {
    this.multiT -= dt;
    this.cool -= dt;
    if (this.cool > 0 || !this.queue.length) return;
    const e = this.queue.shift();
    this.show(e.title, e.sub, e.color, e.tier, this.streak);
    this.cool = 1.05;
  }
}
