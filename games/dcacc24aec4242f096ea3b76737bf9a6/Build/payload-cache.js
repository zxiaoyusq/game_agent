/* Optional local cache. Storage failures never prevent standalone play. */
(function () {
  'use strict';
  const store = 'payloads';
  let opening, disabled=false;
  function open() {
    if (opening) return opening;
    opening = new Promise(resolve => {
      let request, settled = false;
      const finish = db => { if (settled) { if (db) db.close(); return; } settled = true; disabled=!db; clearTimeout(timer); resolve(db); };
      const timer = setTimeout(() => finish(null), 750);
      try {
        request = indexedDB.open('DyeHard.GamePayload.v1', 1);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); };
        request.onerror = () => finish(null);
        request.onblocked = () => finish(null);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); opening = null; disabled=false; };
          finish(db);
        };
      } catch (_) { finish(null); }
    });
    return opening;
  }
  function valid(job, bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== job.rawSize) return false;
    if (job.id === 'code') return bytes[0] === 0 && bytes[1] === 97 && bytes[2] === 115 && bytes[3] === 109;
    return bytes.length >= 20 && new TextDecoder().decode(bytes.subarray(0,16)) === 'UnityWebData1.0\0';
  }
  async function get(job) {
    const db = await open();
    if (!db) return null;
    return new Promise(resolve => {
      let settled = false;
      const finish = value => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } };
      const timer = setTimeout(() => finish(null), 1500);
      try {
        const request = db.transaction(store).objectStore(store).get(job.url);
        request.onerror = () => finish(null);
        request.onsuccess = async () => {
          const record = request.result;
          if (!record || record.version !== job.version || !(record.blob instanceof Blob) || record.blob.size !== job.rawSize) return finish(null);
          try { const bytes = new Uint8Array(await record.blob.arrayBuffer()); finish(valid(job,bytes) ? bytes : null); }
          catch (_) { finish(null); }
        };
      } catch (_) { finish(null); }
    });
  }
  function put(job, bytes) {
    if (disabled || !valid(job,bytes)) return Promise.resolve();
    let blob;
    try { blob = new Blob([bytes]); } catch (_) { return Promise.resolve(); }
    return open().then(db => {
      if (!db) return;
      return new Promise(resolve => {
      let finished = false;
      const done = () => { if (!finished) { finished = true; clearTimeout(timer); resolve(); } };
      const timer = setTimeout(done,1500);
      try {
        const transaction = db.transaction(store,'readwrite');
        transaction.oncomplete = done;
        transaction.onabort = done;
        transaction.onerror = done;
        transaction.objectStore(store).put({version:job.version,blob},job.url);
      } catch (_) { done(); }
      });
    });
  }
  globalThis.GamePayloadCache = Object.freeze({get,put,valid,prepare:open});
})();
