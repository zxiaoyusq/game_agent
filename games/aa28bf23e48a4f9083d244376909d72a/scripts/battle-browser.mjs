import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {serve} from './serve.mjs';

const chromiumPath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const metrics=`
if(s.mode==='trio'){
  v6metric: {
    camera.updateMatrixWorld();const shell=rigs[trio][0].shell;
    if(!shell.parent.visible)break v6metric;
    shell.updateWorldMatrix(true,true);const vertices=[];
    shell.traverse(m=>{if(!m.isMesh)return;const a=m.geometry.attributes.position;for(let j=0;j<a.count;j++)vertices.push(new T.Vector3().fromBufferAttribute(a,j).applyMatrix4(m.matrixWorld).project(camera));});
    const lo=(k)=>Math.min(...vertices.map(p=>p[k])),hi=(k)=>Math.max(...vertices.map(p=>p[k]));
    const lower=new T.Vector3(camera.position.x,0,14).project(camera);
    field.dataset.metrics=JSON.stringify({width:(hi('x')-lo('x'))/2*w,height:(hi('y')-lo('y'))/2*h,centerY:(2-hi('y')-lo('y'))*h/4,centerX:(2+hi('x')+lo('x'))*w/4,railY:(1-lower.y)*h/2,belowRailFraction:Math.max(0,Math.min(1,(1+lower.y)/2)),pitchDeg:Math.asin(-camera.getWorldDirection(new T.Vector3()).y)*180/Math.PI});
  }
}
`;
const go=(p,state,timeout=12000)=>p.waitForFunction(s=>document.querySelector('#app').dataset.state===s,state,{timeout});
const until=(p,op,arg,timeout=12000)=>p.waitForFunction(op,arg,{timeout});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const info=p=>p.evaluate(()=>{
 const $=id=>document.getElementById(id),{state,match,tick,x,z,integrity,out,shield}=$('app').dataset;
 return {state,match,tick:+tick,x:+x,z:+z,hull:+integrity,out:+out,shield:+shield,clock:$('clock').textContent,ink:$('ink').value,scores:['teal','coral','amber'].map(k=>+$ (k).textContent),held:[...document.querySelectorAll('#controls [data-held]')].map(e=>e.id)};
});
async function measure(p,old=false){
 return p.evaluate(old=>{
   const box=s=>document.querySelector(s).getBoundingClientRect().toJSON(),field=box('#field'), area=field.width*field.height;
   const keys=['#hud','#controls','#move','#aim','#dive','#pause','#clock','#ink','#traction','#amberScore'];
   const layout=Object.fromEntries(keys.map(k=>[k.slice(1),box(k)]));
   const visible=old?['#hud','#controls']:['.scores>div:not([hidden])','#clock','#pause','#traction','#dive','#ink','.pad i','.pad span'];
   const rects=visible.flatMap(k=>[...document.querySelectorAll(k)]).filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
   // Union of fixed HUD bounding rectangles; on V5 none overlaps its smaller canvas.
   function union(bounds){
     const rs=rects.map(r=>[Math.max(r.left,bounds.left),Math.min(r.right,bounds.right),Math.max(r.top,bounds.top),Math.min(r.bottom,bounds.bottom)]).filter(([a,b,c,d])=>a<b&&c<d);
     const xs=[...new Set(rs.flatMap(r=>r.slice(0,2)))].sort((a,b)=>a-b);let sum=0;
     for(let i=1;i<xs.length;i++){
       const intervals=rs.filter(r=>r[0]<xs[i]&&r[1]>xs[i-1]).map(r=>r.slice(2)).sort((a,b)=>a[0]-b[0]);let last=-Infinity,len=0;
       for(const [a,b] of intervals){len+=Math.max(0,b-Math.max(last,a));last=Math.max(last,b);}
       sum+=len*(xs[i]-xs[i-1]);
     }return sum;
   }
   const model=JSON.parse(document.querySelector('#field').dataset.metrics||'null');
   if(model){model.viewportHeightFraction=model.height/innerHeight;model.fieldHeightFraction=model.height/field.height;model.viewportBBoxFraction=model.width*model.height/(innerHeight*innerWidth);}
   return {viewport:[innerWidth,innerHeight],scrollWidth:document.documentElement.scrollWidth,field,layout,model,overlayFraction:union(field)/area,hudViewportFraction:union({left:0,right:innerWidth,top:0,bottom:innerHeight})/(innerWidth*innerHeight),freeControlGap:document.elementFromPoint(innerWidth/2,innerHeight-44)?.tagName};
 },old);
}
export async function runBattle(chromium,{root='dist',archive='evidence/extracted-play',out='evidence/import-browser.json',short=false}={}){
 const dir=`${dirname(out)}/battle`;await mkdir(dir,{recursive:true});
 const log={status:'running',root,archive,issues:[],method:'Real Chromium WebGL2. Trusted CDP two-finger touch and keyboard, real round clock. Comparison additionally instruments projection only.',views:[]};
 let browser,sites=[],current,phase='startup';
 async function site(root){const s=await serve(0,root);sites.push(s);return s;}
 async function open(site,width,height,{touch=true,measureProjection=false,safe=false}={}){
   const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
   await context.route('**/*',async route=>{
     const url=route.request().url();if(!url.startsWith(site.url)){log.issues.push(`External blocked: ${url}`);return route.abort();}
     if(measureProjection&&url.endsWith('/view.js')){const response=await route.fetch();const body=(await response.text()).replace('    renderer.render(scene,camera);',metrics+'    renderer.render(scene,camera);');return route.fulfill({response,body});}
     return route.continue();
   });
   const p=current=await context.newPage(),requests=[];
   p.on('pageerror',e=>log.issues.push(e.message));p.on('console',e=>{if(e.type()==='error')log.issues.push(e.text());});
   p.on('requestfailed',q=>log.issues.push(`${q.url()}: ${q.failure()?.errorText}`));p.on('response',r=>{requests.push([new URL(r.url()).pathname,r.status()]);if(r.status()>=400)log.issues.push(`${r.status()} ${r.url()}`);});
   await p.goto(site.url);await go(p,'Ready');assert.equal(await p.locator('#app').getAttribute('data-three'),'170');
   await p.evaluate(safe=>{
     const app=document.getElementById('app');window.record={rounds:[],combat:[],hits:[],input:[]};
     for(const [event,key] of [['chroma-round','rounds'],['chroma-combat','combat'],['chroma-hit','hits']])app.addEventListener(event,e=>window.record[key].push(e.detail));
     for(const type of ['pointerdown','pointermove','pointercancel'])app.addEventListener(type,e=>{
       const who=e.target.closest('#move,#aim,#dive')?.id;
       if(who)window.record.input.push({type,who,id:e.pointerId,trusted:e.isTrusted,pointer:e.pointerType,tick:+app.dataset.tick});
     },true);
     if(safe)for(const [k,v] of Object.entries({top:18,bottom:20,left:3,right:3}))app.style.setProperty(`--test-${k}`,`${v}px`);
   },safe);
   const cdp=await context.newCDPSession(p),at=async(id,n)=>{const b=await p.locator('#'+id).boundingBox();return {x:Math.round(b.x+b.width*.5),y:Math.round(b.y+b.height*.5),id:n};};
   return {p,at,requests,touch:(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points}),close:async()=>{await context.close();current=null;}};
 }
 const shot=async(p,name)=>{const path=`${dir}/${name}.png`;await p.screenshot({path,timeout:12000});return path;};
 const drag=(a,x,z)=>({...a,x:Math.round(a.x+32*x),y:Math.round(a.y+32*z)});
 async function keys(p,key,axis,operator,target){
   await p.keyboard.down(key);try{await until(p,({axis,operator,target})=>operator==='<'?+document.querySelector('#app').dataset[axis]<target:+document.querySelector('#app').dataset[axis]>target,{axis,operator,target});}
   finally{await p.keyboard.up(key);}return info(p);
 }
 async function touchBasics(s){
   const {p,at,touch}=s,m=await at('move',1),a=await at('aim',2),d=await at('dive',3),start=await info(p);
   await touch('touchStart',[m]);await touch('touchStart',[m,a]);
   await touch('touchMove',[drag(m,0,-1),drag(a,0,-1)]);
   await until(p,z=>+document.querySelector('#app').dataset.z<z-.08&&document.querySelector('#ink').value<99&&document.querySelectorAll('.pad[data-held]').length===2,start.z);
   const both=await info(p);await touch('touchMove',[m,drag(a,0,-1)]);
   await until(p,()=>document.querySelector('#ink').value<78);await touch('touchEnd');
   await touch('touchStart',[m]);await touch('touchStart',[m,d]);await touch('touchMove',[drag(m,1,0),d]);
   await until(p,()=>document.querySelector('#dive').hasAttribute('data-active'));const diving=await info(p);
   await until(p,ink=>document.querySelector('#dive').hasAttribute('data-active')&&document.querySelector('#ink').value>ink+.1,diving.ink);
   const refill=await info(p);await touch('touchCancel');await until(p,()=>!document.querySelector('#controls [data-held],#dive[data-active]'));
   const stopped=await info(p);await p.waitForTimeout(160);const later=await info(p);assert.deepEqual([later.x,later.z],[stopped.x,stopped.z]);
   const inputs=await p.evaluate(()=>window.record.input);assert(inputs.some(e=>e.type==='pointercancel'&&e.trusted));assert(inputs.some(e=>e.who==='aim'&&e.type==='pointermove'&&e.trusted&&e.pointer==='touch'));
   return {start,both,diving,refill,stopped,inputs};
 }
 function checkLayout(m,w,h){
   const {layout:l}=m;assert.equal(m.field.height,h);assert.equal(m.scrollWidth,w);assert(m.overlayFraction<.15&&m.overlayFraction>.01);
   assert(l.hud.top>=18&&l.move.left>=3&&l.aim.right<=w-3&&l.dive.bottom<=h-20&&l.aim.bottom<=h-20);
   assert(l.pause.height>=44&&l.dive.height>=44&&l.move.right<l.aim.left&&l.dive.bottom<l.aim.top&&l.amberScore.width>30);assert.equal(m.freeControlGap,'CANVAS');
 }
 try{
   const built=await site(root),packed=archive===root?built:await site(archive),old=await site('baseline/v5');
   browser=await chromium.launch({executablePath:chromiumPath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
   phase='V5 and current same-state comparison';log.comparison=[];
   for(const [label,target] of [['v5',old],['current',built]]){
     const s=await open(target,390,844,{measureProjection:true}),{p}=s;
     const r={label};log.comparison.push(r);
     await btn(p,'Three-Team Battle').tap();await go(p,'Countdown');
     r.spawn={state:await info(p),metrics:await measure(p,label==='v5'),image:await shot(p,`${label}-spawn`)};
     assert.equal(r.spawn.state.tick,0);assert.equal(r.spawn.state.clock,'2:54');assert(r.spawn.metrics.model?.height>10);
     await go(p,'Playing');await keys(p,'s','z','>',13.77);await p.waitForTimeout(150);
     r.low={state:await info(p),metrics:await measure(p,label==='v5'),image:await shot(p,`${label}-low-edge`)};
     await s.close();
   }
   phase='short portrait controls';
   for(const [width,height,target] of [[360,640,packed],[540,900,built]]){
     const s=await open(target,width,height,{safe:true}),{p}=s,r={width,height,source:target===packed?archive:root,requests:s.requests};log.views.push(r);
     await btn(p,'Three-Team Battle').tap();await go(p,'Countdown');r.layout=await measure(p);checkLayout(r.layout,width,height);
     await go(p,'Playing');r.touch=await touchBasics(s);r.image=await shot(p,`portrait-${width}`);await s.close();
   }
   phase='V4 duel';
   {
     const s=await open(built,390,844,{safe:true}),{p}=s;await btn(p,'Duel Trial').tap();await go(p,'Training');assert.match(await p.locator('#lessonText').innerText(),/Move the left stick/);
     await btn(p,'Skip Tutorial').tap();await go(p,'Countdown');log.duel={start:await info(p)};assert.equal(log.duel.start.clock,'1:00');assert(await p.locator('#amberScore').isHidden());
     await go(p,'Playing');log.duel.touch=await touchBasics(s);
     await until(p,()=>['teal','coral'].every(k=>+document.getElementById(k).textContent>9));log.duel.scored=await info(p);log.duel.image=await shot(p,'duel');
     if(!short){await go(p,'Results',90000);log.duel.end=await info(p);assert.equal(log.duel.end.tick,1800);log.duel.summary=await p.locator('#summary').innerText();assert.equal([...log.duel.summary.matchAll(/(\d+) tiles/g)].reduce((a,m)=>a+Number(m[1]),0),536);log.duel.resultImage=await shot(p,'duel-results');await btn(p,'Play Again').tap();await go(p,'Countdown');assert.equal((await info(p)).tick,0);}
     await s.close();
   }
   phase='390 normal entry';
   {
     const s=await open(built,390,844,{safe:true}),{p,touch,at}=s,r={width:390,height:844,source:root,requests:s.requests,screens:{}};log.views.push(r);
     r.screens.entry=await shot(p,'entry-390');await btn(p,'Three-Team Battle').tap();await go(p,'Countdown');r.spawn=await info(p);r.layout=await measure(p);checkLayout(r.layout,390,844);
     r.screens.spawn=await shot(p,'spawn-390');await go(p,'Playing');const started=performance.now();r.touch=await touchBasics(s);
     phase='390 routes';r.routes={west:[],east:[]};
     r.routes.west.push(await keys(p,'a','x','<',1.75),await keys(p,'w','z','<',7.55));r.screens.west=await shot(p,'west-lane');
     r.routes.east.push(await keys(p,'d','x','>',8.32),await keys(p,'s','z','>',9.9),await keys(p,'w','z','<',7.55));r.screens.east=await shot(p,'east-lane');
     phase='390 combat with touch';
     const a=await at('aim',2),m=await at('move',1);let firing=false;
     async function aim(x,z,moveX=0,moveZ=0){
       if(!firing){await touch('touchStart',[m]);await touch('touchStart',[m,a]);firing=true;}
       const n=Math.hypot(x,z)||1;await touch('touchMove',[drag(m,moveX,moveZ),drag(a,x/n,z/n)]);
     }
     try{
       for(let n=0;n<86;n++){
         const [v,rr]=await Promise.all([info(p),p.evaluate(()=>({round:window.record.rounds.at(-1),hit:window.record.hits.find(h=>h.source===0),out:window.record.combat.find(e=>e.type==='out'&&(e.target===0||e.source===0)),ret:window.record.combat.find(e=>e.type==='return'&&window.record.combat.some(o=>o.type==='out'&&o.target===e.target&&o.tick<e.tick&&(o.source===0||o.target===0)))}))]);
         if(rr.hit&&!r.screens.contact)r.screens.contact=await shot(p,'touch-contact');
         if(rr.out&&!r.screens.out){r.out=rr.out;r.screens.out=await shot(p,'touch-out');}
         if(rr.ret&&rr.hit){r.return=rr.ret;r.screens.return=await shot(p,'touch-return');break;}
         if(v.out){if(firing){await touch('touchCancel');firing=false;}}
         else if(rr.round){
           const order=rr.round.cars.map((c,i)=>({...c,i,d:Math.hypot(c.x-v.x,c.z-v.z)})).filter(c=>c.team!==1&&!c.outUntil).sort((a,b)=>a.d-b.d);
           const c=order[0];if(c){const dx=c.x-v.x,dz=c.z-v.z,len=c.d||1;await aim(dx,dz,c.d>1.1?dx/len:0,c.d>1.1?dz/len:0);}
         }
         await p.waitForTimeout(150);
       }
     }finally{if(firing)await touch('touchCancel');}
     const proof=await p.evaluate(()=>window.record);r.combatSample={outgoing:proof.hits.find(h=>h.source===0),incoming:proof.hits.find(h=>h.slot===0),firstCombat:proof.combat.slice(0,20)};
     assert(r.combatSample.outgoing&&r.combatSample.outgoing.integrity<100,'no player spray contact');assert(r.out&&r.return,'no player-related out/return');assert.equal(r.return.tick-r.out.tick,66);
     assert(proof.hits.every(h=>h.team!==h.target));
     await btn(p,'Pause').tap();await go(p,'Paused');r.pause=await info(p);await p.waitForTimeout(220);assert.deepEqual(await info(p),r.pause);await btn(p,'Resume').tap();await go(p,'Playing');
     if(!short){
       phase='390 real-time settlement';await go(p,'Results',220000);r.wallRoundMs=Math.round(performance.now()-started);assert(r.wallRoundMs>=173000);
       r.end=await info(p);r.summary=await p.locator('#summary').innerText();r.events=await p.evaluate(()=>window.record);
       const end=r.events.rounds.at(-1);assert.equal(end.tick,5220);assert.equal(r.end.clock,'0:00');assert.equal(end.scores.reduce((a,b)=>a+b),540);
       assert.deepEqual(end.scores.slice(1),r.end.scores);assert.deepEqual([...r.summary.matchAll(/(\d+) tiles/g)].map(m=>+m[1]),[...end.scores.slice(1),end.scores[0]]);
       assert(end.stats.slice(1).every(b=>b.painted&&b.distance>10));for(let t=1;t<4;t++)assert(end.transfers.some((row,from)=>from&&from!==t&&row[t]>0));
       assert.deepEqual(end.result.leaders,end.scores.slice(1).flatMap((n,i,a)=>n===Math.max(...a)?[i+1]:[]));
       r.screens.results=await shot(p,'trio-results');await btn(p,'Play Again').tap();await go(p,'Countdown');r.restart=await info(p);
       const fresh=await p.evaluate(()=>window.record.rounds.at(-1));assert.deepEqual({...fresh,id:0},{...r.events.rounds[0],id:0});assert.deepEqual(r.restart,r.spawn);r.screens.restart=await shot(p,'trio-restart');
     }
     await s.close();
   }
   phase='desktop input';
   {
     const s=await open(built,900,760,{touch:false}),{p}=s;await btn(p,'Duel Trial').click();await go(p,'Training');const start=await info(p);
     const moved=await keys(p,'w','z','<',start.z-.18);const b=await p.locator('#field').boundingBox();await p.mouse.move(b.x+b.width*.5,b.y+b.height*.35);await p.mouse.down();
     await until(p,()=>document.querySelector('#ink').value<99);await p.mouse.up();log.desktop={start,moved,after:await info(p)};await s.close();
   }
   assert.deepEqual(log.issues,[]);log.status='passed';
 }catch(e){log.status='failed';log.phase=phase;log.error=e.stack;if(current){try{log.diagnostic=await info(current);log.diagnosticEvents=await current.evaluate(()=>window.record);log.failureImage=await shot(current,'failure');}catch{}}throw e;
 }finally{
   await writeFile(out,JSON.stringify(log,null,2)+'\n');
   console.log(JSON.stringify({status:log.status,phase,error:log.error,issues:log.issues,comparison:log.comparison?.map(r=>({label:r.label,spawn:r.spawn?.metrics,low:r.low?.metrics.model})),views:log.views.map(r=>({width:r.width,overlay:r.layout?.overlayFraction,wallRoundMs:r.wallRoundMs,end:r.end,combat:r.combatSample,out:r.out,return:r.return})),duel:log.duel?.end,diagnostic:log.diagnostic}));
   await browser?.close();await Promise.all(sites.map(s=>new Promise(ok=>s.server.close(ok))));
 }
}
