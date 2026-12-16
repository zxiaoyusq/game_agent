// Controles táctiles (móvil / tablet). Escriben en input.touch y Input los mezcla con teclado y ratón.
// Pocos botones, grandes y con nombre (como los shooters de móvil más jugados):
//  · Mitad izquierda: joystick fijo (siempre en el mismo sitio; se corre siempre).
//  · Mitad derecha: arrastrar = mirar. El botón de DISPARAR también deja mirar mientras lo mantienes.
//  · Botones: DISPARAR (grande), SALTAR y AGACHARSE; APUNTAR solo con las armas con mira.
//  · Recargar es automático; las armas se cambian tocando sus miniaturas (abajo en el centro).
//  · La primera vez sale una guía de 3 gestos que se va sola al usarlos.
import { SETTINGS } from './config.js';
import { t as tr } from '../system/i18n/index.js';
import { Storage } from '../system/storage.js';

export const isTouchDevice = () =>
  /[?&]touch=1/.test(location.search)
  || (matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) && !matchMedia?.('(pointer: fine)').matches
  || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const ICONS = {
  fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="currentColor" stroke-width="2.4"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 3l8 9h-5v9H9v-9H4z" fill="currentColor"/></svg>',
  crouch: '<svg viewBox="0 0 24 24"><path d="M12 21l-8-9h5V3h6v9h5z" fill="currentColor"/></svg>',
  aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 5v5M12 14v5M5 12h5M14 12h5" stroke="currentColor" stroke-width="2.2"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>',
};
const COACH_KEY = 'lab.touchCoach';

