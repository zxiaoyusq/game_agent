import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Vestido de los mapas de arena (fichas en mapas/*.md): cielo y luz, superficies pintadas por shader
// en coordenadas de mundo (suelo, muros y obstáculos del .glb) y decorado 3D hecho con primitivas.
// El decorado que sirve de cobertura entra en la colisión; el resto es solo visual.
// El Laboratorio no usa nada de esto.

// ---------- Superficies ----------

const GLSL_COMMON = /* glsl */ `
uniform float uMinY;
uniform vec2 uCenter;
varying vec3 vThemePos;
varying vec3 vThemeNormal;
vec3 tEmit;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03) + 0.125 * vnoise(p * 4.01) + 0.125; }
// 1 dentro de una línea de semiancho w (d = distancia en metros), con borde suave
float line(float d, float w) { float a = fwidth(d) + 1e-4; return 1.0 - smoothstep(w - a, w + a, d); }
// Distancia (en unidades de la celda) al borde de la celda
float edge(float x) { float f = fract(x); return min(f, 1.0 - f); }
vec3 pick3(float h, vec3 a, vec3 b, vec3 c) { return h < 0.333 ? a : (h < 0.666 ? b : c); }
vec3 pick4(float h, vec3 a, vec3 b, vec3 c, vec3 d) { return h < 0.25 ? a : (h < 0.5 ? b : (h < 0.75 ? c : d)); }
// Coordenadas de un muro: u = a lo largo, w = posición del plano
vec2 wallUW(vec3 p, vec3 n) { return abs(n.x) > abs(n.z) ? vec2(p.z, p.x) : vec2(p.x, p.z); }
`;

// Cada tema define floorC / wallC / obstC (color de la superficie; pueden escribir tEmit para brillar)
const THEMES = {
  // ---------------- Patio · Fábrica de pintura ----------------
  patio: {
    env: {
      skyTop: '#7ec3ff', skyHorizon: '#f4f7fb', fog: '#eef2f6', fogNear: 80, fogFar: 190,
      hemiSky: '#f4f8ff', hemiGround: '#b9b4ab', hemiIntensity: 1.7, sun: '#fff4e0', sunIntensity: 2.4,
    },
    roughness: { struct: 0.85, obst: 0.6 },
    glsl: /* glsl */ `
    const vec3 RED = vec3(0.93, 0.22, 0.24), YEL = vec3(1.0, 0.80, 0.16), BLU = vec3(0.20, 0.45, 0.95);
    vec3 floorC(vec3 p, vec3 n) {
      vec3 c = vec3(0.90, 0.885, 0.85) * (0.93 + 0.1 * fbm(p.xz * 0.35));
      // Juntas de las losas de hormigón cada 4 m
      c *= 1.0 - 0.18 * line(min(edge(p.x / 4.0), edge(p.z / 4.0)) * 4.0, 0.02);
      // Manchas de pintura ya secas: apagadas (las de las muertes son más vivas)
      vec2 cell = floor(p.xz / 5.0), h = vec2(h21(cell), h21(cell + 7.1));
      vec2 ctr = (cell + 0.32 + 0.36 * h) * 5.0;
      float r = 0.7 + 1.0 * h21(cell + 3.3);
      float d = length(p.xz - ctr) / r + (fbm(p.xz * 1.4) - 0.5) * 0.7;
      if (h.x > 0.35 && d < 1.0) {
        vec3 paint = pick3(h21(cell + 9.9), RED, YEL, BLU);
        paint = mix(paint, vec3(dot(paint, vec3(0.3, 0.59, 0.11))), 0.5);
        c = mix(c, paint, 0.42 * smoothstep(1.0, 0.85, d));
      }
      return c;
    }
    vec3 wallC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      float rel = p.y - uMinY;
      // Ladrillo blanco
      float row = floor(p.y / 0.3), uu = uw.x / 0.8 + 0.5 * mod(row, 2.0);
      float mortar = line(min(edge(uu) * 0.8, edge(p.y / 0.3) * 0.3), 0.022);
      vec3 c = mix(vec3(0.96, 0.94, 0.90) * (0.95 + 0.07 * h21(vec2(floor(uu), row))), vec3(0.76, 0.75, 0.74), mortar);
      // Franja de color a media altura, con chorretones hacia abajo
      float band = floor(uw.x / 10.0);
      vec3 paint = pick3(h21(vec2(band, 2.0)), RED, YEL, BLU);
      float col = floor(uw.x / 0.35), len = 0.25 + 1.1 * h21(vec2(col, 5.0)) * step(0.55, h21(vec2(col, 1.0)));
      float drip = step(abs(fract(uw.x / 0.35) - 0.5), 0.16) * step(1.15 - len, rel) * step(rel, 1.2);
      if ((rel > 1.2 && rel < 1.6) || drip > 0.5) c = paint;
      // Salpicones grandes de pintura en lo alto
      vec2 sc = floor(vec2(uw.x / 7.0, p.y / 5.0));
      vec2 sp = (sc + 0.3 + 0.4 * vec2(h21(sc + 1.3), h21(sc + 2.7))) * vec2(7.0, 5.0);
      float sd = length(vec2(uw.x, p.y) - sp) / (1.0 + 0.9 * h21(sc + 4.4)) + (fbm(vec2(uw.x, p.y) * 1.3) - 0.5) * 0.8;
      if (rel > 2.2 && h21(sc + 8.8) > 0.45 && sd < 1.0) c = pick3(h21(sc + 6.1), RED, YEL, BLU);
      return c;
    }
    vec3 obstC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      if (n.y > 0.2 && n.y < 0.93) {
        // Rampa = cinta transportadora
        float s = dot(p.xz, normalize(n.xz + 1e-4)) / 0.45;
        vec3 c = vec3(0.24, 0.25, 0.29) * (0.85 + 0.3 * line(edge(s) * 0.45, 0.04));
        float side = edge(dot(p.xz, normalize(vec2(-n.z, n.x) + 1e-4)) / 3.0) * 3.0;
        return mix(c, YEL, line(side, 0.12));
      }
      if (n.y >= 0.93) {
        // Arriba: palé de madera (tablas)
        float t = p.x / 0.55;
        vec3 wood = vec3(0.86, 0.68, 0.45) * (0.9 + 0.15 * fbm(vec2(p.x * 3.0, p.z * 0.4)));
        return mix(wood, wood * 0.55, line(edge(t) * 0.55, 0.035));
      }
      // Lados: maquinaria de colores con franja blanca
      vec3 c = pick3(h21(floor(vec2(uw.x, uw.y) / 4.0)), RED, YEL, BLU);
      float rel = fract((p.y - uMinY) / 3.0) * 3.0;
      c = mix(c, vec3(0.97), line(abs(rel - 2.2), 0.1));
      return c * (0.92 + 0.08 * fbm(p.xz + p.y));
    }`,
    decorate: decoratePatio,
  },

  // ---------------- Torres · Tejados de colores ----------------
  torres: {
    env: {
      skyTop: '#7f6fd8', skyHorizon: '#ffc1ae', fog: '#f6b9b0', fogNear: 60, fogFar: 170,
      hemiSky: '#ffe0d6', hemiGround: '#8e6f78', hemiIntensity: 1.8, sun: '#ffb27a', sunIntensity: 2.6,
      sunPos: [40, 18, 10],
    },
    roughness: { struct: 0.82, obst: 0.85 },
    glsl: /* glsl */ `
    vec3 pastel(float h) {
      return pick4(h, vec3(0.95, 0.66, 0.52), vec3(0.98, 0.78, 0.80), vec3(0.98, 0.90, 0.64), vec3(0.76, 0.90, 0.82));
    }
    vec3 floorC(vec3 p, vec3 n) {
      float rel = p.y - uMinY;
      // Calles al fondo: simples y apagadas
      if (rel < 0.8) {
        vec3 c = vec3(0.56, 0.52, 0.64) * (0.94 + 0.08 * fbm(p.xz * 0.2));
        return mix(c, vec3(0.85, 0.80, 0.86), line(edge(p.x / 6.0) * 6.0, 0.05) * step(0.5, fract(p.z / 3.0)));
      }
      // Azoteas de baldosa pastel (un color por edificio)
      vec3 c = pastel(h21(vec2(floor(p.x / 12.0) + floor(rel + 0.5) * 3.0, floor(p.z / 12.0))));
      vec2 t = p.xz;
      c *= 1.0 + 0.04 * (mod(floor(t.x) + floor(t.y), 2.0) - 0.5);
      return mix(c, c * 0.78, line(min(edge(t.x), edge(t.y)), 0.025));
    }
    vec3 wallC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      float rel = p.y - uMinY;
      vec3 c = pick4(h21(vec2(floor(uw.x / 7.0), floor(uw.y * 0.25))),
        vec3(0.93, 0.52, 0.38), vec3(0.98, 0.72, 0.55), vec3(0.97, 0.80, 0.78), vec3(0.99, 0.88, 0.62));
      c *= 0.94 + 0.08 * fbm(vec2(uw.x, p.y) * 0.8);
      // Zócalo
      if (rel < 0.45) return c * 0.72;
      // Ventanas cartoon: marco blanco, cristal azul y alguna encendida
      float wu = fract(uw.x / 2.4) - 0.5, wv = fract((rel - 0.9) / 3.0) - 0.5;
      vec2 id = vec2(floor(uw.x / 2.4), floor((rel - 0.9) / 3.0) + uw.y);
      vec2 a = vec2(abs(wu) * 2.4, abs(wv) * 3.0);
      if (rel > 1.2 && a.x < 0.52 && a.y < 0.72) {
        if (a.x > 0.42 || a.y > 0.62 || a.x < 0.035 || abs(wv * 3.0 + 0.1) < 0.035) return vec3(0.98, 0.97, 0.94);
        if (h21(id) > 0.72) { tEmit = vec3(1.0, 0.75, 0.38) * 0.55; return vec3(1.0, 0.86, 0.55); }
        float refl = step(0.0, wu * 2.4 + wv * 3.0 - 0.15) * step(wu * 2.4 + wv * 3.0, 0.15);
        return mix(vec3(0.26, 0.34, 0.62), vec3(0.62, 0.70, 0.95), 0.25 + 0.5 * refl);
      }
      return c;
    }
    vec3 obstC(vec3 p, vec3 n) {
      vec3 terra = vec3(0.80, 0.40, 0.27);
      if (n.y > 0.7) {
        // Tejas
        float row = floor(p.z / 0.4), u = p.x / 0.5 + 0.5 * mod(row, 2.0);
        vec3 c = terra * (0.82 + 0.25 * fract(p.z / 0.4)) * (0.95 + 0.1 * h21(vec2(floor(u), row)));
        return mix(c, terra * 0.6, line(edge(u) * 0.5, 0.02));
      }
      vec2 uw = wallUW(p, n);
      float row = floor(p.y / 0.22), uu = uw.x / 0.5 + 0.5 * mod(row, 2.0);
      vec3 c = terra * (0.9 + 0.15 * h21(vec2(floor(uu), row)));
      return mix(c, vec3(0.93, 0.82, 0.72), line(min(edge(uu) * 0.5, edge(p.y / 0.22) * 0.22), 0.018));
    }`,
    decorate: decorateTorres,
  },

  // ---------------- Oeste · Cocina gigante ----------------
  oeste: {
    env: {
      skyTop: '#bcdcf2', skyHorizon: '#fbf3e4', fog: '#f7efe2', fogNear: 70, fogFar: 180,
      hemiSky: '#fff7ea', hemiGround: '#b4a690', hemiIntensity: 2.1, sun: '#fff1d8', sunIntensity: 2.2,
    },
    roughness: { struct: 0.45, obst: 0.7 },
    glsl: /* glsl */ `
    vec3 woodC(vec2 q) {
      vec3 w = vec3(0.84, 0.58, 0.34);
      float g = fbm(vec2(q.x * 0.5, q.y * 9.0));
      return w * (0.82 + 0.3 * g) * (1.0 - 0.12 * line(edge(q.y * 1.7 + g * 0.6) / 1.7, 0.02));
    }
    vec3 floorC(vec3 p, vec3 n) {
      // Baldosas de 2 m: blanco y azul pálido
      vec2 cell = floor(p.xz / 2.0);
      vec3 c = mod(cell.x + cell.y, 2.0) < 0.5 ? vec3(0.97, 0.97, 0.94) : vec3(0.76, 0.87, 0.97);
      c *= 0.96 + 0.05 * fbm(p.xz * 0.7);
      return mix(c, vec3(0.6, 0.64, 0.70), line(min(edge(p.x / 2.0), edge(p.z / 2.0)) * 2.0, 0.035));
    }
    vec3 wallC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      float rel = p.y - uMinY;
      if (rel < 2.7) {
        // Frontales de armario
        if (rel < 0.25) return vec3(0.30, 0.22, 0.17);
        vec3 c = woodC(vec2(rel, uw.x));
        float fu = fract(uw.x / 1.6) * 1.6;
        float dx = min(fu, 1.6 - fu), dy = min(rel - 0.25, 2.45 - rel);
        if (rel > 2.45) return vec3(0.88, 0.88, 0.86);
        c *= 1.0 - 0.45 * line(dx, 0.025) - 0.25 * line(abs(min(dx, dy) - 0.16), 0.02);
        if (length(vec2(fu - 1.38, rel - 1.9)) < 0.07) return vec3(0.85, 0.87, 0.9);
        return c;
      }
      // Encima, azulejo liso de 1 m (de lejos, el decorado haría muaré)
      if (rel > 5.2) {
        vec2 q1 = vec2(uw.x, p.y);
        vec3 c1 = mix(vec3(0.95, 0.96, 0.97), vec3(0.84, 0.90, 0.97), step(0.8, h21(floor(q1))));
        return mix(c1, vec3(0.74, 0.77, 0.82), line(min(edge(q1.x), edge(q1.y)), 0.015));
      }
      if (rel < 2.95) return vec3(0.17, 0.36, 0.78);
      // Franja de azulejos de 50 cm, blancos con flor azul
      vec2 q = vec2(uw.x, p.y) / 0.5, f = fract(q) - 0.5;
      vec3 c = vec3(0.97, 0.97, 0.95);
      float star = abs(f.x) + abs(f.y), ring = abs(length(f) - 0.36);
      vec3 blue = vec3(0.17, 0.36, 0.78);
      if (h21(floor(q)) > 0.85) c = vec3(0.62, 0.78, 0.95);
      else if (star < 0.2 || ring < 0.035) c = blue;
      return mix(c, vec3(0.7, 0.72, 0.76), line(min(edge(q.x), edge(q.y)) * 0.5, 0.012));
    }
    vec3 obstC(vec3 p, vec3 n) {
      if (n.y > 0.7) return woodC(p.xz) * 1.08;
      vec2 uw = wallUW(p, n);
      if (n.y > 0.2) return woodC(vec2(dot(p.xz, normalize(n.xz + 1e-4)), uw.x)) * 1.12; // cucharas de madera
      return woodC(vec2(uw.x, p.y));
    }`,
    decorate: decorateOeste,
  },

  // ---------------- Centro · Parque de bolas ----------------
  centro: {
    env: {
      skyTop: '#3f9dff', skyHorizon: '#d8efff', fog: '#d9ecff', fogNear: 70, fogFar: 170,
      hemiSky: '#f0f7ff', hemiGround: '#b0a8a0', hemiIntensity: 1.9, sun: '#fffaf0', sunIntensity: 2.5,
    },
    roughness: { struct: 0.9, obst: 0.75 },
    glsl: /* glsl */ `
    const vec3 RED = vec3(0.95, 0.18, 0.22), YEL = vec3(1.0, 0.80, 0.08), BLU = vec3(0.12, 0.42, 1.0), GRN = vec3(0.16, 0.78, 0.40);
    // Colchoneta: hundida en las costuras y con pespunte
    vec3 padded(vec3 c, vec2 q, float size) {
      vec2 f = fract(q / size) * size;
      float d = min(min(f.x, size - f.x), min(f.y, size - f.y));
      c *= 0.86 + 0.14 * smoothstep(0.0, 0.45, d);
      c = mix(c, c * 0.6, line(d, 0.025));
      float along = abs(f.x - size * 0.5) > abs(f.y - size * 0.5) ? f.y : f.x;
      float dash = step(0.5, fract(along / 0.16));
      return mix(c, min(c * 1.25 + 0.1, vec3(1.0)), line(abs(d - 0.12), 0.012) * dash);
    }
    vec3 floorC(vec3 p, vec3 n) {
      vec3 c = pick4(h21(floor(p.xz / 2.0)), vec3(1.0, 0.93, 0.66), vec3(0.74, 0.86, 1.0), vec3(1.0, 0.80, 0.82), vec3(0.78, 0.95, 0.84));
      return padded(c, p.xz, 2.0);
    }
    vec3 wallC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      float rel = p.y - uMinY;
      if (rel < 1.6) return padded(pick3(h21(vec2(floor(uw.x / 2.0), uw.y)), RED, BLU, YEL), vec2(uw.x, p.y), 2.0);
      if (rel < 1.85) return YEL * (0.85 + 0.15 * sin((rel - 1.6) * 12.5));
      // Red sobre panel claro
      vec3 c = pick3(h21(vec2(floor(uw.x / 6.0), uw.y)), vec3(0.62, 0.82, 1.0), vec3(1.0, 0.84, 0.62), vec3(0.72, 0.95, 0.72));
      float a = (uw.x + p.y) / 1.0, b = (uw.x - p.y) / 1.0;
      return mix(c, vec3(0.12, 0.2, 0.55), line(min(edge(a), edge(b)), 0.045));
    }
    vec3 obstC(vec3 p, vec3 n) {
      if (n.y > 0.2 && n.y < 0.93) {
        // Tobogán
        float s = dot(p.xz, normalize(vec2(-n.z, n.x) + 1e-4));
        return mix(YEL, RED, step(0.5, fract(s / 1.2)));
      }
      vec3 c = pick4(h21(floor(p.xz / 3.0) + floor(p.y / 3.0) * 5.0), RED, YEL, BLU, GRN);
      if (n.y >= 0.93) return padded(c, p.xz, 3.0);
      vec2 uw = wallUW(p, n);
      return padded(c, vec2(uw.x, p.y), 3.0);
    }`,
    decorate: decorateCentro,
  },

  // ---------------- Este · Almacén de juguetes (noche, neón) ----------------
  este: {
    env: {
      skyTop: '#140b2b', skyHorizon: '#3d2266', fog: '#2c1a4b', fogNear: 45, fogFar: 140,
      hemiSky: '#a79bff', hemiGround: '#4a3768', hemiIntensity: 1.7, sun: '#c9b8ff', sunIntensity: 1.4,
    },
    roughness: { struct: 0.4, obst: 0.65 },
    glsl: /* glsl */ `
    const vec3 CYAN = vec3(0.15, 1.0, 1.0), PINK = vec3(1.0, 0.25, 0.75);
    vec3 toy(float h) {
      return h < 0.17 ? vec3(1.0, 0.36, 0.62) : h < 0.34 ? vec3(0.2, 0.85, 0.95) : h < 0.5 ? vec3(1.0, 0.82, 0.15)
        : h < 0.67 ? vec3(0.35, 0.85, 0.35) : h < 0.84 ? vec3(0.95, 0.28, 0.22) : vec3(0.62, 0.42, 1.0);
    }
    vec3 floorC(vec3 p, vec3 n) {
      // Hormigón pulido (de tono medio, para que la pintura se vea) con carriles pintados
      vec3 c = vec3(0.52, 0.50, 0.62) * (0.92 + 0.12 * fbm(p.xz * 0.25));
      float lx = (p.x - uCenter.x) / 10.0;
      float lane = edge(lx + 0.5) * 10.0;
      if (line(lane, 0.08) > 0.5) { tEmit = CYAN * 1.1; return CYAN; }
      float mid = abs(fract(lx + 0.5) - 0.5) * 10.0;
      if (mid < 0.08 && fract(p.z / 3.0) < 0.5) { tEmit = PINK * 0.9; return PINK; }
      return c;
    }
    vec3 wallC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      float rel = p.y - uMinY;
      if (rel < 0.3) return vec3(0.15, 0.12, 0.2);
      // Estanterías: montantes azules, baldas naranjas con neón y cajas de juguetes
      float shelfV = fract((rel - 0.3) / 2.4) * 2.4;
      if (edge(uw.x / 3.2) * 3.2 < 0.1) return vec3(0.18, 0.28, 0.75);
      if (shelfV < 0.14) {
        if (shelfV > 0.1 && mod(floor((rel - 0.3) / 2.4), 2.0) < 0.5) { tEmit = PINK * 1.2; return PINK; }
        return vec3(0.95, 0.5, 0.15);
      }
      vec2 id = vec2(floor(uw.x / 0.8), floor((rel - 0.3) / 2.4) + uw.y * 0.1);
      float h = h21(id), top = 0.9 + 1.25 * h21(id + 3.1);
      float bu = fract(uw.x / 0.8) * 0.8;
      if (h < 0.15 || shelfV > top || bu < 0.04 || bu > 0.76) return vec3(0.1, 0.08, 0.16);
      vec3 c = toy(h21(id + 1.7));
      vec2 l = vec2(abs(bu - 0.4), abs(shelfV - (0.14 + top) * 0.5));
      if (l.x < 0.18 && l.y < 0.22) c = vec3(0.98);
      if (length(l) < 0.1) c = toy(h21(id + 5.5));
      return c;
    }
    vec3 obstC(vec3 p, vec3 n) {
      vec2 uw = wallUW(p, n);
      vec2 q = n.y > 0.7 ? p.xz : vec2(uw.x, p.y);
      vec2 cell = floor((n.y > 0.7 ? p.xz : vec2(uw.x, uw.y)) / 2.0);
      if (h21(cell + 0.5) < 0.55) {
        // Caja de cartón con cinta y un dibujo
        vec3 c = vec3(0.78, 0.60, 0.40) * (0.92 + 0.12 * fbm(q * 2.0));
        vec2 f = fract(q / 2.0) - 0.5;
        if (abs(f.x) < 0.06) return vec3(0.9, 0.82, 0.62);
        float r = length(f - vec2(0.22, 0.1));
        if (abs(r - 0.13) < 0.03) return toy(h21(cell));
        return c;
      }
      // Bloque de construcción de plástico con tetones
      vec3 c = toy(h21(cell + 2.2));
      vec2 f = fract(q / 0.5) - 0.5;
      if (n.y > 0.7) c *= length(f) < 0.28 ? 1.12 : (length(f) < 0.32 ? 0.75 : 1.0);
      return c;
    }`,
    decorate: decorateEste,
  },
};

function makeThemeMaterial(theme, kind, minY, center) {
  const body = kind === 'obst'
    ? 'vec3 surf(vec3 p, vec3 n) { return obstC(p, n); }'
    : 'vec3 surf(vec3 p, vec3 n) { return n.y > 0.7 ? floorC(p, n) : wallC(p, n); }';
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: theme.roughness[kind], metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMinY = { value: minY };
    shader.uniforms.uCenter = { value: center };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vThemePos;\nvarying vec3 vThemeNormal;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vThemePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vThemeNormal = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_COMMON}\n${theme.glsl}\n${body}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        tEmit = vec3(0.0);
        diffuseColor.rgb *= surf(vThemePos, normalize(vThemeNormal));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tEmit;');
  };
  mat.customProgramCacheKey = () => `map-theme-${theme.id}-${kind}`;
  return mat;
}

