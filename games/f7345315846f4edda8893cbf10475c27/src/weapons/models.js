import * as THREE from 'three';
import { makeGLTFLoader } from '../core/gltf.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Modelos de armas en primera persona (de Rivals Shooter).
// Primero se usan los de bloques; cuando carga assets/weapons/weapons.glb (Blender) se cambian por esos.
// Espacio del modelo: origen en la empuñadura, cañón hacia -Z.
const COL = {
  gun: '#3d4554',
  gun2: '#56627a',
  barrel: '#2a3039',
  accent: '#ffc93c',
  team: '#4a86ff',
  glove: '#23272e',
  metal: '#dfe6ee',
};

// Rol de cada pieza según su color: el Arsenal oculta mangas y guantes en la vista previa
const ROLE_BY_COLOR = {
  [COL.gun]: 'body', [COL.gun2]: 'body2', [COL.barrel]: 'barrel', [COL.accent]: 'accent',
  [COL.metal]: 'metal', [COL.team]: 'sleeve', [COL.glove]: 'glove',
};

const materials = new Map();
function mat(color, metal = false) {
  const key = color + metal;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: metal ? 0.3 : 0.7, metalness: metal ? 0.6 : 0.05,
    }));
  }
  return materials.get(key);
}

function part(group, w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0, metal = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, metal));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.userData.role = ROLE_BY_COLOR[color] ?? 'body';
  group.add(mesh);
  return mesh;
}

let flashTexture = null;
function getFlashTexture() {
  if (flashTexture) return flashTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  grad.addColorStop(0, 'rgba(255,255,240,1)');
  grad.addColorStop(0.3, 'rgba(255,210,110,0.9)');
  grad.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = grad;
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(-5, 0);
    g.lineTo(0, -31);
    g.lineTo(5, 0);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, 14, 0, Math.PI * 2);
  g.fill();
  flashTexture = new THREE.CanvasTexture(c);
  flashTexture.colorSpace = THREE.SRGBColorSpace;
  return flashTexture;
}

