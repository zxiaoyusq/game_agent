# Chroma Current

An offline portrait paint battle. A new browser profile opens directly on the sea training deck. Drag left to steer, then drag right toward the red deckhand to spray. After the first hit, keep spraying to defeat the sparring unit. Spray your own blue trail into the trough, then hold Dive and steer under the grate. Letting go inside returns you to the entry lip. On the open deck, hit both tide signals twice with blue paint, walk through the unlocked gate, and hit the relay twice to earn the **Tide Service Pin**. **Continue to lobby** leads to the existing selector, including **Breakwater Run**, the red/blue 2v2 mode. **Retry** after a knockout or use **Restart** to start over. Only natural completion saves a v2 record; unfinished play resets on reload. A v1 or v2 completion sends future visits to the lobby. Choose **Practice sea training again** in the selector for a fresh practice without erasing completion. `modes.html` still opens the selector directly. Choose **Three-Team Battle** for Delta Docks: you and two Teal allies face three Coral and three Amber rivals. Cover the most tiles in 2:54; two or three teams tied for first draw without overtime. Friendly paint counts toward one team score; simultaneous paint from different teams leaves the tile unchanged. Or press **Duel Trial** for the original 60-second V4 rules and tutorial.

Move with the left stick, drag the right stick to aim and spray, and hold the separate Dive button while moving on Teal to dive and refill. Returning the aim stick to center stops spraying; it does not dive. Active aim takes priority over Dive. Desktop: WASD/arrows, hold the mouse on the arena to spray, hold Shift to dive. Direct enemy hits briefly reduce traction, not your score or ink. In Delta Docks, a hit also removes 25 hull; friendly spray never damages an ally. Four rapid hits take a unit out for 2.2 seconds. It then returns to its own berth with full ink and hull and one second of hit protection. Hull starts recovering after 1.5 seconds without hits. Break line of sight or move out of range to recover. Switchback Yard retains the traction-only rules. No saves, accounts or external asset calls.

## R1 opening calibration

R1 starts from the usual entry in a fresh profile. It uses the portrait HUD on phones and the comparison HUD at wide aspect ratios (use a 960×540 viewport). After moving, drag and hold the red stick to spray. The first pulses travel from the nozzle before settling wet paint or damaging the stationary target. Recenter or release to stop new pulses. The separate blue Dive button unlocks after the first hit. Match rules are unchanged.

## Play the offline ZIP

Extract all entries into a directory. Serve that directory with a local static HTTP server (e.g. `python3 -m http.server 8080 --bind 127.0.0.1` from the extracted directory), then open `http://127.0.0.1:8080/`. Stop with Ctrl+C. No CDN or internet connection is needed by the game; direct `file://` is not supported. A WebGL 2 browser is required.

## Source reproduction

Use Node 22 and npm. The source archive includes the original MIT-licensed Three.js 0.170.0 ESM and its license under `vendor/`, verified by `vendor/provenance.json`. Upstream tarball URL and integrity are also pinned in `package-lock.json`. Build and unit tests use only Node built-ins. To run browser tests, preinstall Chromium and use `npm ci --ignore-scripts` (or `npm ci --offline --ignore-scripts` with a populated npm cache); Playwright 1.63.0 is locked. Set `CHROMIUM_PATH` if Chromium is not discovered at the usual system locations.

```
npm run build
npm test
npm run check
npm run pack
npm start
```

`npm start` prints the nested preview URL; Ctrl+C stops it. `npm run check` uses an isolated local port, blocks non-local page requests, and exercises the production entry. `npm run pack` writes two ZIPs and verifies an extraction of the play ZIP. Disconnect WAN while keeping loopback to repeat the offline check. After packing, run `node scripts/check-extracted.mjs` to repeat the browser suite against only the extracted play files and retain separate logs in `evidence/zip-check/`. See `evidence/` for run outputs and `workflow/code.md` for coverage and limitations.

## Delta Docks · Inklock (V9)

Aim at either ring on the southern splitter. Both intakes share one six-pulse meter. Another crew drains the current color before building its own; same-tick rival pulses stall the meter. The owning crew can move through the submerged channel only by holding Dive on its paint at an intake. Releasing the control, aiming or losing entry permission returns a submerged unit to its entry. The splitter still blocks surface spray and regular driving. Inklock rewards routing, not tiles or points.

Artwork uses original procedural geometry; near an Inklock capture, a short synthesized cue accompanies the meter. No audio or graphics assets are loaded externally. No claim is made about the AHA host or low-end Android performance.

V9 browser suite (Chromium, trusted touch, natural clock):

```sh
npm run build
npm test
npm run pack
node scripts/v9-check.mjs short
node scripts/v9-check.mjs normal  # 174-second Three-Team Battle and restart
node scripts/v9-check.mjs duel    # 60-second Duel Trial and restart
```

`route` runs just the Inklock case; `full` runs the two complete matches. When `.game-agent/build` is present, the script prefers it unless `PREVIEW_ROOT=dist` is specified. `npm run check` retains the original V7 regression runner. For just the R1 three-viewport run on the freshly extracted build, after `npm run pack` run:

```sh
node --input-type=module -e "import {chromium} from 'playwright'; import {runR1} from './tools/r1-browser.mjs'; await runR1(chromium,{root:'evidence/extracted-play'});"
```
