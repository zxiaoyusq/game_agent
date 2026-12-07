import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {serve} from './serve.mjs';
import {C,W,H,center,index,blocked} from '../src/rules.js';
import {ROUTES,WATER,TRIO_WALLS,canTravel} from '../src/trio-map.js';
import {TRIO_TOTAL} from '../src/trio.js';

const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
export const go=(p,state,timeout=12000)=>p.waitForFunction(s=>document.querySelector('#app').dataset.state===s,state,{timeout});
export const until=(p,op,arg,timeout=8000)=>p.waitForFunction(op,arg,{timeout});
export const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const read=()=>{
  const $=id=>document.getElementById(id),a=$('app').dataset;
  return {state:a.state,match:a.match,x:+a.x,z:+a.z,tick:+a.tick,ink:$('ink').value,hull:+a.integrity,out:+a.out,shield:+a.shield,
    scores:['teal','coral','amber'].map(k=>+$(k).textContent),clock:$('clock').textContent,
    held:[...document.querySelectorAll('#controls [data-held]')].map(e=>e.id),dive:$('dive').hasAttribute('data-active'),feed:$('combatFeed')?.hidden===false?$('combatFeed').textContent:''};
};
export const info=p=>p.evaluate(read);
export const drag=(a,x,z)=>({...a,x:Math.round(a.x+31*x),y:Math.round(a.y+31*z)});
export const direction=(x,z)=>{const d=Math.hypot(x,z)||1;return [x/d,z/d];};
const projection=`    window.v7Projection=(water,solids,forward)=>{
      const v=new T.Vector3(),rc=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),0);
      const inside=(p,rs)=>rs.some(([a,b,c,d])=>p.x>=a&&p.x<c&&p.z>=b&&p.z<d);
      const deck=p=>p.x>=0&&p.z>=0&&p.x<10&&p.z<14&&!inside(p,water);
      let empty=0,walkable=0;const n=32;
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        rc.setFromCamera(v.set((i+.5)*2/n-1,(j+.5)*2/n-1,0),camera);
        const g=rc.ray.intersectPlane(ground,new T.Vector3());
        if(!g||!deck(g))empty++;else if(!inside(g,solids))walkable++;
      }
      const shell=rigs[trio][0].shell,lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
      shell.updateWorldMatrix(true,true);shell.traverse(m=>{if(!m.isMesh)return;const a=m.geometry.attributes.position;
        for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld).project(camera);
          lo[0]=Math.min(lo[0],v.x);hi[0]=Math.max(hi[0],v.x);lo[1]=Math.min(lo[1],v.y);hi[1]=Math.max(hi[1],v.y);}});
      const nearRail=v.set(camera.position.x,0,14).project(camera).y;
      const samples=[];for(let d=.25;d<=7;d+=.25){
        const x=human.x+forward[0]*d,z=human.z+forward[1]*d;v.set(x,0,z).project(camera);
        if(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))>1||!deck({x,z})||blocked(human.x,human.z,x-human.x,z-human.z,walls))break;
        samples.push(d);
      }
      return {samples:n*n,offDeckFraction:empty/(n*n),walkableFraction:walkable/(n*n),belowSouthRailFraction:Math.max(0,Math.min(1,(1+nearRail)/2)),
        shellPx:[(hi[0]-lo[0])*w/2,(hi[1]-lo[1])*h/2],shellViewportArea:(hi[0]-lo[0])*(hi[1]-lo[1])/4,
        shellCenter:[(2+hi[0]+lo[0])*w/4,(2-hi[1]-lo[1])*h/4],forward,unbrokenVisiblePath:samples.at(-1)??0};
    };
`;

