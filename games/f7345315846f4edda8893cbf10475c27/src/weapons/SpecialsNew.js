import * as THREE from 'three';
const _wq = new THREE.Quaternion(), _wx = new THREE.Vector3(1, 0, 0);
import { castShot, portalHoleAt } from './hitscan.js';
import { buildWeaponModel } from './models.js';
import { makeTimeDome, makeGluePuddle } from './WeaponFx.js';

// Modelo del arsenal para el mundo (sin la pose de primera persona)
function worldModel(id, scale = 1) {
  const m = buildWeaponModel(id);
  if (m.children[0]) m.children[0].rotation.set(0, 0, 0);
  m.traverse((o) => { if (o.isMesh) o.castShadow = true; if (o.name === 'muzzleFlash') o.visible = false; });
  m.scale.setScalar(scale);
  return m;
}

// Armas nuevas: granadas de zona (gas, tiempo lento, pegamento), shurikens, tridente lanzado,
// barrido de la espada, tajo de la Hoja Cinética y disparos de estado (cabezón, botas de hielo).

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _ray = new THREE.Ray();
const rand = (k) => (Math.random() - 0.5) * 2 * k;

const UP_V = new THREE.Vector3(0, 1, 0);
const ZONE_COLORS = { gas: '#7dff4f', time: '#8f7cff', glue: '#ff9de2' };
const CONFETTI_MATS = ['#ff4f8b', '#ffd23c', '#3cd3ff', '#7cff6b', '#b36bff'].map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));

// Media circunferencia tumbada, abierta hacia -Z (delante)
const arcGeo = new THREE.RingGeometry(0.55, 1, 32, 1, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });


