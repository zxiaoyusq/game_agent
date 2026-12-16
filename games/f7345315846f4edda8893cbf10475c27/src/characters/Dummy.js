import { t } from '../system/i18n/index.js';
import * as THREE from 'three';
import { Character } from './Character.js';
import { SIZE } from '../core/config.js';
import { makeIceCrystal, growIceCrystal, shatterIce } from '../weapons/WeaponFx.js';

const MAX_HEALTH = 100;
const RESPAWN_TIME = 3;
const GRAVITY = 22;
const COM_H = 1.0 * SIZE; // altura del centro de masas sobre los pies
const STATUS_SOURCES = new Set(['pistola_cabezona', 'pistola_botas_hielo', 'pistola_gravedad', 'granada_tiempo', 'granada_pegamento', 'rayo_hielo', 'pistola_escala']);
const RADIUS = 0.4 * SIZE; // "radio" del cuerpo para chocar con suelo y paredes volando

const barGeo = new THREE.PlaneGeometry(0.8, 0.08);
const fillGeo = new THREE.PlaneGeometry(0.8, 0.08).translate(0.4, 0, 0.001);
// Bloque de hielo de las Botas de Hielo: cubo translúcido con núcleo más blanco y aristas brillantes
const iceOuter = new THREE.MeshStandardMaterial({ color: '#a9e8ff', transparent: true, opacity: 0.72, roughness: 0.05, emissive: '#2a8fd6', emissiveIntensity: 0.35, depthWrite: false });
const iceCore = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false });
const iceEdge = new THREE.LineBasicMaterial({ color: '#e9fbff', transparent: true, opacity: 0.85 });
const iceBox = new THREE.BoxGeometry(0.17, 0.13, 0.26);
const iceEdges = new THREE.EdgesGeometry(iceBox);
const iceShard = new THREE.ConeGeometry(0.035, 0.1, 4);
function makeIceBoot() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(iceBox, iceOuter);
  box.position.y = 0.04;
  const core = new THREE.Mesh(iceBox, iceCore);
  core.scale.setScalar(0.6); core.position.y = 0.04;
  const edges = new THREE.LineSegments(iceEdges, iceEdge);
  edges.position.y = 0.04;
  g.add(box, core, edges);
  // Picos de hielo saliendo por arriba y los lados
  for (const [x, y, z, rx, rz] of [[0.06, 0.13, 0.08, 0.3, -0.4], [-0.07, 0.12, -0.05, -0.2, 0.5], [0.08, 0.06, -0.1, 0, -1.2], [-0.08, 0.07, 0.1, 0, 1.1]]) {
    const sh = new THREE.Mesh(iceShard, iceOuter);
    sh.position.set(x, y, z); sh.rotation.set(rx, 0, rz);
    g.add(sh);
  }
  return g;
}

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _push = new THREE.Vector3();
const _oc = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _ray = new THREE.Ray();
const UP = new THREE.Vector3(0, 1, 0);
const balloonGeo = new THREE.SphereGeometry(0.32, 16, 12).scale(1, 1.2, 1);
const BALLOON_COLORS = ['#ff4d6d', '#4dabff', '#ffd23c', '#7cff6b', '#c56bff'];
const X_AXIS = new THREE.Vector3(1, 0, 0);

// Ray contra esfera: distancia o -1
function raySphere(ray, c, r) {
  _oc.subVectors(ray.origin, c);
  const b = _oc.dot(ray.direction);
  const cc = _oc.lengthSq() - r * r;
  const h = b * b - cc;
  if (h < 0) return -1;
  const d = -b - Math.sqrt(h);
  return d >= 0 ? d : (cc < 0 ? 0 : -1);
}

// Muñeco de pruebas con física cartoon. Estados:
//   stand  · de pie (anima, gira hacia el jugador, vuelve corriendo a su sitio)
//   air    · volando: parábola, volteretas, rebotes contra suelo y paredes (daño por golpe)
//   down   · tirado en estrella, mareado · getup · se levanta de un salto
//   pinFly / pinned · sale disparado hasta la pared y se queda clavado (Francotirador Chincheta)
//   held   · atrapado por un agujero negro (lo mueve quien lo atrapa)
// Eventos (onEvent): 'damage' { amount, zone, source, point, killed } · 'land' { tag, distance } · 'impact' { speed, point }
export class Dummy {
  static damageOn = true;
  heal() { if (this.alive) this.health = MAX_HEALTH; }

