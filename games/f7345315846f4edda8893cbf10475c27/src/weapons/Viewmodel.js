import * as THREE from 'three';
import { MOVE, fitFov } from '../core/config.js';
import { WEAPONS } from './weapons.js';
import { buildWeaponModel, hasRealModel } from './models.js';

const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const easeOut = (t) => 1 - (1 - t) ** 3;
const clamp = (v, a) => Math.max(-a, Math.min(a, v));

// Arma en primera persona: escena y cámara propias para que nunca atraviese paredes.
export class Viewmodel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(fitFov(62), window.innerWidth / window.innerHeight, 0.01, 10);

    this.scene.add(new THREE.HemisphereLight('#dcecff', '#6d6458', 1.3));
    const key = new THREE.DirectionalLight('#fff3dd', 2.2);
    key.position.set(1, 2, 1.5);
    this.scene.add(key);

    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.models = {};
    this.buildModels();
    this.current = null;
    this.currentId = null;

    this.kick = 0;
    this.flashTimer = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.meleeT = 1;
    this.meleeSide = 1;
    this.slideBlend = 0;
  }

  // ids: solo esas armas (al ir llegando los modelos por tandas no se reconstruyen todas)
  buildModels(ids = Object.keys(WEAPONS)) {
    for (const id of ids) if (this.models[id]) this.holder.remove(this.models[id]);
    for (const id of ids) {
      const m = buildWeaponModel(id);
      m.visible = false;
      // Las armas de Rivals traían manga y guante de otro personaje: fuera (ninguna arma lleva brazos)
      m.traverse((o) => { if (o.userData.role === 'sleeve' || o.userData.role === 'glove') o.visible = false; });
      this.holder.add(m);
      this.models[id] = m;
    }
  }

  // Sustituye los modelos (cuando terminan de cargar los de Blender)
  rebuildModels(ids) {
    this.buildModels(ids);
    if (this.currentId && (!ids || ids.includes(this.currentId))) { this.current = null; this.setWeapon(this.currentId); }
  }

  // Prepara en la GPU los materiales de TODAS las armas de golpe: así cambiar a una nueva
  // no congela un instante la imagen (el "parpadeo" al sacar un arma por primera vez)
  precompile(renderer, ids = null) {
    const list = ids ? ids.map((id) => this.models[id]).filter(Boolean) : Object.values(this.models);
    const vis = list.map((m) => m.visible);
    for (const m of list) m.visible = true;
    renderer.compile(this.scene, this.camera);
    list.forEach((m, i) => { m.visible = vis[i]; });
  }

  fixWeapon() {
    const id = this.currentId;
    if (id && this.models[id]?.userData.fake && hasRealModel(id)) this.rebuildModels([id]);
  }

  setWeapon(id) {
    this.currentId = id;
    if (this.current) this.current.visible = false;
    this.current = this.models[id];
    this.current.visible = true;
    this.meleeT = 1;
    this.kick = 0;
  }

  onFire() {
    this.kick = Math.min(this.kick + 1, 1.6);
    this.flashTimer = 0.05;
    const flash = this.current?.userData.flash;
    if (flash) {
      flash.rotation.z = Math.random() * Math.PI;
      flash.scale.setScalar(0.8 + Math.random() * 0.4);
    }
  }

  onMelee() {
    this.meleeT = 0;
    this.meleeSide = -this.meleeSide;
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.fov = fitFov(62, this.camera.aspect); // en vertical, el arma no se sale por el lado
    this.camera.updateProjectionMatrix();
  }

  update(dt, player, input, { aim, reloadFrac, equipFrac, hidden, charge = 0 }) {
    const m = this.current;
    if (!m) return;
    this.holder.visible = !hidden; // con la mira telescópica no se ve el arma
    const u = m.userData;
    const hipF = 1 - aim; // apuntando, el arma no se balancea

    // Inercia al girar la cámara
    this.swayX = damp(this.swayX, clamp(-input.lookX * 2.2, 0.05), 10, dt);
    this.swayY = damp(this.swayY, clamp(input.lookY * 2.2, 0.05), 10, dt);

    // Balanceo al caminar
    const sp = player.horizontalSpeed;
    this.bobAmp = damp(this.bobAmp, player.grounded && !player.sliding ? Math.min(sp / MOVE.sprintSpeed, 1) : 0, 8, dt);
    this.bobPhase += dt * sp * 1.25;
    const bobX = Math.cos(this.bobPhase) * 0.012 * this.bobAmp;
    const bobY = -Math.abs(Math.sin(this.bobPhase)) * 0.012 * this.bobAmp;

    this.kick = damp(this.kick, 0, 14, dt);
    this.slideBlend = damp(this.slideBlend, player.sliding ? 1 : 0, 10, dt);

    let px = u.hip.x + (u.ads.x - u.hip.x) * aim;
    let py = u.hip.y + (u.ads.y - u.hip.y) * aim;
    let pz = u.hip.z + (u.ads.z - u.hip.z) * aim;
    px += (this.swayX + bobX) * hipF;
    py += (this.swayY + bobY) * hipF;
    pz += this.kick * (0.05 - aim * 0.035);

    let rx = this.kick * (0.06 - aim * 0.052);
    let ry = this.swayX * 1.5 * hipF;
    let rz = this.slideBlend * 0.35 * hipF + this.swayX * 2 * hipF;

    // Carga (bate) o mazo en alto: el arma se echa hacia atrás y tiembla cuando está a tope
    this.chargeBlend = damp(this.chargeBlend ?? 0, charge, 14, dt);
    if (this.chargeBlend > 0.01) {
      const c = this.chargeBlend, shake = charge >= 1 ? Math.sin(performance.now() * 0.08) * 0.006 : 0;
      px += 0.06 * c + shake;
      py += 0.12 * c + shake;
      pz += 0.1 * c;
      rx += 0.9 * c;
      rz -= 0.35 * c;
    }

    // Recarga: el arma baja y gira
    if (reloadFrac >= 0) {
      const d = Math.sin(Math.PI * reloadFrac);
      py -= 0.1 * d;
      rx -= 0.45 * d;
      rz += 0.5 * d;
    }

    // Al sacar el arma, sube desde abajo
    // Al sacar el arma: un pequeño "asomo" desde abajo, corto y suave (sin desaparecer)
    const e = easeOut(Math.min(Math.max(equipFrac * 1.6, 0), 1));
    py -= (1 - e) * 0.09;
    rx -= (1 - e) * 0.25;

    // Tajo cuerpo a cuerpo (alterna lado)
    if (this.meleeT < 1) {
      this.meleeT = Math.min(this.meleeT + dt / 0.32, 1);
      const s = Math.sin(Math.PI * easeOut(this.meleeT));
      px -= 0.12 * s;
      pz -= 0.15 * s;
      ry += 0.9 * s * this.meleeSide;
      rx -= 0.35 * s;
      rz -= 0.6 * s * this.meleeSide;
    }

    this.holder.position.set(px, py, pz);
    this.holder.rotation.set(rx, ry, rz);

    this.flashTimer -= dt;
    if (u.flash) u.flash.visible = this.flashTimer > 0;
  }
}
