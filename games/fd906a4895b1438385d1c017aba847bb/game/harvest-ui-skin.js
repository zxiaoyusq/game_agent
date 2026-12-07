/*
 * harvest-ui-skin.js — installs the approved HUD v2 pieces onto the real native
 * controls.
 *
 * The pieces are transparent plate/button backgrounds delivered by the supervisor
 * (working/reskin/generated/20261127-ui-all/native-hud-v2/, manifest.json is
 * authoritative for path, hash and size). This module is the only thing that
 * applies them.
 *
 * RULES IT ENFORCES (a piece that fails any gate is skipped and reported)
 *   1. Manifest and file hash must match; the file's real pixel size must equal
 *      the declared size.
 *   2. Plates and buttons must have a transparent outer ring, so a rectangular
 *      JPEG-style edge can never be wired in.
 *   3. A piece is applied ONLY to elements that already used the original sprite
 *      asset it replaces. A single full-screen effect image can therefore never
 *      be wired in: there is no code path that paints one.
 *   4. The 9-slice contract is inherited from the ORIGINAL frame, scaled to the
 *      new source size so the DISPLAYED corner radius is unchanged (border is a
 *      fraction of the source: 20/56 on the old panel becomes 26/72 on the new
 *      one, because the delivered panel is 72x72 against a 56x56 original).
 *   5. Nothing else about the element changes: width, height, anchor, pivot,
 *      opacity, colour, useInput, rotation and its script stay exactly as they
 *      were, so hit areas, mirroring, states and the main entry are untouched.
 *   6. The three drive pieces are backgrounds only. The original frames bake the
 *      plate and the arrow/chevrons into one image, so the glyph is separated out
 *      of the REAL atlas at runtime (luminance + alpha key) and drawn by a child
 *      element above the new plate, inheriting the parent's mirroring.
 *
 * Without a manifest the module is a no-op and says so; it never invents art.
 *
 * Public API (window.HarvestUiSkin)
 *   install(options)  load and apply; resolves to the report
 *   report()          last report
 *   pending()         pieces the registry still expects but has not received
 */
