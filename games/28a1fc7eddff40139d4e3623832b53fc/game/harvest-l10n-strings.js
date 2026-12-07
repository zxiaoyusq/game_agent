/*
 * harvest-l10n-strings.js — data only, no logic.
 *
 * Screen dictionary for the native PlayCanvas controls of Harvest Simulator
 * 93047. Kept separate from the engine (harvest-l10n.js) so translators can work
 * on text alone and so a language pack can be reviewed independently.
 *
 * KEY IS THE ENGLISH SOURCE STRING as the game writes it. English is the
 * constructive fallback: a locale without an entry renders the source string, so
 * `en` never needs an entry and a missing translation degrades to English
 * instead of blanking a control. Entries may include an approved English display label.
 *
 * Locale priority follows the approved market order:
 *   en  Nigeria / default        (source language, no entries needed)
 *   ur  Pakistan                 (Arabic script, RTL)
 *   fr  Côte d'Ivoire            (Latin + diacritics)
 *   fil Philippines              (Latin; "tl" is accepted as an alias)
 *   hi  India                    (Devanagari)
 *   bn  Bangladesh               (Bengali)
 *
 * Script notes
 *   - The packaged display font maps only codepoints 32..126, so anything
 *     outside ASCII is drawn by the overlay layer, never written into the canvas
 *     text (writing it would silently drop glyphs).
 *   - Filipino entries deliberately avoid diacritics so the common UI strings
 *     stay canvas-native; that is a reversible choice, not a limitation.
 */
