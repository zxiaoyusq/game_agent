import * as THREE from 'three';
import { CAMERA, THEME } from './config.js';

// Renderer, escena, cámara en primera persona e iluminación (misma configuración que Rivals).
export class Engine {
  constructor(container) {
    // Móvil / tablet / pantalla táctil: ajustes más ligeros desde el principio
    this.mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.mobile, powerPreference: 'high-performance' });
    // Resolución interna: como mucho 1,5× (2× en pantallas 4K/retina multiplica por 4 los píxeles a pintar);
    // luego se ajusta sola según los FPS (adaptQuality)
    this.maxScale = this.mobile ? 1.25 : 1.5;
    this.minScale = this.mobile ? 0.6 : 0.75;
    this.scale = Math.min(window.devicePixelRatio, this.maxScale);
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    // PCF normal (no "Soft"): casi igual de bonito y bastante más barato
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.autoClear = false; // el arma se dibuja encima del mundo
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(THEME.sky);
    this.scene.fog = new THREE.Fog(THEME.fog, THEME.fogNear, THEME.fogFar);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.baseFov, window.innerWidth / window.innerHeight, CAMERA.near, CAMERA.far,
    );
    this.camera.rotation.order = 'YXZ';

    this.setupLights();

    this.onResize = null;
    window.addEventListener('resize', () => this.resize());
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight(THEME.hemiSky, THEME.hemiGround, THEME.hemiIntensity);
    this.scene.add(this.hemi);

    const sun = new THREE.DirectionalLight(THEME.sun, THEME.sunIntensity);
    sun.position.set(22, 38, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.mobile ? 1024 : 2048, this.mobile ? 1024 : 2048);
    const s = sun.shadow.camera;
    s.left = -42; s.right = 42; s.top = 42; s.bottom = -42;
    s.near = 1; s.far = 110;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.sunOffset = sun.position.clone();
  }

  // La sombra cubre ~84 m y sigue al jugador en pasos de un píxel de la sombra: así ni tiembla
  // ni da saltos visibles (antes iba en pasos de 2 m y se notaban como tirones)
  followShadow(pos) {
    const c = this.sun.shadow.camera, step = (c.right - c.left) / this.sun.shadow.mapSize.x;
    const x = Math.round(pos.x / step) * step, z = Math.round(pos.z / step) * step;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + this.sunOffset.x, this.sunOffset.y, z + this.sunOffset.z);
  }

  // Al cambiar el tamaño de la ventana (o la barra del navegador en móvil) el lienzo se redimensiona justo antes
  // de dibujar: si se hace entre fotogramas, el navegador enseña un instante el lienzo vacío (parpadeo)
  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.sizeDirty = true;
    this.onResize?.();
  }

  applySize() {
    if (!this.sizeDirty) return;
    this.sizeDirty = false;
    const r = this.renderer, w = window.innerWidth, h = window.innerHeight;
    if (r.getPixelRatio() !== this.scale) r.setPixelRatio(this.scale);
    const cur = r.getSize(this._sz ??= new THREE.Vector2());
    if (cur.x !== w || cur.y !== h || r.domElement.width !== Math.floor(w * this.scale)) r.setSize(w, h);
  }

  // Calidad automática: si los fotogramas van lentos baja un poco la resolución interna; si sobra, la sube.
  // frameMs = tiempo real entre fotogramas. Cambia poco a poco y con calma (no a saltos).
  // workMs = lo que tardó la CPU en simular y mandar a dibujar. Sube por encima de la resolución de pantalla
  // (supermuestreo: bordes nítidos) si va sobrado; baja si los FPS caen. Tras bajar, tarda en volver a subir.
  adaptQuality(frameMs, workMs = frameMs) {
    this.qAvg = this.qAvg === undefined ? frameMs : this.qAvg * 0.95 + frameMs * 0.05;
    this.wAvg = this.wAvg === undefined ? workMs : this.wAvg * 0.95 + workMs * 0.05;
    this.qCool = (this.qCool ?? 120) - 1;
    this.qBan = Math.max(0, (this.qBan ?? 0) - frameMs / 1000);
    if (this.qCool > 0) return;
    const target = this.scale;
    // Techo: 1,5× (1,25× en móvil) y nunca más de ~4K de píxeles internos
    const cap = Math.min(this.maxScale, 3840 / Math.max(1, window.innerWidth) * 1.0, 2400 / Math.max(1, window.innerHeight));
    let next = target;
    // por debajo de ~52 FPS: baja; y cada vez que pasa, espera más antes de volver a probar (no oscila)
    if (this.qAvg > 19) { next = Math.max(this.minScale, target - 0.1); this.qDrops = (this.qDrops ?? 0) + 1; this.qBan = Math.min(90, 12 * this.qDrops); }
    else if (!this.qBan && this.qAvg < 17.5 && this.wAvg < 7 && target < cap) next = Math.min(cap, target + 0.05);
    if (next !== target) {
      this.scale = next;
      this.sizeDirty = true; // se aplica en render(), en el mismo fotograma que se dibuja (sin parpadeo)
      this.qCool = 90; // espera antes de volver a decidir
    } else this.qCool = 30;
  }

  // Mundo y, encima (sin que atraviese paredes), la escena del arma en primera persona
  render(overlay) {
    const r = this.renderer;
    this.applySize();
    r.clear();
    r.render(this.scene, this.camera);
    if (overlay) {
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
    }
  }
}
