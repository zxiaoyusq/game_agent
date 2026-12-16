import { t } from './i18n/index.js';

// Partidas por rondas de 5 minutos (solo en las arenas):
//  · al entrar la ronda YA está empezada (le queda un tiempo al azar y los bots llevan sus bajas)
//  · arriba en el centro, el tiempo que queda (rojo en los últimos 30 s)
//  · TAB (mantener): clasificación con bajas y muertes
//  · al acabar: el juego se para, cartel con el ganador y la tabla final, y dos botones iguales:
//    "▶ ×2 monedas" (anuncio recompensado, opcional) y "Continuar". La siguiente ronda empieza al pulsar.
//    main.js decide si antes toca un anuncio de transición (midgame) y si se ofrece el ×2 (nunca los dos).
const ROUND = 300;
const VIDEO = '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="2" y="5" width="15" height="14" rx="3" fill="currentColor"/><path d="M17 10l5-3v10l-5-3z" fill="currentColor"/></svg>';
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Rounds {
  constructor({ player, bots, onNewRound, sound, onEnd, onX2, onContinue, onMenu, fresh = false }) {
    Object.assign(this, { player, bots, onNewRound, sound, onEnd, onX2, onContinue, onMenu });
    this.stats = new Map();
    // Te metes a mitad de ronda: entre 1 y 4 minutos ya jugados
    const played = fresh ? 0 : 60 + Math.random() * 180; // fresh: partida nueva desde el principio
    this.left = ROUND - played;
    for (const b of bots) {
      const skill = 0.5 + Math.random();
      this.stat(b).k = Math.floor((played / 60) * skill * (0.6 + Math.random() * 0.9));
      this.stat(b).d = Math.floor((played / 60) * (0.5 + Math.random() * 1.1));
    }
    this.stat(player);
    this.over = false;
    this.buildUi();
  }

  stat(e) {
    if (!this.stats.has(e)) this.stats.set(e, { k: 0, d: 0 });
    return this.stats.get(e);
  }

  // Una baja (killer puede ser null: caída, explosión propia...)
  kill(killer, victim) {
    if (this.over) return;
    if (victim) this.stat(victim).d++;
    if (killer && killer !== victim) this.stat(killer).k++;
    if (this.board.classList.contains('on')) this.renderBoard(this.board);
  }

  ranking() {
    const rows = [this.player, ...this.bots].map((e) => ({ e, name: e === this.player ? t('round.you') : e.name, ...this.stat(e) }));
    return rows.sort((a, b) => b.k - a.k || a.d - b.d);
  }

  buildUi() {
    const hud = document.getElementById('hud') ?? document.body;
    this.timer = Object.assign(document.createElement('div'), { id: 'round-timer' });
    this.board = Object.assign(document.createElement('div'), { id: 'round-board' });
    this.endEl = Object.assign(document.createElement('div'), { id: 'round-end' });
    hud.append(this.timer, this.board);
    document.body.append(this.endEl);
    this.keyDown = (e) => { if (e.code === 'Tab') { e.preventDefault(); this.renderBoard(this.board); this.board.classList.add('on'); } };
    this.keyUp = (e) => { if (e.code === 'Tab') this.board.classList.remove('on'); };
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
  }

  renderBoard(el, title = t('round.board'), max = 99) {
    const full = this.ranking();
    let rows = full;
    // En el cartel final, los 8 primeros y tú (con 24 bots la tabla no cabía)
    if (rows.length > max) { const me = full.find((r) => r.e === this.player); rows = full.slice(0, max); if (!rows.includes(me)) rows.push(me); }
    const pos = new Map(full.map((r, i) => [r, i]));
    el.innerHTML = `
      <div class="rb-head"><b>${title}</b><span>${t('round.kills')}</span><span>${t('round.deaths')}</span></div>
      ${rows.map((r, i) => `<div class="rb-row${r.e === this.player ? ' me' : ''}${i === 0 ? ' first' : ''}">
        <em>${(pos.get(r) ?? i) + 1}</em><b>${r.name}</b><span>${r.k}</span><span>${r.d}</span></div>`).join('')}`;
  }

  update(dt, playing) {
    this.timer.classList.toggle('show', playing || this.over);
    if (this.over) return; // espera a que pulses Continuar
    this.left -= dt;
    this.timer.textContent = fmt(Math.max(0, this.left));
    this.timer.classList.toggle('hurry', this.left < 30);
    if (this.left <= 0) this.endRound();
  }

  endRound() {
    this.over = true;
    this.endEl.innerHTML = '';
    this.sound?.epicSting?.('big');
    this.onEnd?.(); // main.js: suelta el ratón, quizá un anuncio de transición, y luego showResults()
  }

  // Cartel final. x2 = monedas de esta ronda que se pueden doblar con un anuncio (0 = no se ofrece)
  showResults({ x2 = 0, adblock = false } = {}) {
    const win = this.ranking()[0];
    const youWon = win.e === this.player;
    const offer = x2 > 0 && !adblock;
    this.endEl.innerHTML = `
      <div class="re-card">
        <span class="re-kicker">${t('round.end')}</span>
        <span class="re-label">${youWon ? t('round.youWin') : t('round.winner')}</span>
        <h2 class="${youWon ? 'me' : ''}">${win.name}</h2>
        <span class="re-score">${win.k} ${t('round.kills')}</span>
        <div class="re-table"></div>
        <div class="re-btns${offer ? '' : ' two'}">
          ${offer ? `<button class="re-btn re-x2" data-x2>${VIDEO}<span>${t('ad.x2', { n: x2 })}</span></button>` : ''}
          <button class="re-btn re-next" data-next><span>${t('ad.continue')}</span></button>
          <button class="re-btn re-menu" data-menu><span>${t('pause.menu')}</span></button>
        </div>
        ${x2 > 0 && adblock ? `<small class="re-note">${t('ad.adblock')}</small>` : ''}
        <div class="re-banner"></div>
      </div>`;
    this.renderBoard(this.endEl.querySelector('.re-table'), t('round.board'), 5); // top 5 + tú: cabe entero en pantalla
    this.endEl.classList.add('on');
    const x2b = this.endEl.querySelector('[data-x2]');
    x2b?.addEventListener('click', async () => {
      x2b.disabled = true;
      const ok = await this.onX2?.(x2);
      if (ok) { x2b.classList.add('done'); x2b.innerHTML = `<span>✓ +${x2} 🪙</span>`; }
      else x2b.disabled = false;
    });
    this.endEl.querySelector('[data-next]').addEventListener('click', () => this.onContinue?.());
    this.endEl.querySelector('[data-menu]').addEventListener('click', () => this.onMenu?.());
  }

  newRound() {
    this.over = false;
    this.left = ROUND;
    for (const s of this.stats.values()) { s.k = 0; s.d = 0; }
    this.endEl.classList.remove('on');
    this.endEl.innerHTML = '';
    this.onNewRound?.();
  }

  dispose() {
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    this.timer.remove(); this.board.remove(); this.endEl.remove();
  }
}
