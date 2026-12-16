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
const make = (t, saved) => {
  const core = createCore(vm,sources,manifest,saved);
  t.after(() => core.close());
  return core.call;
};

test('original tutorial: selection, same-tile cancel, path, one atomic move', t => {
  const call=make(t);
  call('start',0,1);
  const state=call('state');
  assert.equal(state.layout,'00_01_01');
  const tiles=state.board.flatMap(c=>c.tile?[c.tile]:[]);
  assert.equal(tiles.length,18);
  const [a,b]=call('pairs')[0].map(id=>tiles.find(tile=>tile.id===id));
  assert.equal(call('click',a.x,a.y).kind,'select');
  assert.equal(call('click',a.x,a.y).kind,'deselect');
  call('click',a.x,a.y);
  const result=call('click',b.x,b.y);
  assert.equal(result.kind,'match');
  assert.ok(result.path.length>=1 && result.path.length<=3);
  assert.equal(call('state').status,'matching');
  assert.equal(call('click',a.x,a.y),null);
  assert.equal(call('state').moves,0);
  assert.equal(call('finish'),'playing');
  assert.equal(call('finish'),null);
  assert.equal(call('state').moves,1);
  assert.equal(call('state').score,10);
});

const tiles = s => s.board.flatMap(c=>c.tile?[c.tile]:[]);
const hit = (call,id) => {
  const t=tiles(call('state')).find(tile=>tile.id===id);
  assert.ok(t);return call('click',t.x,t.y);
};
const turn = (call,pair=call('pairs')[0]) => {
  assert.ok(pair,'an original legal pair exists');
  assert.equal(hit(call,pair[0]).kind,'select');
  const r=hit(call,pair[1]);
  assert.ok(['match','reveal'].includes(r?.kind));
  call('finish');return r;
};
function clear(call) {
  for(let i=0;i<230;i++) {
    const s=call('state');
    if(s.status==='won')return s;
    if(s.status==='stage'){call('next_stage');continue;}
    if(s.status==='blocked'){assert.equal(call('shuffle'),true);continue;}
    turn(call);
  }
  assert.fail('No result after 230 operations');
}

test('81 indexed layouts are original sources with two 96-cell layers and contiguous stages',()=>{
  const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const paths=Object.keys(sources).filter(p=>/^custom\/levels\/\d\d_\d\d_\d\d\.lua$/.test(p)).sort();
  assert.equal(paths.length,81);
  const counts=[0,0,0,0];let group='',stage=0;
  for(const p of paths) {
    const id=p.match(/(\d\d_\d\d)_(\d\d)/);
    if(group!==id[1]){group=id[1];stage=0;counts[Number(group.slice(0,2))]++;}
    assert.equal(Number(id[2]),++stage);
    assert.equal(sources[p].trim(),read('defold/'+p).trim());
    const projection=json('tables/'+p.replace('.lua','.json'));
    assert.equal(projection.width,12);assert.equal(projection.height,8);
    const layers=[...sources[p].matchAll(/\bdata\s*=\s*\{([\s\d,]+)\}/g)].map(m=>m[1].match(/\d+/g).map(Number));
    assert.equal(layers.length,2);
    for(const [i,name] of ['cells','tiles'].entries()) {
      assert.equal(layers[i].length,96);assert.deepEqual(layers[i],projection.layers.find(l=>l.name===name).data);
    }
  }
  assert.deepEqual(counts,[1,15,17,16]);
  for(const entry of [manifest.CFG,...Object.values(manifest.BALANCE)])
    assert.equal(sources[entry.path].trim(),read('defold/'+entry.path).trim());
});

test('source pathfinding: direct, one corner, two corners, no off-board route',()=>{
  const {lua,lauxlib,lualib,to_luastring:bytes}=vm;
  const l=lauxlib.luaL_newstate();lualib.luaL_openlibs(l);
  try {
    const cases=`local pf=(function() ${sources['modules/onet/logic/pathfinding.lua']} end)()
      local function check(x,y,x2,y2,blocks,segments)
        local field={}; for i=1,8 do field[i]={}; for j=1,12 do field[i][j]={type=0} end end
        for _,b in ipairs(blocks) do field[b[2]][b[1]].type=9 end
        field[y][x].type=41; field[y2][x2].type=41
        local out={}; for i=1,3 do out[i]={from={},to={}} end
        assert(pf.find_path(x,y,x2,y2,field,out)==(segments>0))
        assert(field[y][x].type==41 and field[y2][x2].type==41)
        local n=0;for _,p in ipairs(out) do if p.from.x~=p.to.x or p.from.y~=p.to.y then n=n+1 end end
        assert(n==segments)
      end
      check(1,1,3,1,{},1)
      check(1,1,3,3,{},2)
      check(1,1,3,1,{{2,1}},3)
      check(1,1,3,1,{{2,1},{1,2},{3,2}},0)`;
    const code=lauxlib.luaL_dostring(l,bytes(cases));assert.equal(code,lua.LUA_OK,lua.lua_tojsstring(l,-1));
  } finally {lua.lua_close(l);}
});

