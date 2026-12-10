(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.MergeTownOnlineService = api;
    root.MergeTownOnline = api.create({
      isOnline: () => root.navigator?.onLine !== false,
      probe: url => root.fetch(url, {method: "GET", cache: "no-store", credentials: "same-origin"}),
      url: "live-ops/online-service.js",
    });
    for (const event of ["online", "offline"]) root.addEventListener?.(event, () => root.MergeTownOnline.invalidate());
  }
})(globalThis, () => {
  "use strict";

  // One availability rule for rank, gift, album and ad:
  // no connection -> "offline"; connected and the same-origin probe answers -> "ready";
  // connected but the probe fails -> "preparing".
  const kinds = Object.freeze(["rank", "gift", "album", "ad"]);
  const defaultTtl = 60000;

  function create({isOnline = () => true, probe, url = "", now = () => Date.now(), ttl = defaultTtl} = {}) {
    let cached = null;
    let cachedAt = 0;
    let inflight = null;
    let probes = 0;
    let generation = 0;

    function invalidate() {
      generation += 1;
      cached = null;
      cachedAt = 0;
      inflight = null;
    }

    async function runProbe() {
      probes += 1;
      try {
        const response = await probe(url);
        return response && response.ok ? "ready" : "preparing";
      } catch {
        return "preparing";
      }
    }

    // Resolves to "offline", "preparing" or "ready". A fresh result is reused for `ttl` ms,
    // and callers arriving during a probe share that probe.
    function check() {
      if (!isOnline()) return Promise.resolve("offline");
      if (cached && now() - cachedAt < ttl) return Promise.resolve(cached);
      if (inflight) return inflight;
      const mine = generation;
      const request = runProbe().then(result => {
        if (mine === generation) {
          cached = result;
          cachedAt = now();
          inflight = null;
        }
        return result;
      });
      inflight = request;
      return request;
    }

    // Synchronous view for rendering: the last known result without starting a probe.
    function peek() {
      if (!isOnline()) return "offline";
      return cached && now() - cachedAt < ttl ? cached : null;
    }

    function status(kind) {
      if (!kinds.includes(kind)) throw new RangeError("Unknown online feature: " + kind);
      return check();
    }

    return Object.freeze({check, peek, status, invalidate, kinds, get probes() { return probes; }});
  }

  return Object.freeze({create, kinds, ttl: defaultTtl});
});