  constructor(scene, world, { position, yaw = 0, color, weaponId = 'rifle', move = null, name = t('dummy.name'), torso = 1 }) {
    this.name = name;
    this.scene = scene;
    this.world = world;
    this.home = position.clone();
    this.position = position.clone(); // pies
    this.yaw = yaw;
    this.baseYaw = yaw;
    this.move = move; // null (quieto) o { radius, speed } (corre en círculos)
    this.moveT = Math.random() * Math.PI * 2;
    this.velocity = new THREE.Vector3(); // de pie: velocidad al correr
    this.knock = new THREE.Vector3(); // de pie: desplazamiento por empujones (vuelve solo)
    this.knockVel = new THREE.Vector3();
    this.force = new THREE.Vector3(); // fuerzas externas de este frame (chicle, agujero negro)

    // Física en el aire (centro de masas)
    this.com = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.gravityScale = 1;
    this.tag = null; // quién lo lanzó y cómo (home run, viento...), para combos y récords
    this.groundY = position.y;

    this.char = new Character({ color, weaponId, torso });
    scene.add(this.char.root);

    // Barra de vida flotante (como en Rivals)
    this.bar = new THREE.Group();
    this.bar.add(new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: '#1b2233', transparent: true, opacity: 0.6 })));
    this.fillMat = new THREE.MeshBasicMaterial({ color: '#4fcf86' });
    this.fill = new THREE.Mesh(fillGeo, this.fillMat);
    this.fill.position.x = -0.4;
    this.bar.add(this.fill);
    scene.add(this.bar);

    this.onEvent = null;
    this.reset();
    // Colocado ya desde el principio (si no, hasta su primer update el cuerpo y su hitbox están en el origen)
    this.char.root.position.copy(this.position);
    this.char.root.updateMatrixWorld(true);
  }

  reset() {
    this.health = MAX_HEALTH;
    this.slide = null;
    this.alive = true;
    this.state = 'stand';
    this.stateT = 0;
    this.respawnTimer = 0;
    this.knock.set(0, 0, 0);
    this.knockVel.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.gravityScale = 1;
    this.tag = null;
    this.yaw = this.baseYaw;
    this.char.root.quaternion.setFromAxisAngle(UP, this.yaw);
    this.char.root.visible = true;
    this.bar.visible = true;
    this.popIn = 0; // aparece con un "pop" elástico
    this.dying = null;
    this.setSize?.(1, 0);
    this.unfreeze?.(true);
    this.popBalloon?.(true);
    this.stunT = 0;
  }

  get airborne() { return this.state === 'air' || this.state === 'pinFly' || this.state === 'held'; }

  // Centro del cuerpo en el mundo
  center(out = new THREE.Vector3()) {
    if (this.state === 'stand') return out.copy(this.char.root.position).addScaledVector(UP, COM_H * (this.sizeMult ?? 1));
    return out.copy(this.com);
  }

  // ---------- Impactos ----------
  // Zonas que siguen a la animación: cabeza, cuerpo, cada brazo y cada pierna
  raycast(ray, maxDist) {
    if (!this.alive) return null;
    const B = this.char.bones;
    let best = null;
    const sm = this.sizeMult ?? 1;
    // Descarte rápido: si el rayo ni roza una esfera que envuelve todo el muñeco, no se miran los ~40 huesos
    // (cada getWorldPosition recalcula la cadena de huesos: con 25 bots disparando eran picos de 4 ms)
    {
      // centro en la cadera real (vale de pie, en el aire y tirado); el radio llega a la cabeza (cabezón incluido) y los pies
      const R = (1.4 + 0.7 * Math.max(1, B.head.scale.x)) * SIZE * sm;
      _oc.subVectors(ray.origin, B.hips.getWorldPosition(_c));
      const b = _oc.dot(ray.direction), h = b * b - (_oc.lengthSq() - R * R);
      if (h < 0) return null;
      const sq = Math.sqrt(h);
      if (-b + sq < 0 || -b - sq > maxDist) return null;
    }
    const test = (center, r, zone) => {
      r *= sm;
      const d = raySphere(ray, center, r);
      if (d >= 0 && d <= maxDist && (!best || d < best.distance)) best = { distance: d, zone };
    };
    const mid = (a, b, t) => _v.lerpVectors(B[a].getWorldPosition(_a), B[b].getWorldPosition(_b), t);
    const hk = B.head.scale.x; // cabezón
    B.head.getWorldPosition(_v).addScaledVector(_c.copy(UP).applyQuaternion(this.char.root.quaternion), 0.11 * SIZE * sm * hk);
    test(_v, 0.16 * SIZE * hk, 'head');
    for (let i = 0; i <= 3; i++) test(mid('hips', 'neck', (i / 3) * 0.78), 0.19 * SIZE, 'body'); // la de arriba no tapa la cabeza
    for (const s of ['L', 'R']) {
      test(mid(`upperarm_${s}`, `forearm_${s}`, 0.5), 0.085 * SIZE, `arm${s}`);
      test(mid(`forearm_${s}`, `hand_${s}`, 0), 0.08 * SIZE, `arm${s}`);
      test(mid(`forearm_${s}`, `hand_${s}`, 0.5), 0.075 * SIZE, `arm${s}`);
      test(mid(`hand_${s}`, `hand_${s}`, 0), 0.08 * SIZE, `arm${s}`);
      test(mid(`thigh_${s}`, `shin_${s}`, 0.5), 0.11 * SIZE, `leg${s}`);
      test(mid(`shin_${s}`, `foot_${s}`, 0), 0.09 * SIZE, `leg${s}`);
      test(mid(`shin_${s}`, `foot_${s}`, 0.5), 0.085 * SIZE, `leg${s}`);
      test(mid(`foot_${s}`, `foot_${s}`, 0), 0.08 * SIZE, `leg${s}`);
    }
    return best;
  }

  // Daño. opts: { source (id del arma o 'impact'), push (dirección del empujón), point }
  // Devuelve true si lo elimina.
  takeDamage(amount, zone = 'body', attacker = null, opts = {}) {
    if (!this.alive) return false;
    // Quien te lanza contra una pared se lleva la baja si mueres del golpe
    if (attacker && attacker !== this) { this.lastAttacker = attacker; this.lastAttackerT = performance.now(); }
    else if (opts.source === 'impact' && this.lastAttacker && performance.now() - this.lastAttackerT < 5000) attacker = this.lastAttacker;
    // Interruptor del Laboratorio: sin daño siguen reaccionando a todo, pero no pierden vida
    if (!Dummy.damageOn) amount = 0;
    this.health = Math.max(0, this.health - amount);
    // Dirección del empujón: la que digan, o desde quien dispara hacia el muñeco
    if (opts.push) _push.copy(opts.push).setY(0);
    else if (attacker?.position) _push.subVectors(this.position, attacker.position).setY(0);
    else _push.set(0, 0, 0);
    if (_push.lengthSq() < 1e-6) _push.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    _push.normalize();
    const strength = Math.min(2.2, 0.6 + amount / 35);
    // El globo revienta con golpes de verdad; los disparos de estado (cabezón, botas, hielo, gravedad, tiempo...)
    // se suman a lo que ya tenga: puede ir cabezón, con globo y patinando a la vez
    if (this.balloon && opts.source && amount > 0 && !STATUS_SOURCES.has(opts.source)) this.popBalloon();
    if (!(this.frozenT > 0)) this.react(_push, zone, strength);
    if (this.state === 'stand') this.knockVel.addScaledVector(_push, 1.6 * strength);
    const killed = this.health <= 0;
    this.onEvent?.('damage', { dummy: this, amount, zone, source: opts.source ?? null, point: opts.point ?? this.center(), killed, attacker });
    if (!killed) return false;

    this.alive = false;
    this.respawnTimer = RESPAWN_TIME;
    this.bar.visible = false;
    // Muerte: bombea, implota y salpica pintura de su color (si lo han lanzado, en pleno vuelo)
    this.dying = { t: 0, popped: false };
    return true;
  }

  // Reacción visual (empujón en ejes del modelo)
  react(pushWorld, zone, strength) {
    const y = this.yaw;
    _c.set(pushWorld.x * Math.cos(y) - pushWorld.z * Math.sin(y), 0, pushWorld.x * Math.sin(y) + pushWorld.z * Math.cos(y));
    this.char.hit(_c, zone, strength);
  }

  // Lo lanza por los aires con volteretas. vel en m/s (mundo).
  // opts: { spin (rad/s; por defecto según la velocidad), tag, gravityScale, source }
  launch(vel, opts = {}) {
    this.slide = null;
    if (this.state === 'pinned' || this.state === 'pinFly' || this.state === 'held') return;
    if (this.state !== 'air') {
      this.center(this.com);
      this.q.copy(this.char.root.quaternion);
      this.vel.set(0, 0, 0);
      this.com.y += 0.05;
    }
    this.vel.addScaledVector(vel, (this.sizeMult ?? 1) < 1 ? 3 : (this.sizeMult ?? 1) > 1 ? 0.5 : 1);
    // Volteretas: giro sobre el eje perpendicular al vuelo, más un poco de tirabuzón
    const h = Math.hypot(this.vel.x, this.vel.z);
    _a.set(this.vel.z, 0, -this.vel.x);
    if (h < 0.5) _a.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    _a.normalize();
    _b.set(this.vel.x, 0, this.vel.z);
    if (_b.lengthSq() < 1e-4) _b.set(1, 0, 0);
    _b.normalize();
    const spin = opts.spin ?? (5 + Math.min(this.vel.length(), 25) * 0.45);
    this.angVel.copy(_a).multiplyScalar(spin * (Math.random() < 0.15 ? -1 : 1))
      .addScaledVector(UP, (Math.random() - 0.5) * spin * 0.8)
      .addScaledVector(_b, (Math.random() - 0.5) * spin * 0.5);
    if (opts.tag) this.tag = { ...opts.tag, start: this.com.clone() };
    else if (!this.tag || this.tag.landed) this.tag = { source: opts.source ?? null, start: this.com.clone() };
    this.gravityScale = opts.gravityScale ?? 1;
    this.state = 'air';
    this.stateT = 0;
    this.bar.visible = false;
    this.char.hit(_c.set(0, 0, -1), 'body', 1);
  }

  // Pistola de Gravedad: mientras el rayo lo sostiene, flota hacia point sin gravedad y con contorno azul
  gravHold(point) {
    if (!this.alive || this.state === 'pinned' || this.state === 'pinFly' || this.state === 'held' || this.state === 'gone') return;
    if (this.frozenT > 0) this.unfreeze(true);
    if (this.state !== 'air') this.launch(_v.set(0, 2, 0), { spin: 1, source: 'pistola_gravedad' });
    this.gravPoint = (this.gravPoint ?? new THREE.Vector3()).copy(point);
    this.gravAt = performance.now(); // para saber si lo tiraste al vacío con la gravitatoria
    this.gravT = 0.15;
    if (!this.gravOn) { this.gravOn = true; this.char.setOutline('#38b6ff'); }
  }

  // Pistola Cabezona: la cabeza crece (y su zona de impacto con ella) durante duration
  setBigHead(k, duration) {
    this.headK = k;
    this.bigHeadT = duration;
  }

  // Botas de hielo: casi sin rozamiento; pegamento: clavado al suelo; tiempo: todo más lento
  // push: empujón inicial para que empiece a patinar (el cuerpo de un bot, o el muñeco)
  setIce(duration, push = null) {
    this.iceT = Math.max(this.iceT ?? 0, duration);
    if (push) (this.body ? this.body.velocity : this.knockVel).add(push);
  }
  glueFor(t) { this.glueT = Math.max(this.glueT ?? 0, t); }
  slowFor(k, t) { this.slowK = k; this.slowT = Math.max(this.slowT ?? 0, t); }

  // Bloques de hielo en los pies mientras dura el efecto: aparecen con un rebote y se deshacen al final
  updateIceBoots(dt) {
    const on = this.iceT > 0 && this.alive && this.state !== 'gone';
    if (!on && !this.iceBoots) return;
    if (!this.iceBoots) {
      this.iceBoots = [makeIceBoot(), makeIceBoot()];
      for (const b of this.iceBoots) this.scene.add(b);
      this.iceK = 0;
    }
    this.iceK = on ? Math.min(1, this.iceK + dt * 4) : this.iceK - dt * 3;
    if (this.iceK <= 0) { for (const b of this.iceBoots) this.scene.remove(b); this.iceBoots = null; return; }
    const k = this.iceK, pop = on ? 1 + Math.sin(Math.min(1, k) * Math.PI) * 0.25 : k;
    const sz = SIZE * (this.sizeMult ?? 1);
    ['foot_L', 'foot_R'].forEach((name, i) => {
      const b = this.iceBoots[i];
      this.char.bones[name].getWorldPosition(b.position);
      b.position.y -= 0.03 * sz;
      b.quaternion.copy(this.char.root.quaternion);
      b.scale.setScalar(sz * pop * Math.max(0.01, k));
    });
  }

  // Fuerza externa este frame (aceleración en m/s²): chicle, agujero negro...
  addForce(acc) {
    this.force.add(acc);
  }

  // Clavado en la pared: sale disparado hasta point (normal = la de la pared) y se queda ahí
  pin(point, normal) {
    this.center(this.com);
    if (this.state === 'stand') this.q.copy(this.char.root.quaternion);
    this.pinTarget = point.clone().addScaledVector(normal, 0.28 * SIZE);
    this.pinNormal = normal.clone();
    this.state = 'pinFly';
    this.stateT = 0;
    // Vivo: se queda clavado un rato pataleando y luego se suelta; muerto: hasta reaparecer
    if (this.alive) this.pinLeft = 2.6;
    else { this.respawnTimer = RESPAWN_TIME + 1; this.bar.visible = false; }
  }

  // ---------- Muerte: bombeo, implosión y pintura ----------
  // De pie estalla enseguida; volando o clavado en la pared, un momento después (para ver el vuelo)
  updateDying(dt) {
    const d = this.dying;
    if (!d || d.popped || this.state === 'gone') return;
    d.t += dt;
    const delay = this.state === 'pinFly' || this.state === 'pinned' ? 1.1 : this.state === 'air' || this.state === 'held' ? 0.75 : 0.05;
    const PUMP = 0.42, IMPLODE = 0.13;
    const t = d.t - delay;
    if (t < 0) return;
    const base = SIZE * (this.sizeMult ?? 1);
    const root = this.char.root;
    if (t < PUMP) {
      // Bombea: se hincha a golpes, cada vez más
      const k = t / PUMP;
      if (!d.pumped) { d.pumped = true; this.onEvent?.('pump', { dummy: this, point: this.center() }); }
      root.scale.setScalar(base * (1 + 0.28 * k + Math.max(0, Math.sin(t * 34)) * 0.22 * (0.4 + k)));
      this.char.sp.eyePop.kick(dt * 120);
    } else if (t < PUMP + IMPLODE) {
      // Implosión: se encoge de golpe hasta desaparecer
      const k = (t - PUMP) / IMPLODE;
      root.scale.setScalar(base * 1.5 * (1 - k * k) + 0.001);
    } else {
      d.popped = true;
      root.visible = false;
      this.bar.visible = false;
      this.popBalloon(true);
      this.unfreeze(true);
      this.onEvent?.('splat', { dummy: this, point: this.center(), color: '#' + this.char.material.color.getHexString() });
    }
  }

  // ---------- Efectos de las armas de control ----------
  // Pistola de Escala: 0,5 = encogido (sale volando el triple) · 2 = gigante (lento y fácil de acertar)
  setSize(mult, duration) {
    this.sizeMult = mult;
    this.sizeT = duration;
    this.char.root.scale.setScalar(SIZE * mult);
    this.pulgaDone = false;
  }

  // Rayo Hielo: congelado en su pose dentro de un bloque de hielo (se puede empujar y golpear)
  freeze(duration) {
    if (!this.alive) return;
    const fresh = !(this.frozenT > 0);
    this.frozenT = Math.max(this.frozenT ?? 0, duration);
    // Cristal de hielo que crece envolviéndolo (con un rebote) en vez de un cubo que aparece de golpe
    if (!this.ice) {
      this.ice = makeIceCrystal();
      this.char.root.add(this.ice);
    }
    this.ice.visible = true;
    if (fresh) { this.iceT0 = 0; growIceCrystal(this.ice, 0); }
  }

  unfreeze(silent = false) {
    this.frozenT = 0;
    if (this.ice?.visible) {
      this.ice.visible = false;
      // Se rompe: trozos de hielo que saltan, rebotan y se desvanecen
      if (!silent) this.iceShards = (this.iceShards ?? []).concat(shatterIce(this.ice, this.scene).map((p) => ({ ...p, t: 0 })));
    }
    if (!silent) this.onEvent?.('thaw', { dummy: this, point: this.center() });
  }

  // Lanzaglobos: un globo atado que lo eleva poco a poco; si se pincha (o se acaba), cae
  attachBalloon(duration) {
    if (!this.alive || this.state === 'pinned' || this.state === 'pinFly' || this.state === 'held') return;
    this.popBalloon(true);
    const g = new THREE.Group();
    const color = BALLOON_COLORS[Math.floor(Math.random() * BALLOON_COLORS.length)];
    const ball = new THREE.Mesh(balloonGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.25 }));
    const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    g.add(ball, str);
    this.scene.add(g);
    this.balloon = { g, ball, str, t: duration };
    if (this.state !== 'air') this.launch(_v.set(0, 3, 0), { spin: 1.5 });
    this.vel.y = Math.max(this.vel.y, 2);
  }

  popBalloon(silent = false) {
    if (!this.balloon) return;
    this.scene.remove(this.balloon.g);
    const at = this.balloon.ball.getWorldPosition(new THREE.Vector3());
    this.balloon = null;
    if (!silent) this.onEvent?.('balloonPop', { dummy: this, point: at });
  }

  stun(duration) {
    this.stunT = Math.max(this.stunT ?? 0, duration);
    this.char.fx.dizzy = Math.max(this.char.fx.dizzy, duration + 0.5);
  }

  // Escopeta Confeti: al morir explota en confeti y desaparece hasta reaparecer
  vanish() {
    this.state = 'gone';
    this.char.root.visible = false;
    this.bar.visible = false;
    this.popBalloon(true);
    this.unfreeze(true);
  }

  updateEffects(dt) {
    if (this.frozenT > 0 && this.ice?.visible) { this.iceT0 = (this.iceT0 ?? 0) + dt; growIceCrystal(this.ice, this.iceT0); }
    if (this.iceShards?.length) {
      for (const p of this.iceShards) {
        p.t += dt;
        p.vel.y -= 18 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const g = this.world.groundAt?.(p.mesh.position.x, p.mesh.position.z, p.mesh.position.y) ?? 0;
        if (p.mesh.position.y < g) { p.mesh.position.y = g; p.vel.y *= -0.3; p.vel.x *= 0.6; p.vel.z *= 0.6; }
        p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt;
        if (p.t > 1.1) p.mesh.scale.multiplyScalar(0.88);
        if (p.t > 1.6) this.scene.remove(p.mesh);
      }
      this.iceShards = this.iceShards.filter((p) => p.t <= 1.6);
    }
    if (this.iceT > 0) this.iceT -= dt;
    this.updateIceBoots(dt);
    if (this.glueT > 0) this.glueT -= dt;
    if (this.bigHeadT > 0) { this.bigHeadT -= dt; if (this.bigHeadT <= 0) this.headK = 1; }
    // La cabeza va creciendo / encogiendo poco a poco
    const hk = this.headK ?? 1, head = this.char.bones.head;
    if (Math.abs(head.scale.x - hk) > 1e-3) head.scale.setScalar(head.scale.x + (hk - head.scale.x) * Math.min(1, 8 * dt));
    if (this.gravT > 0) this.gravT -= dt;
    if (this.gravOn && !(this.gravT > 0)) { this.gravOn = false; this.char.setOutline(null); }
    if (this.sizeT > 0) { this.sizeT -= dt; if (this.sizeT <= 0) this.setSize(1, 0); }
    if (this.frozenT > 0) { this.frozenT -= dt; if (this.frozenT <= 0) this.unfreeze(); }
    if (this.stunT > 0) this.stunT -= dt;
    const b = this.balloon;
    if (b) {
      b.t -= dt;
      const head = this.char.bones.head.getWorldPosition(_a);
      b.g.position.set(head.x, head.y + 1.3 + Math.sin(this.stateT * 2) * 0.05, head.z);
      // La cuerda va del globo a la cabeza
      const pos = b.str.geometry.attributes.position;
      pos.setXYZ(1, head.x - b.g.position.x, head.y - b.g.position.y, head.z - b.g.position.z);
      pos.needsUpdate = true;
      if (b.t <= 0 || !this.alive || this.state !== 'air') this.popBalloon();
    }
  }

  // ---------- Actualización ----------
  update(dt, { camera, lookAt } = {}) {
    // Dentro de una nube de tiempo, todo lo suyo va lentísimo
    if (this.slowT > 0) { this.slowT -= dt; dt *= this.slowK; }
    this.stateT += dt;
    switch (this.state) {
      case 'stand': this.updateStand(dt, lookAt); break;
      case 'air': this.updateAir(dt); break;
      case 'down': this.updateDown(dt); break;
      case 'getup': this.updateGetup(dt); break;
      case 'pinFly': this.updatePinFly(dt); break;
      case 'gone': break;
      default: this.placeFromCom(); // pinned / held
    }
    // Clavado vivo: pasado un rato se desclava y cae
    if (this.state === 'pinned' && this.alive && this.pinLeft !== undefined) {
      this.pinLeft -= dt;
      if (this.pinLeft <= 0) {
        this.pinLeft = undefined;
        this.state = 'air';
        this.vel.copy(this.pinNormal ?? UP).multiplyScalar(2).setY(1);
        this.angVel.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(4);
        this.onEvent?.('unpin', { dummy: this });
      }
    }
    this.force.set(0, 0, 0);

    this.updateEffects(dt);
    let pose = this.airborne ? 'air' : this.state === 'down' ? 'down' : this.state === 'pinned' ? 'pinned' : null;
    // Agarrado por la Pistola de Gravedad: aceleración en ejes del muñeco, para que los brazos se queden atrás
    let accel = null;
    if (this.gravOn && this.state === 'air') {
      pose = 'grav';
      this.prevVel ??= this.vel.clone();
      accel = _c.subVectors(this.vel, this.prevVel).divideScalar(Math.max(dt, 1e-3)).applyQuaternion(_q2.copy(this.q).invert());
    }
    (this.prevVel ??= new THREE.Vector3()).copy(this.vel);
    if (!(this.frozenT > 0)) this.char.update(dt, { velocity: this.velocity.clone().add(this.knockVel), lookAt, pose, gAccel: accel });

    if (!this.alive) {
      this.respawnTimer -= dt;
      this.updateDying(dt);
      if (this.respawnTimer <= 0) {
        // Reaparece de pie SOBRE el suelo de su sitio (antes podía quedar metido debajo)
        this.position.copy(this.home);
        const g = this.world.groundAt?.(this.home.x, this.home.z, this.home.y + 1.5);
        if (Number.isFinite(g) && g > this.home.y - 3) this.position.y = g;
        this.reset();
        this.com.copy(this.position).addScaledVector(UP, COM_H);
        this.q.setFromAxisAngle(UP, this.yaw);
        this.char.root.position.copy(this.position);
      }
    }

    // Barra de vida
    if (this.bar.visible && camera) {
      const frac = this.health / MAX_HEALTH;
      this.fill.scale.x = Math.max(frac, 0.0001);
      this.fillMat.color.set(frac > 0.5 ? '#4fcf86' : frac > 0.25 ? '#ffc93c' : '#ff5a4f');
      const r = this.char.root.position;
      this.bar.position.set(r.x, r.y + 2.15 * SIZE, r.z);
      this.bar.quaternion.copy(camera.quaternion);
    }
  }

  // De pie: corre en círculos, o vuelve corriendo a su sitio, o se queda mirando al jugador
  updateStand(dt, lookAt) {
    const ch = this.char;
    // Fuerzas fuertes lo levantan del suelo; las flojas lo arrastran dando traspiés
    const f = this.force.length();
    if (f > 16) { this.launch(_v.copy(this.force).multiplyScalar(0.12).setY(3.5)); return; }
    if (f > 0) this.knockVel.addScaledVector(this.force, dt);
    if (this.frozenT > 0 || this.stunT > 0 || this.glueT > 0) {
      this.velocity.set(0, 0, 0);
      ch.root.position.copy(this.position).add(this.knock);
      this.knockVel.addScaledVector(this.knock, -60 * dt).multiplyScalar(Math.exp(-7 * dt));
      this.knock.addScaledVector(this.knockVel, dt);
      return;
    }

    const target = this.move
      ? _a.set(this.home.x + Math.sin(this.moveT) * this.move.radius, this.home.y, this.home.z + Math.cos(this.moveT) * this.move.radius)
      : _a.copy(this.home);
    const toX = target.x - this.position.x, toZ = target.z - this.position.z;
    const dist = Math.hypot(toX, toZ);

    if (this.move && dist < 1.2) {
      // En su círculo: corre dando vueltas
      const { radius, speed } = this.move;
      this.moveT += (dt * speed) / radius;
      const nx = this.home.x + Math.sin(this.moveT) * radius, nz = this.home.z + Math.cos(this.moveT) * radius;
      this.velocity.set((nx - this.position.x) / Math.max(dt, 1e-3), 0, (nz - this.position.z) / Math.max(dt, 1e-3));
      this.position.x = nx; this.position.z = nz;
      this.yaw = Math.atan2(this.velocity.x, this.velocity.z);
    } else if (dist > 0.25) {
      // Vuelve corriendo a su sitio (después de salir volando)
      const sp = Math.min(5.5, dist * 3);
      this.velocity.set((toX / dist) * sp, 0, (toZ / dist) * sp);
      this.position.addScaledVector(this.velocity, dt);
      this.position.y = this.world.groundAt?.(this.position.x, this.position.z, this.position.y + 1) ?? this.position.y;
      this.turnTo(Math.atan2(toX, toZ), 10, dt);
    } else {
      this.velocity.set(0, 0, 0);
      if (lookAt) this.turnTo(Math.atan2(lookAt.x - this.position.x, lookAt.z - this.position.z), 2.5, dt);
    }

    if (this.iceT > 0) {
      // Botas de hielo: casi sin rozamiento, el empujón lo hace patinar y se queda donde acabe
      this.position.x += this.knockVel.x * dt;
      this.position.z += this.knockVel.z * dt;
      this.position.y = this.world.groundAt?.(this.position.x, this.position.z, this.position.y + 1) ?? this.position.y;
      this.knockVel.y = 0;
      this.knockVel.multiplyScalar(Math.exp(-0.35 * dt));
      this.knock.multiplyScalar(Math.exp(-8 * dt));
    } else {
      // Empujones: se desplaza un poco y vuelve a su sitio con un muelle
      this.knockVel.addScaledVector(this.knock, -60 * dt).multiplyScalar(Math.exp(-7 * dt));
      this.knock.addScaledVector(this.knockVel, dt);
    }

    ch.root.position.copy(this.position).add(this.knock);
    ch.root.quaternion.setFromAxisAngle(UP, this.yaw);
    this.popIn = Math.min(1, this.popIn + dt * 3);
    const p = this.popIn, pop = 1 + Math.sin(p * Math.PI * 2.5) * (1 - p) * 0.45;
    ch.root.scale.setScalar(SIZE * (this.sizeMult ?? 1) * (p < 1 ? Math.max(0.01, p * pop) : 1));
    if (this.alive) this.bar.visible = true;
  }

  turnTo(target, rate, dt) {
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-rate * dt));
  }

  // Coloca el modelo a partir del centro de masas y la orientación (gira alrededor de la cintura)
  placeFromCom() {
    const root = this.char.root;
    root.quaternion.copy(this.q);
    root.position.copy(this.com).sub(_v.set(0, COM_H * (this.sizeMult ?? 1), 0).applyQuaternion(this.q));
    this.position.copy(root.position);
  }

  updateAir(dt) {
    const v = this.vel;
    v.addScaledVector(this.force, dt);
    if (this.gravT > 0) {
      // Sostenido por el rayo: muelle hacia el punto de la mira (al soltar conserva la inercia)
      // Muelle poco amortiguado: se queda atrás al girar rápido y se pasa un poco (el rayo se curva)
      v.addScaledVector(_a.subVectors(this.gravPoint, this.com), 55 * dt);
      v.multiplyScalar(Math.exp(-11 * dt)); // casi crítico: sigue la mira sin oscilar ni temblar
      // Se va poniendo derecho (así se le ven bien los brazos sueltos) y deja de dar vueltas
      this.angVel.multiplyScalar(Math.exp(-6 * dt));
      _v.set(0, 0, 1).applyQuaternion(this.q).setY(0);
      if (_v.lengthSq() > 0.01) this.q.slerp(_q.setFromAxisAngle(UP, Math.atan2(_v.x, _v.z)), 1 - Math.exp(-3 * dt));
    } else if (this.balloon) {
      // Flota hacia arriba despacito, girando poco a poco
      v.y += (2.2 - v.y) * Math.min(1, 2.5 * dt);
      v.x *= Math.exp(-1.2 * dt); v.z *= Math.exp(-1.2 * dt);
      this.angVel.multiplyScalar(Math.exp(-3 * dt)).addScaledVector(UP, 0.4 * dt);
    } else v.y -= GRAVITY * this.gravityScale * dt;
    const sp = v.length();
    if (sp > 45) v.multiplyScalar(45 / sp);

    // Paredes: rebote (con daño si va rápido): rayo en la dirección del movimiento
    const step = v.length() * dt;
    if (step > 1e-3 && this.world?.bvh) {
      _ray.origin.copy(this.com);
      _ray.direction.copy(v).normalize();
      const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (hit && hit.distance < step + RADIUS) {
        const n = hit.face.normal.clone();
        if (n.dot(_ray.direction) > 0) n.negate();
        const vn = v.dot(n);
        if (vn < 0) {
          if (n.y > 0.6) this.touchGround(hit.point.y, v.y);
          else if (this.gravT > 0) {
            // Sostenido por la gravitatoria: se desliza por la pared sin rebotar ni girar (nada de temblores);
            // si lo estampas fuerte, el golpe cuenta igual
            v.addScaledVector(n, -vn);
            if (-vn > 8) this.impact(-vn, n, hit.point);
          } else {
            v.addScaledVector(n, -1.55 * vn); // rebota perdiendo energía
            v.multiplyScalar(0.8);
            this.angVel.multiplyScalar(-0.7).addScaledVector(UP, (Math.random() - 0.5) * 10);
            this.impact(-vn, n, hit.point);
          }
        }
      }
    }
    if (this.state !== 'air') return;
    const yBefore = this.com.y;
    this.com.addScaledVector(v, dt);

    // Suelo: buscado desde donde estaba ANTES de moverse (cayendo rápido puede quedar ya por debajo del suelo
    // en este fotograma, y entonces encontraría lo de debajo y lo atravesaría)
    const g = this.world.groundAt?.(this.com.x, this.com.z, Math.max(yBefore, this.com.y) + RADIUS, -1e9) ?? 0;
    if (this.com.y - RADIUS <= g && v.y <= 0) this.touchGround(g, v.y);

    // Volteretas
    const w = this.angVel.length();
    if (w > 1e-3) {
      _q.setFromAxisAngle(_v.copy(this.angVel).divideScalar(w), w * dt);
      this.q.premultiply(_q).normalize();
    }
    this.placeFromCom();
    // Caído al vacío: reaparece
    if (this.com.y < (this.world.bounds?.min.y ?? -30) - 20) {
      const recent = this.lastAttacker && performance.now() - this.lastAttackerT < 8000;
      this.onEvent?.('void', { dummy: this, attacker: recent ? this.lastAttacker : null, grav: performance.now() - (this.gravAt ?? -1e9) < 8000 });
      this.alive = false; this.respawnTimer = 0.01;
    }
  }

  landed() {
    if (this.tag && !this.tag.landed) {
      this.tag.landed = true;
      this.onEvent?.('land', { dummy: this, tag: this.tag, distance: Math.hypot(this.com.x - this.tag.start.x, this.com.z - this.tag.start.z) });
    }
  }

  touchGround(groundY, vy) {
    const v = this.vel;
    this.com.y = Math.max(this.com.y, groundY + RADIUS);
    // Sostenido por la gravitatoria: se apoya en el suelo sin tumbarse (si se tumbaba, el rayo lo relanzaba
    // en cada fotograma y temblaba); un estampido fuerte cuenta como golpe
    if (this.gravT > 0) {
      if (vy < -9) this.impact(-vy, UP, _v.copy(this.com).setY(groundY));
      v.y = Math.max(0, v.y);
      return;
    }
    if (vy < -6) {
      // Bote: rebota, pierde velocidad y cambia el giro
      this.landed();
      this.impact(-vy, UP, _v.copy(this.com).setY(groundY));
      v.y = -vy * 0.42;
      v.x *= 0.72; v.z *= 0.72;
      this.angVel.multiplyScalar(0.6).add(_v.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8));
    } else {
      // Se queda tirado de espaldas, en estrella… pero si iba rápido, derrapa por el suelo levantando polvo
      this.landed();
      const hs = Math.hypot(v.x, v.z);
      this.slide = hs > 3 ? new THREE.Vector3(v.x, 0, v.z).multiplyScalar(0.85) : null;
      v.set(0, 0, 0);
      this.angVel.set(0, 0, 0);
      this.state = 'down';
      this.stateT = 0;
      this.groundY = groundY;
      // Mira hacia donde apunte ahora su "delante" (sin inclinación)
      _v.set(0, 0, 1).applyQuaternion(this.q).setY(0);
      if (_v.lengthSq() > 0.01) this.yaw = Math.atan2(_v.x, _v.z);
      this.gravityScale = 1;
    }
  }

  // Golpe contra suelo o pared: daño según la velocidad, polvo y aplastamiento
  impact(speed, normal, point) {
    this.char.sp.squash.kick(-Math.min(8, speed * 0.4));
    this.char.sp.eyePop.kick(Math.min(14, speed));
    this.onEvent?.('impact', { dummy: this, speed, point: point.clone() });
    if (speed > 9 && this.alive) {
      const dmg = Math.round((speed - 9) * 3);
      this.takeDamage(dmg, 'body', null, { source: 'impact', push: normal, point: point.clone(), noLaunch: true });
    }
  }

  // Tirado en el suelo: se queda de espaldas un rato
  updateDown(dt) {
    if (this.force.lengthSq() > 16 * 16) { this.launch(_v.copy(this.force).multiplyScalar(0.12).setY(4)); return; }
    if (this.slide) {
      const sp = this.slide.length();
      // Pared delante: se para en seco (con golpe)
      _ray.origin.copy(this.com);
      _ray.direction.copy(this.slide).divideScalar(sp);
      const wall = this.world?.bvh?.raycastFirst(_ray, THREE.DoubleSide);
      if (wall && wall.distance < RADIUS + sp * dt + 0.05) {
        if (sp > 6) this.impact(sp * 0.8, wall.face.normal.clone(), wall.point);
        this.slide = null;
      } else {
        this.com.addScaledVector(this.slide, dt);
        const g = this.world.groundAt?.(this.com.x, this.com.z, this.com.y, -1e9) ?? this.groundY;
        if (g < this.groundY - 0.6) { const v = this.slide.clone().setY(0); this.slide = null; this.launch(v, { spin: 4 }); return; } // se cae por un borde
        this.groundY = g;
        this.slide.multiplyScalar(Math.exp(-2.6 * dt));
        this.stateT = 0; // no se levanta mientras derrapa
        this.skidAcc = (this.skidAcc ?? 0) + dt;
        if (this.skidAcc > 0.04) { this.skidAcc = 0; this.onEvent?.('skid', { dummy: this, point: _v.copy(this.com).setY(g + 0.05).clone(), speed: sp }); }
        if (sp < 0.4) this.slide = null;
      }
    }
    const target = _q2.setFromAxisAngle(UP, this.yaw).multiply(_q.setFromAxisAngle(X_AXIS, -Math.PI / 2));
    this.q.slerp(target, 1 - Math.exp(-12 * dt));
    this.com.y += (this.groundY + 0.25 * SIZE - this.com.y) * (1 - Math.exp(-12 * dt));
    this.placeFromCom();
    if (this.alive && this.stateT > 1.0) { this.state = 'getup'; this.stateT = 0; this.getupFrom = this.q.clone(); }
  }

  // Se levanta de un salto (con "boing")
  updateGetup() {
    const k = Math.min(1, this.stateT / 0.45);
    const e = 1 - (1 - k) ** 3;
    this.q.slerpQuaternions(this.getupFrom, _q.setFromAxisAngle(UP, this.yaw), e);
    const hop = Math.sin(k * Math.PI) * 0.5;
    this.com.y = this.groundY + 0.25 * SIZE + (COM_H - 0.25 * SIZE) * e + hop;
    this.placeFromCom();
    if (k >= 1) {
      this.position.copy(this.com).setY(this.groundY);
      this.state = 'stand';
      this.tag = null;
      this.knock.set(0, 0, 0);
      this.knockVel.set(0, 0, 0);
      this.char.sp.squash.kick(-6);
      this.char.fx.dizzy = Math.max(this.char.fx.dizzy, 1.2);
    }
  }

  // Sale disparado hasta la pared y se queda clavado mirando hacia fuera
  updatePinFly(dt) {
    _v.subVectors(this.pinTarget, this.com);
    const d = _v.length(), step = 45 * dt;
    if (d <= step) {
      this.com.copy(this.pinTarget);
      this.state = 'pinned';
      this.char.sp.squash.kick(-8);
      this.char.sp.eyePop.kick(14);
      this.onEvent?.('impact', { dummy: this, speed: 20, point: this.pinTarget.clone(), pinned: true });
    } else this.com.addScaledVector(_v, step / d);
    // Espalda contra la pared (si es suelo o techo, tumbado)
    const n = this.pinNormal;
    const yaw = Math.abs(n.y) < 0.9 ? Math.atan2(n.x, n.z) : this.yaw;
    const target = _q2.setFromAxisAngle(UP, yaw);
    if (Math.abs(n.y) >= 0.9) target.multiply(_q.setFromAxisAngle(X_AXIS, -Math.PI / 2 * Math.sign(n.y)));
    this.q.slerp(target, Math.min(1, dt * 15));
    this.placeFromCom();
  }
}