// Fogonazo en la boca del cañón (se muestra unos ms al disparar)
function addMuzzle(group, x, y, z) {
  const muzzle = new THREE.Object3D();
  muzzle.position.set(x, y, z);
  group.add(muzzle);
  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.24),
    new THREE.MeshBasicMaterial({
      map: getFlashTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  flash.visible = false;
  flash.name = 'muzzleFlash';
  muzzle.add(flash);
  group.userData.flash = flash;
}

// ---------- Modelos de bloques (respaldo mientras carga el .glb) ----------
function rifle() {
  const g = new THREE.Group();
  part(g, 0.07, 0.1, 0.42, 0, 0, -0.12, COL.gun); // cuerpo
  part(g, 0.072, 0.025, 0.25, 0, 0.02, -0.1, COL.team); // franja
  part(g, 0.08, 0.08, 0.24, 0, -0.005, -0.44, COL.gun2); // guardamanos
  part(g, 0.032, 0.032, 0.16, 0, 0.01, -0.63, COL.barrel); // cañón
  part(g, 0.052, 0.16, 0.085, 0, -0.12, -0.17, COL.accent, 0.25); // cargador
  part(g, 0.055, 0.13, 0.06, 0, -0.1, 0.02, COL.gun, -0.35); // empuñadura
  part(g, 0.06, 0.1, 0.2, 0, -0.015, 0.2, COL.gun); // culata
  part(g, 0.035, 0.04, 0.07, 0, 0.07, -0.13, COL.barrel); // mira
  part(g, 0.012, 0.018, 0.012, 0, 0.098, -0.13, COL.accent);
  part(g, 0.085, 0.09, 0.11, 0, -0.1, 0.04, COL.glove); // mano derecha
  part(g, 0.09, 0.07, 0.12, 0, -0.06, -0.42, COL.glove); // mano izquierda
  part(g, 0.11, 0.11, 0.5, 0.02, -0.23, 0.27, COL.team, 0.5); // mangas
  part(g, 0.1, 0.1, 0.6, -0.16, -0.18, -0.2, COL.team, 0.45, -0.6);
  addMuzzle(g, 0, 0.01, -0.72);
  g.userData.hip = new THREE.Vector3(0.16, -0.18, -0.56);
  g.userData.ads = new THREE.Vector3(0, -0.1, -0.42);
  return g;
}

function pistol() {
  const g = new THREE.Group();
  part(g, 0.045, 0.055, 0.2, 0, 0.03, -0.09, COL.gun); // corredera
  part(g, 0.047, 0.015, 0.1, 0, 0.03, -0.06, COL.team);
  part(g, 0.04, 0.04, 0.17, 0, -0.01, -0.08, COL.gun2); // armazón
  part(g, 0.042, 0.12, 0.06, 0, -0.075, 0, COL.accent, -0.25); // empuñadura
  part(g, 0.012, 0.016, 0.012, 0, 0.064, -0.18, COL.accent); // miras
  part(g, 0.03, 0.014, 0.012, 0, 0.064, 0, COL.barrel);
  part(g, 0.075, 0.085, 0.1, 0, -0.08, 0.02, COL.glove); // mano
  part(g, 0.1, 0.1, 0.5, 0.02, -0.2, 0.25, COL.team, 0.5); // mangas
  part(g, 0.1, 0.1, 0.5, -0.12, -0.2, 0.22, COL.team, 0.5, -0.4);
  addMuzzle(g, 0, 0.03, -0.2);
  g.userData.hip = new THREE.Vector3(0.14, -0.15, -0.48);
  g.userData.ads = new THREE.Vector3(0, -0.066, -0.38);
  return g;
}

function knife() {
  const g = new THREE.Group();
  const pose = new THREE.Group();
  pose.rotation.set(0.35, 0.2, -0.25);
  g.add(pose);
  part(pose, 0.035, 0.04, 0.12, 0, 0, 0, COL.gun); // mango
  part(pose, 0.075, 0.022, 0.022, 0, 0, -0.07, COL.accent); // guarda
  part(pose, 0.012, 0.05, 0.2, 0, 0.008, -0.18, COL.metal, 0, 0, 0, true); // hoja
  part(pose, 0.012, 0.028, 0.05, 0, 0.0, -0.3, COL.metal, 0, 0, 0, true);
  part(pose, 0.08, 0.08, 0.1, 0, -0.005, 0, COL.glove); // mano
  part(pose, 0.1, 0.1, 0.5, 0.02, -0.12, 0.25, COL.team, 0.5); // manga
  g.userData.hip = new THREE.Vector3(0.18, -0.18, -0.46);
  g.userData.ads = g.userData.hip;
  return g;
}

// Manos genéricas para armas largas: derecha en la empuñadura, izquierda delante
function longArms(g, frontZ) {
  part(g, 0.085, 0.09, 0.11, 0, -0.1, 0.04, COL.glove);
  part(g, 0.09, 0.07, 0.12, 0, -0.06, frontZ, COL.glove);
  part(g, 0.11, 0.11, 0.5, 0.02, -0.23, 0.27, COL.team, 0.5);
  part(g, 0.1, 0.1, 0.6, -0.16, -0.18, frontZ + 0.22, COL.team, 0.45, -0.6);
}

function smg() {
  const g = new THREE.Group();
  part(g, 0.065, 0.1, 0.3, 0, 0, -0.08, COL.gun);
  part(g, 0.067, 0.025, 0.18, 0, 0.02, -0.08, COL.team);
  part(g, 0.03, 0.03, 0.12, 0, 0.01, -0.29, COL.barrel);
  part(g, 0.045, 0.2, 0.06, 0, -0.14, -0.1, COL.accent); // cargador largo
  part(g, 0.05, 0.12, 0.055, 0, -0.1, 0.03, COL.gun, -0.35);
  part(g, 0.03, 0.06, 0.16, 0, 0, 0.14, COL.gun2); // culata plegable
  part(g, 0.03, 0.03, 0.05, 0, 0.065, -0.08, COL.barrel);
  part(g, 0.012, 0.016, 0.012, 0, 0.088, -0.08, COL.accent);
  longArms(g, -0.24);
  addMuzzle(g, 0, 0.01, -0.36);
  g.userData.hip = new THREE.Vector3(0.15, -0.17, -0.48);
  g.userData.ads = new THREE.Vector3(0, -0.09, -0.36);
  return g;
}

function shotgun() {
  const g = new THREE.Group();
  part(g, 0.07, 0.1, 0.3, 0, 0, -0.05, COL.gun);
  part(g, 0.045, 0.045, 0.5, 0, 0.025, -0.42, COL.barrel); // cañón
  part(g, 0.04, 0.04, 0.42, 0, -0.025, -0.38, COL.gun2); // tubo
  part(g, 0.07, 0.06, 0.16, 0, -0.03, -0.38, COL.accent); // corredera
  part(g, 0.055, 0.13, 0.06, 0, -0.1, 0.04, COL.gun, -0.35);
  part(g, 0.06, 0.11, 0.24, 0, -0.03, 0.22, COL.team); // culata
  part(g, 0.012, 0.016, 0.012, 0, 0.055, -0.65, COL.accent);
  longArms(g, -0.38);
  addMuzzle(g, 0, 0.025, -0.69);
  g.userData.hip = new THREE.Vector3(0.16, -0.19, -0.52);
  g.userData.ads = new THREE.Vector3(0, -0.07, -0.4);
  return g;
}

function sniper() {
  const g = new THREE.Group();
  part(g, 0.065, 0.1, 0.5, 0, 0, -0.1, COL.gun);
  part(g, 0.067, 0.025, 0.3, 0, 0.02, -0.1, COL.team);
  part(g, 0.03, 0.03, 0.45, 0, 0.015, -0.55, COL.barrel);
  part(g, 0.05, 0.05, 0.06, 0, 0.015, -0.8, COL.gun2); // freno de boca
  part(g, 0.055, 0.055, 0.28, 0, 0.1, -0.12, COL.barrel); // visor
  part(g, 0.07, 0.07, 0.04, 0, 0.1, -0.27, COL.gun2);
  part(g, 0.07, 0.07, 0.04, 0, 0.1, 0.03, COL.gun2);
  part(g, 0.05, 0.1, 0.07, 0, -0.1, -0.12, COL.accent); // cargador
  part(g, 0.055, 0.13, 0.06, 0, -0.1, 0.06, COL.gun, -0.35);
  part(g, 0.065, 0.12, 0.25, 0, -0.03, 0.27, COL.gun);
  longArms(g, -0.38);
  addMuzzle(g, 0, 0.015, -0.84);
  g.userData.hip = new THREE.Vector3(0.17, -0.2, -0.55);
  g.userData.ads = new THREE.Vector3(0, -0.1, -0.3);
  return g;
}

function revolver() {
  const g = new THREE.Group();
  part(g, 0.04, 0.045, 0.22, 0, 0.035, -0.12, COL.metal, 0, 0, 0, true); // cañón
  part(g, 0.06, 0.06, 0.08, 0, 0.02, -0.02, COL.gun); // tambor
  part(g, 0.045, 0.04, 0.1, 0, 0.0, 0.03, COL.gun2);
  part(g, 0.042, 0.12, 0.06, 0, -0.07, 0.04, COL.accent, -0.3);
  part(g, 0.012, 0.016, 0.012, 0, 0.066, -0.22, COL.accent);
  part(g, 0.075, 0.085, 0.1, 0, -0.07, 0.05, COL.glove);
  part(g, 0.1, 0.1, 0.5, 0.02, -0.19, 0.28, COL.team, 0.5);
  part(g, 0.1, 0.1, 0.5, -0.12, -0.19, 0.25, COL.team, 0.5, -0.4);
  addMuzzle(g, 0, 0.035, -0.24);
  g.userData.hip = new THREE.Vector3(0.15, -0.16, -0.46);
  g.userData.ads = new THREE.Vector3(0, -0.068, -0.4);
  return g;
}

function katana() {
  const g = new THREE.Group();
  const pose = new THREE.Group();
  pose.rotation.set(0.6, 0.35, -0.35);
  g.add(pose);
  part(pose, 0.035, 0.04, 0.2, 0, 0, 0.02, COL.gun); // mango
  part(pose, 0.09, 0.02, 0.06, 0, 0, -0.1, COL.accent); // tsuba
  part(pose, 0.01, 0.045, 0.75, 0, 0.005, -0.48, COL.metal, 0, 0, 0, true); // hoja
  part(pose, 0.08, 0.08, 0.1, 0, -0.005, 0.03, COL.glove);
  part(pose, 0.1, 0.1, 0.5, 0.02, -0.12, 0.28, COL.team, 0.5);
  g.userData.hip = new THREE.Vector3(0.2, -0.24, -0.45);
  g.userData.ads = g.userData.hip;
  return g;
}

const builders = { rifle, pistol, knife, smg, shotgun, sniper, revolver, katana };

// ---------- Modelos hechos en Blender (assets/weapons/weapons.glb) ----------
// Escala respecto a Blender y colocación en primera persona (cadera, Z al apuntar, pose de las armas blancas)
const MODEL_SCALE = 0.8;
const LAYOUT = {
  rifle: { hip: [0.16, -0.18, -0.58], adsZ: -0.62 },
  smg: { hip: [0.15, -0.17, -0.5], adsZ: -0.62 },
  shotgun: { hip: [0.16, -0.19, -0.56], adsZ: -0.7 },
  sniper: { hip: [0.17, -0.2, -0.6], adsZ: -0.48 },
  pistol: { hip: [0.14, -0.15, -0.46], adsZ: -0.42 },
  revolver: { hip: [0.15, -0.16, -0.48], adsZ: -0.5 },
  knife: { hip: [0.18, -0.18, -0.46], pose: [0.35, 0.2, -0.25] },
  katana: { hip: [0.22, -0.26, -0.5], pose: [0.45, 0.45, -0.5] },
};

// ---------- ARSENAL cartoon (assets/weapons/arsenal/<id>.glb) ----------
// Ya vienen normalizados desde Blender: origen en la empuñadura, cañón hacia -Z, tamaño real en metros.
// s: escala en primera persona · muzzle: boca del cañón (fogonazo) · pose: giro de las que se llevan en alto (mazo, bate)
const ARSENAL_LAYOUT = {
  mazo_sismico: { s: 1.25, hip: [0.36, -0.7, -0.85], pose: [-0.95, 0.25, -0.4] },
  // Cuchillo y katana con modelo nuevo (hoja hacia -Z, origen en el mango): misma pose que los de Rivals
  knife: { s: 1.05, hip: [0.27, -0.34, -0.5], pose: [0.55, 0.3, -0.12] },
  katana: { s: 0.8, hip: [0.31, -0.44, -0.62], pose: [0.7, 0.28, -0.18] },
  // Armas nuevas con modelo: las de mano llevan la hoja / púas hacia -Z y la misma pose que la katana
  espada_grande: { s: 0.72, hip: [0.33, -0.48, -0.66], pose: [0.72, 0.28, -0.2] },
  tridente: { s: 0.95, hip: [0.26, -0.22, -0.42], pose: [0.06, 0.1, 0.05] },
  hoja_cinetica: { s: 0.85, hip: [0.31, -0.44, -0.62], pose: [0.7, 0.28, -0.18] },
  shurikens: { s: 1, hip: [0.2, -0.2, -0.42], pose: [0.3, 0, 0] },
  pistola_cabezona: { s: 0.78, hip: [0.2, -0.2, -0.38], ads: [0, -0.16, -0.32], pose: [0, 0.14, 0], muzzle: [0, 0.06, -0.4] },
  pistola_botas_hielo: { s: 0.85, hip: [0.19, -0.17, -0.38], ads: [0, -0.13, -0.3], pose: [0, 0.14, 0], muzzle: [0, 0.05, -0.33] },
  granada_gas: { s: 0.62, hip: [0.2, -0.22, -0.45] },
  granada_tiempo: { s: 0.62, hip: [0.2, -0.22, -0.45] },
  granada_pegamento: { s: 0.62, hip: [0.2, -0.22, -0.45] },
  // Low Poly Stylized Gun (LimitLess): las piezas de color usan el material 'team' y se tiñen con el color de quien la lleva
  rifle: { s: 0.8, hip: [0.16, -0.18, -0.5], ads: [0, -0.12, -0.36], muzzle: [0, 0.04, -0.58] },
  sniper: { s: 0.8, hip: [0.17, -0.2, -0.52], ads: [0, -0.12, -0.34], muzzle: [0, 0.04, -0.75], keepAds: true },
  bate_home_run: { s: 0.9, hip: [0.34, -0.56, -0.7], pose: [-0.85, 0.2, -0.5] },
  francotirador_chincheta: { s: 0.8, hip: [0.19, -0.16, -0.4], ads: [0, -0.12, -0.3], pose: [0, 0.1, 0], muzzle: [0, 0.08, -0.49], keepAds: true },
  gancho_boxeo: { s: 0.85, hip: [0.2, -0.16, -0.36], ads: [0, -0.13, -0.3], pose: [0, 0.14, 0], muzzle: [0, 0.066, -0.5] },
  pistola_gravedad: { s: 0.8, hip: [0.2, -0.18, -0.4], ads: [0, -0.14, -0.32], pose: [0, 0.14, 0], muzzle: [0, 0.05, -0.4] },
  pistola_chicle: { s: 0.6, hip: [0.19, -0.19, -0.4], ads: [0, -0.15, -0.3], pose: [0, 0.14, 0], muzzle: [0, 0.05, -0.36] },
  canon_viento: { s: 0.8, hip: [0.21, -0.17, -0.4], ads: [0, -0.13, -0.3], pose: [0, 0.2, 0], muzzle: [0, 0.06, -0.4] },
  pistola_portales: { s: 0.6, hip: [0.21, -0.15, -0.42], ads: [0, -0.15, -0.32], pose: [0, 0.16, 0], muzzle: [0, 0.06, -0.39] },
  granada_agujero_negro: { s: 0.62, hip: [0.2, -0.22, -0.45] },
  guante_muelle: { s: 0.85, hip: [0.22, -0.2, -0.36], pose: [0, 0.12, 0], muzzle: [0, 0.04, -0.29] },
  sarten_rebote: { s: 0.55, hip: [0.26, -0.3, -0.42], pose: [0.9, 0.25, -0.6] },
  minigun_tostadora: { s: 0.46, hip: [0.25, -0.28, -0.52], pose: [0, 0.1, 0], muzzle: [0, 0.05, -0.58] },
  lanzalasers_prisma: { s: 0.78, hip: [0.12, -0.17, -0.42], ads: [0, -0.16, -0.32], pose: [0, 0.14, 0], muzzle: [0, 0.06, -0.4] },
  escopeta_confeti: { s: 0.85, hip: [0.2, -0.19, -0.42], pose: [0, 0.12, 0], muzzle: [0, 0.058, -0.56] },
  shotgun: { s: 0.8, hip: [0.16, -0.19, -0.5], muzzle: [0, 0.04, -0.55] },
  lanzaglobos: { s: 0.62, hip: [0.2, -0.22, -0.38], ads: [0, -0.2, -0.32], pose: [0, 0.14, 0], muzzle: [0, 0.08, -0.39] },
  pistola_escala: { s: 0.8, hip: [0.18, -0.18, -0.36], ads: [0, -0.14, -0.3], pose: [0, 0.14, 0], muzzle: [0, 0.097, -0.38] },
  rayo_hielo: { s: 0.78, hip: [0.19, -0.19, -0.37], ads: [0, -0.14, -0.3], pose: [0, 0.14, 0], muzzle: [0, 0.05, -0.36] },
  bazuca_bolos: { s: 0.78, hip: [0.24, -0.2, -0.5], ads: [0.12, -0.16, -0.45], pose: [0, 0.1, 0], muzzle: [0, 0.08, -0.72] },
  mina_trampolin: { s: 0.34, hip: [0.2, -0.3, -0.5], pose: [0.3, 0, 0] },
  pato_kamikaze: { s: 0.45, hip: [0.2, -0.3, -0.5], pose: [0.2, 0.4, 0] },
};
export const ARSENAL_IDS = Object.keys(ARSENAL_LAYOUT);
// Boca del cañón en el espacio del modelo (la usan los proyectiles que salen del arma)
export const muzzleOf = (id) => ARSENAL_LAYOUT[id]?.muzzle;

// Guante Muelle: cuerpo de pistola detrás del guante, con empuñadura y el muelle a la vista
function makeGloveGun() {
  const g = new THREE.Group();
  const dark = mat('#2c313b'), metal = mat('#c9ced6', true), accent = mat('#ffc93c');
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.26, 16).rotateX(Math.PI / 2), dark);
  body.position.set(0, 0.0, 0.26);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.04, 16).rotateX(Math.PI / 2), accent);
  band.position.set(0, 0.0, 0.18);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.08), dark);
  grip.position.set(0, -0.11, 0.33); grip.rotation.x = -0.35;
  const trigger = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 14), metal);
  trigger.position.set(0, -0.06, 0.26); trigger.rotation.y = Math.PI / 2;
  const coil = new THREE.Mesh(new THREE.TorusKnotGeometry(0.035, 0.007, 64, 6, 1, 6).scale(1, 1, 2.2), metal);
  coil.position.set(0, 0, 0.1);
  g.add(body, band, grip, trigger, coil);
  return g;
}

