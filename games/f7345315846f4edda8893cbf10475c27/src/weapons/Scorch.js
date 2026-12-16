import * as THREE from 'three';

// Marcas de quemado del láser: por donde pasa el rayo deja una línea de puntos chamuscados.
// Cada marca nace incandescente (naranja/blanco, aditivo) y se enfría a negro; el chamuscado oscuro se queda.
// Todo en dos InstancedMesh (una llamada de dibujo cada una), con un anillo de MAX marcas que se reutilizan.
const MAX = 600;
const COOL = 1.6; // segundos hasta enfriarse del todo

function radialTex(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const charTex = radialTex([[0, 'rgba(12,8,6,0.95)'], [0.45, 'rgba(25,16,10,0.75)'], [0.75, 'rgba(45,30,20,0.25)'], [1, 'rgba(0,0,0,0)']]);
const hotTex = radialTex([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _c = new THREE.Color();
const HOT = new THREE.Color('#fff2c0'), MID = new THREE.Color('#ff6a10'), COLD = new THREE.Color('#000000');

export class Scorch {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.char = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      map: charTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), MAX);
    this.hot = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      map: hotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }), MAX);
    for (const m of [this.char, this.hot]) {
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = 2;
      scene.add(m);
    }
    this.hot.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.age = new Float32Array(MAX).fill(99);
    this.next = 0;
    this.last = null; // última marca (para espaciarlas a lo largo del barrido)
  }

  // Llamar cada frame en el punto de impacto del rayo
  burn(point, normal) {
    if (this.last && this.last.distanceTo(point) < 0.05) return;
    // Barrido rápido: se rellena la línea entre el impacto anterior y este si es la misma superficie
    // (misma orientación y no muy lejos); si ha saltado a otra pared, empieza línea nueva
    const same = this.last && this.lastN && this.lastN.dot(normal) > 0.95 && this.last.distanceTo(point) < 8;
    const from = same ? this.last : point;
    const steps = Math.min(160, Math.max(1, Math.ceil(from.distanceTo(point) / 0.05)));
    for (let i = 1; i <= steps; i++) this.add(_p.lerpVectors(from, point, i / steps), normal);
    this.last = point.clone();
    this.lastN = normal.clone();
  }

  add(pos, normal) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    _q.setFromUnitVectors(_z, normal);
    _q.multiply(new THREE.Quaternion().setFromAxisAngle(_z, Math.random() * Math.PI * 2));
    const size = 0.16 + Math.random() * 0.08;
    _m.compose(_p.copy(pos).addScaledVector(normal, 0.01), _q, _s.set(size, size, 1));
    this.char.setMatrixAt(i, _m);
    _m.compose(_p.copy(pos).addScaledVector(normal, 0.015), _q, _s.set(size * 1.25, size * 1.25, 1));
    this.hot.setMatrixAt(i, _m);
    this.age[i] = 0;
    this.char.count = this.hot.count = Math.max(this.char.count, i + 1);
    this.char.instanceMatrix.needsUpdate = this.hot.instanceMatrix.needsUpdate = true;
  }

  // Una marca suelta (agujero de bala que se queda al rojo un momento), sin unirla a la línea del láser
  spot(point, normal, size = 0.1) {
    const keep = this.last;
    this.add(point, normal);
    const i = (this.next + MAX - 1) % MAX;
    _q.setFromUnitVectors(_z, normal);
    _m.compose(_p.copy(point).addScaledVector(normal, 0.015), _q, _s.set(size, size, 1));
    this.hot.setMatrixAt(i, _m);
    _m.compose(_p.copy(point).addScaledVector(normal, 0.01), _q, _s.set(size * 0.6, size * 0.6, 1));
    this.char.setMatrixAt(i, _m);
    this.last = keep;
  }

  // Rozadura (derrape, bola de bolos): solo la marca oscura, sin estar al rojo
  scuff(point, normal, size = 0.25, key = 'scuff') {
    const last = this[key];
    if (last && last.distanceTo(point) < size * 0.4) return;
    this.add(point, normal);
    const i = (this.next + MAX - 1) % MAX;
    this.age[i] = COOL + 1; // ya frío (invisible el brillo)
    this.hot.setColorAt(i, _c.setRGB(0, 0, 0));
    this.hot.instanceColor.needsUpdate = true;
    _q.setFromUnitVectors(_z, normal).multiply(new THREE.Quaternion().setFromAxisAngle(_z, Math.random() * 6.28));
    _m.compose(_p.copy(point).addScaledVector(normal, 0.01), _q, _s.set(size, size * 0.8, 1));
    this.char.setMatrixAt(i, _m);
    this[key] = point.clone();
  }

  // Cráter chamuscado de una explosión: mancha grande al rojo que se enfría
  crater(point, normal, size = 2) {
    this.add(point, normal);
    const i = (this.next + MAX - 1) % MAX;
    _q.setFromUnitVectors(_z, normal).multiply(new THREE.Quaternion().setFromAxisAngle(_z, Math.random() * 6.28));
    _m.compose(_p.copy(point).addScaledVector(normal, 0.012), _q, _s.set(size, size, 1));
    this.char.setMatrixAt(i, _m);
    _m.compose(_p.copy(point).addScaledVector(normal, 0.02), _q, _s.set(size * 0.7, size * 0.7, 1));
    this.hot.setMatrixAt(i, _m);
  }

  // Corta la línea (al dejar de disparar)
  lift() { this.last = null; }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.hot.count; i++) {
      if (this.age[i] > COOL) continue;
      this.age[i] += dt;
      const k = Math.min(1, this.age[i] / COOL);
      // blanco → naranja → negro (aditivo: negro = invisible, queda solo el chamuscado)
      if (k < 0.25) _c.copy(HOT).lerp(MID, k / 0.25);
      else _c.copy(MID).lerp(COLD, (k - 0.25) / 0.75).multiplyScalar(1 - (k - 0.25) * 0.3);
      this.hot.setColorAt(i, _c);
      any = true;
    }
    if (any) this.hot.instanceColor.needsUpdate = true;
  }
}