export class TouchControls {
  constructor(input) {
    this.input = input;
    const t = (input.touch = { mx: 0, my: 0, fire: false, aim: false, crouch: false, just: new Set(), slot: null });
    document.body.classList.add('touch');

    const root = (this.root = document.createElement('div'));
    root.id = 'touch';
    root.innerHTML = `
      <div class="tc-zone tc-left"></div>
      <div class="tc-zone tc-right"></div>
      <div class="tc-ghost"><i></i></div>
      <div class="tc-stick"><i></i></div>
      <button class="tc-btn tc-pause" data-k="pause" aria-label="pause">${ICONS.pause}</button>
      <button class="tc-btn tc-fire" data-k="fire">${ICONS.fire}</button>
      <button class="tc-btn tc-jump" data-k="jump">${ICONS.jump}<em data-tl="tc.jump"></em></button>
      <button class="tc-btn tc-crouch" data-k="crouch">${ICONS.crouch}<em data-tl="tc.crouch"></em></button>
      <button class="tc-btn tc-aim" data-k="aim">${ICONS.aim}<em data-tl="tc.aim"></em></button>
      <div class="tc-coach">
        <div class="tcc-move"><b>☝</b><span data-tl="tc.move"></span></div>
        <div class="tcc-look"><b>☝</b><span data-tl="tc.look"></span></div>
        <div class="tcc-fire"><span data-tl="tc.fire"></span></div>
      </div>`;
    document.body.appendChild(root);
    this.label();
    const stick = root.querySelector('.tc-stick'), knob = stick.querySelector('i');
    const coach = root.querySelector('.tc-coach');
    // Guía de la primera vez: se marca cada gesto hecho y desaparece al hacer los tres (o a los 12 s)
    // (la guía la enciende el tutorial paso a paso: body.tut-s1 → mover, tut-s2 → mirar, tut-s3 → disparar)
    this.coachLeft = null;
    const did = (g) => {
      if (!this.coachLeft?.has(g)) return;
      this.coachLeft.delete(g);
      coach.querySelector(`.tcc-${g}`)?.classList.add('done');
      if (!this.coachLeft.size) this.endCoach();
    };
    this.endCoach = () => { this.coachLeft = null; coach.classList.remove('on'); Storage.set(COACH_KEY, '1'); };

    // Cada dedo hace una cosa (multitáctil de verdad): joystick, mirar o un botón
    const fingers = new Map();
    const R = 60; // radio del joystick en px
    // ~180° por un barrido de media pantalla; se escala con el ajuste de sensibilidad
    const lookSens = () => 0.0034 * (SETTINGS.mouseSensitivity / 0.0022);

    const moveStick = (f, x, y) => {
      let ox = x - f.sx, oy = y - f.sy;
      const len = Math.hypot(ox, oy);
      if (len > f.R) { ox *= f.R / len; oy *= f.R / len; }
      knob.style.transform = `translate(${ox}px, ${oy}px)`;
      const nx = ox / f.R, ny = oy / f.R, dead = 0.12, m = Math.hypot(nx, ny);
      const k = m < dead ? 0 : Math.min(1, (m - dead) / (1 - dead)) / (m || 1);
      t.mx = nx * k; t.my = -ny * k;
      if (m > 0.5) did('move');
    };

    const down = (e) => {
      if (!input.pointerLocked) return;
      const el = e.target.closest('[data-k], .tc-zone');
      if (!el) return;
      e.preventDefault();
      // Las miniaturas de armas quedan debajo de las zonas: un toque encima equipa esa arma
      if (el.classList.contains('tc-zone')) {
        const slot = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.parentNode?.id === 'slots');
        if (slot) { navigator.vibrate?.(8); t.slot = [...slot.parentNode.children].indexOf(slot); return; }
      }
      try { el.setPointerCapture?.(e.pointerId); } catch { /* sin captura también funciona */ }
      const f = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, kind: null };
      if (el.classList.contains('tc-left')) {
        f.kind = 'stick';
        // Joystick FIJO: siempre en el mismo sitio; el dedo lo mueve desde su centro
        const c = stick.getBoundingClientRect();
        f.sx = c.left + c.width / 2; f.sy = c.top + c.height / 2; f.R = c.width * 0.42;
        stick.classList.add('on'); root.classList.add('moving');
        moveStick(f, e.clientX, e.clientY);
      } else if (el.classList.contains('tc-right')) f.kind = 'look';
      else {
        const k = el.dataset.k;
        f.kind = k === 'fire' ? 'fireLook' : 'btn';
        f.btn = el;
        el.classList.add('on');
        navigator.vibrate?.(8);
        if (k === 'fire') { t.fire = true; did('fire'); }
        else if (k === 'aim') { t.aim = !t.aim; el.classList.toggle('lock', t.aim); }
        else if (k === 'crouch') { t.crouch = true; t.just.add('crouch'); }
        else if (k === 'pause') input.unlockPointer();
        else t.just.add(k);
      }
      fingers.set(e.pointerId, f);
    };
    const move = (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      e.preventDefault();
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      f.x = e.clientX; f.y = e.clientY;
      if (f.kind === 'stick') {
        moveStick(f, e.clientX, e.clientY);
      } else if (f.kind === 'look' || f.kind === 'fireLook') {
        // pequeña aceleración: gestos rápidos giran más (girarse de golpe sin cruzar media pantalla)
        const sp = Math.hypot(dx, dy), acc = 1 + Math.min(0.8, sp / 70);
        input.lookX += dx * lookSens() * acc;
        input.lookY += dy * lookSens() * acc;
        if (f.kind === 'look' && Math.hypot(f.x - f.sx, f.y - f.sy) > 40) did('look');
      }
    };
    const up = (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      fingers.delete(e.pointerId);
      if (f.kind === 'stick') { t.mx = t.my = 0; knob.style.transform = ''; stick.classList.remove('on'); root.classList.remove('moving'); }
      if (f.btn) {
        f.btn.classList.remove('on');
        const k = f.btn.dataset.k;
        if (k === 'fire') t.fire = false;
        if (k === 'crouch') t.crouch = false;
      }
    };
    root.addEventListener('pointerdown', down, { passive: false });
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);

    this.reset = () => {
      fingers.clear();
      Object.assign(t, { mx: 0, my: 0, fire: false, crouch: false });
      t.just.clear();
      stick.classList.remove('on'); root.classList.remove('moving');
      root.querySelectorAll('.on').forEach((b) => b.classList.remove('on'));
    };
  }

  // Textos de los botones y de la guía en el idioma actual
  label() {
    this.root.querySelectorAll('[data-tl]').forEach((el) => { el.textContent = tr(el.dataset.tl); });
  }

  // El botón de apuntar solo sale con las armas que tienen mira (francotiradores)
  setWeapon(def) {
    const scope = !!def?.scope;
    if (scope === this.scope) return;
    this.scope = scope;
    this.root.classList.toggle('has-aim', scope);
    if (!scope && this.input.touch.aim) { this.input.touch.aim = false; this.root.querySelector('.tc-aim').classList.remove('lock'); }
  }

  show(on) {
    this.root.classList.toggle('show', on);
    if (on) {
      this.label();
      if (this.coachLeft) {
        this.root.querySelector('.tc-coach').classList.add('on');
        clearTimeout(this.coachTimer);
        this.coachTimer = setTimeout(() => this.coachLeft && this.endCoach(), 12000);
      }
    } else this.reset();
  }
}
