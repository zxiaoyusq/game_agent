import { Storage } from './storage.js';

// Economía de progresión: "pruébala gratis en el Laboratorio, desbloquéala en la Arena".
// - Monedas solo en partidas de verdad (no farmeando muñecos en el Lab).
// - Primeras armas baratas (se consigue una en 2-3 minutos) y luego escalones de precio.
// - Cajas aleatorias al eliminar (refuerzo de razón variable): casi siempre monedas, a veces un puñado,
//   muy rara vez un arma gratis. Así cada baja puede "dar premio" sin saturar.
const COINS_KEY = 'lab.coins', UNLOCK_KEY = 'lab.unlocked';

// De inicio: armas básicas y la equipación por defecto
export const STARTERS = new Set([
  'rifle', 'smg', 'shotgun', 'sniper', 'pistol', 'revolver', 'knife', 'katana',
  'mazo_sismico', 'francotirador_chincheta', 'gancho_boxeo', 'granada_gas', 'pistola_gravedad',
]);
const PRICES = {
  // Baratas: la primera llega rápido
  bate_home_run: 60, sarten_rebote: 60, canon_viento: 60, pistola_chicle: 60, escopeta_confeti: 60, lanzaglobos: 60, mina_trampolin: 60,
  // Medias
  guante_muelle: 150, rayo_hielo: 150, bazuca_bolos: 150, shurikens: 150, pistola_cabezona: 150,
  pistola_botas_hielo: 150, granada_tiempo: 150, granada_pegamento: 150, espada_grande: 150, minigun_tostadora: 150,
  // Las más locas
  lanzalasers_prisma: 300, pistola_portales: 300, tridente: 300, hoja_cinetica: 300,
  // legendarias de explosivos: el agujero negro y el pato ya no son de inicio
  granada_agujero_negro: 300, pato_kamikaze: 300,
};

export class Economy {
  constructor() {
    this.coins = Number(Storage.get(COINS_KEY) ?? 0) || 0;
    this.unlocked = new Set(Storage.getJSON(UNLOCK_KEY) ?? []);
    this.listeners = [];
  }

  onChange(fn) { this.listeners.push(fn); }
  emit(delta, reason) { for (const f of this.listeners) f(this.coins, delta, reason); }
  save() { Storage.set(COINS_KEY, String(this.coins)); Storage.setJSON(UNLOCK_KEY, [...this.unlocked]); }

  isUnlocked(id) { return STARTERS.has(id) || this.unlocked.has(id) || !(id in PRICES); }
  price(id) { return PRICES[id] ?? 0; }
  locked() { return Object.keys(PRICES).filter((id) => !this.isUnlocked(id)); }

  add(n, reason = '') {
    if (!n) return;
    this.coins += n;
    this.save();
    this.emit(n, reason);
  }

  buy(id) {
    if (this.isUnlocked(id)) return true;
    const p = this.price(id);
    if (this.coins < p) return false;
    this.coins -= p;
    this.unlocked.add(id);
    this.save();
    this.emit(-p, 'buy');
    return true;
  }

  unlockFree(id) { this.unlocked.add(id); this.save(); this.emit(0, 'free'); }

  // Caja al eliminar: devuelve null (nada) o { coins } / { weapon }
  rollCrate(rand = Math.random) {
    if (rand() > 0.15) return null;
    const r = rand();
    if (r < 0.05) {
      const l = this.locked();
      if (l.length) { const id = l[Math.floor(rand() * l.length)]; this.unlockFree(id); return { weapon: id }; }
    }
    const coins = r < 0.3 ? 80 + Math.floor(rand() * 70) : 20 + Math.floor(rand() * 40);
    this.add(coins, 'crate');
    return { coins };
  }
}
