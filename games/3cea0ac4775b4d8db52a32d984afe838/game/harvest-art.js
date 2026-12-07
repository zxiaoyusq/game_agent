/**
 * harvest-art.js  –  Harvest Simulator 93047 · Art reskin layer  (attempt 4)
 *
 * Decision log (AI, art stage):
 *   - Icons: canvas color-key removes magenta (#FF00FF) background at runtime.
 *   - UI icon elements are set to pc.Color(1,1,1) so icons render in true color.
 *     bar_color still drives the radial-bar fill and seed-entry circles.
 *   - Crop slot 0 (Sugar Cane) plant material: NOT overridden – preserves the
 *     approved green-purple baked vertex color from the GLB.
 *   - Vehicle body entities: NOT tinted – preserves approved teal/cream bake.
 *     Skin thumbnail atlas frames 28-31 are a contract; changing 3D but not 2D
 *     thumbnails would cause a visual mismatch.
 *   - Barn render: warm tan overlay kept (open weigh-shed look).
 *   - Crops 1–10 field plant meshes: light diffuse tint via spawnCrop patch.
 *
 * Contracts preserved: asset ids, atlas rects, renderIndex, collision, wheels, pivot.
 */
(function () {
    'use strict';
    if (window.HarvestArt) return;
    window.HarvestArt = true;

    /* ------------------------------------------------------------------ */
    /*  Crop table: [index, displayName, [r,g,b barColor], iconFilename]   */
    /* ------------------------------------------------------------------ */
    var CROP_TABLE = [
        [0,  'Sugar Cane',  [0.45, 0.72, 0.18], 'crop-00-sugarcane.png'],
        [1,  'Rice',        [0.90, 0.78, 0.25], 'crop-01-rice.png'],
        [2,  'Red Onion',   [0.68, 0.14, 0.32], 'crop-02-onion.png'],
        [3,  'Cotton',      [0.95, 0.95, 0.88], 'crop-03-cotton.png'],
        [4,  'Maize',       [0.95, 0.72, 0.08], 'crop-04-maize.png'],
        [5,  'Brinjal',     [0.42, 0.08, 0.58], 'crop-05-brinjal.png'],
        [6,  'Green Chili', [0.15, 0.62, 0.15], 'crop-06-chili.png'],
        [7,  'Cabbage',     [0.22, 0.58, 0.22], 'crop-07-cabbage.png'],
        [8,  'Pumpkin',     [0.88, 0.42, 0.08], 'crop-08-pumpkin.png'],
        [9,  'Groundnut',   [0.72, 0.52, 0.18], 'crop-09-groundnut.png'],
        [10, 'Sunflower',   [0.95, 0.78, 0.08], 'crop-10-sunflower.png']
    ];

    /*
     * Per-crop plant diffuse tints for the instanced vertex-color material.
     * Index 0 (Sugar Cane) is intentionally null: the approved baked vertex
     * colors (green stem / purple node) must survive untouched.
     */
    var PLANT_TINTS = [
        null,                    /* 0  sugar cane  – keep original          */
        [0.88, 0.80, 0.42],     /* 1  rice        – golden                 */
        [0.72, 0.42, 0.55],     /* 2  red onion   – pink-green             */
        [0.90, 0.90, 0.80],     /* 3  cotton      – cream                  */
        [0.95, 0.75, 0.22],     /* 4  maize       – yellow                 */
        [0.38, 0.12, 0.55],     /* 5  brinjal     – purple                 */
        [0.25, 0.68, 0.25],     /* 6  chili       – bright green           */
        [0.28, 0.65, 0.28],     /* 7  cabbage     – green                  */
        [0.85, 0.45, 0.15],     /* 8  pumpkin     – orange                 */
        [0.72, 0.58, 0.28],     /* 9  groundnut   – tan                    */
        [0.95, 0.82, 0.12]      /* 10 sunflower   – yellow                 */
    ];

    /* Icons are served from the project root /public/assets/art/.
       game/index.html is at game/, so we go one directory up.             */
    var ICON_BASE = '../public/assets/art/';

    /* Base material asset id for instanced plant mesh                     */
    var MAT_VERTEXCOLOR_ID = 239846380;

    /* Garage render asset id                                              */
    var BARN_RENDER_ID = 239846311;

    /* Magenta key colour (the icon sheet background)                      */
    var KEY_R = 255, KEY_G = 0, KEY_B = 255, KEY_TOL = 60;

    /* ------------------------------------------------------------------ */
    /*  Helpers                                                             */
    /* ------------------------------------------------------------------ */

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

    function loadImage(src, cb) {
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload  = function () { cb(img); };
        img.onerror = function () { cb(null); };
        img.src = src;
    }

    /**
     * Strip the magenta key from a loaded icon image using a temp canvas.
     * Returns an HTMLCanvasElement with transparent background pixels.
     * Edge pixels that are only partially key-coloured get partial alpha so
     * there is no hard magenta fringe (despill).
     */
    function colorKeyToCanvas(img) {
        var w = img.naturalWidth, h = img.naturalHeight;
        var canvas = document.createElement('canvas');
        canvas.width  = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        var id = ctx.getImageData(0, 0, w, h);
        var px = id.data;
        for (var i = 0; i < px.length; i += 4) {
            var dist = Math.abs(px[i] - KEY_R) +
                       Math.abs(px[i + 1] - KEY_G) +
                       Math.abs(px[i + 2] - KEY_B);
            if (dist < KEY_TOL) {
                px[i + 3] = 0;
            } else if (dist < KEY_TOL * 3) {
                px[i + 3] = Math.round(px[i + 3] * (dist - KEY_TOL) / (KEY_TOL * 2));
            }
        }
        ctx.putImageData(id, 0, 0);
        return canvas;
    }

    function imageToTexture(app, src) {
        var tex = new pc.Texture(app.graphicsDevice, {
            width:    src.width,
            height:   src.height,
            format:   pc.PIXELFORMAT_R8_G8_B8_A8,
            mipmaps:  false
        });
        tex.setSource(src);
        tex.upload();
        return tex;
    }

    function textureToSprite(app, tex) {
        /* Single-frame atlas covering the whole texture (pixel coords).  */
        var atlas = new pc.TextureAtlas();
        atlas.texture = tex;
        atlas.frames = {
            '0': {
                rect:   new pc.Vec4(0, 0, tex.width, tex.height),
                pivot:  new pc.Vec2(0.5, 0.5),
                border: new pc.Vec4(0, 0, 0, 0)
            }
        };
        return new pc.Sprite(app.graphicsDevice, {
            atlas:          atlas,
            frameKeys:      ['0'],
            pixelsPerUnit:  100,
            renderMode:     pc.SPRITE_RENDERMODE_SIMPLE
        });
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
    /*  Stage 2 – Crop names, bar colours, icon sprites                   */
    /* ------------------------------------------------------------------ */

    /*
     * BarCont.addBar() and ShopScreen.initialize() assign
     * element.color = crop.bar_color to the icon ImageElement. A full-colour
     * icon multiplied by a saturated bar colour turns muddy, so we keep
     * bar_color on the bar fill while resetting icon elements to white.
     */
    function patchIconColors() {
        try {
            if (typeof BarCont !== 'undefined' && BarCont.prototype && BarCont.prototype.addBar) {
                if (!BarCont.prototype._harvestArtPatched) {
                    var _origAdd = BarCont.prototype.addBar;
                    BarCont.prototype.addBar = function (crop) {
                        var bar = _origAdd.call(this, crop);
                        try {
                            if (bar && bar.icon_entity && bar.icon_entity.element) {
                                bar.icon_entity.element.color = new pc.Color(1, 1, 1, 1);
                            }
                        } catch (e) { /* non-critical */ }
                        return bar;
                    };
                    BarCont.prototype._harvestArtPatched = true;
                }
            }
        } catch (e) { /* non-critical */ }

        try {
            if (typeof ShopScreen !== 'undefined' && ShopScreen.instance) {
                var entries = ShopScreen.instance.seed_entries;
                if (entries && entries.forEach) {
                    entries.forEach(function (en) {
                        try {
                            if (en && en.buy_icon && en.buy_icon.element) {
                                en.buy_icon.element.color = new pc.Color(1, 1, 1, 1);
                            }
                        } catch (e) { /* non-critical */ }
                    });
                }
            }
        } catch (e) { /* non-critical */ }
    }

    function applyIcons(app, gm) {
        var crops = gm.crops;
        if (!crops || !crops.length) return;

        CROP_TABLE.forEach(function (row) {
            var idx      = row[0];
            var name     = row[1];
            var barColor = row[2];
            var iconFile = row[3];

            if (idx >= crops.length) return;
            var crop = crops[idx];
            crop.crop_name = name;
            crop.bar_color = barColor;

            loadImage(ICON_BASE + iconFile, function (img) {
                if (!img) {
                    console.warn('[HarvestArt] Icon failed to load:', iconFile);
                    return;
                }
                try {
                    var keyed  = colorKeyToCanvas(img);
                    var tex    = imageToTexture(app, keyed);
                    var sprite = textureToSprite(app, tex);
                    if (crop.icon) {
                        crop.icon.resource = sprite;
                    }
                    patchIconColors();
                } catch (e) {
                    console.warn('[HarvestArt] Icon error for crop ' + idx + ':', e);
                }
            });
        });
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

    waitForApp(function (app, gm) {
        applySceneColors(app);
        applyPlantMaterials(app);   /* must run before patchSpawnCrop     */
        patchSpawnCrop();
        patchIconColors();
        applyIcons(app, gm);
        applyBarnTint(app);
        console.log('[HarvestArt] Reskin applied (attempt 4).');
    });

})();
