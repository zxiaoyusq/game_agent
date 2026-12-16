// Arena · Templo: mapa enorme (220 × 160 m) muy vertical, para todos contra todos con muchos bots.
// Inspirado en las arenas de bloques con templo central: muros exteriores muy altos, templo escalonado con
// túnel, mesetas con rampas, silos cilíndricos, aletas triangulares gigantes, rampas hasta lo alto de los muros,
// torre con viga voladiza y pasillos. Distribución propia y estética prototipo del juego.
// Simetría de media vuelta: se diseña la mitad este (x > 0) y se gira 180°. Norte = -Z. Suelo a y = 0.
//
//   ┌──────────────────── muro N (40 m) ─────────────────────┐
//   │ ▲aleta  ▤escalones  ◯silo        ▦▦ MESETA (2,5 m) ◯ │
//   │                      ╱panel        ◄rampa  ║borde      │
//   │                   ┌──┴──┐                  ▲rampa      │
//   │ ● aparición  ═══ túnel  TEMPLO ═══                     │
//   │                   └──┬──┘       ═══muro + rampa◄    ◄aleta
//   │                              ◯silo   TORRE ▬▬ viga     │
//   │      ════ pasillo sur (muro de 6 m) ════  ▤escalera    │
//   └────────────────────────────────────────────────────────┘
// Escala: el diseño de abajo está en unidades de plano; S las pasa a metros (×2 = 4 veces la superficie).
// Lo que tiene que encajar con el personaje NO se escala: peldaños (siempre ~0,38 m) y coberturas bajas (low).
const S = 2;
export const TEMPLO_X = 55 * S;
export const TEMPLO_Z = 40 * S;
export const TEMPLO_WALL = 40; // muros que cierran el mapa (m)
export const TEMPLO_SPAWN = [-48 * S, 0, -Math.PI / 2]; // oeste, mirando al templo

const rawBox = (x0, x1, y0, y1, z0, z1, m = 'grey') => ({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0], m });
const box = (x0, x1, y0, y1, z0, z1, m = 'grey') => rawBox(x0 * S, x1 * S, y0 * S, y1 * S, z0 * S, z1 * S, m);
// Cobertura baja: posición escalada, pero alto real en metros (h)
const low = (x0, x1, y0, h, z0, z1, m = 'grey') => rawBox(x0 * S, x1 * S, y0 * S, y0 * S + h, z0 * S, z1 * S, m);
const cyl = (x, z, d, h, m = 'orange') => ({ cyl: true, p: [x * S, (h * S) / 2, z * S], s: [d * S, h * S, d * S], m });
const panel = (x, y, z, sx, sy, sz, ry = 0, rx = 0, m = 'orange') => ({ p: [x * S, y * S, z * S], s: [sx * S, sy * S, sz * S], ry, rx, m });

