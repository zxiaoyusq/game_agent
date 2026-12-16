import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createCore} from '../h5/core.mjs';

globalThis.window = {};
const vm = createRequire(import.meta.url)('../vendor/fengari-web.js');
delete globalThis.window;
const json = p => JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const sources = json('game-data/lua.json');
const manifest = json('defold/platforms/poki/custom/manifest.json');
const candidates = (pairs, bombs) => Array.isArray(pairs) ? pairs.filter(p=>p.every(id=>!bombs.includes(id))) : [];
const fuses = s => s.board.flatMap(c=>c.tile?.bomb!=null?[c.tile.bomb]:[]).sort((a,b)=>a-b);

// Seed only the diagnostic VM; original layout, source modules and turn API are unchanged.
function probe(seed, first) {
  const {lua, lauxlib, lualib, to_luastring:bytes} = vm;
  const seeded = {...vm,lualib:{...lualib,luaL_openlibs(L) {
    lualib.luaL_openlibs(L);
    const code = lauxlib.luaL_dostring(L,bytes(`os.time=function() return 1700000000 end; math.randomseed(${seed})`));
    assert.equal(code,lua.LUA_OK,lua.lua_tojsstring(L,-1));
  }}};
  const core = createCore(seeded,sources,manifest);
  const call = core.call;
  try {
    call('start',2,17);
    const initial = call('state');
    assert.equal(initial.layout,'02_17_01');
    assert.deepEqual(fuses(initial),[2,2,4,4]);
    const trace = [];
    for(let n=0;n<2;n++) {
      const state = call('state');
      const pairs = call('pairs');
      const safe = candidates(pairs,state.bombs);
      const pair = safe[n===0?first:0];
      trace.push({status:state.status,moves:state.moves,bombs:state.bombs,legal:pairs,safe,pair});
      if(!pair) return {seed,trace,missingAt:n+1};
      const [a,b] = pair.map(id=>state.board.find(c=>c.tile?.id===id).tile);
      assert.equal(call('click',a.x,a.y).kind,'select');
      assert.equal(call('click',b.x,b.y).kind,'match');
      call('finish');
      assert.deepEqual(fuses(call('state')),[1-n,1-n,3-n,3-n]);
    }
    assert.equal(call('state').status,'bomb');
    assert.equal(call('claim'),null);
    call('start',2,17);
    assert.deepEqual(fuses(call('state')),[2,2,4,4]);
    return {seed,trace,result:'bomb, claim denied, restart resets counters'};
  } finally { core.close(); }
}

test('diagnostic: 02_17_01 source fuses versus greedy non-bomb choice', t=>{
  const seeds = process.env.BOMB_DIAGNOSTIC_SEED ? [Number(process.env.BOMB_DIAGNOSTIC_SEED)] : [1,2,3,4,5,6,7,8,9,10,11,12];
  assert.ok(seeds.every(Number.isSafeInteger));
  for(const seed of seeds) {
    const sample = probe(seed,0);
    t.diagnostic(JSON.stringify(sample));
    if(!sample.missingAt) continue;
    const repeat = probe(seed,0);
    assert.deepEqual(repeat,sample);
    if(sample.missingAt===2 && sample.trace[0].safe.length>1) {
      for(let i=1;i<sample.trace[0].safe.length;i++) {
        const alt=probe(seed,i);
        t.diagnostic(JSON.stringify({alternative:i,...alt}));
        if(!alt.missingAt) break;
      }
    }
    break;
  }
});
