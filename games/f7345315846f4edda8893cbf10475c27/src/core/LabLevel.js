// Laboratorio: nivel de pruebas hecho a mano (40 × 48 m) con la textura prototipo del mapa.
// Norte = -Z. Suelo a y = 0. Apareces en el balcón del sur mirando al norte.
//
//   ┌──────────────── muro de chinchetas (N) ────────────────┐
//   │  FOSO (2,5 m)        pilar          TORRE (4,5 m) ◄─┐  │
//   │  └ rampa de salida            ═══ trampolín ═══     │  │
//   │  muñecos ●●                                     rampa │
//   │  BOLERA   │     ● ● ●   (centro)        ╱ panel     │  │
//   │   (24 m)  │   cubos · pilares · muro bajo  láser     │  │
//   │           │             ▲ rampa                      │  │
//   └───────────┴──────── BALCÓN (1,2 m) ──────────────────┘
export const LAB_SIZE = { x0: -20, x1: 20, z0: -24, z1: 24 };
export const LAB_WALL = 5.5; // 30 % más bajos que los del mapa
export const LAB_SPAWN = [0, 21, 0];
// Muñecos: 3 en el centro, 2 en fila al final de la bolera (para el STRIKE)
export const LAB_DUMMIES = [[0, -3], [-3.5, -5], [3.5, -5], [-17, -3], [-17, -6.5]];

// Bloque por sus límites
const box = (x0, x1, y0, y1, z0, z1, m = 'orange') => ({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0], m });

// Rampa de (x, z, altura) a (x, z, altura) con su ancho; la cara de arriba queda a ras de los dos extremos
function ramp([ax, az, ah], [bx, bz, bh], width, m = 'orange') {
  const dx = bx - ax, dz = bz - az, run = Math.hypot(dx, dz), rise = bh - ah;
  const len = Math.hypot(run, rise), tilt = Math.atan2(rise, run), t = 0.4;
  // Centro bajado media tabla por la normal para que la cara de arriba quede en la línea de la rampa
  const cy = (ah + bh) / 2 - (t / 2) * Math.cos(tilt);
  const off = (t / 2) * Math.sin(tilt);
  return { p: [(ax + bx) / 2 + (dx / run) * off, cy, (az + bz) / 2 + (dz / run) * off], s: [width, t, len], ry: Math.atan2(dx, dz), rx: -tilt, m };
}

export function labLevel() {
  const { x0, x1, z0, z1 } = LAB_SIZE, H = LAB_WALL;
  const pit = { x0: -18, x1: -8, z0: -22, z1: -12, y: -2.5 };
  const out = [];
  const add = (...b) => out.push(...b);

  // Suelo (con el hueco del foso) y muros
  add(
    box(x0, x1, -2.5, 0, z0, pit.z0, 'grey'),
    box(x0, x1, -2.5, 0, pit.z1, z1, 'grey'),
    box(x0, pit.x0, -2.5, 0, pit.z0, pit.z1, 'grey'),
    box(pit.x1, x1, -2.5, 0, pit.z0, pit.z1, 'grey'),
    box(pit.x0, pit.x1, -3.5, pit.y, pit.z0, pit.z1, 'grey'),
    box(x0 - 1, x1 + 1, -3.5, H, z0 - 1, z0, 'grey'),
    box(x0 - 1, x1 + 1, -3.5, H, z1, z1 + 1, 'grey'),
    box(x0 - 1, x0, -3.5, H, z0, z1, 'grey'),
    box(x1, x1 + 1, -3.5, H, z0, z1, 'grey'),
  );

  // Balcón de aparición con su rampa al centro
  add(box(-7, 7, 0, 1.2, 18, z1), ramp([0, 18, 1.2], [0, 12, 0], 4));

  // Torre del meteorito: rampa larga junto al muro este, plataforma arriba y trampolín sobre el centro
  add(
    box(13, x1, 0, 4.5, z0, -13),
    ramp([18.25, 8, 0], [18.25, -13, 4.5], 3.5),
    box(3, 13, 4.1, 4.5, -17, -15),
  );

  // Foso con rampa para salir (por su lado este)
  add(ramp([-9.5, -22, pit.y], [-9.5, -12, 0], 3));

  // Bolera: barandilla baja que separa la calle (24 m) del resto
  add(box(-14.3, -13.7, 0, 0.8, -9, 16));

  // Paneles inclinados para los rebotes del láser
  add(
    { p: [11.5, 1.75, 6], s: [6, 3.5, 0.6], ry: Math.PI / 4, m: 'orange' },
    { p: [5, 1.75, -9], s: [5, 3.5, 0.6], ry: -Math.PI / 5, m: 'orange' },
  );

  // Coberturas: muro bajo (saltar, deslizarse), cubos para granadas y minas, pilares para los portales
  add(
    box(-3, 3, 0, 1, 8.6, 9.4),
    box(-8.8, -7.2, 0, 1.6, -7.8, -6.2),
    box(7.2, 8.8, 0, 1.6, -1.8, -0.2),
    box(-10, -8, 0, 3, 4, 6),
    box(-0.75, 0.75, 0, 3.5, -15.75, -14.25),
  );
  return out;
}
