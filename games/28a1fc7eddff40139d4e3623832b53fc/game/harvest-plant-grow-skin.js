(function () {
    "use strict";

    const base = new URL("ui/plant-grow/", document.baseURI);
    const status = {};
    window.HarvestPlantSkin = Object.freeze({ report: () => ({ ...status }) });

    async function load(app, filename, border = [], pivot = [0.5, 0.5]) {
        const source = new URL(filename, base);
        const cached = window.HarvestPanelArt?.sprite(app, source, border, pivot, border.length ? 2 : 1,
            border.length ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE);
        if (cached) return cached;
        const image = new Image();
        image.src = source.href;
        await image.decode();
        const texture = new pc.Texture(app.graphicsDevice, { width: image.width, height: image.height, mipmaps: false });
        texture.setSource(image);
        const atlas = new pc.TextureAtlas();
        atlas.texture = texture;
        atlas.frames = { 0: {
            rect: new pc.Vec4(0, 0, image.width, image.height),
            pivot: new pc.Vec2(...pivot),
            border: new pc.Vec4(...border),
        } };
        return new pc.Sprite(app.graphicsDevice, {
            atlas,
            frameKeys: [0],
            renderMode: border.length ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE,
            pixelsPerUnit: border.length ? 2 : 1,
        });
    }

    function image(entity, sprite) {
        entity.element.sprite = sprite;
        entity.element.opacity = 1;
        entity.element.color = new pc.Color(1, 1, 1);
    }

    function centre(entity) {
        entity.element.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
        entity.element.pivot = new pc.Vec2(0.5, 0.5);
    }

    function place(entity, x, y, w, h, units) {
        entity.element.width = w * units;
        entity.element.height = h * units;
        entity.setLocalPosition(x * units, y * units, entity.getLocalPosition().z);
    }

    function styleText(entity, size, color, units) {
        const e = entity.element;
        window.HarvestL10n?.styleModalText(e);
        e.color = color;
        e.outlineThickness = 0;
        e.autoWidth = false;
        e.autoHeight = false;
        e.maxFontSize = size * units;
        e.minFontSize = size * units * 0.43;
        e.fontSize = size * units;
        e.autoFitWidth = true;
        e.autoFitHeight = false;
        e.wrapLines = false;
    }

    function plate(parent, name, sprite, layer) {
        const existing = parent.children.find(child => child.name === name);
        if (existing) return existing;
        const entity = new pc.Entity(name);
        entity.addComponent("element", { type: "image", useInput: false });
        centre(entity);
        parent.insertChild(entity, layer ?? parent.children.length);
        image(entity, sprite);
        return entity;
    }

    function cropArt(entity, cropId, sprites, x, y, size, units) {
        centre(entity);
        place(entity, x, y, size, size, units);
        const detailed = cropId === 0;
        entity.element.opacity = detailed ? 0 : 1;
        entity.element.color = new pc.Color(1, 1, 1);
        const view = plate(entity, "SugarCaneCropDetail", sprites.cane);
        view.enabled = detailed;
        if (detailed) place(view, 0, 0, size, size, units);
    }

    function install(app, plant, grow, sprites) {
        const canvas = app.graphicsDevice.canvas;
        const cream = new pc.Color(0.99, 0.95, 0.81);
        const ink = new pc.Color(0.03, 0.17, 0.15);
        const mild = new pc.Color(0.10, 0.30, 0.25);
        let currentPlant, growActive = false, lastLayout;
        let fillUnit = 0;
        let progressTone;
        let plantScroll;
        let plantTargetScale, plantLayoutUnits;
        const measuringPlantButtons = new WeakMap();
        const foregroundPlant = new WeakSet();
        const plantViews = new Map([
            [plant.cont, { close: plant.close_button, content: plant.seed_entry_cont }],
            [plant.cont_landscape, { close: plant.close_button_landscape, content: plant.seed_entry_cont_landscape }],
        ]);

        function basePanel(container, close, kind, width, height, portraitCentre, tallCentre, layout, extraListHeight = 0, fixedUnits) {
            const { view, area } = layout;
            const screen = container.element.screen?.screen;
            const corners = container.element.screenCorners;
            const cssWidth = (Math.max(...corners.map(p => p.x)) - Math.min(...corners.map(p => p.x))) *
                view.width / app.graphicsDevice.width;
            // The landscape planting panel inherits an authored local scale, so measure its real transform.
            const measured = cssWidth / container.element.width;
            const pixelsPerUnit = measured > 0 ? measured : screen?.scale * view.width / app.graphicsDevice.width;
            if (!Number.isFinite(pixelsPerUnit) || pixelsPerUnit <= 0) return null;
            const planting = kind === "plant";
            const landscape = view.width > view.height;
            const compact = landscape && area.height < 245;
            const shallow = planting && compact && area.height < 164;
            const panelHeight = landscape ? (!planting || shallow ? 156 : compact ? 280 : 375) : 680;
            const scale = Math.min(area.width / 390, area.height / panelHeight, 1.12);
            const units = fixedUnits ?? scale / pixelsPerUnit;
            const positionScale = fixedUnits ? scale / fixedUnits : pixelsPerUnit;

            centre(container);
            const tall = view.height >= view.width * 1.85;
            const centreY = landscape ? (compact ? 0.5 : 0.42) : tall ? tallCentre : portraitCentre;
            const inset = kind === "grow" && tall ? 6 : 9;
            const x = (area.left - area.right) / (2 * positionScale) - (landscape ? 0 : inset * units);
            const y = (view.height * 0.5 - area.top - area.height * centreY) / positionScale
                - extraListHeight * units / 2;
            container.setLocalPosition(x, y, container.getLocalPosition().z);
            container.element.opacity = 0;

            const background = container.children.find(child => child.name === "background");
            background.enabled = true;
            centre(background);
            const sharedChrome = landscape || !planting;
            const portraitFrame = height > 170 ? sprites.plantFrameTall : sprites.plantFrame;
            image(background, sharedChrome ? sprites.landscapeFrame : portraitFrame);
            background.element.pixelsPerUnit = sharedChrome ? 1 / (units * 0.39) : null;
            place(background, 0, 0, width, height, units);

            const title = container.children.find(child => child.name === "title");
            const titleArt = sharedChrome ? sprites.landscapeTitle : sprites.plantTitle;
            const header = plate(container, "CropPanelTitlePlate", titleArt, container.children.indexOf(title));
            if (header.element.sprite !== titleArt) image(header, titleArt);
            const titleX = sharedChrome ? -17 : 0;
            const titleY = landscape ? (shallow ? 48 : height / 2 - (planting ? 18 : 25))
                : planting ? height / 2 - 19 : Math.max(56, height / 2 - 17);
            const headerWidth = !planting ? 166 : landscape ? 164 : 176;
            const headerHeight = sharedChrome ? headerWidth * 132 / 470 : 50;
            place(header, titleX, titleY, headerWidth, headerHeight, units);
            centre(title);
            place(title, titleX, titleY + 1, sharedChrome ? 148 : 159, 39, units);
            title.element.alignment = new pc.Vec2(0.5, 0.5);
            styleText(title, tall ? (planting ? 21 : 18) : (planting ? 24 : 23), cream, units);

            const originalCloseMark = close.children.find(child => child.name === "Image");
            if (originalCloseMark) originalCloseMark.enabled = false;
            centre(close);
            const touch = Math.max(41, 44 / scale);
            // Size the art independently so a 44px touch target never covers the title.
            const closeArt = plate(close, "CropPanelLandscapeCloseArt", sprites.landscapeClose);
            closeArt.enabled = sharedChrome;
            if (sharedChrome) {
                close.element.opacity = 0;
                place(close, width / 2 - (planting ? 22 : 25), titleY, touch, touch, units);
                // Screen corners settle after the first Render pass on a cold landscape entry, so the
                // 44px target cannot be measured any earlier. Keep the control out of the input path
                // until it has been measured once: a live input box must never change size under the
                // player's finger, and a tap during the init frame would hit the un-sized 35px box.
                {
                    close.element.useInput = false;
                    app.once("postrender", () => {
                        const element = close.element;
                        if (container.enabled) {
                            const hit = element.screenCorners;
                            const device = app.graphicsDevice;
                            const hitWidth = Math.abs(hit[1].x - hit[0].x) * view.width / device.width;
                            const hitHeight = Math.abs(hit[3].y - hit[0].y) * view.height / device.height;
                            if (hitWidth > 0 && hitHeight > 0) {
                                element.width *= Math.max(1, 44.05 / hitWidth);
                                element.height *= Math.max(1, 44.05 / hitHeight);
                            }
                        }
                        // Always re-arm, even if the panel was closed mid-flight.
                        element.useInput = true;
                    });
                }
                const artWidth = planting ? 40 : 36;
                place(closeArt, 0, 0, artWidth, artWidth * 106 / 92, units);
            } else {
                image(close, sprites.close);
                place(close, width / 2 - (planting ? 17 : 14), titleY + 8, touch, touch * 1.12, units);
            }
            if (planting && !foregroundPlant.has(container)) {
                foregroundPlant.add(container);
                // Draw the heading and its close control after the masked scroll list.
                for (const node of [header, title, close]) {
                    container.removeChild(node);
                    container.addChild(node);
                }
            }
            return { units, scale, tall };
        }

        function reflowPlant(panel, layout) {
            const {close, content} = plantViews.get(panel);
            const rows = content.children.filter(child => child.script?.plantSeedEntry);
            const multiple = rows.length > 1;
            const { view, area } = layout;
            const landscape = view.width > view.height;
            const shallow = landscape && area.height < 164;
            const measuring = landscape && !plantTargetScale && rows.length > 0;
            const baseRowHeight = multiple ? 76 : 72;
            // Use the measured scale of the nested button, which can differ from
            // the layout scale on a cold landscape entry.
            const touch = plantTargetScale ? 44.08 / plantTargetScale : 0;
            const rowHeight = Math.max(baseRowHeight, touch + 2);
            const visibleRows = shallow || !multiple ? 1 : 2;
            const extraListHeight = visibleRows * (rowHeight - baseRowHeight);
            const listHeight = (shallow ? 80 : multiple ? 160 : 76) + extraListHeight;
            const extraWidth = Math.max(0, 84 + touch / 2 - 119);
            const tall = view.height >= view.width * 1.85;
            const height = shallow ? 148 + extraListHeight : (tall ? 74 : 60) + listHeight;
            const setup = basePanel(panel, close, "plant", 264, height, 0.425, 0.412, layout,
                landscape ? 0 : listHeight - 76, plantLayoutUnits);
            if (!setup) return;
            const { units, scale } = setup;
            const viewport = content.parent;
            const list = viewport.parent;
            centre(list);
            const listY = height / 2 - (shallow || tall ? 51 : 44) - listHeight / 2;
            place(list, -3 + extraWidth / 2, listY, 243 + extraWidth, listHeight, units);
            const rail = plate(panel, "PlantSeedScrollTrack", sprites.rail);
            const thumb = plate(panel, "PlantSeedScrollThumb", sprites.thumb);
            const railHeight = listHeight - 4;
            rail.element.pixelsPerUnit = 22 / (9 * units);
            thumb.element.pixelsPerUnit = 24 / (12 * units);
            place(rail, 125, listY, 9, railHeight, units);
            plantScroll = { viewport, content, rail, thumb, units, listY, railHeight };
            centre(viewport);
            place(viewport, 0, 0, 243 + extraWidth, listHeight, units);
            content.element.width = 242 * units;
            content.layoutgroup.padding = new pc.Vec4(1 * units, 2 * units, 1 * units, 2 * units);
            content.layoutgroup.spacing = new pc.Vec2(0, 4 * units);

            for (const entity of rows) {
                const row = entity.script.plantSeedEntry;
                entity.element.width = 240 * units;
                entity.element.height = rowHeight * units;
                const rowPlate = row.plant_button.parent;
                centre(rowPlate);
                image(rowPlate, sprites.plantRow);
                place(rowPlate, 0, 0, 242, multiple ? 76 : 79, units);

                // Crop artwork is styled using the same crop ID as the installed native sprite.
                row.plant_circle.element.opacity = 0;
                cropArt(row.plant_icon, entity.crop_index, sprites, -87, 0, 56, units);
                centre(row.plant_name_text);
                place(row.plant_name_text, -11, 12, 92, 24, units);
                styleText(row.plant_name_text, 15, ink, units);
                centre(row.plant_rarity);
                place(row.plant_rarity, -11, -10, 92, 17, units);
                styleText(row.plant_rarity, 12, mild, units);
                row.stars.forEach((star, index) => {
                    centre(star);
                    place(star, -49 + index * 9, -22, 8, 8, units);
                });
                centre(row.icon_infinite);
                image(row.icon_infinite, sprites.infinite);
                place(row.icon_infinite, 30, -12, 26, 20, units);
                centre(row.plant_amount_text);
                place(row.plant_amount_text, 30, -12, 34, 16, units);
                styleText(row.plant_amount_text, 11, ink, units);

                const button = row.plant_button;
                const divider = plate(rowPlate, "PlantCropActionDivider", sprites.divider, 0);
                place(divider, 46, 0, 3, 57, units);
                centre(button);
                const inputSize = touch || 44 / scale;
                place(button, 84, -3, Math.max(70, inputSize), Math.max(68, inputSize), units);
                if (measuring && !measuringPlantButtons.has(button)) {
                    measuringPlantButtons.set(button, button.element.useInput);
                    button.element.useInput = false;
                }
                const face = plate(button, "PlantCropButtonFace", sprites.lime, 0);
                button.button.imageEntity = face;
                button.element.opacity = 0;
                place(face, 0, 0, 70, 68, units);
                const sprout = button.findByName("icon_seed");
                const label = button.findByName("Text");
                image(sprout, sprites.sprout);
                place(sprout, 0, 9, 42, 37, units);
                place(label, 0, -17, 59, 21, units);
                label.element.alignment = new pc.Vec2(0.5, 0.5);
                styleText(label, 16, ink, units);
            }
            content.fire("contentchanged");
            // PlayCanvas can keep a nonzero scroll offset when two calculated
            // heights differ by rounding. A list that fits has no scroll position.
            if (landscape && list.scrollview &&
                content.element.calculatedHeight <= viewport.element.calculatedHeight + 1) {
                list.scrollview.scroll = new pc.Vec2(list.scrollview.scroll.x, 0);
            }
            currentPlant = panel;
            status.plant = { rows: rows.map(row => row.crop_index), scale, width: 264 * scale };

            const restoreInput = () => {
                for (const row of rows) {
                    const button = row.script.plantSeedEntry.plant_button;
                    if (!measuringPlantButtons.has(button)) continue;
                    button.element.useInput = measuringPlantButtons.get(button);
                    measuringPlantButtons.delete(button);
                }
            };
            if (!measuring) {
                restoreInput();
                return;
            }

            const measuredLayout = lastLayout;
            app.once("postrender", () => {
                if (lastLayout === measuredLayout && currentPlant === panel && panel.enabled) {
                    const element = rows[0].script.plantSeedEntry.plant_button.element;
                    const corners = element.screenCorners;
                    const width = Math.abs(corners[1].x - corners[0].x) * view.width / app.graphicsDevice.width;
                    const effectiveScale = width / element.width * units;
                    if (Number.isFinite(effectiveScale) && effectiveScale > 0) {
                        plantTargetScale = effectiveScale;
                        // Preserve the first placement while applying the measured input sizes.
                        plantLayoutUnits = units;
                        currentPlant = null;
                        return;
                    }
                }
                restoreInput();
            });
        }

        function syncPlantScroll() {
            const {viewport, content, rail, thumb, units, listY, railHeight} = plantScroll;
            const visible = viewport.element.calculatedHeight;
            const total = content.element.calculatedHeight;
            const overflow = total - visible;
            const fraction = overflow > 1 ? Math.max(0, Math.min(1, content.getLocalPosition().y / overflow)) : 0;
            const painted = status.plant.scroll;
            if (painted?.fraction === fraction && painted.total === total && painted.visible === visible) return;
            rail.enabled = thumb.enabled = overflow > 1;
            if (overflow > 1) {
                const travel = railHeight - 4;
                const length = Math.max(23, Math.min(travel, travel * visible / total));
                place(thumb, 125.75, listY + (travel - length) * (0.5 - fraction), 12, length, units);
            }
            status.plant.scroll = { fraction, total, visible, overflow: overflow > 1 };
        }

        function reflowGrow(layout) {
            const panel = grow.cont;
            const { view } = layout;
            const tall = view.height >= view.width * 1.85;
            const landscape = view.width > view.height;
            const setup = basePanel(panel, grow.close_button, "grow", landscape ? 264 : 250,
                landscape ? 148 : tall ? 146 : 132, 0.415, 0.397, layout);
            if (!setup) return;
            const {units,scale} = setup;
            const cropRow = panel.children.find(child => child.name === "Background");
            centre(cropRow);
            image(cropRow, sprites.growRow);
            const rowY = landscape ? -8 : 2;
            place(cropRow, 0, rowY, landscape ? 240 : 230, 60, units);
            grow.grow_circle.element.opacity = 0;
            cropArt(grow.grow_icon, grow.current_harvest?.crop_index, sprites, -84, rowY, 51, units);
            centre(grow.grow_name_text);
            place(grow.grow_name_text, -7, rowY + 11, 96, 20, units);
            styleText(grow.grow_name_text, 15, ink, units);
            centre(grow.grow_rarity);
            place(grow.grow_rarity, -7, rowY - 9, 96, 16, units);
            styleText(grow.grow_rarity, 12, mild, units);

            const button = grow.grow_ad_button;
            const divider = plate(panel, "GrowCropActionDivider", sprites.divider, panel.children.indexOf(button));
            place(divider, tall ? 38 : 47, rowY, 3, 48, units);
            const label = button.findByName("title");
            centre(button);
            button.element.opacity = 0;
            place(button, tall ? 78 : 81, landscape ? -9 : tall ? 4 : 3,
                Math.max(63, 44 / scale), Math.max(55, 44 / scale), units);
            const video = plate(button, "GrowRewardVideoIcon", sprites.video, 0);
            place(video, 0, 9, 43, 34, units);
            centre(label);
            place(label, 0, -14, 63, 19, units);
            label.element.alignment = new pc.Vec2(0.5, 0.5);
            styleText(label, tall ? 12.5 : 14, ink, units);

            const track = grow.grow_progress_bar.parent;
            centre(track);
            image(track, sprites.track);
            const trackWidth = landscape ? 240 : 227;
            place(track, 0, landscape ? -53 : -44, trackWidth, 30, units);
            const text = grow.grow_progress_text;
            centre(text);
            place(text, 0, 0, 200, 18, units);
            styleText(text, 15, cream, units);
            progressTone = undefined;

            const fill = grow.grow_progress_bar;
            fill.element.anchor = new pc.Vec4(0, 0.5, 0, 0.5);
            fill.element.pivot = new pc.Vec2(0, 0.5);
            image(fill, sprites.fill);
            fill.element.height = 22 * units;
            fill.element.pixelsPerUnit = 44 / (22 * units);
            fill.setLocalPosition(4.5 * units, -1 * units, fill.getLocalPosition().z);
            fillUnit = (trackWidth - 9) * units;
            growActive = true;
            status.grow = { crop: grow.current_harvest?.crop_index, scale, trackWidth: trackWidth * scale };
        }

        const openPlant = plant.show.bind(plant);
        plant.show = function (...args) {
            openPlant(...args);
            currentPlant = null;
            delete status.plant;
        };
        const openGrow = grow.show.bind(grow);
        grow.show = function (...args) {
            openGrow(...args);
            growActive = false;
            delete status.grow;
        };
        app.on("update", () => {
            const visiblePlant = plant.cont.enabled ? plant.cont : plant.cont_landscape.enabled ? plant.cont_landscape : null;
            const visibleGrow = grow.cont.enabled;
            if (!visiblePlant && !visibleGrow) return;
            const view = canvas.getBoundingClientRect();
            const area = window.HarvestHudPlacement.viewport(view);
            const { width, height } = app.graphicsDevice;
            const key = [view.width, view.height, width, height, area.top, area.right, area.bottom, area.left].join(":");
            if (key !== lastLayout) {
                plantTargetScale = undefined;
                plantLayoutUnits = undefined;
                currentPlant = null;
                growActive = false;
                lastLayout = key;
            }
            const layout = {view,area};
            if (visiblePlant && visiblePlant !== currentPlant) reflowPlant(visiblePlant, layout);
            if (visiblePlant && visiblePlant === currentPlant && plantScroll && status.plant) syncPlantScroll();
            if (visibleGrow) {
                if (!growActive) reflowGrow(layout);
                const progress = Math.min(1, Math.max(0, grow.current_harvest?.grow_progress ?? 0));
                const fill = grow.grow_progress_bar.element;
                fill.width = progress * fillUnit;
                fill.opacity = progress > 0 ? 1 : 0;
                // Keep the number legible as the lime fill passes through its centre.
                const tone = progress >= 0.60 ? "ink" : progress >= 0.43 ? "outlined" : "cream";
                if (tone !== progressTone) {
                    const label = grow.grow_progress_text.element;
                    label.color = tone === "ink" ? ink : cream;
                    label.outlineColor = ink;
                    label.outlineThickness = tone === "outlined" ? 0.25 : 0;
                    progressTone = tone;
                }
            }
        });
    }

    const deadline = performance.now() + 60000;
    (function wait() {
        const app = window.pc?.Application?.getApplication();
        const plant = window.PlantScreen?.instance;
        const grow = window.GrowScreen?.instance;
        if (!app || !plant || !grow) {
            if (performance.now() < deadline) setTimeout(wait, 150);
            return;
        }
        const parts = {
            plantFrame: ["v41/plant-frame.webp"],
            plantFrameTall: ["v41/plant-frame-tall.webp"],
            growFrame: ["v41/grow-frame.webp"],
            landscapeFrame: ["../garage/v122/panel.webp", [112, 77, 112, 118]],
            landscapeTitle: ["../garage/v40/heading.webp"],
            landscapeClose: ["../seed-shop/v39/close.webp"],
            plantTitle: ["v41/plant-title.webp"],
            growTitle: ["v41/grow-title.webp"],
            close: ["v41/close.webp"],
            plantRow: ["v41/plant-row.webp"],
            growRow: ["v41/grow-row.webp"],
            lime: ["v41/plant-button.webp"],
            cane: ["v50/cane-card.webp"],
            divider: ["v50/crop-row-divider.webp"],
            infinite: ["v41/infinity.webp"],
            sprout: ["../scene-cues/v46/sprout.webp"],
            video: ["v41/grow-video.webp"],
            track: ["v41/growth-track.webp"],
            rail: ["../seed-shop/v127/track.webp", [0, 16, 0, 16]],
            thumb: ["../seed-shop/v127/thumb.webp", [0, 16, 0, 16]],
            fill: ["v128/growth-fill.webp", [14, 0, 14, 0], [0, 0.5]],
        };
        Promise.all(Object.entries(parts).map(async ([name,args]) => {
            if (name === "video") {
                try { return [name, await window.HarvestVideoArt.sprite(app, "grow", new URL(args[0], base))]; }
                catch { /* retain the original control art */ }
            }
            return [name, await load(app, ...args)];
        }))
            .then(items => install(app, plant, grow, Object.fromEntries(items)))
            .catch(error => { status.error = error.message; });
    })();
})();
