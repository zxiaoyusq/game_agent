import * as THREE from 'three';

// Manchas de pintura que dejan los personajes al morir (se quedan toda la partida).
// Todas las manchas son UNA malla instanciada: una sola llamada de dibujo aunque haya cientos.
const MAX = 1200;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Color();
const _ray = new THREE.Ray();
const Z = new THREE.Vector3(0, 0, 1);

// Mancha irregular con gotas alrededor (blanca: el color va por instancia)
function splatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  g.fillStyle = '#fff';
  g.beginPath();
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 62 + Math.random() * 26 + (i % 3 === 0 ? 18 : 0);
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  // Chorretones y gotas
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 30;
    g.beginPath();
    g.ellipse(Math.cos(a) * d, Math.sin(a) * d, 6 + Math.random() * 12, 5 + Math.random() * 9, a, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 6 + Math.random() * 8;
    g.strokeStyle = '#fff';
    g.beginPath(); g.moveTo(Math.cos(a) * 60, Math.sin(a) * 60); g.lineTo(Math.cos(a) * (d - 8), Math.sin(a) * (d - 8)); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Paint {
  constructor(scene, world, effects) {
    this.world = world;
    this.effects = effects;
    const mat = new THREE.MeshLambertMaterial({
      map: splatTexture(), transparent: true, depthWrite: false, alphaTest: 0.05,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // El atributo de color desde el principio: si aparece con la primera mancha, el shader cambia
    // y se recompila en mitad de la partida (tirón)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.next = 0;
    this.drops = new Map(); // color -> material de las gotas que salen volando
  }

  // Una mancha sobre la superficie (point, normal)
  stamp(point, normal, color, size) {
    _q.setFromUnitVectors(Z, normal);
    _q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.random() * Math.PI * 2));
    _p.copy(point).addScaledVector(normal, 0.012 + (this.next % 7) * 0.0015); // un poco separadas (sin parpadeos)
    _s.set(size, size * (0.8 + Math.random() * 0.4), 1);
    _m.compose(_p, _q, _s);
    const i = this.next % MAX;
    this.mesh.setMatrixAt(i, _m);
    this.mesh.setColorAt(i, _c.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.1));
    this.next++;
    this.mesh.count = Math.min(this.next, MAX);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  // Salpicadura pequeña al recibir un golpe: unas gotas salen hacia donde iba el golpe (y hacia abajo)
  // y manchan el suelo/la pared de detrás un instante después (cuando "llegan")
  spray(point, dir, color, amount = 1) {
    if (!this.drops.has(color)) this.drops.set(color, new THREE.MeshBasicMaterial({ color }));
    this.effects.burst(point, null, Math.round(3 + amount * 5), this.drops.get(color), 4 + amount * 3);
    const n = Math.round(1 + amount * 3);
    for (let i = 0; i < n; i++) {
      _d.copy(dir).setY(0).normalize().multiplyScalar(0.6 + Math.random() * 0.8)
        .add(_n.set(Math.random() - 0.5, -0.8 - Math.random() * 0.8, Math.random() - 0.5)).normalize();
      _ray.origin.copy(point);
      _ray.direction.copy(_d);
      const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (!hit || hit.distance > 5) continue;
      const nrm = hit.face.normal.clone();
      if (nrm.dot(_d) > 0) nrm.negate();
      const at = hit.point.clone(), size = 0.12 + Math.random() * 0.22 * amount;
      setTimeout(() => this.stamp(at, nrm, color, size), 120 + hit.distance * 90);
    }
  }

  // ¡SPLASH! Pinta lo que hay alrededor de 'center' (suelo, paredes...) y lanza gotas
  splat(center, color, power = 1) {
    const rays = Math.round(16 * power);
    for (let i = 0; i < rays; i++) {
      // Más hacia abajo y los lados que hacia arriba
      _d.set(Math.random() * 2 - 1, -0.35 - Math.random() * 0.9, Math.random() * 2 - 1).normalize();
      if (i < 3) _d.set(Math.random() * 0.3 - 0.15, -1, Math.random() * 0.3 - 0.15).normalize();
      _ray.origin.copy(center);
      _ray.direction.copy(_d);
      const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (!hit || hit.distance > 4.5 * power) continue;
      _n.copy(hit.face.normal);
      if (_n.dot(_d) > 0) _n.negate();
      const near = 1 - hit.distance / (4.6 * power);
      this.stamp(hit.point, _n, color, (0.5 + Math.random() * 0.9 + near * 1.1) * power);
    }
    // Gotas que salen disparadas
    if (!this.drops.has(color)) this.drops.set(color, new THREE.MeshBasicMaterial({ color }));
    this.effects.burst(center, null, 28, this.drops.get(color), 9);
  }
}
