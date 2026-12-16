import { weaponThumb, weaponThumbNow } from './WeaponPreview.js';
// Interfaz en partida: mira, marca de impacto, mira telescópica, huecos de arma y munición.
// Solo toca el DOM cuando un valor cambia.
export class HUD {
  constructor() {
    this.root = document.getElementById('hud');
    this.crosshair = document.getElementById('crosshair');
    this.hitEl = document.getElementById('hitmarker');
    this.scopeEl = document.getElementById('scope');
    this.slotsEl = document.getElementById('slots');
    this.nameEl = document.getElementById('weapon-name');
    this.ammoEl = document.getElementById('ammo');
    this.reloadEl = document.getElementById('reload-bar');
    this.reloadFill = this.reloadEl.querySelector('i');
    this.numbersEl = document.getElementById('damage-numbers');
    this.camera = null; // la pone main.js (para colocar los números de daño)
    this.last = {};
  }

  // Número de daño que sale del punto de impacto y sube botando (amarillo en la cabeza, rojo al eliminar)
  damageNumber(point, amount, head, killed) {
    if (!this.camera) return;
    const p = point.clone().project(this.camera);
    if (p.z > 1) return; // detrás de la cámara
    const el = document.createElement('span');
    el.className = `dmg${head ? ' head' : ''}${killed ? ' kill' : ''}`;
    el.textContent = amount;
    el.style.left = `${(p.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 4}%`;
    el.style.top = `${(-p.y * 0.5 + 0.5) * 100}%`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 80}px`);
    this.numbersEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // Combo Meter: multiplicador, armas de la cadena y puntos
  combo(mult, names, score, title) {
    this.comboEl ??= document.getElementById('combo');
    this.scoreEl ??= document.getElementById('score');
    const key = mult + names.join() + score;
    if (this.last.combo === key) return;
    this.last.combo = key;
    this.scoreEl.textContent = score > 0 ? score.toLocaleString() + ' PTS' : '';
    if (mult < 2) { this.comboEl.classList.remove('show'); return; }
    this.comboEl.innerHTML = '<b>' + title + ' ×' + mult + '</b><div>' + names.map((n) => '<span>' + n + '</span>').join('') + '</div>';
    this.comboEl.classList.add('show');
    this.comboEl.classList.remove('bump'); void this.comboEl.offsetWidth; this.comboEl.classList.add('bump');
  }

  // Cartel grande en el centro (combos con nombre, HOME RUN...)
  banner(title, sub = '', color = '#ffe14d') {
    const el = (this.bannerEl ??= document.getElementById('banner'));
    el.innerHTML = '<b style="color:' + color + '">' + title + '</b>' + (sub ? '<span>' + sub + '</span>' : '');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  // Momento épico: cartel enorme con temblor y un destello de color en los bordes de la pantalla
  epic(title, sub = '', color = '#ffe14d') {
    const el = (this.bannerEl ??= document.getElementById('banner'));
    el.innerHTML = '<b style="color:' + color + '">' + title + '</b>' + (sub ? '<span>' + sub + '</span>' : '');
    el.classList.remove('show', 'epic'); void el.offsetWidth; el.classList.add('show', 'epic');
    this.flash(color);
  }

  flash(color = '#ffffff') {
    const f = (this.flashEl ??= Object.assign(document.createElement('div'), { id: 'epicflash' }));
    if (!f.parentNode) document.body.appendChild(f);
    f.style.setProperty('--c', color);
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }

  // Contador en vivo (metros del HOME RUN mientras vuela)
  flight(text) {
    const el = (this.flightEl ??= document.getElementById('flight'));
    if (this.last.flight === text) return;
    this.last.flight = text;
    el.textContent = text ?? '';
    el.classList.toggle('show', !!text);
  }

  // Vida del jugador (y flash rojo al recibir daño)
  setHealth(hp, hurt = false) {
    this.hpEl ??= document.getElementById('health');
    this.hpEl.querySelector('b').textContent = Math.ceil(hp);
    const fill = this.hpEl.querySelector('i');
    fill.style.width = `${hp}%`;
    fill.style.background = hp > 50 ? '#4fcf86' : hp > 25 ? '#ffc93c' : '#ff5a4f';
    if (hurt) {
      const v = (this.hurtEl ??= document.getElementById('hurt'));
      v.classList.remove('on'); void v.offsetWidth; v.classList.add('on');
    }
  }

  // Registro de bajas: "Asesino [arma] Víctima"
  killfeed(killer, victim, weapon, mine = false) {
    const el = (this.feedEl ??= document.getElementById('killfeed'));
    const row = document.createElement('div');
    if (mine) row.className = 'mine';
    row.innerHTML = `<b>${killer}</b><span>${weapon}</span><b>${victim}</b>`;
    el.prepend(row);
    while (el.children.length > 5) el.lastChild.remove();
    setTimeout(() => row.remove(), 5000);
  }

  // Pantalla de eliminado (null = ocultar)
  death(text) {
    const el = (this.deathEl ??= document.getElementById('death'));
    el.classList.toggle('hidden', text === null);
    if (text !== null) el.querySelector('span').textContent = text;
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
  }

  // names: nombres de los huecos (null = solo cambia el activo)
  // ids: miniaturas de las armas (en móvil se ven en vez del nombre y se tocan para cambiar)
  setSlots(names, active, ids = null) {
    if (names) {
      this.slotsEl.innerHTML = names.map((n, i) => `<div><span>${i + 1}</span><img alt="" draggable="false"${ids?.[i] ? ` data-wt="${ids[i]}"` : ''}><em>${n}</em></div>`).join('');
      this.slotsEl.querySelectorAll('img[data-wt]').forEach((img) => {
        const now = weaponThumbNow(img.dataset.wt);
        if (now) img.src = now; else weaponThumb(img.dataset.wt).then((u) => { if (u) img.src = u; });
      });
    }
    [...this.slotsEl.children].forEach((el, i) => el.classList.toggle('active', i === active));
  }

  setWeapon(name, ammo, mag, reloadFrac) {
    if (this.last.name !== name) {
      this.last.name = name;
      this.nameEl.textContent = name;
    }
    const ammoKey = ammo === null ? '' : `${ammo}/${mag}`;
    if (this.last.ammo !== ammoKey) {
      this.last.ammo = ammoKey;
      this.ammoEl.innerHTML = ammo === null ? '' : `<b>${ammo}</b><span>/ ${mag}</span>`;
      this.ammoEl.classList.toggle('low', ammo !== null && ammo <= Math.ceil(mag * 0.25));
    }
    this.reloadEl.classList.toggle('show', reloadFrac >= 0);
    if (reloadFrac >= 0) this.reloadFill.style.width = `${Math.round(reloadFrac * 100)}%`;
  }

  // gap en px (dispersión real del arma); mode: 'hip' | 'ads' | 'melee'
  setCrosshair(gap, mode) {
    const g = Math.round(gap);
    if (this.last.gap !== g) {
      this.last.gap = g;
      this.crosshair.style.setProperty('--gap', `${g}px`);
    }
    if (this.last.mode !== mode) {
      this.last.mode = mode;
      this.crosshair.className = mode;
    }
  }

  setScope(on) {
    if (this.last.scope === on) return;
    this.last.scope = on;
    this.scopeEl.classList.toggle('show', on);
    this.crosshair.classList.toggle('hidden', on);
  }

  // kind: 'hit' | 'head' | 'kill'
  hitmarker(kind) {
    const el = this.hitEl;
    el.className = kind;
    el.style.animation = 'none';
    void el.offsetWidth; // reinicia la animación
    el.style.animation = '';
  }
}
