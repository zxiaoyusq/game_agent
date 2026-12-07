(() => {
    "use strict";

    const root = document.documentElement;
    const pointers = new Set();
    let pending = false;
    let scheduled = false;

    // Carrom's AHA bridge reads synchronously. Wait until the game is playable
    // and then recheck only on lifecycle events, never during a render loop.
    function requestSync() {
        pending = true;
        schedule();
    }

    function schedule() {
        if (!pending || scheduled || document.hidden || root.dataset.harvestStartup === "loading" ||
            pointers.size || window.HarvestG4?.isAdActive() || window.AdsManager?.instance?.adActive) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            if (document.hidden || pointers.size || window.HarvestG4?.isAdActive() ||
                window.AdsManager?.instance?.adActive) return;
            pending = false;
            sync();
        });
    }

    function sync() {
        try {
            const bridge = window.top.bridgeCore;
            if (typeof bridge?.callBridgeSync !== "function") return;
            const response = bridge.callBridgeSync("/api/headers", {});
            const headers = typeof response === "string" ? JSON.parse(response) : response;
            if (!headers || typeof headers !== "object" || Array.isArray(headers)) return;
            const name = Object.keys(headers).find(key => key.toLowerCase() === "x-language");
            window.HarvestG4?.setHostLocale(name === undefined ? null : headers[name]);
        } catch (_) {
            // A late, inaccessible or temporarily failing bridge leaves the live locale in place.
        }
    }

    const startup = new MutationObserver(() => {
        if (root.dataset.harvestStartup === "loading") return;
        startup.disconnect();
        requestSync();
    });
    if (root.dataset.harvestStartup === "loading") {
        startup.observe(root, { attributes: true, attributeFilter: ["data-harvest-startup"] });
    } else {
        requestSync();
    }

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) requestSync();
    });
    window.addEventListener("pageshow", requestSync);
    window.addEventListener("focus", requestSync);
    window.addEventListener("harvest-ad-settled", schedule);
    window.addEventListener("pointerdown", event => pointers.add(event.pointerId), true);
    for (const name of ["pointerup", "pointercancel"]) {
        window.addEventListener(name, event => {
            pointers.delete(event.pointerId);
            schedule();
        }, true);
    }
    window.addEventListener("blur", () => pointers.clear());
    try {
        if (window.top !== window) window.top.addEventListener("focus", requestSync);
    } catch (_) {
        // Cross-origin shells need an officially documented transport.
    }
})();