test('formal claim is single-use, advances layout; profile survives a fresh VM',t=>{
  const call=make(t);call('start',0,1);assert.equal(clear(call).moves,9);assert.equal(call('claim'),true);
  call('start',1,1);const before=call('profile');assert.equal(before.wallet.gems,150);assert.deepEqual(before.catalog,[1,15,17,16]);
  assert.equal(tiles(call('state')).length,40);assert.equal(clear(call).moves,20);
  assert.equal(call('profile').progress[1].current_num,1);
  assert.equal(call('claim'),true);assert.equal(call('claim'),null);
  const profile=call('profile');assert.equal(profile.wallet.gems,153);assert.equal(profile.progress[1].current_num,2);
  const reload=make(t,JSON.parse(JSON.stringify(call('save'))));
  assert.deepEqual(reload('profile'),profile);
  reload('start',1,2);assert.equal(reload('state').layout,'01_02_01');
});

test('three-stage score and final reward advance independently',t=>{
  const call=make(t);call('start',1,14);
  const expected=['01_14_01','01_14_02','01_14_03'];
  let score=0, stages=[];
  for(let n=0;n<180;n++) {
    let s=call('state');
    assert.ok(s.score>=score);score=s.score;
    if(!stages.includes(s.layout)) stages.push(s.layout);
    if(s.status==='won')break;
    if(s.status==='blocked'){assert.equal(call('shuffle'),true);continue;}
    if(s.status==='stage'){assert.equal(call('claim'),null);call('next_stage');continue;}
    turn(call);
  }
  assert.deepEqual(stages,expected);assert.equal(call('state').status,'won');assert.equal(call('claim'),true);
  assert.equal(call('profile').progress[1].current_num,15);
});

test('timed level starts on selection, pauses, adds original time and times out past -1s',t=>{
  const call=make(t);call('start',2,3);
  assert.equal(call('state').time,45.5);call('tick',1);assert.equal(call('state').time,45.5);
  const pair=call('pairs')[0];hit(call,pair[0]);call('tick',5);assert.equal(call('state').time,40.5);
  call('pause',true);call('tick',10);assert.equal(call('state').time,40.5);
  call('pause',false);assert.equal(hit(call,pair[1]).kind,'match');assert.equal(call('state').time,41.5);call('finish');
  call('tick',42.5);assert.equal(call('state').status,'playing');assert.equal(call('state').time,-1);
  call('tick',.125);assert.equal(call('state').status,'timeout');assert.equal(call('claim'),null);
  call('start',2,3);assert.equal(call('state').time,45.5);assert.equal(call('state').moves,0);
});

test('hint and rocket spend just one local charge and flight completes one turn',t=>{
  const setup=make(t);setup('start',1,1);assert.equal(setup('rocket'),null);
  const save=setup('save');save.progress[1].amount_lvl=8;save.progress[1].current_num=9;
  const call=make(t,save);call('start',1,9);
  const s=call('state'), {hints,rockets}=call('profile').wallet;
  const hint=call('hint',false);assert.equal(hint.length,2);assert.equal(call('profile').wallet.hints,hints-1);
  const fx=call('rocket');assert.ok(fx.tiles.length>0&&fx.tiles.length%2===0);
  assert.equal(call('profile').wallet.rockets,rockets-1);assert.equal(call('state').status,'matching');
  assert.equal(call('rocket'),null);call('finish');assert.equal(call('finish'),null);
  assert.equal(call('state').moves,1);assert.equal(tiles(call('state')).length,tiles(s).length-fx.tiles.length);
  assert.ok(call('state').score>0);
});

