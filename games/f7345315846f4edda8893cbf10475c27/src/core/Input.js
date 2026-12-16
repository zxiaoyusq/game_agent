import { SETTINGS } from './config.js';
import { TouchControls, isTouchDevice } from './TouchControls.js';

// Teclado y ratón (con pointer lock) en un único estado por frame.
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mouseButtons = new Set();
    this.mouseJust = new Set();
    this.wheel = 0;
    this.lookX = 0; // radianes acumulados este frame
    this.lookY = 0;
    this.pointerLocked = false;
    this.onPointerLockChange = null;
    this.onPointerLockError = null;

    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.justPressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.lookX += e.movementX * SETTINGS.mouseSensitivity;
      this.lookY += e.movementY * SETTINGS.mouseSensitivity;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.pointerLocked) return;
      this.mouseButtons.add(e.button);
      this.mouseJust.add(e.button);
    });
    document.addEventListener('mouseup', (e) => this.mouseButtons.delete(e.button));
    document.addEventListener('wheel', (e) => {
      if (this.pointerLocked) this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.dom;
      if (!this.pointerLocked) this.neutralize();
      this.onPointerLockChange?.(this.pointerLocked);
    });
    document.addEventListener('pointerlockerror', () => this.onPointerLockError?.());

    // Móvil: no hay ratón que capturar. "Capturar" = entrar a jugar con los controles táctiles
    this.touchMode = isTouchDevice();
    if (this.touchMode) {
      this.touchUI = new TouchControls(this);
      // Si sales de la app o de pantalla completa (gesto de atrás), se pausa
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.setTouchPlaying(false); });
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && this.wasFull) this.setTouchPlaying(false); this.wasFull = !!document.fullscreenElement; });
    }
  }

  setTouchPlaying(on) {
    if (this.pointerLocked === on) return;
    this.pointerLocked = on;
    if (!on) this.neutralize();
    this.touchUI?.show(on);
    if (on) {
      // Pantalla completa y en horizontal (si el navegador deja)
      const el = document.documentElement;
      if (!document.fullscreenElement) el.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    }
    this.onPointerLockChange?.(on);
  }

  lockPointer() {
    if (this.touchMode) { this.setTouchPlaying(true); return; }
    try {
      const result = this.dom.requestPointerLock({ unadjustedMovement: true });
      result?.catch?.(() => {
        // Algunos navegadores no soportan unadjustedMovement: reintento normal
        try {
          const retry = this.dom.requestPointerLock();
          retry?.catch?.(() => this.onPointerLockError?.());
        } catch { this.onPointerLockError?.(); }
      });
    } catch {
      this.onPointerLockError?.();
    }
  }

  unlockPointer() {
    if (this.touchMode) { this.setTouchPlaying(false); return; }
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // Se olvida todo lo pulsado (al pausar)
  neutralize() {
    this.keys.clear();
    this.justPressed.clear();
    this.mouseButtons.clear();
    this.mouseJust.clear();
    this.wheel = 0;
    this.lookX = 0;
    this.lookY = 0;
  }

  has(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  get moveX() {
    return Math.max(-1, Math.min(1, (this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0) + (this.touch?.mx ?? 0)));
  }

  get moveY() {
    return Math.max(-1, Math.min(1, (this.has('KeyW', 'ArrowUp') ? 1 : 0) - (this.has('KeyS', 'ArrowDown') ? 1 : 0) + (this.touch?.my ?? 0)));
  }

  // Se corre siempre (como en Rivals)
  get sprint() { return true; }
  get jumpPressed() { return this.justPressed.has('Space') || !!this.touch?.just.has('jump'); }

  // Shift (o C): corriendo -> deslizarse; parado o lento -> agacharse
  get crouchHeld() { return this.has('ShiftLeft', 'ShiftRight', 'KeyC') || !!this.touch?.crouch; }
  get crouchPressed() {
    return this.justPressed.has('ShiftLeft') || this.justPressed.has('ShiftRight') || this.justPressed.has('KeyC') || !!this.touch?.just.has('crouch');
  }
  get fireHeld() { return this.mouseButtons.has(0) || !!this.touch?.fire; }
  get firePressed() { return this.mouseJust.has(0) || !!(this.touch?.fire && !this.touch.fireWas); }
  get aimHeld() { return this.mouseButtons.has(2) || !!this.touch?.aim; }
  get aimPressed() { return this.mouseJust.has(2) || !!(this.touch?.aim && !this.touch.aimWas); }
  get reloadPressed() { return this.justPressed.has('KeyR') || !!this.touch?.just.has('reload'); }
  get quickSwitchPressed() { return this.justPressed.has('KeyQ') || !!this.touch?.just.has('swap'); }

  // Índice de hueco elegido con 1/2/3..., o null
  get slotPressed() {
    for (let i = 0; i < 9; i++) if (this.justPressed.has(`Digit${i + 1}`)) return i;
    return this.touch?.slot ?? null;
  }

  // +1 / -1 para pasar de arma con la rueda
  get cycleWeapon() {
    return Math.sign(this.wheel);
  }

  endFrame() {
    if (this.touch) {
      this.touch.just.clear();
      this.touch.slot = null;
      this.touch.fireWas = this.touch.fire;
      this.touch.aimWas = this.touch.aim;
    }
    this.justPressed.clear();
    this.mouseJust.clear();
    this.wheel = 0;
    this.lookX = 0;
    this.lookY = 0;
  }
}
