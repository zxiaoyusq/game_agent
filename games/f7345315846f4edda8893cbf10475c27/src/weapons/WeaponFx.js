import * as THREE from 'three';

// Piezas visuales de las armas especiales: agujero negro, burbuja de chicle, bloque de hielo, escombros...
// Las usan Specials / SpecialsExtra / SpecialsNew junto con Vfx (partículas, ondas, grietas y rayos).

const rand = (k = 1) => (Math.random() - 0.5) * 2 * k;
const UV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const NOISE = /* glsl */ `
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1) * 0.3 + noise(p * 4.3) * 0.2; }`;

// ---------- Agujero negro ----------
// Núcleo negro con borde ardiente (fresnel), disco de acreción con bandas en espiral girando y halo de lente.
const FRESNEL_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
const CORE_FS = /* glsl */ `
  uniform vec3 uRim; uniform float uPow; varying vec3 vN; varying vec3 vV;
  void main() { float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), uPow);
    gl_FragColor = vec4(uRim * f * 2.2, 1.0); }`;
const DISK_FS = /* glsl */ `
  uniform float uTime; uniform float uK; uniform vec3 uHot; uniform vec3 uCold; varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
    if (r < 0.32 || r > 1.0) discard;
    float rr = (r - 0.32) / 0.68;
    // Bandas en espiral que giran más rápido por dentro
    float swirl = a + uTime * (3.5 / (0.25 + rr)) + rr * 7.0;
    float bands = fbm(vec2(swirl * 1.6, rr * 7.0 - uTime * 0.8));
    float glow = pow(1.0 - rr, 1.6) * (0.55 + 0.9 * bands);
    vec3 col = mix(uHot, uCold, smoothstep(0.0, 0.85, rr)) * glow;
    float edge = smoothstep(0.32, 0.38, r) * (1.0 - smoothstep(0.82, 1.0, r));
    gl_FragColor = vec4(col * 1.8, edge * glow * uK);
  }`;