export async function layout(p,w,h,inset){
  const m=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();
    const names=['#field','canvas','#hud','#clock','#pause','#move','#aim','#dive','#amberScore'];
    const r=Object.fromEntries(names.map(k=>[k,rect(k)]));
    const paint=[...document.querySelectorAll('.scores>div:not([hidden]),#clock,#pause,#traction,#dive,#ink,.pad i,.pad span')]
      .filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
    const x=[...new Set(paint.flatMap(e=>[e.left,e.right]))].sort((a,b)=>a-b);let area=0;
    for(let i=1;i<x.length;i++){
      let end=0;for(const e of paint.filter(r=>r.left<x[i]&&r.right>x[i-1]).sort((a,b)=>a.top-b.top)){
        area+=(x[i]-x[i-1])*Math.max(0,e.bottom-Math.max(e.top,end));end=Math.max(end,e.bottom);
      }
    }
    return {r,overlayFraction:area/(innerWidth*innerHeight),scrollWidth:document.documentElement.scrollWidth,
      controlGap:document.elementFromPoint(innerWidth/2,innerHeight-44)?.tagName,
      hudText:document.querySelector('#hud').innerText};
  });
  const {r}=m;for(const k of ['#field','canvas'])assert.deepEqual([r[k].width,r[k].height],[w,h]);
  assert.equal(m.scrollWidth,w);assert.equal(m.controlGap,'CANVAS');assert(m.overlayFraction<.15);
  assert(r['#hud'].top>=(inset?18:0)&&r['#move'].left>=(inset?3:0)&&r['#aim'].right<=w-(inset?3:0));
  assert(r['#aim'].bottom<=h-(inset?20:0)&&r['#pause'].height>=44&&r['#dive'].height>=44&&r['#amberScore'].width>30);
  assert(r['#dive'].bottom<r['#aim'].top&&r['#move'].right<r['#aim'].left);return m;
}

export async function controls(s,{extra=false}={}){
  const {p,touch,at}=s,m=await at('move',1),a=await at('aim',2),d=await at('dive',3),start=await info(p);
  await touch('touchStart',[m]);await touch('touchStart',[m,a]);
  const third={...m,id:4,x:m.x+13,y:m.y+15};
  if(extra)await touch('touchStart',[m,a,third]);
  await touch('touchMove',[drag(m,0,-1),drag(a,0,-1),...(extra?[third]:[])]);
  await until(p,z=>+document.querySelector('#app').dataset.z<z-.12&&document.querySelector('#ink').value<99&&document.querySelectorAll('.pad[data-held]').length===2,start.z);
  const both=await info(p);assert.deepEqual(both.held,['move','aim']);
  await touch('touchMove',[m,drag(a,0,-1),...(extra?[third]:[])]);
  await until(p,()=>document.querySelector('#ink').value<81);await touch('touchEnd');
  await touch('touchStart',[m]);await touch('touchStart',[m,d]);await touch('touchMove',[drag(m,0,-1),d]);
  await until(p,()=>document.querySelector('#dive').hasAttribute('data-active'));const diving=await info(p);
  await until(p,ink=>document.querySelector('#dive').hasAttribute('data-active')&&document.querySelector('#ink').value>ink+.1,diving.ink);
  const refill=await info(p);assert(refill.z<diving.z);const image=await s.shot('dive-refill');
  await touch('touchCancel');await until(p,()=>!document.querySelector('#controls [data-held],#dive[data-active]'));
  const stop=await info(p);await p.waitForTimeout(150);const later=await info(p);assert.deepEqual([stop.x,stop.z],[later.x,later.z]);
  const inputs=await p.evaluate(()=>window.record.input);assert(inputs.some(e=>e.trusted&&e.who==='aim'&&e.type==='pointermove'));
  if(extra)assert(inputs.filter(e=>e.who==='move'&&e.type==='pointerdown').length>=3);
  return {start,both,diving,refill,stop,inputs,image};
}

