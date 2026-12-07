export const teams = Object.freeze({blue: 0x188cf2, orange: 0xff8524, red: 0xf24d65});

export function normalizeVictory(data, base = 'http://localhost/reference-lobby.html') {
  if (!data || !Object.hasOwn(teams, data.team)) throw new TypeError('Invalid winning team');
  const {team, players, topPlayerId, trophyDelta, returnHref} = data;
  if (!Array.isArray(players) || ![1, 3].includes(players.length)) throw new TypeError('Expected one or three players');
  const ids = new Set();
  const roster = players.map(p => {
    if (!p || !((typeof p.id === 'string' && p.id.trim()) || Number.isSafeInteger(p.id)) || ids.has(p.id) || typeof p.name !== 'string' || !p.name.trim()) {
      throw new TypeError('Invalid player id or name');
    }
    ids.add(p.id);
    return {id:p.id, name:p.name.trim()};
  });
  if (!ids.has(topPlayerId) || !Number.isSafeInteger(trophyDelta)) throw new TypeError('Invalid top player or trophy delta');
  if (typeof returnHref !== 'string' || !returnHref.trim() || /[\u0000-\u001f\\]/.test(returnHref)) throw new TypeError('Expected a local return path');
  const path = returnHref.trim();
  if (/^(?:\/\/|[a-z][a-z\d+.-]*:|#)/i.test(path)) throw new TypeError('Expected a local return path');
  const target = new URL(path, base);
  if (target.origin !== new URL(base).origin || !/^https?:$/.test(target.protocol)) throw new TypeError('Expected same-origin HTTP(S)');
  if (roster.length === 3) roster.splice(1, 0, ...roster.splice(roster.findIndex(p => p.id === topPlayerId), 1));
  return {team, players: roster, topPlayerId, trophyDelta, trophyLabel: trophyDelta > 0 ? `+${trophyDelta}` : String(trophyDelta), returnHref:path};
}
