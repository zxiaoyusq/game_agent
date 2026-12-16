// ---- js/util.js ----
// DEV: running on the local dev server. tools/build.py writes 'const DEV = false;' over the DEV-LINE, so a shipped game
// never reads its own domain (a CrazyGames requirement).
const DEV = false;
const U = {
  SUF: ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid'],

  fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 0) return '-' + U.fmt(-n);
    if (n < 1000) return n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
    const e = Math.floor(Math.log10(n) / 3);
    if (e >= U.SUF.length) return n.toExponential(2).replace('+', '');
    const v = n / Math.pow(1000, e);
    return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString()) + U.SUF[e];
  },

  time(s) {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    if (h > 0) return h + 'h ' + m + 'm';
    return m + ':' + String(r).padStart(2, '0');
  },

  // a whole count a player reads in a sentence: 2,000 rather than 2.00K, until it gets genuinely big
  count(n) { return n < 1e6 ? Math.round(n).toLocaleString('en-US') : U.fmt(n); },

  odds(n) {
    return '1 in ' + (n < 1000 ? Math.max(2, Math.round(n)).toString() : Math.round(n).toLocaleString('en-US'));
  },

  clamp(v, a, b) { return Math.max(a, Math.min(b, v)); },
  rand(a, b) { return a + Math.random() * (b - a); },
};

;
// ---- js/data.js ----
// Static game data. Tool ids come from toolId(layer, slot) - see below.
// Timber Clicker RNG is Mine Clicker RNG's engine with a new coat, and the code keeps Mine's internal names so its
// tested rules and tools carry straight over: a "rock" is a tree, a "layer" a biome, a "tool" an axe, "coins" are
// wood, "shards" sap, "gems" seeds, the "belt" the axe rack, a "geode" the Elder Tree, a "frenzy" Domino and the
// "chest" the Big Nest. Only what the player reads uses the new words.

const RARITY = [
  { n: 'Common', c: '#c3cbe0' },
  { n: 'Uncommon', c: '#62e36d' },
  { n: 'Rare', c: '#4fb0ff' },
  { n: 'Epic', c: '#c07bff' },
  { n: 'Legendary', c: '#ffb52e' },
  { n: 'Mythic', c: '#ff4d6d' },
  { n: 'Secret', c: '#2ff5d5' },
  { n: 'Ultimate', c: '#ffffff' },
];

// Per-slot drop weight (sums to 100), rarity index and power multiplier. Same shape in every biome, and the same
// numbers as Mine: 1 in 2.5, 3.3, 5.6, 11, 40, 222, 2,222 and 50,000.
const SLOT_W = [40.003, 30, 18, 9, 2.5, 0.45, 0.045, 0.002];
const SLOT_R = [0, 0, 1, 2, 3, 4, 5, 6];
const SLOT_P = [1, 1.6, 3, 7, 25, 120, 800, 8000];
const SLOT_W_TOTAL = SLOT_W.reduce((a, b) => a + b, 0);

const MUTS = [
  { n: '', p: 1, chance: 0 },
  { n: 'Golden', p: 5, chance: 1 / 40, c: '#ffd23e' },
  { n: 'Rainbow', p: 25, chance: 1 / 400, c: '#ff7bf2' },
];

// Tool ids: biome * 8 + slot, so the ten biomes are 0-79, and the Worldsplitter (1 in 1,000,000) is 80. Saves store
// these ids, so once the game is live none of them may move: a biome added later carries on after the Worldsplitter.
// Nothing outside these helpers should do id arithmetic.
const BIOMES = 10;
const ULTRA_ID = BIOMES * 8;
const toolId = (layer, slot) => (layer < BIOMES ? layer * 8 : ULTRA_ID + 1 + (layer - BIOMES) * 8) + slot;
const toolLayer = id => (id < ULTRA_ID ? id >> 3 : BIOMES + ((id - ULTRA_ID - 1) >> 3));
const toolSlot = id => (id < ULTRA_ID ? id & 7 : (id - ULTRA_ID - 1) & 7);
const ULTRA_CHANCE = 1 / 1e6;
const ULTRA_RARITY = 7;
const ULTRA_P = 20000;
// Luck helps the rarest roll (the Worldsplitter) by at most this much. Luck stacks to x13-50 within an hour, and
// applied in full Mine's "1 in 1,000,000" turned up twice in two hours - the odds on screen stopped being true.
const RARE_LUCK_CAP = 2;

// Forging runs to Lv 10 (3^9 = 19,683 copies), so a duplicate never stops mattering.
const MAX_LEVEL = 10;

// --- tree rings (Mine's rock levels) ------------------------------------------------------------------
// Every biome's tree gets older as you chop it: HP grows ROCK_GROWTH per ring. A tree only grows a ring when it fell
// in ROCK_LEVEL_SWINGS swings or fewer, so HP settles at a few chops per tree however strong you get - never a wall,
// never a one-shot. Without it ~99% of all damage was thrown away as overkill and damage upgrades were worthless.
const ROCK_GROWTH = 1.15;
const ROCK_LEVEL_SWINGS = 3;
// Older trees hide rarer axes: each ring is +1% luck. This offsets felling fewer trees.
const ROCK_LUCK = 0.01;
// Rings stop at ROCK_MAX. Past it your damage outgrows the tree again, so at max age every swing pays its FULL damage
// in wood even when it one-shots - otherwise the cap would bring back the wasted damage that rings exist to fix.
const ROCK_MAX = 100;
const ROCK_LUCK_CAP = ROCK_MAX * ROCK_LUCK;   // +100% luck at max age

// The economy is Mine's, number for number (hp, coin, base, cost were solved with tools/sim.js there: a steady 4
// taps/sec player first reaches each layer at about 4 / 10 / 27 / 70 / 185 minutes in a single run, and the last four
// arrive at about 1.7 / 4.4 / 10 / 19 hours with prestige). Re-run tools/sim.js after touching any of it.
//
// tree: the drawing (js/art.js). kind = crown shape; bark/bark2 = trunk and its shade; wood = the inside of a cut;
// leaf/leaf2/leaf3 = crown fill, highlight, shade; deco = what decorates it.
// scene: the backdrop. sky top/bottom, far ridge, near treeline, grass, soil top/bottom, sun ('sun', 'low', 'moon',
// 'none'), mote = the ambient particle, props = what stands on the ground.
const LAYERS = [
  { name: 'Sunny Meadow', hp: 12, coin: 1, base: 1, cost: 0,
    tree: { kind: 'round', bark: '#9a6a3c', bark2: '#73491f', wood: '#f2d08f', leaf: '#5fc94a', leaf2: '#a6ec6a', leaf3: '#2f8f3a', deco: 'apples' },
    scene: { sky: ['#6cc4ff', '#d8f4ff'], far: '#9ad98a', near: '#58b34f', grass: '#6fcf4f', soil: ['#8a5a2f', '#5e3a1c'], sun: 'sun', mote: 'pollen', props: 'meadow' } },
  { name: 'Birch Grove', hp: 400, coin: 2, base: 12, cost: 2.2e7,
    tree: { kind: 'oval', bark: '#f2efe6', bark2: '#c9c3b3', wood: '#f6e2b0', leaf: '#b8de4a', leaf2: '#e6f78a', leaf3: '#7aa82f', deco: 'birch' },
    scene: { sky: ['#8fd0ee', '#f4fbe8'], far: '#c4e09a', near: '#8ec45a', grass: '#9fd35a', soil: ['#8a6a3f', '#5e4424'], sun: 'sun', mote: 'leaf', props: 'birch' } },
  { name: 'Pine Ridge', hp: 25e3, coin: 4, base: 150, cost: 8e9,
    tree: { kind: 'cone', bark: '#7a4f2a', bark2: '#54341a', wood: '#f0c98a', leaf: '#2f9a5a', leaf2: '#5fd08a', leaf3: '#1d6b3f', deco: 'cones' },
    scene: { sky: ['#5f9ee0', '#dceaf7'], far: '#a9bfd8', near: '#3f8a5a', grass: '#5aae5a', soil: ['#6b5040', '#43302a'], sun: 'sun', mote: 'mist', props: 'ridge' } },
  { name: 'Autumn Hollow', hp: 1.5e6, coin: 8, base: 2e3, cost: 6e11,
    tree: { kind: 'round', bark: '#6b4024', bark2: '#4a2a14', wood: '#f0c27a', leaf: '#ff8a2a', leaf2: '#ffc24a', leaf3: '#d0401f', deco: 'none' },
    scene: { sky: ['#ffa35b', '#ffe6b8'], far: '#e8a060', near: '#c0602f', grass: '#c9a03a', soil: ['#7a4a2a', '#4f2c16'], sun: 'low', mote: 'maple', props: 'autumn' } },
  { name: 'Blossom Hill', hp: 100e6, coin: 16, base: 30e3, cost: 1.4e14,
    tree: { kind: 'round', bark: '#5a3340', bark2: '#3d2029', wood: '#f7d6c4', leaf: '#ff9ccf', leaf2: '#ffd6ec', leaf3: '#e0609f', deco: 'none' },
    scene: { sky: ['#98bcff', '#ffe8f4'], far: '#c8b8f0', near: '#7fc98a', grass: '#8fdc7a', soil: ['#8a5a4a', '#5a3a30'], sun: 'sun', mote: 'petal', props: 'blossom' } },
  { name: 'Willow Bog', hp: 8e9, coin: 32, base: 500e3, cost: 3.5e16,
    tree: { kind: 'droop', bark: '#5a5038', bark2: '#3d3624', wood: '#d9c58a', leaf: '#7ab84a', leaf2: '#b8e07a', leaf3: '#4a7a2f', deco: 'moss' },
    scene: { sky: ['#2f4f62', '#9fc0a8'], far: '#557a6a', near: '#2f5a42', grass: '#5a8a4a', soil: ['#3f4a2f', '#262e1c'], sun: 'moon', mote: 'firefly', props: 'bog' } },
  { name: 'Frost Taiga', hp: 6.4e11, coin: 64, base: 8.5e6, cost: 4e19,
    tree: { kind: 'cone', bark: '#5a4a5a', bark2: '#3a2f3d', wood: '#e6d6c0', leaf: '#3a8a7a', leaf2: '#6fc0b0', leaf3: '#245a52', deco: 'snow' },
    scene: { sky: ['#1d3a6b', '#6f9fd0'], far: '#9fbfe0', near: '#4a6a8a', grass: '#e8f4ff', soil: ['#b8cfe6', '#8aa6c4'], sun: 'moon', mote: 'snow', props: 'taiga' } },
  { name: 'Ashwood', hp: 5e13, coin: 128, base: 1.5e8, cost: 3e22,
    tree: { kind: 'bare', bark: '#2d2430', bark2: '#1a141d', wood: '#ff9a3a', leaf: '#ff6a1a', leaf2: '#ffd24a', leaf3: '#b8301a', deco: 'lava' },
    scene: { sky: ['#3a0f14', '#c0401f'], far: '#6a2a2a', near: '#3a1e22', grass: '#4a3438', soil: ['#2d2228', '#1a1418'], sun: 'none', mote: 'ember', props: 'ash' } },
  { name: 'Crystal Grove', hp: 4e15, coin: 256, base: 2.9e9, cost: 3e25,
    tree: { kind: 'gem', bark: '#c9b8ff', bark2: '#8a72d8', wood: '#ffffff', leaf: '#7df9ff', leaf2: '#e6ffff', leaf3: '#4fb0e0', deco: 'gems' },
    scene: { sky: ['#2a1a5a', '#8a5ad0'], far: '#5a3fa8', near: '#3a2a7a', grass: '#7a5ac8', soil: ['#4a3590', '#2a1d5a'], sun: 'none', mote: 'spark', props: 'crystal' } },
  { name: 'Celestial Grove', hp: 3.2e17, coin: 512, base: 5.8e10, cost: 1e28,
    tree: { kind: 'cloud', bark: '#3a3f8a', bark2: '#24286a', wood: '#fff6c4', leaf: '#c9a3ff', leaf2: '#ffe6ff', leaf3: '#7a5ad8', deco: 'stars' },
    scene: { sky: ['#0b0b2e', '#4a3a9a'], far: '#3a3a8a', near: '#2a2a6a', grass: '#8f7fe0', soil: ['#3a3590', '#1d1a5a'], sun: 'moon', mote: 'star', props: 'celestial' } },
];

// Axes. h = head shape (hatchet / felling / bearded / double / crescent / maul), c head colour, c2 its highlight,
// hc handle colour, gem inlay colour, pat (notch / stripe / chip), ext[] (glow / sparks / flame / ice / runes / orbit /
// bolt). The head shape rises with rarity, so a rare axe is a different silhouette, not just a different colour.
const A = (n, h, c, c2, hc, more) => Object.assign({ n, h, c, c2, hc }, more || {});
const TOOLS = [
  // Sunny Meadow
  A('Twig Hatchet', 'hatchet', '#b08a5e', '#d8b183', '#8a6237'),
  A('Wooden Axe', 'felling', '#cf9d5f', '#f0c68c', '#7d5a33', { pat: 'notch' }),
  A('Flint Axe', 'felling', '#9aa3b5', '#c6cdda', '#8a6237', { pat: 'chip' }),
  A('Copper Axe', 'bearded', '#e08a4b', '#ffbe8a', '#7d5a33'),
  A('Bronze Double-Bit', 'double', '#c98b3a', '#ffd28a', '#7d5a33', { pat: 'stripe' }),
  A('Clover Cleaver', 'crescent', '#d9d3c2', '#ffffff', '#8a6237', { gem: '#62e36d' }),
  A('Golden Acorn Maul', 'maul', '#ffd23e', '#fff3b0', '#a8762f', { ext: ['sparks'] }),
  A('Acornheart', 'crescent', '#2fd06f', '#b8ffd0', '#1d7a45', { gem: '#ffe66d', ext: ['glow', 'runes', 'orbit'] }),
  // Birch Grove
  A('Bark Hatchet', 'hatchet', '#d9d4c7', '#ffffff', '#8a7a5a', { pat: 'chip' }),
  A('Birch Axe', 'felling', '#e8e2d0', '#ffffff', '#6b5636'),
  A('Tin Axe', 'felling', '#b7c0d0', '#e6ebf5', '#6b5636', { pat: 'stripe' }),
  A('Silverbeard', 'bearded', '#cfd8e8', '#ffffff', '#4a5570', { gem: '#4fb0ff' }),
  A('Steel Double-Bit', 'double', '#aab6cc', '#f0f4ff', '#3c4560'),
  A('Moonsilver Crescent', 'crescent', '#dfe7f5', '#ffffff', '#4a5570', { gem: '#c07bff', ext: ['runes'] }),
  A('Whitebark Maul', 'maul', '#f4f0e6', '#ffffff', '#3c4560', { gem: '#b8de4a', ext: ['bolt', 'sparks'] }),
  A('Silverheart', 'double', '#e8f0ff', '#c9e86b', '#2f3a5e', { gem: '#7df9ff', ext: ['glow', 'runes', 'orbit'] }),
  // Pine Ridge
  A('Pinecone Hatchet', 'hatchet', '#8a6a46', '#c9a77a', '#54341a'),
  A('Ridge Axe', 'felling', '#8f97a8', '#bcc3d1', '#6b5636', { pat: 'chip' }),
  A('Granite Axe', 'felling', '#9aa3b5', '#d6dbe6', '#54341a'),
  A('Iron Bearded', 'bearded', '#b7c0d0', '#e6ebf5', '#4a3a2a', { pat: 'stripe' }),
  A('Mountain Double-Bit', 'double', '#aab6cc', '#f0f4ff', '#3c4560', { gem: '#4fb0ff' }),
  A('Summit Crescent', 'crescent', '#d4a04a', '#ffe1a0', '#6b4a24', { gem: '#ff4d6d', ext: ['runes'] }),
  A('Avalanche Maul', 'maul', '#e6f7ff', '#ffffff', '#2f5f8f', { gem: '#7df9ff', ext: ['ice', 'sparks'] }),
  A('Evergreen Crown', 'crescent', '#1d6b4a', '#6bf0a0', '#0f3d2a', { gem: '#ffe66d', ext: ['glow', 'runes', 'orbit'] }),
  // Autumn Hollow
  A('Maple Hatchet', 'hatchet', '#d9892a', '#ffc27a', '#6b4024'),
  A('Harvest Axe', 'felling', '#c96a2a', '#ffb27a', '#5a3018', { pat: 'notch' }),
  A('Rust Axe', 'felling', '#a8581a', '#e09a5a', '#4a2a14', { pat: 'chip' }),
  A('Ember Bearded', 'bearded', '#e0402a', '#ffb27a', '#5a2a10'),
  A('Amber Double-Bit', 'double', '#ffb52e', '#ffe6a8', '#5a3018', { gem: '#ff7a1a' }),
  A('Harvest Moon', 'crescent', '#ff9f1c', '#fff6c4', '#5a2a10', { gem: '#fff6c4', ext: ['glow'] }),
  A('Bonfire Maul', 'maul', '#ff5a1a', '#ffe14a', '#3a1208', { gem: '#ffe66d', ext: ['flame', 'sparks'] }),
  A('Mapleheart', 'crescent', '#b8301a', '#ffb27a', '#3a1208', { gem: '#ffe14a', ext: ['flame', 'glow', 'orbit', 'runes'] }),
  // Blossom Hill
  A('Petal Hatchet', 'hatchet', '#ffc9e0', '#ffffff', '#8a5a6a'),
  A('Rose Axe', 'felling', '#ff9de0', '#ffe0f4', '#6b3f5a'),
  A('Cherrywood Axe', 'felling', '#b0506a', '#e890aa', '#5a3340', { pat: 'stripe' }),
  A('Rose Gold Bearded', 'bearded', '#ffb3a3', '#fff0ea', '#6b3f5a', { gem: '#ff4d6d' }),
  A('Sakura Double-Bit', 'double', '#ff7bf2', '#ffd9fb', '#5b1f6b', { gem: '#ffffff' }),
  A('Bloom Crescent', 'crescent', '#ff9de0', '#ffffff', '#6b3f8f', { gem: '#62e36d', ext: ['sparks'] }),
  A('Springtide Maul', 'maul', '#ffd9fb', '#ffffff', '#6b3f8f', { gem: '#ff4d6d', ext: ['glow', 'sparks'] }),
  A('Blossomheart', 'double', '#ff5fd2', '#ffffff', '#5b1f6b', { gem: '#7df9ff', ext: ['glow', 'orbit', 'runes'] }),
  // Willow Bog
  A('Reed Hatchet', 'hatchet', '#8a9a5a', '#c4d08a', '#4a3a24'),
  A('Bog Iron Axe', 'felling', '#5a6a4a', '#98a882', '#3d3624', { pat: 'chip' }),
  A('Mossy Axe', 'felling', '#3f8f6b', '#9fe3b8', '#3d3624'),
  A('Swamp Bearded', 'bearded', '#2f6b4a', '#7ac89a', '#2a2418', { pat: 'stripe' }),
  A('Willow Double-Bit', 'double', '#9fe3b8', '#e6fff0', '#1d4a33', { gem: '#b8ff6b' }),
  A('Firefly Crescent', 'crescent', '#1d4a33', '#8fe36a', '#0f2418', { gem: '#ffe14a', ext: ['sparks', 'glow'] }),
  A('Mire Maul', 'maul', '#4a3a2a', '#8a7a5a', '#1d1a10', { gem: '#62e36d', ext: ['bolt'] }),
  A('Weepheart', 'crescent', '#0f3d2a', '#6bf0a0', '#0a2418', { gem: '#b8ff6b', ext: ['glow', 'orbit', 'runes', 'sparks'] }),
  // Frost Taiga
  A('Frosted Hatchet', 'hatchet', '#cfe9ff', '#ffffff', '#5a7a96'),
  A('Glacier Axe', 'felling', '#8fd3ff', '#e6f7ff', '#2f5f8f', { ext: ['ice'] }),
  A('Ice Axe', 'felling', '#5ab8ff', '#d9f4ff', '#1d4f7a', { gem: '#ffffff' }),
  A('Permafrost Bearded', 'bearded', '#9fe3ff', '#ffffff', '#2f5f8f', { ext: ['ice'] }),
  A('Blizzard Double-Bit', 'double', '#e6f7ff', '#7cc8ff', '#2f5f8f', { gem: '#7df9ff', ext: ['ice', 'sparks'] }),
  A('Aurora Crescent', 'crescent', '#a3ffe0', '#c9a3ff', '#2f5f8f', { gem: '#ff7bf2', ext: ['glow', 'sparks'] }),
  A('Icefall Maul', 'maul', '#d9f4ff', '#ffffff', '#123a5e', { gem: '#5ab8ff', ext: ['ice', 'glow'] }),
  A('Absolute Zero', 'double', '#d9f4ff', '#5ab8ff', '#123a5e', { gem: '#ffffff', ext: ['ice', 'glow', 'orbit', 'runes'] }),
  // Ashwood
  A('Charred Hatchet', 'hatchet', '#4a3340', '#7a5f70', '#2d1f28', { pat: 'chip' }),
  A('Cinder Axe', 'felling', '#5a4a5e', '#8f7f96', '#2d1f28'),
  A('Magma Axe', 'felling', '#ff7a1a', '#ffd28a', '#5a2a10', { ext: ['flame'] }),
  A('Obsidian Bearded', 'bearded', '#1d1226', '#6b4f8a', '#2d1f28', { gem: '#ff5a1a' }),
  A('Ember Double-Bit', 'double', '#e0402a', '#ffb27a', '#5a2a10', { ext: ['flame'] }),
  A('Lava Crescent', 'crescent', '#ff3d2e', '#ffe14a', '#3a1208', { gem: '#ffe66d', ext: ['flame', 'glow'] }),
  A('Volcano Maul', 'maul', '#1d1226', '#ff5a1a', '#3a1208', { gem: '#ffb300', ext: ['flame', 'sparks'] }),
  A('Phoenix Edge', 'crescent', '#ff9f1c', '#fff6c4', '#5a2a10', { gem: '#ffffff', ext: ['flame', 'glow', 'orbit', 'runes'] }),
  // Crystal Grove
  A('Quartz Hatchet', 'hatchet', '#e8e2ff', '#ffffff', '#7a6ba8'),
  A('Amethyst Axe', 'felling', '#b06bff', '#e0c6ff', '#5b3fb8'),
  A('Crystal Axe', 'felling', '#7df9ff', '#e6ffff', '#2f6f8f', { gem: '#ffffff' }),
  A('Prism Bearded', 'bearded', '#ff9de0', '#ffffff', '#6b3f8f', { gem: '#7df9ff' }),
  A('Geode Double-Bit', 'double', '#6b4fa8', '#c9a3ff', '#3a2a6b', { gem: '#ffd23e', pat: 'chip' }),
  A('Resonant Crescent', 'crescent', '#2ff5d5', '#c9fff5', '#1d6b5e', { ext: ['bolt', 'glow'] }),
  A('Shard Maul', 'maul', '#c07bff', '#f0e0ff', '#4a2f8a', { gem: '#7df9ff', ext: ['sparks', 'glow'] }),
  A('Grove Heart', 'crescent', '#ff7bf2', '#ffd9fb', '#5b1f6b', { gem: '#7df9ff', ext: ['glow', 'orbit', 'runes'] }),
  // Celestial Grove
  A('Stardust Hatchet', 'hatchet', '#ffe27a', '#fff6c4', '#2a3a5e'),
  A('Comet Axe', 'felling', '#9fb8d9', '#e6efff', '#2a3a5e'),
  A('Moonbeam Axe', 'felling', '#d9dcff', '#ffffff', '#3a3f7a', { gem: '#c9a3ff' }),
  A('Nova Bearded', 'bearded', '#3fa3c9', '#c9f0ff', '#14234a', { gem: '#ffd23e', ext: ['sparks'] }),
  A('Nebula Double-Bit', 'double', '#8a3ffc', '#ff7bf2', '#2a1a5e', { gem: '#ffe66d', ext: ['glow'] }),
  A('Halo Crescent', 'crescent', '#fff6dc', '#ffffff', '#c9a227', { gem: '#ff7bf2', ext: ['glow', 'sparks'] }),
  A('Starforge Maul', 'maul', '#ffd23e', '#ffffff', '#2a1a5e', { gem: '#ff7bf2', ext: ['glow', 'orbit', 'sparks'] }),
  A('Starheart', 'double', '#ffffff', '#ff9de0', '#8f7fe0', { gem: '#7df9ff', ext: ['glow', 'orbit', 'runes', 'bolt'] }),
  // ULTRA_ID - the 1 in 1,000,000 axe, outside every biome's set
  A('Worldsplitter', 'crescent', '#fff6dc', '#ffffff', '#c9a227', { gem: '#ff2fd0', ext: ['glow', 'orbit', 'runes', 'bolt', 'sparks'] }),
];
const toolDef = id => TOOLS[id];

// The Buzz Saw (Mine's Auto Swing) is bought, not given: it starts slow (AUTO_RATE chops/sec at Lv 1) and levels up.
// It is withheld until this biome so new players learn the chop first.
const AUTO_UNLOCK_LAYER = 2;
// Maxed (8 x 0.5 = 4/sec) is exactly one dedicated human tapping. Past that one upgrade out-earns the whole collection.
const AUTO_RATE = 0.5;
const AUTO_BOOST_MULT = 3;
// Completing one biome's 8-axe set (per mutation, so 30 sets) permanently speeds up every axe.
const LAYER_MASTERY = 0.15;

const UPGRADES = [
  { id: 'click', n: 'Swing Power', base: 10, g: 1.15, max: 1e9 },
  { id: 'tools', n: 'Sharpening', base: 150, g: 1.22, max: 1e9 },
  { id: 'coin', n: 'Wood Bonus', base: 250, g: 1.25, max: 1e9 },
  { id: 'luck', n: 'Luck', base: 500, g: 1.32, max: 60 },
  { id: 'crit', n: 'Clean Cut', base: 400, g: 1.35, max: 40 },
  { id: 'dbl', n: 'Double Drop', base: 2000, g: 1.45, max: 25 },
  { id: 'auto', n: 'Buzz Saw', base: 2e9, g: 2, max: 8, req: AUTO_UNLOCK_LAYER, keep: true },
  { id: 'slots', n: 'Axe Rack', costs: [2.8e6, 1e9, 1.2e11, 1.6e13, 1.8e15], max: 5 },
];

// --- golden trees (Mine's lucky rocks): a rare, high-value tree that has to fall before it fades ---
const LUCKY_CHANCE = 1 / 40;
const LUCKY_SECS = 8;
const LUCKY_GOLD = 10;
const LUCKY_MIN_RARITY = 2;      // guaranteed Rare or better when you fell it in time

// --- the chop and the combo ---
// How much of an axe's power rides on each swing. Axes on the rack do not chop on their own, so this is the whole
// economy. It compounds hard (more damage -> more drops -> bigger rack -> more damage): retune with tools/sim.js.
const BELT_SWING = 0.25;
// The rack also chops slowly on its own - a fifth of a player tapping - so an open-but-idle tab (or one in the
// background) earns a trickle, and tapping is always the big lever. A closed tab, or a device asleep, earns
// OFFLINE_RATE of it, up to OFFLINE_CAP. The Buzz Saw adds to it.
const IDLE_SWINGS = 0.8;
const TAP_REFERENCE = 4;         // taps/sec a steady player manages - used to scale rewards
const COMBO_WINDOW = 1.5;        // seconds of idle before it decays away
const COMBO_STEP = 0.1;          // multiplier added per tap
const COMBO_MAX = 3;             // hard ceiling, reached after 20 taps

// --- daily comeback chain, loops back to day 1 after day 7 ---
const DAILY = [
  { secs: 120, min: 250 },
  { boost: ['coin', 300] },
  { secs: 300, min: 2e3 },
  { boost: ['luck', 300] },
  { secs: 600, min: 20e3 },
  { boost: ['coin', 600] },
  { secs: 900, min: 100e3, tool: 4 },
];

const BASE_SLOTS = 3;
const CRIT_MULT = 3;
// --- Replant (prestige) and seeds -----------------------------------------------------------------------
// Replanting pays seeds for how much wood the run chopped: floor((run / GEM_BASE) ^ GEM_EXP).
const GEM_BASE = 5e11;
const GEM_EXP = 0.4;
// Deep Woods bonus: a Replant whose run reached the Frost Taiga or deeper pays this much more seeds.
const DEEP_GEM_LAYER = 6;
const DEEP_GEM_BONUS = 1.5;
const INDEX_BONUS = 0.03;
const BOOST_CAP = 1800;
const OFFLINE_CAP = 8 * 3600;
const OFFLINE_RATE = 0.3;

// Permanent, bought with seeds, kept through every Replant. cost = base * g^level.
// The first two damage and wood levels give +50% each, then +25%: the first Replant should feel like a reward.
const gemPct = L => 25 * L + 25 * Math.min(L, 2);
const GEM_UPS = [
  { id: 'gdmg', n: 'Axe Mastery', ico: 'click', base: 1, g: 1.32, max: 1e9, d: L => `+${gemPct(L)}% swing damage` },
  { id: 'ggold', n: 'Lumber Baron', ico: 'coin', base: 1, g: 1.32, max: 1e9, d: L => `+${gemPct(L)}% wood` },
  { id: 'gluck', n: 'Four-Leaf', ico: 'luck', base: 2, g: 1.45, max: 40, d: L => `+${L * 5}% luck` },
  { id: 'gstart', n: 'Head Start', ico: 'up', costs: [4, 30, 250, 2500, 40000, 800000], max: 6,
    d: L => L ? `Every run starts in the ${LAYERS[L].name}` : 'Every run starts deeper in the woods' },
  { id: 'goff', n: 'Night Shift', ico: 'auto', base: 3, g: 1.8, max: 8, d: L => `Offline: ${8 + L * 2}h cap, ${Math.round((0.3 + L * 0.05) * 100)}% rate` },
  { id: 'gshard', n: 'Sap Tap', ico: 'shard', base: 3, g: 1.6, max: 10, d: L => `+${L * 20}% sap` },
];

// --- sap: every duplicate drips sap, which crafts Index axes you are still missing ---------
// Base sap by rarity (Common..Ultimate), times the mutation's multiplier.
const SHARD_RAR = [1, 1, 2, 4, 10, 40, 200, 1000];
const SHARD_MUT = [1, 5, 25];
// Craft cost = CRAFT_K * odds ^ CRAFT_EXP: slower than finding anything up to ~1 in 5,000 and faster beyond it, so
// it is the pity path for Secrets and Rainbows, never a shortcut to power. The Worldsplitter can never be crafted.
const CRAFT_K = 16;
const CRAFT_EXP = 0.75;

// --- daily quests: three a day, picked from the player's date, reset at local midnight ------------------
// k is the stat the quest counts; n is the target. 'rocksIn' counts trees in the lucky biome of the day.
const QUESTS = [
  { k: 'rocks', n: 400, t: n => `Fell ${n} trees` },
  { k: 'taps', n: 1500, t: n => `Chop ${U.count(n)} times` },
  { k: 'combo', n: 6, t: n => `Hit a x${COMBO_MAX} combo ${n} times` },
  { k: 'epic', n: 5, t: n => `Find ${n} Epic or better axes` },
  { k: 'golden', n: 3, t: n => `Find ${n} Golden or Rainbow axes` },
  { k: 'lucky', n: 3, t: n => `Fell ${n} golden trees` },
  { k: 'forge', n: 4, t: n => `Forge ${n} axes up a level` },
  { k: 'levels', n: 15, t: n => `Grow ${n} tree rings` },
  { k: 'rocksIn', n: 250, t: n => `Fell ${n} trees in today's lucky biome` },
  { k: 'frenzy', n: 3, t: n => `Start a Domino ${n} times` },
  { k: 'boss', n: 2, t: n => `Fell ${n} Giant Oaks` },
];
const QUESTS_PER_DAY = 3;
// ~2 seeds a quest with no Replants, +35% per Replant, never more than a quarter of your last Replant
const QUEST_GEMS = 2;
const QUEST_GEM_GROWTH = 1.35;

// --- the rest of the return-visit hooks ----------------------------------------------------------------
const STREAK_LUCK = 0.05;            // +5% luck per day in a row you have played...
const STREAK_CAP = 10;               // ...up to +50%
const CHEST_FILL = 6 * 3600;         // the Big Nest fills over 6 real hours, playing or not
const CHEST_MIN_RARITY = 4;          // and its Golden Egg always holds a Legendary or better
const GEODE_EVERY = 3 * 3600;        // the Elder Tree can be called every 3 hours; it waits for you
const GEODE_FIRST = 15 * 60;         // a brand new player meets the first one 15 minutes in
// its HP is ~30 of your swings at a full x3 combo (Mine's measured size: at 40 plain swings a combo player felled the
// "giant" in about a second and a half)
const GEODE_SWINGS = 30;
const GEODE_GOLD = 5;                // every hit on it pays x5 wood
const GEODE_DROPS = 3;               // it drops three axes, all Epic+, the first Legendary+
const LUCKY_LAYER_LUCK = 2;          // the lucky biome of the day doubles luck while you chop there
// A first-time player's Day 1 reward is handed over DURING their first session - never as a dialog, since new
// players must land in gameplay - once they have played this long or reached the Birch Grove, whichever is first.
const FIRST_HOOK_SECS = 150;

// k: stat compared against n. r: reward (seconds of income with a floor, or a free boost).
const GOALS = [
  { t: 'Chop down the tree and find an axe', k: 'drops', n: 1, r: { coins: 25 } },
  { t: 'Buy 3 upgrades', k: 'bought', n: 3, r: { coins: 100 } },
  { t: 'Find 10 axes', k: 'drops', n: 10, r: { coins: 300 } },
  { t: 'Find a Rare axe', k: 'bestRar', n: 2, r: { boost: ['luck', 120] } },
  { t: 'Unlock the Birch Grove', k: 'topLayer', n: 1, r: { coins: 0 } },
  { t: 'Forge an axe to Lv 2', k: 'bestLevel', n: 2, r: { boost: ['coin', 180] } },
  { t: 'Find 100 axes', k: 'drops', n: 100, r: { coins: 0 } },
  { t: 'Find an Epic axe', k: 'bestRar', n: 3, r: { boost: ['coin', 240] } },
  { t: 'Discover 15 axes', k: 'index', n: 15, r: { coins: 0 } },
  { t: 'Unlock the Pine Ridge', k: 'topLayer', n: 2, r: { coins: 0 } },
  { t: 'Find a Golden axe', k: 'bestMut', n: 1, r: { boost: ['luck', 300] } },
  { t: 'Replant for the first time', k: 'rebirths', n: 1, r: { boost: ['coin', 300] } },
  { t: 'Find a Legendary axe', k: 'bestRar', n: 4, r: { coins: 0 } },
  { t: 'Find 1,000 axes', k: 'drops', n: 1000, r: { coins: 0 } },
  { t: 'Unlock the Autumn Hollow', k: 'topLayer', n: 3, r: { coins: 0 } },
  { t: 'Discover 40 axes', k: 'index', n: 40, r: { boost: ['luck', 600] } },
  { t: 'Forge an axe to Lv 3', k: 'bestLevel', n: 3, r: { coins: 0 } },
  { t: 'Replant 3 times', k: 'rebirths', n: 3, r: { boost: ['coin', 600] } },
  { t: 'Unlock the Blossom Hill', k: 'topLayer', n: 4, r: { coins: 0 } },
  { t: 'Find a Rainbow axe', k: 'bestMut', n: 2, r: { boost: ['luck', 900] } },
  { t: 'Find a Mythic axe', k: 'bestRar', n: 5, r: { coins: 0 } },
  { t: 'Unlock the Willow Bog', k: 'topLayer', n: 5, r: { coins: 0 } },
  { t: 'Discover 80 axes', k: 'index', n: 80, r: { boost: ['coin', 900] } },
  { t: 'Master a biome (all 8 of its axes)', k: 'mastered', n: 1, r: { coins: 0 } },
  { t: 'Find 10,000 axes', k: 'drops', n: 10000, r: { coins: 0 } },
  { t: 'Find a Secret axe', k: 'bestRar', n: 6, r: { boost: ['luck', 1800] } },
];

// --- Domino (Mine's frenzy): hold a full combo and every tree you fell knocks over the one behind it ----
// Keep the combo at x3 for FRENZY_HOLD seconds of your own tapping: FRENZY_SECS of double drops and x2 luck.
// Then FRENZY_REST before it can charge again, so it stays an event - about once every 90s of active play.
const FRENZY_HOLD = 10;
const FRENZY_SECS = 20;
const FRENZY_REST = 60;
const FRENZY_DROPS = 2;
const FRENZY_LUCK = 2;

// --- special trees: rolled for a fresh tree when it is not a golden one ---------------------------------
// About 1 tree in 55, so at a normal pace one turns up every 45-60s.
// gold: what every hit on it pays (x wood); min: the rarity its first axe is guaranteed at
const SPECIAL_GOLD = 8;
const SPECIALS = [
  { id: 'gold', n: 'APPLE TREE', chance: 1 / 120, d: 'x8 wood on every hit', gold: SPECIAL_GOLD },
  { id: 'crystal', n: 'AMBER TREE', chance: 1 / 160, d: 'full of sap' },
  { id: 'fossil', n: 'NEST TREE', chance: 1 / 300, d: 'an axe you are missing' },
  // the two rarest trees: a jackpot each, and the chase in the Tree Index
  { id: 'rainbow', n: 'RAINBOW TREE', chance: 1 / 2000, d: 'x25 wood and an Epic or better axe', gold: 25, min: 3 },
  { id: 'ancient', n: 'ANCIENT TREE', chance: 1 / 10000, d: 'x40 wood and a Legendary or better axe', gold: 40, min: 4 },
];

// --- the Tree Index: every kind of tree, in every forest, felled at least once ----------------------------
// k: the kind (the golden tree, each special tree, the Elder Tree); each entry found is +1% wood forever. It is a
// second collection beside the axes, built only from trees the game already has (Roblox's tree games make the tree
// itself the roll - here the odds are on its banner).
const TREE_KINDS = [
  { k: 'golden', n: 'Golden Tree', odds: () => 1 / LUCKY_CHANCE },
  { k: 'gold', n: 'Apple Tree', odds: () => 1 / SPECIALS[0].chance },
  { k: 'crystal', n: 'Amber Tree', odds: () => 1 / SPECIALS[1].chance },
  { k: 'fossil', n: 'Nest Tree', odds: () => 1 / SPECIALS[2].chance },
  { k: 'rainbow', n: 'Rainbow Tree', odds: () => 1 / SPECIALS[3].chance },
  { k: 'ancient', n: 'Ancient Tree', odds: () => 1 / SPECIALS[4].chance },
  { k: 'geode', n: 'Elder Tree', odds: () => 0 },
];
const TREE_INDEX_BONUS = 0.01;

// --- the lumber yard: the clearing beside the tree fills up as you chop (lifetime wood), +2% wood a stage ---
// The yard never resets: a Replant keeps it, like the axes. It is the visible progress the factory and tycoon clickers
// at the top of CrazyGames' clicker list have - here without a building screen.
const YARD = [
  { at: 0, n: 'a pile of logs' },
  { at: 1e3, n: 'a chopping block' },
  { at: 1e5, n: 'a wheelbarrow' },
  { at: 1e7, n: 'a log cabin' },
  { at: 1e9, n: 'a sawmill' },
  { at: 1e12, n: 'a great timber stack' },
  { at: 1e15, n: 'lanterns along the path' },
  { at: 1e18, n: 'a flag on the cabin' },
  { at: 1e22, n: 'a watchtower' },
];
const YARD_BONUS = 0.02;

// --- timed events: one at a time, every few minutes of play, never in a brand new player's first minutes ---
// (Mine's events, for trees: they live on a session play clock and are never saved)
const EVENTS = [
  { id: 'storm', n: 'STORM', d: 'lightning chops for you, x1.5 wood', secs: 60, c: '#8fa6ff', ico: 'auto' },
  { id: 'golden', n: 'GOLDEN HOUR', d: 'golden trees x3', secs: 60, c: '#ffb52e', ico: 'star' },
  { id: 'boss', n: 'THE GIANT OAK', d: 'fell it in 30 seconds', secs: 30, c: '#ff4d6d', ico: 'geode' },
];
const EVENT_UNLOCK_DROPS = 150;      // ...or the Birch Grove reached
const EVENT_TUT = 8;                 // and the first-run tutorial finished
const EVENT_FIRST = 240;             // seconds of play in a session before the first event
const EVENT_GAP = [300, 420];        // then one every 5-7 minutes of play
const STORM_GOLD = 1.5, STORM_EVERY = 3.5, STORM_HIT = 12;   // a lightning strike every 3.5 s, worth 12 of your chops
const GOLDEN_HOUR = 3;
// the Giant Oak: ~45 of your swings at a full combo (11 s of steady tapping) inside 30 s - a scramble, not a wall
const BOSS_SWINGS = 45, BOSS_GOLD = 4, BOSS_DROPS = 2;   // the drops are Rare or better, the first Epic or better

// --- the Lucky Wheel (from Mine): one free spin a day, the reason to come back tomorrow. coins = seconds of income,
// seeds scale like quest seeds, nest fills the Big Nest on the spot. w = weight (out of 100) ---
const WHEEL = [
  { k: 'coins', secs: 300, w: 22, t: '5 min of wood', c: '#ffd23e' },
  { k: 'boost', b: ['coin', 600], w: 15, t: 'x2 Wood 10 min', c: '#ff8a1c' },
  { k: 'shards', n: 150, w: 14, t: 'Sap', c: '#4fb0ff' },
  { k: 'nest', w: 10, t: 'A full Big Nest', c: '#ff9de0' },
  { k: 'boost', b: ['luck', 600], w: 15, t: 'x2 Luck 10 min', c: '#62e36d' },
  { k: 'coins', secs: 900, w: 12, t: '15 min of wood', c: '#ffe14a' },
  { k: 'gems', g: 3, w: 8, t: 'Seeds', c: '#c07bff' },
  { k: 'tool', r: 4, w: 4, t: 'A Legendary axe', c: '#ff4d6d' },
];
// optional videos (full-launch build only): each saves time, none is permanent power
const VIDEO_BOOST_SECS = 300;        // x2 wood for 5 minutes...
const VIDEO_BOOST_GAP = 5 * 60;      // ...offered again as soon as it runs out (26 Nov 2026: was 15 minutes)
const VIDEO_LUCK_SECS = 300;         // x2 luck for 5 minutes, offered again as soon as it runs out
const VIDEO_UPG_GAP = 5 * 60;        // free upgrade levels (of one you can't afford yet), at most once every 5 minutes
const VIDEO_UPG_LEVELS = 5;          // ...and the video gives 5 levels at once (fewer only where the upgrade maxes out)
const WHEEL_OPEN_DROPS = 60;   // the wheel shows up after this many axes (about a minute), or once the Birch Grove is open
const CRYSTAL_SHARDS = 60;            // x (deepest biome + 1), x Sap Tap

// --- achievements: +2% wood each, forever -------------------------------------------------------------
// k is a stat (a Game.S field, or one of the derived ones the game computes), v the target.
const BADGE_GOLD = 0.02;
const BADGES = [];
(function () {
  const tiers = (k, ico, names, vals, t) => vals.forEach((v, i) => BADGES.push({ id: k + '_' + v, k, v, ico, n: names[i], t: t(v) }));
  tiers('drops', 'tools', ['Woodcutter', 'Axe Finder', 'Collector', 'Hoarder', 'Axe Mountain'], [100, 1e3, 1e4, 1e5, 1e6], v => `Find ${U.count(v)} axes`);
  tiers('clicks', 'click', ['First Chops', 'Busy Hands', 'Axe Arm', 'Tireless', 'Unstoppable'], [500, 5e3, 5e4, 5e5, 5e6], v => `Chop ${U.count(v)} times`);
  tiers('luckyHit', 'coin', ['Golden Touch', 'Charmed', 'Fortune\'s Friend'], [10, 100, 1000], v => `Fell ${U.count(v)} golden trees`);
  tiers('specialHit', 'dbl', ['Odd Tree', 'Rare Find', 'Arborist'], [5, 50, 500], v => `Fell ${U.count(v)} special trees`);
  tiers('frenzies', 'auto', ['Domino!', 'Chain Feller', 'Domino Master'], [1, 25, 250], v => `Start a Domino ${U.count(v)} time${v > 1 ? 's' : ''}`);
  tiers('bestRockLv', 'up', ['Old Oak', 'Ancient', 'Elder', 'Timeless Tree'], [25, 50, 75, ROCK_MAX], v => v === ROCK_MAX ? `Grow a tree to ${v} rings` : `Reach ${v} tree rings`);
  tiers('topLayer', 'book', ['Into the Birches', 'Pine Climber', 'Fall Colours', 'In Bloom', 'Bog Walker', 'Frostbitten', 'Through the Ash', 'Crystal Clear', 'Heaven Sent'],
    [1, 2, 3, 4, 5, 6, 7, 8, 9], v => `Reach the ${LAYERS[v].name}`);
  // ids are the stat + target, so a new tier can be added but an old target must never change
  tiers('index', 'book', ['Cataloguer', 'Naturalist', 'Completionist', 'Encyclopedia'], [25, 75, 147, 200], v => `Discover ${v} Index entries`);
  tiers('mastered', 'star', ['Master Feller', 'Grandmaster', 'Legend of the Woods', 'Master of Everything'], [1, 6, 18, 30], v => `Master ${v} biome set${v > 1 ? 's' : ''}`);
  tiers('bestRar', 'luck', ['Legendary!', 'Mythical', 'Secret Keeper', 'Worldsplitter'], [4, 5, 6, 7], v => `Find a ${RARITY[v].n} axe`);
  tiers('bestMut', 'coin', ['Gold Rush', 'Over the Rainbow'], [1, 2], v => `Find a ${MUTS[v].n} axe`);
  tiers('bestLevel', 'forge', ['Forged', 'Master Smith', 'Max Level'], [5, 8, 10], v => `Forge an axe to Lv ${v}`);
  tiers('rebirths', 'rebirth', ['Replanted', 'Forester', 'Evergreen', 'Timeless'], [1, 10, 50, 200], v => `Replant ${v} time${v > 1 ? 's' : ''}`);
  tiers('gemsTotal', 'gem', ['Seed Saver', 'Orchard Keeper', 'Forest Maker'], [100, 1e4, 1e6], v => `Earn ${U.count(v)} seeds`);
  tiers('crafted', 'shard', ['Crafter', 'Artisan', 'Master Crafter'], [1, 10, 40], v => `Craft ${v} axe${v > 1 ? 's' : ''}`);
  tiers('questsDone', 'quest', ['Questing', 'Adventurer', 'Hero of the Woods'], [3, 30, 150], v => `Complete ${v} daily quests`);
  tiers('bestStreak', 'fire', ['On a Roll', 'Weekly Regular', 'Devoted', 'Never Miss'], [3, 7, 14, 30], v => `Play ${v} days in a row`);
  tiers('chests', 'chest', ['Egg Hunter', 'Nest Finder', 'Golden Goose'], [1, 10, 50], v => `Open ${v} Big Nest${v > 1 ? 's' : ''}`);
  tiers('geodes', 'geode', ['Elder Feller', 'Elder Hunter', 'Elder Legend'], [1, 10, 50], v => `Fell ${v} Elder Tree${v > 1 ? 's' : ''}`);
  tiers('treeIndex', 'book', ['Tree Spotter', 'Dendrologist', 'Forest Keeper', 'Every Tree'], [5, 20, 45, 70], v => `Find ${v} trees in the Tree Index`);
  tiers('yardStage', 'slots', ['Settler', 'Homesteader', 'Mill Owner', 'Timber Baron'], [2, 3, 4, 8], v => `Grow your lumber yard to ${YARD[v].n}`);
  tiers('bossWins', 'crit', ['Oak Feller', 'Giant Slayer', 'Oak Legend'], [1, 20, 100], v => `Fell ${v} Giant Oak${v > 1 ? 's' : ''}`);
})();

;
// ---- js/art.js ----
// All art is generated as SVG: axes from a parts spec (see TOOLS in data.js), trees and scenery per biome, UI icons.
// House style (Mine's): a #14122e outline, flat fills, a lighter shape top-left and a darker one bottom-right.

const Art = (() => {
  const OUT = '#14122e';
  const ST = `stroke="${OUT}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"`;
  const ST3 = `stroke="${OUT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const cache = new Map();

  // Where the handle meets the head, and where the top of the haft pokes out above the head's eye, per head shape.
  const NECK = { hatchet: 22, felling: 18, bearded: 18, double: 16, crescent: 14, maul: 20 };
  const EYE = { hatchet: 14, felling: 11, bearded: 7, double: 8, crescent: 13, maul: 9 };

  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(hex, to, t) {
    const a = rgb(hex), b = rgb(to);
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  const lighten = (h, t) => mix(h, '#ffffff', t);
  const darken = (h, t) => mix(h, '#14122e', t);
  const mir = s => s + `<g transform="translate(100 0) scale(-1 1)">${s}</g>`;
  const r1 = v => Math.round(v * 10) / 10;
  function star4(x, y, s, fill, stroke) {
    const k = s * 0.28;
    return `<path d="M${r1(x)} ${r1(y - s)}L${r1(x + k)} ${r1(y - k)}L${r1(x + s)} ${r1(y)}L${r1(x + k)} ${r1(y + k)}L${r1(x)} ${r1(y + s)}L${r1(x - k)} ${r1(y + k)}L${r1(x - s)} ${r1(y)}L${r1(x - k)} ${r1(y - k)}Z" fill="${fill}" ${stroke ? ST3 : ''}/>`;
  }
  // a little seeded random, so every tree and every backdrop is drawn the same way each time
  function rnd(seed) {
    let h = Math.imul(seed + 1, 2654435761) >>> 0;
    return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------------- axes ----------------
  // Every head is drawn with its cutting edge to the right of the handle (x 44-58), so the flying chopper and the
  // rack can all treat "right" as "towards the tree". What makes it read as an axe at 40 px: the haft showing through
  // the top of a socket ("eye"), a bit that is narrow at the eye and flares to a long edge, and a bright sharpened
  // bevel along that edge.
  function head(shape, fill, hi, gem, pat) {
    let o = '';
    let gx = 72, gy = 30;
    const eyeC = darken(fill, 0.3), bev = lighten(hi, 0.35);
    const eye = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${eyeC}" ${ST}/><path d="M${x + 4} ${y + 6}H${x + w - 4}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".3"/>`;
    // the bevel: a light band just inside the edge, then a thin line where the grind starts
    const bevel = (outer, inner) => `<path d="${outer}${inner}Z" fill="${bev}" opacity=".9"/>`;
    const chip = (x, y) => `<path d="M${x + 2} ${y - 5}L${x - 6} ${y}L${x + 2} ${y + 5}" fill="${OUT}" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>`;
    if (shape === 'hatchet') {
      // small and neat: a short bit off a square socket
      o += eye(38, 14, 24, 24);
      o += `<path d="M60 17C68 17 76 12 84 7C92 19 92 39 84 51C76 46 68 41 60 37Z" fill="${fill}" ${ST}/>`;
      o += `<path d="M64 21C70 20 75 17 79 14C79 24 77 30 70 34C67 34 65 33 64 32Z" fill="${hi}" opacity=".45"/>`;
      o += bevel('M84 7C92 19 92 39 84 51', 'L79 45C85 35 85 23 79 13');
      if (pat === 'chip') o += chip(91, 30);
      gx = 70; gy = 27;
    } else if (shape === 'felling') {
      // the classic: a long bit that flares out to a tall curved edge
      o += eye(36, 11, 26, 32);
      o += `<path d="M60 14C70 13 79 8 88 1C100 16 100 42 88 57C79 50 70 45 60 42Z" fill="${fill}" ${ST}/>`;
      o += `<path d="M64 19C72 18 78 15 83 12C84 24 81 32 72 37C68 36 66 36 64 36Z" fill="${hi}" opacity=".45"/>`;
      o += bevel('M88 1C100 16 100 42 88 57', 'L82 50C91 38 91 20 82 8');
      if (pat === 'notch') o += `<path d="M42 18V36" fill="none" stroke="${OUT}" stroke-width="2.6" stroke-linecap="round"/>`;
      if (pat === 'stripe') o += `<path d="M68 13V45" fill="none" stroke="${OUT}" stroke-width="2.4" opacity=".45"/>`;
      if (pat === 'chip') o += chip(98, 26);
    } else if (shape === 'bearded') {
      // a straight top line, and the edge sweeping down into a long beard that hooks back towards the handle
      o += eye(36, 7, 26, 28);
      o += `<path d="M60 8L92 4C99 18 99 40 92 56C87 66 80 72 70 74C71 64 71 54 67 46C65 40 63 36 60 34Z" fill="${fill}" ${ST}/>`;
      o += `<path d="M64 12L84 10C86 22 84 32 76 40C72 38 68 34 64 30Z" fill="${hi}" opacity=".45"/>`;
      o += bevel('M92 4C99 18 99 40 92 56C87 66 80 72 70 74', 'L71 67C78 65 83 61 86 54C92 40 92 20 87 10');
      if (pat === 'stripe') o += `<path d="M68 7V40" fill="none" stroke="${OUT}" stroke-width="2.4" opacity=".45"/>`;
      gx = 74; gy = 22;
    } else if (shape === 'double') {
      // a double-bit: two bits, each narrow at the eye and flaring to a tall edge with sharp corners
      const bit = `<path d="M60 18C68 18 76 11 86 2C98 17 98 41 86 56C76 47 68 40 60 40Z" fill="${fill}" ${ST}/>` +
        `<path d="M64 22C70 21 75 18 81 13C82 24 79 31 71 35C67 35 65 35 64 35Z" fill="${hi}" opacity=".45"/>` +
        bevel('M86 2C98 17 98 41 86 56', 'L81 49C89 37 89 21 81 9');
      o += bit + `<g transform="translate(102 0) scale(-1 1)">${bit}</g>`;
      o += eye(40, 8, 22, 42);
      if (pat === 'stripe') o += `<path d="M40 22H62M40 36H62" fill="none" stroke="${OUT}" stroke-width="2.4" opacity=".5"/>`;
      if (pat === 'chip') o += chip(96, 26);
      gx = 51; gy = 29;
    } else if (shape === 'crescent') {
      // a battle axe: a moon blade whose horns curl back towards the handle, and a spike behind the eye
      o += `<path d="M40 22L24 28L40 34Z" fill="${eyeC}" ${ST}/>`;
      o += `<path d="M60 20C70 16 76 6 70 -12C92 -6 106 10 106 28C106 46 92 62 70 68C76 50 70 40 60 36Z" fill="${fill}" ${ST}/>`;
      o += `<path d="M66 22C72 16 76 8 76 -2C86 2 92 10 94 18C86 22 78 26 70 30C68 28 67 25 66 22Z" fill="${hi}" opacity=".45"/>`;
      o += bevel('M70 -12C92 -6 106 10 106 28C106 46 92 62 70 68', 'L74 60C89 54 99 42 99 28C99 14 89 2 75 -4');
      o += eye(38, 13, 24, 30);
      gx = 84; gy = 28;
    } else {
      // a splitting maul: a heavy wide bit in front, a square hammer face behind
      o += `<rect x="16" y="13" width="26" height="32" rx="3" fill="${darken(fill, 0.15)}" ${ST}/><rect x="20" y="17" width="6" height="24" rx="3" fill="#fff" opacity=".22"/>`;
      o += `<path d="M60 12L72 11C82 6 90 1 96 -3C106 14 106 46 96 63C90 59 82 54 72 48L60 46Z" fill="${fill}" ${ST}/>`;
      o += `<path d="M64 16L72 15C78 12 84 9 90 6C91 20 87 30 76 38L64 38Z" fill="${hi}" opacity=".45"/>`;
      o += bevel('M96 -3C106 14 106 46 96 63', 'L90 55C98 40 98 20 90 5');
      if (pat === 'stripe') o += `<path d="M70 12V47" fill="none" stroke="${OUT}" stroke-width="2.4" opacity=".45"/>`;
      o += eye(38, 9, 24, 38);
      gx = 78; gy = 29;
    }
    if (gem) {
      o += `<path d="M${gx} ${gy - 9}L${gx + 8} ${gy}L${gx} ${gy + 9}L${gx - 8} ${gy}Z" fill="${gem}" ${ST3}/>`;
      o += `<path d="M${gx} ${gy - 5}L${gx + 4} ${gy}L${gx} ${gy + 3}L${gx - 4} ${gy}Z" fill="#fff" opacity=".6"/>`;
    }
    return o;
  }

  function toolSVG(s, mut) {
    let c = s.c, c2 = s.c2 || lighten(s.c, 0.45), hc = s.hc, gem = s.gem;
    if (mut === 1) { c = '#ffc31a'; c2 = '#fff3b0'; hc = '#a8762f'; gem = gem ? '#fff6d0' : null; }
    const fill = mut === 2 ? 'url(#rb)' : c;
    const handleFill = mut === 2 ? '#e8e2ff' : hc;
    const ext = s.ext || [];
    const neck = NECK[s.h] || 20;
    const glowC = mut === 2 ? '#ff7bf2' : mut === 1 ? '#ffe14a' : gem || c2;
    let o = '';

    o += '<ellipse cx="50" cy="106" rx="24" ry="5" fill="#000" opacity=".18"/>';
    if (ext.includes('glow')) o += `<ellipse cx="62" cy="28" rx="54" ry="44" fill="url(#gl)"/>`;
    if (ext.includes('flame')) {
      const f = mut === 1 ? '#ffb300' : '#ff6a1a';
      o += `<path d="M84 46C100 36 104 16 94 0C94 14 84 16 80 26C78 34 78 42 84 46Z" fill="${f}" ${ST}/><path d="M24 46C12 38 10 22 18 10C18 22 26 26 28 32C30 38 28 44 24 46Z" fill="${f}" ${ST}/>`;
    }
    if (ext.includes('ice')) o += mir(`<path d="M16 46L2 30L14 32L10 14L26 34Z" fill="${mut === 1 ? '#fff3b0' : '#c9f5ff'}" ${ST3}/>`);
    if (ext.includes('orbit')) o += `<g transform="rotate(-18 56 28)"><ellipse cx="56" cy="28" rx="52" ry="15" fill="none" stroke="${OUT}" stroke-width="7"/><ellipse cx="56" cy="28" rx="52" ry="15" fill="none" stroke="${glowC}" stroke-width="3"/></g>`;
    if (ext.includes('bolt')) o += `<path d="M20 -8L36 16L22 18L38 44" fill="none" stroke="${OUT}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M20 -8L36 16L22 18L38 44" fill="none" stroke="#ffe14a" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`;

    // a slightly curved haft with a grip wrap near the end, then the head on top
    o += `<path d="M44 ${neck}h12c1 26 3 54 2 80a7 7 0 0 1-14 0c-1-26 0-54 0-80Z" fill="${handleFill}" ${ST}/>`;
    o += `<path d="M47 ${neck + 4}h3c0 24 1 50 1 72h-3c0-22-1-48-1-72Z" fill="#fff" opacity=".25"/>`;
    o += `<g stroke="${OUT}" stroke-width="2.6" stroke-linecap="round" opacity=".6"><path d="M44 80l14 -3"/><path d="M44 88l14 -3"/><path d="M44 96l14 -3"/></g>`;
    const top = EYE[s.h] || 10;
    o += `<rect x="45" y="${top - 8}" width="12" height="14" rx="4" fill="${handleFill}" ${ST}/><path d="M51 ${top - 5}V${top + 2}" stroke="${OUT}" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>`;
    o += head(s.h, fill, c2, gem, s.pat);

    if (ext.includes('runes')) o += `<g fill="${mut === 1 ? '#7a4a00' : glowC}">${[[64, 20], [76, 28], [64, 38]].map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3"/>`).join('')}</g>`;
    if (ext.includes('orbit')) o += `<g clip-path="url(#lower)" transform="rotate(-18 56 28)"><ellipse cx="56" cy="28" rx="52" ry="15" fill="none" stroke="${OUT}" stroke-width="7"/><ellipse cx="56" cy="28" rx="52" ry="15" fill="none" stroke="${glowC}" stroke-width="3"/></g>`;
    if (ext.includes('sparks') || mut === 1) o += star4(12, 66, 7, '#fff', true) + star4(90, 66, 5.5, '#fff', true) + star4(84, 0, 4.5, '#fff', true);

    const defs = `<defs><clipPath id="lower"><rect x="-20" y="28" width="140" height="60"/></clipPath>` +
      (ext.includes('glow') ? `<radialGradient id="gl"><stop offset="0" stop-color="${glowC}" stop-opacity=".75"/><stop offset=".55" stop-color="${glowC}" stop-opacity=".3"/><stop offset="1" stop-color="${glowC}" stop-opacity="0"/></radialGradient>` : '') +
      (mut === 2 ? `<linearGradient id="rb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5e7e"/><stop offset=".25" stop-color="#ffb52e"/><stop offset=".5" stop-color="#6fe36a"/><stop offset=".75" stop-color="#4fb0ff"/><stop offset="1" stop-color="#c07bff"/></linearGradient>` : '') + `</defs>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -18 120 132">${defs}${o}</svg>`;
  }

  function tool(id, mut) {
    const k = id + '_' + (mut || 0);
    if (!cache.has(k)) cache.set(k, 'data:image/svg+xml;utf8,' + encodeURIComponent(toolSVG(toolDef(id), mut || 0)));
    return cache.get(k);
  }

  // ---------------- trees ----------------
  // A tree is a 240 x 320 box: the roots sit on y = GROUND, the notch is cut at y = NOTCH on the left (the side the
  // axe comes from) and the tree falls to the right, hinged on the far side of the notch. It is two groups: .t-top
  // (trunk above the notch and the crown - the part that falls) and .t-base (the stump, which stays).
  // No ids inside: the falling copy is a clone of this markup, and duplicate ids would clash.
  const NOTCH = 232, GROUND = 304;
  const xl = y => 92 + (284 - y) / 144 * 9;          // the trunk's left edge at height y (it tapers upward)
  const xr = y => 240 - xl(y);
  // the golden tree: the same tree, every colour turned to gold
  const GOLD = { bark: '#c98b3a', bark2: '#9a5f1f', wood: '#fff3b0', leaf: '#ffd23e', leaf2: '#fff3b0', leaf3: '#e09a1a' };
  const RAINBOW = ['#ff5e7e', '#ffb52e', '#ffe14a', '#6fe36a', '#4fb0ff', '#c07bff', '#ff7bf2'];

  // Crowns are drawn outline-first: every clump's outline in one pass, then every clump's fill on top, so only the
  // silhouette carries the heavy line and the clumps inside read as soft cel-shaded lumps.
  function clumps(C, p) {
    let o = '', f = '';
    for (const [x, y, r] of C) o += `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="${OUT}"/>`;
    C.forEach(([x, y, r], i) => {
      // the Rainbow Tree: every clump its own colour (p.rb), shaded the same way
      const lf = p.rb ? p.rb[i % p.rb.length] : p.leaf;
      f += `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.rb ? darken(lf, 0.25) : p.leaf3}"/>`;
      f += `<circle cx="${r1(x - r * 0.08)}" cy="${r1(y - r * 0.1)}" r="${r1(r * 0.86)}" fill="${lf}"/>`;
      f += `<circle cx="${r1(x - r * 0.3)}" cy="${r1(y - r * 0.34)}" r="${r1(r * 0.36)}" fill="${p.rb ? lighten(lf, 0.5) : p.leaf2}" opacity=".85"/>`;
    });
    return o + f;
  }
  const ROUND = [[120, 62, 44], [80, 88, 38], [160, 86, 40], [56, 124, 28], [184, 122, 28], [98, 128, 42], [146, 128, 42], [120, 100, 46], [120, 150, 32]];
  const OVAL = [[120, 36, 30], [100, 70, 32], [142, 68, 32], [86, 108, 30], [152, 104, 32], [118, 112, 38], [104, 148, 30], [138, 150, 30], [120, 172, 22]];
  const CLOUD = [[120, 58, 40], [78, 82, 34], [162, 80, 36], [52, 118, 28], [188, 116, 28], [92, 124, 40], [148, 126, 40], [120, 96, 44], [120, 148, 30], [70, 148, 22], [170, 148, 22]];
  const CONE = [[18, 92, 42], [52, 132, 60], [88, 172, 76], [124, 210, 92]];

  function crown(kind, p, R) {
    let o = '';
    if (kind === 'round') o += clumps(ROUND, p);
    else if (kind === 'oval') o += clumps(OVAL, p);
    else if (kind === 'cloud') o += clumps(CLOUD, p);
    else if (kind === 'droop') {
      // a willow: a curtain of hanging strands under a round top
      const S = [];
      for (let x = 52; x <= 188; x += 12) S.push([x, 140 + Math.round(R() * 44) - Math.abs(x - 120) * 0.35, (R() - 0.5) * 10]);
      const d = ([x, len, sway]) => `M${x} 96Q${r1(x + sway)} ${r1(96 + len * 0.5)} ${r1(x + sway * 0.4)} ${r1(126 + len * 0.45)}`;
      o += S.map(s => `<path d="${d(s)}" fill="none" stroke="${OUT}" stroke-width="13" stroke-linecap="round"/>`).join('');
      o += S.map((s, i) => `<path d="${d(s)}" fill="none" stroke="${i % 3 === 1 ? p.leaf3 : p.leaf}" stroke-width="6" stroke-linecap="round"/>`).join('');
      o += clumps([[120, 56, 46], [78, 80, 36], [162, 80, 36], [120, 92, 44], [58, 100, 22], [182, 100, 22]], p);
    } else if (kind === 'cone') {
      // a conifer: four tiers, each with a shaded right side and a light streak on the left
      let ol = '', fl = '';
      for (const [a, b, w] of CONE) ol += `<path d="M120 ${a - 6}L${120 + w + 7} ${b + 2}Q120 ${b + 20} ${120 - w - 7} ${b + 2}Z" fill="${OUT}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`;
      for (const [a, b, w] of CONE) {
        fl += `<path d="M120 ${a}L${120 + w} ${b}Q120 ${b + 14} ${120 - w} ${b}Z" fill="${p.leaf}"/>`;
        fl += `<path d="M120 ${a}L${120 + w} ${b}Q${120 + w * 0.5} ${b + 10} ${r1(120 + w * 0.12)} ${b + 11}Z" fill="${p.leaf3}"/>`;
        fl += `<path d="M118 ${a + 12}L${r1(120 - w * 0.55)} ${b - 6}L${r1(120 - w * 0.32)} ${b - 4}Z" fill="${p.leaf2}" opacity=".75"/>`;
      }
      o += ol + fl;
    } else if (kind === 'gem') {
      // crystal: faceted prisms, lit on the left
      const G = [[120, 70, 32, 62], [76, 104, 26, 48], [164, 102, 26, 50], [98, 140, 26, 44], [142, 140, 26, 44], [120, 120, 30, 50]];
      let ol = '', fl = '';
      const pts = (x, y, w, h) => `${x},${y - h} ${x + w},${r1(y - h * 0.38)} ${x + w},${r1(y + h * 0.38)} ${x},${y + h} ${x - w},${r1(y + h * 0.38)} ${x - w},${r1(y - h * 0.38)}`;
      for (const g of G) ol += `<polygon points="${pts(...g)}" fill="${OUT}" stroke="${OUT}" stroke-width="10" stroke-linejoin="round"/>`;
      for (const [x, y, w, h] of G) {
        fl += `<polygon points="${pts(x, y, w, h)}" fill="${p.leaf}"/>`;
        fl += `<polygon points="${x},${y - h} ${x + w},${r1(y - h * 0.38)} ${x + w},${r1(y + h * 0.38)} ${x},${y + h}" fill="${p.leaf3}"/>`;
        fl += `<polygon points="${x},${y - h} ${r1(x - w * 0.6)},${r1(y - h * 0.3)} ${x},${r1(y - h * 0.05)}" fill="${p.leaf2}" opacity=".9"/>`;
        fl += `<path d="M${x} ${y - h}V${y + h}" stroke="${OUT}" stroke-width="2" opacity=".35"/>`;
      }
      o += ol + fl;
    } else if (kind === 'bare') {
      // Ashwood: a burnt tree, bare branches with a few glowing ember clumps
      const B = ['M120 150L84 84L58 74', 'M120 150L156 76L184 66', 'M120 130L120 40', 'M100 112L70 120', 'M140 108L176 118'];
      o += B.map(d => `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
      o += B.map(d => `<path d="${d}" fill="none" stroke="${p.bark}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
      o += clumps([[58, 70, 22], [186, 62, 22], [120, 36, 26], [66, 120, 16], [178, 118, 16]], p);
    }
    return o;
  }

  function deco(d, special) {
    let o = '';
    const fruit = (pts, c, r) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${ST3}/><circle cx="${r1(x - r * 0.35)}" cy="${r1(y - r * 0.35)}" r="${r1(r * 0.32)}" fill="#fff" opacity=".7"/><path d="M${x} ${y - r}l2 -5" stroke="${OUT}" stroke-width="2.4" stroke-linecap="round"/>`).join('');
    if (special === 'gold') return fruit([[84, 82], [152, 70], [128, 128], [64, 120], [178, 116], [104, 104], [150, 108]], '#ffd23e', 9.5);
    if (d === 'apples') o += fruit([[88, 84], [154, 74], [130, 132], [66, 122], [176, 118]], '#ff5a4a', 7);
    if (d === 'stars') o += [[80, 80, 8], [150, 62, 10], [120, 128, 9], [176, 120, 7], [64, 132, 6]].map(s => star4(s[0], s[1], s[2], '#fff6c4', true)).join('');
    if (d === 'gems') o += [[96, 96, 8], [150, 86, 7], [122, 150, 6]].map(([x, y, s]) => star4(x, y, s, '#fff', false)).join('');
    if (d === 'snow') {
      o += CONE.map(([a, b, w]) => {
        const y = a + (b - a) * 0.42, hw = w * 0.42;
        return `<path d="M120 ${a}L${r1(120 + hw)} ${r1(y)}Q${r1(120 + hw * 0.5)} ${r1(y + 6)} ${r1(120 + hw * 0.2)} ${r1(y + 1)}Q120 ${r1(y + 8)} ${r1(120 - hw * 0.3)} ${r1(y + 2)}Q${r1(120 - hw * 0.7)} ${r1(y + 6)} ${r1(120 - hw)} ${r1(y)}Z" fill="#fff" ${ST3}/>`;
      }).join('');
    }
    if (d === 'cones') o += [[86, 140], [160, 176], [104, 214], [150, 102]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="6" ry="9" fill="#8a5a2f" ${ST3}/><path d="M${x - 4} ${y - 2}h8M${x - 4} ${y + 3}h8" stroke="${OUT}" stroke-width="1.6" opacity=".6"/>`).join('');
    return o;
  }

  // The trunk's two halves share their seam at the notch with no line across it: each is filled, then only its
  // sides are stroked.
  function trunkTop(y0, y1, p) {
    const L0 = r1(xl(y0)), L1 = r1(xl(y1)), R0 = r1(xr(y0)), R1 = r1(xr(y1));
    let o = `<path d="M${L0} ${y0}L${L1} ${y1}H${R1}L${R0} ${y0}Z" fill="${p.bark}"/>`;
    o += `<path d="M${r1(120 + (R0 - 120) * 0.25)} ${y0}L${r1(120 + (R1 - 120) * 0.25)} ${y1}H${R1}L${R0} ${y0}Z" fill="${p.bark2}"/>`;
    o += `<path d="M${L0} ${y0}L${L1} ${y1}M${R0} ${y0}L${R1} ${y1}" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;
    return o;
  }
  function stump(p) {
    const y0 = NOTCH, L0 = r1(xl(y0)), R0 = r1(xr(y0)), Lf = r1(xl(282)), Rf = r1(xr(282));
    let o = `<path d="M${L0} ${y0}L${Lf} 282Q${r1(Lf - 4)} 298 74 306H166Q${r1(Rf + 4)} 298 ${Rf} 282L${R0} ${y0}Z" fill="${p.bark}"/>`;
    o += `<path d="M${r1(120 + (R0 - 120) * 0.25)} ${y0}L${r1(120 + (Rf - 120) * 0.25)} 290L156 306H166Q${r1(Rf + 4)} 298 ${Rf} 282L${R0} ${y0}Z" fill="${p.bark2}"/>`;
    o += `<path d="M${L0} ${y0}L${Lf} 282Q${r1(Lf - 4)} 298 74 306M${R0} ${y0}L${Rf} 282Q${r1(Rf + 4)} 298 166 306" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;
    o += `<path d="M72 306H168" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;
    o += `<path d="M${r1(xl(290) + 2)} 300Q88 302 84 306" fill="none" stroke="${OUT}" stroke-width="3"/><path d="M${r1(xr(290) - 2)} 300Q152 302 156 306" fill="none" stroke="${OUT}" stroke-width="3"/>`;
    return o;
  }
  function barkMarks(d, p, y0, y1) {
    let o = '';
    if (d === 'birch') {
      for (let y = y0 + 10, i = 0; y < y1 - 6; y += 17, i++) {
        const left = i % 2 === 0, x = left ? xl(y) + 1 : 120 + (i % 3) * 4;
        o += `<path d="M${r1(x)} ${y}h${left ? 13 : 11}" stroke="${OUT}" stroke-width="4" stroke-linecap="round"/>`;
      }
    } else if (d === 'lava') {
      o += `<path d="M112 ${y0 + 6}L118 ${y0 + 22}L110 ${y0 + 38}L116 ${y0 + 54}" fill="none" stroke="${p.wood}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;
      o += `<path d="M128 ${y0 + 20}L124 ${y0 + 34}L130 ${y0 + 46}" fill="none" stroke="#ffd24a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (d === 'moss') {
      o += `<path d="M${r1(xl(y1 - 30))} ${y1 - 34}q8 10 16 2q6 10 14 0" fill="#7ab84a" ${ST3}/>`;
    } else {
      // plain bark: two strokes and a knot
      o += `<path d="M110 ${y0 + 6}q-3 ${r1((y1 - y0) * 0.4)} 1 ${r1((y1 - y0) * 0.8)}" fill="none" stroke="${p.bark2}" stroke-width="3.2" stroke-linecap="round"/>`;
      o += `<path d="M128 ${y0 + 14}q3 ${r1((y1 - y0) * 0.3)} -1 ${r1((y1 - y0) * 0.6)}" fill="none" stroke="${OUT}" stroke-width="2.6" stroke-linecap="round" opacity=".35"/>`;
      o += `<ellipse cx="116" cy="${y1 - 26}" rx="4" ry="6" fill="${p.bark2}" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    return o;
  }

  // The notch: one wedge per crack stage (only the current one shows - see the CSS), pale inner wood, outlined.
  function notches(p) {
    let o = '';
    [12, 22, 32].forEach((dep, i) => {
      const x = xl(NOTCH), up = NOTCH - 14 - i * 2;
      o += `<path class="nk nk${i + 1}" d="M${r1(xl(up))} ${up}L${r1(x + dep)} ${NOTCH}L${r1(xl(NOTCH + 4))} ${NOTCH + 4}Z" fill="${p.wood}" stroke="${OUT}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<path class="nk nk${i + 1}" d="M${r1(x + 3)} ${NOTCH + 1}L${r1(x + dep - 4)} ${NOTCH}" stroke="${darken(p.wood, 0.3)}" stroke-width="2.4" stroke-linecap="round"/>`;
    });
    // at the last stage the trunk splits the rest of the way across
    o += `<path class="nk nk3" d="M${r1(xl(NOTCH) + 34)} ${NOTCH}l7 -4l6 5l8 -3" fill="none" stroke="${OUT}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    return o;
  }
  // The stump's cut face, shown for a moment after the tree falls.
  // rb: how many rings the cut face shows (1-6, from the tree's age - see ringBand)
  function stumpTop(p, rb) {
    const L = xl(NOTCH), R = xr(NOTCH), cx = (L + R) / 2, rx = (R - L) / 2, dk = darken(p.wood, 0.25);
    let o = `<g class="t-cut"><ellipse cx="${r1(cx)}" cy="${NOTCH}" rx="${r1(rx)}" ry="7" fill="${p.wood}" ${ST3}/>`;
    for (let i = 1; i <= rb; i++) { const k = 1 - i / (rb + 1); o += `<ellipse cx="${r1(cx)}" cy="${NOTCH}" rx="${r1(rx * k)}" ry="${r1(7 * k)}" fill="none" stroke="${dk}" stroke-width="1.4"/>`; }
    return o + `<circle cx="${r1(cx)}" cy="${NOTCH}" r="1.6" fill="${dk}"/></g>`;
  }
  const ringBand = age => Math.min(6, 1 + Math.floor((age || 0) / 15));

  // special: '' | 'gold' (golden apples) | 'crystal' (amber) | 'fossil' (a nest); lucky: the golden tree
  // elder: the Elder Tree - the same tree, old and deep-coloured, hung with vines, glowing mushrooms at its roots
  function treeSVG(layer, special, lucky, elder, rb) {
    const t = LAYERS[layer].tree;
    // the Ancient Tree: pale silver leaves on an old grey trunk, hung with the Elder's vines
    const ancient = special === 'ancient', vines = elder || ancient;
    const p = lucky ? Object.assign({}, t, GOLD)
      : special === 'rainbow' ? Object.assign({}, t, { rb: RAINBOW, leaf: '#ff7bf2', leaf2: '#ffd9fb', leaf3: '#c0409f' })
      : ancient ? Object.assign({}, t, { leaf: '#dfe8f5', leaf2: '#ffffff', leaf3: '#94a3c2', bark: '#7a7680', bark2: '#56525c', wood: '#efe6d2' })
      : elder ? Object.assign({}, t, { leaf: darken(t.leaf, 0.12), leaf3: darken(t.leaf3, 0.2), bark: darken(t.bark, 0.18), bark2: darken(t.bark2, 0.22) }) : t;
    const R = rnd(layer + 3);
    const topY = t.kind === 'cone' ? 200 : t.kind === 'bare' ? 120 : 140;
    let c = crown(t.kind, p, R) + deco(t.deco, special);
    if (special === 'crystal') {
      c += [[106, 196, 7], [136, 178, 6], [114, 216, 5]].map(([x, y, r]) => `<path d="M${x} ${r1(y - r * 1.6)}C${x + r} ${r1(y - r * 0.4)} ${x + r} ${y + r} ${x} ${y + r}C${x - r} ${y + r} ${x - r} ${r1(y - r * 0.4)} ${x} ${r1(y - r * 1.6)}Z" fill="#ffb52e" ${ST3}/><circle cx="${r1(x - r * 0.3)}" cy="${y}" r="${r1(r * 0.3)}" fill="#fff6c4"/>`).join('');
      c += [[86, 100], [150, 90], [120, 140]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#ffb52e" ${ST3}/><circle cx="${x - 2}" cy="${y - 2}" r="2.6" fill="#fff6c4"/>`).join('');
    }
    if (special === 'fossil') {
      // a magpie nest in the branches, with something shiny in it
      // (one egg, tilted: two side by side read as a pair of eyes)
      c += `<ellipse cx="160" cy="146" rx="8" ry="11" transform="rotate(18 160 146)" fill="#bfe6ff" ${ST3}/><circle cx="157" cy="142" r="1.8" fill="#6b8aa8"/><circle cx="163" cy="149" r="1.4" fill="#6b8aa8"/>`;
      c += `<path d="M128 150Q156 182 186 150Z" fill="#a8763a" ${ST}/><path d="M132 155q24 12 50 0M138 162q18 8 38 0" fill="none" stroke="${OUT}" stroke-width="2" opacity=".5"/><path d="M128 150l-8 -6M186 150l8 -8" stroke="${OUT}" stroke-width="3" stroke-linecap="round"/>`;
      c += star4(140, 142, 7, '#fff', true);
    }
    if (lucky || special === 'rainbow' || ancient) c += star4(64, 70, 9, '#fff', true) + star4(178, 96, 7, '#fff', true) + star4(110, 30, 6, '#fff', true);
    if (vines) {
      // vines hanging from the crown, and fireflies around it
      c += [[70, 140, 40], [96, 158, 52], [150, 160, 46], [176, 140, 34]].map(([x, y, l]) => `<path d="M${x} ${y}q-6 ${l * 0.5} 2 ${l}" fill="none" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/><path d="M${x} ${y}q-6 ${l * 0.5} 2 ${l}" fill="none" stroke="#5aa83a" stroke-width="3.4" stroke-linecap="round"/><circle cx="${x + 2}" cy="${y + l}" r="4" fill="#8dff9a" stroke="${OUT}" stroke-width="2"/>`).join('');
      c += [[40, 70], [204, 60], [120, 8], [30, 150], [212, 150]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#e6ff7a" opacity=".35"/><circle cx="${x}" cy="${y}" r="2.8" fill="#f4ffb0"/>`).join('');
    }
    // (the top half reaches 2 units past the notch: butted edge to edge, anti-aliasing drew a faint seam across the trunk)
    const topGroup = `<g class="t-top">${trunkTop(NOTCH + 2, topY, p)}${barkMarks(t.deco, p, topY, NOTCH)}${c}</g>`;
    let roots = '';
    if (vines) roots = [[80, 1], [160, 0.8], [62, 0.7]].map(([x, s]) => `<path d="M${r1(x - 7 * s)} 306V${r1(306 - 12 * s)}H${r1(x + 7 * s)}V306Z" fill="#f4ecd8" ${ST3}/><path d="M${r1(x - 16 * s)} ${r1(306 - 10 * s)}Q${x} ${r1(306 - 36 * s)} ${r1(x + 16 * s)} ${r1(306 - 10 * s)}Z" fill="#7df9c8" ${ST3}/><circle cx="${r1(x - 4 * s)}" cy="${r1(306 - 19 * s)}" r="${r1(2.6 * s)}" fill="#fff"/>`).join('');
    const base = `<g class="t-base">${stump(p)}${stumpTop(p, rb || 1)}${roots}</g>`;
    // the notch goes on top of both halves - it bites into the trunk above the seam too
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" class="tree-svg"><ellipse cx="120" cy="308" rx="86" ry="10" fill="#000" opacity=".2"/>${base}${topGroup}<g class="t-notch">${notches(p)}</g></svg>`;
  }
  function tree(layer, special, lucky, elder, age) {
    const rb = ringBand(age), k = 't' + layer + '_' + (special || '') + (lucky ? 'L' : '') + (elder ? 'E' : '') + rb;
    if (!cache.has(k)) cache.set(k, treeSVG(layer, special, lucky, elder, rb));
    return cache.get(k);
  }
  // a still tree for the Tree Index's cards (an <img>, with the notch and the cut face hidden by its own style)
  function treeImg(layer, kind) {
    const k = 'ti' + layer + kind;
    if (!cache.has(k)) {
      const svg = tree(layer, ['gold', 'crystal', 'fossil', 'rainbow', 'ancient'].includes(kind) ? kind : '', kind === 'golden', kind === 'geode', 0)
        .replace('class="tree-svg">', 'class="tree-svg"><style>.nk,.t-cut{display:none}</style>');
      cache.set(k, 'data:image/svg+xml;utf8,' + encodeURIComponent(svg));
    }
    return cache.get(k);
  }

  // The lumber yard, stage by stage (YARD in data.js): drawn in tree units like the props, 520 x 200 with the ground
  // at y 180, standing just right of the tree. The cabin goes nearest the tree, so a narrow screen still shows it.
  // Each stage adds a piece; nothing is ever taken away.
  function yardSVG(n, t) {
    const G = 180, b = t.bark, w = t.wood, dw = darken(w, 0.25), S = `stroke="${OUT}" stroke-linejoin="round" stroke-linecap="round"`;
    const logEnd = (x, y, r) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="${b}" ${ST}/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * 0.72)}" fill="${w}"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * 0.42)}" fill="none" stroke="${dw}" stroke-width="1.8"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * 0.14)}" fill="${dw}"/>`;
    const pile = (x, rows, r) => { let o = ''; rows.forEach((cnt, j) => { for (let i = 0; i < cnt; i++) o += logEnd(x + (i + j * 0.5) * r * 2, G - r - j * r * 1.75, r); }); return o; };
    let o = '';
    // 8: a watchtower at the far end
    if (n >= 8) o += `<path d="M436 ${G}L450 40H494L508 ${G}" fill="none" stroke="${OUT}" stroke-width="12" stroke-linejoin="round"/><path d="M436 ${G}L450 40H494L508 ${G}M444 110H500M450 70H494" fill="none" stroke="${b}" stroke-width="6"/><path d="M440 44L472 10L504 44Z" fill="#c0402f" ${ST}/><rect x="448" y="40" width="48" height="16" fill="${w}" ${S} stroke-width="3"/>`;
    // 3: the log cabin, nearest the tree (7: a flag on its roof)
    if (n >= 3) {
      for (let i = 0; i < 5; i++) o += `<rect x="20" y="${G - 20 - i * 18}" width="150" height="18" rx="9" fill="${i % 2 ? b : darken(b, 0.12)}" ${S} stroke-width="3"/>`;
      o += `<path d="M6 ${G - 100}L95 ${G - 160}L184 ${G - 100}Z" fill="#c0603a" ${ST}/><path d="M20 ${G - 104}L95 ${G - 152}L170 ${G - 104}" fill="none" stroke="#fff" stroke-width="3" opacity=".35"/>` +
        `<rect x="72" y="${G - 62}" width="34" height="62" rx="4" fill="${darken(b, 0.35)}" ${S} stroke-width="3"/><rect x="120" y="${G - 76}" width="30" height="26" rx="3" fill="#ffe9a8" ${S} stroke-width="3"/><path d="M135 ${G - 76}V${G - 50}M120 ${G - 63}H150" stroke="${OUT}" stroke-width="2.4"/>` +
        `<rect x="136" y="${G - 176}" width="18" height="40" fill="#9aa3b5" ${S} stroke-width="3"/>`;
      if (n >= 7) o += `<path d="M95 ${G - 160}V${G - 210}" stroke="${OUT}" stroke-width="5"/><path d="M97 ${G - 208}l34 10l-34 10Z" fill="#ff5d5d" ${S} stroke-width="3"/>`;
    }
    // 4: the sawmill beside the cabin, its blade out front and planks stacked by the door
    if (n >= 4) {
      o += `<rect x="190" y="${G - 70}" width="120" height="70" fill="${darken(b, 0.1)}" ${ST}/><path d="M182 ${G - 70}L250 ${G - 112}L318 ${G - 70}Z" fill="#8a5a3a" ${ST}/>`;
      let teeth = '';
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, a2 = a + Math.PI / 12; teeth += `L${r1(290 + Math.cos(a) * 30)} ${r1(G - 64 + Math.sin(a) * 30)}L${r1(290 + Math.cos(a2) * 24)} ${r1(G - 64 + Math.sin(a2) * 24)}`; }
      o += `<path d="M314 ${G - 64}${teeth}Z" fill="#dfe6f2" ${ST}/><circle cx="290" cy="${G - 64}" r="7" fill="#ff5d5d" ${S} stroke-width="3"/>`;
      o += [0, 1, 2].map(i => `<rect x="${200 + i * 4}" y="${G - 14 - i * 12}" width="70" height="12" rx="3" fill="${w}" ${S} stroke-width="3"/>`).join('');
    }
    // 6: lanterns along the path
    if (n >= 6) o += [182, 322, 428].map(x => `<path d="M${x} ${G}V${G - 70}" stroke="${OUT}" stroke-width="6"/><path d="M${x} ${G}V${G - 70}" stroke="#6b5040" stroke-width="3"/><rect x="${x - 9}" y="${G - 92}" width="18" height="22" rx="4" fill="#ffe14a" ${S} stroke-width="3"/><circle cx="${x}" cy="${G - 81}" r="18" fill="#ffe14a" opacity=".25"/>`).join('');
    // 5: the great timber stack, at the far end of the yard
    if (n >= 5) o += pile(330, [3, 2, 1], 17);
    // 0: the first pile, in front of everything, nearest the tree
    o += pile(14, n >= 1 ? [3, 2, 1] : [2, 1], 15);
    // 1: a chopping block with an axe stuck in it
    if (n >= 1) o += `<path d="M126 ${G - 30}V${G}H174V${G - 30}" fill="${b}" ${ST}/><ellipse cx="150" cy="${G - 30}" rx="24" ry="8" fill="${w}" ${S} stroke-width="3"/>` +
      `<path d="M150 ${G - 32}L170 ${G - 76}" stroke="${OUT}" stroke-width="9" stroke-linecap="round"/><path d="M150 ${G - 32}L170 ${G - 76}" stroke="#a8762f" stroke-width="5" stroke-linecap="round"/><path d="M140 ${G - 40}L152 ${G - 48}L162 ${G - 30}Z" fill="#cfd8e8" ${S} stroke-width="3"/>`;
    // 2: a wheelbarrow of logs
    if (n >= 2) o += `<path d="M190 ${G - 40}H250L242 ${G - 14}H200Z" fill="#4fb0ff" ${ST}/><circle cx="206" cy="${G - 8}" r="9" fill="#555" ${S} stroke-width="3"/><path d="M250 ${G - 40}L270 ${G - 26}" stroke="${OUT}" stroke-width="6" stroke-linecap="round"/>` +
      logEnd(210, G - 48, 9) + logEnd(228, G - 48, 9);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 200" preserveAspectRatio="xMinYMax meet">${o}</svg>`;
  }
  const yard = (n, layer) => { const k = 'y' + n + '_' + layer; if (!cache.has(k)) cache.set(k, yardSVG(n, LAYERS[layer].tree)); return cache.get(k); };

  // The hinge the top falls around and the notch the axe bites, as fractions of the tree box.
  const HINGE = { x: xr(NOTCH) / 240, y: NOTCH / 320 };
  const NOTCH_AT = { x: xl(NOTCH) / 240, y: NOTCH / 320 };
  const GROUND_AT = GROUND / 320;

  // ---------------- scenery ----------------
  // Every backdrop layer is a seamless tile repeated across the screen (never stretched), sized from the tree, and
  // anchored to the ground line the tree stands on - so the tree can never float above the grass at any window shape.
  const url = svg => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  function hillsTile(sc, layer) {
    const R = rnd(layer * 7 + 1), W = 1600, H = 400;
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push([i * W / 8, 130 + R() * 120]);
    pts[8][1] = pts[0][1];
    const pointy = layer === 2 || layer === 6;
    let d = `M0 ${H}L0 ${r1(pts[0][1])}`, caps = '';
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (pointy) {
        const px = r1((x0 + x1) / 2), py = r1(Math.min(y0, y1) - 80 - R() * 50);
        d += `L${px} ${py}L${x1} ${r1(y1)}`;
        caps += `<path d="M${px} ${py}l${r1((x0 - px) * 0.3)} ${r1((y0 - py) * 0.3)}l18 -8l14 10l${r1((x1 - px) * 0.3 - 32)} ${r1((y1 - py) * 0.3 - 2)}Z" fill="#fff" opacity=".85"/>`;
      } else d += `C${r1(x0 + 100)} ${r1(y0 - 40)} ${r1(x1 - 100)} ${r1(y1 - 40)} ${x1} ${r1(y1)}`;
    }
    d += `L${W} ${H}Z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="${sc.far}"/>${caps}<path d="${d}" fill="${darken(sc.far, 0.06)}" transform="translate(0 40)"/></svg>`;
  }
  // a band of small trees in the biome's own shape, darker and softer than the hero tree
  function treelineTile(sc, t, layer) {
    const R = rnd(layer * 13 + 5), W = 1200, H = 300;
    const c = sc.near, c2 = lighten(sc.near, 0.2), c3 = darken(sc.near, 0.16);
    const one = (x, s, col, hi) => {
      const y = H - 10;
      if (t.kind === 'cone') {
        return `<path d="M${x} ${r1(y - 210 * s)}L${r1(x + 46 * s)} ${r1(y - 30 * s)}H${r1(x - 46 * s)}Z" fill="${col}"/><path d="M${x} ${r1(y - 210 * s)}L${r1(x - 46 * s)} ${r1(y - 30 * s)}H${r1(x - 20 * s)}Z" fill="${hi}" opacity=".5"/><rect x="${r1(x - 6 * s)}" y="${r1(y - 32 * s)}" width="${r1(12 * s)}" height="${r1(32 * s)}" fill="${c3}"/>`;
      }
      if (t.kind === 'gem') {
        return `<polygon points="${x},${r1(y - 200 * s)} ${r1(x + 34 * s)},${r1(y - 140 * s)} ${r1(x + 34 * s)},${r1(y - 70 * s)} ${x},${r1(y - 30 * s)} ${r1(x - 34 * s)},${r1(y - 70 * s)} ${r1(x - 34 * s)},${r1(y - 140 * s)}" fill="${col}"/><polygon points="${x},${r1(y - 200 * s)} ${r1(x - 34 * s)},${r1(y - 140 * s)} ${r1(x - 34 * s)},${r1(y - 70 * s)} ${x},${r1(y - 30 * s)}" fill="${hi}" opacity=".45"/><rect x="${r1(x - 5 * s)}" y="${r1(y - 34 * s)}" width="${r1(10 * s)}" height="${r1(34 * s)}" fill="${c3}"/>`;
      }
      if (t.kind === 'bare') {
        return `<path d="M${x} ${y}V${r1(y - 150 * s)}M${x} ${r1(y - 90 * s)}l${r1(-36 * s)} ${r1(-40 * s)}M${x} ${r1(y - 110 * s)}l${r1(34 * s)} ${r1(-46 * s)}" stroke="${col}" stroke-width="${r1(12 * s)}" stroke-linecap="round" fill="none"/>`;
      }
      const r = (t.kind === 'oval' ? 40 : 54) * s;
      return `<rect x="${r1(x - 7 * s)}" y="${r1(y - 80 * s)}" width="${r1(14 * s)}" height="${r1(80 * s)}" fill="${c3}"/><circle cx="${x}" cy="${r1(y - 110 * s)}" r="${r1(r)}" fill="${col}"/><circle cx="${r1(x - r * 0.7)}" cy="${r1(y - 80 * s)}" r="${r1(r * 0.7)}" fill="${col}"/><circle cx="${r1(x + r * 0.7)}" cy="${r1(y - 82 * s)}" r="${r1(r * 0.72)}" fill="${col}"/><circle cx="${r1(x - r * 0.3)}" cy="${r1(y - 130 * s)}" r="${r1(r * 0.42)}" fill="${hi}" opacity=".55"/>`;
    };
    let back = '', o = '';
    for (let x = 30; x < W; x += 70 + R() * 50) back += one(r1(x), 0.7 + R() * 0.3, c3, c);
    for (let x = 60; x < W - 40; x += 100 + R() * 70) o += one(r1(x), 0.85 + R() * 0.35, c, c2);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${back}${o}<rect y="${H - 12}" width="${W}" height="12" fill="${c3}"/></svg>`;
  }
  // the grass edge along the top of the ground
  function grassTile(sc) {
    const W = 400, H = 60, g = sc.grass, g2 = lighten(sc.grass, 0.25), g3 = darken(sc.grass, 0.22);
    let d = `M0 ${H}V22`;
    for (let x = 0; x < W; x += 20) d += `Q${x + 5} ${x % 40 ? 8 : 12} ${x + 10} 18Q${x + 15} ${x % 40 ? 12 : 4} ${x + 20} 22`;
    d += `V${H}Z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="${g}"/><path d="M0 40Q100 34 200 40T400 40V${H}H0Z" fill="${g3}" opacity=".45"/><path d="M0 26Q100 22 200 26T400 26" fill="none" stroke="${g2}" stroke-width="4" opacity=".7"/></svg>`;
  }
  // the soil below the grass: pebbles, a buried stone and a root or two, over the soil gradient
  function soilTile(sc) {
    const W = 400, H = 300, R = rnd(sc.soil[0].length * 7 + sc.soil[0].charCodeAt(3)), lo = lighten(sc.soil[0], 0.14), dk = darken(sc.soil[0], 0.2);
    let o = '';
    for (let i = 0; i < 16; i++) {
      const x = r1(R() * W), y = r1(R() * H), rx = r1(4 + R() * 9), ry = r1(rx * (0.55 + R() * 0.25));
      o += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${R() < 0.6 ? lo : dk}" opacity=".7"/>`;
    }
    o += `<path d="M30 60q40 20 70 4t60 18" fill="none" stroke="${dk}" stroke-width="5" stroke-linecap="round" opacity=".6"/><path d="M250 200q30 -18 70 0q20 10 50 -6" fill="none" stroke="${dk}" stroke-width="4" stroke-linecap="round" opacity=".55"/>`;
    o += `<path d="M300 110q4 -16 26 -18q24 2 26 18z" fill="${lo}" stroke="${OUT}" stroke-width="3" stroke-opacity=".35"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${o}</svg>`;
  }
  // The props that stand on the ground either side of the tree, in one wide strip centred on it and drawn in tree
  // units, so they keep their size next to the tree whatever the screen. The tree's roots span x 1530-1670 here.
  function propsSVG(layer) {
    const sc = LAYERS[layer].scene, t = LAYERS[layer].tree, R = rnd(layer * 31 + 9);
    const GY = 200, W = 3200, H = 260;
    let o = '';
    // the worn patch of earth the tree stands in
    o += `<ellipse cx="1600" cy="${GY + 10}" rx="150" ry="18" fill="${sc.soil[0]}" opacity=".7"/>`;
    const tuft = (x, s, c) => `<path d="M${x} ${GY + 2}q${r1(-6 * s)} ${r1(-16 * s)} ${r1(-14 * s)} ${r1(-22 * s)}q${r1(10 * s)} ${r1(4 * s)} ${r1(14 * s)} ${r1(14 * s)}q0 ${r1(-18 * s)} ${r1(6 * s)} ${r1(-28 * s)}q${r1(-2 * s)} ${r1(16 * s)} ${r1(2 * s)} ${r1(26 * s)}q${r1(6 * s)} ${r1(-12 * s)} ${r1(16 * s)} ${r1(-16 * s)}q${r1(-8 * s)} ${r1(8 * s)} ${r1(-10 * s)} ${r1(26 * s)}Z" fill="${c}" ${ST3}/>`;
    const stone = (x, s, c) => `<path d="M${r1(x - 30 * s)} ${GY + 4}Q${r1(x - 30 * s)} ${r1(GY - 26 * s)} ${x} ${r1(GY - 28 * s)}Q${r1(x + 34 * s)} ${r1(GY - 26 * s)} ${r1(x + 32 * s)} ${GY + 4}Z" fill="${c}" ${ST}/><path d="M${r1(x - 18 * s)} ${r1(GY - 14 * s)}q${r1(10 * s)} ${r1(-10 * s)} ${r1(22 * s)} ${r1(-10 * s)}" fill="none" stroke="#fff" stroke-width="4" opacity=".4" stroke-linecap="round"/>`;
    const flower = (x, s, c) => `<path d="M${x} ${GY + 2}V${r1(GY - 26 * s)}" stroke="${OUT}" stroke-width="5"/><path d="M${x} ${GY + 2}V${r1(GY - 26 * s)}" stroke="#3f8f3a" stroke-width="2.4"/>${[0, 72, 144, 216, 288].map(a => `<circle cx="${r1(x + Math.cos(a * Math.PI / 180) * 7 * s)}" cy="${r1(GY - 26 * s + Math.sin(a * Math.PI / 180) * 7 * s)}" r="${r1(5.5 * s)}" fill="${c}" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}<circle cx="${x}" cy="${r1(GY - 26 * s)}" r="${r1(4.5 * s)}" fill="#ffd23e" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const shroom = (x, s, c) => `<path d="M${r1(x - 6 * s)} ${GY + 2}V${r1(GY - 16 * s)}H${r1(x + 6 * s)}V${GY + 2}Z" fill="#f4ecd8" ${ST3}/><path d="M${r1(x - 20 * s)} ${r1(GY - 14 * s)}Q${x} ${r1(GY - 46 * s)} ${r1(x + 20 * s)} ${r1(GY - 14 * s)}Z" fill="${c}" ${ST}/><circle cx="${r1(x - 6 * s)}" cy="${r1(GY - 24 * s)}" r="${r1(3.5 * s)}" fill="#fff"/><circle cx="${r1(x + 7 * s)}" cy="${r1(GY - 20 * s)}" r="${r1(2.5 * s)}" fill="#fff"/>`;
    // a stack of logs: the job, shown off on the ground
    const logs = (x, s) => {
      let l = '';
      [[0, 0], [44, 0], [88, 0], [22, -38], [66, -38], [44, -76]].forEach(([dx, dy]) => {
        const cx = r1(x + dx * s), cy = r1(GY - 20 * s + dy * s);
        l += `<circle cx="${cx}" cy="${cy}" r="${r1(21 * s)}" fill="${t.bark}" ${ST}/><circle cx="${cx}" cy="${cy}" r="${r1(15 * s)}" fill="${t.wood}"/><circle cx="${cx}" cy="${cy}" r="${r1(9 * s)}" fill="none" stroke="${darken(t.wood, 0.25)}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="${r1(3.5 * s)}" fill="${darken(t.wood, 0.3)}"/>`;
      });
      return l;
    };
    const fence = (x, n) => {
      const e = x + (n - 1) * 60 + 20;
      let f = `<path d="M${x - 20} ${GY - 50}H${e}M${x - 20} ${GY - 24}H${e}" stroke="${OUT}" stroke-width="13" stroke-linecap="round"/><path d="M${x - 20} ${GY - 50}H${e}M${x - 20} ${GY - 24}H${e}" stroke="#d9a066" stroke-width="7" stroke-linecap="round"/>`;
      for (let i = 0; i < n; i++) f += `<path d="M${x + i * 60 - 9} ${GY + 2}V${GY - 64}l9 -10l9 10V${GY + 2}Z" fill="#e8b878" ${ST}/>`;
      return f;
    };
    const P = sc.props;
    const flowerC = { meadow: ['#ffffff', '#ff8ac8', '#8ad0ff', '#ffe066'], birch: ['#ffffff', '#ffe066'], blossom: ['#ff9ccf', '#ffffff'], autumn: ['#ffb52e'], ridge: ['#c9a3ff', '#ffffff'] }[P];
    const stoneC = P === 'taiga' ? '#c9d9ea' : P === 'ash' ? '#4a3a44' : P === 'crystal' ? '#8a72d8' : P === 'celestial' ? '#5a5ab8' : '#a8a8b8';
    if (P === 'meadow' || P === 'birch') { o += fence(960, 5) + stone(2420, 1.3, stoneC); }
    if (P === 'ridge' || P === 'taiga') { o += stone(1000, 2.2, stoneC) + stone(2400, 1.7, stoneC); }
    if (P === 'autumn') {
      o += logs(1020, 1.2);
      [2100, 2190].forEach((x, i) => { o += `<ellipse cx="${x}" cy="${GY - 22 + i * 6}" rx="${30 - i * 8}" ry="${24 - i * 6}" fill="#ff8a2a" ${ST}/><path d="M${x} ${GY - 44 + i * 10}q4 -12 12 -12" stroke="#3f8f3a" stroke-width="5" fill="none" stroke-linecap="round"/>`; });
    }
    if (P === 'blossom') o += stone(1050, 1.6, '#c9c3d9');
    if (P === 'bog') {
      [1000, 1060, 2150, 2210, 2270].forEach(x => { const h = r1(80 + R() * 30); o += `<path d="M${x} ${GY}V${GY - h}" stroke="${OUT}" stroke-width="9" stroke-linecap="round"/><path d="M${x} ${GY}V${GY - h}" stroke="#7a8a4a" stroke-width="4" stroke-linecap="round"/><rect x="${x - 6}" y="${r1(GY - h - 20)}" width="12" height="30" rx="6" fill="#6b4a2a" ${ST3}/>`; });
      o += `<ellipse cx="2500" cy="${GY + 10}" rx="160" ry="16" fill="#3f6a6a" ${ST}/><ellipse cx="2480" cy="${GY + 6}" rx="80" ry="5" fill="#fff" opacity=".25"/>`;
    }
    if (P === 'ash') o += stone(1040, 2, stoneC) + stone(2350, 1.6, stoneC) + `<path d="M2100 ${GY}l20 -40l16 30l14 -20l10 30Z" fill="#ff6a1a" ${ST}/>`;
    if (P === 'crystal' || P === 'celestial') {
      [[1000, 1.4], [1110, 0.9], [2150, 1.2], [2260, 0.8]].forEach(([x, s]) => { o += `<polygon points="${x},${r1(GY - 90 * s)} ${r1(x + 22 * s)},${r1(GY - 50 * s)} ${r1(x + 16 * s)},${GY + 2} ${r1(x - 16 * s)},${GY + 2} ${r1(x - 22 * s)},${r1(GY - 50 * s)}" fill="${P === 'crystal' ? '#7df9ff' : '#ffe6ff'}" ${ST}/><polygon points="${x},${r1(GY - 90 * s)} ${r1(x - 22 * s)},${r1(GY - 50 * s)} ${r1(x - 16 * s)},${GY + 2} ${x},${GY + 2}" fill="#fff" opacity=".45"/>`; });
    }
    // grass tufts and flowers scattered along both sides
    const tuftC = P === 'taiga' ? '#ffffff' : P === 'ash' ? '#5a4448' : sc.grass;
    for (let i = 0; i < 30; i++) {
      const side = i % 2 ? 1 : -1, dist = 140 + R() * 1150, x = r1(1600 + side * dist), s = 0.9 + R() * 0.8;
      if (flowerC && R() < 0.55) o += flower(x, s * 1.2, flowerC[Math.floor(R() * flowerC.length)]);
      else o += tuft(x, s, R() < 0.5 ? tuftC : darken(tuftC, 0.12));
    }
    if (P === 'meadow' || P === 'autumn' || P === 'bog') o += shroom(1420, 1.3, '#ff5a4a') + shroom(1456, 0.9, '#ff5a4a');
    if (P === 'birch' || P === 'blossom') o += shroom(1780, 1.1, '#ffb52e');
    o += tuft(1500, 1.2, tuftC) + tuft(1712, 1.1, tuftC);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax meet">${o}</svg>`;
  }
  function cloudSVG(c) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100"><path d="M30 84C8 84 6 56 28 52C26 30 56 22 70 38C78 14 120 10 130 36C146 24 176 30 176 52C202 50 210 84 186 84Z" fill="${c}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round" stroke-opacity=".22"/><path d="M40 70C56 66 70 72 84 68" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/></svg>`;
  }
  function scene(layer) {
    const k = 's' + layer;
    if (cache.has(k)) return cache.get(k);
    const L = LAYERS[layer], sc = L.scene;
    const night = sc.sun === 'moon' || sc.sun === 'none';
    const out = {
      sky: `linear-gradient(${sc.sky[0]}, ${sc.sky[1]})`,
      far: url(hillsTile(sc, layer)),
      near: url(treelineTile(sc, L.tree, layer)),
      grass: url(grassTile(sc)),
      soil: `${url(soilTile(sc))}, linear-gradient(${sc.soil[0]}, ${sc.soil[1]})`,
      props: propsSVG(layer),
      cloud: night ? '' : url(cloudSVG(sc.sun === 'low' ? '#ffe6c4' : '#ffffff')),
      sun: sc.sun,
      mote: sc.mote,
    };
    cache.set(k, out);
    return out;
  }

  const AXE_I = (head, hi) => `<svg viewBox="0 0 30 30"><g transform="rotate(25 15 15)"><rect x="12.5" y="6" width="5" height="22" rx="2.5" fill="#a8762f" stroke="${OUT}" stroke-width="2.2"/><path d="M14 4L22 3C27 3 29 7 29 11C29 15 27 19 22 19L14 18Z" fill="${head}" stroke="${OUT}" stroke-width="2.3" stroke-linejoin="round"/><path d="M18 7L22 6.5C24.5 6.5 25.5 8.5 25.5 11" fill="none" stroke="${hi}" stroke-width="2" stroke-linecap="round" opacity=".8"/></g></svg>`;
  const I = {
    // wood: the end of a log, rings and all
    coin: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#9a6a3c" stroke="${OUT}" stroke-width="2.4"/><circle cx="12" cy="12" r="7.2" fill="#f2d08f"/><circle cx="12" cy="12" r="4.4" fill="none" stroke="#c99a52" stroke-width="1.5"/><circle cx="12" cy="12" r="1.6" fill="#b5803a"/></svg>`,
    click: AXE_I('#cfd8e8', '#ffffff'),
    tools: AXE_I('#ffd23e', '#fff6c4'),
    luck: `<svg viewBox="0 0 24 24"><g fill="#4fe06a" stroke="${OUT}" stroke-width="2"><circle cx="8" cy="8" r="5"/><circle cx="16" cy="8" r="5"/><circle cx="8" cy="15.5" r="5"/><circle cx="16" cy="15.5" r="5"/></g><path d="M12 12L17 22" stroke="${OUT}" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    crit: `<svg viewBox="0 0 24 24"><path d="M12 1L14.6 8.2L22 6L17.4 12L22 18L14.6 15.8L12 23L9.4 15.8L2 18L6.6 12L2 6L9.4 8.2Z" fill="#ff5d5d" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/></svg>`,
    dbl: `<svg viewBox="0 0 24 24"><g stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"><path d="M8 3l6 7-6 7-6-7z" fill="#7df9ff"/><path d="M17 9l5 6-5 6-5-6z" fill="#c07bff"/></g></svg>`,
    // the axe rack: a plank with two pegs
    slots: `<svg viewBox="0 0 24 24"><rect x="2" y="13" width="20" height="6" rx="2" fill="#b5793f" stroke="${OUT}" stroke-width="2.2"/><path d="M7 13V7M17 13V7" stroke="${OUT}" stroke-width="4.4" stroke-linecap="round"/><path d="M7 13V7M17 13V7" stroke="#e8b878" stroke-width="2" stroke-linecap="round"/></svg>`,
    gear: `<svg viewBox="0 0 24 24"><path d="M10 2h4l.6 3 2.3 1.3 2.9-1 2 3.4-2.3 2v2.6l2.3 2-2 3.4-2.9-1L14.6 19l-.6 3h-4l-.6-3-2.3-1.3-2.9 1-2-3.4 2.3-2v-2.6l-2.3-2 2-3.4 2.9 1L9.4 5z" fill="#fff" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2" fill="${OUT}"/></svg>`,
    sound: `<svg viewBox="0 0 24 24"><path d="M3 9h4l6-5v16l-6-5H3z" fill="#fff" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    mute: `<svg viewBox="0 0 24 24"><path d="M3 9h4l6-5v16l-6-5H3z" fill="#fff" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/><path d="M16.5 9l5 6M21.5 9l-5 6" stroke="#ff6b6b" stroke-width="2.6" stroke-linecap="round"/></svg>`,
    lock: `<svg viewBox="0 0 24 24"><path d="M7 11V8a5 5 0 0110 0v3" fill="none" stroke="${OUT}" stroke-width="5"/><path d="M7 11V8a5 5 0 0110 0v3" fill="none" stroke="#dfe5f5" stroke-width="2.4"/><rect x="4" y="10.5" width="16" height="11.5" rx="3" fill="#dfe5f5" stroke="${OUT}" stroke-width="2.2"/><circle cx="12" cy="16" r="2" fill="${OUT}"/></svg>`,
    goal: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#fff" stroke="${OUT}" stroke-width="2.2"/><circle cx="12" cy="12" r="6" fill="#ff5d5d"/><circle cx="12" cy="12" r="2.4" fill="#fff"/></svg>`,
    star: `<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z" fill="#ffd23e" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/></svg>`,
    // Replant: a sprout in a curl of arrow
    rebirth: `<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 108.5 6" fill="none" stroke="${OUT}" stroke-width="5.5" stroke-linecap="round"/><path d="M12 3a9 9 0 108.5 6" fill="none" stroke="#62e36d" stroke-width="2.8" stroke-linecap="round"/><path d="M11 0l5 3.2-5 3.3z" fill="#62e36d" stroke="${OUT}" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 17v-5M12 13c-3 0-4-2-4-4 3 0 4 2 4 4zM12 12c0-2 1.5-3.5 4-3.5 0 2-1.5 3.5-4 3.5z" fill="#62e36d" stroke="${OUT}" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
    // the Buzz Saw
    auto: `<svg viewBox="0 0 24 24"><path d="M12 1l2 3 3.3-1.4.4 3.6 3.6.4L19.9 10l3 2-3 2 1.4 3.3-3.6.4-.4 3.6L14 19.9l-2 3-2-3-3.3 1.4-.4-3.6-3.6-.4L4.1 14l-3-2 3-2-1.4-3.3 3.6-.4.4-3.6L10 4.1z" fill="#cfd8e8" stroke="${OUT}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="4" fill="#ff5d5d" stroke="${OUT}" stroke-width="1.8"/><circle cx="12" cy="12" r="1.3" fill="${OUT}"/></svg>`,
    book: `<svg viewBox="0 0 24 24"><path d="M3 5c3-1.5 6-1.5 9 0 3-1.5 6-1.5 9 0v14c-3-1.5-6-1.5-9 0-3-1.5-6-1.5-9 0z" fill="#8fd3ff" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 5v14" stroke="${OUT}" stroke-width="2"/></svg>`,
    up: `<svg viewBox="0 0 24 24"><path d="M12 3l8 9h-5v9H9v-9H4z" fill="#62e36d" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/></svg>`,
    // seeds: an acorn
    gem: `<svg viewBox="0 0 24 24"><path d="M5.5 11.5C5.5 18 9 22 12 22s6.5-4 6.5-10.5z" fill="#d9a066" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M8.5 14c.3 3 1.6 5 3.5 6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".55"/><path d="M4 11.5C4 7.5 7.5 5.5 12 5.5s8 2 8 6z" fill="#8a5a2f" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M7 9h10M8.5 7.2h7" stroke="${OUT}" stroke-width="1.2" opacity=".45"/><path d="M12 5.5V2.5l2 -1" fill="none" stroke="${OUT}" stroke-width="2.2" stroke-linecap="round"/></svg>`,
    // sap: an amber drop
    shard: `<svg viewBox="0 0 24 24"><path d="M12 2C15 7 19 11 19 15a7 7 0 01-14 0c0-4 4-8 7-13z" fill="#ffb52e" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 14a3 3 0 002 3.5" fill="none" stroke="#fff6c4" stroke-width="2" stroke-linecap="round"/></svg>`,
    quest: `<svg viewBox="0 0 24 24"><rect x="4" y="2.5" width="16" height="19" rx="3" fill="#fff3c4" stroke="${OUT}" stroke-width="2.2"/><path d="M8 8h8M8 12h8M8 16h4" stroke="${OUT}" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="18" r="4.5" fill="#5ad63e" stroke="${OUT}" stroke-width="1.8"/><path d="M15.8 18l1.5 1.5 2.7-3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    // the Big Nest, with its golden egg
    chest: `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="11" rx="4.6" ry="5.6" fill="#ffd23e" stroke="${OUT}" stroke-width="2"/><path d="M10.2 8.5a2 2 0 011.6-1.6" fill="none" stroke="#fff6c4" stroke-width="1.6" stroke-linecap="round"/><path d="M2 12Q12 26 22 12Z" fill="#a8763a" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M4.5 14.5q7.5 5 15 0M7 17.5q5 3 10 0" fill="none" stroke="${OUT}" stroke-width="1.2" opacity=".5"/></svg>`,
    // the Elder Tree
    geode: `<svg viewBox="0 0 24 24"><path d="M10 22l1-8h2l1 8z" fill="#73491f" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/><g stroke="${OUT}" stroke-width="2"><circle cx="12" cy="8" r="6" fill="#2f8f3a"/><circle cx="6.5" cy="12" r="4" fill="#2f8f3a"/><circle cx="17.5" cy="12" r="4" fill="#2f8f3a"/></g><circle cx="12" cy="8" r="5" fill="#5fc94a"/><circle cx="6.5" cy="12" r="3" fill="#5fc94a"/><circle cx="17.5" cy="12" r="3" fill="#5fc94a"/><circle cx="10" cy="6" r="2" fill="#a6ec6a"/></svg>`,
    fire: `<svg viewBox="0 0 24 24"><path d="M12 22c-4.4 0-7-3-7-6.5 0-4 3-5.5 3.5-9.5 2.5 1.5 3.5 3.5 3.5 5.5 1-1 1.5-2.5 1.5-4 3 2 5.5 4.5 5.5 8.5 0 3.5-2.6 6-7 6z" fill="#ff7a1a" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/><path d="M12 20c-1.8 0-3-1.2-3-2.8 0-1.8 1.5-2.5 2-4.2 1.5 1 2.5 2.2 2.5 3.8.5-.4.8-1 1-1.6.8.8 1.5 1.7 1.5 2.3 0 1.5-1.6 2.5-4 2.5z" fill="#ffe14a"/></svg>`,
    forge: `<svg viewBox="0 0 24 24"><path d="M3 20h18" stroke="${OUT}" stroke-width="2.6" stroke-linecap="round"/><path d="M6 16h12l-2-5H8z" fill="#ff7a1a" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 8V3" stroke="#ffd23e" stroke-width="3" stroke-linecap="round"/></svg>`,
    // Domino: one tree falling into the next
    domino: `<svg viewBox="0 0 24 24"><path d="M17 22V13" stroke="${OUT}" stroke-width="4" stroke-linecap="round"/><path d="M17 22V13" stroke="#9a6a3c" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="9" r="4.2" fill="#5fc94a" stroke="${OUT}" stroke-width="2"/><g transform="rotate(38 7 22)"><path d="M7 22V13" stroke="${OUT}" stroke-width="4" stroke-linecap="round"/><path d="M7 22V13" stroke="#9a6a3c" stroke-width="2" stroke-linecap="round"/><circle cx="7" cy="9" r="4.2" fill="#ff9a2e" stroke="${OUT}" stroke-width="2"/></g></svg>`,
  };
  // the Lucky Wheel's icon: a five-colour wheel
  I.wheel = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#fff" stroke="${OUT}" stroke-width="2.2"/><path d="M12 12L12 2A10 10 0 0 1 20.7 7Z" fill="#ff5d5d"/><path d="M12 12L20.7 7A10 10 0 0 1 20.7 17Z" fill="#ffd23e"/><path d="M12 12L20.7 17A10 10 0 0 1 12 22Z" fill="#62e36d"/><path d="M12 12L12 22A10 10 0 0 1 3.3 17Z" fill="#4fb0ff"/><path d="M12 12L3.3 17A10 10 0 0 1 3.3 7Z" fill="#c07bff"/><circle cx="12" cy="12" r="10" fill="none" stroke="${OUT}" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="#fff" stroke="${OUT}" stroke-width="1.8"/></svg>`;
  I.video = `<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3.5" fill="#fff" stroke="${OUT}" stroke-width="2.2"/><path d="M10 9.2l5 2.8-5 2.8z" fill="#f0413f" stroke="#f0413f" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  const icon = n => I[n] || '';

  // The Buzz Saw: a little log-saw machine standing on the ground right of the trunk - a wooden bench, a red motor
  // belted to the blade, and a yellow guard over the blade's back. 200 x 140 with the ground at y 136; the blade's
  // centre is (52, 76) and its left teeth bite the base of the trunk. Inline markup: only .blade spins (the CSS).
  function sawSVG() {
    const W = '#b07a45', W2 = '#8a5a2e', BX = 52, BY = 76, R = 44;
    let teeth = '';
    // hooked teeth: each rises steeply on its front and slopes back down, like a real rip blade
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, a2 = a + Math.PI / 18 * 1.3, a3 = a + Math.PI / 9;
      teeth += `L${r1(BX + Math.cos(a) * R)} ${r1(BY + Math.sin(a) * R)}L${r1(BX + Math.cos(a2) * (R - 9))} ${r1(BY + Math.sin(a2) * (R - 9))}L${r1(BX + Math.cos(a3) * (R - 7))} ${r1(BY + Math.sin(a3) * (R - 7))}`;
    }
    const blade = `<g class="blade"><path d="M${BX + R} ${BY}${teeth}Z" fill="#e6ecf5" ${ST}/>` +
      `<circle cx="${BX}" cy="${BY}" r="${R - 14}" fill="#c5cfdd"/><path d="M${BX - 22} ${BY - 12}a25 25 0 0 1 24 -13" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" opacity=".85"/>` +
      [0, 1, 2, 3].map(i => { const a = i * Math.PI / 2 + 0.4; return `<path d="M${r1(BX + Math.cos(a) * 16)} ${r1(BY + Math.sin(a) * 16)}L${r1(BX + Math.cos(a) * 24)} ${r1(BY + Math.sin(a) * 24)}" stroke="#9aa6b8" stroke-width="3" stroke-linecap="round"/>`; }).join('') +
      `<circle cx="${BX}" cy="${BY}" r="11" fill="#ff5d5d" ${ST}/><path d="M${BX} ${BY - 5}L${BX + 4.3} ${BY - 2.5}V${BY + 2.5}L${BX} ${BY + 5}L${BX - 4.3} ${BY + 2.5}V${BY - 2.5}Z" fill="${OUT}"/></g>`;
    // the bench: two splayed legs and a plank, the motor on top at the far end
    let o = `<ellipse cx="112" cy="136" rx="80" ry="5" fill="#000" opacity=".18"/>` +
      `<path d="M78 96L66 136M164 96L176 136" stroke="${OUT}" stroke-width="12" stroke-linecap="round"/><path d="M78 96L66 136M164 96L176 136" stroke="${W2}" stroke-width="6" stroke-linecap="round"/>` +
      `<path d="M72 118H170" stroke="${OUT}" stroke-width="9" stroke-linecap="round"/><path d="M72 118H170" stroke="${W2}" stroke-width="4" stroke-linecap="round"/>` +
      `<rect x="64" y="88" width="126" height="14" rx="4" fill="${W}" ${ST}/><path d="M72 93H182" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".3"/>`;
    // the belt from the motor's pulley to the blade's hub (behind the blade)
    o += `<path d="M${BX} ${BY - 9}L138 54M${BX} ${BY + 9}L138 72" stroke="${OUT}" stroke-width="5" stroke-linecap="round"/>`;
    o += `<path d="M14 136Q46 116 86 136Z" fill="#f0dcae" ${ST3}/>` + blade;
    // the guard over the blade's back: the front teeth stay out to cut
    const ga = -1.75, gb = 0.25, gr = R + 8;
    o += `<path d="M${r1(BX + Math.cos(ga) * gr)} ${r1(BY + Math.sin(ga) * gr)}A${gr} ${gr} 0 0 1 ${r1(BX + Math.cos(gb) * gr)} ${r1(BY + Math.sin(gb) * gr)}L${r1(BX + Math.cos(gb) * (R - 6))} ${r1(BY + Math.sin(gb) * (R - 6))}A${R - 6} ${R - 6} 0 0 0 ${r1(BX + Math.cos(ga) * (R - 6))} ${r1(BY + Math.sin(ga) * (R - 6))}Z" fill="#ffc31a" ${ST}/>` +
      `<path d="M${r1(BX + Math.cos(-1.5) * (R + 1))} ${r1(BY + Math.sin(-1.5) * (R + 1))}A${R + 1} ${R + 1} 0 0 1 ${r1(BX + Math.cos(-0.5) * (R + 1))} ${r1(BY + Math.sin(-0.5) * (R + 1))}" fill="none" stroke="#fff3b0" stroke-width="3" stroke-linecap="round"/>`;
    // the motor: a red housing with cooling fins and its pulley
    o += `<rect x="116" y="44" width="66" height="44" rx="10" fill="#e8483a" ${ST}/><path d="M152 52V80M162 52V80M172 52V80" stroke="${OUT}" stroke-width="3" stroke-linecap="round" opacity=".5"/>` +
      `<path d="M124 52H146" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".4"/>` +
      `<circle cx="138" cy="63" r="10" fill="#9aa6b8" ${ST}/><circle cx="138" cy="63" r="3.5" fill="${OUT}"/>` +
      `<rect x="168" y="34" width="10" height="12" rx="2" fill="#555" ${ST3}/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140">${o}</svg>`;
  }
  // The Big Nest's Golden Egg, in two halves that the CSS breaks apart along the zigzag (one per scene, so ids are safe)
  function eggScene() {
    const EGG = 'M60 8C90 8 108 56 108 88C108 120 86 138 60 138C34 138 12 120 12 88C12 56 30 8 60 8Z';
    const pts = ['0,78'];
    for (let i = 0; i <= 10; i++) pts.push(`${i * 12},${i % 2 ? 70 : 82}`);
    pts.push('120,78');
    const zig = pts.join(' '), back = pts.slice().reverse().join(' ');
    const egg = `<path d="${EGG}" fill="#ffd23e"/><path d="M60 8C90 8 108 56 108 88C108 120 86 138 60 138C78 120 86 96 84 70C82 40 72 16 60 8Z" fill="#e8a91a"/>` +
      `<ellipse cx="40" cy="52" rx="10" ry="18" transform="rotate(20 40 52)" fill="#fff6c4" opacity=".85"/>` +
      [[72, 40, 4], [86, 98, 5], [44, 108, 4], [62, 72, 3]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff3b0"/>`).join('') +
      `<path d="${EGG}" fill="none" ${ST}/>`;
    const nest = `<path d="M-6 112Q60 186 126 112Z" fill="#a8763a" ${ST}/><path d="M2 124q58 30 116 0M12 138q48 22 96 0" fill="none" stroke="${OUT}" stroke-width="2.6" opacity=".45"/>` +
      `<path d="M-6 112l-10 -8M126 112l12 -10M20 116l-8 -14M100 116l8 -14" stroke="${OUT}" stroke-width="3.4" stroke-linecap="round"/>`;
    const rays = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return `<path d="M60 80L${r1(60 + Math.cos(a - 0.12) * 120)} ${r1(80 + Math.sin(a - 0.12) * 120)}L${r1(60 + Math.cos(a + 0.12) * 120)} ${r1(80 + Math.sin(a + 0.12) * 120)}Z" fill="#fff3b0"/>`; }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -10 160 190"><defs><clipPath id="eggTopClip"><polygon points="-20,-20 140,-20 ${back}"/></clipPath><clipPath id="eggBotClip"><polygon points="${zig} 140,200 -20,200"/></clipPath></defs>` +
      `<g class="egg-rays">${rays}</g><g class="egg-whole"><g class="egg-bot" clip-path="url(#eggBotClip)">${egg}</g><g class="egg-top" clip-path="url(#eggTopClip)">${egg}<polyline points="${zig}" fill="none" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/></g></g>${nest}</svg>`;
  }
  const saw = () => sawSVG();

  return { tool, toolSVG, tree, treeImg, yard, ringBand, saw, eggScene, scene, icon, lighten, darken, HINGE, NOTCH_AT, GROUND_AT };
})();

;
// ---- js/audio.js ----
// Synthesized sound effects (WebAudio) - no audio files to load.

const Sfx = (() => {
  let ctx = null, master = null, userMute = false, portalMute = false, adMute = false, lastClick = 0, resuming = false;
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      applyGain();
    }
    // one resume at a time: asking on every sound while the browser still holds audio back was the single
    // biggest script cost of a tap on a phone
    if (ctx.state !== 'running' && !resuming) {
      resuming = true;
      const done = () => { resuming = false; };
      try { const p = ctx.resume(); if (p && p.then) p.then(done, done); else done(); } catch (e) { done(); }
    }
    return true;
  }
  const silent = () => userMute || portalMute || adMute;
  function applyGain() { if (master) master.gain.value = silent() ? 0 : 0.45; }

  function tone(f, at, dur, type, vol, slide) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + at;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  // type: the filter - 'highpass' by default, 'bandpass' for a woody knock, 'lowpass' for a thud
  // One second of white noise, made once (every chop used to fill a fresh buffer sample by sample): a sound plays a
  // slice of it from a random point, faded out by its gain the way the old buffers faded themselves
  let noiseBuf = null;
  function noise(at, dur, vol, hz, type) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t0 = ctx.currentTime + at;
    src.buffer = noiseBuf; f.type = type || 'highpass'; f.frequency.value = hz || 1200;
    g.gain.setValueAtTime(vol || 0.2, t0);
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    if (type === 'bandpass') f.Q.value = 2.5;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random() * (1 - dur), dur);
  }

  const S = {
    // the axe biting wood: a short pitched knock with a band of noise on top, a little different every time
    chop() {
      const now = performance.now();
      if (now - lastClick < 45) return;
      lastClick = now;
      const f = 150 + Math.random() * 50;
      tone(f, 0, 0.09, 'triangle', 0.32, 0.55);
      tone(f * 2.6, 0, 0.04, 'square', 0.05, 0.6);
      noise(0, 0.06, 0.32, 900 + Math.random() * 500, 'bandpass');
    },
    crit() { tone(170, 0, 0.12, 'triangle', 0.36, 0.5); noise(0, 0.1, 0.34, 1300, 'bandpass'); tone(880, 0.02, 0.1, 'square', 0.1, 1.6); },
    // the trunk giving way: a sharp split, then the creak of it leaning over
    crack() { noise(0, 0.07, 0.38, 2200); noise(0, 0.14, 0.3, 700, 'bandpass'); tone(120, 0, 0.12, 'triangle', 0.3, 0.5); },
    creak() { tone(260, 0, 0.42, 'sawtooth', 0.05, 0.55); tone(390, 0.04, 0.34, 'triangle', 0.06, 0.6); },
    saw() { noise(0, 0.12, 0.12, 2600, 'bandpass'); tone(620, 0, 0.1, 'sawtooth', 0.03, 1.1); },
    thunder() { noise(0, 0.9, 0.45, 380, 'lowpass'); noise(0, 0.12, 0.3, 2400); tone(55, 0, 0.8, 'sine', 0.35, 0.7); },
    thud() { noise(0, 0.32, 0.4, 260, 'lowpass'); tone(72, 0, 0.36, 'sine', 0.45, 0.6); noise(0.03, 0.25, 0.08, 3000); },
    drop(rar) {
      const notes = 2 + rar, step = rar >= 4 ? 0.085 : 0.07;
      for (let i = 0; i < notes; i++) tone(SCALE[Math.min(i + (rar >= 3 ? 1 : 0), SCALE.length - 1)], i * step, 0.16 + rar * 0.03, rar >= 4 ? 'square' : 'triangle', rar >= 4 ? 0.13 : 0.22);
      if (rar >= 3) { noise(0, 0.25, 0.12, 4000); tone(SCALE[0] / 2, 0, 0.5, 'sine', 0.25); }
      if (rar >= 5) for (let i = 0; i < 6; i++) tone(SCALE[9 - i], 0.7 + i * 0.06, 0.2, 'sine', 0.14);
    },
    buy() { tone(660, 0, 0.08, 'square', 0.1); tone(990, 0.06, 0.12, 'square', 0.1); },
    deny() { tone(150, 0, 0.14, 'sawtooth', 0.12, 0.7); },
    star() { [0, 2, 4, 5].forEach((n, i) => tone(SCALE[n] * 1.5, i * 0.06, 0.18, 'sine', 0.2)); },
    goal() { [0, 2, 4, 7].forEach((n, i) => tone(SCALE[n], i * 0.09, 0.25, 'triangle', 0.22)); },
    unlock() { [0, 3, 5, 7, 9].forEach((n, i) => tone(SCALE[n], i * 0.08, 0.3, 'square', 0.11)); noise(0.3, 0.4, 0.1, 5000); },
    rebirth() { for (let i = 0; i < 10; i++) tone(SCALE[i], i * 0.07, 0.35, 'sine', 0.2); tone(130, 0, 1, 'sine', 0.3, 2); },
    tab() { tone(520, 0, 0.05, 'triangle', 0.12); },
    // the wheel's pointer kicking over a peg
    tick() { tone(1400, 0, 0.025, 'square', 0.06); },
  };

  function play(name, arg) {
    // only unlock() (a finger lifting, a click, a key) brings the audio engine up: building it inside a chop froze
    // that chop's frame on a slow phone
    if (silent() || !ctx) return;
    try { if (ensure()) S[name](arg); } catch (e) { /* audio is optional */ }
  }

  return {
    play,
    unlock: () => { try { ensure(); } catch (e) { /* ignore */ } },
    get running() { return !!ctx && ctx.state === 'running'; },
    setMuted(m) { userMute = m; applyGain(); },
    setPortalMute(m) { portalMute = m; applyGain(); },
    // silent while a video plays, whatever the player's own setting
    setAdMute(m) { adMute = m; applyGain(); },
    get muted() { return userMute; },
    // true when nothing will be heard, whoever muted it - the portal's toggle included
    get silent() { return silent(); },
    gain() { return master ? master.gain.value : null; },
  };
})();

;
// ---- js/sdk.js ----
// PLATFORM LAYER - CrazyGames. Every portal build has its own copy of this file with the same interface
// (SDK, SDK.adnet, Store); tools/build.py puts the right one in place.
// Every call is safe when the SDK is missing, blocked or disabled, so the game runs identically on localhost.

const SDK = (() => {
  let api = null, env = 'none', playing = false;

  async function init() {
    try {
      if (window.CrazyGames && window.CrazyGames.SDK) {
        await window.CrazyGames.SDK.init();
        env = window.CrazyGames.SDK.environment;
        if (env !== 'disabled') api = window.CrazyGames.SDK;
      }
    } catch (e) { api = null; }
    if (api) {
      try {
        applyMute(api.game.settings && api.game.settings.muteAudio);
        api.game.addSettingsChangeListener(s => applyMute(s.muteAudio));
      } catch (e) { /* older SDK builds */ }
    }
  }
  function applyMute(m) { Sfx.setPortalMute(!!m); }
  function safe(fn) { try { if (api) fn(api); } catch (e) { /* never let the portal break the game */ } }

  const loadingStart = () => safe(a => a.game.loadingStart());
  const loadingStop = () => safe(a => a.game.loadingStop());
  function gameplayStart() { if (!playing) { playing = true; safe(a => a.game.gameplayStart()); } }
  function gameplayStop() { if (playing) { playing = false; safe(a => a.game.gameplayStop()); } }
  // the portal throttles happytime to 1/sec and logs an error past that
  let lastHappy = 0;
  function happytime() {
    const now = Date.now();
    if (now - lastHappy < 1100) return;
    lastHappy = now;
    safe(a => a.game.happytime());
  }

  return {
    init, loadingStart, loadingStop, gameplayStart, gameplayStop, happytime, get api() { return api; }, get env() { return env; },
    portal: 'crazygames',
    // On a slow connection the SDK can take more than the usual 4 s to come up - a player once lost a session that
    // way (it started from empty local storage). The loading screen waits up to 10 s for it.
    initTimeout: 10000,
    // where progress lives - the Data Module, synced to the player's CrazyGames account when logged in
    saves: 'Your progress is saved by CrazyGames (synced to your account when you are logged in, so it follows you to other devices).',
    // no links to the portal's own Terms or Privacy Policy (CrazyGames review, Oct 2026: a link in the game pointed the
    // portal frame at their page; the game has no terms of its own, so there is no link at all)
    legal: '',
  };
})();

// ADS-BEGIN - tools/build.py cuts this block out of the no-ads build, so that build has no ad code at all.
// How js/ads.js plays an ad on this portal: 'break' is a midgame ad, 'video' a rewarded one.
SDK.adnet = {
  ready: () => !!(SDK.api && SDK.api.ad),
  // No midgame ads at all (CrazyGames' Full Launch review, 25 Nov 2026: the ad on a new forest "feels navigational" -
  // the banner and the optional videos are the game's ads) and no ad before the player has played
  preroll: false,
  breaks: [],
  // a 320x50 banner at the foot of the side panel, refreshed once every 35 seconds and never sooner (ads.js)
  banner: id => SDK.api.banner.requestBanner({ id, width: 320, height: 50 }),
  clearBanner: id => { try { SDK.api.banner.clearBanner(id); } catch (e) { /* nothing to clear */ } },
  bannerEvery: 35,
  adblock(cb) { try { Promise.resolve(SDK.api.ad.hasAdblock()).then(v => cb(!!v), () => {}); } catch (e) { /* ignore */ } },
  // CrazyGames asks for the rewarded ad to be requested even with an ad blocker on, so its own AdBlock notice can
  // show: the video buttons stay, and an 'adblock' error is not the end of videos for the session
  adblockNotice: true,
  show(kind, done, started) {
    SDK.api.ad.requestAd(kind === 'video' ? 'rewarded' : 'midgame', {
      adStarted: () => { if (started) started(); },
      adFinished: () => done(true),
      adError: e => done(false, (e && (e.code || e)) || 'other'),
    });
  },
  // these mean no ad will come this session
  fatal: code => code === 'adsDisabledBasicLaunch',
};
// ADS-END

// Save storage. On CrazyGames every save goes through the data module - for guests too: the portal keeps a guest's
// data apart from an account's, so a player who logs out never carries the account's progress into a fresh guest
// (reading localStorage as a fallback did exactly that). localStorage is used only when there is no SDK at all
// (local testing, a blocked SDK). Writes are batched to one every 30 seconds, as CrazyGames asks, plus one at once
// when the tab is hidden or closed, so nothing is lost.
// The storage the save was loaded from is kept for the whole session: if the SDK came up too late for the load (the
// boot waits 4 s at most), writing this session's fresh game into the data module would wipe the player's real save.
const Store = (() => {
  const EVERY = 30000;
  let pending = null, last = 0, timer = 0, useDm = null, frozen = false;
  const dm = () => {
    if (useDm === null) useDm = !!(SDK.api && SDK.api.data);
    return useDm && SDK.api && SDK.api.data ? SDK.api.data : null;
  };
  function write(k, v) {
    if (frozen) return;                                 // reloading into the real save: nothing may overwrite it
    const d = dm();
    if (d) { try { d.setItem(k, v); } catch (e) { /* the portal's storage failed - try again next time */ } return; }
    if (useDm) return;                                  // the data module went away mid-session: never fall back
    try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ }
  }
  function flush() {
    clearTimeout(timer); timer = 0;
    if (!pending) return;
    const [k, v] = pending; pending = null; last = Date.now();
    write(k, v);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);
  return {
    get(k) {
      if (pending && pending[0] === k) return pending[1];
      const d = dm();
      if (d) { try { const v = d.getItem(k); return v === undefined ? null : v; } catch (e) { return null; } }
      if (useDm) return null;
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    set(k, v) {
      pending = [k, v];
      const wait = last + EVERY - Date.now();
      if (wait <= 0) flush(); else if (!timer) timer = setTimeout(flush, wait);
    },
    flush,
    // the data module, when it came up only after the load had to start without it (this session lives in local storage)
    lateDm() { return useDm === false && SDK.api && SDK.api.data ? SDK.api.data : null; },
    useDataModule() { useDm = true; },
    freeze() { frozen = true; pending = null; clearTimeout(timer); },
  };
})();

;
// ---- js/ads.js ----
// Video ads for the FULL LAUNCH build. The Basic Launch build ships none of this: tools/build.py writes a stub over
// this file for that build, so it contains no ad code at all.
//
// Ported from Mine Clicker RNG, whose full-launch build CrazyGames accepted. On CrazyGames (js/sdk.js, SDK.adnet):
//   - a midgame ad only when the player opens a new forest - a natural break - never during the tutorial and never
//     while chopping; no timer of our own and no countdown (CrazyGames' review: the portal applies its own timer)
//   - optional videos are opt-in buttons with a video icon, each with a cooldown (see VIDEO_* in data.js)
//   - a 320x50 banner at the foot of the side panel
// There is no ad timer, warm-up or countdown in this game at all: CrazyGames' SDK decides how often a midgame plays.

const Ads = (() => {
  const FAILSAFE = 120;          // if the SDK never calls back, give the game back anyway (not a pacing timer)

  let hooks = null, paused = false, blocked = false, off = false, shield = null, busy = false, prerolled = false;

  // the portal's ad network, from the platform layer (js/sdk.js) - null while it cannot play anything
  const net = () => (SDK.adnet && SDK.adnet.ready() ? SDK.adnet : null);

  function init(h) {
    hooks = h;
    shield = document.createElement('div');
    shield.id = 'adShield';
    shield.className = 'hidden';
    shield.innerHTML = '<div class="as-box"><b></b><small></small></div>';
    document.getElementById('app').appendChild(shield);
    // An ad blocker means no video buttons at all - a button that can never pay out breaks the rules - except on a
    // portal that shows its own AdBlock notice when the ad is requested (CrazyGames): there the buttons stay.
    const n = SDK.adnet;
    if (n && n.adblock) n.adblock(v => { blocked = v; if (blocked) hooks.refresh(); });
    bannerInit();
    // a portal may pause the game for an ad of its own - follow it
    if (n && n.listen) n.listen(on => { if (busy) return; setPaused(on); if (on) { hooks.mute(true); showShield('Ad playing', 'The game is paused'); } });
  }

  // (kept so the game loop and the no-ads stub share one interface; nothing is counted)
  function tick() {}

  // the optional video buttons show only when a video can actually play
  const canOffer = () => !!net() && !(blocked && !(SDK.adnet && SDK.adnet.adblockNotice)) && !off;

  function showShield(title, sub) {
    shield.querySelector('b').textContent = title;
    shield.querySelector('small').textContent = sub || '';
    shield.classList.remove('hidden');
  }

  function setPaused(on) {
    paused = on;
    hooks.pause(on);
    if (!on) { hooks.mute(false); shield.classList.add('hidden'); }
  }

  // One request: the game is paused and blocked from the request until the ad ends, and muted while it plays.
  // `done(ok, code)` runs exactly once - an unfilled or failed ad gives the game straight back.
  // kind is 'break' or 'video'
  function request(kind, done) {
    const n = net();
    if (!n) { done(false, 'none'); return; }
    let finished = false, timer = 0;
    busy = true;
    const finish = (ok, code) => {
      if (finished) return;
      finished = true; busy = false;
      clearTimeout(timer);
      setPaused(false);
      // no ad will come this session - stop offering them rather than failing every time
      if (n.fatal && n.fatal(code)) { off = true; hooks.refresh(); }
      done(ok, code);
    };
    setPaused(true);
    showShield('Loading ad...', 'The game is paused');
    timer = setTimeout(() => finish(false, 'timeout'), FAILSAFE * 1000);
    // CrazyGames: mute only when the ad actually starts playing, not when it is requested - an unfilled request
    // must not flick the sound off and on with nothing to see
    const started = () => { if (finished) return; hooks.mute(true); showShield('Ad playing', 'The game is paused'); };
    try { n.show(kind, finish, started); } catch (e) { finish(false, 'other'); }
  }

  // ---------- the banner (a portal that offers one: CrazyGames' full launch) ----------
  // A 320x50 slot at the foot of the side panel, on every screen: desktop, the small player, phone portrait and
  // landscape (CrazyGames' review, 17 Nov 2026). Its room is reserved in the panel for good (#bannerSpace), so the
  // panel never shrinks when the banner refreshes or an ad doesn't fill. The banner itself (#bannerBox) is laid over
  // that room from #app, above every pop-up, so it stays visible when a dialog opens. Refreshed every 35 seconds.
  let bannerTimer = 0, lastBannerAt = 0;
  const bannerCalls = [];
  const BANNER_ID = 'bannerSlot';
  // Safari on a Mac blocks a script Google's banner ads load (ep2.adtrafficquality.google/sodar/sodar2.js, Google's
  // ad-traffic check, drawn by the CrazyGames page - not part of this game), and CrazyGames' QA tool reports it as a
  // missing resource (CrazyGames' review, 30 Nov 2026). So desktop Safari gets no banner and no room kept for one;
  // the optional videos stay. (An iPad also says "Macintosh" but has a touch screen: it keeps its banner.)
  const desktopSafari = () => {
    const ua = navigator.userAgent || '';
    return /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua) && !(navigator.maxTouchPoints > 1);
  };
  function bannerInit() {
    const n = SDK.adnet;
    if (!n || !n.banner || !net() || desktopSafari()) return;
    const panel = document.getElementById('panel'), app = document.getElementById('app');
    if (!panel || !app || document.getElementById('bannerBox')) return;
    const space = document.createElement('div');
    space.id = 'bannerSpace';
    panel.appendChild(space);
    const box = document.createElement('div');
    box.id = 'bannerBox';
    box.innerHTML = `<div id="${BANNER_ID}" style="width:320px;height:50px"></div>`;
    app.appendChild(box);
    app.classList.add('hasbanner'); panel.classList.add('hasbanner');
    // keep the banner exactly over its reserved room, whatever the layout does
    const place = () => {
      const r = space.getBoundingClientRect(), a = app.getBoundingClientRect();
      Object.assign(box.style, { left: (r.left - a.left) + 'px', top: (r.top - a.top) + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    place();
    if (window.ResizeObserver) new ResizeObserver(place).observe(space);
    window.addEventListener('resize', place);
    // One banner request, then never another within 35 seconds - checked against the clock on every attempt, so no
    // timer that fires late or bunched up (a background tab, a busy frame) can ever refresh it sooner (CrazyGames'
    // review, 25 Nov 2026: their log showed refreshes 2-12 seconds apart). A refresh that is due while the tab is
    // hidden or a video plays waits for the next check.
    const EVERY = (n.bannerEvery || 35) * 1000;
    const show = () => {
      if (document.hidden || paused || busy) return;
      const now = Date.now();
      if (lastBannerAt && now - lastBannerAt < EVERY) return;
      lastBannerAt = now;
      bannerCalls.push(now);
      try { Promise.resolve(n.banner(BANNER_ID)).catch(() => {}); } catch (e) { /* no fill: the room stays */ }
    };
    // an ad blocker: no banner and no room kept for one (CrazyGames' second review, 19 Nov 2026)
    const remove = () => { clearInterval(bannerTimer); box.remove(); space.remove(); app.classList.remove('hasbanner'); panel.classList.remove('hasbanner'); };
    if (blocked) { remove(); return; }
    if (n.adblock) n.adblock(v => { if (v) remove(); });
    show();
    bannerTimer = setInterval(show, 1000);
  }

  // An optional video the player asked for. The reward is paid only when the video finishes.
  function watch(kind, reward) {
    if (!canOffer() || paused) return;
    request('video', (ok, code) => {
      if (ok) { reward(); return; }
      const n = SDK.adnet;
      hooks.toast(code === 'adblock' ? 'Turn off your ad blocker to watch videos' : n && n.fatal && n.fatal(code) ? 'Videos are not available yet' : 'No video available right now - try again in a bit');
    });
  }

  // A portal that requires a pre-roll gets it on the player's first tap of the session - the game
  // has no start button, and the ad must come from the player's own input.
  function firstPlay() {
    const n = net();
    if (!n || !n.preroll || prerolled || off) return;
    prerolled = true;
    request('break', () => {});
  }

  return {
    init, tick, canOffer, watch, firstPlay, enabled: true,
    get paused() { return paused; },
    // for tools/ads_check.js
    debug: { get bannerTimer() { return bannerTimer; }, get bannerCalls() { return bannerCalls.slice(); }, desktopSafari },
  };
})();

;
// ---- js/game.js ----
// Game state and rules. No DOM access in here so it can run headless (see tools/sim.js).
// These are Mine Clicker RNG's rules unchanged, under Mine's internal names (see the top of data.js): a rock is a
// tree, a layer a biome, a tool an axe, coins are wood, shards sap, gems seeds, a geode the Elder Tree, a frenzy Domino.

const Game = (() => {
  // Never rename this once the game is live: it would silently wipe every player's save.
  const SAVE_KEY = 'lumberrng_save_v1';
  let S = null;
  let autoAcc = 0, pendingOffline = null, luckyLeft = 0, comboLeft = 0, freshSave = true;
  // swings landed on the tree now standing - decides whether felling it grows a ring
  let swingsOnRock = 0, inBulk = false, questAcc = 0;
  // Domino is a moment, not progress - it lives outside the save
  let frenzyLeft = 0, frenzyHold = 0, frenzyRest = 0, badgeAcc = 0;
  // the date source is swappable so the simulator can play through days without waiting for them
  let clock = () => Date.now();
  // timed events run on this session's play clock and live outside the save: a Giant Oak never waits across a reload
  let playT = 0, stormAcc = 0, yardSeen = -1, held = false;
  const hold = v => { held = !!v; };
  const E = { ev: null, evAt: EVENT_FIRST, last: '' };
  const D = { combo: 0, comboMult: 1, belt: [], entries: [], beltDmg: 0, clickDmg: 1, coinMult: 1, luck: 1, index: 0, slots: BASE_SLOTS, crit: 0, dbl: 0, income: 0 };
  const listeners = {};

  function on(e, f) { (listeners[e] = listeners[e] || []).push(f); }
  function emit(e, a) { (listeners[e] || []).forEach(f => f(a)); }

  function freshGup() { const o = {}; GEM_UPS.forEach(u => (o[u.id] = 0)); return o; }
  function fresh() {
    return {
      v: 1, coins: 0, total: 0, run: 0, layer: 0, maxLayer: 0, topLayer: 0,
      rockLv: LAYERS.map(() => 0), bestRockLv: 0,
      gems: 0, gemsTotal: 0, lastRunGems: 0, gup: freshGup(),
      shards: 0, crafted: 0, levelUps: 0, forges: 0, combos: 0, shardsTotal: 0, epics: 0, goalN: 0, goalBase: 0, goalBaseFor: -1,
      quest: { day: '', list: [], bonus: false, luckyFrac: 0 }, questsDone: 0,
      streak: { n: 0, day: '' },
      // a new player's nest starts half full, so the first "come back later" is only three hours away
      chestAt: clock() - CHEST_FILL * 500, chests: 0,
      geodeAt: clock() + GEODE_FIRST * 1000, geode: null, geodes: 0,
      special: '', specialHit: 0, frenzies: 0, badges: {}, bestStreak: 0, treesFound: {}, bossWins: 0, wheelDay: '', wheelSpins: 0,
      video: { boostAt: 0, luckAt: 0, upgAt: 0, chestDay: '', swapDay: '' },
      up: { click: 0, tools: 0, coin: 0, luck: 0, crit: 0, dbl: 0, auto: 0, slots: 0 },
      tools: {}, rebirths: 0, drops: 0, clicks: 0, bought: 0, goal: 0, tut: 0,
      lucky: false, dailyDay: 0, dailyAt: '', luckyHit: 0,
      bestRar: -1, bestLevel: 0, bestMut: 0,
      boosts: { coin: 0, luck: 0, auto: 0 },
      hp: LAYERS[0].hp, last: Date.now(), t: 0, muted: false, vibe: true,
    };
  }

  // ---------- axes ----------
  // 3 copies forge to Lv2, 9 to Lv3, 27 to Lv4 ... Each level doubles power.
  function levelFor(count) {
    let n = 0, need = 1;
    while (count >= need && n < MAX_LEVEL) { n++; need *= 3; }
    return n;
  }
  function nextLevelAt(level) { return level >= MAX_LEVEL ? null : Math.pow(3, level); }

  // The Worldsplitter sits outside the per-biome slot table, so every lookup keyed on a slot has to
  // ask these (and toolLayer / toolSlot in data.js) rather than doing id arithmetic directly.
  const isUltra = id => id === ULTRA_ID;
  const rarOf = id => (isUltra(id) ? ULTRA_RARITY : SLOT_R[toolSlot(id)]);
  const layerOf = id => (isUltra(id) ? S.maxLayer : toolLayer(id));

  function toolPower(id, mut, level) {
    // it scales off your deepest biome, so finding it early is a windfall rather than a dead card
    const base = isUltra(id) ? LAYERS[S.maxLayer].base * ULTRA_P : LAYERS[toolLayer(id)].base * SLOT_P[toolSlot(id)];
    return base * MUTS[mut].p * Math.pow(2, level - 1);
  }
  function baseOdds(id) { return isUltra(id) ? 1 / ULTRA_CHANCE : SLOT_W_TOTAL / SLOT_W[toolSlot(id)]; }

  // A "set" is all 8 axes of one biome in one mutation - 30 sets in total. Each completed set is
  // permanent chopping speed, and it survives a Replant because the collection does.
  const setKey = (layer, mut) => layer * MUTS.length + mut;
  function countMastery() {
    const done = new Set();
    for (let l = 0; l < LAYERS.length; l++) {
      for (let m = 0; m < MUTS.length; m++) {
        let all = true;
        for (let s = 0; s < 8; s++) if (!S.tools[toolId(l, s) + '_' + m]) { all = false; break; }
        if (all) done.add(setKey(l, m));
      }
    }
    return done;
  }
  function setProgress(layer, mut) {
    let n = 0;
    for (let s = 0; s < 8; s++) if (S.tools[toolId(layer, s) + '_' + mut]) n++;
    return n;
  }

  function rollWeights() {
    return SLOT_W.map((w, i) => (SLOT_R[i] >= 2 ? w * D.luck : w));
  }
  function rollMut() {
    const m = Math.random();
    return m < MUTS[2].chance ? 2 : m < MUTS[2].chance + MUTS[1].chance ? 1 : 0;
  }
  function roll() {
    // Luck applies here as it does to every other rare tier (capped), so the quoted 1 in 1,000,000
    // is the base rate and the odds panel shows the luck-adjusted figure.
    if (Math.random() < ULTRA_CHANCE * D.rareLuck) return { id: ULTRA_ID, mut: rollMut() };
    const w = rollWeights();
    let r = Math.random() * w.reduce((a, b) => a + b, 0), slot = 0;
    for (; slot < 7; slot++) { r -= w[slot]; if (r < 0) break; }
    return { id: toolId(S.layer, slot), mut: rollMut() };
  }

  function addTool(id, mut) {
    const key = id + '_' + mut;
    const before = S.tools[key] || 0;
    S.tools[key] = before + 1;
    const level = levelFor(before + 1);
    const rar = rarOf(id);
    S.bestRar = Math.max(S.bestRar, rar);
    S.bestLevel = Math.max(S.bestLevel, level);
    S.bestMut = Math.max(S.bestMut, mut);
    const isNew = before === 0;
    const forged = !isNew && level > levelFor(before);
    // every duplicate drips sap, so even a common repeat pays toward the Index entries you lack
    const shards = isNew ? 0 : shardValue(rar, mut);
    S.shards += shards; S.shardsTotal += shards;
    if (rar >= 3) { S.epics++; questAdd('epic'); }
    if (mut > 0) questAdd('golden');
    if (forged) { S.forges++; questAdd('forge'); }
    return { key, id, mut, rar, isNew, level, forged, shards, big: (isNew && rar >= 3) || rar >= 5 || (isNew && mut === 2) };
  }

  // ---------- tree rings ----------
  const rockHp = layer => LAYERS[layer].hp * Math.pow(ROCK_GROWTH, S.rockLv[layer] || 0);

  // ---------- derived values ----------
  function recalc() {
    const G = S.gup;
    D.dmgMult = 1 + gemPct(G.gdmg) / 100;
    D.slots = BASE_SLOTS + S.up.slots;
    D.entries = Object.keys(S.tools).map(key => {
      const [id, mut] = key.split('_').map(Number);
      const count = S.tools[key], level = levelFor(count);
      return { key, id, mut, count, level, power: toolPower(id, mut, level) };
    }).sort((a, b) => b.power - a.power || a.id - b.id);
    D.belt = D.entries.slice(0, D.slots);
    D.index = D.entries.length;
    D.masteredSets = countMastery();
    D.mastered = D.masteredSets.size;
    D.masteryMult = 1 + LAYER_MASTERY * D.mastered;
    // BELT_SWING is folded in here so every place that shows e.power * D.toolMult is already
    // showing what that axe adds to one swing - cards, reveals and the rack label all agree.
    D.toolMult = (1 + 0.1 * S.up.tools) * D.dmgMult * D.masteryMult * BELT_SWING;
    // Axes on the rack do not chop by themselves - they add their power to every swing you make.
    D.beltDmg = D.belt.reduce((a, e) => a + e.power, 0) * D.toolMult;
    const L = S.up.click;
    D.clickDmg = (1 + L) * Math.pow(1.05, L) * D.dmgMult + D.beltDmg;
    D.badges = Object.keys(S.badges).length;
    D.treeIndex = Object.keys(S.treesFound).length;
    D.yard = yardStage();
    // a x2 Wood boost and a Storm are "right now" multipliers: they count while you play, never for time away or a
    // reward (bulk() and rewardBase divide them back out), and they only run down while you play
    D.tempMult = (S.boosts.coin > 0 ? 2 : 1) * (evOn('storm') ? STORM_GOLD : 1);
    D.coinMult = (1 + BADGE_GOLD * D.badges) * (1 + 0.1 * S.up.coin) * (1 + gemPct(G.ggold) / 100) * (1 + INDEX_BONUS * D.index)
      * (1 + TREE_INDEX_BONUS * D.treeIndex) * (1 + YARD_BONUS * D.yard) * D.tempMult;
    D.rockLv = S.rockLv[S.layer] || 0;
    D.rockLuck = 1 + Math.min(ROCK_LUCK * D.rockLv, ROCK_LUCK_CAP);
    D.luckyLayer = isLuckyLayer(S.layer);
    D.streakLuck = 1 + STREAK_LUCK * Math.min(S.streak.n, STREAK_CAP);
    D.frenzy = frenzyLeft > 0;
    // The situational bonuses (a luck boost, today's lucky biome, Domino) ADD to each other: multiplied they
    // stacked to x8 on their own and took total luck to x13-50 within the first hour (measured in Mine).
    D.situLuck = 1 + (S.boosts.luck > 0 ? 1 : 0) + (D.luckyLayer ? LUCKY_LAYER_LUCK - 1 : 0) + (D.frenzy ? FRENZY_LUCK - 1 : 0);
    D.luck = (1 + 0.05 * S.up.luck) * (1 + 0.05 * G.gluck) * D.rockLuck * D.streakLuck * D.situLuck;
    D.rareLuck = Math.min(D.luck, RARE_LUCK_CAP);
    D.crit = 0.02 + 0.01 * S.up.crit;
    D.dbl = 0.02 * S.up.dbl;
    D.autoRate = S.up.auto * AUTO_RATE * (S.boosts.auto > 0 ? AUTO_BOOST_MULT : 1);
    // chops that happen without you: the rack's own slow trickle plus any Buzz Saw you bought
    D.passiveRate = D.beltDmg > 0 ? IDLE_SWINGS + D.autoRate : 0;
    D.autoDps = D.autoRate * D.clickDmg * (1 + D.crit * (CRIT_MULT - 1));
    D.dps = D.passiveRate * D.clickDmg * (1 + D.crit * (CRIT_MULT - 1));
    const w = LAYERS[S.layer];
    const gold = w.coin * D.coinMult;
    const critF = 1 + D.crit * (CRIT_MULT - 1);
    D.rockHp = rockHp(S.layer);
    // honest: a swing can never be worth more than the tree it lands on
    D.rockMaxed = D.rockLv >= ROCK_MAX;
    D.goldPerSwing = (D.rockMaxed ? D.clickDmg * critF : Math.min(D.clickDmg * critF, D.rockHp)) * gold;
    // One swing fells at most one tree, so a tree can never come round faster than the swing rate.
    D.cycle = D.dps > 0 ? Math.max(D.rockHp / D.dps, 1 / D.passiveRate) : Infinity;
    D.income = D.dps > 0 ? (D.rockMaxed ? D.dps * gold : D.rockHp * gold / D.cycle) : 0;   // idle wood/sec
    D.rewardBase = D.income / D.tempMult;
  }

  // what a given auto-chop rate is worth per second, so the UI can quote it in damage, not chops
  function swingValue(rate) { return rate * D.clickDmg * (1 + D.crit * (CRIT_MULT - 1)); }

  function addCoins(n) { S.coins += n; S.total += n; S.run += n; }

  // ---------- golden trees ----------
  // Every fresh tree can roll golden: 10x wood and a guaranteed Rare+ drop, but only for a few seconds.
  // It is the one moment where watching the screen beats leaving it running.
  function rollLucky() {
    S.lucky = Math.random() < LUCKY_CHANCE * (evOn('golden') ? GOLDEN_HOUR : 1);
    luckyLeft = S.lucky ? LUCKY_SECS : 0;
    if (S.lucky) emit('lucky', true);
  }
  // A fresh tree that is not golden can still be special. At most one of either, never both.
  function rollSpecial() {
    S.special = '';
    if (S.lucky) return;
    let r = Math.random();
    for (const sp of SPECIALS) {
      if (r < sp.chance) { S.special = sp.id; emit('special', sp.id); return; }
      r -= sp.chance;
    }
  }
  function endLucky(broke) {
    if (!S.lucky) return;
    S.lucky = false; luckyLeft = 0;
    if (broke) { S.luckyHit++; questAdd('lucky'); }
    emit('lucky', false);
  }
  const luckyLeftSecs = () => luckyLeft;

  // Pick a slot of at least `minRar`, keeping the relative odds inside that band.
  function rollAtLeast(minRar) {
    const w = rollWeights().map((x, i) => (SLOT_R[i] >= minRar ? x : 0));
    const sum = w.reduce((a, b) => a + b, 0);
    if (sum <= 0) return roll();
    let r = Math.random() * sum, slot = 0;
    for (; slot < 7; slot++) { r -= w[slot]; if (r < 0) break; }
    return { id: toolId(S.layer, slot), mut: rollMut() };
  }
  function grantTool(minRar) {
    const r = rollAtLeast(minRar);
    const res = addTool(r.id, r.mut);
    S.drops++;
    recalc();
    res.equipped = D.belt.some(e => e.key === res.key);
    emit('drop', { results: [res], delay: 0, granted: true });
    return res;
  }

  // ---------- core loop ----------
  // The most common axe of this biome you still lack, up to Legendary. A nest helps finish a set; it is not a
  // jackpot - uncapped, Mine handed a player missing only the Secret a 1 in 50,000 tool from a 1 in 300 rock.
  function missingInLayer() {
    for (let slot = 0; slot < 8 && SLOT_R[slot] <= 3; slot++) { const id = toolId(S.layer, slot); if (!S.tools[id + '_0']) return { id, mut: 0 }; }
    return null;
  }
  function breakRock() {
    // Domino doubles every felled tree, on top of Double Drop
    const n = (1 + (Math.random() < D.dbl ? 1 : 0)) * (D.frenzy ? FRENZY_DROPS : 1);
    const wasLucky = S.lucky, special = S.special, sp = special && SPECIALS.find(x => x.id === special);
    const results = [];
    for (let i = 0; i < n; i++) {
      const r = i === 0 && special === 'fossil' ? (missingInLayer() || rollAtLeast(3))
        : i === 0 && sp && sp.min ? rollAtLeast(sp.min)
        : wasLucky && i === 0 ? rollAtLeast(LUCKY_MIN_RARITY) : roll();
      results.push(addTool(r.id, r.mut));
    }
    let bonusShards = 0;
    if (special) {
      S.specialHit++;
      if (special === 'crystal') {
        bonusShards = Math.round(CRYSTAL_SHARDS * (S.maxLayer + 1) * shardMult());
        S.shards += bonusShards; S.shardsTotal += bonusShards;
      }
    }
    endLucky(true);
    const found = wasLucky ? foundTree(S.layer, 'golden') : special ? foundTree(S.layer, special) : false;
    S.drops += n;
    questAdd('rocks');
    if (isLuckyLayer(S.layer)) questAdd('rocksIn');
    // The ratchet: a tree you felled quickly means you have outgrown it, so the next one is older and
    // tougher. A slow one holds its age. HP therefore tracks your damage instead of falling behind it.
    const leveled = swingsOnRock <= ROCK_LEVEL_SWINGS && S.rockLv[S.layer] < ROCK_MAX;
    if (leveled) {
      S.rockLv[S.layer]++;
      if (S.rockLv[S.layer] > S.bestRockLv) S.bestRockLv = S.rockLv[S.layer];
      S.levelUps++;
      questAdd('levels');
    }
    swingsOnRock = 0;
    recalc();
    const equipped = new Set(D.belt.map(e => e.key));
    results.forEach(r => (r.equipped = equipped.has(r.key)));
    // The fall is a flourish, never a pause. The next tree is standing (and at full HP) the same instant the
    // last one fell, so a fast player is never tapping a dead screen - in Mine a reveal pause once threw away
    // every tap past the third per second.
    S.hp = D.rockHp;
    rollLucky();
    rollSpecial();
    emit('drop', { results, lucky: wasLucky, leveled, rockLv: S.rockLv[S.layer], maxed: leveled && S.rockLv[S.layer] >= ROCK_MAX, special, bonusShards, found });
    emit('rock');
  }

  // the Tree Index: a kind of tree felled in a forest for the first time
  function foundTree(layer, kind) {
    const key = layer + '_' + kind;
    if (S.treesFound[key]) { S.treesFound[key]++; return false; }
    S.treesFound[key] = 1;
    recalc();
    emit('tree', { layer, kind });
    return true;
  }
  function yardStage() { let n = 0; while (n + 1 < YARD.length && S.total >= YARD[n + 1].at) n++; return n; }

  const rockMaxed = () => !S.geode && !bossOn() && (S.rockLv[S.layer] || 0) >= ROCK_MAX;
  function deal(dmg) {
    const hit = Math.min(dmg, S.hp);
    S.hp -= hit;
    // at max age the whole swing pays, overkill included - the tree can no longer keep up with you
    const d = rockMaxed() ? dmg : hit;
    const sp = S.special && SPECIALS.find(x => x.id === S.special);
    const gain = d * LAYERS[S.layer].coin * D.coinMult * (S.lucky ? LUCKY_GOLD : 1) * (S.geode ? GEODE_GOLD : 1) * ((sp && sp.gold) || 1) * (bossOn() ? BOSS_GOLD : 1);
    addCoins(gain);
    if (S.hp <= 1e-9) { if (bossOn()) breakBoss(); else if (S.geode) breakGeode(); else breakRock(); }
    return gain;
  }

  function breakGeode() {
    const results = [];
    for (let i = 0; i < GEODE_DROPS; i++) { const r = rollAtLeast(i === 0 ? 4 : 3); results.push(addTool(r.id, r.mut)); }
    S.drops += GEODE_DROPS;
    S.geode = null; S.geodes++;
    S.geodeAt = clock() + GEODE_EVERY * 1000;
    swingsOnRock = 0;
    questAdd('rocks');
    foundTree(S.layer, 'geode');
    recalc();
    const equipped = new Set(D.belt.map(e => e.key));
    results.forEach(r => (r.equipped = equipped.has(r.key)));
    S.hp = D.rockHp;
    emit('drop', { results, geode: true });
    emit('geode', false);
    emit('rock');
  }

  function strike(auto) {
    swingsOnRock++;
    const full = hpMax();             // the HP this tree started with, for "one hit" feedback
    const crit = Math.random() < D.crit;
    const dmg = D.clickDmg * (crit ? CRIT_MULT : 1) * (auto ? 1 : D.comboMult);
    const coins = deal(dmg);
    const ev = { dmg, full, crit, coins, auto: !!auto, combo: D.combo, comboMult: D.comboMult };
    emit('click', ev);
    return ev;
  }

  // Every tap lands. There is no state in which a tap is refused or queued.
  function click(auto) {
    // Only your own taps build and spend the combo - automation must not farm it.
    if (!auto) {
      D.combo++;
      const wasMax = D.comboMult >= COMBO_MAX;
      // the first tap is worth x1 - the bonus is for *sustained* tapping, not for tapping once
      D.comboMult = Math.min(1 + (D.combo - 1) * COMBO_STEP, COMBO_MAX);
      if (!wasMax && D.comboMult >= COMBO_MAX) { S.combos++; questAdd('combo'); }
      comboLeft = COMBO_WINDOW;
      S.clicks++;
      questAdd('taps');
    }
    return strike(auto);
  }

  // Fast-forward for long gaps (hidden tab, offline): the rack's trickle and the Buzz Saw keep chopping.
  function bulk(dt, eff, deferCoins) {
    if (D.dps <= 0 || dt <= 0) return null;
    const w = LAYERS[S.layer];
    const n = Math.floor(dt * eff / D.cycle);
    if (n <= 0) return null;
    const coins = n * (D.rockMaxed ? D.clickDmg * (1 + D.crit * (CRIT_MULT - 1)) : D.rockHp) * w.coin * D.coinMult / D.tempMult;
    const finds = [];
    let broken = 0;
    // time away finds axes and sap, but does not tick off today's quests - those are for playing
    inBulk = true;
    for (let i = 0, rolls = Math.min(n, 400); i < rolls; i++) {
      const k = 1 + (Math.random() < D.dbl ? 1 : 0);
      for (let j = 0; j < k; j++) { const r = roll(); finds.push(addTool(r.id, r.mut)); broken++; }
    }
    inBulk = false;
    S.drops += broken;
    if (!deferCoins) addCoins(coins);
    recalc();
    finds.sort((a, b) => (b.rar + b.mut * 1.5 + (b.isNew ? 0.5 : 0)) - (a.rar + a.mut * 1.5 + (a.isNew ? 0.5 : 0)));
    const seen = new Set();
    const best = finds.filter(f => !seen.has(f.key) && seen.add(f.key)).slice(0, 3);
    return { coins, broken, finds: best, secs: dt };
  }

  function tick(dt) {
    S.t += dt;
    let expired = false;
    for (const k in S.boosts) {
      if (S.boosts[k] > 0) { S.boosts[k] = Math.max(0, S.boosts[k] - Math.min(dt, 3)); if (S.boosts[k] === 0) expired = true; }
    }
    if (expired) recalc();
    if (dt > 3) {
      // the event clock is play time: a running event uses up the gap (or ends in it), the next one waits
      if (E.ev && dt >= eventLeft()) endEvent(false);
      playT += dt;
      const away = dt > 120, cap = OFFLINE_CAP + S.gup.goff * 2 * 3600, rate = OFFLINE_RATE + 0.05 * S.gup.goff;
      const res = away ? bulk(Math.min(dt, cap), rate, false) : bulk(dt, 1, false);
      if (res) emit('away', res);
      return;
    }
    // Nothing ever freezes the tree, so the combo simply decays when you stop tapping.
    if (comboLeft > 0) {
      comboLeft -= dt;
      if (comboLeft <= 0) { comboLeft = 0; D.combo = 0; D.comboMult = 1; }
    }
    if (S.lucky) {
      luckyLeft -= dt;
      if (luckyLeft <= 0) endLucky(false);
    }
    // Domino: a full combo held for FRENZY_HOLD seconds of your own tapping, then a rest before the next.
    if (frenzyLeft > 0) {
      frenzyLeft -= dt;
      if (frenzyLeft <= 0) { frenzyLeft = 0; frenzyRest = FRENZY_REST; recalc(); emit('frenzy', false); }
    } else if (frenzyRest > 0) {
      frenzyRest = Math.max(0, frenzyRest - dt);
    } else if (D.comboMult >= COMBO_MAX && comboLeft > 0) {
      frenzyHold += dt;
      if (frenzyHold >= FRENZY_HOLD) {
        frenzyHold = 0; frenzyLeft = FRENZY_SECS; S.frenzies++; questAdd('frenzy');
        recalc(); emit('frenzy', true);
      }
    } else frenzyHold = 0;
    if ((badgeAcc += dt) >= 1) {
      badgeAcc = 0; checkBadges();
      // the lumber yard grows with lifetime wood: say so the moment it gains a stage
      const y = yardStage();
      if (yardSeen >= 0 && y > yardSeen) { recalc(); emit('yard', y); }
      yardSeen = y;
    }
    if (!held) { playT += dt; tickEvents(dt); }
    // the day can roll over mid-session; checking every few seconds is plenty
    if ((questAcc += dt) >= 5) { questAcc = 0; ensureQuests(); touchStreak(); }
    if (D.passiveRate > 0) {
      autoAcc = Math.min(autoAcc + dt * D.passiveRate, 10);
      while (autoAcc >= 1) { autoAcc -= 1; click(true); }
    }
  }

  // ---------- upgrades ----------
  function upg(id) { return UPGRADES.find(u => u.id === id); }
  // returns the biome index still needed to buy this upgrade, or null when it is available
  function locked(id) {
    const u = upg(id);
    return u.req !== undefined && S.maxLayer < u.req ? u.req : null;
  }
  function cost(id, lvl) {
    const u = upg(id);
    if (lvl === undefined) lvl = S.up[id];
    if (lvl >= u.max) return Infinity;
    return u.costs ? u.costs[lvl] : Math.floor(u.base * Math.pow(u.g, lvl));
  }
  // The upgrade worth the most wood for its price right now - the panel's BEST tag. Over a few trees the rings settle
  // where a tree takes about three chops, so a steady player's wood a second comes to their swing (with crits) times
  // their taps plus whatever chops on its own, times the wood multiplier; each upgrade is scored by how much one more
  // level raises that, per wood spent. New players tended to hammer the top button (Swing Power) and reached the Birch
  // Grove at 10-12 minutes instead of 2-3 (tools/sim.js STRAT=top). Luck and Double Drop buy axes, not wood: no tag.
  function bestBuy() {
    const critF = c => 1 + c * (CRIT_MULT - 1), gold = LAYERS[S.layer].coin * D.coinMult;
    const rate = (dmg, crit, passive, g) => (TAP_REFERENCE + passive) * dmg * critF(crit) * g;
    const now = rate(D.clickDmg, D.crit, D.passiveRate, gold);
    const base = D.clickDmg - D.beltDmg, L = S.up.click;
    const autoStep = AUTO_RATE * (S.boosts.auto > 0 ? AUTO_BOOST_MULT : 1);
    const next = D.entries[D.slots];
    const after = {
      click: () => rate(base * (L + 2) * 1.05 / (L + 1) + D.beltDmg, D.crit, D.passiveRate, gold),
      tools: () => rate(base + D.beltDmg * (1 + 0.1 * (S.up.tools + 1)) / (1 + 0.1 * S.up.tools), D.crit, D.passiveRate, gold),
      coin: () => rate(D.clickDmg, D.crit, D.passiveRate, gold * (1 + 0.1 * (S.up.coin + 1)) / (1 + 0.1 * S.up.coin)),
      crit: () => rate(D.clickDmg, D.crit + 0.01, D.passiveRate, gold),
      auto: () => rate(D.clickDmg, D.crit, D.beltDmg > 0 ? D.passiveRate + autoStep : 0, gold),
      slots: () => (next ? rate(D.clickDmg + next.power * D.toolMult, D.crit, D.passiveRate, gold) : now),
    };
    let best = null, bestV = 0;
    for (const id in after) {
      if (locked(id) !== null || !isFinite(cost(id))) continue;
      const v = (after[id]() - now) / cost(id);
      if (v > bestV) { bestV = v; best = id; }
    }
    return best;
  }
  function bulkCost(id, mode) {
    let lvl = S.up[id], total = 0, n = 0;
    const want = mode === 'max' ? 1000 : mode;
    while (n < want) {
      const c = cost(id, lvl);
      if (!isFinite(c)) break;
      if (mode === 'max' && total + c > S.coins) break;
      total += c; lvl++; n++;
    }
    if (n === 0) { total = cost(id); n = isFinite(total) ? 1 : 0; }
    return { total, n };
  }
  function buy(id, mode) {
    if (locked(id)) return 0;
    const { total, n } = bulkCost(id, mode);
    if (n === 0 || total > S.coins) return 0;
    S.coins -= total;
    S.up[id] += n;
    S.bought += n;
    recalc();
    emit('buy', { id, n });
    return n;
  }

  // ---------- biomes / Replant ----------
  function setLayer(i) {
    if (i < 0 || i > S.maxLayer || i === S.layer) return false;
    S.layer = i; endLucky(false); S.special = ''; swingsOnRock = 0;
    recalc();
    if (!S.geode && !bossOn()) S.hp = D.rockHp;          // a called Elder Tree (or a Giant Oak) comes with you
    emit('layer', i);
    return true;
  }
  function unlockNext() {
    const i = S.maxLayer + 1;
    if (i >= LAYERS.length || S.coins < LAYERS[i].cost) return false;
    S.coins -= LAYERS[i].cost;
    S.maxLayer = i;
    S.topLayer = Math.max(S.topLayer, i);
    setLayer(i);
    emit('unlock', i);
    return true;
  }
  // Seeds for a run of `run` wood. At least one seed is what it takes to Replant at all.
  // (x DEEP_GEM_BONUS once this run has reached the Frost Taiga: the Deep Woods bonus)
  const gemMult = () => (S.maxLayer >= DEEP_GEM_LAYER ? DEEP_GEM_BONUS : 1);
  const gemsFor = run => Math.floor(Math.pow(Math.max(run, 0) / GEM_BASE, GEM_EXP) * gemMult());
  const pendingGems = () => gemsFor(S.run);
  // the wood at which this run's seed count reaches n - the Replant bar fills from n toward n + 1
  const gemAt = n => GEM_BASE * Math.pow(n / gemMult(), 1 / GEM_EXP);
  const nextGemAt = () => gemAt(pendingGems() + 1);
  function rebirth() {
    const got = pendingGems();
    if (got < 1) return false;
    if (E.ev) endEvent(false);
    const kept = {};
    UPGRADES.forEach(u => { if (u.keep) kept[u.id] = S.up[u.id]; });
    S.rebirths++;
    S.gems += got; S.gemsTotal += got; S.lastRunGems = got;
    S.coins = 0; S.run = 0;
    S.up = Object.assign({ click: 0, tools: 0, coin: 0, luck: 0, crit: 0, dbl: 0, auto: 0, slots: 0 }, kept);
    S.rockLv = LAYERS.map(() => 0);
    // Head Start: the run begins with that many biomes already open, standing in the deepest
    S.maxLayer = Math.min(S.gup.gstart, LAYERS.length - 1);
    S.topLayer = Math.max(S.topLayer, S.maxLayer);
    S.layer = S.maxLayer;
    swingsOnRock = 0; endLucky(false); S.special = '';
    recalc();
    if (!S.geode) S.hp = D.rockHp;
    emit('rebirth', { n: S.rebirths, gems: got });
    save();
    return true;
  }

  // ---------- seed shop ----------
  const gemUp = id => GEM_UPS.find(u => u.id === id);
  function gemCost(id, lvl) {
    const u = gemUp(id);
    if (lvl === undefined) lvl = S.gup[id];
    if (lvl >= u.max) return Infinity;
    return u.costs ? u.costs[lvl] : Math.ceil(u.base * Math.pow(u.g, lvl));
  }
  // The shop opens with your first Replant. Quests pay seeds from day one, and spending them before then
  // made a new player's first run twice as fast as it is tuned to be (measured in Mine).
  const gemShopOpen = () => S.rebirths > 0;
  function buyGem(id) {
    if (!gemShopOpen()) return false;
    const c = gemCost(id);
    if (!isFinite(c) || S.gems < c) return false;
    S.gems -= c;
    S.gup[id]++;
    recalc();
    emit('gembuy', id);
    return true;
  }

  // ---------- sap and crafting ----------
  const shardMult = () => 1 + 0.2 * S.gup.gshard;
  function shardValue(rar, mut) {
    return Math.round(SHARD_RAR[rar] * SHARD_MUT[mut] * shardMult());
  }
  function craftCost(id, mut) {
    if (isUltra(id) || layerOf(id) > S.topLayer) return Infinity;
    const odds = baseOdds(id) / (mut ? MUTS[mut].chance : 1);
    return Math.ceil(CRAFT_K * Math.pow(odds, CRAFT_EXP));
  }
  function craft(id, mut) {
    if (S.tools[id + '_' + mut] > 0) return null;
    const c = craftCost(id, mut);
    if (!isFinite(c) || S.shards < c) return null;
    S.shards -= c;
    const res = addTool(id, mut);
    S.crafted++;
    recalc();
    res.equipped = D.belt.some(e => e.key === res.key);
    emit('drop', { results: [res], granted: true, crafted: true });
    return res;
  }

  // ---------- daily quests + the lucky biome of the day ----------
  // A tiny seeded generator, so a given date always deals the same three quests and lucky biome.
  function seeded(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return () => {
      h = (h + 0x6D2B79F5) | 0;
      let t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ensureQuests() {
    const day = today();
    if (S.quest.day === day) return false;
    const rnd = seeded('tcr-' + day);
    const pool = QUESTS.map((q, i) => i);
    const list = [];
    while (list.length < QUESTS_PER_DAY && pool.length) {
      const i = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      list.push({ i, p: 0, claimed: false });
    }
    // the lucky biome is stored as a fraction and resolved against the deepest biome you have ever
    // reached, so it follows a new player along instead of staying stuck in the Sunny Meadow all day
    S.quest = { day, list, bonus: false, luckyFrac: rnd() };
    recalc();
    emit('quests');
    return true;
  }
  function luckyLayer() { return S.quest && S.quest.day ? Math.floor((S.quest.luckyFrac || 0) * (S.topLayer + 1)) : -1; }
  function isLuckyLayer(i) { return luckyLayer() === i; }
  function questAdd(k, amt) {
    if (inBulk || !S.quest || !S.quest.list) return;
    for (const q of S.quest.list) if (QUESTS[q.i].k === k && !q.claimed) q.p += amt || 1;
  }
  // how far along the Replant loop you are, as a seed multiplier: 1 with no Replants, x1.35 per Replant
  const prestigeGems = base => {
    const scaled = base * Math.pow(QUEST_GEM_GROWTH, S.rebirths);
    const cap = S.rebirths > 0 ? Math.max(1, 0.25 * S.lastRunGems) : base;   // never a big slice of a Replant
    return Math.max(1, Math.round(Math.min(scaled, Math.max(cap, base))));
  };
  const questGems = () => prestigeGems(QUEST_GEMS);
  function claimQuest(slot) {
    const q = S.quest.list[slot];
    if (!q || q.claimed || q.p < QUESTS[q.i].n) return null;
    q.claimed = true;
    S.questsDone++;
    const r = { gems: questGems(), coins: Math.max(500, D.rewardBase * 300) };
    S.gems += r.gems; S.gemsTotal += r.gems;
    addCoins(r.coins);
    // all three done: a guaranteed Epic or better on top
    if (!S.quest.bonus && S.quest.list.every(x => x.claimed)) { S.quest.bonus = true; r.bonus = grantTool(3); }
    save();
    emit('quest', r);
    return r;
  }

  // ---------- achievements ----------
  function badgeStat(k) {
    if (k === 'index') return D.index;
    if (k === 'treeIndex') return D.treeIndex;
    if (k === 'yardStage') return D.yard;
    if (k === 'mastered') return D.mastered;
    return S[k] || 0;
  }
  // quiet: award without announcing
  function checkBadges(quiet) {
    let got = 0;
    for (const b of BADGES) {
      if (S.badges[b.id] || badgeStat(b.k) < b.v) continue;
      S.badges[b.id] = 1; got++;
      if (!quiet) emit('badge', b);
    }
    if (got) recalc();
    return got;
  }
  const frenzyState = () => ({ left: frenzyLeft, hold: frenzyHold, rest: frenzyRest });

  // ---------- streak ----------
  // Days in a row you have opened the game. Each is +5% luck, up to +50%; missing a day starts again.
  function touchStreak() {
    const day = today();
    if (S.streak.day === day) return false;
    const gap = S.streak.day ? dayGap(S.streak.day, day) : Infinity;
    S.streak = { n: gap === 1 ? S.streak.n + 1 : 1, day };
    S.bestStreak = Math.max(S.bestStreak, S.streak.n);
    recalc();
    emit('streak', S.streak.n);
    return true;
  }

  // ---------- the Big Nest ----------
  const chestFill = () => U.clamp((clock() - S.chestAt) / (CHEST_FILL * 1000), 0, 1);
  const chestLeft = () => Math.max(0, (S.chestAt + CHEST_FILL * 1000 - clock()) / 1000);
  function openChest() {
    if (chestFill() < 1) return null;
    S.chestAt = clock(); S.chests++;
    const r = { coins: Math.max(1000, D.rewardBase * 900), shards: Math.round(100 * (1 + S.maxLayer) * shardMult()) };
    addCoins(r.coins);
    S.shards += r.shards; S.shardsTotal += r.shards;
    r.tool = grantTool(CHEST_MIN_RARITY);
    save();
    emit('chest', r);
    return r;
  }

  // ---------- the Elder Tree ----------
  const geodeReady = () => !S.geode && !bossOn() && clock() >= S.geodeAt;
  const geodeLeft = () => Math.max(0, (S.geodeAt - clock()) / 1000);
  function summonGeode() {
    if (!geodeReady()) return false;
    // tough enough to take a proper beating whatever your level: ~30 of your swings at a full combo
    const max = Math.max(D.rockHp, D.clickDmg * COMBO_MAX * GEODE_SWINGS);
    S.geode = { max };
    S.hp = max;
    swingsOnRock = 0; endLucky(false); S.special = '';
    emit('geode', true);
    return true;
  }

  // ---------- goals ----------
  // After the hand-written chain the goals are generated forever. Each one is RELATIVE - it counts from the
  // moment it appears - and every kind is a stat that grows at a steady rate with play time (Mine's sim lesson).
  const GEN_GOALS = [
    { k: 'drops', d: t => Math.round(1500 * Math.pow(1.25, t) / 100) * 100, t: n => `Find ${U.count(n)} more axes`, r: () => ({ coins: 0, secs: 300 }) },
    { k: 'epics', d: t => 10 + 5 * t, t: n => `Find ${n} more Epic or better axes`, r: t => ({ gems: 2 + t }) },
    { k: 'shardsTotal', d: t => Math.round(600 * Math.pow(1.3, t) / 50) * 50, t: n => `Collect ${U.count(n)} more sap`, r: () => ({ boost: ['luck', 900] }) },
    { k: 'luckyHit', d: t => 10 + 5 * t, t: n => `Fell ${n} more golden trees`, r: t => ({ gems: 2 + t }) },
    // sized to ~10 minutes of whatever you earn when it appears, so it fits every stage of the game
    { k: 'total', d: () => Math.max(1000, D.goldPerSwing * TAP_REFERENCE * 600), t: n => `Chop ${U.fmt(n)} more wood`, r: () => ({ coins: 0, secs: 600 }) },
    { k: 'clicks', d: t => 2000 + 500 * t, t: n => `Chop ${U.count(n)} more times`, r: () => ({ boost: ['coin', 900] }) },
  ];
  function currentGoal() {
    if (S.goal < GOALS.length) return GOALS[S.goal];
    const i = S.goal - GOALS.length, tier = Math.floor(i / GEN_GOALS.length), g = GEN_GOALS[i % GEN_GOALS.length];
    // baseline and target are fixed the first time this goal is looked at
    if (S.goalBaseFor !== S.goal) { S.goalBaseFor = S.goal; S.goalBase = S[g.k] || 0; S.goalN = g.d(tier); }
    const n = S.goalN;
    return { t: g.t(n), k: g.k, n, base: S.goalBase, r: g.r(tier) };
  }
  function goalProgress() {
    const g = currentGoal();
    const raw = g.k === 'index' ? D.index : g.k === 'mastered' ? D.mastered : S[g.k];
    const v = raw - (g.base || 0);
    return { g, v: Math.max(0, Math.min(v, g.n)), done: v >= g.n };
  }
  function goalReward(g) {
    if (g.r.boost) return { boost: g.r.boost };
    if (g.r.gems) return { gems: g.r.gems };
    return { coins: Math.max(g.r.coins, D.rewardBase * (g.r.secs || 45)) };
  }
  function claimGoal() {
    const p = goalProgress();
    if (!p.done) return null;
    const r = goalReward(p.g);
    if (r.boost) addBoost(r.boost[0], r.boost[1]);
    else if (r.gems) { S.gems += r.gems; S.gemsTotal += r.gems; }
    else addCoins(r.coins);
    S.goal++;
    emit('goal', r);
    return r;
  }

  function addBoost(type, secs) {
    S.boosts[type] = Math.min(BOOST_CAP, S.boosts[type] + secs);
    recalc();
    emit('boost', type);
  }

  // ---------- daily comeback chain ----------
  // Keyed on the player's own local date, so "tomorrow" means what they expect.
  function today() {
    const d = new Date(clock());
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayGap(from, to) {
    const a = Date.parse(from + 'T00:00:00'), b = Date.parse(to + 'T00:00:00');
    return (isNaN(a) || isNaN(b)) ? Infinity : Math.round((b - a) / 86400000);
  }
  function dailyReady() { return !S.dailyAt || dayGap(S.dailyAt, today()) >= 1; }
  // Next day in the chain: +1 if they came back the very next day, otherwise the streak is broken.
  function dailyNextDay() {
    if (!S.dailyAt) return 1;
    const gap = dayGap(S.dailyAt, today());
    if (gap !== 1) return 1;
    return S.dailyDay >= DAILY.length ? 1 : S.dailyDay + 1;
  }
  function dailyReward(day) {
    const d = DAILY[day - 1];
    const out = { day, kept: !!d.boost };
    if (d.boost) out.boost = d.boost;
    if (d.secs) out.coins = Math.max(d.min || 0, D.rewardBase * d.secs);
    if (d.tool) out.tool = d.tool;
    return out;
  }
  function claimDaily() {
    if (!dailyReady()) return null;
    const day = dailyNextDay();
    const r = dailyReward(day);
    if (r.coins) addCoins(r.coins);
    if (r.boost) addBoost(r.boost[0], r.boost[1]);
    if (r.tool) r.got = grantTool(r.tool);
    S.dailyDay = day;
    S.dailyAt = today();
    save();
    emit('daily', r);
    return r;
  }
  const hpMax = () => (bossOn() ? E.ev.max : S.geode ? S.geode.max : D.rockHp);

  // ---------- timed events ----------
  function evOn(id) { return !!E.ev && E.ev.id === id; }
  function bossOn() { return evOn('boss'); }
  const eventsOpen = () => (S.drops >= EVENT_UNLOCK_DROPS || S.topLayer >= 1) && S.tut >= EVENT_TUT;
  const gap = g => g[0] + Math.random() * (g[1] - g[0]);
  function tickEvents(dt) {
    if (E.ev) {
      if (playT >= E.ev.until) endEvent(false);
      // the storm: lightning strikes the tree every few seconds, for a dozen of your chops
      else if (E.ev.id === 'storm' && (stormAcc += dt) >= STORM_EVERY) {
        stormAcc = 0;
        swingsOnRock++;
        const full = hpMax(), dmg = D.clickDmg * STORM_HIT;
        emit('lightning');
        const coins = deal(dmg);
        emit('click', { dmg, full, crit: false, coins, auto: true, storm: true, combo: D.combo, comboMult: D.comboMult });
      }
    } else if (playT >= E.evAt && eventsOpen() && !S.geode) {
      const pool = EVENTS.filter(e => e.id !== E.last);
      startEvent(pool[Math.floor(Math.random() * pool.length)].id);
    }
  }
  function startEvent(id) {
    if (E.ev || (id === 'boss' && S.geode)) return false;
    const def = EVENTS.find(e => e.id === id);
    E.ev = { id, def, until: playT + def.secs };
    E.last = id; stormAcc = 0;
    if (id === 'boss') {
      // sized by your damage, not by the tree's rings, so it is always beatable inside its timer
      E.ev.max = Math.max(D.rockHp, D.clickDmg * COMBO_MAX * BOSS_SWINGS);
      S.hp = E.ev.max;
      swingsOnRock = 0; endLucky(false); S.special = '';
    }
    recalc();
    emit('event', { on: true, ev: E.ev });
    return true;
  }
  function endEvent(win) {
    const ev = E.ev; if (!ev) return;
    E.ev = null;
    E.evAt = playT + gap(EVENT_GAP);
    recalc();
    if (ev.id === 'boss') { swingsOnRock = 0; if (!S.geode) S.hp = D.rockHp; }
    emit('event', { on: false, ev, win });
    if (ev.id === 'boss') emit('rock');
  }
  function breakBoss() {
    const results = [];
    for (let i = 0; i < BOSS_DROPS; i++) { const r = rollAtLeast(i === 0 ? 3 : 2); results.push(addTool(r.id, r.mut)); }
    S.drops += BOSS_DROPS;
    S.bossWins++;
    questAdd('boss'); questAdd('rocks');
    recalc();
    const equipped = new Set(D.belt.map(e => e.key));
    results.forEach(r => (r.equipped = equipped.has(r.key)));
    emit('drop', { results, boss: true, geode: true });
    endEvent(true);
  }
  const eventLeft = () => (E.ev ? Math.max(0, E.ev.until - playT) : 0);

  // ---------- video rewards (full-launch build only) ----------
  // The upgrade a free-upgrade video would level: the cheapest one the player can't afford yet (CrazyGames' suggestion
  // for the full launch, 25 Nov 2026). Null when everything open is affordable or maxed. Only the levelled
  // upgrades: a free Axe Rack slot or Buzz Saw (one-off unlocks worth millions or billions) every few minutes would skip
  // whole stretches of the game.
  function videoUpgTarget() {
    let best = null, bc = Infinity;
    for (const u of UPGRADES) {
      if (u.id === 'slots' || u.id === 'auto' || locked(u.id) !== null) continue;
      const c = cost(u.id);
      if (isFinite(c) && c > S.coins && c < bc) { bc = c; best = u.id; }
    }
    return best;
  }
  // How many levels the free-upgrade video gives on that upgrade (VIDEO_UPG_LEVELS, fewer near its max), and what
  // those levels would cost in wood - shown on the card so the player sees what the video is worth.
  function videoUpgLevels(id) {
    const u = upg(id);
    return u ? Math.max(0, Math.min(VIDEO_UPG_LEVELS, u.max - S.up[id])) : 0;
  }
  function videoUpgWorth(id) {
    let w = 0;
    for (let i = 0, n = videoUpgLevels(id); i < n; i++) w += cost(id, S.up[id] + i);
    return w;
  }
  // Whether each optional video reward is on offer right now. They save time; only the free upgrade is permanent
  // power, and it goes to an upgrade the player was working towards anyway.
  function videoReady(kind) {
    const v = S.video, day = today();
    if (kind === 'upgrade') return clock() - (v.upgAt || 0) >= VIDEO_UPG_GAP * 1000 && videoUpgTarget() !== null;
    if (kind === 'boost') return clock() - (v.boostAt || 0) >= VIDEO_BOOST_GAP * 1000;
    if (kind === 'luck') return clock() - (v.luckAt || 0) >= VIDEO_BOOST_GAP * 1000;
    if (kind === 'chest') return v.chestDay !== day && chestFill() < 1;
    if (kind === 'swap') return v.swapDay !== day;
    return false;
  }
  function videoReward(kind, arg) {
    if (!videoReady(kind)) return null;
    if (kind === 'upgrade') {
      // the level shown on the button when it was tapped, if it is still open; otherwise today's target
      const u = arg && upg(arg), id = u && locked(arg) === null && isFinite(cost(arg)) ? arg : videoUpgTarget();
      if (!id) return null;
      const n = videoUpgLevels(id);
      if (!n) return null;
      S.video.upgAt = clock();
      S.up[id] += n;
      recalc();
      save();
      emit('buy', { id, n, free: true });
      return { id, level: S.up[id], n };
    }
    if (kind === 'boost') { S.video.boostAt = clock(); addBoost('coin', VIDEO_BOOST_SECS); save(); return { boost: ['coin', VIDEO_BOOST_SECS] }; }
    if (kind === 'luck') { S.video.luckAt = clock(); addBoost('luck', VIDEO_LUCK_SECS); save(); return { boost: ['luck', VIDEO_LUCK_SECS] }; }
    if (kind === 'chest') { S.video.chestDay = today(); S.chestAt = clock() - CHEST_FILL * 1000; return openChest(); }
    if (kind === 'swap') {
      // swap one quest you have not finished for one that is not already on today's list
      const q = S.quest.list[arg];
      if (!q || q.claimed || q.p >= QUESTS[q.i].n) return null;
      const pool = QUESTS.map((_, i) => i).filter(i => !S.quest.list.some(x => x.i === i));
      if (!pool.length) return null;
      S.video.swapDay = today();
      S.quest.list[arg] = { i: pool[Math.floor(Math.random() * pool.length)], p: 0, claimed: false };
      save();
      emit('quests');
      return { quest: S.quest.list[arg] };
    }
    return null;
  }

  // ---------- the Lucky Wheel (from Mine) ----------
  const wheelOpen = () => S.topLayer >= 1 || S.drops >= WHEEL_OPEN_DROPS;
  const wheelReady = () => wheelOpen() && S.wheelDay !== today();
  // the prize is decided and paid when you press Spin, so a reload mid-spin cannot reroll it
  function spinWheel() {
    if (!wheelReady()) return null;
    S.wheelDay = today(); S.wheelSpins++;
    let r = Math.random() * WHEEL.reduce((a, w) => a + w.w, 0), i = 0;
    for (; i < WHEEL.length - 1; i++) { r -= WHEEL[i].w; if (r < 0) break; }
    const p = WHEEL[i], out = {};
    if (p.k === 'coins') { out.coins = Math.max(500, D.rewardBase * p.secs); addCoins(out.coins); }
    if (p.k === 'boost') { out.boost = p.b; addBoost(p.b[0], p.b[1]); }
    if (p.k === 'shards') { out.shards = Math.round(p.n * (S.maxLayer + 1) * shardMult()); S.shards += out.shards; S.shardsTotal += out.shards; }
    if (p.k === 'gems') { out.gems = prestigeGems(p.g); S.gems += out.gems; S.gemsTotal += out.gems; }
    if (p.k === 'nest') { out.nest = true; S.chestAt = Math.min(S.chestAt, clock() - CHEST_FILL * 1000); }
    if (p.k === 'tool') out.tool = grantTool(p.r);
    save();
    emit('wheel', { i, p, out });
    return { i, p, out };
  }

  // ---------- persistence ----------
  function save() {
    S.last = clock();
    Store.set(SAVE_KEY, JSON.stringify(S));
  }
  function load() {
    S = fresh();
    freshSave = true;
    try {
      const raw = Store.get(SAVE_KEY);
      if (raw) {
        freshSave = false;
        const d = JSON.parse(raw);
        S = Object.assign(fresh(), d);
        S.up = Object.assign(fresh().up, d.up || {});
        S.boosts = Object.assign(fresh().boosts, d.boosts || {});
        S.gup = Object.assign(freshGup(), d.gup || {});
        S.quest = Object.assign(fresh().quest, d.quest || {});
        S.streak = Object.assign(fresh().streak, d.streak || {});
        S.video = Object.assign(fresh().video, d.video || {});
        S.geode = d.geode && d.geode.max > 0 ? { max: d.geode.max } : null;
        S.badges = d.badges && typeof d.badges === 'object' ? d.badges : {};
        // the Tree Index: only real forests and kinds
        const tf = {};
        if (d.treesFound && typeof d.treesFound === 'object') for (const k in d.treesFound) { const [l, kind] = k.split('_'); if (LAYERS[+l] && TREE_KINDS.some(x => x.k === kind) && d.treesFound[k] > 0) tf[k] = Math.floor(d.treesFound[k]); }
        S.treesFound = tf;
        if (!SPECIALS.some(x => x.id === S.special)) S.special = '';
        if (!Array.isArray(S.quest.list)) S.quest.list = [];
        S.quest.list = S.quest.list.filter(q => q && QUESTS[q.i]);
        S.rockLv = LAYERS.map((_, i) => (Array.isArray(d.rockLv) && d.rockLv[i] > 0 ? Math.floor(d.rockLv[i]) : 0));
      }
    } catch (e) { S = fresh(); }
    // A corrupt, hand-edited or out-of-date save must not white-screen the game: throw away any
    // axe entry that does not map to a real axe, mutation and positive count.
    const clean = {};
    for (const k in S.tools) {
      const [id, mut] = String(k).split('_').map(Number);
      const n = S.tools[k];
      if (Number.isInteger(id) && id >= 0 && id < TOOLS.length &&
          Number.isInteger(mut) && mut >= 0 && mut < MUTS.length &&
          Number.isFinite(n) && n > 0) clean[k] = Math.floor(n);
    }
    S.tools = clean;
    S.maxLayer = U.clamp(S.maxLayer | 0, 0, LAYERS.length - 1);
    S.layer = U.clamp(S.layer | 0, 0, S.maxLayer);
    ensureQuests();
    touchStreak();
    recalc();
    checkBadges(true);
    const top = S.geode ? S.geode.max : D.rockHp;
    if (!(S.hp > 0) || S.hp > top) S.hp = top;
    const away = (clock() - S.last) / 1000;
    const cap = OFFLINE_CAP + S.gup.goff * 2 * 3600, rate = OFFLINE_RATE + 0.05 * S.gup.goff;
    if (away > 60) pendingOffline = bulk(Math.min(away, cap), rate, true);
    if (pendingOffline) { pendingOffline.secs = away; pendingOffline.cap = cap; }
  }
  function takeOffline() { const o = pendingOffline; pendingOffline = null; return o; }
  // (everything that lives outside the save goes too: a combo or a golden tree's timer carried over from before)
  function reset() {
    S = fresh(); frenzyLeft = frenzyHold = frenzyRest = 0; E.ev = null; E.evAt = EVENT_FIRST; playT = stormAcc = 0; yardSeen = -1;
    autoAcc = luckyLeft = comboLeft = swingsOnRock = questAcc = badgeAcc = 0; D.combo = 0; D.comboMult = 1;
    recalc(); save();
  }

  // How far a save has come - Replants first, then depth, then wood, then taps - to choose between two saves of
  // the same player (the real one and a session that had to start without it).
  const progressOf = d => [d.rebirths || 0, d.gemsTotal || 0, d.topLayer || 0, d.total || 0, d.clicks || 0];
  function remoteIsFurther(raw) {
    try {
      const a = progressOf(JSON.parse(raw)), b = progressOf(S);
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
    } catch (e) { /* unreadable: not further */ }
    return false;
  }

  return {
    saveKey: SAVE_KEY, remoteIsFurther, gemMult, gemAt,
    get S() { return S; }, D, on, load, save, reset, tick, hold, click, buy, cost, bulkCost, upg, bestBuy,
    setLayer, unlockNext, rebirth, locked, currentGoal, goalProgress, goalReward, claimGoal,
    addBoost, addCoins, takeOffline, swingValue, levelFor, isUltra, rarOf, layerOf,
    dailyReady, dailyNextDay, dailyReward, claimDaily, get isNewSave() { return freshSave; },
    recalc, rockHp, gemsFor, pendingGems, nextGemAt, gemUp, gemCost, buyGem, gemShopOpen, shardValue, craftCost, craft,
    ensureQuests, claimQuest, questGems, isLuckyLayer, luckyLayer,
    videoReady, videoReward, videoUpgTarget, videoUpgLevels, videoUpgWorth, wheelOpen, wheelReady, spinWheel, touchStreak, chestFill, chestLeft, openChest, geodeReady, geodeLeft, summonGeode, setClock: f => { clock = f; },
    hpMax, yardStage, get E() { return E; }, get playT() { return playT; }, evOn, bossOn, eventsOpen, startEvent, endEvent, eventLeft, frenzyState, badgeStat, checkBadges, grantTool, luckyLeftSecs, nextLevelAt, toolPower, baseOdds, rollWeights, setKey, setProgress,
  };
})();

;
// ---- js/fx.js ----
// Canvas overlay for floating numbers and particles (cheaper than DOM nodes at high click rates).

const Fx = (() => {
  let MAX = 260;
  let cv, c, W = 0, H = 0, dpr = 1, rem = 16;
  // drawn: something is on the canvas from the last frame. lite: a slow phone - half the particles.
  let drawn = false, lite = false;
  const P = [];

  function init(canvas) {
    cv = canvas; c = cv.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(cv.parentElement);
  }
  function resize() {
    const r = cv.parentElement.getBoundingClientRect();
    // a slow phone draws the particles at 1x: a 2x full-screen canvas is four times the pixels to clear and upload
    dpr = lite ? 1 : Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }
  function push(p) { if (P.length >= MAX) P.shift(); P.push(p); }
  const fewer = n => (lite ? Math.ceil(n / 2) : n);
  function setLite(on) { lite = !!on; MAX = lite ? 120 : 260; if (cv) { resize(); drawn = true; } bitmaps.clear(); }

  // Each number is drawn once, outlined, into a small bitmap and then only copied every frame: stroking and filling
  // the text on every frame was the single biggest cost of hard tapping on a slow phone (19 fps at 4x slowdown, 30
  // without the numbers). Recent strings are kept, since the same "+1.3K" comes up again and again.
  const bitmaps = new Map();
  function bitmap(str, color, size) {
    const key = str + '|' + color + '|' + size + '|' + dpr;
    let b = bitmaps.get(key);
    if (b) { bitmaps.delete(key); bitmaps.set(key, b); return b; }
    const cnv = document.createElement('canvas'), x = cnv.getContext('2d'), font = `700 ${size}px Fredoka, sans-serif`;
    x.font = font;
    const pad = size * 0.3, w = Math.ceil(x.measureText(str).width + pad * 2), h = Math.ceil(size * 1.5);
    cnv.width = Math.ceil(w * dpr); cnv.height = Math.ceil(h * dpr);
    x.scale(dpr, dpr); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = size * 0.28; x.strokeStyle = '#14122e'; x.strokeText(str, w / 2, h / 2);
    x.fillStyle = color; x.fillText(str, w / 2, h / 2);
    b = { cnv, w, h };
    bitmaps.set(key, b);
    if (bitmaps.size > 80) bitmaps.delete(bitmaps.keys().next().value);
    return b;
  }
  function text(x, y, str, color, size) {
    const s = Math.round((size || 1.5) * rem);
    push({ k: 0, x, y, vx: U.rand(-2.5, 2.5) * rem, vy: -9 * rem, life: 0, max: 0.85, b: bitmap(str, color, s) });
  }
  function burst(x, y, n, colors, power) {
    n = fewer(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = U.rand(0.35, 1) * (power || 22) * rem;
      push({ k: 1, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 8 * rem, life: 0, max: U.rand(0.5, 0.95), color: colors[i % colors.length], size: U.rand(0.35, 0.9) * rem, rot: Math.random() * 6, vr: U.rand(-9, 9) });
    }
  }
  function sparks(x, y, n, color) {
    n = fewer(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = U.rand(4, 16) * rem;
      push({ k: 2, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: U.rand(0.35, 0.8), color, size: U.rand(0.25, 0.6) * rem });
    }
  }

  // Wood chips: small outlined slivers thrown out of the notch. dir -1 = back towards the axe, 1 = away, 0 = both.
  function chips(x, y, n, colors, dir) {
    n = fewer(n);
    for (let i = 0; i < n; i++) {
      const side = dir || (Math.random() < 0.5 ? -1 : 1);
      const a = -Math.PI / 2 + side * U.rand(0.35, 1.35), sp = U.rand(10, 24) * rem;
      push({ k: 3, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: U.rand(0.45, 0.8), color: colors[i % colors.length], size: U.rand(0.22, 0.42) * rem, rot: Math.random() * 6, vr: U.rand(-16, 16) });
    }
  }
  // Leaves: they float down, swaying, instead of falling like chips.
  function leaves(x, y, n, colors) {
    n = fewer(n);
    for (let i = 0; i < n; i++) {
      push({ k: 4, x: x + U.rand(-1.5, 1.5) * rem, y, vx: U.rand(-4, 4) * rem, vy: U.rand(-3, 1) * rem, life: 0, max: U.rand(1.1, 1.8), color: colors[i % colors.length], size: U.rand(0.45, 0.7) * rem, rot: Math.random() * 6, ph: Math.random() * 6 });
    }
  }
  // Dust: soft puffs along the ground where a tree lands, spread over `w` pixels.
  function dust(x, y, n, w) {
    n = fewer(n);
    for (let i = 0; i < n; i++) {
      push({ k: 5, x: x + U.rand(-0.5, 0.5) * (w || 4 * rem), y: y - U.rand(0, 0.6) * rem, vx: U.rand(-5, 5) * rem, vy: -U.rand(0.5, 2.5) * rem, life: 0, max: U.rand(0.5, 0.9), color: '#f4ecd8', size: U.rand(0.8, 1.6) * rem });
    }
  }

  function frame(dt) {
    // Most frames have nothing flying. Clearing and re-uploading a full-screen canvas anyway cost a slow phone
    // a large slice of every frame, so an empty canvas is cleared once and then left alone.
    if (!P.length) {
      if (drawn) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); drawn = false; }
      return;
    }
    drawn = true;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life += dt;
      if (p.life >= p.max) { P.splice(i, 1); continue; }
      const t = p.life / p.max;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.k === 0) {
        p.vy *= Math.pow(0.04, dt);
        const k = t < 0.12 ? 0.6 + t * 5 : 1.2 - Math.min(0.2, (t - 0.12) * 2);
        c.globalAlpha = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1;
        // (the bitmap's middle sits a third of a line above the point, where the old baseline-drawn text sat)
        c.drawImage(p.b.cnv, p.x - p.b.w * k / 2, p.y - p.b.h * k * 0.8, p.b.w * k, p.b.h * k);
      } else if (p.k === 1) {
        p.vy += 60 * rem * dt; p.rot += p.vr * dt;
        c.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillStyle = p.color; c.strokeStyle = '#14122e'; c.lineWidth = rem * 0.12;
        c.beginPath(); c.moveTo(-p.size, -p.size * 0.6); c.lineTo(p.size, -p.size * 0.3); c.lineTo(p.size * 0.2, p.size); c.closePath();
        c.fill(); c.stroke(); c.restore();
      } else if (p.k === 3) {
        p.vy += 70 * rem * dt; p.rot += p.vr * dt; p.vx *= Math.pow(0.5, dt);
        c.globalAlpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
        c.fillStyle = p.color; c.strokeStyle = '#14122e'; c.lineWidth = rem * 0.11;
        c.beginPath(); c.rect(-p.size, -p.size * 0.38, p.size * 2, p.size * 0.76); c.fill(); c.stroke(); c.restore();
      } else if (p.k === 4) {
        // drag holds them to a slow drift; the sway is the leaf rocking side to side as it falls
        p.vy = Math.min(p.vy + 14 * rem * dt, 4.5 * rem); p.vx *= Math.pow(0.3, dt);
        p.x += Math.sin(p.life * 5 + p.ph) * 2.2 * rem * dt;
        c.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot + Math.sin(p.life * 5 + p.ph) * 0.7);
        c.fillStyle = p.color; c.strokeStyle = '#14122e'; c.lineWidth = rem * 0.1;
        c.beginPath(); c.moveTo(-p.size, 0); c.quadraticCurveTo(0, -p.size * 0.75, p.size, 0); c.quadraticCurveTo(0, p.size * 0.75, -p.size, 0); c.fill(); c.stroke(); c.restore();
      } else if (p.k === 5) {
        p.vx *= Math.pow(0.2, dt);
        c.globalAlpha = 0.75 * (1 - t);
        c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, p.size * (0.6 + t * 1.2), 0, Math.PI * 2); c.fill();
      } else {
        p.vx *= Math.pow(0.1, dt); p.vy *= Math.pow(0.1, dt);
        c.globalAlpha = 1 - t;
        c.fillStyle = p.color;
        const s = p.size * (1 - t * 0.5);
        c.beginPath(); c.moveTo(p.x, p.y - s * 2); c.lineTo(p.x + s * 0.5, p.y - s * 0.5); c.lineTo(p.x + s * 2, p.y); c.lineTo(p.x + s * 0.5, p.y + s * 0.5);
        c.lineTo(p.x, p.y + s * 2); c.lineTo(p.x - s * 0.5, p.y + s * 0.5); c.lineTo(p.x - s * 2, p.y); c.lineTo(p.x - s * 0.5, p.y - s * 0.5); c.closePath(); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  return { init, frame, text, burst, sparks, chips, leaves, dust, setLite, get lite() { return lite; } };
})();

;
// ---- js/ui.js ----
// DOM rendering and input. Reads Game.S / Game.D, reacts to Game events.
// Mine Clicker RNG's UI with the rock turned into a tree: the flying axe, the notch, the fall, the stump and the
// regrow are new; the rest keeps Mine's structure (and Mine's internal names - see the top of data.js).

const UI = (() => {
  const $ = id => document.getElementById(id);
  const TABS = [['upg', 'Upgrades', 'up'], ['tools', 'Axes', 'tools'], ['index', 'Index', 'book'], ['quests', 'Daily', 'quest'], ['rebirth', 'Replant', 'rebirth']];
  // Goals and the daily chain grant boosts; nothing sells them. A boost only shows while it is running.
  const BOOSTS = [
    { id: 'coin', n: 'x2 Wood', ico: 'coin' },
    { id: 'luck', n: 'x2 Luck', ico: 'luck' },
    { id: 'auto', n: `x${AUTO_BOOST_MULT} Saw`, ico: 'auto' },
  ];
  const boost = id => BOOSTS.find(b => b.id === id);
  const boostName = id => boost(id).n;
  const el = {};
  const dirty = { belt: true };
  // The axes/index grids are expensive (up to 243 cards), so they are rebuilt only when their
  // structure actually changes; counts and bars are then refreshed in place.
  const toolNodes = new Map();
  let toolSig = '', indexSig = '', toolAcc = 0, lastMastered = -1;
  const shownMastery = new Set();
  const modalQueue = [];
  let lastRings = 0;
  let viewLayer = 0, tab = 'upg', buyMode = 1, idxMut = 0, idxView = 'tools';
  let lastSwingDmg = 0, lastSwingFull = 1, lastLvPop = 0, idxAcc = 0, oneHit = null, lastHpAnim = 0, lastBreakFx = 0, lastLuckyFx = 0, lastBeltSwing = 0, hudAcc = 0, lastCrack = -1, modalOpen = false, started = false, lastAutoFx = 0, lastDropSfx = 0, coachTimer = 0;

  const S = () => Game.S, D = Game.D;
  const toolName = (id, mut) => (mut ? MUTS[mut].n + ' ' : '') + toolDef(id).n;
  const toolImg = (id, mut) => `<img src="${Art.tool(id, mut)}"${mut === 2 ? ' class="rainbow"' : ''} alt="">`;
  const coinIco = () => Art.icon('coin');
  const gemIco = () => Art.icon('gem');
  const shardIco = () => Art.icon('shard');
  const gemTxt = n => U.fmt(n) + (n === 1 ? ' seed' : ' seeds');
  const SPECIAL_COL = { gold: '#ffd23e', crystal: '#ffb52e', fossil: '#d9a066', rainbow: '#ff9de0', ancient: '#dfe6f2' };
  const SPECIAL_ICO = { gold: 'coin', crystal: 'shard', fossil: 'chest', rainbow: 'star', ancient: 'geode' };
  // HUD strings are rebuilt 10x a second; only touch the DOM when they actually change
  function setHTML(node, h) { if (node._h !== h) { node._h = h; node.innerHTML = h; } }

  // ---------------- setup ----------------
  function init() {
    ['stage', 'rock', 'treeArt', 'chopper', 'saw', 'fall', 'domino', 'rockWrap', 'rockZone', 'layerName', 'rockLock', 'hpFill', 'hpText', 'unlockBtn', 'oddsBtn', 'coinsVal', 'coins', 'income',
      'goal', 'boosts', 'chestAd', 'feed', 'belt', 'beltLabel', 'pops', 'flash', 'tabs', 'tabBody', 'modal', 'toasts', 'coach',
      'prevL', 'nextL', 'layerDots', 'btnSound', 'btnSettings', 'coinIco', 'combo', 'luckyBar', 'readyPill',
      'bg', 'sky', 'sun', 'clouds', 'far', 'near', 'ground', 'grass', 'props', 'yard', 'motes', 'evPill', 'bolt'].forEach(k => (el[k] = $(k)));
    el.coinIco.innerHTML = coinIco();
    el.btnSettings.innerHTML = Art.icon('gear');
    el.rockLock.innerHTML = Art.icon('lock');
    el.saw.innerHTML = Art.saw();
    el.bolt.innerHTML = '<svg viewBox="0 0 60 200"><path d="M38 0L14 90L32 92L10 200" fill="none" stroke="#14122e" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/><path d="M38 0L14 90L32 92L10 200" fill="none" stroke="#fff6c4" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
    // the drifting motes are placed and timed once; each forest only changes what they look like (see the CSS)
    el.motes.innerHTML = Array.from({ length: 12 }, (_, i) => `<i style="left:${(i * 8.3 + U.rand(0, 6)).toFixed(1)}%;top:${U.rand(8, 86).toFixed(1)}%;animation-duration:${U.rand(7, 13).toFixed(1)}s;animation-delay:-${U.rand(0, 13).toFixed(1)}s"></i>`).join('');
    el.clouds.innerHTML = '<i></i><i></i><i></i>';
    Fx.init($('fx'));
    viewLayer = S().layer;

    el.tabs.innerHTML = TABS.map(t => `<button class="tab" data-tab="${t[0]}">${Art.icon(t[2])}<span>${t[1]}</span><i class="dot"></i></button>`).join('');
    el.boosts.innerHTML = BOOSTS.map(b => `<div class="boost hidden" data-boost="${b.id}"><span class="b-ico">${Art.icon(b.ico)}</span><span class="b-name">${b.n}</span><span class="b-sub"></span></div>`).join('');

    bind();
    listen();
    Ads.init({
      // break ads wait for the tutorial to finish, for no dialog to be open, and never come while the player is
      // chopping (CrazyGames' clicker guide: the next tap would land on the ad)
      ready: () => S().tut >= TUT_DONE && !modalOpen && performance.now() - lastSwingAt > 700,
      pause: on => { if (on) SDK.gameplayStop(); else if (started && !modalOpen && !hookOpen) SDK.gameplayStart(); },
      mute: on => Sfx.setAdMute(on),
      toast,
      refresh: () => setTab(tab, true),
    });
    renderSound();
    renderLayer();
    setTab('upg', true);
    hud(true);
    coachStep();
    // the backdrop is laid out from where the tree's roots actually are, so it has to follow every resize
    if (window.ResizeObserver) new ResizeObserver(fitScene).observe(el.rockWrap);
    // (the top bar grows a line when the goal's text wraps: the band under it follows)
    // (and an event's bar showing or going: the band starts under it)
    if (window.ResizeObserver) { const ro = new ResizeObserver(fitBands); ro.observe(document.getElementById('topbar')); ro.observe(el.luckyBar); new ResizeObserver(fitTiles).observe(document.getElementById('leftCol')); }
    window.addEventListener('resize', fitScene);
    fitScene();
  }

  const STREAK_SAFE = '#oddsBtn, #prevL, #nextL';
  const STREAK_MS = 450;
  let lastSwingAt = -1e9, swallowUntil = 0;
  // an optional video is offered only once the player knows the game, and only while it can pay out
  // (from the first upgrade bought, as CrazyGames asked on Mine)
  const videoOffer = kind => Ads.canOffer() && (S().tut >= 4 || S().topLayer >= 1) && Game.videoReady(kind);
  const videoIco = () => Art.icon('video');
  function bind() {
    // The entire forest chops - not just the tree's own box. Anything in the stage that is not a real control
    // counts as a swing, so a thumb that lands slightly off the trunk is never lost (Mine's lesson).
    // The forest's name row is drawn in front of the tree, so a tap on it would otherwise be "nothing" to Chrome's touch
    // adjustment, which snaps it onto the nearest control - the goal button right above it. A (no-op) click listener
    // marks the row as tappable, so the touch stays on it and chops like the rest of the forest.
    el.layerName.addEventListener('click', () => {});
    el.stage.addEventListener('pointerdown', e => {
      // Mid-streak, a thumb that drifts onto the small controls around the tree (the odds chip under the HP bar,
      // the biome arrows) is still chopping - Chrome's touch adjustment snaps a near miss onto them.
      const near = e.target.closest(STREAK_SAFE);
      if (near && performance.now() - lastSwingAt < STREAK_MS) { swallowUntil = performance.now() + 600; }
      else if (e.target.closest('button, #panel, #modal, #toasts')) return;
      e.preventDefault();
      lastSwingAt = performance.now();
      rockClick(e.clientX, e.clientY);
    });
    // the click that follows a swallowed press must not reach the button
    el.stage.addEventListener('click', e => {
      if (performance.now() < swallowUntil && e.target.closest(STREAK_SAFE)) { e.stopImmediatePropagation(); e.preventDefault(); swallowUntil = 0; }
    }, true);
    window.addEventListener('keydown', e => {
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
      if (modalOpen) { if (e.key === 'Escape') closeModal(); return; }
      if (e.key === ' ' && !e.repeat) { const r = el.rock.getBoundingClientRect(); rockClick(r.left + r.width * U.rand(0.35, 0.65), r.top + r.height * U.rand(0.3, 0.6)); }
      if (e.key === 'ArrowLeft') moveLayer(-1);
      if (e.key === 'ArrowRight') moveLayer(1);
    });
    ['contextmenu', 'selectstart', 'dragstart'].forEach(n => document.addEventListener(n, e => e.preventDefault()));
    // iOS Safari only lets audio start inside touchend / click, not touchstart (which is when pointerdown fires),
    // so keep offering every kind of gesture until the sound is actually running. Not pointerdown: starting the audio
    // engine there froze the very first chop's frame on a slow phone (the first chop is silent instead).
    const unlockEvents = ['touchend', 'click', 'keydown'];
    const unlockAudio = () => { Sfx.unlock(); if (Sfx.running) unlockEvents.forEach(t => document.removeEventListener(t, unlockAudio, true)); };
    unlockEvents.forEach(t => document.addEventListener(t, unlockAudio, true));
    window.addEventListener('resize', () => coachStep());

    el.prevL.onclick = () => moveLayer(-1);
    el.nextL.onclick = () => moveLayer(1);
    el.unlockBtn.onclick = () => { if (!Game.unlockNext()) { Sfx.play('deny'); wiggle(el.unlockBtn); } };
    el.goal.onclick = () => { if (!Game.claimGoal()) { Sfx.play('deny'); wiggle(el.goal); } };
    el.oddsBtn.onclick = showOdds;
    el.readyPill.onclick = () => {
      if (Game.geodeReady()) { Game.summonGeode(); return; }
      if (Game.chestFill() >= 1) { Game.openChest(); return; }
      if (Game.wheelReady()) showWheel();
    };
    el.btnSettings.onclick = showSettings;
    el.btnSound.onclick = () => { S().muted = !S().muted; Sfx.setMuted(S().muted); renderSound(); Sfx.play('tab'); };
    el.tabs.onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { setTab(b.dataset.tab); Sfx.play('tab'); } };
    el.tabBody.addEventListener('click', onPanelClick);
    // the Big Nest's video, out in the forest: once a day it opens the nest early
    el.chestAd.addEventListener('click', e => { e.stopPropagation(); Ads.watch('chest', () => { if (Game.videoReward('chest')) el.chestAd.classList.add('hidden'); }); });
    el.stage.addEventListener('click', () => { if (started) Ads.firstPlay(); });
    window.addEventListener('keyup', e => { if (e.key === ' ' && started) Ads.firstPlay(); });
  }

  function listen() {
    Game.on('click', ev => {
      lastSwingDmg = ev.dmg; lastSwingFull = ev.full;
      if (ev.auto) autoClickFx(ev);
    });
    Game.on('drop', onDrop);
    Game.on('rock', newRock);
    Game.on('layer', () => { viewLayer = S().layer; renderLayer(); });
    Game.on('unlock', i => {
      Sfx.play('unlock'); flash('#ffffff', 0.7); SDK.happytime();
      toast(`<b>${LAYERS[i].name}</b> unlocked!`);
      // the Deep Woods bonus switches on here: say so the moment it does
      if (i === DEEP_GEM_LAYER) setTimeout(() => toast(`${gemIco()} <b>Deep Woods bonus!</b> A Replant from here pays <b>+${Math.round((DEEP_GEM_BONUS - 1) * 100)}% seeds</b>`), 1400);
      const r = center(el.rock); Fx.sparks(r.x, r.y, 40, '#ffe66d');
      firstVisitHook(true);
    });
    Game.on('buy', () => { Sfx.play('buy'); dirty.belt = true; if (S().tut === 3) { S().tut = 4; coachStep(); } });
    Game.on('goal', r => {
      Sfx.play('goal');
      toast(r.boost ? `Goal done! Free <b>${boostName(r.boost[0])}</b> for ${U.time(r.boost[1])}` : r.gems ? `Goal done! ${gemIco()} <b>+${gemTxt(r.gems)}</b>` : `Goal done! ${coinIco()} <b>+${U.fmt(r.coins)}</b> wood`);
      const g = center(el.goal); Fx.sparks(g.x, g.y, 18, '#ffe66d');
    });
    Game.on('rebirth', r => {
      Sfx.play('rebirth'); flash('#62e36d', 0.9); SDK.happytime();
      toast(`Replant #${r.n}! ${gemIco()} <b>+${gemTxt(r.gems)}</b> - spend them in the seed shop`);
      dirty.belt = true; viewLayer = S().layer; renderLayer(); setTab('upg', true);
    });
    // A golden or special tree is only drawn when the next tree stands up: these events fire while the old tree
    // is falling, and the falling copy has to be the tree you chopped, not the one after it.
    Game.on('lucky', on => {
      el.luckyBar.classList.toggle('hidden', !on && !S().geode);
      queueTree();
      if (!on) return;
      const now = performance.now();
      if (now - lastLuckyFx < 1200) return;      // a golden tree every few fells must not become a strobe
      lastLuckyFx = now;
      setTimeout(() => {
        Sfx.play('star'); flash('#ffd23e', 0.45);
        const r = center(el.treeArt); Fx.sparks(r.x, r.y - r.h * 0.15, 26, '#ffd23e');
      }, 260);
    });
    Game.on('gembuy', () => { Sfx.play('buy'); dirty.belt = true; if (tab === 'rebirth') refreshRebirth(); });
    Game.on('quest', r => {
      Sfx.play('goal');
      toast(`Quest done! ${gemIco()} <b>+${gemTxt(r.gems)}</b> and ${coinIco()} +${U.fmt(r.coins)}`);
      if (r.bonus) setTimeout(() => toast(`All three done! Bonus: ${toolImg(r.bonus.id, r.bonus.mut)} <b>${toolName(r.bonus.id, r.bonus.mut)}</b>`), 700);
      if (tab === 'quests') renderDaily();
    });
    Game.on('quests', () => { if (tab === 'quests') renderDaily(); renderLayer(); });
    Game.on('streak', n => { if (n > 1) toast(`${Art.icon('fire')} <b>${n}-day streak!</b> +${Math.round(STREAK_LUCK * Math.min(n, STREAK_CAP) * 100)}% luck today`); });
    Game.on('chest', r => {
      el.pops.querySelectorAll('.pop').forEach(p => p.remove());     // the egg shows the axe itself
      queueModal(() => showEgg(r));
      if (tab === 'quests') renderDaily();
    });
    Game.on('geode', on => {
      // (not a full renderLayer: when it is felled, the Elder Tree's own fall is still playing)
      shownTree = '';
      if (on) renderTree(); else queueTree();
      el.luckyBar.classList.toggle('hidden', !on);
      if (on) { Sfx.play('unlock'); flash('#62e36d', 0.7); toast(`${Art.icon('geode')} The <b>Elder Tree</b>! Every chop pays x${GEODE_GOLD} wood`); }
      else { shake(); SDK.happytime(); }
      if (tab === 'quests') renderDaily();
    });
    Game.on('frenzy', on => {
      el.stage.classList.toggle('frenzy', on);
      renderDomino();
      if (on) { Sfx.play('unlock'); flash('#ff7a1a', 0.8); shake(); toast(`${Art.icon('domino')} <b>DOMINO!</b> Every tree knocks over the next: double drops and x${FRENZY_LUCK} luck for ${FRENZY_SECS}s`); }
    });
    Game.on('special', id => {
      if (viewLayer !== S().layer) return;
      queueTree();
      setTimeout(() => {
        Sfx.play('star'); flash(SPECIAL_COL[id], 0.4);
        const r = center(el.treeArt); Fx.sparks(r.x, r.y - r.h * 0.15, 18, SPECIAL_COL[id]);
      }, 260);
    });
    Game.on('badge', b => {
      Sfx.play('goal');
      toast(`${Art.icon(b.ico)} Achievement: <b>${b.n}</b> &middot; +${Math.round(BADGE_GOLD * 100)}% wood forever`);
      if (tab === 'index' && idxView === 'badges') renderIndex();
    });
    // the Tree Index: a kind of tree felled in a forest for the first time
    Game.on('tree', r => {
      const k = TREE_KINDS.find(x => x.k === r.kind);
      setTimeout(() => toast(`${Art.icon('book')} Tree Index: <b>${k.n}</b> of the ${LAYERS[r.layer].name} &middot; +${Math.round(TREE_INDEX_BONUS * 100)}% wood forever`), 500);
      if (tab === 'index' && idxView === 'trees') renderIndex();
    });
    // the lumber yard gains a piece: it appears beside the tree with a puff and a sparkle
    Game.on('yard', n => {
      renderYard();
      Sfx.play('unlock'); SDK.happytime();
      toast(`${Art.icon('slots')} Your lumber yard grew: <b>${YARD[n].n}</b>! +${Math.round(YARD_BONUS * 100)}% wood forever`);
      const y = center(el.yard);
      Fx.sparks(y.x, y.y, 30, '#ffe66d'); Fx.dust(y.x, y.t + y.h * 0.9, 10, y.w * 0.6);
      el.yard.animate([{ transform: 'scale(1, .92)' }, { transform: 'scale(1, 1.05)', offset: 0.5 }, { transform: 'none' }], { duration: 400, easing: 'ease-out' });
    });
    Game.on('event', e => {
      const d = e.ev.def;
      el.stage.classList.toggle('storm', e.on && e.ev.id === 'storm');
      el.stage.classList.toggle('goldhour', e.on && e.ev.id === 'golden');
      if (e.ev.id === 'boss') { shownTree = ''; if (e.on) renderTree(); else queueTree(); }
      if (e.on) {
        banner(d.n + '!', d.c);
        if (e.ev.id !== 'boss') setTimeout(() => toast(`${Art.icon(d.ico)} <b>${d.n}</b> &middot; ${d.d}`), 300);
        Sfx.play(e.ev.id === 'storm' ? 'thunder' : 'unlock'); flash(d.c, 0.6);
        if (e.ev.id === 'boss') shake();
      } else if (e.ev.id === 'boss') {
        if (e.win) { setTimeout(() => banner('GIANT OAK FELLED!', '#ffd23e'), 500); SDK.happytime(); }
        else banner('IT GOT AWAY', '#b9d7c2');
      }
    });
    // a storm's strike: a bolt down onto the tree, a white flash and a crack of thunder
    Game.on('lightning', () => {
      if (viewLayer !== S().layer) return;
      Sfx.play('thunder'); flash('#e6ecff', 0.75);
      el.bolt.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.2, offset: 0.3 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 420 });
      const n = notchAt(); Fx.sparks(n.c.x, n.c.t + n.c.h * 0.3, 16, '#fff6c4');
    });
    Game.on('away', res => {
      dirty.belt = true;
      toast(`While you were away: ${coinIco()} <b>+${U.fmt(res.coins)}</b> wood, ${U.fmt(res.broken)} trees`);
    });
  }

  // ---------------- the tree ----------------
  // Where things are on screen, measured just after each frame is painted (when the page is laid out and reading is
  // free) and reused until the next one. A tap updates the page (HP, a new tree) and then asks where the notch is:
  // reading a fresh position there made the browser lay the whole page out mid-tap, and on a slow phone that was most
  // of a tap's cost. Positions only move with a resize or an animation, so a frame-old one is exact enough.
  let rectFrame = 0, rem = 16, primeQueued = false;
  const rects = new Map(), primer = new MessageChannel();
  function rectOf(node) {
    let c = rects.get(node);
    if (!c || c.f !== rectFrame) { c = { f: rectFrame, r: node.getBoundingClientRect() }; rects.set(node, c); }
    return c.r;
  }
  // (a message posted during a frame is handled after that frame's layout and paint)
  primer.port1.onmessage = () => {
    primeQueued = false; rectFrame++;
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    rectOf(el.stage); rectOf(el.treeArt); rectOf(el.rockWrap); rectOf(el.hpText);
  };
  function primeRects() { if (!primeQueued) { primeQueued = true; primer.port2.postMessage(0); } }
  function center(node) {
    const r = rectOf(node), s = rectOf(el.stage);
    return { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top, w: r.width, h: r.height, l: r.left - s.left, t: r.top - s.top };
  }
  // where the axe bites, in stage pixels
  function notchAt() {
    const c = center(el.treeArt);
    return { x: c.l + c.w * Art.NOTCH_AT.x, y: c.t + c.h * Art.NOTCH_AT.y, c };
  }
  const treeKey = () => (Game.bossOn() ? 'B' : S().geode ? 'g' : '') + (S().lucky ? 'L' : S().special);
  let shownTree = '', treeQueued = false;
  function renderTree() {
    treeQueued = false;
    const locked = viewLayer > S().maxLayer, mine = !locked && viewLayer === S().layer;
    const age = S().rockLv[viewLayer] || 0;
    const k = viewLayer + '_' + (mine ? treeKey() : '') + Art.ringBand(age);
    // an older tree is a bigger tree: up to +12% at 100 rings, grown from the roots (the backdrop does not move - see fitScene)
    const sc = locked ? '' : (1 + Math.min(age, ROCK_MAX) / ROCK_MAX * 0.12).toFixed(3);
    if (el.rock.style.scale !== sc) el.rock.style.scale = sc;
    if (k === shownTree) return;
    shownTree = k;
    // (the Giant Oak is drawn as the old Elder look, and the CSS makes it bigger and angrier)
    el.treeArt.innerHTML = Art.tree(viewLayer, mine ? S().special : '', mine && S().lucky, mine && (!!S().geode || Game.bossOn()), age);
    fallPic();
    el.rock.classList.toggle('boss', mine && Game.bossOn());
    el.rock.classList.toggle('lucky', mine && S().lucky);
    el.rock.classList.toggle('geode', mine && !!S().geode);
    el.rock.dataset.ck = 0; lastCrack = -1;
  }
  // redrawn after the event that changed it has finished - by then the fall has copied the old tree
  function queueTree() { if (!treeQueued) { treeQueued = true; queueMicrotask(renderTree); } }

  // The tree squashes away from the axe and its crown springs back.
  function wobble(strong) {
    if (S().vibe === false) return;   // (part of 'Vibration' too: off means nothing on screen shakes)
    const k = strong ? 1.7 : 1;
    el.treeArt.animate([
      { transform: 'none' },
      { transform: `skewX(${2.4 * k}deg) scale(${1 + 0.015 * k}, ${1 - 0.02 * k})`, offset: 0.25 },
      { transform: `skewX(${-1.4 * k}deg)`, offset: 0.6 },
      { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  }
  function wiggle(node) { node.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-.4rem)' }, { transform: 'translateX(.4rem)' }, { transform: 'translateX(0)' }], { duration: 180 }); }

  function rockClick(cx, cy) {
    if (modalOpen) return;
    if (!started) { started = true; SDK.gameplayStart(); }
    if (viewLayer !== S().layer) { Sfx.play('deny'); wiggle(el.rockLock); return; }
    const ev = Game.click(false);
    if (!ev) return;
    if (S().tut === 0) { S().tut = 1; coachStep(); }
    const s = rectOf(el.stage);
    clickFx(ev, cx - s.left, cy - s.top);
  }
  // Every swing - yours or an auto one - makes the whole rack swing with you.
  const SWING_FRAMES = [{ transform: 'rotate(-36deg)' }, { transform: 'rotate(-44deg)', offset: .25 },
    { transform: 'rotate(10deg)', offset: .55 }, { transform: 'rotate(-36deg)' }];
  function swingBelt() {
    const now = performance.now();
    if (now - lastBeltSwing < 95) return;      // at high tap rates one animation per ~10th of a second is plenty
    lastBeltSwing = now;
    el.belt.querySelectorAll('.bswing').forEach((n, i) => {
      n.animate(SWING_FRAMES, { duration: 300, delay: i * 20, easing: 'cubic-bezier(.4,0,.5,1)' });
    });
  }
  // Your best axe flies in from the left and bites the notch: cocked back at rest, it reaches the trunk at 22% of
  // the swing (60 ms) - the chips burst on that frame, not on the tap.
  const CHOP_FRAMES = [{ transform: 'rotate(-38deg)' }, { transform: 'rotate(30deg)', offset: 0.22, easing: 'ease-out' },
    { transform: 'rotate(24deg)', offset: 0.38 }, { transform: 'rotate(-38deg)' }];
  let lastChop = 0;
  function chop() {
    const now = performance.now();
    if (now - lastChop < 70) return false;
    lastChop = now;
    el.chopper.animate(CHOP_FRAMES, { duration: 270, easing: 'cubic-bezier(.3,0,.4,1)' });
    return true;
  }
  function chips(strong, small) {
    const n = notchAt(), t = LAYERS[viewLayer].tree;
    Fx.chips(n.x + n.c.w * 0.03, n.y - n.c.h * 0.01, small ? 2 : strong ? 7 : 4, [t.wood, t.bark, t.wood], -1);
    if (!small && Math.random() < 0.45) Fx.leaves(n.c.x + U.rand(-0.25, 0.25) * n.c.w, n.c.t + n.c.h * U.rand(0.2, 0.45), strong ? 3 : 1, [t.leaf, t.leaf3]);
  }

  function clickFx(ev, x, y) {
    swingBelt();
    const size = ev.crit ? 2.3 : ev.auto ? 1.1 : 1.55;
    const col = ev.crit ? '#ff5d5d' : ev.auto ? '#ffe8a8' : '#ffffff';
    // on a slow phone the rack's own chops skip their number - your taps keep theirs
    if (!(ev.auto && !ev.crit && Fx.lite)) Fx.text(x + U.rand(-10, 10), y - 12, (ev.crit ? 'CRIT ' : '+') + U.fmt(ev.coins), col, size);
    if (ev.crit) { Sfx.play('crit'); } else Sfx.play('chop');
    if (!ev.auto && chop()) setTimeout(() => { chips(ev.crit); wobble(ev.crit); if (ev.crit) { const n = notchAt(); Fx.sparks(n.x, n.y, 8, '#ffd23e'); } }, 60);
    else { chips(ev.crit, ev.auto); wobble(ev.crit); }
  }
  function autoClickFx(ev) {
    const now = performance.now();
    if (now - lastAutoFx < 170 || viewLayer !== S().layer) return;
    lastAutoFx = now;
    const n = notchAt();
    // the share of the passive chops that are the saw's throw sawdust off its blade, the rest chip the notch
    if (D.autoRate > 0 && rectOf(el.saw).width > 0 && Math.random() < D.autoRate / D.passiveRate) {
      const s = center(el.saw), t = LAYERS[viewLayer].tree;
      Fx.chips(s.l + s.w * 0.06, s.t + s.h * 0.5, 3, [t.wood, '#f4ecd8'], 1);
      Sfx.play('saw');
      if (!(Fx.lite && !ev.crit)) Fx.text(s.l + s.w * 0.26 + U.rand(-6, 6), s.t, (ev.crit ? 'CRIT ' : '+') + U.fmt(ev.coins), ev.crit ? '#ff5d5d' : '#ffe8a8', ev.crit ? 2 : 1.05);
      swingBelt();
      return;
    }
    clickFx(ev, n.x + U.rand(0.05, 0.35) * n.c.w, n.y - U.rand(0.05, 0.25) * n.c.h);
  }

  function onDrop({ results, lucky, granted, crafted, leveled, rockLv, maxed, special, bonusShards, geode, boss }) {
    const now0 = performance.now();
    // the age of the tree that just came down (a quick fell has already made the next one a ring older)
    const fallen = geode ? 0 : leveled ? rockLv - 1 : S().rockLv[S().layer];
    const full = !granted && viewLayer === S().layer && (hpBreak(now0), fell(geode, fallen));
    if (leveled && S().tut === 4) { S().tut = 5; coachStep(); }
    if (maxed) {
      Sfx.play('unlock'); flash('#8dff9a', 0.6);
      toast(`${Art.icon('up')} <b>${ROCK_MAX} rings - MAX!</b> Every chop now pays its full damage in wood`);
    }
    // (a full fall already says the tree's age on its stump; this is for the fast fells that skip it)
    if (leveled && !full && viewLayer === S().layer && now0 - lastLvPop > 450) {
      // the tree got older: say so where the player is looking, but not on every tree of a fast climb
      lastLvPop = now0;
      const hb = center(el.hpText);
      Fx.text(hb.x + hb.w * 0.34, hb.y - 6, maxed ? 'MAX AGE!' : rockLv + ' RINGS', maxed ? '#ffe14a' : '#8dff9a', maxed ? 1.5 : 1.15);
    }
    if (crafted) { const r = results[0]; toast(`${shardIco()} Crafted ${toolImg(r.id, r.mut)} <b>${toolName(r.id, r.mut)}</b>`); }
    if (special) {
      if (special === 'crystal') toast(`${shardIco()} Amber tree! <b>+${U.fmt(bonusShards)} sap</b>`);
      if (special === 'fossil' && results[0]) toast(`${Art.icon('chest')} The nest held ${toolImg(results[0].id, results[0].mut)} <b>${toolName(results[0].id, results[0].mut)}</b>`);
    }
    if (lucky) { Sfx.play('goal'); flash('#ffd23e', 0.6); }
    dirty.belt = true;
    const shown = viewLayer === S().layer;
    const r0 = center(el.rockWrap), at = cardSpot(results.some(r => r.big));
    const top = results.reduce((a, r) => Math.max(a, r.rar), 0);
    const big = results.some(r => r.big);
    // at the fell-rate cap, common jingles would play twice a second - keep those for the better finds
    if (top >= 2 || big || now0 - lastDropSfx > 900) { lastDropSfx = now0; setTimeout(() => Sfx.play('drop', top), 120); }
    // Once trees fall twice a second a card for every common duplicate just covers the tree and makes the
    // genuinely rare finds land softer. After the opening stretch, only notable drops get a reveal.
    results.forEach((r, i) => {
      const notable = r.isNew || r.forged || r.rar >= 2 || r.mut > 0;
      // a big find owns the stage while it is up: small finds after it go to the side feed instead
      const bigUp = !r.big && el.pops.querySelector('.pop.big');
      if (shown && !bigUp && (notable || S().drops <= 20)) pop(r, i, results.length, at);
      if (r.rar >= 2 || r.mut || r.isNew) feed(r);
      // the reveal card already says "Lv 2!", so only notable forges get a toast
      if (r.forged) { Sfx.play('star'); if (r.level >= 5 || r.rar >= 3 || r.mut) toast(`${toolImg(r.id, r.mut)} ${toolName(r.id, r.mut)} forged to <b>Lv ${r.level}</b> - x2 power`); }
    });
    if (big) {
      const col = RARITY[top].c;
      flash(col, top >= 4 ? 0.85 : 0.5);
      Fx.sparks(r0.x, r0.y, top >= 4 ? 60 : 28, col);
      if (top >= 4) { shake(); SDK.happytime(); }
      if (top >= 4 && !boss) banner('TIMBER!', col);
    }
    if (S().tut === 1) { S().tut = 2; coachStep(); }
  }

  // ---------------- TIMBER: the fall ----------------
  // The tree in the game state is already the next one, at full HP, the moment the last one breaks - so the fall
  // is played on a copy laid over it, and nothing here ever holds up a tap. A fast player fells several trees a
  // second, so a full fall only plays when the last one is out of the way; otherwise the tree is "chopped
  // through" (Mine's rule: at that rate full effects are a strobe, not feedback).
  const FALL_MS = 520, REGROW_MS = 400;
  let lastFall = -1e9, regrowTimer = 0, fallNode = null;
  // The falling top is one picture of the tree's top half, made when the tree is drawn (so it is decoded before its
  // first fall) and kept for every tree that looks the same. Copying the whole drawing on every fall cost a slow phone
  // a style pass over hundreds of shapes. The picture hides what the page's CSS hides on a falling copy.
  const fallPics = new Map();
  function fallPic() {
    let p = fallPics.get(shownTree);
    if (!p) {
      const svg = el.treeArt.firstElementChild;
      if (!svg) return null;
      // (10 units of margin all round, so a crown's outline at the very edge is not clipped - the CSS sets it back)
      const src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.outerHTML.replace('viewBox="0 0 240 320"', 'viewBox="-10 -10 260 340"')
        .replace('class="tree-svg">', 'class="tree-svg"><style>.t-base,.t-notch,.nk,.t-cut,svg>ellipse{display:none}</style>'));
      if (fallPics.size > 60) fallPics.clear();
      p = new Image(); p.src = src; p.decode().catch(() => {});
      fallPics.set(shownTree, p);
    }
    return p;
  }
  // returns whether the full fall played
  function fell(elder, rings) {
    const now = performance.now();
    if (now - lastFall < (Fx.lite ? 1100 : 720) || calm) { chopThrough(); return false; }
    lastFall = now;
    const pic = fallPic();
    if (!pic) return false;
    if (fallNode) fallNode.remove();
    const f = document.createElement('div');
    f.className = 'falling' + (elder ? ' elder' : '');
    const img = new Image(); img.alt = ''; img.src = pic.src;
    f.appendChild(img);
    el.fall.appendChild(f);
    fallNode = f;
    const h = Art.HINGE;
    f.style.transformOrigin = `${(h.x * 100).toFixed(1)}% ${(h.y * 100).toFixed(1)}%`;
    Sfx.play('crack');
    setTimeout(() => Sfx.play('creak'), 60);
    // a lean, then gravity takes it (ease-in), a bounce off the ground, and it fades where it lies
    const T = FALL_MS + 260;
    const a = f.animate([
      { transform: 'rotate(0deg)', opacity: 1 },
      { transform: 'rotate(5deg)', opacity: 1, offset: 0.1, easing: 'cubic-bezier(.45,0,.95,.55)' },
      { transform: 'rotate(86deg)', opacity: 1, offset: FALL_MS / T, easing: 'ease-out' },
      { transform: 'rotate(80deg)', opacity: 1, offset: (FALL_MS + 80) / T, easing: 'ease-in' },
      { transform: 'rotate(85deg)', opacity: 1, offset: (FALL_MS + 150) / T },
      { transform: 'rotate(85deg) translateY(1.5%)', opacity: 0 }], { duration: T });
    a.onfinish = () => { f.remove(); if (fallNode === f) fallNode = null; };
    // a Domino knocks the tree behind over too
    if (D.frenzy) dominoFall();
    // the stump shows its rings while the top goes over, then the next tree springs up out of it
    el.treeArt.classList.add('stumped');
    clearTimeout(regrowTimer);
    regrowTimer = setTimeout(regrow, REGROW_MS);
    setTimeout(() => thud(elder), FALL_MS);
    // the stump says how old the tree was: "37 RINGS" (one label at a time: one-shot chopping stacked them up)
    const tNow = performance.now();
    if (rings > 0 && tNow - lastRings > 900 && (lastRings = tNow)) setTimeout(() => { const n = notchAt(); Fx.text(n.x + n.c.w * 0.12, n.y - n.c.h * 0.02, rings + (rings === 1 ? ' RING' : ' RINGS'), rings >= ROCK_MAX ? '#ffe14a' : '#f2d08f', 1.05); }, 120);
    return true;
  }
  function regrow() {
    el.treeArt.classList.remove('stumped');
    renderTree();
    el.treeArt.animate([
      { transform: 'scale(.25, .1)', opacity: 0.4 },
      { transform: 'scale(1.06, 1.08)', opacity: 1, offset: 0.6 },
      { transform: 'scale(.98, .97)', offset: 0.82 },
      { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  // where the crown lands, then the ground shakes
  function thud(elder) {
    const c = center(el.treeArt), gy = c.t + c.h * Art.GROUND_AT, t = LAYERS[viewLayer].tree;
    const x = c.l + c.w * 1.05;
    Sfx.play('thud');
    Fx.dust(x, gy, elder ? 14 : 8, c.w);
    Fx.leaves(x, gy - c.h * 0.12, elder ? 14 : 7, [t.leaf, t.leaf2, t.leaf3]);
    Fx.chips(c.l + c.w * 0.62, gy - c.h * 0.05, 4, [t.wood, t.bark], 1);
    if (elder || Math.random() < 0.5) shake(elder ? 1 : 0.35);
    if (navigator.vibrate && S().vibe !== false) { try { navigator.vibrate(elder ? 60 : 18); } catch (e) { /* not allowed */ } }
  }
  function chopThrough() {
    clearTimeout(regrowTimer);
    el.treeArt.classList.remove('stumped');
    renderTree();
    const now = performance.now();
    if (now - lastBreakFx > 110) {
      lastBreakFx = now;
      Sfx.play('crack');
      const n = notchAt(), t = LAYERS[viewLayer].tree;
      Fx.chips(n.x + n.c.w * 0.1, n.y, 6, [t.wood, t.bark], 0);
      if (S().vibe !== false) el.treeArt.animate([
        { transform: 'scale(1.06, .9)', offset: 0 },
        { transform: 'scale(.97, 1.04)', offset: 0.5 },
        { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
  }
  // The row of trees behind the hero tree while a Domino runs: each fall knocks the nearest one over, and a new
  // one grows in its place.
  function renderDomino() {
    const on = D.frenzy && viewLayer === S().layer;
    el.domino.classList.toggle('on', on);
    el.domino.innerHTML = on ? `<div class="dm d1">${Art.tree(viewLayer)}</div><div class="dm d2">${Art.tree(viewLayer)}</div>` : '';
  }
  let lastDomino = 0;
  function dominoFall() {
    const d = el.domino.querySelector('.d1');
    const now = performance.now();
    if (!d || now - lastDomino < 500) return;
    lastDomino = now;
    d.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(0)', offset: 0.35 }, { transform: 'rotate(80deg)', opacity: 1, offset: 0.85 }, { transform: 'rotate(84deg)', opacity: 0 }],
      { duration: 820, easing: 'cubic-bezier(.5,0,.9,.5)' });
    setTimeout(() => { if (d.isConnected) d.animate([{ transform: 'scale(.2, .1)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' }); }, 840);
  }

  // A tree that dies in one swing never shows on the bar at all - it refills in the same instant it empties.
  // So a fell drains the bar and refills it on its own clock, and a one-swing fell says so outright.
  function hpBreak(now) {
    const full = lastSwingFull;
    if (lastSwingDmg >= full) oneHit = { until: now + 700, x: lastSwingDmg / full };
    if (now - lastHpAnim < 120) return;
    lastHpAnim = now;
    // transform, not width: a width animation re-laid-out and repainted the stage on every break
    el.hpFill.animate([{ transform: el.hpFill.style.transform || 'none' }, { transform: 'scaleX(0)', offset: 0.4 },
      { transform: 'scaleX(0)', offset: 0.55 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  }
  function newRock() {
    if (viewLayer !== S().layer) return;
    el.rock.dataset.ck = 0; lastCrack = -1;
    if (!el.treeArt.classList.contains('stumped')) renderTree();
  }

  // Cards go up beside the crown, on the axe's side, never over the tree: the tree falls the other way, and the
  // fall is the moment the player is watching.
  function cardSpot(big) {
    const c = center(el.treeArt), sw = rectOf(el.stage).width, half = (big ? 9 : 6.5) * rem;
    return { x: U.clamp(c.l - half * 0.35, half + 8, sw - half - 8), y: c.t + c.h * 0.04 };
  }
  function pop(r, i, n, at) {
    // Reveals can arrive far faster than they fade. A new one replaces the small ones outright, and only the two
    // newest big finds stay on screen - otherwise a lucky streak stacks a dozen cards over the tree.
    if (i === 0) el.pops.querySelectorAll('.pop:not(.big)').forEach(p => p.remove());
    const bigs = el.pops.querySelectorAll('.pop.big');
    for (let k = 0; k < bigs.length - 1; k++) bigs[k].remove();
    const d = document.createElement('div');
    const col = r.mut ? MUTS[r.mut].c : RARITY[r.rar].c;
    d.className = `pop${r.big ? ' big' : ''}${r.rar >= 3 || r.mut ? ' glow' : ''}`;
    d.style.cssText = `left:${at.x}px;top:${at.y}px;--rc:${col};--dx:${n > 1 ? (i ? 52 : -52) : 0}%;animation-duration:${r.big ? (r.rar >= 4 ? 1.7 : 1.2) : 0.95}s`;
    const odds = Game.baseOdds(r.id) / (r.mut ? MUTS[r.mut].chance : 1);
    const power = Game.toolPower(r.id, r.mut, r.level) * D.toolMult;
    const tag = r.isNew ? '<div class="pop-tag">NEW!</div>' : r.forged ? `<div class="pop-tag">Lv ${r.level}!</div>` : '';
    d.innerHTML = `<div class="pop-rays"></div>${toolImg(r.id, r.mut)}${tag}${r.equipped ? '<div class="pop-tag eq">ON THE RACK</div>' : ''}
      <div class="pop-name">${toolName(r.id, r.mut)}</div>` + (r.big
        ? `<div class="pop-rar" style="color:${RARITY[r.rar].c}">${RARITY[r.rar].n}</div><div class="pop-odds">${U.odds(odds)} &middot; +${U.fmt(power)} per chop</div>`
        : `<div class="pop-rar" style="color:${RARITY[r.rar].c}">${RARITY[r.rar].n} <span class="pop-odds">&middot; ${U.odds(odds)}</span></div>`);
    d.addEventListener('animationend', e => { if (e.target === d) d.remove(); });
    el.pops.appendChild(d);
  }
  function feed(r) {
    const line = document.createElement('div');
    line.className = 'feed-line';
    const odds = Game.baseOdds(r.id) / (r.mut ? MUTS[r.mut].chance : 1);
    line.innerHTML = `${r.isNew ? 'NEW ' : ''}<b style="color:${r.mut ? MUTS[r.mut].c : RARITY[r.rar].c}">${toolName(r.id, r.mut)}</b> ${U.odds(odds)}`;
    el.feed.prepend(line);
    while (el.feed.children.length > 6) el.feed.lastChild.remove();
    fitFeed();
    setTimeout(() => { line.style.opacity = 0; }, 7000);
    setTimeout(() => line.remove(), 7700);
  }
  // a big word that slams onto the forest and goes
  let lastBanner = 0;
  function banner(text, col) {
    const now = performance.now();
    if (now - lastBanner < 1500) return;
    lastBanner = now;
    const b = document.createElement('div');
    b.className = 'banner';
    b.style.setProperty('--bc', col || '#ffe14a');
    b.textContent = text;
    b.addEventListener('animationend', () => b.remove());
    el.stage.appendChild(b);
  }
  // honour the device's reduced-motion setting: no screen shake, no falls, and flashes at a third of the strength
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function flash(color, strength) {
    if (calm) strength *= 0.33;
    el.flash.style.background = `radial-gradient(circle, ${color}, transparent 75%)`;
    el.flash.animate([{ opacity: strength }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
  }
  // the event bar sits just under the forest's name row, however tall that row is
  (() => { const ln = document.getElementById('layerName'), z = document.getElementById('rockZone');
    if (ln && z && window.ResizeObserver) new ResizeObserver(() => z.style.setProperty('--lnH', ln.offsetHeight + 'px')).observe(ln); })();
  function shake(k) {
    // (the shake is part of 'Vibration': off means no shake either - CrazyGames' review)
    if (calm || S().vibe === false) return;
    k = k === undefined ? 1 : k;
    const f = [];
    for (let i = 0; i < 9; i++) f.push({ transform: `translate(${U.rand(-0.5, 0.5) * (9 - i) / 5 * k}rem, ${U.rand(-0.5, 0.5) * (9 - i) / 5 * k}rem)` });
    f.push({ transform: 'none' });
    el.stage.animate(f, { duration: 420 });
  }

  // ---------------- first-run coaching ----------------
  // 0 tap the tree -> 1 first axe found -> 2 the rack chops with you -> 3 spend wood ->
  // 4 wait for a ring -> 5 "it got older" -> 6 "older trees mean luck" -> 7 "go deeper" -> 8 done.
  const TUT_DONE = 8;
  // A step's fallback timer belongs to that step only (in Mine a leftover timer once held a 7-second hint for 32).
  let coachTimerStep = -1, stepShown = -1, stepSince = 0;
  function coachStep() {
    const s = S();
    el.layerName.classList.toggle('hl', !!s && s.tut === 5);
    // the first three steps (chop, find an axe, the rack) don't need the odds chip, and on a phone on its side the
    // bubble needs its place (css)
    el.stage.classList.toggle('tutEarly', !!s && s.tut < 3);
    if (s && coachTimer && coachTimerStep !== s.tut) { clearTimeout(coachTimer); coachTimer = 0; }
    if (s && s.tut !== stepShown) { stepShown = s.tut; stepSince = performance.now(); }
    if (!s || s.tut >= TUT_DONE || modalOpen || hookOpen) { el.coach.classList.add('hidden'); return; }
    // skip past any step the save has already outgrown, so the coach can never ask for something done
    if (s.tut === 0 && s.clicks > 0) s.tut = 1;
    if (s.tut <= 1 && s.drops >= 1) s.tut = 2;
    if (s.tut === 2 && s.bought > 0) s.tut = 4;
    if (s.tut === 4) { el.coach.classList.add('hidden'); return; }       // waits for the next ring
    // the explanations sit on screen long enough to read, then step aside on their own
    if ((s.tut === 5 || s.tut === 6 || s.tut === 7) && !coachTimer) {
      const at = s.tut;
      coachTimerStep = at;
      coachTimer = setTimeout(() => { if (S().tut === at) S().tut = at + 1; coachTimer = 0; coachStep(); }, at === 5 ? 7000 : at === 6 ? 8000 : 8000);
    }
    if (s.tut === 5) return showCoach(`Your tree <b>grew a ring!</b> Fell trees in 3 chops or fewer to grow them <b>older</b>.`, el.treeArt);
    if (s.tut === 7) return showCoach(`<b>${LAYERS.length} forests</b> to explore! Tap <b>&#9654;</b> to <b>go deeper</b> for stronger axes.`, el.nextL);
    if (s.tut === 6) return showCoach(`Older trees hide <b>rarer axes</b>: <b>+${Math.round(ROCK_LUCK * 100)}% luck</b> per ring.`, el.treeArt);
    // the last step waits on a purchase, so time it out rather than let it sit on screen forever
    if (s.tut === 3 && !coachTimer) { coachTimerStep = 3; coachTimer = setTimeout(() => { if (S().tut === 3) S().tut = 4; coachTimer = 0; coachStep(); }, 12000); }
    // (placed where they cover nothing - showCoach)
    if (s.tut === 0) return showCoach(`Tap the tree to chop <b>wood</b>!`, el.treeArt);
    if (s.tut === 1) return showCoach(`Fell the tree to find an <b>axe</b>!`, el.treeArt);
    if (s.tut === 2) return showCoach(`Every axe on your rack <b>chops with you</b>!`, el.belt);
    if (s.tut === 3) return showCoach(`Spend wood here to chop <b>harder</b>.`, el.tabBody);
    el.coach.classList.add('hidden');
  }
  // The tutorial's speech bubble. CrazyGames' review (25 Nov 2026): bubbles sat over other things (the find feed, the
  // odds chip, the rack, the tabs in portrait) for a long time - so it is placed by search, not by a fixed side: every
  // spot in the forest is scored by how much it would cover (the top bar, the name row, the feed's band, the tiles,
  // the HP row, the rack, the arrows, the tree, the panel, the banner), then by how near it is to what it points at,
  // then by how near the middle. The arrow points at the target only when the bubble sits right next to it.
  function coachBlockers() {
    // weight: how bad it is to cover it. The controls, the HP row, the rack, the tiles, the feed's lines, the panel,
    // the banner and the middle of the tree are never to be covered (40); the outer edges of the tree's box (mostly
    // sky around the crown) only if nothing else is free (6).
    const out = [], add = (r, pad, wt) => { if (r && r.width > 1 && r.height > 1) out.push({ l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad, wt }); };
    const vis = n => { if (!n || n.closest('.hidden')) return false; const cs = getComputedStyle(n); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
    document.querySelectorAll('#topbar > *, #layerName, #luckyBar, #readyPill, #leftCol > :not(#boosts), #boosts > *, #hpBar, #oddsBtn, #belt, #beltLabel, #prevL, #nextL, #unlockBtn, #layerDots, #bannerBox, .feed-line')
      .forEach(n => { if (vis(n)) add(n.getBoundingClientRect(), 6, 40); });
    // the combo meter pops up while the player taps - keep its place free even while it is hidden
    add(el.combo.getBoundingClientRect(), 6, 40);
    add(document.getElementById('panel').getBoundingClientRect(), 4, 40);
    // the tree: its middle (the trunk and the crown's centre - where the player taps) never; the outer edges of its
    // box (sky and the crown's rim) only when a phone has no other room
    const tr = el.rock.getBoundingClientRect();
    add(tr, 2, 6);
    add({ left: tr.left + tr.width * 0.33, right: tr.right - tr.width * 0.33, top: tr.top, bottom: tr.bottom, width: tr.width * 0.34, height: tr.height }, 2, 40);
    return out;
  }
  function showCoach(html, target) {
    el.coach.innerHTML = html;
    el.coach.classList.remove('hidden', 'up', 'down', 'left', 'right');
    const app = el.stage.parentElement.getBoundingClientRect(), st = el.stage.getBoundingClientRect(), t = target.getBoundingClientRect();
    const rm = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    // Several sizes are tried - wide, narrower, narrow with smaller text - and the best spot of any wins: a small phone
    // needs the small bubble to fit between the things around the tree.
    const blk = coachBlockers(), cx0 = st.left + st.width / 2, cy0 = st.top + st.height / 2;
    let best = null, w = 0, h = 0;
    const sizes = [[12, ''], [10, ''], [8, ''], [7, 'max(9.5px, .88rem)']];   // (text never under the 9.5px floor)
    for (let si = 0; si < sizes.length; si++) {
      const [mw, fs] = sizes[si];
      el.coach.style.maxWidth = Math.round(Math.min(mw * rm, st.width * 0.46)) + 'px';
      el.coach.style.fontSize = fs;
      el.coach.style.left = '0px'; el.coach.style.top = '0px';
      const cw = el.coach.offsetWidth, ch = el.coach.offsetHeight;
      const gapF = (l, tp) => { const dx = Math.max(t.left - (l + cw), l - t.right, 0), dy = Math.max(t.top - (tp + ch), tp - t.bottom, 0); return Math.hypot(dx, dy); };
      const x0 = st.left + 6, x1 = st.right - cw - 6, y0 = st.top + 6, y1 = st.bottom - ch - 6, step = 8;
      for (let y = y0; y <= Math.max(y0, y1); y += step) for (let x = x0; x <= Math.max(x0, x1); x += step) {
        let cover = 0;
        for (const r of blk) {
          const ow = Math.min(x + cw, r.r) - Math.max(x, r.l), oh = Math.min(y + ch, r.b) - Math.max(y, r.t);
          if (ow > 0 && oh > 0) cover += ow * oh * r.wt;
        }
        // (a smaller bubble only when it covers less: a small penalty per step down)
        const score = cover + gapF(x, y) + 0.3 * Math.hypot(x + cw / 2 - cx0, y + ch / 2 - cy0) + si * 40;
        if (!best || score < best.score) best = { x, y, score, si, cw, ch };
      }
    }
    if (best) {
      const [mw, fs] = sizes[best.si];
      el.coach.style.maxWidth = Math.round(Math.min(mw * rm, st.width * 0.46)) + 'px';
      el.coach.style.fontSize = fs;
      w = best.cw; h = best.ch;
    }
    const gap = (l, tp) => { const dx = Math.max(t.left - (l + w), l - t.right, 0), dy = Math.max(t.top - (tp + h), tp - t.bottom, 0); return Math.hypot(dx, dy); };
    const x = best ? best.x : st.left + 8, y = best ? best.y : st.top + 8;
    // the arrow, when the bubble is right beside its target, points at the target's middle
    // (a bubble about the panel always points at it, however far: in portrait the panel is below the forest)
    const near = gap(x, y) <= 48 * (rm / 16) + 12 || target === el.tabBody;
    let arrow = '';
    if (near) {
      if (t.left >= x + w - 2) arrow = 'right';
      else if (t.right <= x + 2) arrow = 'left';
      else if (t.top >= y + h - 2) arrow = 'down';
      else if (t.bottom <= y + 2) arrow = 'up';
    }
    if (arrow) {
      el.coach.classList.add(arrow);
      const ax = U.clamp(t.left + t.width / 2 - x, 18, w - 18), ay = U.clamp(t.top + t.height / 2 - y, 18, h - 18);
      el.coach.style.setProperty('--ax', ax + 'px'); el.coach.style.setProperty('--ay', ay + 'px');
    }
    el.coach.style.left = Math.round(x - app.left) + 'px';
    el.coach.style.top = Math.round(y - app.top) + 'px';
  }
  // the bubble moves out of the way when something appears around it (a boost tile, the ready pill, a resize)
  function recoach() { if (!el.coach.classList.contains('hidden')) coachStep(); }

  // ---------------- biomes and the backdrop ----------------
  function maxView() { return Math.min(LAYERS.length - 1, S().maxLayer + 1); }
  function moveLayer(d) {
    if (d > 0 && S().tut === 7) { S().tut = 8; coachStep(); }   // they found the way in
    const v = U.clamp(viewLayer + d, 0, maxView());
    if (v === viewLayer) return;
    viewLayer = v; Sfx.play('tab');
    if (v <= S().maxLayer) Game.setLayer(v); // fires 'layer' -> renderLayer
    renderLayer();
  }
  let sceneShown = -1;
  let yardShown = '';
  function renderYard() {
    const k = D.yard + '_' + viewLayer;
    if (k === yardShown) return;
    yardShown = k;
    el.yard.innerHTML = Art.yard(D.yard, viewLayer);
  }
  function renderScene() {
    if (sceneShown === viewLayer) return;
    sceneShown = viewLayer;
    const sc = Art.scene(viewLayer);
    el.sky.style.background = sc.sky;
    el.sun.className = sc.sun;
    el.far.style.backgroundImage = sc.far;
    el.near.style.backgroundImage = sc.near;
    el.ground.style.backgroundImage = sc.soil;
    el.grass.style.backgroundImage = sc.grass;
    el.props.innerHTML = sc.props;
    yardShown = '';
    renderYard();
    el.clouds.classList.toggle('hidden', !sc.cloud);
    el.clouds.querySelectorAll('i').forEach(c => { c.style.backgroundImage = sc.cloud; });
    el.motes.className = sc.mote;
  }
  // The backdrop is laid out from the tree, not from the screen: --gy is where the roots touch the grass and --th
  // is the tree's height, so the hills, the treeline and the props on the ground are always in proportion to it
  // and the tree always stands on the ground (Slayer's lesson: in the portal's 1257x600 player, a picture anchored
  // to the screen edges left the fighters floating above the floor).
  function fitScene() {
    // (#rock, not the art inside it: the Elder Tree scales the art up, and the backdrop must not move with it)
    const s = el.stage.getBoundingClientRect(), w = el.rockWrap.getBoundingClientRect();
    // (the layout box, not the drawn one: an old tree is scaled up from its roots, and the backdrop must not move with it)
    const r = { left: w.left + el.rock.offsetLeft, top: w.top + el.rock.offsetTop, width: el.rock.offsetWidth, height: el.rock.offsetHeight };
    if (!r.height) return;
    const gy = r.top - s.top + r.height * Art.GROUND_AT;
    el.stage.style.setProperty('--gy', gy.toFixed(1) + 'px');
    el.stage.style.setProperty('--th', r.height.toFixed(1) + 'px');
    el.stage.style.setProperty('--tx', (r.left - s.left + r.width / 2).toFixed(1) + 'px');
    fitBands();
  }
  // The band between the top bar and the HP row: on a short landscape screen the buttons on the left (and the ready
  // pill on the right) stay inside it (css: --lcTop, --lcH, --rpB). The side panel's width lets a dialog centre over
  // the forest beside it (--panelW).
  function fitBands() {
    const s = el.stage.getBoundingClientRect(), ur = document.getElementById('underRock').getBoundingClientRect();
    // the room beside the tree, each side (an old tree is drawn up to 12% bigger, so its drawn box)
    const t = el.rock.getBoundingClientRect(), padL = document.getElementById('leftCol').offsetLeft || 8;
    const zl = [s.left, t.left - 6], zr = [t.right + 6, s.right];
    // Each side's band starts under whatever above it reaches over that side: the top bar's pieces, the forest's name
    // row (the side feed's "NEW ..." lines ran into its chips) and an event's bar (its layout box: it slides in).
    const rz = el.rockZone.getBoundingClientRect(), lbN = el.luckyBar;
    const above = [...document.querySelectorAll('#topbar > *')].map(n => n.getBoundingClientRect())
      .concat(el.layerName.getBoundingClientRect())
      .concat(lbN.offsetHeight ? [{ left: rz.left + lbN.offsetLeft, right: rz.left + lbN.offsetLeft + lbN.offsetWidth, bottom: rz.top + lbN.offsetTop + lbN.offsetHeight }] : []);
    const topOf = z => Math.max(s.top, ...above.filter(r => r.right > z[0] && r.left < z[1]).map(r => r.bottom)) - s.top + 6;
    const topL = topOf(zl), topR = topOf(zr), bot = ur.top - s.top - 6;
    el.stage.style.setProperty('--lcTop', Math.round(topL) + 'px');
    el.stage.style.setProperty('--lcH', Math.max(0, Math.round(bot - topL)) + 'px');
    el.stage.style.setProperty('--frTop', Math.round(topR) + 'px');
    el.stage.style.setProperty('--rpB', Math.round(s.bottom - ur.top + 6) + 'px');
    const feedR = parseFloat(getComputedStyle(el.feed).right) || 0;
    const sideL = Math.round(t.left - s.left - padL - 6), sideR = Math.round(s.right - feedR - t.right - 10);
    el.stage.style.setProperty('--sideL', Math.max(0, sideL) + 'px');
    el.stage.style.setProperty('--sideR', Math.max(0, sideR) + 'px');
    // too little room beside the tree for the find feed: it steps aside (every find still pops up over the tree)
    el.stage.classList.toggle('narrowSide', sideR < 90);
    const panel = document.getElementById('panel');
    if (panel) el.stage.parentElement.style.setProperty('--panelW', panel.offsetWidth + 'px');
    fitTiles();
    fitFeed();
    recoach();
  }
  // The find feed shows only the lines that fit its band: above the HP bar and above the ready pill on the same side.
  function fitFeed() {
    const lines = [...el.feed.children];
    lines.forEach(n => { n.style.display = ''; });
    if (!el.feed.offsetHeight) return;
    const f = el.feed.getBoundingClientRect();
    let lim = document.getElementById('underRock').getBoundingClientRect().top - 6;
    if (!el.readyPill.classList.contains('hidden')) {
      const r = el.readyPill.getBoundingClientRect();
      if (r.height && r.left < f.right && r.right > f.left) lim = Math.min(lim, r.top - 6);
    }
    let full = false;
    for (const n of lines) { if (full || n.getBoundingClientRect().bottom > lim) { full = true; n.style.display = 'none'; } }
  }
  // When the band can't hold every tile on the left in one column, they go to their one-row form (icon and time)
  // rather than wrapping into a second column over the tree.
  function fitTiles() {
    const col = document.getElementById('leftCol');
    el.stage.classList.remove('tightL');
    const x0 = col.getBoundingClientRect().left;
    const rm = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    // (wrapping into a second column, or squeezed so narrow that a label breaks onto a third line)
    const wraps = [...col.querySelectorAll('#leftCol > :not(#boosts), #boosts > *')].some(n => n.offsetHeight
      && (n.getBoundingClientRect().left > x0 + 4 || n.offsetHeight > 3.4 * rm || n.scrollWidth > n.clientWidth + 1));
    el.stage.classList.toggle('tightL', wraps);
    recoach();
  }
  function renderLayer() {
    const w = LAYERS[viewLayer], locked = viewLayer > S().maxLayer;
    renderScene();
    shownTree = '';
    clearTimeout(regrowTimer);
    el.treeArt.classList.remove('stumped');
    if (fallNode) { fallNode.remove(); fallNode = null; }
    renderTree();
    renderDomino();
    el.luckyBar.classList.toggle('hidden', !(!locked && (S().lucky || S().geode || S().special) && viewLayer === S().layer));
    layerHead();
    el.rockZone.classList.toggle('locked', locked);
    el.unlockBtn.classList.toggle('hidden', !locked);
    if (locked) el.unlockBtn.innerHTML = `EXPLORE ${coinIco()} ${U.fmt(w.cost)}`;
    el.prevL.disabled = viewLayer === 0;
    el.nextL.disabled = viewLayer >= maxView();
    el.layerDots.innerHTML = LAYERS.map((_, i) => `<i class="${i === viewLayer ? 'cur' : i <= S().maxLayer ? 'open' : ''}${Game.isLuckyLayer(i) ? ' lucky' : ''}"></i>`).join('');
    el.pops.innerHTML = '';
    hud(true);
    coachStep();
    fitScene();
  }

  // Biome name, the tree's rings, and a clover when this is today's lucky biome.
  function layerHead() {
    const w = LAYERS[viewLayer], locked = viewLayer > S().maxLayer;
    const rl = S().rockLv[viewLayer], max = rl >= ROCK_MAX;
    const lv = locked ? '' : `<span class="rlv${max ? ' max' : ''}">${rl} ring${rl === 1 ? '' : 's'}${max ? ' MAX' : ''}</span>`;
    const lucky = Game.isLuckyLayer(viewLayer) ? `<span class="ll">${Art.icon('luck')} Lucky today x${LUCKY_LAYER_LUCK}</span>` : '';
    setHTML(el.layerName, `<span class="ln">${w.name}</span>${lv}${lucky}`);
  }

  // ---------------- first-visit "come back tomorrow" ----------------
  // The first session claims Day 1 of the daily chain by itself and says what tomorrow brings, on a card that
  // never blocks the forest (taps pass straight through it). Only for a player who has never claimed one.
  let hookShown = false, hookOpen = false, hookLater = false;
  function firstVisitHook(milestone) {
    const s = S();
    if (hookShown || s.dailyAt || modalOpen || !Game.dailyReady()) return;
    if (!milestone && !hookLater && !(s.t >= FIRST_HOOK_SECS && s.drops > 0)) return;
    if (Ads.paused) { hookLater = true; return; }        // an ad is playing: the card waits for it
    hookShown = true;
    const r = Game.claimDaily();
    if (!r) return;
    const next = Game.dailyReward(2);
    const tomorrow = next.boost ? `${boostName(next.boost[0])} for ${U.time(next.boost[1])}` : next.tool ? 'a Legendary or better axe' : `+${U.fmt(next.coins)} wood`;
    const chips = DAILY.map((d, i) => `<span class="hk-day${i === 0 ? ' done' : i === 1 ? ' next' : ''}">${i === 0 ? '&#10003;' : dayIcon(d)}<i>${i === 1 ? 'Tomorrow' : i === 6 ? 'Legendary' : 'Day ' + (i + 1)}</i></span>`).join('');
    const card = document.createElement('div');
    card.id = 'hook';
    card.setAttribute('role', 'status');
    card.innerHTML = `<button class="hk-x" type="button" aria-label="Close">&times;</button>
      <div class="hk-top">${Art.icon('fire')}<b>Daily streak started!</b><span>${coinIco()} +${U.fmt(r.coins || 0)}</span></div>
      <div class="hk-days">${chips}</div>
      <p>Come back tomorrow for <b>${tomorrow}</b>. Your axes keep chopping while you're away.</p>`;
    el.stage.appendChild(card);
    Sfx.play('goal');
    // the tutorial hint steps aside while the card is up, then comes back
    hookOpen = true; el.coach.classList.add('hidden');
    // the card is a pause in play: gameplay stops while it is up and starts again when it goes (CrazyGames' review)
    SDK.gameplayStop();
    const close = () => {
      if (!hookOpen) return;
      hookOpen = false; card.classList.add('out');
      if (started && !modalOpen && !Ads.paused) SDK.gameplayStart();
      setTimeout(() => { card.remove(); coachStep(); }, 400);
    };
    card.querySelector('.hk-x').onclick = close;
    setTimeout(close, 12000);
    if (tab === 'quests') renderDaily();
  }

  // ---------------- HUD (10 Hz) ----------------
  function hud(force) {
    firstVisitHook(false);
    const s = S();
    const coins = U.fmt(s.coins);
    if (el.coinsVal.textContent !== coins) el.coinsVal.textContent = coins;
    setHTML(el.income, `<span>${U.fmt(D.goldPerSwing)} per chop</span>` + (D.income > 0 ? `<span class="idle">${U.fmt(D.income)}/sec idle</span>` : ''));

    if (viewLayer === s.layer) {
      const max = Game.hpMax(), ratio = U.clamp(s.hp / max, 0, 1);
      const sx = `scaleX(${ratio.toFixed(3)})`;
      if (el.hpFill.style.transform !== sx) el.hpFill.style.transform = sx;
      const oh = oneHit && performance.now() < oneHit.until;
      // rings make HP fractional (12 x 1.15 = 13.8); round both ends the same way or it reads 14 / 13
      const hpLabel = oh ? `ONE CHOP!  x${U.fmt(oneHit.x)} overkill` : U.fmt(Math.ceil(s.hp)) + ' / ' + U.fmt(Math.ceil(max));
      if (el.hpText.textContent !== hpLabel) el.hpText.textContent = hpLabel;
      el.hpText.classList.toggle('onehit', !!oh);
      const stage = ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3;
      if (stage !== lastCrack) { lastCrack = stage; el.rock.dataset.ck = stage; }
    } else {
      el.unlockBtn.classList.toggle('off', s.coins < LAYERS[viewLayer].cost);
    }
    const nextCost = s.maxLayer + 1 < LAYERS.length ? LAYERS[s.maxLayer + 1].cost : Infinity;
    el.nextL.classList.toggle('nudge', (viewLayer === s.maxLayer && s.coins >= nextCost) || (s.tut === 7 && viewLayer < maxView()));
    setHTML(el.oddsBtn, `${Art.icon('luck')} Luck <u>x${D.luck.toFixed(2)}</u> &middot; see drop odds`);
    setHTML(el.beltLabel, (D.beltDmg > 0
      ? `${Art.icon('tools')} Your axes add <b>+${U.fmt(D.beltDmg)}</b> to every chop`
      : `${Art.icon('tools')} Fell the tree to find an axe`)
      + (D.autoRate > 0 ? `${Art.icon('auto')} Buzz Saw <b>${D.autoRate.toFixed(1)}</b>/sec` : ''));

    // The combo row carries Domino too: at x3 its bar becomes the Domino charge, and during a Domino it counts
    // it down - no new element on an already busy screen.
    const fz = Game.frenzyState();
    if (D.frenzy && viewLayer === s.layer) {
      el.combo.classList.remove('off'); el.combo.classList.add('hot', 'fz');
      setCombo('DOMINO!', Math.ceil(fz.left) + 's', fz.left / FRENZY_SECS);
    } else if (D.combo > 1 && viewLayer === s.layer) {
      el.combo.classList.remove('off', 'fz');
      const maxed = D.comboMult >= COMBO_MAX;
      el.combo.classList.toggle('hot', maxed);
      const charging = maxed && fz.rest <= 0;
      el.combo.classList.toggle('charge', charging);
      const frac = charging ? fz.hold / FRENZY_HOLD : (D.comboMult - 1) / (COMBO_MAX - 1);
      setCombo(charging ? 'DOMINO IN' : 'COMBO', charging ? Math.ceil(FRENZY_HOLD - fz.hold) + 's' : 'x' + D.comboMult.toFixed(1), frac);
    } else el.combo.classList.add('off');

    const boss = Game.bossOn() && viewLayer === s.layer;
    el.luckyBar.classList.toggle('boss', boss);
    if (boss) {
      el.luckyBar.classList.remove('hidden', 'sp', 'geo');
      setHTML(el.luckyBar, `${Art.icon('crit')} THE GIANT OAK! Fell it! <i>${Math.ceil(Game.eventLeft())}s</i>`);
    } else if (s.geode && viewLayer === s.layer) {
      el.luckyBar.classList.remove('hidden', 'sp');
      el.luckyBar.classList.add('geo');
      setHTML(el.luckyBar, `${Art.icon('geode')} THE ELDER TREE &middot; x${GEODE_GOLD} wood`);
    } else {
      el.luckyBar.classList.remove('geo');
      // the tree itself is a roll too, and says so: its real odds are on the banner
      if (s.lucky && viewLayer === s.layer) setHTML(el.luckyBar, `${Art.icon('star')} GOLDEN TREE! <small>${U.odds(1 / LUCKY_CHANCE)}</small> x${LUCKY_GOLD} wood <i>${Math.ceil(Game.luckyLeftSecs())}s</i>`);
    }
    const sp = !boss && !s.geode && !s.lucky && s.special && viewLayer === s.layer ? SPECIALS.find(x => x.id === s.special) : null;
    el.luckyBar.classList.toggle('sp', !!sp);
    if (sp) { el.luckyBar.classList.remove('hidden'); el.luckyBar.style.setProperty('--spc', SPECIAL_COL[sp.id]); setHTML(el.luckyBar, `${Art.icon(SPECIAL_ICO[sp.id])} ${sp.n} <small>${U.odds(1 / sp.chance)}</small> &middot; ${sp.d}`); }
    else if (!boss && !s.geode && !s.lucky) el.luckyBar.classList.add('hidden');
    // a storm or a golden hour: its countdown sits in the left column
    const ev = Game.E.ev, timed = ev && ev.id !== 'boss';
    el.evPill.classList.toggle('hidden', !timed);
    if (timed) { el.evPill.style.setProperty('--ec', ev.def.c); setHTML(el.evPill, `<span class="b-ico">${Art.icon(ev.def.ico)}</span><span class="b-name">${ev.def.n.split(' ').map(w => w[0] + w.slice(1).toLowerCase()).join(' ')}</span><span class="b-sub">${U.time(Game.eventLeft())}</span>`); }
    renderYard();
    // the Big Nest's video, out in the forest: once a day it opens the nest early
    const cv = videoOffer('chest');
    if (el.chestAd.classList.contains('hidden') === cv) {
      el.chestAd.classList.toggle('hidden', !cv);
      if (cv) setHTML(el.chestAd, `${Art.icon('chest')}<span>Open nest</span><small>${videoIco()} free</small>`);
    }
    // one pill in the forest for whatever is waiting: an Elder Tree to call first, then a full nest
    const geo = Game.geodeReady(), chest = Game.chestFill() >= 1, wheel = Game.wheelReady() && s.tut >= TUT_DONE;
    const anyReady = geo || chest || wheel;
    const rpWas = el.readyPill.classList.contains('hidden');
    el.readyPill.classList.toggle('hidden', !anyReady || viewLayer > s.maxLayer);
    if (rpWas !== el.readyPill.classList.contains('hidden')) { fitFeed(); recoach(); }
    el.readyPill.classList.toggle('chest', !geo && chest);
    el.readyPill.classList.toggle('wheel', !geo && !chest && wheel);
    if (anyReady) setHTML(el.readyPill, geo ? `${Art.icon('geode')}Call the Elder Tree` : chest ? `${Art.icon('chest')}Open the Big Nest` : `${Art.icon('wheel')}Free spin!`);

    const p = Game.goalProgress();
    const rw = Game.goalReward(p.g);
    const rwText = rw.boost ? `Free ${boostName(rw.boost[0])}` : rw.gems ? `+${gemTxt(rw.gems)}` : `+${U.fmt(rw.coins)} wood`;
    el.goal.classList.toggle('done', p.done);
    const counted = p.g.n > 1 && !['topLayer', 'bestRar', 'bestMut', 'bestLevel'].includes(p.g.k);
    setHTML(el.goal, `<div class="g-fill" style="width:${(p.v / p.g.n) * 100}%"></div>${Art.icon('goal')}<div class="g-txt"><div class="g-title">${p.done ? 'Claim reward!' : p.g.t}</div><div class="g-sub">${p.done ? rwText : (counted ? U.fmt(p.v) + ' / ' + U.fmt(p.g.n) + ' · ' : '') + rwText}</div></div>`);

    el.boosts.querySelectorAll('.boost').forEach(node => {
      const left = s.boosts[node.dataset.boost];
      node.classList.toggle('hidden', !(left > 0));
      node.classList.toggle('on', left > 0);
      if (left > 0) setHTML(node.querySelector('.b-sub'), U.time(left));
    });

    const canBuy = UPGRADES.some(u => Game.cost(u.id) <= s.coins);
    el.tabs.querySelector('[data-tab=upg]').classList.toggle('notify', tab !== 'upg' && canBuy);
    // Replant is worth a nudge once this run already beats the last one, or a seed upgrade is affordable
    const pend = Game.pendingGems();
    const gemBuy = Game.gemShopOpen() && GEM_UPS.some(u => Game.gemCost(u.id) <= s.gems);
    el.tabs.querySelector('[data-tab=rebirth]').classList.toggle('notify', tab !== 'rebirth' && ((pend >= 1 && pend >= s.lastRunGems) || gemBuy));
    const claimable = s.quest.list.some(q => !q.claimed && q.p >= QUESTS[q.i].n) || Game.chestFill() >= 1 || Game.geodeReady() || Game.wheelReady();
    el.tabs.querySelector('[data-tab=quests]').classList.toggle('notify', tab !== 'quests' && claimable);
    layerHead();
    // "every axe adds damage to your chop" is the idea the whole game rests on: give it 5 seconds
    // before "spend your wood" takes over - the first upgrade is affordable after the very first tree
    if (s.tut === 2 && canBuy && performance.now() - stepSince > 5000) { s.tut = 3; coachStep(); }

    // seed both the count AND the set, or the next completion re-announces every set already earned
    if (lastMastered < 0) { lastMastered = D.mastered; D.masteredSets.forEach(k => shownMastery.add(k)); }
    else if (D.mastered > lastMastered) {
      for (let k = 0; k < LAYERS.length * MUTS.length; k++) {
        if (D.masteredSets.has(k) && !shownMastery.has(k)) {
          shownMastery.add(k);
          const mut = k % MUTS.length, layer = (k - mut) / MUTS.length;
          toast(`${MUTS[mut].n || ''} <b>${LAYERS[layer].name}</b> mastered! +${Math.round(LAYER_MASTERY * 100)}% chopping forever`);
          Sfx.play('unlock'); flash('#ffe14a', 0.6); SDK.happytime();
        }
      }
      lastMastered = D.mastered;
    }
    if (dirty.belt || force) { dirty.belt = false; renderBelt(); }
    if (tab === 'upg') refreshUpg();
    if (tab === 'rebirth') refreshRebirth();
    if (tab === 'tools') {
      if (sigTools() !== toolSig) renderTools();
      else if ((toolAcc += 0.1) >= 0.4) { toolAcc = 0; refreshTools(); }
    }
    if (tab === 'index' && idxView === 'badges') {
      if (indexSig !== 'badges_' + D.badges) renderIndex();
    } else if (tab === 'index' && idxView === 'trees') {
      if (indexSig !== 'trees_' + D.treeIndex + '_' + s.topLayer) renderIndex();
    } else if (tab === 'index') {
      if (indexSig !== D.index + '_' + idxMut + '_' + D.mastered + '_' + s.topLayer) renderIndex();
      else if ((idxAcc += 0.1) >= 0.5) { idxAcc = 0; refreshIndex(); }
    }
    if (tab === 'quests') refreshDaily();
  }

  // The rack, and the axe that flies at the tree: always your best one (a Twig Hatchet before your first find).
  let chopperSrc = '';
  function renderBelt() {
    let h = '';
    for (let i = 0; i < D.slots; i++) {
      const e = D.belt[i];
      h += e
        ? `<div class="bslot"><div class="bswing">${toolImg(e.id, e.mut)}</div>${e.level > 1 ? `<div class="b-lv">Lv ${e.level}</div>` : ''}</div>`
        : '<div class="bslot empty"></div>';
    }
    el.belt.innerHTML = h;
    el.rock.classList.toggle('saw', S().up.auto > 0);
    const best = D.belt[0], src = best ? Art.tool(best.id, best.mut) : Art.tool(toolId(0, 0), 0);
    if (src !== chopperSrc) { chopperSrc = src; el.chopper.innerHTML = `<img src="${src}" alt=""${best && best.mut === 2 ? ' class="rainbow"' : ''}>`; }
    if (S().tut === 2) coachStep();
  }
  function renderSound() { el.btnSound.innerHTML = Art.icon(S().muted ? 'mute' : 'sound'); }

  // ---------------- tabs ----------------
  function setTab(t, silent) {
    tab = t;
    el.tabs.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    el.tabBody.scrollTop = 0;
    if (t === 'upg') renderUpg();
    if (t === 'tools') renderTools();
    if (t === 'index') renderIndex();
    if (t === 'quests') renderDaily();
    if (t === 'rebirth') renderRebirth();
    if (!silent) hud();
  }

  function onPanelClick(e) {
    const m = e.target.closest('[data-mode]');
    if (m) { buyMode = m.dataset.mode === 'max' ? 'max' : Number(m.dataset.mode); Sfx.play('tab'); renderUpg(); return; }
    const u = e.target.closest('[data-upg]');
    if (u) {
      const req = Game.locked(u.dataset.upg);
      if (req) { Sfx.play('deny'); wiggle(u); toast(`${Game.upg(u.dataset.upg).n} unlocks in the <b>${LAYERS[req].name}</b>`); return; }
      if (Game.buy(u.dataset.upg, buyMode)) { u.classList.remove('bought'); void u.offsetWidth; u.classList.add('bought'); refreshUpg(); }
      else { Sfx.play('deny'); wiggle(u.querySelector('.upg-cost')); }
      return;
    }
    const f = e.target.closest('[data-mut]');
    if (f) { idxMut = Number(f.dataset.mut); Sfx.play('tab'); renderIndex(); return; }
    const iv = e.target.closest('[data-iv]');
    if (iv) { idxView = iv.dataset.iv; Sfx.play('tab'); el.tabBody.scrollTop = 0; renderIndex(); return; }
    if (e.target.closest('#rebirthBtn')) doRebirth();
    const g = e.target.closest('[data-gup]');
    if (g) {
      if (Game.buyGem(g.dataset.gup)) { g.classList.remove('bought'); void g.offsetWidth; g.classList.add('bought'); refreshRebirth(); }
      else { Sfx.play('deny'); wiggle(g.querySelector('.upg-cost')); }
      return;
    }
    if (e.target.closest('#vBoost')) { Ads.watch('boost', () => { if (Game.videoReward('boost')) { toast(`${videoIco()} Thanks! <b>x2 wood</b> for ${U.time(VIDEO_BOOST_SECS)}`); refreshUpg(); } }); return; }
    if (e.target.closest('#vUpg')) {
      const id = e.target.closest('#vUpg').dataset.id;
      Ads.watch('upgrade', () => { const r = Game.videoReward('upgrade', id); if (r) { toast(`${videoIco()} Free upgrade! <b>${Game.upg(r.id).n} +${r.n} levels</b> (now Lv ${r.level})`); refreshUpg(); } });
      return;
    }
    if (e.target.closest('#vLuck')) { Ads.watch('luck', () => { if (Game.videoReward('luck')) { toast(`${videoIco()} Thanks! <b>x2 luck</b> for ${U.time(VIDEO_LUCK_SECS)}`); refreshUpg(); } }); return; }
    const sw = e.target.closest('[data-swap]');
    if (sw) { const i = Number(sw.dataset.swap); Ads.watch('swap', () => { if (Game.videoReward('swap', i)) toast(`${videoIco()} New quest!`); }); return; }
    const q = e.target.closest('[data-claim]');
    if (q) { if (!Game.claimQuest(Number(q.dataset.claim))) { Sfx.play('deny'); wiggle(q); } return; }
    const c = e.target.closest('[data-craft]');
    if (c) askCraft(c.dataset.craft);
    if (e.target.closest('#wheelBtn')) { if (Game.wheelReady()) showWheel(); else { Sfx.play('deny'); wiggle($('wheelBtn')); } return; }
    if (e.target.closest('#chestBtn')) { if (!Game.openChest()) { Sfx.play('deny'); wiggle($('chestBtn')); } }
    if (e.target.closest('#geodeBtn')) { if (!Game.summonGeode()) { Sfx.play('deny'); wiggle($('geodeBtn')); } }
  }

  const UPG_ICON = { click: 'click', tools: 'tools', coin: 'coin', luck: 'luck', crit: 'crit', dbl: 'dbl', auto: 'auto', slots: 'slots' };
  function upgDesc(id) {
    const L = S().up[id];
    switch (id) {
      case 'click': return `${U.fmt(D.clickDmg)} damage per chop`;
      case 'tools': return `Your axes hit +${L * 10}% harder`;
      case 'coin': return `+${L * 10}% wood from everything`;
      case 'luck': return `Rare+ axes are ${(1 + 0.05 * L).toFixed(2)}x more likely`;
      case 'crit': return `${2 + L}% chance of a x${CRIT_MULT} chop`;
      case 'dbl': return `${L * 2}% chance to find 2 axes at once`;
      // always quoted in damage, never in chops: "0.5/sec" next to axes doing 80K read as worthless in Mine
      case 'auto': return L === 0 ? `A saw that chops for you: ${AUTO_RATE}/sec = ${U.fmt(Game.swingValue(AUTO_RATE))}/sec` : `${(L * AUTO_RATE).toFixed(1)} chops/sec = ${U.fmt(D.autoDps)}/sec while idle`;
      case 'slots': return `${BASE_SLOTS + L} axes ride on every chop`;
    }
    return '';
  }
  function renderUpg() {
    el.tabBody.innerHTML = `<button class="vcard hidden" id="vBoost">${videoIco()}<span><b>x2 wood for 5 minutes</b><small>Watch a short video - optional</small></span></button>` +
      `<button class="vcard hidden" id="vLuck">${videoIco()}<span><b>x2 luck for 5 minutes</b><small>Watch a short video - optional</small></span></button>` +
      `<button class="vcard hidden" id="vUpg">${videoIco()}<span><b>Free: <span id="vUpgName"></span></b><small><span id="vUpgWorth"></span>Watch a short video - optional</small></span></button>` +
      `<div class="sec-head"><h3>Upgrades</h3><div class="seg">${[1, 10, 'max'].map(m => `<button data-mode="${m}" class="${buyMode === m ? 'on' : ''}">${m === 'max' ? 'MAX' : 'x' + m}</button>`).join('')}</div></div>` +
      UPGRADES.map(u => `<button class="upg" data-upg="${u.id}"><span class="upg-ico">${Art.icon(UPG_ICON[u.id])}</span><span class="upg-txt"><span class="upg-name">${u.n}<span></span></span><span class="upg-desc"></span></span><span class="upg-cost"></span></button>`).join('');
    refreshUpg();
  }
  // (only when it changed: rewriting the same text 10 times a second still made the browser lay the panel out again)
  function setText(node, t) { if (node.textContent !== t) node.textContent = t; }
  function refreshUpg() {
    // the BEST tag: the most wood for the price right now (Game.bestBuy), so the obvious button is the right one
    const best = Game.bestBuy();
    // hidden while that boost is already running and during its cooldown - never pushed at the player
    const vb = $('vBoost');
    if (vb) vb.classList.toggle('hidden', !(videoOffer('boost') && !(S().boosts.coin > 0)));
    const vl = $('vLuck');
    if (vl) vl.classList.toggle('hidden', !(videoOffer('luck') && !(S().boosts.luck > 0)));
    // free levels (5) of the cheapest upgrade the player can't afford yet, every 5 minutes, with what they are worth
    const vu = $('vUpg');
    if (vu) {
      const on = videoOffer('upgrade'), id = on && Game.videoUpgTarget();
      vu.classList.toggle('hidden', !id);
      if (id) {
        vu.dataset.id = id;
        const n = Game.videoUpgLevels(id);
        setText($('vUpgName'), `${Game.upg(id).n} +${n} level${n === 1 ? '' : 's'}`);
        setText($('vUpgWorth'), `Worth ${U.fmt(Game.videoUpgWorth(id))} wood - `);
      }
    }
    el.tabBody.querySelectorAll('.upg').forEach(node => {
      const id = node.dataset.upg, L = S().up[id], u = Game.upg(id);
      const req = Game.locked(id), maxed = L >= u.max, bc = Game.bulkCost(id, buyMode);
      node.classList.toggle('locked', !!req);
      node.classList.toggle('maxed', !req && maxed);
      node.classList.toggle('off', !req && !maxed && bc.total > S().coins);
      node.classList.toggle('best', id === best);
      setText(node.querySelector('.upg-name span'), req ? '' : 'Lv ' + L + (bc.n > 1 ? ' +' + bc.n : ''));
      setText(node.querySelector('.upg-desc'), req ? `Unlocks in the ${LAYERS[req].name}` : upgDesc(id));
      setHTML(node.querySelector('.upg-cost'), req ? Art.icon('lock') : maxed ? 'MAX' : coinIco() + U.fmt(bc.total));
    });
  }

  function card(e, extra) {
    const { next, pct } = barPct(e);
    return `<div class="tcard${extra || ''}" data-key="${e.key}" style="--rc:${RARITY[Game.rarOf(e.id)].c}">${toolImg(e.id, e.mut)}<div class="tc-lv">Lv ${e.level}</div>
      <div class="tc-name">${toolName(e.id, e.mut)}</div><div class="tc-sub">+${U.fmt(e.power * D.toolMult)}/chop</div>
      <div class="tc-bar"><i style="width:${pct}%"></i></div><div class="tc-sub">${next ? e.count + ' / ' + next : 'MAX'}</div></div>`;
  }
  function sigTools() {
    let lv = 0;
    for (const e of D.entries) lv += e.level;
    return D.entries.length + '_' + lv + '_' + D.slots;
  }
  function barPct(e) {
    const next = Game.nextLevelAt(e.level), prev = e.level > 1 ? Math.pow(3, e.level - 1) : 0;
    if (next) return { next, pct: ((e.count - prev) / (next - prev)) * 100 };
    return { next: null, pct: 100 };
  }
  // cheap per-tick pass: only the numbers move, the cards stay put
  function refreshTools() {
    for (const e of D.entries) {
      const n = toolNodes.get(e.key);
      if (!n) continue;
      const { next, pct } = barPct(e);
      const count = next ? e.count + ' / ' + next : 'MAX';
      if (n.count.textContent !== count) n.count.textContent = count;
      const power = '+' + U.fmt(e.power * D.toolMult) + '/chop';
      if (n.power.textContent !== power) n.power.textContent = power;
      const w = pct + '%';
      if (n.bar.style.width !== w) n.bar.style.width = w;
    }
  }
  function renderTools() {
    if (!D.entries.length) {
      el.tabBody.innerHTML = '<div class="empty-note">Fell the tree to find your first axe!<br><br>Every axe you find adds its damage to every chop you make.</div>';
      return;
    }
    const eq = new Set(D.belt.map(e => e.key));
    const keep = el.tabBody.scrollTop;
    el.tabBody.innerHTML = `<div class="explain">Your best <b>${D.slots}</b> axes hang on the rack by themselves and add <b>+${U.fmt(D.beltDmg)}</b> to every chop. Find <b>3 of the same axe</b> to forge it up a level (x2 power), up to Lv ${MAX_LEVEL}.</div>
      <div class="sec-head"><h3>Your axes</h3><small>${D.entries.length} kinds found</small></div>
      <div class="grid">${D.entries.map(e => card(e, eq.has(e.key) ? ' eq' : '')).join('')}</div>`;
    el.tabBody.scrollTop = keep;
    toolNodes.clear();
    el.tabBody.querySelectorAll('.tcard[data-key]').forEach(n => {
      const subs = n.querySelectorAll('.tc-sub');
      toolNodes.set(n.dataset.key, { power: subs[0], count: subs[1], bar: n.querySelector('.tc-bar i') });
    });
    toolSig = sigTools();
  }

  function rarestOwned() {
    let best = null, bestOdds = 0;
    for (const e of D.entries) {
      const odds = Game.baseOdds(e.id) / (e.mut ? MUTS[e.mut].chance : 1);
      if (odds > bestOdds) { bestOdds = odds; best = e; }
    }
    return best && { e: best, odds: bestOdds };
  }
  const idxToggle = () => `<div class="seg wide">${[['tools', 'Axes'], ['trees', `Trees ${D.treeIndex}/${LAYERS.length * TREE_KINDS.length}`], ['badges', `Badges ${D.badges}/${BADGES.length}`]].map(v => `<button data-iv="${v[0]}" class="${idxView === v[0] ? 'on' : ''}">${v[1]}</button>`).join('')}</div>`;
  function renderBadges() {
    const keep = el.tabBody.scrollTop, s = S();
    let h = idxToggle() + `<div class="explain">Every achievement is <b>+${Math.round(BADGE_GOLD * 100)}% wood forever</b>. You have <b>+${Math.round(D.badges * BADGE_GOLD * 100)}%</b>.</div><div class="badges">`;
    for (const b of BADGES) {
      const got = !!s.badges[b.id], v = Math.min(Game.badgeStat(b.k), b.v);
      h += `<div class="badge${got ? ' got' : ''}">${Art.icon(b.ico)}<div><b>${b.n}</b><small>${b.t}</small>${got ? '' : `<span class="bb"><i style="width:${(v / b.v) * 100}%"></i></span>`}</div></div>`;
    }
    el.tabBody.innerHTML = h + '</div>';
    el.tabBody.scrollTop = keep;
    indexSig = 'badges_' + D.badges;
  }
  // The Tree Index: every kind of tree in every forest you have reached. A kind you have felled shows in colour.
  function renderTrees() {
    const keep = el.tabBody.scrollTop, s = S();
    let h = idxToggle() + `<div class="explain">Fell every kind of tree in every forest: golden, apple, amber and nest trees, the rare <b>Rainbow</b> and <b>Ancient</b> trees, and the Elder Tree. Each one is <b>+${Math.round(TREE_INDEX_BONUS * 100)}% wood forever</b>. You have <b>+${Math.round(D.treeIndex * TREE_INDEX_BONUS * 100)}%</b>.</div>`;
    LAYERS.forEach((w, wi) => {
      if (wi > s.topLayer) return;
      let found = 0, cells = '';
      TREE_KINDS.forEach(k => {
        const has = s.treesFound[wi + '_' + k.k] > 0, odds = k.odds();
        if (has) found++;
        cells += `<div class="tcard tree${has ? '' : ' unknown'}"><img src="${Art.treeImg(wi, k.k)}" alt=""><div class="tc-name">${has ? k.n : '???'}</div><div class="tc-sub">${odds ? U.odds(odds) : 'every 3h'}</div></div>`;
      });
      h += `<div class="sec-head"><h3>${w.name}</h3><small>${found} / ${TREE_KINDS.length}</small></div><div class="grid">${cells}</div>`;
    });
    if (s.topLayer < LAYERS.length - 1) h += `<p class="track-note">${LAYERS.length - 1 - s.topLayer} more forests to find.</p>`;
    el.tabBody.innerHTML = h;
    el.tabBody.scrollTop = keep;
    indexSig = 'trees_' + D.treeIndex + '_' + s.topLayer;
  }
  function renderIndex() {
    if (idxView === 'badges') return renderBadges();
    if (idxView === 'trees') return renderTrees();
    const total = TOOLS.length * MUTS.length, keep = el.tabBody.scrollTop;
    const r = rarestOwned();
    let h = idxToggle() + `<div class="explain">Find all <b>8 axes of a forest</b> to master it: <b>+${Math.round(LAYER_MASTERY * 100)}% chopping</b> forever, for every axe you own. Worth going back for.</div>`;
    h += `<div class="statline"><span>Discovered ${D.index} / ${total}</span><span>+${Math.round(D.index * INDEX_BONUS * 100)}% wood</span></div>`;
    h += `<div class="statline"><span>Forests mastered ${D.mastered} / ${LAYERS.length * MUTS.length}</span><span>+${Math.round((D.masteryMult - 1) * 100)}% chopping</span></div>`;
    h += `<div class="statline shards"><span>${shardIco()} Sap <small>from duplicates</small></span><span id="shardVal">${U.fmt(S().shards)}</span></div>`;
    h += `<div class="explain">Every duplicate axe drips <b>sap</b>. Tap a missing axe to <b>craft</b> it - handy for the rarest Golden and Rainbow finds.</div>`;
    h += r ? `<div class="statline"><span>Rarest find</span><span style="color:${r.e.mut ? MUTS[r.e.mut].c : RARITY[Game.rarOf(r.e.id)].c}">${toolName(r.e.id, r.e.mut)} <em>${U.odds(r.odds)}</em></span></div>` : '';
    h += `
      <div class="sec-head" style="margin-top:.5rem"><h3>Index</h3><div class="seg">${MUTS.map((m, i) => `<button data-mut="${i}" class="${idxMut === i ? 'on' : ''}">${m.n || 'Normal'}</button>`).join('')}</div></div>`;
    const uHas = S().tools[ULTRA_ID + '_' + idxMut] > 0;
    const uOdds = U.odds(Game.baseOdds(ULTRA_ID) / (idxMut ? MUTS[idxMut].chance : 1));
    h += `<div class="sec-head" style="margin-top:.2rem"><h3>Beyond the forests</h3><small>${uHas ? '1 / 1' : '0 / 1'}</small></div>
      <div class="grid"><div class="tcard ultra${uHas ? '' : ' unknown'}" style="--rc:${RARITY[ULTRA_RARITY].c}">${toolImg(ULTRA_ID, idxMut)}<div class="tc-name">${uHas ? TOOLS[ULTRA_ID].n : '???'}</div><div class="tc-sub">${uOdds}</div></div></div>`;
    LAYERS.forEach((w, wi) => {
      let found = 0, cells = '';
      for (let s = 0; s < 8; s++) {
        const id = toolId(wi, s), has = S().tools[id + '_' + idxMut] > 0;
        if (has) found++;
        const odds = U.odds(Game.baseOdds(id) / (idxMut ? MUTS[idxMut].chance : 1));
        const cost = has ? 0 : Game.craftCost(id, idxMut);
        const craft = has ? '' : isFinite(cost) ? ` data-craft="${id}_${idxMut}" data-cost="${cost}"` : '';
        const tag = has || !isFinite(cost) ? '' : `<div class="tc-craft">${shardIco()}${U.fmt(cost)}</div>`;
        cells += `<div class="tcard${has ? '' : ' unknown'}"${craft} style="--rc:${RARITY[SLOT_R[s]].c}">${toolImg(id, idxMut)}${tag}<div class="tc-name">${has ? TOOLS[id].n : '???'}</div><div class="tc-sub">${odds}</div></div>`;
      }
      const done = found === 8;
      h += `<div class="sec-head"><h3>${w.name}</h3><small>${done ? `<span class="mastered">MASTERED +${Math.round(LAYER_MASTERY * 100)}%</span>` : found + ' / 8'}</small></div><div class="grid">${cells}</div>`;
    });
    el.tabBody.innerHTML = h;
    el.tabBody.scrollTop = keep;
    indexSig = D.index + '_' + idxMut + '_' + D.mastered + '_' + S().topLayer;
    refreshIndex();
  }
  // cheap in-place pass: which missing axes can you afford to craft right now
  function refreshIndex() {
    const sv = $('shardVal'), have = S().shards;
    if (sv) sv.textContent = U.fmt(have);
    el.tabBody.querySelectorAll('[data-craft]').forEach(n => n.classList.toggle('afford', Number(n.dataset.cost) <= have));
  }
  function askCraft(key) {
    const [id, mut] = key.split('_').map(Number), cost = Game.craftCost(id, mut);
    if (S().tools[key] > 0 || !isFinite(cost)) return;
    const can = S().shards >= cost;
    modal(`<h2>Craft this axe?</h2><div class="finds"><div class="tcard" style="--rc:${RARITY[Game.rarOf(id)].c}">${toolImg(id, mut)}<div class="tc-name">${toolName(id, mut)}</div><div class="tc-sub">${RARITY[Game.rarOf(id)].n}</div></div></div>
      <p>Costs ${shardIco()} <b>${U.fmt(cost)}</b> sap. You have ${U.fmt(S().shards)}.</p>
      <div class="row"><button class="btn grey" data-close>Not now</button><button class="btn ${can ? 'green' : 'off'}" id="craftYes">${shardIco()} Craft</button></div>`, m => {
      m.querySelector('#craftYes').onclick = () => {
        if (!Game.craft(id, mut)) { Sfx.play('deny'); wiggle(m.querySelector('#craftYes')); return; }
        closeModal(); Sfx.play('star'); flash('#ffb52e', 0.5);
      };
    });
  }

  // ---------------- the Lucky Wheel (from Mine) ----------------
  // A full-screen moment: labelled segments, chasing rim lights, a wind-up, a blur at full speed, a pointer that kicks
  // on every peg, an overshoot that settles back, then the winning slice glows and confetti flies.
  const WICO = p => Art.icon(p.k === 'coins' ? 'coin' : p.k === 'boost' ? (p.b[0] === 'luck' ? 'luck' : 'coin') : p.k === 'shards' ? 'shard' : p.k === 'nest' ? 'chest' : p.k === 'gems' ? 'gem' : 'tools');
  const WLABEL = p => (p.k === 'coins' ? (p.secs >= 900 ? 'BIG WOOD' : 'WOOD') : p.k === 'boost' ? (p.b[0] === 'luck' ? 'x2 LUCK' : 'x2 WOOD') : p.k === 'shards' ? 'SAP' : p.k === 'nest' ? 'NEST' : p.k === 'gems' ? 'SEEDS' : 'LEGEND');
  function wheelSVG() {
    const n = WHEEL.length, seg = 360 / n, R = 150, C = 170;
    const pt = (a, r) => [C + r * Math.sin(a * Math.PI / 180), C - r * Math.cos(a * Math.PI / 180)];
    let segs = '', lines = '', pegs = '';
    WHEEL.forEach((p, i) => {
      const a0 = i * seg - seg / 2, a1 = a0 + seg, [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R);
      const [ix, iy] = pt(i * seg, R * 0.56), [tx, ty] = pt(i * seg, R * 0.83);
      const ico = WICO(p).replace('<svg ', `<svg x="${(ix - 21).toFixed(1)}" y="${(iy - 21).toFixed(1)}" width="42" height="42" `);
      segs += `<g class="wseg" data-i="${i}"><path d="M${C} ${C}L${x0.toFixed(1)} ${y0.toFixed(1)}A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${p.c}"/>
        <g transform="rotate(${i * seg} ${ix.toFixed(1)} ${iy.toFixed(1)})">${ico}</g>
        <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" transform="rotate(${i * seg} ${tx.toFixed(1)} ${ty.toFixed(1)})" class="wlab">${WLABEL(p)}</text></g>`;
      const [lx, ly] = pt(a0, R), [px, py] = pt(a0, R + 1);
      lines += `<path d="M${C} ${C}L${lx.toFixed(1)} ${ly.toFixed(1)}"/>`;
      pegs += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5"/>`;
    });
    const bulbs = Array.from({ length: 24 }, (_, i) => { const [x, y] = pt(i * 15 + 7.5, R + 17); return `<circle class="bulb" style="animation-delay:${(-i * 0.05).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>`; }).join('');
    return `<svg class="wheelsvg" viewBox="0 0 340 360">
      <defs><radialGradient id="wsh"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient>
        <linearGradient id="wrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c98b3a"/><stop offset="1" stop-color="#6b4024"/></linearGradient>
        <linearGradient id="whub" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffc928"/><stop offset="1" stop-color="#d98a00"/></linearGradient></defs>
      <ellipse cx="${C}" cy="${C + R + 30}" rx="${R * 0.8}" ry="10" fill="#000" opacity=".35"/>
      <circle cx="${C}" cy="${C}" r="${R + 26}" fill="url(#wrim)" stroke="#14122e" stroke-width="6"/>
      <circle cx="${C}" cy="${C}" r="${R + 8}" fill="#ffd23e" stroke="#14122e" stroke-width="4"/>
      <g class="bulbs">${bulbs}</g>
      <g class="wrot">${segs}<circle cx="${C}" cy="${C}" r="${R}" fill="url(#wsh)"/>
        <g class="wlines" stroke="#14122e" stroke-width="4" stroke-linecap="round">${lines}</g>
        <circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#14122e" stroke-width="5"/>
        <g class="wpegs" fill="#fff6dc" stroke="#14122e" stroke-width="2.5">${pegs}</g></g>
      <circle cx="${C}" cy="${C}" r="27" fill="url(#whub)" stroke="#14122e" stroke-width="5"/>
      <path d="M${C} ${C - 15}l4.4 9 9.8 1.4-7.1 6.9 1.7 9.8-8.8-4.6-8.8 4.6 1.7-9.8-7.1-6.9 9.8-1.4z" fill="#fff" stroke="#14122e" stroke-width="2.5" stroke-linejoin="round"/>
      <g class="wflap"><path d="M${C - 19} 4H${C + 19}L${C} 46Z" fill="#ff4d6d" stroke="#14122e" stroke-width="5" stroke-linejoin="round"/>
        <path d="M${C - 11} 9H${C - 2}L${C - 4} 22Z" fill="#fff" opacity=".55"/><circle cx="${C}" cy="10" r="5" fill="#ffd23e" stroke="#14122e" stroke-width="2.5"/></g></svg>`;
  }
  function confetti(box, n) {
    const cols = ['#ffd23e', '#ff4d6d', '#62e36d', '#4fb0ff', '#c07bff', '#ff9de0', '#fff'];
    for (let k = 0; k < n; k++) {
      const c = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 45;
      c.style.background = cols[k % cols.length];
      if (k % 3 === 0) c.style.borderRadius = '50%';
      box.appendChild(c);
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d * 0.8;
      c.animate([{ transform: 'translate(0, 0) rotate(0) scale(.6)', opacity: 1 },
        { transform: `translate(${dx}vmin, ${dy - 10}vmin) rotate(${360 + Math.random() * 360}deg) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx * 1.15}vmin, ${dy + 35}vmin) rotate(${720 + Math.random() * 360}deg) scale(.8)`, opacity: 0 }],
        { duration: 1600 + Math.random() * 900, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }).finished.then(() => c.remove(), () => {});
    }
  }
  function showWheel() {
    if (!Game.wheelReady()) return;
    modal(`<div class="obg" style="--rc:#ffb52e"></div><div class="orays wrays" style="--rc:#ffd23e"></div>
      <button class="wx" id="wX" aria-label="Close">&times;</button>
      <div class="wtitle">LUCKY WHEEL<small>one free spin every day</small></div>
      <div class="wheel big">${wheelSVG()}</div>
      <div class="wfoot"><button class="btn green wspin" id="wSpin">${Art.icon('star')} SPIN!</button></div><div class="wconf"></div>`, m => {
      const st = m.querySelector('.ostage'), wheel = m.querySelector('.wheel'), rot = m.querySelector('.wrot'), flap = m.querySelector('.wflap');
      rot.style.transformOrigin = '170px 170px'; flap.style.transformOrigin = '170px 8px';
      m.querySelector('#wX').onclick = closeModal;
      m.querySelector('#wSpin').onclick = () => {
        const r = Game.spinWheel(); if (!r) return;
        Sfx.play('buy');
        m.querySelector('#wX').classList.add('hidden');
        m.querySelector('.wfoot').classList.add('gone');
        st.classList.add('spinning');
        const n = WHEEL.length, seg = 360 / n, jitter = (Math.random() - 0.5) * seg * 0.55, over = 4 + Math.random() * 3;
        const target = 360 * 7 + (360 - r.i * seg) + jitter;
        const WIND = 420, T = 4600, SETTLE = 520;
        let t0 = 0, lastPeg = 0, lastAng = 0, lastT = 0, blur = -1;
        const setRot = ang => {
          rot.style.transform = `rotate(${ang}deg)`;
          const peg = Math.floor((ang + seg / 2) / seg);
          if (peg !== lastPeg) {
            lastPeg = peg; Sfx.play('tick');
            flap.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-24deg)' }, { transform: 'rotate(0)' }], { duration: 140, easing: 'ease-out' });
          }
        };
        const step = now => {
          if (!t0) { t0 = now; lastT = now; }
          const t = now - t0;
          let ang;
          if (t < WIND) { const k = t / WIND; ang = -14 * Math.sin(k * Math.PI / 2); }                       // a wind-up backwards
          else if (t < WIND + T) { const k = (t - WIND) / T; ang = -14 + (target + over + 14) * (1 - Math.pow(1 - k, 3.6)); }   // the spin
          else if (t < WIND + T + SETTLE) { const k = (t - WIND - T) / SETTLE; ang = target + over * (1 - (0.5 - 0.5 * Math.cos(k * Math.PI))); }  // settles back
          else ang = target;
          // motion blur while it is really moving (not in lite mode: a blur filter on a big SVG is costly on a phone)
          const v = Math.abs(ang - lastAng) / Math.max(1, now - lastT), b = Fx.lite ? 0 : Math.min(3, Math.round(v * 2.4 * 2) / 2);
          if (b !== blur) { blur = b; wheel.style.filter = b > 0.4 ? `blur(${b}px)` : ''; }
          lastAng = ang; lastT = now;
          setRot(ang);
          if (t < WIND + T + SETTLE) { requestAnimationFrame(step); return; }
          wheel.style.filter = '';
          st.classList.remove('spinning'); st.classList.add('burst', 'won');
          m.querySelectorAll('.wseg').forEach(g => g.classList.toggle(+g.dataset.i === r.i ? 'win' : 'dim', true));
          Sfx.play('goal'); setTimeout(() => Sfx.play('drop', 4), 120);
          wheel.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
          confetti(m.querySelector('.wconf'), Fx.lite ? 30 : 70);
          const o = r.out;
          const big = o.tool ? toolImg(o.tool.id, o.tool.mut) : WICO(r.p);
          const what = o.coins ? `+${U.fmt(o.coins)} wood` : o.boost ? `${boostName(o.boost[0])} for ${U.time(o.boost[1])}` : o.shards ? `+${U.fmt(o.shards)} sap`
            : o.gems ? `+${gemTxt(o.gems)}` : o.tool ? `${toolName(o.tool.id, o.tool.mut)} <span style="color:${RARITY[o.tool.rar].c}">${RARITY[o.tool.rar].n}</span>` : o.nest ? 'The Big Nest is full!' : r.p.t;
          const card = document.createElement('div');
          card.className = 'wprize';
          card.style.setProperty('--pc', r.p.c);
          card.innerHTML = `<div class="wp-ico">${big}</div><div class="wp-txt"><small>YOU WON</small><b>${what}</b><small>Next free spin tomorrow</small></div><button class="btn green" id="wOk">${o.nest ? 'Open it!' : 'Collect!'}</button>`;
          st.appendChild(card);
          card.animate([{ transform: 'translate(-50%, 30%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.06)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
          card.querySelector('#wOk').onclick = () => { closeModal(); if (o.nest) Game.openChest(); if (tab === 'quests') renderDaily(); };
          if (o.tool) SDK.happytime();
        };
        requestAnimationFrame(step);
      };
    }, true, true);
  }

  // ---------------- the Daily tab ----------------
  function msToMidnight() {
    const d = new Date(), m = new Date(d); m.setHours(24, 0, 0, 0);
    return (m - d) / 1000;
  }
  function renderDaily() {
    const s = S(), ll = Game.luckyLayer();
    let h = `<div class="dcard wheelcard"><div class="dc-top">${Art.icon('wheel')}<b>Lucky Wheel</b></div><small>One free spin every day: wood, boosts, sap, seeds, a full Big Nest or a Legendary axe.</small><button id="wheelBtn" class="btn small wheelbtn">Spin!</button></div>
      <div class="streak">${Art.icon('fire')}<div><b id="stN"></b><small id="stSub"></small></div></div>
      <div class="tomorrow"><b>${Art.icon('star')} Come back tomorrow for</b><ul id="tmList"></ul></div>
      <div class="twin">
        <div class="dcard"><div class="dc-top">${Art.icon('chest')}<b>The Big Nest</b></div><small>Fills while you're away. Its Golden Egg always holds a Legendary+.</small>
          <div class="q-bar"><i id="chFill"></i><span id="chTxt"></span></div><button id="chestBtn" class="btn green small">Open</button></div>
        <div class="dcard"><div class="dc-top">${Art.icon('geode')}<b>The Elder Tree</b></div><small>Every ${GEODE_EVERY / 3600}h. ${GEODE_DROPS} Epic+ axes, x${GEODE_GOLD} wood.</small>
          <div class="q-bar"><i id="geFill"></i><span id="geTxt"></span></div><button id="geodeBtn" class="btn purple small">Call it</button></div>
      </div>`;
    if (ll >= 0) h += `<div class="statline lucky-day"><span>${Art.icon('luck')} Today's lucky forest</span><span>${LAYERS[ll].name} &middot; x${LUCKY_LAYER_LUCK} luck</span></div>`;
    h += `<div class="explain">Three new quests every day. Each pays <b>${gemIco()} ${gemTxt(Game.questGems())}</b> and wood, and finishing all three adds a guaranteed <b>Epic or better</b> axe.</div>`;
    h += `<div class="sec-head"><h3>Today's quests</h3><small id="qReset"></small></div>`;
    s.quest.list.forEach((q, i) => {
      const def = QUESTS[q.i];
      h += `<div class="quest" data-q="${i}"><div class="q-top"><span class="q-t">${def.t(def.n)}</span><button class="q-swap hidden" data-swap="${i}" aria-label="Swap this quest for a new one (video)">${videoIco()}&#8635;</button><button class="q-claim" data-claim="${i}"></button></div>
        <div class="q-bar"><i></i><span></span></div></div>`;
    });
    h += `<div class="statline q-bonus"><span>${Art.icon('tools')} All three: an Epic or better axe</span><span id="qBonus"></span></div>`;
    el.tabBody.innerHTML = h;
    refreshDaily();
  }
  function refreshDaily() {
    const s = S();
    el.tabBody.querySelectorAll('.quest').forEach(n => {
      const q = s.quest.list[Number(n.dataset.q)];
      if (!q) return;
      const def = QUESTS[q.i], done = q.p >= def.n, pct = Math.min(q.p / def.n, 1) * 100;
      n.classList.toggle('done', done && !q.claimed);
      n.classList.toggle('claimed', q.claimed);
      n.querySelector('.q-bar i').style.width = pct + '%';
      setHTML(n.querySelector('.q-bar span'), q.claimed ? 'Done' : U.fmt(Math.min(q.p, def.n)) + ' / ' + U.fmt(def.n));
      setHTML(n.querySelector('.q-claim'), q.claimed ? Art.icon('star') : done ? 'CLAIM' : `${gemIco()}${Game.questGems()}`);
      n.querySelector('.q-swap').classList.toggle('hidden', !(videoOffer('swap') && !q.claimed && !done));
    });
    const r = $('qReset');
    if (r) r.textContent = 'New quests in ' + U.time(msToMidnight());
    const b = $('qBonus');
    if (b) b.textContent = s.quest.bonus ? 'Claimed' : s.quest.list.filter(q => q.claimed).length + ' / ' + s.quest.list.length;
    if (!$('stN')) return;
    const n = s.streak.n, pct = Math.round(STREAK_LUCK * Math.min(n, STREAK_CAP) * 100);
    $('stN').textContent = `${n}-day streak · +${pct}% luck`;
    $('stSub').textContent = n < STREAK_CAP ? `Play tomorrow for +${Math.round(STREAK_LUCK * (n + 1) * 100)}%. Miss a day and it resets.` : 'Maxed! Keep it alive by playing every day.';
    // what tomorrow brings, so leaving today has a reason to come back
    // (claimed today: tomorrow is the next day of the chain; not claimed yet: today's is dailyNextDay, tomorrow the one after)
    const after = d => (d >= DAILY.length ? 1 : d + 1);
    const day = Game.dailyReady() ? after(Game.dailyNextDay()) : after(s.dailyDay);
    const tm = [`${Art.icon('wheel')} A free spin of the Lucky Wheel`, `${Art.icon('chest')} Day ${day} reward: ${dayLabel(DAILY[day - 1], day)}`,
      `${Art.icon('fire')} Your streak: +${Math.round(STREAK_LUCK * Math.min(n + 1, STREAK_CAP) * 100)}% luck`, `${Art.icon('quest')} Three new quests`];
    setHTML($('tmList'), tm.map(t => `<li>${t}</li>`).join(''));
    const wb = $('wheelBtn');
    if (wb) { const r = Game.wheelReady(); wb.classList.toggle('off', !r); setHTML(wb, r ? `${Art.icon('wheel')} Spin!` : Game.wheelOpen() ? 'Next spin in ' + U.time(msToMidnight()) : `Find ${WHEEL_OPEN_DROPS} axes first`); }
    const cf = Game.chestFill();
    $('chFill').style.width = cf * 100 + '%';
    $('chTxt').textContent = cf >= 1 ? 'Full!' : 'Full in ' + U.time(Game.chestLeft());
    $('chestBtn').classList.toggle('off', cf < 1);
    const gl = Game.geodeLeft(), active = !!s.geode;
    $('geFill').style.width = (active ? 100 : (1 - gl / GEODE_EVERY) * 100) + '%';
    $('geTxt').textContent = active ? 'Here now - chop it!' : Game.geodeReady() ? 'Ready!' : 'Ready in ' + U.time(gl);
    $('geodeBtn').classList.toggle('off', !Game.geodeReady());
  }

  function renderRebirth() {
    el.tabBody.innerHTML = `<div class="rb"><div class="gemhead">${gemIco()}<b id="gemVal"></b><small>seeds</small></div>
      <p>Replanting grows the forest back from the start for <b>seeds</b>. Seeds buy permanent upgrades below.<br>You keep every axe, all forge levels, your Index, sap, seeds and the Buzz Saw.</p>
      <div class="bar"><i id="rbFill"></i><span id="rbText"></span></div>
      <button id="rebirthBtn" class="btn green">${Art.icon('rebirth')} <span id="rbBtnTxt">REPLANT</span></button></div>
      <div class="sec-head" style="margin-top:1rem"><h3>Seed shop</h3><small>kept forever</small></div>
      <div class="explain" id="gsNote">The seed shop opens after your <b>first Replant</b>. Seeds you earn before then are kept for it.</div>` +
      GEM_UPS.map(u => `<button class="upg gup" data-gup="${u.id}"><span class="upg-ico">${Art.icon(u.ico)}</span><span class="upg-txt"><span class="upg-name">${u.n}<span></span></span><span class="upg-desc"></span></span><span class="upg-cost"></span></button>`).join('');
    refreshRebirth();
  }
  function refreshRebirth() {
    if (!$('rbFill')) return;
    const s = S(), pend = Game.pendingGems();
    $('gemVal').textContent = U.fmt(s.gems);
    if (pend < 1) {
      $('rbFill').style.width = U.clamp(s.run / GEM_BASE, 0, 1) * 100 + '%';
      $('rbText').textContent = `${U.fmt(s.run)} / ${U.fmt(GEM_BASE)} wood ${s.rebirths ? 'this run to earn a seed' : 'for your first seed'}`;
    } else {
      const lo = Game.gemsFor(s.run) > 0 ? Game.gemAt(pend) : 0, hi = Game.nextGemAt();
      $('rbFill').style.width = U.clamp((s.run - lo) / (hi - lo), 0, 1) * 100 + '%';
      const deep = Game.gemMult() > 1 ? ` (Deep Woods +${Math.round((DEEP_GEM_BONUS - 1) * 100)}%)` : '';
      $('rbText').textContent = `+${gemTxt(pend)} now${deep} · next at ${U.fmt(hi)} wood`;
    }
    $('rbBtnTxt').textContent = pend >= 1 ? `REPLANT  +${U.fmt(pend)}` : 'REPLANT';
    $('rebirthBtn').classList.toggle('off', pend < 1);
    const open = Game.gemShopOpen();
    const note = $('gsNote');
    if (note) note.classList.toggle('hidden', open);
    el.tabBody.querySelectorAll('.gup').forEach(node => {
      const u = Game.gemUp(node.dataset.gup), L = s.gup[u.id], c = Game.gemCost(u.id), maxed = !isFinite(c);
      node.classList.toggle('maxed', maxed);
      node.classList.toggle('locked', !open);
      node.classList.toggle('off', !maxed && c > s.gems);
      node.querySelector('.upg-name span').textContent = 'Lv ' + L;
      node.querySelector('.upg-desc').textContent = u.d(L);
      setHTML(node.querySelector('.upg-cost'), maxed ? 'MAX' : gemIco() + U.fmt(c));
    });
  }
  function doRebirth() {
    const pend = Game.pendingGems();
    if (pend < 1) { Sfx.play('deny'); wiggle($('rebirthBtn')); return; }
    const start = LAYERS[Math.min(S().gup.gstart, LAYERS.length - 1)].name;
    modal(`<h2>Replant for ${gemIco()} ${gemTxt(pend)}?</h2><p>Wood, upgrades, rack slots, unlocked forests and tree rings reset - you start again in the <b>${start}</b>.<br>Axes, forge levels, Index, sap, seeds and the Buzz Saw stay forever.</p>
      <div class="row"><button class="btn grey" data-close>Not yet</button><button class="btn green" id="rbYes">${Art.icon('rebirth')} Replant</button></div>`, m => {
      m.querySelector('#rbYes').onclick = () => { closeModal(); Game.rebirth(); };
    });
  }

  // ---------------- modals / toasts ----------------
  // full: a whole-screen stage instead of a sheet (the Lucky Wheel)
  function modal(html, mount, locked, full) {
    modalOpen = true;
    el.coach.classList.add('hidden');
    el.modal.classList.toggle('full', !!full);
    el.modal.innerHTML = full ? `<div class="ostage">${html}</div>` : `<div class="sheet">${locked ? '' : '<button class="close" data-close>&times;</button>'}${html}</div>`;
    el.modal.classList.remove('hidden');
    el.modal.onclick = e => { if (e.target.closest('[data-close]') || (e.target === el.modal && !locked)) closeModal(); };
    if (mount) mount(el.modal);
    SDK.gameplayStop();
  }
  function closeModal() {
    modalOpen = false;
    el.modal.classList.add('hidden');
    el.modal.innerHTML = '';
    if (started) SDK.gameplayStart();
    if (modalQueue.length) { setTimeout(modalQueue.shift(), 220); return; }
    coachStep();
  }
  function queueModal(fn) { if (modalOpen) modalQueue.push(fn); else fn(); }
  function toast(html) {
    const t = document.createElement('div');
    t.className = 'toast'; t.innerHTML = html;
    // the message goes in one span beside its icon: loose text and <b>s as flex items wrapped into columns on a phone
    const msg = document.createElement('span');
    [...t.childNodes].forEach((n, i) => { if (!(i === 0 && /^(svg|img)$/i.test(n.nodeName))) msg.appendChild(n); });
    t.appendChild(msg);
    t.addEventListener('animationend', () => t.remove());
    el.toasts.appendChild(t);
    while (el.toasts.children.length > 3) el.toasts.firstChild.remove();
  }

  function showOdds() {
    const w = Game.rollWeights(), sum = w.reduce((a, b) => a + b, 0), li = S().layer;
    const parts = [`${D.rockLv} rings +${Math.round((D.rockLuck - 1) * 100)}%`, `streak +${Math.round((D.streakLuck - 1) * 100)}%`];
    if (D.situLuck > 1) parts.push(`boosts +${Math.round((D.situLuck - 1) * 100)}%`);
    let h = `<h2>${LAYERS[li].name}</h2><p>Every tree you fell drops one axe.<br>Your luck: x${D.luck.toFixed(2)} (${parts.join(', ')}) &middot; Golden ${U.odds(1 / MUTS[1].chance)} &middot; Rainbow ${U.odds(1 / MUTS[2].chance)}</p>`;
    const uHas = [0, 1, 2].some(m => S().tools[ULTRA_ID + '_' + m] > 0);
    h += '<div class="slist">';
    h += `<div class="odds-row ultra${uHas ? '' : ' unknown'}">${toolImg(ULTRA_ID, 0)}<div class="o-name">${uHas ? TOOLS[ULTRA_ID].n : '???'}<small style="color:${RARITY[ULTRA_RARITY].c}">${RARITY[ULTRA_RARITY].n} &middot; any forest</small></div>
      <div class="o-pct">${(ULTRA_CHANCE * D.rareLuck * 100).toFixed(5)}%<small>${U.odds(1 / (ULTRA_CHANCE * D.rareLuck))}</small></div></div>`;
    for (let s = 7; s >= 0; s--) {
      const id = toolId(li, s), has = [0, 1, 2].some(m => S().tools[id + '_' + m] > 0), pct = (w[s] / sum) * 100;
      h += `<div class="odds-row${has ? '' : ' unknown'}">${toolImg(id, 0)}<div class="o-name">${has ? TOOLS[id].n : '???'}<small style="color:${RARITY[SLOT_R[s]].c}">${RARITY[SLOT_R[s]].n}</small></div>
        <div class="o-pct">${pct >= 1 ? pct.toFixed(1) : pct >= 0.01 ? pct.toFixed(2) : pct.toFixed(4)}%<small>${U.odds(sum / w[s])}</small></div></div>`;
    }
    // the list scrolls inside the card; the card itself never does (title and explanation stay in view)
    modal(h + '</div>', m => m.querySelector('.sheet').classList.add('listsheet'));
  }

  function showSettings() {
    const s = S();
    // the stats sit in two columns so the buttons stay in view in a short player (720p and below)
    modal(`<h2>Settings</h2><div class="stats slist">
      <div class="statline"><span>Axes found</span><span>${U.fmt(s.drops)}</span></div>
      <div class="statline"><span>Chops</span><span>${U.fmt(s.clicks)}</span></div>
      <div class="statline"><span>Total wood chopped</span><span>${U.fmt(s.total)}</span></div>
      <div class="statline"><span>Replants</span><span>${s.rebirths}</span></div>
      <div class="statline"><span>Seeds earned</span><span>${U.fmt(s.gemsTotal)}</span></div>
      <div class="statline"><span>Oldest tree</span><span>${s.bestRockLv} rings</span></div>
      <div class="statline"><span>Axes crafted</span><span>${s.crafted}</span></div>
      <div class="statline"><span>Daily quests done</span><span>${s.questsDone}</span></div>
      <div class="statline"><span>Day streak</span><span>${s.streak.n}</span></div>
      <div class="statline"><span>Nests opened</span><span>${s.chests}</span></div>
      <div class="statline"><span>Elder Trees felled</span><span>${s.geodes}</span></div>
      <div class="statline"><span>Dominoes</span><span>${s.frenzies}</span></div>
      <div class="statline"><span>Special trees</span><span>${s.specialHit}</span></div>
      <div class="statline"><span>Achievements</span><span>${D.badges} / ${BADGES.length}</span></div>
      <div class="statline"><span>Tree Index</span><span>${D.treeIndex} / ${LAYERS.length * TREE_KINDS.length}</span></div>
      <div class="statline"><span>Lumber yard</span><span>${D.yard + 1} / ${YARD.length}</span></div>
      <div class="statline"><span>Giant Oaks felled</span><span>${s.bossWins}</span></div>
      <div class="statline"><span>Time played</span><span>${U.time(s.t)}</span></div></div>
      <div class="row"><button class="btn green" id="setSound">${s.muted ? 'Sound: OFF' : 'Sound: ON'}</button><button class="btn green" id="setVibe">${s.vibe === false ? 'Vibration: OFF' : 'Vibration: ON'}</button><button class="btn red" id="setReset">Reset save</button></div>
      <p class="legal">${SDK.saves || 'Your progress is saved on this device.'} This game collects no personal data and has no accounts of its own${Ads.enabled ? '. It shows occasional video ads, which the site you are playing on provides.' : ' and shows no ads.'}</p>`, m => {
      // the stats scroll inside the card on a short screen; the buttons and the note always stay in view
      m.querySelector('.sheet').classList.add('listsheet');
      m.querySelector('#setSound').onclick = e => { s.muted = !s.muted; Sfx.setMuted(s.muted); renderSound(); e.currentTarget.textContent = s.muted ? 'Sound: OFF' : 'Sound: ON'; };
      // a felled tree buzzes the phone (a short tick, a longer one for the Elder Tree); some players don't want it
      m.querySelector('#setVibe').onclick = e => { s.vibe = s.vibe === false; e.currentTarget.textContent = s.vibe ? 'Vibration: ON' : 'Vibration: OFF'; if (s.vibe && navigator.vibrate) { try { navigator.vibrate(18); } catch (er) { /* not allowed */ } } };
      let armed = false;
      m.querySelector('#setReset').onclick = e => {
        if (!armed) { armed = true; e.currentTarget.textContent = 'Tap again to erase!'; return; }
        Game.reset(); closeModal(); viewLayer = 0; dirty.belt = true;
        el.stage.classList.remove('storm', 'goldhour', 'frenzy'); renderDomino();
        el.feed.innerHTML = ''; renderLayer(); setTab('upg', true);
      };
    });
  }

  // Seven day comeback chain. Shown once a day, on the first visit.
  function dayIcon(d) {
    if (d.tool) return Art.icon('tools');
    if (d.boost) return Art.icon(d.boost[0] === 'luck' ? 'luck' : 'coin');
    return Art.icon('coin');
  }
  function dayLabel(d, day) {
    const r = Game.dailyReward(day);
    if (r.tool) return 'Legendary+ axe';
    if (r.boost) return boostName(r.boost[0]);
    return U.fmt(r.coins) + ' wood';
  }
  function showDaily() {
    if (!Game.dailyReady()) return;
    const day = Game.dailyNextDay();
    const r = Game.dailyReward(day);
    const chips = DAILY.map((d, i) => {
      const n = i + 1, done = n < day, now = n === day;
      return `<div class="day${done ? ' done' : now ? ' now' : ''}"><span class="d-n">Day ${n}</span>${dayIcon(d)}<span class="d-r">${dayLabel(d, n)}</span></div>`;
    }).join('');
    const reward = r.tool
      ? `<div class="big-num">${Art.icon('tools')} A Legendary or better axe</div><p>plus ${coinIco()} ${U.fmt(r.coins)} wood</p>`
      : r.boost ? `<div class="big-num">${Art.icon(r.boost[0] === 'luck' ? 'luck' : 'coin')} ${boostName(r.boost[0])}</div><p>for ${U.time(r.boost[1])}</p>`
      : `<div class="big-num">${coinIco()} +${U.fmt(r.coins)}</div>`;
    modal(`<h2>Day ${day} reward</h2><p>Come back tomorrow to keep the streak going.<br>Miss a day and it starts again at day 1.</p>
      <div class="days">${chips}</div>${reward}
      <div class="row"><button class="btn green" id="dayClaim">Claim</button></div>`, m => {
      m.querySelector('#dayClaim').onclick = () => {
        const got = Game.claimDaily();
        closeModal();
        if (got && got.got) toast(`${toolImg(got.got.id, got.got.mut)} Day 7: <b>${toolName(got.got.id, got.got.mut)}</b>`);
        Sfx.play('goal');
      };
    }, true);
  }

  // The Big Nest: the Golden Egg wobbles, cracks along its zigzag, and the axe comes out with the rest of the haul.
  // The timings here match the CSS (.egg-whole, .egg-top, .egg-reward).
  function showEgg(r) {
    const t = r.tool, odds = Game.baseOdds(t.id) / (t.mut ? MUTS[t.mut].chance : 1);
    modal(`<h2>The Big Nest</h2><div class="eggshow">${Art.eggScene()}</div>
      <div class="egg-reward"><div class="finds"><div class="tcard" style="--rc:${t.mut ? MUTS[t.mut].c : RARITY[t.rar].c}">${toolImg(t.id, t.mut)}<div class="tc-name">${toolName(t.id, t.mut)}</div><div class="tc-sub">${RARITY[t.rar].n} &middot; ${U.odds(odds)}</div></div></div>
      <p>${t.isNew ? '<b>New!</b> ' : ''}plus ${coinIco()} <b>+${U.fmt(r.coins)}</b> wood and ${shardIco()} <b>+${U.fmt(r.shards)}</b> sap</p>
      <div class="row"><button class="btn green" data-close>Nice!</button></div></div>`);
    Sfx.play('star');
    setTimeout(() => { Sfx.play('crack'); flash('#ffd23e', 0.6); }, 900);
    setTimeout(() => { Sfx.play('drop', t.rar); SDK.happytime(); }, 1150);
  }

  function showOffline(o) {
    const finds = o.finds.map(f => `<div class="tcard" style="--rc:${RARITY[f.rar].c}">${toolImg(f.id, f.mut)}<div class="tc-name">${toolName(f.id, f.mut)}</div><div class="tc-sub">${RARITY[f.rar].n}</div></div>`).join('');
    modal(`<h2>Welcome back!</h2><p>You were away for ${U.time(o.secs)}${o.secs > o.cap ? ` (the forest counts the first ${U.time(o.cap)})` : ''}. Your axes kept chopping and felled <b>${U.fmt(o.broken)}</b> trees.</p>
      <div class="big-num">${coinIco()} +${U.fmt(o.coins)}</div>${Game.chestFill() >= 1 ? `<p class="waiting">${Art.icon('chest')} Your Big Nest is full!</p>` : ''}${Game.geodeReady() ? `<p class="waiting">${Art.icon('geode')} The Elder Tree is waiting for you!</p>` : ''}${finds ? '<p style="margin:.6rem 0 0">Best finds</p><div class="finds">' + finds + '</div>' : ''}
      <div class="row"><button class="btn green" id="offClaim">Claim</button>${Ads.canOffer() ? `<button class="btn gold" id="offVid">${videoIco()} Claim x2</button>` : ''}</div>
      ${Ads.canOffer() ? '<p class="vnote">x2 plays a short video - optional</p>' : ''}`, m => {
      m.querySelector('#offClaim').onclick = () => { Game.addCoins(o.coins); Sfx.play('goal'); closeModal(); };
      const v = m.querySelector('#offVid');
      if (v) v.onclick = () => Ads.watch('offline', () => { Game.addCoins(o.coins * 2); Sfx.play('goal'); closeModal(); toast(`${videoIco()} Doubled! <b>+${U.fmt(o.coins * 2)}</b> wood`); });
    }, true);
  }

  // The combo row is built once and then only its text and fill change. Rebuilding its HTML ten times a
  // second while you tap re-laid-out the whole stage on every update (Mine).
  let comboParts = null;
  function setCombo(label, val, frac) {
    if (!comboParts) {
      el.combo.innerHTML = '<span></span><b></b><span class="c-track"><span class="c-fill"></span></span>';
      comboParts = { l: el.combo.children[0], v: el.combo.children[1], f: el.combo.querySelector('.c-fill') };
    }
    if (comboParts.l.textContent !== label) comboParts.l.textContent = label;
    if (comboParts.v.textContent !== val) comboParts.v.textContent = val;
    const sx = `scaleX(${U.clamp(frac, 0, 1).toFixed(3)})`;
    if (comboParts.f.style.transform !== sx) comboParts.f.style.transform = sx;
  }

  // Lite mode for slow phones: when the frame rate stays under ~32 fps the ambient motes and clouds stop and the
  // particles halve. One-way for the session, so it can never flicker.
  let frameAvg = 1 / 60, frameSecs = 0;
  function watchFrames(dt) {
    if (Fx.lite || document.hidden) return;
    frameSecs += dt;
    if (frameSecs < 2) return;                 // the first frames after loading are always slow
    frameAvg += (dt - frameAvg) * 0.04;
    if (frameAvg > 1 / 32) { Fx.setLite(true); document.getElementById('app').classList.add('lite'); }
  }

  function frame(dt) {
    primeRects();
    watchFrames(dt);
    Ads.tick(dt);
    // timed events wait while a sheet is open or another forest is on screen (a Giant Oak must never get away unseen)
    Game.hold(modalOpen || viewLayer !== S().layer);
    Fx.frame(dt);
    hudAcc += dt;
    // outlined HUD text is expensive to repaint, so a slow phone refreshes it 5x a second instead of 10x
    if (hudAcc >= (Fx.lite ? 0.2 : 0.1)) { hudAcc = 0; hud(); toastRoom(); }
  }
  // toasts drop below the golden-tree / boss bar while it shows, so neither covers the other (a phone stacks them)
  function toastRoom() {
    let top = '';
    // (positions from after the last paint: #toasts sits in #app, which is position: fixed)
    if (!el.luckyBar.classList.contains('hidden')) {
      const bar = rectOf(el.luckyBar), box = rectOf(el.toasts.parentElement);
      const css = rem * 4.6;   // #toasts' own top: 4.6rem
      const need = bar.bottom - box.top + 6;
      if (bar.width > 0 && need > css) top = Math.round(need) + 'px';
    }
    if (el.toasts.style.top !== top) el.toasts.style.top = top;
  }

  return { init, frame, toast, queueModal, showDaily, showOffline: o => queueModal(() => showOffline(o)) };
})();

;
// ---- js/main.js ----
(async function () {
  const timeout = ms => new Promise(r => setTimeout(r, ms));

  // a platform layer can ask for longer (CrazyGames waits for slow
  // connections). Right after a reload for a save that arrived late, it waits longer still.
  let lateRetry = false;
  try { lateRetry = sessionStorage.getItem('lumber_late_sdk') === '1'; sessionStorage.removeItem('lumber_late_sdk'); } catch (e) { /* no storage */ }
  const initP = SDK.init();
  await Promise.race([initP, timeout(lateRetry ? 30000 : SDK.initTimeout || 4000)]);
  SDK.loadingStart();

  Game.load();
  // on the local dev server the game always starts silent (the developer asked - test tabs played sound in the
  // background); the sound button still works. Portals are never localhost, so players are unaffected.
  if (DEV) Game.S.muted = true;
  Sfx.setMuted(!!Game.S.muted);
  UI.init();
  if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, timeout(1500)]);

  SDK.loadingStop();
  document.getElementById('app').classList.remove('loading');

  // One unexpected error must never freeze the game. An exception inside a frame used to stop the animation loop
  // for good (the next frame was never requested) while gold kept ticking underneath: a frozen screen. Now the
  // loops carry on, and each distinct error is still re-thrown once, so the portal's crash reporting sees it.
  const reported = new Set();
  function guard(fn, arg) {
    try { fn(arg); } catch (e) {
      const key = String(e && e.message);
      if (!reported.has(key)) { reported.add(key); setTimeout(() => { throw e; }); }
    }
  }

  // Logic runs on a timer so the axe rack keeps chopping in background tabs;
  // long gaps are fast-forwarded inside Game.tick.
  let lastTick = performance.now();
  setInterval(() => {
    const now = performance.now();
    // the platform can pause the game (on a hidden tab or its own overlay)
    if (Ads.paused || SDK.paused) { lastTick = now; return; }
    guard(Game.tick, (now - lastTick) / 1000);
    lastTick = now;
  }, 50);

  let lastFrame = performance.now();
  (function loop(now) {
    requestAnimationFrame(loop);                       // first, so nothing below can end the loop
    guard(UI.frame, Math.min(0.1, (now - lastFrame) / 1000));
    lastFrame = now;
  })(lastFrame);

  // a save every 30 seconds (CrazyGames' interval), and one straight away when the tab is hidden or closed
  const flush = () => { Game.save(); if (Store.flush) Store.flush(); };
  setInterval(Game.save, 30000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);

  // The SDK came up after the load had to start without it (a slow connection), so this session began from local
  // storage instead of the player's real save. If the real save is further on, reload into it once - with every write
  // frozen first, so this fresh session can never overwrite it. Otherwise move this session into the data module.
  initP.then(() => {
    const dm = Store.lateDm && Store.lateDm();
    if (!dm) return;
    let remote = null;
    try { remote = dm.getItem(Game.saveKey); } catch (e) { return; }
    if (remote && Game.remoteIsFurther(remote)) {
      if (lateRetry) return;                          // it was late twice: keep playing locally, the real save stays safe
      Store.freeze();
      try { sessionStorage.setItem('lumber_late_sdk', '1'); } catch (e) { /* no storage */ }
      location.reload();
    } else { Store.useDataModule(); Game.save(); Store.flush(); }
  }, () => {});

  const offline = Game.takeOffline();
  if (offline && offline.coins > 0) UI.showOffline(offline);
  // A brand new player must land on the tree, not on a panel - the portal requires new users to reach
  // gameplay in at most one click. The daily chain simply starts on their next visit instead.
  if (!Game.isNewSave) UI.queueModal(UI.showDaily);   // queued, so it follows "welcome back"
})();