(function () {
    "use strict";
    if (window.HarvestUiSkin) return;

    const DEFAULT_PIECE_DIR = "ui/native-hud-v2/";
    const ATLAS_URL = "files/assets/239846315/1/atlas.png";
    const GLYPH_URL = "files/assets/239846315/1/atlas.png";

    /* What the registry expects, keyed by the original sprite asset each piece
     * replaces. Used for `pending()` and to know which pieces carry a glyph. */
    const EXPECTED = [
        { id: "panel_teal_9slice", replacesSpriteAsset: 239846394, glyphFromFrame: null },
        { id: "primary_lime_9slice", replacesSpriteAsset: 239846354, glyphFromFrame: null },
        { id: "crop_circle_teal", replacesSpriteAsset: 239846339, glyphFromFrame: null },
        { id: "drive_turn_teal", replacesSpriteAsset: 239846331, glyphFromFrame: "1" },
        { id: "drive_accelerator_teal", replacesSpriteAsset: 239846324, glyphFromFrame: "2" },
        { id: "drive_brake_teal", replacesSpriteAsset: 239846326, glyphFromFrame: "3" }
    ];

    let lastReport = { installed: false, reason: "not-run", pieces: [] };

    function app() {
        return window.pc && window.pc.Application && window.pc.Application.getApplication();
    }

    function markDirty() {
        const application = app();
        if (application && application.renderNextFrame !== undefined) application.renderNextFrame = true;
    }

    async function sha256Hex(buffer) {
        const digest = await crypto.subtle.digest("SHA-256", buffer);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }

    /* Transparent outer ring check, straight from the delivered bytes. */
    async function inspectPixels(bitmap, maxEdge) {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        let ringTotal = 0;
        let ringTransparent = 0;
        const at = (x, y) => data[(y * bitmap.width + x) * 4 + 3];
        for (let x = 0; x < bitmap.width; x += 1) {
            ringTotal += 2;
            if (at(x, 0) < 8) ringTransparent += 1;
            if (at(x, bitmap.height - 1) < 8) ringTransparent += 1;
        }
        for (let y = 0; y < bitmap.height; y += 1) {
            ringTotal += 2;
            if (at(0, y) < 8) ringTransparent += 1;
            if (at(bitmap.width - 1, y) < 8) ringTransparent += 1;
        }
        return {
            width: bitmap.width,
            height: bitmap.height,
            alphaRingTransparentRatio: ringTotal ? ringTransparent / ringTotal : 0,
            imageData: data,
            tooLargeForOneControl: bitmap.width > maxEdge || bitmap.height > maxEdge
        };
    }

    /* Separate the light glyph out of a real atlas frame, at runtime, from the
     * shipped atlas. No new art is created: the plate is dropped and the arrow or
     * chevrons that the game already draws are kept. */
    function glyphSpriteFromAtlas(application, frame, atlasImage) {
        const canvas = document.createElement("canvas");
        canvas.width = frame.width;
        canvas.height = frame.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        // rect is bottom-origin in texture space; recompute the top-left.
        const top = atlasImage.height - frame.y - frame.height;
        ctx.drawImage(atlasImage, frame.x, top, frame.width, frame.height, 0, 0, frame.width, frame.height);
        const image = ctx.getImageData(0, 0, frame.width, frame.height);
        const data = image.data;
        let kept = 0;
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
            if (a > 40 && Math.min(r, g, b) > 150) {
                kept += 1;
            } else {
                data[i + 3] = 0;
            }
        }
        ctx.putImageData(image, 0, 0);
        const texture = new pc.Texture(application.graphicsDevice, {
            width: frame.width, height: frame.height, format: pc.PIXELFORMAT_R8_G8_B8_A8, mipmaps: false
        });
        texture.setSource(canvas);
        texture.upload();
        const atlas = new pc.TextureAtlas();
        atlas.texture = texture;
        atlas.frames = {
            0: {
                rect: new pc.Vec4(0, 0, frame.width, frame.height),
                pivot: new pc.Vec2(0.5, 0.5),
                border: new pc.Vec4(0, 0, 0, 0)
            }
        };
        const sprite = new pc.Sprite(application.graphicsDevice, {
            atlas, frameKeys: [0], pixelsPerUnit: 1, renderMode: pc.SPRITE_RENDERMODE_SIMPLE
        });
        return { sprite, coverage: kept / (frame.width * frame.height) };
    }

    /* A child element that draws the glyph over the new plate. It inherits the
     * parent's transform, so left/right mirroring and rotation keep working. */
    function ensureGlyphLayer(parentEntity, parentElement, sprite) {
        const name = "__hudv2_glyph";
        let child = parentEntity.findByName(name);
        if (!child) {
            child = new pc.Entity(name);
            child.addComponent("element", {
                type: "image",
                anchor: [parentElement.anchor.x, parentElement.anchor.y, parentElement.anchor.z, parentElement.anchor.w],
                pivot: [parentElement.pivot.x, parentElement.pivot.y],
                width: parentElement.width,
                height: parentElement.height,
                useInput: false,
                opacity: 1,
                color: new pc.Color(1, 1, 1)
            });
            parentEntity.addChild(child);
        }
        const element = child.element;
        element.sprite = sprite;
        element.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
        element.pivot = new pc.Vec2(0.5, 0.5);
        const [, , artWidth, artHeight] = frameRectOf(sprite);
        const aspect = artWidth / artHeight;
        element.width = Math.min(parentElement.width * 0.76, parentElement.height * 0.76 * aspect);
        element.height = element.width / aspect;
        child.setLocalPosition(0, 0, child.getLocalPosition().z);
        element.useInput = false;
        element.color.set(1, 1, 1);
        return child;
    }

    async function loadManifest(baseUrl) {
        const response = await fetch(new URL("manifest.json", baseUrl).href, { cache: "no-store" });
        if (!response.ok) throw new Error(`manifest HTTP ${response.status}`);
        return response.json();
    }

    /* The Application object exists long before the scene's assets finish loading,
     * so wait until each needed sprite asset is not merely loaded but actually
     * usable: its atlas frame must exist, because the original border and pivot are
     * read from that frame. */
    async function waitForAssets(application, ids, timeoutMs) {
        const usable = (id) => {
            const asset = application.assets.get(id);
            const sprite = asset && asset.resource;
            if (!sprite || !sprite.atlas || !sprite.frameKeys || !sprite.frameKeys.length) return false;
            const frames = sprite.atlas.frames;
            return !!(frames && frames[sprite.frameKeys[0]] && frames[sprite.frameKeys[0]].rect);
        };
        const deadline = performance.now() + timeoutMs;
        const missingNow = () => ids.filter((id) => !usable(id));
        while (missingNow().length && performance.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 120));
        }
        return missingNow();
    }

    /* The atlas frame a sprite draws, as [x, y, w, h]. Two different sprite assets
     * in this export can share one atlas frame, so elements are matched by the frame
     * they actually draw and not only by asset identity. */
    function frameRectOf(sprite) {
        if (!sprite || !sprite.atlas || !sprite.frameKeys || !sprite.frameKeys.length) return null;
        const frame = sprite.atlas.frames[sprite.frameKeys[0]];
        if (!frame || !frame.rect) return null;
        return [frame.rect.x, frame.rect.y, frame.rect.z, frame.rect.w];
    }

    /* Residual HUD states: the delivered plates are correct, but the original
     * authored tint and opacity on top of them wash the approved art out — the crop
     * ring reads pale because its disc is tinted navy at 0.2 opacity, and the
     * balance plate and cargo track carry a teal tint at 0.65.
     *
     * This stage only removes that old styling so the delivered art renders as
     * designed. It matches on the ORIGINAL atlas frame plus the element's size, so
     * it cannot reach an unrelated control, and it never changes size, position,
     * pivot, anchor, script or input. Elements inside the reset dialog are not in
     * this list.
     */

    /* Residual styling is cleared on EXACT nodes, never by size alone: several
     * panels' close buttons are 60x60 on the same plate, and the reset dialog must
     * not be touched. Each rule names the node it may change, and a size guard where
     * two sibling nodes share a path. */
    const HUD_POLISH = [
        {
            id: "ring.disc", pieceId: "crop_circle_teal", pathSuffix: "/RadialBar",
            color: [1, 1, 1], opacity: 1,
            why: "crop ring disc: was tinted navy (0.208,0.282,0.408) at 0.65 opacity"
        },
        {
            id: "hud.balance_plate", pieceId: "panel_teal_9slice", pathExact: "Root/2D Screen/Image",
            width: 120, height: 50, color: [1, 1, 1], opacity: 1,
            why: "balance plate: was tinted teal (0.015,0.31,0.37) at 0.65 opacity"
        },
        {
            id: "hud.cargo_track", pieceId: "panel_teal_9slice", pathExact: "Root/2D Screen/Image",
            width: 45, height: 320, color: [1, 1, 1], opacity: 1,
            why: "cargo track: was tinted teal at 0.65 opacity"
        },
        {
            id: "hud.sound_camera_plate", pieceId: "panel_teal_9slice", pathExact: "Root/2D Screen/Button",
            guids: ["8bc69b3f-e207-4e26-b199-21d2b9692a61", "609a3424-6b40-49ce-a5f7-c0aecdbb35f0"],
            color: [1, 1, 1], opacity: 1,
            why: "sound and camera buttons: same family, were tinted teal at 0.65 opacity"
        }
    ];

    function polishReport() {
        return HUD_POLISH.map((rule) => ({ id: rule.id, applied: 0, matched: 0, why: rule.why }));
    }

    function ruleMatches(rule, element) {
        if (rule.guids) return rule.guids.includes(element.entity.getGuid());
        const path = element.entity.getPath();
        if (rule.pathExact && path !== rule.pathExact) return false;
        if (rule.pathSuffix && !path.endsWith(rule.pathSuffix)) return false;
        if (rule.width !== undefined && Math.round(element.width) !== rule.width) return false;
        if (rule.height !== undefined && Math.round(element.height) !== rule.height) return false;
        return true;
    }

    /* Restricting to elements a piece actually replaced keeps this order-independent
     * (by now they draw the new sprite, not the original frame). Each rule pins the
     * elements it first matched, because the layout stage later resizes them and the
     * size guard would no longer identify them. */
    const polishPinned = new Map();
    function applyPolish(report) {
        let changed = false;
        for (const rule of HUD_POLISH) {
            if (report.upper.live && (rule.id === "hud.cargo_track" || rule.id === "hud.balance_plate")) continue;
            const bucket = swappedByPiece.get(rule.pieceId);
            if (!bucket) continue;
            if (!polishPinned.has(rule.id)) {
                const matched = new Set();
                for (const element of bucket) if (ruleMatches(rule, element)) matched.add(element);
                if (!matched.size) continue;
                polishPinned.set(rule.id, matched);
            }
            const entry = report.polish.find((row) => row.id === rule.id);
            for (const element of polishPinned.get(rule.id)) {
                if (rule.id === "hud.sound_camera_plate" && element.entity.findByName("__hudv2_plate")) continue;
                if (entry) entry.matched += 1;
                const sameColor = element.color
                    && Math.abs(element.color.r - rule.color[0]) < 1e-3
                    && Math.abs(element.color.g - rule.color[1]) < 1e-3
                    && Math.abs(element.color.b - rule.color[2]) < 1e-3;
                const sameOpacity = Math.abs((element.opacity === undefined ? 1 : element.opacity) - rule.opacity) < 1e-3;
                if (sameColor && sameOpacity) continue;
                element.opacity = rule.opacity;
                if (element.color) element.color = new pc.Color(...rule.color);
                if (entry) {
                    entry.applied += 1;
                    if (entry.targets === undefined) entry.targets = [];
                    if (entry.targets.length < 6) entry.targets.push(element.entity.getPath());
                }
                changed = true;
            }
        }
        return changed;
    }

    /* ------------------------------------------------------------------ */
    /* Upper HUD: the two approved runtime images                          */
    /*                                                                     */
    /* hud-cash-stack.png  replaces ONLY the banknote node inside the       */
    /*   balance plate; the amount keeps coming from the native text node.  */
    /* hud-cargo-track.png is a static empty track (its four ticks are in    */
    /*   the cut-out) drawn BEHIND the group, so the fill stripes, the       */
    /*   percentage and the crop badge stay live data nodes above it.        */
    /* Both are hash-checked; the drawn size is derived from the measured    */
    /* visible alpha box so neither can be stretched.                        */
    /* ------------------------------------------------------------------ */
    const DEFAULT_UPPER_DIR = "ui/hud-upper-v3/";
    const UPPER_ASSETS = [
        {"id": "hud-cash-stack", "file": "assets/v38/cash-stack.png", "size": [92, 82], "sha256": "3cc893f9b679a7668a2eb90c2a893eff16a07ff299bb0bad0773eeb61922b46a", "role": "banknote"},
        {"id": "hud-cargo-track", "file": "assets/v38/cargo-track.png", "size": [102, 570], "sha256": "040aac32708ec8faafb52bee3448d728c570b7b69b2bf0e5a1ebc0a1e2ea4098", "role": "cargoTrack"},
        {"id": "hud-balance-plate", "file": "assets/v38/balance-plate.png", "size": [206, 118], "sha256": "83bb6c8ae609d327c89ba17a42bed1d2e407a4132da427d100063e2833d81c91", "role": "balancePlate"},
        {"id": "hud-cargo-badge", "file": "assets/v38/cargo-badge.png", "size": [106, 160], "sha256": "eed88ed8b48f7fdbead51363ebac435faa29b5b3657691b2abfe70231ca38d24", "role": "badgePlate"},
        {"id": "crop-ring-disc", "file": "assets/v38/crop-disc.png", "size": [184, 222], "sha256": "fee65bf594a2ad634177bfa9d2e9d1f5c1bff0716e01dcb272878511cf7565b6", "role": "cropRingDisc"},
        {"id": "hud-cane-glyph", "file": "assets/v38/cane-hud.png", "size": [88, 106], "sha256": "b238727a4f72d7e98a9632b294c0b4ce931b254a66218b73094b7757400968da", "role": "caneGlyph", "optional": true},
        {"id": "hud-cargo-fill", "file": "assets/v38/cargo-fill.png", "size": [80, 52], "sha256": "eadf49c3d4ebaddf56354101263f9aaa2910a1193e3e4d08f037dca4f5573fe7", "role": "cargoFill", "optional": true, "border": [8, 5, 8, 12]},
        {"id": "crop-ring-fill", "file": "assets/crop-ring-fill.webp", "size": [192, 192], "sha256": "0cb5d4ab425a5dfe74aef491de676e378de08ea5c615e1283da9f7752862a2dd", "role": "cropRing", "optional": true}
    ];

    /* Visible alpha box and the proportional size for a target box. */
    async function measureVisible(bitmap) {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        let minX = bitmap.width, minY = bitmap.height, maxX = -1, maxY = -1;
        for (let y = 0; y < bitmap.height; y += 1) {
            for (let x = 0; x < bitmap.width; x += 1) {
                if (data[(y * bitmap.width + x) * 4 + 3] < 8) continue;
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
        if (maxX < 0) return null;
        const width = maxX - minX + 1;
        const height = maxY - minY + 1;
        return { minX, minY, width, height, aspect: width / height };
    }

    /* Largest size with the given aspect that fits the box. */
    function fitInside(aspect, boxWidth, boxHeight) {
        const byWidth = { width: boxWidth, height: boxWidth / aspect };
        const byHeight = { width: boxHeight * aspect, height: boxHeight };
        return byWidth.height <= boxHeight ? byWidth : byHeight;
    }

    function upperReport() {
        return {
            dir: null, installed: false,
            cash: { applied: 0, target: null, visible: null, drawn: null },
            track: { applied: 0, target: null, visible: null, drawn: null },
            notes: []
        };
    }

    function readAssetBytes(baseUrl, items) {
        return new Map(items.map(({id, file}) => [id,
            fetch(new URL(file, baseUrl).href).then(async response => {
                if (!response.ok) return { error: `HTTP ${response.status}` };
                return { buffer: await response.arrayBuffer() };
            }).catch(error => ({ error: error.message }))]));
    }

    async function loadUiSprites(application, assets, notes, definitions) {
        const prepared = await Promise.all(definitions.map(async asset => {
            const { buffer, error } = await assets.get(asset.id);
            if (error && asset.optional) return { note: `${asset.id}: ${error}` };
            if (error) throw new Error(`${asset.id}: ${error}`);
            const hash = await sha256Hex(buffer);
            if (hash.toLowerCase() !== asset.sha256) return { note: `${asset.id}: sha256 mismatch (${hash.slice(0, 12)} != ${asset.sha256.slice(0, 12)})` };
            const bitmap = await createImageBitmap(new Blob([buffer]));
            if (bitmap.width !== asset.size[0] || bitmap.height !== asset.size[1]) return { note: `${asset.id}: size ${bitmap.width}x${bitmap.height} != ${asset.size.join("x")}` };
            const visible = await measureVisible(bitmap);
            if (!visible) return { note: `${asset.id}: fully transparent` };
            return { asset, bitmap, visible };
        }));
        const sprites = {};
        for (const { asset, bitmap, visible, note } of prepared) {
            if (note) { notes.push(note); continue; }
            const texture = new pc.Texture(application.graphicsDevice, {
                width: bitmap.width, height: bitmap.height, format: pc.PIXELFORMAT_R8_G8_B8_A8, mipmaps: false
            });
            texture.setSource(bitmap);
            texture.upload();
            const atlas = new pc.TextureAtlas();
            atlas.texture = texture;
            atlas.frames = {
                0: {
                    rect: new pc.Vec4(0, 0, bitmap.width, bitmap.height),
                    pivot: new pc.Vec2(0.5, 0.5),
                    border: new pc.Vec4(...(asset.border || [0, 0, 0, 0]))
                }
            };
            sprites[asset.id] = {
                sprite: new pc.Sprite(application.graphicsDevice, {
                    atlas, frameKeys: [0], pixelsPerUnit: asset.border ? 2 : 1, renderMode: asset.border ? pc.SPRITE_RENDERMODE_SLICED : pc.SPRITE_RENDERMODE_SIMPLE
                }),
                visible,
                size: asset.size,
                role: asset.role,
                bitmap: asset.role === "cropRing" ? bitmap : null
            };
        }
        return sprites;
    }

    function layoutReport() {
        return [
            { id: "ring.group", applied: 0, after: null },
            { id: "balance.group", applied: 0, after: null },
            { id: "cargo.group", applied: 0, after: null }
        ];
    }

    function cssBounds(entity, app, view) {
        const corners = entity.element.screenCorners;
        const xs = corners.map(point => point.x * view.width / app.graphicsDevice.width);
        const ys = corners.map(point => view.height - point.y * view.height / app.graphicsDevice.height);
        return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    }

    function position(entity, x, y, width, height, anchor = 0.5, pivotY = 0.5) {
        const e = entity.element;
        if (e.anchor.x !== anchor || e.anchor.y !== anchor || e.anchor.z !== anchor || e.anchor.w !== anchor) {
            e.anchor = new pc.Vec4(anchor, anchor, anchor, anchor);
        }
        if (e.pivot.x !== 0.5 || e.pivot.y !== pivotY) e.pivot = new pc.Vec2(0.5, pivotY);
        e.width = width;
        e.height = height;
        entity.setLocalPosition(x, y, entity.getLocalPosition().z);
    }

    function positionOnCanvas(entity, box, app, view) {
        const parent = entity.parent;
        const parentBox = parent.element
            ? cssBounds(parent, app, view)
            : { x: 0, y: 0, width: view.width, height: view.height };
        const screen = entity.element.screen?.screen;
        const scaleX = screen.scale * view.width / app.graphicsDevice.width;
        const scaleY = screen.scale * view.height / app.graphicsDevice.height;
        const fromParentX = parent.element && parent.element.width > 0 && parentBox.width > 0 ? parentBox.width / parent.element.width : scaleX;
        const fromParentY = parent.element && parent.element.height > 0 && parentBox.height > 0 ? parentBox.height / parent.element.height : scaleY;
        const scale = entity.getLocalScale();
        position(entity,
            (box.x + box.width / 2 - parentBox.x) / fromParentX,
            (parentBox.y + parentBox.height - box.y - box.height / 2) / fromParentY,
            box.width / (fromParentX * scale.x),
            box.height / (fromParentY * scale.y), 0);
    }

    function overlay(parent, name, sprite, index = 0) {
        let child = parent.children.find(entity => entity.name === name);
        if (!child) {
            child = new pc.Entity(name);
            child.addComponent("element", { type: "image", useInput: false });
            parent.insertChild(child, index);
        }
        child.element.sprite = sprite;
        return child;
    }

    function label(entity, logicalHeight, fontSize) {
        const e = entity.element;
        e.autoWidth = false;
        e.autoHeight = false;
        e.wrapLines = false;
        e.autoFitWidth = true;
        e.maxFontSize = fontSize;
        e.minFontSize = Math.max(6, fontSize * 0.45);
        e.fontSize = fontSize;
        e.height = logicalHeight;
        e.outlineThickness = 0;
        e.color = new pc.Color(1, 0.95, 0.82);
    }

    function numericLabel(entity, logicalHeight, fontSize) {
        const element = entity.element;
        window.HarvestL10n?.styleModalText(element);
        label(entity, logicalHeight, fontSize);
        element.minFontSize = 1;
        element.autoFitHeight = true;
    }

    function cropRing(application, bar, art, discArt) {
        const root = bar.entity;
        const disc = overlay(root, "HarvestCropDisc", discArt.sprite);
        const track = overlay(root, "HarvestCropArcTrack", art.sprite, 1);
        track.element.opacity = 0;
        const layer = overlay(root, "HarvestCropArcFill", null, 2);
        const surface = document.createElement("canvas");
        surface.width = art.bitmap.width;
        surface.height = art.bitmap.height;
        const ctx = surface.getContext("2d");
        const texture = new pc.Texture(application.graphicsDevice, {
            width: surface.width, height: surface.height, mipmaps: false,
            format: pc.PIXELFORMAT_R8_G8_B8_A8
        });
        texture.setSource(surface);
        layer.element.texture = texture;
        layer.enabled = false;
        bar.bar_mask.enabled = false;
        if (bar.background !== root) bar.background.enabled = false;
        root.once("destroy", () => texture.destroy());

        let percent = 0;
        return {
            fit(width, height) {
                position(disc, 0, 0, width, height);
                position(track, 0, 0, width * 0.94, height * 0.94);
                position(layer, 0, 0, width * 0.94, height * 0.94);
            },
            show(value) {
                // The original disc can change opacity when a field matures.
                if (root.element.opacity !== 0) root.element.opacity = 0;
                const next = Math.floor(100 * Math.max(0, Math.min(1, value || 0)));
                if (percent === next) return;
                percent = next;
                layer.enabled = percent > 0;
                if (!layer.enabled) return;
                const size = surface.width;
                const c = size / 2;
                const start = -Math.PI / 2;
                const end = start + Math.PI * 2 * percent / 100;

                ctx.clearRect(0, 0, size, size);
                ctx.save();
                if (percent < 100) {
                    // Keep one continuous cap at low progress, centered on the
                    // painted circle's highlight and inner edge.
                    ctx.lineCap = "round";
                    ctx.lineWidth = size * 0.107;
                    ctx.beginPath();
                    ctx.arc(c, c, size * 0.447, start, end);
                    ctx.stroke();
                    ctx.globalCompositeOperation = "source-in";
                }
                ctx.drawImage(art.bitmap, 0, 0);
                ctx.restore();
                texture.upload();
            },
            percent: () => percent
        };
    }

    const cueAtlasId = 240319455;
    const waypointDiscId = 240319456;
    const waypointArrowId = 240319457;
    const routeSigns = [
        ["f640f5e4-6fbf-46cb-943b-8e57c57acf3a", "HarvestGarageSign", "0"],
        ["b65adfee-66b5-4e00-9637-c871db7fdd2d", "HarvestShopSign", "1"]
    ];

    function attachSceneSigns(application) {
        const atlas = application.assets.get(cueAtlasId)?.resource;
        const tex = atlas?.texture;
        if (!tex) return false;
        for (const [id, name, key] of routeSigns) {
            const facade = application.root.findByGuid(id);
            const rect = atlas.frames[key]?.rect;
            if (!rect || !facade?.render) return false;
            if (facade.findByName(name)) continue;

            // The new bitmap covers the face of the existing plaque. Its mounting
            // frame, collision, scale and native entry remain on the original entities.
            const x = 6.335, bottom = 3.035, top = 3.99, halfWidth = 1.40;
            const mesh = new pc.Mesh(application.graphicsDevice);
            mesh.setPositions([
                x, bottom, halfWidth, x, bottom, -halfWidth,
                x, top, -halfWidth, x, top, halfWidth
            ]);
            mesh.setNormals([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
            const left = rect.x / tex.width;
            const right = (rect.x + rect.z) / tex.width;
            const topUV = 1 - (rect.y + rect.w) / tex.height;
            const bottomUV = 1 - rect.y / tex.height;
            mesh.setUvs(0, [left, bottomUV, right, bottomUV, right, topUV, left, topUV]);
            mesh.setIndices([0, 1, 2, 0, 2, 3]);
            mesh.update();

            const material = new pc.StandardMaterial();
            material.diffuse.set(0, 0, 0);
            material.emissive.set(1, 1, 1);
            material.emissiveMap = tex;
            material.opacityMap = tex;
            material.opacityMapChannel = "a";
            material.blendType = pc.BLEND_NORMAL;
            material.alphaTest = 0.035;
            material.update();

            const sign = new pc.Entity(name);
            sign.addComponent("render", {
                meshInstances: [new pc.MeshInstance(mesh, material, sign)],
                castShadows: false,
                receiveShadows: false
            });
            sign.once("destroy", () => material.destroy());
            facade.addChild(sign);
        }
        return true;
    }

    function watchSceneSigns(application) {
        let mountedFor;
        application.on("update", () => {
            const owner = window.GameManager?.instance;
            if (owner && mountedFor !== owner && attachSceneSigns(application)) mountedFor = owner;
        });
    }

    const waypointGap = 8;

    function waypointClear(box, obstacle, gap = waypointGap) {
        return box.x + box.width + gap <= obstacle.x + .01 ||
            obstacle.x + obstacle.width + gap <= box.x + .01 ||
            box.y + box.height + gap <= obstacle.y + .01 ||
            obstacle.y + obstacle.height + gap <= box.y + .01;
    }

    function fitWaypoint(view, placement, upper) {
        const {top=0, right=0, bottom=0, left=0} = placement?.safe || {};
        const width = view.width - left - right;
        const height = view.height - top - bottom;
        const landscape = view.width > view.height;
        const preferred = top + height * (landscape ? 0.35 : 0.405);
        const gap = waypointGap;
        const nominal = Math.min(56, Math.max(42, width * 0.13), height * 0.34);
        const hud = placement ? [placement.gift, placement.task, ...placement.utility, ...Object.values(placement.drive)] : [];
        const occupied = [...hud, ...upper].filter(Boolean);

        function find(vehicle) {
            const obstacles = vehicle ? [...occupied, vehicle] : occupied;
            const sizes = [nominal, nominal * .86, nominal * .72];
            if (vehicle && nominal * .72 > 28) sizes.push(28);
            for (const size of sizes) {
                const leftEdge = left + gap, rightEdge = view.width - right - gap - size;
                const start = top + gap, stop = view.height - bottom - gap - size;
                if (stop < start || rightEdge < leftEdge) continue;
                const centre = left + (width - size) / 2;
                const idealY = Math.max(start, Math.min(stop, preferred - size / 2));
                const xPositions = vehicle ? [centre, leftEdge, rightEdge,
                    ...obstacles.flatMap(box => [box.x - gap - size, box.x + box.width + gap])] : [centre];
                let best, distance = Infinity;
                for (const x of xPositions) {
                    if (x < leftEdge || x > rightEdge) continue;
                    const blockers = obstacles.filter(box => x < box.x + box.width + gap && x + size > box.x - gap);
                    const yPositions = [idealY, start, stop,
                        ...blockers.flatMap(box => [box.y - gap - size, box.y + box.height + gap])];
                    for (const y of yPositions) {
                        if (y < start || y > stop) continue;
                        const offset = (x - centre) ** 2 + (y - idealY) ** 2;
                        if (offset >= distance) continue;
                        const box = { x, y, width:size, height:size };
                        if (blockers.every(obstacle => waypointClear(box, obstacle))) {
                            best = box;
                            distance = offset;
                        }
                    }
                }
                if (best) return best;
            }
            return null;
        }

        // Retain the usual centered position. Compact screens can also use side space.
        const compact = height < (landscape ? 245 : 520);
        return { box: find(), avoidVehicle: compact ? find : null };
    }

    function trackVehicleProjection() {
        let owner, skin, segments, renders = [];
        const combined = new pc.BoundingBox();
        const world = new pc.Vec3(), projected = new pc.Vec3();
        return function footprint(camera, view) {
            const vehicle = window.CarMovement?.instance;
            if (!vehicle?.entity) return null;
            const segmentCount = window.Cutter?.instance?.segments?.length || 0;
            if (vehicle !== owner || vehicle.skin_index !== skin || segmentCount !== segments) {
                owner = vehicle;
                skin = vehicle.skin_index;
                segments = segmentCount;
                renders = vehicle.entity.findComponents("render")
                    .filter(render => render.entity.name !== "HarvestVehicleShadow");
            }
            let first = true;
            for (const render of renders) {
                if (!render.enabled || !render.entity.enabled) continue;
                for (const mesh of render.meshInstances || []) {
                    if (!mesh.visible) continue;
                    if (first) combined.copy(mesh.aabb);
                    else combined.add(mesh.aabb);
                    first = false;
                }
            }
            if (first) return null;

            const low = combined.getMin(), high = combined.getMax();
            const eye = camera.entity.getPosition(), forward = camera.entity.forward;
            let left = view.width, right = 0, top = view.height, bottom = 0;
            for (let i = 0; i < 8; i++) {
                world.set(i & 1 ? high.x : low.x, i & 2 ? high.y : low.y, i & 4 ? high.z : low.z);
                const depth = (world.x - eye.x) * forward.x + (world.y - eye.y) * forward.y +
                    (world.z - eye.z) * forward.z;
                if (depth <= camera.nearClip) continue;
                camera.worldToScreen(world, projected);
                left = Math.min(left, projected.x);
                right = Math.max(right, projected.x);
                top = Math.min(top, projected.y);
                bottom = Math.max(bottom, projected.y);
            }
            left = Math.max(0, left);
            right = Math.min(view.width, right);
            top = Math.max(0, top);
            bottom = Math.min(view.height, bottom);
            return right > left && bottom > top ? {x:left, y:top, width:right-left, height:bottom-top} : null;
        };
    }

    function installWaypoint(application, parent) {
        const disc = application.assets.get(waypointDiscId)?.resource ??
            installed.find(entry => entry.piece.id === "crop_circle_teal")?.sprite;
        const arrow = application.assets.get(waypointArrowId)?.resource ??
            installed.find(entry => entry.piece.id === "drive_turn_teal")?.glyphSprite;
        if (!disc || !arrow) return null;
        const marker = overlay(parent, "HarvestBarnWaypoint", disc);
        const glyph = ensureGlyphLayer(marker, marker.element, arrow);
        marker.enabled = false;
        let camera;
        let currentBox, currentLayout, alternate;
        const vehicleFootprint = trackVehicleProjection();

        return function updateWaypoint(view, layout) {
            const route = window.Arrow?.instance;
            const original = route?.my_arrow;
            if (!original?.render) {
                marker.enabled = false;
                return;
            }
            const scale = Math.min(1, original.getLocalScale().x / 2);
            const nativePanelOpen = window.HarvestHudPlacement?.nativePanelOpen();
            const routeVisible = !!route.target && original.enabled && (route.visible || marker.enabled) && scale > 0.01;
            const operationsPanelOpen = routeVisible && (window.HarvestG4Ui?.isOpen() || window.HarvestG4Ui?.isTaskOpen() ||
                !!document.querySelector("dialog.harvest-ad-feedback[open]"));
            const showing = routeVisible && !nativePanelOpen && !operationsPanelOpen;
            if (!showing) {
                marker.enabled = false;
                // Keep the legacy visual available if the optional HUD art fails to install.
                if (original.render.enabled) original.render.enabled = false;
                return;
            }

            if (!camera?.enabled || !camera.entity.enabled) {
                camera = application.root.findComponents("camera")
                    .find(component => component.enabled && component.entity.enabled && component.entity.script?.cameraMovement);
            }
            if (!camera) {
                original.render.enabled = true;
                marker.enabled = false;
                return;
            }

            const from = route.entity.getPosition();
            const target = route.target.getPosition();
            const dx = target.x - from.x, dz = target.z - from.z;
            const right = camera.entity.right;
            const up = camera.entity.up;
            // Project the route bearing onto the camera's ground-plane axes.
            const vertical = Math.hypot(up.x, up.z) > 0.001 ? up : camera.entity.forward;
            const x = dx * right.x + dz * right.z;
            const y = (dx * vertical.x + dz * vertical.z) / Math.hypot(vertical.x, vertical.z);
            const angle = -Math.atan2(x, y) * pc.math.RAD_TO_DEG;

            if (layout !== currentLayout) {
                currentLayout = layout;
                alternate = null;
            }
            let box = layout?.box;
            if (layout?.avoidVehicle) {
                const footprint = vehicleFootprint(camera, view);
                if (footprint && (!box || !waypointClear(box, footprint, alternate ? 12 : waypointGap))) {
                    if (!alternate || !waypointClear(alternate, footprint)) alternate = layout.avoidVehicle(footprint);
                    box = alternate || box;
                } else {
                    alternate = null;
                }
            }
            if (!box) {
                original.render.enabled = true;
                marker.enabled = false;
                return;
            }
            if (box !== currentBox) {
                positionOnCanvas(marker, box, application, view);
                ensureGlyphLayer(marker, marker.element, arrow);
                currentBox = box;
            }
            original.render.enabled = false;
            marker.enabled = true;
            marker.element.opacity = scale;
            glyph.element.opacity = scale;
            glyph.setLocalEulerAngles(0, 0, angle);
        };
    }

    function applyLiveUpper(application, report) {
        if (report.upper.live || !report.upper.cashAsset || !report.upper.trackAsset ||
            !report.upper.balancePlateAsset || !report.upper.badgePlateAsset) return;
        const canvas = application.graphicsDevice.canvas;
        const plate = installed.find(entry => entry.piece.id === "drive_turn_teal")?.sprite;
        if (plate) {
            for (const guid of ["8bc69b3f-e207-4e26-b199-21d2b9692a61", "609a3424-6b40-49ce-a5f7-c0aecdbb35f0"]) {
                const element = application.root.findByGuid(guid)?.element;
                if (!element || element.entity.findByName("__hudv2_plate")) continue;
                element.sprite = plate;
                element.opacity = 1;
                element.color = new pc.Color(1, 1, 1);
            }
        }
        const trunk = window.Trunk?.instance;
        const gm = window.GameManager?.instance;
        const ringOwner = window.BarCont?.instance;
        const money = gm?.money_counter;
        const amount = trunk?.text_entity;
        if (!money?.element || !amount?.element || !ringOwner?.entity?.element || !trunk.bar?.length) return;
        const balance = money.parent;
        const cargo = amount.parent;
        const cashOld = balance.children.find(child => child !== money && child.element?.type === "image");
        const cargoIcon = cargo.children.find(child => child.name === "icon" && child.element);
        const defaultBadge = cargoIcon?.element.sprite;
        if (!cashOld || !cargoIcon) return;
        const balancePlate = overlay(balance, "HarvestBalancePlate", report.upper.balancePlateAsset.sprite);
        const cash = overlay(balance, "HarvestCashStack", report.upper.cashAsset.sprite, 1);
        const track = overlay(cargo, "HarvestCargoTrack", report.upper.trackAsset.sprite);
        const badgePlate = overlay(cargo, "HarvestCargoBadgePlate", report.upper.badgePlateAsset.sprite, cargo.children.indexOf(cargoIcon));
        for (const row of trunk.bar) {
            row.element.opacity = 0;
            const skin = report.upper.cargoFillAsset;
            if (skin) row.element.sprite = skin.sprite;
        }
        ringOwner.entity.layoutgroup && (ringOwner.entity.layoutgroup.enabled = false);
        const cream = new pc.Color(1, 1, 1);
        let scaleSignature, lastBars = [], lastPlacement, lastBalanceTier, waypointBox;
        const arcs = new WeakMap();
        const waypoint = installWaypoint(application, ringOwner.entity);
        let fill = null;
        let lastBadgeLayout = null;
        // The approved cane HUD uses a brighter lime than the field material.
        const caneRailColor = [161 / 255, 222 / 255, 18 / 255];

        function layout(view, bars, u, placement, balanceTier) {
            const safe = placement?.safe;
            const top = safe?.top || 0;
            const bottom = view.height - (safe?.bottom || 0);
            const landscape = view.width > view.height;
            const compact = landscape && bottom - top < 245;
            const tall = view.height >= view.width * 1.85;
            const rightInset = compact ? Math.max(6, 18 * u) : 18 * u;
            const right = view.width - (safe?.right || 0) - rightInset;
            const railWidth = compact ? 30 : (tall ? 47 : 46) * u;
            const railRight = right - (tall ? 4 : 0) * u;
            // Scale the wallet safely on short landscape screens too: a tiny
            // bank icon must not squeeze six digits into four or five pixels.
            const balanceWidth = landscape ? Math.max(94, 99 * u) : (tall ? 103 : 99) * u;
            const [balanceArtWidth, balanceArtHeight] = report.upper.balancePlateAsset.size;
            const balanceHeight = balanceWidth * balanceArtHeight / balanceArtWidth;
            const box = { x: right - balanceWidth + (tall ? 2 * u : 0), y: top + (tall ? 34 : 25) * u,
                width: balanceWidth, height: balanceHeight };
            const rail = { x: railRight - railWidth, y: Math.max(top + (tall ? 102 : 94) * u, box.y + box.height + 7),
                width: railWidth, height: (tall ? 285 : 246) * u };
            if (compact) {
                const rowBelow = box.y + box.height + 7;
                const acceleratorTop = placement?.drive.button_up.y ?? bottom;
                const belowHeight = acceleratorTop - rowBelow - 6;
                if (belowHeight >= 92) {
                    rail.y = rowBelow;
                    rail.height = Math.min(118, belowHeight);
                } else {
                    const brakeLeft = placement?.drive.button_down.x ?? box.x;
                    rail.x = Math.min(box.x, brakeLeft) - 7 - railWidth;
                    rail.y = box.y;
                    rail.height = Math.min(118, bottom - rail.y - 6);
                }
            }
            positionOnCanvas(balance, box, application, view);
            positionOnCanvas(cargo, rail, application, view);
            balance.element.opacity = 0;
            position(balancePlate, 0, 0, balance.element.width, balance.element.height);
            cashOld.element.opacity = 0;
            cargo.element.opacity = 0;

            const cashShare = balanceTier === 2 ? 0.24 : balanceTier === 1 ? 0.30 : 0.46;
            const cashBox = fitInside(report.upper.cashAsset.size[0] / report.upper.cashAsset.size[1], balance.element.width * cashShare, balance.element.height * 0.71);
            const balanceWidthUnits = balance.element.width;
            const cashX = -balanceWidthUnits * (balanceTier === 2 ? 0.265 : balanceTier === 1 ? 0.235 : 0.17);
            position(cash, cashX, balance.element.height * 0.015, cashBox.width, cashBox.height);

            // Reserve space from the visible edges of the two cuts, including
            // the transparent inset around the paper bills and the plate bevel.
            const cashInk = report.upper.cashAsset.visible;
            const plateInk = report.upper.balancePlateAsset.visible;
            const cashRight = cashInk ? (cashInk.minX + cashInk.width) / report.upper.cashAsset.size[0] - 0.5 : 0.5;
            const plateRight = plateInk ? (plateInk.minX + plateInk.width) / report.upper.balancePlateAsset.size[0] - 0.5 : 0.5;
            const inset = balanceWidthUnits * 0.048;
            const amountLeft = cashX + cashBox.width * cashRight + inset;
            const amountRight = balanceWidthUnits * plateRight - inset;
            const amountHeight = balance.element.height * 0.72;
            position(money, (amountLeft + amountRight) / 2, 0, amountRight - amountLeft, amountHeight);
            numericLabel(money, amountHeight, balance.element.height * 0.45);

            const cw = cargo.element.width, ch = cargo.element.height;
            const trackBox = fitInside(report.upper.trackAsset.size[0] / report.upper.trackAsset.size[1], cw, ch);
            const trackHeight = trackBox.height;
            const trackY = ch / 2 - trackHeight / 2;
            position(track, 0, trackY, trackBox.width, trackHeight);
            const [badgeArtWidth, badgeArtHeight] = report.upper.badgePlateAsset.size;
            const badge = fitInside(badgeArtWidth / badgeArtHeight, cw * (tall ? 1.10 : 1.04), ch * 0.43);
            const badgeX = tall ? cw * (1 / 47) : 0;
            const badgeY = -ch * (tall ? 0.521 : 0.515) + badge.height / 2;
            position(badgePlate, badgeX, badgeY, badge.width, badge.height);
            position(amount, badgeX, badgeY - badge.height * 0.19, badge.width * 0.78, badge.height * 0.23);
            numericLabel(amount, badge.height * 0.23, badge.width * 0.32);
            // The opaque badge covers the foot of the track. Map the percentage to the visible span.
            const bottomFill = badgeY + badge.height / 2 - ch * 0.005;
            const topFill = trackY + trackHeight / 2 - ch * 0.014;
            fill = { width: trackBox.width * 0.79, bottom: bottomFill, height: topFill - bottomFill,
                badge, badgeX, badgeY };

            const ringObstacles = [];
            if (bars.length) {
                const mobile = view.width < view.height;
                const centre = (view.width + (safe?.left || 0) - (safe?.right || 0)) / 2;
                const utility = placement?.gift;
                const task = placement?.task;
                const activityEnd = utility ? Math.max(utility.x + utility.width,
                    placement.stackedTask ? 0 : task.x + task.width) : 0;
                const multi = bars.length > 1;
                const spread = compact && multi;
                const dual = bars.length === 2 && placement?.dualCropRow;
                const preferredCentre = dual ? centre - 12 * u : centre;
                const utilityEdge = spread && placement
                    ? Math.max(...[placement.gift, placement.task, ...placement.utility].map(item => item.x + item.width))
                    : activityEnd;
                // Use the space between the two HUD groups when several crop badges share a short screen.
                const first = spread ? Math.max((safe?.left || 0) + 8, utilityEdge + 8)
                    : mobile ? Math.max((safe?.left || 0) + (dual ? 102 : placement?.stackedTask ? 112 : 144) * u,
                        dual ? utility.x + utility.width + 12 * u : activityEnd + 2 * u) : centre - 110 * u;
                const last = spread ? Math.min(box.x, rail.x) - 8 : mobile ? box.x - 6 * u : centre + 110 * u;
                const gap = spread ? 5 : 7 * u;
                const nominal = spread ? Math.min(44, (bottom - top) * .30) : (dual ? 76 : tall && !multi ? 94 : 92) * u;
                const diameter = Math.min(nominal, Math.max(0, (last - first - gap * (bars.length - 1)) / bars.length));
                const halfRow = ((diameter + gap) * bars.length - gap) / 2;
                const centreX = Math.min(last - halfRow, Math.max(first + halfRow, preferredCentre));
                const y = top + (dual ? 24 : tall && !multi ? 19 : 18) * u;
                bars.forEach((bar, index) => {
                    const offset = (index - (bars.length - 1) / 2) * (diameter + gap);
                    const box = { x: centreX - diameter / 2 + offset, y, width: diameter, height: diameter * 1.10 };
                    positionOnCanvas(bar.entity, box, application, view);
                    const rarityHeightRatio = multi ? .19 : .14;
                    ringObstacles.push(box, {
                        x: box.x + box.width * .025,
                        y: box.y + box.height * (1.08 - rarityHeightRatio / 2),
                        width: box.width * .95,
                        height: box.height * rarityHeightRatio,
                    });
                    const side = bar.entity.element.width;
                    const height = bar.entity.element.height;
                    const cane = bar.harvest.crop_index === 0 ? report.upper.caneGlyphAsset : null;
                    if (cane) {
                        bar.icon_entity.element.sprite = cane.sprite;
                        bar.icon_entity.element.color = cream;
                        const glyph = fitInside(cane.size[0] / cane.size[1], side * 0.46, height * 0.47);
                        const scale = bar.icon_entity.getLocalScale();
                        position(bar.icon_entity, -side * 0.042, height * 0.135,
                            glyph.width / scale.x, glyph.height / scale.y);
                    } else {
                        const scale = bar.icon_entity.getLocalScale();
                        const size = side * .49;
                        position(bar.icon_entity, 0, height * .13, size / scale.x, size / scale.y);
                    }
                    position(bar.text_entity, 0, -height * 0.173, side * 0.63, height * 0.21);
                    numericLabel(bar.text_entity, height * 0.21, height * 0.112);
                    const rarityScale = multi ? bar.rarity_text.getLocalScale() : {x: 1, y: 1};
                    const rarityHeight = height * rarityHeightRatio / rarityScale.y;
                    const rarityFont = side * (multi ? .17 : .105) / rarityScale.y;
                    position(bar.rarity_text, 0, -height * 0.58, side * 0.95 / rarityScale.x, rarityHeight);
                    label(bar.rarity_text, rarityHeight, rarityFont);
                    bar.rarity_text.element.outlineThickness = 0.15;
                    const base = bar.entity.element;
                    const disc = installed.find(entry => entry.piece.id === "crop_circle_teal")?.sprite;
                    if (base) {
                        if (disc) base.sprite = disc;
                        base.opacity = 1;
                        base.color = new pc.Color(1, 1, 1);
                    }
                    const artwork = report.upper.cropRingAsset;
                    const discArt = report.upper.cropRingDiscAsset;
                    if (artwork && discArt) {
                        if (!arcs.has(bar)) arcs.set(bar, cropRing(application, bar, artwork, discArt));
                        arcs.get(bar).fit(side, height);
                    } else {
                        bar.bar.element.width = side * 0.86;
                        bar.bar.element.height = side * 0.86;
                        bar.bar_mask.element.width = side * 0.86;
                    }
                });
            }
            if (waypoint) {
                // Screen corners can still reflect the previous frame during a resize.
                const regions = [balancePlate, track, badgePlate].map(entity => cssBounds(entity, application, view));
                waypointBox = fitWaypoint(view, placement, [...regions, ...ringObstacles]);
            }
            report.layout[0] = { id: "ring.group", applied: bars.length, after: null };
            report.layout[1] = { id: "balance.group", applied: 1, after: box };
            report.layout[2] = { id: "cargo.group", applied: 1, after: rail };
            report.upper.cash = { applied: 1, visible: report.upper.cashAsset.visible };
            report.upper.track = { applied: 1, visible: report.upper.trackAsset.visible };
        }

        report.upper.live = true;
        function updateUpper() {
            if (window.GameManager?.instance !== gm || !balance.element || !cargo.element) {
                application.off("update", updateUpper);
                report.upper.live = false;
                markDirty();
                return;
            }
            const view = canvas.getBoundingClientRect();
            if (view.width <= 0 || view.height <= 0) return;
            const placement = window.HarvestHudPlacement?.report();
            const safe = placement?.safe;
            const width = view.width - (safe?.left || 0) - (safe?.right || 0);
            const height = view.height - (safe?.top || 0) - (safe?.bottom || 0);
            const scale = Math.min(1.14, width / 390, height / (view.width > view.height ? 590 : 690));
            const key = view.width + "x" + view.height + ":" + application.graphicsDevice.width + "x" + application.graphicsDevice.height +
                ":" + (safe ? Object.values(safe).join(":") : "");
            const bars = ringOwner.bars;
            // Native balance text shows the floored amount. Only reflow when its width tier changes.
            const balanceLength = String(Math.floor(gm.money ?? 0)).length;
            const balanceTier = balanceLength > 7 ? 2 : balanceLength > 6 ? 1 : 0;
            if (key !== scaleSignature || balanceTier !== lastBalanceTier || placement !== lastPlacement || lastBars.length !== bars.length ||
                bars.some((bar, i) => bar !== lastBars[i])) {
                layout(view, bars, scale, placement, balanceTier);
                lastBalanceTier = balanceTier;
                scaleSignature = key;
                lastPlacement = placement;
                lastBars = bars.slice();
            }

            waypoint?.(view, waypointBox);
            if (report.upper.cropRingAsset && report.upper.cropRingDiscAsset) {
                report.upper.rings = bars.map(bar => {
                    const arc = arcs.get(bar);
                    const cane = bar.harvest.crop_index === 0 ? report.upper.caneGlyphAsset : null;
                    if (cane && bar.icon_entity.element.sprite !== cane.sprite) {
                        bar.icon_entity.element.sprite = cane.sprite;
                        bar.icon_entity.element.color = cream;
                    }
                    arc.show(bar.progress);
                    return { crop: bar.harvest.crop_index, percent: arc.percent() };
                });
            }

            // Trunk still computes each native crop amount and decides when to lift the cutter.
            // Keep the same stacked fill nodes, with their presentation sized to the new rail.
            let stroke = 0, largest = 0, dominant = -1;
            if (fill && trunk.max_capacity > 0) {
                trunk.bar.forEach((entity, id) => {
                    const loaded = trunk.current_crops_harvested[id] || 0;
                    const length = Math.max(0, Math.min(fill.height - stroke, fill.height * loaded / trunk.max_capacity));
                    position(entity, 0, fill.bottom + stroke, fill.width, length, 0.5, 0);
                    const element = entity.element;
                    element.opacity = length > 0 ? 1 : 0;
                    // Native Trunk takes an initial color snapshot before the crop art is bound.
                    // Read the installed palette when this slot first shows, including late art.
                    const tint = id === 0 ? caneRailColor : gm.crops[id]?.bar_color;
                    if (length > 0 && Array.isArray(tint)) {
                        const [r, g, b] = tint;
                        const current = element.color;
                        if (current.r !== r || current.g !== g || current.b !== b) {
                            element.color = new pc.Color(r, g, b);
                        }
                    }
                    stroke += length;
                    if (loaded > largest) { largest = loaded; dominant = id; }
                });
            }
            const cane = dominant === 0 ? report.upper.caneGlyphAsset : null;
            const badge = cane?.sprite || gm.crops[dominant]?.icon?.resource || defaultBadge;
            if (cargoIcon.element.sprite !== badge) {
                cargoIcon.element.sprite = badge;
                cargoIcon.element.color = cream;
                lastBadgeLayout = null;
            }
            if (fill && fill !== lastBadgeLayout) {
                const glyph = fitInside(cane ? cane.size[0] / cane.size[1] : 1,
                    fill.badge.width * (dominant < 0 ? 0.58 : 0.63), fill.badge.height * 0.42);
                position(cargoIcon, fill.badgeX, fill.badgeY + fill.badge.height * 0.19, glyph.width, glyph.height);
                lastBadgeLayout = fill;
            }
        }
        application.on("update", updateUpper);
    }


    /* Built pieces, kept so they can be re-applied. `findComponents` skips disabled
     * subtrees, so a panel's interior is invisible until that panel opens: a
     * one-shot install would only ever reach the HUD. */
    const installed = [];
    // piece id -> the elements it replaced, so the styling stage has a precise and
    // order-independent target set.
    const swappedByPiece = new Map();
    let lastApply = 0;
    let appliedTotal = 0;
    let hudOwner = null;
    let utilityArt = null;

    function attachDrivePlate(owner, asset) {
        if (owner.button?.transitionMode !== pc.BUTTON_TRANSITION_MODE_TINT) return false;
        const plate = overlay(owner, "__hudv2_plate", asset.sprite);
        plate.element.anchor = new pc.Vec4(0.5, 0.5, 0.5, 0.5);
        plate.element.pivot = new pc.Vec2(0.5, 0.5);
        plate.harvestDrivePlate = asset.layout;
        // The native button keeps its input geometry and tints the independent art.
        owner.button.imageEntity = plate;
        owner.element.opacity = 0;
        return true;
    }

    function attachUtilityArt(application, sprites, report) {
        const sound = application.root.findByGuid("8bc69b3f-e207-4e26-b199-21d2b9692a61");
        const camera = application.root.findByGuid("609a3424-6b40-49ce-a5f7-c0aecdbb35f0");
        for (const [owner, id] of [[sound, "sound-plate"], [camera, "camera-plate"]]) {
            const plate = sprites[id];
            if (owner && plate && attachDrivePlate(owner, plate)) {
                window.HarvestHudPlacement?.fitDriveArt(owner);
                report.installed.push({ target: owner.getGuid(), file: plate.file });
            }
        }

        function setFrame(asset, replacement) {
            asset.resource = replacement.sprite;
            report.installed.push({ asset: asset.id, file: replacement.file });
        }

        const mute = sound?.script?.muteButton;
        const audOn = sprites["sound-glyph"];
        const audOff = sprites["mute-glyph"];
        if (mute?.icon_entity?.element && mute.on_icon?.resource && mute.off_icon?.resource && audOn && audOff) {
            setFrame(mute.on_icon, audOn);
            setFrame(mute.off_icon, audOff);
            mute.icon_entity.element.sprite = SoundManager.instance.mute ? mute.off_icon.resource : mute.on_icon.resource;
            mute.icon_entity.harvestUtilityGlyph = true;
        }

        const cameraIcon = application.root.findByGuid("ef97a67a-91c9-474c-8cc4-eda2451afc47");
        if (cameraIcon?.element && sprites["camera-glyph"]) {
            cameraIcon.element.sprite = sprites["camera-glyph"].sprite;
            cameraIcon.harvestUtilityGlyph = true;
            report.installed.push({ target: cameraIcon.getGuid(), file: sprites["camera-glyph"].file });
        }
        window.HarvestHudPlacement?.refresh();
    }

    function applyAll() {
        const application = app();
        if (!application) return 0;
        const owner = window.GameManager?.instance;
        if (owner !== hudOwner) {
            // Native progress reset destroys the old scene and its element components.
            swappedByPiece.clear();
            polishPinned.clear();
            hudOwner = owner;
            if (owner && utilityArt) attachUtilityArt(application, utilityArt, lastReport.utilityHud);
        }
        let appliedNow = 0;
        const elements = application.root.findComponents("element");
        for (const entry of installed) {
            for (const element of elements) {
                if (!element.sprite || element.sprite === entry.sprite) continue;
                const sameSprite = element.sprite === entry.originalSprite;
                const sameFrame = !sameSprite && entry.targetRectKey !== null
                    && element.sprite.atlas && element.sprite.atlas.texture === entry.targetTexture
                    && (frameRectOf(element.sprite) || []).join(",") === entry.targetRectKey;
                if (!sameSprite && !sameFrame) continue;
                element.sprite = entry.sprite;
                entry.piece.applied += 1;
                entry.piece.targets.push(element.entity.getPath());
                if (!swappedByPiece.has(entry.piece.id)) swappedByPiece.set(entry.piece.id, new Set());
                swappedByPiece.get(entry.piece.id).add(element);
                if (entry.glyphSprite || entry.driveGlyphs) {
                    const owner = element.entity;
                    const nativeDrive = owner.parent?.name === "Hud" || owner.parent?.name === "HudLandscape";
                    const approved = nativeDrive ? entry.driveGlyphs?.[owner.name] : null;
                    const approvedPlate = nativeDrive ? entry.drivePlates?.[owner.name] : null;
                    const glyphSprite = approved?.sprite ?? entry.glyphSprite;
                    if (glyphSprite) {
                        // Setters update both PlayCanvas uniforms and the cached tint.
                        element.opacity = 1;
                        element.color = new pc.Color(1, 1, 1);
                        const glyph = ensureGlyphLayer(owner, element, glyphSprite);
                        if (approved) {
                            glyph.harvestDriveGlyph = approved.layout;
                            lastReport.driveGlyphs.installed.push({ target: owner.getPath(), file: approved.file });
                        }
                    }
                    if (approvedPlate && attachDrivePlate(owner, approvedPlate)) {
                        lastReport.drivePlates.installed.push({ target: owner.getPath(), file: approvedPlate.file });
                    }
                    window.HarvestHudPlacement?.fitDriveArt(owner);
                }
                appliedNow += 1;
            }
        }
        appliedTotal += appliedNow;
        // Residual styling is only removed once the delivered art is actually in
        // place; without the pieces this is a no-op, so the plain candidate stays
        // byte-identical to before.
        if (entry0Applied()) {
            applyPolish(lastReport);
            applyLiveUpper(application, lastReport);
        }
        return appliedNow;
    }

    function entry0Applied() {
        return installed.some((entry) => entry.piece.applied > 0);
    }

    /* Same scheduling shape as the other layers: re-apply on panel changes and at
     * least twice a second. Cheap: it stops finding work once everything is
     * swapped, and elements already holding the new sprite are skipped. */
    function tick() {
        if (!installed.length) return;
        const now = performance.now();
        if (now - lastApply < 500) return;
        lastApply = now;
        try { applyAll(); } catch (error) { /* never break the frame loop */ }
    }

    async function install(options) {
        const settings = (options && options.baseUrl) ||
            (document.currentScript && document.currentScript.dataset && document.currentScript.dataset.pieces) ||
            DEFAULT_PIECE_DIR;
        const baseUrl = new URL(settings, document.baseURI);
        const application = app();
        const report = { baseUrl: baseUrl.href, installed: false, reason: null, pieces: [], glyphs: [], skipped: [], polish: polishReport(), layout: layoutReport(), upper: upperReport() };
        lastReport = report;

        if (!application) { report.reason = "no-playcanvas-app"; return report; }

        let manifest;
        try {
            manifest = await loadManifest(baseUrl);
        } catch (error) {
            report.reason = `manifest-unavailable: ${error.message}`;
            report.pending = EXPECTED.map((entry) => entry.id);
            return report;
        }

        const upperSetting = (options && options.upperUrl) ||
            (document.currentScript && document.currentScript.dataset && document.currentScript.dataset.upper) ||
            DEFAULT_UPPER_DIR;
        const upperUrl = new URL(upperSetting, document.baseURI);
        const lowerAssets = readAssetBytes(baseUrl, manifest.files || []);
        const upperAssets = readAssetBytes(upperUrl, UPPER_ASSETS);
        // Decode the first-screen assets while the native scene and lower HUD are
        // loading. Keep validation, texture settings and application order intact.
        const upperSprites = loadUiSprites(application, upperAssets, report.upper.notes, UPPER_ASSETS)
            .catch(error => {
                report.upper.notes.push(`upper assets unavailable: ${error.message}`);
                return {};
            });
        async function loadHudArt(definitions, kind) {
            const notes = [];
            report[kind] = { installed: [], notes };
            const bytes = readAssetBytes(baseUrl, definitions);
            try {
                const sprites = await loadUiSprites(application, bytes, notes, definitions);
                return Object.fromEntries(definitions.filter(asset => sprites[asset.id]).map(asset =>
                    [asset.id, { sprite: sprites[asset.id].sprite, layout: asset.layout, file: asset.file }]));
            } catch (error) {
                notes.push(error.message);
                return {};
            }
        }
        const [driveGlyphs, drivePlates, utilityHud] = await Promise.all([
            loadHudArt(manifest.driveGlyphs || [], "driveGlyphs"),
            loadHudArt(manifest.drivePlates || [], "drivePlates"),
            loadHudArt(manifest.utilityHud || [], "utilityHud")
        ]);

        // Retain native glyphs for fallback and for the world waypoint's turn geometry.
        let atlasImagePromise;
        const atlasFrames = (() => {
            const asset = application.assets.get(239846315);
            const frames = asset && asset.resource && asset.resource.frames;
            return frames || null;
        })();

        // Wait for the sprite assets the manifest names, then apply.
        const neededIds = (manifest.files || [])
            .map((entry) => entry.sourceSpriteForBinding)
            .filter((id) => typeof id === "number");
        report.waitedForAssetsMs = 0;
        const waitStarted = performance.now();
        const stillMissing = await waitForAssets(application, neededIds, 25000);
        report.waitedForAssetsMs = Math.round(performance.now() - waitStarted);
        if (stillMissing.length) report.stillMissingSpriteAssets = stillMissing;

        // Fetch, verify and decode independently. Register in the original manifest
        // order, so overlapping native sprite matches keep the same precedence.
        const prepared = await Promise.all((manifest.files || []).map(async (entry) => {
            const piece = {
                id: entry.id, file: entry.file, applied: 0, targets: [], glyph: null, reason: null
            };
            const skip = () => ({ piece });
            const expected = EXPECTED.find((item) => item.id === entry.id);
            const spriteAssetId = entry.sourceSpriteForBinding;
            const originalAsset = application.assets.get(spriteAssetId);
            const originalSprite = originalAsset && originalAsset.resource;
            if (!originalSprite) { piece.reason = `original sprite asset ${spriteAssetId} not loaded`; return skip(); }

            const { buffer, error } = await lowerAssets.get(entry.id);
            if (error) {
                piece.reason = `fetch failed: ${error}`;
                return skip();
            }

            // Gate 1: hash and size, exactly as the manifest declares.
            const hash = await sha256Hex(buffer);
            if (entry.sha256 && hash.toLowerCase() !== String(entry.sha256).toLowerCase()) {
                piece.reason = `sha256 mismatch (declared ${entry.sha256}, actual ${hash})`;
                return skip();
            }
            piece.sha256 = hash;

            const bitmap = await createImageBitmap(new Blob([buffer]));
            if (entry.spriteSize && (bitmap.width !== entry.spriteSize[0] || bitmap.height !== entry.spriteSize[1])) {
                piece.reason = `size ${bitmap.width}x${bitmap.height} != declared ${entry.spriteSize.join("x")}`;
                return skip();
            }

            // Gate 2: transparent outer ring, so no rectangular edge can slip in.
            const pixels = await inspectPixels(bitmap, 512);
            piece.alphaRingTransparentRatio = Math.round(pixels.alphaRingTransparentRatio * 1000) / 1000;
            if (pixels.alphaRingTransparentRatio < 0.5) {
                piece.reason = `outer ring not transparent (${piece.alphaRingTransparentRatio})`;
                return skip();
            }

            // Gate 3/4: inherit the original frame's pivot, pixelsPerUnit and render
            // mode, and SCALE the original border so the displayed corner is kept.
            const frameKey = originalSprite.frameKeys && originalSprite.frameKeys[0];
            const originalFrame = originalSprite.atlas && originalSprite.atlas.frames
                ? originalSprite.atlas.frames[frameKey] : null;
            const originalSize = originalFrame ? [originalFrame.rect.z, originalFrame.rect.w] : null;
            const originalBorder = originalFrame ? originalFrame.border : null;
            let border = [0, 0, 0, 0];
            if (originalBorder && (originalBorder.x || originalBorder.y || originalBorder.z || originalBorder.w)) {
                const scaleX = originalSize ? bitmap.width / originalSize[0] : 1;
                const scaleY = originalSize ? bitmap.height / originalSize[1] : 1;
                border = [
                    Math.round(originalBorder.x * scaleX), Math.round(originalBorder.y * scaleY),
                    Math.round(originalBorder.z * scaleX), Math.round(originalBorder.w * scaleY)
                ];
                if (border[0] + border[2] >= bitmap.width || border[1] + border[3] >= bitmap.height) {
                    piece.reason = `scaled border ${border} does not fit ${bitmap.width}x${bitmap.height}`;
                    return skip();
                }
            }
            piece.borderUsed = border;
            piece.originalBorder = originalBorder ? [originalBorder.x, originalBorder.y, originalBorder.z, originalBorder.w] : null;
            piece.originalFrameSize = originalSize;
            piece.borderScaledFrom = originalSize && originalSize[0] !== bitmap.width
                ? `source ${bitmap.width} vs original ${originalSize[0]}: border scaled to keep the displayed corner`
                : "source size unchanged: original border used as-is";

            const texture = new pc.Texture(application.graphicsDevice, {
                width: bitmap.width, height: bitmap.height, format: pc.PIXELFORMAT_R8_G8_B8_A8, mipmaps: false
            });
            texture.setSource(bitmap);
            texture.upload();
            const atlas = new pc.TextureAtlas();
            atlas.texture = texture;
            atlas.frames = {
                0: {
                    rect: new pc.Vec4(0, 0, bitmap.width, bitmap.height),
                    pivot: originalFrame ? new pc.Vec2(originalFrame.pivot.x, originalFrame.pivot.y) : new pc.Vec2(0.5, 0.5),
                    border: new pc.Vec4(border[0], border[1], border[2], border[3])
                }
            };
            const sprite = new pc.Sprite(application.graphicsDevice, {
                atlas,
                frameKeys: [0],
                pixelsPerUnit: originalSprite.pixelsPerUnit,
                renderMode: originalSprite.renderMode
            });
            piece.renderMode = originalSprite.renderMode;
            piece.pixelsPerUnit = originalSprite.pixelsPerUnit;

            // Gate 5: register the piece. Elements are matched here and re-matched
            // later, because panels are disabled until opened.
            const targetRect = frameRectOf(originalSprite);
            const targetTexture = originalSprite.atlas && originalSprite.atlas.texture;
            const targetRectKey = targetRect ? targetRect.join(",") : null;

            // The drive pieces are backgrounds only, so build their glyph once per
            // piece, from the REAL atlas frame, before touching any element.
            let glyphSprite = null;
            if (expected && expected.glyphFromFrame) {
                const frame = originalFrame && expected.glyphFromFrame === frameKey
                    ? { x: originalFrame.rect.x, y: originalFrame.rect.y, width: originalFrame.rect.z, height: originalFrame.rect.w }
                    : (atlasFrames && atlasFrames[expected.glyphFromFrame]
                        ? { x: atlasFrames[expected.glyphFromFrame].rect.x, y: atlasFrames[expected.glyphFromFrame].rect.y, width: atlasFrames[expected.glyphFromFrame].rect.z, height: atlasFrames[expected.glyphFromFrame].rect.w }
                        : null);
                if (frame) {
                    atlasImagePromise ??= new Promise((resolve) => {
                        const image = new Image();
                        image.onload = () => resolve(image);
                        image.onerror = () => resolve(null);
                        image.src = GLYPH_URL;
                    });
                    const atlasImage = await atlasImagePromise;
                    if (atlasImage) {
                        const glyph = glyphSpriteFromAtlas(application, frame, atlasImage);
                        glyphSprite = glyph.sprite;
                        piece.glyph = { frame: expected.glyphFromFrame, coverage: Math.round(glyph.coverage * 1000) / 1000 };
                        // The report is filled in manifest order when the piece is registered.
                    } else {
                        piece.glyph = { frame: expected.glyphFromFrame, error: "atlas image unavailable" };
                    }
                } else {
                    piece.glyph = { frame: expected.glyphFromFrame, error: "frame not found on the original sprite" };
                }
            }

            return { piece, originalSprite, sprite, targetRectKey, targetTexture, glyphSprite,
                driveGlyphs: expected?.glyphFromFrame ? driveGlyphs : null,
                drivePlates: expected?.glyphFromFrame ? drivePlates : null };
        }));
        for (const entry of prepared) {
            report.pieces.push(entry.piece);
            const { id, glyph } = entry.piece;
            if (glyph?.coverage !== undefined) report.glyphs.push({ piece: id, frame: glyph.frame, coverage: glyph.coverage });
            if (entry.sprite) installed.push(entry);
        }
        applyAll();
        for (const { piece, sprite } of prepared) {
            if (!piece.applied && sprite) piece.reason = "registered; waiting for an enabled consumer";
            if (!piece.applied) report.skipped.push(piece.id);
        }

        utilityArt = utilityHud;
        attachUtilityArt(application, utilityArt, report.utilityHud);

        // The two approved runtime images live beside the candidate. Failing to load
        // them is not fatal: the layout still runs, only without them.
        try {
            report.upper.dir = upperUrl.href;
            const sprites = await upperSprites;
            report.upper.cashAsset = sprites["hud-cash-stack"] || null;
            report.upper.trackAsset = sprites["hud-cargo-track"] || null;
            report.upper.balancePlateAsset = sprites["hud-balance-plate"] || null;
            report.upper.badgePlateAsset = sprites["hud-cargo-badge"] || null;
            report.upper.cropRingAsset = sprites["crop-ring-fill"] || null;
            report.upper.cropRingDiscAsset = sprites["crop-ring-disc"] || null;
            report.upper.caneGlyphAsset = sprites["hud-cane-glyph"] || null;
            report.upper.cargoFillAsset = sprites["hud-cargo-fill"] || null;
            report.upper.installed = !!(report.upper.cashAsset || report.upper.trackAsset);
        } catch (error) {
            report.upper.notes.push(`upper assets unavailable: ${error.message}`);
        }

        markDirty();
        // Re-apply as panels open; `appliedTotal` in the report shows whether the
        // scheduled passes found more consumers.
        application.on("update", tick);
        report.scheduledPasses = true;
        report.pending = EXPECTED.filter((entry) => !report.pieces.some((piece) => piece.id === entry.id && piece.applied))
            .map((entry) => entry.id);
        report.installed = report.pieces.some((piece) => piece.applied > 0);
        return report;
    }

    /* The report is a live view: `applied`, `skipped` and `pending` change as
     * panels open, because a disabled panel's interior is invisible to
     * findComponents until it is shown. */
    function currentReport() {
        const pieces = lastReport.pieces || [];
        const polish = lastReport.polish || polishReport();
        const layout = lastReport.layout || layoutReport();
        const upper = lastReport.upper || upperReport();
        const skipped = pieces.filter((piece) => !piece.applied).map((piece) => piece.id);
        const pending = EXPECTED
            .filter((entry) => !pieces.some((piece) => piece.id === entry.id && piece.applied > 0))
            .map((entry) => entry.id);
        return Object.assign({}, lastReport, {
            pieces, layout, upper,
            skipped,
            pending,
            installed: pieces.some((piece) => piece.applied > 0),
            appliedTotal
        });
    }

    window.HarvestUiSkin = Object.freeze({
        install,
        applyNow: applyAll,
        report: currentReport,
        pending: () => EXPECTED.map((entry) => entry.id),
        expected: () => EXPECTED.map((entry) => ({ ...entry }))
    });

    /* Auto-install once the app is up. Failure is silent by design: the candidate
     * must render exactly as before when the pieces are not present. */
    (function boot() {
        const startedAt = performance.now();
        (function wait() {
            const application = app();
            if (!application) {
                if (performance.now() - startedAt < 60000) setTimeout(wait, 200);
                return;
            }
            watchSceneSigns(application);
            install().catch((error) => {
                lastReport = { installed: false, reason: `install-threw: ${error.message}`, pieces: [] };
            });
        })();
    })();
})();
