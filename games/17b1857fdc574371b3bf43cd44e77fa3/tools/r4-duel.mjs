import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';
import {go,btn,info,until} from '../scripts/v7-browser.mjs';

export async function duel(chromium,root){
  const out='evidence/r4-duel';await mkdir(out,{recursive:true});
  const {server,url}=await serve(0,root);let browser,p;
  const log={status:'running',guards:{},issues:[],shots:[]};
  const shot=async name=>{const path=`${out}/${name}.png`;await p.screenshot({path,timeout:10000});log.shots.push(path);};
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(log.issues.push(r.request().url()),r.abort()));
    await ctx.addInitScript(()=>{
      window.duelTrace=[];
      for(const type of ['pointerdown','pointerup','pointercancel','click','webglcontextlost','webglcontextrestored'])window.addEventListener(type,e=>{
        const row={type,id:e.target.id,pointer:e.pointerId,kind:e.pointerType,trusted:e.isTrusted,state:document.querySelector('#app')?.dataset.state,tick:+document.querySelector('#app')?.dataset.tick,disabled:document.querySelector('#action')?.disabled,ms:performance.now()};
        window.duelTrace.push(row);queueMicrotask(()=>row.prevented=e.defaultPrevented);
      },true);
    });
    p=await ctx.newPage();p.setDefaultTimeout(9500);p.on('pageerror',e=>log.issues.push(e.message));p.on('response',r=>{if(r.status()>=400)log.issues.push(r.url());});
    const cdp=await ctx.newCDPSession(p),touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const point=async(id,n=1)=>{const b=await p.locator(`#${id}`).boundingBox();return {id:n,x:b.x+b.width/2,y:b.y+b.height/2};};
    const action=p.locator('#action'),pause=btn(p,'Pause'),resume=btn(p,'Resume');
    const lost=async()=>{
      assert(await p.evaluate(()=>{
        const gl=document.querySelector('#field canvas').getContext('webgl2');window.lose=gl.getExtension('WEBGL_lose_context');
        if(!window.lose)return false;window.lose.loseContext();return true;
      }));
      await go(p,'Paused');await until(p,()=>document.querySelector('#action').disabled);
    };
    const restore=async()=>{await p.evaluate(()=>window.lose.restoreContext());await until(p,()=>!document.querySelector('#action').disabled);};
    await p.goto(url+'modes.html');await go(p,'Ready');await btn(p,'Duel Trial').tap();await go(p,'Training');
    await btn(p,'Skip Tutorial').tap();await go(p,'Playing');
    await pause.tap();await go(p,'Paused');log.normal=await info(p);await p.waitForTimeout(300);assert.deepEqual(await info(p),log.normal);
    await resume.tap();await go(p,'Playing');
    await lost();log.frozen=await info(p);await shot('lost');
    const check=async name=>{await p.waitForTimeout(180);const s=await info(p);assert.deepEqual(s,log.frozen,name);log.guards[name]=s;};
    const pt=await point('action');await touch('touchStart',pt);await touch('touchEnd');await check('disabled');
    await touch('touchStart',pt);await restore();await touch('touchEnd');await check('beganBeforeRestore');
    const next=await point('action');await touch('touchStart',next);await touch('touchMove',{...next,x:2});await touch('touchEnd');await check('dragOut');
    await touch('touchStart',next);await touch('touchCancel');await check('cancel');
    await touch('touchStart',next);await touch('touchStart',next,{...next,id:2,x:next.x+12});await touch('touchEnd');await check('multitouch');
    await touch('touchStart',next);await p.keyboard.press('Tab');assert.notEqual(await p.evaluate(()=>document.activeElement.id),'action');await touch('touchEnd');await check('buttonBlur');
    assert(await action.isEnabled());
    const from=await p.evaluate(()=>window.duelTrace.length);
    await touch('touchStart',next);await touch('touchEnd');await go(p,'Playing');
    await until(p,t=>+document.querySelector('#app').dataset.tick>t,log.frozen.tick);
    const pair=log.repro=await p.evaluate(i=>window.duelTrace.slice(i),from);
    const down=pair.find(e=>e.type==='pointerdown'&&e.id==='action'&&e.trusted&&e.kind==='touch'),up=pair.find(e=>e.type==='pointerup'&&e.id==='action'&&e.trusted&&e.kind==='touch');
    assert(down&&up&&down.pointer===up.pointer&&up.state==='Paused');
    log.nativeClick=pair.find(e=>e.type==='click')??null;
    // The valid pair is sufficient even if a browser emits no click, or
    // retargets a late click when the dialog has already closed.
    assert(!pair.some(e=>e.type==='click'&&e.id==='action'&&e.state==='Paused'&&!e.prevented));
    log.recovered=await info(p);
    // New movement touch must not inherit the tap or stay latched.
    const move=await point('move'),start=await info(p);
    await touch('touchStart',move);await touch('touchMove',{...move,y:move.y-35});await until(p,z=>+document.querySelector('#app').dataset.z<z-.09,start.z);await touch('touchEnd');
    await shot('touch-recovered');
    for(const key of ['Enter','Space']){
      await pause.tap();await go(p,'Paused');await lost();await p.waitForTimeout(900);await restore();
      assert.equal(await p.evaluate(()=>document.activeElement.id),'action');await p.keyboard.press(key);await go(p,'Playing');
      assert(await p.evaluate(()=>window.duelTrace.some(e=>e.type==='click'&&e.id==='action'&&e.trusted&&e.state==='Paused'&&e.kind!=='touch')));
      log.guards[key]='native keyboard activation';
    }
    assert.deepEqual(log.issues,[]);log.status='passed';
  }catch(e){log.status='failed';log.error=e.stack;await shot('failure').catch(()=>{});throw e;}
  finally{
    if(p)log.trace=await p.evaluate(()=>window.duelTrace).catch(()=>null);
    await browser?.close();await new Promise(r=>server.close(r));await writeFile(`${out}/report.json`,JSON.stringify(log,null,2)+'\n');
  }
}
