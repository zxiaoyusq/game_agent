// Outer shell is the single owner of host capabilities. Nothing else in the package talks to the host.
// Four independent state machines are kept apart on purpose: a network blip must never read as
// "activity rejected", and a missing SDK must never read as "player offline".
import { STORAGE_KEY } from "./i18n.js";

export const HOST_FLAG = "TNT_AHA_REWARDED";
export const HOST_LANGUAGE = "TNT_AHA_LANGUAGE";

const LOAD_TIMEOUT_MS = 90000;   // wait for the break to be shown
const LOST_TIMEOUT_MS = 20000;   // shown, then silence: treat as unknown, never as completed
const HANDSHAKE_MS = 200;

function safeStorage(win) {
  try {
    const probe = "__tnt_probe__";
    win.localStorage.setItem(probe, "1");
    win.localStorage.removeItem(probe);
    return win.localStorage;
  } catch {
    return null;   // private mode / blocked cookies: the session still runs, it just cannot persist
  }
}

export function createHost(win, {now = () => Date.now()} = {}) {
  const storage = safeStorage(win);
  const listeners = new Set();

  const snapshot = {
    mode: "standalone",          // standalone | host
    online: "unknown",           // online | offline | unknown  (network)
    activity: "unavailable",     // checking | verified | rejected | timeout | stale | unavailable
    ads: "initializing",         // initializing | ready | unavailable | showing | recovering
    free: true,                  // explicit entitlement, latched for the session
    freeReason: "no-host",
    language: null,
    languageSource: "default",
    sdk: null
  };

  function publish(patch) {
    Object.assign(snapshot, patch);
    const view = Object.freeze({...snapshot});
    for (const fn of listeners) {
      try { fn(view) } catch { /* a broken subscriber must not stop the others */ }
    }
    broadcast();
    return view;
  }

  // The shell is the only one that touches the host; the game only ever sees these three messages.
  function gameFrame() {
    try { return win.frames[0] || null } catch { return null }
  }

  function postToGame(message) {
    const frame = gameFrame();
    if (!frame) return false;
    try { frame.postMessage(message, "*"); return true } catch { return false }
  }

  function broadcast() {
    postToGame({
      type: "tnt:state", version: 1,
      mode: snapshot.mode, online: snapshot.online, activity: snapshot.activity,
      ads: snapshot.ads, free: snapshot.free, freeReason: snapshot.freeReason,
      language: snapshot.language
    });
  }

  function readHostObject() {
    try {
      const parent = win.parent;
      if (!parent || parent === win) return null;
      return parent;
    } catch {
      return null;   // cross-origin frame: stay standalone, do not throw
    }
  }

  function scanHost() {
    const host = readHostObject();
    const declared = !!(host && host[HOST_FLAG] === true);
    const sdk = host && host.h5sdk && typeof host.h5sdk.adBreak === "function" ? host.h5sdk : null;
    if (sdk) {
      return publish({mode: "host", sdk, ads: "ready", free: false, freeReason: null});
    }
    if (declared) {
      // Declared but not ready yet: the player still gets the free route, and it stays free.
      return publish({mode: "standalone", sdk: null, ads: "unavailable", free: true, freeReason: "sdk-not-ready"});
    }
    return publish({mode: "standalone", sdk: null, ads: "unavailable", free: true, freeReason: "no-host"});
  }

  function readLanguage() {
    const host = readHostObject();
    let value = null;
    try {
      value = host ? host[HOST_LANGUAGE] : null;
    } catch { value = null }
    if (typeof value === "string" && value) {
      return publish({language: value, languageSource: "host"});
    }
    const stored = storage ? storage.getItem(STORAGE_KEY) : null;
    if (typeof stored === "string" && stored) return publish({language: stored, languageSource: "saved"});
    return publish({language: null, languageSource: "default"});
  }

  function setLanguage(code) {
    if (storage) {
      try { storage.setItem(STORAGE_KEY, code) } catch { /* keep the in-memory choice */ }
    }
    return publish({language: code, languageSource: "player"});
  }

  function askHost() {
    // Optional hello/answer handshake. Without a host nothing happens and nothing waits.
    const host = readHostObject();
    if (!host || host === win) return;
    try { win.parent.postMessage({type: "tnt:hello", version: 1}, "*") } catch { /* ignore */ }
  }

  function onMessage(event) {
    const data = event && event.data;
    if (!data || typeof data !== "object") return;
    const frame = gameFrame();
    const fromGame = frame && event.source === frame;
    if (data.type === "tnt:hello" && fromGame) {
      broadcast();
      return;
    }
    if (data.type === "tnt:reward-request" && fromGame) {
      const id = data.id;
      requestReward().then(result => postToGame({type: "tnt:reward-result", id, ok: result.ok === true, reason: result.reason}));
      return;
    }
    if (data.type !== "tnt:host") return;
    if (typeof data.language === "string" && data.language) {
      publish({language: data.language, languageSource: "host"});
    }
    if (data.rewarded === true) scanHost();
  }

  function readOnline() {
    const value = win.navigator && typeof win.navigator.onLine === "boolean"
      ? (win.navigator.onLine ? "online" : "offline")
      : "unknown";
    return publish({online: value});
  }

  function verifyActivity() {
    // Activity eligibility is a host answer. Standalone has none, and must not pretend to check.
    if (snapshot.mode !== "host") {
      return Promise.resolve(publish({activity: "unavailable"}));
    }
    if (snapshot.online === "offline") {
      return Promise.resolve(publish({activity: "rejected"}));
    }
    publish({activity: "checking"});
    const host = readHostObject();
    const verify = host && host.h5sdk && (host.h5sdk.verifyActivity || host.h5sdk.activity);
    if (typeof verify !== "function") {
      return Promise.resolve(publish({activity: "unavailable"}));
    }
    return new Promise(resolve => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(publish({activity: "timeout"}));
      }, 4000);
      const finish = (state) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(publish({activity: state}));
      };
      try {
        const answer = verify.call(host.h5sdk, {campaign: "tnt-sandbox"});
        if (answer && typeof answer.then === "function") {
          answer.then(ok => finish(ok === true ? "verified" : ok === false ? "rejected" : "stale"), () => finish("timeout"));
        } else {
          finish(answer === true ? "verified" : "rejected");
        }
      } catch {
        finish("timeout");
      }
    });
  }

  // A rewarded break is only complete when the host says "viewed". Timers, page closes,
  // returning to the foreground and ordinary postMessages are all non-proofs.
  function requestReward(sdk = snapshot.sdk, {load = LOAD_TIMEOUT_MS, lost = LOST_TIMEOUT_MS} = {}) {
    if (!sdk) return Promise.resolve({ok: false, reason: "no-host"});
    publish({ads: "showing"});
    return new Promise(resolve => {
      let shown = false, closed = false;
      let loadTimer = null, lostTimer = null;
      const finish = (ok, reason) => {
        if (closed) return;
        closed = true;
        clearTimeout(loadTimer);
        clearTimeout(lostTimer);
        publish({ads: ok ? "ready" : snapshot.sdk ? "recovering" : "unavailable"});
        if (!ok && snapshot.sdk) setTimeout(() => { if (snapshot.ads === "recovering") publish({ads: "ready"}) }, 1500);
        resolve({ok, reason});
      };
      loadTimer = setTimeout(() => finish(false, "load-timeout"), load);
      try {
        const pending = sdk.adBreak({
          type: "reward",
          beforeReward(show) {
            if (shown || closed) return;   // exactly one show, ever
            shown = true;
            clearTimeout(loadTimer);
            lostTimer = setTimeout(() => finish(false, "lost-after-show"), lost);
            try { show() } catch { finish(false, "show-failed") }
          },
          adBreakDone(info) {
            if (!shown) return finish(false, "not-shown");
            const status = info && info.breakStatus;
            finish(status === "viewed", status === "viewed" ? "viewed" : `status:${status}`);
          }
        });
        if (pending && typeof pending.catch === "function") pending.catch(() => finish(false, "rejected"));
      } catch {
        finish(false, "threw");
      }
    });
  }

  const onOnline = () => readOnline();
  const onOffline = () => readOnline();
  win.addEventListener("online", onOnline);
  win.addEventListener("offline", onOffline);
  win.addEventListener("message", onMessage);

  readOnline();
  scanHost();
  readLanguage();
  askHost();

  return {
    get snapshot() { return Object.freeze({...snapshot}) },
    get storage() { return storage },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    refreshHost() { return scanHost() },
    setLanguage,
    verifyActivity,
    requestReward,
    dispose() {
      win.removeEventListener("online", onOnline);
      win.removeEventListener("offline", onOffline);
      win.removeEventListener("message", onMessage);
      listeners.clear();
    }
  };
}

