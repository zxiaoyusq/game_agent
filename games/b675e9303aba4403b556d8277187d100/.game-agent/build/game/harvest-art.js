/**
 * harvest-art.js  –  Harvest Simulator 93047 · Art reskin layer  (attempt 4)
 *
 * Decision log (AI, art stage):
 *   - Crop slot 0 (Sugar Cane) plant material: NOT overridden – preserves the
 *     approved green-purple baked vertex color from the GLB.
 *   - Vehicle body entities: NOT tinted – preserves approved teal/cream bake.
 *     Skin thumbnail atlas frames 28-31 are a contract; changing 3D but not 2D
 *     thumbnails would cause a visual mismatch.
 *   - Barn render: warm tan overlay kept (open weigh-shed look).
 *   - Older field plants use light diffuse tints. Rebuilt meshes carry their own colours.
 *
 * Contracts preserved: asset ids, atlas rects, renderIndex, collision, wheels, pivot.
 */
(function () {
    'use strict';
    if (window.HarvestArt) return;
    window.HarvestArt = true;

    /*
     * Per-crop plant diffuse tints for the instanced vertex-color material.
     * Index 0 (Sugar Cane) is intentionally null: the approved baked vertex
     * colors (green stem / purple node) must survive untouched.
     */
    var PLANT_TINTS = [
        null,                    /* 0  sugar cane  – keep original          */
        null,                    /* 1  baked crop colours */
        null,                    /* 2  baked crop colours */
        null,                    /* 3  baked crop colours */
        null,                    /* 4  baked crop colours */
        null,                    /* 5  baked crop colours */
        null,                    /* 6  baked crop colours */
        null,                    /* 7  baked crop colours */
        null,                    /* 8  baked colours  – orange                 */
        null,                    /* 9  baked crop colours */
        null                     /* 10  baked colours  – yellow                 */
    ];

    /* Base material asset id for instanced plant mesh                     */
    var MAT_VERTEXCOLOR_ID = 239846380;

    /* Garage render asset id                                              */
    var BARN_RENDER_ID = 239846311;

    function waitForApp(cb, attempt) {
        attempt = attempt || 0;
        if (attempt > 200) {
            console.warn('[HarvestArt] Timed out waiting for app.');
            return;
        }
        var app = window.pc && pc.Application && pc.Application.getApplication();
        var gm  = window.GameManager && GameManager.instance;
        if (app && gm) {
            cb(app, gm);
        } else {
            setTimeout(function () { waitForApp(cb, attempt + 1); }, 150);
        }
    }

    function cloneAndTintMat(src, r, g, b) {
        var mat = src.clone();
        mat.diffuse = new pc.Color(r, g, b);
        mat.update();
        return mat;
    }

    /* ------------------------------------------------------------------ */
    /*  Stage 1 – Fog / ambient                                            */
    /* ------------------------------------------------------------------ */

    function applySceneColors(app) {
        try {
            /* Warmer teal sky to match cane-approved.png.                 */
            app.scene.fogStart = 280;
            app.scene.fogEnd   = 580;
            /* pc.Color accepts 0–1 floats                                 */
            app.scene.fogColor      = new pc.Color(0.42, 0.72, 0.68);
            app.scene.ambientLight  = new pc.Color(0.85, 0.82, 0.70);
        } catch (e) {
            console.warn('[HarvestArt] Scene color error:', e);
        }
    }

    /* ------------------------------------------------------------------ */
    /*  Stage 3 – Per-crop instanced material tints                       */
    /* ------------------------------------------------------------------ */

    function applyPlantMaterials(app) {
        var baseAsset = app.assets.get(MAT_VERTEXCOLOR_ID);
        if (!baseAsset || !baseAsset.resource) return;
        var base = baseAsset.resource;

        /* Expose tinted clones so the harvest mesh can apply them.
           Index 0 stays null: sugar cane keeps its original material.     */
        window._harvestArtMats = PLANT_TINTS.map(function (t) {
            if (!t) return null;
            return cloneAndTintMat(base, t[0], t[1], t[2]);
        });

        /* Stubble – darker brown                                          */
        window._harvestArtStubbleMat = cloneAndTintMat(base, 0.42, 0.32, 0.18);
    }

    /* ------------------------------------------------------------------ */
    /*  Stage 4 – Vehicle bodies left untouched                            */
    /*  The approved teal/cream body is baked into vertex colours, and the */
    /*  garage skin thumbnails are atlas frames 28-31 (a layout contract). */
    /*  Tinting the 3D body would break both, so no body tint is applied.  */
    /* ------------------------------------------------------------------ */

    /* ------------------------------------------------------------------ */
    /*  Stage 5 – Barn / weigh-shed tint                                   */
    /* ------------------------------------------------------------------ */

    function applyBarnTint(app) {
        /* Find all entities that use the barn render asset                */
        app.root.find(function (node) {
            if (node.render && node.render.asset === BARN_RENDER_ID) {
                var mis = node.render.meshInstances;
                if (mis) {
                    mis.forEach(function (mi) {
                        try {
                            var mat = mi.material.clone();
                            /* Warm tan open shed                          */
                            mat.diffuse = new pc.Color(0.82, 0.68, 0.38);
                            mat.update();
                            mi.material = mat;
                        } catch (e) { /* non-critical */ }
                    });
                }
            }
        });
    }

    /* ------------------------------------------------------------------ */
    /*  Stage 6 – Patch Harvest.prototype.spawnCrop for per-crop tints    */
    /* ------------------------------------------------------------------ */

    function patchSpawnCrop() {
        /* Harvest is exposed as a window global by pc.createScript.      */
        if (typeof Harvest === 'undefined' || !Harvest.prototype.spawnCrop) return;
        if (Harvest.prototype._harvestArtPatched) return;
        var _orig = Harvest.prototype.spawnCrop;
        Harvest.prototype.spawnCrop = function () {
            _orig.call(this);
            /* Crop 0 (Sugar Cane) keeps its original approved material.  */
            var mats = window._harvestArtMats;
            if (mats && this.crop_index > 0 && mats[this.crop_index] && this.meshInstance) {
                this.meshInstance.material = mats[this.crop_index];
            }
        };
        Harvest.prototype._harvestArtPatched = true;
    }

    /* ------------------------------------------------------------------ */
    /*  Boot                                                                */
    /* ------------------------------------------------------------------ */

    waitForApp(function (app) {
        applySceneColors(app);
        applyPlantMaterials(app);   /* must run before patchSpawnCrop     */
        patchSpawnCrop();
        applyBarnTint(app);
        console.log('[HarvestArt] Reskin applied (attempt 4).');
    });

})();
