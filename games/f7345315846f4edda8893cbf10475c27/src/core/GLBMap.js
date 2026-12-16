import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { makeGLTFLoader } from './gltf.js';
import { makeGridMaterial } from './gridMaterial.js';

const _ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const cache = new Map(); // el .glb se descarga una vez

// Recorta una geometría (ya en coordenadas de mundo) al rectángulo [x0,x1]×[z0,z1]:
// cada triángulo se corta contra los 4 planos y se interpolan todos sus atributos.
function cropGeometry(geo, [x0, x1, z0, z1]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes);
  const sizes = names.map((n) => g.attributes[n].itemSize);
  const stride = sizes.reduce((a, b) => a + b, 0);
  const count = g.attributes.position.count;
  const vert = (i) => {
    const v = new Float32Array(stride);
    let o = 0;
    names.forEach((n, k) => { const a = g.attributes[n]; for (let c = 0; c < sizes[k]; c++) v[o++] = a.array[i * sizes[k] + c]; });
    return v;
  };
  // Planos: [eje (0 = x, 2 = z), límite, signo] (dentro si signo·(v - límite) ≥ 0)
  const planes = [[0, x0, 1], [0, x1, -1], [2, z0, 1], [2, z1, -1]];
  const out = [];
  for (let t = 0; t < count; t += 3) {
    let poly = [vert(t), vert(t + 1), vert(t + 2)];
    for (const [ax, k, s] of planes) {
      const next = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = s * (a[ax] - k), db = s * (b[ax] - k);
        if (da >= 0) next.push(a);
        if ((da >= 0) !== (db >= 0)) {
          const f = da / (da - db), v = new Float32Array(stride);
          for (let c = 0; c < stride; c++) v[c] = a[c] + (b[c] - a[c]) * f;
          next.push(v);
        }
      }
      poly = next;
      if (poly.length < 3) break;
    }
    for (let i = 1; i + 1 < poly.length; i++) out.push(poly[0], poly[i], poly[i + 1]);
  }
  const res = new THREE.BufferGeometry();
  let o = 0;
  names.forEach((n, k) => {
    const arr = new Float32Array(out.length * sizes[k]);
    out.forEach((v, i) => { for (let c = 0; c < sizes[k]; c++) arr[i * sizes[k] + c] = v[o + c]; });
    o += sizes[k];
    res.setAttribute(n, new THREE.BufferAttribute(arr, sizes[k]));
  });
  return res;
}

const isCol = (o) => /^COL_/.test(o.name) || /^COL_/.test(o.parent?.name ?? '');