/* ------------------------------------------------------------------ ledger (C04) */

const DB_NAME = "tnt-player-ledger";
const DB_VERSION = 1;
const STORE = "claims";

export function openLedger(win) {
  const idb = win.indexedDB;
  if (!idb) return Promise.resolve(null);
  return new Promise(resolve => {
    let request;
    try { request = idb.open(DB_NAME, DB_VERSION) } catch { return resolve(null) }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, {keyPath: "claimId"});
      }
    };
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      const write = record => new Promise((ok, fail) => {
        let tx;
        try { tx = db.transaction(STORE, "readwrite") } catch (error) { return fail(error) }
        tx.oncomplete = () => ok(record);           // notify only after the transaction commits
        tx.onerror = () => fail(tx.error || Error("ledger-write-failed"));
        tx.onabort = () => fail(tx.error || Error("ledger-write-aborted"));
        try { tx.objectStore(STORE).put(record) } catch (error) { fail(error) }
      });
      const read = () => new Promise(ok => {
        let tx, out = [];
        try { tx = db.transaction(STORE, "readonly") } catch { return ok(out) }
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => ok(req.result || []);
        req.onerror = () => ok([]);
      });
      const claim = async record => {
        try { await write(record); return {ok: true, id: record.claimId} }
        catch (error) { return {ok: false, id: record.claimId, error: String((error && error.message) || error)} }
      };
      resolve({write, read, db, claim});
    };
  });
}
