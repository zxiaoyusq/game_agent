import { WEAPONS, WEAPONS_BY_SLOT, SLOT_ORDER } from '../weapons/weapons.js';
import { t, weaponName } from './i18n/index.js';
import { WeaponPreview, weaponThumb, weaponThumbNow } from './WeaponPreview.js';
import { templatesReady } from '../weapons/models.js';

const slotTitle = (s) => t('arsenal.' + s);
const ICON = {
  melee: '<svg viewBox="0 0 24 24"><path d="M20 3l1 1-11 11-2-2zM8 15l1 1-3 4-2-2z"/></svg>',
  ranged: '<svg viewBox="0 0 24 24"><path d="M2 10h14l2-2h4v4h-3l-1 2h-4l-1 4H9l1-4H2z"/></svg>',
  control: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9h-3a6 6 0 1 1-6-6zM12 9a3 3 0 1 0 3 3h-3z"/></svg>',
  explosive: '<svg viewBox="0 0 24 24"><circle cx="11" cy="14" r="7"/><path d="M14 6l3-3 2 2-3 3"/></svg>',
};
const LOCK = '<svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>';
// Rareza según el precio: común (de inicio), rara (60), épica (150), legendaria (300)
const rarityOf = (price) => (price >= 300 ? 3 : price >= 150 ? 2 : price >= 60 ? 1 : 0);

// Las tres barras de la ficha (con su número real al lado)
function statRows(def) {
  const s = def.stats;
  const dmg = def.pellets ? `${def.damage}×${def.pellets}` : def.chargedDamage ? `${def.damage}–${def.chargedDamage}` : def.damage;
  return [
    ['damage', s.damage, dmg],
    ['rate', s.rate, `${Math.round(60 / def.fireInterval)} RPM`],
    ['range', s.range, def.falloffEnd ?? def.range ? `${def.falloffEnd ?? def.range} m` : def.radius ? `${def.radius} m ⌀` : '—'],
  ];
}

function facts(def) {
  const f = [];
  if (def.magSize) f.push([t('arsenal.mag'), def.magSize]);
  if (def.count) f.push([t('arsenal.count'), `×${def.count}`]);
  if (def.reloadTime) f.push([t('arsenal.reload'), `${def.reloadTime} s`]);
  if (def.headMult) f.push([t('arsenal.head'), `×${def.headMult}`]);
  f.push([t('stat.mobility'), `${Math.round((def.moveSpeed ?? 1) * 100)}%`]);
  return f;
}

// Arsenal: arriba los 4 huecos con el arma que llevas en cada uno (todo el equipo de un vistazo),
// a la izquierda el arma elegida girando en 3D sobre un pedestal del color de su rareza, y a la derecha
// las armas del hueco como cartas (común / rara / épica / legendaria). onChange(loadout) al equipar.
const TRY_ICON = '<svg viewBox="0 0 24 24" width="13" height="13"><rect x="2" y="5" width="15" height="14" rx="3" fill="currentColor"/><path d="M17 10l5-3v10l-5-3z" fill="currentColor"/></svg>';