// ---------- Cielo y luz ----------

function applyEnv(engine, env) {
  const { scene } = engine;
  scene.background = new THREE.Color(env.skyHorizon);
  scene.fog.color.set(env.fog);
  scene.fog.near = env.fogNear;
  scene.fog.far = env.fogFar;
  engine.hemi.color.set(env.hemiSky);
  engine.hemi.groundColor.set(env.hemiGround);
  engine.hemi.intensity = env.hemiIntensity;
  engine.sun.color.set(env.sun);
  engine.sun.intensity = env.sunIntensity;
  if (env.sunPos) engine.sunOffset.set(...env.sunPos);
  // Cúpula con degradado (sigue a la cámara para no acercarse nunca)
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(250, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(env.skyTop) }, horizon: { value: new THREE.Color(env.skyHorizon) } },
      vertexShader: 'varying float vY; void main() { vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying float vY; void main() { gl_FragColor = vec4(mix(horizon, top, pow(max(vY, 0.0), 0.6)), 1.0); }',
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.onBeforeRender = (r, s, camera) => sky.position.copy(camera.position);
  scene.add(sky);
}

// ---------- Decorado ----------

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _up = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));

function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

// Ayudante de construcción: guarda las piezas por material y al final las fusiona (pocas llamadas de dibujo).
// solid = entra en la colisión (cobertura); el resto es solo visual.
class Builder {
  constructor(world, scene, crop, seed) {
    this.world = world;
    this.scene = scene;
    this.crop = crop;
    this.rand = rng(seed);
    this.mats = new Map();
    this.parts = { solid: new Map(), deco: new Map() };
    this.extra = new THREE.Group();
    this.taken = [];
    // Alturas del suelo del trozo (para el nivel mínimo, el máximo y los objetos colgados)
    const [x0, x1, z0, z1] = crop;
    let min = Infinity, max = -Infinity;
    for (let x = x0 + 1; x < x1; x += 3) for (let z = z0 + 1; z < z1; z += 3) {
      const y = world.groundAt(x, z);
      if (y < world.bounds.max.y - 1) { min = Math.min(min, y); max = Math.max(max, y); }
    }
    this.minY = min;
    this.maxY = max;
    this.hangY = Math.min(max + 3.8, 13.2);
  }

