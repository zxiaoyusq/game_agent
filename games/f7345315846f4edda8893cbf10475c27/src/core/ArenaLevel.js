// Arena de Bloques: mapa grande (92 × 92 m) de bloques y rampas, para todos contra todos con muchos bots.
// Inspirado en las arenas de bloques de rejilla (suelo abierto, muros sueltos, cuñas apoyadas en los muros,
// sala cubierta y cajas de cobertura), con distribución propia y la estética prototipo del juego.
// Simetría de giro de 4: se diseña un cuarto (el noreste: x > 0, z < 0) y se gira 90°, 180° y 270°.
// Norte = -Z. Suelo a y = 0.
//
//            muro N (9 m)
//   ┌─────────────────────────────┐
//   │▲torre   cuña→ ▓    ▓  cuña ▲│   ▲ torre de esquina (4,5 m) con dos cuñas
//   │   ═══ muro suelto       ║   │   ═ ║ muros sueltos de 5 m
//   │  ▄ bloque+cuña   ┌─┴─┐  ║   │   ┌┴┐ sala central con 4 puertas
//   │  ▦ cajas     ◄cuña│   │cuña►  │       y una cuña por lado al techo
//   │   ║          └─┬─┘    ═══   │   ▦ pilas de cajas · ▓ cubos
//   │▼torre          ●          ▼ │   ● aparición (sur, mirando al centro)
//   └─────────────────────────────┘
export const ARENA_SIZE = 46; // medio lado interior
export const ARENA_WALL = 9;
export const ARENA_SPAWN = [0, 30, 0];

const box = (x0, x1, y0, y1, z0, z1, m = 'orange') => ({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0], m });

// Cuña que sube hacia 'toward' ('-z', '+z', '+x', '-x'). x0..x1 y z0..z1 son su huella en el suelo.
const ROT = { '-z': 0, '+z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };
function wedge(x0, x1, z0, z1, h, toward, y0 = 0, m = 'orange') {
  const alongX = toward === '+x' || toward === '-x';
  const w = alongX ? z1 - z0 : x1 - x0, d = alongX ? x1 - x0 : z1 - z0;
  return { wedge: true, p: [(x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2], s: [w, h, d], ry: ROT[toward], m };
}

// Gira una pieza k cuartos de vuelta alrededor del centro del mapa
function rotate(b, k) {
  const t = (k * Math.PI) / 2, c = Math.cos(t), s = Math.sin(t);
  const [x, y, z] = b.p;
  return { ...b, p: [x * c + z * s, y, -x * s + z * c], ry: (b.ry ?? 0) + t };
}

// Un cuarto del mapa (noreste)
function quarter() {
  return [
    // Torre de esquina con dos cuñas apoyadas en los muros
    box(34, 46, 0, 4.5, -46, -34),
    wedge(40, 46, -34, -20, 4.5, '-z'),
    wedge(20, 34, -46, -40, 4.5, '+x'),
    // Muros sueltos que forman pasillos
    box(12, 28, 0, 5, -24.5, -23.5, 'grey'),
    box(31.5, 32.5, 0, 5, -18, -4, 'grey'),
    box(10, 12, 0, 7, -21, -19, 'grey'), // pilar
    // Cubo grande
    box(19.5, 24.5, 0, 5, -36.5, -31.5, 'grey'),
    // Bloque elevado con su cuña
    box(8, 13, 0, 3, -38, -30),
    wedge(1, 8, -37.5, -30.5, 3, '+x'),
    // Cajas y muros bajos de cobertura
    box(15.2, 16.8, 0, 1.6, -12.8, -11.2), box(16.8, 18.4, 0, 1.6, -12.8, -11.2), box(16, 17.6, 1.6, 3.2, -12.8, -11.2),
    box(37.2, 38.8, 0, 1.6, -10.8, -9.2), box(37.2, 38.8, 1.6, 3.2, -10.8, -9.2),
    box(24, 30, 0, 1.2, -10.4, -9.6, 'grey'),
    // Sala central: muro norte con puerta, cuña al techo por el este y una caja dentro
    box(-7.4, -1.6, 0, 5, -7.4, -6.6, 'grey'), box(1.6, 7.4, 0, 5, -7.4, -6.6, 'grey'),
    wedge(7.4, 15.4, -7, -3.4, 5.6, '-x'),
    box(3.7, 5.3, 0, 1.6, -5.3, -3.7),
  ];
}

export function arenaLevel() {
  const L = ARENA_SIZE, H = ARENA_WALL;
  const out = [
    // Suelo, muros perimetrales y techo de la sala central
    box(-L, L, -1, 0, -L, L, 'grey'),
    box(-L - 1, L + 1, -1, H, -L - 1, -L, 'grey'), box(-L - 1, L + 1, -1, H, L, L + 1, 'grey'),
    box(-L - 1, -L, -1, H, -L, L, 'grey'), box(L, L + 1, -1, H, -L, L, 'grey'),
    box(-7.4, 7.4, 5, 5.6, -7.4, 7.4, 'grey'),
  ];
  for (let k = 0; k < 4; k++) for (const b of quarter()) out.push(rotate(b, k));
  return out;
}
