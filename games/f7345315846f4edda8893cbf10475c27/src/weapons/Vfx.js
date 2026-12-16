import * as THREE from 'three';

// VFX: partículas en GPU (miles, baratas), ondas expansivas, destellos, grietas en el suelo y rayos con shader.
// Todo vive en el mundo y se actualiza con update(dt, camera). Lo usan las armas especiales.

const rand = (k = 1) => (Math.random() - 0.5) * 2 * k;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _z = new THREE.Vector3(0, 0, 1);
const _c = new THREE.Color();

// ---------- Texturas procedurales (canvas) ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Brillo redondo suave
const softTex = canvasTex(64, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
// Destello de 4 puntas
const starTex = canvasTex(64, (g, s) => {
  g.translate(s / 2, s / 2);
  const r = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.15, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  for (let i = 0; i < 2; i++) {
    g.rotate(Math.PI / 2 * i);
    g.beginPath(); g.moveTo(-s / 2, 0); g.lineTo(0, -s * 0.06); g.lineTo(s / 2, 0); g.lineTo(0, s * 0.06); g.fill();
  }
  g.beginPath(); g.arc(0, 0, s * 0.12, 0, Math.PI * 2); g.fill();
});
// Bocanada de humo: varios círculos difusos superpuestos
const smokeTex = canvasTex(128, (g, s) => {
  for (let i = 0; i < 14; i++) {
    const x = s / 2 + rand(s * 0.18), y = s / 2 + rand(s * 0.18), rr = s * (0.18 + Math.random() * 0.2);
    const r = g.createRadialGradient(x, y, 0, x, y, rr);
    r.addColorStop(0, 'rgba(255,255,255,0.32)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }
});

// ---------- Sistema de partículas (Points con shader) ----------
const PARTICLE_VS = /* glsl */ `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aRot;
  uniform float uScale;
  varying float vAlpha; varying vec3 vColor; varying float vRot;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(0.05, -mv.z);
    vAlpha = aAlpha; vColor = aColor; vRot = aRot;
  }`;
const PARTICLE_FS = /* glsl */ `
  uniform sampler2D uTex;
  varying float vAlpha; varying vec3 vColor; varying float vRot;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    vec4 t = texture2D(uTex, p);
    gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
    if (gl_FragColor.a < 0.004) discard;
  }`;

class Particles {
  constructor(scene, tex, blending, max) {
    this.max = max;
    this.n = 0;
    this.p = []; // datos de simulación
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 500 } },
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2;
    scene.add(this.points);
  }

  // o: { pos, vel, life, size:[a,b], color:[c0,c1], alpha:[a0,a1], drag, gravity, spin, attract:{to,force} }
  emit(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({
      pos: o.pos.clone(), vel: o.vel ? o.vel.clone() : new THREE.Vector3(), t: 0, life: o.life ?? 0.6,
      s0: o.size?.[0] ?? 0.3, s1: o.size?.[1] ?? 0, c0: _c.set(o.color?.[0] ?? '#ffffff').clone(), c1: _c.set(o.color?.[1] ?? o.color?.[0] ?? '#ffffff').clone(),
      a0: o.alpha?.[0] ?? 1, a1: o.alpha?.[1] ?? 0, drag: o.drag ?? 1.5, grav: o.gravity ?? 0, rot: Math.random() * 6.28, spin: o.spin ?? rand(3),
      attract: o.attract ?? null, swirl: o.swirl ?? null,
    });
  }

  update(dt) {
    let j = 0;
    for (let i = 0; i < this.p.length; i++) {
      const q = this.p[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      if (q.attract) {
        // Atraídas a un punto (agujero negro, implosión del tiempo): espiral hacia dentro
        _v.subVectors(q.attract.to, q.pos);
        const d = Math.max(0.2, _v.length());
        q.vel.addScaledVector(_v.normalize(), q.attract.force * dt / Math.sqrt(d));
        if (q.swirl) q.vel.addScaledVector(_v.cross(q.swirl).normalize(), q.attract.force * 0.6 * dt / Math.sqrt(d));
        if (d < 0.35) { q.t = q.life; continue; }
      }
      q.vel.multiplyScalar(Math.exp(-q.drag * dt));
      q.vel.y -= q.grav * dt;
      q.pos.addScaledVector(q.vel, dt);
      q.rot += q.spin * dt;
      this.p[j++] = q;
    }
    this.p.length = j;
    const n = Math.min(this.p.length, this.max);
    for (let i = 0; i < n; i++) {
      const q = this.p[i], k = q.t / q.life;
      this.pos[i * 3] = q.pos.x; this.pos[i * 3 + 1] = q.pos.y; this.pos[i * 3 + 2] = q.pos.z;
      _c.copy(q.c0).lerp(q.c1, k);
      this.col[i * 3] = _c.r; this.col[i * 3 + 1] = _c.g; this.col[i * 3 + 2] = _c.b;
      this.size[i] = q.s0 + (q.s1 - q.s0) * k;
      // Aparece rápido y se apaga suave
      this.alpha[i] = (q.a0 + (q.a1 - q.a0) * k) * Math.min(1, q.t / 0.05);
      this.rot[i] = q.rot;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of ['position', 'aColor', 'aSize', 'aAlpha', 'aRot']) g.attributes[a].needsUpdate = true;
  }
}

// ---------- Onda expansiva (anillo con borde suave, en el plano de la normal) ----------
const SHOCK_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uK; uniform float uThick; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float ring = smoothstep(1.0 - uThick, 1.0 - uThick * 0.35, r) * (1.0 - smoothstep(0.97, 1.0, r));
    float inner = (1.0 - smoothstep(0.0, 1.0, r)) * 0.18;
    gl_FragColor = vec4(uColor, (ring + inner) * (1.0 - uK) * (1.0 - uK));
  }`;
const UV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// ---------- Rayo de energía (tubo con ruido que avanza) ----------
// uGrow: el ancho crece con la distancia a la cámara (si no, de lejos el rayo es un hilo y no parece potente)
const BEAM_VS = /* glsl */ `
  uniform float uGrow; uniform float uMinW; varying vec2 vUv;
  void main() {
    vUv = uv;
    // Ancho en pantalla: se extruye perpendicular a la dirección del rayo EN PANTALLA.
    // (En 3D, mirando a lo largo del rayo al disparar, cualquier plano se ve de canto y queda un hilo.)
    vec4 c = modelMatrix * vec4(0.0, 0.0, position.z, 1.0);
    vec3 axis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    float width = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
    float k = 1.0 + distance(c.xyz, cameraPosition) * uGrow;
    vec4 c0 = projectionMatrix * viewMatrix * c;
    vec4 c1 = projectionMatrix * viewMatrix * vec4(c.xyz + axis * 0.5, 1.0);
    float asp = projectionMatrix[1][1] / projectionMatrix[0][0];
    vec2 d = (c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3)) * vec2(asp, 1.0);
    d = length(d) < 1e-5 ? vec2(1.0, 0.0) : normalize(d);
    vec2 perp = vec2(-d.y, d.x);
    perp.x /= asp;
    float across = position.x + position.y;
    // tamaño en pantalla de "width" metros a esa distancia, con un mínimo para que de lejos no sea un hilo
    float wN = max(width * k * projectionMatrix[1][1] / max(c0.w, 0.05), uMinW * width);
    c0.xy += perp * across * wN * c0.w;
    gl_Position = c0;
  }`;
const BEAM_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uLen; uniform float uCore; uniform float uFlow; uniform float uOpacity; varying vec2 vUv;
  float h(float n) { return fract(sin(n) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = h(i.x + i.y * 57.0), b = h(i.x + 1.0 + i.y * 57.0), c = h(i.x + (i.y + 1.0) * 57.0), d = h(i.x + 1.0 + (i.y + 1.0) * 57.0);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0; // 0 en el centro del tubo, 1 en el borde
    float along = vUv.y * uLen;
    float n = noise(vec2(along * 3.0 - uTime * uFlow, vUv.x * 6.0 + uTime * 2.0)) * 0.6 + noise(vec2(along * 9.0 - uTime * uFlow * 1.7, vUv.x * 12.0)) * 0.4;
    float core = pow(1.0 - across, 6.0) * uCore;
    float body = pow(1.0 - across, 1.6) * (0.45 + 0.55 * n);
    // Fundido en los extremos
    float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(0.0, 0.03, 1.0 - vUv.y);
  #ifdef SOLID
    // Capa de color "sólido" (mezcla normal): se ve saturado aunque el fondo sea claro
    vec3 col = mix(uColor, vec3(1.0), clamp(core, 0.0, 1.0));
    float solidBody = pow(1.0 - across, 0.55) * (0.75 + 0.25 * n);
    gl_FragColor = vec4(col, clamp(solidBody + core, 0.0, 1.0) * ends * uOpacity);
  #else
    vec3 col = uColor * body + vec3(1.0) * core;
    gl_FragColor = vec4(col, (body + core) * ends);
  #endif
  }`;

