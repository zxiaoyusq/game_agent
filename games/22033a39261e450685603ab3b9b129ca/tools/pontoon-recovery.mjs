import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {serve} from '../scripts/serve.mjs';

export async function pontoonRecovery(chromium,root,{out='evidence/pontoon-recovery',modes=['opening','breakwater','trio','duel'],desktopCheck=true,expectedSourceDigest=null,duelGuards=false,duelPageLifecycle=false,diagnosticHoldMs=0,quarantineClick=false,timedDuel=false}={}){
 await mkdir(out,{recursive:true});
 const {url,server}=await serve(0,root);let browser;
 const log={cases:{},issues:[],method:'Real WebGL lifecycle through WEBGL_lose_context, no scripted game state changes; trusted CDP touch and Playwright keyboard.'};
 const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
 const options={viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true};
 log.root=root;log.diagnosticHoldMs=diagnosticHoldMs;log.quarantineClick=quarantineClick;log.sourceSha256=createHash('sha256').update(await readFile(`${root}/main.js`)).digest('hex');
 if(expectedSourceDigest)assert.equal(log.sourceSha256,expectedSourceDigest);
 const eq=(p,selector,key,value)=>p.waitForFunction(([s,k,v])=>document.querySelector(s)?.dataset[k]===v,[selector,key,value]);
 async function page(settings){
  const context=await browser.newContext(settings);
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(log.issues.push(r.request().url()),r.abort()));
  const p=await context.newPage();p.on('pageerror',e=>log.issues.push(e.message));p.on('response',r=>{if(r.status()>=400)log.issues.push(`${r.status()} ${r.url()}`);});p.on('console',m=>{if(m.type()==='error')log.issues.push(m.text());});
  return p;
 }
 try{
  browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  if(desktopCheck){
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
 }
  for(const mode of modes){
   const p=await page(options),r=log.cases[mode]={status:'running',shots:[]};
   const snap=async name=>{const path=`${out}/${mode}-${name}.png`;await p.screenshot({path});r.shots.push(path);};
   try{
    const opening=mode==='opening',sea=mode==='breakwater',selector=opening?'#opening':sea?'#sea':'#app';
    const timed=mode==='duel'&&timedDuel,guards=mode==='duel'&&duelGuards;
    const key=opening?'stage':sea?'phase':'state',state=opening?'move':sea?'playing':mode==='duel'&&!timed?'Training':'Playing';
    if(mode==='duel')await p.addInitScript(quarantineClick=>{
     const trace=window.recoveryTrace=[];
     const snapshot=()=>{
      const a=document.querySelector('#action'),app=document.querySelector('#app'),b=a?.getBoundingClientRect();
      return {state:app?.dataset.state,tick:+app?.dataset.tick,clock:document.querySelector('#clock')?.textContent,disabled:a?.disabled,visible:!!a?.checkVisibility(),focused:document.activeElement?.id,documentFocused:document.hasFocus(),hidden:document.hidden,label:a?.textContent,center:b&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id};
     };
     window.recoverySnapshot=snapshot;
     for(const type of ['webglcontextlost','webglcontextrestored','pointerdown','pointerup','pointercancel','click'])window.addEventListener(type,e=>{
      if(!type.startsWith('webgl')&&!trace.some(item=>item.type==='webglcontextlost'))return;
      const data={type,ms:performance.now(),target:e.target.id||e.target.tagName,trusted:e.isTrusted,pointer:e.pointerType,id:e.pointerId,x:e.clientX,y:e.clientY,...snapshot()};
      trace.push(data);setTimeout(()=>{data.defaultPrevented=e.defaultPrevented;},0);
      if(quarantineClick&&type==='click'&&e.isTrusted&&e.pointerType==='touch'&&e.target.id==='action'){
       data.quarantined=true;e.preventDefault();e.stopImmediatePropagation();
      }
     },true);
    },quarantineClick);
    await p.goto(url+(opening?'':'modes.html'));
    if(sea)await p.getByRole('link',{name:/Breakwater Run/}).tap();
    if(!opening&&!sea)await p.getByRole('button',{name:mode==='duel'?'Duel Trial':'Three-Team Battle'}).tap();
    if(timed)await p.getByRole('button',{name:'Skip Tutorial',exact:true}).tap();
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
    r.frozenTick=await p.locator(selector).getAttribute('data-tick');
    if(timed)r.frozenClock=await p.locator('#clock').textContent();
    await snap('lost');
    assert.equal(await p.locator(selector).getAttribute('data-tick'),r.frozenTick);assert.equal(await p.locator('[data-held]').count(),0);
    const resumePoint=async()=>{
     const b=await p.locator('#action').boundingBox();assert(b);return {id:2,x:b.x+b.width/2,y:b.y+b.height/2};
    };
    const stillPaused=async name=>{
     const s=await p.evaluate(()=>window.recoverySnapshot());
     assert.equal(s.state,'Paused',name);assert.equal(s.tick,+r.frozenTick,name);(r.guards??={})[name]=s;
    };
    if(guards){
     const point=await resumePoint();
     await touch('touchStart',[point]);await touch('touchEnd',[]);await stillPaused('disabled');
     await touch('touchStart',[point]);
    }
    await p.evaluate(()=>window.lossProbe.restoreContext());
    if(opening)await p.locator('#inactive').waitFor({state:'hidden'});
    else{
     const resume=p.getByRole('button',{name:'Resume',exact:true});await p.waitForFunction(()=>!document.querySelector('#proceed,#action').disabled);
     if(guards){
      await touch('touchEnd',[]);await stillPaused('beganBeforeRestore');
      const point=await resumePoint(),outside={...point,x:5};
      await touch('touchStart',[point]);await touch('touchMove',[outside]);await touch('touchEnd',[]);await stillPaused('slideOut');
      await touch('touchStart',[point]);await touch('touchCancel',[]);await stillPaused('cancel');
      await touch('touchStart',[point]);await touch('touchStart',[point,{...point,id:3,x:point.x+10}]);await touch('touchEnd',[]);await stillPaused('multitouch');
      await touch('touchStart',[point]);assert.equal(await p.evaluate(()=>document.activeElement.id),'action');
      await p.keyboard.press('Tab');assert.notEqual(await p.evaluate(()=>document.activeElement.id),'action');
      await touch('touchEnd',[]);await stillPaused('buttonBlur');
     }
     if(mode==='duel'&&duelPageLifecycle){
      const point=await resumePoint(),other=await p.context().newPage();await p.bringToFront();
      await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
      try{
       assert(await p.evaluate(()=>document.hasFocus()));
       await touch('touchStart',[point]);await other.bringToFront();
       await p.waitForFunction(()=>!document.hasFocus());
       await touch('touchEnd',[]);await stillPaused('blur');
      }finally{await other.close();await p.bringToFront();}
     }
     if(mode==='duel'&&diagnosticHoldMs){
      const b=await resume.boundingBox();await touch('touchStart',[{id:2,x:b.x+b.width/2,y:b.y+b.height/2}]);
      await new Promise(resolve=>setTimeout(resolve,diagnosticHoldMs));await touch('touchEnd',[]);
     }else await resume.tap();
     await eq(p,selector,key,state);
    }
    await touch('touchStart',[finger]);await touch('touchMove',[{...finger,y:finger.y-31}]);
    await p.waitForFunction(([s,t,z])=>{const d=document.querySelector(s).dataset;return +d.tick>t&&+d.z<z-.30;},[selector,+r.frozenTick,z]);
    await touch('touchEnd',[]);r.recoveredTick=await p.locator(selector).getAttribute('data-tick');await snap('restored');
    if(timed){
     await p.waitForFunction(clock=>document.querySelector('#clock').textContent!==clock,r.frozenClock);
     r.resumedClock=await p.locator('#clock').textContent();
    }
    if(guards){
     for(const via of ['Enter','Space','mouse']){
      await p.getByRole('button',{name:'Pause',exact:true}).tap();await eq(p,selector,key,'Paused');
      await p.evaluate(()=>window.lossProbe.loseContext());
      const button=p.getByRole('button',{name:'Resume',exact:true});
      await p.waitForFunction(()=>document.querySelector('#action').disabled);assert(await button.isDisabled());
      await p.evaluate(()=>window.lossProbe.restoreContext());
      await p.waitForFunction(()=>!document.querySelector('#action').disabled);
      assert.equal(await p.evaluate(()=>document.activeElement.id),'action');
      if(via==='mouse')await button.click();else await p.keyboard.press(via);
      await eq(p,selector,key,state);
      const activation=await p.evaluate(()=>window.recoveryTrace.findLast(e=>e.type==='click'&&e.target==='action'));
      assert(activation?.trusted&&activation.state==='Paused'&&activation.pointer!=='touch');
      (r.native??=[]).push({via,activation});
     }
    }
    if(mode==='duel'){
     const trace=await p.evaluate(()=>window.recoveryTrace);
     const restored=trace.findIndex(e=>e.type==='webglcontextrestored'&&e.trusted);assert(restored>=0);
     const pair=trace.slice(restored+1).findLast(e=>e.type==='pointerup'&&e.target==='action'&&e.trusted&&e.pointer==='touch'&&e.state==='Paused'&&!e.disabled);
     assert(pair&&trace.some(e=>e.type==='pointerdown'&&e.id===pair.id&&e.trusted&&e.target==='action'));
     if(guards){
      const next=trace.slice(trace.indexOf(pair)+1);
      const boundary=next.findIndex(e=>e.type==='pointerdown'||e.type.startsWith('webgl'));
      const click=(boundary<0?next:next.slice(0,boundary)).find(e=>e.type==='click'&&e.id===pair.id);
      if(click){assert(click.defaultPrevented);assert.equal(click.state,state);}
      r.followupClick=click??null;
     }
    }
    r.status='passed';
   }catch(e){r.status='failed';r.error=e.stack;throw e;}finally{
    if(mode==='duel'){
     try{Object.assign(r,await p.evaluate(()=>({trace:window.recoveryTrace,final:window.recoverySnapshot()})));if(r.status==='failed')await snap('failure');}
     catch(e){r.diagnosticError=e.message;}
    }
    await p.context().close();
   }
  }
  assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){log.status='failed';log.error=e.stack;throw e;}
 finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await writeFile(`${out}/report.json`,JSON.stringify(log,null,2)+'\n');}
}