// Granada pegajosa hecha a mano: bola rosa brillante cubierta de pegote, con goterones colgando,
// tapa metálica, palanca y anilla (el modelo descargado era una granada de fragmentación tumbada)
function makeStickyGrenade() {
  const g = new THREE.Group();
  const goo = new THREE.MeshStandardMaterial({ color: '#ff3d9a', roughness: 0.18, metalness: 0, emissive: '#7a0a42', emissiveIntensity: 0.35 });
  const gooLight = new THREE.MeshStandardMaterial({ color: '#ff8ac8', roughness: 0.1, metalness: 0, emissive: '#a01a5a', emissiveIntensity: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: '#b9c0cc', roughness: 0.3, metalness: 0.75 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: '#3a3f4a', roughness: 0.45, metalness: 0.6 });
  const brass = new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.25, metalness: 0.8 });
  // Cuerpo: esfera algo achatada
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 18), goo);
  body.scale.set(1, 0.95, 1);
  g.add(body);
  // Banda oscura en el ecuador (la "carcasa" que asoma bajo el pegote)
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.007, 8, 32), darkSteel);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  // Pegotes por encima (bultitos brillantes)
  const blobs = [[0.04, 0.045, 0.03, 0.026], [-0.045, 0.03, 0.035, 0.022], [0.0, 0.02, -0.06, 0.024], [0.055, -0.01, -0.03, 0.02], [-0.03, -0.035, -0.05, 0.022], [-0.06, 0.0, -0.01, 0.018], [0.02, -0.05, 0.05, 0.02]];
  for (const [x, y, z, r] of blobs) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), Math.random() < 0.5 ? goo : gooLight);
    b.position.set(x, y, z);
    g.add(b);
  }
  // Goterones colgando por debajo (cápsulas estiradas con una gota al final)
  // (cortos y gordos, pegados al cuerpo: si son largos parecen patitas)
  for (const [x, z, len, r] of [[0.025, 0.03, 0.022, 0.014], [-0.03, -0.02, 0.012, 0.012]]) {
    const drip = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), gooLight);
    drip.scale.set(1, 1.6, 1);
    drip.position.set(x, -0.058 - len * 0.5, z);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 10, 8), goo);
    drop.position.set(x, -0.058 - len - r * 0.6, z);
    g.add(drip, drop);
  }
  // Tapa (espoleta) metálica arriba
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 16), steel);
  cap.position.y = 0.078;
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.012, 16), darkSteel);
  capTop.position.y = 0.098;
  g.add(cap, capTop);
  // Palanca (cuchara) que baja pegada a un lado
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.085, 0.006), steel);
  lever.position.set(0.0, 0.05, 0.066);
  lever.rotation.x = 0.3;
  const leverTop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.03), steel);
  leverTop.position.set(0, 0.096, 0.03);
  g.add(lever, leverTop);
  // Anilla
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0035, 8, 20), brass);
  ring.position.set(-0.03, 0.095, 0);
  ring.rotation.y = Math.PI / 2;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.03, 6), brass);
  pin.rotation.z = Math.PI / 2;
  pin.position.set(-0.012, 0.092, 0);
  g.add(ring, pin);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.role = 'body'; } });
  // Tamaño parecido al de las otras granadas (≈0,26 m de alto)
  g.scale.setScalar(1.45);
  return g;
}

