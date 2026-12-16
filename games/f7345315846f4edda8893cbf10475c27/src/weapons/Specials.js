import { t } from '../system/i18n/index.js';
import * as THREE from 'three';
import { buildWeaponModel } from './models.js';
import { SIZE } from '../core/config.js';
import { installExtras } from './SpecialsExtra.js';
import { installNew } from './SpecialsNew.js';
import { Vfx } from './Vfx.js';
import { makeBlackHole, makeGumBubble, makeGumBall, makeRock } from './WeaponFx.js';

// Cadena del gancho: eslabones instanciados
const MAX_LINKS = 700, LINK_STEP = 0.07; // 700 × 7 cm = 49 m (el alcance es 45)
const linkGeo = new THREE.TorusGeometry(0.03, 0.009, 6, 12).scale(1, 1.6, 1).rotateX(Math.PI / 2);
const linkMat = new THREE.MeshStandardMaterial({ color: '#b8bec9', metalness: 0.3, roughness: 0.35 });
const _lm = new THREE.Matrix4(), _lp = new THREE.Vector3(), _lq = new THREE.Quaternion(), _lq2 = new THREE.Quaternion();
const _lr = new THREE.Quaternion(), _ls = new THREE.Vector3(), _lz = new THREE.Vector3();

// Todo lo que las armas del ARSENAL dejan en el mundo: balas cartoon, chinchetas, onda del mazo,
// ráfagas de viento, guante del gancho, chicles, agujero negro, portales y estrellas "POW".
// Pensado para móvil: pocos objetos, geometrías compartidas y nada de físicas pesadas.

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _zero = new THREE.Vector3();
const _pc = new THREE.Vector3();
const _pn = new THREE.Vector3(), _pq3 = new THREE.Vector3(), _pv3 = new THREE.Vector3(), _pvel = new THREE.Vector3();
const _ray = new THREE.Ray();
const rand = (a) => (Math.random() * 2 - 1) * a;
// Orienta un objeto para que su -Z apunte a target (lookAt apunta +Z)
const aimNeg = (obj, target) => obj.lookAt(_b.copy(obj.position).multiplyScalar(2).sub(target));

// ---------- Texturas dibujadas en un canvas ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Impacto: onda blanca suave + rayas de velocidad (en vez de la estrella de cómic)
const ringTex = canvasTex(128, (g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, s * 0.28, s / 2, s / 2, s * 0.5);
  grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.55, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
});
const linesTex = canvasTex(128, (g, s) => {
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (i % 2) * 0.15, r0 = s * (0.16 + (i % 3) * 0.04), r1 = s * (0.4 + (i % 2) * 0.08);
    g.beginPath();
    g.moveTo(Math.cos(a - 0.05) * r0, Math.sin(a - 0.05) * r0);
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.lineTo(Math.cos(a + 0.05) * r0, Math.sin(a + 0.05) * r0);
    g.fillStyle = '#fff'; g.fill();
  }
});
// Palabras de cómic graciosas (se ven en los golpes gordos)
const powWords = () => t('pow.words').split('|');
const wordTex = new Map();
function powWord(w) {
  if (wordTex.has(w)) return wordTex.get(w);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'italic 900 74px "Barlow Condensed", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.translate(128, 64); g.rotate(-0.12);
  g.lineJoin = 'round';
  g.lineWidth = 16; g.strokeStyle = '#1b0f2e'; g.strokeText(w, 0, 0);
  const grd = g.createLinearGradient(0, -30, 0, 30);
  grd.addColorStop(0, '#fff6a8'); grd.addColorStop(0.5, '#ffd23c'); grd.addColorStop(1, '#ff7a2e');
  g.fillStyle = grd; g.fillText(w, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  wordTex.set(w, t);
  return t;
}
// Remolino (portales y agujero negro)
const swirlTex = canvasTex(256, (g, s) => {
  g.translate(s / 2, s / 2);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(-s / 2, -s / 2, s, s);
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = s * 0.05;
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    for (let i = 0; i < 60; i++) {
      const t = i / 60, a = t * Math.PI * 3 + (k * Math.PI) / 2, r = t * s * 0.5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
  }
});
// Grieta en el suelo (mazo)
const crackTex = canvasTex(256, (g, s) => {
  g.translate(s / 2, s / 2);
  g.strokeStyle = 'rgba(25,25,35,0.85)';
  g.lineCap = 'round';
  for (let k = 0; k < 11; k++) {
    let a = (k / 11) * Math.PI * 2 + Math.random() * 0.3, r = s * 0.05;
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    while (r < s * 0.47) {
      r += s * (0.05 + Math.random() * 0.06);
      a += (Math.random() - 0.5) * 0.5;
      g.lineWidth = Math.max(1.5, g.lineWidth * 0.8);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(25,25,35,0.6)';
  g.beginPath(); g.arc(0, 0, s * 0.08, 0, Math.PI * 2); g.fill();
});
const softTex = canvasTex(64, (g, s) => {
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
});

// ---------- Geometrías y materiales compartidos ----------
const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
const bulletCore = new THREE.SphereGeometry(1, 10, 6).scale(0.045, 0.045, 0.32);
const ringGeo = new THREE.TorusGeometry(1, 0.06, 8, 40);
const planeGeo = new THREE.PlaneGeometry(1, 1);
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5); // de 0 a 1 en +Z
const additive = (color, opacity = 1) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
});
const pinkMat = new THREE.MeshStandardMaterial({ color: '#ff7ac8', roughness: 0.35 });
const bubbleMat = new THREE.MeshStandardMaterial({ color: '#ff9bd6', roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
const pinkParticle = new THREE.MeshBasicMaterial({ color: '#ff6ec4' });
const purpleParticle = new THREE.MeshBasicMaterial({ color: '#b56bff' });
const whiteParticle = new THREE.MeshBasicMaterial({ color: '#ffffff' });

// Chincheta gigante: cabeza roja de plástico y aguja metálica (apunta a -Z)
function makeTack() {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ff3b4f', roughness: 0.3 }));
  head.position.z = 0.05;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), head.material);
  dome.position.z = 0.08;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 12).rotateX(Math.PI / 2), head.material);
  neck.position.z = 0;
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.26, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d9dee6', metalness: 0.8, roughness: 0.25 }));
  needle.position.z = -0.15;
  g.add(head, dome, neck, needle);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Guante de boxeo del gancho (mira a -Z)
function makeGlove() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#e8333a', roughness: 0.4 });
  const fist = new THREE.Mesh(sphereGeo, red);
  fist.scale.set(0.14, 0.13, 0.16);
  const thumb = new THREE.Mesh(sphereGeo, red);
  thumb.scale.set(0.05, 0.07, 0.07);
  thumb.position.set(0.12, -0.02, -0.02);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.1, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
  cuff.position.z = 0.15;
  g.add(fist, thumb, cuff);
  return g;
}