  mat(color, { rough = 0.7, metal = 0, emissive = null, ei = 1 } = {}) {
    const key = `${color}|${rough}|${metal}|${emissive}|${ei}`;
    if (!this.mats.has(key)) {
      this.mats.set(key, new THREE.MeshStandardMaterial({
        color, roughness: rough, metalness: Math.min(metal, 0.3), // sin mapa de entorno, el metal puro sale negro ...(emissive ? { emissive, emissiveIntensity: ei } : {}),
      }));
    }
    return this.mats.get(key);
  }

  // Añade una geometría ya colocada (pos, giro Y, inclinación) con su material
  add(geo, material, { pos, ry = 0, rx = 0, rz = 0, solid = false }) {
    geo.applyMatrix4(new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1)));
    const bucket = this.parts[solid ? 'solid' : 'deco'];
    if (!bucket.has(material)) bucket.set(material, []);
    bucket.get(material).push(geo.index ? geo.toNonIndexed() : geo); // todas iguales para poder fusionarlas
    return geo;
  }

  box(w, h, d, material, opts) { return this.add(new THREE.BoxGeometry(w, h, d), material, opts); }
  cyl(rt, rb, h, material, opts, seg = 20) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), material, opts); }
  sphere(r, material, opts, seg = 16) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.6 | 0)), material, opts); }

  // Punto libre y llano: el suelo no cambia en un radio r (+ margen para no tapar pasillos) y hay techo libre
  spot({ r = 1, h = 3, margin = 1.5, minRel = -Infinity, maxRel = Infinity, gap = 3, avoidSpawn = 7, tries = 300 } = {}) {
    const [x0, x1, z0, z1] = this.crop, w = this.world, sp = w.spawn.pos;
    for (let t = 0; t < tries; t++) {
      const x = x0 + 3 + this.rand() * (x1 - x0 - 6), z = z0 + 3 + this.rand() * (z1 - z0 - 6);
      if (Math.hypot(x - sp.x, z - sp.z) < avoidSpawn + r) continue;
      if (this.taken.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < r + tr + gap)) continue;
      const y = w.groundAt(x, z), rel = y - this.minY;
      if (y > w.bounds.max.y - 1 || rel < minRel || rel > maxRel) continue;
      let ok = true;
      for (const rr of [r, r + margin]) {
        for (let a = 0; a < 8 && ok; a++) {
          const px = x + Math.cos(a * Math.PI / 4) * rr, pz = z + Math.sin(a * Math.PI / 4) * rr;
          if (px < x0 + 1 || px > x1 - 1 || pz < z0 + 1 || pz > z1 - 1 || Math.abs(w.groundAt(px, pz) - y) > 0.12) ok = false;
        }
      }
      if (!ok) continue;
      _up.origin.set(x, y + 0.2, z);
      const hit = w.bvh.raycastFirst(_up, THREE.DoubleSide);
      if (hit && hit.distance < h + 0.5) continue;
      this.taken.push([x, z, r]);
      return V(x, y - 0.05, z);
    }
    return null;
  }

  spots(n, opts) {
    const out = [];
    for (let i = 0; i < n; i++) { const s = this.spot(opts); if (s) out.push(s); }
    return out;
  }

  // Puntos a lo largo de las 4 paredes del recorte, mirando hacia dentro: { pos, ry, along }
  wallPoints(step, inset = 0.05) {
    const [x0, x1, z0, z1] = this.crop, out = [];
    const sides = [
      [(t) => V(x0 + t, 0, z0 + inset), x1 - x0, 0],
      [(t) => V(x1 - t, 0, z1 - inset), x1 - x0, Math.PI],
      [(t) => V(x0 + inset, 0, z1 - t), z1 - z0, Math.PI / 2],
      [(t) => V(x1 - inset, 0, z0 + t), z1 - z0, -Math.PI / 2],
    ];
    for (const [at, len, ry] of sides) {
      for (let t = step / 2; t < len; t += step) {
        const p = at(t);
        const inward = inwardOf(ry);
        p.y = this.world.groundAt(p.x + inward.x * 0.8, p.z + inward.z * 0.8) - 0.05;
        out.push({ pos: p, ry, inward });
      }
    }
    return out;
  }

  // Fusiona por material; lo sólido entra en el grupo del mapa (colisión)
  finish() {
    const bake = (bucket, parent, shadow) => {
      for (const [material, geos] of bucket) {
        const m = new THREE.Mesh(mergeGeometries(geos, false), material);
        m.castShadow = shadow;
        m.receiveShadow = true;
        parent.add(m);
      }
    };
    const deco = new THREE.Group();
    deco.name = 'MapDecor';
    bake(this.parts.deco, deco, true);
    deco.add(this.extra);
    this.scene.add(deco);
    if (this.parts.solid.size) {
      bake(this.parts.solid, this.world.group, true);
      this.world.buildBVH();
    }
  }
}

