import { t } from './i18n/index.js';

// Navegador de lobbys (al pulsar JUGAR): lista de partidas con filtro por mapa y búsqueda.
// Cada lobby tiene un mapa y jugadores x/capacidad (los huecos ocupados los llenan bots). onJoin(lobby) entra en él.

// Capacidad de jugadores de un mapa: sus bots + tú
const capacityOf = (m) => (m.lab ? 1 : m.bots + 1);

// Lobbys de esta sesión: Lobby 1, Lobby 2... (el Laboratorio aparte, siempre el primero)
function makeRooms(maps) {
  const rooms = [];
  let n = 1;
  for (const m of maps) {
    const count = m.lab ? 1 : m.big ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const cap = capacityOf(m);
      // Ocupación al azar, siempre con hueco para ti
      const players = m.lab ? 0 : Math.max(1, Math.min(cap - 1, Math.round((cap - 1) * (0.35 + Math.random() * 0.6))));
      rooms.push({ id: `${m.id}-${i}`, name: m.lab ? t('rooms.labRoom') : `Lobby ${n++}`, map: m, players, cap,
        mode: m.lab ? t('rooms.modeLab') : t('rooms.modeFfa') });
    }
  }
  return rooms.sort((a, b) => (a.map.lab ? -1 : 0) - (b.map.lab ? -1 : 0));
}

export class Rooms {
  constructor(root, maps, { currentMap, onJoin, onBack } = {}) {
    Object.assign(this, { root, maps, currentMap, onJoin, onBack });
    this.rooms = makeRooms(maps);
    this.filters = { map: 'all', text: '' };
    this.selected = this.rooms.find((r) => r.map.id === currentMap)?.id ?? this.rooms[0]?.id;
    this.render();
  }

  get isOpen() { return !this.root.classList.contains('hidden'); }
  open() { this.root.classList.remove('hidden'); this.render(); }
  close() { this.root.classList.add('hidden'); }

  visible() {
    const f = this.filters, q = f.text.trim().toLowerCase();
    return this.rooms.filter((r) => (f.map === 'all' || r.map.id === f.map)
      && (!q || r.name.toLowerCase().includes(q) || r.map.title.toLowerCase().includes(q)));
  }

  render() {
    const list = this.visible();
    const chip = (val, label, on) => `<button class="rm-chip${on ? ' on' : ''}" data-v="${val}">${label}</button>`;
    this.root.innerHTML = `
      <div class="rm-shade"></div>
      <div class="rm">
        <header class="rm-head">
          <div>
            <span class="lb-kicker">${t('rooms.kicker')}</span>
            <h2>${t('rooms.title')}</h2>
          </div>
          <div class="rm-tools">
            <button class="rm-btn" data-act="refresh">🔄 ${t('rooms.refresh')}</button>
          </div>
        </header>

        <div class="rm-filters">
          <input class="rm-search" type="search" placeholder="🔍 ${t('rooms.search')}" value="${this.filters.text.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}">
          <div class="rm-chips"><span>${t('rooms.colMap')}</span>${chip('all', t('rooms.all'), this.filters.map === 'all')}
            ${this.maps.map((m) => chip(m.id, `${m.icon} ${m.title}`, this.filters.map === m.id)).join('')}</div>
        </div>

        <div class="rm-table">
          <div class="rm-row rm-th">
            <span></span><span>${t('rooms.colRoom')}</span><span>${t('rooms.colMap')}</span><span>${t('rooms.colMode')}</span>
            <span>${t('rooms.colPlayers')}</span>
          </div>
          <div class="rm-body">
            ${list.length ? list.map((r) => `
              <button class="rm-row${r.id === this.selected ? ' sel' : ''}" data-room="${r.id}" style="--a:${r.map.color}">
                <span class="rm-ico">${r.map.icon}</span>
                <span class="rm-name"><b>${r.name}</b><small>${r.map.title} · ${r.mode}</small></span>
                <span class="rm-map">${r.map.title}</span>
                <span class="rm-mode">${r.mode}</span>
                <span class="rm-bots">👤 ${r.players}/${r.cap}</span>
              </button>`).join('') : `<p class="rm-empty">${t('rooms.empty')}</p>`}
          </div>
        </div>

        <footer class="rm-foot">
          <span class="rm-count">${t('rooms.count', { n: list.length, total: this.rooms.length })}</span>
          <button class="rm-back" data-act="back">← ${t('rooms.back')}</button>
          <button class="rm-join" data-act="join" ${list.some((r) => r.id === this.selected) ? '' : 'disabled'}>▶ ${t('rooms.join')}</button>
        </footer>
      </div>`;

    const $ = (s) => this.root.querySelectorAll(s);
    $('[data-act="refresh"]').forEach((b) => b.onclick = () => { this.rooms = makeRooms(this.maps); this.render(); });
    $('[data-act="back"]').forEach((b) => b.onclick = () => this.onBack?.());
    $('[data-act="join"]').forEach((b) => b.onclick = () => this.join());
    $('.rm-chip').forEach((b) => b.onclick = () => { this.filters.map = b.dataset.v; this.render(); });
    const search = this.root.querySelector('.rm-search');
    search.oninput = () => {
      this.filters.text = search.value;
      const pos = search.selectionStart;
      this.render();
      const s2 = this.root.querySelector('.rm-search'); s2.focus(); s2.setSelectionRange(pos, pos);
    };
    $('.rm-row[data-room]').forEach((b) => {
      b.onclick = () => { this.selected = b.dataset.room; $('.rm-row.sel').forEach((x) => x.classList.remove('sel')); b.classList.add('sel');
        this.root.querySelector('.rm-join').disabled = false; };
      b.ondblclick = () => { this.selected = b.dataset.room; this.join(); };
    });
  }

  join() {
    const r = this.rooms.find((x) => x.id === this.selected);
    if (r) this.onJoin?.(r);
  }
}
