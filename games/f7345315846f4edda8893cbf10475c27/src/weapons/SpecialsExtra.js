import * as THREE from 'three';
import { buildWeaponModel } from './models.js';
import { castShot, castShotPath, portalHoleAt } from './hitscan.js';
import { SIZE } from '../core/config.js';
import { Scorch } from './Scorch.js';
import { Casings } from './Casings.js';
import { makeBlackHole, makeGumBubble, makeGumBall, makeIceCrystal, makeTimeDome, makeGluePuddle, makeRock } from './WeaponFx.js';

// Resto del ARSENAL (DESCRIPCION_ARMAS.md): Guante Muelle, Sartén (parry y devolver proyectiles),
// Lanzalásers Prisma, Escopeta Confeti, Lanzaglobos, Pistola de Escala, Rayo Hielo,
// Bazuca de Bolos, Mina Trampolín y Pato Kamikaze. Se añaden como métodos de Specials.

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _ray = new THREE.Ray();
const _pvel2 = new THREE.Vector3();
const rand = (a) => (Math.random() * 2 - 1) * a;

const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const additive = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
// ---------- Rayo curvo (Pistola de Gravedad): tubo sobre una curva de Bézier que se rehace cada frame ----------
const GB_N = 48;
// Cinta curva siempre de cara a la cámara (se extruye en pantalla, así nunca se ve de canto).
// Núcleo: línea finísima y blanca que quema. Brillo: luz suave alrededor que se apaga hacia fuera (energía concentrada).
const GB_VS = /* glsl */ `
  attribute float aSide; attribute vec3 aNext; attribute float aT;
  uniform float uWidth; uniform float uMinPx; uniform vec2 uRes;
  varying float vAcross; varying float vT;
  void main() {
    vAcross = aSide; vT = aT;
    vec4 c0 = projectionMatrix * viewMatrix * vec4(position, 1.0);
    vec4 c1 = projectionMatrix * viewMatrix * vec4(aNext, 1.0);
    vec2 s0 = c0.xy / max(c0.w, 1e-3), s1 = c1.xy / max(c1.w, 1e-3);
    vec2 d = (s1 - s0) * uRes;
    d = length(d) < 1e-4 ? vec2(1.0, 0.0) : normalize(d);
    vec2 perp = vec2(-d.y, d.x);
    // medio ancho en píxeles: el de uWidth metros a esa distancia, pero nunca menos de uMinPx
    float px = max(uWidth * projectionMatrix[1][1] / max(c0.w, 0.05) * uRes.y * 0.5, uMinPx);
    c0.xy += perp / uRes * 2.0 * px * aSide * c0.w;
    gl_Position = c0;
  }`;
