(function () {
    "use strict";

    const driveOrder = ["button_left", "button_right", "button_down", "button_up"];
    const utilityIds = ["8bc69b3f-e207-4e26-b199-21d2b9692a61", "609a3424-6b40-49ce-a5f7-c0aecdbb35f0"];
    let lastLayout;
    let scheduleLayout;
    const hasTwoCrops = () => window.BarCont?.instance?.bars?.length === 2;

    const rect = (x, y, width, height) => ({ x, y, width, height });
    const safe = document.createElement("div");
    safe.setAttribute("aria-hidden", "true");
    safe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;" +
        "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);";
    document.body.appendChild(safe);

    function viewport(canvas) {
        const style = getComputedStyle(safe);
        const [top, right, bottom, left] = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]
            .map(side => parseFloat(style[side]) || 0);
        return {
            top, right, bottom, left,
            width: canvas.width - left - right,
            height: canvas.height - top - bottom,
        };
    }

    function shortcutSize(buttonWidth) {
        return {
            width: Math.max(22, 28 * buttonWidth / 58),
            height: Math.max(19, 24 * buttonWidth / 58),
            gap: Math.max(5, 8 * buttonWidth / 58),
        };
    }

    function bounds(canvas, hasTouchDriving, showKeyHints, twoCrops) {
        const area = viewport(canvas);
        const { top, right, bottom, left } = area;
        const unit = Math.min(area.width / 390, area.height / 720, 1.16);
        const leftX = left + 22 * unit;
        const rightX = canvas.width - right - 20 * unit;
        const tall = canvas.height >= canvas.width * 1.85;
        const utilityX = leftX + (tall ? unit : 0);
        const portrait = canvas.height > canvas.width;
        const driverBottom = canvas.height - bottom - (tall ? 31 : 26) * unit;
        const driverRight = portrait ? canvas.width - right - 23 * unit : rightX;
        const turn = {
            width: Math.max(44, (portrait ? 80 : 76) * unit),
            height: Math.max(44, (portrait ? 82 : 76) * unit),
        };
        const acceleratorHeight = Math.max(44 * 150 / 107, 106 * unit);
        const accelerator = portrait ? {
            width: Math.max(44, 77 * unit),
            height: Math.max(44, 127 * unit),
        } : { width: acceleratorHeight * 107 / 150, height: acceleratorHeight };
        const brake = {
            width: Math.max(44, (portrait ? 65 : 68) * unit),
            height: Math.max(44, (tall ? 68 : portrait ? 69 : 52) * unit),
        };
        const brakeBottom = driverBottom - (portrait ? 4 * unit : 0);
        const turnGap = (tall ? 6 : portrait ? 7 : 9) * unit;
        const pedalGap = (tall ? 8 : portrait ? 9 : 11) * unit;
        const width = Math.max(44, (tall ? 56 : 58) * unit);
        const giftTop = top + (tall ? 34 : 25) * unit;
        const utilityTop = giftTop + Math.max(width, (tall ? 60 : 58) * unit) + (tall ? 4 : 7) * unit;
        const cameraTop = utilityTop + Math.max(width, (tall ? 60 : 56) * unit) + (tall ? 2 : 4) * unit;
        const driveTop = driverBottom - turn.height;
        const gap = Math.max(4, width * 0.07);
        const gift = rect(utilityX, giftTop, width, width);
        const dualCropRow = twoCrops && portrait && tall && area.width >= 335 && area.height >= 620;
        const taskTop = cameraTop + width + Math.max(4, 5 * unit);
        const stackedTask = portrait && taskTop + width + gap <= driveTop;
        // Keep the added farm-task entry anchored to the approved vertical utility column.
        const task = stackedTask
            ? rect(utilityX, taskTop, width, width)
            : rect(utilityX + width + gap, giftTop, width, width);
        let sound = rect(utilityX, utilityTop, width, width);
        let camera = rect(utilityX, cameraTop, width, width);
        if (!portrait && hasTouchDriving && cameraTop + width + gap > driveTop) {
            const rowY = giftTop + width + gap;
            if (rowY + width + gap <= driveTop) {
                sound = rect(gift.x, rowY, width, width);
                camera = rect(task.x, rowY, width, width);
            } else {
                sound = rect(task.x + width + gap, giftTop, width, width);
                camera = rect(sound.x + width + gap, giftTop, width, width);
            }
        } else if (!portrait && showKeyHints && cameraTop + width > canvas.height - bottom) {
            const rowY = giftTop + width + gap;
            const fitsSecondRow = rowY + width <= canvas.height - bottom;
            const x = fitsSecondRow ? gift.x : task.x + task.width + gap;
            const y = fitsSecondRow ? rowY : giftTop;
            const hint = shortcutSize(width);
            sound = rect(x, y, width, width);
            camera = rect(x + width + hint.gap + hint.width + Math.max(8, gap), y, width, width);
        }
        return {
            safe: { top, right, bottom, left },
            dualCropRow,
            stackedTask,
            gift,
            task,
            utility: [sound, camera],
            drive: {
                button_left: rect(leftX, driverBottom - turn.height, turn.width, turn.height),
                button_right: rect(leftX + turn.width + turnGap, driverBottom - turn.height, turn.width, turn.height),
                button_down: rect(driverRight - accelerator.width - pedalGap - brake.width, brakeBottom - brake.height, brake.width, brake.height),
                button_up: rect(driverRight - accelerator.width, driverBottom - accelerator.height, accelerator.width, accelerator.height),
            },
        };
    }

    function fitApprovedArt(owner, child, art) {
        const angle = owner.getLocalEulerAngles().z;
        const radians = angle * Math.PI / 180;
        const sideways = Math.abs(Math.sin(radians)) > 0.5;
        const [width, height] = sideways
            ? [owner.element.height, owner.element.width] : [owner.element.width, owner.element.height];
        const scale = Math.min(width / art.reference[0], height / art.reference[1]);
        child.element.width = art.size[0] * scale;
        child.element.height = art.size[1] * scale;
        child.setLocalEulerAngles(0, 0, -angle);
        // Convert the authored screen offset to the rotated button's local axes.
        const dx = art.offset[0] * scale;
        const dy = -art.offset[1] * scale;
        const cosine = Math.cos(radians);
        const sine = Math.sin(radians);
        child.setLocalPosition(dx * cosine + dy * sine, -dx * sine + dy * cosine, child.getLocalPosition().z);
    }

    function fitDriveArt(owner) {
        const plate = owner.findByName("__hudv2_plate");
        if (plate?.harvestDrivePlate) fitApprovedArt(owner, plate, plate.harvestDrivePlate);
        const child = owner.findByName("__hudv2_glyph");
        const glyph = child?.element;
        if (!glyph?.sprite) return;
        if (child.harvestDriveGlyph) {
            fitApprovedArt(owner, child, child.harvestDriveGlyph);
            return;
        }
        const atlas = glyph.sprite.atlas.texture;
        const aspect = atlas.width / atlas.height;
        glyph.width = Math.min(owner.element.width * 0.76, owner.element.height * 0.76 * aspect);
        glyph.height = glyph.width / aspect;
    }

    function place(app, entity, target, canvas) {
        const element = entity?.element;
        const scale = element?.screen?.screen?.scale;
        if (!scale) return false;
        const x = app.graphicsDevice.width / canvas.width / scale;
        const y = app.graphicsDevice.height / canvas.height / scale;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        element.anchor = new pc.Vec4(0, 0, 0, 0);
        element.pivot = new pc.Vec2(0.5, 0.5);
        // Left and right use the original vertically authored sprite rotated 90°.
        const turns = Math.abs(entity.getLocalEulerAngles().z % 180);
        const sideways = Math.abs(turns - 90) < 1;
        element.width = sideways ? target.height * y : target.width * x;
        element.height = sideways ? target.width * x : target.height * y;
        entity.setLocalPosition((target.x + target.width / 2) * x,
            (canvas.height - target.y - target.height / 2) * y, entity.getLocalPosition().z);
        fitDriveArt(entity);
        return true;
    }

    const entrySelector = ".hg .hg-entry, .hg .hg-task-entry";

    function nativeModal() {
        const garage = window.UpgradeScreen?.instance;
        const shop = window.ShopScreen?.instance;
        const plant = window.PlantScreen?.instance;
        const grow = window.GrowScreen?.instance;
        if (garage?.reset_progress_popup?.enabled) {
            return { dim: true, parts: [garage.reset_progress_popup, garage.close_pop_up_button] };
        }
        if (garage?.cont?.enabled) {
            const backing = garage.cont.children.find(node => node.name === "Image" && node.element && !node.button);
            return { dim: true, parts: [backing, garage.close_button, garage.reset_progress_button] };
        }
        if (shop?.cont?.enabled) {
            const panel = shop.cont;
            return { dim: true, parts: [panel.findByName("background"), panel.findByName("SeedShopTitlePlate"), shop.close_button] };
        }
        if (plant?.cont_visible) {
            const portrait = plant.cont.enabled;
            const panel = portrait ? plant.cont : plant.cont_landscape;
            return { dim: false, parts: [panel.findByName("background"), panel.findByName("CropPanelTitlePlate"),
                portrait ? plant.close_button : plant.close_button_landscape] };
        }
        if (grow?.cont?.enabled) {
            const panel = grow.cont;
            return { dim: false, parts: [panel.findByName("background"), panel.findByName("CropPanelTitlePlate"), grow.close_button] };
        }
        return null;
    }

    function fitModalEntries(device, canvas) {
        const html = document.documentElement;
        const modal = nativeModal();
        if (!modal && !html.classList.contains("harvest-native-modal")) return;
        const entries = document.querySelectorAll(entrySelector);
        const view = canvas.getBoundingClientRect();
        const bounds = [];
        for (const part of modal?.parts || []) {
            if (!part?.element || !part.enabled) continue;
            const corners = part.element.screenCorners;
            const xs = corners.map(point => view.left + point.x * view.width / device.width);
            const ys = corners.map(point => view.bottom - point.y * view.height / device.height);
            bounds.push({ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) });
        }
        window.HarvestL10n?.setHudModalBounds(bounds);
        html.classList.toggle("harvest-native-modal", Boolean(modal));
        html.classList.toggle("harvest-native-modal-dim", Boolean(modal?.dim));
        for (const entry of entries) {
            const area = entry.getBoundingClientRect();
            const overlaps = bounds.some(box => area.left < box.right && box.left < area.right &&
                area.top < box.bottom && box.top < area.bottom);
            entry.toggleAttribute("inert", Boolean(modal));
            entry.classList.toggle("harvest-modal-covered", overlaps);
        }
    }

    function install(app) {
        const canvas = app.graphicsDevice.canvas;
        function activeHud() {
            const utility = utilityIds.map(id => app.root.findByGuid(id));
            const driving = ["Hud", "HudLandscape"].map(name => app.root.findByName(name));
            if (utility.some(entity => !entity?.element) || driving.some(entity => !entity?.screen)) return null;
            return { utility, driving };
        }
        if (!activeHud()) return false;

        const keyboardArt = new URL("ui/garage/v40/close-plate.webp", document.baseURI);
        let keyboardPlate = null;
        let waitingForPlate = false;
        let placedTwoCrops;

        function keyPlate() {
            if (keyboardPlate) return keyboardPlate;
            keyboardPlate = window.HarvestPanelArt?.sprite(app, keyboardArt, [], [0.5, 0.5], 1,
                pc.SPRITE_RENDERMODE_SIMPLE);
            if (keyboardPlate || waitingForPlate) return keyboardPlate;
            // The same approved cut is available when native atlas loading fails.
            waitingForPlate = true;
            const file = new Image();
            file.src = keyboardArt.href;
            file.decode().then(() => {
                const texture = new pc.Texture(app.graphicsDevice, {width:file.width, height:file.height, mipmaps:false});
                texture.setSource(file);
                const atlas = new pc.TextureAtlas();
                atlas.texture = texture;
                atlas.frames = {0:{
                    rect:new pc.Vec4(0, 0, file.width, file.height),
                    pivot:new pc.Vec2(0.5, 0.5),
                    border:new pc.Vec4(0, 0, 0, 0),
                }};
                keyboardPlate = new pc.Sprite(app.graphicsDevice, {atlas, frameKeys:[0]});
                schedule();
            }).catch(() => {});
            return null;
        }

        function layoutKeyHint(owner, target, nativeName) {
            const text = owner.script?.[nativeName]?.text;
            if (app.touch || !text?.enabled || !text.element) return;
            const unitsX = owner.element.width / target.width;
            const unitsY = owner.element.height / target.height;
            const { width, height, gap } = shortcutSize(target.width);
            const x = owner.element.width / 2 + (gap + width / 2) * unitsX;
            const placement = (node) => {
                const element = node.element;
                element.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
                element.pivot = new pc.Vec2(0.5, 0.5);
                element.width = width * unitsX;
                element.height = height * unitsY;
                node.setLocalPosition(x, 0, node.getLocalPosition().z);
            };
            const label = text.element;
            label.autoWidth = false;
            label.autoHeight = false;
            label.alignment = new pc.Vec2(0.5, 0.5);
            label.fontSize = Math.max(11, 14 * target.width / 58) * unitsY;
            label.color = new pc.Color(1, 0.96, 0.84);
            label.outlineThickness = 0.14;
            label.text = label.text.replace(/^\[([ME])\]$/, "$1");
            placement(text);

            const sprite = keyPlate();
            if (!sprite) return;
            let art = owner.findByName("HarvestKeyboardBadge");
            if (!art) {
                art = new pc.Entity("HarvestKeyboardBadge");
                art.addComponent("element", {type:"image", sprite, useInput:false});
                owner.insertChild(art, owner.children.indexOf(text));
            }
            placement(art);
        }

        function apply() {
            const hud = activeHud();
            if (!hud) return;
            const { utility, driving } = hud;
            const view = canvas.getBoundingClientRect();
            if (view.width <= 0 || view.height <= 0) return;
            const hasTouchDriving = driving.some(group => group.findByName("button_left")?.enabled);
            placedTwoCrops = hasTwoCrops();
            const layout = bounds(view, hasTouchDriving, !app.touch, placedTwoCrops);
            for (const hud of driving) {
                for (const name of driveOrder) place(app, hud.findByName(name), layout.drive[name], view);
            }
            utility.forEach((entity, index) => {
                place(app, entity, layout.utility[index], view);
                layoutKeyHint(entity, layout.utility[index], index === 0 ? "muteButton" : "changeCamera");
                const child = entity.children.find(node => node.name !== "HarvestKeyboardBadge" && node.name !== "__hudv2_plate" && node.element?.type === "image");
                if (!child) return;
                const icon = child.element;
                if (child.harvestUtilityGlyph) {
                    icon.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
                    icon.pivot = new pc.Vec2(0.5, 0.5);
                    const sprite = icon.sprite;
                    const frame = sprite?.atlas?.frames[sprite.frameKeys[0]]?.rect;
                    const aspect = frame ? frame.z / frame.w : 1;
                    icon.width = Math.min(entity.element.width, entity.element.height * aspect);
                    icon.height = icon.width / aspect;
                    child.setLocalPosition(0, 0, child.getLocalPosition().z);
                } else {
                    const height = entity.element.height * (index === 0 ? 0.66 : 0.50);
                    icon.height = height;
                    icon.width = height * (index === 0 ? 1 : 1.6);
                }
            });
            const page = document.documentElement.style;
            page.setProperty("--harvest-gift-left", view.left + layout.gift.x + "px");
            page.setProperty("--harvest-gift-top", view.top + layout.gift.y + "px");
            page.setProperty("--harvest-gift-size", layout.gift.width + "px");
            page.setProperty("--harvest-gift-height", layout.gift.height + "px");
            page.setProperty("--harvest-task-left", view.left + layout.task.x + "px");
            page.setProperty("--harvest-task-top", view.top + layout.task.y + "px");
            page.setProperty("--harvest-task-height", layout.task.height + "px");
            lastLayout = layout;
        }

        let pending;
        function schedule() {
            cancelAnimationFrame(pending);
            pending = requestAnimationFrame(apply);
        }
        scheduleLayout = schedule;
        app.graphicsDevice.on("resizecanvas", schedule);
        app.on("prerender", () => {
            if (placedTwoCrops !== hasTwoCrops()) apply();
            fitModalEntries(app.graphicsDevice, canvas);
        });
        const observer = new ResizeObserver(schedule);
        observer.observe(canvas);
        // The env() insets can change while the canvas keeps the same size.
        observer.observe(safe, { box: "border-box" });
        window.addEventListener("resize", schedule, { passive: true });
        schedule();
        return true;
    }

    window.HarvestHudPlacement = Object.freeze({ report: () => lastLayout, viewport, fitDriveArt, nativePanelOpen: () => Boolean(nativeModal()),
        refresh: () => scheduleLayout?.() });
    const started = performance.now();
    (function wait() {
        const app = window.pc?.Application?.getApplication();
        if (app && install(app)) return;
        if (performance.now() - started < 30000) setTimeout(wait, 100);
    })();
})();
