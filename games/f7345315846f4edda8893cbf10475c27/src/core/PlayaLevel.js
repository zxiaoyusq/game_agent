// Arena · Playa: mapa enorme (240 × 180 m) de plataformas de arena y piscinas, para muchos bots.
// Inspirado en las arenas de playa de bloques: dos niveles (plataformas a 1,2 m que se suben de un salto y
// piscinas por debajo), columnas cilíndricas muy altas (alguna inclinada), muros gigantes inclinados, muro con
// ventanal, pilares y bloques escalonados junto a los muros exteriores. Sin palmeras ni efectos.
// Distribución propia, estética prototipo del juego. Simetría de media vuelta (se diseña la mitad este).
//
// Unidades: X y Z en unidades de plano (×S = metros); las ALTURAS ya van en metros (para que encajen
// con el personaje: salto ~1,5 m, peldaños 0,38 m).
//
//   ┌──────────────── muro N (40 m) · bloques escalonados ────────────────┐
//   │ ═══ PLATAFORMA NE (1,2 m) ══ ◯col  ╱muro inclinado  ▮▮ alto (9 m)◄rampa│
//   │  ▲rampa       ~~~ canal (piscina) ~~~     ▮pilar      ┊              │
//   │ ┌─┐  ═ ISLA (centro) ═  isla E ◯     ┊ carril ┊  PLATAFORMA E      │
//   │ │ │ muro con puerta    ▲rampa         ┊        ┊  ▦ bloques + rampa │
//   │ └─┘ ~~~ canal sur ~~~  ▯▯ muro con VENTANAL ▯▯    ◯ col. inclinada │
//   │ ● aparición (oeste)    ═ PLATAFORMA SE ═ ◯col  ▮pilar              │
//   └──────────────────────────────────────────────────────────────────────┘
const S = 2;
export const PLAYA_X = 60 * S;
export const PLAYA_Z = 45 * S;
export const PLAYA_WALL = 40;
export const PLAYA_SPAWN = [-54 * S, 0, -Math.PI / 2]; // oeste, sobre la plataforma, mirando al centro

const DECK = 1.2; // altura de las plataformas de arena (m)

// Caja: x/z de plano, y en metros
const B = (x0, x1, y0, y1, z0, z1, m = 'grey') => ({ p: [((x0 + x1) / 2) * S, (y0 + y1) / 2, ((z0 + z1) / 2) * S], s: [(x1 - x0) * S, y1 - y0, (z1 - z0) * S], m });
// Cilindro: diámetro de plano, alto en metros; rx = inclinación
const C = (x, z, d, h, y0 = 0, rx = 0, ry = 0, m = 'orange') => ({ cyl: true, p: [x * S, y0 + (h / 2) * Math.cos(rx), z * S], s: [d * S, h, d * S], rx, ry, m });
// Panel: centro (x, z de plano; y en m), grosor y alto en m, largo de plano
const P = (x, y, z, thick, h, len, ry = 0, rx = 0, m = 'grey') => ({ p: [x * S, y, z * S], s: [thick, h, len * S], ry, rx, m });

