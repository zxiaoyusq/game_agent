// Extract window.INITIAL_STATE from a saved Poki page and dump the getGame record.
// Usage: node _tools_poki_extract_state.js <page.html> <out.json>
const fs = require('fs');

const htmlPath = process.argv[2];
const outPath = process.argv[3] || null;
const html = fs.readFileSync(htmlPath, 'utf8');

const marker = 'window.INITIAL_STATE = JSON.parse("';
const start = html.indexOf(marker);
if (start < 0) {
  console.error('INITIAL_STATE marker not found');
  process.exit(1);
}
let i = start + marker.length;
let raw = '';
let closed = false;
for (; i < html.length; i++) {
  const c = html[i];
  if (c === '\\') { raw += c + html[i + 1]; i++; continue; }
  if (c === '"') { closed = true; break; }
  raw += c;
}
if (!closed) {
  console.error('unterminated INITIAL_STATE string');
  process.exit(1);
}
const state = JSON.parse(JSON.parse('"' + raw + '"'));

// locate the game record: try state.game, then any RTK-Query getGame cache entry
let game = null;
if (state.game && (state.game.id || state.game.slug)) {
  game = state.game;
}
if (!game) {
  const walk = (obj, path) => {
    if (!obj || typeof obj !== 'object') return null;
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('getGame(') && v && typeof v === 'object' && v.data && v.data.slug) return v.data;
      const r = walk(v, path + '/' + k);
      if (r) return r;
    }
    return null;
  };
  game = walk(state, '');
}
if (!game) {
  console.error('game record not found; state.game keys = ' + (state.game ? Object.keys(state.game).join(',') : 'none'));
  process.exit(2);
}

const brief = {
  id: game.id,
  slug: game.slug,
  title: game.title,
  english_title: game.english_title,
  developer: game.developer,
  developers: game.developers,
  intro: game.intro,
  description: game.description,
  categories: game.categories,
  tags: game.tags,
  orientation: game.orientation,
  desktop_available: game.desktop_available,
  mobile_available: game.mobile_available,
  imageUrl: game.imageUrl,
  animatedThumbnail: game.animatedThumbnail,
  content: game.content,
  mobile_file: game.mobile_file,
  topLevelKeys: Object.keys(game),
};
console.log(JSON.stringify(brief, null, 2));
if (outPath) {
  fs.writeFileSync(outPath, JSON.stringify(game, null, 2), 'utf8');
  console.error('full record -> ' + outPath);
}
