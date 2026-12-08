const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {snapshot,pairFor}=require('./v230-browser-regression.cjs');
const root=path.resolve(process.argv[2]);
const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.json':'application/json'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const c=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'}),p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.route('https://www.hippoobox.com/**',r=>r.abort());
 await c.addInitScript(()=>{const set=(k,v)=>{if(localStorage.getItem(k)===null)localStorage.setItem(k,v);};set('oneconnect.currentLevel.candidate.v1','5');set('oneconnect.theme-tool.candidate.v1','4');set('oneconnect.hammer.candidate.v1','3');set('oneconnect.daily.v1',JSON.stringify({v:1,day:Math.floor(Date.now()/86400000),tokens:7,daily:false,challenge:false,bonus:false,levels:[],extraTools:{theme:2,shuffle:3,hint:4}}));});
 await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');const ui=p.frameLocator('#iframe');
 async function frame(){await ui.locator('#oc-loading').waitFor({state:'hidden',timeout:60000});const f=p.frames().find(x=>x!==p.mainFrame());await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu');return f;}
 let f=await frame();const panel=ui.locator('#oc-challenge');
 async function watchMotion(){await f.evaluate(()=>{const m=oneConnectUiMotion,old=m.open;window.__challengeMotion=[];m.open=function(el,target,...args){old.call(this,el,target,...args);if(el.id==='oc-challenge'||el.id==='oc-daily-received'){const a=target.getAnimations().find(x=>x.effect.getKeyframes().some(k=>String(k.transform).includes('scale(0.84)')||String(k.transform).includes('scale(.84)')));window.__challengeMotion.push({id:el.id,duration:a&&a.effect.getTiming().duration});}}});}
 await watchMotion();
 const mainKeys=['oneconnect.currentLevel.candidate.v1','oneconnect.round.score-candidate.v1','oneconnect.user-level.candidate.v1','oneconnect.hammer.candidate.v1','oneconnect.theme-tool.candidate.v1','oneconnect.daily.v1','oneconnect.online.weekly.race.v1'];
 const main=()=>f.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)])),mainKeys);
 await ui.locator('#oc-challenge-entry').click();await panel.locator('[data-phase=ready]').waitFor();await p.waitForTimeout(250);assert.deepEqual(await f.evaluate(()=>__challengeMotion),[{id:'oc-challenge',duration:200}]);await p.screenshot({path:path.join(root,'../native-challenge-entry.png')});
 const before=await main(),expected=await f.evaluate(()=>({source:oneConnectDailyChallenge.state().sourceLevel,mask:oneConnectLevels.levels.find(e=>e.level===oneConnectDailyChallenge.state().sourceLevel).generator.mask}));
 await panel.locator('[data-action=play]').click();
 async function game(){await f.waitForFunction(()=>oneConnectChallengeRuntime.isActive()&&cr_getC2Runtime().running_layout.name==='game'&&cr_getC2Runtime().types.t5.instances.length>0,null,{timeout:20000});await f.waitForFunction(()=>!!oneConnectChallengeRuntime.capture(),null,{timeout:15000});await p.waitForTimeout(800);}
 await game();assert(await panel.isHidden());assert.equal(await panel.locator('[data-cell]').count(),0);
 let state=await f.evaluate(snapshot);assert.equal(state.v.level,expected.source);assert.equal(state.v.ROWS_COUNT,expected.mask.length);assert.equal(state.v.COLUMNS_COUNT,expected.mask[0].length);
 assert.equal(state.tiles.length,expected.mask.flat().filter(Boolean).length);assert(state.v.timer>=145&&state.v.timer<=150);
 await p.screenshot({path:path.join(root,'../native-challenge-playing.png')});
 if(process.argv.includes('--fail')){
  assert(await match());
  await f.evaluate(()=>{cr_getC2Runtime().all_global_vars.find(v=>v.name==='timer').data=1;});
  const result=ui.locator('.oc-result-candidate');await result.waitFor({state:'visible',timeout:15000});assert(await result.evaluate(e=>e.classList.contains('fail')));assert(await result.locator('.optional-reward').isHidden());
  await result.locator('.retry').click();await panel.locator('[data-phase=ready]').waitFor({timeout:15000});assert.deepEqual(await main(),before);assert.equal(await f.evaluate(()=>oneConnectDailyChallenge.state().outcome),'fail');
  await panel.locator('[data-action=play]').click();await game();assert.equal((await f.evaluate(snapshot)).tiles.length,state.tiles.length);assert.deepEqual(await f.evaluate(()=>oneConnectChallengeRuntime.capture().tools),{theme:1,hammer:1,shuffle:1,hint:1});
  await f.evaluate(()=>c2_callFunction('levelFailQuit'));await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu'&&!oneConnectChallengeRuntime.isActive());assert.deepEqual(await main(),before);
  await f.evaluate(()=>c2_callFunction('levelStart'));await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='game'&&cr_getC2Runtime().types.t5.instances.length>0);assert.equal((await f.evaluate(snapshot)).v.level,5);
  assert.deepEqual(errors,[]);console.log('Native timeout, retry, mainline exit and real level continuation PASS');return;
 }
 if(process.argv.includes('--tools')){
  const theme=ui.locator('#oc-theme-tool'),hammer=ui.locator('#oc-hammer');
  assert.equal(await theme.locator('span').innerText(),'1');assert.equal(await hammer.locator('span').innerText(),'1');
  for(const k of ['shuffle','hint'])assert.equal(await ui.locator('[data-tool-id='+k+'] span').innerText(),'1');
  await theme.click();await f.waitForFunction(()=>oneConnectChallengeRuntime.toolStock('theme')===0);await p.waitForTimeout(1700);
  assert.equal(await theme.locator('span').innerText(),'0');
  let count=(await f.evaluate(snapshot)).tiles.length;await hammer.click();await f.waitForFunction(n=>cr_getC2Runtime().types.t5.instances.length===n-2,count,{timeout:10000});await f.waitForFunction(()=>oneConnectChallengeRuntime.toolStock('hammer')===0);await p.waitForTimeout(1200);
  for(const k of ['shuffle','hint']){const tool=ui.locator('[data-tool-id='+k+']'),box=await tool.boundingBox();await p.mouse.click(box.x+box.width*.35,box.y+box.height*.5);await f.waitForFunction(kind=>oneConnectChallengeRuntime.toolStock(kind)===0,k,{timeout:10000});await p.waitForTimeout(1700);assert.equal(await tool.locator('span').innerText(),'0');}
  const events=await f.evaluate(()=>oneConnectHost.events().map(e=>e.type));for(const type of ['candidate.theme_switch','game.hammer','game.shuffle','game.hint'])assert(events.includes(type),type);
  assert.deepEqual(await main(),before);assert(await ui.locator('#oc-tool-reward').isHidden());
  await f.waitForFunction(()=>{const s=oneConnectDailyChallenge.state();return s.nativeSnapshot&&Object.values(s.nativeSnapshot.tools).every(v=>v===0);});
  await theme.click();await hammer.click();
  for(const k of ['shuffle','hint']){const box=await ui.locator('[data-tool-id='+k+']').boundingBox();await p.mouse.click(box.x+box.width*.35,box.y+box.height*.5);}
  await p.waitForTimeout(500);assert(await ui.locator('#oc-tool-reward').isHidden());assert.deepEqual(await main(),before);assert.deepEqual(await f.evaluate(()=>oneConnectChallengeRuntime.capture().tools),{theme:0,hammer:0,shuffle:0,hint:0});
  const saved=await f.evaluate(()=>oneConnectDailyChallenge.state().nativeSnapshot);
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:60000});await c.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});f=await frame();
  await ui.locator('#oc-challenge-entry').click();await panel.locator('[data-phase=playing]').waitFor();await panel.locator('[data-action=play]').click();await game();
  assert.deepEqual(await f.evaluate(()=>oneConnectChallengeRuntime.capture().tools),saved.tools);assert.deepEqual(await f.evaluate(()=>oneConnectChallengeRuntime.capture().board),saved.board);assert.deepEqual(await main(),before);
  console.log('All four original native tools consume only challenge stock, no mainline debit or ad popup PASS');return;
 }
 async function match(){const s=await f.evaluate(snapshot);if(!s.tiles.length)return false;const pair=pairFor(s);if(!pair)return false;const outer=await p.locator('#iframe').boundingBox();for(const t of pair){await p.mouse.click(outer.x+t.x,outer.y+t.y);await p.waitForTimeout(125);}await f.waitForFunction(n=>cr_getC2Runtime().types.t5.instances.length<n,s.tiles.length,{timeout:10000});await p.waitForTimeout(400);return true;}
 assert(await match());
 await f.waitForFunction(n=>{const s=oneConnectDailyChallenge.state();return s.nativeSnapshot&&s.nativeSnapshot.board.flat().filter(Boolean).length===n-2;},state.tiles.length,{timeout:12000});
 const checkpoint=await f.evaluate(()=>oneConnectDailyChallenge.state().nativeSnapshot);assert.deepEqual(await main(),before,'native match must not change mainline raw storage');
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:60000});await c.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});f=await frame();await watchMotion();
 await ui.locator('#oc-challenge-entry').click();await panel.locator('[data-phase=playing]').waitFor();await panel.locator('[data-action=play]').click();await game();
 const resumed=await f.evaluate(()=>oneConnectChallengeRuntime.capture());assert.deepEqual(resumed.board,checkpoint.board,'native snapshot exactly resumes offline');assert.deepEqual(resumed.tools,checkpoint.tools);assert(resumed.timer<=checkpoint.timer&&resumed.timer>=checkpoint.timer-4);
 assert.deepEqual(await main(),before);
 if(process.argv.includes('--partial')){console.log('Native challenge UI, actual configured board, real match + offline resume + mainline isolation PASS');return;}
 for(let i=0;i<80;i++){await f.waitForFunction(()=>!oneConnectGravityRuntime.state().moving&&!oneConnectShuffleMotionCandidate.state().moving);if((await f.evaluate(snapshot)).tiles.length===0)break;if(!await match())await p.waitForTimeout(350);}
 const result=ui.locator('.oc-result-candidate');await f.waitForFunction(()=>oneConnectHost.events().some(e=>e.type==='screen.SCREEN_BONUS'),null,{timeout:20000});await p.waitForTimeout(700);
 if(!await result.isVisible()){const outer=await p.locator('#iframe').boundingBox();await p.mouse.click(outer.x+outer.width/2,outer.y+outer.height/2);}
 try{await result.waitFor({state:'visible',timeout:20000});}catch(e){console.log('native challenge result diagnostic',await f.evaluate(()=>({state:oneConnectDailyChallenge.state(),runtime:oneConnectChallengeRuntime.state(),events:oneConnectHost.events().slice(-20),globals:cr_getC2Runtime().all_global_vars.map(v=>[v.name,v.data])})));await p.screenshot({path:path.join(root,'../native-challenge-result-diagnostic.png')});throw e;}
 assert(await result.evaluate(e=>e.classList.contains('win')));assert(await result.locator('.optional-reward').isHidden());
 const terminal=await f.evaluate(()=>({capture:oneConnectChallengeRuntime.capture(),state:oneConnectDailyChallenge.state(),runtime:oneConnectChallengeRuntime.state(),events:oneConnectHost.events().slice(-12),counter:cr_getC2Runtime().types.t32.instances[0]?.instance_vars,arr:cr_getC2Runtime().types.t0.instances[0]?.arr,tiles:cr_getC2Runtime().types.t5.instances.length}));
 await result.locator('.next').click();try{await panel.locator('[data-phase=complete]').waitFor({timeout:15000});}catch(e){console.log('terminal',JSON.stringify(terminal));console.log('after next',JSON.stringify(await f.evaluate(()=>({state:oneConnectDailyChallenge.state(),runtime:oneConnectChallengeRuntime.state(),layout:cr_getC2Runtime().running_layout.name,events:oneConnectHost.events().slice(-20)}))));await p.screenshot({path:path.join(root,'../native-challenge-result-next-diagnostic.png')});throw e;}assert.deepEqual(await main(),before);
 await p.waitForTimeout(250);await p.screenshot({path:path.join(root,'../native-challenge-complete.png')});await panel.locator('[data-action=close]').click();
 const entry=ui.locator('#oc-challenge-entry');await entry.waitFor();await f.waitForFunction(()=>document.querySelector('#oc-challenge-entry').classList.contains('has-reward'));await entry.click();await panel.locator('[data-phase=complete]').waitFor();
 await panel.locator('[data-action=claim]').click();const receipt=ui.locator('#oc-daily-received');await receipt.waitFor();await receipt.locator('button').click();await panel.locator('[data-phase=claimed]').waitFor();
 assert.deepEqual(await f.evaluate(()=>__challengeMotion.map(x=>x.id)),['oc-challenge','oc-challenge','oc-challenge','oc-daily-received']);assert(await f.evaluate(()=>__challengeMotion.every(x=>x.duration===200)));
 const langs=await f.evaluate(()=>oneConnectI18n.languages());for(const size of [{width:320,height:720},{width:390,height:844},{width:430,height:932},{width:720,height:480}]){await p.setViewportSize(size);for(const lang of langs){await f.evaluate(code=>oneConnectI18n.set(code),lang.code);const g=await panel.locator('.oc-ch-card').evaluate(e=>({w:e.clientWidth,s:e.scrollWidth,buttons:[...e.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1)}));assert(g.s<=g.w+1&&g.buttons,JSON.stringify({size,lang,g}));}}
 await p.setViewportSize({width:390,height:844});await f.evaluate(()=>oneConnectI18n.set('en'));assert.equal(await f.evaluate(()=>__challengeMotion.length),4,'locale and viewport refresh must not replay popup opening');
 await panel.locator('[data-action=close]').click();await entry.waitFor();await f.waitForFunction(()=>!document.querySelector('#oc-challenge-entry').classList.contains('has-reward'));
 assert.equal(await f.evaluate(()=>oneConnectDaily.state().tokens),8);assert(await panel.locator('[data-action=claim]').isDisabled());assert.deepEqual(errors,[]);
 console.log('Native challenge actual win, offline resume and once-only claim, mainline unchanged PASS');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
