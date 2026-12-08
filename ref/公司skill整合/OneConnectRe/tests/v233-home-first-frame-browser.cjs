const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'analysis/v232_online_candidate');
const out=path.resolve(process.argv[3]||'working/reskin/generated/v233_home_first_frame_qa');fs.mkdirSync(out,{recursive:true});
const evidence=[];
const server=http.createServer((req,res)=>{let u=new URL(req.url,'http://localhost').pathname;const f=path.resolve(root,'.'+(u==='/game/index.html'&&fs.existsSync(path.join(root,'game/game.html'))?'/game/game.html':decodeURIComponent(u)));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.json':'application/json','.ogg':'audio/ogg'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for (const viewport of [{width:360,height:740},{width:360,height:640},{width:320,height:568},{width:390,height:844},{width:320,height:720},{width:720,height:480}]) {
  const c=await browser.newContext({viewport,isMobile:true,hasTouch:true,locale:'zh-CN',serviceWorkers:'block'}),p=await c.newPage();
  await c.route('https://**/*',r=>r.abort());
  await c.addInitScript(()=>{
   localStorage.setItem('oneconnect.currentLevel.candidate.v1','4');
   if(window.top===window)return;
   const obs=window.__homeFrames=[]; const ids=['oc-challenge-entry','oc-daily-entry','oc-weekly-entry'];
   function capture(){try{
    const r=window.cr_getC2Runtime?.(),b=r?.types?.t18?.instances?.find(x=>x.uid===23),t=r?.types?.t25?.instances?.find(x=>x.uid===66);
    if(r?.running_layout?.name!=='menu'||!b||!t)return;
    const rect=r.canvas.getBoundingClientRect(),ratio=r.isRetina?r.devicePixelRatio:1;
    const px=(x,y)=>rect.left+b.layer.layerToCanvas(x,y,true)*ratio*rect.width/r.canvas.width,py=(x,y)=>rect.top+b.layer.layerToCanvas(x,y,false)*ratio*rect.height/r.canvas.height;
    const play=[px(b.x-b.width/2,b.y),py(b.x,b.y-b.height/2),px(b.x+b.width/2,b.y),py(b.x,b.y+b.height/2)];
    const designWidth=Math.min(rect.width,rect.height*920/1854),levelX=rect.left+t.layer.layerToCanvas(t.x,t.y,true)*ratio*rect.width/r.canvas.width,levelY=rect.top+t.layer.layerToCanvas(t.x,t.y,false)*ratio*rect.height/r.canvas.height+designWidth*.03;
    const level=[levelX-designWidth*.39/2,levelY-designWidth*.105/2,levelX+designWidth*.39/2,levelY+designWidth*.105/2];
    const buttons=ids.map(id=>{const e=document.getElementById(id),a=e?.getBoundingClientRect();return !e||e.hidden||!a?.width||getComputedStyle(e).display==='none'?null:[a.left,a.top,a.width,a.height];});
    if(buttons.some(Boolean))obs.push({time:performance.now(),buttons,play,level,rect:[rect.left,rect.top,rect.width,rect.height],design:[b.x,b.y,b.width,b.height,t.y],view:[b.layer.viewLeft,b.layer.viewTop,b.layer.viewRight,b.layer.viewBottom],native:[r.canvas.width,r.canvas.height]});
   }catch(_){}}
   function sampleFrame(){setTimeout(capture,0);requestAnimationFrame(sampleFrame);}requestAnimationFrame(sampleFrame);
  });
  await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?onlineDemo=1');const f=p.frameLocator('#iframe');
  await f.locator('#oc-daily-entry').waitFor({state:'visible',timeout:10000});await f.locator('#oc-weekly-entry').waitFor({state:'visible'});await p.waitForTimeout(1700);
  const child=p.frames().find(x=>x!==p.mainFrame());
  async function validate(name,frames) {
   const first=frames.find(s=>s.buttons.every(Boolean)),last=frames.at(-1);const record={name,first,last,count:frames.length};evidence.push(record);console.log(JSON.stringify(record));assert(first&&last,'no visible three-entry frame');
   const intersects=(b,a)=>b[0]+b[2]>a[0]+1&&b[0]<a[2]-1&&b[1]+b[3]>a[1]+1&&b[1]<a[3]-1;
   for(const frame of frames){for(let i=0;i<3;i++){const b=frame.buttons[i];if(!b)continue;assert(!intersects(b,frame.level),`overlap badge: ${JSON.stringify(frame)}`);assert(!intersects(b,frame.play),`overlap Play: ${JSON.stringify(frame)}`);assert(Math.abs(b[1]-last.buttons[i][1])<=2&&Math.abs(b[0]-last.buttons[i][0])<=2,`position jump: ${JSON.stringify({frame,last})}`);}}
   assert(last.buttons.every(b=>b&&Math.abs(b[1]-last.buttons[1][1])<1));
   assert(last.buttons[0][0]+last.buttons[0][2]<last.buttons[1][0]&&last.buttons[1][0]+last.buttons[1][2]<last.buttons[2][0]);
   await p.screenshot({path:path.join(out,name+'.png')});
  }
  await validate(`cold_${viewport.width}x${viewport.height}`,await child.evaluate(()=>__homeFrames));
  if(viewport.width===390){
   // Menu return exercises native layout destruction/recreation, not just hiding a DOM modal.
   await child.evaluate(()=>c2_callFunction('levelStart'));await child.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='game');
   await f.locator('#oc-challenge-entry').waitFor({state:'hidden'});await f.locator('#oc-daily-entry').waitFor({state:'hidden'});await child.evaluate(()=>{__homeFrames.length=0;c2_callFunction('levelFailQuit');});
   await child.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu');await f.locator('#oc-daily-entry').waitFor({state:'visible'});await p.waitForTimeout(1000);
   await validate('return_390x844',await child.evaluate(()=>__homeFrames));
   for(const next of [{width:430,height:932},{width:360,height:740},{width:720,height:480},{width:360,height:640},{width:320,height:720}]){
    await child.evaluate(()=>{__homeFrames.length=0;});await p.setViewportSize(next);await p.waitForTimeout(1100);
    const frames=await child.evaluate(()=>__homeFrames);const target=frames.at(-1)?.rect;assert(target,'no post resize visible frames');
    await validate(`resize_${next.width}x${next.height}`,frames.filter(s=>s.rect[2]===target[2]&&s.rect[3]===target[3]));
   }
  }
  await c.close();
 }
 fs.writeFileSync(path.join(out,'frames.json'),JSON.stringify(evidence,null,2));console.log('Homepage first-visible through settled frames PASS');
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
