import * as THREE from 'three';
import { castShotPath as castShot } from './hitscan.js';
import { computeDamage } from './weapons.js';

const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _end = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Desvía 'dir' aleatoriamente dentro de un cono de 'spread' radianes (distribución uniforme en el disco)
export function applySpread(dir, spread, out) {
  out.copy(dir);
  if (spread <= 0) return out;
  _right.crossVectors(dir, WORLD_UP);
  if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
  _right.normalize();
  _up.crossVectors(_right, dir).normalize();
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * spread;
  return out.addScaledVector(_right, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
}

// Disparo de bala instantánea (o perdigones de escopeta).
// onHit(target, zone, point, damage, killed, dir) por cada impacto en un objetivo
// onImpact(point, normal) en la primera pared · onPellet(muzzle, end, hit, dir) para dibujar cada bala
export function shootHitscan({ world, targets, def, origin, dir, spread, muzzle, shooter, onHit, onImpact, onPellet }) {
  const pellets = def.pellets ?? 1;
  let hits = 0, impacted = false;
  for (let i = 0; i < pellets; i++) {
    applySpread(dir, spread + (pellets > 1 ? def.pelletSpread : 0), _dir);
    const hit0 = castShot(world, targets, origin, _dir, def.range, 0, shooter); // por un portal te puedes dar a ti
    const hit = hit0?.miss ? null : hit0;
    _end.copy(hit0 ? hit0.point : _end.copy(origin).addScaledVector(_dir, def.range));
    if (i < 4) onPellet?.(muzzle, _end.clone(), hit, _dir.clone(), hit0?.path); // pocas balas visibles aunque haya 8 perdigones

    if (hit?.target) {
      const dmg = Math.min(computeDamage(def, hit.zone, hit.distance), Math.max(1, Math.ceil(hit.target.health ?? 999)));
      const killed = hit.target.takeDamage?.(dmg, hit.zone, shooter, { source: def.id, point: hit.point, push: _dir.clone() }) ?? false;
      hits++;
      onHit?.(hit.target, hit.zone, hit.point, dmg, killed, _dir.clone());
    } else if (hit) {
      if (!impacted) { impacted = true; onImpact?.(hit.point, hit.normal); }
    }
  }
  return hits;
}
