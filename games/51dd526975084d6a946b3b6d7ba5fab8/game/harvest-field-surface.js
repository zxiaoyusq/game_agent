/**
 * harvest-field-surface.js  –  Harvest Simulator 93047
 * Feedback item 9: tell the seedable field surface apart from the ordinary road.
 *
 * What the inventory (tools/inventory_surfaces.py) found in v132:
 *
 *   mesh        ri  instances  material             parent chain
 *   farm_hills  39  1          mat_vertexcolor      Root            distant hills
 *   back_low     2  1          mat_ground 239846381 Root            general ground / road
 *   dirt        24  3          mat_ground 239846381 plot < Root     the three seedable fields
 *
 * So the road and the fields share one material. A swap would repaint both, therefore
 * this clones mat_ground for the three field planes only and leaves back_low and
 * farm_hills untouched - the road keeps its warm red.
 *
 * Contracts this deliberately does NOT touch:
 *   - PlotField geometry, extents, row layout or contour (no geometry is created,
 *     moved or resized; only a material reference is reassigned)
 *   - save data and triggers (no game state is read into storage; plotField is not
 *     patched, and the plot's own state and handlers are untouched)
 *   - the sky, fog, lights, shadows and the skybox
 *   - draw calls: three existing mesh instances are repainted, nothing is added
 *   - package size: the till pattern is drawn into a canvas at boot and uploaded as a
 *     texture, so it costs ZERO package bytes. No new asset, no new config entry.
 *
 * Colour is measured, not guessed. dirt.jpg averages rgb(213, 94, 58) = #d55e3a, the
 * warm orange-red the road keeps. The field base is #9e5033 = rgb(158, 80, 51): value
 * 0.835 -> 0.620 and saturation 0.728 -> 0.677, i.e. deeper and a shade browner, with
 * low-frequency furrow bands over it.
 *
 * Tileability: every term in the pattern is a sinusoid of an INTEGER number of cycles
 * across the tile, so the tile wraps onto itself exactly. That is what avoids the
 * repeat seam the brief warns about, rather than blurring it afterwards.
 */