export class Arsenal {
  constructor(root, loadout, { onChange, onClose, lab = false, live = false, economy = null, onTry = null, canTry = null } = {}) {
    // Probar un arma bloqueada viendo un anuncio (solo esta partida). canTry() dice si se ofrece ahora
    this.onTry = onTry; this.canTry = canTry; this.trial = new Set();
    this.eco = economy;
    this.live = live; // en una arena: la partida sigue detrás (aviso arriba y fondo medio transparente)
    this.root = root;
    this.lab = lab; // las armas labOnly solo salen en el Laboratorio
    this.loadout = { ...loadout };
    this.onChange = onChange;
    this.onClose = onClose;
    this.slot = 'melee';
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open(slot) {
    if (slot) this.slot = slot;
    this.root.classList.remove('hidden');
    this.render();
  }

  close() {
    this.pv?.stop();
    this.ro?.disconnect();
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  price(id) { return this.eco?.price(id) ?? 0; }
  locked(id) { return !!(this.eco && !this.eco.isUnlocked(id) && !this.trial.has(id)); }
  rarity(id) { return rarityOf(this.price(id)); }

  // Pestaña de un hueco: número, nombre del hueco y el arma que llevas con su miniatura
  tabHtml(s, i) {
    const id = this.loadout[s];
    return `
      <button class="a3-tab r${this.rarity(id)}${s === this.slot ? ' active' : ''}" data-slot="${s}">
        <b class="a3-tn">${i + 1}</b>
        <span class="a3-tt"><em>${ICON[s]}${slotTitle(s)}</em><strong>${weaponName(id)}</strong></span>
        <span class="a3-ti"><img data-wt="${id}" ${weaponThumbNow(id) ? `src="${weaponThumbNow(id)}"` : ''} alt="" draggable="false"></span>
      </button>`;
  }

  render() {
    this.shownId = null; // el DOM es nuevo: el panel se vuelve a pintar siempre (antes salía vacío al reabrir)
    this.root.innerHTML = `
      <div class="a3${this.live ? ' live' : ''}">
        ${this.live ? `<div class="a3-live"><i></i><b>${t('ars.live')}</b><span>${t('ars.liveSub')}</span></div>` : ''}
        <header class="a3-head">
          <h2>${t('arsenal.title')}</h2>
          <nav class="a3-tabs">${SLOT_ORDER.map((s, i) => this.tabHtml(s, i)).join('')}</nav>
          <button class="a3-x" data-close aria-label="close">✕</button>
        </header>
        <div class="a3-body">
          <section class="a3-panel">
            <div class="a3-name"></div>
            <div class="a3-view"><div class="a3-floor"></div><div class="a3-rays"></div></div>
            <div class="a3-stats"></div>
            <div class="a3-stamp"></div>
          </section>
          <section class="a3-right">
            <div class="a3-legend">
              <span class="k-dmg"><i></i>${t('stat.damage')}</span>
              <span class="k-rate"><i></i>${t('stat.rate')}</span>
              <span class="k-range"><i></i>${t('stat.range')}</span>
            </div>
            <div class="a3-how">${t('eco.how')}</div>
            <div class="a3-grid"></div>
          </section>
        </div>
        <footer class="a3-foot"><div class="a3-banner-slot"></div><span><kbd>1-4</kbd> · <kbd>B</kbd></span><button class="big-btn" data-close>${t('settings.done')}</button></footer>
      </div>`;
    this.root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close()));
    this.bindTabs();
    // Teclas 1-4: cambiar de hueco sin ratón
    this.keyFn ??= (e) => {
      if (!this.isOpen) return;
      const n = Number(e.key) - 1;
      if (n >= 0 && n < SLOT_ORDER.length) this.selectSlot(SLOT_ORDER[n]);
    };
    window.removeEventListener('keydown', this.keyFn);
    window.addEventListener('keydown', this.keyFn);
    this.thumbs(this.root.querySelector('.a3-tabs'));
    this.renderGrid();
    this.renderPanel(this.loadout[this.slot]);
  }

  bindTabs() {
    this.root.querySelectorAll('.a3-tab').forEach((b) => b.addEventListener('click', () => this.selectSlot(b.dataset.slot)));
  }

  selectSlot(s) {
    if (s === this.slot) return;
    this.slot = s;
    this.root.querySelectorAll('.a3-tab').forEach((x) => x.classList.toggle('active', x.dataset.slot === s));
    this.renderGrid();
    this.renderPanel(this.loadout[this.slot]);
  }

  // Al equipar: solo cambia la pestaña de ese hueco (miniatura y nombre nuevos, con un saltito)
  refreshTab(s) {
    const old = this.root.querySelector(`.a3-tab[data-slot="${s}"]`);
    if (!old) return;
    const i = SLOT_ORDER.indexOf(s);
    old.insertAdjacentHTML('afterend', this.tabHtml(s, i));
    old.remove();
    const nb = this.root.querySelector(`.a3-tab[data-slot="${s}"]`);
    nb.addEventListener('click', () => this.selectSlot(s));
    nb.classList.add('pop');
    this.thumbs(nb);
  }

