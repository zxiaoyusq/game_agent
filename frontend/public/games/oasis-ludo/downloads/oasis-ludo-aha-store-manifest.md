# Oasis Ludo · 上架物料清单

文件校验通过，共 11 件。

| 文件 | 像素 | 字节 | 类型 |
| --- | --- | ---: | --- |
| icon_512x512.png | 512 × 512 | 374,113 | PNG |
| banner_720x404.webp | 720 × 404 | 90,386 | WEBP |
| banner_1080x422.webp | 1080 × 422 | 70,784 | WEBP |
| banner_972x390.webp | 972 × 390 | 93,320 | WEBP |
| banner_164x260.webp | 164 × 260 | 20,778 | WEBP |
| float_540x300_1.webp | 540 × 300 | 62,644 | WEBP |
| float_540x300_2.webp | 540 × 300 | 58,912 | WEBP |
| float_540x300_3.webp | 540 × 300 | 68,546 | WEBP |
| hotgame_360x480.webp | 360 × 480 | 53,534 | WEBP |
| gif_164x260.gif | 164 × 260 | 234,955 | 69 帧 · 4.8 秒 · 无限循环 |
| hd_gif_328x520.gif | 328 × 520 | 863,264 | 78 帧 · 5.2 秒 · 无限循环 |

## 动图接缝

数值为解码后 RGB 通道平均绝对差。结合动作和正常播放速度人工复看。

- gif_164x260.gif 首尾差 0.408，相邻帧均差 0.817。
- hd_gif_328x520.gif 首尾差 0.496，相邻帧均差 0.951。

## 文件校验值

上传 ZIP 的 SHA-256 为 bf20ddb2176fc3ef0a93891fc6e350d4a640b6ed23fd831dfe9760401cf0c3f7。

- icon_512x512.png  3edac2dd54de27c94e96a7441439a7bf1c8be2088a8209d946ad1377195ef77d
- banner_720x404.webp  7f917a7bb80b1bf5ea471e39a1d869b2bb9260cbefd89f394c17bdc5cb1ad006
- banner_1080x422.webp  3b4492982afb9c49f6265bec9262ae0559528a788e14b7fa98502b3b9f74acfe
- banner_972x390.webp  0fc6caf85b6297670e660300e8ecfe9d2795f06705422513acd076dd81b701ce
- banner_164x260.webp  c01abd871c98e5c09a2f0f299bdc3767dcca8172fc6658d81a356b390fdcc8ef
- float_540x300_1.webp  63d0827d90643a5af82f6b377ee8776d234e9d8c6690c162f6f0026dd98c74f8
- float_540x300_2.webp  6e0aab25e851b8ef2d63d8b55fde2306d41d4f8d626a84dd0c23fdada7f67a59
- float_540x300_3.webp  e08b112d45b1cec8e18692d0482a7d4e29dc946af285d81a5a9066bec5aaab68
- hotgame_360x480.webp  b6780d163d6c96b57bf57885ef9abd4bda5b804080cd86f234229cc633eb89db
- gif_164x260.gif  3574b975dd1b4ba3fecdc91b8956023bf3b7eae43a4774813ff3222c32403cf6
- hd_gif_328x520.gif  45fa9b7536ef481bed58ce3cbed9eefd1724a0fbb9886c120e4bcda7ed9f9fda

## 制作记录

2026 年 12 月 8 日更新 512 × 512 品牌图标，按定稿保留 OASIS LUDO 标题。其余十件物料的 SHA-256 均与前次发布包一致。

2026 年 12 月 3 日，采用已定稿的 A 款商队头巾。四种徽记分别是珊瑚拱门、翡翠双叶、靛蓝月牙和琥珀太阳。

| 文件 | 坑位 | 画面 |
| --- | --- | --- |
| icon_512x512.png | 游戏图标 | 四色棋盘前为骰子与蓝色月牙头巾棋，下方为带罗盘的金色 OASIS LUDO 标题。 |
| banner_720x404.webp | 主横幅 | 翡翠双叶头巾棋离开营地，沿绿道启程。 |
| banner_1080x422.webp | 超宽横幅 | 珊瑚拱门头巾棋越过红道。 |
| banner_972x390.webp | 超宽横幅 | 靛蓝月牙头巾棋沿夜色中的归家道前进。 |
| banner_164x260.webp | 竖版横幅 | 夕阳拱廊下的琥珀太阳头巾棋和骰子。 |
| float_540x300_1.webp | 浮窗一 | 同屏旅人在棋盘上掷骰，棋子佩戴各自的阵营头巾。 |
| float_540x300_2.webp | 浮窗二 | 电脑向导和靛蓝月牙头巾棋对弈。 |
| float_540x300_3.webp | 浮窗三 | 琥珀商队靠近终点，背景为金色罗盘奖杯。 |
| hotgame_360x480.webp | Hotgame | 四色棋盘与四队头巾棋，顶部为 Oasis Ludo 字标。 |
| gif_164x260.gif | 标准 GIF | 同屏四人实录，黄方掷出六点，琥珀头巾棋出营后继续前进。 |
| hd_gif_328x520.gif | 高清 GIF | 人机快速局实录，电脑和玩家接续走棋，可以看到蓝色月牙头巾棋移动。 |

八张静态宣传图使用 ImageGen 参照原宣传图与 A 款棋子重绘。两张 GIF 从更新后的 Cocos 对局录制，分别使用 Local 四人局与 Computer 快速局。图标来自 2026 年 12 月 8 日确认的带 OASIS LUDO 标题母图。

### 静态图生成提示词

