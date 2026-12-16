import { t, weaponName, currentLang } from './i18n/index.js';

// Fuentes de daño que cuentan como otra arma (variantes) o que son combos con nombre
const SOURCE_WEAPON = {
  homerun: 'bate_home_run', return_to_sender: 'bate_home_run', meteorito: 'mazo_sismico', bomba_andante: 'pistola_chicle',
  golf_helado: 'bate_home_run', escala_grande: 'pistola_escala', escala_pequena: 'pistola_escala',
};
// Combos con nombre (DESCRIPCION_ARMAS.md). SKY SNIPE: chincheta a alguien que va por los aires.
export const NAMED_COMBOS = {
  sky_snipe: { name: 'SKY SNIPE', mult: 2 },
  return_to_sender: { name: 'RETURN TO SENDER', mult: 3 },
  meteorito: { name: 'METEORITO', mult: 4 },
  bomba_andante: { name: 'BOMBA ANDANTE', mult: 2 },
  golf_helado: { name: 'GOLF HELADO', mult: 3 },
  pulga_voladora: { name: 'PULGA VOLADORA', mult: 2 },
  strike: { name: 'STRIKE', mult: 2 },
};
const CHAIN_TIME = 4; // segundos para seguir la cadena sobre el mismo muñeco

// Regla de oro: el daño importa poco; puntúa encadenar armas DISTINTAS sobre el mismo enemigo.
// Multiplicador = nº de armas distintas en la cadena × el mejor combo con nombre conseguido.
export class ComboMeter {
  constructor(hud, sound) {
    this.hud = hud;
    this.sound = sound;
    this.chains = new Map(); // muñeco -> { weapons, last, named }
    this.score = 0;
    this.now = 0;
    this.shownT = -99;
  }

  chain(dummy) {
    let c = this.chains.get(dummy);
    if (!c || this.now - c.last > CHAIN_TIME) {
      c = { weapons: [], last: this.now, named: 1 };
      this.chains.set(dummy, c);
    }
    c.last = this.now;
    return c;
  }

  // Cada golpe (evento 'damage' de un muñeco)
  onDamage({ dummy, amount, source }) {
    if (!source) return;
    if (source === 'impact') {
      // Choques contra paredes y suelo: suman puntos a la cadena que lo lanzó
      const c = this.chains.get(dummy);
      if (c && this.now - c.last <= CHAIN_TIME) this.addPoints(amount, c);
      return;
    }
    const c = this.chain(dummy);
    const weapon = SOURCE_WEAPON[source] ?? source;
    if (!c.weapons.includes(weapon)) {
      c.weapons.push(weapon);
      if (c.weapons.length >= 2) this.sound.combo(c.weapons.length);
    }
    if (NAMED_COMBOS[source]) this.named(dummy, source);
    // PULGA VOLADORA: golpear a alguien encogido con la Pistola de Escala
    if ((dummy.sizeMult ?? 1) < 1 && !source.startsWith('escala') && !dummy.pulgaDone) {
      dummy.pulgaDone = true;
      this.named(dummy, 'pulga_voladora');
    }
    this.addPoints(Math.max(amount, 10), c);
  }

  // mult: para combos que crecen (STRIKE ×2, ×3, ×4...); color: el del cartel
  named(dummy, key, mult = null, color = '#ffb43c') {
    const combo = NAMED_COMBOS[key];
    const m = mult ?? combo.mult;
    const c = this.chain(dummy);
    c.named = Math.max(c.named, m);
    this.hud.banner(`${currentLang() === 'es' ? '¡' : ''}${t('combo.' + key)}!`, `×${m}`, color);
    this.sound.combo(6);
    this.show(c);
  }

  addPoints(amount, c) {
    const mult = c.weapons.length * c.named;
    this.score += Math.round(amount * mult);
    this.show(c);
  }

  show(c) {
    this.shownT = this.now;
    this.hud.combo(c.weapons.length * c.named, c.weapons.map((w) => weaponName(w)), this.score, t('combo.title'));
  }

  update(dt) {
    this.now += dt;
    if (this.now - this.shownT > CHAIN_TIME) this.hud.combo(0, [], this.score, t('combo.title'));
  }
}
