import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {serve} from '../scripts/serve.mjs';
const out='evidence/breakwater',exe=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const phase=(p,s,timeout=10000)=>p.waitForFunction(s=>document.querySelector('#sea')?.dataset.phase===s,s,{timeout});
const state=p=>p.evaluate(()=>{const a=document.querySelector('#sea'),$=id=>document.getElementById(id);let data;a.addEventListener('sea-data',e=>{data=e.detail;},{once:true});a.dispatchEvent(new Event('sea-sample'));return {...a.dataset,...data,ink:$('ink').value,hp:$('health').value,clock:$('time').textContent,held:[...document.querySelectorAll('[data-held]')].map(e=>e.id)};});
const drag=(p,dx,dy)=>({...p,x:Math.round(p.x+dx*33),y:Math.round(p.y+dy*33)});
export async function runSea(chromium,{root='evidence/extracted-play',full=true}={}){
 await mkdir(out,{recursive:true});const log={root,method:'Chromium CDP touch; manual clock untouched; outside-loopback requests blocked',cases:[]};
 const {url,server}=await serve(0,root);let browser;
 try{
  browser=await chromium.launch({executablePath:exe,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
  for(const [width,height] of [[390,844],[360,640]]){
   const rec={viewport:[width,height],screens:{},failures:[],remote:[],samples:[]};log.cases.push(rec);
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(rec.remote.push(r.request().url()),r.abort()));
   await ctx.addInitScript(()=>{
    window.seaLog={inputs:[],combat:[]};document.addEventListener('sea-combat',()=>{});
    for(const name of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(name,e=>{const id=e.target.id;if(['move','aim','dive'].includes(id))window.seaLog.inputs.push({id,type:name,trusted:e.isTrusted,kind:e.pointerType});},true);
    document.addEventListener('DOMContentLoaded',()=>document.querySelector('#sea')?.addEventListener('sea-combat',e=>{window.seaLog.combat.push(e.detail);}));
   });
   const p=await ctx.newPage();p.on('pageerror',e=>rec.failures.push(String(e)));p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|SwiftShader|GL Driver Message/.test(m.text()))rec.failures.push(m.text());});
   p.on('response',r=>{if(r.status()>=400)rec.failures.push(`${r.status()} ${r.url()}`);});
   const session=await ctx.newCDPSession(p),touch=(type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
   const at=async(id,i)=>{const b=await p.locator('#'+id).boundingBox();return {id:i,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.41)};};
   const snap=async(name)=>{const path=`${out}/${width}-${name}.png`;await p.screenshot({path,timeout:12000});rec.screens[name]=path;rec.samples.push({name,...await state(p)});};
   const wait=(f,a,t=10000)=>p.waitForFunction(f,a,{timeout:t});
   await p.goto(existsSync(`${root}/modes.html`)?`${url}modes.html`:url);await p.waitForFunction(()=>document.querySelector('#app').dataset.state==='Ready');
   const entry=p.getByRole('link',{name:/Breakwater Run/});assert(await entry.isVisible());await entry.tap();
   await phase(p,'countdown');
   if(width===360)await p.locator('#sea').evaluate(el=>{for(const [k,v] of Object.entries({top:18,bottom:20,left:4,right:5}))el.style.setProperty('--test-'+k,v+'px');});
   await phase(p,'playing');await snap('idle');
   const m=await at('move',1),a=await at('aim',2),init=await state(p);
   if(width===390){
    for(const [name,dx] of [['left',-1],['right',1]]){
     const start=await state(p);await touch('touchStart',[m]);await touch('touchMove',[drag(m,dx,0)]);
     await wait(([x,dx])=>(+document.querySelector('#sea').dataset.x-x)*dx>.34,[+start.x,dx]);await snap(name);await touch('touchEnd');
     assert(rec.samples.at(-1).units[0].moving);
    }
    const before=await state(p);await touch('touchStart',[a]);await touch('touchMove',[drag(a,-.12,-1)]);
    await wait(()=>window.seaLog.combat.some(e=>e.type==='spray'&&e.source===0));await snap('spray');await touch('touchEnd');
    const fired=rec.samples.at(-1);assert(fired.ink<before.ink);assert(fired.scores[1]>before.scores[1]);
    const e=await p.evaluate(()=>window.seaLog.combat.find(e=>e.type==='spray'&&e.source===0));
    const from=fired.units[0].outlet;assert(Math.hypot(...from.map((x,i)=>x-e.from[i]))<.003);
    await wait(()=>window.seaLog.combat.some(e=>e.type==='hit'),undefined,30000);await snap('combat');
    await p.getByRole('button',{name:'Pause',exact:true}).tap();await phase(p,'paused');await snap('paused');const freeze=await state(p);
    await p.waitForTimeout(350);assert.equal((await state(p)).tick,freeze.tick);await p.getByRole('button',{name:'Resume'}).tap();await phase(p,'playing');
    await wait(t=>+document.querySelector('#sea').dataset.tick>t,+freeze.tick);await snap('resumed');
    if(full){await phase(p,'results',95000);await snap('results');assert.equal((await state(p)).clock,'0:00');await p.getByRole('button',{name:'Run It Back'}).tap();await phase(p,'countdown');await snap('restart');const now=await state(p);assert.equal(now.tick,'0');assert.equal(now.round,'2');assert.deepEqual(now.scores,init.scores);}
   }else{
    rec.layout=await p.evaluate(()=>Object.fromEntries(['.hud','.console','#move','#aim','#dive','#freeze','canvas'].map(k=>[k,document.querySelector(k).getBoundingClientRect().toJSON()])));
    const l=rec.layout;assert(l['.hud'].top>=18&&l['.console'].bottom<=height-20&&l['#move'].left>=4&&l['#aim'].right<=width-5&&l['#freeze'].height>=44&&l['#dive'].height>=44);
    await touch('touchStart',[m]);await touch('touchStart',[m,a]);await touch('touchMove',[drag(m,0,-1),drag(a,.2,-1)]);
    await wait(z=>+document.querySelector('#sea').dataset.z<z-.3&&document.querySelector('#ink').value<96&&document.querySelectorAll('.pad[data-held]').length===2,+init.z);
    await snap('two-finger');await touch('touchCancel');await wait(()=>!document.querySelector('.pad[data-held]'));await snap('released');
    assert.deepEqual((await state(p)).held,[]);
   }
   rec.touch=await p.evaluate(()=>window.seaLog.inputs);rec.combat=await p.evaluate(()=>window.seaLog.combat.filter(e=>e.type!=='spray'));assert(rec.touch.some(e=>e.id==='aim'&&e.trusted&&e.kind==='touch'));assert.deepEqual(rec.remote,[]);assert.deepEqual(rec.failures,[]);
   await ctx.close();
  }
 }catch(e){log.error=e.stack;throw e;}
 finally{await browser?.close();server.close();await writeFile(`${out}/report.json`,JSON.stringify(log,null,2)+'\n');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {chromium}=await import('../.game-agent/browser/node_modules/playwright/index.mjs').catch(()=>import('playwright'));
 await runSea(chromium,{root:process.argv.includes('--dist')?'dist':undefined,full:!process.argv.includes('--short')});
}
