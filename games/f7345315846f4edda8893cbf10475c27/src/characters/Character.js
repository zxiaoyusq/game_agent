import * as THREE from 'three';
import { makeGLTFLoader } from '../core/gltf.js';
import { buildWeaponModel, hasRealModel } from '../weapons/models.js';
import { SIZE } from '../core/config.js';
import { WEAPONS } from '../weapons/weapons.js';

// Personaje cartoon con animación 100 % por código (sin clips):
// - carrera exagerada con rebote, inclinación y giro de cadera
// - un brazo sujeta el arma apuntando; el otro va suelto "en plan mindonga" con muelles (se queda atrás al correr)
// - ojos enormes ovalados y saltones con pupilas locas que siguen al jugador y parpadeo
// - reacciones a los impactos: latigazo de cabeza y columna, brazo que se agita, squash & stretch y ojos que saltan
// Ejes del modelo: X = izquierda del personaje, Y = arriba, Z = delante.

let template = null;
export async function loadCharacterTemplate(url = 'assets/characters/character.glb') {
  const gltf = await makeGLTFLoader().loadAsync(url);
  template = gltf.scene;
  return template;
}

// Clona una escena con mallas con esqueleto (cada clon necesita su propio esqueleto)
function cloneSkinned(src) {
  const clone = src.clone(true);
  const bones = new Map();
  clone.traverse((o) => { if (o.isBone) bones.set(o.name, o); });
  const srcMeshes = [];
  src.traverse((o) => { if (o.isSkinnedMesh) srcMeshes.push(o); });
  let i = 0;
  clone.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const s = srcMeshes[i++];
    o.bind(new THREE.Skeleton(s.skeleton.bones.map((b) => bones.get(b.name)), s.skeleton.boneInverses), s.bindMatrix);
  });
  return clone;
}