  thumbs(el) {
    el.querySelectorAll('img[data-wt]').forEach((img) => {
      if (img.getAttribute('src')) return; // ya está puesta (de la caché)
      weaponThumb(img.dataset.wt).then((u) => { if (u) img.src = u; });
    });
  }

  // Cartas del hueco elegido
  renderGrid() {
    const equipped = this.loadout[this.slot];
    const list = WEAPONS_BY_SLOT[this.slot].map((x) => WEAPONS[x]).filter((w) => this.lab || !w.labOnly);
    const grid = this.root.querySelector('.a3-grid');
    grid.innerHTML = list.map((w) => {
      const lock = this.locked(w.id), r = this.rarity(w.id);
      return `
      <button class="a3-card r${r}${w.id === equipped ? ' on' : ''}${lock ? ' locked' : ''}" data-id="${w.id}">
        <span class="a3-rar">${t('rar.' + r)}</span>
        ${lock && this.lab ? `<span class="a3-lock">${t('eco.freeLab')}</span>` : ''}
        ${lock ? `<span class="a3-buy" data-buy>${t('eco.buy')} · ${this.price(w.id)} <i class="coin"></i></span>` : ''}
        ${lock && !this.lab && this.canTry?.() ? `<span class="a3-try" data-try>${TRY_ICON}${t('ad.try')}</span>` : ''}
        ${this.trial.has(w.id) ? `<span class="a3-trial">${t('ad.trial')}</span>` : ''}
        <span class="a3-art"><img data-wt="${w.id}" ${weaponThumbNow(w.id) ? `src="${weaponThumbNow(w.id)}"` : ''} alt="" draggable="false">${lock && !this.lab ? `<span class="a3-padlock">${LOCK}</span>` : ''}</span>
        <b>${weaponName(w.id)}</b>
        <span class="a3-mini"><i class="k-dmg" style="--v:${Math.max(0.05, w.stats.damage)}"></i><i class="k-rate" style="--v:${w.stats.rate}"></i><i class="k-range" style="--v:${w.stats.range}"></i></span>
        ${w.id === equipped ? `<span class="a3-eq">✓ ${t('arsenal.equipped')}</span>` : ''}
      </button>`;
    }).join('');
    grid.classList.remove('swap'); void grid.offsetWidth; grid.classList.add('swap');
    this.thumbs(grid);
    grid.querySelectorAll('.a3-card').forEach((b) => {
      // Pasar el ratón por encima enseña el arma; pulsar la equipa (o la compra)
      b.addEventListener('mouseenter', () => this.renderPanel(b.dataset.id));
      b.addEventListener('mouseleave', () => this.renderPanel(this.loadout[this.slot]));
      b.addEventListener('click', async (e) => {
        const id = b.dataset.id;
        // COMPRAR (también en el Lab): con monedas; si faltan, dice cuántas
        if (e.target.closest('[data-buy]')) {
          const chip = e.target.closest('[data-buy]');
          if (!this.eco.buy(id)) {
            chip.textContent = t('eco.need', { n: this.price(id) - this.eco.coins });
            b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
            return;
          }
          this.loadout[this.slot] = id;
          this.onChange?.({ ...this.loadout });
          this.renderGrid();
          this.refreshTab(this.slot);
          this.renderPanel(id, true);
          return;
        }
        if (id === this.loadout[this.slot]) return;
        // ▶ Probar: anuncio recompensado → el arma es tuya SOLO esta partida (si el anuncio falla, nada)
        if (e.target.closest('[data-try]')) {
          if (this.busy) return;
          this.busy = true;
          const ok = await this.onTry?.(id);
          this.busy = false;
          if (!ok) return;
          this.trial.add(id);
          this.loadout[this.slot] = id;
          this.onChange?.({ ...this.loadout });
          this.renderGrid();
          this.refreshTab(this.slot);
          this.renderPanel(id, true);
          return;
        }
        if (!this.lab && this.locked(id)) {
          if (!this.eco.buy(id)) {
            const lock = b.querySelector('.a3-lock');
            if (lock) lock.textContent = t('eco.need', { n: this.price(id) - this.eco.coins });
            b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
            return;
          }
          b.classList.remove('locked');
          b.querySelector('.a3-lock')?.remove();
          b.querySelector('.a3-padlock')?.remove();
          b.classList.add('bought');
        }
        this.loadout[this.slot] = id;
        this.onChange?.({ ...this.loadout });
        this.markEquipped();
        this.refreshTab(this.slot);
        this.renderPanel(id, true);
      });
    });
  }

