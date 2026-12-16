import * as THREE from 'three';
import { Perception } from './Perception.js';
import { AimController } from './AimController.js';
import { skillParams, PERSONALITIES } from './profiles.js';
import { lineBlocked } from '../weapons/hitscan.js';

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

const _sep = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = ([a, b]) => Math.floor(rand(a, b + 1));
const chance = (p) => Math.random() < p;

// IA "humana" de Rivals Shooter. Cada pocos décimos de segundo replantea su objetivo (utility AI)
// y cada frame ejecuta movimiento, puntería y disparo con imperfecciones humanas.
// Adaptada a Modo Laboratorio: en vez de granadas, cada bot lleva un arma especial del ARSENAL
// (mazo, gancho, viento, chicle o agujero negro) que usa cuando la situación encaja (trySpecial).
export class HumanBrain {
  constructor(bot) {
    this.bot = bot;
    this.perception = new Perception(bot);
    this.aim = new AimController(bot);
    this.configure(skillParams(0.5), { key: 'tactical', ...PERSONALITIES.tactical });
    this.reset();
  }

  configure(skill, persona) {
    this.skill = skill;
    this.persona = persona;
  }

  reset() {
    this.perception.reset();
    this.aim.reset();
    this.now = 0;
    this.goal = 'search';
    this.goalTime = 0;
    this.path = [];
    this.focus = null;
    this.thinkTimer = 0;
    this.strafeDir = chance(0.5) ? 1 : -1;
    this.strafeTimer = 0;
    this.burstLeft = randInt(this.skill.burst);
    this.burstPause = 0;
    this.stopToShoot = false;
    this.crouchShoot = false;
    this.wantAds = false;
    this.stuckTimer = 0;
    this.holdPoint = new THREE.Vector3();
    this.holdUntil = 0;
    this.holdCrouch = false;
    this.lastHurt = -99;
    this.dodgeCooldown = 0;
    this.slideHold = 0;
    this.tradeUntil = 0;
    this.followTimer = 0;
    this.blindUntil = 0;
    this.throwPlan = null; // { point, until }: va a lanzar su utilidad ahí
    this.nextThrow = 0;
    this.crouchSpamUntil = 0; // agacharse repetidamente (en peleas y tras una baja)
    this.moveTrickCooldown = rand(1, 3); // slides y saltos al correr
    this.wallCheck = 0;
    this.engagePathTimer = 0;
    this.stuckCount = 0;
    // Vigilante: si lleva varios segundos sin avanzar (y no es a propósito), replantea o se recoloca
    this.watchPos = null; // se toma en el primer segundo de vida
    this.watchTimer = 0;
    this.idleTime = 0;
  }

  // Quedan pocos vivos (1 contra 1, o el último de su equipo): nadie se queda esperando, todos cazan
  get endgame() {
    const bot = this.bot;
    if (!bot.allies?.length) return false; // todos contra todos: hay reapariciones, no hay final de ronda
    const enemies = bot.targets.filter((t) => t.alive).length;
    const mates = bot.allies.filter((a) => a.alive).length; // incluye al propio bot
    return enemies <= 1 || mates <= 1;
  }

  // ¿Hay sitio para moverse hacia ese lado (dir = +1 derecha, -1 izquierda)?
  sideFree(dir) {
    const bot = this.bot, yaw = bot.body.yaw;
    const rx = Math.cos(yaw) * dir, rz = -Math.sin(yaw) * dir;
    for (const h of [0.5, 1.2]) {
      _a.set(bot.position.x, bot.position.y + h, bot.position.z);
      _b.set(_a.x + rx * 1.4, _a.y, _a.z + rz * 1.4);
      if (lineBlocked(bot.map, _a, _b)) return false;
    }
    return true;
  }

  // Ha eliminado a alguien: a veces se agacha varias veces (como hacen los jugadores) y recarga
  onKill() {
    if (chance(0.4)) this.crouchSpamUntil = this.now + rand(0.6, 1.3);
    this.thinkTimer = Math.min(this.thinkTimer, 0.2);
  }

  // Cegado por una cegadora: no ve nada y se mueve a la desesperada
  blind(duration, now) {
    this.blindUntil = Math.max(this.blindUntil, now + duration);
    this.aim.release();
    this.strafeDir = chance(0.5) ? 1 : -1;
  }

  get weaponDef() { return this.bot.currentWeapon.def; }

