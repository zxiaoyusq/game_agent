const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'analysis/v232_online_candidate'),evidence=path.resolve(process.argv[3]||'tests/evidence/v234-calendar-geometry');
const sourceEntry=path.join(root,'game','game.html');
const server=http.createServer((req,res)=>{const url=decodeURIComponent(new URL(req.url,'http://localhost').pathname),f=url==='/game/index.html'&&fs.existsSync(sourceEntry)?sourceEntry:path.resolve(root,'.'+url);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.json':'application/json'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 fs.mkdirSync(evidence,{recursive:true});const p=await browser.newPage({viewport:{width:390,height:844},locale:'en-US'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://www.hippoobox.com/**',r=>r.fulfill({contentType:'application/javascript',body:'window.h5sdk={init(){},gameLoadingCompleted(){},athenaSend(){},adConfig(){},adBreak(){}}'}));
 await p.addInitScript(()=>{localStorage.setItem('oneconnect.currentLevel.candidate.v1','8');});
 await p.goto('http://127.0.0.1:'+server.address().port+'/index.html',{waitUntil:'domcontentloaded'});const ui=p.frameLocator('#iframe');const menuFrame=async()=>{await ui.locator('#oc-loading').waitFor({state:'hidden',timeout:60000});const frame=p.frames().find(x=>x!==p.mainFrame());await frame.waitForFunction(()=>window.cr_getC2Runtime?.()?.running_layout?.name==='menu');return frame;};let f=await menuFrame();
 const panel=ui.locator('#oc-challenge');await ui.locator('#oc-challenge-entry').click();await panel.locator('[data-phase=ready]').waitFor();await p.waitForTimeout(500);
 if(process.argv.includes('--network')){
  const day=await f.evaluate(()=>Math.floor(Date.now()/86400000)),ctx=p.context();
  await ctx.setOffline(true);await f.waitForFunction(()=>navigator.onLine===false);
  await f.evaluate(d=>oneConnectDailyChallenge.open(d),day);
  assert(await panel.locator('[data-phase=ready]').isVisible(),'today still playable offline');
  const state=await f.evaluate(()=>oneConnectHost.events().filter(e=>e.type==='online.status_result'&&e.detail.feature==='challenge').at(-1).detail);
  assert.equal(state.connected,false,'offline archive readiness must not be reported as internet connectivity');
  await f.evaluate(d=>oneConnectDailyChallenge.open(d-1),day);const ad=panel.locator('[data-action=unlock-past]');await ad.waitFor();assert(await ad.isDisabled(),'locked date requires real reward adapter while offline');
  await ctx.setOffline(false);await f.waitForFunction(()=>navigator.onLine===true);await f.evaluate(d=>oneConnectDailyChallenge.open(d-1),day);assert(await ad.isEnabled(),'reconnection enables eligible unlocked-ad request');
  const next=await f.evaluate(()=>oneConnectHost.events().filter(e=>e.type==='online.status_result'&&e.detail.feature==='challenge').at(-1).detail);assert.equal(next.connected,true,'locked archive is not evidence of offline state');
  assert.deepEqual(errors,[]);console.log('Challenge device-network signal and archive accessibility remain separate; offline today and blocked ad, reconnect CTA recovered PASS');return;
 }
 if(process.argv.includes('--hud')){
  const icon=ui.locator('#oc-challenge-hud-icon'),records=[];
  const checkHud=async(challenge,name)=>{await f.waitForFunction(active=>oneConnectChallengeRuntime.isActive()===active&&cr_getC2Runtime().running_layout.name==='game'&&cr_getC2Runtime().types.t5.instances.length>0,challenge);await p.waitForTimeout(650);const actual=await f.evaluate(()=>{const r=cr_getC2Runtime(),badge=r.types.t24.instances.find(x=>x.uid===32),number=r.types.t25.instances.find(x=>x.uid===34),level=r.all_global_vars.find(x=>x.name==='level').data;return {level,number:number.text,badgeVisible:badge.visible,numberVisible:number.visible,icon:document.querySelector('#oc-challenge-hud-icon')?.getAttribute('src')};});assert.equal(actual.number,String(actual.level));assert.equal(actual.badgeVisible,!challenge);assert.equal(actual.numberVisible,!challenge);assert.equal(await icon.isVisible(),challenge);if(challenge)assert.equal(actual.icon,'images/ui-challenge-entry.webp');records.push({name,actual});await p.screenshot({path:path.join(evidence,`hud-${name}.png`)});};
  await panel.locator('[data-action=play]').click();await checkHud(true,'challenge');await f.evaluate(()=>c2_callFunction('levelFailQuit'));await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu'&&!oneConnectChallengeRuntime.isActive());assert.equal(await icon.isVisible(),false);
  await p.reload({waitUntil:'domcontentloaded'});f=await menuFrame();await ui.locator('#oc-challenge-entry').click();await panel.locator('[data-phase=playing]').waitFor();await panel.locator('[data-action=play]').click();await checkHud(true,'resumed');await f.evaluate(()=>c2_callFunction('levelFailQuit'));await f.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu'&&!oneConnectChallengeRuntime.isActive());assert.equal(await icon.isVisible(),false);
  await f.evaluate(()=>c2_callFunction('levelStart'));await checkHud(false,'mainline');assert.deepEqual(errors,[]);fs.writeFileSync(path.join(evidence,'hud.json'),JSON.stringify(records,null,2));console.log('Challenge native HUD replacement, source level unchanged, exit and resume restore, mainline badge untouched PASS');return;
 }
 const report=[];
 for(const size of [{width:390,height:844},{width:320,height:720},{width:430,height:932},{width:720,height:480}]){
  await p.setViewportSize(size);await f.evaluate(()=>oneConnectI18n.set('zh'));await p.waitForTimeout(300);
  const day=await f.evaluate(()=>Math.floor(Date.now()/86400000));
  const select=async(d)=>{for(let i=0;i<3&&!await panel.locator(`[data-day="${d}"]`).count();i++)await panel.locator('.oc-ch-month button').first().click();await panel.locator(`[data-day="${d}"]`).click();await f.waitForFunction(d=>Number(document.querySelector('#oc-challenge .oc-ch-day.selected').dataset.day)===d&&!document.querySelector('#oc-challenge .oc-ch-day.selected').disabled,d);};
  await f.evaluate(d=>oneConnectDailyChallenge.open(d),day);await panel.locator('[data-phase=ready]').waitFor();
  const geom=()=>panel.locator('.oc-ch-card').evaluate(e=>{const rect=q=>{let x=e.querySelector(q)||e;if(!x)return null;let r=x.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10)};return {card:rect('.invalid'),calendar:rect('.oc-ch-calendar'),preview:rect('.oc-ch-history-preview'),gift:rect('.oc-ch-gift'),cta:rect('.oc-ch-history-actions'),board:rect('.oc-ch-grid'),cells:e.querySelectorAll('.oc-ch-cell').length,fits:e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1};});
  const baseline=await geom();const invariant=g=>[g.card,g.calendar,g.preview,g.gift,g.cta];assert(baseline.fits,JSON.stringify({size,baseline}));await p.screenshot({path:path.join(evidence,`${size.width}x${size.height}-today.png`)});
  const samples=[];for(let i=1;i<=24;i++){await select(day-i);const g=await geom();samples.push(g);assert.deepEqual(invariant(g),invariant(baseline),JSON.stringify({size,day:day-i,baseline,g}));assert(g.fits,JSON.stringify({size,day:day-i,g}));assert(g.board[1]>=g.preview[1]-.1&&g.board[1]+g.board[3]<=g.preview[1]+g.preview[3]+.1,'board fits preview');}
  assert(new Set(samples.map(g=>g.cells)).size>1,'multiple board shapes exercised');report.push({size,baseline,samples});await p.screenshot({path:path.join(evidence,`${size.width}x${size.height}-past.png`)});
 }
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(evidence,'geometry.json'),JSON.stringify(report,null,2));console.log('Daily Challenge calendar: 24 past dates and today across four viewports, invariant card/calendar/preview/gift/CTA geometry and no overflow PASS');
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
