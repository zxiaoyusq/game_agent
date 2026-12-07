/*
 * harvest-l10n.js — locale layer for the native PlayCanvas controls of
 * Harvest Simulator 93047.
 *
 * Text data lives in harvest-l10n-strings.js (loaded first). This file is the
 * engine only: locale resolution, the canvas/overlay decision, the sweep that
 * keeps controls translated, and the diagnostics a reviewer or test needs.
 *
 * Scope and guarantees
 *   - Reads the authoritative locale from the operations locale API
 *     (`window.HarvestG4.activeLocale`) for the locales that module can
 *     represent. The current operations bridge supports all six languages.
 *     HarvestG4 is only read or called through its public API.
 *   - Rewrites only curated user-interface strings on `pc.ElementComponent`s.
 *     Gameplay entities, physics, economy, saves and controls are untouched.
 *   - The packaged display font carries exactly 95 glyphs, codepoints 32..126
 *     (ASCII only). A localized string outside that range is NOT written into
 *     the canvas text — it would silently drop glyphs. Those strings are drawn
 *     by a DOM overlay anchored to the real control rectangle, so the platform
 *     text engine handles diacritics, Arabic shaping, Devanagari and Bengali
 *     conjuncts, and RTL.
 *   - English is the fallback for every unknown locale and every missing entry.
 *
 * Locale sources, in resolution order
 *   1. host       — the managed AHA locale from HarvestG4.
 *   2. injection  — standalone diagnostics from HarvestL10n.injectLocale()
 *                   or HarvestG4's top-level loopback ?l10n= preview.
 *   3. stored     — this module's own key, when it holds a locale the operations
 *                   module cannot represent (fil/hi/bn).
 *   4. operations — HarvestG4.activeLocale(), including the standalone panel choice.
 *   5. stored     — this module's own key.
 *   6. navigator  — the browser language.
 *   7. en         — final fallback.
 *
 * Public API (window.HarvestL10n)
 *   activeLocale() / localeSource() / direction() / fontStack()
 *   setLocale(tag)      persist + delegate to HarvestG4 when it supports the tag
 *   injectLocale(tag)   QA lane, in-memory only
 *   clearInjection()
 *   translate(src) / refresh() / coverage() / report() / locales()
 */
