// Arranque: primero el SDK de CrazyGames (su módulo de datos trae el progreso guardado del jugador, invitado o
// con cuenta) y después el juego, que ya lee todo de ahí. Si el SDK no carga en unos segundos, se juega igual
// con el guardado local.
import { Crazy } from './system/CrazySDK.js';
import { Storage } from './system/storage.js';

await Crazy.init();
if (Crazy.ready && window.CrazyGames?.SDK?.data) Storage.useBackend(window.CrazyGames.SDK.data);
// ?reset=1: borra todo el progreso (también el del SDK) y vuelve a empezar como nuevo
if (/[?&]reset=1/.test(location.search)) { Storage.clear(); try { localStorage.clear(); } catch { /* nada */ } history.replaceState(null, '', location.pathname); }
await import('./main.js');
