// Dificultad (habilidad 0..1) y personalidades de los bots.

export const DIFFICULTIES = {
  auto: { label: 'Automática', skill: null, auto: true },
  easy: { label: 'Fácil', skill: 0.15 },
  normal: { label: 'Normal', skill: 0.38 },
  hard: { label: 'Difícil', skill: 0.7 },
  insane: { label: 'Locura', skill: 0.92 },
};

// range: distancia de combate preferida (m)
// aggression: ganas de ir a por el rival · caution: tendencia a cubrirse
// flank / hold: probabilidad de flanquear o de esperar en un ángulo
// movement: cuánto se mueve al disparar · adsBias: cuánto apunta con mira · slide: saltos/slides para esquivar
export const PERSONALITIES = {
  aggressive: { label: 'Agresivo', range: [5, 14], aggression: 0.9, caution: 0.25, flank: 0.3, hold: 0.05, movement: 1.0, adsBias: 0.2, slide: 0.5 },
  tactical: { label: 'Táctico', range: [10, 22], aggression: 0.5, caution: 0.7, flank: 0.65, hold: 0.25, movement: 0.75, adsBias: 0.5, slide: 0.25 },
  marksman: { label: 'Tirador', range: [16, 34], aggression: 0.3, caution: 0.6, flank: 0.15, hold: 0.6, movement: 0.45, adsBias: 0.9, slide: 0.1 },
  reckless: { label: 'Temerario', range: [3, 10], aggression: 1, caution: 0.05, flank: 0.1, hold: 0, movement: 1.2, adsBias: 0.05, slide: 0.8 },
};

export function randomPersonality(keys = Object.keys(PERSONALITIES)) {
  const key = keys[Math.floor(Math.random() * keys.length)];
  return { key, ...PERSONALITIES[key] };
}

const lerp = (a, b, t) => a + (b - a) * t;

// Traduce la habilidad a parámetros concretos. Todo "humano": nadie tiene reacción 0 ni puntería perfecta.
export function skillParams(s) {
  return {
    value: s,
    reaction: lerp(0.6, 0.22, s), // segundos hasta empezar a apuntar tras ver al rival
    reactionJitter: lerp(0.12, 0.05, s),
    aimFreq: lerp(7, 17, s), // rapidez del "flick" (frecuencia natural del muelle)
    aimDamping: lerp(0.5, 0.78, s), // < 1 => se pasa un poco del objetivo y corrige
    maxTurn: lerp(7, 15, s), // rad/s máximos de giro
    noise: lerp(0.032, 0.0045, s), // temblor de la mira (rad)
    misplace: lerp(0.15, 0.03, s), // error inicial de colocación al detectar (rad)
    trackLag: lerp(0.24, 0.05, s), // retraso al seguir a un objetivo en movimiento (s)
    lead: lerp(0, 0.5, s), // cuánto se adelanta al movimiento del rival
    headChance: lerp(0.05, 0.45, s),
    fireTolerance: lerp(2.6, 0.95, s), // > 1 dispara aunque no esté del todo encima
    detection: lerp(0.75, 1.6, s), // velocidad para "fijarse" en el rival
    thinkInterval: lerp(0.35, 0.14, s), // cada cuánto replantea su plan
    burst: [Math.round(lerp(3, 6, s)), Math.round(lerp(7, 13, s))],
    burstPause: [lerp(0.3, 0.12, s), lerp(0.6, 0.3, s)],
    counterStrafe: lerp(0.05, 0.95, s), // se para para disparar preciso a distancia
    hearing: lerp(0.8, 1.2, s),
  };
}
