/*
 * harvest-crop-bind.js — repairs the crop ID -> label/icon bindings on the
 * native panels, from the live crop table.
 *
 * WHY THIS EXISTS
 *   ShopScreen builds its entries once in initialize() and never rebuilds them,
 *   so it captures crop_name / icon / rarity at that instant. The art reskin
 *   overlay (harvest-art.js) renames the crops and swaps their icons *after*
 *   script initialisation, so the shop keeps showing the pre-overlay crop: slot 1
 *   reads "Beet" while the live table says "Rice". PlantScreen rebuilds on every
 *   show() and GrowScreen writes on open, so only the shop is stale — but the
 *   binding rule belongs in one place for all of them.
 *
 * WHAT IT DOES
 *   For each panel entry it resolves the entry's crop ID (the entity's
 *   `crop_index`, or the harvest behind a progress bar) and re-applies the SAME
 *   fields the game itself writes, read from the live table:
 *     name text, icon sprite, icon colour, rarity text, rarity colour.
 *   Nothing else is touched. No price, no rarity tier, no unlock state, no
 *   inventory, no row set, no hit area: the fix never adds or removes a shop row,
 *   so the free unlimited slot 0 stays out of the shop exactly as the game built
 *   it. Saving, controls and the ad/ledger logic are untouched.
 *
 * LOCALISATION
 *   This module writes the English name from the live table; harvest-l10n.js runs
 *   after it in the same frame and translates it (load this file before
 *   harvest-l10n.js so the order is bind -> translate).
 *
 * Public API (window.HarvestCropBind)
 *   report()   per-entry crop ID and whether label/icon/rarity currently match
 *   refresh()  force a re-sync now
 *   enabled()  false when the game objects are not ready yet
 */
