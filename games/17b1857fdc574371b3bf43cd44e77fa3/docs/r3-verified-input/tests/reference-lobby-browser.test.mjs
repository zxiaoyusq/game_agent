import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {packageR3A,files,sha} from './ref-lobby-package.mjs';

const out='evidence/r3a';
const staged='.game-agent/build';
const direct='dist';
const lesson={team:'blue',players:[{id:'p',name:'Player'}],topPlayerId:'p',trophyDelta:0,returnHref:'./reference-lobby.html?returned=tutorial'};
const match={team:'orange',players:[{id:'m',name:'Mako'},{id:'p',name:'Player'},{id:'f',name:'Foam'}],topPlayerId:'m',trophyDelta:10,returnHref:'./reference-lobby.html?returned=team'};
const executablePath=process.env.CHROMIUM_PATH||['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].find(existsSync);
const browserImport=existsSync('.game-agent/browser/node_modules/playwright/index.mjs')?'../.game-agent/browser/node_modules/playwright/index.mjs':'playwright';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.txt':'text/plain','.json':'application/json'};

test('R3A built offline UI: lobby, mode interaction, supplied results and direct Team Brawl handoff', {timeout:120_000},async () => {
  await mkdir(out,{recursive:true});
  const report={status:'running',cases:[],scope:'R3A only; test fixtures do not start or complete a match'};
  let browser,server;
  try {
    // npm test can run independently: use the build if present, otherwise assemble exactly the same flat inputs.
    const root=existsSync(`${staged}/reference-lobby.html`)?staged:existsSync(`${direct}/reference-lobby.html`)?direct:null;
    let entries;
    if(root) {
      for(const file of files) assert.deepEqual(await readFile(`${root}/${file}`),await readFile(`src/${file}`),`stale build: ${file}`);
      const names=(await readdir(root,{withFileTypes:true})).filter(x=>x.isFile()).map(x=>x.name).sort();
      const legacy=[...names,'vendor/three.module.js','vendor/LICENSE.txt','vendor/provenance.json'];
      const result=await packageR3A(root,legacy);
      entries=result.entries; report.artifacts={merge:result.merge,offline:result.sample};report.served=`${root} → ZIP → extracted and byte-verified in memory`;
      const main=await readFile('src/main.js');
      assert.deepEqual(entries.get('main.js'),main,'offline ZIP main.js differs from source');
      report.mainSha256={source:sha(main),offline:sha(entries.get('main.js'))};
    } else {
      const names=await readdir('src');
      entries=new Map(await Promise.all(names.map(async n=>[n,await readFile(`src/${n}`)])));
      entries.set('vendor/three.module.js',await readFile('vendor/three.module.js'));
      report.served='source with local vendor (run npm run build to produce ZIPs)';
    }
    server=createServer((req,res)=>{
      const path=new URL(req.url,'http://localhost').pathname.slice('/r3a/'.length), data=entries.get(path);
      if(!data||!req.url.startsWith('/r3a/')){res.writeHead(404).end();return;}
      res.writeHead(200,{'content-type':mime[extname(path)]||'application/octet-stream','cache-control':'no-store'}).end(data);
    });
    await new Promise((ok,fail)=>server.listen(0,'127.0.0.1',ok).once('error',fail));
    const start=`http://127.0.0.1:${server.address().port}/r3a/`;
    const {chromium}=await import(browserImport);
    browser=await chromium.launch({executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
    report.browser=browser.version();
    for (const [width,height] of [[960,540],[390,844],[360,640]]) {
      const touch=width<500, safe=touch?{t:44,b:34,l:8,r:8}:{t:0,b:0,l:0,r:0};
      const c={width,height,touch,safe,status:'running',issues:[],trustedInput:[],requests:[],shots:[],layout:{}};report.cases.push(c);
      const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
      await context.route('**/*',route=>{
        const url=route.request().url();c.requests.push(new URL(url).pathname);
        if(url.startsWith(start)) return route.continue();
        c.issues.push(`external ${url}`);return route.abort();
      });
      await context.exposeBinding('recordLobbyInput',(_,event)=>c.trustedInput.push(event));
      await context.addInitScript(safe=>{
        document.addEventListener('pointerdown',e=>window.recordLobbyInput({id:e.target.closest('button,a')?.id||e.target.className,type:e.pointerType,trusted:e.isTrusted}),true);
        document.addEventListener('DOMContentLoaded',()=>{
          for(const [k,v] of Object.entries(safe)) document.documentElement.style.setProperty(`--s${k}`,`${v}px`);
        });
      },safe);
      const page=await context.newPage();page.setDefaultTimeout(8000);
      page.on('pageerror',e=>c.issues.push(e.message));
      page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/GPU stall|SwiftShader|GL Driver Message/.test(m.text()))c.issues.push(m.text());});
      page.on('requestfailed',r=>c.issues.push(`failed ${r.url()}`));
      page.on('response',r=>{if(r.status()>=400)c.issues.push(`${r.status()} ${r.url()}`);});
      const l=s=>page.locator(s), view=()=>l('#ref-lobby').getAttribute('data-view');
      const shot=async name=>{const path=`${out}/${width}-${name}.png`;const png=await page.screenshot({path});c.shots.push(path);return png;};
      async function checkVictoryPixels(png, kind) {
        const [crown,title]=await Promise.all([l('.crown').boundingBox(),l('.player-label:has(.crown) b').boundingBox()]);
        const y=Math.ceil(crown.y+crown.height+4), h=Math.floor(title.y-y-8), w=Math.round(h*.44);
        const bright=await page.evaluate(async ({image,y,h,w})=>{
          const img=new Image();img.src=`data:image/png;base64,${image}`;await img.decode();
          const c=document.createElement('canvas');c.width=w;c.height=h;
          const ctx=c.getContext('2d');ctx.drawImage(img,Math.floor((img.width-w)/2),y,w,h,0,0,w,h);
          const pixels=ctx.getImageData(0,0,w,h).data;let count=0;
          for(let i=0;i<pixels.length;i+=4){const rgb=[pixels[i],pixels[i+1],pixels[i+2]];if(Math.min(...rgb)>155&&Math.max(...rgb)-Math.min(...rgb)<65) count++;}
          return count/(w*h);
        },{image:png.toString('base64'),y,h,w});
        (c.victoryPixels??={})[kind]=bright;
        assert(bright>.12,`missing opaque white costume in ${kind}: ${bright}`);
      }
      const hit=async target=>{
        const box=await target.boundingBox();assert(box);
        const x=box.x+box.width/2,y=box.y+box.height/2;
        if(touch) await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
      };
      const bounds=async (name,selectors)=>{
        const b=await Promise.all(selectors.map(s=>l(s).boundingBox()));
        c.layout[name]=Object.fromEntries(selectors.map((s,i)=>[s,b[i]]));
        for(const rect of b) assert(rect&&rect.x>=safe.l&&rect.y>=safe.t&&rect.x+rect.width<=width-safe.r+.01&&rect.y+rect.height<=height-safe.b+.01,JSON.stringify(rect));
        for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++) {
          const a=b[i],d=b[j];assert(a.x+a.width<=d.x||d.x+d.width<=a.x||a.y+a.height<=d.y||d.y+d.height<=a.y,`${selectors[i]} overlaps ${selectors[j]}`);
        }
        for(const [i,s] of selectors.entries()) if(['#battle','#back','#next','#team-brawl'].includes(s)) assert(b[i].width>=44&&b[i].height>=44);
      };
      await page.goto(`${start}reference-lobby.html`);
      await page.waitForFunction(()=>document.querySelector('#lobby-stage').dataset.renderer==='three-170');
      c.drawCalls=Number(await l('canvas').getAttribute('data-draw-calls'));assert(c.drawCalls>=40);
      assert.equal(await view(),'lobby');assert.equal(await l('#trophy-delta').textContent(),'');assert.match(await l('.trophy').textContent(),/—/);
      const storage=()=>page.evaluate(()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage)}));
      const clean={local:[],session:[]};assert.deepEqual(await storage(),clean);
      for(const id of ['#shop','#inventory','.icon-button']) assert(await l(id).isDisabled());
      await bounds('lobby',['.trophy','.wallet','#shop','.kit','#battle']);await shot('lobby');
      for(const id of ['#shop','#inventory','.icon-button']) await hit(l(id));assert.equal(await view(),'lobby');
      await hit(l('#battle'));assert.equal(await view(),'select');
      const locked=l('.locked'); assert.equal(await locked.count(),2);
      for(const [i,n] of [50,150].entries()) {
        assert(await locked.nth(i).isDisabled());assert.match(await locked.nth(i).textContent(),new RegExp(String(n)));
        const url=page.url();await hit(locked.nth(i));assert.equal(page.url(),url);assert.equal(await view(),'select');
      }
      await bounds('select',['#back','#mode-title','#team-brawl','.mode-card:has(.royale)','.mode-card:has(.takedown)','#legacy-note']);await shot('modes');
      await hit(l('#back'));assert.equal(await view(),'lobby');
      const render=fixture=>page.evaluate(async fixture=>{const module=await import('./reference-lobby.js');module.renderVictory(fixture);},fixture);
      for(const [kind,fixture,names,trophy] of [['tutorial',lesson,['Player'],'0'],['team',match,['Player','Mako','Foam'],'+10']]) {
        await render(fixture);assert.equal(await view(),'victory');assert.equal(await l('#ref-lobby').getAttribute('data-team'),fixture.team);
        assert.deepEqual(await l('.player-label b').allTextContents(),names);assert.equal(await l('.crown').count(),1);
        assert.equal(await l('.player-label:has(.crown) b').textContent(),fixture.players[0].name);
        assert.equal(await l('#trophy-delta').textContent(),trophy);assert.deepEqual(await storage(),clean);
        await bounds(kind,['.victory-head','.crown','#next',...names.map((_,i)=>`.player-label:nth-child(${i+1}) b`)]);await checkVictoryPixels(await shot(`victory-${kind}`),kind);
        await Promise.all([page.waitForURL(`**/*?returned=${kind}`),hit(l('#next'))]);
        await page.waitForFunction(()=>document.querySelector('#lobby-stage').dataset.renderer==='three-170');assert.equal(await view(),'lobby');assert.deepEqual(await storage(),clean);
      }
      // The final Battle reveals a CSS background; leaving before its body arrives cancels the request.
      const [pattern]=await Promise.all([
        page.waitForEvent('requestfinished',r=>r.url()===`${start}ref-lobby-pattern.svg`&&r.frame()===page.mainFrame()),
        hit(l('#battle')),
      ]);
      const patternResponse=await pattern.response();
      assert(patternResponse?.ok(),'lobby background did not load successfully');
      c.handoffPattern={path:new URL(pattern.url()).pathname,status:patternResponse.status(),finished:true};
      assert.match(await l('#legacy-note').textContent(),/Three-Team Battle/);
      await Promise.all([page.waitForURL('**/modes.html'),hit(l('#team-brawl'))]);
      await page.waitForFunction(()=>document.querySelector('#app')?.dataset.state==='Countdown');
      assert.equal(await l('#app').getAttribute('data-entry'),'lobby');assert(await l('#panel').isHidden());
      assert.equal(await l('#clock').textContent(),'2:54');assert.deepEqual(await storage(),clean);
      for(const side of ['teal','coral','amber'])assert.equal(await l(`#${side}Crew`).textContent(),'3 crew');
      await shot('direct-handoff');
      for(const query of ['?source=team-brawl','?mode=team-brawl','?mode=takedown','?mode=battle-royale']){
        await page.goto(`${start}modes.html${query}`);
        await l('#trio').waitFor();assert(await l('#panel').isVisible());
        assert.equal(await l('#app').getAttribute('data-entry'),null);
      }
      c.legacy='Ready: legacy and pasted URLs do not auto-launch';
      for(const id of ['battle','back','next','team-brawl']) assert(c.trustedInput.some(e=>e.id===id&&e.trusted&&e.type===(touch?'touch':'mouse')),`${id}: no trusted input`);
      assert.deepEqual(c.issues,[]);c.status='passed';await context.close();
    }
    report.status='passed';
  } catch(e) {report.status='failed';report.error=e.stack;throw e;}
  finally {
    await browser?.close();if(server) await new Promise(ok=>server.close(ok));
    await writeFile(`${out}/browser.json`,JSON.stringify(report,null,2)+'\n');
  }
});
