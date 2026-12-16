// live/icons.js — every UI picture as hand-made SVG (no emoji): currency, gear items, chest, avatar, rank emblems, menu / stat / button icons.
// Each icon is its own SVG document used through a cached data: URL, so gradient ids never collide.
//   ICONS.url(name) -> data URL      ICONS.img(name, cls) -> <img>      ICONS.rank(i) -> data URL of a rank emblem
// Item icons are named after the slot ids in data.js (item_cannon ...). Real PNG art dropped into art/gen/ overrides an icon of the
// same asset name (see ARTREAL in index.html / ui.js).
(function () {
  'use strict';
  const OL = '#10243a';
  const S = {};
  const svg = (vb, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><defs>${defs}</defs>${body}</svg>`;
  const lg = (id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;
  const rg = (id, stops, cx = 0.5, cy = 0.4, r = 0.65) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</radialGradient>`;
  const st = (w) => `stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const GOLD = lg('gold', [[0, '#fff1a0'], [0.45, '#ffc93c'], [1, '#d07c06']]);
  const STEEL = lg('steel', [[0, '#e2ebf5'], [0.5, '#9aaabd'], [1, '#56657a']]);
  const WOOD = lg('wood', [[0, '#d99856'], [0.55, '#a8662f'], [1, '#6e3b17']]);
  const GLOSS = (cx, cy, rx, ry, rot = -25, a = 0.55) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" opacity="${a}" transform="rotate(${rot} ${cx} ${cy})"/>`;
  const star5 = (cx, cy, R, r) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + Math.cos(a) * q).toFixed(2) + ' ' + (cy + Math.sin(a) * q).toFixed(2); } return d + 'Z'; };
  const spark = (cx, cy, r, fill = '#fff') => `<path d="M${cx} ${cy - r} Q${cx + r * 0.18} ${cy - r * 0.18} ${cx + r} ${cy} Q${cx + r * 0.18} ${cy + r * 0.18} ${cx} ${cy + r} Q${cx - r * 0.18} ${cy + r * 0.18} ${cx - r} ${cy} Q${cx - r * 0.18} ${cy - r * 0.18} ${cx} ${cy - r}Z" fill="${fill}"/>`;

  // ================================================================ currency
  S.coin = svg('0 0 64 64', GOLD + lg('rim', [[0, '#ffd84a'], [1, '#a85a00']]),
    `<circle cx="32" cy="35" r="26" fill="#9a5000" ${st(3)}/><circle cx="32" cy="31" r="26" fill="url(#rim)" ${st(3)}/>
     <circle cx="32" cy="31" r="19" fill="url(#gold)" stroke="#c27406" stroke-width="2.5"/>
     <path d="${star5(32, 31.5, 11, 4.8)}" fill="#ffe680" stroke="#c27406" stroke-width="2" stroke-linejoin="round"/>
     ${GLOSS(22, 19, 8, 4)}${spark(48, 14, 5)}`);
  S.gem = svg('0 0 64 64', '',
    `<path d="M10 24 L20 10 H44 L54 24 L32 56 Z" fill="#1f6fe0" ${st(3)}/>
     <path d="M20 10 L26 24 H38 L44 10 Z" fill="#a9e6ff"/><path d="M10 24 L20 10 L26 24 Z" fill="#62c0ff"/><path d="M44 10 L54 24 H38 Z" fill="#3f9cff"/>
     <path d="M10 24 H26 L32 56 Z" fill="#2b86f0"/><path d="M26 24 H38 L32 56 Z" fill="#5cb6ff"/><path d="M38 24 H54 L32 56 Z" fill="#1658c2"/>
     <path d="M10 24 H54 M20 10 L26 24 L32 56 L38 24 L44 10" fill="none" stroke="${OL}" stroke-width="1.6" stroke-opacity=".55" stroke-linejoin="round"/>
     <path d="M10 24 L20 10 H44 L54 24 L32 56 Z" fill="none" ${st(3)}/>
     <path d="M15 23 L21 14 H28 L24 23Z" fill="#fff" opacity=".55"/>${spark(50, 12, 6)}${spark(14, 40, 3.5)}`);
  S.key = svg('0 0 64 64', GOLD + lg('kd', [[0, '#ffd34a'], [1, '#b56a00']]),
    `<g transform="rotate(-42 32 32)">
      <rect x="28.5" y="27" width="8" height="33" rx="3.5" fill="url(#kd)" ${st(3)}/>
      <path d="M36 44 H45 V50 H36 Z M36 53 H42 V58 H36 Z" fill="url(#kd)" ${st(2.6)}/>
      <path fill-rule="evenodd" d="M20.5 16.5 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0 Z M27 16.5 a5.5 5.5 0 1 0 11 0 a5.5 5.5 0 1 0 -11 0 Z" fill="url(#gold)" ${st(3)}/>
      <rect x="25" y="26" width="15" height="5" rx="2.5" fill="#e8a316" ${st(2.4)}/>
      <path d="M24 10 Q28 6 33 6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75"/>
     </g>${spark(52, 14, 5.5)}`);
  S.xp = svg('0 0 64 64', lg('xb', [[0, '#7fd6ff'], [1, '#1f7ad6']]),
    `<path d="${star5(32, 33, 27, 15)}" fill="url(#xb)" ${st(3)}/>
     <text x="32" y="40" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="16" fill="#fff" stroke="${OL}" stroke-width="3" paint-order="stroke">XP</text>`);

  // ================================================================ chest (closed / open)
  const chestBody = (dy) => `
     <rect x="14" y="${70 + dy}" width="172" height="88" rx="14" fill="url(#cw)" ${st(4)}/>
     <path d="M16 ${118 + dy} H184" stroke="#6b3713" stroke-width="3" opacity=".6"/>
     ${[52, 76, 124, 148].map((x) => `<path d="M${x} ${74 + dy} V${154 + dy}" stroke="#6b3713" stroke-width="2.5" opacity=".55"/>`).join('')}
     <rect x="38" y="${68 + dy}" width="20" height="92" rx="4" fill="url(#gold)" ${st(3)}/><rect x="142" y="${68 + dy}" width="20" height="92" rx="4" fill="url(#gold)" ${st(3)}/>
     <rect x="80" y="${78 + dy}" width="40" height="46" rx="9" fill="url(#gold)" ${st(3.5)}/>
     <circle cx="100" cy="${96 + dy}" r="6" fill="${OL}"/><path d="M97 ${99 + dy} L95.5 ${112 + dy} H104.5 L103 ${99 + dy}Z" fill="${OL}"/>
     ${[[26, 84], [174, 84], [26, 146], [174, 146]].map(([x, y]) => `<circle cx="${x}" cy="${y + dy}" r="4.5" fill="#ffd34a" ${st(2)}/>`).join('')}
     ${GLOSS(64, 84 + dy, 22, 5, 0, 0.3)}`;
  const CHDEF = GOLD + lg('cw', [[0, '#c98447'], [1, '#7a421c']]) + lg('cl', [[0, '#e3a462'], [1, '#9a5a26']]);
  S.chest_closed = svg('0 0 200 170', CHDEF,
    `<ellipse cx="100" cy="160" rx="84" ry="8" fill="#000" opacity=".22"/>
     <path d="M10 76 Q12 20 100 16 Q188 20 190 76 Z" fill="url(#cl)" ${st(4)}/>
     <path d="M26 48 Q100 30 174 48" fill="none" stroke="#7a421c" stroke-width="3" opacity=".5"/>
     <path d="M36 74 Q38 26 48 21 H58 Q50 28 58 74 Z M142 74 Q150 28 142 21 H152 Q162 26 164 74 Z" fill="url(#gold)" ${st(3)}/>
     <rect x="6" y="66" width="188" height="14" rx="6" fill="url(#gold)" ${st(3.5)}/>
     ${GLOSS(70, 34, 30, 7, -6, 0.35)}${chestBody(0)}`);
  S.chest_open = svg('0 0 200 196', CHDEF + rg('glow', [[0, '#fff6c0', 0.95], [0.5, '#ffd34a', 0.5], [1, '#ffb000', 0]], 0.5, 0.55, 0.5),
    `<ellipse cx="100" cy="72" rx="98" ry="70" fill="url(#glow)"/>
     <path d="M20 84 L34 14 H166 L180 84 Z" fill="#7a421c" ${st(4)}/><path d="M32 78 L43 24 H157 L168 78 Z" fill="#4a2410"/>
     <path d="M46 30 H56 L50 78 H40Z M144 30 H154 L160 78 H150Z" fill="url(#gold)" ${st(2.5)}/>
     ${[[56, 80], [78, 70], [100, 64], [122, 70], [144, 80], [88, 78], [112, 78], [66, 86], [134, 86]].map(([x, y]) => `<circle cx="${x}" cy="${y + 8}" r="13" fill="url(#gold)" ${st(2.5)}/><circle cx="${x - 3}" cy="${y + 5}" r="4" fill="#fff6c0"/>`).join('')}
     <path d="M84 70 L92 60 H104 L112 70 L98 86Z" fill="#3d9bff" ${st(2.5)}/>
     ${chestBody(26)}${spark(36, 40, 7)}${spark(168, 34, 6)}${spark(118, 30, 5)}`);

  // ================================================================ gear items (128 x 128)
  const I = (id, defs, body) => { S['item_' + id] = svg('0 0 128 128', defs, body); };
  I('cannon', STEEL + WOOD + GOLD + lg('br', [[0, '#7a8ca3'], [0.5, '#3e4d63'], [1, '#222c3b']]),
    `<g transform="rotate(-26 64 62)">
       <rect x="16" y="46" width="88" height="30" rx="14" fill="url(#br)" ${st(4)}/>
       <rect x="40" y="43" width="9" height="36" rx="3.5" fill="url(#steel)" ${st(3)}/><rect x="72" y="44" width="8" height="34" rx="3.5" fill="url(#steel)" ${st(3)}/>
       <rect x="96" y="40" width="18" height="42" rx="7" fill="url(#steel)" ${st(4)}/><ellipse cx="111" cy="61" rx="3.5" ry="11" fill="${OL}"/>
       <circle cx="16" cy="61" r="8" fill="url(#steel)" ${st(3.5)}/>
       <path d="M26 53 H92" stroke="#fff" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/>
     </g>
     <path d="M18 96 L58 80 L100 94 L96 110 L24 112 Z" fill="url(#wood)" ${st(4)}/>
     <circle cx="38" cy="106" r="15" fill="url(#wood)" ${st(4)}/><circle cx="38" cy="106" r="5" fill="url(#gold)" ${st(2.5)}/>
     <circle cx="84" cy="106" r="15" fill="url(#wood)" ${st(4)}/><circle cx="84" cy="106" r="5" fill="url(#gold)" ${st(2.5)}/>
     <path d="M14 70 Q8 62 12 54" fill="none" stroke="#ff9a2e" stroke-width="3" stroke-linecap="round"/>${spark(12, 51, 6, '#ffe066')}`);
  I('sails', WOOD + lg('sl', [[0, '#fffaf0'], [1, '#e2cc98']]),
    `<rect x="59" y="6" width="10" height="116" rx="4" fill="url(#wood)" ${st(3.5)}/>
     <path d="M64 6 L94 13 L64 20Z" fill="#e5483f" ${st(3)}/>
     <path d="M20 30 H108 Q114 48 104 66 H24 Q14 48 20 30 Z" fill="url(#sl)" ${st(4)}/>
     <path d="M18.5 41 H109.5 Q111.5 46 111 52 H17 Q16.5 46 18.5 41Z" fill="#e5483f" stroke="${OL}" stroke-width="2"/>
     <path d="M28 78 H100 Q106 96 98 112 H30 Q22 96 28 78 Z" fill="url(#sl)" ${st(4)}/>
     <path d="M25.5 89 H102.5 Q104 94 103.5 99 H24.5 Q24 94 25.5 89Z" fill="#e5483f" stroke="${OL}" stroke-width="2"/>
     <rect x="14" y="24" width="100" height="9" rx="4.5" fill="url(#wood)" ${st(3.5)}/><rect x="22" y="72" width="84" height="9" rx="4.5" fill="url(#wood)" ${st(3.5)}/>
     ${GLOSS(40, 40, 12, 4, 0, 0.5)}`);
  I('hull', WOOD + GOLD + lg('hl', [[0, '#c98447'], [1, '#6e3b17']]),
    `<rect x="60" y="10" width="8" height="44" rx="3" fill="url(#wood)" ${st(3)}/><path d="M68 12 L98 20 L68 30Z" fill="#e5483f" ${st(3)}/>
     <path d="M8 58 H120 L106 96 Q100 110 86 112 H42 Q28 110 22 96 Z" fill="url(#hl)" ${st(4)}/>
     <path d="M16 90 H112 L106 96 Q100 110 86 112 H42 Q28 110 22 96Z" fill="#2f8d8a" ${st(3)}/>
     <rect x="4" y="50" width="120" height="13" rx="6.5" fill="url(#wood)" ${st(3.5)}/>
     ${[40, 64, 88].map((x) => `<circle cx="${x}" cy="76" r="7.5" fill="#2a1a12" stroke="url(#gold)" stroke-width="3"/>`).join('')}
     <path d="M14 68 H114" stroke="#ffd34a" stroke-width="3"/>${GLOSS(40, 55, 20, 3, 0, 0.45)}`);
  I('plating', STEEL + lg('pd', [[0, '#8fa1b8'], [1, '#3f4d62']]),
    `<path d="M64 8 L110 22 V62 Q110 100 64 120 Q18 100 18 62 V22 Z" fill="url(#steel)" ${st(4)}/>
     <path d="M64 20 L98 30 V62 Q98 92 64 108 Q30 92 30 62 V30 Z" fill="url(#pd)" stroke="${OL}" stroke-width="2.5"/>
     <path d="M57 20 H71 V106 H57 Z M30 54 H98 V68 H30 Z" fill="url(#steel)" stroke="${OL}" stroke-width="2.5"/>
     ${[[24, 28], [104, 28], [24, 66], [104, 66], [64, 114]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#e2ebf5" ${st(2)}/>`).join('')}
     ${GLOSS(44, 34, 14, 6)}`);
  I('figurehead', GOLD + WOOD + lg('hair', [[0, '#3fd0c8'], [1, '#13777a']]) + rg('skin', [[0, '#ffe2c4'], [1, '#e9a777']]),
    `<path d="M26 120 Q30 90 64 86 Q98 90 102 120 Z" fill="url(#wood)" ${st(4)}/>
     <path d="M40 104 Q64 94 88 104" fill="none" stroke="url(#gold)" stroke-width="5"/>
     <path d="M30 58 Q26 24 64 18 Q102 24 98 58 Q104 82 88 96 Q90 70 84 60 Q64 66 44 60 Q38 70 40 96 Q24 82 30 58Z" fill="url(#hair)" ${st(4)}/>
     <circle cx="64" cy="58" r="23" fill="url(#skin)" ${st(4)}/>
     <path d="M53 58 Q57 62 61 58 M67 58 Q71 62 75 58" fill="none" stroke="${OL}" stroke-width="2.6" stroke-linecap="round"/>
     <path d="M58 70 Q64 75 70 70" fill="none" stroke="#b5463a" stroke-width="2.6" stroke-linecap="round"/>
     <circle cx="50" cy="66" r="4" fill="#ff8fa0" opacity=".6"/><circle cx="78" cy="66" r="4" fill="#ff8fa0" opacity=".6"/>
     <path d="M44 34 L50 18 L57 30 L64 14 L71 30 L78 18 L84 34 Z" fill="url(#gold)" ${st(3)}/><circle cx="64" cy="27" r="3.5" fill="#ff4d5e" ${st(1.5)}/>`);
  I('anchor', STEEL + WOOD,
    `<path d="M22 76 Q26 112 64 114 Q102 112 106 76" fill="none" stroke="${OL}" stroke-width="20" stroke-linecap="round"/>
     <path d="M22 76 Q26 112 64 114 Q102 112 106 76" fill="none" stroke="url(#steel)" stroke-width="12" stroke-linecap="round"/>
     <path d="M8 74 L26 66 L28 88Z M120 74 L102 66 L100 88Z" fill="url(#steel)" ${st(3.5)}/>
     <rect x="57" y="28" width="14" height="86" rx="6" fill="url(#steel)" ${st(4)}/>
     <rect x="32" y="36" width="64" height="12" rx="6" fill="url(#wood)" ${st(3.5)}/>
     <path fill-rule="evenodd" d="M50 20 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0Z M57 20 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0Z" fill="url(#steel)" ${st(3.5)}/>
     <path d="M71 52 Q84 60 70 70 Q56 80 70 90" fill="none" stroke="#c9a46a" stroke-width="5" stroke-linecap="round"/>
     <path d="M71 52 Q84 60 70 70 Q56 80 70 90" fill="none" stroke="${OL}" stroke-width="1.5" stroke-dasharray="3 4"/>
     ${GLOSS(61, 70, 2.5, 20, 0, 0.6)}`);
  I('spyglass', GOLD + lg('lth', [[0, '#7a4a2a'], [1, '#3b2010']]),
    `<g transform="rotate(-38 64 64)">
       <rect x="8" y="56" width="34" height="18" rx="5" fill="url(#gold)" ${st(4)}/>
       <rect x="38" y="52" width="32" height="26" rx="6" fill="url(#lth)" ${st(4)}/>
       <rect x="66" y="47" width="46" height="36" rx="7" fill="url(#gold)" ${st(4)}/>
       <rect x="78" y="45" width="6" height="40" rx="2" fill="#b56a00" stroke="${OL}" stroke-width="2"/>
       <ellipse cx="114" cy="65" rx="6" ry="17" fill="#9fe3ff" ${st(3.5)}/>
       <path d="M14 60 H36 M72 52 H104" stroke="#fff" stroke-opacity=".6" stroke-width="3.5" stroke-linecap="round"/>
     </g>${spark(106, 22, 7)}`);
  I('flag', WOOD + GOLD + lg('fl', [[0, '#2b3646'], [1, '#121a24']]),
    `<rect x="22" y="12" width="9" height="110" rx="4" fill="url(#wood)" ${st(3.5)}/><circle cx="26.5" cy="12" r="7" fill="url(#gold)" ${st(3)}/>
     <path d="M31 18 Q56 8 78 18 T116 20 V70 Q96 60 78 70 T31 66 Z" fill="url(#fl)" ${st(4)}/>
     <circle cx="72" cy="38" r="11" fill="#fff" ${st(2.5)}/><rect x="66" y="44" width="12" height="8" rx="2" fill="#fff" ${st(2.5)}/>
     <circle cx="68" cy="37" r="3" fill="${OL}"/><circle cx="76" cy="37" r="3" fill="${OL}"/>
     <path d="M56 54 L88 64 M88 54 L56 64" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`);
  I('helm', WOOD + GOLD,
    `${Array.from({ length: 8 }, (_, k) => `<g transform="rotate(${k * 45} 64 64)"><path d="M64 64 V12" stroke="${OL}" stroke-width="10" stroke-linecap="round"/><path d="M64 64 V12" stroke="#b5733a" stroke-width="5" stroke-linecap="round"/><rect x="58" y="4" width="12" height="18" rx="6" fill="url(#wood)" ${st(3)}/></g>`).join('')}
     <circle cx="64" cy="64" r="38" fill="none" stroke="${OL}" stroke-width="14"/><circle cx="64" cy="64" r="38" fill="none" stroke="url(#wood)" stroke-width="8"/>
     <circle cx="64" cy="64" r="24" fill="none" stroke="${OL}" stroke-width="8"/><circle cx="64" cy="64" r="24" fill="none" stroke="#c98447" stroke-width="3.5"/>
     <circle cx="64" cy="64" r="11" fill="url(#gold)" ${st(3.5)}/>${GLOSS(52, 36, 12, 3, -35, 0.45)}`);
  I('compass', GOLD + rg('dial', [[0, '#fffdf3'], [1, '#e8dcbc']]),
    `<circle cx="64" cy="66" r="52" fill="url(#gold)" ${st(4)}/><circle cx="64" cy="66" r="40" fill="url(#dial)" ${st(3)}/>
     ${Array.from({ length: 16 }, (_, k) => { const a = k * Math.PI / 8, r1 = k % 4 ? 34 : 30; return `<path d="M${(64 + Math.cos(a) * r1).toFixed(1)} ${(66 + Math.sin(a) * r1).toFixed(1)} L${(64 + Math.cos(a) * 38).toFixed(1)} ${(66 + Math.sin(a) * 38).toFixed(1)}" stroke="${OL}" stroke-width="${k % 4 ? 1.5 : 3}"/>`; }).join('')}
     <path d="M64 34 L72 66 L64 98 L56 66 Z" fill="#c9d6e6" ${st(2.5)}/><path d="M64 34 L72 66 H56 Z" fill="#e5483f" ${st(2.5)}/>
     <circle cx="64" cy="66" r="5.5" fill="url(#gold)" ${st(2.5)}/><rect x="58" y="6" width="12" height="10" rx="4" fill="url(#gold)" ${st(3)}/>
     ${GLOSS(46, 46, 12, 6)}`);
  I('keg', WOOD + lg('hoop', [[0, '#8a9aae'], [1, '#3d4a5e']]),
    `<path d="M30 24 Q20 66 30 108 H98 Q108 66 98 24 Z" fill="url(#wood)" ${st(4)}/>
     ${[44, 64, 84].map((x) => `<path d="M${x} 26 Q${x + (x - 64) * 0.18} 66 ${x} 106" fill="none" stroke="#6e3b17" stroke-width="2.5" opacity=".6"/>`).join('')}
     <path d="M25 42 H103 Q105 48 104 52 H24 Q23 48 25 42Z M24 82 H104 Q105 86 103 92 H25 Q23 86 24 82Z" fill="url(#hoop)" ${st(3)}/>
     <ellipse cx="64" cy="24" rx="34" ry="8" fill="#c98447" ${st(3.5)}/>
     <path d="M70 22 Q86 6 100 12" fill="none" stroke="#3d2a1a" stroke-width="4" stroke-linecap="round"/>
     ${spark(102, 11, 11, '#ffd34a')}${spark(102, 11, 5)}
     <circle cx="64" cy="66" r="10" fill="#fff" ${st(2.5)}/><circle cx="60.5" cy="65" r="2.6" fill="${OL}"/><circle cx="67.5" cy="65" r="2.6" fill="${OL}"/>`);
  I('lantern', lg('met', [[0, '#5b6b80'], [1, '#232d3c']]) + rg('fire', [[0, '#fffbe0'], [0.45, '#ffd34a'], [1, '#ff8a1a']], 0.5, 0.55, 0.6) + rg('halo', [[0, '#ffd34a', 0.55], [1, '#ffd34a', 0]]),
    `<circle cx="64" cy="70" r="56" fill="url(#halo)"/>
     <path fill-rule="evenodd" d="M50 16 a14 12 0 1 1 28 0 a14 12 0 1 1 -28 0Z M56 16 a8 7 0 1 0 16 0 a8 7 0 1 0 -16 0Z" fill="url(#met)" ${st(3)}/>
     <path d="M40 34 L48 22 H80 L88 34 Z" fill="url(#met)" ${st(3.5)}/>
     <rect x="38" y="34" width="52" height="66" rx="10" fill="url(#fire)" ${st(4)}/>
     <path d="M64 52 Q74 66 64 82 Q54 66 64 52Z" fill="#fff6c0" stroke="#ff8a1a" stroke-width="2"/>
     <path d="M40 34 V100 M64 34 V100 M88 34 V100" stroke="url(#met)" stroke-width="6"/><path d="M40 34 V100 M64 34 V100 M88 34 V100" fill="none" stroke="${OL}" stroke-width="2" opacity=".6"/>
     <rect x="32" y="98" width="64" height="14" rx="5" fill="url(#met)" ${st(3.5)}/>`);

  // ================================================================ avatar
  S.avatar = svg('0 0 128 128', lg('sky', [[0, '#a8dcff'], [1, '#e6f6ff']]) + rg('skin', [[0, '#ffe2c4'], [1, '#e9a777']]) + lg('coat', [[0, '#3f8fe6'], [1, '#1f4f9e']]) + GOLD,
    `<circle cx="64" cy="64" r="62" fill="url(#sky)"/>
     <path d="M18 128 Q22 92 64 90 Q106 92 110 128 Z" fill="url(#coat)" ${st(4)}/><path d="M50 92 L64 112 L78 92" fill="none" stroke="url(#gold)" stroke-width="5"/>
     <circle cx="64" cy="66" r="27" fill="url(#skin)" ${st(4)}/>
     <path d="M40 74 Q46 98 64 98 Q82 98 88 74 Q80 86 64 86 Q48 86 40 74Z" fill="#7a3f1d" ${st(3)}/>
     <path d="M52 80 Q64 74 76 80" fill="none" stroke="${OL}" stroke-width="3" stroke-linecap="round"/>
     <circle cx="74" cy="64" r="3.5" fill="${OL}"/>
     <path d="M46 56 H62 V70 Q54 74 46 68Z" fill="#1d2735" ${st(2)}/><path d="M38 52 L92 46" stroke="#1d2735" stroke-width="3"/>
     <path d="M14 46 Q30 14 64 12 Q98 14 114 46 Q90 38 64 40 Q38 38 14 46Z" fill="#26303f" ${st(4)}/>
     <path d="M22 42 Q64 30 106 42" fill="none" stroke="url(#gold)" stroke-width="4"/>
     <circle cx="64" cy="26" r="6.5" fill="#fff" ${st(2)}/><circle cx="62" cy="25" r="1.6" fill="${OL}"/><circle cx="66" cy="25" r="1.6" fill="${OL}"/>`);

  // ================================================================ small UI icons (64 x 64)
  const U = (id, defs, body) => { S[id] = svg('0 0 64 64', defs, body); };
  const cog = (cx, cy, R, r, n) => { let d = ''; for (let i = 0; i < n * 4; i++) { const a = i * Math.PI * 2 / (n * 4) - Math.PI / 2, q = (i % 4 < 2) ? R : r; d += (i ? 'L' : 'M') + (cx + Math.cos(a) * q).toFixed(2) + ' ' + (cy + Math.sin(a) * q).toFixed(2); } return d + 'Z'; };
  U('gear', lg('gw', [[0, '#ffffff'], [1, '#c9d6e6']]), `<path fill-rule="evenodd" d="${cog(32, 32, 26, 20, 8)} M24 32 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0Z" fill="url(#gw)" ${st(3.5)}/>`);
  U('close', '', `<path d="M18 18 L46 46 M46 18 L18 46" stroke="${OL}" stroke-width="13" stroke-linecap="round"/><path d="M18 18 L46 46 M46 18 L18 46" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>`);
  U('lock', GOLD + STEEL,
    `<path d="M20 30 V22 a12 12 0 0 1 24 0 V30" fill="none" stroke="${OL}" stroke-width="10"/><path d="M20 30 V22 a12 12 0 0 1 24 0 V30" fill="none" stroke="url(#steel)" stroke-width="5"/>
     <rect x="12" y="28" width="40" height="30" rx="7" fill="url(#gold)" ${st(3.5)}/><circle cx="32" cy="40" r="4.5" fill="${OL}"/><path d="M30 42 L29 50 H35 L34 42Z" fill="${OL}"/>${GLOSS(22, 34, 6, 2.5, 0, 0.6)}`);
  U('play', '', `<rect x="6" y="12" width="52" height="40" rx="10" fill="#fff" ${st(3.5)}/><path d="M27 22 L42 32 L27 42Z" fill="#ff6a3d" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"/>`);
  U('check', lg('ck', [[0, '#7dee8f'], [1, '#22a548']]), `<circle cx="32" cy="32" r="26" fill="url(#ck)" ${st(3.5)}/><path d="M19 33 L28 42 L46 22" fill="none" stroke="${OL}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 33 L28 42 L46 22" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
  U('clock', GOLD, `<circle cx="32" cy="34" r="25" fill="url(#gold)" ${st(3.5)}/><circle cx="32" cy="34" r="18" fill="#fffaf0" stroke="${OL}" stroke-width="2.5"/><path d="M32 22 V34 L41 39" fill="none" stroke="${OL}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="27" y="4" width="10" height="7" rx="3" fill="url(#gold)" ${st(2.5)}/>`);
  U('bolt', lg('bt', [[0, '#fff3a0'], [1, '#ffb000']]), `<path d="M36 4 L12 36 H29 L24 60 L52 24 H34 Z" fill="url(#bt)" ${st(3.5)}/>`);
  // daily reward: a tear-off calendar page, red top with binder rings, a big golden 7 (the 7-day track)
  U('daily7', GOLD + lg('cal', [[0, '#ff6b6b'], [1, '#c4243a']]) + lg('pg', [[0, '#fffdf3'], [1, '#f1dfb8']]),
    `<rect x="8" y="12" width="48" height="46" rx="9" fill="#a0182c" ${st(3.5)}/><rect x="8" y="10" width="48" height="45" rx="9" fill="url(#pg)" ${st(3.5)}/>
     <path d="M8 19 a9 9 0 0 1 9 -9 h30 a9 9 0 0 1 9 9 v6 h-48 Z" fill="url(#cal)" ${st(3.5)}/>
     <rect x="18" y="4" width="6" height="12" rx="3" fill="#dfe7f0" ${st(2.5)}/><rect x="40" y="4" width="6" height="12" rx="3" fill="#dfe7f0" ${st(2.5)}/>
     <text x="32" y="51" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="30" fill="url(#gold)" stroke="${OL}" stroke-width="3" paint-order="stroke fill">7</text>
     ${GLOSS(18, 32, 5, 2.5, -25, 0.5)}`);
  U('gift', GOLD + lg('gb', [[0, '#ff7a7e'], [1, '#c4243a']]),
    `<rect x="10" y="28" width="44" height="30" rx="5" fill="url(#gb)" ${st(3.5)}/><rect x="6" y="20" width="52" height="12" rx="4" fill="url(#gb)" ${st(3.5)}/>
     <rect x="27" y="20" width="10" height="38" fill="url(#gold)" stroke="${OL}" stroke-width="2.5"/>
     <path d="M32 20 Q18 4 14 14 Q12 22 32 20 Q46 22 50 14 Q46 4 32 20Z" fill="url(#gold)" ${st(3)}/>`);
  U('swords', STEEL + GOLD + WOOD,
    `${[-1, 1].map((sx) => `<g transform="translate(32 32) scale(${sx} 1) translate(-32 -32)"><path d="M14 10 Q36 20 48 46 L44 50 Q20 30 10 14Z" fill="url(#steel)" ${st(3)}/>
       <path d="M38 50 L52 36" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M38 50 L52 36" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/>
       <path d="M47 49 L56 58" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M47 49 L56 58" stroke="url(#wood)" stroke-width="4.5" stroke-linecap="round"/></g>`).join('')}`);
  U('map', lg('pp', [[0, '#fff3d0'], [1, '#e2c58c']]),
    `<path d="M8 14 L22 8 L42 14 L56 8 V50 L42 56 L22 50 L8 56 Z" fill="url(#pp)" ${st(3.5)}/>
     <path d="M22 8 V50 M42 14 V56" stroke="#b08850" stroke-width="2"/>
     <path d="M14 44 Q22 30 30 36 T42 26" fill="none" stroke="#a06a3a" stroke-width="2.5" stroke-dasharray="3 3.5" stroke-linecap="round"/>
     <path d="M40 18 L50 28 M50 18 L40 28" stroke="#e5483f" stroke-width="5" stroke-linecap="round"/>`);
  // time-skip ticket: a golden ticket with an hourglass (until ui_skip art exists)
  U('skip', GOLD + lg('tk', [[0, '#7fe3ff'], [1, '#2a8ae0']]),
    `<path d="M6 18 h52 v8 a6 6 0 0 0 0 12 v8 h-52 v-8 a6 6 0 0 0 0 -12 Z" fill="url(#tk)" ${st(3)}/>
     <path d="M24 22 h16 M24 42 h16 M26 22 c0 6 12 6 12 10 c0 4 -12 4 -12 10 M38 22 c0 6 -12 6 -12 10 c0 4 12 4 12 10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
     <path d="M28 40 h8 l-4 -4 Z" fill="url(#gold)" stroke="${OL}" stroke-width="1.5"/>${GLOSS(18, 22, 7, 3)}`);
  S.tmap = S.map;   // treasure-map tab: the parchment map until its own picture (ui_tmap) is drawn
  U('anchor', STEEL + WOOD,
    `<path d="M12 38 Q14 56 32 57 Q50 56 52 38" fill="none" stroke="${OL}" stroke-width="12" stroke-linecap="round"/><path d="M12 38 Q14 56 32 57 Q50 56 52 38" fill="none" stroke="url(#steel)" stroke-width="6" stroke-linecap="round"/>
     <rect x="28" y="14" width="8" height="43" rx="3" fill="url(#steel)" ${st(3)}/><rect x="17" y="18" width="30" height="7" rx="3.5" fill="url(#wood)" ${st(2.5)}/>
     <path fill-rule="evenodd" d="M25 10 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0Z M29 10 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0Z" fill="url(#steel)" ${st(2.5)}/>`);
  U('shop', GOLD + WOOD,
    `<rect x="10" y="30" width="44" height="26" rx="4" fill="url(#wood)" ${st(3.5)}/>
     <path d="M6 30 L12 12 H52 L58 30Z" fill="#fff" ${st(3.5)}/>${[0, 1, 2, 3].map((i) => `<path d="M${14 + i * 10} 12 L${10 + i * 12} 30 H${16 + i * 12} L${19 + i * 10} 12Z" fill="#e5483f"/>`).join('')}
     <path d="M6 30 L12 12 H52 L58 30Z" fill="none" ${st(3.5)}/><circle cx="32" cy="43" r="8" fill="url(#gold)" ${st(2.5)}/>`);
  U('scroll', lg('sp', [[0, '#fff6dc'], [1, '#e8cf98']]),
    `<path d="M14 10 H46 Q54 10 54 18 V50 Q54 56 48 56 H20" fill="url(#sp)" ${st(3.5)}/>
     <path d="M14 10 Q8 10 8 18 Q8 24 14 24 H20 V50 Q20 56 14 56 Q8 56 8 50" fill="#e2c58c" ${st(3.5)}/>
     <path d="M26 22 H46 M26 31 H46 M26 40 H40" stroke="#a07a4a" stroke-width="3" stroke-linecap="round"/>`);
  U('star', GOLD, `<path d="${star5(32, 34, 27, 12)}" fill="url(#gold)" ${st(3.5)}/>${GLOSS(26, 22, 5, 3, -30, 0.7)}`);
  U('up', lg('ua', [[0, '#8cf59e'], [1, '#21a546']]), `<path d="M32 6 L56 32 H42 V58 H22 V32 H8 Z" fill="url(#ua)" ${st(3.5)}/>`);
  U('heart', lg('ht', [[0, '#ff8a8e'], [1, '#d42a3a']]), `<path d="M32 56 Q8 40 8 24 Q8 10 20 10 Q28 10 32 18 Q36 10 44 10 Q56 10 56 24 Q56 40 32 56Z" fill="url(#ht)" ${st(3.5)}/>${GLOSS(20, 21, 6, 3.5, -30, 0.7)}`);
  U('sword', STEEL + GOLD + WOOD, `<path d="M50 6 L56 12 L22 46 L18 42Z" fill="url(#steel)" ${st(3)}/><path d="M12 36 L28 52" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M12 36 L28 52" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/><path d="M18 46 L8 56" stroke="${OL}" stroke-width="9" stroke-linecap="round"/><path d="M18 46 L8 56" stroke="url(#wood)" stroke-width="4.5" stroke-linecap="round"/>`);
  U('shield', lg('sh', [[0, '#8cc8ff'], [1, '#2a6cc4']]), `<path d="M32 4 L56 12 V30 Q56 50 32 60 Q8 50 8 30 V12Z" fill="url(#sh)" ${st(3.5)}/><path d="M32 12 L48 18 V30 Q48 44 32 52Z" fill="#fff" opacity=".35"/>`);
  U('wind', '', `${[['M6 22 H38 Q48 22 48 14 Q48 8 42 8', 0], ['M6 34 H50 Q58 34 58 42 Q58 48 52 48', 0], ['M10 46 H30', 0]].map(([d]) => `<path d="${d}" fill="none" stroke="${OL}" stroke-width="10" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#bff3ff" stroke-width="5" stroke-linecap="round"/>`).join('')}`);
  U('power', lg('pw', [[0, '#ffe066'], [1, '#ff6a1a']]), `<path d="M32 4 L38 22 L56 16 L44 32 L58 44 L38 42 L32 60 L26 42 L6 44 L20 32 L8 16 L26 22Z" fill="url(#pw)" ${st(3)}/>`);
  U('sack', GOLD + lg('sk', [[0, '#c98a52'], [1, '#7a4321']]),
    `<path d="M22 20 Q8 36 10 48 Q12 60 32 60 Q52 60 54 48 Q56 36 42 20Z" fill="url(#sk)" ${st(3.5)}/>
     <path d="M20 14 Q32 22 44 14 L40 22 H24Z" fill="url(#sk)" ${st(3)}/><path d="M22 21 H42" stroke="#e8c070" stroke-width="4" stroke-linecap="round"/>
     <circle cx="32" cy="42" r="9" fill="url(#gold)" ${st(2.5)}/><path d="M32 36 V48" stroke="#c27406" stroke-width="2.5"/>${spark(50, 12, 5)}`);
  U('sell', GOLD, `<circle cx="28" cy="36" r="20" fill="url(#gold)" ${st(3)}/><path d="M28 26 V46 M21 31 Q28 25 35 31 M21 41 Q28 47 35 41" fill="none" stroke="#c27406" stroke-width="3" stroke-linecap="round"/><path d="M46 6 V26 M38 18 L46 26 L54 18" fill="none" stroke="${OL}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M46 6 V26 M38 18 L46 26 L54 18" fill="none" stroke="#7dffa0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);

  U('stats', lg('sb', [[0, '#8cd8ff'], [1, '#2a8ee0']]) + GOLD,
    `<rect x="6" y="6" width="52" height="52" rx="10" fill="#173a5e" ${st(3.5)}/>
     <rect x="14" y="34" width="9" height="16" rx="2" fill="url(#sb)" ${st(2.5)}/><rect x="27.5" y="24" width="9" height="26" rx="2" fill="url(#sb)" ${st(2.5)}/><rect x="41" y="14" width="9" height="36" rx="2" fill="url(#gold)" ${st(2.5)}/>`);
  U('speaker', lg('spk', [[0, '#ffffff'], [1, '#c9d6e6']]),
    `<path d="M8 24 H18 L32 12 V52 L18 40 H8 Z" fill="url(#spk)" ${st(3.5)}/>
     <path d="M40 22 Q46 32 40 42 M46 16 Q56 32 46 48" fill="none" stroke="${OL}" stroke-width="8" stroke-linecap="round"/><path d="M40 22 Q46 32 40 42 M46 16 Q56 32 46 48" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>`);
  U('pearl', '<radialGradient id="prl" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f3dcf0"/><stop offset="1" stop-color="#b9a3d6"/></radialGradient>' + lg('shl', [[0, '#7fe3dc'], [1, '#1f8f9a']]),
    `<path d="M6 40 Q32 64 58 40 Q48 50 32 50 Q16 50 6 40Z" fill="url(#shl)" ${st(3.5)}/><circle cx="32" cy="30" r="17" fill="url(#prl)" ${st(3.5)}/><circle cx="26" cy="24" r="4.5" fill="#fff"/>`);
  U('medal', GOLD, `<path d="M24 4 H40 L36 22 H28Z" fill="#d8323a" ${st(3)}/><circle cx="32" cy="38" r="20" fill="url(#gold)" ${st(3.5)}/><circle cx="32" cy="38" r="13" fill="none" stroke="#c27406" stroke-width="2.5"/>
     <circle cx="32" cy="35" r="6" fill="#fff4cf" ${st(2)}/><path d="M22 48 L42 30 M42 48 L22 30" stroke="${OL}" stroke-width="3" stroke-linecap="round"/>`);
  U('vibrate', lg('ph', [[0, '#8cd8ff'], [1, '#2a8ee0']]),
    `<rect x="20" y="8" width="24" height="48" rx="6" fill="url(#ph)" ${st(3.5)}/><rect x="25" y="15" width="14" height="30" rx="2" fill="#173a5e"/>
     <path d="M12 22 L7 27 L12 32 L7 37 L12 42 M52 22 L57 27 L52 32 L57 37 L52 42" fill="none" stroke="${OL}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 22 L7 27 L12 32 L7 37 L12 42 M52 22 L57 27 L52 32 L57 37 L52 42" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);
  U('note', lg('nt', [[0, '#fff1a0'], [1, '#f0a020']]),
    `<path d="M24 46 V12 L52 6 V40" fill="none" stroke="${OL}" stroke-width="9" stroke-linejoin="round"/><path d="M24 46 V12 L52 6 V40" fill="none" stroke="url(#nt)" stroke-width="4" stroke-linejoin="round"/>
     <ellipse cx="17" cy="47" rx="9" ry="7" fill="url(#nt)" ${st(3)}/><ellipse cx="45" cy="41" rx="9" ry="7" fill="url(#nt)" ${st(3)}/>`);

  U('auto', '', `${['M32 10 A22 22 0 0 1 53 26', 'M32 54 A22 22 0 0 1 11 38'].map((d) => `<path d="${d}" fill="none" stroke="${OL}" stroke-width="11" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/>`).join('')}
     <path d="M44 22 L57 30 L58 14Z" fill="#fff" ${st(3)}/><path d="M20 42 L7 34 L6 50Z" fill="#fff" ${st(3)}/>`);

  // ================================================================ rank emblems (96 x 96): metal by tier, chevrons inside, wings from rank 6, a crown on the last
  const METALS = [['#f2b27a', '#a35a26'], ['#f2b27a', '#a35a26'], ['#f2b27a', '#a35a26'], ['#eef3fa', '#7d8ba0'], ['#eef3fa', '#7d8ba0'], ['#eef3fa', '#7d8ba0'],
    ['#fff1a0', '#c97a06'], ['#fff1a0', '#c97a06'], ['#fff1a0', '#c97a06'], ['#bfe2ff', '#2d6fd0'], ['#bfe2ff', '#2d6fd0'], ['#ffd0f5', '#8a2fd0']];
  const rankSvg = (i) => {
    const [a, b] = METALS[Math.min(i, METALS.length - 1)], ch = (i % 3) + 1;
    const wings = i >= 6 ? [-1, 1].map((sx) => `<g transform="translate(48 0) scale(${sx} 1) translate(-48 0)"><path d="M26 34 Q6 30 2 18 Q14 22 20 20 Q8 14 6 4 Q20 12 28 18Z" fill="url(#m)" ${st(2.5)}/></g>`).join('') : '';
    const chev = Array.from({ length: ch }, (_, k) => `<path d="M30 ${50 + k * 10} L48 ${60 + k * 10} L66 ${50 + k * 10}" fill="none" stroke="${OL}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 ${50 + k * 10} L48 ${60 + k * 10} L66 ${50 + k * 10}" fill="none" stroke="${i >= 9 ? '#fff' : '#ffd34a'}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    const crown = i >= 11 ? `<path d="M34 14 L38 2 L44 10 L48 0 L52 10 L58 2 L62 14Z" fill="url(#g2)" ${st(2.5)}/>` : '';
    return svg('0 0 96 96', lg('m', [[0, a], [1, b]]) + lg('g2', [[0, '#fff1a0'], [1, '#d07c06']]) + lg('in', [[0, '#1d3b63'], [1, '#0f2340']]),
      `${wings}<path d="M48 10 L80 22 V50 Q80 76 48 90 Q16 76 16 50 V22Z" fill="url(#m)" ${st(4)}/>
       <path d="M48 19 L71 28 V50 Q71 70 48 81 Q25 70 25 50 V28Z" fill="url(#in)" stroke="${OL}" stroke-width="2"/>
       <path d="M48 26 V44 M42 30 H54 M40 40 Q42 46 48 46 Q54 46 56 40" fill="none" stroke="${a}" stroke-width="3.5" stroke-linecap="round"/>
       ${chev}${crown}${GLOSS(34, 26, 8, 3.5, -20, 0.5)}`);
  };

  // ================================================================ API
  const cache = {};
  const url = (n) => cache[n] || (cache[n] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(S[n] || S.star));
  const rankUrl = (i) => cache['rank' + i] || (cache['rank' + i] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(rankSvg(i)));
  const img = (n, cls) => { const e = document.createElement('img'); e.src = url(n); e.alt = ''; e.draggable = false; if (cls) e.className = cls; return e; };
  window.ICONS = { svg: S, url, img, rank: rankUrl, names: () => Object.keys(S) };
})();
