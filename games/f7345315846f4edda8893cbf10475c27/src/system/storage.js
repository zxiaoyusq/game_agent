// Guardado clave/valor. En CrazyGames va por el módulo de datos del SDK (SDK.data: misma interfaz que
// localStorage, separa bien invitado / cuenta y sincroniza entre dispositivos). Fuera de CrazyGames, o si el
// SDK no carga, localStorage. Nunca lanza errores: si no se puede guardar, el juego sigue con valores por defecto.
let backend = null; // SDK.data cuando está listo; si no, localStorage

const store = () => backend ?? window.localStorage;

export const Storage = {
  // Lo llama boot.js tras iniciar el SDK y ANTES de cargar el juego (todo lo guardado se lee ya de ahí)
  useBackend(b) { backend = b; },
  get backendName() { return backend ? 'crazygames' : 'local'; },

  get(key) {
    try { return store().getItem(key); } catch { return null; }
  },

  set(key, value) {
    try { store().setItem(key, value); } catch { /* sin almacenamiento disponible */ }
  },

  remove(key) {
    try { store().removeItem(key); } catch { /* nada */ }
  },

  clear() {
    try { store().clear(); } catch { /* nada */ }
  },

  getJSON(key, fallback = null) {
    try {
      const raw = this.get(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },

  setJSON(key, value) {
    this.set(key, JSON.stringify(value));
  },
};
