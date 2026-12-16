import * as THREE from 'three';
import { lineBlocked as visionBlocked } from '../weapons/hitscan.js';

const _pt = new THREE.Vector3();
const _dir = new THREE.Vector3();
const PARTS = [0.77, 0.5, 0.25]; // cabeza, pecho, piernas (fracción de la altura; los personajes son bajitos)

const rand = (a, b) => a + Math.random() * (b - a);

// Lo que el bot sabe de cada enemigo: lo ve poco a poco (no al instante), lo oye y lo recuerda.
export class Perception {
  constructor(bot) {
    this.bot = bot;
    this.memory = new Map();
    this.noiseCursor = 0;
  }

  reset() {
    this.memory.clear();
    this.noiseCursor = 0;
  }

  record(entity) {
    let r = this.memory.get(entity);
    if (!r) {
      r = {
        entity,
        awareness: 0, // 0..1: al llegar a 1 lo "ha visto"
        visible: false,
        visibleParts: 0,
        lastSeenPos: new THREE.Vector3(),
        lastSeenVel: new THREE.Vector3(),
        lastSeenTime: -Infinity,
        heardPos: new THREE.Vector3(),
        heardTime: -Infinity,
        hurtMeTime: -Infinity, // última vez que este enemigo me hizo daño
      };
      this.memory.set(entity, r);
    }
    return r;
  }

  // Cuánto de él se ve: 0..1 según partes visibles y si está en el centro o en la periferia de la vista
  visibility(e) {
    const bot = this.bot;
    const eye = bot.eyePosition;
    _pt.set(e.position.x, e.position.y + e.height * 0.6, e.position.z);
    const dist = _pt.distanceTo(eye);
    if (dist > 140) return { score: 0, dist, angle: 0 };

    _dir.subVectors(_pt, eye).normalize();
    const cp = Math.cos(bot.body.pitch);
    const fx = -Math.sin(bot.yaw) * cp, fy = Math.sin(bot.body.pitch), fz = -Math.cos(bot.yaw) * cp;
    const dot = _dir.x * fx + _dir.y * fy + _dir.z * fz;
    let angleFactor;
    if (dist < 2.5) angleFactor = 1; // lo nota aunque esté a su espalda
    else if (dot > 0.6) angleFactor = 1; // centro de la vista
    else if (dot > 0.15) angleFactor = 0.3; // visión periférica
    else return { score: 0, dist, angle: dot };

    let parts = 0;
    for (const f of PARTS) {
      _pt.set(e.position.x, e.position.y + e.height * f, e.position.z);
      if (!visionBlocked(bot.map, eye, _pt)) parts++;
    }
    return { score: (parts / PARTS.length) * angleFactor, parts, dist, angle: dot };
  }

  update(dt, now, enemies, noises, skill) {
    for (const e of enemies) {
      const r = this.record(e);
      if (!e.alive) {
        r.visible = false;
        r.awareness = 0;
        continue;
      }
      // Cegado por una cegadora: no ve nada durante un rato
      // Mirar cuesta rayos: cada enemigo se re-mira ~10 veces por segundo (escalonado), entre medias vale lo último
      let vis;
      if (now < (this.bot.brain?.blindUntil ?? 0)) vis = { score: 0 };
      else if (r.visCache && now < r.visNext) vis = r.visCache;
      else {
        vis = r.visCache = this.visibility(e);
        r.visNext = now + (vis.dist < 12 ? 0.05 : 0.1) + Math.random() * 0.03; // de cerca, más a menudo
      }
      r.visibleParts = vis.parts ?? 0;
      if (vis.score > 0) {
        const recent = now - r.lastSeenTime < 3 ? 5 : 1; // si lo acaba de ver, lo reconoce enseguida
        const moving = Math.hypot(e.velocity.x, e.velocity.z) > 2 ? 1.4 : 1;
        const crouch = e.crouching ? 0.7 : 1;
        const rate = skill.detection * (2 + 14 / Math.max(vis.dist, 3)) * vis.score * moving * crouch * recent;
        r.awareness = Math.min(1, r.awareness + rate * dt);
      } else {
        r.awareness = Math.max(0, r.awareness - dt * 0.4);
      }

      const wasVisible = r.visible;
      r.visible = vis.score > 0 && r.awareness >= 1;
      if (r.visible) {
        const since = now - r.lastSeenTime;
        if (wasVisible && since > 0 && since < 0.5) {
          _dir.subVectors(e.position, r.lastSeenPos).divideScalar(since);
          r.lastSeenVel.lerp(_dir, 0.3);
        } else {
          r.lastSeenVel.set(0, 0, 0);
        }
        r.lastSeenPos.copy(e.position);
        r.lastSeenTime = now;
      }
    }

    // Oído: disparos y pasos de los enemigos
    for (let i = this.noiseCursor; i < noises.length; i++) {
      const n = noises[i];
      if (!n.source || n.source === this.bot || !enemies.includes(n.source)) continue;
      const d = n.pos.distanceTo(this.bot.position);
      if (d > n.radius * skill.hearing) continue;
      const r = this.record(n.source);
      const err = d * 0.08; // a más distancia, peor calcula de dónde viene
      r.heardPos.set(n.pos.x + rand(-err, err), n.pos.y, n.pos.z + rand(-err, err));
      r.heardTime = now;
      if (!r.visible) r.awareness = Math.min(0.9, r.awareness + (n.kind === 'shot' ? 0.5 : 0.25));
    }
    this.noiseCursor = noises.length;
  }

  // Aviso directo (al recibir daño sabe más o menos de dónde viene)
  alert(entity, pos, now) {
    const r = this.record(entity);
    r.heardPos.copy(pos);
    r.heardTime = now;
    r.hurtMeTime = now;
    r.awareness = Math.max(r.awareness, 0.85);
  }

  // Información de un compañero ("¡está en el carril norte!"): sabe dónde, pero aún no lo ve
  share(entity, pos, now) {
    const r = this.record(entity);
    if (r.visible || this.lastInfoTime(r) > now - 0.3) return;
    r.heardPos.copy(pos);
    r.heardTime = now;
    r.awareness = Math.max(r.awareness, 0.5);
  }

  // Enemigo más relevante. Entre los visibles: el que más amenaza (cerca, me está disparando,
  // poca vida o el que ataca mi equipo). Si no ve a nadie: el de información más reciente.
  best(now, teamFocus = null) {
    let best = null, bestScore = -Infinity;
    const me = this.bot.position;
    for (const r of this.memory.values()) {
      const e = r.entity;
      if (!e.alive) continue;
      let score;
      if (r.visible) {
        score = 1000 - e.position.distanceTo(me) * 1.5 - e.health * 0.25;
        if (now - r.hurtMeTime < 1.5) score += 20;
        if (e === teamFocus) score += 15;
        if (this.current === e) score += 12; // no cambia de objetivo por capricho
      } else {
        score = -(now - this.lastInfoTime(r));
      }
      if (score > bestScore) { best = r; bestScore = score; }
    }
    this.current = best?.visible ? best.entity : null;
    return best;
  }

  lastInfoTime(r) {
    return Math.max(r.lastSeenTime, r.heardTime);
  }

  // Dónde cree que está ahora (posición vista + movimiento estimado, o lo oído si es más reciente)
  predicted(r, now, out) {
    if (r.heardTime > r.lastSeenTime) return out.copy(r.heardPos);
    const t = Math.min(now - r.lastSeenTime, 1.2);
    return out.copy(r.lastSeenPos).addScaledVector(r.lastSeenVel, t);
  }
}
