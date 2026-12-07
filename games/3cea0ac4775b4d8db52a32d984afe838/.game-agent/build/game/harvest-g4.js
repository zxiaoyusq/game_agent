(function () {
    "use strict";
    if (window.HarvestG4) return;

    const settings = document.currentScript.dataset;
    const reward = Number(settings.dailyReward || 1);
    const storageName = "harvest-93047-g4-v1";
    const languageKey = `${storageName}:language`;
    const storeName = "daily-gift";
    const translations = {
        en: {
            name: "English", direction: "ltr", title: "Daily gift", close: "Close", claim: "Claim gift",
            available: "Your daily gift is ready.", claimed: "You’ve claimed today’s gift.",
            received: "Daily gift collected.", loading: "Checking your gift…", unavailable: "Gift storage is unavailable.",
            clock: "Check your device’s date to claim the next gift.", language: "Language", total: "Gift stamps",
            amount: "Today’s gift", days: "Consecutive days"
        },
        fr: {
            name: "Français", direction: "ltr", title: "Cadeau du jour", close: "Fermer", claim: "Recevoir le cadeau",
            available: "Votre cadeau du jour est prêt.", claimed: "Vous avez reçu votre cadeau du jour.",
            received: "Cadeau du jour reçu.", loading: "Vérification du cadeau…", unavailable: "Le stockage des cadeaux est indisponible.",
            clock: "Vérifiez la date de votre appareil pour recevoir le prochain cadeau.", language: "Langue", total: "Tampons cadeaux",
            amount: "Cadeau du jour", days: "Jours consécutifs"
        },
        ur: {
            name: "اردو", direction: "rtl", title: "روزانہ کا تحفہ", close: "بند کریں", claim: "تحفہ حاصل کریں",
            available: "آپ کا روزانہ کا تحفہ تیار ہے۔", claimed: "آپ آج کا تحفہ وصول کر چکے ہیں۔",
            received: "روزانہ کا تحفہ وصول ہو گیا۔", loading: "تحفہ چیک ہو رہا ہے…", unavailable: "تحفے کا ریکارڈ دستیاب نہیں ہے۔",
            clock: "اگلا تحفہ وصول کرنے کے لیے اپنے آلے کی تاریخ چیک کریں۔", language: "زبان", total: "تحفے کی مہریں",
            amount: "آج کا تحفہ", days: "مسلسل دن"
        }
    };

    function normalizeLocale(value) {
        if (typeof value !== "string") return null;
        const base = value.trim().toLowerCase().split(/[-_]/)[0];
        return Object.prototype.hasOwnProperty.call(translations, base) ? base : null;
    }

    function savedLocale() {
        try { return normalizeLocale(localStorage.getItem(languageKey)); }
        catch (error) { return null; }
    }

    let manualLocale = savedLocale();
    let hostManaged = false;
    let hostLocale = "en";
    let refreshLanguage = () => {};

    function activeLocale() {
        return hostManaged ? hostLocale : manualLocale || "en";
    }

    function setHostLocale(value) {
        hostManaged = true;
        hostLocale = normalizeLocale(value) || "en";
        refreshLanguage();
        return hostLocale;
    }

    function useStandaloneLocale() {
        hostManaged = false;
        refreshLanguage();
    }

    function dayNumber() {
        const now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
    }

    let database;
    function openLedger() {
        if (!database) {
            database = new Promise((resolve, reject) => {
                const request = indexedDB.open(storageName, 1);
                request.onupgradeneeded = () => request.result.createObjectStore(storeName);
                request.onerror = () => reject(request.error);
                request.onblocked = () => reject(new Error("Gift ledger is blocked"));
                request.onsuccess = () => {
                    request.result.onversionchange = () => {
                        request.result.close();
                        database = null;
                    };
                    resolve(request.result);
                };
            }).catch((error) => {
                database = null;
                throw error;
            });
        }
        return database;
    }

    async function dailyGift(claim) {
        if (!Number.isSafeInteger(reward) || reward < 1) throw new Error("Invalid daily gift amount");
        const ledger = await openLedger();
        return new Promise((resolve, reject) => {
            const transaction = ledger.transaction(storeName, claim ? "readwrite" : "readonly");
            const store = transaction.objectStore(storeName);
            const request = store.get("progress");
            let state;
            let failure;
            transaction.oncomplete = () => resolve(state);
            transaction.onabort = () => reject(failure || transaction.error || new Error("Gift transaction aborted"));
            request.onsuccess = () => {
                const today = dayNumber();
                const progress = request.result === undefined
                    ? { total: 0, days: 0, lastDay: null }
                    : request.result;
                const valid = progress && Number.isSafeInteger(progress.total) && progress.total >= 0 &&
                    Number.isSafeInteger(progress.days) && progress.days >= 0 &&
                    (progress.lastDay === null || Number.isSafeInteger(progress.lastDay));
                if (!valid) {
                    failure = new Error("Invalid daily gift ledger");
                    transaction.abort();
                    return;
                }
                const lastDay = progress.lastDay;
                const available = lastDay === null || today > lastDay;
                if (claim && available) {
                    const total = progress.total + reward;
                    const days = lastDay === today - 1 ? progress.days + 1 : 1;
                    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(days)) {
                        failure = new Error("Daily gift ledger reached capacity");
                        transaction.abort();
                        return;
                    }
                    state = { total, days, status: "received" };
                    store.put({ total, days, lastDay: today }, "progress");
                    return;
                }
                state = {
                    total: progress.total,
                    days: lastDay !== null && today - lastDay <= 1 ? progress.days : 0,
                    status: available ? "available" : (today === lastDay ? "claimed" : "clock")
                };
            };
        });
    }

    const adTimeout = 8000;
    const adPlaybackTimeout = 120000;
    let adAdapter = null;
    let activeAd = null;
    let attemptCount = 0;
    let ready = false;

    function configureAds(adapter) {
        if (activeAd) activeAd.cancel();
        adAdapter = adapter && typeof adapter.request === "function" && typeof adapter.supports === "function" ? adapter : null;
    }

    function adAvailability(kind) {
        if (navigator.onLine === false) return "offline";
        if (!ready) return "not-ready";
        if (document.hidden) return "background";
        if (!adAdapter) return "unavailable";
        try { return adAdapter.supports(kind) === true ? "available" : "unavailable"; }
        catch (error) { return "unavailable"; }
    }

    function requestAd(kind, placement) {
        if (!["rewarded", "interstitial"].includes(kind) || typeof placement !== "string" || !placement.trim()) {
            return Promise.resolve({ status: "invalid-argument" });
        }
        if (activeAd) return Promise.resolve({ status: "busy" });
        const availability = adAvailability(kind);
        if (availability !== "available") return Promise.resolve({ status: availability });

        return new Promise((resolve) => {
            const attemptId = `${Date.now()}-${++attemptCount}`;
            const abort = new AbortController();
            let timer;
            let shown = false;
            const finish = (status, receipt) => {
                if (activeAd !== attempt) return;
                clearTimeout(timer);
                activeAd = null;
                if (["cancelled", "timeout", "offline"].includes(status)) abort.abort();
                resolve(receipt ? { status, attemptId, receipt } : { status, attemptId });
            };
            const attempt = {
                cancel: () => finish("cancelled"),
                offline: () => finish("offline")
            };
            activeAd = attempt;
            timer = setTimeout(() => finish("timeout"), adTimeout);
            try {
                adAdapter.request({
                    kind, placement, attemptId, signal: abort.signal,
                    onShown() {
                        if (activeAd !== attempt || shown) return;
                        shown = true;
                        clearTimeout(timer);
                        timer = setTimeout(() => finish("timeout"), adPlaybackTimeout);
                    },
                    onResult(result) {
                        if (activeAd !== attempt) return;
                        const success = kind === "rewarded" ? "earned" : "shown";
                        const status = result && result.status;
                        const receipt = result && result.receipt;
                        if (shown && status === success && typeof receipt === "string" && receipt.trim()) {
                            finish(status, receipt);
                            return;
                        }
                        finish(["cancelled", "no-fill", "unavailable", "error"].includes(status) ? status : "error");
                    }
                });
            } catch (error) {
                finish("error");
            }
        });
    }

    window.addEventListener("offline", () => { if (activeAd) activeAd.offline(); });
    window.HarvestG4 = Object.freeze({ activeLocale, setHostLocale, useStandaloneLocale, configureAds, adAvailability, requestAd });

    const style = document.createElement("style");
    style.textContent = `
        .harvest-g4 { color: #fff; font: 600 16px/1.45 system-ui, sans-serif; }
        .harvest-g4 *, .harvest-g4 *::before { box-sizing: border-box; }
        .harvest-g4 button, .harvest-g4 select { color: inherit; font: inherit; }
        .harvest-g4 button { cursor: pointer; }
        .harvest-g4 button:focus-visible, .harvest-g4 select:focus-visible { outline: 3px solid #ffe095; outline-offset: 3px; }
        .harvest-g4 .g4-entry { position: fixed; z-index: 20; top: max(10px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left)); padding: 0 11px; border: 1px solid #91c1d4; border-radius: 10px; background: #214e66; font-size: 14px; min-height: 44px; }
        .harvest-g4 dialog { width: min(360px, calc(100% - 28px)); max-height: calc(100% - 28px); overflow: auto; padding: 18px; margin: auto; border: 1px solid #608a9b; border-radius: 15px; background: #173746; color: #fff; }
        .harvest-g4 dialog::backdrop { background: #0e243780; }
        .harvest-g4 .g4-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .harvest-g4 h2 { font-size: 21px; line-height: 1.35; margin: 0; }
        .harvest-g4 .g4-close { border: 1px solid #7697a1; border-radius: 8px; background: #244956; min-width: 44px; min-height: 44px; font-size: 24px; }
        .harvest-g4 p { margin: 12px 0; min-height: 23px; }
        .harvest-g4 dl { margin: 12px 0; padding: 9px 12px; border-radius: 10px; background: #102b36; }
        .harvest-g4 dl div, .harvest-g4 label { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
        .harvest-g4 dl div + div { margin-top: 5px; }
        .harvest-g4 dd { margin: 0; color: #ffe095; }
        .harvest-g4 select { min-height: 44px; background: #244956; border: 1px solid #7697a1; border-radius: 8px; padding-inline: 6px; }
        .harvest-g4 .g4-claim { width: 100%; min-height: 46px; margin-top: 14px; border-radius: 9px; border: 0; background: #f9cf78; color: #302619; }
        .harvest-g4 .g4-claim:disabled { background: #3e5a61; color: #ecf4f3; cursor: default; }
    `;
    document.head.append(style);

    function mount() {
        if (typeof HTMLDialogElement !== "function" || typeof HTMLDialogElement.prototype.showModal !== "function") return;
        const root = document.createElement("div");
        root.className = "harvest-g4";
        root.innerHTML = `
            <button type="button" class="g4-entry" aria-haspopup="dialog" aria-controls="harvest-g4-dialog"></button>
            <dialog id="harvest-g4-dialog" aria-labelledby="harvest-g4-title">
                <div class="g4-heading"><h2 id="harvest-g4-title"></h2><button type="button" class="g4-close">×</button></div>
                <p role="status" aria-live="polite"></p>
                <dl>
                    <div><dt data-text="amount"></dt><dd data-number="amount"></dd></div>
                    <div><dt data-text="total"></dt><dd data-number="total"></dd></div>
                    <div><dt data-text="days"></dt><dd data-number="days"></dd></div>
                </dl>
                <label><span data-text="language"></span><select></select></label>
                <button type="button" class="g4-claim"></button>
            </dialog>
        `;
        const entry = root.querySelector(".g4-entry");
        const dialog = root.querySelector("dialog");
        const title = root.querySelector("h2");
        const close = root.querySelector(".g4-close");
        const select = root.querySelector("select");
        const claim = root.querySelector(".g4-claim");
        const status = root.querySelector("[role=status]");
        let state = { total: 0, days: 0, status: "loading" };
        let pending = false;
        for (const [value, language] of Object.entries(translations)) {
            const option = new Option(language.name, value);
            option.lang = value;
            option.dir = language.direction;
            select.add(option);
        }

        function render() {
            const locale = activeLocale();
            const strings = translations[locale];
            const number = new Intl.NumberFormat(locale);
            root.lang = locale;
            root.dir = strings.direction;
            entry.textContent = strings.title;
            title.textContent = strings.title;
            close.setAttribute("aria-label", strings.close);
            select.value = locale;
            select.disabled = hostManaged;
            claim.disabled = pending || state.status !== "available";
            claim.textContent = strings.claim;
            status.textContent = strings[state.status];
            for (const item of root.querySelectorAll("[data-text]")) item.textContent = strings[item.dataset.text];
            for (const item of root.querySelectorAll("[data-number]")) {
                const value = item.dataset.number === "amount" ? reward : state[item.dataset.number];
                item.textContent = state.status === "unavailable" || state.status === "loading" ? "—" : number.format(value);
            }
        }

        async function refresh(shouldClaim = false) {
            if (pending) return;
            pending = true;
            render();
            try { state = await dailyGift(shouldClaim); }
            catch (error) { state = { total: 0, days: 0, status: "unavailable" }; }
            pending = false;
            render();
        }

        entry.addEventListener("click", () => {
            dialog.showModal();
            refresh();
        });
        close.addEventListener("click", () => dialog.close());
        document.addEventListener("keydown", (event) => {
            if (dialog.open) event.stopPropagation();
        });
        claim.addEventListener("click", () => refresh(true));
        select.addEventListener("change", () => {
            if (hostManaged) return;
            manualLocale = normalizeLocale(select.value) || "en";
            try { localStorage.setItem(languageKey, manualLocale); }
            catch (error) { /* Keep the current session’s selection. */ }
            render();
        });
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && dialog.open) refresh();
        });
        window.addEventListener("pageshow", () => { if (dialog.open) refresh(); });
        refreshLanguage = render;
        render();
        document.body.append(root);
    }

    function waitForPlayCanvas() {
        const app = window.pc?.Application?.getApplication();
        if (app && window.GameManager?.instance && window.Controls?.instance && !document.getElementById("application-splash-wrapper")) {
            ready = true;
            mount();
            return;
        }
        if (performance.now() - waitStarted < 60000) setTimeout(waitForPlayCanvas, 150);
    }

    const waitStarted = performance.now();
    waitForPlayCanvas();
})();