// Cuña que sube hacia 'toward'. x0..x1 y z0..z1 son su huella en el suelo.
const ROT = { '-z': 0, '+z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };
function wedge(x0, x1, z0, z1, h, toward, y0 = 0, m = 'orange') {
  [x0, x1, z0, z1, h, y0] = [x0, x1, z0, z1, h, y0].map((v) => v * S);
  const alongX = toward === '+x' || toward === '-x';
  const w = alongX ? z1 - z0 : x1 - x0, d = alongX ? x1 - x0 : z1 - z0;
  return { wedge: true, p: [(x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2], s: [w, h, d], ry: ROT[toward], m };
}

// Escalera maciza que sube hacia 'toward' (peldaños de ~0,38 m: se suben andando)
function stairs(x0, x1, z0, z1, h, toward, y0 = 0, m = 'orange') {
  [x0, x1, z0, z1, h, y0] = [x0, x1, z0, z1, h, y0].map((v) => v * S);
  const n = Math.ceil(h / 0.38), r = h / n, out = [];
  const alongX = toward === '+x' || toward === '-x';
  const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, d = (a1 - a0) / n;
  const up = toward === '+x' || toward === '+z';
  for (let i = 1; i <= n; i++) {
    // El peldaño i (empezando por abajo) llega a y0 + r·i
    const k = up ? i - 1 : n - i;
    const s0 = a0 + k * d, s1 = s0 + d;
    out.push(alongX ? rawBox(s0, s1, y0, y0 + r * i, z0, z1, m) : rawBox(x0, x1, y0, y0 + r * i, s0, s1, m));
  }
  return out;
}

function rotate(b, k) {
  const t = (k * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t);
  const [x, y, z] = b.p;
  return { ...b, p: [x * c + z * s, y, -x * s + z * c], ry: (b.ry ?? 0) + t };
}

// Mitad este del mapa (se repite girada 180°)
function half() {
  return [
    // Templo: medio cuerpo bajo (el túnel pasa entre las dos mitades) y escaleras de subida
    box(-8, 8, 0, 3.2, -8, -2),
    ...stairs(2, 6, -14, -8, 3.2, '+z'),
    ...stairs(-4, -1, -8, -5.5, 2.6, '+z', 3.2),
    ...stairs(1, 3, -5.5, -3, 2, '+z', 5.8),

    // Meseta del noreste con borde bajo (y un hueco donde llega la rampa) y dos rampas
    box(30, 55, 0, 2.5, -40, -8),
    low(30, 30.6, 2.5, 1.1, -40, -26), low(30, 30.6, 2.5, 1.1, -20, -8),
    wedge(22, 30, -25.5, -20.5, 2.5, '+x'),
    wedge(40, 45, -8, 0, 2.5, '-z'),
    // Bloques escalonados junto a la meseta
    box(22, 28, 0, 1.5, -40, -34, 'orange'), box(23.5, 28, 1.5, 3, -40, -36.5, 'orange'),

    // Silos
    cyl(44, -28, 7, 13), cyl(18, -30, 5, 9), cyl(24, 22, 6, 11),

    // Aletas triangulares gigantes apoyadas en los muros exteriores
    wedge(6, 7, -40, -28, 10, '-z'),
    wedge(45, 55, 10, 11, 9, '+x'),

    // Muro de 5 m con rampa hasta arriba (se camina por encima)
    box(10, 26, 0, 5, 8, 9.5),
    wedge(14, 20, 9.5, 21.5, 5, '-z'),

    // Torre con viga voladiza y su escalera
    box(34, 40, 0, 7, 24, 30),
    box(26, 40, 7, 8, 26, 28, 'orange'),
    ...stairs(23.8, 34, 30, 32, 7, '+x'),

    // Pasillo sur: muro de 6 m paralelo al exterior, con escalones de cobertura dentro
    box(4, 30, 0, 6, 33, 34),
    low(12, 14, 0, 1.2, 36, 40, 'orange'), low(20, 22, 0, 0.8, 34, 37, 'orange'),

    // Bloque alto (6 m) con rampa larga: puesto de francotirador sobre el centro
    box(-2, 4, 0, 6, -30, -24),
    wedge(-2, 4, -24, -14, 6, '-z'),
    // Gradas escalonadas junto al templo
    box(10, 16, 0, 1.5, -16, -12, 'orange'), box(11.5, 16, 1.5, 3, -16, -13.5, 'orange'),
    // Panel alto inclinado junto a la rampa de la meseta
    panel(25, 3, -13, 0.8, 6, 5, 0.3, 0.2, 'grey'),

    // Paneles sueltos inclinados y muros bajos
    panel(16, 2, -12, 0.6, 4, 7, 0.5),
    panel(34, 2, 2, 0.6, 4, 6, -0.6),
    low(14, 20, 0, 1.2, -4, -3.4), low(26, 27, 0, 1.2, -2, 6),
  ];
}

export function temploLevel() {
  const X = TEMPLO_X, Z = TEMPLO_Z, H = TEMPLO_WALL;
  const out = [
    rawBox(-X, X, -1, 0, -Z, Z),
    rawBox(-X - 2, X + 2, -1, H, -Z - 2, -Z), rawBox(-X - 2, X + 2, -1, H, Z, Z + 2),
    rawBox(-X - 2, -X, -1, H, -Z, Z), rawBox(X, X + 2, -1, H, -Z, Z),
    // Templo: dintel del túnel, pisos superiores y chimenea
    box(-8, 8, 3.2, 3.8, -2, 2),
    box(-5.5, 5.5, 3.2, 5.8, -5.5, 5.5),
    box(-3, 3, 5.8, 7.8, -3, 3),
    box(-1, 1, 7.8, 11, -1, 1, 'orange'),
  ];
  for (const k of [0, 2]) for (const b of half()) out.push(rotate(b, k));
  return out;
}
