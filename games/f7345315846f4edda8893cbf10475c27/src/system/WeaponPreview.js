import * as THREE from 'three';
import { buildWeaponModel, templatesReady, whenRealModel } from '../weapons/models.js';

// Visor 3D del Arsenal (de Rivals Shooter, solo la parte de armas): el arma girando despacio
// y las miniaturas de las tarjetas. Tiene su propio lienzo WebGL.
// Pose base (de perfil, un poco girada) e inclinación extra de las armas blancas
const WEAPON_BASE = { x: 0.08, y: Math.PI / 2 + 0.28, z: -0.04 };
const WEAPON_TILT = { knife: 0.5, katana: 0.38 };

const isShown = (o) => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };

export class WeaponPreview {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#eef4ff', '#4a4a55', 1.7));
    const key = new THREE.DirectionalLight('#ffffff', 2.6);
    key.position.set(1.5, 3, 2.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#9fc4ff', 1.4);
    rim.position.set(-2, 1, -2);
    this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(26, 1.6, 0.01, 20);
    this.camera.position.set(0, 0, 2.6);
    this.camera.lookAt(0, 0, 0);
    this.t = 0;
    this.raf = 0;
  }

  setSize(w, h) {
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // Modelo del arma sin mangas ni guantes, centrado y a escala
  buildModel(weaponId) {
    const inner = buildWeaponModel(weaponId);
    inner.traverse((o) => { if (o.userData.role === 'sleeve' || o.userData.role === 'glove') o.visible = false; });
    const box = new THREE.Box3();
    inner.traverse((o) => { if (o.isMesh && isShown(o)) box.expandByObject(o); });
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    inner.position.sub(center);
    const holder = new THREE.Group();
    holder.add(inner);
    holder.scale.setScalar(1.9 / Math.max(size.x, size.y, size.z));
    holder.rotation.set(0.12, Math.PI / 2 + 0.35, -0.08);
    return holder;
  }

  // Arma girando en vivo
  showWeapon(weaponId) {
    this.shown = weaponId;
    if (this.root) this.scene.remove(this.root);
    const holder = this.model = this.buildModel(weaponId);
    // Grupo exterior: endereza en pantalla las armas que vienen inclinadas (cuchillo, katana)
    this.root = new THREE.Group();
    this.root.rotation.z = WEAPON_TILT[weaponId] ?? 0;
    this.root.add(holder);
    this.scene.add(this.root);
    holder.scale.setScalar(1);
    const measure = (yaw) => {
      holder.rotation.set(WEAPON_BASE.x, yaw, WEAPON_BASE.z);
      this.root.updateMatrixWorld(true);
      const b = new THREE.Box3();
      this.root.traverse((o) => { if (o.isMesh && isShown(o)) b.expandByObject(o); });
      return b;
    };
    // Giro con el que el arma queda más de perfil (menos profundidad hacia la cámara)
    let best = 0, bestZ = Infinity;
    for (let d = -1.5; d <= 1.5; d += 0.05) {
      const z = measure(Math.PI / 2 + d).getSize(new THREE.Vector3()).z;
      if (z < bestZ - 1e-4) { bestZ = z; best = d; }
    }
    this.yaw = Math.PI / 2 + best + 0.28;
    const box = measure(this.yaw);
    this.extent = box.getSize(new THREE.Vector3());
    this.center = box.getCenter(new THREE.Vector3());
    const { width, height } = this.renderer.getSize(new THREE.Vector2());
    this.fit(width || 400, height || 260);
  }

  // Encaja el arma: que ocupe como mucho el 74 % del ancho y el 60 % del alto visibles
  fit(w, h) {
    this.setSize(w, h);
    if (!this.extent) return;
    const visH = 2 * 2.6 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const visW = visH * this.camera.aspect;
    this.scale = Math.min((visW * 0.74) / this.extent.x, (visH * 0.6) / this.extent.y);
    this.model.scale.setScalar(this.scale);
  }

  step(dt) {
    this.t += dt;
    if (!this.model) return;
    // Balanceo suave: siempre de perfil, nunca de frente, y flotando un poco
    this.model.rotation.set(WEAPON_BASE.x + Math.sin(this.t * 0.7) * 0.04, this.yaw + Math.sin(this.t * 0.5) * 0.3, WEAPON_BASE.z);
    const c = this.center, f = this.scale ?? 1;
    this.root.position.set(-c.x * f, -c.y * f + Math.sin(this.t * 1.3) * 0.025, -c.z * f);
  }

  start() {
    this.stop();
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  // Imagen fija de un arma (de perfil): para las tarjetas
  snapshot(weaponId, w = 300, h = 190) {
    this.stop();
    this.setSize(w, h);
    if (this.root) { this.scene.remove(this.root); this.root = null; }
    const m = this.buildModel(weaponId);
    this.scene.add(m);
    // Que quepa entera en la foto (las armas en vertical, como el bate o la sartén, se salían)
    m.updateMatrixWorld(true);
    const box = new THREE.Box3();
    m.traverse((o) => { if (o.isMesh && isShown(o)) box.expandByObject(o); });
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const visH = 2 * 2.6 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), visW = visH * this.camera.aspect;
    const k = Math.min((visW * 0.86) / size.x, (visH * 0.82) / size.y);
    m.scale.multiplyScalar(k);
    m.position.sub(center.multiplyScalar(k));
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(m);
    return this.canvas.toDataURL('image/png');
  }
}

// Miniaturas: se generan una vez (cuando ya están los modelos de Blender) y se guardan en memoria
const cache = new Map();
const done = new Map(); // las ya hechas: se ponen al instante, sin un fotograma vacío
let snapper = null;
export function weaponThumb(weaponId) {
  if (!cache.has(weaponId)) {
    // La foto solo se hace con el modelo de verdad: si aún no ha llegado, se espera (nunca se guarda la caja provisional)
    cache.set(weaponId, whenRealModel(weaponId).then((ok) => {
      if (!ok) { cache.delete(weaponId); return ''; } // se reintentará la próxima vez que se pida
      snapper ??= new WeaponPreview();
      const url = snapper.snapshot(weaponId);
      done.set(weaponId, url);
      return url;
    }).catch(() => { cache.delete(weaponId); return ''; }));
  }
  return cache.get(weaponId);
}
export const weaponThumbNow = (weaponId) => done.get(weaponId) ?? '';
