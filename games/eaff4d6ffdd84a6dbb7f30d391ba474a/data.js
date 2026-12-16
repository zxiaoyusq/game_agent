// live/data.js — game content as data: rarity tiers, ship slots, affixes, enemies, ranks, quests, tuning, odds table, formats, i18n.
// Pure data + tiny helpers, no state. Loaded by the page (window.DATA) and by node tools (module.exports).
(function (root) {
  'use strict';
  const D = {};

  // ---------------------------------------------------------------- rarity tiers (index = tier). rank = the captain rank that unlocks the tier
  D.TIERS = [
    { id: 'driftwood', col: '#9aa3ad', hi: '#dbe1e7', lo: '#545c66', rank: 0 },
    { id: 'rusty',     col: '#58c24f', hi: '#b2f7a6', lo: '#26702a', rank: 0 },
    { id: 'iron',      col: '#3d9bff', hi: '#a6d4ff', lo: '#1a52a6', rank: 0 },
    { id: 'silver',    col: '#b36bff', hi: '#e3c4ff', lo: '#6629ab', rank: 0 },
    { id: 'golden',    col: '#ffb62e', hi: '#ffe89a', lo: '#b06400', rank: 0 },
    { id: 'cursed',    col: '#ff4d5e', hi: '#ffadb4', lo: '#991022', rank: 0 },
    { id: 'abyssal',   col: '#27e0d9', hi: '#aefcf7', lo: '#0a8580', rank: 0 },
    { id: 'mythic',    col: '#ff6be6', hi: '#ffcff6', lo: '#981a83', rank: 0 },
    { id: 'storm',     col: '#c8ff3d', hi: '#f1ffbd', lo: '#5f8a00', rank: 2 },
    { id: 'royal',     col: '#6d7bff', hi: '#c6ccff', lo: '#2a2fa3', rank: 4 },
    { id: 'pearl',     col: '#f4f7ff', hi: '#ffffff', lo: '#7f8aa3', rank: 6 },
    { id: 'celestial', col: '#ffd84d', hi: '#fff6c9', lo: '#c2410c', rank: 8, rainbow: true },
  ];
  D.NT = D.TIERS.length;
  D.STAR_MUL = 10; D.STAR_MAX = 3; D.CHEST_PRES_LV = 30;   // prestige chest: at chest level 30 it is reborn at level 1 with a ★ (×10 stats on its drops), up to ★★★; past ★★★ it climbs on without end
  D.TIER_MUL = [1, 4, 10, 22, 51, 114, 238, 463, 900, 1690, 3125, 5750];   // (Golden +10%, Cursed +20%, Abyssal and above +25% — late gear a bit stronger)
  // was [1, 4, 10, 22, 46, 95, 190, 370, 720, 1350, 2500, 4600]      // ATK / HP / DEF multiplier per rarity (Rusty Lv 2 cannon ≈ 20 ATK, Lv 7 ≈ 33)
  D.tierSpd = (t) => 1 + 1.4 * t;
  D.STAR_LOW = 1.2;   // a ★ Driftwood is this much stronger than the rarity one ★ below at its top (Celestial); a ★ Celestial is STAR_MUL× it
  D.starCurve = (top, t, s) => top * Math.pow(D.STAR_MUL, s - 1) * D.STAR_LOW * Math.pow(D.STAR_MUL / D.STAR_LOW, t / (D.NT - 1));   // smooth from the bottom rarity to the top one
  D.itemMul = (t, s) => (s ? D.starCurve(D.TIER_MUL[D.NT - 1], t, s) : D.TIER_MUL[t]);   // main stats of a rarity with s ★
  D.itemSpd = (t, s) => (s ? D.starCurve(D.tierSpd(D.NT - 1), t, s) : D.tierSpd(t));
  D.chestTimeS = (S) => (S.chestStar ? 46800 + 1800 * (S.chestStar - 1) : D.TUNE.chestTime(S.chestLv));   // a ★ chest: a bit longer than the longest plain level (12.5 h) at every level: ★ 13 h, ★★ 13.5 h, ★★★ 14 h
                                        // SPD grows gently with rarity (it has diminishing returns anyway)
  D.TIER_SELL = D.TIERS.map((_, i) => Math.pow(2, i));                     // sell-value multiplier per rarity

  // ---------------------------------------------------------------- ship gear slots; base = [ATK, HP, DEF, SPD] at item level 1, driftwood
  D.SLOTS = [                                                              // base = [ATK, HP, DEF, SPD] of a level 1 Driftwood piece (the designer's numbers)
    { id: 'cannon',     base: [4, 13, 1, 1] },
    { id: 'sails',      base: [4, 27, 3, 4] },
    { id: 'hull',       base: [2, 36, 3, 1] },
    { id: 'plating',    base: [3, 16, 1, 4] },
    { id: 'figurehead', base: [3, 18, 2, 3], special: 'fig' },        // not from the chest: upgraded with pearls (D.SPECIAL)
    { id: 'anchor',     base: [2, 24, 3, 1] },
    { id: 'spyglass',   base: [4, 15, 1, 4] },
    { id: 'flag',       base: [3, 14, 1, 3] },
    { id: 'helm',       base: [3, 18, 2, 3] },
    { id: 'compass',    base: [3, 10, 1, 4] },
    { id: 'keg',        base: [6, 8, 0, 2] },
    { id: 'lantern',    base: [3, 16, 2, 2], special: 'cap' },        // its place is taken by the Captain (D.SPECIAL)
  ];
  D.NS = D.SLOTS.length;
  D.GEAR = D.SLOTS.map((s, i) => i).filter((i) => !D.SLOTS[i].special);   // the slots the chest drops for
  // ---------------------------------------------------------------- special slots: the Figurehead (level 15) and the Captain (level 30), upgraded with materials from the hunts
  // 30 levels × 10 stars; a star at level L costs 5·L of the material; every level adds % to ATK / HP / DEF, every 5 levels the perk grows
  D.SPECIAL = {
    fig: { id: 'fig', slot: 4, lvl: 15, mat: 'pearl', pct: [2, 4, 2], perk: 'dodge' },
    cap: { id: 'cap', slot: 11, lvl: 30, mat: 'medal', pct: [4, 2, 2], perk: 'crit' },
  };
  D.SP_MAX = 50; D.SP_STARS = 10; D.SP_ART = 30;   // 50 levels (players asked: 30 was reached too soon); the pictures change over the first 30, then the last one stays
  D.spStarCost = (L, id) => (id === 'cap' ? 25 : 5) * L;                          // the Hat costs more: the Graveyard pays its tokens generously
  // % to ATK / HP / DEF grows faster and faster: level 1 ≈ +23%, 10 ≈ +700%, 20 ≈ +2400%, 30 ≈ +5100%; pct tilts it a little per stat (the Figurehead leans to HP, the Hat to ATK)
  // every star adds a little: x = (level − 1) + stars/10 runs 0 … 30 (level 30 fills its 10 stars too), 1 + 18x + 5.3x² % → 1% at the start, ~24% with level 1 full, ~5300% at the very end
  D.spPct = (x) => 1 + 18 * x + 5.3 * x * x;
  D.spBonus = (id, L, st) => { if (!L) return { atk: 0, hp: 0, def: 0, perk: 0 }; const c = D.SPECIAL[id], b = D.spPct(L - 1 + (st || 0) / 10), k = (i) => Math.round(b * (0.94 + 0.03 * c.pct[i]));
    return { atk: k(0), hp: k(1), def: k(2), perk: 2 + Math.floor(L / 5) }; };
  D.spLook = (id, L) => { L = Math.max(1, Math.min(D.SP_ART, L)); return id === 'fig' ? Math.floor((L - 1) * 24 / 30) : Math.floor((L - 1) * 11 / 30); };   // which picture: fig 0..23, hat 0..10
  D.spTier = (id, L) => { const i = D.spLook(id, L); return id === 'fig' ? i % 12 : i === 10 ? 11 : i; };   // hats 0..9 = Driftwood..Royal, hat 10 (Celestial Crown) = Celestial (there is no Pearl hat)                                    // the rarity colour of that picture
  D.spArt = (id, L) => { const i = D.spLook(id, L);
    return id === 'fig' ? 'it_figurehead_' + (i < 12 ? 'a_' + i : 'b_' + (i - 12)) : 'cap_hat_' + i; };   // 12 mermaids then 12 dragons over the 30 levels; 11 captain's hats
  D.HATS = { en: ['Straw Hat', 'Sailor\'s Cap', 'Bandana Hat', 'Corsair Tricorn', 'Golden Tricorn', 'Cursed Tricorn', 'Abyssal Shell Hat', 'Mythic Plumed Hat', 'Storm Hat', 'Admiral\'s Bicorne', 'Celestial Crown Hat'],
    uk: ['Солом\'яний капелюх', 'Матроська шапка', 'Капелюх з банданою', 'Треуголка корсара', 'Золота треуголка', 'Проклята треуголка', 'Капелюх безодні', 'Міфічний капелюх з пером', 'Штормовий капелюх', 'Адміральський двокутник', 'Небесний капелюх-корона'] };
  D.SLOT_LVL = 80; D.slotTime = (lv) => (lv < 5 ? 1200 : 2400);   // slot levels 1-5: 20 min each, then 40 min
  D.slotCost = (best, lv) => Math.max(2000, Math.round(TU.killGold(best) * 120 * (1 + 0.2 * lv) / 10) * 10);   // about 6-10 minutes of monster gold at the best battle: it stays a real cost at any stage
  D.rfOpen = (S) => S.chestLv >= D.RF_CHEST || (S.chestStar || 0) > 0;   // once the chest reached 20 (a prestige chest did), the reforge stays open
  // a prestige chest: every upgrade takes all 6 payments, each priced from the player's income (below)
  D.chestCostS = (S) => { const st = S.chestStar || 0, base = TU.chestCost(S.chestLv); if (!st) return base;   // a ★ chest: also tied to what the player earns now (monster gold at the best battle), so sextillions in the bank never make it free
    return Math.round(Math.max(base, TU.killGold(S.best) * 100 * st * Math.pow(1.1, S.chestLv)) / 10) * 10; };   // a payment ≈ 100 kills at Lv 1 … ~1700 at Lv 30 (×★); 6 payments a level
  D.chestStepsS = (S) => TU.chestSteps(S.chestLv);   // payments grow with the level, ★ or not
  D.RF_CHEST = 20; D.RF_GROW = 1.15; D.RF_PERFECT = 0.05;   // reforge: from chest level 20; each reforge of one piece +15%; 5% a perfect roll
  D.rfCost = (best, it) => Math.max(5000, Math.round(TU.killGold(best) * 200 * (1 + it.tier / 3) * (1 + (it.s || 0)) * Math.pow(D.RF_GROW, it.rf || 0) / 10) * 10);
  D.afQual = (a, tier) => { const d = D.AFFIX.find((x) => x.id === a.id), base = d.base * (1 + 0.45 * tier); return Math.max(0, Math.min(1, (a.v / base - 0.8) / 0.4)); };   // 0 … 1 inside the rarity's range
  D.AFFIX = [
    { id: 'crit',    base: 2.0, cap: 60 },
    { id: 'critdmg', base: 10,  cap: 300 },
    { id: 'dodge',   base: 1.2, cap: 40 },
    { id: 'counter', base: 2.0, cap: 60 },
    { id: 'vamp',    base: 0.8, cap: 25 },
    { id: 'gold',    base: 4.0, cap: 200 },
  ];

  // ---------------------------------------------------------------- enemies: multipliers on the stage's base stats, speed px/s, stop distance from the ship, attack interval s, sprite height / width px
  // archetypes (behaviour + stats); every location's monster is one of them with its own look (sprite mon_<id>.png, until then a tinted archetype)
  const ARCH = {
    crab:   { hp: 1.0, atk: 1.0, gold: 1.0, spd: 130, range: 290, aspd: 1.5, h: 118, w: 150 },
    jelly:  { hp: 0.7, atk: 0.9, gold: 0.9, spd: 150, range: 270, aspd: 1.3, h: 132, w: 108 },
    puffer: { hp: 0.9, atk: 1.2, gold: 1.1, spd: 185, range: 270, aspd: 1.2, h: 112, w: 110 },
    ghost:  { hp: 1.25, atk: 1.1, gold: 1.3, spd: 100, range: 560, aspd: 2.1, h: 150, w: 140, ranged: true },
    brute:  { hp: 6, atk: 1.6, gold: 8, spd: 85, range: 340, aspd: 1.8, h: 240, w: 230, boss: true },     // the location's first boss (battles 1-5)
    kraken: { hp: 11, atk: 2.0, gold: 14, spd: 75, range: 360, aspd: 1.9, h: 300, w: 280, boss: true },     // the location's main boss (battles 6-10)
  };
  // 10 locations (voyages) × 10 battles. sky = multiply tint of the sky, sea = [rgb, alpha] colour laid over the water; mons = 6 monsters + 2 bosses (first: battles 1-5, main: 6-10): [id, archetype, tint]
  D.LOCS = [
    { id: 'shallows', sky: [1, 1, 1], sea: [[0.2, 0.7, 0.75], 0], mons: [['crab', 'crab'], ['jelly', 'jelly'], ['puffer', 'puffer'], ['starfish', 'jelly'], ['turtle', 'crab'], ['squirt', 'ghost'], ['hermit', 'brute'], ['kraken', 'kraken']] },
    { id: 'reef', sky: [1.05, 0.93, 1], sea: [[0.3, 0.9, 0.8], 0.15], mons: [['reefcrab', 'crab', [1.2, 0.6, 0.9]], ['anemone', 'jelly', [1.3, 0.7, 0.35]], ['lionfish', 'puffer', [1.3, 0.55, 0.45]], ['urchin', 'puffer', [1.25,  0.6,  0.8]], ['moray', 'crab', [1.25,  0.6,  0.8]], ['shrimp', 'ghost', [1.25,  0.6,  0.8]], ['giantclam', 'brute', [1.25,  0.6,  0.8]], ['reefqueen', 'kraken', [1.25, 0.55, 0.7]]] },
    { id: 'mist', fx: 'mist', sky: [0.85, 0.9, 0.95], sea: [[0.6, 0.7, 0.75], 0.35], fog: 1, mons: [['fogcrab', 'crab', [0.75, 0.8, 0.85]], ['mistjelly', 'jelly', [1.1, 1.15, 1.2]], ['shade', 'ghost', [0.9, 0.95, 1]], ['mistseal', 'crab', [0.8,  0.85,  0.92]], ['lanternfish', 'puffer', [0.8,  0.85,  0.92]], ['mistray', 'jelly', [0.8,  0.85,  0.92]], ['mistwhale', 'brute', [0.8,  0.85,  0.92]], ['fogkraken', 'kraken', [0.7, 0.75, 0.85]]] },
    { id: 'storm', fx: 'storm', rain: 0.75, sky: [0.55, 0.6, 0.78], sea: [[0.1, 0.25, 0.42], 0.35], mons: [['stormcrab', 'crab', [0.5, 0.7, 1.2]], ['zapjelly', 'jelly', [0.6, 1.1, 1.3]], ['zapfish', 'puffer', [1.2, 1.2, 0.4]], ['eel', 'ghost', [0.55,  0.7,  1.2]], ['thundershark', 'puffer', [0.55,  0.7,  1.2]], ['stormray', 'jelly', [0.55,  0.7,  1.2]], ['thunderturtle', 'brute', [0.55,  0.7,  1.2]], ['leviathan', 'kraken', [0.45, 0.65, 1.1]]] },
    { id: 'ghost', fx: 'ghost', sky: [0.55, 0.78, 0.62], sea: [[0.08, 0.35, 0.25], 0.4], mons: [['bonecrab', 'crab', [1.25, 1.2, 1.05]], ['soul', 'jelly', [0.6, 1.3, 0.7]], ['wraith', 'ghost', [0.6, 1.2, 0.75]], ['bonefish', 'puffer', [0.6,  1.2,  0.75]], ['skullpirate', 'crab', [0.6,  1.2,  0.75]], ['willow', 'ghost', [0.6,  1.2,  0.75]], ['ghostcaptain', 'brute', [0.6,  1.2,  0.75]], ['phantom', 'kraken', [0.55, 1.1, 0.75]]] },
    { id: 'frost', fx: 'snow', sky: [0.92, 0.98, 1.12], sea: [[0.75, 0.9, 1], 0.32], mons: [['icecrab', 'crab', [0.7, 1, 1.3]], ['frostjelly', 'jelly', [0.8, 1.15, 1.35]], ['snowfish', 'puffer', [1.2, 1.25, 1.35]], ['walrus', 'crab', [0.7,  1,  1.3]], ['narwhal', 'puffer', [0.7,  1,  1.3]], ['penguin', 'ghost', [0.7,  1,  1.3]], ['icegolem', 'brute', [0.7,  1,  1.3]], ['frostkraken', 'kraken', [0.65, 0.95, 1.3]]] },
    { id: 'volcano', fx: 'embers', sky: [1.12, 0.66, 0.46], sea: [[0.45, 0.18, 0.12], 0.38], mons: [['magmacrab', 'crab', [1.35, 0.55, 0.25]], ['lavafish', 'puffer', [1.4, 0.45, 0.2]], ['ember', 'ghost', [1.4, 0.75, 0.35]], ['firejelly', 'jelly', [1.35,  0.55,  0.3]], ['salamander', 'crab', [1.35,  0.55,  0.3]], ['obsidianturtle', 'crab', [1.35,  0.55,  0.3]], ['magmagolem', 'brute', [1.35,  0.55,  0.3]], ['magmakraken', 'kraken', [1.35, 0.5, 0.3]]] },
    { id: 'sunken', sky: [0.76, 0.86, 0.96], sea: [[0.1, 0.45, 0.5], 0.3], mons: [['golem', 'crab', [0.9, 0.85, 0.65]], ['relicjelly', 'jelly', [1.3, 1.1, 0.5]], ['drowned', 'ghost', [0.5, 1, 1]], ['mimic', 'puffer', [0.9,  1,  0.85]], ['merguard', 'crab', [0.9,  1,  0.85]], ['goldkoi', 'puffer', [0.9,  1,  0.85]], ['mimicking', 'brute', [0.9,  1,  0.85]], ['tidelord', 'kraken', [0.6, 0.95, 0.9]]] },
    { id: 'abyss', fx: 'deep', sky: [0.36, 0.36, 0.56], sea: [[0.04, 0.04, 0.2], 0.5], mons: [['angler', 'puffer', [0.45, 0.45, 0.75]], ['voidjelly', 'jelly', [0.55, 0.35, 0.9]], ['abyssghost', 'ghost', [0.45, 0.4, 0.85]], ['gulper', 'crab', [0.5,  0.45,  0.85]], ['isopod', 'crab', [0.5,  0.45,  0.85]], ['eyefish', 'jelly', [0.5,  0.45,  0.85]], ['abyssworm', 'brute', [0.5,  0.45,  0.85]], ['abysskraken', 'kraken', [0.4, 0.3, 0.7]]] },
    { id: 'lair', fx: 'spores', sky: [0.78, 0.42, 0.52], sea: [[0.35, 0.05, 0.15], 0.42], mons: [['spawn', 'jelly', [1.2, 0.4, 0.5]], ['krakencrab', 'crab', [1, 0.35, 0.55]], ['krakenghost', 'ghost', [1.1, 0.45, 0.6]], ['tentacle', 'crab', [1.1,  0.4,  0.5]], ['krakenling', 'puffer', [1.1,  0.4,  0.5]], ['inkblob', 'jelly', [1.1,  0.4,  0.5]], ['broodmother', 'brute', [1.1,  0.4,  0.5]], ['krakenking', 'kraken', [1.15, 0.35, 0.45]]] },
  ];
  D.MON_K = 0.85;                                           // monster size on screen (sprite height, queue width, stop distance), so the boss fits a phone's view
  for (const k in ARCH) { const a = ARCH[k]; a.h = Math.round(a.h * D.MON_K); a.w = Math.round(a.w * D.MON_K); a.range = Math.round(a.range * D.MON_K); }
  D.ENEMY = {};
  for (const L of D.LOCS) for (const [id, base, tint] of L.mons) D.ENEMY[id] = Object.assign({ id, base, tint: tint || null }, ARCH[base]);
  // the event's own worlds (D.EVENT): stage numbers from D.EVB up never mix with the campaign; 3 worlds × 10 battles = one lap, then the next difficulty
  // monsters still without art borrow a world-1 picture (alt); the last battle of every lap is the final boss
  D.EVB = 100000; D.EVN = 3;
  // the events, one at a time (D.EVENT, picked by the date in D.useEvent): each has 3 worlds of 6 monsters + 2 bosses and a final boss
  const EVL = {
    night: [
      { id: 'ev1', sky: [1, 1, 1], sea: [[0.3, 0.2, 0.4], 0], mons: [['pumpkinbat', 'ghost'], ['pirghost', 'ghost'], ['witchocto', 'jelly'], ['candyfish', 'puffer'], ['vampbat', 'jelly'], ['zombiecrab', 'crab'], ['scarecrow', 'brute'], ['pumpkingolem', 'kraken']] },
      { id: 'ev2', sky: [1, 1, 1], sea: [[0.2, 0.4, 0.3], 0], mons: [['toadwitch', 'crab'], ['cauldronjelly', 'jelly'], ['swampghoul', 'ghost'], ['broomray', 'jelly'], ['eyebat', 'puffer'], ['mushcrab', 'crab'], ['bogtroll', 'brute'], ['seawitch', 'kraken']] },
      { id: 'ev3', sky: [1, 1, 1], sea: [[0.2, 0.2, 0.45], 0], mons: [['wisp', 'ghost'], ['ghostgull', 'jelly'], ['mummyfish', 'puffer'], ['skelbones', 'crab'], ['candleeel', 'ghost'], ['coffincrab', 'crab'], ['deadadmiral', 'brute'], ['banshee', 'kraken']] }],
    frost: [
      { id: 'fr1', fx: 'snow', sky: [1, 1, 1], sea: [[0.25, 0.4, 0.55], 0], mons: [['frostbat', 'ghost'], ['snowghost', 'ghost'], ['iceocto', 'jelly'], ['icepuffer', 'puffer'], ['snowowl', 'jelly'], ['baublecrab', 'crab'], ['yetibosun', 'brute'], ['walrusking', 'kraken']] },
      { id: 'fr2', fx: 'snow', sky: [1, 1, 1], sea: [[0.3, 0.45, 0.6], 0], mons: [['walruspirate', 'crab'], ['lanternjelly', 'jelly'], ['blizzardghost', 'ghost'], ['icemanta', 'jelly'], ['gingerbat', 'puffer'], ['giftcrab', 'crab'], ['icetroll', 'brute'], ['snowwitch', 'kraken']] },
      { id: 'fr3', fx: 'snow', sky: [1, 1, 1], sea: [[0.15, 0.3, 0.42], 0], mons: [['icewisp', 'ghost'], ['icegull', 'jelly'], ['icecube', 'puffer'], ['frostskel', 'crab'], ['iceeel', 'ghost'], ['chestcrab', 'crab'], ['frostadmiral', 'brute'], ['icewyrm', 'kraken']] }] };
  const EVFLY = ['pumpkinbat', 'pirghost', 'vampbat', 'broomray', 'eyebat', 'wisp', 'ghostgull', 'frostbat', 'snowghost', 'snowowl', 'icemanta', 'gingerbat', 'icewisp', 'icegull'];   // these fly above the waves
  const EVA = ['pumpkinbat', 'pirghost', 'witchocto', 'candyfish', 'vampbat', 'zombiecrab'];   // Halloween worlds 2-3 borrowed world-1 pictures until theirs were drawn
  D.FLY_H = 120;
  for (const ev in EVL) EVL[ev].forEach((L, li) => L.mons.forEach(([id, base], i) => { D.ENEMY[id] = Object.assign({ id, base, tint: null, alt: ev === 'night' && i < 6 && li ? 'mon_' + EVA[i] : null, fly: EVFLY.includes(id) }, ARCH[base]); }));
  D.ENEMY.pumpkincap = Object.assign({ id: 'pumpkincap', base: 'kraken', tint: null }, ARCH.kraken, { hp: ARCH.kraken.hp * 1.4 });   // the final bosses: a bit tougher
  D.ENEMY.frostcap = Object.assign({ id: 'frostcap', base: 'kraken', tint: null }, ARCH.kraken, { hp: ARCH.kraken.hp * 1.4 });
  D.EVLOCS = EVL.night;
  D.isEv = (stage) => stage >= D.EVB;
  D.EV_DMG = 0.2;                                           // +20% damage to event monsters
  // the free battle pass: 60 levels, each one a gift; the candy collected (in all) moves it; level i needs D.bpNeed(i) candy in total
  D.BP_N0 = 100; D.BP_N = 130; D.BP_STEP = 3000;   // levels 101-130 (added later): +3000 candy each; 1-100 keep their old prices
  D.bpNeed = (i) => (i < D.BP_N0 ? Math.round(120000 * Math.pow((i + 1) / D.BP_N0, 1.75) / 10) * 10 : D.bpNeed(D.BP_N0 - 1) + (i - D.BP_N0 + 1) * D.BP_STEP);   // the later levels cost more: ~2.1k at 10, ~36k at 50, 120k for level 100
  const BPC = [{ keys: 30 }, { gold: 1 }, { gems: 20 }, { hunt: 1 }, { keys: 50 }, { skip: 1 }, { gems: 30 }, { gold: 2 }, { keys: 80 }, { gems: 50 }];
  const BPM_NIGHT = { 9: { av: 6 }, 14: { pchest: 1 }, 24: { skin: 'cannon:ghost' }, 29: { pchest: 1 }, 34: { av: 7 }, 44: { skin: 'flag:ghost' }, 49: { pchest: 1 }, 54: { av: 8 }, 59: { gems: 300 },
    64: { pchest: 1 }, 69: { frame: 5 }, 74: { skin: 'sail:ghost' }, 79: { pchest: 1 }, 84: { gems: 500 }, 89: { pchest: 1 }, 94: { pchest: 1 }, 99: { skin: 'hull:ghost' },
    104: { pchest: 1 }, 109: { gems: 300 }, 114: { pchest: 1 }, 119: { gems: 400 }, 124: { pchest: 2 }, 129: { av: 9 } };   // Halloween: avatars, the ghost ship skins, the pumpkin frame
  const BPM_FROST = { 9: { av: 10 }, 14: { pchest: 1 }, 24: { skin: 'cannon:frost' }, 29: { pchest: 1 }, 34: { av: 11 }, 44: { skin: 'flag:frost' }, 49: { pchest: 1 }, 54: { av: 12 }, 59: { gems: 300 },
    64: { pchest: 1 }, 69: { frame: 6 }, 74: { skin: 'sail:frost' }, 79: { pchest: 1 }, 84: { gems: 500 }, 89: { pchest: 1 }, 94: { pchest: 1 }, 99: { skin: 'hull:frost' },
    104: { pchest: 1 }, 109: { gems: 300 }, 114: { pchest: 1 }, 119: { gems: 400 }, 124: { pchest: 2 }, 129: { av: 13 } };   // Frozen Fleet: 4 winter avatars, Frost Chests, gems and keys
  const bpTable = (bpm) => Array.from({ length: D.BP_N }, (_, i) => bpm[i] || ((i + 1) % 5 === 0 ? { gems: 60 } : BPC[i % BPC.length]));
  D.BP_OF = { night: bpTable(BPM_NIGHT), frost: bpTable(BPM_FROST) };
  D.BP_RW = D.BP_OF.night;
  D.bpBig = (i) => { const w = D.BP_RW[i]; return !!w && (w.av || w.frame || w.skin || w.pchest || (w.gems || 0) >= 250 || (w.keys || 0) >= 300); };
  // ship skins, part by part: a skin id is '<part>:<set>' (art: ship_<part>_skin_<set>, one SHIP_PROMPTS-style kit sheet per set)
  D.SKIN_PARTS = ['hull', 'sail', 'cannon', 'flag']; D.SKIN_SETS = ['ghost', 'frost'];
  D.SKIN_BONUS = { ghost: { hull: { hp: 2 }, sail: { def: 2 }, cannon: { atk: 2 }, flag: { gold: 3 } }, frost: { hull: { hp: 2 }, sail: { def: 2 }, cannon: { atk: 2 }, flag: { gold: 3 } } };   // owning an event part skin: a small lasting bonus (% HP / DEF / ATK, + gold), on or off the ship
  D.skinBonus = (own) => { const b = { atk: 0, hp: 0, def: 0, gold: 0 }; for (const id of own || []) { const [pt, set] = String(id).split(':'), o = D.SKIN_BONUS[set] && D.SKIN_BONUS[set][pt]; if (o) for (const k in o) b[k] += o[k]; } return b; };
  D.skinFrom = (id) => { for (const t of [D.BP_RW, ...Object.values(D.BP_OF || {})]) { const i = t.findIndex((w) => w.skin === id); if (i >= 0) return i + 1; } return 0; };   // any event's battle pass   // the battle-pass level that gives it
  D.bpLevel = (tot) => { let n = 0; while (n < D.BP_N && tot >= D.bpNeed(n)) n++; return n; };
  D.candy = (stage, kind, r) => 2 * (kind === 'clear' ? 5 : kind === 'boss' ? 3 : (r !== undefined && r < 0.25 ? 2 : 1)) * (1 + D.diff(stage));   // ×2 since v1.2.2
  D.vaultCandy = (stage) => 150 / 3600 * 2.5 * (1 + D.diff(stage)) * (D.isEv(stage) ? 1 : 0.5);   // offline: in the event full, in the campaign half (paid only while the event runs)   // offline in the event: candy per second, like 150 monster kills an hour (as the gold)   // candy: a monster 1 (a quarter of them 2), a boss 3, a won battle 5; × the lap (Easy ×1, Normal ×2 …)
  D.eqStage = (stage) => (stage >= D.EVB ? Math.floor((stage - D.EVB) * D.WORLD * D.NLOC / (D.WORLD * D.EVN) * 0.9) : stage);   // one event lap is as hard as one campaign difficulty (a little easier)
  D.ENEMY.rival = { id: 'rival', base: 'rival', boss: true, h: 150, w: 300, hp: 1, atk: 0, spd: 0, range: 0, aspd: 99, gold: 0 };   // the arena's rival ship (drawn by scene.js as a mirrored ship)
  D.PATCH_GIFT = { gems: 50, keys: 50 };                              // the gift in "What's new" for players who had a save before this version
  D.VERSION = '1.4.0';
  D.INVITE_RW = { gems: 20 };     // sharing the invite link: once a day
  D.INVITED_RW = { gems: 30 };    // a new player who came from a friend's link: once                                     // shown at the bottom of Settings
  D.WORLD = 10;                                            // battles per voyage (location)
  D.NLOC = D.LOCS.length;                                  // voyages per difficulty: 1-1 … 10-10, then the next difficulty
  D.DIFFS = ['easy', 'normal', 'hard', 'impossible', 'hell'];
  D.diff = (stage) => (stage >= D.EVB ? Math.floor((stage - D.EVB) / (D.WORLD * D.EVN)) : Math.floor(stage / (D.WORLD * D.NLOC)));
  D.locIdx = (stage) => (stage >= D.EVB ? Math.floor(((stage - D.EVB) % (D.WORLD * D.EVN)) / D.WORLD) : Math.floor((stage % (D.WORLD * D.NLOC)) / D.WORLD));
  D.loc = (stage) => (stage >= D.EVB ? D.EVLOCS : D.LOCS)[D.locIdx(stage)];
  D.rounds = (stage) => { const d = D.diff(stage); return d <= 1 ? 5 : d <= 3 ? 6 : 7; };   // rounds per battle (the last one is the boss): Easy and Normal 5, Hard and Impossible 6, then 7
  D.ROUNDS = 7;                                            // the most rounds a battle can have (HUD pips)
  D.roster = (stage) => { const m = D.loc(stage).mons, n = 2 + Math.floor((stage % D.WORLD) * 4 / 9); return m.slice(0, n).map((x) => x[0]); };   // battle 1: 2 kinds … battle 10: all 6
  D.bossOf = (stage) => (stage >= D.EVB && (stage - D.EVB) % (D.WORLD * D.EVN) === D.WORLD * D.EVN - 1 ? D.EVENT.final : D.loc(stage).mons[(stage % D.WORLD) < 5 ? 6 : 7][0]);

  // ---------------------------------------------------------------- captain ranks: cap = max captain level; req = to be promoted INTO this rank (plus: be at the previous cap)
  D.RANKS = [                                                              // cap = max captain level; req = to be promoted INTO this rank; base = the captain's own [ATK, HP, DEF, SPD]
    { id: 'cabin',     cap: 5,  base: [20, 141, 4, 100] },
    { id: 'sailor',    cap: 10, base: [77, 556, 13, 125],         req: { stage: 5,  chest: 2 }, gems: 0 },
    { id: 'gunner',    cap: 15, base: [175, 1250, 28, 145],       req: { stage: 10, chest: 4 }, gems: 0 },
    { id: 'bosun',     cap: 20, base: [390, 2800, 60, 165],       req: { stage: 16, chest: 5 }, gems: 0 },
    { id: 'navigator', cap: 30, base: [860, 6100, 125, 185],      req: { stage: 23, chest: 6 }, gems: 0 },
    { id: 'quarter',   cap: 40, base: [1850, 13000, 260, 205],    req: { stage: 31, chest: 7 }, gems: 0 },
    { id: 'mate',      cap: 50, base: [3900, 27500, 540, 225],    req: { stage: 40, chest: 8 }, gems: 0 },
    { id: 'captain',   cap: 60, base: [8100, 57000, 1100, 245],   req: { stage: 50, chest: 9 }, gems: 0 },
    { id: 'commodore', cap: 70, base: [16500, 116000, 2200, 265], req: { stage: 61, chest: 10 }, gems: 0 },
    { id: 'admiral',   cap: 80, base: [33000, 235000, 4400, 285], req: { stage: 73, chest: 11 }, gems: 0 },
    { id: 'lord',      cap: 90, base: [66000, 470000, 8700, 305], req: { stage: 86, chest: 12 }, gems: 0 },
    { id: 'legend',    cap: 100, base: [130000, 930000, 17000, 325], req: { stage: 100, chest: 13 }, gems: 0 },
  ];
  // ---------------------------------------------------------------- treasure map (permanent upgrades for gold), opens with the first promotion
  // A single chain of nodes bought in order. Every captain level opens 1–2 small nodes (+ATK / +HP / +DEF in turn); every rank opens one big
  // "treasure" (a red X) with a boost found nowhere else. Costs grow along the chain: the late map is where spare gold goes.
  D.ARENA_STAGE = 14;                                      // the arena opens once battle 2-5 is reached (stage index 14)
  D.MAP_STAGE = 6;                                         // the map tab opens once battle 1-7 is reached (stage index 6)
  D.mapOpen = (S) => S.best >= D.MAP_STAGE;
  D.MAP_STEP = 2;                                          // % per small node
  D.MAP_BOOST = [null, { vaultH: 1 }, { gold: 10 }, { chestT: 10 }, { atk: 10 }, { keys: 10 }, { hp: 15 }, { sell: 15 }, { crit: 5 }, { vaultH: 1 }, { atk: 15 }, { gold: 20 }];   // by rank
  D.MAPN = (() => { const out = [], kinds = ['atk', 'hp', 'def']; let k = 0, prev = 0;
    for (let L = 1; L <= 100; L++) {
      const n = Math.floor(1.5 * L);                       // nodes open by level L: 1, 3, 4, 6, 7 … (1 or 2 more per level)
      for (; prev < n; prev++, k++) out.push({ kind: kinds[k % 3], v: D.MAP_STEP, lvl: L, rank: 0 });
      const r = D.RANKS.findIndex((x, i) => i > 0 && D.RANKS[i - 1].cap === L);   // promotion into rank r happens at level L: its treasure comes right after
      if (r > 0 && D.MAP_BOOST[r]) out.push({ kind: 'boost', b: D.MAP_BOOST[r], lvl: L, rank: r });
    }
    const LEG = D.RANKS.length - 1, PB = { 130: { evc: 25 }, 160: { sxp: 200 }, 200: { gold: 25 }, 250: { atk: 20 }, 300: { sell: 25 } };   // prestige levels (Legend 100 + P): XP from selling ×2, then ×2 again (10 → 40 XP), +25% event currency, more
    out.push({ kind: 'boost', b: { sxp: 100 }, lvl: 100, rank: LEG, pres: 1 });   // Prestige lv. 1 (right after the rebirth): ×2 XP for selling
    for (let L = 101; L <= 300; L++) { if (L % 2 === 0) out.push({ kind: kinds[k++ % 3], v: D.MAP_STEP, lvl: L, rank: LEG }); if (PB[L]) out.push({ kind: 'boost', b: PB[L], lvl: L, rank: LEG }); }   // one more node every 2 prestige levels
    out.forEach((o, i) => { o.cost = Math.round(150 * Math.pow(1.16, i) * (o.kind === 'boost' ? 4 : 1) / 10) * 10; });
    return out; })();
  D.mapBonus = (n) => { const b = { atk: 0, hp: 0, def: 0, crit: 0, gold: 0, sell: 0, keys: 0, chestT: 0, vaultH: 0, sxp: 0, evc: 0 };
    for (let i = 0; i < Math.min(n || 0, D.MAPN.length); i++) { const o = D.MAPN[i]; if (o.kind === 'boost') for (const k in o.b) b[k] += o.b[k]; else b[o.kind] += o.v; }
    return b; };
  // each promotion task pays a reward once it is done (tap the task in the Rank window): keys for the level, hunt keys for the battle, gems for the chest
  // rank tasks: keys for the level, a ticket of the newest hunt the player has open for the battle, gems for the chest (every 3rd rank: time-skip tickets instead)
  D.rankReward = (rank, kind, S) => { if (kind === 'lvl') return { keys: Math.round((5 + 2.5 * rank) * 1.15) };
    if (kind === 'stage') { const hk = S ? [...D.HUNTS].reverse().find((d) => D.huntOpen(S, d.id)) : null; return hk && hk.id !== 'gold' ? { ['tk_' + hk.id]: 1 } : { hunt: 1 }; }
    return rank % 3 === 0 ? { skip: Math.min(4, rank / 3) } : rank % 2 === 0 ? { at: 2 } : { gems: 5 + 5 * rank }; };   // even ranks: 2 arena tickets
  // the limited event (the centre tab): 3 worlds of its own; times are UTC; before / after it the tab is the grey lock again
  D.EVDEFS = {
    night: { id: 'night', name: 'ev.title', start: Date.UTC(2026, 10, 1), end: Date.UTC(2026, 11, 1), worlds: [{ id: 'ev1', bg: 'bg_ev1', fb: 'bg_lair' }, { id: 'ev2', bg: 'bg_ev2', fb: 'bg_mist' }, { id: 'ev3', bg: 'bg_ev3', fb: 'bg_ghost' }],
      final: 'pumpkincap', icon: 'ui_event_pumpkin', cur: 'candy', chest: 'pchest', music: 'music_ev', card: 'ev_card_night' },
    frost: { id: 'frost', name: 'frost.title', start: Date.UTC(2026, 11, 1), end: Date.UTC(2026, 11, 16), worlds: [{ id: 'fr1', bg: 'bg_fr1', fb: 'bg_frost' }, { id: 'fr2', bg: 'bg_fr2', fb: 'bg_frost' }, { id: 'fr3', bg: 'bg_fr3', fb: 'bg_frost' }],
      final: 'frostcap', icon: 'ui_snow', cur: 'cookie', chest: 'fchest', music: 'music_fr', card: 'ev_card_frost' } };
  D.EVENT = D.EVDEFS.night;
  // between the Halloween event and the winter one: "Winter preparations", 5 daily tasks → snowflakes → milestone gifts
  D.PREP = { start: Date.UTC(2026, 11, 1), end: Date.UTC(2026, 11, 15) }; D.WINTER_AT = D.PREP.end;   // the winter event is planned from the end of the preparations
  D.prepOn = () => false;   // "Winter preparations" is switched off (the Events page shows only Frozen Fleet and the next, unknown event)
  D.PREP_TASKS = [{ k: 'kills', n: 300, rw: { keys: 25 } }, { k: 'opened', n: 60, rw: { gems: 10 } }, { k: 'wins', n: 5, rw: { keys: 25 } }, { k: 'sold', n: 40, rw: { gold: 1 } }, { k: 'ads', n: 2, rw: { gems: 20 } }];   // gold: × the gold pack of the battle reached
  // daily and weekly tasks: each one done gives activity points; the points open the gifts on the bar (like the login, one window)
  D.TASKS_D = [{ k: 'invite', n: 1, p: 10, rw: { gems: 20 } }, { k: 'kills', n: 300, p: 25 }, { k: 'opened', n: 30, p: 25 }, { k: 'wins', n: 5, p: 25 }, { k: 'sold', n: 30, p: 15 }, { k: 'ads', n: 2, p: 15 }, { k: 'vaults', n: 1, p: 15 }, { k: 'hunts', n: 1, p: 10 }];   // 140 points in all, the gifts need 100: not every task has to be done
  D.TASKS_D_MS = [{ n: 20, rw: { gems: 20 } }, { n: 40, rw: { keys: 30 } }, { n: 60, rw: { hunt: 1 } }, { n: 80, rw: { gold: 1 } }, { n: 100, rw: { gems: 80 } }];
  D.TASKS_W = [{ k: 'kills', n: 4000, p: 20 }, { k: 'opened', n: 300, p: 20 }, { k: 'wins', n: 40, p: 20 }, { k: 'sold', n: 250, p: 15 }, { k: 'ads', n: 15, p: 20 }, { k: 'hunts', n: 8, p: 15 }, { k: 'days', n: 5, p: 20 }, { k: 'vaults', n: 10, p: 10 }];   // 140 points in all
  D.TASKS_W_MS = [{ n: 20, rw: { gems: 100 } }, { n: 40, rw: { keys: 150 } }, { n: 60, rw: { skip: 2 } }, { n: 80, rw: { gold: 3 } }, { n: 100, rw: { gems: 300 } }];
  // achievements: 50 goals for the whole game, each once, a gem / key reward (the order never changes: claimed ones are kept by index)
  D.ACH = (() => { const out = [], add = (k, ns, rws) => ns.forEach((n, i) => out.push({ k, n, rw: rws[i] }));
    add('kills', [100, 1000, 10000, 50000, 200000], [{ gems: 10 }, { gems: 25 }, { gems: 50 }, { gems: 100 }, { gems: 200 }]);
    add('opened', [50, 500, 2000, 10000, 50000], [{ keys: 20 }, { keys: 50 }, { gems: 50 }, { gems: 100 }, { gems: 200 }]);
    add('sold', [100, 1000, 10000], [{ gems: 10 }, { gems: 30 }, { gems: 80 }]);
    add('wins', [10, 100, 500, 2000], [{ gems: 10 }, { gems: 30 }, { gems: 80 }, { gems: 150 }]);
    add('best', [10, 30, 50, 100, 150, 200], [{ gems: 20 }, { gems: 40 }, { gems: 60 }, { gems: 100 }, { gems: 150 }, { gems: 250 }]);
    add('lvl', [10, 25, 50, 75, 100], [{ gems: 20 }, { gems: 40 }, { gems: 80 }, { gems: 120 }, { gems: 200 }]);
    add('rank', [3, 6, 9, 11], [{ gems: 30 }, { gems: 60 }, { gems: 120 }, { gems: 250 }]);
    add('chest', [5, 10, 15, 20], [{ keys: 30 }, { keys: 80 }, { gems: 100 }, { gems: 200 }]);
    add('hunt', [5, 15, 25, 40], [{ hunt: 1 }, { hunt: 2 }, { gems: 100 }, { gems: 200 }]);
    add('map', [10, 50], [{ gems: 40 }, { gems: 120 }]);
    add('ads', [10, 100], [{ gems: 20 }, { gems: 80 }]);
    add('days', [7, 30], [{ gems: 50 }, { gems: 200 }]);
    add('candy', [10000, 100000], [{ gems: 50 }, { gems: 150 }]);
    add('arena', [10, 50], [{ gems: 50 }, { gems: 150 }]);
    return out; })();
  D.PREP_MS = [{ n: 5, rw: { gems: 50 } }, { n: 15, rw: { keys: 150 } }, { n: 25, rw: { gems: 100, hunt: 2 } }, { n: 40, rw: { gems: 150, keys: 200 } }, { n: 55, rw: { gems: 300, keys: 300 } }];   // 5 snowflakes a day at most, 14 days: 70
  D.FROST = D.EVDEFS.frost;   // Frozen Fleet: 1 - 15 December (right after Halloween)   // the winter event "Frozen Fleet" (not built yet: its card shows the time until it opens)
  D.eventOn = (now) => now >= D.EVENT.start && now < D.EVENT.end;
  D.EVENTS = [   // the Events page, in order: what runs now, then what comes next
    { id: 'night', name: 'ev.title', start: D.EVDEFS.night.start, end: D.EVDEFS.night.end, card: 'ev_card_night', fb: 'bg_ev1', icon: 'ui_event_pumpkin' },
    { id: 'frost', name: 'frost.title', start: D.FROST.start, end: D.FROST.end, card: 'ev_card_frost', icon: 'ui_snow' },
    { id: 'mystery', name: 'evs.mystery', start: D.FROST.end, end: D.FROST.end + 30 * 864e5, card: 'ev_card_mystery', soon: 1, mystery: 1 }];   // the one after: not decided yet, a "?" card
  // "Isle in the Mist" (Nov 24 – Dec 1, before the Frozen Fleet): a 10×10 map in fog. A move opens a closed cell next to an opened one:
  // open sea, a sunken ship (a gift), a monster (a fight of 3 waves in the Frost Sea; a loss sends the ship back to the start) or the island
  // (the avatar, the frame and 100 gems). Moves: 5 at the start, 1 for every day of the event (missed days still count), the rest from tasks;
  // moves left at the end turn into gems. Everyone has the same map and the same moves, so everyone can open all 100 cells.
  D.ISLE = { start: Date.UTC(2026, 10, 24), end: Date.UTC(2026, 11, 1), n: 8, mv0: 5, leftGems: 10, prize: { av: 16, frame: 8, gems: 100 }, waves: [3, 4], card: 'ev_card_isle', icon: 'ui_isle' };
  D.ISLE_MAP = ['..W..M..', '.M....I.', '...M.W..', 'W...M..M', '..M..W..', '.W.M....', '....W.M.', 'S..M...W'];   // 8×8: S start, I island, M monster (9), W wreck (7)
  D.ISLE_START = 56;   // cell index y * 8 + x: bottom left
  D.isleOn = (now) => now >= D.ISLE.start && now < D.ISLE.end;
  D.isleDays = (now) => Math.max(0, Math.min(7, Math.floor((now - D.ISLE.start) / 864e5) + 1));   // event days begun: a move each
  D.isleKind = (i) => D.ISLE_MAP[Math.floor(i / D.ISLE.n)][i % D.ISLE.n];
  D.isleNear = (a, b) => a !== b && Math.abs((a % D.ISLE.n) - (b % D.ISLE.n)) <= 1 && Math.abs(Math.floor(a / D.ISLE.n) - Math.floor(b / D.ISLE.n)) <= 1;   // one step: up, down, left, right or diagonal
  D.isleTier = (i) => { const n = D.ISLE.n, d = Math.max(i % n, n - 1 - Math.floor(i / n)); return d < 2 ? 0 : d < 4 ? 1 : d < 6 ? 2 : 3; };   // farther from the start (in diagonal steps): a tougher monster
  D.isleMon = (i) => ['icecrab', 'frostjelly', 'snowfish', 'walrus', 'narwhal', 'penguin'][(i * 7 + 3) % 6];   // the Frost Sea's monsters; the one on the map leads its last wave
  D.isleStage = (beat, i) => Math.max(0, Math.round(beat - 6 + 1.6 * D.isleTier(i)));   // beat = the last battle won; near the start ~6 battles easier, by the island ~1 easier (players stuck at a wall with huge power lost to the old formula)   // which main battle its monsters match: near the start easy (~85% HP left), by the island hard but won (~50%); tuned with tools/isle.cjs
  D.ISLE_KILL = { keys: 15, gold: 0.3 };   // a monster beaten (gold: × the gold pack)
  D.ISLE_WRECK = [{ keys: 40 }, { gems: 20 }, { gold: 1 }, { hunt: 1 }, { keys: 60 }, { gems: 30 }, { at: 2 }, { gold: 1.5 }, { keys: 80 }, { gems: 40 }];   // the sunken ships, in the order found
  D.ISLE_TASKS = [   // counted from the event's start; each gives moves
    { k: 'kills', n: 150, mv: 2 }, { k: 'kills', n: 400, mv: 3 }, { k: 'kills', n: 900, mv: 4 }, { k: 'kills', n: 1600, mv: 5 }, { k: 'kills', n: 2500, mv: 5 },
    { k: 'opened', n: 30, mv: 2 }, { k: 'opened', n: 80, mv: 3 }, { k: 'opened', n: 160, mv: 4 }, { k: 'opened', n: 280, mv: 5 }, { k: 'opened', n: 420, mv: 5 },
    { k: 'wins', n: 8, mv: 2 }, { k: 'wins', n: 25, mv: 3 }, { k: 'wins', n: 50, mv: 4 },
    { k: 'islem', n: 2, mv: 2 }, { k: 'islem', n: 5, mv: 3 }, { k: 'islem', n: 8, mv: 3 }, { k: 'islew', n: 4, mv: 3 }];   // 58 moves + 5 + 7 days = 70 (63 cells to open, a few fights may be lost)
  D.ISLE_HUNT = { id: 'isle', name: 'isle.title', kind: 'horde', waves: D.ISLE.waves, boss: 'icegolem', loc: 'frost', noStage: true };
  // switch the running event: its worlds, its battle pass, its shop pictures (the page picks it by the date at load; ?ev=frost tries one in the dev build)
  D.useEvent = (id) => { const E = D.EVDEFS[id] || D.EVDEFS.night; D.EVENT = E; D.EVLOCS = EVL[E.id]; D.BP_RW = D.BP_OF[E.id];
    for (const o of D.SHOP) if (o.give === 'candy') o.img = o.id === 'candyFree' ? E.cur : o.id === 'candyAd' ? 'shop_' + E.cur + '_pile' : 'shop_' + E.cur + '_bag'; return E; };
  D.pickEvent = (now) => { const ids = Object.keys(D.EVDEFS).sort((a, b) => D.EVDEFS[a].start - D.EVDEFS[b].start); let pick = ids[0]; for (const id of ids) if (now >= D.EVDEFS[id].start) pick = id; return pick; };   // the latest one that has started
  D.VAULT_AD_CD = 6 * 3600;                               // the offline income can be doubled for an ad once in 6 hours
  D.MID_EVERY = 4; D.MID_GAP = 185; D.MID_MIN = 300; D.MID_AFTER_RW = 600;   // midgame: at most once in 5 min, and none for 10 min after a rewarded ad the player chose to watch (feedback: forced ads felt invasive)
    // a midgame ad once 4 battles have ended and 3 min have passed since the last ad of any kind (CrazyGames' own cooldown counts rewarded ads too)
  D.AD_LIM = { hunt: 2, chest: 3, speed: 5 }; D.SPEED_SECS = 1800;   // speed: ×2 battles for 30 real minutes per ad
              // rewarded ads a day: +1 hunt try (any hunt), −1 h off a chest upgrade (the shop's ad cards have their own limit)
  D.SKIP_SECS = 3600;                                      // a time-skip ticket takes 1 hour off a chest upgrade   // (halved: keys and gems are kept scarce)
  D.rankMul = () => 1;                                       // (old: ranks multiplied every stat; now each rank has its own base stats)

  // ---------------------------------------------------------------- quest chain (one at a time, shown left of the chest). [kind, target, reward]
  // tasks go round in a cycle: open chests → defeat monsters → win the next battle → sell items → (a hunt, once hunts are open) → reach the next level → win the next battle.
  // Counted only while the task is active; every round the counts grow a little.
  D.QCYCLE = ['open', 'kills', 'stage', 'sell', 'hunt', 'lvl', 'stage'];
  D.qHuntStep = (i) => [1, 3, 5, 10][i] || 10 + 5 * (i - 3);   // treasure-hunt task milestones: stage 1-1, 1-3, 1-5, 1-10, 2-5, 3-1 …
  D.qNeed = (k, c) => ({ open: 5 + 5 * c, kills: 10 + 10 * c, sell: 10 + 5 * c, hunt: 1 }[k] || 1);
  D.qReward = (k, c) => (k === 'stage' || k === 'lvl' || k === 'hunt' ? { gems: Math.ceil((5 + Math.min(20, c)) / 2) } : { keys: Math.ceil((5 + Math.min(30, 2 * c)) / 2 * 1.15) });

  // ---------------------------------------------------------------- tuning (numbers live here so the economy scripts and the game agree)
  D.TUNE = {
    startKeys: 30, startGold: 0,                                          // enough to play the first minute without waiting
    newbieT: 600, newbieKeyK: 5,                                          // the first 10 minutes of play: keys come 5× faster (a new player should never sit idle)
    heroBase: (lvl, rank) => { const b = D.RANKS[rank || 0].base, k = 1 + 0.05 * (lvl - 1); return [b[0] * k, b[1] * k, b[2] * k, b[3]]; },   // the rank's base, +5% per captain level
    lvlMul: (lvl) => 1 + 0.15 * (lvl - 1),                             // item stat multiplier from the item level (Rusty cannon: Lv 2 → 20 ATK, Lv 7 → 33 ATK)
    itemLvlUp: [0.70, 0.17, 0.09, 0.04],                               // chance a drop is +0 / +1 / +2 / +3 levels above the captain
    keyMul: 1.15,                                                       // update 1.1: every key source +15%
    keyTrickle: 0.023,                                                   // keys per second, always (keys are kept scarce: ~750 an hour in all, AUTO waits for keys most of the time)
    keyChance: 0.0175, bossKeys: 1, clearKeys: 1, gemChance: 0, bossGems: 0, clearGems: 1,   // monsters and bosses drop no gems
    hordeHpK: 1.25, hordeAtkK: 1.4,                                       // the Pearl Abyss waves and its clam: no clock there, so the danger is the ship sinking
    huntHpK: 1.5, huntAtkK: 0.35,                                           // the treasure-hunt boss vs that battle's own boss
    retreatAfter: 3, autoRematch: 10,   // …and after autoRematch farm wins (or +10% power) it tries the wall again by itself
                                                      // sunk this many times in a row on one battle: the ship falls back one battle and farms it (Rematch button)
    redCap: 0.78, defK: 2.5,                                            // DEF: blocks at most 78% of a hit; DEF = 2.5 × the hit blocks half
    hp0: 94, eg: 1.09, rampHp: 0.035,                                    // enemy HP: hp0 · eg^stage · (1 + rampHp·(round-1)); tuned with tools/playtest.cjs: a monster dies in ~1.5–7 s all the way through Normal
    atk0: 65, ag: 1.08, rampAtk: 0.03,                                 // enemy ATK per hit, same shape (hits harder, has less HP than before: the ship can sink, the fights stay short)
    slotOn: true,                                                       // slot upgrades: from captain level 80, +5% a level, 20 levels (+100%), each one takes time
    slotPct: 5, slotMax: 20, slotCost: (lv) => Math.round(500 * Math.pow(1.35, lv) / 10) * 10,   // gold sink: each slot level makes the piece in that slot 5% stronger
    gg: 1.09,                                                           // gold per kill growth per stage
    easeN: 40,                                                          // the first easeN rounds of the game are gentler (the ship is still empty)
    normK: 0.9, egN: 1.075, agN: 1.068,                                 // from Normal on: monsters a little softer and growing slower per battle (×1.075 HP, ×1.068 ATK instead of ×1.09 / ×1.08)
    grow: (g, gN, s) => { const S0 = D.WORLD * D.NLOC; return s < S0 ? Math.pow(g, s) : Math.pow(g, S0) * TU.normK * Math.pow(gN, s - S0); },
    locK: 1,                                                            // update 1.1: each location's extra ×locK per location (1 = off, as before the update)
    enemyHp: (s, r) => (s = D.eqStage(s), TU.hp0 * TU.grow(TU.eg, TU.egN, s) * Math.pow(TU.locK, Math.floor(s / D.WORLD)) * (1 + TU.rampHp * (r - 1)) * Math.min(1, 0.6 + 0.4 * (s * 5 + r - 1) / TU.easeN)),
    enemyAtk: (s, r) => (s = D.eqStage(s), TU.atk0 * TU.grow(TU.ag, TU.agN, s) * Math.pow(TU.locK, Math.floor(s / D.WORLD)) * (1 + TU.rampAtk * (r - 1)) * Math.min(1, 0.28 + 0.72 * (s * 5 + r - 1) / TU.easeN)),
    killGold: (s) => 0.35 * Math.pow(TU.gg, D.eqStage(s)),                        // (cut hard: gold comes mostly from selling gear)
    xa: 40, xg: 1.16,
    xpNeed: (lvl) => (lvl <= 4 ? 100 + 10 * (lvl - 1) : lvl === 5 ? 150 : lvl < 20 ? 200 + 50 * (lvl - 6) : Math.round(900 * Math.pow(TU.xpGrow, lvl - 20) / 10) * 10),   // XP from lvl to lvl+1: 100, 110, 120, 130, 150, 200, 250 … 900 at 20, then ×xpGrow per level
    xpGrow: 1.065,
    xs: 0.9, xt: 0.6,                                                   // XP comes ONLY from selling: (4 + xs·lvl) · (1 + xt·tier)
    sellXp: () => 10,                                                   // every sold piece gives 10 XP
    sell: (tier, lvl) => Math.round(8.4 * D.TIER_SELL[tier] * (1 + 0.14 * lvl)),   // a Driftwood piece sells for ~10–15 gold
    c0: 300, cc: 2.0,
    chestCosts: [250, 900, 1800, 3900, 8200, 30000, 90000, 500000, 2000000, 5000000],   // gold per payment to go up from level L (index L-1), then ×2.5 per level (steeper from Lv 6: gold piled up)
    chestCost: (L) => (L <= TU.chestCosts.length ? TU.chestCosts[L - 1] : Math.round(TU.chestCosts[TU.chestCosts.length - 1] * Math.pow(2.5, L - TU.chestCosts.length) / 1000) * 1000),
    chestSteps: (L) => Math.min(6, L + 1 < 6 ? 1 : 1 + Math.floor(L / 5)),   // payments for the upgrade to L+1: to Lv 6–10 two, 11–15 three … at most six (the timer starts after the last)
    chestTimes: [10, 600, 1800, 3600, 5400, 12600, 19800, 27000, 34200, 41400, 45000],   // from level 6 on: +30 min each (3.5 h … 12.5 h)   // 1→2: 10 s, 10 min, 30 min, 1 h, 1.5 h, 3 h, 5 h, 7 h, 9 h, 11 h, then 12 h at most (it was up to 24 h: long walls between rarities)   // 1→2: 10 s, 2→3: 10 min, 30 min, 1 h, 1.5 h, 3 h, 7 h, 11 h, 15 h, 19 h, 23 h, then 24 h at most
    chestTime: (L) => TU.chestTimes[Math.min(L - 1, TU.chestTimes.length - 1)],
    finishGems: (secs) => Math.max(1, Math.ceil(1.5 * secs / 60)),          // finish an upgrade now: 1.5 gems per minute left (30 min = 45, 1 h = 90)
    pity: 10,                                                           // opens without an upgrade before one is guaranteed
    vaultCap: 4 * 3600, vaultKeys: 1 / 60,    vaultGold: 0.2,              // offline income: keys per second; gold per second = vaultGold × location number reached (5th location = 1/s)
    regen: 0.015,                                                       // ship HP regen per second (fraction of max)
    mu: 0.17, sigma: 0.6,                                               // odds table: centre moves mu tiers per chest level, spread sigma
    openT: 1.5,
    fadeIn: 0.45, fadeT: 1.75,
    sailT: 1.6, sailV: 760,                                            // between rounds the ship sails on: seconds, top speed px/s (the camera scroll)                                          // stage change: black after fadeIn s, the next round starts at fadeT s                                                         // seconds the chest takes to open (lid + loot rising), then AUTO decides
    autoPace: 1.0,                                                      // seconds between AUTO opens (faster with a big key stash)
  };
  const TU = D.TUNE;
  // ---------------------------------------------------------------- unlocks and hunts (one big monster, 30 s to kill it; 3 tries a day; stage N unlocks after N-1 is beaten)
  D.AUTO_CHEST = 3;                                          // AUTO opens from chest level 3
  D.HUNT_UNLOCK = 3;                                         // the Hunts tab opens once battle 1-3 (Easy) is cleared
  D.HUNT = { time: 30, tries: 3, max: 100 };                // stages 1-1 … 10-10 (100 in all)
  D.huntName = (n) => (Math.floor((n - 1) / 10) + 1) + '-' + (((n - 1) % 10) + 1);   // stage 1 = 1-1, 10 = 1-10, 11 = 2-1 … 100 = 10-10
  D.huntBoss = (n) => D.LOCS[Math.floor((n - 1) / 10) % D.NLOC].mons[7][0];   // chapter 1 = the Shallows' kraken, 2 = the Reef queen …
  // three hunts: treasure (gold / gems + keys), Pearl Abyss (pearls, level 15), Ship Graveyard (pirate tokens, level 30); off: how many stages ahead of the treasure hunt their stage 1 is
  D.HUNTS = [
    { id: 'gold', name: 'hunt.name1', card: 'hunt_card_1', stage: 3 },
    { id: 'pearl', name: 'hunt.name2', card: 'hunt_card_2', lvl: 15, boss: 'giantclam', mat: 'pearl', kind: 'horde', loc: 'reef', waves: [3, 4, 5] },   // waves of reef monsters, then the giant clam; no clock, the ship must not sink
    { id: 'medal', name: 'hunt.name3', card: 'hunt_card_3', lvl: 30, boss: 'ghostcaptain', mat: 'medal', kind: 'tiers' },   // one ghost that never fights back and never dies: 30 s, every HP bar broken pays
  ];
  D.huntDef = (h) => (h === 'isle' ? D.ISLE_HUNT : D.HUNTS.find((x) => x.id === (h || 'gold')) || D.HUNTS[0]);   // 'isle': a monster on the Isle in the Mist map
  D.huntOpen = (S, h) => { const d = D.huntDef(h); return d.stage ? S.best >= d.stage : S.lvl >= d.lvl; };
  D.huntBossOf = (h, n) => D.huntDef(h).boss || D.huntBoss(n);
  D.huntHpOf = (h, n) => D.huntHp(n);
  D.huntAtkOf = (h, n) => D.huntAtk(n);
  D.huntRewardOf = (h, n, first) => { const d = D.huntDef(h); if (h === 'isle') return { keys: D.ISLE_KILL.keys }; if (d.kind === 'tiers') return { medal: D.tierReward(n) }; return d.mat ? { [d.mat]: 15 + 5 * (n - 1) } : D.huntReward(n, first); };
  // Pearl Abyss stage n: its monsters are those of main battle (off + n − 1)
  D.hordeStage = (n) => D.huntIdx(n);
  // Ship Graveyard: the ghost's HP comes in bars, each twice the last (base, 2·base, 4·base …); n bars broken pay tierReward(n) tokens.
  // base: a captain who has just reached level 30 breaks about 3 bars in the 30 s (tuned with the economy bot)
  D.TIER_BASE = 30000;
  D.tierNeed = (k) => D.TIER_BASE * (Math.pow(2, k) - 1);                          // total damage to break k bars
  D.tiersOf = (dmg) => { let k = 0; while (dmg >= D.tierNeed(k + 1)) k++; return k; };
  D.tierReward = (k) => (k > 0 ? 10 * k + 5 * k * (k - 1) / 2 : 0);                 // 10, 25, 45, 70 … (bar k adds 10 + 5(k − 1))
  // ---------------------------------------------------------------- shop (bottom tab 5): unlocks after battle 1-10; paid with gems, some offers have a daily limit
  D.SHOP_UNLOCK = 10;
  D.EXTRA_UNLOCK = 10;   // the daily gift, What's new, ship skins and the event appear once battle 1-10 is won (after every tutorial step)
  D.goldPack = (best) => Math.max(500, Math.round(TU.killGold(best) * 400 / 100) * 100);   // gold packs grow with the battle reached
  // Resources tab, by section: keys, coins, hunt tickets (a ticket = one more try of that hunt today; locked until the hunt opens)
  D.SHOP = [
    { id: 'gemsAd', sec: 'gems', give: 'gems', n: 20, cost: 0, ad: 1, cd: 1800, limit: 10, bg: 'sk-gems', pack: 1 },   // 20 gems for an ad: every 30 min, 10 a day (200 gems)
    { id: 'candyFree', sec: 'candy', give: 'candy', n: 300, cost: 0, limit: 1, bg: 'sk-candy', pack: 1, ev: 1, img: 'candy' }, { id: 'candyAd', sec: 'candy', give: 'candy', n: 800, cost: 0, limit: 3, ad: 1, bg: 'sk-candy', pack: 1, ev: 1, img: 'shop_candy_pile' },
    { id: 'candyGems', sec: 'candy', give: 'candy', n: 1500, cost: 100, limit: 3, bg: 'sk-candy', pack: 1, ev: 1, img: 'shop_candy_bag' },   // the event shop (only while an event with candy runs)
    { id: 'keysFree', sec: 'keys', give: 'keys', n: 15, cost: 0, limit: 1, bg: 'sk-keys', pack: 1 }, { id: 'keysAd', sec: 'keys', give: 'keys', n: 15, nMax: 40, cost: 0, limit: 4, ad: 1, bg: 'sk-keys', pack: 1 },
    { id: 'goldFree', sec: 'gold', give: 'gold', mult: 0.5, cost: 0, limit: 1, bg: 'sk-gold', pack: 1 }, { id: 'goldAd', sec: 'gold', give: 'gold', mult: 0.35, cost: 0, limit: 4, ad: 1, bg: 'sk-gold', pack: 1 },   // a daily gift: one free, and 2 more for a rewarded ad on their own card (a button never turns from free into an ad under the player's finger)
    { id: 'keys2', sec: 'keys', give: 'keys', n: 100, cost: 140, bg: 'sk-keys', pack: 2, img: 'shop_key_bunch' },
    { id: 'keys3', sec: 'keys', give: 'keys', n: 300, cost: 380, bg: 'sk-keys', limit: 1, pack: 3, img: 'shop_key_pile' }, { id: 'keys4', sec: 'keys', give: 'keys', n: 500, cost: 600, bg: 'sk-keys', limit: 1, pack: 3, img: 'shop_key_bag' }, { id: 'keys5', sec: 'keys', give: 'keys', n: 1000, cost: 1100, bg: 'sk-keys', limit: 1, pack: 3, best: 1, img: 'shop_key_chest' },   // big packs: more keys per gem, once a day each
    { id: 'gold2', sec: 'gold', give: 'gold', mult: 2.5, cost: 100, bg: 'sk-gold', pack: 2, img: 'shop_coin_pile' }, { id: 'gold3', sec: 'gold', give: 'gold', mult: 6, cost: 200, bg: 'sk-gold', pack: 3, img: 'shop_coin_mound' },
    { id: 'gold4', sec: 'gold', give: 'gold', mult: 16, cost: 450, bg: 'sk-gold', pack: 3, limit: 1, img: 'shop_coin_bag' }, { id: 'gold5', sec: 'gold', give: 'gold', mult: 40, cost: 1000, bg: 'sk-gold', pack: 3, limit: 1, best: 1, img: 'shop_coin_chest' },
    { id: 'hunt1', sec: 'tickets', give: 'ticket', hunt: 'gold', n: 1, cost: 60, bg: 'sk-hunt', limit: 3 },
    { id: 'pearl1', sec: 'tickets', give: 'ticket', hunt: 'pearl', n: 1, cost: 80, bg: 'sk-pearl', limit: 3 },
    { id: 'arena1', sec: 'tickets', give: 'arena', n: 1, costs: [30, 40, 50], cost: 30, bg: 'sk-arena', limit: 3, arena: true },   // an arena ticket: 30, then 40, then 50 gems (3 a day)
    { id: 'medal1', sec: 'tickets', give: 'ticket', hunt: 'medal', n: 1, cost: 120, bg: 'sk-medal', limit: 3 },
  ];
  D.SHOP_SECS = ['gems', 'candy', 'keys', 'gold', 'tickets'];
  D.shopAmt = (o, best) => (o.give === 'gold' ? Math.round(D.goldPack(best) * o.mult) : o.nMax ? o.n + Math.floor((o.nMax - o.n) * Math.min(1, best / (D.WORLD * D.NLOC + 9))) : o.n);   // the ad keys grow with the battle reached: 15 at the start … 40 from Normal 1-10 (4 a day: at most 160)
  D.shopBonus = (o) => { const first = D.SHOP.find((x) => x.sec === o.sec && x.pack === 1); if (!first || !o.pack || o.pack === 1) return 0;   // "+36%": how much more per gem than the smallest pack
    const per = (x) => (x.give === 'gold' ? x.mult : x.n) / x.cost; return Math.round((per(o) / per(first) - 1) * 100); };
  D.NEWS = 6;                                               // lines in the "What's new" window (news.1 … news.6), shown once to players who played an older version
  D.LOGIN = [{ gold: 3, keys: 10 }, { keys: 25 }, { gems: 30 }, { gold: 6, keys: 20 }, { keys: 45, gems: 20 }, { hunt: 1, gems: 50 }, { frame: 1, gems: 100, keys: 60 }];   // gold = × a gold pack; day 7: this week's avatar frame (gems instead once all are owned)
  // avatar frames: a ring around the avatar. 0 = the plain one everybody has; the others come from the 7th login day, one per week, in this order.
  // Each is drawn in CSS (ring colours); a picture art/gen/ui_frame_<id>.png, once made, is laid over the avatar instead.
  D.loginFrame = (S) => { const f = D.FRAMES.find((x) => x.id > 0 && !x.arena && !x.ev && !x.ach && !x.isle && !S.prof.frames.includes(x.id)); return f ? f.id : 0; };
  D.loginAv = (S, now) => (!D.loginFrame(S) && (now >= D.EVDEFS.frost.start || D.EVENT.id === 'frost') && !(S.prof.avs || []).includes(15) ? 15 : 0);   // day 7 once the rope frame is owned: from December 1 the login avatar   // the frame day 7 gives now
  D.FRAMES = [{ id: 0, c: ['#8792a8', '#3a4256'] }, { id: 1, c: ['#e0a05a', '#7a3f12'] }, { id: 3, c: ['#ffe07a', '#c27406'], arena: true }, { id: 5, c: ['#ff8a1f', '#5a2f86'], ev: true }, { id: 6, c: ['#9fe3ff', '#1d4b8a'], ev: true }, { id: 7, c: ['#e7b6ff', '#4b1f86'], ach: true }, { id: 8, c: ['#bfe3ff', '#2c5a7a'], isle: true }];   // 8: the Isle in the Mist frame (found on the island)   // 7: the Legend frame, for 50 achievements
  D.ACH_MS = [{ n: 25, rw: { av: 14 } }, { n: 50, rw: { frame: 7 } }];   // achievements done -> the exclusive avatar, then the exclusive frame   // 6: the Frozen Fleet frame   // 5: the event's pumpkin frame (battle pass level 60)   // 3: Golden, only for 1st place in the weekly arena   // for now: the plain one and the rope one (more later)   // 7-day login track (gold = × a gold pack), then round again
  // treasure hunt: keys every time; every 5th stage (1-5, 1-10 …) also pays gems, but only the first time it is beaten (no gold: gold comes from monsters and selling)
  D.huntGems = (n) => n % 5 === 0;
  D.huntReward = (n, first) => { const keys = Math.round((30 + 5 * (n - 1)) * 1.15), r = { keys };   // 1-1: 30 keys, +5 per stage (10-10: 525)
    if (first && D.huntGems(n)) r.gems = 10 + 2 * (n / 5); return r; };
  // tuned with the economy bot: a ship that has just opened the stage (1-1 right after battle 1-3, 2-1 around battle 2-4 …) needs about 20 s of the 30
  // a hunt stage is as strong as the same main battle (hunt 3-5 = battle 3-5), the treasure boss a bit tougher than that battle's own boss
  // difficulty: hunt stage n is as strong as main battle huntIdx(n) — 1-5 = battle 5-1, every hunt stage ten battles further
  D.huntIdx = (n) => 10 * (n - 1);
  D.huntLocStage = (h, n) => (h === 'isle' ? 5 * D.WORLD : D.huntDef(h).kind === 'tiers' ? 4 * D.WORLD : Math.floor((n - 1) / 10) * D.WORLD);   // the sea the hunt is fought in: stages 1-x in the 1st sea, 2-x in the 2nd … (the Graveyard: Ghost Waters)
  D.huntHp = (n) => Math.round(TU.enemyHp(D.huntIdx(n), 7) * D.ENEMY[D.huntBoss(n)].hp * TU.huntHpK);
  D.huntAtk = (n) => TU.enemyAtk(D.huntIdx(n), 7) * D.ENEMY[D.huntBoss(n)].atk * TU.huntAtkK;
  D.vaultRate = (stage) => ({ gold: Math.max(TU.vaultGold * (Math.floor(stage / D.NLOC) + 1), TU.killGold(stage) * 150 / 3600), keys: TU.vaultKeys });   // an offline hour ≈ 150 kills at the best battle (it used to stay flat while kill gold grows 9% a battle)

  // ---------------------------------------------------------------- odds table: integer percents per tier for a chest level and rank (sums to 100)
  D.BATCH = [1, 5, 10, 14, 18, 22, 26, 30];                           // chest level that unlocks opening 1..8 chests at once in AUTO
  D.batchMax = (L) => D.BATCH.filter((lv) => L >= lv).length;
  D.batchMaxS = (S) => (S.chestStar ? D.BATCH.length : D.batchMax(S.chestLv));   // a ★ chest keeps all 8 at once (its level starts over at 1)
  // chest odds (percent per rarity) — the designer's table for levels 1-9, then every level moves ~18% of each tier one tier up
  D.CHEST_ODDS = [
    [100], [95, 5], [89, 10, 1], [83, 15, 2], [76, 20, 4], [55, 33, 12], [25, 45, 28, 2], [0, 41, 54, 5], [0, 36, 52, 10, 2],
  ];
  D.chestTable = (L, rank) => {
    let p = D.CHEST_ODDS[Math.min(L, D.CHEST_ODDS.length) - 1].slice(); while (p.length < D.NT) p.push(0);
    for (let l = D.CHEST_ODDS.length; l < L; l++) { const q = p.map((v, i) => v * 0.8 + (i ? p[i - 1] * 0.2 : 0)); q[D.NT - 1] += p[D.NT - 1] * 0.2; p = q; }   // each level past the table moves 20% of every rarity one step up
    p = p.map((v, i) => (D.TIERS[i].rank <= (rank || 0) ? v : 0)); const sum = p.reduce((a, b) => a + b, 0) || 1;   // locked rarities (ranks) give their share to the rest
    p = p.map((v) => (v * 100) / sum).map((v) => (v < 0.5 ? 0 : v)); const s2 = p.reduce((a, b) => a + b, 0); p = p.map((v) => (v * 100) / s2);
    const f = p.map(Math.floor), rem = 100 - f.reduce((a, b) => a + b, 0), ord = p.map((v, i) => [v - f[i], i]).sort((a, b) => b[0] - a[0]);
    for (let k = 0; k < rem; k++) f[ord[k % ord.length][1]]++;
    return f;
  };

  // ---------------------------------------------------------------- formatting
  D.fmt = (n) => {                                          // 3205, 22.2K, 179K, 1.5M ...
    n = Math.floor(n); if (n < 10000) return String(n);
    const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qd', 'Qn', 'Sd', 'St', 'Od', 'Nd', 'Vg']; let v = n, i = -1;   // prestige can take gold far past Qi
    while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
    const s = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
    return (s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s) + u[i];
  };
  D.fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h > 0 ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };
  D.stageName = (stage) => (D.locIdx(stage) + 1) + '-' + ((stage % D.WORLD) + 1);      // 1-1 … 10-10 inside a difficulty
  D.diffName = (d) => (d < D.DIFFS.length ? D.t('diff.' + D.DIFFS[d]) : D.t('diff.hell') + ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][Math.min(8, d - D.DIFFS.length)]);
  D.locName = (stage) => D.t('loc.' + D.loc(stage).id);
  D.fullStage = (stage) => D.diffName(D.diff(stage)) + ' ' + D.stageName(stage);
  D.fmtRate = (x) => (x >= 10 ? D.fmt(x) : x >= 1 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/0$/, ''));

  // ---------------------------------------------------------------- i18n (English is the source language; CrazyGames requires it)
  D.I18N = {
    en: {
      'tier.0': 'Driftwood', 'tier.1': 'Rusty', 'tier.2': 'Iron', 'tier.3': 'Silver', 'tier.4': 'Golden', 'tier.5': 'Cursed', 'tier.6': 'Abyssal', 'tier.7': 'Mythic',
      'tier.8': 'Stormforged', 'tier.9': 'Royal', 'tier.10': 'Pearl', 'tier.11': 'Celestial',
      'slot.cannon': 'Cannon', 'slot.sails': 'Sails', 'slot.hull': 'Hull', 'slot.plating': 'Plating', 'slot.figurehead': 'Figurehead', 'slot.anchor': 'Anchor', 'slot.spyglass': 'Spyglass', 'slot.flag': 'Flag',
      'slot.helm': 'Ship\'s Wheel', 'slot.compass': 'Compass', 'slot.keg': 'Powder Keg', 'slot.lantern': 'Captain\'s Hat',
      'st.atk': 'ATK', 'st.hp': 'HP', 'st.def': 'DEF', 'st.spd': 'SPD',
      'af.crit': 'Crit chance', 'af.critdmg': 'Crit damage', 'af.dodge': 'Dodge', 'af.counter': 'Counter-attack', 'af.vamp': 'Lifesteal', 'af.gold': 'Gold find',
      'rank.cabin': 'Cabin Boy', 'rank.sailor': 'Sailor', 'rank.gunner': 'Gunner', 'rank.bosun': 'Bosun', 'rank.navigator': 'Navigator', 'rank.quarter': 'Quartermaster',
      'rank.mate': 'First Mate', 'rank.captain': 'Captain', 'rank.commodore': 'Commodore', 'rank.admiral': 'Admiral', 'rank.lord': 'Sea Lord', 'rank.legend': 'Sea Legend',
      'hud.voyage': 'Voyage', 'hud.round': 'Round', 'hud.battle': 'Battle', 'hud.boss': 'BOSS', 'hud.cp': 'Power', 'hud.name': 'Captain', 'hud.lvl': 'Lv', 'hud.max': 'MAX',
      'chest.open': 'Tap to open', 'chest.auto': 'AUTO', 'chest.stop': 'STOP', 'chest.title': 'Chest', 'chest.lv': 'Chest Lv.', 'chest.lvl': 'Level {n}', 'chest.upg': 'Upgrade', 'chest.nokeys': 'No keys left! Defeat monsters and collect the offline income.',
      'chest.upgrading': 'Upgrading', 'chest.ready': 'Upgrade ready!', 'up.ready': 'Ready!',
      'cmp.equipped': 'Equipped', 'cmp.cur': 'Current', 'cmp.new': 'NEW', 'cmp.off': 'TAKEN OFF', 'cmp.askT': 'Sell it?', 'cmp.askTx': 'This piece would make your ship stronger (+{n} power). Sell it anyway?', 'cmp.sell': 'SELL', 'cmp.equip': 'EQUIP', 'cmp.swap': 'REPLACE', 'cmp.power': 'Power', 'cmp.empty': 'Empty slot', 'cmp.sellFor': 'Sell for',
      'up.title': 'Chest Upgrade', 'up.part': 'Payment {a} of {b}', 'up.btn': 'UPGRADE', 'up.need': 'Need {n} more gold', 'up.hint': 'The higher the chest level, the better the odds for rare gear.',
      'up.time': 'Upgrade time', 'up.finish': 'Finish', 'up.locked': 'Rank: {r}', 'up.busy': 'Upgrading to Lv. {n}',
      'vault.title': 'Offline Income', 'vault.time': 'Collecting for', 'vault.max': 'max {t}', 'vault.now': 'Current reward', 'vault.claim': 'COLLECT', 'vault.claim2': '×2', 'vault.close': 'Tap anywhere to close', 'vault.got': 'Received!',
      'vault.btn': 'Income', 'vault.rateG': '/s', 'vault.rateK': '/min',
      'auto.title': 'Auto Open', 'auto.sub': 'Auto-sell unwanted gear', 'auto.keep': 'Keep', 'auto.filter': 'Only stronger', 'auto.equipUp': 'Equip stronger gear of lower rarity', 'auto.noteSell': 'Everything of the unticked rarities is sold for gold and XP.', 'auto.batch': 'Chests per opening', 'auto.batchLock': 'Unlocks at chest level {n}', 'auto.note': 'Stronger gear of other rarities is equipped by itself, the rest is sold for gold and XP.', 'auto.start': 'Start', 'auto.on': 'On', 'auto.off': 'Off',
      'rank.title': 'Rank', 'rank.lv': 'Lv. {a} (max {b})', 'rank.reqLvl': 'Max out level {n}', 'rank.reqStage': 'Win battle {s}', 'rank.reqChest': 'Chest level {n}', 'rank.btn': 'PROMOTE', 'rank.hint': 'Complete all the tasks to get promoted! Tap a finished task for its reward.', 'rank.top': 'Highest rank reached!',
      'rank.unlocks': 'Unlocks', 'rank.go': 'Get promoted!', 'rank.capHit': 'Level cap reached: get promoted!',
      'shop.title': 'Shop', 'shop.secFree': 'Free', 'shop.secKeys': 'Keys', 'shop.secGold': 'Coins', 'shop.secTickets': 'Hunt tickets', 'shop.free': 'FREE', 'shop.freeDone': 'Tomorrow', 'shop.n.keys1': 'Handful of keys', 'shop.n.keys2': 'Bunch of keys', 'shop.n.keys3': 'Pile of keys', 'shop.n.keys4': 'Sack of keys', 'shop.n.keys5': 'Chest of keys', 'shop.n.gold1': 'Handful of coins', 'shop.n.gold2': 'Pile of coins', 'shop.n.gold3': 'Mound of coins', 'shop.n.gold4': 'Sack of coins', 'shop.n.gold5': 'Chest of coins', 'shop.best': 'Best deal', 'shop.tk.gold': 'Kraken key', 'shop.tk.pearl': 'Diving helmet', 'shop.tk.medal': 'Soul lantern', 'shop.lockLvl': 'Level {n}', 'shop.locked': 'Opens at level {n}', 'shop.gift': 'Daily gift', 'shop.limitNote': 'Some purchases have a <b>daily limit</b>!', 'shop.tabRes': 'Resources', 'shop.tabOffers': 'Offers', 'shop.tabDaily': 'Daily', 'shop.limit': 'Daily limit: {n}', 'shop.soon': 'Special offers are coming soon!', 'shop.coins': 'Coins', 'shop.keys': 'Keys', 'shop.hunt': 'Hunt key', 'shop.noGems': 'Not enough gems', 'shop.bought': 'Purchased!', 'shop.sold': 'Sold out today', 'shop.lock': 'Clear battle 1-10 to open the Shop', 'login.title': 'Daily rewards', 'login.sub': 'Come back every day for a new gift!', 'login.day': 'Day {n}', 'login.next': 'Next reward in {t}', 'map.tab': 'Map', 'ar.tab': 'Arena', 'ar.busy': 'Wait until this battle ends', 'ar.duelLock': 'Arena battle in progress…', 'set.gfx': 'High graphics', 'set.gfxAuto': 'Graphics lowered for smoother play (you can change it in Settings)', 'sp.amtTitle': 'How many to invest?', 'sp.apply': 'Apply', 'sp.amtMax': 'MAX', 'sp.amtStars': '+{n} ★', 'sp.amtPart': '{a}/{b} to the next ★', 'hunt.hint': 'Hint', 'hunt.info.gold': 'Sink the hunt boss in 30 seconds!\nEvery win opens the next stage and pays gold, gems and keys. A try is spent only on a win; beaten stages can be cleared again at once.', 'hunt.info.pearl': 'Fight through waves of reef monsters and then the Giant Clam. There is no clock here: keep your ship afloat!\nPays Sea pearls for the Figurehead.', 'hunt.info.medal': 'The Ghost Captain never dies and never fights back. Hit him as hard as you can for 30 seconds: every health bar you break pays more Pirate tokens for the Hat.', 'patch.gift': 'A gift for playing before this update', 'patch.giftFor': 'Thanks for playing before v{v}!', 'hunt.lock': 'Hunt in progress…', 'ar.seasonGot': 'For place #{n} in the Arena season', 'ar.seasonEnds': 'Season ends in', 'ar.pick': 'Choose a rival', 'ar.noRr': 'No new lists left today', 'ar.title': 'Arena', 'ar.lock': 'Clear battle {s} to open the Arena', 'ar.pts': 'pts', 'ar.place': 'place', 'ar.ends': 'Season ends in {t}', 'ar.dh': '{d}d {h}h', 'ar.hm': '{h}h {m}m', 'ar.m': '{m}m', 'ar.fight': 'Fight', 'ar.refresh': 'New rivals', 'ar.board': 'Leaderboard', 'ar.rewards': 'Rewards', 'ar.note': 'Each fight costs a ticket. 3 free tickets a day, unused ones burn at midnight.', 'ar.noTk': 'No tickets left: new ones tomorrow (or in the Shop)', 'ar.rwNote': 'Paid when the season ends (00:00 GMT) for your place in the league', 'ar.winRw': 'Every win: +{k} keys and +{g} gold', 'ar.round': 'Round {n}/{m}', 'ar.skip': 'Skip', 'ar.miss': 'Miss', 'ar.win': 'Victory!', 'ar.lose': 'Defeat', 'ar.draw': 'Draw', 'ar.ok': 'OK', 'ar.seasonEnd': 'Arena season over: you finished #{n}!', 'fr.lockA': 'Top 10 in an Arena season', 'shop.n.arena1': 'Arena ticket', 'up.skip': '−1 h', 'tut.avatar': 'Tap your avatar to change it!', 'reg.1': 'Whispering Isles', 'reg.2': 'Cannon Cove', 'reg.3': 'Skull Rock', 'reg.4': 'Siren Reef', 'reg.5': 'Smugglers\' Strait', 'reg.6': 'The Kraken\'s Deep', 'reg.7': 'Fog Banks', 'reg.8': 'Storm Sea', 'reg.9': 'Fire Isles', 'reg.10': 'Ice Fangs', 'reg.11': 'Legend\'s Hoard', 'map.stats': 'Map bonuses', 'map.statsBtn': 'Bonuses', 'map.nodes': 'Nodes open: {a}/{b}', 'map.treasures': 'Treasures', 'mbn.gold': 'Gold', 'mbn.sell': 'Sell price', 'mbn.keys': 'Keys', 'mbn.chestT': 'Chest upgrade', 'mbn.vaultH': 'Offline treasure', 'mbn.h': 'h', 'tut.map': 'The Treasure Map is open: upgrades that stay forever!', 'map.title': 'Treasure Map', 'map.lock': 'Clear battle {s} to open the Map', 'map.next': 'Next', 'map.treasure': 'Treasure!', 'map.needLvl': 'Captain level {n}', 'map.needRank': 'Rank «{r}»', 'map.done': 'The whole map is yours, captain!', 'mb.crit': 'crit chance', 'mb.gold': 'gold', 'mb.sell': 'sell price', 'mb.keys': 'keys', 'mb.chestT': 'faster chest upgrade', 'mb.vaultH': '+{n} h offline treasure', 'news.title': 'What\'s new in v{v}', 'news.ok': 'Set sail!', 'news.1': 'Reworked balance: the game progresses faster', 'news.2': 'Bigger offline treasure', 'news.3': 'Easier investing in the Figurehead and the Hat', 'news.4': 'Hints in hunts', 'news.5': 'A gift for our players', 'news.6': 'Bug fixes', 'login.got': 'Claimed', 'login.today': 'Today', 'login.big': 'Big reward', 'login.frame': 'Frame', 'fr.lock': 'Day 7 of the daily rewards', 'fr.0': 'Plain', 'fr.1': 'Rope', 'fr.2': 'Silver', 'fr.3': 'Golden', 'fr.4': 'Ruby', 'fr.5': 'Sea Crystal', 'login.claim': 'CLAIM', 'login.done': 'Come back tomorrow!', 'tab.shopName': 'Shop', 'q.title': 'Task', 'q.claim': 'CLAIM', 'q.open': 'Open {n} chests', 'q.equip': 'Fill {n} gear slots', 'q.lvl': 'Reach level {n}', 'q.stage': 'Win battle {s}', 'q.sell': 'Sell {n} items', 'q.chest': 'Chest level {n}', 'q.kills': 'Defeat {n} monsters', 'q.rank': 'Rank: {r}', 'q.hunt': 'Clear hunt stage {s}',
      'tab.arena': 'Arena', 'tab.raids': 'Raids', 'tab.hunts': 'Hunts', 'hunt.title': 'Hunts', 'hunt.name1': 'Deep Treasure Hunt', 'hunt.stage': 'Stage {s}', 'hunt.diff': 'Difficulty', 'hunt.reward': 'Reward', 'hunt.enter': 'Enter', 'hunt.sweep': 'Auto-clear', 'hunt.soon': 'New hunts coming soon!', 'hunt.noTries': 'No tries left: they refresh tomorrow', 'hunt.win': 'Hunt won!', 'hunt.fail': 'Time is up!', 'hunt.name2': 'Pearl Abyss', 'hunt.name3': 'Ship Graveyard', 'hunt.wave': 'Wave {n}/{m}', 'hunt.bossWave': 'Boss!', 'hunt.bars': 'Bars broken: {n}', 'hunt.record': 'Record: {n} bars', 'hunt.tierHint': 'Hit the ghost for 30 s: every HP bar you break pays more', 'hunt.hordeHint': 'Beat the waves of monsters and the boss. No time limit!', 'hunt.lockLvl': 'Opens at level {n}', 'mat.pearl': 'Sea pearls', 'mat.medal': 'Pirate tokens', 'sp.fig': 'Figurehead', 'sp.cap': 'Captain\'s Hat', 'sp.view': 'Preview', 'hud.rematch': 'Rematch {s}', 'toast.retreat': 'Too strong! The ship falls back to grow stronger', 'slot.up': 'Slot level {n}', 'slot.upBonus': '+{p}% to the item', 'slot.noGold': 'Not enough gold', 'sp.now': 'Yours', 'sp.lock': '{s} opens at level {n}', 'sp.feed': 'Invest', 'sp.feedAll': 'Invest all', 'sp.up': 'Upgrade', 'sp.max': 'Max level', 'sp.stars': 'Stars', 'sp.lv': 'Level {n}', 'sp.perk.dodge': 'Dodge', 'sp.perk.crit': 'Crit chance', 'sp.perkNext': 'Grows at level {n}', 'sp.noMat': 'Not enough: get them in the hunt «{h}»', 'sp.unlocked': '{s} unlocked!', 'sp.bonus': 'Bonus',  'hunt.quit': 'Retreat', 'hunt.quitDone': 'Retreated',  'hunt.hud': 'Hunt', 'hunt.lockTab': 'Clear battle 1-3 to unlock Hunts', 'auto.lock': 'AUTO unlocks at chest level {n}', 'tab.fleet': 'Fleet', 'tab.shop': 'Shop', 'tab.locked': 'Locked for now: coming in a future update!',
      'gift.title': 'Free Gifts', 'gift.keys': '+{n} keys', 'gift.keysDesc': 'A crate of keys, free every few hours.', 'gift.boost': '2× keys', 'gift.boostDesc': 'Double key drops for 10 minutes.',
      'gift.watch': 'Watch', 'gift.in': 'in {t}', 'gift.active': 'Active {t}', 'gift.fail': 'No video available right now. Try again later.', 'gift.reward': 'Reward received!', 'gift.btn': 'Gifts',
      'toast.defeat': 'Your ship sank! Open chests and upgrade your gear.', 'toast.clear': 'Battle won!', 'toast.lvl': 'Level up! Lv. {n}', 'toast.upgrade': 'Better gear:', 'toast.keys': '+{n} keys', 'toast.sold': 'Sold: +{g} gold, +{x} XP',
      'toast.chestDone': 'Chest upgraded to Lv. {n}!', 'toast.rank': 'Promoted: {r}!', 'toast.quest': 'Task complete!', 'toast.autoStop': 'AUTO stopped: {name}', 'toast.cap': 'Level cap! Get promoted to grow further.',
      'set.title': 'Settings', 'set.reset': 'Reset progress', 'set.resetQ': 'Reset all progress?', 'set.resetTxt': 'Your level, gear, gold, gems, keys, chest level, rank and voyage will be lost. This cannot be undone.', 'set.resetYes': 'Reset', 'set.cancel': 'Cancel', 'set.resetDone': 'Progress reset. A new voyage begins!', 'prof.title': 'Profile', 'prof.tab': 'Profile', 'prof.name': 'Name:', 'prof.change': 'Change', 'prof.pick': 'Choose', 'prof.avatars': 'Avatar', 'prof.frames': 'Frame', 'prof.soon': 'Frames are coming soon', 'prof.locked': 'Coming soon', 'prof.namePrompt': 'Your captain\'s name (2–16 letters)', 'prof.copied': 'ID copied', 'set.lang': 'Language', 'set.sound': 'Sound', 'set.on': 'On', 'set.off': 'Off',
      'diff.easy': 'Easy', 'diff.normal': 'Normal', 'diff.hard': 'Hard', 'diff.impossible': 'Impossible', 'diff.hell': 'Hell',
      'loc.shallows': 'Sunny Shallows', 'loc.reef': 'Coral Reef', 'loc.mist': 'Misty Straits', 'loc.storm': 'Storm Sea', 'loc.ghost': 'Ghost Waters', 'loc.frost': 'Frozen North', 'loc.volcano': 'Volcanic Isles', 'loc.sunken': 'Sunken City', 'loc.abyss': 'The Abyss', 'loc.lair': 'Kraken\'s Lair',
      'toast.diff': 'New difficulty: {d}!',
      'set.music': 'Music', 'set.vib': 'Vibration', 'stats.title': 'Captain\'s Stats', 'stats.btn': 'Stats', 'stats.aspd': 'Volleys per second', 'stats.red': 'Damage reduction', 'stats.rank': 'Rank bonus', 'stats.main': 'Main', 'stats.extra': 'Special',
      'tut.open': 'Tap the chest to open it!', 'tut.rank': 'You can rank up!', 'auto.needOne': 'Pick at least one rarity', 'tut.auto': 'AUTO opens chests for you and equips better gear!', 'tut.up': 'Upgrade the chest for rarer gear!',
      'item.lv': 'Lv. {n}', 'time.h': 'h', 'time.m': 'm', 'time.s': 's',
    },
    uk: {
      'tier.0': 'Дрифтвуд', 'tier.1': 'Іржаве', 'tier.2': 'Залізне', 'tier.3': 'Срібне', 'tier.4': 'Золоте', 'tier.5': 'Прокляте', 'tier.6': 'Глибинне', 'tier.7': 'Міфічне',
      'tier.8': 'Штормове', 'tier.9': 'Королівське', 'tier.10': 'Перлове', 'tier.11': 'Небесне',
      'slot.cannon': 'Гармата', 'slot.sails': 'Вітрила', 'slot.hull': 'Корпус', 'slot.plating': 'Обшивка', 'slot.figurehead': 'Носова фігура', 'slot.anchor': 'Якір', 'slot.spyglass': 'Підзорна труба', 'slot.flag': 'Прапор',
      'slot.helm': 'Штурвал', 'slot.compass': 'Компас', 'slot.keg': 'Пороховий бочонок', 'slot.lantern': 'Капелюх капітана',
      'st.atk': 'АТК', 'st.hp': 'ОЗ', 'st.def': 'ЗАХ', 'st.spd': 'ШВД',
      'af.crit': 'Шанс крита', 'af.critdmg': 'Шкода крита', 'af.dodge': 'Ухилення', 'af.counter': 'Контратака', 'af.vamp': 'Вампіризм', 'af.gold': 'Більше золота',
      'rank.cabin': 'Юнга', 'rank.sailor': 'Матрос', 'rank.gunner': 'Канонір', 'rank.bosun': 'Боцман', 'rank.navigator': 'Штурман', 'rank.quarter': 'Квартирмейстер',
      'rank.mate': 'Старпом', 'rank.captain': 'Капітан', 'rank.commodore': 'Коммодор', 'rank.admiral': 'Адмірал', 'rank.lord': 'Володар морів', 'rank.legend': 'Легенда морів',
      'hud.voyage': 'Рейс', 'hud.round': 'Раунд', 'hud.battle': 'Битва', 'hud.boss': 'БОС', 'hud.cp': 'Сила', 'hud.lvl': 'Рів.', 'hud.max': 'МАКС',
      'chest.open': 'Торкнись, щоб відкрити', 'chest.auto': 'АВТО', 'chest.stop': 'СТОП', 'chest.title': 'Скриня', 'chest.lv': 'Скриня рів.', 'chest.lvl': 'Рівень {n}', 'chest.upg': 'Покращити', 'chest.nokeys': 'Ключі закінчились! Перемагай монстрів і забирай офлайн-дохід.',
      'chest.upgrading': 'Покращення', 'chest.ready': 'Покращення готове!', 'up.ready': 'Готово!',
      'cmp.equipped': 'Одягнено', 'cmp.cur': 'Поточне', 'cmp.new': 'НОВЕ', 'cmp.off': 'ЗНЯТО', 'cmp.askT': 'Точно продати?', 'cmp.askTx': 'Цей предмет посилить корабель (+{n} сили). Все одно продати?', 'cmp.sell': 'ПРОДАТИ', 'cmp.equip': 'СПОРЯДИТИ', 'cmp.swap': 'ЗАМІНИТИ', 'cmp.power': 'Сила', 'cmp.empty': 'Порожній слот', 'cmp.sellFor': 'Продати за',
      'up.title': 'Покращення скрині', 'up.part': 'Внесок {a} з {b}', 'up.btn': 'ПОКРАЩИТИ', 'up.need': 'Бракує {n} золота', 'up.hint': 'Чим вищий рівень скрині, тим більший шанс рідкісного спорядження.',
      'up.time': 'Час покращення', 'up.finish': 'Завершити', 'up.locked': 'Звання: {r}', 'up.busy': 'Покращення до рів. {n}',
      'vault.title': 'Офлайн-дохід', 'vault.time': 'Час збирання', 'vault.max': 'макс. {t}', 'vault.now': 'Поточна нагорода', 'vault.claim': 'ЗІБРАТИ', 'vault.claim2': '×2', 'vault.close': 'Торкнись будь-де, щоб закрити', 'vault.got': 'Отримано!',
      'vault.btn': 'Дохід', 'vault.rateG': '/с', 'vault.rateK': '/хв',
      'auto.title': 'Автовідкриття', 'auto.sub': 'Автопродаж непотрібного спорядження', 'auto.keep': 'Залишити', 'auto.filter': 'Лише сильніші', 'auto.equipUp': 'Одягати сильніше спорядження меншої рідкості', 'auto.noteSell': 'Усе спорядження невідмічених рідкостей продається за золото й досвід.', 'auto.batch': 'Скринь за одне відкриття', 'auto.batchLock': 'Після досягнення рівня скрині {n}', 'auto.note': 'Сильніше спорядження інших рідкостей одягається саме, решта продається за золото й досвід.', 'auto.start': 'Старт', 'auto.on': 'Так', 'auto.off': 'Ні',
      'rank.title': 'Звання', 'rank.lv': 'Рів. {a} (макс. {b})', 'rank.reqLvl': 'Заповни рівень {n} до кінця', 'rank.reqStage': 'Виграти бій {s}', 'rank.reqChest': 'Рівень скрині {n}', 'rank.btn': 'ПІДВИЩИТИ', 'rank.hint': 'Виконай усі завдання, щоб отримати підвищення! Торкнись виконаного завдання, щоб забрати нагороду.', 'rank.top': 'Найвище звання!',
      'rank.unlocks': 'Відкриває', 'rank.go': 'Підвищ звання!', 'rank.capHit': 'Досягнуто межі рівня: підвищ звання!',
      'shop.title': 'Крамниця', 'shop.secFree': 'Безкоштовно', 'shop.secKeys': 'Ключі', 'shop.secGold': 'Монети', 'shop.secTickets': 'Квитки полювань', 'shop.free': 'ЗАБРАТИ', 'shop.freeDone': 'Завтра', 'shop.n.keys1': 'Жменя ключів', 'shop.n.keys2': 'В\'язка ключів', 'shop.n.keys3': 'Купа ключів', 'shop.n.keys4': 'Мішок ключів', 'shop.n.keys5': 'Скриня ключів', 'shop.n.gold1': 'Жменя монет', 'shop.n.gold2': 'Купа монет', 'shop.n.gold3': 'Гора монет', 'shop.n.gold4': 'Мішок монет', 'shop.n.gold5': 'Скриня монет', 'shop.best': 'Вигідно', 'shop.tk.gold': 'Ключ-кракен', 'shop.tk.pearl': 'Водолазний шолом', 'shop.tk.medal': 'Ліхтар душ', 'shop.lockLvl': 'З {n} рів.', 'shop.locked': 'Відкриється з {n} рівня', 'shop.gift': 'Щоденний подарунок', 'shop.limitNote': 'На деякі покупки діє <b>денний ліміт</b>!', 'shop.tabRes': 'Ресурси', 'shop.tabOffers': 'Пропозиції', 'shop.tabDaily': 'Щоденно', 'shop.limit': 'Денний ліміт: {n}', 'shop.soon': 'Особливі пропозиції незабаром!', 'shop.coins': 'Монети', 'shop.keys': 'Ключі', 'shop.hunt': 'Ключ полювання', 'shop.noGems': 'Не вистачає самоцвітів', 'shop.bought': 'Придбано!', 'shop.sold': 'На сьогодні все', 'shop.lock': 'Пройди бій 1-10, щоб відкрити Крамницю', 'login.title': 'Щоденні нагороди', 'login.sub': 'Заходь щодня й отримуй новий подарунок!', 'login.day': 'День {n}', 'login.next': 'Наступна нагорода через {t}', 'map.tab': 'Карта', 'ar.tab': 'Арена', 'ar.busy': 'Зачекай, поки закінчиться цей бій', 'ar.duelLock': 'Йде бій на арені…', 'set.gfx': 'Висока графіка', 'set.gfxAuto': 'Графіку знижено для плавної гри (можна змінити в Налаштуваннях)', 'sp.amtTitle': 'Скільки вкласти?', 'sp.apply': 'Застосувати', 'sp.amtMax': 'МАКС', 'sp.amtStars': '+{n} ★', 'sp.amtPart': '{a}/{b} до наступної ★', 'hunt.hint': 'Підказка', 'hunt.info.gold': 'Потопи боса полювання за 30 секунд!\nКожна перемога відкриває наступний етап і дає золото, кристали й ключі. Спроба витрачається лише на перемогу, пройдені етапи можна зачистити одразу.', 'hunt.info.pearl': 'Пробийся крізь хвилі рифових монстрів, а потім подолай гігантську мушлю. Таймера тут немає: головне — не дай кораблю потонути!\nДає Морські перлини для Русалки.', 'hunt.info.medal': 'Капітан-привид ніколи не гине і не атакує у відповідь. Бий його щосили 30 секунд: кожна зламана смуга здоров\'я дає більше Піратських жетонів для Капелюха.', 'patch.gift': 'Подарунок за гру до цього оновлення', 'patch.giftFor': 'Дякуємо, що грали до v{v}!', 'hunt.lock': 'Йде полювання…', 'ar.seasonGot': 'За {n} місце в сезоні арени', 'ar.seasonEnds': 'До кінця сезону', 'ar.pick': 'Вибір суперника', 'ar.noRr': 'Оновлення на сьогодні скінчились', 'ar.title': 'Арена', 'ar.lock': 'Пройди бій {s}, щоб відкрити Арену', 'ar.pts': 'очок', 'ar.place': 'місце', 'ar.ends': 'Сезон закінчиться через {t}', 'ar.dh': '{d} д {h} год', 'ar.hm': '{h} год {m} хв', 'ar.m': '{m} хв', 'ar.fight': 'Бій', 'ar.refresh': 'Нові суперники', 'ar.board': 'Таблиця', 'ar.rewards': 'Нагороди', 'ar.note': 'Кожен бій коштує квиток. 3 безкоштовні квитки на день, невикористані згорають опівночі.', 'ar.noTk': 'Квитки скінчились: нові завтра (або в Крамниці)', 'ar.rwNote': 'Видаються в кінці сезону (о 00:00 за Грінвічем) за твоє місце в лізі', 'ar.winRw': 'За кожну перемогу: +{k} ключів і +{g} золота', 'ar.round': 'Раунд {n}/{m}', 'ar.skip': 'Пропустити', 'ar.miss': 'Промах', 'ar.win': 'Перемога!', 'ar.lose': 'Поразка', 'ar.draw': 'Нічия', 'ar.ok': 'Гаразд', 'ar.seasonEnd': 'Сезон арени завершено: твоє місце #{n}!', 'fr.lockA': 'Топ-10 у сезоні Арени', 'shop.n.arena1': 'Квиток арени', 'up.skip': '−1 год', 'tut.avatar': 'Торкнись аватарки, щоб змінити її!', 'reg.1': 'Тихі острови', 'reg.2': 'Гарматна бухта', 'reg.3': 'Скеля Черепа', 'reg.4': 'Риф Сирен', 'reg.5': 'Протока контрабандистів', 'reg.6': 'Глибини Кракена', 'reg.7': 'Туманні мілини', 'reg.8': 'Штормове море', 'reg.9': 'Вогняні острови', 'reg.10': 'Крижані Ікла', 'reg.11': 'Скарбниця Легенд', 'map.stats': 'Бонуси карти', 'map.statsBtn': 'Бонуси', 'map.nodes': 'Відкрито вузлів: {a}/{b}', 'map.treasures': 'Скарби', 'mbn.gold': 'Золото', 'mbn.sell': 'Ціна продажу', 'mbn.keys': 'Ключі', 'mbn.chestT': 'Покращення скрині', 'mbn.vaultH': 'Офлайн-скарб', 'mbn.h': 'год', 'tut.map': 'Карта скарбів відкрита: покращення назавжди!', 'map.title': 'Карта скарбів', 'map.lock': 'Пройди бій {s}, щоб відкрити Карту', 'map.next': 'Далі', 'map.treasure': 'Скарб!', 'map.needLvl': 'Рівень капітана {n}', 'map.needRank': 'Звання «{r}»', 'map.done': 'Уся карта твоя, капітане!', 'mb.crit': 'шанс криту', 'mb.gold': 'золота', 'mb.sell': 'ціна продажу', 'mb.keys': 'ключів', 'mb.chestT': 'швидше покращення скрині', 'mb.vaultH': '+{n} год офлайн-скарбу', 'news.title': 'Що нового у v{v}', 'news.ok': 'В дорогу!', 'news.1': 'Перероблено баланс: прогрес гри став швидшим', 'news.2': 'Більший офлайн-скарб', 'news.3': 'Зручніше вкладати в Русалку й Капелюх', 'news.4': 'Підказки в полюваннях', 'news.5': 'Подарунок для наших гравців', 'news.6': 'Виправлено помилки', 'login.got': 'Отримано', 'login.today': 'Сьогодні', 'login.big': 'Велика нагорода', 'login.frame': 'Рамка', 'fr.lock': '7-й день щоденних нагород', 'fr.0': 'Звичайна', 'fr.1': 'Мотузяна', 'fr.2': 'Срібна', 'fr.3': 'Золота', 'fr.4': 'Рубінова', 'fr.5': 'Морський кришталь', 'login.claim': 'ЗАБРАТИ', 'login.done': 'Повертайся завтра!', 'tab.shopName': 'Крамниця', 'q.title': 'Завдання', 'q.claim': 'ЗАБРАТИ', 'q.open': 'Відкрий скрині: {n}', 'q.equip': 'Заповни слоти: {n}', 'q.lvl': 'Досягни рівня {n}', 'q.stage': 'Виграй бій {s}', 'q.sell': 'Продай предмети: {n}', 'q.chest': 'Скриня рів. {n}', 'q.kills': 'Перемож монстрів: {n}', 'q.rank': 'Звання: {r}', 'q.hunt': 'Пройди полювання: етап {s}',
      'tab.arena': 'Арена', 'tab.raids': 'Рейди', 'tab.hunts': 'Полювання', 'hunt.title': 'Полювання', 'hunt.name1': 'Полювання за скарбами', 'hunt.stage': 'Етап {s}', 'hunt.diff': 'Складність', 'hunt.reward': 'Нагорода', 'hunt.enter': 'Увійти', 'hunt.sweep': 'Автопроходження', 'hunt.soon': 'Нові полювання незабаром!', 'hunt.noTries': 'Спроби закінчились: оновляться завтра', 'hunt.win': 'Звіра вполювано!', 'hunt.fail': 'Час вийшов!', 'hunt.name2': 'Перлинна безодня', 'hunt.name3': 'Корабельне кладовище', 'hunt.wave': 'Хвиля {n}/{m}', 'hunt.bossWave': 'Бос!', 'hunt.bars': 'Пробито порогів: {n}', 'hunt.record': 'Рекорд: {n} порогів', 'hunt.tierHint': 'Бий привида 30 секунд: кожен пробитий поріг ОЗ дає більше нагороди', 'hunt.hordeHint': 'Здолай хвилі монстрів і боса. Без обмеження часу!', 'hunt.lockLvl': 'Відкривається з {n} рівня', 'mat.pearl': 'Морські перлини', 'mat.medal': 'Піратські жетони', 'sp.fig': 'Носова фігура', 'sp.cap': 'Капелюх капітана', 'sp.view': 'Перегляд', 'hud.rematch': 'Реванш {s}', 'toast.retreat': 'Заважко! Корабель відступає, щоб посилитись', 'slot.up': 'Посилення слота: рів. {n}', 'slot.upBonus': '+{p}% до предмета', 'slot.noGold': 'Не вистачає золота', 'sp.now': 'Твій', 'sp.lock': '{s}: відкриється з {n} рівня', 'sp.feed': 'Вкласти', 'sp.feedAll': 'Вкласти все', 'sp.up': 'Покращити', 'sp.max': 'Максимальний рівень', 'sp.stars': 'Зірки', 'sp.lv': 'Рівень {n}', 'sp.perk.dodge': 'Ухилення', 'sp.perk.crit': 'Шанс криту', 'sp.perkNext': 'Зросте на {n} рівні', 'sp.noMat': 'Не вистачає: здобудь їх у полюванні «{h}»', 'sp.unlocked': '{s}: відкрито!', 'sp.bonus': 'Бонус',  'hunt.quit': 'Відступити', 'hunt.quitDone': 'Відступ',  'hunt.hud': 'Полювання', 'hunt.lockTab': 'Пройди бій 1-3, щоб відкрити Полювання', 'auto.lock': 'АВТО відкривається на {n} рівні скрині', 'tab.fleet': 'Флот', 'tab.shop': 'Крамниця', 'tab.locked': 'Поки закрито: з\'явиться в наступних оновленнях!',
      'gift.title': 'Безкоштовні подарунки', 'gift.keys': '+{n} ключів', 'gift.keysDesc': 'Скриня з ключами, безкоштовно кілька разів на день.', 'gift.boost': '2× ключі', 'gift.boostDesc': 'Подвійний дроп ключів на 10 хвилин.',
      'gift.watch': 'Дивитись', 'gift.in': 'за {t}', 'gift.active': 'Діє {t}', 'gift.fail': 'Зараз немає відео. Спробуй пізніше.', 'gift.reward': 'Нагороду отримано!', 'gift.btn': 'Подарунки',
      'toast.defeat': 'Корабель затонув! Відкривай скрині й покращуй спорядження.', 'toast.clear': 'Бій виграно!', 'toast.lvl': 'Новий рівень! Рів. {n}', 'toast.upgrade': 'Краще спорядження:', 'toast.keys': '+{n} ключів', 'toast.sold': 'Продано: +{g} золота, +{x} досвіду',
      'toast.chestDone': 'Скриню покращено до рів. {n}!', 'toast.rank': 'Нове звання: {r}!', 'toast.quest': 'Завдання виконано!', 'toast.autoStop': 'АВТО зупинено: {name}', 'toast.cap': 'Межа рівня! Підвищ звання, щоб рости далі.',
      'set.title': 'Налаштування', 'set.reset': 'Скинути прогрес', 'set.resetQ': 'Скинути весь прогрес?', 'set.resetTxt': 'Зникнуть рівень, спорядження, золото, самоцвіти, ключі, рівень скрині, звання й рейс. Це не можна скасувати.', 'set.resetYes': 'Скинути', 'set.cancel': 'Скасувати', 'set.resetDone': 'Прогрес скинуто. Починається новий рейс!', 'prof.title': 'Профіль', 'prof.tab': 'Профіль', 'prof.name': 'Ім\'я:', 'prof.change': 'Змінити', 'prof.pick': 'Вибрати', 'prof.avatars': 'Аватар', 'prof.frames': 'Рамка', 'prof.soon': 'Рамки з\'являться згодом', 'prof.locked': 'Скоро', 'prof.namePrompt': 'Ім\'я капітана (2–16 символів)', 'prof.copied': 'ID скопійовано', 'hud.name': 'Капітан', 'set.lang': 'Мова', 'set.sound': 'Звук', 'set.on': 'Увімк.', 'set.off': 'Вимк.',
      'diff.easy': 'Легко', 'diff.normal': 'Нормально', 'diff.hard': 'Важко', 'diff.impossible': 'Неможливо', 'diff.hell': 'Пекло',
      'loc.shallows': 'Сонячна мілина', 'loc.reef': 'Кораловий риф', 'loc.mist': 'Туманна протока', 'loc.storm': 'Штормове море', 'loc.ghost': 'Примарні води', 'loc.frost': 'Крижана північ', 'loc.volcano': 'Вулканічні острови', 'loc.sunken': 'Затонуле місто', 'loc.abyss': 'Безодня', 'loc.lair': 'Лігво кракена',
      'toast.diff': 'Нова складність: {d}!',
      'set.music': 'Музика', 'set.vib': 'Вібрація', 'stats.title': 'Характеристики', 'stats.btn': 'Стати', 'stats.aspd': 'Залпів за секунду', 'stats.red': 'Зниження шкоди', 'stats.rank': 'Бонус звання', 'stats.main': 'Основні', 'stats.extra': 'Особливі',
      'tut.open': 'Торкнись скрині, щоб відкрити!', 'tut.rank': 'Можна підвищити звання!', 'auto.needOne': 'Вибери хоча б одну рідкість', 'tut.auto': 'АВТО сам відкриває скрині й одягає краще спорядження!', 'tut.up': 'Покращ скриню для рідкісного спорядження!',
      'item.lv': 'Рів. {n}', 'time.h': 'г', 'time.m': 'хв', 'time.s': 'с',
    },
  };
  D.lang = 'en';
  D.setLang = (l) => { D.lang = D.I18N[l] ? l : 'en'; };
  D.t = (key, vars) => {
    const ek = D.EVENT && D.EVENT.id !== 'night' ? key + '@' + D.EVENT.id : null;   // an event's own wording ("cookies" instead of "candy") when it has one
    let s = (ek && ((D.I18N[D.lang] && D.I18N[D.lang][ek]) || D.I18N.en[ek])) || (D.I18N[D.lang] && D.I18N[D.lang][key]) || D.I18N.en[key] || key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  };
  D.tierName = (tier) => D.t('tier.' + tier);
  D.rankName = (r) => D.t('rank.' + D.RANKS[Math.min(r, D.RANKS.length - 1)].id);
  D.itemName = (it) => (it.s ? '★'.repeat(it.s) + ' ' : '') + D.t('tier.' + it.tier) + ' ' + D.t('slot.' + D.SLOTS[it.slot].id);   // ★ from a prestige chest
  D.durText = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h > 0 ? h + D.t('time.h') + ' ' + m + D.t('time.m') : m > 0 ? m + D.t('time.m') : s + D.t('time.s'); };
  D.questText = (q) => { const [k, n] = q; return D.t('q.' + k, { n, s: D.stageName(Math.max(0, n - 1)).replace('-', '\u2011'), r: k === 'rank' ? D.rankName(n) : '' }); };

  root.DATA = D;
  if (typeof module !== 'undefined') module.exports = D;
  // the running event, by the date (after everything it touches is defined)
  { let q = null; try { if (typeof location !== 'undefined' && !(typeof window !== 'undefined' && window.__STATIC__)) q = new URLSearchParams(location.search).get('ev'); } catch (e) {}
    let force = null; try { if (typeof window !== 'undefined' && !window.__CG_BUILD__ && window.localStorage) force = localStorage.getItem('cc_ev'); } catch (e) {}   // the cheat menu's event switch (never on CrazyGames)
    if (force && D.EVDEFS[force]) { const E = D.EVDEFS[force], t = Date.now(); E.start = t - 864e5; E.end = t + 14 * 864e5; for (const c of D.EVENTS) if (c.id === force) { c.start = E.start; c.end = E.end; } }   // a forced event runs now, for two weeks
    D.useEvent(force && D.EVDEFS[force] ? force : q && D.EVDEFS[q] ? q : D.pickEvent(Date.now()));
    let isle = null; try { if (typeof window !== 'undefined' && !window.__CG_BUILD__) isle = (window.localStorage && localStorage.getItem('cc_isle')) || (/[?&]isle=1/.test(location.search) && !window.__STATIC__ ? '1' : null); } catch (e) {}
    if (isle === '1') { const t = Date.now(); D.ISLE.start = t - 864e5 * 2.5; D.ISLE.end = t + 864e5 * 4.5; } }   // the cheat menu / ?isle=1: the Isle in the Mist runs now (day 3 of 7)
})(typeof window !== 'undefined' ? window : globalThis);