// La dirección "hacia dentro" de cada pared: con ry = 0 el objeto mira a +z
function inwardOf(ry) { return V(Math.sin(ry), 0, Math.cos(ry)); }

// ---- Patio: fábrica de pintura ----
function decoratePatio(b) {
  const colors = ['#ec3a3e', '#ffcc29', '#3374f2'];
  const white = b.mat('#f4f2ee', { rough: 0.5 }), metal = b.mat('#c9ccd2', { rough: 0.35, metal: 0.6 });
  // Botes de pintura gigantes (cobertura)
  for (const p of b.spots(9, { r: 1.0, h: 2.4, margin: 2.2 })) {
    const c = colors[Math.floor(b.rand() * 3)], col = b.mat(c, { rough: 0.45 });
    b.cyl(0.95, 0.95, 2.0, white, { pos: p.clone().add(V(0, 1.0, 0)), solid: true });
    b.cyl(0.97, 0.97, 0.9, col, { pos: p.clone().add(V(0, 1.05, 0)) });
    b.cyl(1.0, 1.0, 0.12, metal, { pos: p.clone().add(V(0, 2.02, 0)) });
    b.cyl(0.9, 0.9, 0.05, col, { pos: p.clone().add(V(0, 2.09, 0)) });
    const handle = new THREE.TorusGeometry(0.85, 0.04, 6, 24, Math.PI);
    b.add(handle, metal, { pos: p.clone().add(V(0, 2.05, 0)), ry: b.rand() * 3, rx: -0.5 });
    // Charco recién derramado al pie (a ras de suelo)
    const a = b.rand() * Math.PI * 2;
    b.cyl(0.9 + b.rand() * 0.5, 0.9, 0.02, col, { pos: p.clone().add(V(Math.cos(a) * 1.4, 0.06, Math.sin(a) * 1.4)) }, 14);
  }
  // Palés apilados (bajos, solo visuales salvo la pila)
  const wood = b.mat('#d8ac72', { rough: 0.9 });
  for (const p of b.spots(6, { r: 0.9, h: 1.5, margin: 1.2 })) {
    const ry = b.rand() * Math.PI, n = 2 + Math.floor(b.rand() * 3);
    b.box(1.6, n * 0.18, 1.6, wood, { pos: p.clone().add(V(0, n * 0.09, 0)), ry, solid: true });
    for (let i = 0; i < n; i++) for (let k = -2; k <= 2; k++) {
      b.box(1.65, 0.04, 0.24, wood, { pos: p.clone().add(V(0, i * 0.18 + 0.17, 0)).add(V(Math.sin(ry) * k * 0.34, 0, Math.cos(ry) * k * 0.34)), ry });
    }
  }
  // Tuberías de colores por las paredes y cubos colgando de ellas
  const pipeY = [b.hangY - 0.6, b.hangY + 0.2];
  const [x0, x1, z0, z1] = b.crop;
  pipeY.forEach((y, i) => {
    const m = b.mat(colors[i + 1], { rough: 0.4 });
    b.cyl(0.22, 0.22, x1 - x0, m, { pos: V((x0 + x1) / 2, y, z0 + 0.4 + i * 0.5), rz: Math.PI / 2 });
    b.cyl(0.22, 0.22, x1 - x0, m, { pos: V((x0 + x1) / 2, y, z1 - 0.4 - i * 0.5), rz: Math.PI / 2 });
    b.cyl(0.22, 0.22, z1 - z0, m, { pos: V(x0 + 0.4 + i * 0.5, y, (z0 + z1) / 2), rx: Math.PI / 2 });
    b.cyl(0.22, 0.22, z1 - z0, m, { pos: V(x1 - 0.4 - i * 0.5, y, (z0 + z1) / 2), rx: Math.PI / 2 });
  });
  const red = b.mat(colors[0], { rough: 0.4 });
  for (const w of b.wallPoints(14)) {
    const top = pipeY[0], x = w.pos.x + w.inward.x * 0.4, z = w.pos.z + w.inward.z * 0.4;
    const h = top - w.pos.y;
    if (h > 1) b.cyl(0.18, 0.18, h, red, { pos: V(x, w.pos.y + h / 2, z) });
    // Cubo colgando
    const bx = w.pos.x + w.inward.x * 2.5, bz = w.pos.z + w.inward.z * 2.5;
    b.cyl(0.02, 0.02, 1.4, metal, { pos: V(bx, top - 0.7, bz) }, 4);
    b.cyl(0.38, 0.3, 0.6, b.mat(colors[Math.floor(b.rand() * 3)], { rough: 0.5 }), { pos: V(bx, top - 1.7, bz) });
  }
  // Estanterías con botes en lo alto de los muros
  const shelf = b.mat('#5a6170', { rough: 0.6, metal: 0.3 });
  for (const w of b.wallPoints(9)) {
    if (b.rand() < 0.4) continue;
    const y = Math.max(w.pos.y + 3.4, b.minY + 3.4), c = w.pos.clone().add(w.inward.clone().multiplyScalar(0.5));
    b.box(4, 0.12, 1, shelf, { pos: V(c.x, y, c.z), ry: w.ry });
    for (let k = -1; k <= 1; k++) {
      const off = V(Math.cos(w.ry) * k * 1.2, 0, -Math.sin(w.ry) * k * 1.2);
      b.cyl(0.4, 0.4, 0.8, white, { pos: V(c.x, y + 0.46, c.z).add(off) });
      b.cyl(0.41, 0.41, 0.35, b.mat(colors[(k + 3 + Math.floor(b.rand() * 3)) % 3], { rough: 0.45 }), { pos: V(c.x, y + 0.46, c.z).add(off) });
    }
  }
}

