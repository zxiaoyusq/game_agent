# Breakwater Run developer tools

`node tools/sea-browser.mjs` runs the Breakwater acceptance suite against the offline archive extracted by `npm run pack`. It expects `.game-agent/browser` (platform install) or the project Playwright devDependency, and system Chromium or `CHROMIUM_PATH`. The normal import check runs this in addition to the preserved V9 suite. Production build copies `src/` only.

`node tools/opening-browser.mjs` runs the two-offset touch regression against the extracted offline ZIP (`--dist` for the built site). `node tools/opening-browser.mjs --baseline` restores the uploaded source baseline to SHA-256-verified original runtime bytes and reproduces the stall at the left offset. Run `npm run build && npm run pack` first. These tools write input traces, actual receiver ticks and screenshots under `evidence/`.

The downloadable model source is `src/sea-model.js`, with coordinates and paint origin in `src/sea-rules.js`. The model is not a static GLB: rigid parts and pivots are assembled at runtime, so the JS is the editable source of geometry and animation.
