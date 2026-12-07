// Daily gift v2 presentation: real art only. Every visible pixel comes from a generated asset or
// from an approved project asset; this file owns layout, state, text and localisation only, and
// never draws a graphic. The reward ledger and the ad boundary stay in harvest-g4.js untouched.
//
// Load order in game/index.html:
//   harvest-g4-strings.js -> harvest-g4-i18n.js -> harvest-g4.js -> harvest-g4-ui.js
(function () {
    "use strict";
    if (window.HarvestG4Ui) return;

    const settings = document.currentScript.dataset;
    // UI asset root and the plate geometry measured in tools/build-nine-slice.py. The slice is
    // recomputed per DPR because border-image-slice counts source pixels of the exported file.
    const uiRoot = (settings.uiRoot || "ui").replace(/\/+$/, "") + "/";
    const dpr = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
    const asset = (id) => `${uiRoot}${id}@${dpr}x.webp`;
    const caneIcon = "ui/gift-cane-emblem.png";
    const compactClaimArt = uiRoot + "operations/v130/claim-ready.webp";
    const compactDisabledClaimArt = uiRoot + "operations/v130/claim-disabled.webp";
    const disabledClaimArt = uiRoot + "farm-tasks/v42/claim-disabled.webp";
    let inputMode = "keyboard";

    // Only keys that actually navigate or activate the operations UI may switch the focus style.
    // Driving input (WASD, and the arrow keys while the game itself has focus) is gameplay, not
    // focus navigation: it must never repaint an already pointer-focused control yellow.
    const ACTIVATION_KEYS = new Set(["Enter", " ", "Spacebar"]);
    const NATIVE_KEYS = new Set(["Enter", " ", "Spacebar", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

    function isFocusNavigation(event) {
        if (event.key === "Tab") return true;
        const focused = document.activeElement;
        if (!focused || typeof focused.closest !== "function" || !focused.closest(".hg")) return false;
        const tag = focused.tagName;
        // A native control consumes these keys itself, so this really is keyboard navigation.
        if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return NATIVE_KEYS.has(event.key);
        return ACTIVATION_KEYS.has(event.key);
    }

    function trackInput(event) {
        if (event.type === "keydown" && !isFocusNavigation(event)) return;
        const mode = event.type === "keydown" ? "keyboard" : "pointer";
        if (mode === inputMode) return;
        inputMode = mode;
        for (const root of document.querySelectorAll(".hg[data-input]")) root.dataset.input = inputMode;
    }
    document.addEventListener("pointerdown", trackInput, true);
    document.addEventListener("keydown", trackInput, true);
    const PLATES = {
        panel: { id: "gift_panel_plate_v2_9s", source: 208, patch: 84, box: 96, border: 30 },
        cta: { id: "gift_button_lime_9s", source: 302, patch: 147, box: 56, border: 20 }
    };

    function loadArt(sources) {
        return Promise.allSettled([...sources].map(url => {
            const image = new Image();
            image.src = url;
            return image.decode();
        }));
    }

    const giftEntryArt = Object.fromEntries(["plate", "glyph", "dot"].map(part =>
        [part, uiRoot + "native-hud-v2/utility-gift-" + part + ".webp"]));
    const taskEntryArt = asset("task_entry_tile");
    const giftEntryReady = loadArt(Object.values(giftEntryArt));
    const taskEntryReady = loadArt([taskEntryArt]);

    let visibleOverlay;
    let resumeDriving;

    function stopNativeMouse(root) {
        // The PlayCanvas input handler is on window, even for mouse events over DOM controls.
        for (const name of ["mousedown", "mouseup", "mousemove", "wheel"]) {
            root.addEventListener(name, event => event.stopPropagation());
        }
    }

    function pauseDriving() {
        const car = window.CarMovement?.instance;
        if (!car) return null;
        const allowed = car.allow_input;
        car.allow_input = false;
        car.moveForward = car.moveBackward = car.turnLeft = car.turnRight = false;
        const controls = window.Controls?.instance;
        if (controls) controls.up = controls.down = controls.left = controls.right = false;
        window.dispatchEvent(new Event('harvest:local-input-paused'));
        return () => {
            if (window.CarMovement?.instance === car) car.allow_input = allowed;
        };
    }

    function panelEntrance(overlay, extraArt, onOpen) {
        // CSS backgrounds inside hidden panels otherwise start fetching on the first visible frame.
        // Keep the decoded CSS slices attached to the rendered tree between visits.
        // The overlay stays invisible, inert and hidden from assistive technology.
        overlay.style.display = "block";
        overlay.style.visibility = "hidden";
        overlay.inert = true;
        const art = new Set(extraArt);
        for (const node of overlay.querySelectorAll("*")) {
            for (const part of [null, "::before", "::after"]) {
                const style = getComputedStyle(node, part);
                for (const layer of [style.backgroundImage, style.borderImageSource]) {
                    for (const match of layer.matchAll(/url\("([^"]+)"\)/g)) art.add(match[1]);
                }
            }
        }
        const sources = new Set([...art].map(url => new URL(url, document.baseURI).href));
        let ready = false;
        let requested = false;
        function reveal() {
            if (!requested || !ready) return;
            if (visibleOverlay || window.HarvestHudPlacement?.nativePanelOpen()) {
                requested = false;
                return;
            }
            visibleOverlay = overlay;
            resumeDriving = pauseDriving();
            overlay.hidden = false;
            overlay.inert = false;
            overlay.style.removeProperty("visibility");
            onOpen();
        }
        loadArt(sources).then(() => {
            requestAnimationFrame(() => requestAnimationFrame(() => {
                ready = true;
                reveal();
            }));
        });
        return {
            open() {
                if (visibleOverlay || requested || window.HarvestHudPlacement?.nativePanelOpen()) return;
                requested = true;
                reveal();
            },
            close() {
                requested = false;
                overlay.style.visibility = "hidden";
                overlay.inert = true;
                overlay.hidden = true;
                if (visibleOverlay === overlay) {
                    visibleOverlay = null;
                    resumeDriving?.();
                    resumeDriving = null;
                    return true;
                }
                return false;
            }
        };
    }

    // Six languages come from the independent bridge data when it is present, and the module's own
    // three fall back in otherwise, so adopting it cannot change a language that already ships.
    const bridge = window.HarvestG4I18n || null;
    const FALLBACK = {
        en: { name: "English", direction: "ltr", title: "Daily gift", close: "Close", claim: "Claim gift", labelReceived: "Received", labelClaimed: "Claimed", available: "Your daily gift is ready.", claimed: "You’ve claimed today’s gift.", received: "Daily gift collected.", loading: "Checking your gift…", unavailable: "Gift storage is unavailable.", clock: "Check your device’s date to claim the next gift.", language: "Language", total: "Gift stamps", amount: "Today’s gift", days: "Consecutive days" },
        fr: { name: "Français", direction: "ltr", title: "Cadeau du jour", close: "Fermer", claim: "Recevoir le cadeau", labelReceived: "Reçu", labelClaimed: "Déjà reçu", available: "Votre cadeau du jour est prêt.", claimed: "Vous avez reçu votre cadeau du jour.", received: "Cadeau du jour reçu.", loading: "Vérification du cadeau…", unavailable: "Le stockage des cadeaux est indisponible.", clock: "Vérifiez la date de votre appareil pour recevoir le prochain cadeau.", language: "Langue", total: "Tampons cadeaux", amount: "Cadeau du jour", days: "Jours consécutifs" },
        ur: { name: "اردو", direction: "rtl", title: "روزانہ کا تحفہ", close: "بند کریں", claim: "تحفہ حاصل کریں", labelReceived: "مل گیا", labelClaimed: "مل چکا ہے", available: "آپ کا روزانہ کا تحفہ تیار ہے۔", claimed: "آپ آج کا تحفہ وصول کر چکے ہیں۔", received: "روزانہ کا تحفہ وصول ہو گیا۔", loading: "تحفہ چیک ہو رہا ہے…", unavailable: "تحفے کا ریکارڈ دستیاب نہیں ہے۔", clock: "اگلا تحفہ وصول کرنے کے لیے اپنے آلے کی تاریخ چیک کریں۔", language: "زبان", total: "تحفے کی مہریں", amount: "آج کا تحفہ", days: "مسلسل دن" }
    };
    const KEYS = Object.keys(FALLBACK.en);

    function locales() {
        try {
            const list = bridge && bridge.locales();
            if (Array.isArray(list) && list.length) return list.slice();
        } catch (error) { /* fall through */ }
        return Object.keys(FALLBACK);
    }

    function stringsFor(locale) {
        const base = FALLBACK[locale] ? locale : "en";
        const strings = Object.assign({}, FALLBACK[base]);
        if (!bridge) return strings;
        for (const key of KEYS) {
            try {
                const value = bridge.lookup(locale, key);
                if (typeof value === "string" && value && value !== key) strings[key] = value;
            } catch (error) { /* keep the fallback value for this key */ }
        }
        return strings;
    }

    function directionOf(locale, strings) {
        try {
            const value = bridge && bridge.direction(locale);
            if (value === "rtl" || value === "ltr") return value;
        } catch (error) { /* fall through */ }
        return strings.direction === "rtl" ? "rtl" : "ltr";
    }

    const styles = `
        .hg { color: #fff; font: 600 16px/1.45 system-ui, sans-serif; }
        .hg *, .hg *::before { box-sizing: border-box; }
        .hg button { color: inherit; font: inherit; cursor: pointer; }
        .hg[data-input="pointer"] :is(button, select):focus { outline: none; }
        .hg[data-input="keyboard"] :is(button, select):focus { outline: 2px solid #ffe095; outline-offset: 1px; }
        .hg :is(.hg-close, .hg-task-close) { border-radius: 12px; }
        .hg .hg-entry { position: fixed; z-index: 21; top: max(10px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left));
                        width: 54px; height: 54px; padding: 0; border: 0; background: transparent center/100% 100% no-repeat; }
        .hg .hg-entry-part { position: absolute; pointer-events: none; background: no-repeat center / 100% 100%; }
        .hg .hg-entry-plate { left: -10.3448%; top: -11.4754%; width: 120.6897%; height: 121.3115%; }
        .hg .hg-entry-glyph { inset: 0; }
        .hg .hg-entry-dot { left: 68.9655%; top: -11.4754%; width: 34.4828%; height: 39.3443%; }
        .hg .hg-overlay { position: fixed; inset: 0; z-index: 22; }
        .hg .hg-panel { position: absolute; z-index: 1; left: 50%; top: 50%; transform: translate(-50%, -50%);
                        width: min(330px, calc(100vw - 28px)); padding: 26px 26px 24px; text-align: center; }
        .hg .hg-scrim { position: absolute; inset: 0; z-index: 0; background: #08222b9e; border: 0; padding: 0; }
        .hg .hg-title { font-size: 21px; font-weight: 700; color: #faefc3; margin: 0 40px 2px; }
        .hg .hg-close { position: absolute; top: 10px; inset-inline-end: 12px; width: 38px; height: 38px; padding: 0; border: 0;
                        background: transparent center/100% 100% no-repeat; }
        .hg .hg-hero { width: 132px; height: 132px; margin: 6px auto 0; background: center/contain no-repeat; }
        .hg .hg-mark { width: 62px; height: 62px; margin: 18px auto 6px; background: center/contain no-repeat; }
        .hg .hg-stamp { position: relative; width: 168px; height: 74px; margin: 2px auto 8px; background: center/contain no-repeat; }
        .hg .hg-stamp i { position: absolute; inset: 16px 34px; background: url("${caneIcon}") center/contain no-repeat; }
        .hg .hg-amount { color: #faefc3; font-size: 20px; font-weight: 700; }
        .hg .hg-pill { display: inline-block; margin-top: 10px; padding: 5px 16px; border-radius: 999px;
                       background: #0b5b60; border: 2px solid #70ffee; color: #faefc3; font-size: 13px; }
        .hg .hg-status { color: #d8ecf2; font-size: 13px; min-height: 36px; margin: 14px 0 0; }
        .hg .hg-cta { display: block; width: 100%; margin-top: 14px; min-height: 48px; line-height: 48px;
                      color: #14361b; font-weight: 800; font-size: 17px; border: 0; }
        .hg .hg-cta[disabled] { filter: grayscale(.72) brightness(.66); color: #dbe8e4; }
        .hg .hg-lang { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
        .hg .hg-globe { width: 30px; height: 30px; flex: 0 0 30px; background: url("${asset("gift_language_globe")}") center/contain no-repeat; }
        .hg .hg-lang select { flex: 1; min-height: 40px; border-radius: 8px; background: #02484d; border: 2px solid #70ffee;
                              color: #faefc3; font: 600 14px system-ui, sans-serif; padding-inline: 8px; }
        .hg .hg-task-entry { position: fixed; z-index: 21; top: calc(max(10px, env(safe-area-inset-top)) + 56px);
                             left: max(10px, env(safe-area-inset-left)); width: 54px; height: 54px; padding: 0; border: 0;
                             background: transparent center/100% 100% no-repeat; }
        .hg .hg-task-overlay { position: fixed; inset: 0; z-index: 22; }
        .hg .hg-task-panel { position: absolute; z-index: 1; left: 50%; top: 50%; transform: translate(-50%, -50%);
                             width: min(330px, calc(100vw - 28px)); padding: 26px 22px 22px; text-align: start; }
        .hg .hg-task-scrim { position: absolute; inset: 0; z-index: 0; background: #08222b9e; border: 0; padding: 0; }
        .hg .hg-task-title { font-size: 21px; font-weight: 700; color: #faefc3; margin: 0 44px 8px; text-align: center; }
        .hg .hg-task-close { position: absolute; top: 10px; inset-inline-end: 10px; width: 38px; height: 38px; padding: 0; border: 0;
                             background: transparent center/100% 100% no-repeat; }
        .hg .hg-row { display: flex; align-items: center; gap: 10px; padding: 8px; margin-top: 8px; border-radius: 12px; background: #0a4a50; }
        .hg .hg-thumb { width: 54px; height: 54px; flex: 0 0 54px; background: center/contain no-repeat; }
        .hg .hg-row-body { flex: 1; min-width: 0; display: block; }
        .hg .hg-row-label { display: block; color: #faefc3; font-size: 15px; font-weight: 700; }
        .hg .hg-row-value { display: block; color: #d8ecf2; font-size: 13px; margin: 1px 0 6px; }
        .hg .hg-bar { display: block; height: 15px; border: 0; }
        .hg .hg-bar i { display: block; height: 100%; border: 0; }
        .hg .hg-bar, .hg .hg-bar i {
            background: center / 100% 100% no-repeat;
        }
        .hg .hg-check { width: 28px; height: 28px; flex: 0 0 28px; background: center/contain no-repeat; }
        .hg .hg-token { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 14px; color: #faefc3; font-size: 15px; }
        .hg .hg-token-img { width: 34px; height: 34px; background: center/contain no-repeat; }
        .hg .hg-task-status { color: #d8ecf2; font-size: 13px; min-height: 34px; margin: 12px 0 0; text-align: center; }
        .hg .hg-task-cta { display: block; width: 100%; margin-top: 12px; min-height: 48px; line-height: 48px; color: #14361b;
                           font-weight: 800; font-size: 17px; border: 0; text-align: center; }
        .hg .hg-task-cta[disabled] { filter: grayscale(.72) brightness(.66); color: #dbe8e4; }
    `;

    function assetStyle(name, id) {
        return `${name}: url("${asset(id)}") center/contain no-repeat;`;
    }

    let panel = null;
    let taskPanel = null;
    let root = null;
    let state = { status: "loading", total: 0, days: 0 };
    let pending = false;
    let painted = "";

    function currentLocale() {
        try {
            const shared = bridge ? bridge.normalize(window.HarvestG4?.activeLocale?.()) : null;
            if (shared) return shared;
        } catch (error) { /* fall through */ }
        return window.HarvestG4?.activeLocale?.() || "en";
    }

    function build() {
        const style = document.createElement("style");
        style.textContent = styles;
        document.head.append(style);
        root = document.createElement("div");
        root.className = "hg";
        root.dataset.input = inputMode;
        root.innerHTML = `
            <button type="button" class="hg-entry" aria-haspopup="dialog" aria-label="">
                <span class="hg-entry-part hg-entry-plate" aria-hidden="true"></span>
                <span class="hg-entry-part hg-entry-glyph" aria-hidden="true"></span>
                <span class="hg-entry-part hg-entry-dot" aria-hidden="true" hidden></span>
            </button>
            <div class="hg-overlay" hidden>
                <button type="button" class="hg-scrim" aria-label=""></button>
                <div class="hg-panel" role="dialog" aria-modal="true" aria-labelledby="harvest-gift-title">
                    <button type="button" class="hg-close"></button>
                    <h2 class="hg-title" id="harvest-gift-title"></h2>
                    <div class="hg-media">
                        <div class="hg-hero"></div>
                        <div class="hg-stamp"><i></i></div>
                    </div>
                    <div class="hg-statistics">
                        <div class="hg-amount"></div>
                        <div><span class="hg-pill"><span class="hg-pill-art" aria-hidden="true"><img src="ui/daily-gift/v146/gift-streak-left.webp" width="44" height="72" alt=""><span class="hg-pill-middle"></span><img src="ui/daily-gift/v146/gift-streak-right.webp" width="44" height="72" alt=""></span><span class="hg-pill-copy"></span></span></div>
                    </div>
                    <button type="button" class="hg-cta"></button>
                    <div class="hg-gift-footer">
                        <p class="hg-status" role="status" aria-live="polite"></p>
                        <div class="hg-lang"><span class="hg-globe" aria-hidden="true"></span><select></select></div>
                    </div>
                </div>
            </div>
        `;
        const overlay = root.querySelector(".hg-overlay");
        const entry = root.querySelector(".hg-entry");
        const entryDot = entry.querySelector(".hg-entry-dot");
        entry.hidden = true;
        for (const [part, file] of Object.entries(giftEntryArt)) {
            entry.querySelector(".hg-entry-" + part).style.backgroundImage = 'url("' + file + '")';
        }
        giftEntryReady.then(() => { entry.hidden = false; });
        const close = root.querySelector(".hg-close");
        const scrim = root.querySelector(".hg-scrim");
        const title = root.querySelector(".hg-title");
        const hero = root.querySelector(".hg-hero");
        const mark = document.createElement("div");
        mark.className = "hg-mark";
        const stamp = root.querySelector(".hg-stamp");
        const amount = root.querySelector(".hg-amount");
        const pill = root.querySelector(".hg-pill");
        const pillCopy = pill.querySelector(".hg-pill-copy");
        const status = root.querySelector(".hg-status");
        const cta = root.querySelector(".hg-cta");
        const surface = root.querySelector(".hg-panel");
        const select = root.querySelector("select");
        const globe = root.querySelector(".hg-globe");
        const giftArt = (file) => `url("${uiRoot}daily-gift/v43/${file}.webp")`;
        cta.style.setProperty("--gift-ready-art", giftArt("gift-claim"));
        cta.style.setProperty("--gift-compact-art", `url("${compactClaimArt}")`);
        cta.style.setProperty("--gift-disabled-art", `url("${disabledClaimArt}")`);
        cta.style.setProperty("--gift-compact-disabled-art", `url("${compactDisabledClaimArt}")`);
        title.style.backgroundImage = giftArt("gift-heading");
        close.style.backgroundImage = giftArt("gift-close");
        hero.style.backgroundImage = giftArt("gift-box");
        stamp.style.backgroundImage = giftArt("gift-ticket");
        // The mark replaces the hero for the loading and failed states.
        hero.after(mark);

        for (const code of locales()) {
            const option = new Option(stringsFor(code).name, code);
            option.lang = code;
            option.dir = directionOf(code, stringsFor(code));
            select.add(option);
        }

        function render() {
            const code = currentLocale();
            const s = stringsFor(code);
            const dir = directionOf(code, s);
            const number = new Intl.NumberFormat(code);
            const hostManaged = window.HarvestG4.isHostLocaleManaged();
            const signature = [code, state.status, state.total, state.days, pending, hostManaged].join("|");
            if (signature === painted) return;
            painted = signature;
            root.lang = code;
            root.dir = dir;
            const available = state.status === "available";
            entryDot.hidden = !available;
            surface.dataset.status = state.status;
            surface.setAttribute("aria-busy", String(pending));
            entry.setAttribute("aria-label", s.title);
            close.setAttribute("aria-label", s.close);
            scrim.setAttribute("aria-label", s.close);
            title.textContent = s.title;
            select.setAttribute("aria-label", s.language);
            globe.style.backgroundImage = `url("${asset("gift_language_globe")}")`;
            const unknown = state.status === "loading" || state.status === "unavailable";
            const showMark = unknown || state.status === "clock";
            hero.hidden = showMark;
            mark.hidden = !showMark;
            if (showMark) {
                mark.style.backgroundImage = `url("${asset(state.status === "loading" ? "gift_state_loading" : "gift_state_failed")}")`;
            }
            stamp.hidden = showMark;
            amount.hidden = unknown;
            pill.hidden = unknown;
            const reward = window.HarvestG4.config.dailyReward;
            const rewardLabel = code === "en" && reward === 1 ? "gift stamp" : s.total;
            amount.textContent = available ? `+${number.format(reward)} ${rewardLabel}` : `${s.total}: ${number.format(state.total)}`;
            pillCopy.textContent = available
                ? `${s.total}: ${number.format(state.total)} · ${s.days}: ${number.format(state.days)}`
                : `${s.days}: ${number.format(state.days)}`;
            status.textContent = s[state.status] || s.loading;
            const disableClaim = pending || !available;
            const focusedControlBecameDisabled = (disableClaim && document.activeElement === cta) ||
                (hostManaged && document.activeElement === select);
            cta.disabled = disableClaim;
            const label = state.status === "received" ? s.labelReceived :
                state.status === "claimed" ? s.labelClaimed : s.claim;
            cta.textContent = label;
            select.value = code;
            select.disabled = hostManaged;
            if (focusedControlBecameDisabled && !overlay.hidden) close.focus({ preventScroll: true });
        }

        async function refresh(claim) {
            if (pending) return;
            pending = true;
            render();
            try {
                state = claim ? await window.HarvestG4.claimGift() : await window.HarvestG4.giftProgress();
            } catch (error) {
                state = { status: "unavailable", total: 0, days: 0 };
            }
            pending = false;
            painted = "";
            render();
        }

        const closePanel = () => {
            if (entrance.close()) entry.focus({ preventScroll: true });
        };
        entry.addEventListener("click", () => entrance.open());
        close.addEventListener("click", closePanel);
        scrim.addEventListener("click", closePanel);
        cta.addEventListener("click", () => refresh(true));
        select.addEventListener("change", () => window.HarvestG4.setStandaloneLocale(select.value));
        window.addEventListener("harvest-languagechange", render);
        document.addEventListener("keydown", (event) => {
            if (overlay.hidden) return;
            event.stopPropagation();
            if (event.key === "Escape") {
                event.preventDefault();
                closePanel();
                return;
            }
            if (event.key !== "Tab") return;
            event.preventDefault();
            const controls = [close, cta, select].filter(node => !node.disabled);
            const current = controls.indexOf(document.activeElement);
            const next = current < 0 ? (event.shiftKey ? controls.length - 1 : 0) :
                (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
            controls[next].focus({ preventScroll: true });
        }, true);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && !overlay.hidden) refresh(false);
        });
        render();
        stopNativeMouse(root);
        document.body.append(root);
        const entrance = panelEntrance(overlay, [
            uiRoot + "daily-gift/v43/gift-claim.webp", compactClaimArt, compactDisabledClaimArt,
            uiRoot + "farm-tasks/v42/claim-disabled.webp",
            uiRoot + "daily-gift/v146/gift-streak-left.webp",
            uiRoot + "daily-gift/v146/gift-streak-center.webp",
            uiRoot + "daily-gift/v146/gift-streak-right.webp",
            asset("gift_state_loading"), asset("gift_state_failed")
        ], () => {
            close.focus({ preventScroll: true });
            refresh(false);
        });
        return { open: entrance.open, close: closePanel, isOpen: () => !overlay.hidden, refresh };
    }

    // ---- Farm task panel -------------------------------------------------------------------
    // Thresholds and progress are read from the live business objects; the effect image's example
    // numbers are never compiled in. Task copy follows the same six markets as the gift selector.
    const TASK = {
        en: { title: "Farm tasks", harvest: "Harvest", sell: "Sell a load", token: "+{reward} token", tokens: "Farm tokens", claim: "Claim token", labelGranted: "Reward received", labelClaimed: "Claimed today", inProgress: "Task not finished yet.", available: "Task complete. Your reward is ready.", granted: "Reward claimed. Well done.", claimed: "You’ve claimed today’s task reward.", loading: "Checking today’s task…", unavailable: "Task storage is unavailable.", clock: "Check your device’s date to continue." },
        fr: { title: "Tâches de la ferme", harvest: "Récolte", sell: "Vendre un chargement", token: "+{reward} jeton", tokens: "Jetons de ferme", claim: "Réclamer le jeton", labelGranted: "Jeton reçu", labelClaimed: "Déjà réclamé", inProgress: "La tâche n’est pas encore terminée.", available: "Tâche terminée. Votre récompense est prête.", granted: "Récompense réclamée. Bravo.", claimed: "Vous avez réclamé la récompense du jour.", loading: "Vérification de la tâche du jour…", unavailable: "Le stockage des tâches est indisponible.", clock: "Vérifiez la date de votre appareil pour continuer." },
        ur: { title: "کھیت کے کام", harvest: "کٹائی", sell: "ایک بوجھ بیچیں", token: "+{reward} ٹوکن", tokens: "کھیت کے ٹوکن", claim: "ٹوکن حاصل کریں", labelGranted: "انعام مل گیا", labelClaimed: "آج وصول ہو گیا", inProgress: "کام ابھی مکمل نہیں ہوا۔", available: "کام مکمل۔ آپ کا انعام تیار ہے۔", granted: "انعام مل گیا۔ شاباش۔", claimed: "آپ آج کا انعام وصول کر چکے ہیں۔", loading: "آج کا کام چیک ہو رہا ہے…", unavailable: "کام کا ریکارڈ دستیاب نہیں ہے۔", clock: "جاری رکھنے کے لیے اپنے آلے کی تاریخ چیک کریں۔" },
        fil: {
            title: "Mga gawain sa bukid", harvest: "Mag-ani", sell: "Magbenta ng karga",
            token: "+{reward} token", tokens: "Mga token sa bukid", claim: "Kunin ang token", labelGranted: "Nakuha na", labelClaimed: "Nakuha na ngayon",
            inProgress: "Hindi pa tapos ang gawain.", available: "Tapos na! Maaari nang kunin ang gantimpala.",
            granted: "Nakuha na ang gantimpala.", claimed: "Nakuha mo na ang gantimpala ngayong araw.",
            loading: "Tinitingnan ang gawain ngayong araw…", unavailable: "Hindi mabuksan ang talaan ng mga gawain.",
            clock: "Suriin ang petsa ng iyong device para magpatuloy."
        },
        hi: {
            title: "खेत के काम", harvest: "फसल काटें", sell: "एक खेप बेचें",
            token: "+{reward} टोकन", tokens: "खेत के टोकन", claim: "टोकन लें", labelGranted: "इनाम मिला", labelClaimed: "आज ले चुके हैं",
            inProgress: "काम अभी पूरा नहीं हुआ है।", available: "काम पूरा हुआ। आपका इनाम तैयार है।",
            granted: "इनाम मिल गया।", claimed: "आप आज का इनाम ले चुके हैं।",
            loading: "आज का काम देखा जा रहा है…", unavailable: "काम का रिकॉर्ड उपलब्ध नहीं है।",
            clock: "आगे बढ़ने के लिए अपने डिवाइस की तारीख जाँचें।"
        },
        bn: {
            title: "খামারের কাজ", harvest: "ফসল কাটুন", sell: "এক বোঝা বিক্রি করুন",
            token: "+{reward} টোকেন", tokens: "খামারের টোকেন", claim: "টোকেন নিন", labelGranted: "পুরস্কার পেয়েছেন", labelClaimed: "আজ নেওয়া হয়েছে",
            inProgress: "কাজটি এখনো শেষ হয়নি।", available: "কাজ শেষ। আপনার পুরস্কার প্রস্তুত।",
            granted: "পুরস্কার পেয়েছেন।", claimed: "আজকের পুরস্কার আপনি ইতিমধ্যে নিয়েছেন।",
            loading: "আজকের কাজ যাচাই করা হচ্ছে…", unavailable: "কাজের রেকর্ড পাওয়া যাচ্ছে না।",
            clock: "চালিয়ে যেতে আপনার ডিভাইসের তারিখ দেখুন।"
        }
    };
    const taskStringsFor = (code) => Object.assign({}, TASK.en, TASK[code] || window.HarvestExtraLocales?.task[code] || {});

    function buildTask() {
        const root = document.createElement("div");
        root.className = "hg hg-task";
        root.dataset.input = inputMode;
        root.innerHTML = `
            <button type="button" class="hg-task-entry" aria-haspopup="dialog" aria-label=""></button>
            <div class="hg-task-overlay" hidden>
                <button type="button" class="hg-task-scrim" aria-label=""></button>
                <div class="hg-task-panel" role="dialog" aria-modal="true" aria-labelledby="harvest-task-title">
                    <button type="button" class="hg-task-close"></button>
                    <h2 class="hg-task-title" id="harvest-task-title"></h2>
                    <div class="hg-row">
                        <span class="hg-thumb hg-thumb-harvest"></span>
                        <span class="hg-row-body">
                            <span class="hg-row-label"></span>
                            <span class="hg-row-value"><bdi dir="ltr"></bdi></span>
                            <span class="hg-bar hg-bar-harvest"><i></i></span>
                        </span>
                        <span class="hg-check hg-check-harvest" hidden></span>
                    </div>
                    <div class="hg-row">
                        <span class="hg-thumb hg-thumb-sell"></span>
                        <span class="hg-row-body">
                            <span class="hg-row-label"></span>
                            <span class="hg-row-value"><bdi dir="ltr"></bdi></span>
                            <span class="hg-bar hg-bar-sell"><i></i></span>
                        </span>
                        <span class="hg-check hg-check-sell" hidden></span>
                    </div>
                    <div class="hg-token">
                        <span class="hg-token-img" aria-hidden="true"></span>
                        <div class="hg-token-details">
                            <span class="hg-token-text"></span>
                            <span class="hg-token-balance"></span>
                            <div class="hg-task-feedback">
                                <span class="hg-task-feedback-icon" aria-hidden="true" hidden></span>
                                <p class="hg-task-status" role="status" aria-live="polite"></p>
                            </div>
                        </div>
                    </div>
                    <button type="button" class="hg-task-cta"></button>
                </div>
            </div>
        `;
        const overlay = root.querySelector(".hg-task-overlay");
        const entry = root.querySelector(".hg-task-entry");
        const title = root.querySelector(".hg-task-title");
        const close = root.querySelector(".hg-task-close");
        const scrim = root.querySelector(".hg-task-scrim");
        const cta = root.querySelector(".hg-task-cta");
        const status = root.querySelector(".hg-task-status");
        const statusIcon = root.querySelector(".hg-task-feedback-icon");
        const surface = root.querySelector(".hg-task-panel");
        const tokenText = root.querySelector(".hg-token-text");
        const tokenBalance = root.querySelector(".hg-token-balance");
        const rows = {
            harvest: { label: root.querySelectorAll(".hg-row-label")[0], value: root.querySelectorAll(".hg-row-value bdi")[0], bar: root.querySelector(".hg-bar-harvest i"), check: root.querySelector(".hg-check-harvest") },
            sell: { label: root.querySelectorAll(".hg-row-label")[1], value: root.querySelectorAll(".hg-row-value bdi")[1], bar: root.querySelector(".hg-bar-sell i"), check: root.querySelector(".hg-check-sell") }
        };
        entry.hidden = true;
        entry.style.backgroundImage = `url("${taskEntryArt}")`;
        taskEntryReady.then(() => { entry.hidden = false; });
        root.querySelector(".hg-thumb-harvest").style.backgroundImage = `url("${asset("task_thumb_harvest")}")`;
        root.querySelector(".hg-thumb-sell").style.backgroundImage = `url("${asset("task_thumb_sell")}")`;
        const taskArt = (file) => `url("${uiRoot}farm-tasks/v42/${file}.webp")`;
        root.querySelector(".hg-token-img").style.backgroundImage = taskArt("reward-token");
        const trackArt = taskArt("track");
        const fillArt = taskArt("fill");
        const checkArt = taskArt("check");
        for (const row of Object.values(rows)) {
            row.bar.parentElement.style.backgroundImage = trackArt;
            row.bar.style.backgroundImage = fillArt;
            row.check.style.backgroundImage = checkArt;
        }

        let task = { status: "loading", harvested: 0, sales: 0, tokens: 0 };
        let pending = false;
        let painted = "";

        function render() {
            const code = currentLocale();
            const s = taskStringsFor(code);
            const number = new Intl.NumberFormat(code);
            const config = window.HarvestG4?.config || {};
            // Thresholds come from the live configuration, never from the effect image.
            const targets = { harvest: Number(config.taskHarvest) || 0, sell: Number(config.taskSales) || 0 };
            const reward = Number(config.taskReward) || 1;
            const signature = [code, task.status, task.harvested, task.sales, task.tokens, pending, targets.harvest, targets.sell].join("|");
            if (signature === painted) return;
            painted = signature;
            root.lang = code;
            root.dir = directionOf(code, stringsFor(code));
            surface.dataset.status = task.status;
            surface.setAttribute("aria-busy", String(pending));
            entry.setAttribute("aria-label", s.title);
            title.textContent = s.title;
            close.setAttribute("aria-label", stringsFor(code).close || "Close");
            scrim.setAttribute("aria-label", stringsFor(code).close || "Close");
            const done = { harvest: task.harvested >= targets.harvest && targets.harvest > 0, sell: task.sales >= targets.sell && targets.sell > 0 };
            rows.harvest.label.textContent = s.harvest;
            rows.sell.label.textContent = s.sell;
            const unknown = task.status === "loading" || task.status === "unavailable";
            const statusArt = task.status === "loading" ? "gift_state_loading" :
                task.status === "unavailable" || task.status === "clock" ? "gift_state_failed" : null;
            statusIcon.hidden = !statusArt;
            statusIcon.style.backgroundImage = statusArt ? `url("${asset(statusArt)}")` : "";
            rows.harvest.value.textContent = unknown ? "—" : `${number.format(task.harvested)} / ${number.format(targets.harvest)}`;
            rows.sell.value.textContent = unknown ? "—" : `${number.format(task.sales)} / ${number.format(targets.sell)}`;
            for (const key of ["harvest", "sell"]) {
                const current = key === "harvest" ? task.harvested : task.sales;
                const target = targets[key] || 1;
                const progress = unknown ? 0 : Math.min(100, Math.round(current / target * 100));
                const bar = rows[key].bar;
                bar.style.width = `${progress}%`;
                bar.textContent = progress >= 35 ? `${number.format(progress)}%` : "";
                bar.parentElement.setAttribute("role", "progressbar");
                bar.parentElement.setAttribute("aria-label", rows[key].label.textContent);
                if (unknown) bar.parentElement.removeAttribute("aria-valuenow");
                else bar.parentElement.setAttribute("aria-valuenow", String(progress));
                rows[key].check.hidden = unknown || !done[key];
            }
            tokenText.textContent = unknown ? "—" : s.token.replace("{reward}", number.format(reward));
            tokenBalance.textContent = `${s.tokens} ${unknown ? "—" : number.format(task.tokens)}`;
            status.textContent = s[task.status] || s.loading;
            const disableClaim = pending || task.status !== "available";
            if (disableClaim && document.activeElement === cta) close.focus({ preventScroll: true });
            cta.disabled = disableClaim;
            cta.textContent = task.status === "granted" ? s.labelGranted :
                task.status === "claimed" ? s.labelClaimed : s.claim;
        }

        async function refresh(claim) {
            if (pending) return;
            pending = true;
            render();
            try {
                task = claim ? await window.HarvestG4.claimTask() : await window.HarvestG4.taskProgress();
            } catch (error) {
                task = { status: "unavailable", harvested: 0, sales: 0, tokens: 0 };
            }
            pending = false;
            painted = "";
            render();
        }

        const closePanel = () => {
            if (entrance.close()) entry.focus({ preventScroll: true });
        };
        const activityLinks = window.HarvestLocalUi?.attach(surface,closePanel,entry) || [];
        entry.addEventListener("click", () => entrance.open());
        close.addEventListener("click", closePanel);
        scrim.addEventListener("click", closePanel);
        cta.addEventListener("click", () => refresh(true));
        document.addEventListener("keydown", (event) => {
            if (overlay.hidden) return;
            event.stopPropagation();
            if (event.key === "Escape") closePanel();
            if (event.key === "Tab") {
                event.preventDefault();
                const focusable = [close,cta,...activityLinks].filter(item=>!item.hidden&&!item.disabled);
                const current = focusable.indexOf(document.activeElement);
                const next = current<0 ? (event.shiftKey?focusable.length-1:0) :
                    (current+(event.shiftKey?-1:1)+focusable.length)%focusable.length;
                focusable[next].focus({ preventScroll: true });
            }
        }, true);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && !overlay.hidden) refresh(false);
        });
        render();
        stopNativeMouse(root);
        document.body.append(root);
        window.addEventListener("harvest-languagechange", render);
        const entrance = panelEntrance(overlay, [
            uiRoot + "farm-tasks/v42/claim-ready.webp",
            asset("gift_state_loading"), asset("gift_state_failed")
        ], () => {
            close.focus({ preventScroll: true });
            refresh(false);
        });
        return { open: entrance.open, close: closePanel, isOpen: () => !overlay.hidden, refresh: () => refresh(false) };
    }

    const started = performance.now();
    function wait() {
        const app = window.pc?.Application?.getApplication();
        if (app && window.GameManager?.instance && window.HarvestG4) {
            panel = build();
            taskPanel = buildTask();
            panel.refresh(false);
            return;
        }
        if (performance.now() - started < 60000) setTimeout(wait, 150);
    }

    window.HarvestG4Ui = Object.freeze({
        open: () => panel && panel.open(),
        close: () => panel && panel.close(),
        isOpen: () => !!(panel && panel.isOpen()),
        refresh: () => panel && panel.refresh(false),
        openTask: () => taskPanel && taskPanel.open(),
        closeTask: () => taskPanel && taskPanel.close(),
        isTaskOpen: () => !!(taskPanel && taskPanel.isOpen()),
        refreshTask: () => taskPanel && taskPanel.refresh(),
        locales,
        stringsFor,
        taskStringsFor,
        asset,
        dpr,
        plates: PLATES
    });

    wait();
})();