// ---- Torres: tejados al atardecer ----
function decorateTorres(b) {
  const brick = b.mat('#c9603f', { rough: 0.9 }), cap = b.mat('#6e4c48', { rough: 0.8 });
  // Chimeneas en los tejados (cobertura)
  for (const p of b.spots(10, { r: 0.7, h: 3, margin: 1.2, minRel: 1.5 })) {
    b.box(1.1, 2.3, 1.1, brick, { pos: p.clone().add(V(0, 1.15, 0)), solid: true });
    b.box(1.35, 0.25, 1.35, cap, { pos: p.clone().add(V(0, 2.4, 0)) });
    // Paloma
    if (b.rand() < 0.6) pigeon(b, p.clone().add(V(0.3, 2.53, 0.2)), b.rand() * 6);
  }
  // Depósitos de agua sobre patas
  const tank = b.mat('#8fb4c9', { rough: 0.5, metal: 0.3 }), legs = b.mat('#5b5266', { rough: 0.6 });
  for (const p of b.spots(4, { r: 1.3, h: 5, margin: 1.5, minRel: 1.5 })) {
    for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) b.box(0.18, 2, 0.18, legs, { pos: p.clone().add(V(dx, 1, dz)), solid: true });
    b.cyl(1.3, 1.3, 2.2, tank, { pos: p.clone().add(V(0, 3.1, 0)), solid: true });
    b.cyl(0.2, 1.4, 0.7, b.mat('#d9725a', { rough: 0.8 }), { pos: p.clone().add(V(0, 4.55, 0)) });
  }
  // Antenas (finas, solo visuales)
  const ant = b.mat('#4d4a5a', { rough: 0.5, metal: 0.5 });
  for (const p of b.spots(7, { r: 0.3, h: 4, margin: 0.4, minRel: 2, gap: 4 })) {
    b.cyl(0.04, 0.05, 3.2, ant, { pos: p.clone().add(V(0, 1.6, 0)) }, 6);
    for (let i = 0; i < 3; i++) b.cyl(0.025, 0.025, 1.4 - i * 0.35, ant, { pos: p.clone().add(V(0, 2.2 + i * 0.4, 0)), rz: Math.PI / 2, ry: 0.6 }, 4);
  }
  // Toldos de rayas en las fachadas del borde
  const stripeA = ['#e8473f', '#2f7fd8', '#2ea36b', '#f0a12a'];
  for (const w of b.wallPoints(7)) {
    if (b.rand() < 0.35) continue;
    const lvl = w.pos.y + 2.7 + Math.floor(b.rand() * 2) * 3;
    if (lvl > 13) continue;
    const c = w.pos.clone().add(w.inward.clone().multiplyScalar(0.6));
    const m = b.mat(stripeA[Math.floor(b.rand() * 4)], { rough: 0.8 }), wht = b.mat('#fbf6ee', { rough: 0.8 });
    for (let k = 0; k < 6; k++) {
      const off = V(Math.cos(w.ry), 0, -Math.sin(w.ry)).multiplyScalar((k - 2.5) * 0.4);
      b.box(0.4, 0.05, 1.3, k % 2 ? m : wht, { pos: V(c.x, lvl, c.z).add(off), ry: w.ry, rx: 0.45 });
    }
  }
  // Cuerdas de tender con ropa cruzando el mapa
  const [x0, x1, z0, z1] = b.crop, rope = b.mat('#f5efe6', { rough: 0.9 });
  const cloth = ['#ff6f91', '#ffd166', '#7bd3ea', '#ffffff', '#b8f2a4', '#c3a6ff'];
  for (let i = 0; i < 4; i++) {
    const z = z0 + (i + 0.7) * (z1 - z0) / 4.4, y = b.hangY - (i % 2) * 0.8;
    b.cyl(0.025, 0.025, x1 - x0, rope, { pos: V((x0 + x1) / 2, y, z), rz: Math.PI / 2 }, 4);
    for (let x = x0 + 3; x < x1 - 3; x += 1.4 + b.rand() * 2.5) {
      const w = 0.6 + b.rand() * 0.6, h = 0.6 + b.rand() * 0.7;
      b.box(w, h, 0.04, b.mat(cloth[Math.floor(b.rand() * cloth.length)], { rough: 0.9 }), { pos: V(x, y - h / 2, z), rz: (b.rand() - 0.5) * 0.15 });
    }
  }
  // Palomas en los bordes de las azoteas
  for (const p of b.spots(8, { r: 0.3, h: 1, margin: 0.3, minRel: 1.5, gap: 2 })) pigeon(b, p, b.rand() * 6);
}

