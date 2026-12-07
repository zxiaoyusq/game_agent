(function () {
    "use strict";

    const base = new URL("ui/seed-shop/", document.baseURI);
    let last;
    window.HarvestSeedShopSkin = Object.freeze({ report: () => last });

    async function sprite(app, name, border = [0, 0, 0, 0]) {
        const source = new URL(name, base);
        const renderMode = border.some(Boolean) ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE;
        const cached = window.HarvestPanelArt?.sprite(app, source, border, [0.5, 0.5], 1, renderMode);
        if (cached) return cached;
        const image = new Image();
        image.src = source.href;
        await image.decode();
        const texture = new pc.Texture(app.graphicsDevice, { width: image.width, height: image.height, mipmaps: false });
        texture.setSource(image);
        const atlas = new pc.TextureAtlas();
        atlas.texture = texture;
        atlas.frames = {
            0: { rect: new pc.Vec4(0, 0, image.width, image.height), pivot: new pc.Vec2(0.5, 0.5), border: new pc.Vec4(...border) },
        };
        return new pc.Sprite(app.graphicsDevice, {
            atlas, frameKeys: [0],
            renderMode
        });
    }

    function art(entity, sprite) {
        entity.element.sprite = sprite;
        entity.element.color = new pc.Color(1, 1, 1);
        entity.element.opacity = 1;
    }

    function loc(entity, x, y, width, height, unit) {
        entity.element.width = width * unit;
        entity.element.height = height * unit;
        entity.setLocalPosition(x * unit, y * unit, entity.getLocalPosition().z);
    }

    function text(entity, color, size, unit) {
        const element = entity.element;
        window.HarvestL10n?.styleModalText(element);
        element.color = color;
        element.outlineThickness = 0;
        element.autoWidth = false;
        element.autoHeight = false;
        element.fontSize = size * unit;
        element.maxFontSize = size * unit;
        element.minFontSize = size * unit * 0.43;
        element.wrapLines = false;
        element.autoFitWidth = true;
    }

    function decoration(parent, name, sprite, index) {
        const node = new pc.Entity(name);
        node.addComponent("element", {
            type: "image", anchor: [0.5, 0.5, 0.5, 0.5], pivot: [0.5, 0.5], useInput: false
        });
        parent.insertChild(node, index);
        art(node, sprite);
        return node;
    }

    function install(app, shop, artSet) {
        const panel = shop.cont;
        const background = panel.findByName("background");
        const title = panel.findByName("title");
        const close = shop.close_button;
        const list = panel.findByName("ScrollView");
        // Settle the native shop list quickly enough to select the next price after a swipe.
        list.scrollview.friction = 0.24;
        const viewport = list.findByName("Viewport");
        const listFrame = decoration(panel, "SeedShopListInset", artSet.inset, panel.children.indexOf(list));
        const content = shop.seed_entry_cont;
        const crops = shop.seed_entries;
        const rail = new pc.Entity("SeedShopScrollTrack");
        const thumb = new pc.Entity("SeedShopScrollThumb");
        for (const node of [rail, thumb]) {
            node.addComponent("element", {
                type: "image", anchor: [0.5, 0.5, 0.5, 0.5], pivot: [0.5, 0.5], useInput: false
            });
            panel.addChild(node);
        }
        art(rail, artSet.rail);
        art(thumb, artSet.thumb);
        const header = new pc.Entity("SeedShopTitlePlate");
        header.addComponent("element", { type: "image", anchor: [0.5, 0.5, 0.5, 0.5], pivot: [0.5, 0.5], useInput: false });
        panel.insertChild(header, panel.children.indexOf(title));
        const scrim = new pc.Entity("SeedShopScrim");
        scrim.addComponent("element", {
            type: "image", useInput: false, anchor: [0.5, 0.5, 0.5, 0.5],
            pivot: [0.5, 0.5], color: [0.015, 0.105, 0.14], opacity: 0.46,
        });
        panel.insertChild(scrim, 0);
        art(background, artSet.frame);
        art(header, artSet.title);
        art(close, artSet.close);
        close.findByName("Image").enabled = false;
        const cream = new pc.Color(0.99, 0.94, 0.79);
        const muted = new pc.Color(0.72, 0.85, 0.80);
        const ink = new pc.Color(0.014, 0.16, 0.15);
        const secondary = new pc.Color(0.032, 0.27, 0.25);

        // Decorate existing controls. The native shop owns prices, crop data and input.
        const rarityPlates = new Map();
        const pricePlates = new Map();
        for (const crop of crops) {
            const label = crop.buy_rarity_text;
            const plate = decoration(label.parent, "SeedShopRarityPlate", artSet.rarity,
                label.parent.children.indexOf(label));
            label.element.alignment = new pc.Vec2(0.5, 0.5);
            rarityPlates.set(crop, plate);
            art(crop.buy_button.parent, artSet.row);
            const button = crop.buy_button;
            button.element.opacity = 0;
            pricePlates.set(crop, decoration(button, "SeedShopPricePlate", artSet.price, 0));
            art(crop.buy_button.findByName("Image"), artSet.cash);
            art(crop.buy_circle, artSet.disc);
            crop.buy_circle.element.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
            crop.buy_circle.element.pivot = new pc.Vec2(0.5, 0.5);
        }

        let layout;
        let lastHint;
        function updateScrollHint() {
            if (!layout || !panel.enabled) return;
            const { unit, thumbX, y, height, thumbWidth } = layout;
            const total = content.element.calculatedHeight;
            const visible = viewport.element.calculatedHeight;
            const distance = total - visible;
            const overflow = distance > 1;
            const fraction = overflow ? Math.max(0, Math.min(1, content.getLocalPosition().y / distance)) : 0;
            if (lastHint?.layout === layout && lastHint.total === total &&
                lastHint.visible === visible && lastHint.fraction === fraction) return;
            lastHint = { layout, total, visible, fraction };
            rail.enabled = overflow;
            thumb.enabled = overflow;
            if (overflow) {
                const travelLength = height - 5;
                const length = Math.min(travelLength, Math.max(29, Math.min(travelLength * visible / total, travelLength * 0.16)));
                const yThumb = y + (travelLength - length) * (0.5 - fraction);
                loc(thumb, thumbX, yThumb, thumbWidth, length, unit);
            }
            if (last) last.scroll = { fraction, overflow };
        }
        const canvas = app.graphicsDevice.canvas;
        let lastRegion;
        function measureRegion() {
            const view = canvas.getBoundingClientRect();
            const area = window.HarvestHudPlacement.viewport(view);
            const { width, height } = app.graphicsDevice;
            const key = [view.width, view.height, width, height, area.left, area.top, area.right, area.bottom].join(":");
            return { view, area, key };
        }

        // ScrollView and LayoutGroup finish updating before the application emits update.
        // Read the displayed content position after both, including the first frame after rotation.
        app.on("update", () => {
            if (!panel.enabled) return;
            const region = measureRegion();
            if (lastRegion !== region.key) apply(region);
            updateScrollHint();
        });

        function apply(region = measureRegion()) {
            const { view: canvas, area, key } = region;
            const screen = panel.element.screen?.screen;
            const ppu = screen?.scale * canvas.width / app.graphicsDevice.width;
            if (!Number.isFinite(ppu) || ppu <= 0 || canvas.height === 0) return;
            lastRegion = key;
            const landscape = canvas.width > canvas.height;
            const compact = landscape && area.height < 310;
            // Below 164 CSS pixels, use a shallow frame with one full row above the fold.
            const shallow = compact && area.height < 164;
            const fitHeight = landscape ? (shallow ? 156 : compact ? 266 : 505) : 680;
            const scale = Math.min(area.width / 390, area.height / fitHeight, 1.16);
            const unit = scale / ppu;
            const tall = canvas.height >= canvas.width * 1.85;
            const centreY = (canvas.height * 0.5 - area.top - area.height * (shallow ? 0.50 : tall ? 0.539 : 0.53)) / ppu;
            const centreX = (area.left - area.right) / (2 * ppu);
            panel.setLocalPosition(centreX, 0, panel.getLocalPosition().z);
            panel.element.width = canvas.width / ppu;
            panel.element.height = canvas.height / ppu;
            panel.element.opacity = 0;
            loc(scrim, -centreX * ppu, 0, canvas.width + 2, canvas.height + 2, 1 / ppu);
            const panelOffset = centreY / unit;
            const frameProfile = shallow ? "Shallow" : compact ? "Compact" : landscape ? "Wide" : "";
            const frameArt = artSet["frame" + frameProfile];
            const insetArt = artSet["inset" + frameProfile];
            if (background.element.sprite !== frameArt) art(background, frameArt);
            if (listFrame.element.sprite !== insetArt) art(listFrame, insetArt);
            loc(background, 0, panelOffset, 318, shallow ? 149 : compact ? 228 : tall ? 414 : 373, unit);
            const headerY = (shallow ? 47 : compact ? 78 : tall ? 186 : 157) + panelOffset;
            const headingWidth = shallow ? 151 : tall ? 211 : 190;
            loc(header, -6, headerY, headingWidth, headingWidth * 71 / 211, unit);
            loc(title, -6, headerY + 1, headingWidth * 0.86, 52, unit);
            text(title, cream, tall ? 32 : 29, unit);
            const touch = Math.max(44.05 / scale, tall ? 46 : 44);
            loc(close, 111, headerY + (shallow ? 2 : tall ? 15 : 12), touch, touch * 1.06, unit);

            const y = (shallow ? -22 : compact ? -20 : tall ? -28 : -19) + panelOffset;
            const listHeight = shallow ? 89 : compact ? 145 : tall ? 293 : 247;
            const rowHeight = tall ? 92 : 73;
            loc(listFrame, 0, y - 2, 291, listHeight + (shallow ? 7 : 19), unit);
            const listWidth = tall ? 272 : 268;
            loc(list, -9, y, listWidth, listHeight, unit);
            const railWidth = tall ? 14 : 12;
            const thumbWidth = tall ? 20 : 15;
            const railHeight = listHeight - 7;
            const railX = 130;
            const railY = y - 1.5;
            // The thumb's artwork has a narrower painted core and a left-biased highlight.
            // Fit both cap sets from their own display widths.
            for (const [node, width] of [[rail, railWidth], [thumb, thumbWidth]]) {
                const sprite = node.element.sprite;
                const sourceWidth = sprite.atlas.frames[sprite.frameKeys[0]].rect.z;
                node.element.pixelsPerUnit = sourceWidth / (width * unit);
            }
            loc(rail, railX, railY, railWidth, railHeight, unit);
            layout = { unit, y: railY, height: railHeight, thumbWidth, thumbX: railX + (tall ? 1.5 : 1) };
            viewport.element.margin = new pc.Vec4(0, 0, 0, 0);
            content.element.width = listWidth * unit;
            content.layoutgroup.padding = new pc.Vec4(3 * unit, 6 * unit, 3 * unit, 6 * unit);
            content.layoutgroup.spacing = new pc.Vec2(0, (tall ? 4 : 8) * unit);

            for (const crop of crops) {
                const row = crop.entity;
                const cardWidth = listWidth - 5;
                row.element.width = cardWidth * unit;
                row.element.height = rowHeight * unit;
                const rowPlate = crop.buy_button.parent;
                loc(rowPlate, 0, 0, cardWidth, rowHeight, unit);
                const disc = tall ? 70 : 62;
                loc(crop.buy_circle, -92, 0, disc, disc, unit);
                loc(crop.buy_icon, -92, 0, tall ? 50 : 43, tall ? 50 : 43, unit);
                loc(crop.buy_name_text, tall ? -2 : -4, 16, tall ? 92 : 94, 28, unit);
                text(crop.buy_name_text, ink, 22, unit);
                const rarityY = tall ? -11 : -8;
                const rarityX = tall ? -8 : -11;
                loc(rarityPlates.get(crop), rarityX, rarityY, 76, tall ? 26 : 22, unit);
                loc(crop.buy_rarity_text, rarityX, rarityY, 68, 17, unit);
                text(crop.buy_rarity_text, secondary, 13, unit);
                crop.stars.forEach((star, position) => loc(star, rarityX - 32 + 12 * position, tall ? -29 : -24, 10, 10, unit));
                const priceWidth = tall ? 79 : 74;
                const priceHeight = priceWidth * 94 / 158;
                loc(crop.buy_button, tall ? 85 : 85.5, 0, priceWidth, Math.max(44 / scale, priceHeight), unit);
                loc(pricePlates.get(crop), 0, 0, priceWidth, priceHeight, unit);
                loc(crop.buy_button.findByName("Image"), -22, 0, tall ? 24 : 21, tall ? 22 : 19, unit);
                loc(crop.buy_price_text, 12, 0, 39, 29, unit);
                text(crop.buy_price_text, crop.buy_price_text.element.color, tall ? 23 : 22, unit);
            }
            content.fire("contentchanged");
            last = { scale, listCount: crops.length, applied: true };
            updateScrollHint();
        }

        // The two price plates already contain their state colors.
        const neutral = new pc.Color(1, 1, 1);
        shop.on_button_color = neutral;
        shop.off_button_color = neutral;
        function setPriceArt() {
            const player = GameManager.instance;
            for (const row of crops) {
                const price = player.crops[row.entity.crop_index].crop_price;
                const affordable = player.money >= price;
                art(pricePlates.get(row), affordable ? artSet.priceReady : artSet.price);
                row.buy_price_text.element.color = affordable ? cream : muted;
                row.buy_button.button.hoverTint = neutral;
            }
        }
        const stockShow = shop.show.bind(shop);
        shop.show = function () {
            stockShow();
            setPriceArt();
            apply();
        };
        if (panel.enabled) {
            setPriceArt();
            apply();
        }
    }

    (function waitForShop() {
        const app = window.pc?.Application?.getApplication();
        const shop = window.ShopScreen?.instance;
        if (!app || !shop?.seed_entries?.length) {
            setTimeout(waitForShop, 150);
            return;
        }
        const atlas = {
            frame: "shop-frame.webp", title: "v39/title-plate.webp", close: "v39/close.webp",
            frameWide: "v121/frame-wide.webp", frameCompact: "v121/frame-compact.webp", frameShallow: "v121/frame-shallow.webp",
            insetWide: "v121/inset-wide.webp", insetCompact: "v121/inset-compact.webp", insetShallow: "v121/inset-shallow.webp",
            row: "v39/row-card.webp", price: "v119/price-unavailable.webp", priceReady: "v119/price-ready.webp", rarity: "v39/rarity-plate.webp",
            inset: "v39/list-inset.webp", cash: "../hud-upper-v3/assets/v38/cash-stack.png", disc: "crop-disc.png",
            rail: ["v127/track.webp", [0, 16, 0, 16]], thumb: ["v127/thumb.webp", [0, 16, 0, 16]],
        };
        Promise.all(Object.entries(atlas).map(async ([key, spec]) =>
            [key, await sprite(app, ...(Array.isArray(spec) ? spec : [spec]))]))
            .then(entries => install(app, shop, Object.fromEntries(entries)))
            .catch(error => { last = { applied: false, error: error.message }; });
    })();
})();

