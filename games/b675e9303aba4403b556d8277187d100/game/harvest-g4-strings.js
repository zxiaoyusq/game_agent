/*
 * harvest-g4-strings.js — data only. No logic, no side effects beyond defining
 * one frozen global.
 *
 * Language table for the operations panel (game/harvest-g4.js: the daily gift
 * dialog, its entry button, the language selector and the status lines).
 *
 * Why it is separate: the operations module owns the reward ledger, the ad
 * policy and the host interface, and this branch must not touch any of them.
 * Making the panel's copy an independent data file lets every language be added
 * and reviewed without reopening that module.
 *
 * COMPATIBILITY CONTRACT
 *   The en / fr / ur blocks are copied VERBATIM from the translations literal in
 *   game/harvest-g4.js (line 10). They must stay byte-identical, so that adopting
 *   this table cannot change the panel for languages that already ship.
 *   checks/tools/audit-g4-bridge.cjs enforces that by reading both sources.
 *
 * KEYS — exactly the 15 keys the operations module uses today:
 *   name, direction, title, close, claim, available, claimed, received,
 *   loading, unavailable, clock, language, total, amount, days, labelReceived, labelClaimed
 *
 * `direction` and `name` are metadata (text direction, endonym for the selector).
 * `{token}` placeholders are supported by the lookup interface and declared in
 * `placeholders`; none of the current strings uses one.
 *
 * Loadable in a browser (defines window.HarvestG4Strings) and in Node
 * (module.exports), so the same data can be audited without a browser.
 */
