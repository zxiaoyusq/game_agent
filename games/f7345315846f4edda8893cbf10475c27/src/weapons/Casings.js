import * as THREE from 'three';

// Casquillos: cada disparo escupe uno a la derecha del arma, gira en el aire, rebota en el suelo
// (cada vez menos), rueda un poco y se queda ahí un rato antes de hundirse. Física de verdad y barata:
// todos en una InstancedMesh (una sola llamada de dibujo), con un anillo de MAX casquillos.
const MAX = 90;
const LIFE = 6;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3();
const _ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));

export class Casings {
  // opts: { geo, material, max } (por defecto, casquillos de latón)
  constructor(scene, world, sound, opts = {}) {
    Object.assign(this, { world, sound });
    this.max = opts.max ?? MAX;
    const geo = opts.geo ?? new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8).rotateZ(Math.PI / 2);
    const mat = opts.material ?? new THREE.MeshStandardMaterial({ color: '#d9a640', metalness: 0.6, roughness: 0.3, emissive: '#3a2400' });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = false; // son diminutos: su sombra no se ve y costaría otra pasada
    scene.add(this.mesh);
    this.items = Array.from({ length: this.max }, () => ({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), t: 0, bounces: 0 }));
    this.next = 0;
  }

  // pos: dónde sale (junto al arma) · right/up: ejes de la cámara · inherit: velocidad del tirador
  eject(pos, right, up, inherit, size = 1) {
    const c = this.items[this.next];
    this.next = (this.next + 1) % this.max;
    c.alive = true; c.t = 0; c.bounces = 0; c.size = size; c.settled = false; c.ground = -Infinity;
    c.pos.copy(pos);
    c.vel.copy(right).multiplyScalar(2.2 + Math.random() * 1.2).addScaledVector(up, 1.6 + Math.random() * 0.8).add(inherit);
    this.lastItem = c;
    c.q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    c.w.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30);
    this.mesh.count = Math.max(this.mesh.count, this.items.indexOf(c) + 1);
  }

  // Lluvia de trozos (metralla, cascotes) que salen de 'at' en todas direcciones y rebotan
  burst(at, count = 10, speed = 9, size = 1) {
    for (let i = 0; i < count; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
      this.eject(at, dir, new THREE.Vector3(0, 1, 0), new THREE.Vector3(), size * (0.6 + Math.random() * 0.8));
      this.lastItem.vel.copy(dir).multiplyScalar(speed * (0.4 + Math.random() * 0.8)).setY(speed * (0.5 + Math.random() * 0.7));
    }
  }

  // Empujón radial instantáneo (explosión, mazo): los trozos del suelo saltan
  blast(at, radius, power) {
    for (let i = 0; i < this.mesh.count; i++) {
      const c = this.items[i];
      if (!c.alive) continue;
      _a.subVectors(c.pos, at);
      const d = _a.length();
      if (d > radius) continue;
      const f = power * (1 - d / radius);
      _a.setY(0).normalize().multiplyScalar(f).setY(f * 0.9 + 1);
      c.vel.add(_a);
      c.w.add(_a.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40));
      c.settled = false;
    }
  }

  // Fuerza continua hacia un punto (agujero negro) o en una dirección (viento): accel en m/s²
  pull(at, radius, accel, dt) {
    for (let i = 0; i < this.mesh.count; i++) {
      const c = this.items[i];
      if (!c.alive) continue;
      _a.subVectors(at, c.pos);
      const d = _a.length();
      if (d > radius || d < 0.3) { if (d < 0.3) c.t = Math.max(c.t, 99); continue; } // tragado: desaparece
      c.vel.addScaledVector(_a.normalize(), accel * (1.2 - d / radius) * dt);
      c.vel.y += 14 * dt; // casi sin peso mientras lo atrae
      c.settled = false;
    }
  }

  push(origin, dir, range, speed) {
    for (let i = 0; i < this.mesh.count; i++) {
      const c = this.items[i];
      if (!c.alive) continue;
      _a.subVectors(c.pos, origin);
      const along = _a.dot(dir);
      if (along < 0 || along > range || _a.addScaledVector(dir, -along).length() > 1 + along * 0.35) continue;
      c.vel.addScaledVector(dir, speed * (1 - along / range)).setY(Math.max(c.vel.y, 2));
      c.settled = false;
    }
  }

  update(dt) {
    if (!this.mesh.count) return;
    for (let i = 0; i < this.mesh.count; i++) {
      const c = this.items[i];
      if (!c.alive) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); continue; }
      c.t += dt;
      // Quieto en el suelo: no se calcula nada (solo se hunde al final de su vida)
      const resting = c.settled && c.vel.x * c.vel.x + c.vel.z * c.vel.z < 0.01 && c.w.lengthSq() < 0.05;
      if (resting && c.t < LIFE - 0.6) continue;
      if (!resting) c.vel.y -= 18 * dt;
      c.pos.addScaledVector(c.vel, dt);
      // Suelo justo debajo (rayo desde un poco por encima: así no "sube" a un tejado que tenga encima)
      if (!resting && (!c.settled || c.vel.y !== 0)) {
        _ray.origin.set(c.pos.x, c.pos.y + 0.25, c.pos.z);
        const hit = this.world.bvh?.raycastFirst(_ray, THREE.DoubleSide);
        c.ground = hit && hit.distance < 6 ? hit.point.y : -Infinity;
      }
      const g = c.ground;
      if (c.pos.y < -200) c.alive = false;
      if (c.pos.y < g + 0.012) {
        c.pos.y = g + 0.012;
        if (c.vel.y < -0.8) {
          // Rebote metálico: pierde energía y cambia el giro
          if (c.bounces < 2 && c.vel.y < -2) this.sound?.tink?.(Math.min(1, -c.vel.y / 8));
          c.vel.y *= -0.38;
          c.vel.x *= 0.6; c.vel.z *= 0.6;
          c.w.multiplyScalar(0.5).add(_a.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12));
          c.bounces++;
        } else {
          // En el suelo: rueda frenando y se tumba
          c.vel.y = 0;
          c.settled = true;
          c.vel.x *= Math.exp(-4 * dt); c.vel.z *= Math.exp(-4 * dt);
          c.w.multiplyScalar(Math.exp(-5 * dt));
        }
      }
      const wl = c.w.length();
      if (wl > 1e-3) c.q.premultiply(_q.setFromAxisAngle(_a.copy(c.w).divideScalar(wl), wl * dt));
      // Al final se hunde en el suelo y desaparece
      const sink = Math.max(0, c.t - (LIFE - 0.6)) / 0.6;
      _s.setScalar(c.size * Math.max(0, 1 - sink));
      _m.compose(c.pos, c.q, _s);
      this.mesh.setMatrixAt(i, _m);
      if (c.t > LIFE) c.alive = false;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
