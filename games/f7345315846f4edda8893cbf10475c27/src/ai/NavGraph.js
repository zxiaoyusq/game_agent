import * as THREE from 'three';
import { MOVE } from '../core/config.js';
import { lineBlocked } from '../weapons/hitscan.js';

// Grafo de navegación (de Rivals Shooter), adaptado a mapas .glb cualquiera:
// genera solo la rejilla de puntos sobre el suelo transitable y conecta vecinos con una rejilla espacial
// (en vez de comparar todos con todos), para que un mapa de 200 × 200 m se construya rápido.
const SPACING = 3;
const MAX_LINK = 4.6; // la rejilla es de 3 m: conecta vecinos y diagonales
const SAMPLE = 0.3; // cada cuánto se mira el suelo entre dos puntos
const MAX_STEP = 0.28; // subir: solo pendiente (por cada muestra de 30 cm)
const MAX_DROP = 0.6; // bajar sí pueden (se dejan caer un poco)
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _side = new THREE.Vector3();
const _ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
const _seg = new THREE.Line3();
const _box = new THREE.Box3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();

export class NavGraph {
  constructor(world) {
    this.map = world; // HumanBrain usa bot.map para las líneas de visión
    this.world = world;
    const t0 = performance.now();
    this.nodes = this.generate().map((p, i) => ({ id: i, pos: p, links: [] }));
    this.build();
    this.pruneIslands();
    this.buildTime = Math.round(performance.now() - t0);
  }

