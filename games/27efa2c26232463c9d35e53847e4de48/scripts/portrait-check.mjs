import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {serve} from './serve.mjs';
import {duelCheck} from './duel-check.mjs';
import {boundaryCheck} from './boundary-check.mjs';
const viewports=[[360,640],[390,844],[540,900]];
const app='#app',pageState=(p,s,timeout=10000)=>p.waitForFunction(s=>document.querySelector('#app').dataset.state===s,s,{timeout});
const tick=p=>p.locator(app).getAttribute('data-tick').then(Number),z=p=>p.locator(app).getAttribute('data-z').then(Number);
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const frameTimes=p=>p.evaluate(()=>new Promise(done=>{
 const a=[];let prev;const next=t=>{if(prev!==undefined)a.push(t-prev);prev=t;if(a.length<90)requestAnimationFrame(next);else{a.sort((a,b)=>a-b);done({n:a.length,median:a[45],p95:a[85],max:a.at(-1)});}};requestAnimationFrame(next);
}));
async function probe(p,kind){
 await p.evaluate(kind=>{
   const app=document.querySelector('#app'),ink=document.querySelector('#ink'),before={z:app.dataset.z,ink:ink.value};window.feedback=null;
   const type=kind==='dive'?'pointerdown':'pointermove';
   window.addEventListener(type,function start(e){
     if(kind==='dive'&&!e.composedPath().includes(document.querySelector('#dive')))return;
     window.removeEventListener(type,start,true);const at=e.timeStamp;
     function poll(t){const pass=kind==='dive'?document.querySelector('#dive').hasAttribute('data-active'):app.dataset.z!==before.z&&ink.value<before.ink;
       if(pass)window.feedback=Math.max(0,performance.now()-at);else if(t-at<3000)requestAnimationFrame(poll);
     }requestAnimationFrame(poll);
   },true);
 },kind);
}
export async function run(chromium,{root='dist',archive=root,out='evidence/import-browser.json'}={}){
 await mkdir(dirname(out),{recursive:true});await mkdir('evidence/v1',{recursive:true});await mkdir('evidence/v2',{recursive:true});
 const prior='evidence/v3-site';await rm(prior,{recursive:true,force:true});await cp('baseline/v3/src',prior,{recursive:true});await cp('baseline/v3/vendor',prior+'/vendor',{recursive:true});
 const built=await serve(0,root),pack=await serve(0,archive),before=await serve(0,prior),log={root,archive,platform:process.platform,renderer:'Chromium ANGLE/SwiftShader (software)',views:[],issues:[],fingerprints:JSON.parse(await readFile('evidence/build.json','utf8')).fingerprints};
 let browser,duelBrowser;
 try{
  const config={executablePath:process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']};
  browser=await chromium.launch(config);duelBrowser=await chromium.launch(config);log.browser=browser.version();
  async function page(width,height,source,mobile=true,observe,runner=browser){
   const context=await runner.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,locale:'zh-CN'}),requests=[];
   await context.route('**/*',r=>{if(r.request().url().startsWith(source.url))return r.continue();log.issues.push('external: '+r.request().url());return r.abort();});
   const p=await context.newPage();p.on('pageerror',e=>log.issues.push(e.message));p.on('console',e=>{if(e.type()==='error')log.issues.push(e.text());});p.on('requestfailed',e=>log.issues.push(e.url()+': '+e.failure()?.errorText));p.on('response',r=>{requests.push(new URL(r.url()).pathname);if(r.status()>=400)log.issues.push(r.status()+': '+r.url());});
   const start=performance.now();await p.goto(source.url);await btn(p,'Play').waitFor();const readyMs=performance.now()-start;
   if(observe)await p.evaluate(observe);
   assert.equal(await p.locator(app).getAttribute('data-three'),'170');assert.equal(await p.locator('html').getAttribute('lang'),'en');
   const cdp=await context.newCDPSession(p),touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const mid=async(id,n)=>{const b=await p.locator('#'+id).boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.52),id:n};};
   return {p,context,requests,readyMs,touch,mid};
  }
  async function portrait(){
  await boundaryCheck(page,{before,after:built,log});await checkpoint('boundary');
  for(const [width,height] of viewports){
   const {p,context,requests,readyMs,touch,mid}=await page(width,height,width===360?pack:built);
   const record={width,height,readyMs,requests,source:width===360?archive:root};log.views.push(record);
   await p.locator(app).evaluate(e=>{for(const [k,n] of Object.entries({top:18,bottom:20,left:3,right:3}))e.style.setProperty('--test-'+k,n+'px');});
   await btn(p,'Play').click();await btn(p,'Skip Tutorial').click();await pageState(p,'Playing');const started=performance.now();
   const boxes=await p.evaluate(()=>Object.fromEntries(['hud','field','controls','move','aim','dive','pause'].map(id=>[id,document.getElementById(id).getBoundingClientRect().toJSON()])));
   record.layout=boxes;assert(boxes.field.top>=boxes.hud.bottom&&boxes.field.bottom<=boxes.controls.top&&boxes.controls.bottom<=height-32);
   assert(boxes.move.right<=boxes.dive.left&&boxes.dive.right<=boxes.aim.left&&boxes.dive.height>=44&&boxes.pause.height>=44);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   const a=await mid('move',1),b=await mid('aim',2),d=await mid('dive',3),up={...a,y:a.y-30},aim={...b,y:b.y-30};
   // Centered aim must not cause the old dive gesture, even on the spawn pool.
   await touch('touchStart',[a]);await touch('touchStart',[a,b]);await touch('touchMove',[up,b]);
   await p.waitForFunction(()=>+document.querySelector('#app').dataset.z<12.2);assert.equal(await p.locator('#dive').getAttribute('data-active'),null);await touch('touchEnd');
   const startZ=await z(p);
   await touch('touchStart',[a]);await touch('touchStart',[a,b]);await probe(p,'spray');await touch('touchMove',[up,aim]);
   await p.waitForFunction(z=>+document.querySelector('#app').dataset.z<z-.08&&+document.querySelector('#teal').textContent>9&&document.querySelector('#ink').value<99,startZ);
   await p.waitForFunction(()=>window.feedback!==null);record.sprayFeedbackMs=await p.evaluate(()=>window.feedback);
   await p.screenshot({path:`evidence/v2/spray-${width}.png`});
   await touch('touchEnd');await p.waitForFunction(()=>!document.querySelector('#controls [data-held]')&&!document.querySelector('#aim').style.getPropertyValue('--dy'));await touch('touchStart',[a]);await probe(p,'dive');await touch('touchStart',[a,d]);await touch('touchMove',[up,d]);
   await p.waitForFunction(()=>document.querySelector('#dive').hasAttribute('data-active'));await p.waitForFunction(()=>window.feedback!==null);record.diveFeedbackMs=await p.evaluate(()=>window.feedback);
   const ink=await p.locator('#ink').evaluate(e=>e.value);
   await p.waitForFunction(ink=>document.querySelector('#dive').hasAttribute('data-active')&&document.querySelector('#ink').value>ink+.1,ink);
   await p.screenshot({path:`evidence/v2/dive-${width}.png`});
   await touch('touchCancel');await p.waitForFunction(()=>!document.querySelector('#controls [data-held],#dive[data-active]'));
   const stopped=await z(p);await p.waitForTimeout(120);assert.equal(await z(p),stopped);
   await p.waitForFunction(()=>+document.querySelector('#coral').textContent>9);
   await btn(p,'Pause').click();await pageState(p,'Paused');const frozen=await tick(p);await p.waitForTimeout(260);assert.equal(await tick(p),frozen);
   await btn(p,'Resume').click();await pageState(p,'Playing');await p.waitForFunction(t=>+document.querySelector('#app').dataset.tick>t,frozen);
   record.frozenTick=frozen;record.cancelStopsMovement=true;
   if(width===390){await p.setViewportSize({width:400,height:830});await p.waitForFunction(()=>document.querySelector('canvas').clientWidth===370);await p.setViewportSize({width,height});await p.evaluate(()=>window.dispatchEvent(new Event('blur')));await pageState(p,'Paused');await btn(p,'Resume').click();}
   record.frameMs=await frameTimes(p);
   record.interactionMs=performance.now()-started;
   await p.reload();await btn(p,'Play').waitFor();assert.equal(await tick(p),0);assert.equal(await p.evaluate(()=>localStorage.length),0);await context.close();
  }
  const {p,context}=await page(880,760,built,false);
  await p.emulateMedia({reducedMotion:'reduce'});await p.evaluate(()=>document.documentElement.style.fontSize='125%');
  await btn(p,'Play').click();await pageState(p,'Training');
  await p.keyboard.down('w');await p.locator('#lessonText').getByText('Drag the right stick to aim and spray.').waitFor();await p.keyboard.up('w');
  const field=await p.locator('#field').boundingBox();await p.mouse.move(field.x+field.width/2,field.y+field.height*.15);await p.mouse.down();
  await p.locator('#lessonText').getByText(/hold Dive/).waitFor();await p.mouse.up();
  await p.keyboard.down('Shift');await p.keyboard.down('w');await p.waitForFunction(()=>document.querySelector('#dive').hasAttribute('data-active'));
  await pageState(p,'Countdown');await p.keyboard.up('w');await p.keyboard.up('Shift');log.desktop={trainingCompletedWithKeyboardAndMouse:true,reducedMotion:true,fontScale:1.25};await context.close();
  }
  const checkpoint=async(name)=>{await writeFile(`evidence/${name}.json`,JSON.stringify({status:'passed',browser:log.browser,fingerprints:log.fingerprints,issues:log.issues,[name]:log[name],...(name==='boundary'?{views:log.views,desktop:log.desktop}:{})},null,2)+'\n');};
  const outcomes=await Promise.allSettled([
   portrait(),
   duelCheck((w,h,source)=>page(w,h,source,true,undefined,duelBrowser),{before,after:built,log}).then(()=>checkpoint('duel'))
  ]);
  for(const out of outcomes)if(out.status==='rejected')throw out.reason;
  assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await writeFile(out,JSON.stringify(log,null,2)+'\n');console.log(JSON.stringify({status:log.status,issues:log.issues,error:log.error,views:log.views.map(v=>({width:v.width,sprayFeedbackMs:v.sprayFeedbackMs,diveFeedbackMs:v.diveFeedbackMs,frameMs:v.frameMs,wallRoundMs:v.wallRoundMs}))}));await Promise.all([browser?.close(),duelBrowser?.close()]);await Promise.all([built,pack,before].map(x=>new Promise(ok=>x.server.close(ok))));}
}
