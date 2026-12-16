// Detalles vivos del menú: los ojos de la mascota siguen al ratón y las columnas hacen paralaje
export function initMenuFx() {
  const menu = document.getElementById('click-play');
  const pupils = [...document.querySelectorAll('.lb-mascot .pupil')];
  if (!menu) return;
  let raf = 0, mx = 0, my = 0;
  window.addEventListener('pointermove', (e) => {
    if (menu.classList.contains('hidden')) return;
    mx = e.clientX; my = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const w = window.innerWidth, h = window.innerHeight;
      menu.style.setProperty('--mx', ((mx / w) * 2 - 1).toFixed(3));
      menu.style.setProperty('--my', ((my / h) * 2 - 1).toFixed(3));
      for (const p of pupils) {
        const r = p.parentElement.getBoundingClientRect();
        const dx = mx - (r.left + r.width / 2), dy = my - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160) * 7;
        p.style.setProperty('--px', `${(dx / d) * k}px`);
        p.style.setProperty('--py', `${(dy / d) * k}px`);
      }
    });
  }, { passive: true });
}