  // ¿Cabe un personaje de pie en p?
  fits(p) {
    const r = MOVE.radius;
    _seg.start.set(p.x, p.y + MOVE.standHeight - r, p.z);
    _seg.end.set(p.x, p.y + r + 0.05, p.z);
    _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end);
    _box.min.addScalar(-r);
    _box.max.addScalar(r);
    let blocked = false;
    this.world.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(_box),
      intersectsTriangle: (tri) => {
        if (tri.closestPointToSegment(_seg, _p1, _p2) < r) blocked = true;
        return blocked;
      },
    });
    return !blocked;
  }

  // Rejilla de puntos sobre todas las superficies transitables (varias capas: bajo pasarelas también)
  generate() {
    const geo = this.world.bvh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const pts = [];
    for (let x = bb.min.x + 1; x <= bb.max.x - 1; x += SPACING) {
      for (let z = bb.min.z + 1; z <= bb.max.z - 1; z += SPACING) {
        let fromY = Math.min(bb.max.y + 1, this.world.rayTop ?? Infinity); // con techo, se empieza por debajo
        for (let layer = 0; layer < 4; layer++) {
          _ray.origin.set(x, fromY, z);
          const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
          if (!hit) break;
          if (hit.face.normal.y > 0.75 || hit.face.normal.y < -0.75) {
            const p = new THREE.Vector3(x, hit.point.y, z);
            if (Math.abs(hit.face.normal.y) > 0.75 && this.fits(p)) pts.push(p);
          }
          fromY = hit.point.y - 0.05;
          if (fromY < bb.min.y) break;
        }
      }
    }
    const sp = this.world.spawn?.pos;
    if (sp) pts.push(sp.clone());
    return pts;
  }

  // ¿Cabe la cápsula del personaje caminando de a hasta b?
  walkable(a, b) {
    return this.clear(a, b) && this.groundContinuous(a, b);
  }

  // Sin paredes en medio (la misma en los dos sentidos)
  clear(a, b) {
    _side.subVectors(b, a).setY(0).normalize();
    _side.set(-_side.z, 0, _side.x).multiplyScalar(MOVE.radius * 0.9);
    for (const h of [0.6, 1.5]) {
      for (const k of [-1, 0, 1]) {
        _a.copy(a).addScaledVector(_side, k).setY(a.y + h);
        _b.copy(b).addScaledVector(_side, k).setY(b.y + h);
        if (lineBlocked(this.world, _a, _b)) return false;
      }
    }
    return true;
  }

  groundAt(x, z, fromY) {
    _ray.origin.set(x, fromY, z);
    const hit = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
    return hit ? hit.point.y : -Infinity;
  }

  // El suelo no puede tener saltos bruscos entre a y b (paredes, bordes de plataformas)
  groundContinuous(a, b) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(len / SAMPLE));
    const top = Math.max(a.y, b.y) + 2.5;
    let prev = a.y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const g = this.groundAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, top);
      if (g - prev > MAX_STEP || prev - g > MAX_DROP) return false;
      prev = g;
    }
    return Math.abs(prev - b.y) <= MAX_DROP;
  }

  cellKey(x, z) { return `${Math.floor(x / MAX_LINK)},${Math.floor(z / MAX_LINK)}`; }

  build() {
    // Rejilla espacial: solo compara puntos de celdas vecinas
    const cells = new Map();
    for (const n of this.nodes) {
      const k = this.cellKey(n.pos.x, n.pos.z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(n);
    }
    this.cells = cells;
    for (const n of this.nodes) {
      const cx = Math.floor(n.pos.x / MAX_LINK), cz = Math.floor(n.pos.z / MAX_LINK);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const m of cells.get(`${cx + dx},${cz + dz}`) ?? []) {
            if (m.id <= n.id) continue;
            const d = n.pos.distanceTo(m.pos);
            if (d > MAX_LINK || Math.abs(n.pos.y - m.pos.y) > 3) continue;
            if (!this.clear(n.pos, m.pos)) continue;
            if (this.groundContinuous(n.pos, m.pos)) n.links.push({ node: m, cost: d });
            if (this.groundContinuous(m.pos, n.pos)) m.links.push({ node: n, cost: d });
          }
        }
      }
    }
  }

  // Se queda solo con la zona conectada más grande (descarta techos de cajas y muros inalcanzables)
  pruneIslands() {
    const seen = new Set();
    let best = [];
    for (const start of this.nodes) {
      if (seen.has(start)) continue;
      const comp = [];
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const n = stack.pop();
        comp.push(n);
        for (const { node } of n.links) if (!seen.has(node)) { seen.add(node); stack.push(node); }
      }
      if (comp.length > best.length) best = comp;
    }
    const keep = new Set(best);
    this.alive = keep;
    this.nodes = best;
    for (const n of this.nodes) n.links = n.links.filter((l) => keep.has(l.node));
  }

  // Punto de navegación más cercano a pos que se pueda alcanzar en línea recta
  nearest(pos) {
    // Primero las celdas de alrededor (rápido); si no hay nada cerca, todos
    const cx = Math.floor(pos.x / MAX_LINK), cz = Math.floor(pos.z / MAX_LINK);
    let pool = [];
    for (let r = 1; r <= 3 && pool.length < 6; r++) {
      pool = [];
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) pool.push(...(this.cells.get(`${cx + dx},${cz + dz}`) ?? []));
      pool = pool.filter((n) => this.alive.has(n));
    }
    if (!pool.length) pool = this.nodes;
    const sorted = pool
      .map((node) => ({ node, d: node.pos.distanceToSquared(pos) + Math.abs(node.pos.y - pos.y) * 20 }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(6, sorted.length); i++) {
      if (this.walkable(pos, sorted[i].node.pos)) return sorted[i].node;
    }
    return sorted[0]?.node ?? null;
  }

  randomNode() {
    return this.nodes[Math.floor(Math.random() * this.nodes.length)];
  }

  nodesNear(pos, radius) {
    const r2 = radius * radius;
    return this.nodes.filter((n) => n.pos.distanceToSquared(pos) <= r2);
  }

  // A*: lista de posiciones desde 'from' hasta 'to' (sin incluir from).
  findPath(from, to, penalty = null) {
    const start = this.nearest(from);
    const goal = this.nearest(to);
    if (!start || !goal) return [to.clone()];
    // Lista abierta en un montículo binario (antes se recorría entera en cada paso: picos de decenas de ms)
    const heap = [[start.pos.distanceTo(goal.pos), start]];
    const push = (item) => {
      heap.push(item);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    const came = new Map();
    const g = new Map([[start, 0]]);
    const closed = new Set();
    let iter = 0;
    while (heap.length && iter++ < 4000) {
      const [, cur] = pop();
      if (closed.has(cur)) continue;
      if (cur === goal) break;
      closed.add(cur);
      for (const { node, cost } of cur.links) {
        if (closed.has(node)) continue;
        const tentative = g.get(cur) + cost + (penalty ? penalty(node) : 0);
        if (tentative < (g.get(node) ?? Infinity)) {
          came.set(node, cur);
          g.set(node, tentative);
          push([tentative + node.pos.distanceTo(goal.pos), node]);
        }
      }
    }
    const path = [];
    let node = goal;
    if (node !== start && !came.has(node)) return [to.clone()]; // sin camino: ir directo
    while (node) {
      path.unshift(node.pos.clone());
      node = came.get(node);
    }
    path.push(to.clone());
    return path;
  }
}
