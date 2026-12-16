import * as THREE from 'three';
import { MOVE, SIZE } from '../core/config.js';
import { Player } from '../player/Player.js';
import { Dummy } from '../characters/Dummy.js';
import { WEAPONS, startAmmo, computeDamage } from '../weapons/weapons.js';
import { lineBlocked } from '../weapons/hitscan.js';
import { shootHitscan } from '../weapons/fire.js';
import { BULLET_COLORS } from '../weapons/Specials.js';
import { spatial } from '../system/SoundFX.js';
import { HumanBrain } from './HumanBrain.js';
import { skillParams, randomPersonality } from './profiles.js';

const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _center = new THREE.Vector3();
const _v = new THREE.Vector3();
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rand = (a, b) => a + Math.random() * (b - a);

const BOT_SPEED = 0.76; // un 20 % más lentos que antes

// Armas que suele elegir cada personalidad (de Rivals) + el arma especial del arsenal
const PRIMARY_BY_PERSONA = {
  aggressive: ['smg', 'shotgun', 'rifle', 'minigun_tostadora'],
  reckless: ['shotgun', 'smg', 'escopeta_confeti'],
  tactical: ['rifle', 'smg', 'francotirador_chincheta'],
  marksman: ['sniper', 'francotirador_chincheta', 'rifle'],
};
// Los bots usan las mismas armas locas que tú (las que te pueden lanzar por los aires, congelar, pegar al suelo...)
const SPECIALS = [
  'mazo_sismico', 'gancho_boxeo', 'canon_viento', 'pistola_chicle', 'granada_agujero_negro', 'pato_kamikaze', 'bazuca_bolos',
  'guante_muelle', 'rayo_hielo', 'granada_tiempo', 'granada_gas', 'granada_pegamento', 'pistola_botas_hielo', 'shurikens',
  'tridente', 'tridente', // te ensarta y te clava en la pared
];

export function randomBotLoadout(personaKey) {
  return {
    primary: pick(PRIMARY_BY_PERSONA[personaKey] ?? ['rifle']),
    secondary: pick(['pistol', 'pistol', 'revolver']),
    melee: pick(['knife', 'katana', 'bate_home_run', 'bate_home_run', 'sarten_rebote']),
    special: pick(SPECIALS),
  };
}

// Etiqueta con el nombre, encima de la barra de vida
function nameSprite(name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const g = c.getContext('2d');
  g.font = 'bold 28px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(15,20,40,0.85)';
  g.strokeText(name, 128, 24);
  g.fillStyle = '#ffffff';
  g.fillText(name, 128, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.6, 0.3, 1);
  return sp;
}

// Bot de Rivals con el personaje cartoon: un muñeco (con toda su física de volteretas, caídas, chincheta...)
// que, cuando está de pie, se mueve con la misma física que el jugador guiado por la IA de Rivals (HumanBrain).
export class Bot extends Dummy {
  constructor({ scene, world, nav, specials, sound, effects, player, name, color, skill = 0.5, persona = randomPersonality() }) {
    const loadout = randomBotLoadout(persona.key);
    super(scene, world, { position: world.spawn.pos.clone(), color, weaponId: loadout.primary, name, torso: 0.35 });
    Object.assign(this, { nav, specials, sound, effects, listener: player, player });
    this.isBot = true;
    this.map = world;
    this.body = new Player(world);
    this.input = { moveX: 0, moveY: 0, sprint: true, jumpPressed: false, crouchHeld: false, crouchPressed: false, lookX: 0, lookY: 0 };
    this.targets = []; // enemigos (jugador y los demás bots)
    this.hittables = []; // lo que paran sus balas (también los muñecos de práctica)
    this.noises = [];
    this.kills = 0;
    this.setLoadout(loadout);
    this.brain = new HumanBrain(this);
    this.brain.configure(skillParams(skill), persona);
    this.tag3d = nameSprite(name);
    scene.add(this.tag3d);
    this.ready = true;
    this.reset();
  }

  setLoadout(loadout) {
    this.loadout = loadout;
    this.weapons = {};
    for (const slot of ['primary', 'secondary', 'melee']) {
      const def = WEAPONS[loadout[slot]];
      this.weapons[slot] = { def, ammo: startAmmo(def) };
    }
    this.special = { def: WEAPONS[loadout.special], cooldown: rand(2, 5) };
    this.weaponId = 'primary';
    this.char.setWeapon(this.currentWeapon.def.id);
  }

