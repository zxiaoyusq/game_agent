// Definiciones de armas. Ángulos en radianes, tiempos en segundos, distancias en metros.
// Las de Rivals Shooter (rifle, pistola, cuchillo...) y las del ARSENAL cartoon (DESCRIPCION_ARMAS.md, v1).
// kind: 'gun' (balas instantáneas) · 'melee' (cuerpo a cuerpo) · y los especiales del arsenal:
//   'hammer' (Mazo Sísmico) · 'bat' (Bate Home Run) · 'hook' (Gancho de Boxeo) · 'gum' (Pistola de Chicle)
//   'wind' (Cañón de Viento) · 'portal' (Pistola de Portales) · 'blackhole' (Granada Agujero Negro)
// arsenal: true = modelo en assets/weapons/arsenal/<id>.glb
// stats: valores 0..1 para las barras del Arsenal
export const WEAPONS = {
  // ---------- Principales ----------
  rifle: {
    botRange: [10, 26],
    id: 'rifle', slot: 'ranged', kind: 'gun', auto: true,
    fireInterval: 0.1, damage: 24, headMult: 2, legMult: 0.8,
    falloffStart: 35, falloffEnd: 80, falloffMin: 0.7, range: 250,
    magSize: 30, reloadTime: 1.9, equipTime: 0.45,
    spread: { hip: 0.016, ads: 0.002, move: 0.022, air: 0.06, bloomPerShot: 0.006, bloomMax: 0.03 },
    recoil: { pitch: 0.011, yaw: 0.005 },
    adsFov: 0.78, adsSpeed: 0.65, moveSpeed: 1.0,

    stats: { damage: 0.45, rate: 0.75, range: 0.7, mobility: 0.6 },
  },
  smg: {
    botRange: [4, 15],
    id: 'smg', slot: 'ranged', kind: 'gun', auto: true,
    fireInterval: 0.065, damage: 15, headMult: 1.6, legMult: 0.85,
    falloffStart: 15, falloffEnd: 40, falloffMin: 0.6, range: 150,
    magSize: 35, reloadTime: 1.7, equipTime: 0.35,
    spread: { hip: 0.02, ads: 0.006, move: 0.012, air: 0.05, bloomPerShot: 0.004, bloomMax: 0.03 },
    recoil: { pitch: 0.007, yaw: 0.006 },
    adsFov: 0.85, adsSpeed: 0.8, moveSpeed: 1.08,

    stats: { damage: 0.3, rate: 1, range: 0.35, mobility: 0.85 },
  },
  shotgun: {
    botRange: [2, 9],
    id: 'shotgun', slot: 'ranged', kind: 'gun', auto: false,
    fireInterval: 0.85, damage: 13, pellets: 8, pelletSpread: 0.065, headMult: 1.5, legMult: 0.9,
    falloffStart: 6, falloffEnd: 20, falloffMin: 0.3, range: 40,
    magSize: 6, reloadTime: 2.3, equipTime: 0.45,
    spread: { hip: 0, ads: 0, move: 0.01, air: 0.02, bloomPerShot: 0, bloomMax: 0 },
    recoil: { pitch: 0.05, yaw: 0.015 },
    adsFov: 0.9, adsSpeed: 0.8, moveSpeed: 1.0,

    stats: { damage: 1, rate: 0.2, range: 0.15, mobility: 0.65 },
  },
  sniper: {
    botRange: [18, 45],
    id: 'sniper', slot: 'ranged', kind: 'gun', auto: false, scope: true,
    fireInterval: 1.25, damage: 90, oneShot: true, headMult: 2, legMult: 0.75, range: 400,
    magSize: 5, reloadTime: 2.6, equipTime: 0.55,
    spread: { hip: 0.06, ads: 0.0005, move: 0.05, air: 0.1, bloomPerShot: 0, bloomMax: 0 },
    recoil: { pitch: 0.07, yaw: 0.01 },
    adsFov: 0.3, adsSpeed: 0.55, moveSpeed: 0.92,

    stats: { damage: 0.95, rate: 0.1, range: 1, mobility: 0.4 },
  },

  // ---------- Secundarias ----------
  pistol: {
    botRange: [5, 20],
    id: 'pistol', slot: 'ranged', kind: 'gun', auto: false,
    fireInterval: 0.16, damage: 26, headMult: 2, legMult: 0.85,
    falloffStart: 25, falloffEnd: 60, falloffMin: 0.65, range: 200,
    magSize: 12, reloadTime: 1.3, equipTime: 0.3,
    spread: { hip: 0.009, ads: 0.002, move: 0.015, air: 0.05, bloomPerShot: 0.012, bloomMax: 0.03 },
    recoil: { pitch: 0.022, yaw: 0.006 },
    adsFov: 0.85, adsSpeed: 0.8, moveSpeed: 1.05,

    stats: { damage: 0.45, rate: 0.55, range: 0.5, mobility: 0.85 },
  },
  revolver: {
    botRange: [6, 22],
    id: 'revolver', slot: 'ranged', kind: 'gun', auto: false,
    fireInterval: 0.45, damage: 48, headMult: 2.1, legMult: 0.8,
    falloffStart: 30, falloffEnd: 60, falloffMin: 0.7, range: 200,
    magSize: 6, reloadTime: 2.0, equipTime: 0.35,
    spread: { hip: 0.01, ads: 0.001, move: 0.02, air: 0.06, bloomPerShot: 0.02, bloomMax: 0.04 },
    recoil: { pitch: 0.055, yaw: 0.012 },
    adsFov: 0.8, adsSpeed: 0.8, moveSpeed: 1.03,

    stats: { damage: 0.8, rate: 0.3, range: 0.6, mobility: 0.8 },
  },

  // ---------- Cuerpo a cuerpo ----------
  knife: {
    id: 'knife', slot: 'melee', kind: 'melee', auto: true,
    fireInterval: 0.55, damage: 45, range: 2.6, arc: 0.6, equipTime: 0.25, moveSpeed: 1.12,

    stats: { damage: 0.45, rate: 0.6, range: 0.1, mobility: 1 },
  },
  katana: {
    id: 'katana', slot: 'melee', kind: 'melee', auto: true,
    fireInterval: 0.75, damage: 60, range: 3.3, arc: 0.45, equipTime: 0.35, moveSpeed: 1.06,

    stats: { damage: 0.6, rate: 0.4, range: 0.15, mobility: 0.9 },
  },

  // ---------- ARSENAL: cuerpo a cuerpo ----------
  mazo_sismico: {
    id: 'mazo_sismico', slot: 'melee', kind: 'hammer', arsenal: true, auto: false,
    fireInterval: 0.9, damage: 25, range: 5, equipTime: 0.4, moveSpeed: 0.95,
    stats: { damage: 0.6, rate: 0.25, range: 0.45, mobility: 0.6 },
  },
  bate_home_run: {
    id: 'bate_home_run', slot: 'melee', kind: 'bat', arsenal: true, auto: false,
    fireInterval: 0.45, damage: 15, chargedDamage: 40, chargeTime: 1, range: 3.4, arc: 0.5, equipTime: 0.3, moveSpeed: 1.05,
    stats: { damage: 0.4, rate: 0.6, range: 0.15, mobility: 0.9 },
  },

  // ---------- ARSENAL: a distancia ----------
  francotirador_chincheta: {
    botRange: [16, 40],
    id: 'francotirador_chincheta', slot: 'ranged', kind: 'gun', arsenal: true, auto: false, scope: true, pin: true, bullet: 'tack',
    fireInterval: 1.1, damage: 100, headMult: 2, legMult: 0.75, armMult: 0.8, range: 400,
    magSize: 5, reloadTime: 2.4, equipTime: 0.5,
    spread: { hip: 0.05, ads: 0.0005, move: 0.04, air: 0.08, bloomPerShot: 0, bloomMax: 0 },
    recoil: { pitch: 0.06, yaw: 0.01 },
    adsFov: 0.3, adsSpeed: 0.55, moveSpeed: 0.92,
    stats: { damage: 1, rate: 0.12, range: 1, mobility: 0.4 },
  },

  // ---------- ARSENAL: control y físicas ----------
  gancho_boxeo: {
    id: 'gancho_boxeo', slot: 'control', kind: 'hook', arsenal: true, auto: false,
    fireInterval: 0.9, damage: 10, range: 45, speed: 75, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.15, rate: 0.35, range: 0.6, mobility: 0.85 },
  },
  // Solo en el Laboratorio: rayo fino azul que agarra a quien toca y lo sostiene en el aire mientras dispares
  pistola_gravedad: {
    id: 'pistola_gravedad', slot: 'control', kind: 'gravity', arsenal: true, labOnly: true, auto: true,
    fireInterval: 0.05, range: 40, holdMin: 3, holdMax: 12, equipTime: 0.35, moveSpeed: 0.95,
    stats: { damage: 0, rate: 1, range: 0.7, mobility: 0.8 },
  },
  pistola_chicle: {
    id: 'pistola_chicle', slot: 'control', kind: 'gum', arsenal: true, auto: false,
    fireInterval: 1.2, damage: 20, fuse: 3, radius: 6, pullRadius: 9, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.35, rate: 0.25, range: 0.45, mobility: 0.85 },
  },
  canon_viento: {
    id: 'canon_viento', slot: 'control', kind: 'wind', arsenal: true, auto: false,
    fireInterval: 0.75, damage: 0, range: 11, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.05, rate: 0.45, range: 0.35, mobility: 0.8 },
  },
  pistola_portales: {
    id: 'pistola_portales', slot: 'control', kind: 'portal', arsenal: true, auto: false,
    fireInterval: 0.35, damage: 0, range: 150, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.02, rate: 0.7, range: 1, mobility: 0.9 },
  },

  // ---------- ARSENAL: explosivas ----------
  granada_agujero_negro: {
    id: 'granada_agujero_negro', slot: 'explosive', kind: 'blackhole', arsenal: true, auto: false,
    fireInterval: 0.6, damage: 35, count: 1, recharge: 8, fuse: 1.3, radius: 14, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.8, rate: 0.1, range: 0.7, mobility: 0.9 },
  },

  // ---------- ARSENAL (resto): cuerpo a cuerpo ----------
  guante_muelle: {
    id: 'guante_muelle', slot: 'melee', kind: 'glove', arsenal: true, auto: false,
    fireInterval: 0.7, damage: 20, range: 6, equipTime: 0.3, moveSpeed: 1.05,
    stats: { damage: 0.35, rate: 0.45, range: 0.35, mobility: 1 },
  },
  sarten_rebote: {
    id: 'sarten_rebote', slot: 'melee', kind: 'pan', arsenal: true, auto: false,
    fireInterval: 0.55, damage: 15, range: 3, arc: 0.5, parry: 0.3, stun: 1, equipTime: 0.25, moveSpeed: 1.08,
    stats: { damage: 0.3, rate: 0.55, range: 0.15, mobility: 0.95 },
  },

  // ---------- ARSENAL (resto): a distancia ----------
  minigun_tostadora: {
    id: 'minigun_tostadora', slot: 'ranged', kind: 'gun', arsenal: true, auto: true, spinUp: 0.6, tracerEvery: 3,
    fireInterval: 0.05, damage: 8, headMult: 1.5, legMult: 0.8, falloffStart: 20, falloffEnd: 50, falloffMin: 0.6, range: 150,
    magSize: 120, reloadTime: 2.8, equipTime: 0.6,
    spread: { hip: 0.03, ads: 0.02, move: 0.01, air: 0.03, bloomPerShot: 0.001, bloomMax: 0.02 },
    recoil: { pitch: 0.004, yaw: 0.004 },
    adsFov: 0.92, adsSpeed: 0.7, moveSpeed: 0.6, botRange: [6, 22],
    stats: { damage: 0.3, rate: 1, range: 0.45, mobility: 0.25 },
  },
  lanzalasers_prisma: {
    id: 'lanzalasers_prisma', slot: 'ranged', kind: 'laser', arsenal: true, auto: true,
    fireInterval: 0.1, damage: 6, pierce: true, range: 60, equipTime: 0.4, moveSpeed: 0.95,
    stats: { damage: 0.5, rate: 0.9, range: 0.6, mobility: 0.75 },
  },
  escopeta_confeti: {
    id: 'escopeta_confeti', slot: 'ranged', kind: 'gun', arsenal: true, auto: false, confetti: true, knock: 11, selfPush: 11,
    fireInterval: 0.8, damage: 9, pellets: 10, pelletSpread: 0.09, headMult: 1.5, legMult: 0.9,
    falloffStart: 5, falloffEnd: 14, falloffMin: 0.3, range: 30,
    magSize: 4, reloadTime: 2.2, equipTime: 0.45,
    spread: { hip: 0, ads: 0, move: 0.01, air: 0.02, bloomPerShot: 0, bloomMax: 0 },
    recoil: { pitch: 0.07, yaw: 0.02 },
    adsFov: 0.92, adsSpeed: 0.8, moveSpeed: 1, botRange: [2, 8],
    stats: { damage: 0.9, rate: 0.2, range: 0.1, mobility: 0.7 },
  },

  // ---------- ARSENAL (resto): control y físicas ----------
  lanzaglobos: {
    id: 'lanzaglobos', slot: 'control', kind: 'balloon', arsenal: true, auto: false,
    fireInterval: 0.6, damage: 0, range: 60, duration: 7, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.02, rate: 0.55, range: 0.6, mobility: 0.9 },
  },
  // Sustituye a la Pistola de Escala: un tiro en la cabeza la hace 10 veces más grande
  pistola_cabezona: {
    id: 'pistola_cabezona', slot: 'control', kind: 'bighead', auto: false,
    // sin enfriamiento: tan rápido como hagas clic
    fireInterval: 0.03, damage: 5, range: 80, headScale: 10, duration: 8, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.05, rate: 0.6, range: 0.75, mobility: 0.9 },
  },
  // Botas de hielo: el objetivo casi no tiene rozamiento con el suelo (patina)
  pistola_botas_hielo: {
    id: 'pistola_botas_hielo', slot: 'control', kind: 'iceboots', auto: false,
    fireInterval: 0.5, damage: 0, range: 70, duration: 7, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.02, rate: 0.55, range: 0.7, mobility: 0.9 },
  },
  shurikens: {
    id: 'shurikens', slot: 'ranged', kind: 'shuriken', auto: false,
    fireInterval: 0.45, damage: 22, speed: 38, fan: 0.07, magSize: 9, reloadTime: 1.2, equipTime: 0.25, moveSpeed: 1.05,
    stats: { damage: 0.45, rate: 0.6, range: 0.5, mobility: 0.95 },
  },
  // Granadas de zona (count/recharge como el resto de explosivos)
  granada_gas: {
    id: 'granada_gas', slot: 'explosive', kind: 'zonenade', zone: 'gas', auto: false,
    fireInterval: 0.6, count: 1, recharge: 9, fuse: 1.1, radius: 4.5, duration: 7, dps: 14, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.6, rate: 0.1, range: 0.7, mobility: 0.9 },
  },
  granada_tiempo: {
    id: 'granada_tiempo', slot: 'explosive', kind: 'zonenade', zone: 'time', auto: false,
    fireInterval: 0.6, count: 1, recharge: 12, fuse: 1.1, radius: 6, duration: 6, slow: 0.08, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0, rate: 0.08, range: 0.7, mobility: 0.9 },
  },
  granada_pegamento: {
    id: 'granada_pegamento', slot: 'explosive', kind: 'zonenade', zone: 'glue', auto: false,
    fireInterval: 0.6, count: 1, recharge: 9, fuse: 1.1, radius: 4.5, duration: 5, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0, rate: 0.1, range: 0.7, mobility: 0.9 },
  },
  // Cuerpo a cuerpo nuevas
  espada_grande: {
    id: 'espada_grande', slot: 'melee', kind: 'melee', sweep: true, auto: true,
    // arc 0 = media circunferencia por delante
    fireInterval: 0.9, damage: 60, range: 4, arc: 0, equipTime: 0.45, moveSpeed: 0.9,
    stats: { damage: 0.65, rate: 0.35, range: 0.3, mobility: 0.7 },
  },
  // Se lanza: a quien le da lo mata y lo clava en la pared de detrás
  tridente: {
    id: 'tridente', slot: 'melee', kind: 'trident', auto: false,
    fireInterval: 1.2, damage: 100, speed: 62, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.6, rate: 0.45, range: 0.4, mobility: 0.85 },
  },
  hoja_cinetica: {
    id: 'hoja_cinetica', slot: 'melee', kind: 'blink', auto: false,
    fireInterval: 1.1, damage: 50, dash: 7, dashSpeed: 45, width: 1.4, equipTime: 0.3, moveSpeed: 1.05,
    stats: { damage: 0.55, rate: 0.3, range: 0.55, mobility: 1 },
  },
  rayo_hielo: {
    id: 'rayo_hielo', slot: 'control', kind: 'freeze', arsenal: true, auto: false,
    fireInterval: 0.9, damage: 5, range: 60, duration: 4, equipTime: 0.35, moveSpeed: 1,
    stats: { damage: 0.1, rate: 0.35, range: 0.6, mobility: 0.9 },
  },

  // ---------- ARSENAL (resto): explosivas y trampas ----------
  bazuca_bolos: {
    id: 'bazuca_bolos', slot: 'explosive', kind: 'bowling', arsenal: true, auto: false,
    fireInterval: 1.2, damage: 20, count: 2, recharge: 4, equipTime: 0.5, moveSpeed: 0.85,
    stats: { damage: 0.5, rate: 0.2, range: 0.6, mobility: 0.5 },
  },
  mina_trampolin: {
    id: 'mina_trampolin', slot: 'explosive', kind: 'mine', arsenal: true, auto: false,
    fireInterval: 0.5, damage: 0, count: 3, recharge: 5, range: 7, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.05, rate: 0.4, range: 0.2, mobility: 0.95 },
  },
  pato_kamikaze: {
    id: 'pato_kamikaze', slot: 'explosive', kind: 'duck', arsenal: true, auto: false,
    fireInterval: 0.8, damage: 45, count: 2, recharge: 6, radius: 5, equipTime: 0.3, moveSpeed: 1,
    stats: { damage: 0.85, rate: 0.25, range: 0.5, mobility: 0.9 },
  },
};

