import * as THREE from 'three';

// Bucle principal: llama a update(dt) y render() en cada frame.
// dt se limita a 50 ms para que un frame lento (o volver de otra pestaña) no haga saltar la física.
export class GameLoop {
  constructor(renderer, { update, render }) {
    this.renderer = renderer;
    this.update = update;
    this.render = render;
    this.clock = new THREE.Clock(false);
  }

  start() {
    this.clock.start();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  stop() {
    this.renderer.setAnimationLoop(null);
    this.clock.stop();
  }

  // Descarta el tiempo acumulado (p. ej. al volver de la pausa)
  resetDelta() {
    this.clock.getDelta();
  }

  tick() {
    const raw = this.clock.getDelta();
    const dt = Math.min(raw, 0.05);
    const t0 = performance.now();
    this.update(dt);
    this.render();
    // Fotogramas reales (sin contar pausas largas, p. ej. pestaña oculta) y trabajo de CPU de este fotograma
    // (a 60 Hz el intervalo siempre es ~16,7 ms: solo con el trabajo se sabe si sobra margen)
    if (raw < 0.25) this.onFrame?.(raw * 1000, performance.now() - t0);
  }
}
