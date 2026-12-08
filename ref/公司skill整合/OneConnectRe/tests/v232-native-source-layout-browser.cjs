const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {snapshot,pairFor}=require('./v230-browser-regression.cjs');
const nativeConfig=require('../analysis/v232_online_candidate/game/challenge-native-config.js');
const root=path.resolve(process.argv[2]);
const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.json':'application/json'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for(const level of [8,15,32,39]){
  const c=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'}),p=await c.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));await p.route('https://www.hippoobox.com/**',r=>r.abort());
  await c.addInitScript(()=>localStorage.setItem('oneconnect.currentLevel.candidate.v1','5'));
  await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  await p.frameLocator('#iframe').locator('#oc-loading').waitFor({state:'hidden',timeout:60000});
  const f=p.frames().find(x=>x!==p.mainFrame());
  await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu');
  const source=await f.evaluate(()=>oneConnectLevels.levels);
  const challenge=nativeConfig.fromSource(source,{sourceLevel:level,typeCount:10,seconds:150,seed:4242});
  // This probe exercises the exact config contract for the separately developed
  // runtime. It deliberately does not claim that the challenge UI is integrated.
  await f.evaluate(e=>{const idx=oneConnectLevels.levels.findIndex(x=>x.level===e.level);oneConnectLevels.levels[idx]=e;const entry=oneConnectLevelCycle.entry;oneConnectLevelCycle.entry=l=>l===e.level?e:entry(l);window.oneConnectChallengeRuntime={isActive:()=>true,state:()=>({levelId:e.level})};cr_getC2Runtime().all_global_vars.find(v=>v.name==='level').data=e.level;},challenge);
  await f.evaluate(()=>c2_callFunction('levelStart'));
  await f.waitForFunction(l=>oneConnectHost.events().some(e=>e.type==='game.board_configured'&&e.detail.level===l),level,{timeout:15000});
  await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='game'&&cr_getC2Runtime().types.t5.instances.length>0);
  await p.waitForTimeout(1100);
  const expect=await f.evaluate(l=>({mask:oneConnectLevelCycle.entry(l).generator.mask,event:oneConnectHost.events().filter(e=>e.type==='game.board_configured').at(-1),errors:oneConnectHost.events().filter(e=>e.type==='config.board_error')}),level);
  const state=await f.evaluate(snapshot);
  assert.equal(state.v.level,level);assert.equal(state.v.ROWS_COUNT,expect.mask.length);assert.equal(state.v.COLUMNS_COUNT,expect.mask[0].length);
  assert(state.v.timer>=145&&state.v.timer<=150,'native timer must use challenge config of 150s: '+state.v.timer);
  const actual=Array.from({length:state.v.ROWS_COUNT},()=>Array(state.v.COLUMNS_COUNT).fill(0));
  state.tiles.forEach(t=>actual[t.row-1][t.col-1]=1);
  assert.deepEqual(actual,expect.mask);
  assert.equal(expect.event.detail.tileCount,state.tiles.length);assert.equal(expect.errors.length,0);
  assert.equal(await f.evaluate(()=>oneConnectProgress.get()),5,'mainline level remains distinct from challenge source');
  const pair=pairFor(state);assert(pair,'native generator must give a legal pair');
  const outer=await p.locator('#iframe').boundingBox();
  for(const t of pair){await p.mouse.click(outer.x+t.x,outer.y+t.y);await p.waitForTimeout(130);}
  await f.waitForFunction(n=>cr_getC2Runtime().types.t5.instances.length===n-2,state.tiles.length,{timeout:10000});
  assert.deepEqual(errors,[]);
  console.log('native source '+level+' '+state.v.ROWS_COUNT+'×'+state.v.COLUMNS_COUNT+', '+state.tiles.length+' actual tiles, genuine match PASS');
  await c.close();
 }
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