const GB_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uSharp; uniform float uK;
  varying float vAcross; varying float vT;
  void main() {
    float x = abs(vAcross);
    float g = exp(-x * x * uSharp);                       // campana: muy intensa en el centro
    float flick = 0.85 + 0.15 * sin(vT * 90.0 - uTime * 45.0); // energía que corre por el rayo
    float ends = smoothstep(0.0, 0.03, vT) * smoothstep(1.0, 0.96, vT);
    gl_FragColor = vec4(uColor * g * flick * uK * ends, 1.0);
  }`;
function makeCurveBeam(color, sharp, widthM, minPx, k = 1) {
  const n = (GB_N + 1) * 2;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aNext', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const side = new Float32Array(n), tt = new Float32Array(n), idx = [];
  for (let i = 0; i <= GB_N; i++) {
    side[i * 2] = -1; side[i * 2 + 1] = 1; tt[i * 2] = tt[i * 2 + 1] = i / GB_N;
    if (i < GB_N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aT', new THREE.BufferAttribute(tt, 1));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uSharp: { value: sharp }, uK: { value: k },
      uWidth: { value: widthM }, uMinPx: { value: minPx }, uRes: { value: new THREE.Vector2(1280, 720) },
    },
    vertexShader: GB_VS, fragmentShader: GB_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const P = new THREE.Vector3(), Q = new THREE.Vector3();
  return {
    mesh, mat,
    set(p0, p1, p2) {
      const pos = geo.attributes.position.array, nx = geo.attributes.aNext.array;
      for (let i = 0; i <= GB_N; i++) {
        const t = i / GB_N;
        bezierAt(P, p0, p1, p2, t);
        if (i < GB_N) bezierAt(Q, p0, p1, p2, (i + 1) / GB_N);
        else Q.copy(P).addScaledVector(P.clone().sub(bezierAt(new THREE.Vector3(), p0, p1, p2, (i - 1) / GB_N)), 1);
        for (let k2 = 0; k2 < 2; k2++) {
          const j = (i * 2 + k2) * 3;
          pos[j] = P.x; pos[j + 1] = P.y; pos[j + 2] = P.z;
          nx[j] = Q.x; nx[j + 1] = Q.y; nx[j + 2] = Q.z;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aNext.needsUpdate = true;
    },
  };
}
const bezierAt = (out, p0, p1, p2, t) => { const u = 1 - t; return out.set(0, 0, 0).addScaledVector(p0, u * u).addScaledVector(p1, 2 * u * t).addScaledVector(p2, t * t); };
const CONFETTI = ['#ff4d6d', '#ffd23c', '#4dabff', '#7cff6b', '#c56bff', '#ff9a3c', '#ffffff'].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const FEATHERS = ['#fff6c9', '#ffd23c', '#ffffff'].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const ICE_PARTICLE = new THREE.MeshBasicMaterial({ color: '#c9f4ff' });

// ---------- STRIKE: fuego de colores y "×N" en llamas ----------
// Cada nivel de STRIKE tiene su color de fuego: naranja, rojo, morado, azul, verde y dorado
export const STRIKE_COLORS = [
  ['#fff3a0', '#ff9a1f', '#ff3d00'], ['#ffe0e0', '#ff3b3b', '#9b0000'], ['#ffd6ff', '#c64bff', '#5a00a8'],
  ['#d6f7ff', '#2fc8ff', '#0049c6'], ['#e6ffd6', '#5cff4b', '#008a1e'], ['#fffbe0', '#ffd23c', '#ff6a00'],
];
export const strikeColor = (n) => STRIKE_COLORS[Math.min(STRIKE_COLORS.length - 1, Math.max(0, n - 2))];

const flameTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 40, 2, 32, 34, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(32, 2); g.quadraticCurveTo(58, 34, 32, 62); g.quadraticCurveTo(6, 34, 32, 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

// Texto "×N" con relleno de fuego en degradado y borde oscuro
function multTexture(n) {
  const [light, mid, dark] = strikeColor(n);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.font = 'italic 900 120px "Barlow Condensed", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = `×${n}`;
  g.shadowColor = mid; g.shadowBlur = 28;
  g.lineWidth = 14; g.strokeStyle = '#1b0a12';
  g.strokeText(txt, 128, 84);
  const grd = g.createLinearGradient(0, 30, 0, 140);
  grd.addColorStop(0, light); grd.addColorStop(0.5, mid); grd.addColorStop(1, dark);
  g.fillStyle = grd;
  g.fillText(txt, 128, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Modelo del arsenal para dejarlo en el mundo (sin la pose de primera persona)
function worldModel(id) {
  const m = buildWeaponModel(id);
  if (m.children[0]) m.children[0].rotation.set(0, 0, 0);
  m.traverse((o) => { if (o.isMesh) o.castShadow = true; if (o.name === 'muzzleFlash') o.visible = false; });
  return m;
}

function makeSpringGlove() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: '#e8333a', roughness: 0.4 });
  const fist = new THREE.Mesh(sphereGeo, red);
  fist.scale.set(0.17, 0.15, 0.19);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.12, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
  cuff.position.z = 0.18;
  g.add(fist, cuff);
  return g;
}

function makeBowlingBall() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color: '#4b2a8a', roughness: 0.15, metalness: 0.3 }));
  ball.scale.setScalar(0.24);
  g.add(ball);
  for (const [x, y] of [[0.05, 0.08], [-0.05, 0.08], [0, -0.02]]) {
    const hole = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: '#111' }));
    hole.scale.setScalar(0.035);
    hole.position.set(x, y, 0.22);
    g.add(hole);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Muelle del guante (cilindro en espiral)
const springGeo = (() => {
  const pts = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120; pts.push(new THREE.Vector3(Math.cos(t * Math.PI * 24) * 0.05, Math.sin(t * Math.PI * 24) * 0.05, t)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.008, 5, false);
})();

// Muelle en espiral a lo largo de una curva de Bézier (base → control → punta), con coils vueltas
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sn = new THREE.Vector3(), _st = new THREE.Vector3(), _sbn = new THREE.Vector3();
function springAlong(p0, p1, p2, coils) {
  const pts = [], N = coils * 10;
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    _sa.set(0, 0, 0).addScaledVector(p0, u * u).addScaledVector(p1, 2 * u * t).addScaledVector(p2, t * t);
    _st.subVectors(p1, p0).multiplyScalar(2 * u).addScaledVector(_sb.subVectors(p2, p1), 2 * t).normalize();
    _sn.crossVectors(_st, Math.abs(_st.y) > 0.9 ? _sb.set(1, 0, 0) : _sb.set(0, 1, 0)).normalize();
    _sbn.crossVectors(_st, _sn);
    const a = t * coils * Math.PI * 2, r = 0.05;
    pts.push(_sa.clone().addScaledVector(_sn, Math.cos(a) * r).addScaledVector(_sbn, Math.sin(a) * r));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, 0.008, 5, false);
}

const MINE_SCALE = 2.5; // la Mina Trampolín es 2,5 veces más grande (y su zona también)

export function installExtras(Specials) {
  const P = Specials.prototype;

  P.initExtras = function () {
    this.punches = [];
    // Quita los puñetazos en vuelo (al teletransportarte, p. ej. entrar o salir de las Backrooms)
    this.clearPunches = () => {
      for (const p of this.punches) { this.remove(p.glove); this.remove(p.spring); this.remove(p.spring2); p.spring.geometry.dispose(); p.spring2.geometry.dispose(); }
      this.punches.length = 0;
      // y los ganchos de boxeo (mientras hay uno fuera no deja volver a disparar)
      for (const h of this.hooks ?? []) { this.remove(h.glove); this.remove(h.chain); }
      if (this.hooks) this.hooks.length = 0;
    };
    this.lasers = new Map();
    this.laserFxs = new Map(); // rayos del láser (visual, cada frame)
    this.scorch = new Scorch(this.scene); // marcas de quemado del láser
    this.casings = new Casings(this.scene, this.world, this.sound); // casquillos de las armas de fuego
    // Metralla de las granadas: trocitos de metal oscuro que salen disparados y rebotan
    this.debris = new Casings(this.scene, this.world, this.sound, {
      max: 140, geo: new THREE.TetrahedronGeometry(0.05, 0),
      material: new THREE.MeshStandardMaterial({ color: '#3d4048', metalness: 0.7, roughness: 0.45, flatShading: true }),
    });
    // Luces del láser creadas desde el principio (apagadas): añadir luces en mitad de la partida
    // obliga a recompilar todos los materiales y da un tirón
    this.laserLights = [new THREE.PointLight('#ff3df0', 0, 7, 1.6), new THREE.PointLight('#ff3df0', 0, 4, 1.6)];
    for (const l of this.laserLights) this.scene.add(l);
    // Fogonazo: luz que ilumina un instante lo que hay alrededor al disparar (creada ya, apagada)
    this.muzzleLight = new THREE.PointLight('#ffc070', 0, 9, 1.8);
    this.scene.add(this.muzzleLight);
    this.muzzleLightT = 0;
    this.boomLight = new THREE.PointLight('#ffb050', 0, 22, 1.6);
    this.scene.add(this.boomLight);
    this.boomT = 0;
    this.gravs = new Map(); // rayos de la Pistola de Gravedad (uno por tirador)
    this.balloons = [];
    this.bowls = [];
    this.mines = [];
    this.ducks = [];
    this.flames = []; // llamas de colores (STRIKE)
    this.mults = []; // textos "×N" en llamas
  };

  // Llama de color que sube y se apaga
  P.flame = function (pos, color, size = 0.6, life = 0.6) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.copy(pos);
    sp.scale.set(size * 0.7, size, 1);
    this.add(sp);
    this.flames.push({ sp, life, max: life, size, vy: 1.8 + Math.random() * 1.5, sway: Math.random() * 6 });
    if (this.flames.length > 160) { const f = this.flames.shift(); this.remove(f.sp); }
  };

  // ¡STRIKE ×N! Columna de fuego del color del nivel y el "×N" en llamas subiendo al lado
  P.strikeFx = function (point, n) {
    const cols = strikeColor(n);
    const k = Math.min(1 + (n - 2) * 0.25, 2.2);
    for (let i = 0; i < 14 + n * 4; i++) {
      _v.set(point.x + rand(0.7 * k), point.y + Math.random() * 1.2 * k, point.z + rand(0.7 * k));
      this.flame(_v, cols[i % 3], (0.6 + Math.random() * 0.6) * k, 0.5 + Math.random() * 0.5);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: multTexture(n), transparent: true, depthWrite: false, depthTest: false }));
    // Se apilan hacia arriba (×2 abajo, ×3 encima...), cada uno más grande
    sp.position.copy(point).setY(point.y + 1.5 + (n - 2) * 0.75);
    sp.renderOrder = 10;
    this.add(sp);
    this.mults.push({ sp, life: 0, max: 1.4, size: 1.3 * k, color: cols[1] });
    this.onShake?.(0.25 + n * 0.06);
    this.sound.strike(n);
  };

  // Quién de la lista es un objetivo válido para owner
  // Destello de luz de una explosión: ilumina todo alrededor y se apaga
  P.boomFlash = function (pos, color = '#ffb050', intensity = 30, life = 0.35) {
    this.boomLight.position.copy(pos).setY(pos.y + 1);
    this.boomLight.color.set(color);
    this.boomI = intensity; this.boomLife = life; this.boomT = life;
  };

  // Precompila TODOS los efectos especiales al cargar (agujero negro, burbujas, cúpula, charco, hielo, rayos,
  // ondas, grietas...). Si no, el primero de cada uno en la partida compila su shader en ese momento
  // y la imagen se congela 100-300 ms.
  P.warmUp = function (renderer, camera, extra = []) {
    const at = camera.position.clone().add(new THREE.Vector3(0, 0, -4).applyQuaternion(camera.quaternion));
    const g = new THREE.Group();
    g.position.copy(at);
    const bh = makeBlackHole();
    const parts = [bh.group ?? bh, makeGumBubble(), makeGumBall(), makeIceCrystal(), makeTimeDome(), makeGluePuddle(), makeRock(),
      makeSpringGlove(), makeBowlingBall(), makeCurveBeam('#ffffff', 3, 0.1, 2).mesh];
    for (const o of parts) g.add(o);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)), 2, 0.01, 4), new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.7, roughness: 0.3 })));
    this.scene.add(g);
    // Efectos del sistema de partículas/rayos (se apagan solos enseguida)
    const b1 = this.vfx.beam({}), b2 = this.vfx.beam({ solid: true });
    b1.set(at, at.clone().add(new THREE.Vector3(1, 0, 0)), 0.2);
    b2.set(at, at.clone().add(new THREE.Vector3(0, 1, 0)), 0.2);
    this.vfx.shockwave(at, { life: 0.01 });
    this.vfx.crack(at, { life: 0.01 });
    this.vfx.flash(at, { life: 0.01 });
    // Las mallas instanciadas que empiezan vacías (marcas, casquillos, metralla, manchas de pintura...)
    // no se compilan hasta su primer elemento: se fuerzan a 1 un momento
    const inst = [this.scorch.char, this.scorch.hot, this.casings.mesh, this.debris.mesh, ...extra].filter(Boolean);
    const counts = inst.map((m) => m.count);
    for (const m of inst) m.count = Math.max(1, m.count);
    renderer.compile(this.scene, camera);
    // compile() no prepara la pasada de SOMBRAS: un dibujado real (con todo proyectando sombra) la compila
    const casters = [];
    g.traverse((o) => { if (o.isMesh && !o.castShadow) { o.castShadow = true; casters.push(o); } });
    renderer.render(this.scene, camera);
    for (const o of casters) o.castShadow = false;
    inst.forEach((m, i) => { m.count = counts[i]; for (const mt of [m.material].flat()) if (mt.map) renderer.initTexture(mt.map); });
    for (const t of this.vfx.crackTexs ?? []) renderer.initTexture(t);
    // Texturas a la GPU ya (subirlas en mitad de la partida también da tirón)
    g.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) if (m.map) renderer.initTexture(m.map); });
    this.scene.remove(g);
    b1.dispose(); b2.dispose();
  };

  // Fogonazo de luz en la boca del arma (dura un suspiro)
  P.muzzleFlash = function (pos, color = '#ffc070', intensity = 5) {
    this.muzzleLight.position.copy(pos);
    this.muzzleLight.color.set(color);
    this.muzzleLightI = intensity;
    this.muzzleLightT = 0.06;
  };

  // self: incluir también a quien lo lanzó (un proyectil que ya ha pasado por un portal te puede dar a ti)
  P.foes = function (owner, self = false) {
    return this.targets.filter((t) => (self || t !== owner) && t.alive);
  };

  // ---------- Guante Muelle: puñetazo extensible a 6 m; contra una pared te impulsa ----------
  // origin = desde donde se apunta (ojos); muzzle = desde donde sale el guante (dibujo)
  // muzzleFn(): { pos, dir } de la boca del arma AHORA (el muelle la sigue si te mueves o giras)
  P.glovePunch = function (origin, dir, def, owner = this.player, muzzle = origin, muzzleFn = null) {
    const hit0 = castShotPath(this.world, this.foes(owner), origin, dir, def.range + 0.6, 0, owner);
    const hit = hit0?.miss ? null : hit0;
    const end = hit0 ? hit0.point.clone() : origin.clone().addScaledVector(dir, def.range);
    const glove = makeSpringGlove();
    const spring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.7, roughness: 0.3 }));
    spring.frustumCulled = false;
    this.add(glove); this.add(spring);
    const spring2 = new THREE.Mesh(new THREE.BufferGeometry(), spring.material);
    spring2.frustumCulled = false;
    this.add(spring2);
    this.punches.push({ glove, spring, spring2, path: hit0?.path?.length > 1 ? hit0.path : null, from: muzzle.clone(), to: end, t: 0, dir: dir.clone(), muzzleFn, tipVel: new THREE.Vector3(), tip: muzzle.clone() });
    this.sound.hookFire();
    if (hit?.target) {
      // El golpe se aplica cuando el guante llega (ver updateExtras)
      this.punches[this.punches.length - 1].pending = { t: hit.target, zone: hit.zone, point: hit.point.clone(), dir: dir.clone(), def, owner };
      return 'target';
    }
    if (hit) {
      // Contra la pared (o el suelo): sales disparado al revés
      const body = owner.body ?? owner;
      if (owner.state === undefined || owner.state === 'stand') {
        // La velocidad "hacia fuera" de la superficie se pone a 15 (no se suma): cayendo también te relanza,
        // y repetirlo no te sube más y más
        _a.copy(dir).negate();
        const away = body.velocity.dot(_a);
        if (away < 15) body.velocity.addScaledVector(_a, 15 - away);
        if (body.velocity.y < 4 && _a.y > -0.3) body.velocity.y = Math.max(body.velocity.y, 4);
        body.velocity.y = Math.min(body.velocity.y, 17);
        body.grounded = false;
      }
      this.pow(hit.point, 0.8);
      this.sound.punch();
      return 'wall';
    }
    return null;
  };

  // ---------- Sartén / bate: devuelven los proyectiles que vienen de frente ----------
  P.deflect = function (origin, dir, radius, newOwner = this.player) {
    let n = 0;
    const flip = (list, key = 'pos', velKey = 'vel') => {
      for (const e of list) {
        if (e.owner === newOwner || !e[velKey]) continue;
        _v.subVectors(e[key], origin);
        const d = _v.length();
        if (d > radius || _v.dot(dir) < d * 0.2) continue;
        const sp = Math.max(e[velKey].length(), 18);
        e[velKey].copy(dir).multiplyScalar(sp * 1.3).add(_a.set(0, 2, 0));
        e.owner = newOwner;
        this.pow(e[key], 0.9, '#ffe14d');
        n++;
      }
    };
    flip(this.gums.filter((g) => !g.stuck && !g.host));
    flip(this.holes.filter((h) => !h.active));
    flip(this.bowls);
    if (n) this.sound.clong();
    return n;
  };

  // ---------- Lanzalásers Prisma: rayo continuo que rebota hasta 3 veces ----------
  P.laser = function (origin, dir, def, owner = this.player, muzzle = origin) {
    if (def.pierce) return this.pierceLaser(origin, dir, def, owner, muzzle);
    let beam = this.lasers.get(owner);
    if (!beam) {
      beam = { segs: [], t: 0, hue: 0 };
      for (let i = 0; i <= def.bounces; i++) {
        const core = new THREE.Mesh(beamGeo, additive('#ffffff', 0.95));
        const glow = new THREE.Mesh(beamGeo, additive('#ff5af0', 0.55));
        core.visible = glow.visible = false;
        this.add(core); this.add(glow);
        beam.segs.push({ core, glow });
      }
      this.lasers.set(owner, beam);
    }
    beam.t = 0.14;
    beam.hue = (beam.hue + 0.07) % 1;
    const foes = this.foes(owner);
    const p = origin.clone(), d = dir.clone();
    const hitOnce = new Set();
    for (let i = 0; i <= def.bounces; i++) {
      const hit = castShot(this.world, foes, p, d, def.range);
      const end = hit ? hit.point.clone() : p.clone().addScaledVector(d, def.range);
      const { core, glow } = beam.segs[i];
      for (const [m, w] of [[core, 0.018], [glow, 0.05]]) {
        m.visible = true;
        m.position.copy(i === 0 ? muzzle : p); // el primer tramo sale de la boca del arma
        if (i === 0) { m.lookAt(end); m.scale.set(w, w, muzzle.distanceTo(end)); continue; }
        m.lookAt(end);
        m.scale.set(w, w, p.distanceTo(end));
      }
      glow.material.color.setHSL((beam.hue + i * 0.18) % 1, 1, 0.6);
      if (!hit) { for (let j = i + 1; j < beam.segs.length; j++) { beam.segs[j].core.visible = beam.segs[j].glow.visible = false; } break; }
      if (hit.target) {
        if (!hitOnce.has(hit.target)) {
          hitOnce.add(hit.target);
          hit.target.takeDamage(def.damage, hit.zone, owner, { source: 'lanzalasers_prisma', push: d, point: hit.point });
          this.effects.hitSparks(hit.point, false);
        }
        for (let j = i + 1; j < beam.segs.length; j++) { beam.segs[j].core.visible = beam.segs[j].glow.visible = false; }
        return hit.target;
      }
      // Rebote en la superficie (reflexión)
      this.effects.burst(hit.point, hit.normal, 2, this.effects.sparkMat, 2);
      d.addScaledVector(hit.normal, -2 * d.dot(hit.normal)).normalize();
      p.copy(hit.point).addScaledVector(hit.normal, 0.02);
    }
    return null;
  };

  // ---------- Pistola de Gravedad: rayo fino azul; agarra al primero que toca y lo sostiene delante ----------
  P.gravityBeam = function (origin, dir, def, owner = this.player, muzzle = origin) {
    let g = this.gravs.get(owner);
    if (!g) {
      // Luz amplia y tenue, brillo medio, y el hilo de energía blanco en el centro
      g = {
        haze: makeCurveBeam('#1d5cff', 3, 0.5, 26, 0.35),
        glow: makeCurveBeam('#3fa0ff', 5, 0.16, 9, 0.9),
        core: makeCurveBeam('#f2fbff', 4, 0.025, 1.6, 1.6),
        t: 0, target: null, dist: 0, acc: 0,
      };
      g.haze.mesh.renderOrder = 4; g.glow.mesh.renderOrder = 5; g.core.mesh.renderOrder = 6;
      this.add(g.haze.mesh); this.add(g.glow.mesh); this.add(g.core.mesh);
      this.gravs.set(owner, g);
    }
    g.t = 0.12;
    let end;
    const ctrl = _a;
    if (g.target && g.target.alive) {
      // Ya agarrado: lo lleva al punto de la mira, a la distancia a la que se cogió.
      // Él va con retraso (muelle), así que el rayo sale recto por la mira y se curva hasta él.
      _v.copy(origin).addScaledVector(dir, g.dist);
      g.target.gravHold?.(_v, owner);
      end = g.target.center();
      ctrl.copy(origin).addScaledVector(dir, Math.max(1, origin.distanceTo(end) * 0.6));
    } else {
      g.target = null;
      const hit = castShot(this.world, this.foes(owner), origin, dir, def.range, owner);
      end = hit ? hit.point.clone() : origin.clone().addScaledVector(dir, def.range);
      ctrl.copy(muzzle).lerp(end, 0.5);
      if (hit?.target?.gravHold) {
        g.target = hit.target;
        g.dist = THREE.MathUtils.clamp(origin.distanceTo(hit.point), def.holdMin, def.holdMax);
        hit.target.takeDamage(0, hit.zone, owner, { source: 'pistola_gravedad', push: dir, point: hit.point });
        this.pow(hit.point, 0.8, '#5cc8ff');
        this.vfx.flash(hit.point, { size: 1.6, color: '#8fd4ff', life: 0.15 });
        this.vfx.burst(hit.point, { count: 18, speed: 5, life: 0.4, size: [0.16, 0], color: ['#ffffff', '#4fb0ff'], drag: 2 });
        this.sound.portal(true, 0.6);
      }
    }
    const held = !!g.target;
    const res = this.vfx.res ?? null;
    for (const b of [g.haze, g.glow, g.core]) {
      b.mesh.visible = true;
      b.mat.uniforms.uTime.value = this.t;
      if (res) b.mat.uniforms.uRes.value.copy(res);
      b.set(muzzle, ctrl, end);
    }
    // Al sostener a alguien el brillo sube y palpita
    const pulse = 1 + Math.sin(this.t * 22) * 0.12;
    g.haze.mat.uniforms.uK.value = (held ? 0.5 : 0.35) * pulse;
    g.glow.mat.uniforms.uK.value = (held ? 1.2 : 0.9) * pulse;
    // Motas que corren por el rayo y, si sostiene a alguien, un remolino a su alrededor
    g.acc += held ? 4 : 2;
    while (g.acc >= 1) {
      g.acc -= 1;
      const p = bezierAt(_v, muzzle, ctrl, end, Math.random()).clone();
      this.vfx.add.emit({ pos: p, vel: new THREE.Vector3(rand(0.4), rand(0.4), rand(0.4)), life: 0.25, size: [0.1, 0], color: ['#ffffff', '#3f9cff'], alpha: [0.9, 0], drag: 1 });
    }
    if (held) {
      const a = this.t * 9;
      for (let i = 0; i < 2; i++) {
        const ang = a + i * Math.PI;
        const p = end.clone().add(new THREE.Vector3(Math.cos(ang) * 0.75, Math.sin(this.t * 3 + i) * 0.6, Math.sin(ang) * 0.75));
        this.vfx.add.emit({ pos: p, vel: new THREE.Vector3(-Math.sin(ang) * 2, 0.4, Math.cos(ang) * 2), life: 0.35, size: [0.16, 0], color: ['#dff3ff', '#2f7dff'], alpha: [0.8, 0], drag: 0.5 });
      }
    }
    return g.target;
  };

  // Láser que atraviesa: daña a todos los que cruza hasta la primera pared (los visuales van en laserFx)
  P.pierceLaser = function (origin, dir, def, owner = this.player) {
    const wall = castShot(this.world, [], origin, dir, def.range);
    const len = wall ? wall.distance : def.range;
    const ray = new THREE.Ray(origin, dir);
    let first = null;
    for (const t of this.foes(owner)) {
      const h = t.raycast(ray, len);
      if (!h) continue;
      const point = origin.clone().addScaledVector(dir, h.distance);
      t.takeDamage(def.damage, h.zone, owner, { source: 'lanzalasers_prisma', push: dir, point });
      this.vfx.burst(point, { count: 10, speed: 5, life: 0.35, size: [0.22, 0], color: ['#ffffff', '#ff4fe0'] });
      // Se chamusca: humo oscuro que sube de donde le quema
      for (let k = 0; k < 2; k++) this.vfx.smoke.emit({ pos: point.clone(), vel: new THREE.Vector3(rand(0.4), 1 + Math.random(), rand(0.4)), life: 1.1, size: [0.15, 0.7], color: ['#5a5050', '#2a2626'], alpha: [0.45, 0], drag: 1.5 });
      if (!first || h.distance < first.d) first = { t, d: h.distance };
    }
    return first?.t ?? null;
  };

  // Rayo del Lanzalásers, cada frame mientras se dispara: núcleo blanco, halo arcoíris que fluye,
  // destello en la boca, chispas y humo en el impacto y motas brillantes a lo largo
  P.laserFx = function (owner, origin, dir, muzzle, def) {
    let L = this.laserFxs.get(owner);
    if (!L) {
      // Rayo real con volumen: núcleo blanco ardiendo y tubo de color en 3D (perspectiva = profundidad),
      // halo suave alrededor y luz de verdad en la boca y donde pega
      const tube = (color, opacity) => {
        const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
        m.renderOrder = 5; m.visible = false; m.frustumCulled = false; this.add(m); return m;
      };
      L = {
        haze: this.vfx.beam({ color: '#ff3df0', core: 0, flow: 6, minW: 0.06 }),
        glow: this.vfx.beam({ color: '#ff3df0', core: 0.25, flow: 16, minW: 0.03 }),
        core: { hide: () => {} },
        hot: tube('#ffffff', 1), color: tube('#ff3df0', 0.7),
        light: this.laserLights[0], mlight: this.laserLights[1],
        t: 0, hue: 0, acc: 0,
      };
      L.haze.group.renderOrder = 3; L.glow.group.renderOrder = 4;
      const hideAll = L.haze.hide.bind(L.haze);
      L.haze.hide = () => { hideAll(); L.hot.visible = L.color.visible = false; L.light.intensity = L.mlight.intensity = 0; this.scorch.lift(); };
      this.laserFxs.set(owner, L);
    }
    L.t = 0.07;
    L.hue = (L.hue + 0.006) % 1;
    const wall = castShot(this.world, [], origin, dir, def.range);
    const end = wall ? wall.point.clone() : origin.clone().addScaledVector(dir, def.range);
    L.glow.mat.uniforms.uColor.value.setHSL(L.hue, 1, 0.45);
    // Halo exterior (color vecino del arcoíris, más claro), rayo de color gordo y núcleo blanco ardiendo
    L.haze.mat.uniforms.uColor.value.setHSL((L.hue + 0.08) % 1, 1, 0.5);
    const pulse = 1 + Math.sin(this.t * 45) * 0.08;
    L.haze.set(muzzle, end, 0.5 * pulse);
    L.glow.set(muzzle, end, 0.26 * pulse);
    const len0 = muzzle.distanceTo(end);
    for (const [m, w] of [[L.hot, 0.022 * pulse], [L.color, 0.07 * pulse]]) {
      m.visible = true;
      m.position.copy(muzzle);
      m.lookAt(end);
      m.scale.set(w, w, len0);
    }
    L.color.material.color.copy(L.glow.mat.uniforms.uColor.value);
    const col = '#' + L.glow.mat.uniforms.uColor.value.getHexString();
    // Luz real: tiñe paredes y suelo del color del rayo
    L.mlight.color.copy(L.glow.mat.uniforms.uColor.value); L.mlight.intensity = 3 * pulse; L.mlight.position.copy(muzzle);
    L.light.color.copy(L.glow.mat.uniforms.uColor.value);
    L.light.intensity = wall ? 9 * pulse : 0;
    if (wall) L.light.position.copy(end).addScaledVector(wall.normal, 0.35);
    // Quema la superficie por donde pasa (marca incandescente que se enfría y deja chamuscado)
    if (wall && !wall.target) this.scorch.burn(end, wall.normal);
    else this.scorch.lift();
    // Boca: brillo que palpita
    this.vfx.add.emit({ pos: muzzle, life: 0.05, size: [0.8, 1.0], color: [col], alpha: [1, 0], drag: 0 });
    this.vfx.add.emit({ pos: muzzle, life: 0.04, size: [0.35, 0.4], color: ['#ffffff'], alpha: [1, 0], drag: 0 });
    // Impacto: chispas, brillo y humo
    if (wall) {
      const n = wall.normal;
      this.vfx.add.emit({ pos: end.clone().addScaledVector(n, 0.05), life: 0.06, size: [3.2, 3.8], color: [col], alpha: [1, 0], drag: 0 });
      this.vfx.add.emit({ pos: end.clone().addScaledVector(n, 0.05), life: 0.05, size: [1.3, 1.5], color: ['#ffffff'], alpha: [1, 0], drag: 0 });
      for (let i = 0; i < 5; i++) {
        const v = new THREE.Vector3(rand(1), rand(1), rand(1)).addScaledVector(n, 1.2).normalize().multiplyScalar(4 + Math.random() * 6);
        this.vfx.add.emit({ pos: end, vel: v, life: 0.3 + Math.random() * 0.3, size: [0.12, 0], color: ['#ffffff', col], gravity: 9, drag: 1 });
      }
      if (Math.random() < 0.4) this.vfx.smoke.emit({ pos: end.clone().addScaledVector(n, 0.1), vel: n.clone().multiplyScalar(0.6).setY(0.8), life: 1, size: [0.3, 1.1], color: ['#cfc3d9', '#8d8496'], alpha: [0.35, 0], drag: 1 });
    }
    // Motas que se desprenden del rayo
    const len = muzzle.distanceTo(end);
    for (let i = 0; i < 2; i++) {
      const p = muzzle.clone().lerp(end, Math.random());
      this.vfx.sparkle.emit({ pos: p, vel: new THREE.Vector3(rand(0.6), rand(0.6) + 0.3, rand(0.6)), life: 0.35, size: [0.12, 0], color: [col, '#ffffff'], drag: 2 });
    }
    return len;
  };

  // ---------- Escopeta Confeti: al matar, el muñeco explota en confeti ----------
  P.confettiKill = function (t) {
    const c = t.center();
    for (const m of CONFETTI) this.effects.burst(c, null, 9, m, 9);
    this.pow(c, 1.8, '#ffd23c');
    this.sound.pop(1);
    this.sound.combo(3);
    t.vanish();
  };

  // ---------- Lanzaglobos: dardo que ata un globo al enemigo ----------
  P.fireBalloon = function (origin, dir, def, owner = this.player) {
    const m = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color: '#7cff6b', roughness: 0.3 }));
    m.scale.setScalar(0.07);
    this.add(m);
    this.balloons.push({ m, pos: origin.clone(), dir: dir.clone(), d: 0, def, owner });
    this.sound.pop(0.4);
  };

  // ---------- Pistola de Escala: rojo encoge, verde agranda ----------
  P.scaleShot = function (origin, dir, muzzle, grow, def, owner = this.player) {
    const hit = castShot(this.world, this.foes(owner), origin, dir, def.range, owner);
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, def.range);
    this.bullet(muzzle, end, grow ? '#5cff7a' : '#ff4d6d', hit);
    this.sound.portal(grow, 0.8);
    if (hit?.target?.setSize) {
      hit.target.setSize(grow ? 2 : 0.5, def.duration);
      hit.target.takeDamage(0, hit.zone, owner, { source: grow ? 'escala_grande' : 'escala_pequena', push: dir, point: hit.point });
      this.pow(hit.point, 1.2, grow ? '#5cff7a' : '#ff4d6d');
    }
  };

  // ---------- Rayo Hielo: congela en pose ----------
  P.freezeShot = function (origin, dir, muzzle, def, owner = this.player) {
    const hit = castShot(this.world, this.foes(owner), origin, dir, def.range, owner);
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, def.range);
    this.sound.freeze();
    // Rayo de escarcha que se apaga en un instante, con cristalitos que se desprenden
    const V = this.vfx;
    const beam = V.beam({ color: '#7fd8ff', core: 1.8, flow: 18 });
    beam.set(muzzle, end, 0.35);
    V.animate(beam.group, 0.22, (k) => { beam.group.scale.x = beam.group.scale.y = 0.35 * (1 - k); beam.mat.uniforms.uTime.value = this.t; });
    const len = muzzle.distanceTo(end);
    for (let i = 0; i < len * 2; i++) {
      const p = muzzle.clone().lerp(end, Math.random());
      V.sparkle.emit({ pos: p, vel: new THREE.Vector3(rand(0.8), rand(0.8), rand(0.8)), life: 0.6, size: [0.18, 0], color: ['#ffffff', '#7fd8ff'], drag: 2, gravity: 2 });
    }
    // Impacto: vaho frío, cristales y destello
    V.flash(end, { size: 2, color: '#cfefff', life: 0.15 });
    V.burst(end, { count: 18, speed: 5, life: 0.6, size: [0.18, 0], color: ['#ffffff', '#8fdcff'], gravity: 6, kind: 'sparkle' });
    V.burst(end, { count: 10, speed: 1.5, life: 1.2, size: [0.6, 1.6], color: ['#e8f8ff', '#bfe6f5'], alpha: [0.45, 0], drag: 1.5, kind: 'smoke' });
    if (hit?.target) {
      hit.target.takeDamage(def.damage, hit.zone, owner, { source: 'rayo_hielo', push: dir, point: hit.point });
      hit.target.freeze?.(def.duration);
    }
  };

  // ---------- Bazuca de Bolos: la bola rueda y derriba enemigos como bolos ----------
  P.fireBowling = function (origin, dir, owner = this.player) {
    this.sound.rollBall();
    const g = makeBowlingBall();
    g.position.copy(origin);
    this.add(g);
    const flat = _v.copy(dir).setY(0).normalize();
    this.bowls.push({ g, pos: origin.clone(), vel: flat.clone().multiplyScalar(19).setY(Math.max(0, dir.y * 10)), t: 0, hit: new Set(), count: 0, owner });
    this.sound.boom();
    this.onShake?.(0.25);
  };

  // ---------- Mina Trampolín: quien la pisa sale disparado hacia arriba (tú también) ----------
  // from = la mano: sale medio lanzada en arco, girando, y se clava en point (como plantar un dispositivo)
  P.placeMine = function (point, owner = this.player, from = null) {
    const m = worldModel('mina_trampolin');
    m.position.copy(from ?? point);
    m.scale.setScalar(MINE_SCALE);
    this.add(m);
    const fly = from ? { from: from.clone(), t: 0, dur: 0.45 } : null;
    this.mines.push({ m, pos: point.clone(), t: 0, cool: fly ? 1 : 0.6, bounce: 0, owner, fly });
    const mine = this.mines.filter((x) => x.owner === owner);
    if (mine.length > 3) this.removeMine(mine[0]);
    this.sound.splat();
  };

  P.removeMine = function (mine) {
    this.remove(mine.m);
    this.mines.splice(this.mines.indexOf(mine), 1);
  };

  // ---------- Pato Kamikaze: persigue al enemigo más cercano y explota ("¡CUAC!") ----------
  P.spawnDuck = function (point, owner = this.player) {
    const ground = this.world.groundAt?.(point.x, point.z, point.y + 0.5) ?? point.y;
    const m = worldModel('pato_kamikaze');
    m.scale.setScalar(2);
    m.position.set(point.x, ground, point.z);
    this.add(m);
    this.ducks.push({ m, pos: m.position.clone(), t: 0, quack: 0.3, owner, yaw: 0 });
    const mine = this.ducks.filter((x) => x.owner === owner);
    if (mine.length > 3) this.explodeDuck(mine[0]);
  };

  P.explodeDuck = function (duck) {
    const i = this.ducks.indexOf(duck);
    if (i < 0) return;
    this.ducks.splice(i, 1);
    this.remove(duck.m);
    const at = duck.pos.clone().setY(duck.pos.y + 0.3);
    for (const m of FEATHERS) this.effects.burst(at, null, 10, m, 8);
    this.effects.burst(at, null, 14, this.effects.sparkMat, 9);
    this.pow(at, 2, '#ffd23c');
    this.sound.quack(1.3);
    this.sound.boom();
    this.onShake?.(0.6);
    const R = 5, dmg = 45;
    this.casings.blast(at, R * 1.4, 10); this.debris.blast(at, R * 1.4, 10);
    { const gy = this.world.groundAt?.(at.x, at.z, at.y + 0.5); if (gy !== undefined && at.y - gy < 1.5) this.scorch.crater(_a.set(at.x, gy, at.z), _b.set(0, 1, 0), 2.6); }
    this.debris.burst(at.clone().setY(at.y + 0.3), 12, 10);
    this.boomFlash(at, '#ffc060', 40, 0.4);
    // La explosión alcanza a todos, también a quien lo soltó
    for (const t of this.targets.filter((x) => x.alive)) {
      const c = t.center();
      _v.subVectors(c, at);
      const d = _v.length();
      if (d > R) continue;
      const f = 1 - d / R;
      _v.setY(0).normalize();
      t.takeDamage(Math.round(dmg * (0.4 + 0.6 * f)), 'body', duck.owner, { source: 'pato_kamikaze', push: _v, point: c, noLaunch: true });
      t.launch?.(_a.copy(_v).multiplyScalar(8 + 10 * f).setY(9 + 6 * f), { source: 'pato_kamikaze' });
    }
  };

  // ---------- Actualización de todo lo anterior ----------
  P.updateExtras = function (dt) {
    // Puñetazos del guante: sale y vuelve
    for (let i = this.punches.length - 1; i >= 0; i--) {
      const p = this.punches[i];
      const ldt = dt * this.slowAt(p.from); // dentro de una burbuja de tiempo va a cámara lenta
      p.t += ldt;
      const k = p.t < 0.08 ? p.t / 0.08 : Math.max(0, 1 - (p.t - 0.12) / 0.15);
      if (p.pending && p.t >= 0.08) {
        const { t, zone, point, dir, def, owner } = p.pending;
        p.pending = null;
        if (t.alive) {
          t.takeDamage(def.damage, zone, owner, { source: 'guante_muelle', push: dir, point, noLaunch: true });
          t.launch?.(_v.copy(dir).setY(0).normalize().multiplyScalar(14).setY(6), { source: 'guante_muelle' });
        }
        this.pow(point, 1, '#ff5a5a');
        this.sound.punch(1.2);
        this.onShake?.(0.2);
      }
      // La base del muelle va pegada al arma (aunque te muevas); la punta va por su camino
      const now = p.muzzleFn?.();
      const base = now?.pos ?? p.from, aim = now?.dir ?? p.dir;
      // A través de un portal: el puño va hasta el portal y sale por el otro (muelle en dos tramos)
      if (p.path) {
        const s0 = p.path[0], s1 = p.path[p.path.length - 1];
        const L1 = base.distanceTo(s0.to), L2 = s1.from.distanceTo(s1.to), along = k * (L1 + L2);
        let tipP;
        if (along <= L1) {
          tipP = _v.lerpVectors(base, s0.to, along / Math.max(L1, 1e-3));
          p.spring.geometry.dispose(); p.spring.geometry = springAlong(base, _b.lerpVectors(base, tipP, 0.5), tipP, Math.max(4, Math.round(along * 5)));
          p.spring2.visible = false;
        } else {
          tipP = _v.lerpVectors(s1.from, s1.to, (along - L1) / Math.max(L2, 1e-3));
          p.spring.geometry.dispose(); p.spring.geometry = springAlong(base, _b.lerpVectors(base, s0.to, 0.5), s0.to, Math.max(4, Math.round(L1 * 5)));
          p.spring2.visible = true;
          p.spring2.geometry.dispose(); p.spring2.geometry = springAlong(s1.from, _a.lerpVectors(s1.from, tipP, 0.5), tipP.clone(), Math.max(3, Math.round((along - L1) * 5)));
        }
        p.glove.position.copy(tipP);
        p.glove.lookAt(_a.copy(tipP).add(_b.subVectors(along <= L1 ? base : s1.from, tipP)));
        if (p.t > 0.3) { this.remove(p.glove); this.remove(p.spring); this.remove(p.spring2); p.spring.geometry.dispose(); p.spring2.geometry.dispose(); this.punches.splice(i, 1); }
        continue;
      }
      const goal = _v.lerpVectors(p.from, p.to, k);
      // La punta tiene inercia: sigue su camino con un poco de retraso (se nota en cámara lenta)
      p.tipVel.addScaledVector(_a.subVectors(goal, p.tip), 900 * ldt).multiplyScalar(Math.exp(-28 * ldt));
      p.tip.addScaledVector(p.tipVel, ldt);
      if (p.t < 0.02) p.tip.copy(goal);
      const tip = p.tip;
      p.glove.position.copy(tip);
      p.glove.lookAt(_a.copy(tip).add(_b.subVectors(p.from, p.to)));
      // Muelle curvo: sale del arma en la dirección a la que apuntas ahora y se dobla hasta el guante
      const L0 = base.distanceTo(tip);
      const ctrl = _b.copy(base).addScaledVector(aim, L0 * 0.5);
      p.spring.geometry.dispose();
      p.spring.geometry = springAlong(base, ctrl, tip, Math.max(6, Math.round(L0 * 5)));
      if (p.t > 0.3) { this.remove(p.glove); this.remove(p.spring); this.remove(p.spring2); p.spring.geometry.dispose(); this.punches.splice(i, 1); }
    }
    // Rayos láser (nuevos): se apagan al dejar de disparar
    for (const L of this.laserFxs.values()) {
      L.t -= dt;
      if (L.t <= 0) { L.haze.hide(); L.glow.hide(); L.core.hide(); }
    }
    this.scorch.update(dt);
    if (this.boomT > 0) { this.boomT -= dt; const k = Math.max(0, this.boomT / this.boomLife); this.boomLight.intensity = this.boomI * k * k; }
    else this.boomLight.intensity = 0;
    if (this.muzzleLightT > 0) { this.muzzleLightT -= dt; this.muzzleLight.intensity = Math.max(0, this.muzzleLightT / 0.06) * this.muzzleLightI; }
    else this.muzzleLight.intensity = 0;
    this.casings.update(dt);
    this.debris.update(dt);
    // Rayos láser: se apagan si se deja de disparar
    for (const beam of this.lasers.values()) {
      beam.t -= dt;
      if (beam.t <= 0) for (const s of beam.segs) s.core.visible = s.glow.visible = false;
    }
    // Rayos de gravedad: al dejar de disparar se apagan y sueltan lo que sostenían
    for (const g of this.gravs.values()) {
      g.t -= dt;
      if (g.t <= 0 && g.core.mesh.visible) { g.core.mesh.visible = g.glow.mesh.visible = g.haze.mesh.visible = false; g.target = null; }
    }
    // Dardos de globo
    for (let i = this.balloons.length - 1; i >= 0; i--) {
      const b = this.balloons[i];
      const step = 55 * dt;
      _pvel2.copy(b.dir).multiplyScalar(55);
      if (this.portalPass(b.pos, _pvel2, dt)) { b.dir.copy(_pvel2).normalize(); b.m.position.copy(b.pos); continue; }
      _ray.origin.copy(b.pos); _ray.direction.copy(b.dir);
      let best = null;
      for (const t of this.foes(b.owner)) {
        const hit = t.raycast(_ray, step);
        if (hit && (!best || hit.distance < best.d)) best = { t, d: hit.distance };
      }
      const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (best && (!wall || best.d < wall.distance)) {
        best.t.attachBalloon?.(b.def.duration);
        best.t.takeDamage(0, 'body', b.owner, { source: 'lanzaglobos', point: b.pos.clone() });
        this.sound.inflate();
        this.remove(b.m); this.balloons.splice(i, 1);
        continue;
      }
      if ((wall && wall.distance < step) || b.d > b.def.range) { this.pow(b.pos, 0.4, '#7cff6b'); this.remove(b.m); this.balloons.splice(i, 1); continue; }
      b.pos.addScaledVector(b.dir, step);
      b.d += step;
      b.m.position.copy(b.pos);
    }
    for (let i = this.flames.length - 1; i >= 0; i--) {
      const f = this.flames[i];
      f.life -= dt;
      const k = 1 - f.life / f.max;
      f.sp.position.y += f.vy * dt;
      f.sp.position.x += Math.sin(f.sway + k * 9) * dt * 0.6;
      f.sp.scale.set(f.size * 0.7 * (1 - k * 0.6), f.size * (1 - k * 0.3), 1);
      f.sp.material.opacity = Math.min(1, (1 - k) * 1.6);
      if (f.life <= 0) { this.remove(f.sp); this.flames.splice(i, 1); }
    }
    for (let i = this.mults.length - 1; i >= 0; i--) {
      const m = this.mults[i];
      m.life += dt;
      const k = m.life / m.max;
      // Entra de golpe (grande) y se queda temblando como una llama
      const pop = k < 0.12 ? 0.3 + (k / 0.12) * 1.1 : 1.4 - Math.min(0.4, (k - 0.12) * 1.5);
      const wob = 1 + Math.sin(m.life * 40) * 0.04;
      m.sp.scale.set(m.size * pop * wob * 1.6, m.size * pop * 1.0, 1);
      m.sp.position.y += dt * 0.9;
      m.sp.material.rotation = Math.sin(m.life * 9) * 0.08;
      m.sp.material.opacity = k > 0.75 ? (1 - k) / 0.25 : 1;
      if (Math.random() < 0.5) this.flame(_v.copy(m.sp.position).add(_a.set(rand(0.5 * m.size), -0.3 * m.size, rand(0.2))), m.color, 0.35 * m.size, 0.4);
      if (k >= 1) { this.remove(m.sp); m.sp.material.map.dispose(); this.mults.splice(i, 1); }
    }
    this.updateBowls(dt);
    this.updateMines(dt);
    this.updateDucks(dt);
  };

  P.updateBowls = function (dt) {
    for (let i = this.bowls.length - 1; i >= 0; i--) {
      const b = this.bowls[i];
      const ldt = dt * this.slowAt(b.pos); // dentro de una burbuja de tiempo va a cámara lenta
      b.t += ldt;
      const g = this.world.groundAt?.(b.pos.x, b.pos.z, b.pos.y) ?? 0;
      b.vel.y -= 22 * ldt;
      if (this.portalPass(b.pos, b.vel, ldt)) { b.g.position.copy(b.pos); continue; } // por el portal
      // Pared delante: rebota
      const h = Math.hypot(b.vel.x, b.vel.z);
      if (h > 0.1) {
        _ray.origin.copy(b.pos); _ray.direction.set(b.vel.x / h, 0, b.vel.z / h);
        const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
        // La pared detrás de la puerta de un portal no cuenta (la bola entra por él)
        if (wall && wall.distance < h * ldt + 0.25 && Math.abs(wall.face.normal.y) < 0.6 && !portalHoleAt(this.world.portalHoles ?? [], wall.point, 0.1)) {
          const n = wall.face.normal.clone().setY(0).normalize();
          const vn = b.vel.x * n.x + b.vel.z * n.z;
          if (vn < 0) { b.vel.x -= 2 * vn * n.x; b.vel.z -= 2 * vn * n.z; b.vel.multiplyScalar(0.85); this.sound.thunk(); }
        }
      }
      // Techo (túneles): si sube, rebota contra él en vez de atravesarlo
      if (b.vel.y > 0) {
        _ray.origin.copy(b.pos); _ray.direction.set(0, 1, 0);
        const roof = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
        if (roof && roof.distance < 0.24 + b.vel.y * ldt + 0.02) { b.vel.y = -b.vel.y * 0.3; this.sound.thunk(); }
      }
      b.pos.addScaledVector(b.vel, ldt);
      if (b.pos.y - 0.24 <= g) { b.pos.y = g + 0.24; b.vel.y = Math.max(0, -b.vel.y * 0.3); }
      b.g.position.copy(b.pos);
      if (b.pos.y - 0.24 <= g + 0.02 && h > 2) this.scorch.scuff(_a.set(b.pos.x, g, b.pos.z), _b.set(0, 1, 0), 0.3, 'bowlTrack');
      if (b.count >= this.strikeCount && Math.random() < 0.8) {
        const cols = strikeColor(b.count);
        this.flame(_a.copy(b.pos).add(_b.set(rand(0.15), 0.1, rand(0.15))), cols[Math.floor(Math.random() * 3)], 0.5 + b.count * 0.08, 0.45);
      }
      // Rueda de verdad
      b.g.rotation.x -= (h * ldt) / 0.24;
      b.g.rotation.y = Math.atan2(b.vel.x, b.vel.z);
      // Bolos: los derriba a todos los que toca (también a ti si te vuelve, pasado un momento)
      for (const t of this.targets) {
        if (!t.alive || b.hit.has(t) || (t === b.owner && b.t < 0.15)) continue;
        const c = t.center();
        if (Math.hypot(c.x - b.pos.x, c.z - b.pos.z) > 0.9 * SIZE * (t.sizeMult ?? 1) || Math.abs(c.y - b.pos.y) > 1.6) continue;
        b.hit.add(t);
        const self = t === b.owner; // te arrolla tu propia bola: te tira, pero no cuenta para el STRIKE
        if (!self) b.count++;
        _v.set(b.vel.x, 0, b.vel.z).normalize();
        _a.set(-_v.z, 0, _v.x).multiplyScalar(Math.random() < 0.5 ? -1 : 1);
        t.takeDamage(20, 'legs', b.owner, { source: 'bazuca_bolos', push: _v, point: c, noLaunch: true });
        t.launch?.(_v.multiplyScalar(6).addScaledVector(_a, 6).setY(7), { source: 'bazuca_bolos', spin: 14 });
        this.pow(c, 0.8, '#ffffff');
        this.sound.punch(0.9);
        // STRIKE desde el 2.º derribado, y cada uno más sube el multiplicador (×2, ×3, ×4...)
        if (!self && b.count >= this.strikeCount) {
          this.strikeFx(c, b.count);
          this.onStrike?.(t, b.count, b.owner);
        }
      }
      if (b.t > 5) { this.remove(b.g); this.bowls.splice(i, 1); }
    }
  };

  P.updateMines = function (dt) {
    const everyone = this.targets.filter((t) => t.alive);
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.fly) {
        // En el aire: parábola corta con vueltas; al tocar el suelo rebota un poco y se activa
        const f = m.fly;
        f.t += dt;
        const k = Math.min(1, f.t / f.dur);
        m.m.position.lerpVectors(f.from, m.pos, k).setY(THREE.MathUtils.lerp(f.from.y, m.pos.y, k) + Math.sin(k * Math.PI) * 0.9);
        m.m.rotation.set((1 - k) * 7, (1 - k) * 4, 0);
        if (k >= 1) {
          m.fly = null;
          m.m.position.copy(m.pos);
          m.m.rotation.set(0, Math.random() * Math.PI * 2, 0);
          m.bounce = 1;
          m.cool = 0.5;
          this.sound.splat();
          this.pow(m.pos.clone().setY(m.pos.y + 0.2), 0.6, '#ffd23c');
        }
        continue;
      }
      m.t += dt;
      m.cool -= dt;
      m.bounce = Math.max(0, m.bounce - dt * 3);
      m.m.scale.set(MINE_SCALE * (1 + m.bounce * 0.3), MINE_SCALE * (1 + Math.sin(m.bounce * 12) * m.bounce * 0.8), MINE_SCALE * (1 + m.bounce * 0.3));
      if (m.t > 25) { this.removeMine(m); continue; }
      if (m.cool > 0) continue;
      for (const t of everyone) {
        const p = t.isPlayer ? t.position : t.center();
        const feetY = t.isPlayer ? t.position.y : p.y - SIZE;
        if (Math.hypot(p.x - m.pos.x, p.z - m.pos.z) > 0.75 * MINE_SCALE || Math.abs(feetY - m.pos.y) > 0.9 + 0.5 * MINE_SCALE) continue;
        // ¡Boing!
        t.launch?.(_v.set(rand(2), 22, rand(2)), { source: 'mina_trampolin', spin: 6 });
        if (t.isPlayer) t.velocity.y = Math.max(t.velocity.y, 20);
        m.bounce = 1;
        m.cool = 0.6;
        this.sound.boing();
        this.pow(m.pos.clone().setY(m.pos.y + 0.5), 0.8, '#ff6b6b');
        if (!t.isPlayer) t.takeDamage(0, 'legs', m.owner, { source: 'mina_trampolin', point: p });
      }
    }
  };

  P.updateDucks = function (dt) {
    for (let i = this.ducks.length - 1; i >= 0; i--) {
      const d = this.ducks[i];
      const ldt = dt * this.slowAt(d.pos); // dentro de una burbuja de tiempo va a cámara lenta
      d.t += ldt;
      // Persigue al enemigo vivo más cercano
      let best = null, bd = Infinity;
      for (const t of this.foes(d.owner)) {
        const dist = t.center().distanceTo(d.pos);
        if (dist < bd) { bd = dist; best = t; }
      }
      if (best) {
        const c = best.center();
        _v.set(c.x - d.pos.x, 0, c.z - d.pos.z);
        const len = _v.length();
        if (len > 0.01) {
          _v.divideScalar(len);
          d.yaw += Math.atan2(Math.sin(Math.atan2(-_v.x, -_v.z) - d.yaw), Math.cos(Math.atan2(-_v.x, -_v.z) - d.yaw)) * Math.min(1, ldt * 8);
        }
        const step = 6.5 * ldt;
        const nx = d.pos.x - Math.sin(d.yaw) * step, nz = d.pos.z - Math.cos(d.yaw) * step;
        const g = this.world.groundAt?.(nx, nz, d.pos.y + 0.5) ?? d.pos.y;
        if (g - d.pos.y < 0.6) { d.pos.x = nx; d.pos.z = nz; d.pos.y = g; }
      }
      // Andares de pato
      d.m.position.copy(d.pos).setY(d.pos.y + Math.abs(Math.sin(d.t * 14)) * 0.06);
      d.m.rotation.set(0, d.yaw, Math.sin(d.t * 14) * 0.18);
      d.quack -= ldt;
      if (d.quack <= 0) { d.quack = 0.9 + Math.random() * 0.6; this.sound.quack(0.6); }
      if ((best && bd < 1.3) || d.t > 9) this.explodeDuck(d);
    }
  };
}