export function makeBlackHole() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({
    uniforms: { uRim: { value: new THREE.Color('#ff9a3c') }, uPow: { value: 3.5 } }, vertexShader: FRESNEL_VS, fragmentShader: CORE_FS,
  }));
  const diskMat = (hot, cold) => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uHot: { value: new THREE.Color(hot) }, uCold: { value: new THREE.Color(cold) } },
    vertexShader: UV_VS, fragmentShader: DISK_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const disk = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), diskMat('#ffd27a', '#8a3cff'));
  disk.rotation.x = -Math.PI / 2 + 0.35;
  const disk2 = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), diskMat('#ff7ad9', '#3c6bff'));
  disk2.rotation.set(-Math.PI / 2 - 0.25, 0, 0.6);
  // Halo de lente (sprite grande y suave)
  const haloTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const r = x.createRadialGradient(64, 64, 20, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(0.55, 'rgba(255,255,255,0.15)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#b77cff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(halo, disk, disk2, core);
  g.scale.setScalar(0.01);
  return {
    group: g, core, disk, disk2, halo,
    // k: 0..1 de la fase de absorción; collapse: 0..1 al final (se comprime antes de estallar)
    update(t, k, collapse) {
      const grow = 1 - (1 - Math.min(1, k * 2.5)) ** 3;
      const size = grow * (1 - collapse * 0.92);
      g.scale.setScalar(Math.max(0.01, size * 1.4));
      core.scale.setScalar(0.7 + Math.sin(t * 22) * 0.03 + k * 0.25);
      for (const d of [disk, disk2]) { d.material.uniforms.uTime.value = t; d.material.uniforms.uK.value = Math.min(1, k * 3); }
      disk.scale.setScalar(3.2 + k * 1.6);
      disk2.scale.setScalar(2.4 + k * 1.2);
      halo.scale.setScalar(7 + k * 3 + Math.sin(t * 6) * 0.3);
      halo.material.opacity = 0.65 + collapse * 0.35;
      core.material.uniforms.uRim.value.setRGB(1, 0.6 - collapse * 0.3, 0.25 + collapse * 0.75);
    },
  };
}

// ---------- Burbuja de chicle iridiscente (película de jabón con colores que se mueven y ondula) ----------
const BUBBLE_VS = /* glsl */ `
  uniform float uTime; uniform float uWob; varying vec3 vN; varying vec3 vV;
  void main() {
    vec3 p = position + normal * (sin(position.y * 6.0 + uTime * 9.0) * 0.04 + sin(position.x * 7.0 - uTime * 7.0) * 0.03) * uWob;
    vec4 wp = modelMatrix * vec4(p, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
const BUBBLE_FS = /* glsl */ `
  uniform float uTime; uniform vec3 uTint; varying vec3 vN; varying vec3 vV;
  vec3 hue(float x) { return 0.5 + 0.5 * cos(6.2831 * (x + vec3(0.0, 0.33, 0.67))); }
  void main() {
    float ndv = max(0.0, dot(normalize(vN), normalize(vV)));
    float f = pow(1.0 - ndv, 2.2);
    vec3 film = hue(ndv * 2.4 + vN.y * 0.6 + uTime * 0.35);
    vec3 col = mix(uTint, film, 0.6) * (0.55 + f * 1.8);
    // Brillo especular falso (ventanita blanca arriba a la izquierda)
    vec3 n = normalize(vN);
    float spec = smoothstep(0.86, 0.97, dot(n, normalize(vec3(-0.45, 0.7, 0.55))));
    col += vec3(1.0) * (pow(1.0 - ndv, 6.0) * 0.7 + spec * 1.2);
    gl_FragColor = vec4(col, min(1.0, 0.32 + f * 0.75 + spec * 0.6));
  }`;
export function makeGumBubble() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uWob: { value: 1 }, uTint: { value: new THREE.Color('#ff5fb8') } },
    vertexShader: BUBBLE_VS, fragmentShader: BUBBLE_FS, transparent: true, depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), mat);
  m.renderOrder = 5;
  return m;
}

// Bala de chicle: bola rosa brillante con una espiral de colores
export function makeGumBall() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: '#ff4fa8', roughness: 0.18, emissive: '#ff2f8f', emissiveIntensity: 0.35 }));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.18, 8, 24), new THREE.MeshStandardMaterial({ color: '#7cf4ff', roughness: 0.2, emissive: '#3cd3ff', emissiveIntensity: 0.4 }));
  const stripe2 = stripe.clone(); stripe2.material = stripe.material.clone(); stripe2.material.color.set('#ffe14d'); stripe2.material.emissive.set('#ffb000');
  stripe.rotation.x = 1.1; stripe2.rotation.y = 1.2;
  g.add(ball, stripe, stripe2);
  return g;
}

// ---------- Hielo: cristal que crece envolviendo al muñeco y estalla en trozos ----------
const iceMatOuter = new THREE.MeshStandardMaterial({ color: '#b3ecff', transparent: true, opacity: 0.55, roughness: 0.04, metalness: 0, emissive: '#2a8fd6', emissiveIntensity: 0.3, depthWrite: false, side: THREE.DoubleSide, flatShading: true });
const iceMatCore = new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.22, depthWrite: false });
const shardGeo = new THREE.OctahedronGeometry(1, 0).scale(0.35, 1, 0.35);
const blockGeo = new THREE.IcosahedronGeometry(1, 0).scale(0.75, 1.15, 0.75);
// Grupo en coordenadas del personaje (pies en 0, altura ~2): bloque facetado + cristales alrededor
export function makeIceCrystal() {
  const g = new THREE.Group();
  const block = new THREE.Mesh(blockGeo, iceMatOuter);
  block.position.y = 1.0;
  const core = new THREE.Mesh(blockGeo, iceMatCore);
  core.position.y = 1.0; core.scale.setScalar(0.8);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(blockGeo), new THREE.LineBasicMaterial({ color: '#f2fdff', transparent: true, opacity: 0.7 }));
  edges.position.y = 1.0;
  g.add(block, core, edges);
  const shards = [];
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Mesh(shardGeo, iceMatOuter);
    const a = (i / 12) * Math.PI * 2 + rand(0.2), y = 0.15 + Math.random() * 1.7, r = 0.55 + Math.random() * 0.2;
    s.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    s.rotation.set(rand(0.9), a, rand(0.9) + (y < 0.4 ? 0.9 : 0));
    s.userData.size = 0.35 + Math.random() * 0.45;
    s.userData.delay = Math.random() * 0.18;
    g.add(s); shards.push(s);
  }
  g.userData = { block, core, edges, shards };
  return g;
}
// Crecimiento: t en segundos desde que se congela
export function growIceCrystal(g, t) {
  const { block, core, edges, shards } = g.userData;
  const k = Math.min(1, t / 0.32), pop = 1 + Math.sin(k * Math.PI) * 0.12;
  const e = 1 - (1 - k) ** 3;
  block.scale.set(e * pop, e * pop, e * pop); edges.scale.copy(block.scale); core.scale.setScalar(0.8 * e);
  for (const s of shards) {
    const ks = Math.min(1, Math.max(0, (t - s.userData.delay) / 0.22));
    s.scale.setScalar(s.userData.size * (1 - (1 - ks) ** 3) * (1 + Math.sin(ks * Math.PI) * 0.25));
  }
}
// Al romperse: trozos que salen volando (devuelve [{mesh, vel, spin}])
export function shatterIce(g, scene) {
  const pieces = [];
  g.updateMatrixWorld(true);
  for (const s of [...g.userData.shards, g.userData.block]) {
    for (let i = 0; i < (s === g.userData.block ? 7 : 1); i++) {
      const m = new THREE.Mesh(shardGeo, iceMatOuter);
      s.getWorldPosition(m.position);
      if (s === g.userData.block) m.position.add(new THREE.Vector3(rand(0.4), rand(0.7), rand(0.4)));
      m.quaternion.random();
      m.scale.setScalar(0.12 + Math.random() * 0.2);
      scene.add(m);
      pieces.push({ mesh: m, vel: new THREE.Vector3(rand(5), 3 + Math.random() * 5, rand(5)), spin: new THREE.Vector3(rand(12), rand(12), rand(12)) });
    }
  }
  return pieces;
}

// ---------- Escombros (mazo, explosiones): trozos que saltan y caen girando ----------
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
export function makeRock(color = '#8b8178') {
  const m = new THREE.Mesh(rockGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true }));
  m.castShadow = true;
  return m;
}

// ---------- Granada del tiempo: cúpula-burbuja con borde iridiscente, anillos de reloj y ondas lentas ----------
const DOME_FS = /* glsl */ `
  uniform float uTime; uniform float uK; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    // abs: desde dentro de la cúpula las caras traseras también tienen borde (si no, todo brilla y quema la vista)
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(1.0 - ndv, 3.0);
    // Anillos concéntricos que bajan despacio (como un reloj) y vetas que giran
    float rings = smoothstep(0.92, 1.0, sin(vP.y * 9.0 - uTime * 1.2) * 0.5 + 0.5) * 0.35;
    float ticks = smoothstep(0.96, 1.0, sin(atan(vP.z, vP.x) * 24.0 + uTime * 0.4) * 0.5 + 0.5) * 0.25 * (1.0 - abs(vP.y));
    vec3 col = mix(vec3(0.45, 0.35, 1.0), vec3(0.4, 0.95, 1.0), sin(uTime * 0.7 + vP.y * 2.0) * 0.5 + 0.5);
    gl_FragColor = vec4(col * (rim * 1.1 + rings + ticks + 0.05) * uK, 1.0);
  }`;
const DOME_VS = /* glsl */ `
  uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main() {
    vP = position;
    vec3 p = position * (1.0 + sin(position.y * 5.0 + uTime * 2.0) * 0.012);
    vec4 wp = modelMatrix * vec4(p, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
export function makeTimeDome() {
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uK: { value: 0 } }, vertexShader: DOME_VS, fragmentShader: DOME_FS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  m.renderOrder = 5;
  return m;
}

// ---------- Granada pegamento: charco de chicle brillante en el suelo que se extiende ----------
const GOO_FS = /* glsl */ `
  uniform float uTime; uniform float uK; varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
    float edge = 0.78 + fbm(vec2(a * 2.5, uTime * 0.3)) * 0.22; // borde irregular
    if (r > edge * uK) discard;
    float depth = 1.0 - r / max(0.01, edge * uK);
    float blobs = fbm(p * 9.0 + uTime * 0.2);
    vec3 col = mix(vec3(0.85, 0.15, 0.55), vec3(1.0, 0.45, 0.78), blobs);
    // Brillos húmedos
    float spec = smoothstep(0.62, 0.8, fbm(p * 14.0 - uTime * 0.15)) * 0.9;
    col += vec3(1.0, 0.9, 0.97) * spec * depth;
    gl_FragColor = vec4(col, 0.92 * smoothstep(0.0, 0.08, depth));
  }`;
export function makeGluePuddle() {
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uK: { value: 0 } }, vertexShader: UV_VS, fragmentShader: GOO_FS,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat);
  m.renderOrder = 1;
  return m;
}