test('a three-star chest pays original rewards and enables a local upgrade',t=>{
  const call=make(t);call('start',1,1);
  assert.equal(clear(call).win.stars,3);assert.equal(call('claim'),true);
  let wallet=call('profile').wallet;
  assert.ok(wallet.chest_slots[0]);
  for(let i=wallet.chest_slots[0].locks;i>0;i--)assert.equal(call('chest').locks,i-1);
  const prize=call('chest').prize;assert.ok(prize.gems[0]>=3&&prize.gems[0]<=5);assert.ok(prize.coins[0]>0);
  const after=call('profile');assert.equal(after.wallet.chest_slots[0],undefined);
  assert.equal(after.wallet.gems,wallet.gems+prize.gems[0]);
  assert.equal(call('upgrade',1,1),false,'Poki does not sell level-zero upgrades for gems');
  const bought=call('buy_coin_chest');assert.ok(bought.cards.length);
  assert.equal(call('profile').wallet.coins,after.wallet.coins-after.chestPrice);
  const card=bought.cards[0];assert.equal(call('upgrade',card.col,card.num),true);
  assert.equal(call('profile').cards.find(c=>c.col===card.col&&c.num===card.num).lvl,1);
});

// Seed 1 in bomb-route-diagnostic.test.mjs can start with only bomb pairs.
// Fix the clock, seed and legal route for this test only; Lua still deals the original layout.
function createBombCore() {
  const {lua,lauxlib,lualib,to_luastring:bytes}=vm;
  const seeded={...vm,lualib:{...lualib,luaL_openlibs(L) {
    lualib.luaL_openlibs(L);
    const code=lauxlib.luaL_dostring(L,bytes('os.time=function() return 1700000000 end; math.randomseed(2)'));
    assert.equal(code,lua.LUA_OK,lua.lua_tojsstring(L,-1));
  }}};
  return createCore(seeded,sources,manifest);
}

test('real 02_17 stage bomb fuses survive source loader layer order',t=>{
  const core=createBombCore(), call=core.call;
  t.after(()=>core.close());
  call('start',2,17);
  const route=[[16,21],[28,33]];
  const bombs=()=>tiles(call('state')).filter(x=>x.bomb!=null).map(x=>x.bomb).sort();
  assert.equal(call('state').layout,'02_17_01');
  assert.deepEqual(bombs(),[2,2,4,4]);
  for(const [n,pair] of route.entries()) {
    const s=call('state'), b=s.bombs;
    assert.equal(s.status,'playing');
    assert.equal(s.moves,n);
    const legal=call('pairs');
    assert.ok(Array.isArray(legal) && legal.some(p=>p.includes(pair[0]) && p.includes(pair[1])),
      `seed 2, turn ${n+1}: fixture pair ${pair} must be legal`);
    assert.ok(pair.every(id=>!b.includes(id)),`fixture pair ${pair} must not contain a bomb`);
    assert.equal(turn(call,pair).kind,'match');
    assert.deepEqual(bombs(),[1-n,1-n,3-n,3-n],`turn ${n+1}, clicked ${pair}, previous bomb ids ${b}, remaining bomb ids ${call('state').bombs}`);
  }
  assert.equal(call('state').status,'bomb');assert.equal(call('claim'),null);
  call('start',2,17);assert.deepEqual(bombs(),[2,2,4,4]);
});

test('wind, ice and covers retain original turn semantics in 03_05_01',t=>{
  const call=make(t);call('start',3,5);assert.equal(call('state').layout,'03_05_01');
  const frozen=tiles(call('state')).find(p=>p.effect===42);assert.ok(frozen);
  assert.equal(hit(call,frozen.id).kind,'reject');
  let revealed=false,moved=false,thawed=false;
  for(let n=0;n<100&&call('state').status!=='stage';n++) {
    if(call('state').status==='blocked'){assert.equal(call('shuffle'),true);continue;}
    const s=call('state'), old=tiles(s);
    const r=turn(call);const after=call('state'), next=tiles(after);
    if(r.kind==='reveal'){assert.equal(after.score,s.score);assert.equal(next.length,old.length);revealed=true;}
    else assert.equal(next.length,old.length-2);
    for(const p of r.ice) {
      assert.ok(r.tiles.some(q=>Math.abs(q.x-p.x)+Math.abs(q.y-p.y)===1));
      assert.equal(next.find(q=>q.id===p.id)?.effect,41);thawed=true;
    }
    moved ||= next.some(p=>old.some(q=>q.id===p.id&&(q.x!==p.x||q.y!==p.y)));
  }
  assert.ok(revealed&&moved&&thawed);assert.equal(call('state').status,'stage');
});