export function installNew(Specials) {
  const P = Specials.prototype;

  P.initNew = function () {
    this.nades = []; // granadas de zona en vuelo
    this.zones = []; // nubes activas
    this.shurikenList = []; // shurikens
    this.tridents = []; // tridentes lanzados
  };

  // Factor de tiempo en un punto (dentro de una nube de tiempo, todo va lentísimo)
  P.slowAt = function (pos) {
    for (const z of this.zones) if (z.kind === 'time' && z.pos.distanceTo(pos) < z.radius) return z.def.slow;
    return 1;
  };

  // ---------- Granadas de zona: rebotan y al acabar la mecha sueltan la nube ----------
  P.throwZoneNade = function (origin, dir, inherit, def, owner = this.player) {
    const m = worldModel(def.id, 1.3);
    this.add(m);
    const vel = dir.clone().multiplyScalar(17).add(_v.copy(inherit).multiplyScalar(0.5)).add(_a.set(0, 4, 0));
    this.nades.push({ m, pos: origin.clone(), vel, t: 0, def, owner });
    this.sound.whoosh(0.4);
  };

  P.openZone = function (pos, def, owner) {
    const V = this.vfx, color = ZONE_COLORS[def.zone];
    this.debris.burst(pos.clone().setY(pos.y + 0.2), 8, 7); // la carcasa de la granada salta en trozos
    const ground = this.world.groundAt?.(pos.x, pos.z, pos.y) ?? pos.y;
    let m;
    if (def.zone === 'glue') {
      // Pegamento: solo en el suelo, un charco que se extiende
      pos = new THREE.Vector3(pos.x, ground - 0.02, pos.z);
      m = makeGluePuddle();
      m.position.copy(pos).setY(ground + 0.02);
      m.scale.setScalar(def.radius);
      V.burst(pos.clone().setY(ground + 0.2), { count: 30, speed: 6, dir: UP_V, cone: 0.6, life: 0.7, size: [0.3, 0], color: ['#ff8fd0', '#d4207a'], gravity: 16 });
      V.shockwave(pos.clone().setY(ground + 0.05), { radius: def.radius * 1.1, life: 0.4, color: '#ff7ac8', thick: 0.3 });
      this.sound.glue();
    } else if (def.zone === 'time') {
      // Tiempo: primero implosión (todo se encoge hacia el centro), luego la burbuja
      m = makeTimeDome();
      m.position.copy(pos);
      for (let i = 0; i < 60; i++) {
        const d = new THREE.Vector3(rand(1), rand(1), rand(1)).normalize();
        V.add.emit({ pos: pos.clone().addScaledVector(d, def.radius * (0.9 + Math.random() * 0.4)), life: 0.45, size: [0.25, 0.05], color: ['#9f8cff', '#ffffff'],
          drag: 0, attract: { to: pos, force: 160 } });
      }
      V.flash(pos, { size: 3, color: '#b9a8ff', life: 0.3 });
      this.sound.timeSlow();
    } else {
      // Gas: chorros silbando y la nube empieza a crecer (se rellena en update)
      m = new THREE.Object3D();
      m.position.copy(pos);
      V.burst(pos, { count: 26, speed: 9, life: 0.6, size: [0.35, 1.2], color: ['#d9ff6b', '#6bdc3c'], alpha: [0.6, 0], drag: 2.5, kind: 'smoke' });
      V.flash(pos, { size: 2, color: '#b6ff5a', life: 0.15 });
      this.sound.gas();
    }
    this.add(m);
    this.zones.push({ kind: def.zone, pos: pos.clone(), ground, radius: def.radius, t: 0, def, owner, m });
  };

  // ---------- Shurikens: salen 3 en abanico, se clavan en las paredes ----------
  P.throwStars = function (origin, dir, def, owner = this.player) {
    const right = _a.crossVectors(dir, _v.set(0, 1, 0)).normalize();
    for (let i = -1; i <= 1; i++) {
      const d = dir.clone().addScaledVector(right, i * def.fan).normalize();
      // Estrella tumbada (gira en horizontal)
      const m = worldModel('shurikens', 1.9);
      if (m.children[0]) m.children[0].rotation.z = Math.PI / 2;
      m.position.copy(origin);
      this.add(m);
      this.shurikenList.push({ m, pos: origin.clone(), vel: d.multiplyScalar(def.speed), t: 0, def, owner, stuck: false });
    }
    this.sound.shuriken();
  };

  // ---------- Disparos de estado: cabezón (solo en la cabeza) y botas de hielo ----------
  P.statusShot = function (origin, dir, muzzle, def, owner = this.player) {
    const hit = castShot(this.world, this.foes(owner), origin, dir, def.range, owner);
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, def.range);
    const color = def.kind === 'bighead' ? '#ffb02e' : '#9fe6ff';
    this.bullet(muzzle, end, color, hit);
    this.sound.portal(def.kind === 'bighead', 0.7);
    if (!hit?.target) return null;
    const t = hit.target;
    if (def.kind === 'bighead') {
      // Vale cualquier parte del cuerpo (pedir la cabeza, que es pequeñita, hacía que casi nunca funcionara)
      t.setBigHead?.(def.headScale, def.duration);
    } else t.setIce?.(def.duration, dir.clone().setY(0).normalize().multiplyScalar(7));
    t.takeDamage(def.damage ?? 0, hit.zone, owner, { source: def.id, push: dir, point: hit.point });
    this.pow(hit.point, 1.2, color);
    return t;
  };

  // ---------- Hoja Cinética: el tajo daña a todo lo que hay a lo largo del recorrido ----------
  // skip: los ya cortados en este avance (no se golpean dos veces)
  P.slashPath = function (from, to, width, def, owner = this.player, skip = null) {
    const seg = new THREE.Line3(from, to);
    const hits = [];
    for (const t of this.foes(owner)) {
      if (skip?.has(t)) continue;
      const c = t.center();
      if (seg.closestPointToPoint(c, true, _v).distanceTo(c) > width) continue;
      skip?.add(t);
      const killed = t.takeDamage(def.damage, 'body', owner, { source: def.id, push: _a.subVectors(to, from).normalize().clone(), point: c.clone() });
      hits.push({ t, killed });
      this.pow(c, 1, '#7af0ff');
    }
    // Estela del avance: cinta de luz cian, chispas y "fantasmas" que se quedan atrás
    const V = this.vfx, len = from.distanceTo(to);
    const beam = V.beam({ color: '#4fe6ff', core: 1.6, flow: 30 });
    // Un poco más abajo que el pecho: así la estela se ve pasar por debajo de la vista
    beam.set(from.clone().setY(from.y - 0.35), to.clone().setY(to.y - 0.35), 0.9);
    V.animate(beam.group, 0.3, (k) => { beam.mat.uniforms.uCore.value = 1.6 * (1 - k); beam.group.scale.x = beam.group.scale.y = 0.9 * (1 - k); }, { remove: true });
    for (let i = 0; i < Math.max(2, len * 3); i++) {
      const p = from.clone().lerp(to, Math.random());
      V.add.emit({ pos: p.add(new THREE.Vector3(rand(0.3), rand(0.5), rand(0.3))), life: 0.35, size: [0.5, 0], color: ['#bff8ff', '#2fa8ff'], alpha: [0.8, 0], drag: 0 });
      if (Math.random() < 0.5) V.sparkle.emit({ pos: p.clone(), vel: new THREE.Vector3(rand(2), rand(2), rand(2)), life: 0.4, size: [0.2, 0], color: ['#ffffff', '#7af0ff'], drag: 2 });
    }
    for (const h of hits) {
      const c = h.t.center();
      V.flash(c, { size: 2.2, color: '#9ff3ff', life: 0.12 });
      V.burst(c, { count: 22, speed: 9, life: 0.45, size: [0.2, 0], color: ['#ffffff', '#3cd3ff'], drag: 2 });
    }
    return hits;
  };

  // ---------- Espada grande: arco de media circunferencia que barre de derecha a izquierda ----------
  P.swingArc = function (center, fwd, radius, color = '#ffffff') {
    const m = new THREE.Mesh(arcGeo, glowMat(color, 0.55));
    m.position.copy(center);
    m.scale.setScalar(radius);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    m.rotation.set(0, yaw - 0.9, 0.12);
    this.add(m);
    this.zones.push({ kind: 'trail', m, t: 0, life: 0.22, pos: center.clone(), radius: 0, def: {}, op: 0.55, spin: [yaw - 0.9, yaw + 0.25] });
    this.sound.whoosh(0.8);
  };

  // ---------- Tridente: se lanza; mata y clava en la pared de detrás a quien toca ----------
  P.throwTrident = function (origin, dir, def, owner = this.player) {
    const m = worldModel('tridente', 1.35);
    m.position.copy(origin);
    this.add(m);
    this.tridents.push({ m, pos: origin.clone(), vel: dir.clone().multiplyScalar(def.speed), t: 0, def, owner, stuck: false });
  };

  // ---------- Escopeta Confeti: chorro de confeti al disparar y estallido al dar ----------
  P.confettiBlast = function (muzzle, dir) {
    for (let i = 0; i < 4; i++) this.effects.burst(muzzle.clone().addScaledVector(dir, 0.3), dir, 10, CONFETTI_MATS[i % CONFETTI_MATS.length], 10);
  };
  P.confettiPop = function (point) {
    for (const m of CONFETTI_MATS) this.effects.burst(point, null, 7, m, 7);
    this.pow(point, 1.1, '#ff6bd6');
  };

  // Animación de cada nube mientras dura
  P.zoneFx = function (z, dt, fade) {
    const V = this.vfx, k = Math.min(1, z.t / 0.45);
    if (z.kind === 'time') {
      // La burbuja aparece tras la implosión con un rebote; dentro, motas casi quietas
      const e = z.t < 0.3 ? 0 : 1 - (1 - Math.min(1, (z.t - 0.3) / 0.35)) ** 3;
      z.m.scale.setScalar(Math.max(0.01, z.radius * (e + Math.sin(Math.min(1, e) * Math.PI) * 0.06)));
      z.m.material.uniforms.uTime.value = this.t;
      z.m.material.uniforms.uK.value = e * fade;
      if (z.t > 0.4 && Math.random() < 0.6) {
        const d = new THREE.Vector3(rand(1), rand(1) * 0.7, rand(1)).normalize().multiplyScalar(Math.random() * z.radius * 0.9);
        V.sparkle.emit({ pos: z.pos.clone().add(d), vel: new THREE.Vector3(rand(0.15), rand(0.15), rand(0.15)), life: 2.2, size: [0.16, 0.05], color: ['#d9d0ff', '#7ce8ff'], drag: 0 });
      }
      if (z.t > 0.3 && z.t - dt <= 0.3) {
        V.shockwave(z.pos, { normal: UP_V, radius: z.radius, life: 0.5, color: '#9f8cff', thick: 0.25 });
        V.flash(z.pos, { size: 5, color: '#b9a8ff', life: 0.2 });
      }
    } else if (z.kind === 'glue') {
      z.m.material.uniforms.uTime.value = this.t;
      z.m.material.uniforms.uK.value = (1 - (1 - k) ** 3) * (0.3 + 0.7 * fade);
      // Burbujas que suben del charco y revientan
      if (Math.random() < 0.35 * fade) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * z.radius * 0.8;
        V.add.emit({ pos: new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.ground + 0.05, z.pos.z + Math.sin(a) * r), vel: new THREE.Vector3(0, 0.5, 0), life: 0.6, size: [0.05, 0.28], color: ['#ffc4e6', '#ff7ac8'], alpha: [0.8, 0], drag: 1 });
      }
    } else if (z.kind === 'gas') {
      // Nube tóxica que se arremolina, crece y se queda baja, con burbujitas brillantes
      const n = Math.round(4 * fade);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * z.radius * k;
        const p = new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.ground + 0.3 + Math.random() * z.radius * 0.7, z.pos.z + Math.sin(a) * r);
        V.smoke.emit({ pos: p, vel: new THREE.Vector3(-Math.sin(a), 0.15, Math.cos(a)).multiplyScalar(0.6 + Math.random()), life: 1.6 + Math.random(), size: [1, 2.6 + Math.random() * 1.2],
          color: [Math.random() < 0.5 ? '#9ee04a' : '#c8ef5c', '#4c7a2a'], alpha: [0.38, 0], drag: 0.6, spin: rand(0.8) });
      }
      if (Math.random() < 0.4 * fade) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * z.radius;
        V.add.emit({ pos: new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.ground + 0.2 + Math.random() * 1.5, z.pos.z + Math.sin(a) * r), vel: new THREE.Vector3(0, 0.6, 0), life: 0.9, size: [0.12, 0.2], color: ['#e8ff8a', '#7aff3c'], alpha: [0.9, 0], drag: 1 });
      }
      if (z.t < 0.5) V.smoke.emit({ pos: z.pos.clone(), vel: new THREE.Vector3(rand(6), 4 + Math.random() * 3, rand(6)), life: 0.7, size: [0.3, 1.2], color: ['#e2ff8a', '#7fcf3a'], alpha: [0.6, 0], drag: 3 });
    }
  };

  P.updateNew = function (dt) {
    // Granadas en vuelo (el tiempo lento también las frena)
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      const ndt = dt * this.slowAt(n.pos);
      n.t += ndt;
      n.vel.y -= 18 * ndt;
      if (this.portalPass(n.pos, n.vel, ndt)) { n.m.position.copy(n.pos); continue; } // por el portal
      const step = n.vel.length() * ndt;
      _ray.origin.copy(n.pos);
      _ray.direction.copy(n.vel).normalize();
      const wall = this.world.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (wall && wall.distance < step + 0.12 && !portalHoleAt(this.world.portalHoles ?? [], wall.point, 0.1)) {
        const nn = wall.face.normal.clone();
        if (nn.dot(_ray.direction) > 0) nn.negate();
        n.vel.addScaledVector(nn, -1.45 * n.vel.dot(nn)).multiplyScalar(0.6);
      } else n.pos.addScaledVector(n.vel, ndt);
      n.m.position.copy(n.pos);
      n.m.rotation.x += 9 * ndt; n.m.rotation.z += 6 * ndt;
      if (n.t >= n.def.fuse) {
        this.remove(n.m);
        this.nades.splice(i, 1);
        this.openZone(n.pos, n.def, n.owner);
      }
    }

    // Nubes: crecen, actúan sobre quien esté dentro y se desvanecen al final
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      if (z.kind === 'trail') {
        const k = z.t / z.life;
        z.m.material.opacity = z.op * (1 - k);
        if (z.spin) z.m.rotation.y = z.spin[0] + (z.spin[1] - z.spin[0]) * Math.min(1, k * 1.6);
        if (z.t >= z.life) { this.remove(z.m); this.zones.splice(i, 1); }
        continue;
      }
      const life = z.def.duration;
      const fade = Math.max(0, Math.min(1, (life - z.t) / 0.6));
      this.zoneFx(z, dt, fade);
      // El gas hace daño a golpes de medio segundo
      z.acc = (z.acc ?? 0) + dt;
      const tick = z.acc >= 0.5;
      if (tick) z.acc -= 0.5;
      // También afectan a quien la lanzó (si te metes en tu propia nube, te comes el efecto)
      for (const t of this.targets) {
        if (!t.alive) continue;
        if (t.center(_v).distanceTo(z.pos) > z.radius) continue;
        // El pegamento solo atrapa a quien pisa el charco
        if (z.kind === 'glue' && (t.state === 'air' || Math.abs((t.position?.y ?? _v.y) - z.ground) > 0.8)) continue;
        if (z.kind === 'gas') { if (tick) t.takeDamage(z.def.dps * 0.5, 'body', z.owner, { source: z.def.id, point: _v.clone() }); }
        else if (z.kind === 'time') t.slowFor?.(z.def.slow, 0.1);
        else if (z.kind === 'glue') t.glueFor?.(0.1);
      }
      if (z.t >= life) {
        if (z.kind === 'time') { this.vfx.shockwave(z.pos, { normal: UP_V, radius: z.radius * 1.2, life: 0.4, color: '#b9a8ff', thick: 0.2 }); this.vfx.flash(z.pos, { size: 4, color: '#d9d0ff', life: 0.15 }); }
        this.remove(z.m); this.zones.splice(i, 1);
      }
    }

    // Tridentes: vuelan con algo de caída, apuntando hacia donde van
    for (let i = this.tridents.length - 1; i >= 0; i--) {
      const tr = this.tridents[i];
      tr.t += dt;
      if (tr.stuck) {
        if (tr.follow) tr.m.position.copy(tr.follow.center());
        // Vibración al clavarse ("boing" que se apaga)
        if (tr.baseQ && tr.t < 1.2) {
          const w = Math.exp(-tr.t * 4.5) * 0.16 * Math.sin(tr.t * 55);
          tr.m.quaternion.copy(tr.baseQ).multiply(_wq.setFromAxisAngle(_wx, w));
        }
        if (tr.t > 6) { this.remove(tr.m); this.tridents.splice(i, 1); }
        continue;
      }
      const tdt = dt * this.slowAt(tr.pos);
      // Sin gravedad: va recto hacia donde apuntaste (y si entra por un portal, sale por el otro)
      if (this.portalPass(tr.pos, tr.vel, tdt)) { tr.crossed = true; tr.m.position.copy(tr.pos); tr.m.lookAt(_v.copy(tr.pos).sub(_a.copy(tr.vel).normalize())); continue; }
      const dir = _a.copy(tr.vel).normalize();
      tr.m.lookAt(_v.copy(tr.pos).sub(dir)); // las púas (-Z) delante
      const hit = castShot(this.world, this.foes(tr.owner, tr.crossed), tr.pos, dir, tr.vel.length() * tdt + 0.4, tr.owner);
      if (hit?.target) {
        const t = hit.target;
        // Se lo lleva ensartado en línea recta y lo clava en la pared de detrás (vivo o no)
        const dmg = () => t.takeDamage(tr.def.damage, hit.zone, tr.owner, { source: tr.def.id, push: dir.clone(), point: hit.point });
        if (t.isPlayer && t.alive && !t.pinned) t.pinAgainst?.(dir, dmg); // a ti: vuelas a la pared y el daño llega al clavarte
        else { dmg(); if (!t.isPlayer) this.pinDummy(t, dir, { tack: false, flat: true }); }
        this.pow(hit.point, 1.3, '#ffd23c');
        this.sound.stabWall();
        tr.stuck = true; tr.t = 0; tr.follow = t;
        continue;
      }
      if (hit) {
        tr.pos.copy(hit.point).addScaledVector(dir, 0.35);
        tr.m.position.copy(tr.pos);
        tr.stuck = true; tr.t = 0;
        tr.baseQ = tr.m.quaternion.clone();
        this.vfx.burst(hit.point, { count: 14, speed: 5, dir: hit.normal, cone: 0.6, life: 0.4, size: [0.14, 0], color: ['#ffffff', '#c9b28a'], gravity: 10 });
        this.debris.burst(hit.point.clone().addScaledVector(hit.normal, 0.1), 4, 4, 0.6);
        this.sound.stabWall();
        continue;
      }
      tr.pos.addScaledVector(tr.vel, tdt);
      tr.m.position.copy(tr.pos);
      if (tr.t > 4) { this.remove(tr.m); this.tridents.splice(i, 1); }
    }

    // Shurikens
    for (let i = this.shurikenList.length - 1; i >= 0; i--) {
      const s = this.shurikenList[i];
      s.t += dt;
      if (s.stuck) {
        // Vibra al clavarse (como un cuchillo lanzado)
        if (s.baseQ && s.t < 0.8) s.m.quaternion.copy(s.baseQ).multiply(_wq.setFromAxisAngle(_wx, Math.exp(-s.t * 6) * 0.25 * Math.sin(s.t * 70)));
        if (s.t > 5) { this.remove(s.m); this.shurikenList.splice(i, 1); }
        continue;
      }
      const sdt = dt * this.slowAt(s.pos);
      s.vel.y -= 2 * sdt;
      s.m.rotation.y += 30 * sdt;
      if (this.portalPass(s.pos, s.vel, sdt)) { s.crossed = true; s.m.position.copy(s.pos); continue; } // por el portal
      const step = s.vel.length() * sdt;
      const dir = _a.copy(s.vel).normalize();
      const hit = castShot(this.world, this.foes(s.owner, s.crossed), s.pos, dir, step, s.owner);
      if (hit?.target) {
        hit.target.takeDamage(s.def.damage, hit.zone, s.owner, { source: s.def.id, push: dir.clone(), point: hit.point });
        this.effects.hitSparks(hit.point, hit.zone === 'head');
        this.vfx.burst(hit.point, { count: 14, speed: 6, life: 0.4, size: [0.16, 0], color: ['#ffffff', '#ff4f4f'], gravity: 8 });
        if (s.owner === this.player) this.onStarHit?.(hit);
        this.remove(s.m); this.shurikenList.splice(i, 1);
        continue;
      }
      if (hit) {
        // Clavado en la pared: chispas metálicas
        this.vfx.burst(hit.point, { count: 10, speed: 5, dir: hit.normal, cone: 0.5, life: 0.35, size: [0.12, 0], color: ['#ffffff', '#ffd27a'], gravity: 12 });
        s.pos.copy(hit.point).addScaledVector(dir, 0.04);
        s.m.position.copy(s.pos);
        s.baseQ = s.m.quaternion.clone();
        s.stuck = true; s.t = 0;
        this.sound.stabWall();
        continue;
      }
      s.pos.addScaledVector(s.vel, sdt);
      s.m.position.copy(s.pos);
      // Estela: brillo plateado y destellos que se quedan atrás
      this.vfx.add.emit({ pos: s.pos.clone(), life: 0.18, size: [0.45, 0.1], color: ['#dff6ff', '#6fb8ff'], alpha: [0.7, 0], drag: 0 });
      if (Math.random() < 0.5) this.vfx.sparkle.emit({ pos: s.pos.clone(), vel: new THREE.Vector3(rand(0.5), rand(0.5), rand(0.5)), life: 0.3, size: [0.18, 0], color: ['#ffffff'], drag: 2 });
      if (s.t > 3) { this.remove(s.m); this.shurikenList.splice(i, 1); }
    }
  };
}
