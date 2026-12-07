import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';

export async function pontoonRecovery(chromium,root){
 const out='evidence/pontoon-recovery';await mkdir(out,{recursive:true});
 const {url,server}=await serve(0,root);let browser;
 const log={cases:{},issues:[],method:'Real WebGL lifecycle through WEBGL_lose_context, no scripted game state changes; trusted CDP touch and Playwright keyboard.'};
 const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
 const options={viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true};
 const eq=(p,selector,key,value)=>p.waitForFunction(([s,k,v])=>document.querySelector(s)?.dataset[k]===v,[selector,key,value]);
 async function page(settings){
  const context=await browser.newContext(settings);
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(log.issues.push(r.request().url()),r.abort()));
  const p=await context.newPage();p.on('pageerror',e=>log.issues.push(e.message));p.on('response',r=>{if(r.status()>=400)log.issues.push(`${r.status()} ${r.url()}`);});p.on('console',m=>{if(m.type()==='error')log.issues.push(m.text());});
  return p;
 }
 try{
  browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  const desktop=await page({viewport:{width:900,height:760}});
  try{
   await desktop.goto(url+'modes.html');await eq(desktop,'#app','state','Ready');
   assert.equal(await desktop.evaluate(()=>document.activeElement.id),'trio');
   await desktop.keyboard.press('Tab');assert.equal(await desktop.evaluate(()=>document.activeElement.id),'action');
   assert.notEqual(await desktop.locator('#action').evaluate(e=>getComputedStyle(e).outlineStyle),'none');
   await desktop.screenshot({path:`${out}/keyboard-menu.png`});
   await desktop.keyboard.press('Enter');await eq(desktop,'#app','state','Training');
   log.cases.keyboard={status:'passed',image:`${out}/keyboard-menu.png`};
  }finally{await desktop.context().close();}
  for(const mode of ['opening','breakwater','trio','duel']){
   const p=await page(options),r=log.cases[mode]={status:'running',shots:[]};
   const snap=async name=>{const path=`${out}/${mode}-${name}.png`;await p.screenshot({path});r.shots.push(path);};
   try{
    const opening=mode==='opening',sea=mode==='breakwater',selector=opening?'#opening':sea?'#sea':'#app';
    const key=opening?'stage':sea?'phase':'state',state=opening?'move':sea?'playing':mode==='duel'?'Training':'Playing';
    await p.goto(url+(opening?'':'modes.html'));
    if(sea)await p.getByRole('link',{name:/Breakwater Run/}).tap();
    if(!opening&&!sea)await p.getByRole('button',{name:mode==='duel'?'Duel Trial':'Three-Team Battle'}).tap();
    await eq(p,selector,key,state);
    const cdp=await p.context().newCDPSession(p),box=await p.locator('#move').boundingBox();
    const finger={id:1,x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height*.45)};
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const z=+(await p.locator(selector).getAttribute('data-z'));
    await touch('touchStart',[finger]);await touch('touchMove',[{...finger,y:finger.y-31}]);
    await p.waitForFunction(([s,z])=>+document.querySelector(s).dataset.z<z-.13,[selector,z]);
    await touch('touchEnd',[]);
    assert(await p.evaluate(()=>{
     const gl=document.querySelector('canvas').getContext('webgl2');window.lossProbe=gl.getExtension('WEBGL_lose_context');
     if(!window.lossProbe)return false;window.lossProbe.loseContext();return true;
    }));
    if(opening)await p.locator('#inactive').waitFor({state:'visible'});
    else{await eq(p,selector,key,sea?'paused':'Paused');assert(await p.getByRole('button',{name:'Resume',exact:true}).isDisabled());}
    r.frozenTick=await p.locator(selector).getAttribute('data-tick');await snap('lost');
    assert.equal(await p.locator(selector).getAttribute('data-tick'),r.frozenTick);assert.equal(await p.locator('[data-held]').count(),0);
    await p.evaluate(()=>window.lossProbe.restoreContext());
    if(opening)await p.locator('#inactive').waitFor({state:'hidden'});
    else{
     const resume=p.getByRole('button',{name:'Resume',exact:true});
     // WebGL restore focuses Resume. Activate it by keyboard to avoid a
     // mobile tap being lost during relayout of the restored canvas/dialog.
     await p.waitForFunction(()=>{const b=document.querySelector('#proceed,#action');return b&&!b.disabled&&b.textContent==='Resume';});
     await resume.press('Enter');
     await eq(p,selector,key,state);
    }
    await touch('touchStart',[finger]);await touch('touchMove',[{...finger,y:finger.y-31}]);
    await p.waitForFunction(([s,t,z])=>{const d=document.querySelector(s).dataset;return +d.tick>t&&+d.z<z-.30;},[selector,+r.frozenTick,z]);
    await touch('touchEnd',[]);r.recoveredTick=await p.locator(selector).getAttribute('data-tick');await snap('restored');r.status='passed';
   }catch(e){r.status='failed';r.error=e.stack;throw e;}finally{await p.context().close();}
  }
  assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await writeFile(`${out}/report.json`,JSON.stringify(log,null,2)+'\n');}
}