// Muelle amortiguado 1D: poca amortiguación = rebota y se pasa (lo gracioso)
class Spring {
  constructor(k, d, x = 0) { this.k = k; this.d = d; this.x = x; this.v = 0; }
  step(target, dt) {
    this.v += ((target - this.x) * this.k - this.v * this.d) * dt;
    this.x += this.v * dt;
    return this.x;
  }
  kick(v) { this.v += v; }
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const rand = (a) => (Math.random() * 2 - 1) * a;

export const SKIN_COLORS = ['#ff7a2f', '#4a86ff', '#4fcf86', '#ffc93c', '#b061ff', '#ff5a8a', '#3dd6d0', '#e8e4dc'];

export class Character {
  // torso: cuánto se balancea el tronco al correr (1 = mucho; los bots van más sobrios)
  constructor({ color = SKIN_COLORS[0], weaponId = 'rifle', torso = 1 } = {}) {
    this.torso = torso;
    if (!template) throw new Error('Llama antes a loadCharacterTemplate()');
    this.root = new THREE.Group(); // pies en el origen, mirando a +Z
    this.body = new THREE.Group(); // rebote y squash & stretch
    this.root.add(this.body);
    this.model = cloneSkinned(template);
    this.body.add(this.model);

    this.material = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75 });
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = this.material;
      o.castShadow = true;
      o.frustumCulled = false; // la caja de la malla con esqueleto no sigue a la animación
    });

    // Huesos y su pose de reposo (en el espacio del modelo)
    this.bones = {};
    this.model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.model.updateMatrixWorld(true);
    this.rest = {};
    for (const [name, b] of Object.entries(this.bones)) {
      const m = b.getWorldQuaternion(new THREE.Quaternion());
      const child = b.children.find((c) => c.isBone);
      const dir = child ? child.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize() : null;
      this.rest[name] = { q: b.quaternion.clone(), m, mi: m.clone().invert(), dir };
    }

    this.buildEyes();
    this.setWeapon(weaponId);

    // Estado de la animación
    this.t = Math.random() * 10;
    this.phase = 0;
    this.run = 0;
    this.prevSpeed = 0;
    this.aimPitch = 0;
    const S = (k, d, x) => new Spring(k, d, x);
    this.sp = {
      spineP: S(90, 7), spineR: S(90, 7), headP: S(70, 5), headR: S(70, 5), headY: S(60, 6),
      armSwing: S(45, 3.2, 0.1), armOut: S(45, 3.2, -0.45), elbow: S(55, 3, 0.4), elbowZ: S(50, 3), wrist: S(60, 3),
      recoil: S(160, 12), squash: S(180, 9), eyePop: S(200, 10),
      pupX: S(120, 7), pupY: S(120, 7),
      // Brazo derecho suelto (muñecos sin arma)
      armSwingR: S(45, 3.2, 0.1), armOutR: S(45, 3.2, -0.45), elbowR: S(55, 3, 0.4),
      // Agarrado por la Pistola de Gravedad: brazos y piernas con muelles flojos que se quedan atrás por inercia
      gLX: S(26, 2.2, 0.1), gLZ: S(26, 2.2, -0.3), gRX: S(26, 2.2, 0.1), gRZ: S(26, 2.2, -0.3),
      gElL: S(40, 2.5, 0.4), gElR: S(40, 2.5, 0.4), gLegX: S(30, 2.6), gLegZ: S(30, 2.6),
    };
    this.blinkTimer = 1 + Math.random() * 3;
    this.blink = 0;
    // Reacciones según dónde le den (segundos que les quedan)
    this.fx = { windmill: 0, gunFling: 0, weaponSpin: 0, hop: 0, hopLeg: 'L', dizzy: 0, oof: 0 };
    this.weaponSpinAngle = 0;
  }

  // ---------- Ojos ----------
  buildEyes() {
    const head = this.bones.head;
    // Cara: el punto más adelantado de la cabeza (para pegar los ojos a la superficie)
    let faceZ = 0, eyeY = 1.7;
    this.model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (_v.y > 1.62 && _v.y < 1.76 && Math.abs(_v.x) < 0.06) faceZ = Math.max(faceZ, _v.z);
      }
    });
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25 });
    const black = new THREE.MeshBasicMaterial({ color: '#111216' });
    const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const ball = new THREE.SphereGeometry(1, 18, 14);

    this.eyes = new THREE.Group(); // en el hueso de la cabeza, alineado con los ejes del modelo
    head.add(this.eyes);
    head.updateMatrixWorld(true);
    _m.copy(head.matrixWorld).invert();
    this.eyes.position.set(0, eyeY, faceZ + 0.012).applyMatrix4(_m);
    this.eyes.quaternion.copy(this.rest.head.mi);

    this.pupils = [];
    for (const side of [1, -1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.056, 0, 0);
      eye.rotation.z = side * -0.12; // un poco bizcos hacia fuera: más tontorrones
      const w = new THREE.Mesh(ball, white);
      w.scale.set(0.058, 0.078, 0.048);
      w.castShadow = true;
      eye.add(w);
      const pupil = new THREE.Group();
      pupil.position.z = 0.044;
      const p = new THREE.Mesh(ball, black);
      p.scale.set(0.026, 0.032, 0.01);
      const s = new THREE.Mesh(ball, shine);
      s.scale.setScalar(0.007);
      s.position.set(0.009, 0.012, 0.008);
      pupil.add(p, s);
      eye.add(pupil);
      this.eyes.add(eye);
      this.pupils.push({ pupil, eye, side });
    }
  }

  // Contorno de color (null = sin contorno): copia de las mallas con esqueleto, un poco hinchada y por dentro
  setOutline(color) {
    if (!this.outline) {
      if (!color) return;
      const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
      const k = 0.045; // grosor en unidades de la malla (mide 1,8 de alto): unos 5 cm
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${k.toFixed(3)};`);
      };
      mat.customProgramCacheKey = () => 'outline-hull';
      this.outline = [];
      const meshes = [];
      this.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
      for (const o of meshes) {
        const h = new THREE.SkinnedMesh(o.geometry, mat);
        h.bind(o.skeleton, o.bindMatrix);
        h.position.copy(o.position); h.quaternion.copy(o.quaternion); h.scale.copy(o.scale);
        h.frustumCulled = false;
        o.parent.add(h);
        this.outline.push(h);
      }
      this.outlineMat = mat;
    }
    for (const h of this.outline) h.visible = !!color;
    if (color) this.outlineMat.color.set(color);
  }

  // ---------- Arma en la mano derecha ----------
  // Cada personaje guarda ya construidas las armas que ha usado: cambiar de arma solo cambia cuál se ve.
  // (Antes se construía el modelo entero —con materiales nuevos— en cada cambio: tirones de 10-60 ms
  // cuando varios bots cambiaban de arma a la vez.)
  setWeapon(id) {
    if (this.weapon) this.body.remove(this.weapon);
    this.weaponId = id;
    this.weaponCache ??= new Map();
    let g = this.weaponCache.get(id);
    if (!g) {
      const m = buildWeaponModel(id, this.material.color);
      m.traverse((o) => {
        if (o.userData.role === 'sleeve' || o.userData.role === 'glove') o.visible = false;
        if (o.isMesh) o.castShadow = true;
      });
      m.userData.flash && (m.userData.flash.visible = false);
      g = new THREE.Group();
      m.rotation.y = Math.PI; // los modelos miran a -Z; el personaje, a +Z
      g.add(m);
      g.userData.fake = m.userData.fake;
      this.weaponCache.set(id, g);
    }
    this.weapon = g;
    this.melee = WEAPONS[id]?.slot === 'melee';
    this.weapon.visible = !this.unarmed; // los muñecos del Laboratorio no llevan nada
    this.body.add(this.weapon);
  }

  // Cambia la caja provisional por el modelo de verdad en cuanto ha llegado
  fixWeapon() {
    if (!this.weapon?.userData.fake || !hasRealModel(this.weaponId)) return;
    this.weaponCache?.delete(this.weaponId);
    this.setWeapon(this.weaponId);
  }

  // Al llegar los modelos de verdad (sustituyen a los de bloques) hay que reconstruir.
  // ids: solo esas armas; devuelve true si el arma que lleva ahora estaba entre ellas
  clearWeaponCache(ids = null) {
    if (!ids) { this.weaponCache = null; return true; }
    for (const id of ids) this.weaponCache?.delete(id);
    return ids.includes(this.weaponId);
  }

  // ---------- Pose ----------
  // Rotación extra de un hueso expresada en los ejes del modelo (independiente de cómo esté orientado el hueso)
  offset(name, q) {
    const r = this.rest[name];
    this.bones[name].quaternion.copy(r.q).multiply(_q2.copy(r.mi).multiply(q).multiply(r.m));
  }

  offsetEuler(name, x, y, z) {
    this.offset(name, _q.setFromEuler(_e.set(x, y, z, 'YXZ')));
  }

  // Apunta un hueso hacia dir (ejes del modelo). parentQ = giro acumulado de los padres que ya se movieron.
  aimBone(name, dir, parentQ) {
    const r = this.rest[name];
    _v2.copy(dir).normalize();
    if (parentQ) _v2.applyQuaternion(_q2.copy(parentQ).invert());
    const q = new THREE.Quaternion().setFromUnitVectors(r.dir, _v2);
    this.offset(name, q);
    return q;
  }

  // Golpe recibido: pushDir = dirección del empujón en ejes del MODELO (horizontal), strength ~1.
  // Cada zona tiene su reacción:
  //   head: latigazo y se queda mareado (pupilas en espiral) · body: se dobla ("uf") y le bota todo
  //   armL (brazo suelto): gira como un molinillo · armR (el del arma): se le va el brazo y el arma da vueltas
  //   legL / legR: va a la pata coja con esa pierna encogida
  hit(pushDir, zone = 'body', strength = 1) {
    const s = this.sp, fx = this.fx, k = Math.min(2, strength * (zone === 'head' ? 1.4 : 1));
    if (zone === 'head') fx.dizzy = Math.max(fx.dizzy, 1.2 + k * 0.5);
    else if (zone === 'armL') { fx.windmill = Math.max(fx.windmill, 0.9 + k * 0.4); s.armOut.kick(12 * k); }
    else if (zone === 'armR') { fx.gunFling = Math.max(fx.gunFling, 0.7 + k * 0.2); fx.weaponSpin = Math.max(fx.weaponSpin, 0.9); }
    else if (zone === 'legL' || zone === 'legR') { fx.hop = Math.max(fx.hop, 1.1 + k * 0.4); fx.hopLeg = zone === 'legL' ? 'L' : 'R'; }
    else if (zone === 'body') { fx.oof = Math.max(fx.oof, 0.5); s.squash.kick(-3 * k); }
    s.spineP.kick(pushDir.z * 3.5 * k); // empujado hacia atrás = se echa hacia atrás
    s.spineR.kick(-pushDir.x * 3.5 * k);
    s.headP.kick(pushDir.z * (zone === 'head' ? 11 : 6) * k + rand(2));
    s.headR.kick(-pushDir.x * 8 * k + rand(3));
    s.headY.kick(rand(10) * k);
    s.armSwing.kick(rand(14) * k);
    s.armOut.kick((6 + Math.random() * 8) * k); // el brazo suelto sale volando
    s.elbow.kick(rand(16) * k);
    s.recoil.kick(5 * k);
    s.squash.kick(-4 * k);
    s.eyePop.kick(9 * k);
    s.pupX.kick(rand(30));
    s.pupY.kick(rand(30));
  }

  // Disparo propio (bots): retroceso del brazo del arma y fogonazo
  fireKick(amount = 1) {
    this.sp.recoil.kick(8 * amount);
    this.flashT = 0.06;
    const f = this.weaponFlash();
    if (f) { f.rotation.z = Math.random() * Math.PI; f.scale.setScalar(1.2 + Math.random() * 0.5); }
  }

  weaponFlash() {
    let flash = null;
    this.weapon?.traverse((o) => { if (o.name === 'muzzleFlash') flash = o; });
    return flash;
  }

  // Punta del arma en el mundo (para que salgan de ahí las balas de los bots)
  muzzleWorld(out) {
    const f = this.weaponFlash();
    if (f) return f.getWorldPosition(out);
    return this.bones.hand_R.getWorldPosition(out);
  }

  // velocity: velocidad horizontal en el MUNDO; lookAt: punto del mundo al que mirar (pupilas y cabeza)
  // pose: null (de pie) · 'air' (volando: patalea y agita todo) · 'down' (tirado en el suelo, en estrella)
  //       · 'pinned' (clavado en la pared con la chincheta)
  update(dt, { velocity = null, lookAt = null, flail = 0, pose = null, gAccel = null } = {}) {
    dt = Math.min(dt, 0.05);
    const s = this.sp, fx = this.fx;
    this.t += dt;
    const t = this.t;
    for (const k of ['windmill', 'gunFling', 'weaponSpin', 'hop', 'dizzy', 'oof']) fx[k] = Math.max(0, fx[k] - dt);
    const grav = pose === 'grav';
    if (grav) pose = 'air';
    const air = pose === 'air', down = pose === 'down', pinned = pose === 'pinned';
    // Muelles de "agarrado": la aceleración (ejes del modelo) los empuja al revés, como la inercia de verdad
    let gL = null;
    if (grav) {
      const ax = gAccel?.x ?? 0, ay = gAccel?.y ?? 0, az = gAccel?.z ?? 0, c = 0.6 * dt;
      s.gLX.kick(az * c); s.gRX.kick(az * c);
      s.gLZ.kick((-ax - ay) * c); s.gRZ.kick((ax - ay) * c);
      s.gLegX.kick(az * c * 0.6); s.gLegZ.kick(-ax * c * 0.6);
      const cl = (sp, lo, hi) => { if (sp.x < lo || sp.x > hi) { sp.x = Math.min(hi, Math.max(lo, sp.x)); sp.v *= -0.4; } return sp.x; };
      gL = {
        lx: cl(s.gLX, -2.6, 2.6), lz: cl(s.gLZ, -1.2, 2.4), rx: cl(s.gRX, -2.6, 2.6), rz: cl(s.gRZ, -1.2, 2.4),
        elL: s.gElL.step(0.35, dt), elR: s.gElR.step(0.35, dt),
        legX: cl(s.gLegX, -1.2, 1.2), legZ: cl(s.gLegZ, -0.8, 0.8),
      };
      s.gLX.step(0.1, dt); s.gRX.step(0.1, dt); s.gLZ.step(-0.3, dt); s.gRZ.step(-0.3, dt);
      s.gLegX.step(0, dt); s.gLegZ.step(0, dt);
      s.gElL.kick(-s.gLX.v * 0.3 * dt * 10); s.gElR.kick(-s.gRX.v * 0.3 * dt * 10);
    }
    if (air) flail = 1;
    if (air || down || pinned) velocity = null;

    // Velocidad en ejes del modelo
    const yaw = this.root.rotation.y;
    let fwd = 0, side = 0;
    if (velocity) {
      fwd = velocity.x * Math.sin(yaw) + velocity.z * Math.cos(yaw);
      side = velocity.x * Math.cos(yaw) - velocity.z * Math.sin(yaw);
    }
    const speed = Math.hypot(fwd, side);
    const accel = (speed - this.prevSpeed) / Math.max(dt, 1e-3);
    this.prevSpeed = speed;
    this.run += (Math.min(speed / 6, 1.25) - this.run) * (1 - Math.exp(-8 * dt));
    const run = this.run;
    this.phase += dt * (2.2 + speed * 1.9); // zancadas rápidas: más frenético = más gracioso
    const ph = this.phase;
    const dir = fwd < -0.5 ? -1 : 1; // corriendo hacia atrás, las piernas al revés

    // --- Cuerpo: rebote, squash & stretch ---
    const bounce = Math.abs(Math.sin(ph)) * 0.11 * run;
    const sq = s.squash.step(Math.sin(ph * 2) * 0.05 * run, dt);
    this.body.position.y = bounce;
    this.body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);

    // --- Piernas ---
    const swing = Math.sin(ph) * 1.0 * run * dir;
    const idleK = 0.06 + Math.sin(t * 1.7) * 0.02;
    if (gL) {
      // Colgando del rayo: las piernas cuelgan y se balancean con la inercia, con un pataleo flojito
      const k = Math.sin(t * 7) * 0.12;
      this.offsetEuler('thigh_L', gL.legX - k - 0.1, 0, 0.12 + gL.legZ);
      this.offsetEuler('thigh_R', gL.legX * 0.85 + k - 0.1, 0, -0.12 + gL.legZ);
      this.offsetEuler('shin_L', 0.25 + Math.max(0, -gL.legX) * 0.6, 0, 0);
      this.offsetEuler('shin_R', 0.25 + Math.max(0, -gL.legX) * 0.5, 0, 0);
      this.offsetEuler('foot_L', 0.3, 0, 0);
      this.offsetEuler('foot_R', 0.3, 0, 0);
    } else if (air || pinned) {
      // Pataleo de bicicleta (en la pared, más flojo: le cuelgan las piernas)
      const a = pinned ? 0.25 : 1.1, f = pinned ? 3 : 16;
      this.offsetEuler('thigh_L', -Math.sin(t * f) * a - 0.3, 0, 0.25);
      this.offsetEuler('thigh_R', Math.sin(t * f) * a - 0.3, 0, -0.25);
      this.offsetEuler('shin_L', 0.6 + Math.cos(t * f) * a, 0, 0);
      this.offsetEuler('shin_R', 0.6 - Math.cos(t * f) * a, 0, 0);
      this.offsetEuler('foot_L', 0.4, 0, 0);
      this.offsetEuler('foot_R', 0.4, 0, 0);
    } else if (down) {
      // Tirado en estrella, con un pie que tiembla
      this.offsetEuler('thigh_L', 0, 0, 0.55);
      this.offsetEuler('thigh_R', 0, 0, -0.55);
      this.offsetEuler('shin_L', 0.15, 0, 0);
      this.offsetEuler('shin_R', 0.15 + Math.max(0, Math.sin(t * 20)) * 0.25, 0, 0);
      this.offsetEuler('foot_L', 0, 0, 0);
      this.offsetEuler('foot_R', 0, 0, 0);
    } else if (fx.hop > 0) {
      // A la pata coja: la pierna herida encogida y saltitos con la otra
      const up = fx.hopLeg, other = up === 'L' ? 'R' : 'L';
      const hopK = Math.min(1, fx.hop * 2);
      this.offsetEuler('thigh_' + up, -1.1 * hopK, 0, (up === 'L' ? 0.2 : -0.2) * hopK);
      this.offsetEuler('shin_' + up, 1.9 * hopK, 0, 0);
      this.offsetEuler('foot_' + up, 0.5 * hopK, 0, 0);
      const hop = Math.abs(Math.sin(t * 13));
      this.offsetEuler('thigh_' + other, -0.25 * hop, 0, 0);
      this.offsetEuler('shin_' + other, 0.5 * hop, 0, 0);
      this.offsetEuler('foot_' + other, -0.2 * hop, 0, 0);
    } else {
      this.offsetEuler('thigh_L', -swing - 0.05 * run, 0, 0.04);
      this.offsetEuler('thigh_R', swing - 0.05 * run, 0, -0.04);
      this.offsetEuler('shin_L', idleK + Math.max(0, Math.cos(ph)) * 1.7 * run, 0, 0);
      this.offsetEuler('shin_R', idleK + Math.max(0, -Math.cos(ph)) * 1.7 * run, 0, 0);
      this.offsetEuler('foot_L', -Math.max(0, Math.cos(ph)) * 0.5 * run, 0, 0);
      this.offsetEuler('foot_R', -Math.max(0, -Math.cos(ph)) * 0.5 * run, 0, 0);
    }
    // Saltitos a la pata coja (el cuerpo entero bota)
    if (fx.hop > 0 && !air && !down && !pinned) this.body.position.y += Math.abs(Math.sin(t * 13)) * 0.16 * Math.min(1, fx.hop * 2);

    // --- Cadera y columna ---
    const tk = this.torso;
    const hipY = Math.sin(ph) * 0.3 * run * tk, hipZ = Math.cos(ph) * 0.1 * run * tk;
    this.offsetEuler('hips', 0, hipY, hipZ);
    const lean = 0.32 * run * dir * (0.4 + 0.6 * tk);
    const clampSpring = (sp, lim) => { if (Math.abs(sp.x) > lim) { sp.x = Math.sign(sp.x) * lim; sp.v *= -0.3; } return sp.x; };
    const hopLean = fx.hop > 0 ? (fx.hopLeg === 'L' ? -0.25 : 0.25) * Math.min(1, fx.hop * 2) : 0;
    s.spineP.step(lean + Math.sin(t * 2) * 0.02 + Math.min(1, fx.oof * 3) * 0.55 + (down ? -0.3 : 0), dt);
    s.spineR.step(-side * 0.04 + hopLean + (air ? Math.sin(t * 9) * 0.4 : 0), dt);
    const spineP = clampSpring(s.spineP, 0.75), spineR = clampSpring(s.spineR, 0.6);
    this.offsetEuler('spine', spineP, -Math.sin(ph) * 0.35 * run * tk, spineR);
    this.offsetEuler('chest', spineP * 0.4 + Math.sin(t * 2.2) * 0.02, -Math.sin(ph) * 0.15 * run * tk, spineR * 0.5);

    // --- Cabeza: cuelga un poco y se tambalea con el rebote ---
    s.headP.kick(-Math.cos(ph) * 2.5 * run * dt * 10);
    s.headP.step(-lean * 0.2, dt);
    s.headR.step(Math.sin(ph) * 0.15 * run, dt);
    const headP = clampSpring(s.headP, 1.1), headR = clampSpring(s.headR, 0.9);
    const headY = s.headY.step(0, dt);
    const dz = Math.min(1, fx.dizzy + (down || pinned ? 1 : 0));
    const wobP = Math.cos(t * 5) * 0.22 * dz, wobR = Math.sin(t * 5) * 0.3 * dz;
    this.offsetEuler('neck', headP * 0.4 + wobP * 0.5, 0, headR * 0.4 + wobR * 0.5);
    this.offsetEuler('head', headP * 0.7 + wobP, headY, headR * 0.7 + wobR);

    // Giro acumulado del pecho (en ejes del modelo) para colgar los brazos de él
    const chestQ = new THREE.Quaternion()
      .setFromEuler(_e.set(0, hipY, hipZ, 'YXZ'))
      .multiply(_q.setFromEuler(_e.set(spineP, -Math.sin(ph) * 0.35 * run * tk, spineR, 'YXZ')))
      .multiply(_q.setFromEuler(_e.set(spineP * 0.4, -Math.sin(ph) * 0.15 * run * tk, spineR * 0.5, 'YXZ')));

    // --- Brazo del arma (derecho, -X): apuntando al frente, con retroceso y bamboleo al correr ---
    const recoil = s.recoil.step(0, dt);
    const pump = Math.sin(ph * 2) * 0.12 * run;
    const flingR = air || down || pinned || fx.gunFling > 0;
    if (gL) {
      this.offsetEuler('upperarm_R', gL.rx, 0, -gL.rz);
      this.offsetEuler('forearm_R', -gL.elR, 0, 0);
    } else if (this.unarmed && !flingR) {
      // Sin arma: el brazo derecho también va suelto (espejo del izquierdo, a contratiempo al correr)
      s.armSwingR.kick(Math.cos(ph * 2 + 1) * 0.5 * run * dt * 10);
      const sw = s.armSwingR.step(0.12 + Math.sin(t * 1.1 + 2) * 0.05 + run * (1.05 - Math.sin(ph) * 0.4), dt);
      const ou = s.armOutR.step(-0.5 + run * (0.15 + Math.abs(Math.cos(ph)) * 0.35), dt);
      s.elbowR.kick(-s.armSwingR.v * 0.35 * dt * 10);
      const elR = s.elbowR.step(0.35 + run * 0.6, dt);
      this.offsetEuler('upperarm_R', sw, 0, -ou);
      this.offsetEuler('forearm_R', -elR, 0, 0);
    } else if (flingR) {
      // Se le va el brazo del arma (o vuela agitándolo todo)
      const f = down ? 0.15 : 1;
      const out = down || pinned ? 0.9 : 0.5 + Math.sin(t * 11) * 0.7;
      this.offsetEuler('upperarm_R', (Math.sin(t * 15) * 1.3 - 0.4) * f, 0, -out);
      this.offsetEuler('forearm_R', -0.5 - Math.sin(t * 19) * 0.7 * f, 0, 0);
    } else if (this.melee) {
      // Arma blanca: en alto, amenazante, sacudiéndola
      const qU = this.aimBone('upperarm_R', _v.set(-0.5, -0.15 - pump, 0.75), chestQ);
      const parent = chestQ.clone().multiply(qU);
      this.aimBone('forearm_R', _v.set(0.1, 0.9 + recoil * 0.2, 0.4 + Math.sin(t * 6) * 0.1), parent);
    } else {
      const qU = this.aimBone('upperarm_R', _v.set(-0.38, -0.72 + pump - recoil * 0.1, 0.55), chestQ);
      const parent = chestQ.clone().multiply(qU);
      this.aimBone('forearm_R', _v.set(0.32, 0.12 + this.aimPitch + recoil * 0.25, 1), parent);
    }
    this.offsetEuler('hand_R', 0, 0, 0);

    // --- Brazo suelto (izquierdo): mindonga con muelles ---
    // Corriendo se va hacia atrás y se agita; al acelerar se queda atrás por inercia
    s.armSwing.kick(-accel * 0.05 * dt * 10);
    s.armOut.kick(Math.cos(ph * 2) * 2.2 * run * dt * 10);
    const swingT = 0.12 + Math.sin(t * 1.3) * 0.06 + run * (1.05 + Math.sin(ph) * 0.4) + flail * Math.sin(t * 17) * 1.2;
    const outT = -0.5 + run * (0.15 + Math.abs(Math.sin(ph)) * 0.35) + flail * (0.9 + Math.sin(t * 13) * 0.6);
    const aS = s.armSwing.step(swingT, dt);
    const aO = s.armOut.step(outT, dt);
    s.elbow.kick(-s.armSwing.v * 0.35 * dt * 10);
    const el = s.elbow.step(0.35 + run * 0.6 + flail * 0.8, dt);
    const elZ = s.elbowZ.step(Math.sin(ph) * 0.3 * run, dt);
    s.wrist.kick(-s.elbow.v * 0.4 * dt * 10);
    const wr = s.wrist.step(0.2 * run, dt);
    if (gL) {
      this.offsetEuler('upperarm_L', gL.lx, 0, gL.lz);
    } else if (fx.windmill > 0) {
      // ¡Molinillo! Vueltas completas del brazo
      this.offsetEuler('upperarm_L', -t * 22, 0, 0.9);
    } else if (down || pinned) {
      this.offsetEuler('upperarm_L', aS * 0.2, 0, 0.9 + Math.sin(t * 3) * 0.1);
    } else {
      this.offsetEuler('upperarm_L', aS, 0, aO);
    }
    this.offsetEuler('forearm_L', gL ? -gL.elL : -el, 0, gL ? 0 : elZ);
    this.offsetEuler('hand_L', -wr, 0, wr * 0.5);

    // --- Arma pegada a la mano derecha, apuntando hacia delante ---
    this.root.updateMatrixWorld(true);
    this.bones.hand_R.getWorldPosition(_v);
    this.body.worldToLocal(_v);
    this.weapon.position.copy(_v);
    if (fx.weaponSpin > 0 || air) this.weaponSpinAngle += dt * 25;
    else this.weaponSpinAngle *= Math.exp(-12 * dt);
    if (flingR) {
      this.weapon.rotation.set(this.weaponSpinAngle, 0, 0.4);
    } else if (this.melee) {
      this.weapon.rotation.set(-1.1 + recoil * 0.3 + Math.sin(t * 6) * 0.1 + this.weaponSpinAngle, 0, 0.3);
    } else {
      this.weapon.rotation.set(-this.aimPitch - recoil * 0.35 + pump * 0.5, -Math.sin(ph) * 0.12 * run, 0);
    }

    // Fogonazo de los disparos de los bots
    if (this.flashT !== undefined) {
      this.flashT -= dt;
      const f = this.weaponFlash();
      if (f) f.visible = this.flashT > 0;
    }

    // --- Ojos: saltan con los golpes, parpadean y las pupilas bailan siguiendo al jugador ---
    const pop = s.eyePop.step(0, dt);
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) { this.blink = 1; this.blinkTimer = 1.5 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const lid = this.blink > 0 ? Math.max(0.08, Math.abs(this.blink * 2 - 1)) : 1;
    let lx = 0, ly = 0;
    if (lookAt) {
      // Dirección a mirar en ejes de la cabeza (aprox.: los del modelo girados por el yaw)
      _v.copy(lookAt).sub(this.root.position);
      const lf = _v.x * Math.sin(yaw) + _v.z * Math.cos(yaw);
      const ls = _v.x * Math.cos(yaw) - _v.z * Math.sin(yaw);
      lx = THREE.MathUtils.clamp(Math.atan2(ls, Math.max(lf, 0.1)) * 0.6, -1, 1);
      ly = THREE.MathUtils.clamp((_v.y - 1.7 * SIZE) / Math.max(Math.hypot(lf, ls), 1) * 0.8, -1, 1);
    }
    // Ojos locos: al correr se mueven solos; con el rebote de la cabeza, las pupilas se quedan atrás
    s.pupX.kick(-s.headR.v * 0.6 + rand(run * 3));
    s.pupY.kick(s.headP.v * 0.6);
    const px = THREE.MathUtils.clamp(s.pupX.step(lx, dt), -1.2, 1.2);
    const py = THREE.MathUtils.clamp(s.pupY.step(ly, dt), -1.2, 1.2);
    const spiral = Math.min(1, fx.dizzy + (air || down || pinned ? 1 : 0));
    for (const { pupil, eye, side } of this.pupils) {
      // Mareado: cada pupila da vueltas en un sentido distinto
      const sx = Math.cos(t * 14 * side) * 0.9, sy = Math.sin(t * 14 * side) * 0.9;
      pupil.position.x = (px + (sx - px) * spiral) * 0.024 + side * (run > 0.6 ? Math.sin(t * 9) * 0.006 : 0);
      pupil.position.y = (py + (sy - py) * spiral) * 0.03;
      eye.scale.set(1 + pop * 0.25, (1 + pop * 0.35) * lid, 1 + pop * 0.6);
    }
  }
}
