import { t } from '../system/i18n/index.js';
import * as THREE from 'three';

// Interruptor del Laboratorio: un panel con un botón gordo. Acércate y pulsa E para que los muñecos
// reciban daño o no (sin daño siguen reaccionando a los golpes, saliendo volando, etc.).
export class LabSwitch {
  constructor(scene, position, yaw, { onToggle } = {}) {
    this.on = true;
    this.onToggle = onToggle;
    this.press = 0;
    const g = (this.group = new THREE.Group());
    g.position.copy(position);
    g.rotation.y = yaw;
    g.scale.setScalar(1.35);

    const dark = new THREE.MeshStandardMaterial({ color: '#2b2f38', roughness: 0.6, metalness: 0.2 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), dark);
    post.position.y = 0.52;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.08, 20), dark);
    base.position.y = 0.04;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.14), new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.5 }));
    panel.position.set(0, 1.25, 0);
    panel.rotation.x = -0.35;
    g.add(post, base, panel);

    // Cartel con el estado (textura de canvas)
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256; this.canvas.height = 96;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true }));
    label.position.set(-0.08, 0.13, 0.072);
    panel.add(label);

    // Botón gordo que se hunde al pulsarlo y brilla verde (daño) o rojo (sin daño)
    this.btnMat = new THREE.MeshStandardMaterial({ color: '#33e06a', emissive: '#1fbf4f', emissiveIntensity: 0.8, roughness: 0.3 });
    this.btn = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.09, 24), this.btnMat);
    this.btn.rotation.x = Math.PI / 2;
    this.btn.position.set(0.28, -0.1, 0.1);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 24), dark);
    ring.position.set(0.28, -0.1, 0.075);
    panel.add(this.btn, ring);
    this.light = new THREE.PointLight('#33e06a', 1.2, 3);
    this.light.position.set(0, 1.5, 0.4);
    g.add(this.light);
    for (const m of [post, base, panel]) { m.castShadow = true; m.receiveShadow = true; }
    scene.add(g);

    // Aviso en pantalla cuando estás cerca
    this.prompt = document.createElement('div');
    this.prompt.style.cssText = 'position:fixed;left:50%;top:62%;transform:translateX(-50%);padding:6px 14px;border-radius:8px;' +
      'background:rgba(0,0,0,0.55);color:#fff;font:600 15px system-ui,sans-serif;pointer-events:none;display:none;z-index:20';
    document.body.appendChild(this.prompt);
    this.draw();
  }

  draw() {
    const c = this.canvas.getContext('2d');
    c.clearRect(0, 0, 256, 96);
    c.fillStyle = '#1d1f26';
    c.beginPath(); c.roundRect(4, 4, 248, 88, 14); c.fill();
    c.fillStyle = this.on ? '#5dff8a' : '#ff5a5a';
    c.font = 'bold 40px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(this.on ? t('lab.dmgOn') : t('lab.dmgOff'), 128, 50);
    this.tex.needsUpdate = true;
    const col = this.on ? '#33e06a' : '#ff4040';
    this.btnMat.color.set(col); this.btnMat.emissive.set(col);
    this.light.color.set(col);
  }

  toggle() {
    this.on = !this.on;
    this.press = 1;
    this.draw();
    this.onToggle?.(this.on);
  }

  update(dt, player, input, active = true) {
    this.press = Math.max(0, this.press - dt * 4);
    this.btn.position.z = 0.1 - Math.sin(this.press * Math.PI) * 0.05;
    this.btnMat.emissiveIntensity = 0.7 + Math.sin(performance.now() * 0.004) * 0.25;
    const near = active && player.alive && player.position.distanceTo(this.group.position) < 3.2;
    this.prompt.style.display = near ? 'block' : 'none';
    const touch = document.body.classList.contains('touch');
    if (near) this.prompt.textContent = `${touch ? '' : '[E] '}${this.on ? t('lab.hintOn') : t('lab.hintOff')}`;
    // En móvil es un botón que se toca
    if (touch && !this.tapReady) {
      this.tapReady = true;
      Object.assign(this.prompt.style, { pointerEvents: 'auto', zIndex: 33, top: 'auto', bottom: '120px', padding: '8px 14px', cursor: 'pointer', border: '2px solid #ffd23c' });
      this.prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.toggle(); });
    }
    if (near && input.justPressed?.has('KeyE')) this.toggle();
  }
}