function buildArsenalTemplate(id, scene) {
  const L = ARSENAL_LAYOUT[id];
  if (id === 'granada_pegamento') scene = makeStickyGrenade();
  const g = new THREE.Group();
  const inner = new THREE.Group();
  scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.role = o.material.name === 'team' ? 'team' : 'body'; } });
  inner.add(scene);
  if (id === 'guante_muelle') scene.add(makeGloveGun());
  if (L.s) inner.scale.setScalar(L.s); // tamaño en primera persona (que no tape media pantalla)
  if (L.pose) inner.rotation.set(...L.pose);
  g.add(inner);
  if (L.muzzle) addMuzzle(inner, ...L.muzzle);
  g.userData.hip = new THREE.Vector3(...L.hip);
  // Apuntar acerca el arma un poco hacia el centro pero sin taparte la mira (salvo las de mira telescópica)
  g.userData.ads = L.keepAds && L.ads ? new THREE.Vector3(...L.ads) : new THREE.Vector3(L.hip[0] * 0.55, L.hip[1] - 0.02, L.hip[2] - 0.02);
  return g;
}

// Respaldo mientras cargan: una caja del color del arma
function placeholder(id) {
  const g = new THREE.Group();
  const L = ARSENAL_LAYOUT[id];
  const vertical = Math.abs(L?.pose?.[0] ?? 0) > 0.3;
  part(g, 0.08, vertical ? 0.8 : 0.1, vertical ? 0.08 : 0.5, 0, vertical ? 0.3 : 0, vertical ? 0 : -0.2, COL.accent);
  g.userData.hip = new THREE.Vector3(...(L?.hip ?? [0.18, -0.2, -0.45]));
  g.userData.ads = g.userData.hip;
  return g;
}

