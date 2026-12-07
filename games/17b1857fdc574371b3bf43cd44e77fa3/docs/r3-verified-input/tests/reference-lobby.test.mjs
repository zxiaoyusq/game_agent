import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const src = new URL('../src/', import.meta.url);

test('R3A frozen build inputs contain a standalone DOM and canvas entry', async () => {
  const html = await readFile(new URL('reference-lobby.html', src), 'utf8');
  assert.match(html, /<canvas\b/);
  assert.match(html, /id="battle"/);
  assert.match(html, /<button\b[^>]*id="team-brawl"[^>]*type="button"/);
  assert.match(html, /viewport-fit=cover/);
});

test('R3A result contract uses supplied data and centers the crowned player', async () => {
  const {normalizeVictory} = await import('../src/ref-lobby-result.js');
  const base = {team:'orange', players:[{id:'a',name:'Ink'}, {id:'b',name:'Wave'}, {id:'c',name:'Foam'}], topPlayerId:'a', trophyDelta:10, returnHref:'./reference-lobby.html'};
  assert.deepEqual(normalizeVictory(base).players.map(p => p.id), ['b','a','c']);
  assert.equal(normalizeVictory(base).trophyLabel, '+10');
  assert.equal(normalizeVictory({...base, team:'blue', players:base.players.slice(0,1), trophyDelta:0}).trophyLabel, '0');
  for (const patch of [{trophyDelta:undefined},{topPlayerId:'none'},{returnHref:'https://other.test/'},{returnHref:'//other.test/x'},{returnHref:'javascript:alert(1)'},{players:[base.players[0],base.players[0],base.players[2]]}]) {
    assert.throws(() => normalizeVictory({...base,...patch}, 'http://localhost/'), TypeError);
  }
});