(function () {
    "use strict";
    if (window.HarvestL10n) return;

    const STORAGE_KEY = "harvest-93047-l10n-v1";
    const G4_LANGUAGE_KEY = "harvest-93047-g4-v1:language";
    const FALLBACK = "en";

    const data = window.HarvestL10nStrings || null;
    const STRINGS = (data && data.strings) || {};
    const LOCALES = (data && data.locales) || ["en"];
    const ALIASES = (data && data.aliases) || {};
    const RTL = (data && data.rtl) || [];
    const HOST_LOCALES = (data && data.hostLocales) || ["en"];
    const LEVEL_PREFIX = (data && data.levelPrefix) || {};
    const FONT_STACK = (data && data.fontStack) || { latin: "system-ui,sans-serif" };
    const SCRIPT_LOCALE = (data && data.scriptLocale) || {};

    /* ------------------------------------------------------------------ */
    /* locale resolution                                                    */
    /* ------------------------------------------------------------------ */

    function normalizeLocale(value) {
        if (typeof value !== "string") return null;
        const base = value.trim().toLowerCase().split(/[-_]/)[0];
        const resolved = ALIASES[base] || base;
        return LOCALES.includes(resolved) ? resolved : null;
    }

    function readStored(key) {
        try { return normalizeLocale(localStorage.getItem(key)); }
        catch (error) { return null; }
    }

    function writeStored(key, value) {
        try { localStorage.setItem(key, value); } catch (error) { /* session only */ }
    }

    /* Locales the operations module can represent. When its language bridge
     * (harvest-g4-i18n.js) is present the panel speaks every locale the bridge
     * defines, so the host's choice must win for those too. Without the bridge the
     * panel only knows en/fr/ur, and a locale it cannot represent stays with this
     * module instead of being collapsed by it. */
    let bridgeLocalesCache = null;
    function hostLocales() {
        if (bridgeLocalesCache) return bridgeLocalesCache;
        const bridge = window.HarvestG4I18n;
        if (bridge && typeof bridge.locales === "function") {
            try {
                const list = bridge.locales();
                if (Array.isArray(list) && list.length) {
                    bridgeLocalesCache = list.slice();
                    return bridgeLocalesCache;
                }
            } catch (error) { /* fall through to the static set */ }
        }
        return HOST_LOCALES;
    }

    /* HarvestG4 owns the locale for the tags it can represent. Read-only. */
    function g4Locale() {
        try {
            const api = window.HarvestG4;
            if (!api || typeof api.activeLocale !== "function") return null;
            const normalized = normalizeLocale(api.activeLocale());
            if (normalized && hostLocales().includes(normalized)) return normalized;
            return null;
        } catch (error) { return null; }
    }

    let injectedLocale = null;

    function localeSource() {
        const api = window.HarvestG4;
        if (api?.isHostLocaleManaged?.()) return "host";
        // The QA injection lane and a real in-game pick are DIFFERENT lanes and must be
        // reported separately, or evidence cannot say whether the host, the player or QA
        // set the language. They used to share the "injected" label.
        if (injectedLocale) return "injected";
        if (api?.isStandaloneLocalePreview?.()) return "standalone";
        const stored = readStored(STORAGE_KEY);
        const host = g4Locale();
        if (host && (stored === null || hostLocales().includes(stored))) return "host";
        if (stored) return "stored";
        if (host) return "host";
        if (readStored(G4_LANGUAGE_KEY)) return "stored";
        if (normalizeLocale(navigator.language)) return "navigator";
        return "default";
    }

    function activeLocale() {
        const api = window.HarvestG4;
        if (api?.isHostLocaleManaged?.()) return g4Locale() || FALLBACK;
        if (injectedLocale) return injectedLocale;
        if (api?.isStandaloneLocalePreview?.()) return g4Locale() || FALLBACK;
        const stored = readStored(STORAGE_KEY);
        const host = g4Locale();
        if (host && (stored === null || hostLocales().includes(stored))) return host;
        if (stored) return stored;
        if (host) return host;
        return readStored(G4_LANGUAGE_KEY) || normalizeLocale(navigator.language) || FALLBACK;
    }

    function direction() {
        return RTL.includes(activeLocale()) ? "rtl" : "ltr";
    }

    function fontStack() {
        const locale = activeLocale();
        const script = SCRIPT_LOCALE[locale] || "latin";
        return FONT_STACK[script] || FONT_STACK.latin;
    }

    function translate(source) {
        if (typeof source !== "string" || !source) return source;
        const locale = activeLocale();
        const entry = STRINGS[source];
        if (entry && entry[locale]) return entry[locale];
        const level = /^lvl\s*(\d+)$/.exec(source);
        const prefix = locale === FALLBACK ? "Lv " : LEVEL_PREFIX[locale];
        if (level && prefix) return prefix + level[1];
        return source; // English fallback, by construction.
    }

    /* ------------------------------------------------------------------ */
    /* font coverage                                                        */
    /* ------------------------------------------------------------------ */

    function fontAlphabet(font) {
        const chars = font && font.data && font.data.chars;
        if (!chars) return null;
        return Object.keys(chars).map((key) => Number(chars[key].id ?? key));
    }

    // The three styled native dialogs share one small offline bitmap atlas.
    // Only known Latin glyphs are built here. The existing locale overlay
    // continues to handle full-script shaping for Indic and RTL text.
    const modalFontByApp = new WeakMap();
    let modalFontUnavailable = false;
    function styleModalText(element) {
        const application = app();
        if (!element || !application || modalFontUnavailable || !window.pc?.CanvasFont) return;
        let font = modalFontByApp.get(application);
        if (!font) {
            try {
                font = new pc.CanvasFont(application, {
                    fontName: "system-ui", fontWeight: "700", fontSize: 48,
                    width: 640, height: 512, padding: 2
                });
                const latin = " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?:'’-+%/()";
                const accented = Object.values(STRINGS).flatMap(forms => [forms.fr, forms.fil])
                    .filter(Boolean).join("").match(/[À-ɏ]/g) || [];
                font.createTextures(latin + accented.join(""));
                modalFontByApp.set(application,font);
                application.once("destroy", () => font.destroy());
            } catch (error) {
                font?.destroy();
                modalFontUnavailable = true;
                return;
            }
        }
        if (element.font !== font) {
            element.fontAsset = null;
            element.font = font;
        }
    }

    let alphabetCache = null;
    function cachedAlphabet() {
        if (alphabetCache) return alphabetCache;
        const element = firstTextElement();
        const font = element && (element.font || element._font);
        const alphabet = fontAlphabet(font);
        if (!alphabet) return null;
        alphabetCache = new Set(alphabet);
        return alphabetCache;
    }

    function renderableByFont(text, element) {
        if (typeof text !== "string") return true;
        const shared = modalFontByApp.get(app());
        if (shared && element.font === shared) {
            return Array.from(text).every(char => char === " " || !!shared.data.chars[char]);
        }
        const alphabet = cachedAlphabet();
        if (!alphabet) return false;
        for (const character of text) {
            const code = character.codePointAt(0);
            if (code === 32) continue;
            if (!alphabet.has(code)) return false;
        }
        return true;
    }

    /* ------------------------------------------------------------------ */
    /* discovery                                                            */
    /* ------------------------------------------------------------------ */

    function app() {
        return window.pc && window.pc.Application && window.pc.Application.getApplication();
    }

    // `entity.enabled` in PlayCanvas returns `_enabled && _enabledInHierarchy`
    // (there is no public `enabledInHierarchy` in build 1.77), so this is already
    // hierarchy-aware: controls inside a closed panel are skipped.
    function isActive(element) {
        return !!(element && element.enabled !== false && element.entity && element.entity.enabled !== false);
    }

    function allTextElements() {
        const application = app();
        if (!application || !application.root || typeof application.root.findComponents !== "function") return [];
        return application.root.findComponents("element").filter(isActive);
    }

    function firstTextElement() {
        for (const element of allTextElements()) {
            if (element.font || element._font) return element;
        }
        return null;
    }

    /* ------------------------------------------------------------------ */
    /* overlay layer                                                        */
    /* ------------------------------------------------------------------ */

    let overlayRoot = null;
    const overlays = new Map(); // pc.ElementComponent -> { box, span, text, signature, fontSize, overflowPx }

    function ensureOverlayRoot() {
        if (overlayRoot && overlayRoot.isConnected) return overlayRoot;
        overlayRoot = document.createElement("div");
        overlayRoot.className = "harvest-l10n-layer";
        overlayRoot.style.cssText = [
            "position:fixed", "inset:0", "pointer-events:none", "overflow:hidden", "z-index:12"
        ].join(";");
        document.body.append(overlayRoot);
        return overlayRoot;
    }

    function overlayFor(element) {
        let entry = overlays.get(element);
        if (entry) return entry;
        const box = document.createElement("div");
        const span = document.createElement("span");
        box.className = "harvest-l10n-box";
        span.className = "harvest-l10n-text";
        box.style.cssText = [
            "position:absolute", "display:flex", "align-items:center", "white-space:nowrap",
            "pointer-events:none", "font-weight:700", "letter-spacing:0.2px",
            "text-shadow:0 1px 0 rgba(0,0,0,0.32)"
        ].join(";");
        // display:block so getBoundingClientRect reports the LINE box (line-height
        // based) instead of the font's inline box. Indic and Arabic faces have tall
        // ascent/descent metrics, which would otherwise look like vertical overflow.
        span.style.cssText = "display:block;line-height:1.05;white-space:nowrap;";
        box.append(span);
        ensureOverlayRoot().append(box);
        const path = element.entity.getPath();
        const hud = /^Root\/(?:2D Screen|Hud|HudLandscape)\//.test(path);
        entry = { box, span, text: null, signature: "", fontSize: 0, baseFontSize: 0, overflowPx: 0, hud };
        overlays.set(element, entry);
        return entry;
    }

    function dropOverlay(element) {
        const entry = overlays.get(element);
        if (!entry) return;
        entry.box.remove();
        overlays.delete(element);
    }

    function canvasRect(element) {
        const corners = element.screenCorners;
        if (!corners || corners.length < 4) return null;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const corner of corners) {
            if (!corner || !Number.isFinite(corner.x) || !Number.isFinite(corner.y)) return null;
            minX = Math.min(minX, corner.x);
            maxX = Math.max(maxX, corner.x);
            minY = Math.min(minY, corner.y);
            maxY = Math.max(maxY, corner.y);
        }
        if (!(maxX > minX) || !(maxY > minY)) return null;
        const canvas = app().graphicsDevice.canvas;
        const rect = canvas.getBoundingClientRect();
        const scaleX = rect.width / canvas.width;
        const scaleY = rect.height / canvas.height;
        const projectedHeight = (maxY - minY) * scaleY;
        const localHeight = element.calculatedHeight || element.height;
        return {
            left: rect.left + minX * scaleX,
            top: rect.top + (canvas.height - maxY) * scaleY,
            width: (maxX - minX) * scaleX,
            height: projectedHeight,
            scale: localHeight > 0 ? projectedHeight / localHeight : scaleY
        };
    }

    function colorOf(element) {
        const color = element.color;
        if (!color) return { color: "#fff", opacity: 1 };
        return {
            color: `rgb(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)})`,
            opacity: typeof element.opacity === "number" ? element.opacity : 1
        };
    }

    // Mirror horizontal alignment for RTL: a left-aligned field becomes a
    // right-aligned field, a centred field stays centred.
    function justifyFor(element) {
        const alignment = element.alignment ? element.alignment.x : 0.5;
        const rtl = direction() === "rtl";
        if (Math.abs(alignment - 0.5) < 0.01) return "center";
        const leadingEdge = alignment < 0.5;
        return (leadingEdge !== rtl) ? "flex-start" : "flex-end";
    }

    // Smallest font size the overlay will shrink to before accepting overflow.
    // Wrapped text gets a lower floor: a multi-line block in a tall control stays
    // readable well below the single-line limit.
    const SHRINK_FLOOR = 0.5;
    const WRAP_FLOOR = 0.4;
    // The engine sizes a text control's box to roughly 0.72 em of its font. A
    // single overlay line must match that, or every Indic string reports vertical
    // overflow purely because its line box is taller than the original. Multi-line
    // blocks keep a normal line height so the lines do not collide.
    const LINE_HEIGHT_SINGLE = 0.72;
    const LINE_HEIGHT_WRAPPED = 1.05;

    function textAlignFor(element) {
        const alignment = element.alignment ? element.alignment.x : 0.5;
        const rtl = direction() === "rtl";
        if (Math.abs(alignment - 0.5) < 0.01) return "center";
        const leadingEdge = alignment < 0.5;
        return (leadingEdge !== rtl) ? "left" : "right";
    }

    function clipInsets(element, rect) {
        let left = rect.left, top = rect.top;
        let right = left + rect.width, bottom = top + rect.height;
        for (let parent = element.entity.parent; parent; parent = parent.parent) {
            if (!parent.element?.mask) continue;
            const mask = canvasRect(parent.element);
            if (!mask) continue;
            left = Math.max(left, mask.left);
            top = Math.max(top, mask.top);
            right = Math.min(right, mask.left + mask.width);
            bottom = Math.min(bottom, mask.top + mask.height);
        }
        if (right <= left || bottom <= top) return null;
        return [top - rect.top, rect.left + rect.width - right, rect.top + rect.height - bottom, left - rect.left];
    }

    function setHudModalBounds(bounds) {
        // Text overlaid in the DOM must obey the native panel's draw order.
        for (const entry of overlays.values()) {
            if (!entry.hud) continue;
            const rect = entry.rect;
            const covered = Boolean(rect && bounds.some(part =>
                rect.left < part.right && rect.left + rect.width > part.left &&
                rect.top < part.bottom && rect.top + rect.height > part.top));
            if (covered === entry.coveredByNativeDialog) continue;
            entry.coveredByNativeDialog = covered;
            entry.box.style.visibility = covered ? "hidden" : "";
        }
    }

    function layoutOverlay(element, entry) {
        const rect = canvasRect(element);
        const insets = rect ? clipInsets(element, rect) : null;
        if (!insets) {
            entry.rect = null;
            entry.box.style.display = "none";
            return;
        }
        // Occlusion uses the rectangle that survives the native scroll mask.
        const [topClip, rightClip, bottomClip, leftClip] = insets;
        entry.rect = {
            left: rect.left + leftClip,
            top: rect.top + topClip,
            width: rect.width - leftClip - rightClip,
            height: rect.height - topClip - bottomClip,
        };
        const clip = insets.some(value => value > 0.01)
            ? `inset(${insets.map(value => value.toFixed(2) + "px").join(" ")})`
            : "none";
        const base = Math.max(6, (element.fontSize || 16) * rect.scale);
        const { color, opacity } = colorOf(element);
        const signature = [
            entry.text, Math.round(rect.left), Math.round(rect.top),
            Math.round(rect.width), Math.round(rect.height), base.toFixed(1), color, opacity,
            activeLocale(), clip
        ].join("|");
        if (signature === entry.signature) { entry.box.style.display = "flex"; return; }
        entry.signature = signature;

        entry.box.style.display = "flex";
        entry.box.style.clipPath = clip;
        entry.box.style.left = `${rect.left}px`;
        entry.box.style.top = `${rect.top}px`;
        entry.box.style.width = `${rect.width}px`;
        entry.box.style.height = `${rect.height}px`;
        entry.box.style.justifyContent = justifyFor(element);
        entry.box.style.color = color;
        entry.box.style.opacity = String(opacity);
        entry.box.style.fontFamily = fontStack();
        entry.span.textContent = entry.text;
        entry.span.setAttribute("lang", activeLocale());
        entry.span.setAttribute("dir", direction());
        entry.baseFontSize = base;

        const measure = (size, wrap) => {
            entry.span.style.fontSize = `${size}px`;
            entry.span.style.lineHeight = String(wrap ? LINE_HEIGHT_WRAPPED : LINE_HEIGHT_SINGLE);
            entry.span.style.whiteSpace = wrap ? "normal" : "nowrap";
            entry.span.style.width = wrap ? "100%" : "auto";
            entry.span.style.textAlign = wrap ? textAlignFor(element) : "";
            const box = entry.span.getBoundingClientRect();
            return {
                size,
                overflowX: Math.max(0, box.width - rect.width),
                overflowY: Math.max(0, box.height - rect.height)
            };
        };

        const resetPopup = window.UpgradeScreen?.instance?.reset_progress_popup;
        const isResetTitle = resetPopup && element.entity.parent === resetPopup && element.wrapLines;

        // Reset questions have room for two lines. Try them at the authored size
        // before shrinking, while retaining the ordinary one-line fit elsewhere.
        let size = base;
        let best = measure(size, false);
        let wrapped = false;
        if (isResetTitle && best.overflowX > 0.5 && rect.height >= base * 1.4) {
            let candidate = measure(size, true);
            while (candidate.overflowY > 0.5 && size > base * WRAP_FLOOR) {
                size -= Math.max(0.5, base * 0.04);
                candidate = measure(size, true);
            }
            if (candidate.overflowX <= 0.5 && candidate.overflowY <= 0.5) {
                best = candidate;
                wrapped = true;
            } else {
                size = base;
                best = measure(size, false);
            }
        }

        if (!wrapped) {
            let guard = 40;
            while ((best.overflowX > 0.5 || best.overflowY > 0.5) && size > base * SHRINK_FLOOR && guard-- > 0) {
                size -= Math.max(0.5, base * 0.04);
                best = measure(size, false);
            }

            if (best.overflowX > 0.5 && rect.height >= size * 1.4) {
                let wrapSize = size;
                let candidate = measure(wrapSize, true);
                guard = 40;
                while (candidate.overflowY > 0.5 && wrapSize > base * WRAP_FLOOR && guard-- > 0) {
                    wrapSize -= Math.max(0.5, base * 0.04);
                    candidate = measure(wrapSize, true);
                }
                if (candidate.overflowX + candidate.overflowY < best.overflowX + best.overflowY) {
                    best = candidate;
                    wrapped = true;
                } else {
                    best = measure(size, false);
                }
            }
        }

        entry.fontSize = best.size;
        entry.wrapped = wrapped;
        entry.overflowPx = Math.round(best.overflowX * 100) / 100;
        entry.overflowY = Math.round(best.overflowY * 100) / 100;
    }

    /* ------------------------------------------------------------------ */
    /* sweep                                                                */
    /* ------------------------------------------------------------------ */

    const stats = { scanned: 0, canvasWrites: 0, overlayWrites: 0, restored: 0, reasserted: 0 };

    // Per element: the English source it was translated from, and the exact string
    // this module last put on the canvas ("" when the control is drawn by the
    // overlay). An iterable Map (pruned on every sweep) is needed because some
    // controls — the HUD capacity badge and the money counter — are rewritten by
    // gameplay scripts every frame, so a canvas swap has to be re-asserted.
    const records = new Map();

    function canvasText(element) {
        const raw = element.text;
        if (typeof raw === "string") return raw;
        return raw === undefined || raw === null ? "" : String(raw);
    }

    function localizeElement(element) {
        const shown = canvasText(element);
        const record = records.get(element);
        const ours = !!record && (shown === "" || shown === record.applied);
        const source = ours ? record.source : shown;

        if (!source) {
            records.delete(element);
            if (overlays.has(element)) dropOverlay(element);
            return;
        }

        const localized = translate(source);

        const usesModalFont = !!window.pc?.CanvasFont && element.font instanceof pc.CanvasFont;
        const fitsFont = localized === source && !usesModalFont || renderableByFont(localized, element);
        if (localized === source && fitsFont) {
            if (overlays.has(element)) dropOverlay(element);
            if (ours && shown !== source) { element.text = source; stats.restored += 1; }
            records.set(element, { source, applied: source });
            return;
        }

        if (fitsFont) {
            if (overlays.has(element)) dropOverlay(element);
            if (element.text !== localized) { element.text = localized; stats.canvasWrites += 1; }
            records.set(element, { source, applied: localized });
            return;
        }

        const overlay = overlayFor(element);
        overlay.text = localized;
        layoutOverlay(element, overlay);
        stats.overlayWrites += 1;
        if (element.text !== "") element.text = "";
        records.set(element, { source, applied: "" });
    }

    /* Per-frame upkeep for every recorded control. Returns true when a control's
     * canvas text changed into something unrecognised, which needs a full sweep.
     *
     * This is what keeps dynamic controls correct: Trunk writes the capacity
     * badge every frame, so a canvas translation there would be overwritten by
     * the English source on the very next frame unless it is re-asserted. */
    function upkeep() {
        let sweep = false;
        for (const [element, record] of [...records]) {
            const overlay = overlays.get(element) || null;
            const shown = canvasText(element);
            if (shown === record.applied) {
                if (overlay) {
                    try { layoutOverlay(element, overlay); }
                    catch (error) { overlay.box.style.display = "none"; }
                }
                continue;
            }
            if (shown === record.source) {
                // The game repainted its own string: re-assert ours.
                element.text = record.applied;
                stats.reasserted += 1;
                if (overlay) {
                    try { layoutOverlay(element, overlay); }
                    catch (error) { overlay.box.style.display = "none"; }
                }
                continue;
            }
            sweep = true;   // unknown change: let the sweep resolve it
        }
        return sweep;
    }

    function render() {
        if (!app()) return;
        stats.scanned = 0;
        stats.canvasWrites = 0;
        stats.overlayWrites = 0;
        stats.restored = 0;
        stats.reasserted = 0;
        const live = new Set();
        for (const element of allTextElements()) {
            live.add(element);
            stats.scanned += 1;
            try { localizeElement(element); }
            catch (error) { /* a single bad control must not stop the pass */ }
        }
        // Controls that are no longer live (a closed panel, or a destroyed prefab
        // entry) must be handed back to the game exactly as authored — otherwise a
        // control this module had blanked would come back empty — and their
        // records released.
        for (const [element, record] of [...records]) {
            if (live.has(element)) continue;
            const shown = canvasText(element);
            if (record.source && (shown === "" || shown === record.applied)) element.text = record.source;
            if (overlays.has(element)) dropOverlay(element);
            records.delete(element);
        }
        upkeep();
        reflectDocumentLanguage();
    }

    let lastLanguage = null;
    function reflectDocumentLanguage() {
        const locale = activeLocale();
        const dir = direction();
        if (lastLanguage === `${locale}|${dir}`) return;
        lastLanguage = `${locale}|${dir}`;
        const html = document.documentElement;
        if (html.getAttribute("lang") !== locale) html.setAttribute("lang", locale);
        if (html.getAttribute("dir") !== dir) html.setAttribute("dir", dir);
    }

    /* ------------------------------------------------------------------ */
    /* locale switching                                                     */
    /* ------------------------------------------------------------------ */

    function setLocale(value) {
        const api = window.HarvestG4;
        if (api?.isHostLocaleManaged?.()) return g4Locale() || FALLBACK;
        let locale = normalizeLocale(value) || FALLBACK;
        injectedLocale = null;
        if (hostLocales().includes(locale) && typeof api?.setStandaloneLocale === "function") {
            locale = api.setStandaloneLocale(locale);
        }
        if (!api?.isStandaloneLocalePreview?.()) writeStored(STORAGE_KEY, locale);
        render();
        return locale;
    }

    /* QA lane. In-memory only: never persisted, never reported as host. */
    function injectLocale(value) {
        if (window.HarvestG4?.isHostLocaleManaged?.()) return null;
        const locale = normalizeLocale(value);
        if (!locale) return null;
        injectedLocale = locale;
        render();
        return locale;
    }

    function clearInjection() {
        injectedLocale = null;
        render();
    }

    /* ------------------------------------------------------------------ */
    /* scheduling                                                           */
    /* ------------------------------------------------------------------ */

    const PANEL_HANDLES = [
        ["PlantScreen", "cont"], ["PlantScreen", "cont_landscape"], ["ShopScreen", "cont"],
        ["UpgradeScreen", "cont"], ["UpgradeScreen", "reset_progress_popup"], ["GrowScreen", "cont"]
    ];

    function panelSignature() {
        const parts = [];
        for (const [script, attribute] of PANEL_HANDLES) {
            const instance = window[script] && window[script].instance;
            const entity = instance && instance[attribute];
            parts.push(entity ? (entity.enabled ? "1" : "0") : "-");
        }
        return parts.join("");
    }

    let lastPanelSignature = null;
    let lastLocale = null;
    let lastSweep = 0;
    let frames = 0;

    function tick() {
        const application = app();
        if (!application) return;
        frames += 1;
        const locale = activeLocale();
        const panels = panelSignature();
        const now = performance.now();
        const changedUnder = upkeep();
        if (!changedUnder && locale === lastLocale && panels === lastPanelSignature && now - lastSweep <= 500) return;
        lastLocale = locale;
        lastPanelSignature = panels;
        lastSweep = now;
        render();
    }

    let attached = false;
    function attach() {
        const application = app();
        if (!application) {
            if (performance.now() - startedAt < 60000) setTimeout(attach, 150);
            return;
        }
        if (attached) return;
        attached = true;
        // PlayCanvas fires "postUpdate" on app.systems and fires "update" on the
        // application itself AFTER those systems ran and before the frame is
        // rendered. That is the ordering this pass needs.
        application.on("update", tick);
        render();
    }

    window.addEventListener("harvest-languagechange", () => {
        lastLocale = null;
        render();
    });

    window.addEventListener("storage", (event) => {
        if (event.key === G4_LANGUAGE_KEY || event.key === STORAGE_KEY) { lastLocale = null; render(); }
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) { lastLocale = null; render(); }
    });

    /* ------------------------------------------------------------------ */
    /* reporting                                                            */
    /* ------------------------------------------------------------------ */

    const COVERAGE_PROBES = {
        en: "PLANT CROP",
        fr: "ÉÈÊËÀÂÇÎÏÔÙÛÜŒéèêëàâçîïôùûüœ",
        ur: "اببپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنںوہھءیے",
        fil: "MAGTANIM ñÑ",
        hi: "अआइईउऊएऐओऔकखगघचछजझटठडढतथदधनपफबभमयरलवशषसह",
        bn: "অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহ"
    };

    function coverage() {
        const alphabet = cachedAlphabet();
        if (!alphabet) return { font: null, available: false };
        const report = {
            font: "LilitaOne-Regular (asset 239846389)",
            glyphs: alphabet.size,
            available: true,
            locales: {}
        };
        for (const [code, probe] of Object.entries(COVERAGE_PROBES)) {
            const unique = [...new Set([...probe])];
            const missing = unique.filter((character) => !alphabet.has(character.codePointAt(0)));
            report.locales[code] = { probe: unique.length, missing: missing.length, supported: missing.length === 0 };
        }
        return report;
    }

    function report() {
        const entries = [];
        for (const [element, entry] of overlays) {
            const record = records.get(element) || {};
            entries.push({
                path: element.entity ? element.entity.getPath() : "?",
                // getPath() is not unique across prefab instances (every cloned
                // seed entry has the same names), so expose the entity guid too.
                guid: element.entity && typeof element.entity.getGuid === "function"
                    ? element.entity.getGuid() : null,
                source: record.source === undefined ? null : record.source,
                rendered: entry.text,
                mode: "overlay",
                locale: activeLocale(),
                dir: direction(),
                // Safe-area audit: the font size actually used, the unshrunk base,
                // and how far the text still exceeds the original control box.
                fontSize: Math.round(entry.fontSize * 100) / 100,
                baseFontSize: Math.round(entry.baseFontSize * 100) / 100,
                shrinkRatio: entry.baseFontSize ? Math.round((entry.fontSize / entry.baseFontSize) * 1000) / 1000 : null,
                wrapped: entry.wrapped === true,
                overflowPx: Math.round(entry.overflowPx * 100) / 100,
                overflowY: Math.round((entry.overflowY || 0) * 100) / 100,
                clip: entry.box.style.clipPath || "none",
                coveredByNativeDialog: entry.coveredByNativeDialog === true,
                rect: entry.box.style.display === "none" || entry.coveredByNativeDialog ? null : {
                    left: Math.round(parseFloat(entry.box.style.left)),
                    top: Math.round(parseFloat(entry.box.style.top)),
                    width: Math.round(parseFloat(entry.box.style.width)),
                    height: Math.round(parseFloat(entry.box.style.height))
                }
            });
        }
        const source = localeSource();
        return {
            locale: activeLocale(),
            localeSource: source,
            injected: source === "injected",
            direction: direction(),
            fontStack: fontStack(),
            supportedLocales: LOCALES.slice(),
            hostLocales: hostLocales().slice(),
            g4Present: !!window.HarvestG4,
            // The operations language bridge widens what the panel can represent,
            // which widens what the host may legitimately choose.
            g4BridgePresent: !!(window.HarvestG4I18n && typeof window.HarvestG4I18n.locales === "function"),
            g4Managed: !!window.HarvestG4?.isHostLocaleManaged?.(),
            dictionary: {
                loaded: !!data,
                version: data ? data.version : null,
                entries: Object.keys(STRINGS).length,
                locales: LOCALES.slice()
            },
            overlays: entries,
            stats: { ...stats },
            coverage: coverage(),
            debug: {
                attached,
                g4Root: !!document.querySelector(".hg:not(.hg-task), .harvest-g4"),
                alphabetReady: !!alphabetCache,
                application: !!app(),
                frames,
                uptimeMs: Math.round(performance.now() - startedAt)
            }
        };
    }

    /* ------------------------------------------------------------------ */
    /* boot                                                                 */
    /* ------------------------------------------------------------------ */

    const startedAt = performance.now();
    attach();

    window.HarvestL10n = Object.freeze({
        activeLocale,
        localeSource,
        direction,
        fontStack,
        styleModalText,
        setHudModalBounds,
        translate,
        setLocale,
        injectLocale,
        clearInjection,
        refresh: render,
        coverage,
        report,
        locales: () => LOCALES.slice(),
        supportedLocales: Object.freeze(LOCALES.slice())
    });
})();
