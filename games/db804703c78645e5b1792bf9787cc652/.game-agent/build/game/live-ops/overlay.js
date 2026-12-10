/* Canvas text overlay: reads live TMP objects through the WASM bridge, hides the native
   English glyphs and paints the translation at the same rect with system fonts.

   Geometry is taken from each text's own Canvas (world rect -> that canvas' pixelRect), and a
   text is only painted when the game itself would draw it: the object and every ancestor Canvas
   must be enabled, no ancestor CanvasGroup may be fully transparent, and the rect must land
   inside the WebGL canvas. */
(() => {
  'use strict';
  const KEY = 'merge-town.operations.locale.v1';
  const EVENT = 'merge-town-language-changed';
  const RTL = new Set(['ar', 'ur']);
  const POLL_MS = 180;
  const COMPONENT_TTL_MS = 1200;
  const EXCLUDE_PATH = /logo/i;
  // Chapter titles are translated now, so nothing is excluded by text any more.
  const EXCLUDE_TEXT = /^(?!)$/;
  const NO_LETTER = /^[\d\s.,%+\-x×:/\[\]()!?'"#*]+$/i;
  // Overflow is solved by shrinking the font, never by clipping or ellipsis.
  const MIN_FONT_RATIO = 0.42;
  const MIN_FONT_PX = 7;

  const T = window.MergeTownOverlayTranslations || {};
  const stats = {
    polls: 0, objects: 0, active: 0, overlaid: 0, restored: 0, errors: 0, skipped: 0,
    locale: 'en', lastError: '', canvases: 0, groups: 0, why: {},
  };
  const nodes = new Map();
  const pathCache = new Map();
  const ancestorCache = new Map();
  const canvasCache = new Map();
  let componentsAt = 0;
  let canvasComponents = new Map();   // gameObject pointer -> Canvas component
  let groupAlpha = new Map();         // gameObject pointer -> alpha
  let canvasType = 0;
  let groupType = 0;
  let scratchBase = 0;
  let locale = 'en';
  let root = null;
  let debug = false;

  function mod() {
    const instance = window.unityInstance;
    const module = instance && instance.Module && instance.Module.asm;
    if (!module || !module.memory) throw new Error('unity wasm memory unavailable');
    return module;
  }

  function views() {
    const buffer = mod().memory.buffer;
    return {
      u32: new Uint32Array(buffer), u16: new Uint16Array(buffer),
      f32: new Float32Array(buffer), u8: new Uint8Array(buffer),
    };
  }

  function call(name, ...args) {
    try { return mod()[name](...args); } catch (error) {
      stats.errors += 1; stats.lastError = name + ': ' + (error && error.message || error);
      return undefined;
    }
  }

  function attempt(name, ...args) {
    try { return { ok: true, value: mod()[name](...args) }; } catch (error) {
      stats.errors += 1; stats.lastError = name + ': ' + (error && error.message || error);
      return { ok: false, value: undefined };
    }
  }

  // NOTE: never call memory.grow() from here. A raw grow detaches emscripten's cached
  // HEAPU8/HEAP32 views inside the Unity framework and the next UTF8ToString() reads an
  // empty string, which kills the player at boot. Use the module's own malloc instead.
  function scratch() {
    if (!scratchBase) {
      const module = mod();
      if (typeof module.malloc !== 'function') throw new Error('wasm malloc unavailable');
      const pointer = module.malloc(8192);
      if (!pointer) throw new Error('wasm malloc failed');
      scratchBase = pointer;
    }
    return scratchBase;
  }

  function booted() {
    const loading = document.querySelector('#webgl-loading');
    return Boolean(window.unityInstance && loading && loading.style.display === 'none');
  }

  function readString(address) {
    if (!address) return null;
    const v = views();
    const length = v.u32[(address + 8) >>> 2];
    if (!(length >= 0) || length > 4096) return null;
    let out = '';
    for (let i = 0; i < length; i += 1) out += String.fromCharCode(v.u16[(address + 12 + i * 2) >>> 1]);
    return out;
  }

  function floats(offset, count) {
    const v = views();
    const out = [];
    for (let i = 0; i < count; i += 1) out.push(v.f32[(offset + i * 4) >>> 2]);
    return out;
  }

  function arrayItems(array) {
    const v = views();
    const count = v.u32[(array + 12) >>> 2];
    const out = [];
    for (let i = 0; i < count; i += 1) out.push(v.u32[(array + 16 + i * 4) >>> 2]);
    return out;
  }

  function normalize(raw) {
    if (typeof raw !== 'string') return '';
    return raw.replace(/<[^>]*>/g, '').replace(/\[[a-z]{2,4}\]/gi, '').replace(/\s+/g, ' ').trim();
  }

  function ancestors(object) {
    const cached = ancestorCache.get(object);
    if (cached && cached.at > performance.now() - COMPONENT_TTL_MS) return cached.list;
    const list = [];
    let transform = call('merge_fn_transform', object, 0);
    for (let guard = 0; transform && guard < 32; guard += 1) {
      const go = call('merge_fn_gameObject', transform, 0);
      if (go) list.push(go);
      transform = call('merge_fn_parent', transform, 0);
    }
    if (ancestorCache.size > 4000) ancestorCache.clear();
    ancestorCache.set(object, { at: performance.now(), list });
    return list;
  }

  function pathOf(object) {
    if (pathCache.has(object)) return pathCache.get(object);
    const names = ancestors(object).map(go => readString(call('merge_fn_objectName', go, 0)) || '?');
    const path = names.join('/');
    if (pathCache.size > 4000) pathCache.clear();
    pathCache.set(object, path);
    return path;
  }

  // world rect of a RectTransform, in the same space the canvas mapping uses
  function worldRect(transform) {
    const base = scratch();
    call('merge_fn_rect', base, transform, 0);
    call('merge_fn_localToWorld', base + 32, transform, 0);
    const v = views();
    const x = v.f32[base >>> 2], y = v.f32[(base + 4) >>> 2];
    const w = v.f32[(base + 8) >>> 2], h = v.f32[(base + 12) >>> 2];
    const m = [];
    for (let i = 0; i < 16; i += 1) m.push(v.f32[(base + 32 + i * 4) >>> 2]);
    const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([lx, ly]) => [
      m[0] * lx + m[4] * ly + m[12], m[1] * lx + m[5] * ly + m[13],
      m[2] * lx + m[6] * ly + m[14],
    ]);
    const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]), zs = corners.map(c => c[2]);
    return {
      left: Math.min(...xs), right: Math.max(...xs),
      bottom: Math.min(...ys), top: Math.max(...ys),
      z: zs[0],
      localWidth: w, localHeight: h,
    };
  }

  function mappingFor(canvas) {
    const cached = canvasCache.get(canvas);
    if (cached && cached.at > performance.now() - COMPONENT_TTL_MS) return cached.map;
    let map = null;
    const transform = call('merge_fn_transform', canvas, 0);
    const world = transform ? worldRect(transform) : null;
    const base = scratch();
    const screenWidth = call('merge_fn_screenWidth', 0) || 1;
    const screenHeight = call('merge_fn_screenHeight', 0) || 1;
    let pixel = null;
    if (call('merge_fn_pixelRect', base + 1024, canvas, 0) !== undefined) {
      const p = floats(base + 1024, 4);
      if (p[2] > 1 && p[3] > 1) pixel = { x: p[0], y: p[1], w: p[2], h: p[3] };
    }
    if (world && world.right - world.left > 1e-6 && world.top - world.bottom > 1e-6) {
      map = {
        world, screenWidth, screenHeight,
        pixel: pixel || { x: 0, y: 0, w: screenWidth, h: screenHeight },
      };
    }
    canvasCache.set(canvas, { at: performance.now(), map });
    return map;
  }

  function measure(object, map, box) {
    const rectTransform = call('merge_fn_rectTransform', object, 0);
    if (!rectTransform) return null;
    const base = scratch();
    call('merge_fn_rect', base, rectTransform, 0);
    call('merge_fn_localToWorld', base + 32, rectTransform, 0);
    call('merge_fn_textBounds', base + 128, object, 0);
    const v = views();
    const x = v.f32[base >>> 2], y = v.f32[(base + 4) >>> 2];
    const w = v.f32[(base + 8) >>> 2], h = v.f32[(base + 12) >>> 2];
    const m = [];
    for (let i = 0; i < 16; i += 1) m.push(v.f32[(base + 32 + i * 4) >>> 2]);
    // rendered glyph bounds in local space: centre (3 floats) then extents (3 floats)
    const cx = v.f32[(base + 128) >>> 2], cy = v.f32[(base + 132) >>> 2];
    const ex = v.f32[(base + 140) >>> 2], ey = v.f32[(base + 144) >>> 2];
    const hasGlyphs = ex > 0 && ey > 0;
    const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([lx, ly]) => {
      const wx = m[0] * lx + m[4] * ly + m[12], wy = m[1] * lx + m[5] * ly + m[13];
      return [
        (wx - map.world.left) / (map.world.right - map.world.left) * map.pixel.w + map.pixel.x,
        (wy - map.world.bottom) / (map.world.top - map.world.bottom) * map.pixel.h + map.pixel.y,
      ];
    });
    const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
    const sx0 = Math.min(...xs), sx1 = Math.max(...xs);
    const sy0 = Math.min(...ys), sy1 = Math.max(...ys);
    const px = value => box.left + value / map.screenWidth * box.width;
    const py = value => box.top + (1 - value / map.screenHeight) * box.height;
    // where the native glyphs sit inside the rect decides the anchor of the translation
    let anchor = 'center';
    if (hasGlyphs) {
      const leftGap = (cx - ex) - x, rightGap = (x + w) - (cx + ex);
      if (Math.abs(leftGap - rightGap) > 0.2 * w) anchor = leftGap < rightGap ? 'left' : 'right';
    }
    const unit = w > 0 ? (px(sx1) - px(sx0)) / w : 1;
    return {
      left: px(sx0), top: py(sy1), width: px(sx1) - px(sx0), height: py(sy0) - py(sy1),
      localWidth: w, localHeight: h, anchor, hasGlyphs,
      // footprint the native glyphs really occupy: the safest "original display range"
      inkWidth: hasGlyphs ? 2 * ex * unit : 0,
      inkHeight: hasGlyphs ? 2 * ey * unit : 0,
    };
  }

  function refreshComponents(sampleCanvas) {
    const now = performance.now();
    if (now - componentsAt < COMPONENT_TTL_MS) return;
    componentsAt = now;
    if (!canvasType && sampleCanvas) canvasType = call('merge_fn_getType', sampleCanvas, 0) || 0;
    if (!groupType) {
      const module = mod();
      const probe = (module.merge_group_sample && module.merge_group_sample.value)
        || (module.merge_group_set_sample && module.merge_group_set_sample.value);
      if (probe) groupType = call('merge_fn_getType', probe, 0) || 0;
    }
    const nextCanvases = new Map();
    if (canvasType) {
      const array = call('merge_fn_findByType', canvasType, 1, 0, 0);
      if (array) {
        for (const component of arrayItems(array)) {
          const go = call('merge_fn_gameObject', component, 0);
          if (go) nextCanvases.set(go, component);
        }
      }
    }
    canvasComponents = nextCanvases;
    const nextGroups = new Map();
    if (groupType) {
      const array = call('merge_fn_findByType', groupType, 1, 0, 0);
      if (array) {
        for (const component of arrayItems(array)) {
          const go = call('merge_fn_gameObject', component, 0);
          const alpha = call('merge_fn_groupAlpha', component, 0);
          if (go && typeof alpha === 'number') nextGroups.set(go, alpha);
        }
      }
    }
    groupAlpha = nextGroups;
    stats.canvases = canvasComponents.size;
    stats.groups = groupAlpha.size;
  }

  function why(reason) {
    stats.why[reason] = (stats.why[reason] || 0) + 1;
    stats.skipped += 1;
  }

  // Item names ship with a level suffix ("Strawberry Tart Lv.(7)"): translate the base name
  // and keep the numeric suffix, which is language neutral.
  const LEVEL_SUFFIX = /^(.*?)\s*((?:Lv|Lvl)\.?\s*\(?\s*\d+\s*\)?)$/i;

  function translate(key) {
    if (locale === 'en' || !key) return null;
    const direct = T[key] && T[key][locale];
    if (direct) return { text: direct, suffix: '' };
    const parts = key.match(LEVEL_SUFFIX);
    if (parts) {
      const base = T[parts[1]] && T[parts[1]][locale];
      if (base) return { text: base, suffix: ' ' + parts[2] };
    }
    return null;
  }

  // The Canvas a graphic belongs to can be a nested sub-canvas, whose own rect is not the
  // screen. Walk to the topmost root Canvas in the hierarchy: that one always spans the screen.
  function rootCanvas(object) {
    let topmost = 0;
    let root = 0;
    for (const go of ancestors(object)) {
      const component = canvasComponents.get(go);
      if (!component) continue;
      topmost = component;
      if (call('merge_fn_isRootCanvas', component, 0) === 1) root = component;
    }
    return root || topmost;
  }

  function visible(object, ownCanvas, root) {
    if (call('merge_fn_isActiveAndEnabled', object, 0) !== 1) return 'notActive';
    if (call('merge_fn_enabled', ownCanvas, 0) !== 1) return 'canvasDisabled';
    // every Canvas in the chain must be enabled: closed popups keep their own disabled root Canvas
    for (const go of ancestors(object)) {
      const component = canvasComponents.get(go);
      if (component && call('merge_fn_enabled', component, 0) !== 1) return 'canvasDisabled';
      const alpha = groupAlpha.get(go);
      if (alpha !== undefined && alpha < 0.05) return 'groupAlpha';
    }
    if (call('merge_fn_renderMode', root, 0) === 2) return 'worldSpace';
    return '';
  }

  function coveredByDom(rect, box) {
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    if (cx < box.left || cx > box.right || cy < box.top || cy > box.bottom) return true;
    const stack = document.elementsFromPoint(cx, cy);
    return Boolean(stack.length) && stack[0].id !== 'canvas';
  }

  function ensureRoot() {
    if (root && root.isConnected) return root;
    root = document.createElement('div');
    root.id = 'merge-town-canvas-overlay';
    root.setAttribute('aria-hidden', 'true');
    const canvas = document.getElementById('canvas');
    if (canvas && canvas.parentNode) canvas.parentNode.insertBefore(root, canvas.nextSibling);
    else document.body.appendChild(root);
    return root;
  }

  function hideNative(object, entry) {
    const renderer = call('merge_fn_canvasRenderer', object, 0);
    if (!renderer) return false;
    const base = scratch();
    call('merge_fn_rendererColor', base + 512, renderer, 0);
    const current = floats(base + 512, 4);
    if (!(current[3] >= 0)) return false;
    if (!entry.hidden && current[3] < 0.02) return false;   // the game already hides this one
    if (current[3] > 0.001) entry.saved = current;
    if (debug) { entry.renderer = renderer; entry.klass = views().u32[object >>> 2]; entry.hidden = true; return true; }
    const v = views();
    v.f32[(base + 512) >>> 2] = current[0];
    v.f32[(base + 516) >>> 2] = current[1];
    v.f32[(base + 520) >>> 2] = current[2];
    v.f32[(base + 524) >>> 2] = 0;
    if (!attempt('merge_fn_setRendererColor', renderer, base + 512, 0).ok) return false;
    entry.renderer = renderer;
    entry.klass = views().u32[object >>> 2];
    entry.hidden = true;
    return true;
  }

  function restore(entry, object) {
    if (!entry.hidden) return;
    if (object && views().u32[object >>> 2] === entry.klass) {
      const renderer = call('merge_fn_canvasRenderer', object, 0);
      if (renderer && renderer === entry.renderer && entry.saved) {
        const base = scratch();
        const v = views();
        for (let i = 0; i < 4; i += 1) v.f32[(base + 512 + i * 4) >>> 2] = entry.saved[i];
        if (attempt('merge_fn_setRendererColor', renderer, base + 512, 0).ok) stats.restored += 1;
      }
    }
    entry.hidden = false;
    entry.saved = null;
    if (entry.el) { entry.el.remove(); entry.el = null; entry.span = null; }
  }

  // The translation must never be clipped or ellipsised: when it does not fit the native
  // rect, the font shrinks until the whole string is inside it. One line is preferred and
  // wrapping is only allowed once the shrink floor is reached.
  function ink(span) {
    const range = document.createRange();
    range.selectNodeContents(span);
    const box = range.getBoundingClientRect();
    return { width: box.width, height: box.height };
  }

  function fit(entry, baseFont, availWidth, availHeight) {
    const span = entry.span;
    let size = baseFont;
    let wrap = false;
    span.style.whiteSpace = 'pre';
    span.style.fontSize = size + 'px';
    for (let pass = 0; pass < 12; pass += 1) {
      const box = ink(span);
      const over = box.width - availWidth;
      const tall = box.height - availHeight;
      if (over <= 2 && tall <= 2) break;
      if (!wrap && size <= baseFont * MIN_FONT_RATIO) { wrap = true; span.style.whiteSpace = 'pre-wrap'; }
      const ratio = Math.min(over > 2 ? availWidth / box.width : 1, tall > 2 ? availHeight / box.height : 1);
      const next = Math.max(Math.min(size * ratio, size * 0.92), MIN_FONT_PX);
      if (next >= size - 0.05) break;
      size = next;
      span.style.fontSize = size + 'px';
    }
    entry.fontSize = size;
    entry.wrapped = wrap;
    return size;
  }

  function draw(entry, text, rect, object, key) {
    const host = ensureRoot();
    entry.key = key;
    if (!entry.el) {
      entry.el = document.createElement('div');
      entry.el.className = 'mt-overlay-text';
      entry.span = document.createElement('span');
      entry.el.appendChild(entry.span);
      host.appendChild(entry.el);
    }
    const base = scratch();
    call('merge_fn_color', base + 640, object, 0);
    const color = floats(base + 640, 4);
    call('merge_fn_margin', base + 704, object, 0);
    const margin = floats(base + 704, 4);   // x left, y top, z right, w bottom (local units)
    const fontSize = call('merge_fn_fontSize', object, 0) || 20;
    const scale = rect.localWidth > 0 ? rect.width / rect.localWidth : 1;
    const alignment = call('merge_fn_alignment', object, 0) || 514;
    const vertical = (alignment >> 8) & 0xff;
    const style = entry.el.style;
    entry.span.textContent = text;
    entry.span.dir = RTL.has(locale) ? 'rtl' : 'ltr';
    // physical anchor follows where the native glyphs actually sit, only shaping direction flips
    entry.span.style.textAlign = rect.anchor;
    style.left = rect.left + 'px';
    style.top = rect.top + 'px';
    style.width = rect.width + 'px';
    style.height = rect.height + 'px';
    style.paddingLeft = Math.max(0, margin[0] * scale) + 'px';
    style.paddingTop = Math.max(0, margin[1] * scale) + 'px';
    style.paddingRight = Math.max(0, margin[2] * scale) + 'px';
    style.paddingBottom = Math.max(0, margin[3] * scale) + 'px';
    style.fontSize = (fontSize * scale) + 'px';
    style.color = `rgba(${Math.round(color[0] * 255)},${Math.round(color[1] * 255)},${Math.round(color[2] * 255)},${color[3]})`;
    style.alignItems = vertical === 1 ? 'flex-start' : vertical === 4 ? 'flex-end' : 'center';
    const padLeft = Math.max(0, margin[0] * scale), padRight = Math.max(0, margin[2] * scale);
    const padTop = Math.max(0, margin[1] * scale), padBottom = Math.max(0, margin[3] * scale);
    // Never let the translation leave the area the native text really used: the box can be
    // wider than the visible bubble, so the glyph footprint caps the usable width.
    const inkW = rect.inkWidth > 0 ? rect.inkWidth : rect.width;
    const inkH = rect.inkHeight > 0 ? rect.inkHeight : rect.height;
    const limitW = Math.min(rect.width, Math.max(inkW, rect.width * 0.75));
    const limitH = Math.min(rect.height, Math.max(inkH, rect.height * 0.75));
    fit(entry, fontSize * scale, Math.max(1, limitW - padLeft - padRight),
        Math.max(1, limitH - padTop - padBottom));
  }

  function tick() {
    if (document.hidden) return;
    if (!booted()) return;
    stats.polls += 1;
    let module;
    try { module = mod(); } catch (error) { return; }
    const sample = module.merge_tmp_sample && module.merge_tmp_sample.value;
    if (!sample) return;
    const type = call('merge_fn_getType', sample, 0);
    if (!type) return;
    const array = call('merge_fn_findByType', type, 1, 0, 0);
    if (!array) return;
    const objects = arrayItems(array);
    const canvas = document.getElementById('canvas');
    const box = canvas ? canvas.getBoundingClientRect() : null;
    stats.objects = objects.length;
    let active = 0;
    let overlaid = 0;
    let skipped = 0;
    const seen = new Set();
    let firstCanvas = 0;
    for (const object of objects) {
      if (object) { firstCanvas = call('merge_fn_canvas', object, 0) || 0; if (firstCanvas) break; }
    }
    refreshComponents(firstCanvas);
    stats.why = {};
    stats.skipped = 0;
    stats.rows = [];
    const note = (key, reason, top) => {
      if (stats.rows.length < 200) stats.rows.push({ key, reason, top: Math.round(top) });
    };
    for (const object of objects) {
      if (!object) continue;
      const gameObject = call('merge_fn_gameObject', object, 0);
      if (!gameObject || call('merge_fn_activeInHierarchy', gameObject, 0) !== 1) continue;
      active += 1;
      const key = normalize(readString(call('merge_fn_text', object, 0)));
      const hit = translate(key);
      const phrase = hit && (hit.text + hit.suffix);
      if (!phrase || !box || box.width < 2) continue;
      if (NO_LETTER.test(key) || EXCLUDE_TEXT.test(key) || EXCLUDE_PATH.test(pathOf(object))) continue;
      const ownCanvas = call('merge_fn_canvas', object, 0);
      if (!ownCanvas) { why('noCanvas'); continue; }
      const rootCanvasComponent = rootCanvas(object);
      if (!rootCanvasComponent) { why('noRootCanvas'); continue; }
      const reason = visible(object, ownCanvas, rootCanvasComponent);
      if (reason) { why(reason); note(key, reason, 0); continue; }
      const map = mappingFor(rootCanvasComponent);
      if (!map) { why('noMap'); note(key, 'noMap', 0); continue; }
      const rect = measure(object, map, box);
      if (!rect || rect.width < 1 || rect.height < 1) { why('tinyRect'); note(key, 'tinyRect', 0); continue; }
      if (!rect.hasGlyphs) { why('noGlyphs'); note(key, 'noGlyphs', 0); continue; }
      if (rect.left > box.right || rect.top > box.bottom
          || rect.left + rect.width < box.left || rect.top + rect.height < box.top) {
        why('offScreen'); note(key, 'offScreen', rect.top); continue;
      }
      if (coveredByDom(rect, box)) { why('domCovered'); note(key, 'domCovered', rect.top); continue; }
      const entry = nodes.get(object) || { el: null, saved: null, hidden: false };
      nodes.set(object, entry);
      if (hideNative(object, entry)) {
        draw(entry, phrase, rect, object, key);
        seen.add(object);
        overlaid += 1;
        note(key, 'drawn', rect.top);
      } else {
        why('hideFailed');
        note(key, 'hideFailed', rect.top);
      }
    }
    stats.active = active;
    stats.overlaid = overlaid;
    for (const [object, entry] of nodes) {
      if (seen.has(object)) continue;
      restore(entry, object);
      if (!entry.el) nodes.delete(object);
    }
  }

  function readLocale() {
    try {
      const stored = window.localStorage.getItem(KEY);
      const normalise = window.MergeTownOpsLocale && window.MergeTownOpsLocale.normalizeLocale;
      return (normalise && normalise(stored)) || stored || 'en';
    } catch { return 'en'; }
  }

  function applyLocale(next) {
    locale = next || 'en';
    stats.locale = locale;
    if (root) root.lang = locale;
    tick();
  }

  window.addEventListener(EVENT, event => {
    const detail = event && event.detail;
    if (detail && detail.locale) applyLocale(detail.locale);
  });
  window.addEventListener('storage', event => {
    if (event.key === KEY || event.key === null) applyLocale(readLocale());
  });
  window.addEventListener('resize', () => tick(), { passive: true });
  window.visualViewport && window.visualViewport.addEventListener('resize', () => tick(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  locale = readLocale();
  stats.locale = locale;
  window.MergeTownOverlay = {
    stats, nodes, tick, applyLocale, pathOf, normalize,
    describe() {
      const out = [];
      for (const [object, entry] of nodes) {
        if (!entry.el) continue;
        out.push({
          object, key: entry.key, text: entry.span.textContent,
          left: entry.el.style.left, top: entry.el.style.top,
          width: entry.el.style.width, height: entry.el.style.height,
          fontSize: entry.el.style.fontSize, wrapped: Boolean(entry.wrapped),
          anchor: entry.span.style.textAlign, path: pathOf(object),
        });
      }
      return out;
    },
    setDebug(value) {
      debug = Boolean(value);
      if (root) root.classList.toggle('mt-debug', debug);
      for (const [object, entry] of nodes) {
        if (entry.hidden) restore(entry, object);
      }
      tick();
    },
    debug: {
      call, attempt, views, ancestors, rootCanvas, mappingFor, measure, worldRect, scratch,
      canvasComponents: () => canvasComponents,
      groupAlpha: () => groupAlpha,
      objects: () => {
        const sample = mod().merge_tmp_sample && mod().merge_tmp_sample.value;
        const type = sample ? call('merge_fn_getType', sample, 0) : 0;
        const array = type ? call('merge_fn_findByType', type, 1, 0, 0) : 0;
        return array ? arrayItems(array) : [];
      },
    },
  };
  window.setInterval(tick, POLL_MS);
  tick();
})();
