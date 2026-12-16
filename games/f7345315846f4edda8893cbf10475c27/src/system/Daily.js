import { t } from './i18n/index.js';
import { Storage } from './storage.js';

// Racha diaria + desafío del día. Todo local (sin servidor): el desafío sale de una semilla con la fecha,
// así es el mismo para todos ese día (sirve para picarse con amigos).
const STREAK_KEY = 'lab.streak';
const DAILY_KEY = 'lab.daily';

// Desafíos: cómo se cuentan a partir de los eventos del juego y cuánto piden
const CHALLENGES = [
  { id: 'homerun', text: (n) => t('d.homerun', { n }), goals: [40, 60, 80], max: true },
  { id: 'strike', text: (n) => t('d.strike', { n }), goals: [3, 4, 5], max: true },
  { id: 'kills', text: (n) => t('d.kills', { n }), goals: [15, 25, 40] },
  { id: 'smash', text: (n) => t('d.smash', { n }), goals: [8, 12, 20] },
  { id: 'void', text: (n) => t('d.void', { n }), goals: [1, 3, 5] },
  { id: 'heads', text: (n) => t('d.heads', { n }), goals: [20, 35, 50] },
];

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export class Daily {
  constructor({ onProgress, onComplete } = {}) {
    Object.assign(this, { onProgress, onComplete });
    this.today = dayKey();
    this.streak = this.updateStreak();
    // Desafío de hoy (misma semilla = mismo reto para todos)
    const h = hash(this.today);
    const c = CHALLENGES[h % CHALLENGES.length];
    this.challenge = c;
    this.goal = c.goals[(h >>> 8) % c.goals.length];
    const saved = Storage.getJSON(DAILY_KEY);
    this.state = saved?.day === this.today ? saved : { day: this.today, progress: 0, done: false, total: saved?.total ?? 0 };
    this.lastShown = 0;
  }

  // Días seguidos jugando: ayer → +1, hoy → igual, otro → empieza de nuevo
  updateStreak() {
    const s = Storage.getJSON(STREAK_KEY) ?? { last: null, n: 0, best: 0 };
    if (s.last !== this.today) {
      const y = new Date(); y.setDate(y.getDate() - 1);
      s.n = s.last === dayKey(y) ? s.n + 1 : 1;
      s.last = this.today;
      s.best = Math.max(s.best ?? 0, s.n);
      Storage.setJSON(STREAK_KEY, s);
    }
    return s;
  }

  // Premio por racha: crece cada día seguido; el 7º es gordo y luego se repite el ciclo
  static REWARDS = [20, 40, 60, 80, 120, 160, 'weapon'];
  rewardFor(n) { return Daily.REWARDS[(Math.max(1, n) - 1) % 7]; }
  // Se reclama una vez al día (al entrar). Devuelve el premio o null si ya se cogió hoy
  claimToday() {
    const s = this.streak;
    if (s.claimed === this.today) return null;
    s.claimed = this.today;
    Storage.setJSON(STREAK_KEY, s);
    return { day: s.n, reward: this.rewardFor(s.n), next: this.rewardFor(s.n + 1) };
  }

  get text() { return this.challenge.text(this.goal); }
  get progress() { return Math.min(this.state.progress, this.goal); }

  save() { Storage.setJSON(DAILY_KEY, this.state); }

  // value: cuánto suma (o el valor alcanzado, en los de "máximo")
  add(id, value = 1) {
    if (this.state.done || id !== this.challenge.id) return;
    const before = this.state.progress;
    this.state.progress = this.challenge.max ? Math.max(before, value) : before + value;
    if (this.state.progress === before) return;
    if (this.state.progress >= this.goal) {
      this.state.done = true;
      this.state.total = (this.state.total ?? 0) + 1;
      this.save();
      this.onComplete?.(this);
      return;
    }
    this.save();
    this.onProgress?.(this);
  }

  // Eventos de los muñecos (los mismos que usa el juego); player = el jugador
  event(type, e, player) {
    if (type === 'land' && e.tag?.homerun) this.add('homerun', Math.round(e.distance));
    else if (type === 'void' && e.attacker === player) this.add('void');
    else if (type === 'impact' && e.speed > 15 && e.dummy?.lastAttacker === player) this.add('smash');
    else if (type === 'damage' && e.attacker === player) {
      if (e.killed) this.add('kills');
      if (e.zone === 'head' && e.amount > 0) this.add('heads');
    }
  }

  strike(count) { this.add('strike', count); }

  // Aviso pequeño en partida (arriba a la derecha) al avanzar en el desafío
  toast() {
    const el = (this.toastEl ??= Object.assign(document.createElement('div'), { id: 'daily-toast' }));
    if (!el.parentNode) document.body.appendChild(el);
    el.innerHTML = `<span>${t('d.toast')}</span> ${this.progress} / ${this.goal}`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }

  // Tarjeta del menú principal
  render(el) {
    if (!el) return;
    const pct = Math.round((this.progress / this.goal) * 100);
    el.innerHTML = `
      <div class="dl-row">
        <span class="dl-streak">🔥 <b>${this.streak.n}</b> ${this.streak.n === 1 ? t('d.streak1') : t('d.streakN')}</span>
        <span class="dl-total">🏆 ${this.state.total ?? 0}</span>
      </div>
      <div class="dl-week">${Array.from({ length: 7 }, (_, i) => {
        const day = (Math.floor((this.streak.n - 1) / 7) * 7) + i + 1, r = this.rewardFor(day);
        const st = day < this.streak.n ? 'got' : day === this.streak.n ? 'today' : 'next';
        return `<span class="dl-day ${st}"><i>${i + 1}</i>${r === 'weapon' ? '🎁' : `${r}🪙`}</span>`;
      }).join('')}</div>
      <div class="dl-title">${t('d.title')}</div>
      <div class="dl-text">${this.text}</div>
      <div class="dl-bar"><i style="width:${this.state.done ? 100 : pct}%"></i></div>
      <div class="dl-sub">${this.state.done ? t('d.done') : `${this.progress} / ${this.goal}`}</div>`;
    el.classList.toggle('done', !!this.state.done);
  }
}