// Bloque con la textura prototipo: coordenadas de textura de mundo (la rejilla se repite cada 2 m, como en el mapa)
// Cuña maciza (rampa triangular): base de w × d; sube de 0 (lado +Z) a h (lado -Z)
function wedgeGeometry(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2;
  const A = [-x, -y, z], B = [x, -y, z], C = [x, -y, -z], D = [-x, -y, -z], E = [-x, y, -z], F = [x, y, -z];
  const tris = [[A, C, B], [A, D, C], [D, F, C], [D, E, F], [A, B, F], [A, F, E], [A, E, D], [B, C, F]];
  const center = new THREE.Vector3(0, -y / 3, -z / 3);
  const pos = [];
  for (const t of tris) {
    // Que todas las caras miren hacia fuera
    const [a, b, c] = t.map((v) => new THREE.Vector3(...v));
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const out = a.clone().add(b).add(c).divideScalar(3).sub(center);
    for (const v of n.dot(out) < 0 ? [a, c, b] : [a, b, c]) pos.push(v.x, v.y, v.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

// wedge: cuña · cyl: cilindro (s = [diámetro, alto, diámetro]) · si no, caja
function texturedBox({ p, s, ry = 0, rx = 0, wedge = false, cyl = false }) {
  const g = wedge ? wedgeGeometry(s[0], s[1], s[2]) : cyl ? new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 24) : new THREE.BoxGeometry(s[0], s[1], s[2]);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Cilindro: la rejilla da la vuelta al contorno (sin estirarse)
    if (cyl && ny < 0.5) uv.setXY(i, (uv.getX(i) * Math.PI * s[0]) / 2, y / 2);
    else if (ny >= nx && ny >= nz) uv.setXY(i, x / 2, z / 2);
    else if (nx >= nz) uv.setXY(i, z / 2, y / 2);
    else uv.setXY(i, x / 2, y / 2);
  }
  return g;
}

// Mapa cargado de un .glb: se dibuja tal cual y toda su malla se usa como colisión (BVH).
// Opciones:
//   crop: [x0, x1, z0, z1]  usa solo ese trozo del mapa y lo cierra con paredes
//   spawn: [x, z, yaw]      punto de aparición (si falta, el suelo más cercano al centro)
//   props: [[x, z, ancho, alto, fondo, giroY?, inclinación?, elevar?], ...]  bloques extra apoyados en el suelo
//   wallColor: color de las paredes que cierran el recorte
//   ceiling: { y, color }  techo plano a esa altura sobre todo el recorte (con colisión, sin sombra)
//   floor: { y, color }  suelo plano bajo todo el recorte (tapa agujeros del modelo)
//   ceilingY: altura del techo que ya trae el .glb (el suelo se busca por debajo)
export class GLBMap {
  static async load(scene, url, opts = {}) {
    if (!cache.has(url)) cache.set(url, makeGLTFLoader().loadAsync(url));
    const gltf = await cache.get(url);
    return new GLBMap(scene, gltf.scene.clone(true), opts);
  }

  constructor(scene, model, { spawn = null, crop = null, props = [], wallHeight = 14, wallColor = '#c9ced8', ceiling = null, ceilingY = null, floor = null, level = null } = {}) {
    this.ceilY = Math.min(ceiling?.y ?? Infinity, ceilingY ?? Infinity); // con techo, el suelo se busca por debajo de él
    this.group = new THREE.Group();
    this.group.name = 'GLBMap';
    scene.add(this.group);

    model.updateMatrixWorld(true);
    const meshes = [];
    model.traverse((o) => { if (o.isMesh) meshes.push(o); });
    // Nivel hecho a mano: solo se usan los materiales del mapa (rejilla gris y naranja)
    if (level) {
      const mats = {};
      for (const o of meshes) mats[o.name] = o.material;
      const mat = { grey: mats.PrototypeMap_Ground, orange: mats.PrototypeMap_Obstacles };
      // Rejilla gris azulada más oscura (suelos bajos, como piscinas: se distinguen de las plataformas)
      if (mat.grey) { mat.dark = mat.grey.clone(); mat.dark.color.set('#8592ad'); }
      for (const m of Object.values(mat)) if (m?.map) m.map.anisotropy = 8;
      for (const b of level()) {
        const m = new THREE.Mesh(texturedBox(b), mat[b.m] ?? mat.grey);
        m.castShadow = m.receiveShadow = true;
        this.group.add(m);
      }
      meshes.length = 0;
    }
    // Si el .glb trae mallas COL_* (cajas simples), la colisión es solo eso: el modelo visual con todos sus
    // bultos se dibuja pero no se toca (andar y la cámara van limpios)
    const hasCol = meshes.some((o) => isCol(o));
    for (const o of meshes) {
      // La geometría pasa a coordenadas de mundo (para poder recortarla)
      let g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      if (crop) g = cropGeometry(g, crop);
      if (!g.attributes.position.count) continue;
      const m = new THREE.Mesh(g, o.material);
      m.name = o.name;
      m.castShadow = m.receiveShadow = true;
      if (isCol(o)) { m.visible = false; m.castShadow = m.receiveShadow = false; }
      else if (hasCol) m.userData.noCollide = true;
      if (/^Ceiling/.test(o.name) || /^Ceiling/.test(o.parent?.name ?? '')) m.castShadow = false; // el techo no tapa la luz
      if (o.material.map) {
        // Rejilla nítida en ángulos rasantes y sin "franjas" que saltan al moverse (mipmaps mezclados, no a saltos)
        o.material.map.anisotropy = 8;
        o.material.map.minFilter = THREE.LinearMipmapLinearFilter;
        o.material.map.needsUpdate = true;
      }
      this.group.add(m);
    }
    this.buildBVH();

    // Paredes alrededor del trozo y bloques de pruebas
    const boxes = [];
    if (crop) {
      const [x0, x1, z0, z1] = crop, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, h = wallHeight + 10, y = wallHeight - h / 2;
      boxes.push([cx, y, z0 - 0.5, w + 2, h, 1], [cx, y, z1 + 0.5, w + 2, h, 1], [x0 - 0.5, y, cz, 1, h, d + 2], [x1 + 0.5, y, cz, 1, h, d + 2]);
    }
    for (const [x, z, sx, sy, sz, ry = 0, rx = 0, lift = 0] of props) boxes.push([x, this.groundAt(x, z) + sy / 2 - 0.05 + lift, z, sx, sy, sz, ry, rx]);
    // Suelo de seguridad bajo todo el recorte: tapa los huecos que trae el .glb (sin él te caías al vacío)
    if (crop && floor) {
      const [x0, x1, z0, z1] = crop;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 2, 1, z1 - z0 + 2), makeGridMaterial(floor.color ?? '#3a4150'));
      m.position.set((x0 + x1) / 2, floor.y - 0.5, (z0 + z1) / 2);
      m.receiveShadow = true;
      this.group.add(m);
      this.buildBVH();
    }
    if (crop && ceiling) {
      const [x0, x1, z0, z1] = crop;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 2, 1, z1 - z0 + 2), makeGridMaterial(ceiling.color ?? '#e9ecef'));
      m.position.set((x0 + x1) / 2, ceiling.y + 0.5, (z0 + z1) / 2);
      m.receiveShadow = true; // sin castShadow: la luz sigue entrando
      this.group.add(m);
      this.buildBVH();
    }
    if (boxes.length) {
      const wallMat = makeGridMaterial(wallColor), propMat = makeGridMaterial('#ff9a3c');
      boxes.forEach(([x, y, z, sx, sy, sz, ry = 0, rx = 0], i) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), crop && i < 4 ? wallMat : propMat);
        m.position.set(x, y, z);
        m.rotation.set(rx, ry, 0, 'YXZ');
        m.castShadow = m.receiveShadow = true;
        this.group.add(m);
      });
      this.buildBVH();
    }

    // Punto de aparición: (x, z) del mapa, a la altura del suelo que haya debajo
    let [sx, sz, yaw] = spawn ?? [0, 0, 0];
    if (!spawn && crop && !level) [sx, sz] = this.findGround((crop[0] + crop[1]) / 2, (crop[2] + crop[3]) / 2);
    this.spawn = { pos: new THREE.Vector3(sx, this.groundAt(sx, sz), sz), yaw };
  }

  buildBVH() {
    const geoms = [];
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      if (!o.isMesh || o.userData.noCollide) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
      g.applyMatrix4(o.matrixWorld);
      geoms.push(g);
    });
    const merged = mergeGeometries(geoms, false);
    this.bvh = new MeshBVH(merged);
    merged.boundsTree = this.bvh;
    this.bounds = new THREE.Box3().setFromObject(this.group);
  }

  // Suelo más cercano a (x, z) buscando en espiral
  findGround(x, z) {
    for (let r = 0; r < 60; r += 1.5) {
      for (let a = 0; a < Math.PI * 2; a += 0.5) {
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        _ray.origin.set(px, this.rayTop, pz);
        const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide);
        if (hit && hit.face.normal.y > 0.7 && hit.point.y < 3) return [px, pz];
        if (r === 0) break;
      }
    }
    return [x, z];
  }

  get rayTop() { return Math.min(this.bounds.max.y + 1, this.ceilY - 0.05); }

  // Altura del suelo en (x, z) (lo más alto bajo el techo del mapa), o 0 si no hay nada.
  // fromY: busca el suelo DEBAJO de esa altura (dentro de túneles y bajo plataformas: si no, encuentra el techo)
  groundAt(x, z, fromY, miss = 0) {
    _ray.origin.set(x, fromY === undefined ? this.rayTop : Math.min(this.rayTop, fromY + 0.2), z);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide);
    return hit ? hit.point.y + 0.05 : miss;
  }
}
