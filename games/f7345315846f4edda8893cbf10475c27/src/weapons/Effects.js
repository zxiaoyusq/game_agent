import * as THREE from 'three';

const TRACERS = 24;
const DECALS = 64;
const PARTICLES = 140;
const DECAL_LIFE = 8;

function decalTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(20,22,28,0.95)');
  grad.addColorStop(0.45, 'rgba(30,32,40,0.7)');
  grad.addColorStop(1, 'rgba(30,32,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

function softTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const _up = new THREE.Vector3(0, 1, 0);
const _tmp = new THREE.Vector3();

// Efectos: trazadores, marcas de bala, partículas y nubecitas de polvo, con pools fijos (sin crear objetos al vuelo).
export class Effects {
  constructor(scene) {
    this.scene = scene;

    // Trazadores: caja estirada de A a B
    const tracerGeo = new THREE.BoxGeometry(0.02, 0.02, 1).translate(0, 0, 0.5);
    this.tracers = [];
    for (let i = 0; i < TRACERS; i++) {
      const mesh = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({
        color: '#fff0a0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0 });
    }
    this.tracerIdx = 0;

    // Marcas de impacto
    const decalGeo = new THREE.PlaneGeometry(0.14, 0.14);
    const decalTex = decalTexture();
    this.decals = [];
    for (let i = 0; i < DECALS; i++) {
      const mesh = new THREE.Mesh(decalGeo, new THREE.MeshBasicMaterial({
        map: decalTex, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4,
      }));
      mesh.visible = false;
      scene.add(mesh);
      this.decals.push({ mesh, life: 0 });
    }
    this.decalIdx = 0;

    // Partículas (polvo gris y chispas)
    const pGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    this.dustMat = new THREE.MeshBasicMaterial({ color: '#9aa3ad' });
    this.sparkMat = new THREE.MeshBasicMaterial({ color: '#ffe27a' });
    this.headMat = new THREE.MeshBasicMaterial({ color: '#ff5a4f' });
    this.particles = [];
    for (let i = 0; i < PARTICLES; i++) {
      const mesh = new THREE.Mesh(pGeo, this.dustMat);
      mesh.visible = false;
      scene.add(mesh);
      this.particles.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1 });
    }
    this.particleIdx = 0;

    // Nubecitas de polvo (al deslizarse y al aterrizar fuerte)
    const soft = softTexture();
    this.puffs = [];
    for (let i = 0; i < 80; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: '#c9ced6', transparent: true, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      this.puffs.push({ sprite: sp, life: 0, maxLife: 1, grow: 1, size: 1 });
    }
    this.puffIdx = 0;
  }

  puff(pos, size, life, grow = 1) {
    const p = this.puffs[this.puffIdx];
    this.puffIdx = (this.puffIdx + 1) % this.puffs.length;
    p.sprite.position.set(pos.x + (Math.random() - 0.5) * 0.6, pos.y + (Math.random() - 0.5) * 0.6, pos.z + (Math.random() - 0.5) * 0.6);
    p.sprite.scale.setScalar(size);
    p.size = size;
    p.grow = grow;
    p.life = p.maxLife = life;
    p.sprite.material.opacity = 0.7;
    p.sprite.visible = true;
  }

  tracer(from, to) {
    const t = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % TRACERS;
    const len = from.distanceTo(to);
    if (len < 0.5) return;
    t.mesh.position.copy(from);
    t.mesh.lookAt(to);
    t.mesh.scale.set(1, 1, len);
    t.mesh.material.opacity = 0.9;
    t.mesh.visible = true;
    t.life = 0.07;
  }

  impact(point, normal) {
    const d = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % DECALS;
    d.mesh.position.copy(point).addScaledVector(normal, 0.005);
    d.mesh.lookAt(_tmp.copy(point).add(normal));
    d.mesh.rotateZ(Math.random() * Math.PI);
    d.mesh.material.opacity = 1;
    d.mesh.visible = true;
    d.life = DECAL_LIFE;

    this.burst(point, normal, 6, this.dustMat, 3);
  }

  hitSparks(point, head) {
    this.burst(point, null, head ? 10 : 6, head ? this.headMat : this.sparkMat, 4);
  }

  burst(point, normal, count, material, speed) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIdx];
      this.particleIdx = (this.particleIdx + 1) % PARTICLES;
      p.mesh.material = material;
      p.mesh.position.copy(point);
      p.vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      if (normal) p.vel.add(normal).normalize();
      else p.vel.addScaledVector(_up, 0.5);
      p.vel.multiplyScalar(speed * (0.5 + Math.random()));
      p.maxLife = p.life = 0.35 + Math.random() * 0.25;
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
    }
  }

  update(dt) {
    for (const p of this.puffs) {
      if (!p.sprite.visible) continue;
      p.life -= dt;
      const t = 1 - p.life / p.maxLife;
      p.sprite.scale.setScalar(p.size * (1 + (p.grow - 1) * t));
      p.sprite.material.opacity = 0.7 * (1 - t);
      p.sprite.position.y += dt * 0.4;
      if (p.life <= 0) p.sprite.visible = false;
    }
    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.life -= dt;
      t.mesh.material.opacity = Math.max(t.life / 0.07, 0) * 0.9;
      if (t.life <= 0) t.mesh.visible = false;
    }
    for (const d of this.decals) {
      if (!d.mesh.visible) continue;
      d.life -= dt;
      if (d.life < 1) d.mesh.material.opacity = Math.max(d.life, 0);
      if (d.life <= 0) d.mesh.visible = false;
    }
    for (const p of this.particles) {
      if (!p.mesh.visible) continue;
      p.life -= dt;
      p.vel.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(Math.max(p.life / p.maxLife, 0.05));
      if (p.life <= 0) p.mesh.visible = false;
    }
  }
}