#### banner720

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Bright waterfront market landscape. Change exactly TWO old house-shaped tokens in the middle of the board. The small red piece at about x31%, y43% is the scarlet turban / cream arch. The large green piece in the air at x51%, y35% is the jade turban / cream two leaves, facing viewer and leaning right as before. Hero piece must keep the same outer size as the old house with brass foot. The existing dice, garden, board path, flat marks in empty camps, letter silhouette of the upper-left official logo and yellow PLAY with hand on the right are immutable. Keep only these two moving pieces; leave native flat printed emblems alone.
```

#### banner1080

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Widescreen sunset market. Exactly ONE red hero piece in the left third at x32% hovering above a red tile. Replace it completely with the RED A pawn, ruby painted round base, round undecorated red face and wrapped deep red travel turban carrying the big ivory open arch. Same heroic size, playful tilt and little shadow. Match the source original extra-wide ~2.56:1 aspect, exact framing/perspective, sunset arches background, floating ivory die, cyan PLAY button and white glove. No logo anywhere in this particular original banner, keep original lettering and color fills intact.
```

#### banner972

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Moonlit waterfront in extra-wide ~2.5:1 landscape. Exactly TWO pieces. Large moon blue piece in left foreground and small golden piece high up in the right lane. Large one becomes the indigo turban with a big cream crescent (facing upper right); small one becomes the amber turban with the ivory sun & center. Keep the original token positions and footprints. Keep moon in the sky; do not move or redraw the central compass with turquoise needle, yellow-green PLAY and white glove. There is no logo in this banner.
```

#### banner164

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Same vertical portrait at approx 164:260 proportions as source, full image. Replace the big gold sun marker in the foreground in front of the board with a large charismatic amber round Ludo pawn, wearing its orange TURBAN bearing a big ivory sun. Replace ALL little pentagonal plaques in each board camp as well, one for one, with simplified physically identical tiny team pawns with hats. Red wrapped hats / ivory arched doorway in the upper-left; green wrapped hats / ivory double leaf in upper-right; blue hats / ivory crescent lower-left; amber hats / ivory sun lower-right. Preserve existing counts, arrangement, perspective, die, steps, old lettering of OASIS LUDO upper central logo and bottom yellow PLAY + white glove precisely. No other edits.
```

#### float1

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Local multiplayer portrait-courtyard landscape. Every small old house marker standing on gold on the board has to be exchanged for the appropriate smaller wrapped textile cap Ludo peg one-for-one. Red and green camps behind, 4 cobalt pennants in lower-left camp, 4 amber in lower-right. Preserve the tiny red one on the left lane if present. Keep both large smiling green and red human traveler mascots high above the board EXACTLY as in image one, including their own hats, faces, bodies and feet; they are mascots, not mounted pawns. Keep flying ivory die, trees, tiled courtyard, compass, authentic upper-left logo and bright green PLAY area equally unchanged.
```

#### float2

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. CPU night courtyard landscape. Preserve the blue-gold robot holding a die on the left: the humanlike robot is a distinct mascot with its famous round compass on its own head. Change exactly FIVE old standing plaque tokens on the board at right: RED upper left camp and second RED on horizontal lane below it; one GREEN upper right camp; one BLUE bottom left camp near robot; one AMBER bottom right camp. Each is a corresponding round Ludo peg with a proper wrapped textile hat and its single cream badge. Same position and hierarchy as the old pieces. Preserve robot, the two ivory dice on ground, official large upper-left Oasis Ludo lockup, purple PLAY, lanterns, sky, crescent moon, furniture, board layout/perspective.
```

#### float3

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Trophy caravan tent landscape. Replace every small old angular home-shaped piece standing on gold with the corresponding rounded A turban pawn; keep the same counts and positions. 4 red pegs upper left, 4 green upper right, 4 blue lower left as laid out in original key art; old LARGE amber hero at center-right on yellow lane becomes big golden round A sun-turban pawn. Keep original golden trophy centered up top, left foreground dice, central board compass, red textile curtains, pavilions, OASIS LUDO logo at upper left and orange PLAY button at bottom right, original true ~16:9 layout and typography.
```

#### hotgame

```text
Use case: precise-object-edit. Production revision for an existing premium Oasis Ludo mobile game. Image 1 is the FINAL ORIGINAL PROMOTIONAL ART and edit target. Every element and the composition including all original words, text, environment, paths, UI and hero art should remain fixed. Image 2 is the EXACT replacement sculpt approved by the game's author, not a style moodboard. Image 3 is the actual current game showing how that same new sculpt is used on the board. Replace every existing upright shield/house/pentagonal plaque pawn on the board only with the game-accurate sculpt, keeping each color, projected location, perspective, relative scale, direction, shadows and lighting. The new base is a classic, soft bell-shaped glossy Ludo peg in team color, with a spherical, featureless colored head, topped by a cloth TURBAN in a darker tone of that team color. Two or three broad intertwined rounded folds. On the front of the cap is a single large warm ivory badge, attached to the CAP: red open gate/arch; green two leaf sprout; blue crescent; amber 8-ray sun with center. Plain round colored face beneath it, no eyes, no bodies with limbs, no metal pedestal, absolutely no freestanding peaked rectangular old pieces left. Match the exact category, tonal balance, portrait/landscape and edge-to-edge cropping of the FIRST input rather than creating a new campaign. No new badges or marks on props. Portrait tropical night poster at original 3:4 composition, no CTA. Replace the four large point-top house pieces with exactly four correct physical A turban Ludo pawns: red arch in upper-left home, jade two leaves in upper-right home, blue crescent in lower-left home, gold sun in lower-right home. Make these pieces as iconic and bold in their existing four places as before; the turban badges are legible, preserving each piece's own polished rounded body. Leave board, compass, trees, sky, dune silhouettes, letter-shaped upper logo 'OASIS LUDO' and lower right foreground die identical. No extra text or buttons.
```