(function () {
    "use strict";
    if (window.HarvestL10nStrings) return;

    const extra = window.HarvestExtraLocales;
    window.HarvestL10nStrings = Object.freeze({
        version: 1,

        // Locale order for a future language selector (approved market priority).
        locales: Object.freeze(["en", "ur", "fr", "fil", "hi", "bn", ...(extra?.locales || [])]),

        // Tags the host may send that mean the same language.
        aliases: Object.freeze({ tl: "fil", tgl: "fil", fil: "fil", "fil-ph": "fil", "tl-ph": "fil", ...extra?.aliases }),

        // Right-to-left locales.
        rtl: Object.freeze(["ur", ...(extra?.rtl || [])]),

        // Locales the operations module (harvest-g4.js) can represent today.
        // Anything outside this list must stay in this module and must not be
        // pushed through HarvestG4.setHostLocale(), which would collapse it.
        hostLocales: Object.freeze(["en", "fr", "ur"]),

        // Display font stack per script. Devanagari and Bengali need an Indic
        // stack; using the Latin stack would fall back to tofu on some devices.
        fontStack: Object.freeze({
            arabic: '"Noto Naskh Arabic","Segoe UI",Tahoma,"Arial",system-ui,sans-serif',
            indic: '"Nirmala UI","Noto Sans Devanagari","Noto Sans Bengali","Mangal","Vrinda","Segoe UI",system-ui,sans-serif',
            cjk: '"Noto Sans CJK SC","Microsoft YaHei","PingFang SC",system-ui,sans-serif',
            thai: '"Noto Sans Thai",Leelawadee,Tahoma,system-ui,sans-serif',
            cyrillic: '"Segoe UI",Roboto,system-ui,sans-serif',
            latin: '"Lilita One","Arial Black",Impact,"Segoe UI",system-ui,sans-serif'
        }),
        scriptLocale: Object.freeze({ ur: "arabic", hi: "indic", bn: "indic", ...extra?.scripts }),

        // UpgradeScreen writes "lvl" + level with no separator; the prefix is
        // localised and the number is appended as-is.
        levelPrefix: Object.freeze({ fr: "niv.", ur: "سطح ", fil: "lvl ", hi: "स्तर ", bn: "স্তর ", ...extra?.levels }),

        strings: Object.freeze(Object.fromEntries(Object.entries({
            /* ---------------- panel titles and captions ---------------- */
            "PLANT CROP": { en: "Plant a crop", fr: "Planter", ur: "فصل بوئیں", fil: "MAGTANIM", hi: "फसल बोएँ", bn: "ফসল রোপণ" },
            "SHOP SEEDS": { en: "Seed shop", fr: "Graines", ur: "بیج خریدیں", fil: "BUMILI NG BINHI", hi: "बीज खरीदें", bn: "বীজ কিনুন" },
            "UPGRADES": { en: "Upgrades", fr: "Améliorations", ur: "بہتری", fil: "MGA PAGBUTI", hi: "अपग्रेड", bn: "আপগ্রেড" },
            "SKINS": { en: "Skins", fr: "Apparences", ur: "ظاہری شکلیں", fil: "MGA ITSURA", hi: "रूप", bn: "রূপ" },
            "GROWING CROP": { en: "Growing crop", fr: "Culture en cours", ur: "فصل اُگ رہی ہے", fil: "TUMUTUBO", hi: "फसल बढ़ रही है", bn: "ফসল বাড়ছে" },
            "SPEED UP!": { en: "Speed up", fr: "Accélérer", ur: "تیز کریں!", fil: "BILISAN!", hi: "तेज़ करें!", bn: "দ্রুত করুন!" },
            "Plant": { fr: "Planter", ur: "بوئیں", fil: "Itanim", hi: "बोएँ", bn: "রোপণ" },
            "Are you sure you want to reset your progress?": {
                en: "Reset your progress?",
                fr: "Réinitialiser votre progression ?",
                ur: "کیا آپ واقعی اپنی پیش رفت ری سیٹ کرنا چاہتے ہیں؟",
                fil: "Sigurado ka bang gusto mong i-reset ang progreso mo?",
                hi: "क्या आप वाकई अपनी प्रगति रीसेट करना चाहते हैं?",
                bn: "আপনি কি সত্যিই আপনার অগ্রগতি রিসেট করতে চান?"
            },
            "Yes": { fr: "Oui", ur: "ہاں", fil: "Oo", hi: "हाँ", bn: "হ্যাঁ" },
            "No": { fr: "Non", ur: "نہیں", fil: "Hindi", hi: "नहीं", bn: "না" },
            "FULL": { fr: "PLEIN", ur: "بھرا ہوا", fil: "PUNO", hi: "भरा", bn: "ভরা" },

            /* ---------------- rarity names (GameManager.rarity) ---------------- */
            "Common": { fr: "Commun", ur: "عام", fil: "Karaniwan", hi: "सामान्य", bn: "সাধারণ" },
            "Uncommon": { fr: "Peu commun", ur: "غیر معمولی", fil: "Di-karaniwan", hi: "असामान्य", bn: "অসাধারণ" },
            "Rare": { fr: "Rare", ur: "نایاب", fil: "Bihira", hi: "दुर्लभ", bn: "বিরল" },
            "Epic": { fr: "Épique", ur: "شاندار", fil: "Epiko", hi: "एपिक", bn: "এপিক" },
            "Legendary": { fr: "Légendaire", ur: "افسانوی", fil: "Alamat", hi: "पौराणिक", bn: "কিংবদন্তি" },
            "Mythic": { fr: "Mythique", ur: "داستانی", fil: "Mitiko", hi: "मिथक", bn: "পৌরাণিক" },

            /* ---------------- crop names, factory art slots 0..10 ----------------
             * The five new names come from harvest-five-crop-art.js. Keep the
             * pre-overlay keys available for imported templates and rollback.
             */
            "Sugar Cane": { fr: "Canne à sucre", ur: "گنا", fil: "Tubo", hi: "गन्ना", bn: "আখ" },
            "Sorghum": { fr: "Sorgho", ur: "جوار", fil: "Sorghum", hi: "ज्वार", bn: "জোয়ার" },
            "Cowpea": { fr: "Niébé", ur: "لوبیا", fil: "Paayap", hi: "लोबिया", bn: "বরবটি শিম" },
            "Hibiscus": { fr: "Hibiscus", ur: "گڑہل", fil: "Gumamela", hi: "गुड़हल", bn: "জবা" },
            "Okra": { fr: "Gombo", ur: "بھنڈی", fil: "Okra", hi: "भिंडी", bn: "ঢেঁড়স" },
            "Marigold": { fr: "Rose d’Inde", ur: "گیندا", fil: "Amarillo", hi: "गेंदा", bn: "গাঁদা" },
            "Rice": { fr: "Riz", ur: "چاول", fil: "Palay", hi: "चावल", bn: "ধান" },
            "Red Onion": { fr: "Oignon rouge", ur: "سرخ پیاز", fil: "Pulang Sibuyas", hi: "लाल प्याज़", bn: "লাল পেঁয়াজ" },
            "Cotton": { fr: "Coton", ur: "کپاس", fil: "Bulak", hi: "कपास", bn: "তুলা" },
            "Maize": { fr: "Maïs", ur: "مکئی", fil: "Mais", hi: "मक्का", bn: "ভুট্টা" },
            "Brinjal": { fr: "Aubergine", ur: "بینگن", fil: "Talong", hi: "बैंगन", bn: "বেগুন" },
            "Green Chili": { fr: "Piment vert", ur: "ہری مرچ", fil: "Berdeng Sili", hi: "हरी मिर्च", bn: "কাঁচা মরিচ" },
            "Cabbage": { fr: "Chou", ur: "بند گوبھی", fil: "Repolyo", hi: "पत्तागोभी", bn: "বাঁধাকপি" },
            "Pumpkin": { fr: "Citrouille", ur: "کدو", fil: "Kalabasa", hi: "कद्दू", bn: "কুমড়া" },
            "Groundnut": { fr: "Arachide", ur: "مونگ پھلی", fil: "Mani", hi: "मूंगफली", bn: "চিনাবাদাম" },
            "Sunflower": { fr: "Tournesol", ur: "سورج مکھی", fil: "Mirasol", hi: "सूरजमुखी", bn: "সূর্যমুখী" },

            /* ---------------- legacy crop names ----------------
             * Kept so a build without the art overlay, the original build, and
             * ShopScreen (which builds its list before the overlay renames the
             * crops) still localize. Pumpkin and Sunflower are shared with the
             * table above and are not repeated.
             */
            "Sugar cane": { fr: "Canne à sucre", ur: "گنا", fil: "Tubo", hi: "गन्ना", bn: "আখ" },
            "Beet": { fr: "Betterave", ur: "چقندر", fil: "Beet", hi: "चुकंदर", bn: "বিট" },
            "Cauliflower": { fr: "Chou-fleur", ur: "پھول گوبھی", fil: "Koliplor", hi: "फूलगोभी", bn: "ফুলকপি" },
            "Corn": { fr: "Maïs", ur: "مکئی", fil: "Mais", hi: "मक्का", bn: "ভুট্টা" },
            "Daisy": { fr: "Marguerite", ur: "گل داؤدی", fil: "Daisy", hi: "गुलबहार", bn: "ডেইজি" },
            "Eggplant": { fr: "Aubergine", ur: "بینگن", fil: "Talong", hi: "बैंगन", bn: "বেগুন" },
            "Lavander": { fr: "Lavande", ur: "لیوینڈر", fil: "Labanda", hi: "लैवेंडर", bn: "ল্যাভেন্ডার" },
            "Lettuce": { fr: "Laitue", ur: "سلاد پتہ", fil: "Letsugas", hi: "सलाद पत्ता", bn: "লেটুস" },
            "Soy": { fr: "Soja", ur: "سویا", fil: "Soya", hi: "सोयाबीन", bn: "সয়া" }
        }).map(([key, labels]) => [key, Object.freeze({ ...labels, ...extra?.native[key] })]))),
    });
})();
