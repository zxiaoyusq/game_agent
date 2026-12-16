import { Settings } from './Settings.js';
import { t, languages, currentLang, setLang } from './i18n/index.js';

const pct = (v) => `${Math.round(v * 100)}%`;
const mult = (v) => `${Number(v).toFixed(2)}×`;
const FORMAT = { mouseSens: mult, sfx: pct, music: pct };

// Pantalla de ajustes: sensibilidad, volumen de efectos y música, e idioma.
// Cada cambio se aplica al momento; se guarda al pulsar "Listo".
export class SettingsMenu {
  constructor(root, { onClose } = {}) {
    this.root = root;
    this.onClose = onClose;
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  open() {
    this.render();
    this.root.classList.remove('hidden');
  }

  close() {
    Settings.save();
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  slider(key, label, min, max, step) {
    const v = Settings.get(key);
    return `<label class="set-row"><span>${label}</span>
      <input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${v}">
      <output data-out="${key}">${FORMAT[key](v)}</output></label>`;
  }

  render() {
    const langs = languages.map(([id, name]) =>
      `<button data-lang="${id}" class="${currentLang() === id ? 'active' : ''}">${name}</button>`).join('');

    this.root.innerHTML = `
      <div class="menu-card set-card">
        <h2>${t('settings.title')}</h2>
        <div class="set-cols">
          <section>
            <h3>${t('set.controls')}</h3>
            ${this.slider('mouseSens', t('set.mouseSens'), 0.2, 3, 0.05)}
            <div class="set-row lang-row"><span>${t('settings.language')}</span><div class="seg">${langs}</div></div>
          </section>
          <section>
            <h3>${t('set.sound')}</h3>
            ${this.slider('sfx', t('set.sfx'), 0, 1, 0.05)}
            ${this.slider('music', t('set.music'), 0, 1, 0.05)}
          </section>
        </div>
        <div class="mode-row">
          <button class="big-btn secondary" data-reset>${t('settings.reset')}</button>
          <button class="big-btn" data-close>${t('settings.done')}</button>
        </div>
      </div>`;

    this.root.querySelectorAll('input[type=range]').forEach((input) => {
      const key = input.dataset.key;
      const out = this.root.querySelector(`[data-out="${key}"]`);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        Settings.set(key, v);
        out.textContent = FORMAT[key](v);
      });
    });
    // El idioma cambia al momento (sin recargar) y se vuelve a pintar el menú
    this.root.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
      setLang(b.dataset.lang);
      this.render();
    }));
    this.root.querySelector('[data-reset]').addEventListener('click', () => {
      Settings.reset();
      this.render();
    });
    this.root.querySelector('[data-close]').addEventListener('click', () => this.close());
  }
}
