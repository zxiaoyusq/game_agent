import * as THREE from 'three';
import { CAMERA, MOVE, fitFov } from '../core/config.js';

const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));

// Cámara en primera persona: balanceo al andar, golpe al aterrizar,
// ligera inclinación lateral, temblor al disparar y FOV según la velocidad.
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.eye = MOVE.standEye;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.dip = 0;
    this.dipVel = 0;
    this.roll = 0;
    this.fov = CAMERA.baseFov;
    this.trauma = 0; // temblor de cámara 0..1 (disparos)
    this.t = 0;
    this.aim = 0; // 0..1 apuntando: casi sin balanceo para que la mira esté quieta
  }

  shake(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt, player, input) {
    const sp = player.horizontalSpeed;
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    // Temblor suave (suma de senos) proporcional al cuadrado del trauma
    const steady = 1 - this.aim * 0.85;
    const k = this.trauma * this.trauma * (1 - this.aim * 0.6);
    const t = this.t * 30;
    const shakeP = k * 0.04 * (Math.sin(t * 1.3) + Math.sin(t * 2.7) * 0.5);
    const shakeY = k * 0.04 * (Math.sin(t * 1.7 + 2) + Math.sin(t * 3.1) * 0.5);
    const shakeR = k * 0.05 * Math.sin(t * 1.1 + 4);

    // Altura de ojos: de pie, agachado o deslizando
    const targetEye = player.sliding ? MOVE.slideEye : player.crouching ? MOVE.crouchEye : MOVE.standEye;
    this.eye = damp(this.eye, targetEye, 14, dt);

    // Balanceo al caminar
    const bobTarget = player.grounded && !player.sliding ? Math.min(sp / MOVE.sprintSpeed, 1) : 0;
    this.bobAmp = damp(this.bobAmp, bobTarget, 8, dt);
    this.bobPhase += dt * sp * 1.25;
    const bobY = Math.sin(this.bobPhase * 2) * 0.045 * this.bobAmp * steady;
    const bobX = Math.cos(this.bobPhase) * 0.03 * this.bobAmp * steady;

    // Golpe al aterrizar (muelle amortiguado)
    if (player.landImpact > 0) {
      this.dipVel -= Math.min(player.landImpact * 0.12, 1.6);
      player.landImpact = 0;
    }
    this.dipVel += (-120 * this.dip - 14 * this.dipVel) * dt;
    this.dip += this.dipVel * dt;

    // Inclinación lateral
    const targetRoll = ((player.sliding ? 0.06 : 0) - input.moveX * 0.012) * steady;
    this.roll = damp(this.roll, targetRoll, 10, dt);

    // FOV dinámico (CAMERA.baseFov puede cambiar desde los ajustes)
    const speedFrac = THREE.MathUtils.clamp((sp - MOVE.walkSpeed) / (CAMERA.fovMaxSpeed - MOVE.walkSpeed), 0, 1);
    this.fov = damp(this.fov, CAMERA.baseFov + CAMERA.speedFovBoost * speedFrac, 6, dt);
    const fov = fitFov(this.fov * player.fovMult, this.camera.aspect); // fovMult ya viene suavizado por el arma; en vertical se abre
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    const p = player.position;
    // Andando, los saltitos de altura del suelo (alfombras, bordes, bultos de la malla) se suavizan;
    // en el aire o tras un cambio grande (reaparecer, caer) la cámara sigue al jugador sin retraso
    // Bajando escaleras o rampas se pierde el suelo un instante en cada escalón: eso NO es estar en el aire.
    // Solo se sigue al instante si saltas (subiendo), llevas un rato cayendo o el salto de altura es enorme.
    // Sin saltos nunca (solo al reaparecer o teletransportarte): la cámara se adelanta con la velocidad
    // vertical (en el aire la real; en el suelo la media de las últimas décimas, que en rampas es la pendiente y
    // en escaleras borra los escalones) y corrige el resto suavemente.
    if (this.footY === undefined || Math.abs(p.y - this.footY) > 3) {
      this.footY = p.y; this.vyS = 0;
    } else {
      // Aterrizaje tras una caída de verdad: la velocidad de caída no se arrastra al suelo (si no, se hundiría)
      if (player.grounded && (this.airT ?? 0) > 0.3) this.vyS = 0;
      this.airT = player.grounded ? 0 : (this.airT ?? 0) + dt;
      const rate = dt > 0 ? THREE.MathUtils.clamp((p.y - (this.prevPY ?? p.y)) / dt, -20, 20) : 0;
      this.vyS = damp(this.vyS ?? 0, rate, 7, dt);
      this.footY += (player.grounded ? this.vyS : player.velocity.y) * dt;
      this.footY = damp(this.footY, p.y, player.grounded ? 10 : 16, dt);
      this.footY = THREE.MathUtils.clamp(this.footY, p.y - 0.6, p.y + 0.6);
    }
    this.prevPY = p.y;
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    this.camera.position.set(p.x + rx * bobX, this.footY + this.eye + bobY + this.dip, p.z + rz * bobX);
    this.camera.rotation.set(player.pitch + shakeP, player.yaw + shakeY, this.roll + shakeR);
  }
}
