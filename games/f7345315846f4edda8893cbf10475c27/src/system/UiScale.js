// Escalado único de toda la interfaz:
//  · Pantallas grandes / pantalla completa: todo crece con la resolución (referencia 1280×720).
//  · Pantallas pequeñas: cada panel se encoge lo justo para caber entero, sin scroll ni recortes.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HUD = ['#health', '#weapon-panel', '#killfeed', '#score', '#combo', '#round-timer', '#menu-key', '#coins', '#tutorial', '#aim-hint'];
const PANELS = ['#settings .set-card', '.pm-card', '.re-card', '.ctl-card']; // centrados: caben enteros
const MARGIN = 12;

function fitPanel(el, s, w, h) {
  el.style.zoom = s;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const k = Math.min(1, (w - MARGIN * 2) / r.width, (h - MARGIN * 2) / r.height);
  if (k < 1) el.style.zoom = s * k;
}

function fitLobby(s, h) {
  const grid = document.querySelector('.lb-grid'), root = document.getElementById('click-play');
  if (!grid || root.classList.contains('hidden')) return;
  let z = s;
  for (let i = 0; i < 3; i++) {
    grid.style.zoom = z;
    let top = Infinity, bottom = 0;
    for (const n of grid.querySelectorAll('.lb-side > *, .lb-hub > *')) {
      const r = n.getBoundingClientRect();
      if (!r.height) continue;
      top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom);
    }
    const need = bottom - top + MARGIN * 2;
    if (need <= h) break;
    z *= h / need;
  }
  root.scrollTop = 0;
}

export function fitUi() {
  const w = innerWidth, h = innerHeight;
  const s = clamp(Math.min(w / 1280, h / 720), 1, 3);
  const touch = document.body.classList.contains('touch');
  for (const q of HUD) { const el = document.querySelector(q); if (el) el.style.zoom = touch ? 1 : s; }
  for (const q of ['.a3', '.rm']) { const el = document.querySelector(q); if (el) el.style.zoom = s; }
  for (const q of PANELS) { const el = document.querySelector(q); if (el && el.getBoundingClientRect().width) fitPanel(el, s, w, h); }
  fitLobby(s, h);
}

// Se recalcula al cambiar el tamaño y cuando se abre o cambia cualquier pantalla
export function initUiScale() {
  let sig = '';
  const check = () => {
    const vis = ['click-play', 'settings', 'arsenal', 'rooms', 'pause-menu', 'round-end', 'controls-panel']
      .map((id) => { const e = document.getElementById(id); return e && getComputedStyle(e).display !== 'none' ? e.childElementCount + ':' + e.textContent.length : 0; }).join();
    const next = `${innerWidth}x${innerHeight}|${vis}`;
    if (next !== sig) { sig = next; fitUi(); }
  };
  addEventListener('resize', fitUi);
  addEventListener('orientationchange', () => setTimeout(fitUi, 250));
  document.addEventListener('fullscreenchange', () => setTimeout(fitUi, 100));
  setInterval(check, 200);
  check();
}
