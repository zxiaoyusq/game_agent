import * as THREE from 'three';
import { MOVE } from '../core/config.js';
import {
  WEAPONS, DEFAULT_LOADOUT, SLOT_ORDER, RECOIL_RECOVERY, BLOOM_DECAY, computeDamage, startAmmo,
} from './weapons.js';
import { castShot, lineBlocked } from './hitscan.js';
import { shootHitscan } from './fire.js';
import { BULLET_COLORS } from './Specials.js';
import { weaponName } from '../system/i18n/index.js';

const _origin = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _v = new THREE.Vector3();

const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const MELEE_KINDS = new Set(['melee', 'hammer', 'bat', 'glove', 'pan', 'blink', 'trident']);

// Armas del jugador: 4 huecos (1 cuerpo a cuerpo, 2 distancia, 3 control, 4 explosiva), munición, recarga,
// dispersión, retroceso, apuntado (clic derecho) y el disparo de cada tipo de arma del ARSENAL.
// targets: objetos con raycast()/takeDamage()/center()/launch()/alive (los muñecos)
export class WeaponSystem {
  constructor({ player, camera, world, effects, hud, sound, viewmodel, specials, loadout = DEFAULT_LOADOUT, targets = [] }) {
    Object.assign(this, { player, camera, world, effects, hud, sound, viewmodel, specials, targets });

    this.index = 0;
    this.lastIndex = 1;
    this.cooldown = 0;
    this.equipTimer = 0;
    this.reloadTimer = 0;
    this.autoReloadTimer = -1;
    this.bloom = 0;
    this.recoilDebt = 0;
    this.timeSinceShot = 99;
    this.aim = 0; // 0 = cadera, 1 = apuntando
    this.charge = 0; // bate: tiempo cargando
    this.spin = 0; // minigun: tiempo girando
    this.shotCount = 0;
    this.slam = null; // mazo: golpe en curso
    this.groundT = 0;
    this.onShake = null; // (cantidad) => void
    this.onHitstop = null; // (segundos) => void
    this.onNamedCombo = null; // (objetivo, 'sky_snipe' | ...) => void
    this.setLoadout(loadout);
  }

  setLoadout(loadout) {
    this.loadout = { ...DEFAULT_LOADOUT, ...loadout };
    this.slots = SLOT_ORDER.map((slot) => {
      const def = WEAPONS[this.loadout[slot]];
      return { def, ammo: startAmmo(def), rt: 0 };
    });
    // Al cambiar de armas (Arsenal) se sigue con el mismo hueco en la mano
    const keep = Math.min(this.index ?? 0, this.slots.length - 1);
    this.index = keep;
    this.refreshSlotNames();
    this.equip(keep, true);
  }

  // Vuelve a escribir los nombres de los huecos (también al cambiar de idioma)
  refreshSlotNames() {
    this.hud.setSlots(this.slots.map((s) => weaponName(s.def.id)), this.index, this.slots.map((s) => s.def.id));
  }

  get slot() { return this.slots[this.index]; }
  get def() { return this.slot.def; }
  get reloading() { return this.reloadTimer > 0; }
  get scoped() { return !!this.def.scope && this.aim > 0.85; }

  equip(i, silent = false) {
    if (i < 0 || i >= this.slots.length || (i === this.index && !silent)) return;
    if (i !== this.index) this.lastIndex = this.index;
    this.index = i;
    this.reloadTimer = 0;
    this.autoReloadTimer = -1;
    this.charge = 0;
    this.spin = 0;
    this.equipTimer = this.def.equipTime;
    this.cooldown = 0;
    this.viewmodel.setWeapon(this.def.id);
    this.hud.setSlots(null, i);
    this.sound.stopReload(); // cambiar de arma corta la recarga
    if (!silent) this.sound.equip();
    // Si se cambia con el cargador vacío, recarga al sacarla
    if (this.usesMagazine(this.def) && this.slot.ammo === 0) this.autoReloadTimer = this.def.equipTime;
  }

  usesMagazine(d) {
    return d.kind === 'gun' || d.kind === 'shuriken';
  }

  startReload() {
    const d = this.def;
    if (!this.usesMagazine(d) || this.reloading || this.slot.ammo >= d.magSize) return;
    this.reloadTimer = d.reloadTime;
    this.autoReloadTimer = -1;
    this.sound.reloadStart(d.id, d.reloadTime, d.magSize - this.slot.ammo);
  }