export async function walk(s,path,log,{recover=false}={}){
  const m=await s.at('move',1);const {p,touch}=s;await touch('touchStart',[m]);
  let retreats=0;
  try{legs:for(let j=0;j<path.length;j++){
    const [x,z]=path[j];let v=await info(p);const leg={target:[x,z],from:v};log.push(leg);
    for(let i=0;i<60&&Math.hypot(x-v.x,z-v.z)>.135;i++){
      if(recover&&v.out){
        const interruption={out:v};(leg.interruptions??=[]).push(interruption);
        assert(++retreats<=3,'route repeatedly interrupted');
        await until(p,()=>+document.querySelector('#app').dataset.out===0,undefined,6000);
        v=interruption.back=await info(p);
        interruption.events=await p.evaluate(()=>window.record.combat.filter(e=>e.target===0).slice(-2));
        assert.deepEqual(interruption.events.map(e=>e.type),['out','return']);
        assert.equal(interruption.events[1].tick-interruption.events[0].tick,66);
        if(j>0){j=-1;continue legs;}
      }
      if(recover&&!v.held.includes('move')){await touch('touchEnd');await touch('touchStart',[m]);v=await info(p);}
      assert(!v.out&&v.held.includes('move'),'move capture interrupted in route');
      const [u,w]=direction(x-v.x,z-v.z);await touch('touchMove',[drag(m,u,w)]);
      await until(p,t=>+document.querySelector('#app').dataset.tick>=t,v.tick+2,2500);v=await info(p);
    }
    leg.reached=v;assert(Math.hypot(x-v.x,z-v.z)<.19,`unreached waypoint ${x},${z}: ${v.x},${v.z}`);
  }}finally{await touch('touchEnd');}
}
export function stepToward(v,c){
  if(!blocked(v.x,v.z,c.x-v.x,c.z-v.z,TRIO_WALLS)&&[.25,.5,.75,1].every(t=>canTravel(v.x+(c.x-v.x)*t,v.z+(c.z-v.z)*t)))return [c.x,c.z];
  const start=index(v.x,v.z),end=index(c.x,c.z),first=new Map([[start,start]]),q=[start];
  for(let k=0;k<q.length;k++){
    const i=q[k],col=i%W,row=Math.floor(i/W);if(i===end)return center(first.get(i));
    for(const j of [col?i-1:-1,col+1<W?i+1:-1,row?i-W:-1,row+1<H?i+W:-1]){
      if(j<0||first.has(j)||!canTravel(...center(j)))continue;first.set(j,i===start?j:first.get(i));q.push(j);
    }
  }return [c.x,c.z];
}

async function engage(s,r){
  const {p,touch}=s;const m=await s.at('move',1),a=await s.at('aim',2);let held=false,streak=0;
  const start=(await info(p)).tick;
  const signals=()=>p.evaluate(()=>({round:window.record.rounds.at(-1),outgoing:window.record.hits.find(e=>e.source===0),incoming:window.record.hits.find(e=>e.slot===0),out:window.record.combat.find(e=>e.target===0&&e.type==='out'),back:window.record.combat.find(e=>e.target===0&&e.type==='return')}));
  try{while(true){
    const v=await info(p),e=await signals();Object.assign(r,{outgoing:e.outgoing,incoming:e.incoming,out:e.out,back:e.back,last:v});
    if(e.outgoing&&!r.contactImage)r.contactImage=await s.shot('player-contact');
    if(e.out&&v.out&&!r.outImage)r.outImage=await s.shot('player-out');
    if(e.back&&!r.backImage)r.backImage=await s.shot('player-return');
    if(e.outgoing&&e.back)break;
    if(v.tick>start+1020)break;
    if(v.out||!e.round){if(held){await touch('touchCancel');held=false;}}
    else {
      if(!held||!v.held.includes('move')){if(held)await touch('touchCancel');await touch('touchStart',[m]);await touch('touchStart',[m,a]);held=true;}
      const order=e.round.cars.map((c,i)=>({...c,i,d:Math.hypot(c.x-v.x,c.z-v.z),visible:!blocked(v.x,v.z,c.x-v.x,c.z-v.z,TRIO_WALLS)}))
        .filter(c=>c.team!==1&&!c.outUntil&&!c.shieldUntil).sort((a,b)=>(a.d+(a.visible?0:2))-(b.d+(b.visible?0:2)));
      const c=order[0];if(c){
        const [tx,tz]=stepToward(v,c),[dx,dz]=direction(tx-v.x,tz-v.z);
        const chase=!c.visible||c.d>(e.outgoing?1.2:2.25),fire=(!e.outgoing||e.back)&&c.visible&&c.d<3.05;
        await touch('touchMove',[chase?drag(m,dx,dz):m,fire?drag(a,...direction(c.x-v.x,c.z-v.z)):a]);
      }
    }
    await until(p,t=>+document.querySelector('#app').dataset.tick>=t,v.tick+3,3500);assert(++streak<460);
  }}finally{if(held)await touch('touchCancel');}
  assert(r.outgoing&&r.outgoing.integrity<100,'no outgoing player hit');assert(r.incoming&&r.out&&r.back,'no player out/return');
  assert.equal(r.back.tick-r.out.tick,66);assert(r.outImage&&r.backImage);
  const v=await info(p);assert(!v.out&&v.hull>0);
  r.reentry=[];const n=[[-.34,-.28],[.34,-.28],[0,.38]].find(([x,z])=>canTravel(v.x+x,v.z+z));assert(n);await walk(s,[[v.x+n[0],v.z+n[1]]],r.reentry);
}