  // ---------- Interfaz que usa la IA de Rivals ----------
  get height() { return this.state === 'stand' ? this.body.height : 0.9 * SIZE; }
  get crouching() { return this.state === 'stand' && this.body.crouching; }
  get eyePosition() { return _eye.set(this.position.x, this.position.y + this.body.eyeHeight, this.position.z); }
  get currentWeapon() { return this.weapons[this.weaponId]; }
  get reloading() { return this.reloadTimer > 0; }
  get weaponReady() { return this.switchTimer <= 0 && this.cooldown <= 0; }
  get ammoFrac() { const w = this.weapons.primary; return w.ammo / w.def.magSize; }
  get utilityCount() { return 0; } // la utilidad de Rivals se sustituye por el arma especial
  get airborneSelf() { return this.state !== 'stand'; }

  // Reaparece en un punto del mapa lejos del jugador, con vida y munición llenas
  reset() {
    super.reset();
    if (!this.ready) return;
    const far = this.nav.nodes.filter((n) => n.pos.distanceTo(this.player.position) > 25);
    const node = pick(far.length ? far : this.nav.nodes);
    this.home.copy(node.pos);
    this.position.copy(node.pos);
    this.body.spawn({ pos: node.pos.clone(), yaw: Math.random() * Math.PI * 2 });
    this.yaw = this.body.yaw + Math.PI;
    for (const w of Object.values(this.weapons)) w.ammo = startAmmo(w.def);
    this.weaponId = 'primary';
    this.char.setWeapon(this.currentWeapon.def.id);
    this.cooldown = this.switchTimer = this.reloadTimer = 0;
    this.ads = false;
    this.adsAmount = 0;
    this.slam = null;
    this.brain.reset();
    this.tag3d.visible = true;
  }

  switchWeapon(slot) {
    if (slot === this.weaponId || !this.weapons[slot]) return;
    this.weaponId = slot;
    this.reloadTimer = 0;
    this.switchTimer = this.currentWeapon.def.equipTime;
    this.char.setWeapon(this.currentWeapon.def.id);
  }

  reload() {
    const w = this.currentWeapon;
    if (w.def.kind !== 'gun' || this.reloading || w.ammo >= w.def.magSize) return;
    this.reloadTimer = w.def.reloadTime;
  }

  setAds(on) {
    this.ads = on && this.currentWeapon.def.kind === 'gun' && !this.reloading;
  }

  emitNoise(radius, kind) {
    for (const n of this.noisesOut ?? []) n.push({ pos: this.position.clone(), radius, source: this, kind });
  }

  takeDamage(amount, zone, attacker, opts = {}) {
    const wasAlive = this.alive;
    const killed = super.takeDamage(amount, zone, attacker, opts);
    if (wasAlive && !killed && attacker?.position && attacker !== this) this.brain.onDamaged(attacker);
    if (killed) {
      this.tag3d.visible = false;
      this.onKilled?.(this, attacker, opts.source);
    }
    return killed;
  }

  // ---------- De pie: la IA de Rivals mueve el cuerpo ----------
  updateStand(dt, lookAt) {
    const ch = this.char, b = this.body;
    // Fuerzas fuertes lo levantan del suelo; las flojas lo arrastran
    const f = this.force.length();
    if (f > 16) { this.launch(_v.copy(this.force).multiplyScalar(0.12).setY(3.5)); return; }
    if (f > 0) b.velocity.addScaledVector(this.force, dt);
    // Los empujones de los disparos lo desplazan de verdad
    if (this.knockVel.lengthSq() > 0) { b.velocity.add(this.knockVel); this.knockVel.set(0, 0, 0); }

    this.cooldown -= dt;
    this.switchTimer -= dt;
    this.special.cooldown -= dt;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.currentWeapon.ammo = this.currentWeapon.def.magSize;
    }
    this.adsAmount += ((this.ads ? 1 : 0) - this.adsAmount) * (1 - Math.exp(-12 * dt));
    const d = this.currentWeapon.def;
    b.speedMult = BOT_SPEED * (d.moveSpeed ?? 1) * (1 + ((d.adsSpeed ?? 1) - 1) * this.adsAmount);

    // Congelado o aturdido (sartén): ni piensa ni se mueve; gigante: más lento
    const disabled = this.frozenT > 0 || this.stunT > 0 || !this.alive;
    if (disabled) Object.assign(this.input, { moveX: 0, moveY: 0, jumpPressed: false, crouchHeld: false, crouchPressed: false });
    else this.brain.update(dt, this.ctx);
    if ((this.sizeMult ?? 1) > 1) b.speedMult *= 0.55;
    b.iceT = this.iceT ?? 0; // botas de hielo y pegamento: los lleva el cuerpo que se mueve
    b.glueT = this.glueT ?? 0;
    b.update(dt, this.input);
    this.input.jumpPressed = false;
    this.input.crouchPressed = false;
    this.updateSlam();