function pigeon(b, p, ry) {
  const body = b.mat('#9aa0ad', { rough: 0.8 }), head = b.mat('#6f7685', { rough: 0.8 }), beak = b.mat('#f2b134', { rough: 0.6 });
  const f = V(Math.sin(ry), 0, Math.cos(ry));
  b.add(new THREE.SphereGeometry(0.16, 10, 8).scale(1, 0.85, 1.4), body, { pos: p.clone().add(V(0, 0.16, 0)), ry });
  b.sphere(0.09, head, { pos: p.clone().add(V(0, 0.32, 0)).add(f.clone().multiplyScalar(0.17)) }, 8);
  b.add(new THREE.ConeGeometry(0.03, 0.08, 6), beak, { pos: p.clone().add(V(0, 0.31, 0)).add(f.clone().multiplyScalar(0.28)), ry, rx: Math.PI / 2 });
}

// ---- Oeste: cocina gigante ----
function decorateOeste(b) {
  const mugs = ['#ff6b6b', '#4d96ff', '#ffd93d', '#6bcb77'];
  // Tazas (cobertura)
  for (const p of b.spots(6, { r: 1.1, h: 2.5, margin: 2 })) {
    const m = b.mat(mugs[Math.floor(b.rand() * 4)], { rough: 0.35 });
    b.cyl(1.05, 0.95, 1.9, m, { pos: p.clone().add(V(0, 0.95, 0)), solid: true }, 28);
    b.cyl(0.9, 0.9, 0.04, b.mat('#5a3825', { rough: 0.3 }), { pos: p.clone().add(V(0, 1.8, 0)) }, 28);
    b.add(new THREE.TorusGeometry(0.5, 0.12, 8, 20), m, { pos: p.clone().add(V(1.15, 1.0, 0)) });
  }
  // Latas
  const tin = b.mat('#c6ccd4', { rough: 0.3, metal: 0.8 });
  for (const p of b.spots(6, { r: 0.85, h: 2.8, margin: 1.8 })) {
    b.cyl(0.8, 0.8, 2.4, tin, { pos: p.clone().add(V(0, 1.2, 0)), solid: true }, 24);
    b.cyl(0.82, 0.82, 1.4, b.mat(mugs[Math.floor(b.rand() * 4)], { rough: 0.5 }), { pos: p.clone().add(V(0, 1.2, 0)) }, 24);
  }
  // Cajas de cereales
  const cereal = [['#ffb627', '#e63946'], ['#4cc9f0', '#f72585'], ['#80ed99', '#3a86ff']];
  for (const p of b.spots(5, { r: 1.3, h: 3.4, margin: 1.8 })) {
    const [c1, c2] = cereal[Math.floor(b.rand() * 3)], ry = b.rand() * Math.PI;
    b.box(2.2, 3.0, 0.9, b.mat(c1, { rough: 0.7 }), { pos: p.clone().add(V(0, 1.5, 0)), ry, solid: true });
    b.box(2.22, 0.5, 0.92, b.mat(c2, { rough: 0.7 }), { pos: p.clone().add(V(0, 2.2, 0)), ry });
    b.cyl(0.45, 0.45, 0.94, b.mat('#ffffff', { rough: 0.7 }), { pos: p.clone().add(V(0, 1.2, 0)), ry, rx: Math.PI / 2 }, 16);
  }
  // Una tostadora gigante
  for (const p of b.spots(1, { r: 2.2, h: 3, margin: 1.5 })) {
    const chrome = b.mat('#dfe4ea', { rough: 0.15, metal: 0.9 });
    b.box(3.6, 2.2, 2.2, chrome, { pos: p.clone().add(V(0, 1.1, 0)), solid: true });
    b.box(3.7, 0.25, 2.3, b.mat('#2b2d42', { rough: 0.5 }), { pos: p.clone().add(V(0, 0.12, 0)) });
    for (const dz of [-0.45, 0.45]) b.box(2.6, 0.04, 0.3, b.mat('#1a1a1a', { rough: 0.9 }), { pos: p.clone().add(V(0, 2.21, dz)) });
    b.box(0.2, 0.5, 0.3, b.mat('#e63946', { rough: 0.4 }), { pos: p.clone().add(V(1.9, 1.6, 0)) });
  }
  // Migas gigantes por el suelo
  const crumb = b.mat('#e0b26c', { rough: 1 });
  for (const p of b.spots(26, { r: 0.25, h: 1, margin: 0.2, gap: 1 })) {
    b.add(new THREE.DodecahedronGeometry(0.12 + b.rand() * 0.18).scale(1, 0.6, 1), crumb, { pos: p.clone().add(V(0, 0.08, 0)), ry: b.rand() * 6 });
  }
  // Grifo goteando en una pared (con charco)
  const walls = b.wallPoints(20);
  const w = walls[Math.floor(b.rand() * walls.length)];
  const chrome = b.mat('#dfe4ea', { rough: 0.15, metal: 0.9 });
  const base = w.pos.clone(), top = Math.min(base.y + 6, 13);
  b.cyl(0.35, 0.35, 2.2, chrome, { pos: base.clone().add(w.inward.clone().multiplyScalar(0.3)).setY(top), rx: Math.PI / 2, ry: w.ry });
  const tip = base.clone().add(w.inward.clone().multiplyScalar(1.4));
  b.cyl(0.3, 0.3, 0.9, chrome, { pos: tip.clone().setY(top - 0.35) });
  b.cyl(1.4, 1.4, 0.02, b.mat('#9fd3ff', { rough: 0.05, metal: 0.1 }), { pos: tip.clone().setY(base.y + 0.06) }, 24);
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8).scale(1, 1.4, 1), new THREE.MeshStandardMaterial({ color: '#9fd3ff', roughness: 0.05 }));
  const fall = top - 0.8 - base.y;
  drop.onBeforeRender = () => {
    const t = (performance.now() / 1300) % 1;
    drop.position.set(tip.x, top - 0.8 - fall * t * t, tip.z);
  };
  b.extra.add(drop);
  // Tarros de especias en una balda alta
  const shelf = b.mat('#a8713f', { rough: 0.8 });
  for (const s of b.wallPoints(16)) {
    if (s === w || b.rand() < 0.5) continue;
    const y = s.pos.y + 4.2, c = s.pos.clone().add(s.inward.clone().multiplyScalar(0.55));
    if (y > 13) continue;
    b.box(5, 0.15, 1.1, shelf, { pos: V(c.x, y, c.z), ry: s.ry });
    for (let k = -1.5; k <= 1.5; k++) {
      const off = V(Math.cos(s.ry), 0, -Math.sin(s.ry)).multiplyScalar(k * 1.1);
      b.cyl(0.35, 0.35, 0.9, b.mat(['#e76f51', '#2a9d8f', '#e9c46a', '#f4a261'][(k + 1.5) | 0], { rough: 0.3 }), { pos: V(c.x, y + 0.52, c.z).add(off) });
      b.cyl(0.37, 0.37, 0.15, b.mat('#f1f1f1', { rough: 0.4 }), { pos: V(c.x, y + 1.02, c.z).add(off) });
    }
  }
}

