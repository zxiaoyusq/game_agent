import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';

const root = fileURLToPath(new URL('../.game-agent/build/',import.meta.url));
const output = new URL('../evidence/preview/',import.meta.url);
const types = {'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ogg':'audio/ogg'};
const server = http.createServer(async (req,res)=>{
  const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!path.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(404).end();return;}
  try {const bytes=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream','Cache-Control':'no-store'}).end(bytes);}
  catch {res.writeHead(404).end();}
});
await mkdir(output,{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const report={entry:'index.html',runtime:'Chromium; touch is emulated, not a physical device',views:[]};
let browser;
try {
  browser=await chromium.launch({args:['--no-sandbox']});
  for(const [name,width,height,touch,query] of [['desktop',1280,800,false,''],['phone',390,844,true,''],['phone-landscape',844,390,true,''],['original-fallback',844,390,true,'?original-art']]) {
    const view={name,width,height,touch,query,screenshots:{},steps:[],drawn:[],received:[],errors:[]};report.views.push(view);
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const urls=new Set();
    page.on('pageerror',e=>view.errors.push(e.message));
    page.on('console',m=>{if(['error','warning'].includes(m.type())) view.errors.push(m.text());});
    page.on('response',r=>{if(r.status()>=400)view.errors.push(`${r.status()} ${r.url()}`); else urls.add(r.url().replace(base+'/',''));});
    page.on('requestfailed',r=>view.errors.push(r.url()+' '+r.failure()?.errorText));
    await context.route('**/*',r=>{if(r.request().url().startsWith(base+'/'))return r.continue();view.errors.push('Non-local request: '+r.request().url());return r.abort();});
    await page.addInitScript(()=>{
      const original=CanvasRenderingContext2D.prototype.drawImage;
      const drawn=new Set();Object.defineProperty(window,'testDrawn',{value:drawn});
      CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
        if(this.canvas.id==='board'&&image instanceof HTMLImageElement) drawn.add(new URL(image.src).pathname.slice(1));
        return original.call(this,image,...args);
      };
    });
    const read=()=>page.evaluate(()=>window.trailReadout());
    const wait=fn=>page.waitForFunction(fn,undefined,{timeout:6000});
    const click=selector=>touch?page.locator(selector).tap():page.locator(selector).click();
    const snap=async label=>{
      const file=`${name}-${label}.png`;
      const bytes=await page.screenshot({path:fileURLToPath(new URL(file,output)),animations:'disabled'});
      view.screenshots[label]={path:'evidence/preview/'+file,sha256:createHash('sha256').update(bytes).digest('hex')};
    };
    const tiles=s=>s.board.flatMap(c=>c.tile?[c.tile]:[]);
    const playPair=async (data, cancel=false, record=false)=>{
      const [a,b]=data.state.hint?.length===2?data.state.hint:data.pairs[0];
      await click(`[data-tile-id="${a}"]`);
      assert.equal((await read()).state.selected,a);
      if(cancel){await click(`[data-tile-id="${a}"]`);assert.equal((await read()).state.selected,undefined);await click(`[data-tile-id="${a}"]`);}
      await click(`[data-tile-id="${b}"]`);
      if(record){
        assert.equal(await page.locator('#targets').getAttribute('data-last-effect'),'match');
        const segments=Number(await page.locator('#targets').getAttribute('data-segments'));
        assert.ok(segments>=1&&segments<=3);
        await snap('connection');
        await page.waitForFunction(()=>[...window.testDrawn].some(p=>p.endsWith('/dust.webp')||p.endsWith('/collections/blur.png')));
        await page.waitForTimeout(125);
        await snap('burst');
      }
      await page.waitForFunction(m=>window.trailReadout().state.moves===m, data.state.moves+1);
      assert.ok(tiles((await read()).state).length<tiles(data.state).length);
      if(record) {await snap('after');view.steps.push({match:[a,b],moves:data.state.moves+1,tilesBefore:tiles(data.state).length});}
    };
    const clear=async ()=>{
      for(let i=0;i<60;i++){
        await wait(()=>{const r=window.trailReadout(); return ['won','blocked','gift'].includes(r.modal)||r.pairs.length>0;});
        const data=await read();
        if(data.modal==='won')return data;
        if(data.modal==='blocked'){await click('#shuffle-board');continue;}
        if(data.modal==='gift'){await click('#ack-booster');continue;}
        await playPair(data);
      }
      throw Error('Level did not reach its result');
    };
    try {
      await page.goto(base+'/index.html'+query);await page.locator('#start-level').waitFor();
      await snap('start');await click('#start-level');
      await wait(()=>window.trailReadout().pairs.length>0);
      const first=await read();assert.equal(first.state.layout,'00_01_01');assert.equal(tiles(first.state).length,18);
      const stage=await page.locator('#stage').boundingBox();assert.ok(stage.x>=0&&stage.x+stage.width<=width&&stage.y+stage.height<=height);
      await wait(()=>window.trailReadout().motion.lesson===1);
      await snap('board');
      const guided=await read();assert.equal(guided.motion.examples,1);assert.equal(guided.motion.hintEmitters,4);
      const [a,b]=guided.state.hint;assert.equal(guided.state.target,a);
      await click(`[data-tile-id="${a}"]`);assert.equal((await read()).state.target,b);await snap('hand-next-target');
      await click('#pause-button');assert.equal((await read()).state.target,undefined);await snap('paused');
      await click('#resume-level');assert.equal((await read()).state.target,b);
      await click(`[data-tile-id="${a}"]`);assert.equal((await read()).state.target,a);await snap('hand-cancelled');
      await playPair(await read(),true,true);
      view.drawn=await page.evaluate(()=>[...window.testDrawn]);
      assert.ok(urls.has('game-data/lua.json'));
      if(query){assert.ok(view.drawn.includes('defold/sources/game/art/images/bkg/play_board.png'));assert.ok(!view.drawn.some(p=>p.startsWith('public/assets/savanna/')));continue;}
      // 草原由页面承载。其余游戏美术必须实际来自 WebP，防止回落到原始贴图或旧矢量图。
      assert.ok(urls.has('public/assets/savanna/grassland.webp'));
      const sceneImage=width/height<=.6?'portrait.webp':'grassland.webp';
      assert.ok(await page.evaluate(file=>getComputedStyle(document.body).backgroundImage.includes(file),sceneImage));
      assert.ok(view.drawn.every(p=>p.endsWith('.webp')));
      for(const file of ['board.webp','terrain.webp','eggs.webp','rig/finger.webp','dust.webp'])assert.ok(view.drawn.includes('public/assets/savanna/'+file),file);
      for(const step of [2,3]){
        await page.waitForFunction(n=>window.trailReadout().motion.lesson===n,step);
        assert.equal((await read()).motion.examples,step);
        await snap(`example-${step}-initial`);await page.waitForTimeout(750);await snap(`example-${step}-flash`);
        await playPair(await read());
      }
      const third=await read();assert.equal(third.state.moves,3);assert.equal(third.motion.lessonDone,true);
      assert.equal(third.motion.examples,0);assert.equal(third.state.target,undefined);assert.equal(third.state.hint,undefined);await snap('active-teaching-ended');
      await wait(()=>window.trailReadout().motion.hintEmitters===4);
      const idle=await read();assert.ok(idle.time-third.time>=4&&idle.time-third.time<5.5);assert.equal(idle.state.target,undefined);await snap('idle-hint');
      const teaching=await clear();assert.equal(teaching.state.moves,9);await snap('tutorial-result');
      await click('#claim-level');await page.locator('#lobby').waitFor();assert.equal((await read()).profile.tutorial,true);await snap('map');
      await click('#collection-button');await snap('journal');await click('#close-modal');
      await click('#region-1');await click('#start-level');
      const firstLevel=await read(); assert.equal(firstLevel.state.layout,'01_01_01');assert.equal(tiles(firstLevel.state).length,40);
      await click('#pause-button');assert.equal((await read()).modal,'pause');await click('#resume-level');
      await snap('level-1');
      const end=await clear();assert.equal(end.state.status,'won');assert.equal(end.state.moves,20);assert.ok(end.state.score>0);await snap('level-1-result');
      await click('#claim-level');const saved=await read();assert.equal(saved.profile.progress[1].current_num,2);assert.equal(saved.profile.wallet.gems,firstLevel.profile.wallet.gems+3);
      await page.reload();await page.locator('#lobby').waitFor();
      const reload=await read();assert.deepEqual(reload.profile.progress,saved.profile.progress);assert.deepEqual(reload.profile.wallet,saved.profile.wallet);
      await click('#chest-button');
      for(let i=saved.profile.wallet.chest_slots[0].locks;i>0;i--)await click('#chest-action');
      await click('#chest-action');await page.locator('.prizes').waitFor();await snap('chest-earned-open');
      await click('#purchase-chest');await page.locator('.prizes').waitFor();await snap('chest-coin-open');await click('#close-chest');
      await click('#collection-button');
      const free=(await read()).profile.cards.find(c=>c.col===1&&c.free>0);assert.ok(free);
      await click(`[data-card="${free.num}"]`);await page.locator('#ack-tips').waitFor();await snap('journal-tips');await click('#ack-tips');await click('#close-modal');
      assert.equal((await read()).profile.cards.find(c=>c.col===1&&c.num===free.num).lvl,1);
      await click('#region-1');await click('#start-level');assert.equal((await read()).state.layout,'01_02_01');
      await page.waitForFunction(()=>window.testDrawn.has('public/assets/savanna/fauna.webp'));
      await snap('next-level');
      view.drawn=await page.evaluate(()=>[...window.testDrawn]);
      view.steps.push({tutorialMoves:9,formalMoves:end.state.moves,score:end.state.score,prizeGems:3,nextLayout:'01_02_01',saveReload:true});
    } finally {
      view.received=[...urls];
      await context.close();
      assert.deepEqual(view.errors,[]);
    }
  }
  report.passed=true;
} catch(error) {
  report.passed=false;report.failure=error.stack;throw error;
} finally {
  await browser?.close();server.close();
  await writeFile(new URL('../evidence/preview/browser-regression.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
}