// Cuña que sube hacia 'toward'; huella de plano, alto y base en metros
const ROT = { '-z': 0, '+z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };
function W(x0, x1, z0, z1, h, toward, y0 = 0, m = 'orange') {
  const alongX = toward === '+x' || toward === '-x';
  const w = (alongX ? z1 - z0 : x1 - x0) * S, d = (alongX ? x1 - x0 : z1 - z0) * S;
  return { wedge: true, p: [((x0 + x1) / 2) * S, y0 + h / 2, ((z0 + z1) / 2) * S], s: [w, h, d], ry: ROT[toward], m };
}

function rotate(b, k) {
  const t = (k * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t);
  const [x, y, z] = b.p;
  return { ...b, p: [x * c + z * s, y, -x * s + z * c], ry: (b.ry ?? 0) + t };
}

// Mitad este (se repite girada 180°)
function half() {
  const D = DECK;
  return [
    // ---- Plataformas de arena (1,2 m) ----
    B(10, 60, 0, D, -45, -22), // noreste
    B(44, 60, 0, D, -22, 18), // este
    B(18, 36, 0, D, -6, 10), // isla este
    B(10, 40, 0, D, 28, 45), // sureste
    B(-10, 10, 0, D, -12, 0), // media isla central (la otra mitad sale al girar)

    // Rampas suaves de la piscina a las plataformas
    W(20, 26, -22, -18, D, '-z'),
    W(24, 30, -10, -6, D, '+z'),
    W(40, 44, -2, 4, D, '+x'),
    W(14, 20, 24, 28, D, '+z'),
    W(-3, 3, 12, 16, D, '-z'),
    W(10, 14, -3, 3, D, '-x'),

    // ---- Plataforma alta (9 m) en la esquina noreste, con rampa larga ----
    B(46, 60, D, 9, -45, -32),
    W(34, 46, -40, -34, 9 - D, '+x', D),

    // ---- Bloques escalonados junto al muro norte ----
    B(20, 34, D, 14, -45, -42), B(22, 30, 14, 22, -45, -43.5), B(36, 42, D, 10, -45, -43),

    // ---- Muros gigantes inclinados ----
    P(14, 8, -30, 2, 16, 14, 0.25, 0.3),
    P(50, 7, 22, 2, 14, 10, -0.4, -0.28),

    // ---- Muro con ventanal (sobre la piscina sur) ----
    B(22, 25, 0, 12, 18, 19), B(31, 34, 0, 12, 18, 19), B(25, 31, 0, 4, 18, 19), B(25, 31, 9, 12, 18, 19),

    // ---- Pilares cuadrados ----
    B(40, 41.5, 0, 14, -13, -11.5), B(14, 15.5, 0, 12, 23, 24.5),

    // ---- Columnas cilíndricas (una inclinada) ----
    C(30, -35, 5, 26, D), C(54, -6, 4.5, 24, D), C(27, 2, 5, 22, D), C(20, 38, 4, 24, D),
    C(50, 32, 4, 26, 0, 0.3, 0.6),

    // ---- Bloques con rampa en la plataforma este ----
    B(50, 56, D, 5, 4, 12), W(46, 50, 5, 11, 5 - D, '+x', D),

    // ---- Más estructura ----
    B(36, 37, 0, 10, -20, -8), // muro alto junto al carril
    P(4, 6, 24, 2, 12, 10, 0.9, 0.25), // muro inclinado sobre la piscina sur
    // Segundo muro con ventanal (en la plataforma este, mirando al carril)
    B(44, 45, D, 12, -18, -14), B(44, 45, D, 12, -8, -4), B(44, 45, D, 4, -14, -8), B(44, 45, 9, 12, -14, -8),
    B(14, 26, D, 12, 42, 45), B(16, 22, 12, 18, 43.5, 45), // bloques escalonados en el muro sur
    B(30, 33, 0, 3, -16, -13, 'orange'), B(33, 35, 0, 1.5, -16, -14, 'orange'), // cubos en la piscina
    B(6, 7.5, 0, 14, -40, -38.5), // pilar

    // ---- Coberturas ----
    B(10, 18, D, D + 1, -22.6, -22), // murete en el borde de la plataforma
    B(28, 32, D, D + 0.15, -30, -27, 'orange'), // losa
    B(36, 38, 0, 1.1, 14, 16, 'orange'), B(36, 38, 0, 2.2, 16, 18, 'orange'), // cajas
    B(-1, 1, D, 12, -10, -2), // muro central (con puerta en el medio al girar)
  ];
}

export function playaLevel() {
  const X = PLAYA_X, Z = PLAYA_Z, H = PLAYA_WALL;
  const raw = (x0, x1, y0, y1, z0, z1) => ({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0], m: 'grey' });
  const out = [
    { ...raw(-X, X, -1, 0, -Z, Z), m: 'dark' }, // suelo bajo (piscinas)
    raw(-X - 2, X + 2, -1, H, -Z - 2, -Z), raw(-X - 2, X + 2, -1, H, Z, Z + 2),
    raw(-X - 2, -X, -1, H, -Z, Z), raw(X, X + 2, -1, H, -Z, Z),
  ];
  for (const k of [0, 2]) for (const b of half()) out.push(rotate(b, k));
  return out;
}
