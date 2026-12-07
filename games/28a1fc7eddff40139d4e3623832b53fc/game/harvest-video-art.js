// Visual-only fallback for the verified overlay when its WebPs cannot be extracted.
// PlayCanvas atlas 239846315 frame 16: bottom-left rect [437,200,68,73].
(() => {
    'use strict';
    const sizes = { upgrade: [126, 90, 45], skin: [96, 68, 34], grow: [86, 68, 34] };
    let plate;
    async function decode(src) {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
    }
    window.HarvestVideoArt = Object.freeze({ async sprite(app, kind, glyphUrl) {
        const [width, height, glyphHeight] = sizes[kind];
        const [atlas, original] = await Promise.all([
            plate ||= decode('files/assets/239846315/1/atlas.png'), decode(glyphUrl)
        ]);
        if (atlas.width !== 512 || atlas.height !== 512) throw Error('Unexpected video source atlas');
        const canvas = Object.assign(document.createElement('canvas'), {width, height});
        const ctx = canvas.getContext('2d');
        // Preserve the atlas corner proportions; stretch only the centre bands.
        const sx = [0, 24, 43, 68], sy = [0, 26, 45, 73];
        const dx = [0, 24, width - 25, width], dy = [0, 26, height - 28, height];
        for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
            ctx.drawImage(atlas, 437 + sx[x], 239 + sy[y], sx[x+1]-sx[x], sy[y+1]-sy[y],
                dx[x], dy[y], dx[x+1]-dx[x], dy[y+1]-dy[y]);
        }
        // Transfer the existing central play silhouette, not the surrounding film frame.
        const crop = document.createElement('canvas');
        crop.width = Math.round(original.width * .33);
        crop.height = Math.round(original.height * .47);
        const g = crop.getContext('2d', {willReadFrequently: true});
        g.drawImage(original, Math.round(original.width * .37), Math.round(original.height * .19),
            crop.width, crop.height, 0, 0, crop.width, crop.height);
        const pixels = g.getImageData(0, 0, crop.width, crop.height);
        for (let i = 0; i < pixels.data.length; i += 4) {
            const green = pixels.data[i+1];
            pixels.data[i+3] *= Math.max(0, Math.min(1, (140-green)/45));
            pixels.data[i] = 8; pixels.data[i+1] = 57; pixels.data[i+2] = 61;
        }
        g.putImageData(pixels, 0, 0);
        const glyphWidth = glyphHeight * crop.width / crop.height;
        ctx.drawImage(crop, (width-glyphWidth)/2, (height-glyphHeight)/2-2, glyphWidth, glyphHeight);
        const texture = new pc.Texture(app.graphicsDevice, {width, height, mipmaps: false});
        texture.setSource(canvas);
        const frames = {0: {rect: new pc.Vec4(0,0,width,height), pivot: new pc.Vec2(.5,.5), border: new pc.Vec4()}};
        const page = new pc.TextureAtlas();
        page.texture = texture;
        page.frames = frames;
        return new pc.Sprite(app.graphicsDevice, {atlas: page, frameKeys: [0]});
    } });
})();