  // Distancia de combate: la del arma, matizada por la personalidad
  get combatRange() {
    const w = this.weaponDef.botRange, p = this.persona.range;
    if (this.bot.weaponId === 'melee') return [0, 1.5];
    if (!w) return p;
    return [w[0] * 0.7 + p[0] * 0.3, w[1] * 0.7 + p[1] * 0.3];
  }

  // Rol dentro del equipo (lo asigna el juego al empezar la ronda):
  // entry = abre paso, support = acompaña y remata, flanker = rodea, anchor = aguanta un ángulo
  get role() { return this.bot.role ?? 'solo'; }

  // Ha caído un compañero: sabe quién ha sido y va a vengarlo ("trade")
  onAllyDown(killer, now) {
    this.perception.share(killer, killer.position, now);
    if (this.role !== 'anchor') this.tradeUntil = now + 4;
    this.thinkTimer = Math.min(this.thinkTimer, 0.15);
  }

  onDamaged(attacker) {
    if (!attacker?.position) return;
    this.perception.alert(attacker, attacker.position, this.now);
    this.lastHurt = this.now;
    this.thinkTimer = Math.min(this.thinkTimer, 0.08); // replantea pronto
    // Esquiva instintiva: salto o slide y cambio de dirección
    if (this.dodgeCooldown <= 0 && chance(this.persona.slide * 0.6)) {
      this.dodgeCooldown = 1.5;
      if (chance(0.5)) this.bot.input.jumpPressed = true;
      else {
        this.bot.input.crouchPressed = true;
        this.slideHold = 0.5;
      }
      this.strafeDir = -this.strafeDir;
    }
  }

  // ---------- Bucle por frame ----------
  update(dt, { now, canFire, noises }) {
    const bot = this.bot, body = bot.body, inp = bot.input;
    this.now = now;
    this.perception.update(dt, now, bot.targets, noises, this.skill);
    const board = bot.blackboard;
    this.focus = this.perception.best(now, board?.getFocus(now));
    this.goalTime += dt;
    this.dodgeCooldown -= dt;
    this.slideHold -= dt;

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.think();
      this.thinkTimer = this.skill.thinkInterval * rand(0.8, 1.3);
    }

    inp.moveX = 0;
    inp.moveY = 0;
    inp.sprint = false;
    inp.crouchHeld = this.slideHold > 0;

    const r = this.focus;
    const visible = !!r?.visible;

    // Avisa al equipo de lo que ve y marca a quién está disparando
    if (visible && board) {
      board.callout(bot, r.entity, r.entity.position, now);
      if (this.goal === 'engage') board.setFocus(r.entity, now);
    }

    // --- Puntería: al enemigo si lo ve, si no "colocación de mira" donde espera que aparezca ---
    let aimPoint = null;
    if (visible) {
      this.aim.acquire(r.entity, this.skill);
      aimPoint = this.trackedPoint(r);
    } else {
      this.aim.release();
      aimPoint = this.lookTarget(r);
    }
    // Va a lanzar una granada/cegadora/humo: mira hacia allí y la lanza cuando apunta
    if (this.throwPlan && !visible) {
      aimPoint = _aim.copy(this.throwPlan.point).setY(this.throwPlan.point.y + 1);
      if (now > this.throwPlan.until) this.throwPlan = null;
    }
    const blinded = now < this.blindUntil;

    // --- Movimiento según el objetivo actual ---
    switch (this.goal) {
      case 'engage':
        if (visible) this.doEngage(dt, r);
        else this.followPath(true); // lo acaba de perder: el próximo "think" decide qué hacer
        break;
      case 'hold': this.doHold(); break;
      case 'cover':
        if (this.path.length) this.followPath(true);
        else inp.crouchHeld = true; // ya a cubierto
        break;
      case 'follow':
        this.followTimer -= dt;
        if (this.followTimer <= 0) this.setGoal('follow', r); // el líder se mueve: recalcula
        this.followPath(true);
        break;
      default: this.followPath(this.goal !== 'flank' || !visible); break;
    }
    this.avoidAllies();
    if (now < this.crouchSpamUntil) inp.crouchHeld = Math.floor(now * 7) % 2 === 0;
    if (blinded) {
      // Cegado: se aparta hacia un lado y retrocede
      inp.moveX = this.strafeDir;
      inp.moveY = -0.6;
      aimPoint = null;
    }

    // El francotirador siempre apunta con mira para disparar
    const scoped = this.weaponDef.scope && visible && r && bot.position.distanceTo(r.entity.position) > 6;
    bot.setAds((this.wantAds || scoped) && (visible || this.goal === 'hold'));
    this.aim.update(dt, aimPoint, this.skill, body.horizontalSpeed > 1.5);

