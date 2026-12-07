/*
 * harvest-g4-i18n.js — pure lookup interface over harvest-g4-strings.js.
 *
 * Side-effect free by construction: this file never touches the DOM, storage,
 * timers, the network, or any global other than its own namespace, and it never
 * mutates its inputs. Every function is a pure function of its arguments plus
 * the frozen data table, which is what makes it safe for the operations module
 * (reward ledger, ad policy and host interface are none of its business) and
 * testable in Node without a browser.
 *
 * Load order: harvest-g4-strings.js, then this file. If the data file is absent
 * the interface still loads and every lookup falls back to the key name, so a
 * missing script tag cannot break the panel.
 *
 * Public API (window.HarvestG4I18n, or module.exports in Node)
 *   locales()                    market-ordered locale list
 *   normalize(tag)               "tl"/"fil-PH" -> "fil"; unknown -> null
 *   resolve(tag)                 normalize(tag) || FALLBACK
 *   direction(locale)            "ltr" | "rtl"
 *   name(locale)                 endonym for a language selector
 *   keys()                       the key table the operations module uses
 *   has(locale, key)             exact presence, no fallback
 *   lookup(locale, key, vars)    translated string, English fallback, {token} fill
 *   format(template, vars)       pure {token} interpolation
 *   coverage()                   per locale: present / missing keys
 *   placeholderAudit()           per key: token sets, and whether they match
 *   data                         the frozen source table (reference only)
 */
(function (root, factory) {
    "use strict";
    const data = (root && root.HarvestG4Strings) ||
        (typeof require === "function" ? safeRequire() : null);
    const api = factory(data);
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.HarvestG4I18n = api;

    function safeRequire() {
        try { return require("./harvest-g4-strings.js"); }
        catch (error) { return null; }
    }
})(typeof globalThis !== "undefined" ? globalThis : this, function (data) {
    "use strict";

    const FALLBACK = (data && data.fallback) || "en";
    const LOCALES = (data && data.locales) ? data.locales.slice() : [FALLBACK];
    const ALIASES = (data && data.aliases) || {};
    const STRINGS = (data && data.strings) || {};
    const DECLARED_PLACEHOLDERS = (data && data.placeholders) || {};

    const TOKEN = /\{(\w+)\}/g;

    function normalize(value) {
        if (typeof value !== "string") return null;
        const trimmed = value.trim().toLowerCase();
        // An exact regional tag listed in the alias table wins first, then the
        // base language, so "fil-PH" and "fil_ph" both resolve to "fil".
        const exact = Object.prototype.hasOwnProperty.call(ALIASES, trimmed) ? ALIASES[trimmed] : null;
        const base = trimmed.split(/[-_]/)[0];
        const candidate = exact || (Object.prototype.hasOwnProperty.call(ALIASES, base) ? ALIASES[base] : base);
        return LOCALES.indexOf(candidate) !== -1 ? candidate : null;
    }

    function resolve(value) {
        return normalize(value) || FALLBACK;
    }

    function localeTable(locale) {
        const key = normalize(locale) || FALLBACK;
        return STRINGS[key] || {};
    }

    function locales() {
        return LOCALES.slice();
    }

    function direction(locale) {
        const table = localeTable(locale);
        return table.direction === "rtl" ? "rtl" : "ltr";
    }

    function name(locale) {
        const key = normalize(locale) || FALLBACK;
        const table = localeTable(key);
        return typeof table.name === "string" && table.name ? table.name : key;
    }

    function keys() {
        const english = STRINGS[FALLBACK] || {};
        return Object.keys(english);
    }

    function has(locale, key) {
        const table = localeTable(locale);
        return typeof table[key] === "string" && table[key] !== "";
    }

    function format(template, vars) {
        if (typeof template !== "string") return template;
        if (!vars || typeof vars !== "object") return template;
        return template.replace(TOKEN, (match, token) => {
            if (!Object.prototype.hasOwnProperty.call(vars, token)) return match; // leave it visible
            const value = vars[token];
            if (value === null || value === undefined) return match;
            return typeof value === "string" ? value : String(value);
        });
    }

    /* English fallback is constructive: a missing locale entry, a missing key or
     * an unknown locale all end at the English string, and only a key that English
     * does not define either is returned verbatim so the gap is visible. */
    function lookup(locale, key, vars) {
        if (typeof key !== "string" || !key) return "";
        const requested = localeTable(locale);
        const english = STRINGS[FALLBACK] || {};
        const value = typeof requested[key] === "string" && requested[key] !== ""
            ? requested[key]
            : (typeof english[key] === "string" ? english[key] : key);
        return format(value, vars);
    }

    function coverage() {
        const table = keys();
        const report = {};
        for (const locale of LOCALES) {
            const present = table.filter((key) => has(locale, key));
            report[locale] = {
                present: present.length,
                total: table.length,
                missing: table.filter((key) => !has(locale, key))
            };
        }
        return report;
    }

    function tokensOf(value) {
        const found = [];
        if (typeof value !== "string") return found;
        let match;
        TOKEN.lastIndex = 0;
        while ((match = TOKEN.exec(value)) !== null) found.push(match[1]);
        return [...new Set(found)].sort();
    }

    /* A translation that drops or renames a placeholder is a classic localization
     * defect, so this compares every locale's token set against English and
     * against the declared set. */
    function placeholderAudit() {
        const english = STRINGS[FALLBACK] || {};
        return keys().map((key) => {
            const expected = tokensOf(english[key]);
            const perLocale = {};
            let ok = true;
            for (const locale of LOCALES) {
                const tokens = tokensOf(localeTable(locale)[key]);
                perLocale[locale] = tokens;
                if (tokens.join(",") !== expected.join(",")) ok = false;
            }
            const declared = DECLARED_PLACEHOLDERS[key];
            if (declared && declared.slice().sort().join(",") !== expected.join(",")) ok = false;
            return { key, expected, declared: declared || [], perLocale, ok };
        });
    }

    return Object.freeze({
        fallback: FALLBACK,
        locales,
        normalize,
        resolve,
        direction,
        name,
        keys,
        has,
        lookup,
        format,
        coverage,
        placeholderAudit,
        data: data || null
    });
});
