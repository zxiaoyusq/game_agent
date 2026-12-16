import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Cargador de modelos .glb compartido. Los modelos van comprimidos con Draco;
// el descompresor (WebAssembly) está en vendor/.
let draco = makeDraco();
function makeDraco() {
  const d = new DRACOLoader();
  d.setDecoderPath('vendor/three/addons/libs/draco/gltf/');
  d.setDecoderConfig({ type: 'wasm' });
  return d;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DELAYS = [400, 1200, 2500, 5000, 8000];

// Si una descarga falla (red lenta, corte, CDN), se reintenta varias veces antes de rendirse.
// Si el fallo viene del descompresor Draco, se crea uno nuevo (el viejo guarda el error para siempre).
export function makeGLTFLoader() {
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  const once = loader.loadAsync.bind(loader);
  loader.loadAsync = async (url, onProgress) => {
    let last;
    for (let i = 0; i <= DELAYS.length; i++) {
      try {
        const u = i === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}retry=${i}`;
        return await once(u, onProgress);
      } catch (e) {
        last = e;
        console.warn('[GLB] reintento', url, i + 1, e?.message ?? e);
        if (/draco|decoder|wasm|worker/i.test(String(e?.message ?? e))) {
          try { draco.dispose(); } catch { /* nada */ }
          draco = makeDraco();
          loader.setDRACOLoader(draco);
        }
        if (i < DELAYS.length) await wait(DELAYS[i]);
      }
    }
    throw last;
  };
  return loader;
}