    if (this.throwPlan && !visible && !blinded && this.aim.errYaw < 0.12 && canFire) {
      if (bot.throwUtility(this.throwPlan.point)) this.nextThrow = now + rand(5, 9);
      this.throwPlan = null;
    }

    if (visible && canFire && !blinded) {
      this.doFire(dt, r);
      this.trySpecial(r);
    }
    this.manageWeapon(r, visible);
    this.checkStuck(dt);
    this.watchdog(dt, visible);
  }

  // Red de seguridad contra bots "congelados": cada segundo mira si ha avanzado.
  // 3 s parado sin motivo -> cambia de plan y busca otro camino; 6 s -> se recoloca en el punto
  // de navegación más cercano (p. ej. si ha quedado encajado dentro de un objeto).
  watchdog(dt, visible) {
    const bot = this.bot;
    this.watchTimer += dt;
    if (this.watchTimer < 1) return;
    this.watchTimer = 0;
    if (!this.watchPos) { this.watchPos = bot.position.clone(); return; }
    const waiting =(this.goal === 'hold' || this.goal === 'cover') && !this.path.length;
    if (visible || waiting || bot.position.distanceTo(this.watchPos) > 1.5) {
      this.watchPos.copy(bot.position);
      this.idleTime = 0;
      return;
    }
    this.idleTime++;
    if (this.idleTime === 3 || this.idleTime === 5) {
      // Otro destino: un punto alcanzable cercano y, desde ahí, sigue buscando
      const nav = bot.nav;
      const near = nav.nodesNear(bot.position, 10).filter((n) => n.pos.distanceTo(bot.position) > 3);
      const node = near.length ? near[Math.floor(Math.random() * near.length)] : nav.randomNode();
      this.goal = 'search';
      this.goalTime = 0;
      this.path = nav.findPath(bot.position, node.pos);
    } else if (this.idleTime >= 6) {
      const node = bot.nav.nearest(bot.position);
      if (node) {
        bot.body.position.copy(node.pos);
        bot.body.velocity.set(0, 0, 0);
      }
      this.path = [];
      this.setGoal('search', this.focus);
      this.watchPos.copy(bot.position);
      this.idleTime = 0;
    }
  }

  // Punto del enemigo al que apunta: sigue su movimiento con algo de retraso (y algo de anticipación si es hábil)
  trackedPoint(r) {
    const e = r.entity, s = this.skill;
    const lag = s.trackLag;
    const onlyHead = r.visibleParts === 1 && e.position.y + 0.5 < this.bot.position.y + 3;
    let h = this.aim.aimHead || onlyHead ? e.height * 0.76 : e.height * 0.52; // cabeza o pecho de un personaje bajito
    if (this.weaponDef.kind === 'launcher') h = 0.25; // con cohetes, a los pies (daño en área)
    return _aim.set(
      e.position.x - e.velocity.x * lag * (1 - s.lead),
      e.position.y + h,
      e.position.z - e.velocity.z * lag * (1 - s.lead),
    );
  }

  // Dónde mira cuando no ve a nadie: hacia donde cree que está el rival, o hacia donde camina
  lookTarget(r) {
    if (r && this.now - this.perception.lastInfoTime(r) < 10) {
      this.perception.predicted(r, this.now, _aim);
      _aim.y += 1.5;
      if (this.goal === 'hold') _aim.copy(this.holdPoint).setY(this.holdPoint.y + 1.5);
      return _aim;
    }
    if (this.path.length) {
      const next = this.path.length > 1 && this.path[0].distanceTo(this.bot.position) < 2.5 ? this.path[1] : this.path[0];
      return _aim.set(next.x, this.bot.position.y + this.bot.body.eyeHeight, next.z);
    }
    return null;
  }

  // ---------- Decisiones ----------
  think() {
    const bot = this.bot, p = this.persona, now = this.now;
    const r = this.focus;
    const visible = !!r?.visible;
    const hp = bot.health;
    const info = r ? now - this.perception.lastInfoTime(r) : Infinity;
    let dist = Infinity;
    if (r) dist = bot.position.distanceTo(visible ? r.entity.position : this.perception.predicted(r, now, _p));
    const hurtRecently = now - this.lastHurt < 1.5;

    // Recarga en los momentos tranquilos, como haría un jugador
    if (!visible && info > 1.5 && bot.ammoFrac < 0.6) bot.reload();

    const endgame = this.endgame;
    // Compromiso: no cambia de plan a cada momento
    if (!visible && !hurtRecently) {
      if (this.goal === 'hold' && now < this.holdUntil && !endgame) return;
      if (this.goal === 'flank' && this.path.length && this.goalTime < 9) return;
    }

    const role = this.role;
    const leader = bot.leader?.alive ? bot.leader : null;
    const trading = now < this.tradeUntil;
    const scores = {
      engage: visible ? 1.2 + p.aggression * 0.3 - (hp < 35 ? p.caution : 0) - (bot.reloading ? 0.7 * p.caution : 0) : 0,
      cover: visible || hurtRecently
        ? (hp < 45 ? 0.5 + p.caution * 0.9 : 0) + ((bot.reloading || bot.ammoFrac < 0.15) ? 0.4 + p.caution * 0.6 : 0)
        : 0,
      chase: !visible && info < 8 ? 0.55 + p.aggression * 0.5 : 0,
      flank: !visible && info > 1.2 && info < 10 && dist > 10 ? p.flank * 0.95 : 0,
      hold: !visible && info < 12 ? p.hold * 1.1 + (hp < 50 ? 0.25 : 0) : 0,
      search: 0.35,
      follow: !visible && leader && info > 4 && role === 'support' && leader.position.distanceTo(bot.position) > 8 ? 0.6 : 0,
    };
    // Modificadores por rol de equipo
    if (role === 'entry') { scores.chase += 0.3; scores.hold -= 0.2; }
    if (role === 'flanker' && !visible && info < 10 && dist > 8) scores.flank += 0.45;
    if (role === 'anchor') scores.hold += 0.45;
    if (trading) scores.chase += 0.45;
    // Esperar quieto tiene un límite: tras unos segundos sin ver a nadie, se mueve
    if (this.goal === 'hold' && this.goalTime > 7) scores.hold -= 1;
    // Final de ronda: a buscar al último rival (si no, la ronda se eterniza)
    if (endgame) {
      scores.hold = Math.min(scores.hold, 0.2);
      scores.chase += 0.6;
      scores.search += 0.4;
    }
    if (this.goal in scores) scores[this.goal] += 0.2; // histéresis

    let best = 'search', bestScore = -Infinity;
    for (const [g, sc] of Object.entries(scores)) {
      const v = sc + rand(0, 0.1);
      if (v > bestScore) { best = g; bestScore = v; }
    }

    this.planThrow(r, visible, dist, info);

    // Decisiones de disparo para este tramo del combate
    if (visible) {
      this.wantAds = dist > 16 && chance(p.adsBias);
      this.crouchShoot = dist > 15 && chance(p.adsBias * 0.5);
    }

    const replan = !this.path.length && ['chase', 'search', 'flank', 'follow'].includes(best);
    if (best !== this.goal || replan) this.setGoal(best, r);
  }

  // Arma especial del arsenal: la usa cuando el rival está a la distancia que le conviene a esa arma
  trySpecial(r) {
    const bot = this.bot, sp = bot.special;
    if (!sp || sp.cooldown > 0 || bot.airborneSelf || this.aim.reacting) return;
    const dist = bot.position.distanceTo(r.entity.position);
    const k = sp.def.kind;
    const fits = k === 'hammer' ? dist < 7
      : k === 'wind' ? dist < 9
        : k === 'hook' ? dist > 7 && dist < 26
          : k === 'gum' ? dist > 5 && dist < 20
            : k === 'blackhole' ? dist > 8 && dist < 24 && chance(0.4)
              : k === 'duck' ? dist > 6 && dist < 30
                : k === 'bowling' ? dist > 5 && dist < 25
                  : false;
    if (!fits || this.aim.errYaw > 0.2) return;
    bot.useSpecial(r.entity);
  }

  // ¿Merece la pena lanzar la utilidad ahora? (granada a donde se esconde, cegadora antes de entrar, humo para cubrirse)
  planThrow(r, visible, dist, info) {
    const bot = this.bot, p = this.persona, now = this.now;
    if (this.throwPlan || !r || bot.utilityCount <= 0 || now < this.nextThrow || now < this.blindUntil) return;
    const effect = bot.weapons.utility.def.effect;
    const target = this.perception.predicted(r, now, new THREE.Vector3());
    let point = null;
    if (effect === 'frag' && !visible && info < 4 && dist > 7 && dist < 26 && chance(0.2 + p.aggression * 0.2)) point = target;
    else if (effect === 'flash' && !visible && info < 5 && dist > 7 && dist < 22
      && (this.role === 'entry' || p.aggression > 0.7) && chance(0.35)) point = target;
    else if (effect === 'smoke' && this.goal === 'cover' && chance(0.5)) {
      // Entre él y la amenaza, a unos 4 m de sí mismo
      point = _v.subVectors(target, bot.position).setY(0).normalize().multiplyScalar(4).add(bot.position).clone();
    }
    if (point) this.throwPlan = { point, until: now + 1.2 };
  }

  setGoal(goal, r) {
    const bot = this.bot, nav = bot.nav, now = this.now;
    this.goal = goal;
    this.goalTime = 0;
    this.path = [];
    const threat = r ? this.perception.predicted(r, now, new THREE.Vector3()) : null;

    switch (goal) {
      case 'engage':
        this.strafeTimer = 0;
        this.stopToShoot = chance(this.skill.counterStrafe);
        break;
      case 'cover': {
        const node = threat && this.findCover(threat);
        if (node) this.path = nav.findPath(bot.position, node.pos, this.exposurePenalty(threat));
        break;
      }
      case 'chase':
        if (threat) this.path = nav.findPath(bot.position, threat);
        break;
      case 'follow': {
        // Acompaña al líder (el jugador) quedándose un poco detrás y a un lado
        const leader = bot.leader;
        if (!leader?.alive) { this.goal = 'search'; break; }
        _v.set(leader.position.x + rand(-3, 3), leader.position.y, leader.position.z + rand(-3, 3));
        this.path = nav.findPath(bot.position, nav.nearest(_v).pos);
        this.followTimer = rand(1.5, 2.5);
        break;
      }
      case 'flank': {
        const node = threat && this.findFlank(threat);
        if (node) this.path = nav.findPath(bot.position, node.pos, this.exposurePenalty(threat));
        else this.goal = 'chase';
        if (!node && threat) this.path = nav.findPath(bot.position, threat);
        break;
      }
      case 'hold': {
        const node = threat && this.findHold(threat);
        if (!node) { this.setGoal('chase', r); return; }
        this.path = nav.findPath(bot.position, node.pos);
        this.holdPoint.copy(threat);
        this.holdUntil = now + rand(3, 7);
        this.holdCrouch = chance(this.persona.adsBias * 0.6);
        this.wantAds = chance(this.persona.adsBias);
        break;
      }
      default: {
        // Búsqueda: intuye la zona aproximada del rival (en un duelo siempre se sabe más o menos)
        const enemy = bot.targets.find((t) => t.alive);
        // A veces suben a un puesto elevado a vigilar (los tiradores, más a menudo)
        const perches = chance(0.15 + this.persona.adsBias * 0.4) ? nav.nodes.filter((n) => n.pos.y > 2.4) : [];
        if (perches.length) {
          const perch = perches[Math.floor(Math.random() * perches.length)];
          this.path = nav.findPath(bot.position, perch.pos);
        } else if (enemy && chance(0.75)) {
          _v.set(enemy.position.x + rand(-10, 10), enemy.position.y, enemy.position.z + rand(-10, 10));
          this.path = nav.findPath(bot.position, nav.nearest(_v).pos);
        } else {
          this.path = nav.findPath(bot.position, nav.randomNode().pos);
        }
      }
    }
  }

  // ¿Ve el enemigo (desde threat) este punto a la altura del pecho?
  exposed(threat, pos) {
    _a.set(threat.x, threat.y + 1.6, threat.z);
    _b.set(pos.x, pos.y + 1.2, pos.z);
    return !lineBlocked(this.bot.map, _a, _b);
  }

  // Como mucho 16 rayos de visión por búsqueda (cada uno cruza todo el mapa): el resto cuenta como no expuesto
  exposurePenalty(threat) {
    const cache = new Map();
    let budget = 16;
    return (node) => {
      if (!cache.has(node)) cache.set(node, budget-- > 0 && this.exposed(threat, node.pos) ? 18 : 0);
      return cache.get(node);
    };
  }

  // La puntuación no depende de la visión: se ordenan por puntuación y se lanza rayo solo hasta dar con el primero
  // que vale (mismo resultado que mirarlos todos, pero con 1-5 rayos en vez de 60: sin tirones con muchos bots)
  findCover(threat) {
    const pos = this.bot.position, list = [];
    for (const n of this.bot.nav.nodesNear(pos, 14)) list.push([n.pos.distanceTo(pos) + (n.pos.distanceTo(threat) < 6 ? 20 : 0), n]);
    list.sort((x, y) => x[0] - y[0]);
    for (let i = 0; i < list.length && i < 24; i++) if (!this.exposed(threat, list[i][1].pos)) return list[i][1];
    return null;
  }

  // Punto desde el que atacar al rival por un ángulo distinto al de ahora (50°-140°)
  findFlank(threat) {
    const bot = this.bot;
    _v.subVectors(bot.position, threat).setY(0).normalize();
    let best = null, bestScore = Infinity;
    for (const n of bot.nav.nodesNear(threat, 16)) {
      const d = n.pos.distanceTo(threat);
      if (d < 7) continue;
      _p.subVectors(n.pos, threat).setY(0).normalize();
      const angle = Math.acos(THREE.MathUtils.clamp(_p.dot(_v), -1, 1));
      if (angle < 0.9 || angle > 2.4) continue;
      const score = Math.abs(angle - 1.5) + n.pos.distanceTo(bot.position) * 0.03;
      if (score < bestScore) { best = n; bestScore = score; }
    }
    return best;
  }

  // Punto con línea de visión hacia donde espera al rival, a su distancia preferida
  findHold(threat) {
    const bot = this.bot, [, maxR] = this.persona.range, list = [];
    for (const n of bot.nav.nodesNear(threat, maxR + 5)) {
      if (n.pos.distanceTo(threat) < 8) continue;
      // Prefiere lo alto (torres, plataformas): sobre todo los tiradores
      const height = Math.max(0, n.pos.y - threat.y);
      list.push([n.pos.distanceTo(bot.position) - height * (2 + this.persona.adsBias * 6), n]);
    }
    list.sort((x, y) => x[0] - y[0]);
    for (let i = 0; i < list.length && i < 24; i++) if (this.exposed(threat, list[i][1].pos)) return list[i][1];
    return null;
  }

  // No se pega a los compañeros: si alguno está muy cerca, se aparta
  avoidAllies() {
    const bot = this.bot, inp = bot.input, body = bot.body;
    if (!bot.allies?.length) return;
    _sep.set(0, 0, 0);
    for (const a of bot.allies) {
      if (a === bot || !a.alive) continue;
      _v.subVectors(bot.position, a.position).setY(0);
      const d = _v.length();
      if (d > 2.2 || d < 0.001) continue;
      _sep.addScaledVector(_v.divideScalar(d), (2.2 - d) / 2.2);
    }
    if (_sep.lengthSq() < 0.001) return;
    const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
    inp.moveY = THREE.MathUtils.clamp(inp.moveY + (-sin * _sep.x - cos * _sep.z), -1, 1);
    inp.moveX = THREE.MathUtils.clamp(inp.moveX + (cos * _sep.x - sin * _sep.z), -1, 1);
  }

  // ---------- Ejecución ----------
  followPath(allowSprint) {
    const bot = this.bot, body = bot.body, inp = bot.input;
    // Un punto se da por alcanzado a 1,2 m; pero si ahí el camino cambia de altura (rampas, escaleras)
    // hay que llegar justo a él, o el atajo en diagonal choca contra el lateral de la plataforma
    const reach = (i) => {
      const a = this.path[i], b = this.path[i + 1];
      return (b && Math.abs(b.y - a.y) > 0.25) || Math.abs(a.y - bot.position.y) > 0.25 ? 0.45 : 1.2;
    };
    while (this.path.length && _v.subVectors(this.path[0], bot.position).setY(0).length() < reach(0)) this.path.shift();
    if (!this.path.length) return;
    // La rejilla es densa: cada poco comprueba si puede atajar al punto siguiente en línea recta
    this.shortcutTimer = (this.shortcutTimer ?? 0) - 1;
    if (this.path.length > 1 && this.shortcutTimer <= 0) {
      this.shortcutTimer = 15;
      if (bot.nav.walkable(bot.position, this.path[1])) this.path.shift();
    }

    _v.subVectors(this.path[0], bot.position).setY(0);
    const dist = _v.length();
    _v.divideScalar(dist);
    const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
    const fwd = -sin * _v.x - cos * _v.z;
    const right = cos * _v.x - sin * _v.z;
    const speed = this.path.length === 1 ? Math.min(1, dist / 3) : 1;
    inp.moveY = fwd * speed;
    inp.moveX = right * speed;
    // Como los jugadores: corren siempre y de vez en cuando se deslizan o saltan para ir más rápido
    inp.sprint = allowSprint && fwd > 0.5 && this.goal !== 'hold';
    this.moveTrickCooldown -= 1 / 60;
    if (inp.sprint && dist > 5 && this.moveTrickCooldown <= 0 && bot.body.grounded && bot.body.horizontalSpeed > 6) {
      this.moveTrickCooldown = rand(2.5, 6) / (0.4 + this.persona.slide);
      if (chance(0.55 + this.persona.slide * 0.3)) { inp.crouchPressed = true; inp.crouchHeld = true; this.slideHold = 0.55; }
      else inp.jumpPressed = true;
    }
  }

  doHold() {
    const inp = this.bot.input;
    if (this.path.length) {
      this.followPath(false);
      return;
    }
    inp.crouchHeld = this.holdCrouch;
  }

  doEngage(dt, r) {
    const bot = this.bot, inp = bot.input, p = this.persona;
    const dist = bot.position.distanceTo(r.entity.position);
    const [minR, maxR] = this.combatRange;

    // Strafe ADAD con ritmos irregulares (a veces se queda quieto un instante)
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir = chance(0.18) ? 0 : chance(0.65) ? -Math.sign(this.strafeDir || 1) : Math.sign(this.strafeDir || 1);
      this.strafeTimer = rand(0.25, 0.9) / p.movement;
    }
    // No hace strafe contra una pared: cambia de lado o se queda quieto
    this.wallCheck -= dt;
    if (this.strafeDir && this.wallCheck <= 0) {
      this.wallCheck = 0.2;
      if (!this.sideFree(this.strafeDir)) this.strafeDir = this.sideFree(-this.strafeDir) ? -this.strafeDir : 0;
    }
    // Demasiado lejos: se acerca por el camino de navegación (no en línea recta, que en mapas como
    // los barcos le estrella contra la barandilla o el borde), disparando mientras avanza
    if (dist > maxR) {
      this.engagePathTimer -= dt;
      if (this.engagePathTimer <= 0 || !this.path.length) {
        this.engagePathTimer = 1;
        this.path = bot.nav.findPath(bot.position, r.entity.position);
      }
      this.followPath(true);
      inp.moveX = THREE.MathUtils.clamp(inp.moveX + this.strafeDir * 0.35, -1, 1);
      return;
    }
    let mx = this.strafeDir * Math.min(1, p.movement);
    let my = dist < minR ? -0.8 : 0;
    // A veces se agacha y levanta en mitad del tiroteo para despistar
    if (this.crouchSpamUntil < this.now && chance(0.35 * dt * (1 - this.persona.caution * 0.5))) {
      this.crouchSpamUntil = this.now + rand(0.35, 0.8);
    }

    // A distancia, los jugadores buenos se paran para disparar preciso (counter-strafe)
    if (this.stopToShoot && this.burstPause <= 0 && dist > 12) { mx = 0; my = 0; }

    inp.moveX = mx;
    inp.moveY = my;
    inp.crouchHeld = inp.crouchHeld || (this.crouchShoot && mx === 0);
    inp.sprint = my > 0;

    // Saltos y slides en peleas cercanas
    if (dist < 12 && this.dodgeCooldown <= 0 && chance(p.slide * 0.5 * dt)) {
      this.dodgeCooldown = 1.2;
      if (chance(0.6)) inp.jumpPressed = true;
      else { inp.crouchPressed = true; inp.crouchHeld = true; this.slideHold = 0.45; }
    }
  }

  doFire(dt, r) {
    const bot = this.bot, s = this.skill;
    if (this.aim.reacting || bot.reloading || !bot.weaponReady) return;
    if (this.burstPause > 0) { this.burstPause -= dt; return; }
    const dist = bot.position.distanceTo(r.entity.position);

    if (bot.weaponId === 'melee') {
      if (dist < bot.currentWeapon.def.range + 0.3 && this.aim.errYaw < 0.45) bot.tryMelee(r.entity);
      return;
    }
    if (!this.aim.onTarget(dist, s)) return;
    const kind = this.weaponDef.kind;
    if (kind === 'launcher' && dist < 7) return; // demasiado cerca: se haría daño
    if (this.weaponDef.scope && bot.adsAmount < 0.8 && dist > 6) return; // espera a tener la mira
    // Counter-strafe: espera a estar casi parado antes de disparar a distancia
    if (this.stopToShoot && dist > 12 && bot.body.horizontalSpeed > 2.5) return;

    const def = bot.currentWeapon.def;
    if (!bot.tryFire()) return;

    // Retroceso: la mira sube y el "muelle" de la puntería la devuelve
    const k = def.recoil.pitch * (1 - 0.35 * bot.adsAmount);
    this.aim.kick(k, rand(-1, 1) * def.recoil.yaw);

    this.burstLeft--;
    if (!def.auto) {
      this.burstPause = rand(0.05, 0.22); // ritmo de clic humano
    } else if (this.burstLeft <= 0) {
      // A distancia, ráfagas cortas (tapping); de cerca, ráfagas largas
      this.burstLeft = dist > 20 ? randInt([2, 3 + Math.round(s.value * 2)]) : randInt(s.burst);
      this.burstPause = rand(...s.burstPause) * (dist > 20 ? 1.3 : 1);
      this.stopToShoot = chance(s.counterStrafe);
    }
  }

  manageWeapon(r, visible) {
    const bot = this.bot, id = bot.weaponId, w = bot.weapons;
    // Modos con un arma fija (Gun Game, armas específicas): solo esa, y recarga cuando se vacía
    if (bot.onlySlot) {
      if (id !== bot.onlySlot) bot.weaponId = bot.onlySlot;
      const k = bot.currentWeapon.def.kind;
      if ((k === 'gun' || k === 'launcher') && bot.currentWeapon.ammo === 0) bot.reload();
      return;
    }
    const heavy = ['sniper', 'francotirador_chincheta'].includes(w.primary.def.id);
    if (visible) {
      const dist = bot.position.distanceTo(r.entity.position);
      if (id === 'primary' && w.primary.ammo === 0 && dist < 20 && this.skill.value > 0.3 && w.secondary.ammo > 0) bot.switchWeapon('secondary');
      else if (id === 'primary' && heavy && dist < 6 && w.secondary.ammo > 0) bot.switchWeapon('secondary');
      else if (id !== 'melee' && dist < 2.6 && (this.persona.aggression > 0.8 || bot.currentWeapon.ammo === 0)) bot.switchWeapon('melee');
      else if (id === 'melee' && dist > 4.5) bot.switchWeapon(w.primary.ammo > 0 && !(heavy && dist < 6) ? 'primary' : 'secondary');
      else if (id === 'secondary' && w.secondary.ammo === 0) bot.switchWeapon('primary');
      else if (id === 'secondary' && heavy && dist > 10 && w.primary.ammo > 0) bot.switchWeapon('primary');
      const k = bot.currentWeapon.def.kind;
      if ((k === 'gun' || k === 'launcher') && bot.currentWeapon.ammo === 0) bot.reload();
    } else if (id !== 'primary' && (!r || this.now - this.perception.lastInfoTime(r) > 1.5)) {
      bot.switchWeapon('primary');
    }
  }

  // Si quiere moverse y no avanza: salta, cambia de lado y recalcula
  checkStuck(dt) {
    const bot = this.bot, inp = bot.input;
    // Apuntando o agachado va lento a propósito: eso no es estar atascado
    const slowOnPurpose = bot.adsAmount > 0.3 || bot.body.crouching;
    const wantsMove = Math.abs(inp.moveX) + Math.abs(inp.moveY) > 0.6 && !slowOnPurpose;
    if (wantsMove && bot.body.horizontalSpeed < 1) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (wantsMove && bot.body.horizontalSpeed >= 1) this.stuckCount = 0;
    if (this.stuckTimer > 0.4) {
      this.stuckTimer = 0;
      this.stuckCount++;
      inp.jumpPressed = true;
      this.strafeDir = -this.strafeDir || 1;
      if (this.stuckCount >= 3) {
        // Sigue chocando contra lo mismo (una pared, una esquina): rodea yendo antes a un punto cercano
        this.stuckCount = 0;
        // Como mucho 6 comprobaciones (cada una son muchos rayos: con todos daba tirones de 10 ms)
        const cand = bot.nav.nodesNear(bot.position, 7).sort(() => Math.random() - 0.5);
        const near = [];
        for (let i = 0; i < Math.min(6, cand.length) && near.length < 2; i++) if (bot.nav.walkable(bot.position, cand[i].pos)) near.push(cand[i]);
        if (near.length) {
          const detour = near[Math.floor(Math.random() * near.length)].pos.clone();
          const rest = this.path.length ? this.path : [];
          this.path = [detour, ...rest];
          this.engagePathTimer = 1.5;
          return;
        }
      }
      if (this.goal !== 'engage') this.setGoal(this.goal, this.focus);
      else this.engagePathTimer = 0;
    }
  }
}