// ---- Centro: parque de bolas ----
function decorateCentro(b) {
  const sat = ['#f22e3a', '#ffcc14', '#1f6bff', '#29c766'];
  // Cubos y cilindros de espuma (cobertura)
  for (const p of b.spots(8, { r: 0.9, h: 2, margin: 1.8 })) {
    const m = b.mat(sat[Math.floor(b.rand() * 4)], { rough: 0.85 });
    if (b.rand() < 0.5) b.box(1.6, 1.6, 1.6, m, { pos: p.clone().add(V(0, 0.8, 0)), ry: b.rand() * 3, solid: true });
    else b.cyl(0.8, 0.8, 1.7, m, { pos: p.clone().add(V(0, 0.85, 0)), solid: true }, 24);
  }
  // Piscinas de bolas (a ras de suelo, decorativas)
  for (const p of b.spots(4, { r: 2.4, h: 1.5, margin: 0.8 })) {
    const rim = b.mat(sat[Math.floor(b.rand() * 4)], { rough: 0.85 });
    b.add(new THREE.TorusGeometry(2.4, 0.18, 8, 36), rim, { pos: p.clone().add(V(0, 0.18, 0)), rx: Math.PI / 2 });
    for (let i = 0; i < 90; i++) {
      const a = b.rand() * Math.PI * 2, r = Math.sqrt(b.rand()) * 2.1;
      b.sphere(0.17, b.mat(sat[i % 4], { rough: 0.3 }), { pos: p.clone().add(V(Math.cos(a) * r, 0.1 + b.rand() * 0.12, Math.sin(a) * r)) }, 8);
    }
  }
  // Bolas sueltas por el suelo
  for (const p of b.spots(30, { r: 0.2, h: 1, margin: 0.2, gap: 0.8 })) b.sphere(0.17, b.mat(sat[Math.floor(b.rand() * 4)], { rough: 0.3 }), { pos: p.clone().add(V(0, 0.17, 0)) }, 8);
  // Guirnaldas de banderines cruzando el mapa
  const [x0, x1, z0, z1] = b.crop, cord = b.mat('#ffffff', { rough: 0.9 });
  for (let i = 0; i < 5; i++) {
    const x = x0 + (i + 0.6) * (x1 - x0) / 5.2, y = b.hangY - (i % 2) * 0.6;
    b.cyl(0.02, 0.02, z1 - z0, cord, { pos: V(x, y, (z0 + z1) / 2), rx: Math.PI / 2 }, 4);
    for (let z = z0 + 1; z < z1 - 1; z += 1.2) {
      const flag = new THREE.ConeGeometry(0.35, 0.8, 3).rotateX(Math.PI).scale(1, 1, 0.1);
      b.add(flag, b.mat(sat[Math.floor((z - z0) / 1.2) % 4], { rough: 0.8 }), { pos: V(x, y - 0.4, z), ry: Math.PI / 2 });
    }
  }
  // Arcoíris acolchados sobre los muros del borde
  const rain = ['#f22e3a', '#ff8c1a', '#ffcc14', '#29c766', '#1f6bff'];
  for (const w of b.wallPoints(16)) {
    if (b.rand() < 0.4) continue;
    const c = w.pos.clone().add(w.inward.clone().multiplyScalar(0.3));
    const y = Math.min(w.pos.y + 3.5, 11);
    rain.forEach((col, k) => b.add(new THREE.TorusGeometry(2.6 - k * 0.32, 0.16, 8, 24, Math.PI), b.mat(col, { rough: 0.8 }), { pos: V(c.x, y, c.z), ry: w.ry }));
  }
}

