(function () {
    "use strict";

    const atlasId = 240319480;
    const root = new URL(document.baseURI);
    window.HarvestPanelArt = Object.freeze({
        sprite(app, url, border, pivot, pixelsPerUnit, renderMode) {
            const atlasAsset = app.assets.get(atlasId);
            const atlas = atlasAsset?.resource;
            const key = atlasAsset?.data?.sourceFrames?.[url.pathname.slice(root.pathname.lastIndexOf("/") + 1)];
            const frame = atlas?.frames?.[key];
            if (!atlas?.texture || !frame) return null;
            const expected = [frame.border.x, frame.border.y, frame.border.z, frame.border.w];
            if (expected.some((value, i) => value !== (border[i] || 0)) ||
                frame.pivot.x !== pivot[0] || frame.pivot.y !== pivot[1]) return null;
            return new pc.Sprite(app.graphicsDevice, {atlas, frameKeys: [key], pixelsPerUnit, renderMode});
        },
    });
})();
