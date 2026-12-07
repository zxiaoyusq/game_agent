import { chromium } from '../.game-agent/browser/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, extname, join, sep } from 'node:path';
import assert from 'node:assert/strict';
import { offlineCandidate } from './offline-candidate.mjs';
import { compareSample } from '../tools/harvest-perf-compare.mjs';

const root=resolve('.game-agent/build'), out=resolve('evidence/harvest-code');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.mp3':'audio/mpeg','.glb':'model/gltf-binary'};
await mkdir(out,{recursive:true});
const server=createServer(async (req,res)=>{
 try {
  const path=decodeURIComponent(new URL(req.url,origin).pathname).slice(1) || 'index.html';
  const full=resolve(root,path);
  if (!(full===join(root,'index.html') || full.startsWith(join(root,'game')+sep) || full===join(root,'public/assets/harvest93047/field-red-soil-256.webp'))) return res.writeHead(404).end();
  const data=await readFile(full);
  const etag='"'+data.length+'-'+path+'"';
  const headers={'Content-Type':mime[extname(full)]||'application/octet-stream','Cache-Control':'public, max-age=3600',ETag:etag};
  if(req.headers['if-none-match']===etag) return res.writeHead(304,headers).end();
  res.writeHead(200,headers).end(data);
 } catch {res.writeHead(404).end();}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin=`http://127.0.0.1:${server.address().port}`;
const report={entry:'index.html → game/index.html',external:'abort non-project traffic before send',scenes:[],ok:false};
let browser;
const save=async()=>{
 const data=JSON.stringify(report,null,2)+'\n';
 await writeFile(join(out,'check.json'),data);
 await writeFile('evidence/import-browser.json',data);
};
try {
 browser=await chromium.launch({args:['--enable-unsafe-swiftshader']}); report.browser=browser.version();
 for(const [width,height,isMobile] of [[1280,800,false],[390,844,true],[320,568,true]]) {
  const scene={width,height,isMobile,blocked:[],errors:[],shots:[]}; report.scenes.push(scene);
  const context=await browser.newContext({viewport:{width,height},isMobile,hasTouch:isMobile,deviceScaleFactor:1,serviceWorkers:'block'});
  await context.route('**/*',route=>{
   const url=route.request().url(); if(new URL(url).origin===origin) return route.continue();
   scene.blocked.push(url);return route.abort('blockedbyclient');
  });
  const page=await context.newPage();
  page.on('pageerror',e=>scene.errors.push(String(e)));
  page.on('response',r=>{if(new URL(r.url()).origin===origin&&r.status()>=400)scene.errors.push(`${r.status()} ${new URL(r.url()).pathname}`);});
  const shot=async name=>{const file=`${width}x${height}-${name}.png`;await page.screenshot({path:join(out,file),timeout:15000});scene.shots.push(file);};
  try {
   await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
   const f=await (await page.waitForSelector('#iframe')).contentFrame();
   await f.waitForFunction(()=>['ready','fallback'].includes(document.documentElement.dataset.harvestStartup)&&!document.querySelector('#application-splash-wrapper')&&window.CarMovement?.instance?.allow_input&&window.HarvestWeekUi,undefined,{timeout:20000});
   const read=()=>f.evaluate(()=>{
    const p=window.CarMovement.instance.entity.getPosition();const c=document.querySelector('canvas');
    return {x:p.x,z:p.z,cargo:window.Trunk.instance.current,harvested:window.Trunk.instance.harvestedUnits||0,canvas:[c.width,c.height],capabilities:HarvestWeek.capabilities,modal:!!document.querySelector('.hw')};
   });
   scene.startup=await f.evaluate(()=>document.documentElement.dataset.harvestStartup);
   assert.ok(await f.locator('canvas#application-canvas').isVisible());
   scene.start=await read(); assert.ok(scene.start.canvas.every(n=>n>0)); assert.ok(!Object.values(scene.start.capabilities).some(Boolean)&&!scene.start.modal);
   if(isMobile) {
    const cdp=await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(width*.84),y:Math.round(height*.89)}]});
    await page.waitForTimeout(1500);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   } else {
    await f.locator('canvas#application-canvas').focus();await page.keyboard.down('ArrowUp');await page.waitForTimeout(1500);await page.keyboard.up('ArrowUp');
   }
   scene.end=await read(); scene.moved=Math.hypot(scene.end.x-scene.start.x,scene.end.z-scene.start.z);
   await shot('offline-farm'); assert.ok(scene.moved>.12,'real input did not move the vehicle');
   assert.ok(scene.end.harvested>scene.start.harvested && scene.end.cargo>0, 'native cutter and cargo');
   scene.dayGift=await f.evaluate(async()=>({progress:await HarvestG4.giftProgress(),farm:await HarvestG4.taskProgress()}));
   if(isMobile) {
    // Native harvest above; position-only fixture to isolate the real physics barn trigger.
    await f.evaluate(()=>{
     window.__sales=[];
     window.addEventListener('harvest:delivery-settled', e=>__sales.push(e.detail.units));
     const car=CarMovement.instance.entity, barn=Barn.instance.entity.getPosition();
     car.rigidbody.teleport(barn.x,car.getPosition().y,barn.z);
     car.rigidbody.linearVelocity=pc.Vec3.ZERO;
    });
    await f.waitForFunction(()=>window.__sales.length===1&&Trunk.instance.current===0,undefined,{timeout:12000});
    await page.waitForTimeout(400);
    scene.sale=await f.evaluate(()=>({units:__sales.slice(),cash:GameManager.instance.money,inside:Barn.instance.inside}));
    assert.equal(scene.sale.units.length,1); assert.ok(scene.sale.cash>0);
    await shot('offline-native-sale');
    // Seed only prerequisite progress in isolated storage; finish through native unloading and claim transaction.
    await f.evaluate(async()=>{
     const cfg=HarvestG4.config, d=new Date();
     const day=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
     const db=await new Promise((ok,no)=>{const r=indexedDB.open(cfg.taskStorageName);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
     await new Promise((ok,no)=>{const t=db.transaction(cfg.taskStore,'readwrite');t.oncomplete=ok;t.onabort=()=>no(t.error);t.objectStore(cfg.taskStore).put({day,harvested:cfg.taskHarvest,sales:0,tokens:7,claimedDay:null},'progress');});
     db.close(); Trunk.instance.current_crops_harvested[0]=cfg.loadThreshold+20;
    });
    const notice=f.locator('.hg-task-notice');
    await f.locator('.hg-task-notice[data-kind=ready]').waitFor({state:'visible',timeout:12000});
    await shot('L-H2-ready-ledger-fixture');
    scene.taskClaims=await f.evaluate(async()=>{
     const results=await Promise.all([HarvestG4.claimTask(),HarvestG4.claimTask()]);
     return results.map(r=>({status:r.status,tokens:r.tokens}));
    });
    assert.deepEqual(scene.taskClaims.map(r=>r.status).sort(),['claimed','granted']);
    assert.ok(scene.taskClaims.every(r=>r.tokens===8));
    await f.locator('.hg-task-notice[data-kind=granted]').waitFor({state:'visible'});
    await shot('L-H5-receipt-ledger-fixture');
    assert.equal(await notice.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
   }
   if(isMobile) {
    await f.evaluate(async()=>{
     const self={player:'fixture-self',name:'Fixture Farm',rank:14,points:190};
     const leader={player:'fixture-other',name:'Fixture Orchard',rank:1,points:550};
     const week=42;
     let mode='online';
     const session=HarvestWeek.session({
      authorize:async()=>mode==='denied'?{status:'denied'}:{status:'authorized',country:'NG',countries:['NG','PK','IN'],scope:'browser-only',player:self.player,week},
      verify:async(kind,value)=>kind==='snapshot'||(kind==='delivery'&&value.id==='fixture-sale')||(kind==='ack'&&value.proof==='fixture-ack'),
      assignDelivery:async({units})=>({id:'fixture-sale',units}),
      read:async q=>mode==='offline'?{status:'offline'}:mode==='unavailable'?{status:'error'}:{status:'confirmed',country:q.country,week,rows:q.country==='IN'?[]:q.view==='near'?[self]:[leader,{player:'fixture-second',name:'Fixture Vale',rank:2,points:480},{player:'fixture-third',name:'Fixture Acres',rank:3,points:430}],self:q.country==='IN'?null:self,history:[{country:q.country,player:self.player,week:41,status:'frozen',rank:14},{country:q.country,player:self.player,week:40,status:'finalizing'}]},
      connection:async()=>{await new Promise(r=>setTimeout(r,700));return 'reachable';}
     });
     window.__weekFixture={session,mode:v=>{mode=v;}};
     HarvestWeekUi.mount(session);
    });
    const box=f.locator('.hw'); const state=kind=>f.locator(`.hw[data-state="${kind}"]`).waitFor({state:'visible',timeout:8000});
    await state('board');
    const colors=await box.locator('tbody tr').evaluateAll(rows=>rows.map(row=>getComputedStyle(row).backgroundColor));
    assert.equal(colors.length,3); assert.equal(colors[0],colors[2]); assert.notEqual(colors[0],colors[1]);
    await box.locator('.hw-subtitle img[src$="/calendar.png"]').waitFor();
    await box.locator('.hw-first').waitFor(); await box.locator('.hw-person[data-self]').waitFor(); await shot('R3-36-board-fixture');
    await box.locator('[data-country=PK]').click(); await state('board'); assert.equal(await box.locator('[data-country=PK]').getAttribute('aria-pressed'),'true');
    await box.locator('footer button').first().click(); await box.locator('tbody tr[data-self]').waitFor(); await shot('R3-33-near-fixture');
    await box.locator('footer button').last().click(); await state('history'); assert.equal(await box.locator('.hw-record').count(),2); await shot('R3-37-history-fixture');
    await box.locator('footer button').click(); await state('board'); await box.locator('[data-country=IN]').click(); await state('board'); assert.equal(await box.locator('table').count(),0); await shot('R3-33-empty-fixture');
    await f.evaluate(async()=>{const {session:s,mode}=__weekFixture;await s.read('top','PK');const a=await s.observePaidSale(240),b=await s.observePaidSale(240);if(!a||b)throw Error('fixture sale idempotency');mode('offline');await s.read('top');});
    await state('offline'); await box.locator('.hw-record').waitFor(); await shot('R3-32-offline-confirmed-fixture');
    await box.locator('.hw-action').click(); await state('checking'); await shot('R3-32-checking-fixture'); await state('restored'); await shot('R3-32-recovered-unacknowledged-fixture');
    scene.queue=await f.evaluate(async()=>{const s=__weekFixture.session;return [ (await s.pending()).length,await s.acknowledge({id:'fixture-sale'}),await s.acknowledge({id:'fixture-sale',proof:'fixture-ack'}),await s.acknowledge({id:'fixture-sale',proof:'fixture-ack'}),(await s.pending()).length];});
    assert.deepEqual(scene.queue,[1,false,true,false,0]);
    await f.evaluate(async()=>{const {session:s,mode}=__weekFixture;mode('unavailable');await s.read('top');}); await state('unavailable');await shot('R3-35-unavailable-fixture');
    await f.evaluate(async()=>{const {session:s,mode}=__weekFixture;mode('denied');await s.open();}); await state('denied');await shot('R3-denied-fixture');
    await f.evaluate(async()=>{const {session:s,mode}=__weekFixture;HarvestG4.setStandaloneLocale('ar');mode('online');await s.open();}); await state('board');assert.equal(await box.getAttribute('dir'),'rtl');await shot('R3-34-rtl-fixture');
    await box.locator('.hw-close').click(); await box.waitFor({state:'detached'}); assert.equal(await f.evaluate(()=>CarMovement.instance.allow_input),true);
    await f.evaluate(()=>{
     __weekFixture.session.dispose(); HarvestG4.setStandaloneLocale('en');
     HarvestG4.configureAds(null); UpgradeScreen.instance.show();
    });
    const buttons = await f.evaluate(()=>{
     const s=UpgradeScreen.instance;
     return ['spread','capacity','speed','skin_02','skin_03','skin_04'].map(k=>{
      const button=s[k+'_ad_button'];
      return {enabled:button.enabled, child:button.children.map(n=>n.name)};
     });
    });
    scene.garageButtons=buttons; assert.ok(buttons.every(b=>b.enabled));
    await page.waitForTimeout(350); await shot('garage-seven-placement-visual');
    await f.evaluate(()=>{UpgradeScreen.instance.skin_02_button.button.fire('click');});
    const feedback=f.locator('.harvest-ad-feedback[open]'); await feedback.waitFor({timeout:5000});
    assert.equal(await feedback.getAttribute('data-placement'),'skin-02');
    scene.adStatus=await feedback.getAttribute('data-status');
    assert.equal(scene.adStatus,await f.evaluate(()=>navigator.onLine?'unavailable':'offline'));
    await shot('garage-ad-unavailable'); await feedback.locator('button').click();
    assert.equal(await f.evaluate(()=>UpgradeScreen.instance.skin_02_ad_watched),false);
    await f.evaluate(()=>{
     UpgradeScreen.instance.hide();
     const crop=pc.Application.getApplication().root.findOne(n=>!!n.script?.plotField?.current_harvest)?.script.plotField.current_harvest;
     if (!crop) throw Error('crop fixture unavailable');
     crop.script.harvest.grow_progress=.35;
     GrowScreen.instance.show({current_harvest:crop});
    });
    await f.waitForFunction(()=>Boolean(HarvestPlantSkin.report().grow),undefined,{timeout:5000});
    const grow=await f.evaluate(()=>{
      const g=GrowScreen.instance, c=document.querySelector('canvas'), app=pc.Application.getApplication();
      const rect=e=>{const p=e.element.screenCorners; return {left:p[0].x*c.clientWidth/app.graphicsDevice.width,right:p[1].x*c.clientWidth/app.graphicsDevice.width,height:(p[3].y-p[0].y)*c.clientHeight/app.graphicsDevice.height};};
      const close=rect(g.close_button), title=rect(g.cont.findByName('CropPanelTitlePlate'));
      return {width:close.right-close.left,height:close.height, gap:close.left-title.right};
    });
    scene.growClose=grow; assert.ok(grow.width>=44&&grow.height>=44&&grow.gap>0,JSON.stringify(grow));
    await shot('growth-topbar');
    await f.waitForFunction(()=>GrowScreen.instance.timer_click<=0);
    await f.evaluate(()=>{GrowScreen.instance.grow_ad_button.button.fire('click');});
    await feedback.waitFor({timeout:5000});
    assert.equal(await feedback.getAttribute('data-placement'),'crop-growth');
    assert.equal(await feedback.getAttribute('data-status'),scene.adStatus);
    await shot('growth-ad-offline-feedback');
    await feedback.locator('button').click();
    assert.ok(await f.evaluate(()=>GrowScreen.instance.current_harvest.grow_progress<1),'no rewarded skip');
   }
   assert.deepEqual(scene.errors,[]); scene.ok=true;
  } catch(e) {scene.failure=String(e);scene.ok=false;await shot('failure').catch(()=>{});}
  await context.close();await save();
  console.log(JSON.stringify({width,height,ok:scene.ok,moved:scene.moved,failure:scene.failure,errors:scene.errors}));
 }
 report.ok=report.scenes.every(s=>s.ok);
 if(!report.ok) process.exitCode=1;
 else {
  report.candidate=await offlineCandidate(root,out); console.log(JSON.stringify(report.candidate));
  const {files}=JSON.parse(await readFile(join(out,'candidate-sha256.json'),'utf8'));
  report.perf=await compareSample(browser,origin,out,report.candidate,files);
  if(report.perf.tag==='baseline') {
   const dir=join(out,'perf-baseline');
   await copyFile(join(out,report.candidate.filename),join(dir,report.candidate.filename));
   await copyFile(join(out,'candidate-sha256.json'),join(dir,'baseline-sha256.json'));
  }
  report.ok=report.perf.ok;
  if(!report.ok) process.exitCode=1;
 }
} finally { await browser?.close();server.close();await save(); }
