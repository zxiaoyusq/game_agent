import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve} from '../scripts/serve.mjs';

const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking'];
const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const q=(list,f)=>list.slice().sort((a,b)=>a-b)[Math.floor((list.length-1)*f)];
const percentiles=list=>list.length?{p50:q(list,.5),p95:q(list,.95),min:Math.min(...list),max:Math.max(...list)}:null;

export async function pontoonPerf(chromium,variants,out){
 const browser=await chromium.launch({executablePath,args});
 const report={browser:browser.version(),node:process.version,args,dpr:1,opening:[],method:{navigation:'fresh touch context; HTTP cache disabled by routing; normal lobby link; hold identical normalized steer+aim at playing; timer stops at observed displacement >0.15m; includes countdown and harness input latency',frames:'live round; active tick window 35–135; browser rAF timestamps; renderer.render CPU wall time only, may include command queue stalls; no GPU timer/readback in sample',isolation:'before only: render contribution by hiding one visual layer at a time in independent live matches; CPU ink work remains for inkHidden; inkFrozen skips refresh after tick 35 and keeps existing ink visible; sample tick starts after the switch',memory:'renderer.info resource counts (not bytes); performance.memory JS heap where available; no measured VRAM; drawing buffer size reported'},cases:[]};
 try{
 for(const [width,height] of [[390,844],[360,640]])for(const [label,root,isolation] of variants){
  const {url,server}=await serve(0,root);
  try{
   if(!isolation&&label!=='pre-maritime'){
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    try{
     await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
     const p=await context.newPage(),cdp=await context.newCDPSession(p);
     const nav=performance.now();await p.goto(url,{waitUntil:'domcontentloaded'});
     const initial=await p.waitForFunction(()=>{const d=document.querySelector('#opening')?.dataset;return d?.stage==='move'&&d.z;});
     const z=+await initial.jsonValue();await initial.dispose();
     const b=await p.locator('#move').boundingBox(),x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-31,id:1}]});
     await p.waitForFunction(z=>+document.querySelector('#opening').dataset.z<z-.15,z);
     report.opening.push({label,viewport:[width,height],entry:'/',thresholdMetres:.15,navToMoveMs:Math.round(performance.now()-nav)});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await context.close();}
   }
   for(const mode of isolation?['normal','waterHidden','deckHidden','marksHidden','inkHidden','inkFrozen','fxHidden','rigsHidden']:['normal']){
   const c={label,viewport:[width,height],mode};report.cases.push(c);
   const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true});
   try{
    const remote=[],errors=[];
    await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(remote.push(r.request().url()),r.abort()));
    await context.route('**/sea-view.js',async r=>{
     const res=await r.fetch(),source=await res.text();
     const start='  function frame(world,dt){';assert(source.includes(start));
     const hook=`
      const perfMode=${JSON.stringify(mode)},samples=[];let previous,switched=false,stats;
      window.pontoonSamples=samples;
      const liveRender=renderer.render.bind(renderer);
      renderer.render=(s,c)=>{
       const start=performance.now();liveRender(s,c);const cost=performance.now()-start;
       stats={draw:cost,...renderer.info.render,...renderer.info.memory,buffer:[canvas.width,canvas.height]};
      };
      requestAnimationFrame(function watch(now){
       const tick=+document.getElementById('sea').dataset.tick;
       if(stats&&tick>=35&&tick<=135&&previous!==undefined&&stats.frame!==previous.frame)samples.push({tick,interval:now-previous.now,...stats});
       previous={now,frame:stats?.frame};requestAnimationFrame(watch);
      });
     `;
     const switches=`
       if(!switched&&world.tick>=28){switched=true;
        if(perfMode==='waterHidden')surf.visible=false;
        if(perfMode==='deckHidden')for(const mesh of scene.children)if(mesh.isInstancedMesh&&mesh.material.isMeshLambertMaterial)mesh.visible=false;
        if(perfMode==='marksHidden'||perfMode==='inkHidden')for(const mesh of scene.children)if(mesh.renderOrder===(perfMode==='marksHidden'?1:2))mesh.visible=false;
        if(perfMode==='fxHidden')fx.visible=false;
        if(perfMode==='rigsHidden')for(const rig of rigs)rig.root.removeFromParent();
       }
     `;
     let body=source.replace(start,hook+start+switches);
     if(mode==='inkFrozen'){
      const original='if(worldRef!==world||version!==world.version){redraw(world);';assert(body.includes(original));
      body=body.replace(original,'if(!switched&&(worldRef!==world||version!==world.version)){redraw(world);');
     }
     await r.fulfill({response:res,body});
    });
    const p=await context.newPage();p.on('pageerror',e=>errors.push(String(e)));p.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
    const session=await context.newCDPSession(p);
    const nav=performance.now();await p.goto(`${url}modes.html`);await p.getByRole('link',{name:/Breakwater Run/}).tap();
    const phase=await p.waitForFunction(()=>document.querySelector('#sea')?.dataset.phase==='playing');await phase.dispose();
    const start=await p.locator('#sea').getAttribute('data-z');
    const at=async(id,i)=>{const b=await p.locator('#'+id).boundingBox();return {id:i,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height*.41)};};
    const move=await at('move',1),aim=await at('aim',2);
    const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',[move]);await touch('touchStart',[move,aim]);await touch('touchMove',[{...move,x:move.x-11,y:move.y-31},{...aim,x:aim.x+7,y:aim.y-32}]);
    const moved=await p.waitForFunction(z=>+document.querySelector('#sea').dataset.z<z-.15,+start);await moved.dispose();
    c.navToMoveMs=Math.round(performance.now()-nav);
    const done=await p.waitForFunction(()=>+document.querySelector('#sea').dataset.tick>138);await done.dispose();await touch('touchEnd',[]);
    const {samples,heap,backend}=await p.evaluate(()=>{
     const gl=document.querySelector('canvas').getContext('webgl2'),d=gl.getExtension('WEBGL_debug_renderer_info');
     return {samples:window.pontoonSamples,heap:performance.memory?.usedJSHeapSize??null,backend:d?gl.getParameter(d.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
    });
    Object.assign(c,{backend,heap,n:samples.length,interval:percentiles(samples.map(s=>s.interval)),draw:percentiles(samples.map(s=>s.draw)),calls:percentiles(samples.map(s=>s.calls)),triangles:percentiles(samples.map(s=>s.triangles)),textureCounts:[...new Set(samples.map(s=>s.textures))],geometryCounts:[...new Set(samples.map(s=>s.geometries))],buffer:samples[0]?.buffer,samples});
    assert(samples.length>=16,JSON.stringify({label,mode,width,n:samples.length}));assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
   }finally{await context.close();}
  }}finally{await new Promise(resolve=>server.close(resolve));}
 }
 report.status='passed';
 }catch(error){report.error=error.stack;report.status='failed';throw error;}
 finally{await browser.close();await mkdir('evidence',{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.cases.map(({samples,...c})=>c)));}
 return report;
}