let templates = null;
let readyResolve;
// Se resuelve cuando ya están cargados los modelos de Blender (antes se usan los de bloques)
export const templatesReady = new Promise((r) => { readyResolve = r; });
// ¿Ya está el modelo de verdad de esta arma? (las del Arsenal llegan en segundo plano)
export const hasRealModel = (id) => !ARSENAL_IDS.includes(id) || id === 'granada_pegamento' || !!templates?.[id];
// Espera a que llegue el modelo de verdad (como mucho maxMs)
export async function whenRealModel(id, maxMs = 120000) {
  await templatesReady;
  for (let t = 0; !hasRealModel(id) && t < maxMs; t += 250) await new Promise((r) => setTimeout(r, 250));
  return hasRealModel(id);
}

// Une las piezas de cada material en una sola malla (menos llamadas de dibujo)
// y localiza los marcadores Sight (punto de mira) y Muzzle (boca del cañón)
function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map();
  const markers = {};
  root.traverse((o) => {
    if (o.isMesh) {
      const g = o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(g.index ? g.toNonIndexed() : g);
    } else if (o !== root && /^(Sight|Muzzle)/.test(o.name)) {
      markers[o.name.startsWith('Sight') ? 'sight' : 'muzzle'] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    }
  });
  const group = new THREE.Group();
  for (const [material, geos] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), material);
    mesh.userData.role = material.name; // en el .glb los materiales se llaman por su rol (sleeve, glove...)
    group.add(mesh);
  }
  return { group, markers };
}

