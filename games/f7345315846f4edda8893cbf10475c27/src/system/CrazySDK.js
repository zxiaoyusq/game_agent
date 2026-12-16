// SDK de CrazyGames v3: avisos de carga, de cuándo se está jugando, momentos épicos (happytime) y anuncios
// (midgame, recompensados y banners). Si el script no carga (sin red, bloqueador, fuera de CrazyGames)
// todo sigue funcionando: cada llamada es opcional, nunca rompe el juego y un anuncio que falla se da por
// terminado al momento (el juego sigue, sin recompensa).
const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

let sdk = null;
let playing = false;
let lastHappy = 0;

function loadScript() {
  return new Promise((resolve) => {
    if (window.CrazyGames?.SDK) return resolve(true);
    const s = document.createElement('script');
    s.src = SDK_URL;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(!!window.CrazyGames?.SDK), 4000); // nunca bloquea la carga más de 4 s
  });
}

const safe = (fn) => { try { fn(); } catch (e) { console.warn('[CrazyGames]', e); } };

export const Crazy = {
  // Se llama nada más arrancar; no se espera (la carga del juego sigue en paralelo)
  // Una sola vez (boot.js lo espera; las llamadas siguientes devuelven la misma promesa)
  init() { return (this._init ??= this._doInit()); },
  async _doInit() {
    if (!(await loadScript())) return;
    try {
      // init precarga los datos guardados del jugador; si tarda demasiado, se juega sin SDK (nunca se queda cargando)
      await Promise.race([window.CrazyGames.SDK.init(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))]);
      sdk = window.CrazyGames.SDK;
      console.info('[CrazyGames] SDK listo, entorno:', sdk.environment);
      this.adblock(); // se pregunta ya: así los botones de anuncio salen o no desde el principio
      // Silenciar desde la web de CrazyGames ("Mute audio support"): se aplica al arrancar y cada vez que cambie
      safe(() => this.onMute?.(!!sdk.game.settings?.muteAudio));
      safe(() => sdk.game.addSettingsChangeListener((st) => this.onMute?.(!!st?.muteAudio)));
      // Al iniciar o cerrar sesión, el SDK cambia de datos (invitado ↔ cuenta): se recarga para leer los nuevos
      // y que nunca se mezcle el progreso de uno con el del otro
      safe(() => sdk.user?.addAuthListener?.(() => setTimeout(() => location.reload(), 300)));
      if (this._loading) safe(() => sdk.game.loadingStart());
      if (this._loaded) safe(() => sdk.game.loadingStop());
      this._flushPlaying();
    } catch (e) { console.warn('[CrazyGames] sin SDK', e); }
  },
  loadingStart() { this._loading = true; if (sdk) safe(() => sdk.game.loadingStart()); },
  loadingStop() { this._loaded = true; if (sdk) safe(() => sdk.game.loadingStop()); },
  // Jugando ↔ en pausa/menús: se avisa al SDK en el momento (gameplayStart / gameplayStop)
  setPlaying(on) {
    on = !!on;
    if (on === playing) return;
    playing = on;
    this._flushPlaying();
  },
  // El SDK rechaza dos llamadas en menos de 1 s: si llega pronto, se espera y se manda solo el estado final
  _flushPlaying() {
    if (!sdk || this._sent === playing) return;
    const wait = (this._sentAt ?? -1e9) + 1100 - performance.now();
    clearTimeout(this._pt);
    if (wait > 0) { this._pt = setTimeout(() => this._flushPlaying(), wait); return; }
    this._sent = playing; this._sentAt = performance.now();
    safe(() => (playing ? sdk.game.gameplayStart() : sdk.game.gameplayStop()));
  },
  get ready() { return !!sdk; },
  get environment() { return sdk?.environment ?? 'none'; },
  onMute: null,        // (true/false) lo pone main.js: silencio total pedido por CrazyGames
  get muted() { return !!sdk?.game?.settings?.muteAudio; },
  adBusy: false,       // hay un anuncio pedido o en marcha: el juego se pausa y la interfaz se bloquea
  onAdPause: null,     // (true/false) lo pone main.js: congelar el juego
  onAdSound: null,     // (true/false) lo pone main.js: silenciar (solo cuando el anuncio EMPIEZA)

  // Anuncio de vídeo: 'midgame' o 'rewarded'. Devuelve { ok, code }; ok = se vio entero (dar recompensa solo si ok).
  // Desde que se pide hasta que acaba: juego en pausa y una capa encima que bloquea todos los clics.
  ad(type) {
    if (!sdk) return Promise.resolve({ ok: false, code: 'noSdk' });
    if (this.adBusy) return Promise.resolve({ ok: false, code: 'busy' });
    this.adBusy = true;
    const block = document.getElementById('ad-block') ?? Object.assign(document.createElement('div'), { id: 'ad-block' });
    block.innerHTML = '<i></i>';
    document.body.appendChild(block);
    block.classList.add('on');
    this.onAdPause?.(true);
    return new Promise((resolve) => {
      let done = false, started = false, longDog = 0;
      const end = (ok, code) => {
        if (done) return;
        done = true;
        clearTimeout(watchdog); clearTimeout(longDog);
        this.adBusy = false;
        block.classList.remove('on');
        if (started) this.onAdSound?.(false);
        this.onAdPause?.(false);
        resolve({ ok, code });
      };
      // Si en 10 s no ha empezado (red lenta, bloqueador raro), se da por fallido: nunca se queda congelado
      const watchdog = setTimeout(() => end(false, 'timeout'), 10000);
      safe(() => sdk.ad.requestAd(type, {
        adStarted: () => { if (done) return; started = true; clearTimeout(watchdog); longDog = setTimeout(() => end(false, 'timeout'), 120000); this.onAdSound?.(true); },
        adFinished: () => end(true, 'finished'),
        adError: (e) => end(false, e?.code ?? 'other'),
      }));
    });
  },

  // ¿Bloqueador de anuncios? (se pregunta una vez; si no se sabe, false)
  async adblock() {
    if (this._adblock !== undefined) return this._adblock;
    try { this._adblock = sdk ? !!(await sdk.ad.hasAdblock()) : false; } catch { this._adblock = false; }
    return this._adblock;
  },

  // Banner fijo en un contenedor visible del tamaño exacto (728x90, 300x250, 320x50, 468x60, 320x100)
  async banner(id, width, height) {
    if (!sdk) return false;
    this._banners ??= new Set(); this._want ??= new Set();
    this._want.add(id);
    try {
      await sdk.banner.requestBanner({ id, width, height });
      this._banners.add(id);
      if (!this._want.has(id)) this.clearBanner(id); // se cerró la pantalla mientras cargaba: se quita ya
      return true;
    } catch (e) { console.info('[CrazyGames] banner', id, e?.code ?? e); return false; }
  },
  // Solo si ese banner se llegó a mostrar (CrazyGames pide no llamar a clearBanner sin banner)
  clearBanner(id) {
    this._want?.delete(id);
    if (!sdk || !this._banners?.has(id)) return;
    this._banners.delete(id);
    safe(() => sdk.banner.clearBanner(id));
  },

  // Momento épico (récord, combo gordo, fin del tutorial). Como mucho uno cada 20 s.
  happytime() {
    const now = performance.now();
    if (!sdk || now - lastHappy < 20000) return;
    lastHappy = now;
    safe(() => sdk.game.happytime());
  },
};