// Portal con forma de PUERTA (alto, con los extremos redondeados) y aro de neón grueso que brilla.
// Medidas en metros: tamaño de una persona para que se vea y se cruce como una puerta.
export const PORTAL_W = 1.56, PORTAL_H = 3.0; // un 20 % más grande que al principio
const PORTAL_R = PORTAL_W / 2;
function portalShape(w, h) {
  const r = w / 2, s = new THREE.Shape(), hy = h / 2 - r;
  s.moveTo(-r, -hy);
  s.lineTo(-r, hy);
  s.absarc(0, hy, r, Math.PI, 0, true);
  s.lineTo(r, -hy);
  s.absarc(0, -hy, r, 0, Math.PI, true);
  return s;
}
const portalViewGeo = new THREE.ShapeGeometry(portalShape(PORTAL_W, PORTAL_H), 32);
const portalTunnelGeo = new THREE.ExtrudeGeometry(portalShape(PORTAL_W - 0.02, PORTAL_H - 0.02), { depth: 0.7, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.7);
// Aro de neón: un quad algo más grande que la puerta; el shader calcula la distancia al contorno (SDF de cápsula)
// y pinta un borde grueso muy brillante (casi blanco por dentro) con un resplandor que se apaga hacia fuera
const NEON_PAD = 0.5;
const neonGeo = new THREE.PlaneGeometry(PORTAL_W + NEON_PAD * 2, PORTAL_H + NEON_PAD * 2);
const NEON_VS = 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const NEON_FS = /* glsl */ `
  uniform vec3 uCore; uniform vec3 uEdge; uniform float uTime; uniform float uR; uniform float uHy;
  varying vec2 vP;
  void main() {
    // Distancia con signo al contorno de la cápsula (negativa dentro)
    float d = length(vec2(vP.x, max(abs(vP.y) - uHy, 0.0))) - uR;
    float t = 0.19; // grosor del tubo de neón
    float tube = 1.0 - smoothstep(t * 0.5, t * 0.5 + 0.02, abs(d - t * 0.5));
    float hot = 1.0 - smoothstep(0.0, t * 0.32, abs(d - t * 0.5));           // centro casi blanco
    float glowOut = exp(-max(d - t, 0.0) * 9.0) * step(t, d);                   // resplandor hacia fuera
    float glowIn = exp(-max(-d, 0.0) * 22.0) * step(d, 0.0) * 0.6;              // un poco hacia dentro
    float flick = 0.92 + 0.08 * sin(uTime * 9.0 + vP.y * 3.0);
    vec3 col = mix(uEdge, uCore, hot) * tube * 1.6 + uEdge * (glowOut * 0.9 + glowIn) * flick;
    float a = clamp(tube + glowOut * 0.8 + glowIn, 0.0, 1.0);
    gl_FragColor = vec4(col * flick, a);
  }`;
function makePortal(core, edge) {
  const g = new THREE.Group();
  const neon = new THREE.Mesh(neonGeo, new THREE.ShaderMaterial({
    uniforms: { uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge) }, uTime: { value: 0 }, uR: { value: PORTAL_R }, uHy: { value: PORTAL_H / 2 - PORTAL_R } },
    vertexShader: NEON_VS, fragmentShader: NEON_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
  }));
  neon.position.z = 0.012;
  neon.renderOrder = 6;
  // Hasta que haya los dos portales: interior del color, oscurecido (como una puerta cerrada que brilla)
  const closed = new THREE.Mesh(portalViewGeo, new THREE.MeshBasicMaterial({ color: edge, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  closed.position.z = 0.004;
  g.add(closed, neon);
  g.userData.neon = neon;
  g.userData.closed = closed;
  return g;
}

// ---------- Vista a través de los portales ----------
// Cada portal muestra lo que se ve saliendo por el otro: cámara virtual (otro · giro 180° · inversa de este)
// con el plano cercano oblicuo en el portal de salida (si no, la pared de detrás taparía la vista).
const portalViewMat = (tex) => new THREE.ShaderMaterial({
  uniforms: { tex: { value: tex }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tex; uniform vec2 res;
    void main() { gl_FragColor = texture2D(tex, gl_FragCoord.xy / res);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  side: THREE.DoubleSide,
});
const ROT_Y_PI = new THREE.Matrix4().makeRotationY(Math.PI);
const _pm1 = new THREE.Matrix4(), _pm2 = new THREE.Matrix4(), _pPlane = new THREE.Plane(), _pv4 = new THREE.Vector4(), _pq = new THREE.Vector4();
const _pSize = new THREE.Vector2(), _pOne = new THREE.Vector3(1, 1, 1);
const PORTAL_LEVELS = 1; // sin portal dentro de portal (con varios niveles se colgaba)
const _pm3 = new THREE.Matrix4(), _pm4 = new THREE.Matrix4(), _pFr = new THREE.Frustum(), _pSph = new THREE.Sphere();
// Proyección con plano cercano oblicuo (Lengyel): plane en espacio de cámara, el lado visible hacia +normal
function obliqueNear(proj, plane) {
  const e = proj.elements;
  _pq.set((Math.sign(plane.x) + e[8]) / e[0], (Math.sign(plane.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  const c = plane.multiplyScalar(2 / plane.dot(_pq));
  e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
}

export const BULLET_COLORS = {
  rifle: '#ffd84a', smg: '#7ff2ff', shotgun: '#ff9b3d', sniper: '#ff5af0', pistol: '#b9ff5a', revolver: '#ff5a5a',
};

export class Specials {
  constructor({ scene, world, player, effects, sound, hud, getTargets, onShake, onHitstop }) {
    Object.assign(this, { scene, world, player, effects, sound, hud, getTargets, onShake, onHitstop });
    this.vfx = new Vfx(scene); // partículas en GPU, ondas, grietas y rayos
    this.bullets = [];
    this.tacks = []; // volando o clavadas en la pared
    this.pinnedTacks = []; // clavadas en un muñeco
    this.rings = [];
    this.stars = [];
    this.decals = [];
    this.hooks = [];
    this.gums = [];
    this.holes = [];
    this.portals = { A: null, B: null };
    this.insidePortal = new Map(); // en qué portal está cada cosa (para teletransportar solo al entrar)
    this.nextPortal = 'A';
    this.cooldowns = new Map(); // entidad -> tiempo hasta poder volver a cruzar un portal
    this.t = 0;
    this.strikeCount = 2; // STRIKE a partir del 2.º derribado; cada uno más sube el ×N
    this.initExtras();
    this.initNew();
  }

  get targets() { return this.getTargets(); }

  add(obj) { this.scene.add(obj); return obj; }
  remove(obj) { this.scene.remove(obj); }

  // ---------- Balas cartoon ----------
  // Bala con núcleo blanco y halo de color que viaja rápido dejando estela; al llegar, estrella "POW"
  bullet(from, to, color = '#ffd84a', hit = null) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(bulletCore, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    const halo = new THREE.Mesh(bulletCore, additive(color, 0.85));
    halo.scale.set(2.4, 2.4, 1.5);
    const trail = new THREE.Mesh(cylGeo, additive(color, 0.5));
    g.add(trail, halo, core);
    g.position.copy(from);
    g.lookAt(to);
    g.rotateY(Math.PI); // el grupo apunta a -Z
    this.add(g);
    this.bullets.push({ g, trail, from: from.clone(), to: to.clone(), dist: from.distanceTo(to), d: 0, color, hit });
  }

  pow(point, size = 0.5, color = '#ffffff') {
    // onda que se abre + rayas de velocidad que giran; en los golpes gordos, una palabra de cómic que salta
    const add = (map, max, sz, kind, col = color) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: col, transparent: true, depthWrite: false, depthTest: kind !== 'word', blending: kind === 'word' ? THREE.NormalBlending : THREE.AdditiveBlending }));
      sp.position.copy(point);
      sp.material.rotation = kind === 'word' ? 0 : Math.random() * Math.PI;
      sp.renderOrder = kind === 'word' ? 10 : 5;
      this.add(sp);
      this.stars.push({ sp, life: 0, max, size: sz, kind, vy: 0 });
    };
    add(ringTex, 0.22, size * 1.6, 'ring');
    add(linesTex, 0.16, size * 1.9, 'lines');
    if (size >= 0.7 && Math.random() < 0.55) add(powWord(((w) => w[Math.floor(Math.random() * w.length)])(powWords())), 0.75, Math.min(2.6, 0.9 + size * 0.9), 'word', '#ffffff');
  }

  // ---------- Francotirador Chincheta ----------
  // La chincheta viaja visible; si clava a un muñeco muerto, lo lleva hasta la pared
  tack(from, to, hit) {
    const g = makeTack();
    g.position.copy(from);
    aimNeg(g, to);
    this.add(g);
    this.tacks.push({ g, from: from.clone(), to: to.clone(), dist: from.distanceTo(to), d: 0, hit, stuck: false, life: 10 });
    if (this.tacks.length > 14) { const old = this.tacks.shift(); this.remove(old.g); }
  }

  // Muerto por la chincheta: busca la pared más cercana en la dirección del tiro y lo clava ahí
  // flat: busca la pared en horizontal (el tridente: aunque apuntes un poco hacia abajo, a la pared, no al suelo)
  pinDummy(dummy, dir, { tack = true, flat = false } = {}) {
    const c = dummy.center();
    _ray.origin.copy(c);
    _ray.direction.copy(dir);
    if (flat) { _ray.direction.y = THREE.MathUtils.clamp(_ray.direction.y, 0, 0.25); } // nunca hacia abajo: a la pared a la altura del cuerpo
    _ray.direction.normalize();
    let hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
    // El tridente nunca acaba en el suelo: si el rayo da en suelo, se busca la pared en horizontal
    if (flat && hit && Math.abs(hit.face.normal.y) > 0.7) {
      _ray.direction.setY(0).normalize();
      hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
    }
    const maxD = flat ? 200 : 35;
    if (!hit || hit.distance > maxD) {
      if (flat) {
        // Sin pared: sale disparado recto muy lejos (sigue volando en línea recta, sin caer)
        dummy.pin(c.clone().addScaledVector(_ray.direction, 120), _ray.direction.clone().negate());
        return true;
      }
      dummy.launch(_v.copy(dir).multiplyScalar(26).setY(6), { source: 'francotirador_chincheta' });
      return false;
    }
    const n = hit.face.normal.clone();
    if (n.dot(_ray.direction) > 0) n.negate();
    dummy.pin(hit.point, n);
    if (!tack) return true;
    const g = makeTack();
    g.scale.setScalar(1.6);
    this.add(g);
    this.pinnedTacks.push({ g, dummy, normal: n });
    return true;
  }

  // ---------- Mazo Sísmico: onda de choque ----------
  // power 1 = golpe normal; crece con la altura de la caída. meteor = combo METEORITO.
  // owner: quién golpea (no se lanza a sí mismo y el daño cuenta para él)
  slam(at, power, meteor, onHit, owner = this.player) {
    const R = Math.min(16, (5 + power * 3) * (meteor ? 1.6 : 1));
    this.slamFx(at, power, meteor, R);
    this.boomFlash(at, meteor ? '#ff8a3a' : '#ffe0a0', 14 + power * 6, 0.3);
    this.casings.blast(at, R, 6 + power * 2); this.debris.blast(at, R, 6 + power * 2);
    this.scorch.crater(new THREE.Vector3(at.x, (this.world.groundAt?.(at.x, at.z, at.y + 0.5) ?? at.y), at.z), new THREE.Vector3(0, 1, 0), Math.min(6, 1.5 + power * 0.8));
    this.onShake?.(meteor ? 1 : 0.55 + power * 0.1);
    this.onHitstop?.(0.08);
    this.sound.slam(meteor);
    // Lanza a todos hacia arriba y hacia fuera
    for (const t of this.targets) {
      if (!t.alive || t === owner) continue;
      const c = t.center();
      const dx = c.x - at.x, dz = c.z - at.z, d = Math.hypot(dx, dz);
      if (d > R || Math.abs(c.y - at.y) > 3.5) continue;
      const f = 1 - d / R;
      _a.set(dx, 0, dz).normalize();
      const k = (meteor ? 1.5 : 1) * (0.7 + power * 0.25);
      t.launch(_v.copy(_a).multiplyScalar((4 + 9 * f) * k).setY((7 + 9 * f) * k), { source: meteor ? 'meteorito' : 'mazo_sismico' });
      onHit?.(t, f);
    }
    return R;
  }

  // Efectos del golpe del mazo: destello, grietas que brillan y se enfrían, dos ondas por el suelo,
  // ola de polvo hacia fuera, escombros que saltan girando y chispas (más grande con la altura de la caída)
  slamFx(at, power, meteor, R) {
    const V = this.vfx, g = at.clone().setY(at.y + 0.05);
    const hot = meteor ? '#ff6a1a' : '#ffd36b';
    V.flash(g.clone().setY(at.y + 0.6), { size: 4 + power * 1.5, color: hot, life: 0.16 });
    V.crack(g, { radius: Math.min(9, 2.6 + power * 1.3) * (meteor ? 1.3 : 1), life: 5 });
    V.shockwave(g, { radius: R * 0.9, life: 0.45, color: '#ffffff', thick: 0.18 });
    V.shockwave(g, { radius: R * 0.65, life: 0.6, color: hot, thick: 0.45 });
    // Ola de polvo que rueda hacia fuera pegada al suelo
    const n = 40 + Math.round(power * 8);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(0.08);
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      V.smoke.emit({ pos: g.clone().addScaledVector(dir, 0.6).setY(at.y + 0.25), vel: dir.multiplyScalar(R * (1.4 + Math.random() * 0.8)).setY(0.6 + Math.random()),
        life: 0.9 + Math.random() * 0.6, size: [0.9, 2.6], color: ['#d9cdbd', '#a39887'], alpha: [0.55, 0], drag: 3.2 });
    }
    // Columna de polvo en el centro
    for (let i = 0; i < 12; i++) V.smoke.emit({ pos: g.clone().add(new THREE.Vector3(rand(0.8), 0.3, rand(0.8))), vel: new THREE.Vector3(rand(1.5), 3 + Math.random() * 4, rand(1.5)),
      life: 1.2, size: [1, 2.8], color: ['#e8dccb', '#9d927f'], alpha: [0.5, 0], drag: 2 });
    // Chispas
    V.burst(g.clone().setY(at.y + 0.3), { count: 26 + power * 6, speed: 10, dir: UP, cone: 0.55, life: 0.7, size: [0.22, 0], color: ['#ffffff', hot], gravity: 16, drag: 1.2 });
    if (meteor) V.burst(g.clone().setY(at.y + 0.5), { count: 40, speed: 7, life: 0.9, size: [0.6, 0], color: ['#fff2b0', '#ff4a10'], gravity: -2, drag: 2.2 });
    // Escombros
    const rocks = 8 + Math.round(power * 3);
    for (let i = 0; i < rocks; i++) {
      const r = makeRock(Math.random() < 0.5 ? '#8f8578' : '#6f675e');
      r.scale.setScalar(0.08 + Math.random() * 0.16);
      r.position.copy(g).add(new THREE.Vector3(rand(1), 0.2, rand(1)));
      this.scene.add(r);
      const vel = new THREE.Vector3(rand(6), 6 + Math.random() * 7 + power, rand(6)), spin = new THREE.Vector3(rand(14), rand(14), rand(14));
      const floor = at.y + 0.05;
      V.animate(r, 1.6 + Math.random() * 0.6, (k, dt) => {
        vel.y -= 26 * dt;
        r.position.addScaledVector(vel, dt);
        if (r.position.y < floor) { r.position.y = floor; vel.y *= -0.35; vel.x *= 0.6; vel.z *= 0.6; }
        r.rotation.x += spin.x * dt; r.rotation.y += spin.y * dt;
        if (k > 0.75) r.scale.multiplyScalar(0.9);
      });
    }
  }

  // ---------- Cañón de Viento: ráfaga en cono ----------
  wind(origin, dir, owner = this.player, muzzle = origin) {
    this.windFx(muzzle, dir);
    this.sound.whoosh();
    this.casings.push(origin, dir, 14, 16); this.debris.push(origin, dir, 14, 16);
    let n = 0;
    for (const t of this.targets) {
      if (!t.alive || t === owner) continue;
      const c = t.center();
      _v.subVectors(c, origin);
      const d = _v.length();
      // Cono de 40° desde los ojos; a menos de 3 m vale cualquier cosa que tengas delante
      if (d > 12 || (d > 3 ? _v.dot(dir) < d * 0.78 : _v.dot(dir) < -0.2)) continue;
      if (d > 1 && this.blocked(origin, c)) continue;
      const f = 1 - d / 14;
      t.launch(_a.copy(dir).multiplyScalar(24 * f + 6).add(_b.set(0, 4 + 4 * f, 0)), { source: 'canon_viento', spin: 10 });
      t.takeDamage(0, 'body', owner, { source: 'canon_viento', push: dir, point: c });
      n++;
    }
    return n;
  }

  // Ráfaga: dos ondas de presión que avanzan, un cono de remolinos de aire y destellos que salen disparados
  windFx(muzzle, dir) {
    const V = this.vfx;
    // Polvo que levanta del suelo por donde pasa el chorro (si va cerca del suelo)
    for (let d = 1.5; d < 12; d += 0.9) {
      const p = muzzle.clone().addScaledVector(dir, d);
      const g = this.world.groundAt?.(p.x, p.z, p.y);
      if (g === undefined || p.y - g > 2.2) continue;
      const k = 1 - (p.y - g) / 2.2;
      V.smoke.emit({ pos: new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.6, g + 0.1, p.z + (Math.random() - 0.5) * 0.6),
        vel: dir.clone().setY(0).multiplyScalar(6 + Math.random() * 4).setY(0.8 + Math.random()), life: 0.8, size: [0.3, 1.2],
        color: ['#e8e1d3', '#b9b1a3'], alpha: [0.4 * k, 0], drag: 2.2 });
    }
    for (const [d, r, c] of [[1.2, 1.4, '#e6f8ff'], [3, 2.6, '#bfe8ff']]) {
      V.shockwave(muzzle.clone().addScaledVector(dir, d), { normal: dir, radius: r, life: 0.35, color: c, thick: 0.25 });
    }
    const side = _a.crossVectors(dir, UP).normalize(), up = _b.crossVectors(side, dir).normalize();
    for (let i = 0; i < 34; i++) {
      // Partículas en espiral alrededor del eje del cono
      const a = Math.random() * Math.PI * 2, spread = 0.15 + Math.random() * 0.35;
      const v = dir.clone().multiplyScalar(14 + Math.random() * 10).addScaledVector(side, Math.cos(a) * spread * 18).addScaledVector(up, Math.sin(a) * spread * 18);
      V.smoke.emit({ pos: muzzle.clone().addScaledVector(dir, 0.3), vel: v, life: 0.45 + Math.random() * 0.25, size: [0.25, 1.4], color: ['#ffffff', '#cfefff'], alpha: [0.45, 0], drag: 3.5, spin: rand(8) });
    }
    V.burst(muzzle.clone().addScaledVector(dir, 0.4), { count: 18, speed: 24, dir, cone: 0.18, life: 0.4, size: [0.12, 0], color: ['#ffffff', '#9fdcff'], drag: 3, kind: 'sparkle' });
    // Polvo si se dispara contra el suelo cerca
    _ray.origin.copy(muzzle); _ray.direction.copy(dir);
    const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
    if (hit && hit.distance < 6) {
      const n = hit.face.normal.clone(); if (n.dot(dir) > 0) n.negate();
      for (let i = 0; i < 16; i++) V.smoke.emit({ pos: hit.point.clone().addScaledVector(n, 0.2), vel: new THREE.Vector3(rand(6), Math.random() * 3, rand(6)).addScaledVector(n, 3), life: 0.9, size: [0.6, 2], color: ['#e2d6c5', '#a59a88'], alpha: [0.5, 0], drag: 3 });
    }
  }

  blocked(a, b) {
    _ray.origin.copy(a);
    _ray.direction.subVectors(b, a);
    const d = _ray.direction.length();
    _ray.direction.divideScalar(d);
    const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
    return !!hit && hit.distance < d - 0.3;
  }

  // ---------- Gancho de Boxeo ----------
  fireHook(origin, dir, def, from, owner = this.player) {
    if (this.hooks.some((h) => h.owner === owner)) return false;
    const glove = makeGlove();
    glove.position.copy(origin);
    glove.lookAt(_v.copy(origin).add(dir));
    glove.rotateY(Math.PI);
    const chain = new THREE.InstancedMesh(linkGeo, linkMat, MAX_LINKS);
    chain.count = 0;
    chain.frustumCulled = false;
    this.add(glove);
    this.add(chain);
    this.hooks.push({ glove, chain, pos: origin.clone(), dir: dir.clone(), travelled: 0, range: def.range, speed: def.speed, back: false, from, def, owner });
    this.sound.hookFire();
    return true;
  }

  // ---------- Pistola de Chicle ----------
  fireGum(origin, dir, inherit, def, owner = this.player) {
    const m = makeGumBall();
    m.scale.setScalar(0.12);
    this.add(m);
    const vel = dir.clone().multiplyScalar(24).add(_v.copy(inherit).multiplyScalar(0.4)).add(_a.set(0, 2, 0));
    this.gums.push({ m, bubble: null, pos: origin.clone(), vel, stuck: null, host: null, t: 0, def, owner });
    if (this.gums.length > 6) this.popGum(this.gums[0]);
    this.sound.pop(0.3);
  }

  // ---------- Granada Agujero Negro ----------
  throwHole(origin, dir, inherit, def, owner = this.player) {
    const m = buildWeaponModel('granada_agujero_negro');
    m.scale.setScalar(1.3);
    this.add(m);
    const vel = dir.clone().multiplyScalar(17).add(_v.copy(inherit).multiplyScalar(0.5)).add(_a.set(0, 4, 0));
    this.holes.push({ m, pos: origin.clone(), vel, t: 0, active: false, def, owner, spin: new THREE.Vector3(rand(8), rand(8), rand(8)) });
    this.sound.whoosh(0.4);
  }

  // ---------- Pistola de Portales ----------
  placePortal(point, normal, facing = null) {
    // Solo paredes verticales; y nunca encima del otro portal (dos portales en el mismo sitio = bucle)
    if (Math.abs(normal.y) > 0.03) return null;
    const otherKey = this.nextPortal === 'A' ? 'B' : 'A';
    const otherP = this.portals[otherKey];
    if (otherP && otherP.center.distanceTo(point) < PORTAL_W * 1.1) return null;
    const key = this.nextPortal;
    this.nextPortal = key === 'A' ? 'B' : 'A';
    const old = this.portals[key];
    if (old) { this.remove(old.g); for (const t of old.rts ?? []) t.dispose(); this.portals[key] = null; this.updatePortalHoles(); }
    const g = key === 'A' ? makePortal('#fff6b0', '#ff9a12') : makePortal('#d8ffff', '#14c8ff');
    const n = normal.clone().normalize();
    const at = point.clone();
    // En una pared: de pie y apoyado en el suelo, como una puerta (si el suelo está cerca por debajo)
    if (Math.abs(n.y) < 0.4) {
      const floor = this.world.groundAt?.(point.x + n.x * 0.5, point.z + n.z * 0.5, point.y + 0.3);
      if (floor !== undefined && point.y - floor < PORTAL_H) at.y = floor + PORTAL_H / 2 + 0.02;
    }
    g.position.copy(at).addScaledVector(n, 0.04);
    // En suelo/techo, el "arriba" de la puerta apunta hacia donde mira quien dispara (si no, gira al azar)
    if (Math.abs(n.y) > 0.9 && facing) g.up.copy(facing).setY(0).normalize();
    else if (Math.abs(n.y) > 0.9) g.up.set(0, 0, -1);
    g.lookAt(_v.copy(g.position).add(n));
    this.add(g);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
    this.portals[key] = { g, center: g.position.clone(), normal: n, up, right, t: 0 };
    this.updatePortalHoles();
    this.effects.burst(point, n, 12, key === 'A' ? this.effects.sparkMat : whiteParticle, 4);
    this.pow(_v.copy(point).addScaledVector(n, 0.2), 0.7, key === 'A' ? '#ffb46b' : '#7fd0ff');
    this.sound.portal(key === 'A');
    return key;
  }

  // Con los dos portales puestos: "agujeros" en el mundo (para disparos y para cruzar andando)
  // M = de un portal al otro: lo que entra por delante de uno sale por delante del otro (girado 180°)
  updatePortalHoles() {
    const { A, B } = this.portals;
    this.world.portalHoles = [];
    if (!A || !B) return;
    for (const P of [A, B]) P.g.updateMatrixWorld(true);
    for (const [p, o] of [[A, B], [B, A]]) {
      _pm1.compose(p.center, p.g.quaternion, _pOne).invert();
      const M = new THREE.Matrix4().compose(o.center, o.g.quaternion, _pOne).multiply(ROT_Y_PI).multiply(_pm1);
      p.M = M;
      p.Mq = new THREE.Quaternion().setFromRotationMatrix(M);
      this.world.portalHoles.push({ center: p.center, normal: p.normal, right: p.right, up: p.up, r: PORTAL_R, hy: PORTAL_H / 2 - PORTAL_R, M, Mq: p.Mq, portal: p });
    }
  }

  // Proyectil (pos, vel) que en este paso cruza la puerta de un portal por delante: sale por el otro con
  // la misma transformación (posición y velocidad giradas). Modifica pos y vel; devuelve true si ha cruzado.
  portalPass(pos, vel, dt) {
    const holes = this.world.portalHoles;
    if (!holes?.length || dt <= 0) return false;
    _pn.copy(pos).addScaledVector(vel, dt);
    for (const h of holes) {
      const a = _pq3.subVectors(pos, h.center).dot(h.normal), b = _pq3.subVectors(_pn, h.center).dot(h.normal);
      if (!(a >= 0 && b < 0)) continue;
      const t = a / (a - b);
      _pq3.lerpVectors(pos, _pn, t);
      _pv3.subVectors(_pq3, h.center);
      const lx = _pv3.dot(h.right), ly = _pv3.dot(h.up);
      if (Math.hypot(lx, Math.max(Math.abs(ly) - h.hy, 0)) - h.r >= 0) continue;
      pos.copy(_pq3).applyMatrix4(h.M);
      vel.applyQuaternion(h.Mq);
      pos.addScaledVector(vel, (1 - t) * dt + 0.001);
      return true;
    }
    return false;
  }

  // Pinta en cada portal lo que se ve por el otro (se llama antes de dibujar el frame)
  // hooks: { before(), after() } — p. ej. mostrar tu propio personaje solo dentro de las vistas
  // Vista de cada portal: cámara virtual = (portal de salida · giro 180° · inversa del de entrada) · cámara.
  // Portal dentro de portal: si el portal de entrada se ve desde su propia cámara virtual (portales enfrentados),
  // se repite la transformación (nivel 2, 3...) y se dibuja del nivel más hondo al más cercano: cada nivel
  // muestra en la puerta lo que ve el siguiente. Hasta PORTAL_LEVELS niveles, cada uno a menos resolución.
  renderPortalViews(renderer, camera, hooks = null) {
    const { A, B } = this.portals;
    if (!A || !B) return;
    renderer.getDrawingBufferSize(_pSize);
    const w = Math.max(2, Math.floor(_pSize.x / 2)), h = Math.max(2, Math.floor(_pSize.y / 2));
    for (const p of [A, B]) {
      if (!p.rts) {
        p.rts = [];
        for (let k = 0; k < PORTAL_LEVELS; k++) p.rts.push(new THREE.WebGLRenderTarget(Math.max(2, w >> k), Math.max(2, h >> k)));
        p.rt = p.rts[0];
        p.view = new THREE.Mesh(portalViewGeo, portalViewMat(p.rt.texture));
        p.view.position.z = 0.006;
        p.g.add(p.view);
        // Túnel corto por detrás con la misma vista (caras interiores): al pegarte a la puerta, la cámara
        // atraviesa el plano y sigue viendo el otro lado (sin ver la pared un instante)
        const tm = portalViewMat(p.rt.texture);
        tm.side = THREE.BackSide; tm.depthTest = false; tm.depthWrite = false;
        p.tunnel = new THREE.Mesh(portalTunnelGeo, tm);
        p.tunnel.renderOrder = 20;
        p.tunnel.visible = false;
        p.g.add(p.tunnel);
        p.cam = new THREE.PerspectiveCamera();
        p.cam.matrixAutoUpdate = false;
        p.cam.matrixWorldAutoUpdate = false;
        p.camMats = Array.from({ length: PORTAL_LEVELS }, () => new THREE.Matrix4());
        p.g.userData.closed.visible = false; // con los dos portales, se ve el otro lado tal cual (sin velo)
      }
      p.rts.forEach((t, k) => { const tw = Math.max(2, w >> k), th = Math.max(2, h >> k); if (t.width !== tw || t.height !== th) t.setSize(tw, th); });
      // El túnel solo hace falta con la cámara pegada a la puerta
      _v.subVectors(camera.position, p.center);
      const al = _v.dot(p.normal), lx = _v.dot(p.right), ly = _v.dot(p.up);
      p.tunnelOn = al < 0.6 && al > -0.3 && Math.hypot(lx, Math.max(Math.abs(ly) - (PORTAL_H / 2 - PORTAL_R), 0)) < PORTAL_R;
    }
    const autoShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const prev = renderer.getRenderTarget();
    camera.updateMatrixWorld();
    for (const [p, other] of [[A, B], [B, A]]) {
      // Visto por detrás no hace falta
      if (_v.subVectors(camera.position, p.center).dot(p.normal) < 0) continue;
      _pm1.compose(p.center, p.g.quaternion, _pOne).invert();
      _pm2.compose(other.center, other.g.quaternion, _pOne).multiply(ROT_Y_PI).multiply(_pm1);
      // Cámaras de cada nivel y cuántos niveles hacen falta (¿se ve el portal de entrada desde la cámara virtual?)
      let levels = 1;
      p.camMats[0].multiplyMatrices(_pm2, camera.matrixWorld);
      for (let k = 1; k < PORTAL_LEVELS; k++) {
        // ¿El portal p está delante de la cámara del nivel anterior y mirándola?
        _pv4.set(0, 0, 0, 1);
        const cpos = _a.setFromMatrixPosition(p.camMats[k - 1]);
        if (_v.subVectors(cpos, p.center).dot(p.normal) <= 0.05) break;
        _pFr.setFromProjectionMatrix(_pm3.multiplyMatrices(camera.projectionMatrix, _pm4.copy(p.camMats[k - 1]).invert()));
        if (!_pFr.intersectsSphere(_pSph.set(p.center, PORTAL_H / 2))) break;
        p.camMats[k].multiplyMatrices(_pm2, p.camMats[k - 1]);
        levels = k + 1;
      }
      // El portal por el que se mira (el de salida, donde está la cámara virtual) no se dibuja: taparía todo.
      other.g.visible = false;
      p.g.visible = true;
      p.tunnel.visible = false;
      hooks?.before?.();
      for (let k = levels - 1; k >= 0; k--) {
        p.cam.matrixWorld.copy(p.camMats[k]);
        p.cam.matrixWorldInverse.copy(p.cam.matrixWorld).invert();
        p.cam.projectionMatrix.copy(camera.projectionMatrix);
        // Plano de recorte justo DELANTE de la pared del portal de salida (si no, se vería la propia pared)
        _pPlane.setFromNormalAndCoplanarPoint(other.normal, _a.copy(other.center).addScaledVector(other.normal, 0.02)).applyMatrix4(p.cam.matrixWorldInverse);
        obliqueNear(p.cam.projectionMatrix, _pv4.set(_pPlane.normal.x, _pPlane.normal.y, _pPlane.normal.z, _pPlane.constant));
        p.cam.projectionMatrixInverse.copy(p.cam.projectionMatrix).invert();
        const target = p.rts[k];
        if (k === levels - 1) {
          // Nivel más hondo: el portal se ve "tapado" (relleno de color)
          p.view.visible = false;
          p.g.userData.closed.visible = true;
          p.g.userData.closed.material.opacity = 0.85;
        } else {
          // Este nivel muestra en la puerta lo que ve el siguiente
          p.view.visible = true;
          p.g.userData.closed.visible = false;
          p.view.material.uniforms.tex.value = p.rts[k + 1].texture;
          p.view.material.uniforms.res.value.set(target.width, target.height);
        }
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(this.scene, p.cam);
      }
      hooks?.after?.();
      p.g.userData.closed.visible = false;
      p.g.userData.closed.material.opacity = 0.35;
    }
    // Para el dibujado normal: cada vista con su nivel 1 y a resolución de pantalla
    for (const p of [A, B]) {
      p.rt = p.rts[0];
      p.view.visible = true;
      p.view.material.uniforms.tex.value = p.rt.texture;
      p.view.material.uniforms.res.value.copy(_pSize);
      p.tunnel.material.uniforms.tex.value = p.rt.texture;
      p.tunnel.material.uniforms.res.value.copy(_pSize);
      p.tunnel.visible = !!p.tunnelOn;
    }
    A.g.visible = B.g.visible = true;
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = autoShadow;
  }

  // Si una entidad entra en un portal, sale por el otro conservando la velocidad (girada)
  // e: { center: Vector3 (centro del cuerpo), vel: Vector3 } · devuelve el portal de salida o null
  portalCheck(id, center, vel, feetOnFloorPortal = false) {
    const { A, B } = this.portals;
    if (!A || !B) return null;
    if ((this.cooldowns.get(id) ?? 0) > this.t) return null;
    // ¿Dentro de qué portal está ahora? Solo cuenta el momento de entrar (no estar quieto dentro)
    let inside = null;
    for (const P of [A, B]) {
      _p1.subVectors(center, P.center);
      const along = _p1.dot(P.normal);
      const lateral = _p1.addScaledVector(P.normal, -along).length();
      // Dentro de la silueta de la puerta (cápsula de PORTAL_W × PORTAL_H)
      _p1.subVectors(center, P.center);
      const lx = _p1.dot(P.right), ly = _p1.dot(P.up);
      const dd = Math.hypot(lx, Math.max(Math.abs(ly) - (PORTAL_H / 2 - PORTAL_R), 0)) - PORTAL_R;
      if (along < 1.1 && along > -0.6 && dd < 0.1) inside = P;
    }
    const was = this.insidePortal.get(id) ?? null;
    this.insidePortal.set(id, inside);
    if (!inside || inside === was) return null;
    for (const [inP, outP] of [[A, B], [B, A]]) {
      if (inP !== inside) continue;
      const into = vel.dot(inP.normal) < -0.3 || (feetOnFloorPortal && inP.normal.y > 0.7 && vel.dot(inP.normal) <= 0);
      if (into) {
        // Gira la velocidad: lo que entra por -nA sale por +nB
        _q.setFromUnitVectors(_p2.copy(inP.normal).negate(), outP.normal);
        vel.applyQuaternion(_q);
        if (vel.dot(outP.normal) < 3) vel.addScaledVector(outP.normal, 3 - vel.dot(outP.normal));
        const sp = vel.length();
        if (sp > 40) vel.multiplyScalar(40 / sp);
        this.cooldowns.set(id, this.t + 0.3);
        this.insidePortal.set(id, outP); // sale dentro del otro: no rebota hasta que salga de él
        this.sound.portal(true, 0.6);
        this.effects.burst(outP.center, outP.normal, 8, whiteParticle, 4);
        // Sale a la misma altura y al mismo lado (espejo) por el que entró: cruzar andando sigue siendo andar
        _p1.subVectors(center, inP.center);
        const ex = THREE.MathUtils.clamp(_p1.dot(inP.right), -PORTAL_R * 0.6, PORTAL_R * 0.6);
        const ey = THREE.MathUtils.clamp(_p1.dot(inP.up), -PORTAL_H / 2 + 0.3, PORTAL_H / 2 - 0.3);
        const pos = outP.center.clone().addScaledVector(outP.right, -ex).addScaledVector(outP.up, ey).addScaledVector(outP.normal, 0.9);
        return { out: outP, q: _q.clone(), pos };
      }
    }
    return null;
  }

  // ---------- Actualización ----------
  update(dt, ctx) {
    this.t += dt;
    this.updateBullets(dt);
    this.updateTacks(dt);
    this.updateRings(dt);
    this.updateHooks(dt, ctx);
    this.updateGums(dt, ctx);
    this.updateHoles(dt, ctx);
    this.updatePortals(dt, ctx);
    this.updateExtras(dt, ctx);
    this.updateNew(dt, ctx);
  }

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.d += 170 * dt;
      const k = Math.min(1, b.d / b.dist);
      b.g.position.lerpVectors(b.from, b.to, k);
      const tl = Math.min(b.d, 2.5);
      b.trail.scale.set(0.02, 0.02, tl); // estela hacia atrás (el grupo mira hacia +Z local = atrás)
      if (k >= 1) {
        this.remove(b.g);
        this.bullets.splice(i, 1);
        if (b.hit && !b.hit.target) {
          this.effects.impact(b.hit.point, b.hit.normal);
          this.pow(_v.copy(b.hit.point).addScaledVector(b.hit.normal, 0.1), 0.35, b.color);
        } else if (b.hit?.target) this.pow(b.to, 0.55, '#ffffff');
      }
    }
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i];
      s.life += dt;
      const k = s.life / s.max;
      if (s.kind === 'word') {
        // salta con rebote elástico, sube un poco y se desvanece al final
        const pop = k < 0.18 ? (k / 0.18) * 1.35 : 1 + Math.sin(Math.min(1, (k - 0.18) / 0.3) * Math.PI) * 0.12 * (1 - k);
        s.sp.scale.set(s.size * pop, s.size * pop * 0.5, 1);
        s.sp.position.y += dt * 0.8;
        s.sp.material.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
      } else if (s.kind === 'ring') {
        const e = 1 - (1 - k) ** 3;
        s.sp.scale.setScalar(s.size * (0.3 + e));
        s.sp.material.opacity = (1 - k) * 0.9;
      } else {
        s.sp.scale.setScalar(s.size * (0.6 + k * 0.7));
        s.sp.material.opacity = 1 - k;
        s.sp.material.rotation += dt * 3;
      }
      if (k >= 1) { this.remove(s.sp); this.stars.splice(i, 1); }
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life += dt;
      if (d.life > d.max - 1) d.m.material.opacity = Math.max(0, d.max - d.life);
      if (d.life >= d.max) { this.remove(d.m); this.decals.splice(i, 1); }
    }
  }

  updateTacks(dt) {
    for (let i = this.tacks.length - 1; i >= 0; i--) {
      const tk = this.tacks[i];
      if (!tk.stuck) {
        tk.d += 140 * dt;
        const k = Math.min(1, tk.d / tk.dist);
        tk.g.position.lerpVectors(tk.from, tk.to, k);
        aimNeg(tk.g, tk.to);
        tk.g.rotateZ(this.t * 20); // gira en el aire
        if (k >= 1) {
          if (tk.hit && !tk.hit.target) {
            tk.stuck = true; // se queda clavada en la pared
            this.sound.stabWall();
            tk.g.position.copy(tk.hit.point).addScaledVector(tk.hit.normal, 0.13);
            aimNeg(tk.g, _v.copy(tk.hit.point).sub(tk.hit.normal));
            this.effects.impact(tk.hit.point, tk.hit.normal);
            this.pow(_v.copy(tk.hit.point).addScaledVector(tk.hit.normal, 0.15), 0.5, '#ff6b7a');
            this.sound.thunk?.();
          } else {
            if (tk.hit?.target) this.pow(tk.to, 0.7, '#ff6b7a');
            this.remove(tk.g);
            this.tacks.splice(i, 1);
          }
        }
      } else {
        tk.life -= dt;
        if (tk.life <= 0) { this.remove(tk.g); this.tacks.splice(i, 1); }
      }
    }
    // Chinchetas clavadas en muñecos: le atraviesan el pecho mientras está clavado
    for (let i = this.pinnedTacks.length - 1; i >= 0; i--) {
      const p = this.pinnedTacks[i];
      const d = p.dummy;
      if (d.state !== 'pinned' && d.state !== 'pinFly') { this.remove(p.g); this.pinnedTacks.splice(i, 1); continue; }
      d.center(p.g.position).addScaledVector(p.normal, 0.3 * SIZE).addScaledVector(UP, 0.25 * SIZE);
      aimNeg(p.g, _v.copy(p.g.position).sub(p.normal));
    }
  }

  updateRings(dt) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life < 0) { r.m.visible = false; continue; }
      r.m.visible = true;
      const k = Math.min(1, r.life / r.max);
      const e = 1 - (1 - k) ** 2;
      r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.m.material.opacity = (1 - k) * 0.9;
      if (r.move) r.m.position.addScaledVector(r.move, dt * (1 - k));
      if (k >= 1) { this.remove(r.m); this.rings.splice(i, 1); }
    }
  }

  updateHooks(dt, { player }) {
    for (let i = this.hooks.length - 1; i >= 0; i--) {
      const h = this.hooks[i];
      const ldt = dt * this.slowAt(h.pos); // dentro de una burbuja de tiempo va a cámara lenta
      const muzzle = h.from();
      if (!h.back) {
        const step = h.speed * ldt;
        // Muñecos
        _ray.origin.copy(h.pos);
        _ray.direction.copy(h.dir);
        let best = null;
        for (const t of this.targets) {
          if (t === h.owner) continue;
          const hit = t.raycast(_ray, step + 0.25);
          if (hit && (!best || hit.distance < best.d)) best = { t, d: hit.distance, zone: hit.zone };
        }
        const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
        if (best && (!wall || best.d < wall.distance)) {
          // ¡Te lo traes! Sale volando hacia ti
          const t = best.t;
          _v.subVectors(h.owner.position, t.center()).setY(0);
          const d = _v.length();
          _v.normalize().multiplyScalar(Math.min(18, 6 + d * 0.9)).setY(5 + d * 0.15);
          t.takeDamage(h.def.damage, best.zone, h.owner, { source: 'gancho_boxeo', push: h.dir, point: h.pos.clone() });
          if (t.alive || t.state === 'air') t.launch(_v, { source: 'gancho_boxeo', tag: { source: 'gancho_boxeo', hooked: this.t } });
          t.hookedAt = this.t;
          this.pow(h.pos, 0.8, '#ff5a5a');
          this.sound.hookHit(); this.sound.hookPull();
          h.back = true;
        } else if (wall && wall.distance < step) {
          // Pared: te lleva a ti hasta ella
          h.pos.copy(wall.point);
          const body = h.owner.body ?? h.owner; // el bot se mueve con su cuerpo de jugador
          _v.subVectors(wall.point, body.position);
          const d = _v.length();
          _v.normalize().multiplyScalar(Math.min(26, 10 + d * 0.9));
          _v.y += 4;
          if (h.owner.state === undefined || h.owner.state === 'stand') {
            body.velocity.copy(_v);
            body.grounded = false;
          }
          this.pow(wall.point, 0.6, '#ffffff');
          this.sound.hookHit(); this.sound.hookPull();
          h.back = true;
          h.zip = 0.35; // el guante se queda un momento en la pared
        } else {
          h.pos.addScaledVector(h.dir, step);
          h.travelled += step;
          if (h.travelled > h.range) { h.back = true; this.sound.hookPull(); }
        }
      } else {
        if (h.zip > 0) h.zip -= ldt;
        else {
          _v.subVectors(muzzle, h.pos);
          const d = _v.length(), step = 60 * ldt;
          // > 200 m: te has teletransportado (Backrooms, portal...), vuelve ya
          if (d <= step || d > 200) { this.remove(h.glove); this.remove(h.chain); this.hooks.splice(i, 1); continue; }
          h.pos.addScaledVector(_v, step / d);
        }
      }
      h.glove.position.copy(h.pos);
      // Cadena de eslabones del arma al guante (cada uno girado 90° respecto al anterior), con inercia:
      // el centro de la cadena va con retraso (muelle) y le tira la gravedad, así que al girar latiguea
      // y se curva, y al recogerla se combea un poco
      const len = muzzle.distanceTo(h.pos);
      const n = Math.min(MAX_LINKS, Math.floor(len / LINK_STEP));
      const mid = _lp.lerpVectors(muzzle, h.pos, 0.5);
      if (!h.mid) { h.mid = mid.clone(); h.midVel = new THREE.Vector3(); }
      const sag = (h.back ? 0.07 : 0.025) * len;
      mid.y -= sag;
      h.midVel.addScaledVector(_lz.subVectors(mid, h.mid), 160 * ldt).multiplyScalar(Math.exp(-9 * ldt));
      h.mid.addScaledVector(h.midVel, ldt);
      // Control de la Bézier para que la curva pase por h.mid
      const ctrl = _ls.copy(h.mid).multiplyScalar(2).addScaledVector(muzzle, -0.5).addScaledVector(h.pos, -0.5);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, u = 1 - t;
        const pt = _v.set(0, 0, 0).addScaledVector(muzzle, u * u).addScaledVector(ctrl, 2 * u * t).addScaledVector(h.pos, t * t);
        const tan = _lz.subVectors(ctrl, muzzle).multiplyScalar(2 * u).add(_lp.subVectors(h.pos, ctrl).multiplyScalar(2 * t)).normalize();
        _lq.setFromUnitVectors(_lp.set(0, 0, 1), tan);
        _lr.setFromAxisAngle(_lp.set(0, 0, 1), k % 2 ? Math.PI / 2 : 0);
        _lm.compose(pt, _lq2.copy(_lq).multiply(_lr), _lp.set(1, 1, 1));
        h.chain.setMatrixAt(k, _lm);
      }
      h.chain.count = n;
      h.chain.instanceMatrix.needsUpdate = true;
    }
  }

  updateGums(dt) {
    for (let i = this.gums.length - 1; i >= 0; i--) {
      const g = this.gums[i];
      const ldt = dt * this.slowAt(g.pos); // dentro de una burbuja de tiempo va a cámara lenta
      if (g.popped) { this.gums.splice(i, 1); continue; }
      if (!g.stuck && !g.host) {
        g.vel.y -= 14 * ldt;
        const step = g.vel.length() * ldt;
        _ray.origin.copy(g.pos);
        _ray.direction.copy(g.vel).normalize();
        let host = null;
        for (const t of this.targets) {
          if (t === g.owner) continue;
          const hit = t.raycast(_ray, step + 0.15);
          if (hit) { host = t; break; }
        }
        const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
        if (host) {
          g.host = host; // ¡bomba andante!
          this.pow(g.pos, 0.5, '#ff7ac8');
          this.sound.splat();
        } else if (wall && wall.distance < step + 0.1) {
          const n = wall.face.normal.clone();
          if (n.dot(_ray.direction) > 0) n.negate();
          g.stuck = { normal: n };
          g.pos.copy(wall.point).addScaledVector(n, 0.08);
          this.sound.splat();
        } else g.pos.addScaledVector(g.vel, ldt);
        // Cruza portales
        const tp = this.portalCheck(g, g.pos, g.vel);
        if (tp) g.pos.copy(tp.pos);
      } else {
        g.t += ldt;
        if (g.host) g.host.center(g.pos).addScaledVector(UP, 0.3 * SIZE);
        // La burbuja crece; los muñecos cercanos son atraídos poco a poco
        if (!g.bubble) {
          g.bubble = makeGumBubble();
          this.add(g.bubble);
          // Al pegarse: salpicón de chicle
          this.vfx.burst(g.pos, { count: 14, speed: 3, life: 0.5, size: [0.18, 0], color: ['#ff7ac8', '#ff3d9e'], gravity: 8 });
        }
        const k = Math.min(1, g.t / g.def.fuse);
        const inflate = Math.min(1, g.t / 0.55); // se infla antes de atraer
        g.bubble.position.copy(g.pos);
        g.bubble.scale.setScalar((0.15 + k * 0.85) * (0.4 + 0.6 * (1 - (1 - inflate) ** 3)) + Math.sin(this.t * 14) * 0.035 * k);
        g.bubble.material.uniforms.uTime.value = this.t;
        g.bubble.material.uniforms.uWob.value = 0.6 + k * 1.4;
        // Motas de colores que la burbuja va absorbiendo
        if (g.t > 0.55 && Math.random() < 0.5) {
          const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 2;
          this.vfx.sparkle.emit({ pos: g.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rand(1), Math.sin(a) * r)), life: 0.8, size: [0.18, 0.05],
            color: [['#ff7ac8', '#7cf4ff', '#ffe14d'][Math.floor(Math.random() * 3)]], attract: { to: g.pos, force: 22 }, drag: 1 });
        }
        const armed = g.t > 0.55; // se infla antes de atraer
        for (const t of this.targets) {
          if (!armed || !t.alive || t === g.host) continue;
          _v.subVectors(g.pos, t.center());
          const d = _v.length();
          if (d > g.def.pullRadius || d < 0.6) continue;
          t.addForce(_v.normalize().multiplyScalar(9 + 9 * k));
        }
        if (g.t >= g.def.fuse) this.popGum(g);
      }
      g.m.position.copy(g.pos);
    }
  }

  // ¡POP! Lanza a todos los que estén cerca
  popGum(g) {
    if (g.popped) return;
    g.popped = true;
    this.remove(g.m);
    if (g.bubble) this.remove(g.bubble);
    // ¡POP!: destello, onda rosa, gotas de chicle, trocitos de burbuja iridiscentes y confeti
    const V = this.vfx;
    V.flash(g.pos, { size: 3.2, color: '#ffd0ec', life: 0.14 });
    const toPlayer = this.player.position.clone().sub(g.pos).setY(0);
    V.shockwave(g.pos, { normal: toPlayer.lengthSq() > 0.01 ? toPlayer.normalize() : UP, radius: g.def.radius * 0.8, life: 0.35, color: '#ff7ac8', thick: 0.3 });
    V.shockwave(g.pos, { radius: g.def.radius * 0.7, life: 0.45, color: '#7cf4ff', thick: 0.2 });
    V.burst(g.pos, { count: 40, speed: 9, life: 0.7, size: [0.26, 0], color: ['#ff7ac8', '#ff2f8f'], gravity: 14, drag: 1.4 });
    V.burst(g.pos, { count: 24, speed: 7, life: 0.6, size: [0.2, 0], color: ['#7cf4ff', '#ffe14d'], drag: 2, kind: 'sparkle' });
    V.burst(g.pos, { count: 12, speed: 3, life: 0.9, size: [0.6, 1.4], color: ['#ffd3ec', '#ff9fd2'], alpha: [0.45, 0], drag: 2, kind: 'smoke' });
    this.sound.pop(1);
    this.onShake?.(0.35);
    const hits = [];
    for (const t of this.targets) {
      if (!t.alive) continue;
      const c = t.center();
      _v.subVectors(c, g.pos);
      const d = _v.length();
      if (d > g.def.radius) continue;
      const f = 1 - d / g.def.radius;
      if (d < 0.2) _v.set(rand(1), 0, rand(1));
      _v.setY(0).normalize();
      t.takeDamage(Math.round(g.def.damage * (0.4 + 0.6 * f)), 'body', g.owner, { source: 'pistola_chicle', push: _v, point: c, noLaunch: true });
      t.launch(_a.copy(_v).multiplyScalar(6 + 10 * f).setY(8 + 6 * f), { source: 'pistola_chicle' });
      hits.push(t);
    }
    this.onGumPop?.(g, hits);
  }

  updateHoles(dt, { player }) {
    for (let i = this.holes.length - 1; i >= 0; i--) {
      const h = this.holes[i];
      const ldt = dt * this.slowAt(h.pos); // dentro de una burbuja de tiempo va a cámara lenta
      h.t += ldt;
      if (!h.active) {
        // Granada en vuelo: rebota y gira
        h.vel.y -= 18 * ldt;
        const step = h.vel.length() * ldt;
        _ray.origin.copy(h.pos);
        _ray.direction.copy(h.vel).normalize();
        const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
        if (wall && wall.distance < step + 0.12) {
          const n = wall.face.normal.clone();
          if (n.dot(_ray.direction) > 0) n.negate();
          h.vel.addScaledVector(n, -1.45 * h.vel.dot(n)).multiplyScalar(0.6);
          this.sound.thunk?.();
        } else h.pos.addScaledVector(h.vel, ldt);
        const tp = this.portalCheck(h, h.pos, h.vel);
        if (tp) h.pos.copy(tp.pos);
        h.m.position.copy(h.pos);
        h.m.rotation.x += h.spin.x * ldt; h.m.rotation.y += h.spin.y * ldt;
        if (h.t >= h.def.fuse) this.activateHole(h);
        continue;
      }
      // Agujero negro activo: absorbe 2 s, se comprime y escupe
      h.life += ldt;
      const k = Math.min(1, h.life / 2);
      const collapse = Math.max(0, (h.life - 1.65) / 0.35);
      h.bh.update(this.t, k, collapse);
      h.bh.group.position.copy(h.pos);
      // Chorros en espiral: brillos y polvo que caen hacia el núcleo dando vueltas
      for (let n = 0; n < 4; n++) {
        const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 6;
        const p = new THREE.Vector3(h.pos.x + Math.cos(a) * r, h.pos.y + rand(2.5), h.pos.z + Math.sin(a) * r);
        this.vfx.add.emit({ pos: p, vel: new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(4), life: 1.4, size: [0.22, 0.05],
          color: [Math.random() < 0.5 ? '#c78cff' : '#ffb35c', '#ffffff'], alpha: [1, 0.6], drag: 0.4, attract: { to: h.pos, force: 90 }, swirl: UP });
      }
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 4;
        this.vfx.smoke.emit({ pos: new THREE.Vector3(h.pos.x + Math.cos(a) * r, h.pos.y - 1 + Math.random(), h.pos.z + Math.sin(a) * r), life: 1.6, size: [1.2, 0.2],
          color: ['#6b4f8f', '#1a1026'], alpha: [0.4, 0], drag: 0.3, attract: { to: h.pos, force: 40 }, swirl: UP });
      }
      const R = h.def.radius;
      this.casings.pull(h.pos, R * 1.3, 60, dt); this.debris.pull(h.pos, R * 1.3, 60, dt);
      for (const t of this.targets) {
        if (!t.alive && t.state !== 'held') continue; // también a quien lo lanzó
        if (t.state === 'held') {
          // Atrapado: da vueltas pegado al núcleo, cada vez más pequeño
          const ang = this.t * 9 + (t.holeAngle ?? 0);
          t.com.set(h.pos.x + Math.cos(ang) * 0.9, h.pos.y + Math.sin(this.t * 7 + ang) * 0.4, h.pos.z + Math.sin(ang) * 0.9);
          t.q.premultiply(_q.setFromAxisAngle(_v.set(Math.sin(ang), 1, Math.cos(ang)).normalize(), ldt * 14));
          const sh = SIZE * Math.max(0.25, 1 - k * 0.75);
          const stretch = 1 + Math.sin(this.t * 20 + ang) * 0.12 + k * 0.6; // se estira hacia el núcleo
          t.char.root.scale.set(sh / Math.sqrt(stretch), sh * stretch, sh / Math.sqrt(stretch));
          if (Math.random() < 0.3) this.vfx.add.emit({ pos: t.com.clone(), life: 0.4, size: [0.3, 0], color: ['#e2b8ff'], drag: 0, attract: { to: h.pos, force: 60 } });
          continue;
        }
        const c = t.center();
        _v.subVectors(h.pos, c);
        const d = _v.length();
        if (d > R) continue;
        if (d < 1.4 && !t.isPlayer) {
          // Capturado
          if (t.state !== 'air') t.launch(_a.set(0, 1, 0));
          t.state = 'held';
          t.holeAngle = Math.random() * Math.PI * 2;
          t.char.sp.eyePop.kick(14);
          continue;
        }
        _v.normalize();
        // Tira hacia el centro y lo hace girar alrededor
        _a.crossVectors(UP, _v).normalize();
        t.addForce(_b.copy(_v).multiplyScalar(26 + 60 / (d + 0.5)).addScaledVector(_a, 14));
      }
      if (h.life >= 2) this.explodeHole(h, i);
    }
  }

  activateHole(h) {
    h.active = true;
    h.life = 0;
    this.remove(h.m);
    const g = this.world.groundAt?.(h.pos.x, h.pos.z, h.pos.y) ?? h.pos.y;
    h.pos.y = Math.max(h.pos.y, g + 1.4);
    h.bh = makeBlackHole();
    h.bh.group.position.copy(h.pos);
    this.add(h.bh.group);
    // Implosión al abrirse: todo lo de alrededor se encoge hacia el centro
    this.vfx.flash(h.pos, { size: 3, color: '#c78cff', life: 0.2 });
    this.vfx.shockwave(h.pos, { normal: UP, radius: 6, life: 0.5, color: '#b77cff', thick: 0.3 });
    this.sound.suck();
    this.onShake?.(0.3);
  }

  explodeHole(h, i) {
    this.remove(h.bh.group);
    this.holes.splice(i, 1);
    // Estallido: destello blanco, ondas en tres planos, anillo de energía, chispas y humo violeta
    const V = this.vfx;
    V.flash(h.pos, { size: 9, color: '#ffffff', life: 0.12 });
    V.flash(h.pos, { size: 14, color: '#b77cff', life: 0.35 });
    V.shockwave(h.pos, { normal: UP, radius: h.def.radius * 1.1, life: 0.55, color: '#ffffff', thick: 0.15 });
    V.shockwave(h.pos, { normal: UP, radius: h.def.radius * 0.8, life: 0.75, color: '#a35cff', thick: 0.5 });
    V.shockwave(h.pos, { normal: new THREE.Vector3(1, 0, 0), radius: 7, life: 0.5, color: '#ffb35c', thick: 0.25 });
    V.shockwave(h.pos, { normal: new THREE.Vector3(0, 0, 1), radius: 7, life: 0.5, color: '#ff7ad9', thick: 0.25 });
    V.burst(h.pos, { count: 120, speed: 22, life: 0.9, size: [0.3, 0], color: ['#ffffff', '#b77cff'], drag: 1.8, gravity: 4 });
    V.burst(h.pos, { count: 40, speed: 16, life: 0.8, size: [0.35, 0], color: ['#ffd27a', '#ff4fa8'], drag: 1.5, kind: 'sparkle' });
    V.burst(h.pos, { count: 30, speed: 6, life: 1.6, size: [1.2, 3.2], color: ['#5d3a8a', '#1b1029'], alpha: [0.55, 0], drag: 1.6, kind: 'smoke' });
    this.sound.boom();
    this.onShake?.(0.9);
    this.onHitstop?.(0.06);
    this.casings.blast(h.pos, h.def.radius * 1.5, 12); this.debris.blast(h.pos, h.def.radius * 1.5, 12);
    this.debris.burst(h.pos.clone(), 16, 12); // escupe también trozos de lo que se tragó
    this.boomFlash(h.pos, '#c58bff', 50, 0.5);
    for (const t of this.targets) {
      const held = t.state === 'held';
      const c = t.center();
      _v.subVectors(c, h.pos);
      const d = _v.length();
      // A ti te alcanza en todo el radio (tu propio agujero negro también te escupe por los aires)
      if (!held && (d > h.def.radius * (t.isPlayer ? 1 : 0.6) || !t.alive)) continue;
      // Lo escupe en una dirección al azar
      _v.set(rand(1), 0, rand(1)).normalize();
      if (held) { t.state = 'air'; t.char.root.scale.setScalar(SIZE); }
      if (t.alive) t.takeDamage(held ? h.def.damage : Math.round(h.def.damage * 0.5), 'body', h.owner, { source: 'granada_agujero_negro', push: _v, point: c, noLaunch: true });
      t.launch(_a.copy(_v).multiplyScalar(18 + Math.random() * 8).setY(9 + Math.random() * 6), { source: 'granada_agujero_negro', spin: 18 });
    }
  }

  updatePortals(dt, { player }) {
    for (const p of [this.portals.A, this.portals.B]) {
      if (!p) continue;
      p.t += dt;
      p.g.userData.neon.material.uniforms.uTime.value = p.t;
    }
    if (!this.portals.A || !this.portals.B) return;
    // Muñecos: volando entran si van hacia el portal; de pie, si lo pisan (portal en el suelo)
    for (const t of this.targets) {
      if (t.isPlayer) continue;
      if (t.state === 'air') {
        const tp = this.portalCheck(t, t.com, t.vel);
        if (tp) { t.com.copy(tp.pos); t.q.premultiply(tp.q); }
      } else if (t.state === 'stand' && t.alive) {
        const tp = this.portalCheck(t, t.center(), _zero.set(0, 0, 0), true);
        if (tp) {
          t.launch(_v.copy(tp.out.normal).multiplyScalar(4), { source: 'pistola_portales' });
          t.com.copy(tp.pos);
        }
      }
    }
    // Jugador: cruce continuo en cualquier orientación (pared, suelo, techo, inclinado). Cuando el punto de
    // referencia (el OJO en una pared, el CENTRO del cuerpo en suelo/techo) cruza el plano de la puerta, se le
    // lleva con la misma transformación que la vista: posición, mirada y velocidad. Sin saltos.
    const { A, B } = this.portals;
    if (!A.M || !B.M) return;
    for (const P of [A, B]) {
      const wall = Math.abs(P.normal.y) < 0.4;
      const refH = wall ? player.eyeHeight : player.height * 0.5; // altura del punto de referencia sobre los pies
      const ref = _pc.copy(player.position).setY(player.position.y + refH);
      _v.subVectors(ref, P.center);
      const along = _v.dot(P.normal), lx = _v.dot(P.right), ly = _v.dot(P.up);
      const inDoor = Math.hypot(lx, Math.max(Math.abs(ly) - (PORTAL_H / 2 - PORTAL_R), 0)) < PORTAL_R;
      const prev = P.refAlong ?? along;
      P.refAlong = along;
      if (!(inDoor && prev >= 0 && along < 0 && player.velocity.dot(P.normal) <= 0.5)) continue;
      if (this.t < (this.playerPortalCd ?? 0)) continue;
      this.playerPortalCd = this.t + 0.2;
      const O = P === A ? B : A;
      const out = ref.clone().applyMatrix4(P.M);
      player.velocity.applyQuaternion(P.Mq);
      // Mirada: la dirección hacia la que mirabas, girada; si sale vertical (suelo/techo), se conserva el giro
      _a.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)).applyQuaternion(P.Mq);
      if (Math.hypot(_a.x, _a.z) > 0.25) player.yaw = Math.atan2(-_a.x, -_a.z);
      const outWall = Math.abs(O.normal.y) < 0.4;
      if (!outWall) {
        // Sale del suelo, del techo o de una rampa: el cuerpo entero fuera de la superficie y con impulso hacia fuera
        out.addScaledVector(O.normal, player.height * 0.55 + 0.1);
        const vn = player.velocity.dot(O.normal);
        if (vn < 5) player.velocity.addScaledVector(O.normal, 5 - vn);
        player.grounded = false;
      }
      const outRefH = outWall ? player.eyeHeight : player.height * 0.5;
      player.position.copy(out).setY(out.y - outRefH);
      if (O.normal.y < -0.5) player.position.y -= player.height * 0.5; // saliendo del techo: hacia abajo
      const sp = player.velocity.length();
      if (sp > 40) player.velocity.multiplyScalar(40 / sp);
      if (sp > 14) player.meteor = true; // cayendo rápido por portales: METEORITO con el mazo
      // Ya está al otro lado: que no cuente como "cruzar" de vuelta en este mismo fotograma
      const nref = _pc.copy(player.position).setY(player.position.y + (Math.abs(O.normal.y) < 0.4 ? player.eyeHeight : player.height * 0.5));
      O.refAlong = _v.subVectors(nref, O.center).dot(O.normal);
      this.sound.portal(true, 0.4);
      if (!outWall) this.onShake?.(0.12);
      break;
    }
  }
}

installExtras(Specials);
installNew(Specials);
