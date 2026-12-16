import * as THREE from 'three';
import { t } from './i18n/index.js';
import { Storage } from './storage.js';

// Tutorial de la primera vez, en el Laboratorio y jugando (nada de pantallas de texto):
//  1 moverse · 2 mirar · 3 agarrar un muñeco con la gravitatoria · 4 estamparlo contra una pared
//  5 sacar el bate · 6 HOME RUN.  Cada paso se completa HACIÉNDOLO (no pasa solo con el tiempo).
// Arriba, una tarjeta con el paso, las teclas dibujadas y la barra de progreso; ✓ y sonido al completar.
// En los pasos con muñeco, una flecha flotante señala el más cercano. Al acabar → onFinish (a la arena).
// K salta el tutorial (por si alguien ya sabe jugar).
const KEY = 'lab.onboarded';
const STEPS = ['s1', 's2', 's3', 's4', 's5', 's6'];
const _v = new THREE.Vector3();

const kbd = (k) => `<kbd>${k}</kbd>`;
function stepHtml(key, touch) {
  let s = t(`tut.${key}${touch ? '.t' : ''}`);
  return s.replace(/\{(W|A|S|D|CLICK|1|K)\}/g, (_, k) => kbd(k === 'CLICK' ? t('key.click').toUpperCase() : k));
}

export class Onboarding {
  static get done() { return !!Storage.get(KEY); }

  constructor({ hud, sound, onFinish, touch = false } = {}) {
    Object.assign(this, { hud, sound, onFinish, touch });
    this.step = 0;
    this.active = false;
    this.el = document.createElement('div');
    this.el.id = 'tutorial';
    document.body.appendChild(this.el);
    this.mark = document.createElement('div');
    this.mark.id = 'tut-mark';
    this.mark.innerHTML = '<i></i>';
    document.body.appendChild(this.mark);
    window.addEventListener('keydown', (e) => { if (this.active && e.code === 'KeyK') this.finish(); });
  }

  start() {
    if (Onboarding.done || this.active) return;
    this.active = true;
    this.step = 0;
    this.reset();
    this.show();
  }

  reset() {
    this.moved = 0; this.turned = 0; this.lastPos = null; this.lastYaw = null; this.stepT = 0;
  }

  show() {
    const key = STEPS[this.step], n = STEPS.length;
    this.el.className = 'on';
    this.setBodyStep(key);
    this.el.innerHTML = `
      <div class="tut-top"><span>${t('tut.step', { n: this.step + 1, m: n })}</span>${this.touch ? '' : `<em>${stepHtml('skipK', false)}</em>`}</div>
      <div class="tut-text">${stepHtml(key, this.touch)}</div>
      <div class="tut-bar">${STEPS.map((_, i) => `<i class="${i < this.step ? 'done' : i === this.step ? 'cur' : ''}"></i>`).join('')}</div>`;
    this.el.animate([{ transform: 'translateX(-50%) scale(1.08)', opacity: 0.4 }, { transform: 'translateX(-50%) scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
  }

  next() {
    if (!this.active) return;
    this.sound?.combo?.(this.step + 2);
    // ✓ un instante y al siguiente paso
    this.el.classList.add('ok');
    const txt = this.el.querySelector('.tut-text');
    if (txt) txt.innerHTML = `<b class="tut-check">✓</b> ${t('tut.nice')}`;
    this.step++;
    this.reset();
    this.setBodyStep(null);
    this.waiting = true;
    clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(() => {
      this.waiting = false;
      if (!this.active) return;
      if (this.step >= STEPS.length) this.finish(true); else this.show();
    }, 650);
  }

  finish(completed = false) {
    if (!this.active) return;
    this.active = false;
    this.setBodyStep(null);
    clearTimeout(this.nextTimer);
    Storage.set(KEY, '1');
    this.mark.classList.remove('on');
    this.el.className = 'on ok big';
    this.el.innerHTML = `<div class="tut-text"><b class="tut-check">✓</b> ${t('tut.complete')}</div>`;
    setTimeout(() => { this.el.className = ''; }, 1500);
    this.onFinish?.(completed);
  }

  // Cada fotograma: { holding, player, weaponId, dummies, camera }
  update(ctx) {
    this.el.classList.remove('paused');
    if (!this.active || this.waiting || !ctx?.player) return;
    const { player: p, holding, weaponId, dummies, camera } = ctx;
    const key = STEPS[this.step];
    // Escalada de ayuda: si un paso se atasca, la tarjeta late para llamar la atención (no se salta sola)
    this.stepT += 1 / 60;
    this.el.classList.toggle('nudge', this.stepT > 12);
    if (key === 's1') {
      if (this.lastPos) this.moved += Math.hypot(p.position.x - this.lastPos.x, p.position.z - this.lastPos.z);
      this.lastPos = (this.lastPos ?? new THREE.Vector3()).copy(p.position);
      if (this.moved > 4) this.next();
    } else if (key === 's2') {
      if (this.lastYaw !== null) this.turned += Math.abs(p.yaw - this.lastYaw) + Math.abs(p.pitch - (this.lastPitch ?? p.pitch));
      this.lastYaw = p.yaw; this.lastPitch = p.pitch;
      if (this.turned > 1.6) this.next();
    } else if (key === 's3' && holding) this.next();
    else if (key === 's5' && weaponId === 'bate_home_run') this.next();
    // Flecha sobre el muñeco más cercano en los pasos de muñecos
    const want = (key === 's3' || key === 's6' || (key === 's4' && !holding)) && dummies?.length && camera;
    if (want) {
      let best = null, bd = Infinity;
      for (const d of dummies) {
        if (!d.alive) continue;
        const dd = d.position.distanceToSquared(p.position);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (best) {
        _v.copy(best.position).y += 2.6;
        _v.project(camera);
        const vis = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
        this.mark.classList.toggle('on', vis);
        if (vis) this.mark.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px, ${(-_v.y * 0.5 + 0.5) * innerHeight}px)`;
      }
    } else this.mark.classList.remove('on');
  }

  // Eventos de los muñecos (los mismos que usa el juego)
  event(type, e) {
    if (!this.active || this.waiting) return;
    const key = STEPS[this.step];
    if (key === 's4' && type === 'impact' && e.speed > 7) this.next();
    else if (key === 's6' && (type === 'land' && e.tag?.homerun)) this.next();
  }

  // En móvil, la guía de gestos enseña solo el del paso actual
  setBodyStep(key) {
    for (const k of STEPS) document.body.classList.toggle(`tut-${k}`, k === key);
  }

  // Al pausar se esconde la flecha (vuelve sola al seguir)
  hide() { this.mark.classList.remove('on'); this.el.classList.add('paused'); }
}
