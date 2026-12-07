(() => {
    "use strict";

    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const controlSelector = ".hg :is(.hg-entry,.hg-task-entry,.hg-close,.hg-cta,.hg-task-close,.hg-task-cta), .hg-lang select, .harvest-ad-feedback button";
    const keys = {
        KeyA: "button_left", ArrowLeft: "button_left",
        KeyD: "button_right", ArrowRight: "button_right",
        KeyW: "button_up", ArrowUp: "button_up",
        KeyS: "button_down", ArrowDown: "button_down",
    };
    const domPresses = new Map();
    const nativePresses = new Map();
    const nativeKeys = new Map();
    const dragOrigins = new Map();
    const entrances = new Map();
    const paintOffsets = new WeakMap();
    const watchedButtons = new WeakSet();
    const panelRefs = Array(6).fill(null);
    let app;
    let hud, landscapeHud;
    let drivePending = false;
    let driveReported = window.parent === window;

    function reportFirstDrive() {
        if (!drivePending) return;
        drivePending = false;
        const car = window.CarMovement?.instance;
        const controls = window.Controls?.instance;
        if (!car?.allow_input || !(car.moveForward || car.moveBackward || car.turnLeft || car.turnRight ||
            controls?.up || controls?.down || controls?.left || controls?.right)) return;
        driveReported = true;
        window.parent.postMessage("harvest:first-drive", window.location.origin);
    }

    function domControl(node) {
        const button = node instanceof Element ? node.closest(controlSelector) : null;
        return button && !button.disabled && !button.closest("[inert], [hidden]") ? button : null;
    }

    function stopDomPress(id) {
        const state = domPresses.get(id);
        if (!state) return;
        domPresses.delete(id);
        if (![...domPresses.values()].some(other => other.button === state.button)) {
            state.button.removeAttribute("data-harvest-pressed");
        }
    }

    function startDomPress(id, button, x, y) {
        if (!button) return false;
        stopDomPress(id);
        domPresses.set(id, {button, x, y});
        button.setAttribute("data-harvest-pressed", "");
        return true;
    }

    document.addEventListener("pointerdown", event => {
        if (event.button === 0) startDomPress(event.pointerId, domControl(event.target), event.clientX, event.clientY);
    }, true);
    document.addEventListener("pointermove", event => {
        const dom = domPresses.get(event.pointerId);
        if (dom && (Math.abs(event.clientX-dom.x) > 8 || Math.abs(event.clientY-dom.y) > 8)) stopDomPress(event.pointerId);
        for (const [button, origin] of dragOrigins) {
            if (origin.touch !== (event.pointerType === "touch")) continue;
            if (Math.abs(event.clientX-origin.x) > 8 || Math.abs(event.clientY-origin.y) > 8) {
                pointerRelease(button, false);
            }
        }
    }, true);
    for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
        document.addEventListener(eventName, event => {
            stopDomPress(event.pointerId);
            if (event.type === "pointercancel") {
                for (const button of dragOrigins.keys()) pointerRelease(button, false);
            }
        }, true);
    }
    document.addEventListener("focusout", event => {
        for (const [id, state] of domPresses) {
            if (state.button === event.target &&
                (typeof id === "string" || state.button instanceof HTMLSelectElement)) stopDomPress(id);
        }
    });
    document.addEventListener("change", event => {
        if (!(event.target instanceof HTMLSelectElement)) return;
        for (const [id, state] of domPresses) {
            if (state.button === event.target) stopDomPress(id);
        }
    });

    // PlayCanvas 1.77 renders each image or text on a graph node inside the
    // ElementComponent. The component's own transform supplies the input box.
    // Use those separate render nodes so shifting artwork never moves its input.
    function paintNode(element) {
        return element._image?._renderable?.node ?? element._text?._node ?? null;
    }

    function livePaint(element) {
        if (!element.enabled || element.mask || element.opacity <= 0) return null;
        for (let owner = element.entity; owner; owner = owner.parent) {
            if (!owner.enabled) return null;
        }
        return paintNode(element);
    }

    function unitOffset(element, screenPixels) {
        const [bottomLeft, bottomRight, , topLeft] = element.screenCorners;
        const width = element.calculatedWidth;
        const height = element.calculatedHeight;
        const canvasHeight = app.graphicsDevice.canvas.clientHeight;
        if (!width || !height || !canvasHeight) return null;
        const x1 = (bottomRight.x-bottomLeft.x) / width;
        const y1 = (bottomRight.y-bottomLeft.y) / width;
        const x2 = (topLeft.x-bottomLeft.x) / height;
        const y2 = (topLeft.y-bottomLeft.y) / height;
        const det = x1*y2-x2*y1;
        if (Math.abs(det) < .0001) return null;
        const distance = screenPixels*app.graphicsDevice.height/canvasHeight;
        return {x: x2*distance/det, y: -x1*distance/det};
    }

    function pressShadow(owner, face) {
        const original = face.element;
        const anchor = face === owner
            ? new pc.Vec4(original.pivot.x, original.pivot.y, original.pivot.x, original.pivot.y)
            : original.anchor.clone();
        const shadow = new pc.Entity("HarvestPressShadow");
        const artwork = original.sprite
            ? {sprite: original.sprite, spriteFrame: original.spriteFrame}
            : {texture: original.texture};
        shadow.addComponent("element", {
            type: "image", useInput: false, anchor, pivot: original.pivot.clone(),
            width: original.calculatedWidth, height: original.calculatedHeight,
            ...artwork, color: new pc.Color(.025, .08, .09), opacity: 0,
        });
        owner.insertChild(shadow, 0);
        if (face !== owner) {
            shadow.setLocalPosition(face.getLocalPosition());
            shadow.setLocalRotation(face.getLocalRotation());
            shadow.setLocalScale(face.getLocalScale());
        }
        shadow.element.drawOrder = Math.max(0, original.drawOrder-1);
        return shadow;
    }

    function insideScrollView(button) {
        for (let node = button.entity.parent; node; node = node.parent) {
            if (node.scrollview) return true;
        }
        return false;
    }

    function pointerRelease(button, linger) {
        dragOrigins.delete(button);
        const state = nativePresses.get(button);
        if (!state) return;
        state.sources.delete("pointer");
        if (!linger) state.holdUntil = 0;
    }

    function watchButton(_, button) {
        if (!button || watchedButtons.has(button)) return;
        watchedButtons.add(button);
        button.on("pressedstart", () => press(button, "pointer"));
        button.on("pressedend", () => pointerRelease(button, true));
        button.on("touchcancel", () => pointerRelease(button, false));
        button.on("touchleave", () => pointerRelease(button, false));
        for (const input of ["mousedown", "touchstart"]) {
            button.on(input, native => {
                if (!driveReported && native.event?.isTrusted && /^button_(up|down|left|right)$/.test(button.entity.name)) {
                    drivePending = true;
                }
                const physical = input === "touchstart" ? native.event?.changedTouches?.[0] : native.event;
                if (physical && nativePresses.has(button) && insideScrollView(button)) {
                    dragOrigins.set(button, {x: physical.clientX, y: physical.clientY, touch: input === "touchstart"});
                }
            });
        }
    }

    function press(button, source) {
        const owner = button.entity;
        if (!owner.enabled || !button.enabled || !button.active || !owner.element?.useInput) return;
        let state = nativePresses.get(button);
        if (!state) {
            state = {sources: new Set(), holdUntil: 0, depth: 0, last: performance.now(), visuals: null, shadow: null};
            nativePresses.set(button, state);
        }
        state.sources.add(source);
        state.holdUntil = performance.now()+70;
    }

    function initPress(button, state) {
        const owner = button.entity;
        const elements = owner.findComponents("element").filter(element => livePaint(element) &&
            (element.entity === owner || !element.useInput));
        const preferred = button.imageEntity?.element;
        const face = elements.includes(preferred) && (preferred.sprite || preferred.texture)
            ? preferred
            : elements.find(element => element.type === "image" && (element.sprite || element.texture));
        state.visuals = elements.map(element => {
            const node = paintNode(element);
            const offset = unitOffset(element, 4);
            if (!offset) return null;
            const mesh = element._image?._renderable?.meshInstance;
            const base = mesh?.getParameter("material_emissive")?.data;
            const tint = base?.length === 3 ? {mesh, base, applied: new Float32Array(3)} : null;
            return {element, node, offset, tint};
        }).filter(Boolean);
        if (face) {
            const offset = unitOffset(face, 6);
            if (offset) state.shadow = {entity: pressShadow(owner, face.entity), face, offset};
        }
    }

    function moveVisual(visual, amount, channel) {
        const {node, offset} = visual;
        if (paintNode(visual.element) !== node) return;
        let state = paintOffsets.get(node);
        if (!state) {
            if (!amount) return;
            state = {press: [0, 0], entrance: [0, 0], last: null};
            paintOffsets.set(node, state);
        }
        const p = node.getLocalPosition();
        const matches = state.last && Math.abs(p.x-state.last[0]) < .0001 && Math.abs(p.y-state.last[1]) < .0001;
        const baseX = matches ? p.x-state.press[0]-state.entrance[0] : p.x;
        const baseY = matches ? p.y-state.press[1]-state.entrance[1] : p.y;
        state[channel] = [offset.x*amount, offset.y*amount];
        const x = baseX+state.press[0]+state.entrance[0];
        const y = baseY+state.press[1]+state.entrance[1];
        if (Math.abs(x-p.x) > .0001 || Math.abs(y-p.y) > .0001) node.setLocalPosition(x, y, p.z);
        state.last = [x, y];
        if (!state.press.some(Boolean) && !state.entrance.some(Boolean)) paintOffsets.delete(node);
    }

    function tintVisual(visual, amount) {
        const tint = visual.tint;
        if (!tint || paintNode(visual.element) !== visual.node) return;
        const current = tint.mesh.getParameter("material_emissive")?.data;
        if (!current) return;
        if (!amount) {
            if (current === tint.applied) tint.mesh.setParameter("material_emissive", tint.base);
            return;
        }
        if (current !== tint.applied) tint.base = current;
        const tone = 1 - .28*amount;
        for (let i = 0; i < 3; i++) tint.applied[i] = tint.base[i]*tone;
        tint.mesh.setParameter("material_emissive", tint.applied);
    }

    function finishPress(button, state) {
        for (const visual of state.visuals || []) {
            moveVisual(visual, 0, "press");
            tintVisual(visual, 0);
        }
        state.shadow?.entity.destroy();
        dragOrigins.delete(button);
        nativePresses.delete(button);
    }

    function applyPress(button, state, now) {
        if (!button.enabled || !button.active || !button.entity.enabled) {
            finishPress(button, state);
            return;
        }
        if (!state.visuals) initPress(button, state);
        const held = state.sources.size > 0 || now < state.holdUntil;
        const step = reducedMotion.matches ? 1 : Math.min(1, (now-state.last) / 60);
        state.last = now;
        state.depth = held ? Math.min(1, state.depth+step) : Math.max(0, state.depth-step);
        if (!held && state.depth === 0) {
            finishPress(button, state);
            return;
        }
        for (const visual of state.visuals) {
            moveVisual(visual, state.depth, "press");
            tintVisual(visual, state.depth);
        }
        if (state.shadow) {
            const {entity, face, offset} = state.shadow;
            const paint = paintNode(entity.element);
            const pos = paint?.getLocalPosition();
            if (paint && pos) paint.setLocalPosition(offset.x*state.depth, offset.y*state.depth, pos.z);
            entity.element.drawOrder = Math.max(0, face.drawOrder-1);
            entity.element.opacity = .7*state.depth;
        }
    }

    function panelPaint(node) {
        const layers = [], visuals = [];
        for (const element of node.findComponents("element")) {
            const node = livePaint(element);
            if (!node || element.entity.name.endsWith("Scrim")) continue;
            const offset = unitOffset(element, 17);
            if (offset) visuals.push({element,node,offset});
            const image = element._image?._renderable?.meshInstance;
            const meshes = image ? [image] : element._text?._meshInfo?.map(item => item.meshInstance);
            for (const mesh of meshes || []) {
                const opacity = mesh?.getParameter("material_opacity")?.data;
                if (typeof opacity === "number") layers.push({mesh, opacity, applied: null});
            }
        }
        return {layers,visuals};
    }

    function fadeLayers(layers, factor) {
        for (const layer of layers) {
            const value = layer.mesh.getParameter("material_opacity")?.data;
            if (layer.applied !== null && value !== layer.applied) layer.opacity = value;
            if (typeof layer.opacity !== "number") continue;
            layer.applied = layer.opacity*factor;
            layer.mesh.setParameter("material_opacity", layer.applied);
        }
    }

    function checkPanel(index, node, now) {
        if (panelRefs[index] === node) return;
        const old = panelRefs[index];
        const previous = entrances.get(old);
        if (previous) {
            fadeLayers(previous.layers, 1);
            for (const visual of previous.visuals) moveVisual(visual, 0, "entrance");
            entrances.delete(old);
        }
        panelRefs[index] = node;
        if (node && !reducedMotion.matches) {
            const paint = panelPaint(node);
            if (paint.layers.length) entrances.set(node, {started: now, ...paint});
        }
    }

    function samplePanels(now) {
        const garage = window.UpgradeScreen?.instance;
        const plant = window.PlantScreen?.instance;
        const shop = window.ShopScreen?.instance;
        const grow = window.GrowScreen?.instance;
        checkPanel(0, garage?.cont?.enabled ? garage.cont : null, now);
        checkPanel(1, garage?.reset_progress_popup?.enabled ? garage.reset_progress_popup : null, now);
        checkPanel(2, shop?.cont?.enabled ? shop.cont : null, now);
        checkPanel(3, plant?.cont?.enabled ? plant.cont : null, now);
        checkPanel(4, plant?.cont_landscape?.enabled ? plant.cont_landscape : null, now);
        checkPanel(5, grow?.cont?.enabled ? grow.cont : null, now);
    }

    function update() {
        reportFirstDrive();
        const now = performance.now();
        samplePanels(now);
        for (const [node, state] of entrances) {
            const progress = reducedMotion.matches ? 1 : Math.min(1, (now-state.started) / 245);
            const remaining = (1-progress)**3;
            fadeLayers(state.layers, 1-.78*remaining);
            for (const visual of state.visuals) moveVisual(visual, remaining, "entrance");
            if (progress === 1) entrances.delete(node);
        }
        for (const [button, state] of nativePresses) applyPress(button, state, now);
    }

    window.addEventListener("keydown", event => {
        if (event.repeat) return;
        if (event.code === "Space" || event.code === "Enter") {
            if (startDomPress(event.code, domControl(event.target))) return;
        }
        if (!app || !window.CarMovement?.instance?.allow_input) return;
        const shortcut = event.code === "KeyM" ? "muteButton" : event.code === "KeyE" ? "changeCamera" : null;
        const name = keys[event.code];
        if (!name && !shortcut) return;
        if (!driveReported && name && event.isTrusted) drivePending = true;
        let owner;
        if (shortcut) {
            owner = app.root.findOne(node => node.enabled && node.script?.[shortcut]?.enabled);
        } else {
            hud ??= app.root.findByName("Hud");
            landscapeHud ??= app.root.findByName("HudLandscape");
            const primary = hud?.findByName(name);
            owner = primary?.enabled ? primary : landscapeHud?.findByName(name);
        }
        if (!owner?.button) return;
        nativeKeys.set(event.code, owner.button);
        press(owner.button, event.code);
    }, true);
    window.addEventListener("keyup", event => {
        stopDomPress(event.code);
        const button = nativeKeys.get(event.code);
        if (!button) return;
        nativePresses.get(button)?.sources.delete(event.code);
        nativeKeys.delete(event.code);
    }, true);

    function releaseAll() {
        for (const id of domPresses.keys()) stopDomPress(id);
        nativeKeys.clear();
        for (const [button, state] of nativePresses) finishPress(button, state);
    }

    window.addEventListener("blur", releaseAll);
    window.addEventListener("resize", releaseAll);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) releaseAll();
    });

    const deadline = performance.now()+35000;
    (function attach() {
        app = window.pc?.Application?.getApplication();
        const buttonSystem = app?.systems.button;
        if (!buttonSystem) {
            if (performance.now() < deadline) setTimeout(attach, 100);
            return;
        }
        for (const button of app.root.findComponents("button")) watchButton(button.entity, button);
        buttonSystem.on("add", watchButton);
        app.on("prerender", update);
    })();
})();