(function () {
    'use strict';
    if (window.HarvestFieldSurface) return;

    /* ---- contract constants ------------------------------------------------ */
    var MAT_GROUND_ID = 239846381;      // shared by the road and the three fields
    var FIELD_PARENT_NAME = 'plot';     // the three field planes are children of `plot`
    var TILE_PX = 256;                  // runtime-drawn, so this costs no package bytes

    /* Low frequency: the fields are 150 units across, so 10 repeats is ~15 units per
       tile - broad plough bands rather than a busy noise field. */
    var TILING = 10;

    /* Field base colour: deeper and slightly browner than the road's #d55e3a. */
    var BASE = [158, 80, 51];
    var FURROW_DARK = -0.24;            // trough of a furrow
    var FURROW_LIGHT = 0.11;            // ridge between furrows

    window.HarvestFieldSurface = {
        applied: 0, meshNames: [], tiling: TILING, base: BASE,
        texture: 'runtime canvas ' + TILE_PX + 'px (0 package bytes)',
        error: null
    };

    function clamp8(v) { return v < 0 ? 0 : (v > 255 ? 255 : v | 0); }

    /**
     * Draw a seamless tilled-soil tile. Integer cycle counts on every term keep the
     * edges continuous, so the repeat has no visible seam.
     */
    function makeTillCanvas() {
        var S = TILE_PX;
        var cv = document.createElement('canvas');
        cv.width = S; cv.height = S;
        var ctx = cv.getContext('2d');
        var img = ctx.createImageData(S, S);
        var d = img.data;
        for (var y = 0; y < S; y++) {
            var v = y / S;
            for (var x = 0; x < S; x++) {
                var u = x / S;
                // plough bands: 5 bands down the tile, wandering with 3 cycles across
                var wander = Math.sin(2 * Math.PI * 3 * u);
                var band = Math.sin(2 * Math.PI * 5 * (v + 0.085 * wander));
                var k = 1;
                if (band > 0.55) k += FURROW_DARK;
                else if (band < -0.55) k += FURROW_LIGHT;
                // broad low-frequency mottling so the soil is not a flat wash
                k += 0.055 * Math.sin(2 * Math.PI * 2 * u + 1.1);
                k += 0.055 * Math.sin(2 * Math.PI * 3 * v + 0.4);
                var i = (y * S + x) * 4;
                d[i] = clamp8(BASE[0] * k);
                d[i + 1] = clamp8(BASE[1] * k);
                d[i + 2] = clamp8(BASE[2] * k);
                d[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return cv;
    }

    function makeTillTexture(app) {
        var cv = makeTillCanvas();
        var tex = new pc.Texture(app.graphicsDevice, {
            width: TILE_PX,
            height: TILE_PX,
            format: pc.PIXELFORMAT_R8_G8_B8_A8,
            mipmaps: true,
            addressU: pc.ADDRESS_REPEAT,     // the tile is seamless, so wrapping is safe
            addressV: pc.ADDRESS_REPEAT
        });
        tex.setSource(cv);
        tex.upload();
        return tex;
    }

    /**
     * True only for a field plane.
     *
     * The first version tested the `plot` ancestor alone and matched FIVE mesh
     * instances, which would have repainted plot furniture that is not the soil. Mesh
     * names are null at runtime, so the plane is identified by the geometry signature
     * the inventory measured: the three field surfaces are 150 x 150 quads with zero
     * Y extent, while the road (back_low) is 296 x 296 x 2.39 and the hills are far
     * larger still. Requiring a large, perfectly flat quad under a `plot` entity picks
     * out exactly the three soil planes.
     */
    var FLAT_Y_MAX = 0.01;      // the field quad has no thickness
    var MIN_HALF_X = 50;        // 75 for a 150-unit field; excludes fences and props

    function isFieldSurface(node) {
        if (!node || !node.render || !node.render.meshInstances) return false;
        if (!node.render.meshInstances.length) return false;
        var mi = node.render.meshInstances[0];
        var bb = mi.mesh && mi.mesh.aabb;
        if (!bb) return false;
        if (bb.halfExtents.y > FLAT_Y_MAX) return false;      // road and hills fail here
        if (bb.halfExtents.x < MIN_HALF_X) return false;
        var p = node.parent;
        while (p) {
            if (p.name === FIELD_PARENT_NAME) return true;
            p = p.parent;
        }
        return false;
    }

    function applyFieldSurface(app) {
        var src = app.assets.get(MAT_GROUND_ID);
        if (!src || !src.resource) {
            window.HarvestFieldSurface.error = 'mat_ground asset not ready';
            return false;
        }
        var tex = makeTillTexture(app);
        var mat = src.resource.clone();          // the road keeps the original
        mat.diffuseMap = tex;
        mat.diffuseMapTiling = new pc.Vec2(TILING, TILING);
        mat.diffuse = new pc.Color(1, 1, 1);     // colour is baked into the tile
        mat.update();

        var applied = 0, names = [];
        app.root.forEach(function (node) {
            if (!isFieldSurface(node)) return;
            var mis = node.render.meshInstances;
            for (var i = 0; i < mis.length; i++) {
                try {
                    mis[i].material = mat;
                    applied++;
                } catch (e) { /* non-critical */ }
                if (mis[i].mesh && names.indexOf(mis[i].mesh.name) < 0) {
                    names.push(mis[i].mesh.name);
                }
            }
        });
        window.HarvestFieldSurface.applied = applied;
        window.HarvestFieldSurface.meshNames = names;
        return applied > 0;
    }

    function waitForApp(cb, attempt) {
        attempt = attempt || 0;
        if (attempt > 220) {
            window.HarvestFieldSurface.error = 'timed out waiting for app';
            console.warn('[HarvestFieldSurface] Timed out waiting for app.');
            return;
        }
        var app = window.pc && pc.Application && pc.Application.getApplication();
        var gm = window.GameManager && GameManager.instance;
        if (app && gm) {
            // one frame, so the plot entities and their field planes exist
            setTimeout(function () { cb(app, gm); }, 0);
        } else {
            setTimeout(function () { waitForApp(cb, attempt + 1); }, 150);
        }
    }

    waitForApp(function (app) {
        try {
            var ok = applyFieldSurface(app);
            console.log('[HarvestFieldSurface] field planes repainted:', ok,
                window.HarvestFieldSurface.applied,
                window.HarvestFieldSurface.meshNames.join(','));
        } catch (e) {
            window.HarvestFieldSurface.error = String(e && e.message || e);
            console.warn('[HarvestFieldSurface] failed:', e);
        }
    });
})();