function buildTemplate(id, root) {
  const { group, markers } = mergeByMaterial(root);
  const L = LAYOUT[id];
  const s = MODEL_SCALE;
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.scale.setScalar(s);
  inner.add(group);
  if (L.pose) inner.rotation.set(...L.pose);
  g.add(inner);
  if (markers.muzzle) addMuzzle(inner, markers.muzzle.x, markers.muzzle.y, markers.muzzle.z);
  g.userData.hip = new THREE.Vector3(...L.hip);
  // Al apuntar, el punto de mira queda alineado con el centro de la pantalla
  // Solo el francotirador alinea la mira al centro; el resto se acerca un poco sin tapar la vista
  g.userData.ads = id === 'sniper' && markers.sight && L.adsZ !== undefined
    ? new THREE.Vector3(-markers.sight.x * s, -markers.sight.y * s, L.adsZ)
    : new THREE.Vector3(L.hip[0] * 0.55, L.hip[1] - 0.02, L.hip[2] - 0.02);
  return g;
}

// first: armas que se cargan antes (las equipadas: se ven en la mano enseguida).
// El resto llega después en segundo plano y se avisa con onMore(ids) para que se reconstruyan.
export async function loadWeaponTemplates(url = 'assets/weapons/weapons.glb', { first = [], onMore } = {}) {
  const loader = makeGLTFLoader();
  // La granada pegajosa se hace a mano (no hace falta bajar su .glb de 1,3 MB)
  const loadOne = (id) => id === 'granada_pegamento' ? Promise.resolve({ scene: new THREE.Group() })
    : loader.loadAsync(`assets/weapons/arsenal/${id}.glb`).catch((e) => { console.warn('[Arsenal]', id, e); return null; });
  const firstIds = ARSENAL_IDS.filter((id) => first.includes(id));
  const restIds = ARSENAL_IDS.filter((id) => !first.includes(id));
  const [gltf, ...arsenal] = await Promise.all([loader.loadAsync(url), ...firstIds.map(loadOne)]);
  const out = {};
  for (const node of gltf.scene.children) {
    if (!LAYOUT[node.name]) continue; // el .glb trae más armas de Rivals: solo se usan las de este proyecto
    node.position.set(0, 0, 0);
    out[node.name] = buildTemplate(node.name, node);
  }
  firstIds.forEach((id, i) => { if (arsenal[i]) out[id] = buildArsenalTemplate(id, arsenal[i].scene); });
  templates = out;
  readyResolve(out);
  // Las demás, en tandas pequeñas para no ahogar la red mientras se juega
  (async () => {
    for (let i = 0; i < restIds.length; i += 12) {
      const ids = restIds.slice(i, i + 12);
      const got = await Promise.all(ids.map(loadOne));
      ids.forEach((id, j) => { if (got[j]) out[id] = buildArsenalTemplate(id, got[j].scene); });
      onMore?.(ids);
    }
    // Las que aun así fallaron (red caída un rato): otra pasada cada 10 s hasta que lleguen todas
    for (let pass = 0; pass < 6; pass++) {
      const missing = ARSENAL_IDS.filter((id) => !out[id]);
      if (!missing.length) break;
      await new Promise((r) => setTimeout(r, 10000));
      const got = await Promise.all(missing.map(loadOne));
      missing.forEach((id, j) => { if (got[j]) out[id] = buildArsenalTemplate(id, got[j].scene); });
      onMore?.(missing);
    }
  })();
  return out;
}

// Color de las piezas 'team' cuando no se pasa otro (el tuyo: vista en primera persona y Arsenal)
let teamColor = new THREE.Color('#4a86ff');
export function setWeaponTeamColor(color) { teamColor = new THREE.Color(color); }

export function buildWeaponModel(id, color = teamColor) {
  const g = buildWeaponModelRaw(id, color);
  g.userData.fake = !hasRealModel(id);
  return g;
}
function buildWeaponModelRaw(id, color) {
  if (templates?.[id]) {
    const g = templates[id].clone(true);
    // clone() copia userData pasándolo por JSON: se recuperan los vectores reales de cadera/mira
    g.userData = { ...templates[id].userData, flash: null };
    g.traverse((o) => {
      if (o.name === 'muzzleFlash') g.userData.flash = o;
      if (o.isMesh && o.userData.role === 'team') { o.material = o.material.clone(); o.material.color.set(color); }
    });
    return g;
  }
  return builders[id]?.() ?? placeholder(id); // modelos de bloques si aún no se han cargado
}