    this.position.copy(b.position);
    this.velocity.set(b.velocity.x, 0, b.velocity.z);
    this.yaw = b.yaw + Math.PI;
    ch.aimPitch = b.pitch * 0.8;
    ch.root.position.copy(this.position);
    ch.root.quaternion.setFromAxisAngle(_v.set(0, 1, 0), this.yaw);
    this.popIn = Math.min(1, this.popIn + dt * 3);
    const p = this.popIn, pop = 1 + Math.sin(p * Math.PI * 2.5) * (1 - p) * 0.45;
    ch.root.scale.setScalar(SIZE * (this.sizeMult ?? 1) * (p < 1 ? Math.max(0.01, p * pop) : 1));
    if (this.alive) this.bar.visible = true;
  }

  // Al levantarse después de salir volando, el cuerpo de la IA vuelve a donde está el muñeco
  updateGetup(dt) {
    super.updateGetup(dt);
    if (this.state === 'stand') {
      this.body.position.copy(this.position);
      this.body.velocity.set(0, 0, 0);
      this.body.yaw = this.yaw - Math.PI;
      this.body.pitch = 0;
      this.brain.path = [];
      this.brain.thinkTimer = 0;
    }
  }

  update(dt, ctx) {
    this.ctx = ctx;
    super.update(dt, ctx);
    if (this.tag3d.visible) {
      const r = this.char.root.position;
      this.tag3d.position.set(r.x, r.y + 2.38 * SIZE, r.z);
    }
  }

  aimDirection(out) {
    const b = this.body, cp = Math.cos(b.pitch);
    return out.set(-Math.sin(b.yaw) * cp, Math.sin(b.pitch), -Math.cos(b.yaw) * cp);
  }

  // ---------- Disparo (de Rivals, con las balas cartoon de este juego) ----------
  tryFire() {
    const w = this.currentWeapon, d = w.def, b = this.body;
    if (d.kind !== 'gun' || !this.weaponReady || this.reloading) return false;
    if (w.ammo <= 0) { this.reload(); return false; }
    w.ammo--;
    this.cooldown = d.fireInterval;

    const s = d.spread, a = this.adsAmount;
    const moveF = Math.min(b.horizontalSpeed / MOVE.walkSpeed, 1.3);
    let spread = s.hip + (s.ads - s.hip) * a + s.move * moveF * (1 - 0.7 * a) + (b.grounded ? 0 : s.air);
    if (b.crouching && b.grounded && !b.sliding) spread *= 0.75;

    this.aimDirection(_dir);
    this.char.muzzleWorld(_muzzle);
    const origin = this.eyePosition.clone();
    shootHitscan({
      world: this.world, targets: this.hittables.filter((t) => t !== this), def: d,
      origin, dir: _dir, spread, muzzle: _muzzle.clone(), shooter: this,
      onPellet: (from, to, hit) => {
        if (d.bullet === 'tack') this.specials.tack(from, to, hit);
        else this.specials.bullet(from, to, BULLET_COLORS[d.id] ?? '#ffd84a', hit);
      },
      onHit: (target, zone, point, dmg, killed, dir) => {
        if (d.pin && killed && target.pin) this.specials.pinDummy(target, dir);
        else if (d.pin && target.isPlayer) target.pinAgainst?.(dir); // a ti la chincheta te lleva a la pared (como el tridente)
        if (d.confetti && killed && target.vanish) this.specials.confettiKill(target);
      },
    });
    const sp = spatial(this.listener, this.position);
    this.sound.shot(d.id === 'francotirador_chincheta' ? 'sniper' : d.id, sp.volume * 0.9, sp.pan);
    this.char.fireKick(0.6);
    this.emitNoise(70, 'shot');
    if (w.ammo === 0) this.reload();
    return true;
  }

  // Cuerpo a cuerpo. Con el bate, a veces lo carga y manda al rival de HOME RUN.
  tryMelee(target) {
    const d = this.weapons.melee.def;
    if (this.weaponId !== 'melee' || !this.weaponReady) return false;
    this.cooldown = d.fireInterval;
    this.char.fireKick(1.4);
    const c = target.center ? target.center() : _center.copy(target.position).setY(target.position.y + 1);
    if (c.distanceTo(this.eyePosition) > d.range + 0.6 || lineBlocked(this.world, this.eyePosition, c)) return true;
    _v.subVectors(target.position, this.position).setY(0).normalize();
    if (d.kind === 'bat' && Math.random() < 0.45) {
      const flat = _v.clone();
      target.takeDamage(d.chargedDamage, 'body', this, { source: 'homerun', push: flat, point: c, noLaunch: true });
      target.launch?.(flat.multiplyScalar(26).setY(8), { source: 'homerun', spin: 16, gravityScale: 0.5 });
      this.specials.pow(c, 1.4, '#ffe14d');
      this.sound.homerun();
    } else {
      target.takeDamage(computeDamage(d, 'body', 0), 'body', this, { source: d.id, push: _v.clone(), point: c });
      this.specials.pow(c, 0.6);
      const s = spatial(this.listener, this.position);
      this.sound.punch(s.volume);
    }
    return true;
  }

  // ---------- Arma especial del arsenal ----------
  useSpecial(target) {
    const sp = this.special, d = sp.def;
    if (sp.cooldown > 0 || this.state !== 'stand') return false;
    sp.cooldown = rand(6, 10);
    this.aimDirection(_dir);
    this.char.muzzleWorld(_muzzle);
    const muzzle = _muzzle.clone(), dir = _dir.clone();
    this.char.fireKick(1);
    switch (d.kind) {
      case 'hammer':
        // Salta y golpea el suelo al caer
        if (this.body.grounded) { this.body.velocity.y = 8.5; this.body.grounded = false; }
        this.slam = { maxY: this.position.y, left: false, dove: false };
        break;
      case 'hook': this.specials.fireHook(muzzle, dir, d, () => this.char.muzzleWorld(new THREE.Vector3()), this); break;
      case 'wind': this.specials.wind(this.eyePosition.clone().addScaledVector(dir, 0.6), dir, this); break;
      case 'gum': {
        // Tiro bombeado: apunta un poco por encima según la distancia
        const dist = this.position.distanceTo(target.position);
        dir.y += dist * 0.012;
        this.specials.fireGum(muzzle, dir.normalize(), this.body.velocity, d, this);
        break;
      }
      case 'blackhole': {
        const dist = this.position.distanceTo(target.position);
        dir.y += 0.1 + dist * 0.01;
        this.specials.throwHole(this.eyePosition.clone().addScaledVector(dir, 0.6), dir.normalize(), this.body.velocity, d, this);
        break;
      }
      case 'duck': this.specials.spawnDuck(this.position.clone().addScaledVector(dir.setY(0).normalize(), 1.2), this); break;
      case 'bowling': this.specials.fireBowling(muzzle, dir, this); break;
      case 'glove': {
        // Puñetazo de muelle: solo de cerca (alcance del guante)
        if (this.position.distanceTo(target.position) > d.range + 1) { sp.cooldown = 0.5; return false; }
        this.specials.glovePunch(this.eyePosition.clone(), dir, d, this, muzzle,
          () => { this.aimDirection(_dir); return { pos: this.char.muzzleWorld(new THREE.Vector3()), dir: _dir.clone() }; });
        break;
      }
      case 'trident': this.specials.throwTrident(this.eyePosition.clone().addScaledVector(dir, 0.8), dir, d, this); break;
      case 'freeze': this.specials.freezeShot(this.eyePosition.clone(), dir, muzzle, d, this); break;
      case 'iceboots': this.specials.statusShot(this.eyePosition.clone(), dir, muzzle, d, this); break;
      case 'shuriken': this.specials.throwStars(this.eyePosition.clone().addScaledVector(dir, 0.6), dir, d, this); break;
      case 'zonenade': {
        // Granada bombeada hacia ti
        const dist = this.position.distanceTo(target.position);
        dir.y += 0.12 + dist * 0.012;
        this.specials.throwZoneNade(this.eyePosition.clone().addScaledVector(dir, 0.6), dir.normalize(), this.body.velocity, d, this);
        break;
      }
      default: return false;
    }
    this.emitNoise(40, 'special');
    return true;
  }

  updateSlam() {
    const s = this.slam, b = this.body;
    if (!s) return;
    s.maxY = Math.max(s.maxY, b.position.y);
    if (!b.grounded) s.left = true;
    if (s.left && !s.dove && b.velocity.y < 2.5) { s.dove = true; b.velocity.y = Math.min(b.velocity.y, -20); }
    if (s.left && b.grounded) {
      this.slam = null;
      const fall = s.maxY - b.position.y;
      const dmgBase = WEAPONS.mazo_sismico.damage;
      this.specials.slam(b.position.clone(), 1 + Math.min(fall, 20) / 3, false, (t, f) => {
        t.takeDamage(Math.round((dmgBase + fall * 3) * (0.5 + 0.5 * f)), 'body', this, { source: 'mazo_sismico', noLaunch: true });
      }, this);
    }
  }
}