  update(dt, input) {
    const p = this.player;

    // --- Cambio de arma: 1-4, Q (la anterior) o rueda del ratón ---
    const slot = input.slotPressed;
    if (slot !== null) this.equip(slot);
    else if (input.quickSwitchPressed) this.equip(this.lastIndex);
    else if (input.cycleWeapon) {
      const n = this.slots.length;
      this.equip((this.index + input.cycleWeapon + n) % n);
    }

    const d = this.def;
    this.cooldown -= dt;
    this.equipTimer -= dt;
    this.timeSinceShot += dt;

    // --- Recarga (cargador) y recarga por tiempo (agujero negro) ---
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.slot.ammo = d.magSize;
        this.sound.reloadEnd(d.id);
      }
    }
    if (this.autoReloadTimer >= 0) {
      this.autoReloadTimer -= dt;
      if (this.autoReloadTimer < 0) this.startReload();
    }
    if (input.reloadPressed) this.startReload();
    for (const s of this.slots) {
      if (!s.def.recharge || s.ammo >= s.def.count) continue;
      s.rt += dt;
      if (s.rt >= s.def.recharge) { s.rt = 0; s.ammo++; }
    }

    // --- Apuntar (clic derecho) con cualquier arma, también mientras te deslizas ---
    const wantsAim = input.aimHeld && !this.reloading;
    this.aim = damp(this.aim, wantsAim ? 1 : 0, d.scope ? 9 : 12, dt); // transición suave
    if (this.aim < 0.001) this.aim = 0;
    p.aim = this.aim;
    const adsSpeed = d.adsSpeed ?? 1;
    p.speedMult = d.moveSpeed * (1 + (adsSpeed - 1) * this.aim);
    p.fovMult = 1 + ((d.adsFov ?? 0.88) - 1) * this.aim; // sin zoom propio: uno suave
    this.updateDash(dt);

    // --- Disparo ---
    const ready = this.cooldown <= 0 && this.equipTimer <= 0 && !this.reloading;
    if (d.kind === 'bat') this.updateBat(dt, input, ready);
    else {
      const trigger = d.auto ? input.fireHeld : input.firePressed;
      if (d.spinUp) {
        // Minigun Tostadora: 0,6 s girando antes de empezar a disparar
        const before = this.spin;
        this.spin = input.fireHeld ? Math.min(d.spinUp, this.spin + dt) : Math.max(0, this.spin - dt * 2);
        if (input.fireHeld && Math.floor(before * 15) !== Math.floor(this.spin * 15)) this.sound.spin(this.spin / d.spinUp);
        if (trigger && ready && this.spin >= d.spinUp) this.fire(d, input);
      } else if (trigger && ready) this.fire(d, input);
      else if (d.kind === 'scale' && input.reloadPressed && ready) this.fireScale(true); // R = agrandar (el clic derecho apunta)
    }
    this.updateSlam(dt);
    // Láser: el daño va por ticks, pero el rayo se dibuja cada frame (sin parpadeos al moverte)

    // METEORITO dura hasta que vuelves a pisar el suelo (sin golpear con el mazo)
    if (p.grounded && !this.slam) {
      this.groundT += dt;
      if (this.groundT > 0.12) p.meteor = false;
    } else this.groundT = 0;

    // --- Recuperación de dispersión y retroceso ---
    this.bloom *= Math.exp(-BLOOM_DECAY * dt);
    if (this.timeSinceShot > 0.12 && this.recoilDebt > 0) {
      const r = Math.min(this.recoilDebt, RECOIL_RECOVERY * dt);
      p.pitch -= r;
      this.recoilDebt -= r;
    }

    this.updateHud();
  }

  fire(d, input) {
    switch (d.kind) {
      case 'melee': this.melee(); break;
      case 'hammer': this.startSlam(); break;
      case 'hook': this.fireHook(); break;
      case 'gum': this.fireGum(); break;
      case 'wind': this.fireWind(); break;
      case 'portal': this.firePortal(); break;
      case 'blackhole': this.throwHole(); break;
      case 'glove': this.fireGlove(); break;
      case 'pan': this.panSwing(); break;
      case 'laser': this.fireLaser(); break;
      case 'gravity': this.fireGravity(); break;
      case 'bighead': case 'iceboots': this.fireStatus(); break;
      case 'shuriken': this.throwStars(); break;
      case 'zonenade': this.throwZoneNade(); break;
      case 'blink': this.kineticSlash(); break;
      case 'trident': this.throwTrident(); break;
      case 'balloon': this.fireBalloon(); break;
      case 'scale': this.fireScale(false); break;
      case 'freeze': this.fireFreeze(); break;
      case 'bowling': this.fireBowling(); break;
      case 'mine': this.placeMine(); break;
      case 'duck': this.throwDuck(); break;
      default:
        if (this.slot.ammo > 0) this.fireGun();
        else if (input.firePressed) {
          this.sound.empty();
          this.startReload();
        }
    }
  }

  currentSpread() {
    const d = this.def, s = d.spread, p = this.player;
    if (!s) return 0;
    const moveF = Math.min(p.horizontalSpeed / MOVE.walkSpeed, 1.3);
    let spread = s.hip + (s.ads - s.hip) * this.aim;
    spread += s.move * moveF * (1 - 0.7 * this.aim);
    if (!p.grounded) spread += s.air;
    spread += this.bloom;
    if (p.crouching && p.grounded && !p.sliding) spread *= 0.75;
    return spread;
  }

  cameraBasis() {
    this.camera.updateMatrixWorld();
    this.camera.getWorldPosition(_origin);
    _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    _up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
  }

  muzzlePosition() {
    const hip = 1 - this.aim;
    return _muzzle.copy(_origin)
      .addScaledVector(_fwd, 0.6)
      .addScaledVector(_right, 0.17 * hip)
      .addScaledVector(_up, -0.12 * hip - 0.04);
  }

  // Boca del arma tal como se ve en pantalla: el arma va en otra escena con otra cámara (otro FOV),
  // así que se proyecta su boca a la pantalla y se lleva a la cámara del mundo a la misma distancia
  muzzleVisible() {
    const vm = this.viewmodel, m = vm.current, fl = m?.userData.flash;
    if (!fl || !vm.holder.visible) return this.muzzlePosition().clone();
    vm.holder.updateMatrixWorld(true);
    const p = fl.parent.getWorldPosition(new THREE.Vector3());
    vm.camera.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const dist = p.distanceTo(vm.camera.position);
    p.project(vm.camera);
    p.z = 0.5;
    p.unproject(this.camera).sub(_origin).normalize().multiplyScalar(dist).add(_origin);
    return p;
  }

  // Boca del arma ahora mismo (para la cadena del gancho)
  muzzleNow() {
    this.cameraBasis();
    return this.muzzlePosition().clone();
  }

  // Objetivo más cercano dentro del alcance y del cono frontal, sin paredes en medio
  meleeTarget(range, arc = 0.6) {
    this.cameraBasis();
    let best = null, bestDist = Infinity;
    for (const t of this.targets) {
      if (!t.alive) continue;
      const c = t.center();
      const dist = c.distanceTo(_origin);
      if (dist > range + 0.5 || dist >= bestDist) continue;
      _dir.subVectors(c, _origin).divideScalar(dist);
      if (_dir.dot(_fwd) < arc) continue;
      if (lineBlocked(this.world, _origin, c)) continue;
      best = t;
      bestDist = dist;
    }
    return best ? { t: best, dist: bestDist } : null;
  }

  // Todos los objetivos dentro del alcance y del cono (barridos)
  meleeTargets(range, arc) {
    this.cameraBasis();
    const out = [];
    for (const t of this.targets) {
      if (!t.alive) continue;
      const c = t.center();
      const dist = c.distanceTo(_origin);
      if (dist > range + 0.5) continue;
      _dir.subVectors(c, _origin).divideScalar(dist);
      if (_dir.dot(_fwd) < arc || lineBlocked(this.world, _origin, c)) continue;
      out.push({ t, dist });
    }
    return out;
  }

  afterShot(d) {
    const p = this.player;
    this.heat = Math.min(1, (this.heat ?? 0) + (d.pellets > 1 ? 0.35 : 0.12)); // el cañón se calienta
    // Casquillo: sale a la derecha del arma girando y rebota por el suelo
    this.cameraBasis();
    this.specials.muzzleFlash(this.muzzleVisible(), d.confetti ? '#ff8ad8' : '#ffc070', d.pellets > 1 ? 9 : 5);
    if (d.kind === 'gun' && d.bullet !== 'tack' && !d.confetti) {
      const at = this.muzzleVisible().clone().addScaledVector(_fwd, -0.25).addScaledVector(_right, 0.08);
      this.specials.casings.eject(at, _right, _up, p.velocity, d.pellets > 1 ? 1.6 : d.id === 'sniper' ? 1.4 : 1);
    }
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.timeSinceShot = 0;
    this.bloom = Math.min(this.bloom + d.spread.bloomPerShot, d.spread.bloomMax);
    // Apuntando, el retroceso y el temblor son mucho menores (la mira no debe bailar)
    const kick = d.recoil.pitch * (1 - 0.55 * this.aim);
    p.pitch += kick;
    this.recoilDebt += kick;
    p.yaw += (Math.random() - 0.5) * 2 * d.recoil.yaw * (1 - 0.6 * this.aim);
    this.viewmodel.onFire();
    this.onShake?.(d.recoil.pitch * 2.5 * (1 - 0.8 * this.aim));
    if (this.slot.ammo === 0) this.autoReloadTimer = 0.25;
  }

  // ---------- Armas de fuego (Rivals) y Francotirador Chincheta ----------
  fireGun() {
    const d = this.def;
    this.cameraBasis();
    // Quién estaba volando antes del disparo (SKY SNIPE)
    const flying = new Set(this.targets.filter((t) => t.airborne));
    const hits = new Map(); // varios perdigones al mismo objetivo: se suma y se muestra una vez
    const muzzle = this.muzzlePosition().clone();
    shootHitscan({
      world: this.world, targets: this.targets, def: d,
      origin: _origin, dir: _fwd, spread: this.currentSpread(), muzzle, shooter: this.player,
      // Agujero que se queda al rojo un instante y se enfría (como el láser, en pequeño)
      onImpact: (point, normal) => { this.sound.impact(0.8); if (normal) this.specials.scorch.spot(point, normal, d.pellets > 1 ? 0.07 : 0.11); },
      onPellet: (from, to, hit, dir, path) => {
        // Atravesando un portal: la bala se dibuja en dos tramos (hasta el portal y desde el otro)
        if (path?.length > 1) {
          path.forEach((sg, i) => this.specials.bullet(i === 0 ? from : sg.from, sg.to, BULLET_COLORS[d.id] ?? '#ffd84a', i === path.length - 1 ? hit : null));
          return;
        }
        if (d.bullet === 'tack') this.specials.tack(from, to, hit);
        else if (!d.tracerEvery || this.shotCount % d.tracerEvery === 0) this.specials.bullet(from, to, BULLET_COLORS[d.id] ?? (d.confetti ? '#ff6bd6' : '#ffd84a'), hit);
        else if (hit && !hit.target) this.effects.impact(hit.point, hit.normal);
      },
      onHit: (target, zone, point, dmg, killed, dir) => {
        const h = hits.get(target) ?? { dmg: 0, head: false, killed: false, point, dir };
        h.dmg += dmg;
        h.head ||= zone === 'head';
        h.killed ||= killed;
        hits.set(target, h);
      },
    });
    this.shotCount++;
    for (const [target, h] of hits) {
      this.feedback(h.point, h.head, h.killed, h.dmg);
      if (d.pin && target.isPlayer) target.pinAgainst?.(h.dir); // tu propia chincheta por un portal: a la pared
      else if (d.pin && h.killed) this.specials.pinDummy(target, h.dir);
      if (d.confetti && h.killed && target.vanish) this.specials.confettiKill(target);
      else if (d.confetti && target.alive && target.center().distanceTo(_origin) < 10) {
        // Confeti: lo manda de fiesta (volando y girando) con una lluvia de confeti
        target.launch?.(h.dir.clone().setY(0).normalize().multiplyScalar(d.knock).setY(9), { source: d.id, spin: 16 });
        this.specials.confettiPop(target.center());
      } else if (d.knock && target.alive && target.center().distanceTo(_origin) < 8) target.launch?.(h.dir.clone().setY(0).normalize().multiplyScalar(d.knock).setY(4), { source: d.id });
      if (d.id === 'francotirador_chincheta' && flying.has(target)) this.onNamedCombo?.(target, 'sky_snipe');
    }
    const SHOT_SOUND = { francotirador_chincheta: 'sniper', minigun_tostadora: 'smg', escopeta_confeti: 'shotgun' };
    this.sound.shot(SHOT_SOUND[d.id] ?? d.id);
    if (d.id === 'minigun_tostadora' && Math.random() < 0.12) this.sound.toaster();
    if (d.id === 'escopeta_confeti') {
      this.sound.confetti();
      const p = this.player;
      // Retroceso de fiesta: te empuja al revés de donde apuntas (al suelo = supersalto), sin acumular infinito
      const push = _v.copy(_fwd).multiplyScalar(-d.selfPush);
      p.velocity.x = THREE.MathUtils.clamp(p.velocity.x + push.x, -16, 16);
      p.velocity.z = THREE.MathUtils.clamp(p.velocity.z + push.z, -16, 16);
      if (push.y > 0) { p.velocity.y = Math.max(p.velocity.y, push.y); p.grounded = false; }
      this.specials.confettiBlast(muzzle, _fwd.clone());
    }
    if (d.spinUp) {
      // La minigun te empuja hacia atrás; en el aire, apuntando abajo, hace de mini jetpack
      const p = this.player;
      p.velocity.addScaledVector(_fwd, -0.45);
      if (!p.grounded && _fwd.y < -0.4) p.velocity.y = Math.min(p.velocity.y + 1.6, 7);
    }
    this.afterShot(d);
  }

  // ---------- Cuchillo y katana (Rivals) ----------
  melee() {
    const d = this.def;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.sound.swing(d.id);
    if (d.sweep) {
      // Espada grande: barrido largo en media circunferencia; golpea a todos los que haya delante
      const all = this.meleeTargets(d.range, d.arc);
      this.specials.swingArc(_origin.clone().addScaledVector(_up, -0.35), _fwd.clone(), d.range);
      for (const m of all) {
        const point = m.t.center();
        const killed = m.t.takeDamage(d.damage, 'body', this.player, { source: d.id, push: _fwd.clone(), point });
        this.feedback(point, false, killed, d.damage);
      }
      if (!all.length) this.hitWall(d.range);
      return;
    }
    const m = this.meleeTarget(d.range, d.arc);
    if (m) {
      const dmg = computeDamage(d, 'body', m.dist);
      const point = m.t.center();
      const killed = m.t.takeDamage(dmg, 'body', this.player, { source: d.id, push: _fwd.clone(), point });
      this.feedback(point, false, killed, dmg);
      return;
    }
    this.hitWall(d.range);
  }

  hitWall(range) {
    const hit = castShot(this.world, [], _origin, _fwd, range);
    if (hit) {
      this.effects.impact(hit.point, hit.normal);
      this.specials.pow(_v.copy(hit.point).addScaledVector(hit.normal, 0.1), 0.4);
      this.sound.impact(1);
    }
  }

  // ---------- Mazo Sísmico: salta, cae en picado y golpea el suelo ----------
  startSlam() {
    const p = this.player, d = this.def;
    if (this.slam) return;
    this.cooldown = d.fireInterval;
    if (p.grounded) { p.velocity.y = 12; p.grounded = false; }
    this.slam = { maxY: p.position.y, left: !p.grounded, t: 0, dove: false };
    this.sound.whoosh(0.35);
  }

  updateSlam(dt) {
    const s = this.slam, p = this.player;
    if (!s) return;
    s.t += dt;
    s.maxY = Math.max(s.maxY, p.position.y);
    if (!p.grounded) s.left = true;
    // En lo alto (o si ya caía), picado hacia el suelo
    if (s.left && !s.dove && p.velocity.y < 2.5) { s.dove = true; p.velocity.y = Math.min(p.velocity.y, -22); }
    if (s.left && p.grounded) this.doSlam(s.maxY - p.position.y);
    else if (s.t > 4) this.slam = null;
  }

  doSlam(fall) {
    const p = this.player, d = WEAPONS.mazo_sismico;
    this.slam = null;
    const meteor = !!p.meteor || fall > 9;
    const power = 1 + Math.min(fall, 20) / 3;
    this.viewmodel.onMelee();
    this.specials.slam(p.position.clone(), power, meteor, (t, f) => {
      const dmg = Math.round((d.damage + Math.min(fall, 20) * 3) * (0.5 + 0.5 * f) * (meteor ? 1.5 : 1));
      const point = t.center();
      const killed = t.takeDamage(dmg, 'body', null, { source: meteor ? 'meteorito' : 'mazo_sismico', push: _v.subVectors(point, p.position), point, noLaunch: true });
      this.feedback(point, false, killed, dmg, true);
    });
    p.meteor = false;
  }

  // ---------- Bate Home Run: clic flojo o mantener 1 s y soltar ----------
  updateBat(dt, input, ready) {
    const d = this.def;
    if (input.fireHeld && ready) {
      const before = this.charge;
      this.charge += dt;
      if (Math.floor(before * 10) !== Math.floor(this.charge * 10) && this.charge < d.chargeTime + 0.1) this.sound.charge(Math.min(1, this.charge / d.chargeTime));
    } else if (this.charge > 0) {
      this.batSwing(this.charge >= d.chargeTime);
      this.charge = 0;
    }
  }

  batSwing(charged) {
    const d = this.def, p = this.player;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.sound.whoosh(0.5);
    this.cameraBasis();
    this.specials.deflect(_origin, _fwd, 4); // devuelve proyectiles
    const m = this.meleeTarget(d.range, d.arc);
    if (!m) { this.hitWall(d.range); return; }
    const t = m.t, point = t.center();
    const flat = _v.copy(_fwd).setY(0).normalize();
    if (charged) {
      // ¡HOME RUN! Sale en línea recta, con poca gravedad, dando vueltas
      const rts = t.hookedAt !== undefined && this.specials.t - t.hookedAt < 2.5;
      const golf = t.frozenT > 0;
      const source = golf ? 'golf_helado' : rts ? 'return_to_sender' : 'homerun';
      const killed = t.takeDamage(d.chargedDamage, 'body', p, { source, push: flat.clone(), point, noLaunch: true });
      t.launch(flat.clone().multiplyScalar(golf ? 36 : 30).setY(golf ? 12 : 9), { source, spin: golf ? 6 : 16, gravityScale: 0.45, tag: { source, homerun: true } });
      this.specials.pow(point, 1.6, '#ffe14d');
      this.sound.homerun();
      this.onShake?.(0.5);
      this.onHitstop?.(0.1);
      this.feedback(point, false, killed, d.chargedDamage, true);
    } else {
      const killed = t.takeDamage(d.damage, 'body', p, { source: 'bate_home_run', push: flat.clone(), point });
      this.specials.pow(point, 0.7);
      this.sound.batHit();
      this.feedback(point, false, killed, d.damage, true);
    }
  }

  // ---------- Gancho de Boxeo ----------
  fireHook() {
    const d = this.def;
    this.cameraBasis();
    if (!this.specials.fireHook(this.muzzlePosition().clone(), _fwd.clone(), d, () => this.muzzleNow())) return;
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.onShake?.(0.08);
  }

  // ---------- Pistola de Chicle ----------
  fireGum() {
    const d = this.def;
    this.cameraBasis();
    this.specials.fireGum(this.muzzlePosition().clone(), _fwd.clone(), this.player.velocity, d);
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
  }

  // ---------- Cañón de Viento: empuja; al suelo = supersalto; en el aire, mini jetpack ----------
  fireWind() {
    const d = this.def, p = this.player;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.specials.wind(_origin.clone(), _fwd.clone(), this.player, this.muzzlePosition().clone());
    this.sound.wind();
    this.viewmodel.onFire();
    this.onShake?.(0.2);
    const ground = _fwd.y < -0.6 ? castShot(this.world, [], _origin, _fwd, 3.5) : null;
    if (ground && ground.normal.y > 0.6) {
      // Supersalto (y prepara el METEORITO)
      p.velocity.y = 19;
      p.velocity.x -= _fwd.x * 4; p.velocity.z -= _fwd.z * 4;
      p.grounded = false;
      p.meteor = true;
    } else if (!p.grounded) {
      p.velocity.addScaledVector(_fwd, -7);
    }
  }

  // ---------- Pistola de Portales ----------
  firePortal() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    // Rayo directo contra el mapa (sin atravesar portales: poner un portal "a través" de otro creaba bucles)
    const wall = this.world.bvh.raycastFirst(new THREE.Ray(_origin.clone(), _fwd.clone()), THREE.DoubleSide);
    if (!wall || wall.distance > d.range) { this.sound.empty(); return; }
    const n = wall.face.normal.clone();
    if (n.dot(_fwd) > 0) n.negate();
    // Solo en paredes completamente rectas (verticales): en suelo, techo o inclinadas no pasa nada
    const key = Math.abs(n.y) < 0.03 ? this.specials.placePortal(wall.point, n, _fwd.clone()) : null;
    if (!key) {
      this.sound.empty();
      this.effects.puff?.(wall.point.clone().addScaledVector(n, 0.1), 0.4, 0.4, 1.5);
      return;
    }
    this.specials.bullet(this.muzzlePosition().clone(), wall.point, key === 'A' ? '#ff8a1f' : '#2aa8ff');
  }

  // ---------- Granada Agujero Negro ----------
  throwHole() {
    const d = this.def;
    if (this.slot.ammo <= 0) { this.sound.empty(); this.cooldown = 0.3; return; }
    this.cameraBasis();
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.specials.throwHole(_origin.clone().addScaledVector(_fwd, 0.6).addScaledVector(_up, -0.15), _fwd.clone(), this.player.velocity, d);
    this.viewmodel.onMelee();
  }

  // ---------- Resto del ARSENAL ----------
  fireGlove() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.specials.glovePunch(_origin.clone(), _fwd.clone(), d, this.player, this.muzzleVisible().clone(),
      () => { this.cameraBasis(); return { pos: this.muzzleVisible(), dir: _fwd.clone() }; });
  }

  // Sartén: golpe que aturde y, durante 0,3 s, parry (refleja lo que te disparen y devuelve proyectiles)
  panSwing() {
    const d = this.def, p = this.player;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.sound.whoosh(0.4);
    p.parryUntil = performance.now() / 1000 + d.parry;
    this.cameraBasis();
    this.specials.deflect(_origin, _fwd, 4);
    const m = this.meleeTarget(d.range, d.arc);
    if (!m) return;
    const point = m.t.center();
    const killed = m.t.takeDamage(d.damage, 'head', p, { source: d.id, push: _fwd.clone(), point });
    m.t.stun?.(d.stun);
    this.specials.pow(point, 1, '#ffe14d');
    this.sound.clong();
    this.feedback(point, false, killed, d.damage, true);
  }

  fireLaser() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    const hit = this.specials.laser(_origin.clone(), _fwd.clone(), d, this.player, this.muzzleVisible());
    if (hit) this.feedback(hit.center(), false, !hit.alive, d.damage, true);
    if (Math.random() < 0.3) this.sound.spin(0.9);
  }

  // Pistola de Gravedad: mientras se mantiene el clic, el rayo sostiene al que haya agarrado
  // La Pistola de Gravedad no "dispara": el rayo se dibuja y sostiene cada frame en lateUpdate
  fireGravity() {
    this.cooldown = this.def.fireInterval;
  }

  // Después de colocar el arma en pantalla (viewmodel): los rayos continuos salen de la boca de ESTE frame.
  // Si se dibujaran antes, al girar rápido el rayo se quedaba un frame atrás y parecía no salir del arma.
  lateUpdate(input) {
    const d = this.def;
    // Humo del cañón: tras una ráfaga sale un hilo de humo de la boca que sube y se va
    this.heat = Math.max(0, (this.heat ?? 0) - 0.016 * 0.45);
    if (this.heat > 0.15 && this.timeSinceShot > 0.1 && this.player.alive && Math.random() < this.heat) {
      this.cameraBasis();
      const m = this.muzzleVisible();
      this.specials.vfx.smoke.emit({ pos: m, vel: new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.5 + Math.random() * 0.3, (Math.random() - 0.5) * 0.15),
        life: 1.1, size: [0.04, 0.3], color: ['#dcdcdc', '#9a9a9a'], alpha: [0.28 * this.heat, 0], drag: 1.2 });
    }
    // Bucle de sonido del láser y de la pistola de gravedad mientras se mantiene el clic
    const loopName = input.fireHeld && this.equipTimer <= 0 && this.player.alive ? (d.kind === 'laser' ? 'laser_loop' : d.kind === 'gravity' ? 'gravity_hold' : null) : null;
    if (loopName !== this.loopName) {
      try { this.loopSrc?.stop(); } catch { /* ya parado */ }
      this.loopSrc = loopName ? this.sound.loop(loopName) : null;
      this.loopName = loopName;
    }
    if (!input.fireHeld || this.equipTimer > 0 || !this.player.alive) return;
    if (d.kind === 'laser') {
      this.cameraBasis();
      this.specials.laserFx(this.player, _origin, _fwd, this.muzzleVisible(), d);
      this.onShake?.(0.018); this.player.fovMult *= 1.008; // potencia: un temblor suave mientras dispara
    } else if (d.kind === 'gravity') {
      this.cameraBasis();
      // Sin ningún temblor de cámara: con la gravitatoria se apunta con precisión
      this.specials.gravityBeam(_origin.clone(), _fwd.clone(), d, this.player, this.muzzleVisible().clone());
    }
  }

  // Pistola Cabezona / Botas de Hielo: disparo que cambia el estado de quien toca
  fireStatus() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    const t = this.specials.statusShot(_origin.clone(), _fwd.clone(), this.muzzlePosition().clone(), d);
    if (t) this.feedback(t.center(), d.kind === 'bighead', !t.alive, d.damage, true);
  }

  throwStars() {
    const d = this.def;
    if (this.slot.ammo <= 0) { this.startReload(); return; }
    this.cameraBasis();
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.specials.throwStars(_origin.clone().addScaledVector(_fwd, 0.5), _fwd.clone(), d);
  }

  throwZoneNade() {
    const d = this.def;
    if (this.slot.ammo <= 0) { this.sound.empty(); this.cooldown = 0.3; return; }
    this.cameraBasis();
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.specials.throwZoneNade(_origin.clone().addScaledVector(_fwd, 0.6).addScaledVector(_up, -0.15), _fwd.clone(), this.player.velocity, d);
    this.viewmodel.onMelee();
  }

  // Hoja Cinética: te teletransportas unos metros hacia delante (sin atravesar paredes) y cortas todo lo del camino
  kineticSlash() {
    const d = this.def, p = this.player;
    this.cooldown = d.fireInterval;
    this.cameraBasis();
    this.viewmodel.onMelee();
    this.sound.dash();
    _dir.set(_fwd.x, 0, _fwd.z);
    if (_dir.lengthSq() < 1e-4) return;
    _dir.normalize();
    // Hasta dónde se puede ir: rayos a la altura de rodillas y de pecho
    let dist = d.dash;
    for (const h of [0.5, 1.4]) {
      _v.copy(p.position).setY(p.position.y + h);
      const hit = castShot(this.world, [], _v, _dir, d.dash + 0.6);
      if (hit) dist = Math.min(dist, hit.distance - 0.6);
    }
    if (dist < 0.5) return;
    this.dash = { dir: _dir.clone(), left: dist, def: d, hit: new Set() };
    this.onShake?.(0.25);
    // Tajo visible delante de ti al arrancar
    this.specials.swingArc(p.position.clone().setY(p.position.y + 1.3).addScaledVector(_dir, 1.6), _dir, 2.2, '#5fe9ff');
  }

  // Avance de la Hoja Cinética: rapidísimo pero continuo (se ve que avanzas), cortando lo que cruzas
  updateDash(dt) {
    const s = this.dash, p = this.player;
    if (!s) return;
    const step = Math.min(s.left, s.def.dashSpeed * dt);
    const from = p.position.clone().setY(p.position.y + 1.1);
    p.position.addScaledVector(s.dir, step);
    p.velocity.set(0, 0, 0);
    s.left -= step;
    const to = p.position.clone().setY(p.position.y + 1.1);
    for (const h of this.specials.slashPath(from, to, s.def.width, s.def, p, s.hit)) this.feedback(h.t.center(), false, h.killed, s.def.damage);
    p.fovMult *= 1.22; // tirón de velocidad
    // Líneas de velocidad: estrías de luz que pasan a tu lado (en primera persona la estela queda detrás)
    const V = this.specials.vfx, eye = p.position.clone().setY(p.position.y + p.eyeHeight);
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 1.2;
      const side = new THREE.Vector3(-s.dir.z, 0, s.dir.x);
      const pos = eye.clone().addScaledVector(s.dir, 3 + Math.random() * 4).addScaledVector(side, Math.cos(a) * r).add(new THREE.Vector3(0, Math.sin(a) * r * 0.7, 0));
      const vel = s.dir.clone().multiplyScalar(-s.def.dashSpeed * 0.6);
      for (let j = 0; j < 5; j++) V.add.emit({ pos: pos.clone().addScaledVector(s.dir, j * 0.22), vel, life: 0.16, size: [0.16 - j * 0.02, 0.03], color: ['#e6fdff', '#3cc8ff'], alpha: [0.9 - j * 0.12, 0], drag: 0 });
    }
    if (s.left <= 1e-3) {
      p.velocity.x = s.dir.x * 8; p.velocity.z = s.dir.z * 8;
      this.dash = null;
    }
  }

  // Tridente: se lanza (vuelve a la mano cuando acaba el enfriamiento)
  throwTrident() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.sound.whoosh(0.6);
    this.specials.throwTrident(_origin.clone().addScaledVector(_fwd, 0.6), _fwd.clone(), d);
  }

  fireBalloon() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.specials.fireBalloon(this.muzzlePosition().clone(), _fwd.clone(), d);
  }

  fireScale(grow) {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.specials.scaleShot(_origin.clone(), _fwd.clone(), this.muzzlePosition().clone(), grow, d);
  }

  fireFreeze() {
    const d = this.def;
    this.cameraBasis();
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.specials.freezeShot(_origin.clone(), _fwd.clone(), this.muzzlePosition().clone(), d);
  }

  fireBowling() {
    const d = this.def;
    if (this.slot.ammo <= 0) { this.sound.empty(); this.cooldown = 0.3; return; }
    this.cameraBasis();
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.viewmodel.onFire();
    this.onShake?.(0.2);
    this.specials.fireBowling(this.muzzlePosition().clone(), _fwd.clone());
  }

  // Mina trampolín: donde mires (si es suelo cerca) o a tus pies
  placeMine() {
    const d = this.def, p = this.player;
    if (this.slot.ammo <= 0) { this.sound.empty(); this.cooldown = 0.3; return; }
    this.cameraBasis();
    const hit = castShot(this.world, [], _origin, _fwd, d.range);
    let point;
    if (hit && hit.normal.y > 0.7) point = hit.point.clone();
    else {
      const x = p.position.x - Math.sin(p.yaw) * 1.6, z = p.position.z - Math.cos(p.yaw) * 1.6;
      point = new THREE.Vector3(x, this.world.groundAt?.(x, z, p.position.y + 1) ?? p.position.y, z);
    }
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.specials.placeMine(point, p, _origin.clone().addScaledVector(_fwd, 0.5).addScaledVector(_up, -0.3));
  }

  throwDuck() {
    const d = this.def, p = this.player;
    if (this.slot.ammo <= 0) { this.sound.empty(); this.cooldown = 0.3; return; }
    this.slot.ammo--;
    this.cooldown = d.fireInterval;
    this.viewmodel.onMelee();
    this.sound.quack(1);
    this.specials.spawnDuck(new THREE.Vector3(p.position.x - Math.sin(p.yaw) * 1.5, p.position.y, p.position.z - Math.cos(p.yaw) * 1.5));
  }

  // Respuesta al acertar a un objetivo: chispas, marca en la mira, número de daño y sonido
  feedback(point, head, killed, dmg, silent = false) {
    this.effects.hitSparks(point, head);
    // impacto: onda + rayas (y palabra de cómic al matar o en la cabeza a veces)
    this.specials?.pow(point, killed ? 0.95 : head ? 0.75 : 0.4, head ? '#ffd23c' : '#ffffff');
    this.hud.hitmarker(killed ? 'kill' : head ? 'head' : 'hit');
    if (dmg > 0) this.hud.damageNumber(point, dmg, head, killed);
    if (!silent) this.sound.hit(head);
    if (killed) this.sound.kill();
  }

  updateHud() {
    const d = this.def, s = this.slot;
    let reloadFrac = this.reloading ? 1 - this.reloadTimer / d.reloadTime : -1;
    if (d.kind === 'bat' && this.charge > 0) reloadFrac = Math.min(1, this.charge / d.chargeTime);
    // (la recarga por tiempo de las explosivas ya no enseña la barra: solo recargar, cargar el bate o girar la minigun)
    const ammo = this.usesMagazine(d) || d.count ? s.ammo : null;
    if (d.spinUp && this.spin > 0 && this.spin < d.spinUp) reloadFrac = this.spin / d.spinUp; // la minigun girando
    this.hud.setWeapon(weaponName(d.id), ammo, d.magSize ?? d.count ?? null, reloadFrac);

    // Separación de la mira según la dispersión real
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const gap = 4 + (Math.tan(this.currentSpread()) / Math.tan(fov / 2)) * (window.innerHeight / 2);
    const mode = MELEE_KINDS.has(d.kind) ? 'melee' : this.aim > 0.6 ? 'ads' : 'hip';
    this.hud.setCrosshair(gap, mode);
    this.hud.setScope(this.scoped);
    if (this.scoped !== !!this.wasScoped) {
      this.wasScoped = this.scoped;
      this.sound.scope(this.scoped);
    }
  }

  // Datos para animar el arma en primera persona
  viewmodelState() {
    const d = this.def;
    const charge = d.kind === 'bat' ? Math.min(1, this.charge / d.chargeTime) : this.slam ? 1 : 0;
    return {
      aim: this.aim,
      reloadFrac: this.reloading ? 1 - this.reloadTimer / d.reloadTime : -1,
      equipFrac: 1 - Math.max(this.equipTimer, 0) / d.equipTime,
      hidden: this.scoped,
      charge,
    };
  }
}
