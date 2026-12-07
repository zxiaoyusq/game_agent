# Garage plate cleanup — seams and stray marks

Baseline: the fixed v163 ZIP
`Harvest_93047_clean_seed_shop_plates_v163_local.zip`,
sha256 `7991918ed6bb4455dabc4bd3d1a37ea26df4f77288ef3f2964150a3ceff699b3`, 6,345,801 B.
**Verified before anything else, and asserted by the builder**, which refuses to run against
any other hash. The supervisor's playtest port is untouched; every harness binds an ephemeral
port.

## Status

| | |
|---|---|
| **reproduced** | all four defects located and measured in v163 (see below) |
| **fixed** | repaired in `repair-plates.py`; atlas re-registered in `build-garage-plates.py` |
| **measured** | alpha byte-identical, silhouette bbox unchanged, lossless WebP round-trip, every other atlas frame pixel-identical, atlas md5/size resynced |
| **pending** | in-scene garage QA (portrait + 560x250), atlas-missing simulation, real AHA / 2-3 GB device |

## Approved-asset check, done first

`qa/check-loose-vs-atlas.py`:

```
asset                                  frame     w     h  same?
ui/garage/v40/skins-heading.webp          18   238    76  YES
ui/garage/v40/close-plate.webp             9    98   110  YES
ui/garage/v40/reset-plate.webp            14   104   122  YES
ui/garage/v122/skin-card.webp             64    84    91  YES
overlapping frame pairs: none
all sourceFrames loose-vs-atlas: 67 matched, 1 mismatched
```

The four frames are exactly **18 / 9 / 14 / 64** as briefed, each loose image is
pixel-identical to its atlas frame, and no two frames' rects overlap, so an edit cannot
bleed into a neighbour.

**One pre-existing inconsistency, reported not touched:** `ui/plant-grow/v41/plant-title.webp`
(frame 34, rect `[466, 174, 352, 100]`) has a loose image that does **not** match its atlas
frame in v163. It is outside this ticket and my change leaves the tally at the same
67 matched / 1 mismatched.

## What each defect actually was

Measured, not eyeballed — `qa/analyze-plates.py` reports per-row/column gradient steps and
clusters outlier pixels against a 5x5 median:

| plate | defect | evidence |
|---|---|---|
| `skins-heading` f18 | **dark 2-row seam** between the body and the bottom bevel, plus a dark blot in the left cap | rows 62→63→64→65 read G 60.2 → 51.4 → 50.5 → 121.9: a dip of ~10 below the body right before the bevel. Blot at x10-17 y16-28. |
| `close-plate` f9 | **missing highlight on the right edge** — a stuck-on dark block at the left and a broken bevel at the right | column means: left bevel x5-8 gives G 175/171/173/134, body from x9; the right edge x85-90 gives G 99/64/68/88/96/110, i.e. no matching bright band |
| `reset-plate` f14 | **leftover slivers down the left edge** and a dark row above the bottom bevel | stray boxes x3-8 y37-45, x7-9 y49-57; row 106 reads G 51.9 against G 69.1 above and G 95.0 below |
| `skin-card` f64 | **hard horizontal tone step** | rows 42→43→…→49 ramp G 116.9 → 76.8, a 40-unit change over 7 rows spanning the width |

## The repair

`repair-plates.py` applies an explicit rectangle plus one primitive per defect, and every
primitive is computed **only from the plate's own pixels**. Nothing is drawn or synthesised,
so the approved art stays the source of truth:

- `lerp-v` — for each column, linearly interpolate between the pixel above the rect and the
  pixel below. For a blot or a stuck-on band that breaks a vertically smooth bevel.
- `mirror-edge-h` — map the k-th column inside the **left silhouette edge** onto the k-th
  inside the right. Needed because the outlines are not symmetric about the image centre:
  close-plate's left bevel occupies x5-8 while its right edge has no matching band, so a
  centre mirror (`mirror-h`, also implemented) lands the bevel a pixel out.
- `smooth-v` — a smoothstep blend between the rows above and below. For the card's tone step,
  where a straight lerp would leave a crease at each end.

