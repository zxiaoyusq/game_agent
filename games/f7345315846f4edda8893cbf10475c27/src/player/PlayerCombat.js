import { t } from '../system/i18n/index.js';
import * as THREE from 'three';
import { SIZE } from '../core/config.js';

export const PLAYER_HEALTH = 100;
const _oc = new THREE.Vector3();
const _c = new THREE.Vector3();

function raySphere(ray, c, r) {
  _oc.subVectors(ray.origin, c);
  const b = _oc.dot(ray.direction);
  const cc = _oc.lengthSq() - r * r;
  const h = b * b - cc;
  if (h < 0) return -1;
  const d = -b - Math.sqrt(h);
  return d >= 0 ? d : (cc < 0 ? 0 : -1);
}

// Convierte al jugador en un objetivo más (como los muñecos y los bots): vida, zonas de impacto
// (cabeza, cuerpo, piernas), salir volando y fuerzas (chicle, agujero negro).
// onDamaged(amount, attacker, opts) · onDeath(attacker, source)
export function makeCombatant(player, { onDamaged, onDeath, onParry } = {}) {
  // Nombre en el registro de bajas: "YOU" / "TÚ"... en el idioma actual
  Object.defineProperty(player, 'name', { get: () => t('round.you'), configurable: true });
  Object.assign(player, {
    isPlayer: true, state: 'stand', health: PLAYER_HEALTH, alive: true, invulnerable: 0,
    force: new THREE.Vector3(),
  });

  player.center = (out = new THREE.Vector3()) => out.copy(player.position).setY(player.position.y + player.height * 0.55);

  // Empujón fuerte: sale volando (con límite, que si no el mazo de un bot te saca del mapa)
  // A la mínima sales volando: el empujón se nota más y siempre te despega del suelo
  player.launch = (vel, opts = {}) => {
    if (!player.alive || player.pinned) return;
    // El batazo cargado te manda lejísimos (HOME RUN contra ti)
    const big = opts.source === 'homerun' || opts.source === 'golf_helado' || opts.source === 'return_to_sender';
    const k = big ? 1.7 : 1.25, cap = big ? 48 : 32;
    player.velocity.x += vel.x * k;
    player.velocity.z += vel.z * k;
    player.velocity.y = Math.max(player.velocity.y + vel.y * (big ? 1.6 : 1.15), 6);
    const sp = player.velocity.length();
    if (sp > cap) player.velocity.multiplyScalar(cap / sp);
    player.grounded = false;
    player.sliding = false;
    player.launchT = 0.6; // un rato con poco rozamiento al caer (sales disparado, no te frenas en seco)
  };

  player.addForce = (acc) => { player.force.add(acc); };

  // Tridente: sales disparado en línea recta hasta la pared y te quedas clavado un momento
  // onLand: se llama al clavarse (p. ej. el daño del tridente, para que no mueras antes de llegar a la pared)
  player.pinAgainst = (dir, onLand = null) => {
    if (!player.alive || player.pinned) { onLand?.(); return; }
    const from = player.center();
    // A la pared en horizontal (no al suelo aunque el tridente venga un poco de arriba)
    const d = dir.clone(); d.y = THREE.MathUtils.clamp(d.y, 0, 0.25); d.normalize();
    let hit = player.world?.bvh?.raycastFirst(new THREE.Ray(from, d), THREE.DoubleSide);
    if (hit && Math.abs(hit.face.normal.y) > 0.7) hit = player.world.bvh.raycastFirst(new THREE.Ray(from, d.setY(0).normalize()), THREE.DoubleSide);
    if (!hit || hit.distance > 200) { player.launch(d.clone().multiplyScalar(30).setY(4)); onLand?.(); return; }
    const n = hit.face.normal.clone();
    if (n.dot(d) > 0) n.negate();
    // Punto de los pies para que el centro quede pegado a la pared
    const to = hit.point.clone().addScaledVector(n, 0.45).setY(hit.point.y - player.height * 0.55);
    player.pinned = { to, left: 2.2, flying: true, onLand };
    player.velocity.set(0, 0, 0);
  };

  // Estados de las armas especiales (los mismos nombres que en los muñecos y bots)
  player.glueFor = (t) => { player.glueT = Math.max(player.glueT ?? 0, t); };
  // A ti te frena menos que a los objetos (si no, dentro de la burbuja casi no podrías moverte ni disparar)
  player.slowFor = (k, t) => { player.slowK = Math.max(k, 0.35); player.slowT = Math.max(player.slowT ?? 0, t); };
  player.setIce = (t, push = null) => { player.iceT = Math.max(player.iceT ?? 0, t); if (push) player.launch(push); };
  player.freeze = (t) => { player.glueT = Math.max(player.glueT ?? 0, t); player.frozenT = t; };
  // Pistola Cabezona: te crece la cabeza y la cámara pasa a tercera persona para que te la veas (lo lleva main.js)
  player.setBigHead = (k, t) => { player.headK = k; player.bigHeadT = Math.max(player.bigHeadT ?? 0, t); };
  // Lanzaglobos: un globo te tira hacia arriba un rato
  player.attachBalloon = (t = 4) => { player.balloonT = Math.max(player.balloonT ?? 0, t); player.grounded = false; player.velocity.y = Math.max(player.velocity.y, 3); };
  // Sartén: aturdido (casi sin poder moverte) un momento
  player.stun = (t = 1) => { player.glueT = Math.max(player.glueT ?? 0, t); };
  player.gravHold = (point) => {
    // Rayo de gravedad de otro: te arrastra hacia su punto
    _c.subVectors(point, player.center()).multiplyScalar(6);
    player.velocity.lerp(_c, 0.15);
    player.grounded = false;
  };

  // Esferas de impacto: cabeza, dos en el cuerpo y una en las piernas
  player.raycast = (ray, maxDist) => {
    if (!player.alive) return null;
    const p = player.position, h = player.height;
    let best = null;
    const test = (y, r, zone) => {
      const d = raySphere(ray, _c.set(p.x, p.y + y, p.z), r);
      if (d >= 0 && d <= maxDist && (!best || d < best.distance)) best = { distance: d, zone };
    };
    test(h - 0.2 * SIZE, 0.2 * SIZE, 'head');
    test(h * 0.62, 0.3 * SIZE, 'body');
    test(h * 0.45, 0.3 * SIZE, 'body');
    test(h * 0.2, 0.25 * SIZE, 'legs');
    return best;
  };

  player.takeDamage = (amount, zone = 'body', attacker = null, opts = {}) => {
    // Sartén: si te da durante el parry, ¡CLONG! se lo devuelves y lo aturdes
    if (player.alive && amount > 0 && (player.parryUntil ?? 0) > performance.now() / 1000) {
      onParry?.(attacker, amount, opts);
      return false;
    }
    if (!player.alive || player.invulnerable > 0 || amount <= 0) {
      if (amount <= 0) onDamaged?.(0, attacker, opts);
      return false;
    }
    player.health = Math.max(0, player.health - amount);
    onDamaged?.(amount, attacker, opts);
    if (player.health > 0) return false;
    player.alive = false;
    onDeath?.(attacker, opts.source);
    return true;
  };

  player.revive = (sp) => {
    player.spawn(sp);
    player.health = PLAYER_HEALTH;
    player.alive = true;
    player.invulnerable = 1.5;
    player.force.set(0, 0, 0);
    player.pinned = null; player.glueT = 0; player.iceT = 0; player.slowT = 0; player.bigHeadT = 0; player.balloonT = 0;
  };
  return player;
}