// Huecos (teclas 1 a 4)
export const SLOT_ORDER = ['melee', 'ranged', 'control', 'explosive'];
export const DEFAULT_LOADOUT = {
  melee: 'mazo_sismico', ranged: 'francotirador_chincheta', control: 'gancho_boxeo', explosive: 'granada_gas',
};

// Armas disponibles en cada hueco (para el Arsenal)
export const WEAPONS_BY_SLOT = SLOT_ORDER.reduce((acc, slot) => {
  acc[slot] = Object.values(WEAPONS).filter((w) => w.slot === slot).map((w) => w.id);
  return acc;
}, {});

// Munición inicial de un arma (las de cuerpo a cuerpo no tienen)
export const startAmmo = (def) => def.magSize ?? def.count ?? 0;

export const RECOIL_RECOVERY = 0.45; // rad/s que la mira vuelve sola tras dejar de disparar
export const BLOOM_DECAY = 6; // velocidad a la que desaparece la dispersión acumulada

// Daño final según zona del cuerpo y distancia (listo para cuando haya objetivos)
export function computeDamage(def, zone, distance) {
  if (def.oneShot) return 999;
  let dmg = def.damage;
  if (zone === 'head') dmg *= def.headMult ?? 1;
  else if (zone.startsWith('leg')) dmg *= def.legMult ?? 1;
  else if (zone.startsWith('arm')) dmg *= def.armMult ?? 0.8;
  if (def.falloffStart !== undefined && distance > def.falloffStart) {
    const f = Math.min((distance - def.falloffStart) / (def.falloffEnd - def.falloffStart), 1);
    dmg *= 1 - (1 - def.falloffMin) * f;
  }
  return Math.round(dmg);
}