A first pass used `lerp-h` on the edge defects and **pulled the outer highlight inward**,
producing a bright bar on the left of close-plate and reset-plate. `qa/after-grid.png` from
that pass shows it; the corrected pass is `qa/after-grid2.png`.

**The transparent outline is enforced, not assumed**: after the repairs the alpha channel is
restored from the approved art outright and asserted equal, so no rectangle can move, grow or
round off the silhouette or a nine-slice edge. The opaque bbox is asserted unchanged too.

| plate | repairs | pixels changed | bbox | bytes |
|---|---|---|---|---|
| skins-heading | 2 | 570 (3.15%) | `[7,6,233,70]` kept | 7,974 → 7,892 |
| close-plate | 2 | 880 (8.16%) | `[5,6,91,102]` kept | 7,206 → 7,240 |
| reset-plate | 3 | 512 (4.04%) | `[3,6,97,116]` kept | 6,700 → 6,532 |
| skin-card | 1 | 3,150 (41.21%) | `[7,6,81,87]` kept | 3,044 → 3,312 |

## Atlas registration

`build-garage-plates.py` follows the same contract v163 used for the seed-shop plates and
asserts each point: the loose image equals its atlas frame before the change; the repaired
sprite goes to the loose file **and** into the atlas rect with the 1-pixel border extruded
outward by `pad = 2`; the reserved padded rectangles do not overlap any other frame; WebP is
lossless and the round-trip is asserted; **every other frame is asserted pixel-identical**;
`config.json`'s atlas md5 and size are resynced; the zip keeps the same member list with only
the intended files differing.

```
baseline v163 6,345,801 B sha 7991918ed6bb4455… OK
candidate Harvest_93047_garage_plate_cleanup_v164_local.zip  6,346,993 B  delta +1,192 B
sha256 f49f66071e817d81c01a50c42c32e86f59f28d8daa9749394b776e37c07fc04a
atlas files/assets/240319480/1/native-panel-art.webp  md5 ab771935…  1,002,602 B
frame 18 skins-heading.webp  rect [506,1378,744,1454]  7,974 -> 7,892  alpha preserved True
frame  9 close-plate.webp    rect [995,1652,1093,1762] 7,206 -> 7,240  alpha preserved True
frame 14 reset-plate.webp    rect [1064,1352,1168,1474] 6,700 -> 6,532 alpha preserved True
frame 64 skin-card.webp      rect [1944,859,2028,950]  3,044 -> 3,312  alpha preserved True
other frames pixel-identical: True
changed files: config.json, native-panel-art.webp + the four loose webp
```

Post-change re-check: all four loose == atlas **YES**, no overlaps, sourceFrames still
67 matched / 1 mismatched, atlas declared md5/size == actual. No new asset, no config asset
added, no UV or size change, no nine-slice change.

## Cost

+1,192 B on the zip. The atlas grew 1,001,374 → 1,002,602 B (+1,228 B) because lossless WebP
of a smoother plate compresses slightly differently; the four loose files net −252 B. No new
file, no removed file.

## Honest limits

1. **The raw stray-pixel metric does not confirm the fix.** It went 713→698 (skins-heading),
   338→**407** (close-plate), 256→253 (reset-plate), 97→**120** (skin-card). The metric flags
   smooth gradients as readily as artifacts, so it is inconclusive here and I do not offer it
   as evidence. What is concrete is that the **cluster count fell** (close-plate 6→1,
   reset-plate 6→3) and that `skins-heading`'s worst row step at y64 (71.4) **left the top-5
   list**. The rest of the judgement rests on the before/after renders.
2. **In-scene QA is not done**: driving into the garage at portrait and 560x250, the
   atlas-missing simulation, and the toggle comparisons are all still to run. Nothing here
   says how the plates look under the real nine-slice and the runtime's filtering.
3. Real AHA host and 2-3 GB devices: no evidence, pending.
4. The sugarcane bundle end faces beside the cargo hold were **not** examined this round.
5. `skins-heading`'s "bottom seam" is fixed as the 2-row dark dip I measured; if the
   supervisor meant a different mark on that edge, the rect is `[25,63,214,65]` and easy to
   re-aim.