export async function runV7(chromium,{root='dist',archive=root,out='evidence/import-browser.json',suite=null,projectionProbe=projection,evidenceGroup=suite?'v8':'v7'}={}){
  const dir=`${dirname(out)}/${evidenceGroup}`;await mkdir(dir,{recursive:true});
  const log={status:'running',root,archive,cases:{},issues:[],method:'Chromium WebGL2 + trusted CDP multi-touch; no simulation state writes; natural 30 Hz round clock. Read-only camera probe only on marked cases.'};
  const sites=[];let browser;
  const site=async root=>{const s=await serve(0,root);sites.push(s);return {...s,entry:existsSync(`${root}/modes.html`)?`${s.url}modes.html`:s.url};};
  async function open(target,w,h,{inset=false,probe=false,mobile=true}={}){
    const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    const requests=[];await ctx.route('**/*',async r=>{
      if(!r.request().url().startsWith(target.url)){log.issues.push('External '+r.request().url());return r.abort();}
      if(probe&&r.request().url().endsWith('/view.js')){const response=await r.fetch(),body=await response.text();
        return r.fulfill({response,body:body.replace('    renderer.render(scene,camera);',projectionProbe+'    renderer.render(scene,camera);')});}
      return r.continue();
    });
    const p=await ctx.newPage();p.on('pageerror',e=>log.issues.push(e.message));p.on('console',e=>{if(e.type()==='error')log.issues.push(e.text());});
    p.on('response',r=>{const key=new URL(r.url()).pathname;requests.push([key,r.status()]);if(r.status()>=400)log.issues.push(`${key}: ${r.status()}`);});
    p.on('requestfailed',q=>log.issues.push(`${q.url()}: ${q.failure()?.errorText}`));
    await p.goto(target.entry);await go(p,'Ready');assert.equal(await p.locator('#app').getAttribute('data-three'),'170');
    await p.evaluate(inset=>{
      const app=document.getElementById('app');window.record={input:[],hits:[],combat:[],rounds:[],route:[]};
      for(const [event,key] of [['chroma-round','rounds'],['chroma-hit','hits'],['chroma-combat','combat'],['chroma-route','route']])app.addEventListener(event,e=>window.record[key].push(e.detail));
      for(const type of ['pointerdown','pointermove','pointercancel'])app.addEventListener(type,e=>{
        const who=e.target.closest('#move,#aim,#dive')?.id;if(who)window.record.input.push({who,type,id:e.pointerId,trusted:e.isTrusted,pointer:e.pointerType,tick:+app.dataset.tick});
      },true);
      if(inset)for(const [k,v] of Object.entries({top:18,left:3,right:3,bottom:20}))app.style.setProperty(`--test-${k}`,`${v}px`);
    },inset);
    const cdp=await ctx.newCDPSession(p);
    return {p,ctx,requests,w,h,at:async(id,n)=>{const b=await p.locator('#'+id).boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2),id:n};},
      touch:async(type,points=[])=>{try{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});}
        catch(e){if(!(type==='touchCancel'&&e.message.includes('Must send a TouchStart first')))throw e;}}};
  }
  async function testcase(name,target,w,h,options,fn){
    let s;const r=log.cases[name]={viewport:[w,h],status:'running',screens:[]};
    try{s=await open(target,w,h,options);r.requests=s.requests;s.shot=async label=>{
      const path=`${dir}/${name}-${label}.png`;await s.p.screenshot({path,timeout:10000});r.screens.push({label,path,state:await info(s.p)});return path;
    };await fn(s,r);r.status='passed';}
    catch(e){r.status='failed';r.error=e.stack;if(s){try{r.failure=await info(s.p);r.failureImage=await s.shot('failure');r.tail=await s.p.evaluate(()=>({hits:window.record.hits.slice(-10),combat:window.record.combat.slice(-10),round:window.record.rounds.at(-1)}));}catch{}}}
    finally{await s?.ctx.close();console.log(`${name}: ${r.status}${r.error?' — '+r.error.split('\n').slice(0,7).join(' '):''}`);await writeFile(out,JSON.stringify(log,null,2)+'\n');}
  }
  const enter=async s=>{await btn(s.p,'Three-Team Battle').tap();await go(s.p,'Countdown');};
  const metric=(p,wet,solid,forward=[0,-1])=>p.evaluate(args=>window.v7Projection(...args),[wet,solid,forward]);
  try{
    const built=await site(root),packed=archive===root?built:await site(archive);
    browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});log.browser=browser.version();
    if(suite){
      await suite({log,testcase,enter,built,packed});
      assert.deepEqual(log.issues,[]);assert(Object.values(log.cases).every(c=>c.status==='passed'),'one or more browser cases failed');log.status='passed';return;
    }
    const old=await site('baseline/v5');
    for(const [name,target,wet,solids] of [['v5-edge',old,[],[[4,5.5,6,6.5],[2,8,3,9.5],[7,8,8,9.5]]],['v7-edge',built,WATER,TRIO_WALLS]])await testcase(name,target,390,844,{probe:true},async(s,r)=>{
      await enter(s);r.spawn=await metric(s.p,wet,solids);await s.shot('spawn');await go(s.p,'Playing');
      const m=await s.at('move',1);await s.touch('touchStart',[m]);await s.touch('touchMove',[drag(m,0,1)]);
      try{await s.p.evaluate(()=>new Promise((resolve,reject)=>{
        const a=document.querySelector('#app');let max=-Infinity,changed=0,start=+a.dataset.tick;
        function frame(){const t=+a.dataset.tick,z=+a.dataset.z;if(z>max+.0001){max=z;changed=t;}
          if(t>changed+10&&max>=13.65)resolve();else if(t>start+95)reject(new Error(`last legal Z=${max}`));else requestAnimationFrame(frame);}
        requestAnimationFrame(frame);
      }));}finally{await s.touch('touchEnd');}
      r.edge=await info(s.p);r.edgeNormalized=(13.8-r.edge.z)/13.6;assert(r.edgeNormalized>=0&&r.edgeNormalized<.011);
      r.model=await metric(s.p,wet,solids);r.image=await s.shot('reachable-rail');
      if(name==='v7-edge'){assert(r.model.belowSouthRailFraction<.05);assert(r.model.shellViewportArea<.035);assert(r.model.unbrokenVisiblePath>=1.75);}
    });
    const prior=log.cases['v5-edge'],next=log.cases['v7-edge'];
    if(prior.model&&next.model)log.comparison={normalizedDelta:Math.abs(prior.edgeNormalized-next.edgeNormalized),prior:prior.model,next:next.model,
      v6HistoricalSouthRailFraction:.255,limitation:'V6 historical reported value only; V5 rerun from included baseline.'};
    for(const [w,h,target] of [[360,640,packed],[540,900,built]])await testcase(`portrait-${w}`,target,w,h,{inset:true},async(s,r)=>{
      await enter(s);r.layout=await layout(s.p,w,h,true);await go(s.p,'Playing');r.control=await controls(s,{extra:true});await s.shot('after-touch-cancel');
    });
    await testcase('east-replay',packed,390,844,{probe:true},async(s,r)=>{
      await enter(s);await go(s.p,'Playing');r.route=[];
      await walk(s,ROUTES.east.slice(0,3),r.route);r.turn=await metric(s.p,WATER,TRIO_WALLS);await s.shot('east-turn');
      await walk(s,ROUTES.east.slice(3),r.route);r.court=await metric(s.p,WATER,TRIO_WALLS,[-1,0]);await s.shot('east-court');
      assert((await s.p.evaluate(()=>window.record.input)).some(e=>e.trusted&&e.who==='move'&&e.pointer==='touch'));
    });
    await testcase('west-replay',built,390,844,{probe:true},async(s,r)=>{
      await enter(s);await go(s.p,'Playing');r.route=[];
      await walk(s,ROUTES.west.slice(0,3),r.route);r.turn=await metric(s.p,WATER,TRIO_WALLS);await s.shot('west-turn');
      await walk(s,ROUTES.west.slice(3),r.route);r.court=await metric(s.p,WATER,TRIO_WALLS,[1,0]);await s.shot('west-court');
    });
    await testcase('desktop',built,900,760,{mobile:false},async(s,r)=>{
      await btn(s.p,'Duel Trial').click();await go(s.p,'Training');r.start=await info(s.p);
      await s.p.keyboard.down('w');await until(s.p,z=>+document.querySelector('#app').dataset.z<z-.25,r.start.z);await s.p.keyboard.up('w');
      const b=await s.p.locator('#field').boundingBox();await s.p.mouse.move(b.x+b.width/2,b.y+b.height*.31);await s.p.mouse.down();
      await until(s.p,()=>document.querySelector('#ink').value<99);await s.p.mouse.up();r.after=await info(s.p);
    });
    await testcase('duel',built,390,844,{},async(s,r)=>{
      const {p}=s;await btn(p,'Duel Trial').tap();await go(p,'Training');assert.match(await p.locator('#lessonText').innerText(),/Move the left stick/);
      await btn(p,'Skip Tutorial').tap();await go(p,'Countdown');assert(await p.locator('#amberScore').isHidden());assert.equal((await info(p)).clock,'1:00');await go(p,'Playing');
      r.control=await controls(s);await until(p,()=>['teal','coral'].every(k=>+document.getElementById(k).textContent>9));await s.shot('both-teams-scored');
      await go(p,'Results',100000);r.end=await info(p);assert.equal(r.end.tick,1800);r.summary=await p.locator('#summary').innerText();
      assert.equal([...r.summary.matchAll(/(\d+) tiles/g)].reduce((a,m)=>a+Number(m[1]),0),536);await s.shot('results');
      await btn(p,'Play Again').tap();await go(p,'Countdown');assert.equal((await info(p)).tick,0);
    });
    await testcase('normal-390',built,390,844,{},async(s,r)=>{
      const {p}=s;assert.equal(await p.evaluate(()=>document.activeElement.matches('a.sea-entry')),true);await s.shot('default-entry');
      await enter(s);r.spawn=await info(p);r.layout=await layout(p,390,844,false);assert.equal(r.spawn.clock,'2:54');await s.shot('landing');
      await go(p,'Playing');const start=performance.now();const failures=[];
      async function checkpoint(name,fn){try{await fn();}catch(e){failures.push({name,error:e.stack,state:await info(p)});await s.touch('touchCancel');await s.shot(`${name}-failed`);}}
      await checkpoint('touch',async()=>{r.control=await controls(s,{extra:true});});
      await checkpoint('west',async()=>{r.route=[];await walk(s,ROUTES.west.slice(0,3),r.route);await s.shot('west-cover-turn');});
      await checkpoint('combat',async()=>{r.combat={};await engage(s,r.combat);});
      await checkpoint('pause',async()=>{await btn(p,'Pause').tap();await go(p,'Paused');r.pause=await info(p);await p.waitForTimeout(180);assert.deepEqual(await info(p),r.pause);});
      if((await info(p)).state==='Paused'){await btn(p,'Resume').tap();await go(p,'Playing');}
      await go(p,'Results',255000);r.wallRoundMs=Math.round(performance.now()-start);r.end=await info(p);r.summary=await p.locator('#summary').innerText();
      const proof=await p.evaluate(()=>window.record),final=proof.rounds.at(-1);r.scoring={final,hitCount:proof.hits.length,combatCount:proof.combat.length,conservedSamples:proof.rounds.length};
      r.timeline=proof.rounds.filter(v=>v.tick%300===0).map(({tick,scores})=>({tick,scores}));
      assert.equal(r.end.tick,5220);assert.equal(r.end.clock,'0:00');assert(r.wallRoundMs>=172000);
      assert(proof.rounds.every(s=>s.scores.reduce((a,b)=>a+b)===TRIO_TOTAL));assert(proof.hits.every(h=>h.team!==h.target));
      assert.deepEqual(final.scores.slice(1),r.end.scores);assert.deepEqual([...r.summary.matchAll(/(\d+) tiles/g)].map(m=>+m[1]),[...final.scores.slice(1),final.scores[0]]);
      assert(final.stats.slice(1).every(b=>b.painted&&b.distance>10));assert.deepEqual(final.result.leaders,final.scores.slice(1).flatMap((n,i,a)=>n===Math.max(...a)?[i+1]:[]));
      await s.shot('results');await btn(p,'Play Again').tap();await go(p,'Countdown');r.restart=await info(p);
      assert.deepEqual(r.restart,r.spawn);const fresh=await p.evaluate(()=>window.record.rounds.at(-1));assert.deepEqual({...fresh,id:0},{...proof.rounds[0],id:0});await s.shot('restart');
      r.checkpointFailures=failures;assert.deepEqual(failures,[]);
    });
    assert(log.comparison?.normalizedDelta<.01,'missing equivalent reachable boundary samples');
    assert.deepEqual(log.issues,[]);assert(Object.values(log.cases).every(c=>c.status==='passed'),'one or more browser cases failed');log.status='passed';
  }catch(e){log.status='failed';log.error=e.stack;throw e;}
  finally{await writeFile(out,JSON.stringify(log,null,2)+'\n');await browser?.close();await Promise.all(sites.map(s=>new Promise(ok=>s.server.close(ok))));}
}
