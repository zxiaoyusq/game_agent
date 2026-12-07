import {chromium as runner} from 'playwright';
import {runBattle} from './battle-browser.mjs';
const root=process.env.PREVIEW_ROOT||'dist';
await runBattle(runner,{root,archive:root,out:process.env.CHECK_EVIDENCE?`${process.env.CHECK_EVIDENCE}/chromium.json`:'evidence/chromium.json'});

/* V1 runner retained verbatim in baseline/v1/scripts/check.mjs.
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {platform,arch} from 'node:os';
import {chromium} from 'playwright';
import {serve} from './serve.mjs';
const root=process.env.PREVIEW_ROOT||'dist';
const evidence=process.env.CHECK_EVIDENCE||'evidence';
await mkdir(evidence,{recursive:true});
const {server,url}=await serve(0,root),log={command:'npm run check',root,node:process.version,os:platform(),arch:arch(),views:[],issues:[]};
let browser;
const path=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
try{
 browser=await chromium.launch({executablePath:path,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
 log.browser=browser.version();
 const build=await readFile('evidence/build.json','utf8');log.fingerprints=JSON.parse(build).fingerprints;
 for(const [width,height] of [[360,640],[390,844],[540,900],[880,760]]){
  const desktop=width===880, context=await browser.newContext({viewport:{width,height},hasTouch:!desktop,isMobile:!desktop,locale:'zh-CN',reducedMotion:desktop?'reduce':'no-preference'});
  const record={width,height,desktop,requests:[]};log.views.push(record);
  await context.route('**/*',route=>{if(route.request().url().startsWith(url))return route.continue();log.issues.push('External request '+route.request().url());return route.abort();});
  const page=await context.newPage(),cdp=await context.newCDPSession(page);
  page.on('pageerror',err=>log.issues.push(err.message));page.on('console',msg=>{if(msg.type()==='error')log.issues.push(msg.text());});
  page.on('response',res=>{record.requests.push({path:new URL(res.url()).pathname,status:res.status()});if(res.status()>=400)log.issues.push('HTTP '+res.status()+': '+res.url());});
  page.on('requestfailed',req=>log.issues.push(req.url()+': '+req.failure()?.errorText));
  const init=performance.now();await page.goto(url);await page.getByRole('button',{name:'Play',exact:true}).waitFor();record.readyMs=Math.round(performance.now()-init);
  assert.equal(await page.locator('html').getAttribute('lang'),'en');assert.equal(await page.locator('#app').getAttribute('data-three'),'170');assert.equal(await page.evaluate(()=>navigator.language),'zh-CN');
  if(!desktop)await page.locator('#app').evaluate(el=>{el.style.setProperty('--test-top','18px');el.style.setProperty('--test-bottom','20px');el.style.setProperty('--test-left','3px');el.style.setProperty('--test-right','3px');});
  else await page.evaluate(()=>document.documentElement.style.fontSize='125%');
  await page.getByRole('button',{name:'Play',exact:true}).click();await page.getByRole('button',{name:'Skip Tutorial'}).click();
  const state=(s,timeout=8000)=>page.waitForFunction(v=>document.querySelector('#app').dataset.state===v,s,{timeout});
  const tick=()=>page.locator('#app').getAttribute('data-tick').then(Number);
  const ink=()=>page.locator('#ink').evaluate(el=>el.value);
  const teal=()=>page.locator('#teal').textContent().then(Number);
  await state('Playing');const started=performance.now();
  record.layout=await page.evaluate(()=>{
   const box=id=>{const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();return {x,y,width,height};};
   return {window:[innerWidth,innerHeight],scrollWidth:document.documentElement.scrollWidth,...Object.fromEntries(['hud','field','controls','move','aim','ink','pause'].map(id=>[id,box(id)]))};
  });
  const l=record.layout;assert(l.scrollWidth<=width);assert(l.field.y>=l.hud.y+l.hud.height);assert(l.field.y+l.field.height<=l.controls.y);assert(l.controls.y+l.controls.height<=height-(desktop?12:32));assert(l.pause.height>=44&&l.pause.width>=44);
  if(desktop){
   const z0=Number(await page.locator('#app').getAttribute('data-z'));
   await page.keyboard.down('w');await page.waitForFunction(prev=>Number(document.querySelector('#app').dataset.z)<prev-.08,z0);await page.keyboard.up('w');
   await page.mouse.move(l.field.x+l.field.width/2,l.field.y+l.field.height*.1);await page.mouse.down();await page.waitForFunction(()=>Number(document.querySelector('#teal').textContent)>9);await page.mouse.up();
   record.keyboardAndMouse=true;
  }else{
   const mid=(b,id)=>({x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.54),id});
   const a=mid(l.move,1),b=mid(l.aim,2),aUp={...a,y:a.y-28},bUp={...b,y:b.y-28};
   const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   await touch('touchStart',[a]);await touch('touchStart',[a,b]);
   await touch('touchMove',[a,bUp]);
   await page.waitForFunction(()=>Number(document.querySelector('#teal').textContent)>9&&document.querySelector('#ink').value<99);
   await touch('touchMove',[aUp,bUp]);
   await page.waitForFunction(()=>Number(document.querySelector('#app').dataset.z)<12.16);
   await touch('touchMove',[aUp,b]);
   await page.waitForFunction(()=>document.querySelector('#mode').textContent==='Diving');
   const dry=await ink();
   await page.waitForFunction(old=>document.querySelector('#mode').textContent==='Diving'&&document.querySelector('#ink').value>old+.04,dry);
   record.touch={paintedTeal:await teal(),diveInkBefore:dry,diveInkAfter:await ink()};
   await touch('touchCancel',[]);
   await page.waitForFunction(()=>!document.querySelector('.pad[data-held]')&&document.querySelector('#mode').textContent!=='Diving');
   const z=await page.locator('#app').getAttribute('data-z');await page.waitForTimeout(180);assert.equal(await page.locator('#app').getAttribute('data-z'),z);
   record.touch.cancelStopsMovement=true;
  }
  await page.waitForFunction(()=>Number(document.querySelector('#coral').textContent)>9);
  await page.screenshot({path:`${evidence}/playing-${width}.png`});
  await page.getByRole('button',{name:'Pause',exact:true}).click();await state('Paused');const stopped=await tick();await page.waitForTimeout(350);assert.equal(await tick(),stopped);
  await page.getByRole('button',{name:'Resume',exact:true}).click();await state('Playing');await page.waitForFunction(old=>Number(document.querySelector('#app').dataset.tick)>old,stopped);
  record.pauseFrozenTick=stopped;
  if(width===390){
   await page.setViewportSize({width:400,height:830});await page.waitForFunction(()=>document.querySelector('canvas').clientWidth===370);await page.setViewportSize({width,height});
   const before=await tick();await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await state('Paused');const pausedAt=await tick();assert(pausedAt>=before);await page.waitForTimeout(200);assert.equal(await tick(),pausedAt);await page.getByRole('button',{name:'Resume',exact:true}).click();
   record.resizeAndSimulatedBlur=true;
  }
  if(width===360){
   const timing=await page.evaluate(()=>new Promise(resolve=>{const samples=[];let prev=performance.now();function next(t){samples.push(t-prev);prev=t;if(samples.length<90)requestAnimationFrame(next);else{samples.sort((a,b)=>a-b);resolve({n:samples.length,median:samples[45],p95:samples[85]});}}requestAnimationFrame(next);}));
   record.frameMs=timing;await state('Results',100000);record.wallRoundMs=Math.round(performance.now()-started);assert.equal(await tick(),1800);
   record.result={label:await page.locator('#title').textContent(),scores:await page.locator('#summary').innerText()};assert.match(record.result.label,/^(Draw|You Win|You Lose)$/);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'action');await page.screenshot({path:`${evidence}/results-360.png`});
   await page.getByRole('button',{name:'Play Again',exact:true}).click();await state('Countdown');assert.equal(await tick(),0);assert.equal(await teal(),9);assert.equal(await ink(),100);await state('Playing');await page.waitForFunction(()=>Number(document.querySelector('#app').dataset.tick)>0);
   record.playAgain=true;
  }
  record.resources=await page.evaluate(()=>performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource')).map(e=>({path:new URL(e.name).pathname,body:e.encodedBodySize,transfer:e.transferSize})));
  await page.reload();await page.getByRole('button',{name:'Play',exact:true}).waitFor();assert.equal(await tick(),0);assert.equal(await page.evaluate(()=>localStorage.length),0);record.refreshReady=true;
  await context.close();
 }
 assert.deepEqual(log.issues,[]);log.status='passed';
}catch(e){log.status='failed';log.error=e.stack;throw e;}
finally{
 await writeFile(`${evidence}/chromium.json`,JSON.stringify(log,null,2)+'\n');console.log(JSON.stringify(log));await browser?.close();await new Promise(resolve=>server.close(resolve));
}
*/
