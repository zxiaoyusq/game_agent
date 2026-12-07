
(function () {
    "use strict";

    const words = {
        en: ["Reward video", "Loading video…", "Video is unavailable right now.", "You’re offline. Connect to use video rewards.", "Video closed before completion.", "No video is available right now.", "Video timed out. You can try again.", "Video could not play.", "Got it"],
        fr: ["Vidéo avec récompense", "Chargement de la vidéo…", "La vidéo est indisponible pour le moment.", "Connectez-vous pour accéder aux vidéos.", "La vidéo a été fermée avant la fin.", "Aucune vidéo disponible pour le moment.", "Délai dépassé. Vous pouvez réessayer.", "Impossible de lire la vidéo.", "Compris"],
        ur: ["انعامی ویڈیو", "ویڈیو لوڈ ہو رہی ہے…", "فی الحال ویڈیو دستیاب نہیں ہے۔", "ویڈیو کے لیے انٹرنیٹ سے جڑیں۔", "ویڈیو مکمل ہونے سے پہلے بند ہو گئی۔", "فی الحال کوئی ویڈیو دستیاب نہیں۔", "ویڈیو کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔", "ویڈیو نہیں چل سکی۔", "ٹھیک ہے"],
        fil: ["Video na may gantimpala", "Nilo-load ang video…", "Hindi available ang video ngayon.", "Kumonekta sa internet para sa video.", "Naisara ang video bago matapos.", "Walang available na video ngayon.", "Nag-time out ang video. Subukan muli.", "Hindi ma-play ang video.", "Sige"],
        hi: ["इनाम वाला वीडियो", "वीडियो लोड हो रहा है…", "वीडियो अभी उपलब्ध नहीं है।", "वीडियो के लिए इंटरनेट से जुड़ें।", "वीडियो पूरा होने से पहले बंद हो गया।", "अभी कोई वीडियो उपलब्ध नहीं है।", "वीडियो का समय समाप्त हो गया। फिर कोशिश करें।", "वीडियो चल नहीं सका।", "ठीक है"],
        bn: ["পুরস্কারের ভিডিও", "ভিডিও লোড হচ্ছে…", "ভিডিও এখন উপলভ্য নয়।", "ভিডিওর জন্য ইন্টারনেটে সংযোগ করুন।", "শেষ হওয়ার আগেই ভিডিও বন্ধ হয়েছে।", "এখন কোনো ভিডিও উপলভ্য নেই।", "ভিডিওর সময় শেষ। আবার চেষ্টা করুন।", "ভিডিও চালানো যায়নি।", "ঠিক আছে"],
    };
    const messageIndex = { loading: 1, unavailable: 2, offline: 3, cancelled: 4,
        "no-fill": 5, timeout: 6, error: 7 };
    let active = false;
    let revision = 0;
    let region, dialog, title, icon, message, close, titleText, closeText, artwork;
    const images = new Map();
    let inputMode = "keyboard";

    function trackInputMode(event) {
        inputMode = event.type === "keydown" ? "keyboard" : "pointer";
        if (dialog?.open) dialog.dataset.input = inputMode;
    }

    document.addEventListener("pointerdown", trackInputMode, true);
    document.addEventListener("keydown", trackInputMode, true);

    function dismiss() {
        revision++;
        dialog?.close();
    }

    function artSources(node, property = "--feedback-art") {
        const expression = getComputedStyle(node).getPropertyValue(property);
        return Array.from(expression.matchAll(/url\("([^"]+)"\)/g),
            match => new URL(match[1], document.baseURI).href);
    }

    function loadImage(url) {
        if (!images.has(url)) {
            const image = new Image();
            image.alt = "";
            image.className = "feedback-art";
            image.src = url;
            let limit;
            const decoded = image.decode().then(() => image, () => null);
            const deadline = new Promise(resolve => { limit = setTimeout(() => resolve(null), 2000); });
            images.set(url, Promise.race([decoded, deadline]).then(bitmap => {
                clearTimeout(limit);
                if (!bitmap) {
                    images.delete(url);
                    image.removeAttribute("src");
                }
                return bitmap;
            }));
        }
        return images.get(url);
    }

    function build() {
        dialog = document.createElement("dialog");
        dialog.className = "harvest-ad-feedback";
        dialog.setAttribute("aria-labelledby", "harvest-ad-feedback-title");
        dialog.innerHTML = '<h2 id="harvest-ad-feedback-title"><span></span></h2><span class="harvest-ad-icon" aria-hidden="true"></span>' +
            '<p role="status" aria-live="polite"></p><button type="button"><span></span></button>';
        [title, icon, message, close] = dialog.children;
        titleText = title.firstElementChild;
        closeText = close.firstElementChild;
        close.addEventListener("click", dismiss);
        // PlayCanvas listens for mouse input on window. Keep the dialog's input above the canvas.
        for (const eventName of ["keydown", "mousedown", "mouseup", "mousemove", "wheel"]) {
            dialog.addEventListener(eventName, event => event.stopPropagation());
        }
        dialog.addEventListener("cancel", event => {
            event.preventDefault();
            if (!active) dismiss();
        });

        region = document.createElement("div");
        region.className = "harvest-ad-region";
        region.appendChild(dialog);
        document.body.appendChild(region);
        const chrome = [dialog, title, close].map(node => artSources(node)[0]);
        const byPhase = {};
        for (const phase of Object.keys(messageIndex)) {
            dialog.dataset.status = phase;
            byPhase[phase] = artSources(icon);
        }
        const fallbackIcon = artSources(dialog, "--feedback-fallback")[0];
        region.remove();
        artwork = { chrome, byPhase, fallback: fallbackIcon };
    }

    async function render(placement, phase, owner) {
        if (!dialog) build();
        const expected = ++revision;
        const phaseImages = Promise.all(artwork.byPhase[phase].map(loadImage)).then(async symbols =>
            symbols.some(Boolean) || !artwork.fallback ? symbols : [await loadImage(artwork.fallback)]);
        const [base, heading, action, symbols] = await Promise.all([
            ...artwork.chrome.map(url => url ? loadImage(url) : null), phaseImages
        ]);
        // The provider can finish or the originating screen can close while artwork is loading.
        if (expected !== revision) return;
        if (!owner()) {
            dismiss();
            return;
        }

        for (const [node, image] of [[dialog, base], [title, heading], [close, action]]) {
            node.classList.toggle("feedback-art-fallback", !image);
            node.classList.toggle("feedback-art-sliced", Boolean(image));
            if (image && image.parentNode !== node) node.prepend(image);
        }
        if (phase === "loading" && symbols.length>1 && symbols[0] && symbols[1]) symbols[0].classList.add("feedback-art-inset");
        icon.replaceChildren(...symbols.filter(Boolean).reverse());

        const locale = window.HarvestG4.activeLocale();
        const strings = words[locale] || window.HarvestExtraLocales?.ad[locale] || words.en;
        const loading = phase === "loading";
        dialog.lang = locale;
        dialog.dir = window.HarvestG4I18n?.direction(locale) || (locale === "ur" ? "rtl" : "ltr");
        dialog.dataset.placement = placement;
        dialog.dataset.status = phase;
        dialog.dataset.input = inputMode;
        dialog.setAttribute("aria-busy", String(loading));
        titleText.textContent = strings[0];
        message.textContent = strings[messageIndex[phase] || 7];
        closeText.textContent = strings[8];
        close.hidden = loading;
        if (!region.isConnected) document.body.appendChild(region);
        if (!dialog.open) dialog.showModal();
        if (!loading) close.focus();
    }

    async function request(manager, placement, owner, grant) {
        const gate = window.HarvestG4;
        if (active || manager.adActive || !gate || !owner()) return;
        const availability = gate.adAvailability("rewarded");
        if (availability !== "available") {
            await render(placement, availability === "offline" ? "offline" : "unavailable", owner);
            return;
        }

        const app = manager.app;
        const sound = app.systems.sound;
        const volume = sound.volume;
        const timeScale = app.timeScale;
        const wasPlaying = manager.gameplay;
        active = true;
        manager.adActive = true;
        app.timeScale = 0;
        sound.volume = 0;
        if (wasPlaying) manager.gameplayStop();

        let result;
        try {
            void render(placement, "loading", owner);
            result = await gate.requestAd("rewarded", placement);
        } catch (error) {
            result = { status: "error" };
        } finally {
            active = false;
            if (window.AdsManager?.instance === manager) {
                manager.adActive = false;
                if (app.timeScale === 0) app.timeScale = timeScale;
                if (sound.volume === 0) sound.volume = volume;
                if (wasPlaying && owner()) manager.gameplayStart();
            }
        }

        if (!owner() || window.AdsManager?.instance !== manager) {
            dismiss();
            return;
        }
        if (result.status === "earned") {
            dismiss();
            grant?.(true);
        } else {
            await render(placement, Object.hasOwn(messageIndex, result.status) ? result.status : "unavailable", owner);
        }
    }

    window.HarvestAdUi = Object.freeze({ request });
})();