(function () {
    "use strict";
    if (window.HarvestCropBind) return;

    let applied = 0;
    let repaired = 0;
    const lastState = new Map();   // element -> last value written

    function app() {
        return window.pc && window.pc.Application && window.pc.Application.getApplication();
    }

    function game() {
        return window.GameManager && window.GameManager.instance ? window.GameManager.instance : null;
    }

    function enabled() {
        const gm = game();
        return !!(gm && Array.isArray(gm.crops) && gm.crops.length && app());
    }

    function isActive(entity) {
        return !!(entity && entity.enabled !== false);
    }

    /* Apply a value only when it differs, so this never fights the game's own
     * writes or the localisation sweep. */
    function setText(element, value) {
        if (!element || value === undefined || value === null) return false;
        const current = typeof element.text === "string" ? element.text : String(element.text ?? "");
        const next = String(value);
        if (current === next) return false;
        if (lastState.get(element) === next && current !== "") {
            // The game repainted something else on top of our repair.
        }
        element.text = next;
        lastState.set(element, next);
        applied += 1;
        return true;
    }

    function setSprite(element, resource) {
        if (!element || !resource) return false;
        let changed = false;
        if (element.sprite !== resource) { element.sprite = resource; changed = true; }
        const tint = element.color;
        if (tint && (tint.r !== 1 || tint.g !== 1 || tint.b !== 1)) {
            element.color = new pc.Color(1, 1, 1);
            changed = true;
        }
        if (changed) applied += 1;
        return changed;
    }

    function cropAt(index) {
        const gm = game();
        if (!Number.isInteger(index) || index < 0 || index >= gm.crops.length) return null;
        return gm.crops[index];
    }

    function rarityAt(index) {
        const gm = game();
        if (!Array.isArray(gm.rarity) || !gm.rarity.length || typeof gm.getRarity !== "function") return null;
        return gm.rarity[gm.getRarity(index)] || null;
    }

    function setNativeRarityTint(element, value) {
        if (!element?.color || !value) return;
        const [r, g, b] = Array.isArray(value) ? value : [value.r, value.g, value.b];
        if (![r, g, b].every(Number.isFinite)) return;
        if (element.color.r !== r || element.color.g !== g || element.color.b !== b) {
            element.color = new pc.Color(r, g, b);
        }
    }

    /* One panel entry: resolve its crop ID and re-apply the live values. */
    function bindEntry(kind, entity) {
        const script = entity.script && (kind === "shop" ? entity.script.buySeedEntry : entity.script.plantSeedEntry);
        if (!script) return null;
        const index = typeof entity.crop_index === "number" ? entity.crop_index : null;
        const crop = cropAt(index);
        if (crop) {
            const rarity = rarityAt(index);
            if (kind === "shop") {
                if (setText(script.buy_name_text.element, crop.crop_name)) repaired += 1;
                setSprite(script.buy_icon.element, crop.icon && crop.icon.resource);
                if (rarity) {
                    if (setText(script.buy_rarity_text.element, rarity.rarity_name)) repaired += 1;
                    if (!entity.findByName("SeedShopRarityPlate")) setNativeRarityTint(script.buy_rarity_text.element, rarity.rarity_color);
                }
            } else {
                if (setText(script.plant_name_text.element, crop.crop_name)) repaired += 1;
                setSprite(script.plant_icon.element, crop.icon && crop.icon.resource);
                if (rarity) {
                    if (setText(script.plant_rarity.element, rarity.rarity_name)) repaired += 1;
                    if (!entity.findByName("PlantCropActionDivider")) setNativeRarityTint(script.plant_rarity.element, rarity.rarity_color);
                }
            }
        }
        return {
            kind,
            cropIndex: index,
            cropName: crop ? crop.crop_name : null,
            shown: kind === "shop"
                ? (script.buy_name_text.element.text || "")
                : (script.plant_name_text.element.text || ""),
            iconSpriteId: (() => {
                const sprite = (kind === "shop" ? script.buy_icon.element.sprite : script.plant_icon.element.sprite);
                return sprite && typeof sprite.id === "number" ? sprite.id : null;
            })(),
            rarityShown: kind === "shop"
                ? (script.buy_rarity_text.element.text || "")
                : (script.plant_rarity.element.text || ""),
            rarityExpected: crop ? (rarityAt(index) || {}).rarity_name : null,
            priceShown: kind === "shop" && script.buy_price_text ? String(script.buy_price_text.element.text) : null,
            priceLive: crop ? crop.crop_price : null
        };
    }

    /* GrowScreen writes its labels on open; re-assert them from the same source. */
    function bindGrow() {
        const screen = window.GrowScreen && window.GrowScreen.instance;
        if (!screen || !screen.cont || !screen.cont.enabled) return null;
        const harvest = screen.current_harvest;
        const index = harvest && typeof harvest.crop_index === "number" ? harvest.crop_index : null;
        const crop = cropAt(index);
        if (!crop) return null;
        const rarity = rarityAt(index);
        if (setText(screen.grow_name_text.element, crop.crop_name)) repaired += 1;
        setSprite(screen.grow_icon.element, crop.icon && crop.icon.resource);
        if (rarity) {
            if (setText(screen.grow_rarity.element, rarity.rarity_name)) repaired += 1;
            if (!screen.cont.findByName("CropPanelTitlePlate")) setNativeRarityTint(screen.grow_rarity.element, rarity.rarity_color);
        }
        return { kind: "grow", cropIndex: index, cropName: crop.crop_name, shown: screen.grow_name_text.element.text || "" };
    }

    /* The HUD crop badges and the per-crop cargo bars come from BarCont, and each
     * radial bar carries the harvest it belongs to. They share the same source. */
    function bindBars() {
        const results = [];
        const cont = window.BarCont && window.BarCont.instance;
        const bars = cont && Array.isArray(cont.bars) ? cont.bars : [];
        const hud = window.HarvestUiSkin?.report()?.upper;
        for (const bar of bars) {
            if (!bar || !bar.harvest || typeof bar.harvest.crop_index !== "number") continue;
            const index = bar.harvest.crop_index;
            const crop = cropAt(index);
            const rarity = rarityAt(index);
            if (!crop) continue;
            if (bar.icon_entity && bar.icon_entity.element) {
                // Prefer the HUD-specific cane artwork after the upper HUD starts.
                const caneGlyph = index === 0 && hud?.live ? hud.caneGlyphAsset?.sprite : null;
                setSprite(bar.icon_entity.element, caneGlyph || crop.icon?.resource);
            }
            if (rarity && bar.rarity_text && bar.rarity_text.element) {
                if (setText(bar.rarity_text.element, rarity.rarity_name)) repaired += 1;
                if (!hud?.live) setNativeRarityTint(bar.rarity_text.element, rarity.rarity_color);
            }
            results.push({
                kind: "bar", cropIndex: index, cropName: crop.crop_name,
                // A radial bar has no name label: it carries the rarity text and the
                // crop icon only, so there is nothing to compare for `shown`.
                shown: null,
                rarityShown: bar.rarity_text && bar.rarity_text.element ? bar.rarity_text.element.text : null,
                rarityExpected: rarity ? rarity.rarity_name : null
            });
        }
        return results;
    }

    function collect() {
        const rows = [];
        const shop = window.ShopScreen && window.ShopScreen.instance;
        if (shop && shop.seed_entry_cont) {
            for (const child of shop.seed_entry_cont.children || []) {
                const row = bindEntry("shop", child);
                if (row) rows.push(row);
            }
        }
        const plant = window.PlantScreen && window.PlantScreen.instance;
        if (plant) {
            const cont = plant.cont && plant.cont.enabled ? plant.seed_entry_cont : plant.seed_entry_cont_landscape;
            for (const child of (cont && cont.children) || []) {
                const row = bindEntry("plant", child);
                if (row) rows.push(row);
            }
        }
        const grow = bindGrow();
        if (grow) rows.push(grow);
        rows.push(...bindBars());
        return rows;
    }

    function refresh() {
        applied = 0;
        repaired = 0;
        return collect();
    }

    function report() {
        const rows = collect();
        // Never expose PlayCanvas objects here: they hold the graphics device and
        // cannot be serialised by a test harness.
        return {
            enabled: enabled(),
            cropTable: (game() ? game().crops : []).map((crop, index) => ({
                slot: index, name: crop.crop_name, price: crop.crop_price,
                iconId: crop.icon && typeof crop.icon.id === "number" ? crop.icon.id : null
            })),
            entries: rows.map((row) => ({
                kind: row.kind, cropIndex: row.cropIndex, cropName: row.cropName,
                shown: row.shown === undefined ? null : row.shown,
                rarityShown: row.rarityShown === undefined ? null : row.rarityShown,
                rarityExpected: row.rarityExpected === undefined ? null : row.rarityExpected,
                priceShown: row.priceShown === undefined ? null : row.priceShown,
                priceLive: row.priceLive === undefined ? null : row.priceLive,
                labelMatches: row.kind === "bar" ? null : (row.cropName !== null && row.shown === row.cropName),
                rarityMatches: row.rarityExpected === null || row.rarityShown === row.rarityExpected,
                priceMatches: row.priceLive === null || row.priceShown === null || String(row.priceLive) === String(row.priceShown)
            })),
            stats: { applied, repaired },
            shopRowCount: (() => {
                const shop = window.ShopScreen && window.ShopScreen.instance;
                return shop && shop.seed_entry_cont ? (shop.seed_entry_cont.children || []).length : null;
            })()
        };
    }

    /* Same scheduling shape as the localisation sweep: a full pass on a locale or
     * panel change and at least twice a second, so a panel opened later is
     * repaired immediately and a stale row cannot survive a frame for long. */
    const PANEL_HANDLES = [
        ["ShopScreen", "cont"], ["PlantScreen", "cont"], ["PlantScreen", "cont_landscape"],
        ["GrowScreen", "cont"], ["UpgradeScreen", "cont"], ["UpgradeScreen", "reset_progress_popup"]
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

    /* Repair, then let the localisation module translate what was repaired.
     * Both scripts attach by polling, so their registration order on the app
     * "update" event is not guaranteed: without this call a repaired English name
     * could be left untranslated for a frame (or, reading the canvas, look like a
     * regression). Calling refresh() only when something actually changed keeps it
     * cheap. */
    function sweep() {
        const before = applied;
        try { collect(); } catch (error) { return; }
        if (applied === before) return;
        try {
            if (window.HarvestL10n && typeof window.HarvestL10n.refresh === "function") {
                window.HarvestL10n.refresh();
            }
        } catch (error) { /* localisation is optional */ }
    }

    let lastPanels = null;
    let lastSweep = 0;
    let frames = 0;
    function tick() {
        if (!enabled()) return;
        frames += 1;
        const panels = panelSignature();
        const now = performance.now();
        if (panels === lastPanels && now - lastSweep <= 500) return;
        lastPanels = panels;
        lastSweep = now;
        sweep();
    }

    const startedAt = performance.now();
    let attached = false;
    (function attach() {
        const application = app();
        if (!application || !game()) {
            if (performance.now() - startedAt < 60000) setTimeout(attach, 150);
            return;
        }
        if (attached) return;
        attached = true;
        // The application's own "update" event fires after gameplay scripts and
        // before rendering; "postUpdate" is a systems event and never fires here.
        application.on("update", tick);
        sweep();
    })();

    window.HarvestCropBind = Object.freeze({ enabled, refresh, report });
})();
