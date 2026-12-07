import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';

export async function sprayVisual(chromium,{root,variant}){
  const out=`evidence/spray-visual/${variant}`; await mkdir(out,{recursive:true});
  const {server,url}=await serve(0,root);
  const report={variant,root,method:'Natural entry, Chromium CDP touch; screenshots of live WebGL; read-only samples; wall clock unchanged; DPR 1',cases:[]};
  let browser;
  try{
    browser=await chromium.launch({executablePath:['/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
    report.browser=browser.version();
    for(const [width,height] of [[390,844],[360,640],[960,540]]){
      const c={viewport:[width,height],shots:{},errors:[]};report.cases.push(c);
      const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:true,isMobile:true});
      await ctx.route('**/*',route=>route.request().url().startsWith(url)?route.continue():(c.errors.push(route.request().url()),route.abort()));
      await ctx.addInitScript(()=>{
        const trace=window.visualTrace={events:[],input:[],frames:[]};
        document.addEventListener('opening-action',e=>{
          trace.events.push({...e.detail,ms:performance.now()});
          if(e.detail.type==='spray'&&e.detail.source===0&&window.releaseFirstVisualPulse&&!trace.firstRelease){
            trace.firstRelease=true;void window.releaseFirstVisualPulse();
          }
        },true);
        for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{
          if(e.pointerType==='touch')trace.input.push({type,id:e.target.id,x:e.clientX,y:e.clientY,trusted:e.isTrusted,ms:performance.now(),tick:+document.querySelector('#opening').dataset.tick});
        },true);
        let last=0;requestAnimationFrame(function next(ms){if(last&&document.querySelector('#opening')?.dataset.tick)trace.frames.push(ms-last);last=ms;requestAnimationFrame(next);});
      });
      const page=await ctx.newPage();page.on('pageerror',e=>c.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')c.errors.push(m.text());});
      const cdp=await ctx.newCDPSession(page),touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      // Dispatch a real lift from CDP as soon as the first real spray is observed.
      if(variant==='after')await ctx.exposeBinding('releaseFirstVisualPulse',()=>touch('touchEnd'));
      const stage=s=>page.locator(`#opening[data-stage="${s}"]`).waitFor({timeout:12000});
      const point=async(id,n)=>{const b=await page.locator('#'+id).boundingBox(); assert(b.width>=44&&b.height>=44); return {id:n,x:b.x+b.width/2,y:b.y+b.height/2};};
      const drag=(p,x,y)=>({...p,x:p.x+x,y:p.y+y});
      const sample=()=>page.evaluate(()=>{
        const app=document.querySelector('#opening');let state;
        app.addEventListener('opening-data',e=>state=e.detail,{once:true});app.dispatchEvent(new Event('opening-sample'));
        return {...state,ms:performance.now(),cue:document.querySelector('#cue').textContent};
      });
      const shot=async name=>{
        const path=`${out}/${width}x${height}-${name}.png`,before=await sample();
        if(variant==='after'){
          const cue=await page.locator('#cue').boundingBox();
          assert(cue&&cue.x>=0&&cue.x+cue.width<=width&&cue.y>=0&&cue.y+cue.height<=height,`${name}: cue outside viewport`);
        }
        await page.screenshot({path,timeout:10000});const after=await sample();c.shots[name]={path,before,after};return after;
      };
      try{
        await page.goto(url);await stage('move');await shot('opening');
        const move=await point('move',1),aim=await point('aim',2);c.controls={move,aim};
        await touch('touchStart',move);await touch('touchMove',drag(move,0,-14));await stage('spray');await touch('touchEnd');
        if(variant==='after'&&width===390)await shot('01-aim');
        const {units:[u,v]}=await sample();const dx=v.x-u.x,dz=v.z-u.z;
        const a=Math.atan2(dx,dz)-Math.asin(.36/Math.hypot(dx,dz));
        await touch('touchStart',aim);await touch('touchMove',drag(aim,55*Math.sin(a),55*Math.cos(a)));
        await stage('combat');
        if(variant==='after')await page.waitForFunction(()=>window.visualTrace.input.filter(p=>p.type==='pointerup').length===2);
        const first=await shot('first-hit');assert.equal(first.checkpoints.hit.hp,75);
        if(variant==='before')await touch('touchEnd');
        else assert.equal(first.units[1].hp,75,'first-hit frame must precede any follow-up damage');
        if(variant==='after'&&width===390){
          // Let the rival's normal warning lead into its first return-fire pulse.
          await page.waitForFunction(()=>{const app=document.querySelector('#opening');return +app.dataset.tick>=window.visualTrace.events.find(e=>e.type==='hit').tick+94;},null,{timeout:9000});
          await touch('touchStart',aim);await touch('touchMove',drag(aim,55*Math.sin(a),55*Math.cos(a)));
          await page.waitForFunction(()=>window.visualTrace.events.some(e=>e.type==='spray'&&e.team===2),null,{timeout:5000});
          await shot('02-exchange');await touch('touchEnd');await shot('03-released');
          const {tick}=await sample();await page.waitForFunction(t=>+document.querySelector('#opening').dataset.tick>=t+15,tick);
          const settled=await shot('04-settled');assert(!settled.units[0].firing&&settled.paintVersion>0);
        }
        c.trace=await page.evaluate(()=>window.visualTrace);
        assert(c.trace.input.length>=6&&c.trace.input.every(p=>p.trusted));
        assert.equal(c.shots.opening.after.stage,'move');
        assert.equal(c.shots['first-hit'].after.stage,'combat');
        const sorted=c.trace.frames.slice().sort((a,b)=>a-b);c.timing={frames:sorted.length,medianRafMs:sorted[Math.floor(sorted.length*.5)],p95RafMs:sorted[Math.floor(sorted.length*.95)]};
        if(variant==='after'){
          const {events,input}=c.trace;
          const blue=events.filter(e=>e.type==='spray'&&e.team===1),red=events.filter(e=>e.type==='spray'&&e.team===2);
          const hit=events.find(e=>e.type==='hit'&&e.target===1);
          assert(hit&&blue[0]&&hit.tick>blue[0].tick);
          if(width===390){
            assert(blue.length>=2&&red.length>0);
            const release=input.findLast(p=>p.type==='pointerup');assert(release);
            // The touch can be released in the same tick as the last legal pulse.
            assert(blue.every(e=>e.tick<=release.tick));
          }
          c.observed={firstBlueTick:blue[0].tick,firstHitTick:hit.tick,firstRedTick:red[0]?.tick,bluePulses:blue.length,redPulses:red.length};
        }
        assert.deepEqual(c.errors,[]);c.status='passed';
      }catch(e){c.status='failed';c.error=e.stack;throw e;}
      finally{await ctx.close();}
    }
    report.status='passed';
  }catch(e){report.status='failed';report.error=e.stack;throw e;}
  finally{await browser?.close();server.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');}
}
