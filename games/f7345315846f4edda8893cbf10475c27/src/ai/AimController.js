import * as THREE from 'three';

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // ~normal en [-1, 1]

const _v = new THREE.Vector3();

// Puntería humanizada. La mira es un muelle amortiguado que persigue el punto deseado:
// - reacción: tarda un poco en empezar a moverse al ver a alguien nuevo
// - flick: movimiento rápido que se pasa un poco del objetivo y corrige (amortiguación < 1)
// - colocación inicial imperfecta que se corrige con el tiempo
// - temblor suave (no aleatorio frame a frame) que aumenta al moverse
// - retroceso: cada disparo levanta la mira y el muelle la devuelve (mejor cuanta más habilidad)
export class AimController {
  constructor(bot) {
    this.bot = bot;
    this.reset();
  }

  reset() {
    this.vYaw = 0;
    this.vPitch = 0;
    this.target = null;
    this.reactionLeft = 0;
    this.offYaw = 0;
    this.offPitch = 0;
    this.aimHead = false;
    this.errYaw = 1;
    this.errPitch = 1;
    this.onTargetTime = 0;
    this.t = Math.random() * 100;
    this.phases = [rand(0, 6.28), rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)];
  }

  // Nuevo objetivo visible: tiempo de reacción y error de colocación
  acquire(target, skill) {
    if (target === this.target) return;
    this.target = target;
    this.reactionLeft = Math.max(0.1, skill.reaction + gauss() * skill.reactionJitter);
    this.offYaw = gauss() * skill.misplace;
    this.offPitch = gauss() * skill.misplace * 0.6;
    this.aimHead = Math.random() < skill.headChance;
    this.onTargetTime = 0;
  }

  release() {
    this.target = null;
  }

  get reacting() {
    return this.reactionLeft > 0;
  }

  kick(pitch, yaw) {
    const b = this.bot.body;
    b.pitch += pitch;
    b.yaw += yaw;
  }

  // point: punto del mundo al que quiere mirar (o null para mantener)
  update(dt, point, skill, moving) {
    const body = this.bot.body;
    this.t += dt;

    if (this.reactionLeft > 0) {
      this.reactionLeft -= dt;
      // Durante la reacción la mira sigue con su inercia y se frena
      this.vYaw *= Math.exp(-dt * 6);
      this.vPitch *= Math.exp(-dt * 6);
      body.yaw = wrapAngle(body.yaw + this.vYaw * dt);
      body.pitch += this.vPitch * dt;
      return;
    }
    if (!point) return;

    const eye = this.bot.eyePosition;
    _v.subVectors(point, eye);
    const desiredYaw = Math.atan2(-_v.x, -_v.z);
    const desiredPitch = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));

    // El error de colocación se corrige poco a poco
    const settle = Math.exp(-dt * 2.5);
    this.offYaw *= settle;
    this.offPitch *= settle;

    // Temblor suave: suma de senos con fases aleatorias
    const amp = skill.noise * (moving ? 1.7 : 1) * (this.onTargetTime < 0.4 ? 1.4 : 1);
    const p = this.phases, t = this.t;
    const nYaw = amp * (Math.sin(t * 1.9 + p[0]) + 0.5 * Math.sin(t * 4.3 + p[1]));
    const nPitch = amp * 0.7 * (Math.sin(t * 2.3 + p[2]) + 0.5 * Math.sin(t * 5.1 + p[3]));

    const tYaw = desiredYaw + this.offYaw + nYaw;
    const tPitch = desiredPitch + this.offPitch + nPitch;

    // Muelle amortiguado (flick con algo de sobrepaso)
    const w = skill.aimFreq, z = skill.aimDamping;
    const eYaw = wrapAngle(tYaw - body.yaw);
    const ePitch = tPitch - body.pitch;
    this.vYaw += (w * w * eYaw - 2 * z * w * this.vYaw) * dt;
    this.vPitch += (w * w * ePitch - 2 * z * w * this.vPitch) * dt;
    const max = skill.maxTurn;
    this.vYaw = THREE.MathUtils.clamp(this.vYaw, -max, max);
    this.vPitch = THREE.MathUtils.clamp(this.vPitch, -max, max);
    body.yaw = wrapAngle(body.yaw + this.vYaw * dt);
    body.pitch = THREE.MathUtils.clamp(body.pitch + this.vPitch * dt, -1.4, 1.4);

    // Error real respecto al punto (sin temblor) para decidir si dispara
    this.errYaw = Math.abs(wrapAngle(desiredYaw - body.yaw));
    this.errPitch = Math.abs(desiredPitch - body.pitch);
    this.onTargetTime = this.errYaw < 0.05 ? this.onTargetTime + dt : 0;
  }

  // ¿Está la mira lo bastante encima para disparar? (tamaño angular del objetivo × tolerancia)
  onTarget(dist, skill) {
    const half = this.aimHead ? 0.16 : 0.28;
    const tol = Math.atan(half / Math.max(dist, 1)) * skill.fireTolerance + 0.004;
    return this.errYaw < tol * 1.3 && this.errPitch < tol * 1.6;
  }
}
