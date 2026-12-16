import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { makeGridMaterial } from './gridMaterial.js';
import { PALETTE as C } from './config.js';

// Prisma triangular (rampa) que sube hacia +Z. Base centrada en el origen.
function wedgeGeometry(w, l, h) {
  const x = w / 2, z = l / 2;
  const A = [-x, 0, -z], B = [x, 0, -z], Cc = [x, 0, z], D = [-x, 0, z];
  const E = [-x, h, z], F = [x, h, z];
  const tris = [
    A, E, F, A, F, B, // pendiente
    A, B, Cc, A, Cc, D, // base
    D, Cc, F, D, F, E, // trasera
    A, D, E, // lateral -X
    B, F, Cc, // lateral +X
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

// Sala de pruebas: geometría de cajas (como los mapas de Rivals) y un colisionador BVH
// que usan el jugador (cápsula) y las armas (raycast).
export class LabRoom {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'LabRoom';
    scene.add(this.group);
    this.materials = new Map();
    this.colliderGeoms = [];

    this.build();
    this.buildCollider();
    this.spawn = { pos: new THREE.Vector3(0, 0, 16), yaw: 0 }; // mirando hacia -Z (al fondo de la sala)
  }

  // Contenido de la sala: suelo, muros, obstáculos de varias alturas, rampa y plataforma
  build() {
    this.room(40, 40, 6, C.floor, C.wall);

    // Cajas para probar colisiones y saltos (alturas: 0.5 m se sube andando, 1.2 m saltando)
    this.box(-6, 6, 2, 2, 0.5, 0, C.yellow);
    this.box(-3, 6, 2, 2, 1.2, 0, C.orange);
    this.box(0, 6, 2, 2, 2.2, 0, C.blue);

    // Rampa hacia una plataforma elevada
    this.ramp(10, 4, 4, 8, 3, Math.PI, C.ramp); // sube hacia -Z
    this.box(10, -4, 8, 8, 3, 0, C.platform);
    this.box(10, -7.75, 8, 0.5, 1, 3, C.neutralDark); // parapeto

    // Columnas y muros de cobertura
    this.box(-12, -6, 1.5, 1.5, 6, 0, C.neutral);
    this.box(-12, 4, 1.5, 1.5, 6, 0, C.neutral);
    this.box(-4, -6, 6, 0.6, 1.4, 0, C.neutralDark);

    // Pared de tiro al fondo (con bandas de distancia en el suelo)
    this.box(0, -18, 14, 1, 4, 0, C.green);
    for (const z of [-5, -10, -15]) this.box(0, z, 14, 0.2, 0.02, 0, C.neutral, { cast: false, collide: false });
  }

  mat(color) {
    if (!this.materials.has(color)) this.materials.set(color, makeGridMaterial(color));
    return this.materials.get(color);
  }

  addMesh(geo, color, { collide = true, cast = true, receive = true } = {}) {
    if (collide) this.colliderGeoms.push(geo);
    const mesh = new THREE.Mesh(geo, this.mat(color));
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    this.group.add(mesh);
    return mesh;
  }

  // Caja con la base a altura y0
  box(x, z, w, d, h, y0 = 0, color = C.neutral, opts) {
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x, y0 + h / 2, z);
    return this.addMesh(geo, color, opts);
  }

  // Rampa centrada en (x, z) que sube en la dirección del ángulo (0 = +Z)
  ramp(x, z, w, l, h, angle, color = C.ramp, y0 = 0) {
    const geo = wedgeGeometry(w, l, h);
    geo.rotateY(angle);
    geo.translate(x, y0, z);
    return this.addMesh(geo, color);
  }

  // Suelo + 4 muros exteriores (habitación de w × d)
  room(w, d, wallH, floorColor, wallColor) {
    this.box(0, 0, w, d, 1, -1, floorColor, { cast: false });
    this.box(0, d / 2 + 0.5, w + 2, 1, wallH, 0, wallColor);
    this.box(0, -d / 2 - 0.5, w + 2, 1, wallH, 0, wallColor);
    this.box(-w / 2 - 0.5, 0, 1, d, wallH, 0, wallColor);
    this.box(w / 2 + 0.5, 0, 1, d, wallH, 0, wallColor);
  }

  // Altura del suelo en (x, z)
  groundAt(x, z, fromY, miss = 0) {
    const ray = new THREE.Ray(new THREE.Vector3(x, fromY === undefined ? 50 : fromY + 0.2, z), new THREE.Vector3(0, -1, 0));
    const hit = this.bvh.raycastFirst(ray, THREE.DoubleSide);
    return hit ? hit.point.y : miss;
  }

  // Une toda la geometría sólida en una malla con BVH para colisiones y raycasts rápidos
  buildCollider() {
    const geoms = this.colliderGeoms.map((g) => {
      const c = g.index ? g.toNonIndexed() : g.clone();
      for (const name of Object.keys(c.attributes)) {
        if (name !== 'position') c.deleteAttribute(name);
      }
      return c;
    });
    const merged = mergeGeometries(geoms, false);
    this.bvh = new MeshBVH(merged);
    merged.boundsTree = this.bvh;
  }
}
