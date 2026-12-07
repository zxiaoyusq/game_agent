import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {serve} from './serve.mjs';
import {duelCheck} from './duel-check.mjs';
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
async function occupancy(p,png,box,old){
 return p.evaluate(async ({png,box,old})=>{
  const pic=new Image();pic.src='data:image/png;base64,'+png;await pic.decode();
  const c=document.createElement('canvas');c.width=pic.width;c.height=pic.height;const g=c.getContext('2d');g.drawImage(pic,0,0);
  const x=Math.ceil(box.x+10),y=Math.ceil(box.y+box.height*.72),w=Math.floor(box.width-20),h=Math.floor(box.height*.28-10);
  const d=g.getImageData(x,y,w,h).data;let clear=0;for(let i=0;i<d.length;i+=4)if(d[i]===23&&d[i+1]===37&&d[i+2]===53)clear++;
  return {area:[x,y,w,h],old,clearPct:100*clear/(w*h)};
 },{png:png.toString('base64'),box,old});
}
export async function run(chromium,{root='dist',archive=root,out='evidence/import-browser.json'}={}){
 await mkdir(dirname(out),{recursive:true});await mkdir('evidence/v1',{recursive:true});await mkdir('evidence/v2',{recursive:true});
 const old='evidence/v1-site';await rm(old,{recursive:true,force:true});await cp('baseline/v1/src',old,{recursive:true});await cp('baseline/v1/vendor',old+'/vendor',{recursive:true});
 const prior='evidence/v2-site';await rm(prior,{recursive:true,force:true});await cp('baseline/v2/src',prior,{recursive:true});await cp('baseline/v2/vendor',prior+'/vendor',{recursive:true});
 const base=await serve(0,old),built=await serve(0,root),pack=await serve(0,archive),before=await serve(0,prior),log={root,archive,platform:process.platform,renderer:'Chromium ANGLE/SwiftShader (software)',views:[],issues:[],fingerprints:JSON.parse(await readFile('evidence/build.json','utf8')).fingerprints};
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  async function page(width,height,source,mobile=true){
   const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,locale:'zh-CN'}),requests=[];
   await context.route('**/*',r=>{if(r.request().url().startsWith(source.url))return r.continue();log.issues.push('external: '+r.request().url());return r.abort();});
   const p=await context.newPage();p.on('pageerror',e=>log.issues.push(e.message));p.on('console',e=>{if(e.type()==='error')log.issues.push(e.text());});p.on('requestfailed',e=>log.issues.push(e.url()+': '+e.failure()?.errorText));p.on('response',r=>{requests.push(new URL(r.url()).pathname);if(r.status()>=400)log.issues.push(r.status()+': '+r.url());});
   const start=performance.now();await p.goto(source.url);await btn(p,'Play').waitFor();const readyMs=performance.now()-start;
   assert.equal(await p.locator(app).getAttribute('data-three'),'170');assert.equal(await p.locator('html').getAttribute('lang'),'en');
   const cdp=await context.newCDPSession(p),touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const mid=async(id,n)=>{const b=await p.locator('#'+id).boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.52),id:n};};
   return {p,context,requests,readyMs,touch,mid};
  }
  async function reference(width,height,source,tag){
   const {p,context,touch,mid}=await page(width,height,source);
   await btn(p,'Play').click();await pageState(p,'Training');
   let box=await p.locator('#field').boundingBox();
   const a=await mid('aim',2);await touch('touchStart',[a]);await touch('touchMove',[{...a,y:a.y-30}]);
   await p.waitForFunction(()=>document.querySelector('#ink').value<=95);await touch('touchEnd');
   await p.waitForTimeout(260);
   const painted=await p.screenshot({path:`evidence/${tag}/paint-${width}.png`});
   await btn(p,'Skip Tutorial').click();await p.waitForFunction(()=>document.querySelector('#count').textContent==='2');
   assert.equal(await tick(p),0);assert.equal(await z(p),12.25);
   box=await p.locator('#field').boundingBox();
   const spawn=await p.screenshot({path:`evidence/${tag}/ready-${width}.png`});
   const stats=await occupancy(p,spawn,box,tag==='v1');await context.close();
   return {box,stats,paintedBytes:painted.length};
  }
  await duelCheck(page,{before,after:built,log});
  for(const [width,height] of viewports){
   const v1=await reference(width,height,base,'v1'),v2=await reference(width,height,built,'v2');
   const {p,context,requests,readyMs,touch,mid}=await page(width,height,width===360?pack:built);
   const record={width,height,v1,v2,readyMs,requests,source:width===360?archive:root};log.views.push(record);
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
   if(width===360){
    await pageState(p,'Results',115000);record.wallRoundMs=performance.now()-started;assert.equal(await tick(p),1800);
    record.result=await p.locator('#summary').innerText();assert.equal([...record.result.matchAll(/(\d+) tiles/g)].reduce((a,m)=>a+Number(m[1]),0),536);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'action');await p.screenshot({path:'evidence/v2/results-360.png'});
    await btn(p,'Play Again').click();await pageState(p,'Countdown');assert.equal(await tick(p),0);assert.equal(await p.locator('#teal').textContent(),'9');assert.equal(await p.locator('#ink').evaluate(e=>e.value),100);await pageState(p,'Playing');record.playAgain=true;
   }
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
  assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await writeFile(out,JSON.stringify(log,null,2)+'\n');console.log(JSON.stringify({status:log.status,issues:log.issues,error:log.error,views:log.views.map(v=>({width:v.width,v1:v.v1.stats.clearPct,v2:v.v2.stats.clearPct,sprayFeedbackMs:v.sprayFeedbackMs,diveFeedbackMs:v.diveFeedbackMs,frameMs:v.frameMs,wallRoundMs:v.wallRoundMs}))}));await browser?.close();await Promise.all([base,built,pack,before].map(x=>new Promise(ok=>x.server.close(ok))));}
}
