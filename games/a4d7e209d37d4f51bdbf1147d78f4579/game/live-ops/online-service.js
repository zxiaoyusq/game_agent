(function (root) {
  "use strict";

  // One shared answer to "can the networked activity features be used right now?".
  // rank, gift, album and ad all read it through gate(kind), so they never disagree.
  //   offline          navigator.onLine is false
  //   service-missing  the browser is online but the same-origin probe failed
  //   online           the probe succeeded
  //   checking         no result yet (first probe in flight, or invalidated by a connectivity event)
  const ttl = 60000;
  const timeout = 4000;
  const kinds = Object.freeze(["rank", "gift", "album", "ad"]);
  const noticeKey = Object.freeze({offline: "offline", "service-missing": "featurePreparing", checking: "checking", online: null});
  const probeUrl = (root.MergeTownOnlineConfig && root.MergeTownOnlineConfig.probeUrl) || "live-ops/online-service.js";
  const listeners = new Set();
  let last = null;
  let inflight = null;
  let generation = 0;
  let emitted;
  let probes = 0;

  const clock = () => Date.now();
  const offlineNow = () => root.navigator && root.navigator.onLine === false;
  const fresh = () => Boolean(last) && clock() - last.at < ttl;

  function emit(state) {
    if (state === emitted) return;
    emitted = state;
    for (const listener of [...listeners]) {
      try { listener(state); } catch (error) { console.warn("MergeTownOnline listener failed", error); }
    }
  }

  async function probe() {
    probes += 1;
    const controller = typeof root.AbortController === "function" ? new root.AbortController() : null;
    const timer = controller ? root.setTimeout(() => controller.abort(), timeout) : 0;
    try {
      const url = probeUrl + (probeUrl.includes("?") ? "&" : "?") + "probe=" + clock();
      const response = await root.fetch(url, {cache: "no-store", credentials: "same-origin",
        signal: controller ? controller.signal : undefined});
      return response.ok ? "online" : "service-missing";
    } catch {
      return "service-missing";
    } finally {
      root.clearTimeout(timer);
    }
  }

  function status() {
    if (offlineNow()) return "offline";
    return last ? last.state : "checking";
  }

  function check({force = false} = {}) {
    if (offlineNow()) {
      emit("offline");
      return Promise.resolve("offline");
    }
    if (!force && fresh()) return Promise.resolve(last.state);
    if (inflight) return inflight;
    const mine = generation;
    const request = probe().then(state => {
      if (mine !== generation) return status();
      last = {state, at: clock()};
      inflight = null;
      const current = status();
      emit(current);
      return current;
    });
    inflight = request;
    return request;
  }

  function gate(kind) {
    const state = status();
    if (state !== "offline" && !fresh()) check();
    return Object.freeze({kind: kinds.includes(kind) ? kind : "rank", state, message: noticeKey[state]});
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function invalidate() {
    generation += 1;
    last = null;
    inflight = null;
  }

  root.addEventListener("offline", () => {
    invalidate();
    emit("offline");
  });
  root.addEventListener("online", () => {
    invalidate();
    emit("checking");
    check({force: true});
  });

  root.MergeTownOnline = Object.freeze({
    ttl, kinds, probeUrl, status, check, gate, subscribe, invalidate,
    isOnline: () => status() === "online",
    probeCount: () => probes,
  });
})(window);