// ---- Este: almacén de juguetes de noche ----
function decorateEste(b) {
  const toy = ['#ff5c9e', '#33d9f2', '#ffd126', '#59d959', '#f2473a', '#9e6bff'];
  // Bloques de construcción gigantes (cobertura)
  for (const p of b.spots(9, { r: 1.2, h: 2, margin: 2 })) {
    const m = b.mat(toy[Math.floor(b.rand() * toy.length)], { rough: 0.35 }), ry = Math.floor(b.rand() * 2) * Math.PI / 2;
    const tall = b.rand() < 0.4 ? 2 : 1;
    b.box(2.4, 1.2 * tall, 1.2, m, { pos: p.clone().add(V(0, 0.6 * tall, 0)), ry, solid: true });
    for (const k of [-0.9, -0.3, 0.3, 0.9]) for (const s of [-0.3, 0.3]) {
      b.cyl(0.2, 0.2, 0.2, m, { pos: p.clone().add(V(Math.cos(ry) * k + Math.sin(ry) * s, 1.2 * tall + 0.1, -Math.sin(ry) * k + Math.cos(ry) * s)) }, 12);
    }
  }
  // Pelotas grandes de rayas
  for (const p of b.spots(6, { r: 1.0, h: 2.2, margin: 1.5 })) {
    b.sphere(1.0, b.mat(toy[Math.floor(b.rand() * toy.length)], { rough: 0.3 }), { pos: p.clone().add(V(0, 1.0, 0)), solid: true }, 24);
    b.add(new THREE.TorusGeometry(1.0, 0.12, 8, 28), b.mat('#ffffff', { rough: 0.3 }), { pos: p.clone().add(V(0, 1.0, 0)), rx: b.rand() * 3, ry: b.rand() * 3 });
  }
  // Carretilla elevadora
  for (const p of b.spots(1, { r: 2.0, h: 4, margin: 1.5 })) {
    const yel = b.mat('#ffc21a', { rough: 0.5 }), blk = b.mat('#2a2633', { rough: 0.7 });
    b.box(2.4, 1.4, 1.6, yel, { pos: p.clone().add(V(0, 1.0, 0)), solid: true });
    b.box(0.12, 2.6, 1.6, blk, { pos: p.clone().add(V(-0.9, 2.6, 0)) });
    b.box(0.12, 0.12, 1.6, blk, { pos: p.clone().add(V(-0.9, 3.9, 0)) });
    for (const dz of [-0.75, 0.75]) b.box(0.12, 3.6, 0.15, blk, { pos: p.clone().add(V(1.15, 1.8, dz)) });
    for (const dz of [-0.45, 0.45]) b.box(1.5, 0.08, 0.2, blk, { pos: p.clone().add(V(1.95, 0.25, dz)) });
    for (const [dx, dz] of [[-0.8, -0.85], [0.8, -0.85], [-0.8, 0.85], [0.8, 0.85]]) b.cyl(0.4, 0.4, 0.3, blk, { pos: p.clone().add(V(dx, 0.4, dz)), rx: Math.PI / 2 }, 16);
  }
  // Carteles de neón en los muros
  const neon = (c) => b.mat(c, { rough: 0.3, emissive: c, ei: 2.2 });
  for (const w of b.wallPoints(13)) {
    if (b.rand() < 0.35) continue;
    const c = w.pos.clone().add(w.inward.clone().multiplyScalar(0.25)), y = Math.min(w.pos.y + 4.5 + b.rand() * 3, 12.5);
    const col = b.rand() < 0.5 ? '#3ff7ff' : '#ff4fc0';
    const kind = b.rand();
    if (kind < 0.4) b.add(new THREE.TorusGeometry(1.0, 0.07, 8, 32), neon(col), { pos: V(c.x, y, c.z), ry: w.ry });
    else if (kind < 0.7) {
      // Estrella
      for (let k = 0; k < 5; k++) b.box(0.12, 1.9, 0.08, neon(col), { pos: V(c.x, y, c.z), ry: w.ry, rz: k * Math.PI / 5 });
    } else {
      // Rayo
      b.box(0.12, 1.3, 0.08, neon('#ffe53f'), { pos: V(c.x, y + 0.4, c.z), ry: w.ry, rz: 0.5 });
      b.box(0.12, 1.3, 0.08, neon('#ffe53f'), { pos: V(c.x, y - 0.4, c.z), ry: w.ry, rz: 0.5 });
      b.box(0.9, 0.12, 0.08, neon('#ffe53f'), { pos: V(c.x, y, c.z), ry: w.ry });
    }
  }
  // Tiras de luz colgadas a lo largo del almacén (marcan los carriles de punta a punta)
  const [x0, x1, z0, z1] = b.crop, cx = (x0 + x1) / 2;
  for (let k = -2; k <= 2; k++) {
    const x = cx + k * 10;
    if (x < x0 + 2 || x > x1 - 2) continue;
    b.box(0.25, 0.12, z1 - z0 - 4, neon(k % 2 ? '#ff4fc0' : '#3ff7ff'), { pos: V(x, b.hangY + 0.6, (z0 + z1) / 2) });
  }
}

// ---------- Entrada ----------

// Viste el mapa `id` si tiene tema. Se llama antes de crear el juego (la colisión ya incluye la cobertura nueva).
export function applyMapTheme(id, engine, world, crop) {
  const theme = THEMES[id];
  if (!theme || !crop) return;
  theme.id = id;
  const b = new Builder(world, engine.scene, crop, [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  const center = new THREE.Vector2((crop[0] + crop[1]) / 2, (crop[2] + crop[3]) / 2);
  const struct = makeThemeMaterial(theme, 'struct', b.minY, center), obst = makeThemeMaterial(theme, 'obst', b.minY, center);
  for (const m of world.group.children) if (m.isMesh) m.material = m.name.includes('Obstacles') ? obst : struct;
  applyEnv(engine, theme.env);
  theme.decorate(b);
  b.finish();
}
