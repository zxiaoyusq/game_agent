import * as THREE from 'three';

const _ray = new THREE.Ray();
const _pv = new THREE.Vector3();

// Lanza un disparo contra el mundo y los objetivos; devuelve el impacto más cercano o null.
// Resultado: { distance, point, normal?, target?, zone? }
// Un objetivo es cualquier objeto con raycast(ray, maxDist) -> { distance, zone } | null.
// ---------- Portales ----------
// world.portalHoles: [{ center, normal, right, up, hw, hy, r, M }] (M lleva del portal de entrada al de salida).
// ¿Dónde cruza el rayo la puerta de algún portal (por delante) antes de maxD?
export function portalHoleAt(holes, p, slack = 0) {
  for (const h of holes) {
    _pv.subVectors(p, h.center);
    if (Math.abs(_pv.dot(h.normal)) > 0.25) continue;
    const lx = _pv.dot(h.right), ly = _pv.dot(h.up);
    if (Math.hypot(lx, Math.max(Math.abs(ly) - h.hy, 0)) - h.r < slack) return h;
  }
  return null;
}
function portalCross(holes, origin, dir, maxD) {
  let best = null;
  for (const h of holes) {
    const dn = dir.dot(h.normal);
    if (dn >= -1e-4) continue; // solo por delante
    const t = _pv.subVectors(h.center, origin).dot(h.normal) / dn;
    if (t <= 0.001 || t >= maxD || (best && t >= best.t)) continue;
    const p = origin.clone().addScaledVector(dir, t);
    _pv.subVectors(p, h.center);
    const lx = _pv.dot(h.right), ly = _pv.dot(h.up);
    if (Math.hypot(lx, Math.max(Math.abs(ly) - h.hy, 0)) - h.r < 0) best = { t, p, h };
  }
  return best;
}

// Impacto real o null. (Si sale por un portal y no da con nada, también null: antes devolvía un "fallo"
// sin superficie y las armas que lo tomaban por pared se rompían — tridente, mina...)
// self: quien dispara; tras cruzar un portal también se le puede dar (te disparas a ti mismo por el portal)
export function castShot(world, targets, origin, dir, range, self = null) {
  const r = castShotPath(world, targets, origin, dir, range, 0, self);
  return r?.miss ? null : r;
}

// Como castShot, pero si cruza un portal sin dar a nada devuelve { miss: true, point, path } para dibujar el trazo
export function castShotPath(world, targets, origin, dir, range, depth = 0, self = null) {
  const best = castShotDirect(world, targets, origin, dir, range);
  // ¿Entra por un portal antes de chocar con nada? Sigue por el otro (hasta 3 portales seguidos)
  const holes = world.portalHoles;
  if (holes?.length && depth < 2) { // como mucho 2 portales seguidos (sin bucles infinitos)
    const pc = portalCross(holes, origin, dir, best ? best.distance : range);
    if (pc) {
      const o2 = pc.p.clone().applyMatrix4(pc.h.M);
      const d2 = dir.clone().transformDirection(pc.h.M);
      o2.addScaledVector(d2, 0.02);
      const rest = range - pc.t;
      const t2 = self?.raycast && self.alive !== false && !targets.includes(self) ? [...targets, self] : targets;
      const sub = castShotPath(world, t2, o2, d2, rest, depth + 1, self);
      const seg = { from: origin.clone(), to: pc.p.clone() };
      if (sub && !sub.miss) {
        sub.path = [seg, ...(sub.path ?? [{ from: o2.clone(), to: sub.point.clone() }])];
        sub.distance += pc.t;
        sub.dir = sub.dir ?? d2; // dirección al llegar (para empujones)
        return sub;
      }
      const end = sub?.point ?? o2.clone().addScaledVector(d2, rest);
      return { miss: true, distance: range, point: end, target: null, path: [seg, ...(sub?.path ?? [{ from: o2.clone(), to: end.clone() }])] };
    }
  }
  return best;
}

function castShotDirect(world, targets, origin, dir, range) {
  _ray.origin.copy(origin);
  _ray.direction.copy(dir);

  let best = null;
  const wall = world.bvh.raycastFirst(_ray, THREE.DoubleSide);
  if (wall && wall.distance <= range) {
    const normal = wall.face.normal.clone();
    if (normal.dot(dir) > 0) normal.negate();
    best = { distance: wall.distance, point: wall.point.clone(), normal, target: null };
  }

  for (const t of targets) {
    const hit = t.raycast(_ray, best ? best.distance : range);
    if (hit && (!best || hit.distance < best.distance)) {
      best = {
        distance: hit.distance,
        point: origin.clone().addScaledVector(dir, hit.distance),
        target: t,
        zone: hit.zone,
      };
    }
  }
  return best;
}

// ¿Hay pared entre dos puntos?
export function lineBlocked(world, from, to) {
  _ray.origin.copy(from);
  _ray.direction.subVectors(to, from);
  const dist = _ray.direction.length();
  _ray.direction.divideScalar(dist);
  const hit = world.bvh.raycastFirst(_ray, THREE.DoubleSide);
  return !!hit && hit.distance < dist;
}