  // Marca la carta equipada sin rehacer la cuadrícula (nada parpadea)
  markEquipped() {
    const eq = this.loadout[this.slot];
    this.root.querySelectorAll('.a3-card').forEach((c) => {
      const on = c.dataset.id === eq;
      c.classList.toggle('on', on);
      c.querySelector('.a3-eq')?.remove();
      if (on) c.insertAdjacentHTML('beforeend', `<span class="a3-eq">✓ ${t('arsenal.equipped')}</span>`);
    });
  }

  // Panel de la izquierda: rareza, nombre, arma en 3D sobre su pedestal y estadísticas
  renderPanel(id, bump = false) {
    if (this.shownId === id && !bump) return;
    this.shownId = id;
    const def = WEAPONS[id];
    const equipped = this.loadout[this.slot] === id;
    const r = this.rarity(id);
    const panel = this.root.querySelector('.a3-panel');
    panel.className = `a3-panel r${r}`;
    this.root.querySelector('.a3-name').innerHTML = `
      <span class="a3-tag">${ICON[this.slot]}${slotTitle(this.slot)}<em class="a3-rtag">${t('rar.' + r)}</em>${equipped ? `<em class="a3-etag">✓ ${t('arsenal.equipped')}</em>` : ''}</span>
      <h3>${weaponName(id)}</h3>`;
    const stats = this.root.querySelector('.a3-stats');
    const rows = statRows(def);
    if (!stats.querySelector('.a3-stat')) {
      stats.innerHTML = `
        ${rows.map(([k]) => `
          <div class="a3-stat k-${k === 'damage' ? 'dmg' : k}">
            <span>${t('stat.' + k)}</span>
            <div class="a3-bar"><i></i></div>
            <b></b>
          </div>`).join('')}
        <div class="a3-facts"></div>`;
    } else stats.classList.add('live'); // ya no es la primera vez: las barras se deslizan
    stats.querySelectorAll('.a3-stat').forEach((el, i) => {
      const [, v, txt] = rows[i];
      el.querySelector('i').style.setProperty('--v', Math.max(0.03, v));
      el.querySelector('b').textContent = txt;
    });
    stats.querySelector('.a3-facts').innerHTML = facts(def).map(([k, v]) => `<span><em>${k}</em><b>${v}</b></span>`).join('');
    if (bump) {
      panel.classList.remove('bump'); void panel.offsetWidth; panel.classList.add('bump');
      // Sello de "¡EQUIPADA!" que cae sobre el arma
      const st = this.root.querySelector('.a3-stamp');
      st.textContent = t('ars.equipNow');
      st.classList.remove('on'); void st.offsetWidth; st.classList.add('on');
    }

    // Arma en 3D girando
    this.pv ??= new WeaponPreview();
    const view = this.root.querySelector('.a3-view');
    if (this.pv.canvas.parentNode !== view) view.appendChild(this.pv.canvas);
    const w = Math.max(200, view.clientWidth || 420), h = Math.max(120, view.clientHeight || 300);
    this.pv.setSize(w, h);
    this.pv.showWeapon(id);
    this.pv.start();
    templatesReady.then(() => { if (this.isOpen && this.pv.shown === id && !this.pv.real) { this.pv.real = true; this.pv.showWeapon(id); } });
    this.ro?.disconnect();
    this.ro = new ResizeObserver(() => {
      const vw = view.clientWidth, vh = view.clientHeight;
      if (vw > 50 && vh > 50) this.pv.fit(vw, vh);
    });
    this.ro.observe(view);
  }
}
