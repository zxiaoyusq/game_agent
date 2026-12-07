
(() => {
    "use strict";
    if (!window.ResizeObserver || !window.MutationObserver || !HTMLCanvasElement.prototype.toBlob) return;

    const selectors = ".hg-panel,.hg-task-panel,.hg-row,.harvest-ad-feedback";
    const paintProperties = ["background-image", "background-size", "background-repeat", "background-origin", "background-clip", "border-image-source"];
    const frames = new Map();
    const images = new Map();

    function fourSides(value, unit) {
        const tokens = value.trim().split(/\s+/).filter(token => token !== "fill");
        if (!tokens.length || tokens.some(token => !token.endsWith(unit) || !Number.isFinite(parseFloat(token)))) return null;
        const [top, right=top, bottom=top, left=right] = tokens.map(parseFloat);
        return [top, right, bottom, left];
    }

    function imageFor(url) {
        if (!images.has(url)) {
            const image = new Image();
            image.src = url;
            images.set(url, image.decode().then(() => image, () => null));
        }
        return images.get(url);
    }

    function paint(image, settings, width, height, density) {
        const [sourceTop, sourceRight, sourceBottom, sourceLeft] = settings.slice;
        const [top, right, bottom, left] = settings.width;
        const compression = Math.min(1, width / (density * (left + right)), height / (density * (top + bottom)));
        const scale = density * compression;
        const sx = [0, sourceLeft, image.naturalWidth - sourceRight, image.naturalWidth];
        const sy = [0, sourceTop, image.naturalHeight - sourceBottom, image.naturalHeight];
        const dx = [0, Math.round(left * scale), width - Math.round(right * scale), width];
        const dy = [0, Math.round(top * scale), height - Math.round(bottom * scale), height];
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) return null;
        // Rasterize all slices onto a single grid before CSS scales the full frame.
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                const sw = sx[col + 1] - sx[col], sh = sy[row + 1] - sy[row];
                const dw = dx[col + 1] - dx[col], dh = dy[row + 1] - dy[row];
                if (sw > 0 && sh > 0 && dw > 0 && dh > 0) {
                    context.drawImage(image, sx[col], sy[row], sw, sh, dx[col], dy[row], dw, dh);
                }
            }
        }
        return canvas;
    }

    async function compose(element, state) {
        const { width, height } = element.getBoundingClientRect();
        if (!width || !height) return;
        const density = Math.min(2, window.devicePixelRatio || 1);
        const pixelsX = Math.max(1, Math.round(width * density));
        const pixelsY = Math.max(1, Math.round(height * density));
        const key = [pixelsX, pixelsY, density].join(":");
        if (key === state.pending) return;
        state.pending = key;
        const image = await imageFor(state.source);
        if (!image || !element.isConnected || state.pending !== key) return;
        const canvas = paint(image, state, pixelsX, pixelsY, density);
        if (!canvas) return;
        const bitmap = await new Promise(resolve => canvas.toBlob(resolve));
        if (!bitmap || !element.isConnected || state.pending !== key) return;

        const url = URL.createObjectURL(bitmap);
        const decoded = new Image();
        try {
            decoded.src = url;
            await decoded.decode();
            if (!element.isConnected || state.pending !== key) return;
            element.style.backgroundImage = "url('" + url + "')";
            element.style.backgroundSize = "100% 100%";
            element.style.backgroundRepeat = "no-repeat";
            element.style.backgroundOrigin = "border-box";
            element.style.backgroundClip = "border-box";
            element.style.borderImageSource = "none";
            element.dataset.harvestFrameSource = state.source;
            if (state.current) URL.revokeObjectURL(state.current);
            state.current = url;
        } catch {
            // Keep the authored CSS frame if this host disallows a generated bitmap URL.
        } finally {
            if (state.current !== url) URL.revokeObjectURL(url);
        }
    }

    const resize = new ResizeObserver(entries => {
        for (const { target } of entries) {
            if (frames.has(target)) void compose(target, frames.get(target));
        }
    });

    function attach(element) {
        if (frames.has(element)) return;
        const style = getComputedStyle(element);
        const source = /^url\("([^"]+)"\)$/.exec(style.borderImageSource)?.[1];
        const slice = fourSides(style.borderImageSlice, "");
        const width = fourSides(style.borderImageWidth, "px");
        if (!source || !slice || !width) return;
        const original = paintProperties.map(name => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]);
        frames.set(element, { source, slice, width, original, pending: null, current: null });
        resize.observe(element, { box: "border-box" });
    }

    function find(root, callback) {
        if (root.matches?.(selectors)) callback(root);
        root.querySelectorAll?.(selectors).forEach(callback);
    }

    const mutations = new MutationObserver(records => {
        for (const record of records) {
            record.addedNodes.forEach(node => find(node, attach));
            record.removedNodes.forEach(node => find(node, element => {
                if (element.isConnected) return;
                const state = frames.get(element);
                if (!state) return;
                resize.unobserve(element);
                frames.delete(element);
                state.pending = null;
                if (state.current) {
                    URL.revokeObjectURL(state.current);
                    for (const [name, value, priority] of state.original) element.style.setProperty(name, value, priority);
                    delete element.dataset.harvestFrameSource;
                }
            }));
        }
    });
    mutations.observe(document.body, { childList: true, subtree: true });
    find(document.body, attach);
    window.addEventListener("resize", () => {
        for (const [element, state] of frames) void compose(element, state);
    }, { passive: true });
})();