// Grietas procedurales (canvas): ramas que salen del centro, con núcleo brillante
function crackTexture() {
  return canvasTex(512, (g, s) => {
    const c = s / 2;
    const branch = (x, y, ang, len, w, depth) => {
      let px = x, py = y;
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        ang += rand(0.45);
        const nx = px + Math.cos(ang) * len / steps, ny = py + Math.sin(ang) * len / steps;
        const ww = w * (1 - i / steps * 0.7);
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(25,18,14,0.95)'; g.lineWidth = ww * 2.4; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        g.strokeStyle = 'rgba(255,180,90,0.95)'; g.lineWidth = ww * 0.7; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        if (depth > 0 && Math.random() < 0.28) branch(nx, ny, ang + rand(1.2), len * 0.5, ww * 0.7, depth - 1);
        px = nx; py = ny;
      }
    };
    const n = 7 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) branch(c, c, (i / n) * Math.PI * 2 + rand(0.3), s * (0.32 + Math.random() * 0.16), 7, 2);
    // Centro hundido
    const r = g.createRadialGradient(c, c, 0, c, c, s * 0.14);
    r.addColorStop(0, 'rgba(30,20,15,0.9)'); r.addColorStop(1, 'rgba(30,20,15,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
}

export class Vfx {
  constructor(scene) {
    this.scene = scene;
    this.add = new Particles(scene, softTex, THREE.AdditiveBlending, 2600); // chispas, brillos
    this.sparkle = new Particles(scene, starTex, THREE.AdditiveBlending, 600); // destellos de estrella
    this.smoke = new Particles(scene, smokeTex, THREE.NormalBlending, 1400); // humo, polvo, gas
    this.anims = []; // objetos con animación propia: { obj, t, life, step(k, dt, t) }
    this.crackTexs = [crackTexture(), crackTexture(), crackTexture()];
    this.t = 0;
  }

  // ---------- Atajos de partículas ----------
  burst(pos, { count = 12, speed = 4, dir = null, cone = 1, life = 0.6, size = [0.25, 0], color = ['#ffffff'], alpha = [1, 0], drag = 2, gravity = 0, kind = 'add', spin, up = 0 } = {}) {
    const sys = this[kind];
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(rand(), rand(), rand()).normalize();
      if (dir) v.lerp(dir, 1 - cone).normalize();
      v.multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      v.y += up;
      sys.emit({ pos, vel: v, life: life * (0.6 + Math.random() * 0.6), size: [size[0] * (0.6 + Math.random() * 0.8), size[1]], color, alpha, drag, gravity, spin });
    }
  }

  flash(pos, { size = 2, color = '#ffffff', life = 0.18 } = {}) {
    this.add.emit({ pos, life, size: [size, size * 1.4], color: [color], alpha: [1, 0], drag: 0, spin: 0 });
  }

  // Onda expansiva en el plano perpendicular a normal (por defecto, horizontal en el suelo)
  shockwave(pos, { normal = new THREE.Vector3(0, 1, 0), radius = 4, life = 0.5, color = '#ffffff', thick = 0.35, additive = true } = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uK: { value: 0 }, uThick: { value: thick } },
      vertexShader: UV_VS, fragmentShader: SHOCK_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.position.copy(pos).addScaledVector(normal, 0.05);
    m.quaternion.setFromUnitVectors(_z, normal);
    m.renderOrder = 4;
    this.scene.add(m);
    this.anims.push({ obj: m, t: 0, life, step: (k) => { const e = 1 - (1 - k) ** 3; m.scale.setScalar(Math.max(0.01, radius * e)); mat.uniforms.uK.value = k; } });
    return m;
  }

  // Grietas brillantes en el suelo que se enfrían y desaparecen
  crack(pos, { normal = new THREE.Vector3(0, 1, 0), radius = 3, life = 4 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ map: this.crackTexs[Math.floor(Math.random() * this.crackTexs.length)], transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, color: '#ffffff' });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.position.copy(pos).addScaledVector(normal, 0.03);
    m.quaternion.setFromUnitVectors(_z, normal);
    m.rotateZ(Math.random() * 6.28);
    m.renderOrder = 1;
    this.scene.add(m);
    this.anims.push({ obj: m, t: 0, life, step: (k) => {
      // Se abre de golpe; el brillo naranja se enfría a oscuro y al final se desvanece
      const open = Math.min(1, k * life / 0.12);
      m.scale.setScalar(radius * (0.4 + 0.6 * (1 - (1 - open) ** 3)));
      mat.color.setRGB(1, 1 - k * 0.6, 1 - k * 0.8).multiplyScalar(1 - k * 0.5);
      mat.opacity = k > 0.75 ? (1 - k) / 0.25 : 1;
    } });
  }

  // Rayo: devuelve un objeto con set(from, to, width) que se llama cada frame mientras dura
  // solid: mezcla normal en vez de aditiva (color saturado que no se lava contra el cielo)
  beam({ color = '#ff4fe0', core = 1.2, flow = 9, solid = false, opacity = 1, grow = 0, minW = 0 } = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uLen: { value: 1 }, uCore: { value: core }, uFlow: { value: flow }, uOpacity: { value: opacity }, uGrow: { value: grow }, uMinW: { value: minW } },
      vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending, defines: solid ? { SOLID: '' } : {},
    });
    // Dos planos cruzados a lo largo del rayo (se ve igual desde cualquier lado)
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const g = new THREE.Group();
    const a = new THREE.Mesh(geo, mat), b = new THREE.Mesh(geo, mat);
    b.rotation.z = Math.PI / 2;
    b.visible = false; // el sombreador ya pone el plano de cara a la cámara: con uno basta
    g.add(a, b);
    g.renderOrder = 4;
    g.visible = false;
    this.scene.add(g);
    const self = this;
    return {
      group: g, mat,
      set(from, to, width = 0.12) {
        g.visible = true;
        g.position.copy(from);
        const len = from.distanceTo(to);
        g.quaternion.setFromUnitVectors(_z, _v.subVectors(to, from).normalize());
        g.scale.set(width, width, len);
        mat.uniforms.uLen.value = len;
        mat.uniforms.uTime.value = self.t;
      },
      hide() { g.visible = false; },
      dispose() { self.scene.remove(g); mat.dispose(); },
    };
  }

  // Animación genérica de un objeto ya añadido a la escena; step(k, dt) devuelve false para cortar antes
  animate(obj, life, step, { remove = true } = {}) {
    this.anims.push({ obj, t: 0, life, step, remove });
  }

  update(dt, camera, renderer) {
    if (renderer) { this.res ??= new THREE.Vector2(); renderer.getDrawingBufferSize(this.res); }
    this.t += dt;
    if (camera && renderer) {
      // Tamaño de las partículas en píxeles: alto del lienzo / (2·tan(fov/2))
      const h = renderer.getDrawingBufferSize(_v).y;
      const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      for (const s of [this.add, this.sparkle, this.smoke]) s.mat.uniforms.uScale.value = scale;
    }
    this.add.update(dt); this.sparkle.update(dt); this.smoke.update(dt);
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.life);
      const keep = a.step(k, dt, a.t);
      if (k >= 1 || keep === false) {
        if (a.remove !== false) { this.scene.remove(a.obj); a.obj.traverse?.((o) => { o.geometry?.dispose(); }); }
        this.anims.splice(i, 1);
      }
    }
  }
}