(function (root, factory) {
    "use strict";
    const data = factory();
    if (typeof module === "object" && module.exports) module.exports = data;
    if (root) root.HarvestG4Strings = data;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";
    const extra = globalThis.HarvestExtraLocales;
    return Object.freeze({
        version: 1,
        fallback: "en",

        // Market order, same as the canvas layer: Nigeria, Pakistan, Côte
        // d'Ivoire, Philippines, India, Bangladesh.
        locales: Object.freeze(["en", "ur", "fr", "fil", "hi", "bn", ...(extra?.locales || [])]),

        // Tags a host may send that mean the same language.
        aliases: Object.freeze({ tl: "fil", tgl: "fil", fil: "fil", "fil-ph": "fil", "tl-ph": "fil", ...extra?.aliases }),

        // key -> expected placeholder names. Empty today; the audit fails if a
        // string uses a token that is not declared here or that is missing from
        // any locale's version of the same string.
        placeholders: Object.freeze({}),

        strings: Object.freeze({
            /* --- en / fr / ur: copied verbatim from game/harvest-g4.js -------
             * (translations literal at line 10; enforced byte-identical by the
             *  audit, so adopting this table cannot change a shipping locale) */
            en: Object.freeze({
                "name": "English",
                "direction": "ltr",
                "title": "Daily gift",
                "close": "Close",
                "claim": "Claim gift",
                "labelReceived": "Received",
                "labelClaimed": "Claimed",
                "available": "Your daily gift is ready.",
                "claimed": "You’ve claimed today’s gift.",
                "received": "Daily gift collected.",
                "loading": "Checking your gift…",
                "unavailable": "Gift storage is unavailable.",
                "clock": "Check your device’s date to claim the next gift.",
                "language": "Language",
                "total": "Gift stamps",
                "amount": "Today’s gift",
                "days": "Consecutive days"
            }),
            fr: Object.freeze({
                "name": "Français",
                "direction": "ltr",
                "title": "Cadeau du jour",
                "close": "Fermer",
                "claim": "Recevoir le cadeau",
                "labelReceived": "Reçu",
                "labelClaimed": "Déjà reçu",
                "available": "Votre cadeau du jour est prêt.",
                "claimed": "Vous avez reçu votre cadeau du jour.",
                "received": "Cadeau du jour reçu.",
                "loading": "Vérification du cadeau…",
                "unavailable": "Le stockage des cadeaux est indisponible.",
                "clock": "Vérifiez la date de votre appareil pour recevoir le prochain cadeau.",
                "language": "Langue",
                "total": "Tampons cadeaux",
                "amount": "Cadeau du jour",
                "days": "Jours consécutifs"
            }),
            ur: Object.freeze({
                "name": "اردو",
                "direction": "rtl",
                "title": "روزانہ کا تحفہ",
                "close": "بند کریں",
                "claim": "تحفہ حاصل کریں",
                "labelReceived": "مل گیا",
                "labelClaimed": "مل چکا ہے",
                "available": "آپ کا روزانہ کا تحفہ تیار ہے۔",
                "claimed": "آپ آج کا تحفہ وصول کر چکے ہیں۔",
                "received": "روزانہ کا تحفہ وصول ہو گیا۔",
                "loading": "تحفہ چیک ہو رہا ہے…",
                "unavailable": "تحفے کا ریکارڈ دستیاب نہیں ہے۔",
                "clock": "اگلا تحفہ وصول کرنے کے لیے اپنے آلے کی تاریخ چیک کریں۔",
                "language": "زبان",
                "total": "تحفے کی مہریں",
                "amount": "آج کا تحفہ",
                "days": "مسلسل دن"
            }),

            /* --- new in this round ------------------------------------------ */
            fil: Object.freeze({
                "name": "Filipino",
                "direction": "ltr",
                "title": "Araw-araw na regalo",
                "close": "Isara",
                "claim": "Kunin ang regalo",
                "labelReceived": "Nakuha",
                "labelClaimed": "Nakuha na",
                "available": "Handa na ang regalo mo ngayong araw.",
                "claimed": "Nakuha mo na ang regalo ngayong araw.",
                "received": "Nakuha ang araw-araw na regalo.",
                "loading": "Sinusuri ang regalo mo…",
                "unavailable": "Hindi available ang imbakan ng regalo.",
                "clock": "Tingnan ang petsa ng iyong device para makuha ang susunod na regalo.",
                "language": "Wika",
                "total": "Mga selyo ng regalo",
                "amount": "Regalo ngayong araw",
                "days": "Sunod-sunod na araw"
            }),
            hi: Object.freeze({
                "name": "हिन्दी",
                "direction": "ltr",
                "title": "रोज़ का तोहफ़ा",
                "close": "बंद करें",
                "claim": "तोहफ़ा लें",
                "labelReceived": "मिल गया",
                "labelClaimed": "ले चुके हैं",
                "available": "आपका रोज़ का तोहफ़ा तैयार है।",
                "claimed": "आपने आज का तोहफ़ा ले लिया है।",
                "received": "रोज़ का तोहफ़ा मिल गया।",
                "loading": "आपका तोहफ़ा जाँचा जा रहा है…",
                "unavailable": "तोहफ़े का रिकॉर्ड उपलब्ध नहीं है।",
                "clock": "अगला तोहफ़ा लेने के लिए अपने डिवाइस की तारीख़ देखें।",
                "language": "भाषा",
                "total": "तोहफ़े की मोहरें",
                "amount": "आज का तोहफ़ा",
                "days": "लगातार दिन"
            }),
            bn: Object.freeze({
                "name": "বাংলা",
                "direction": "ltr",
                "title": "প্রতিদিনের উপহার",
                "close": "বন্ধ করুন",
                "claim": "উপহার নিন",
                "labelReceived": "পেয়েছেন",
                "labelClaimed": "আগেই পেয়েছেন",
                "available": "আপনার প্রতিদিনের উপহার প্রস্তুত।",
                "claimed": "আপনি আজকের উপহার নিয়ে নিয়েছেন।",
                "received": "প্রতিদিনের উপহার পাওয়া গেছে।",
                "loading": "আপনার উপহার যাচাই করা হচ্ছে…",
                "unavailable": "উপহারের রেকর্ড পাওয়া যাচ্ছে না।",
                "clock": "পরের উপহার নিতে আপনার ডিভাইসের তারিখ দেখুন।",
                "language": "ভাষা",
                "total": "উপহারের সিল",
                "amount": "আজকের উপহার",
                "days": "টানা দিন"
            }),
            ...extra?.gift
        })
    });
});
