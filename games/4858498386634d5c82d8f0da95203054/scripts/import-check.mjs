// Final imported static build: real desktop mouse/keyboard and mobile touch acceptance.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';

const root=resolve('.game-agent/build');
const mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  try {
    const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403).end();return;}
    const file=path===root?resolve(root,'index.html'):path;
    const data=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});
    res.end(data);
  } catch {res.writeHead(404).end();}
});
await mkdir('evidence',{recursive:true});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const report={phase:'code',scope:'coin-trail-incremental-iteration',browser:'chromium',buildRoot:'.game-agent/build',files:[],views:[],passed:false};
let browser;
try {
  for(const [path,expected] of [
    ['assets/logo.svg','2639c0699a2c94a0402bffe00baa223b90587b534acef7ce5e0f4f3d3f330f56'],
    ['tests/rules.test.mjs','6d1fb4867e94e6d8680f7d3378bc029fe90033a1324a86313f74320e0eee8503'],
    ['style.css','424ff3c8087800b54c3c498922b88f24311f91d0822e1c8b9b405c2453b4e8e4'],
    ['assets/coin.svg','44b221d79cc224b394b60a88feaee01ee09e2eef2a7f0a73c2bce5dbe9ded49b']
  ]) assert.equal(createHash('sha256').update(await readFile(path)).digest('hex'),expected,`${path} hash`);
  for(const path of ['index.html','style.css','src/app.mjs','src/rules.mjs','assets/coin.svg','assets/logo.svg']){
    const source=await readFile(path),built=await readFile(resolve(root,path));
    assert.deepEqual(built,source,`Build contains final ${path}`);
    report.files.push({path,sha256:createHash('sha256').update(built).digest('hex')});
  }
  browser=await chromium.launch({headless:true});
  report.browserVersion=browser.version();
  for(const viewport of [{name:'desktop',width:1280,height:800},{name:'mobile',width:390,height:844}]){
    const mobile=viewport.name==='mobile';
    const context=await browser.newContext({viewport:{width:viewport.width,height:viewport.height},isMobile:mobile,hasTouch:mobile});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    page.on('requestfailed',req=>errors.push(`${req.url()}: ${req.failure()?.errorText}`));
    page.on('response',res=>{if(res.status()>=400)errors.push(`${res.status()} ${res.url()}`);});
    const view={...viewport,input:mobile?'Chromium emulated touch gameplay; mouse-held animation; keyboard':'mouse and keyboard',errors,checks:[],screenshots:[],passed:false};
    report.views.push(view);
    try {
      const response=await page.goto(url);
      assert.equal(response.status(),200);
      const coin=page.locator('#coin'),pause=page.locator('#pause'),reset=page.locator('#reset');
      const activate=async locator=>mobile?locator.tap():locator.click();
      const physicalCoin=async()=>{
        const b=await coin.boundingBox();
        const x=b.x+b.width/2,y=b.y+b.height/2;
        if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
      };
      const state=async(score,paused=false,victory=false)=>{
        await page.waitForFunction(value=>document.querySelector('#score').textContent===String(value),score);
        assert.equal(await page.locator('#score').textContent(),String(score));
        assert.equal(await page.locator('#status').textContent(),victory?'You win!':paused?'Paused':'Keep collecting!');
        assert.equal(await coin.isDisabled(),paused||victory);
        assert.equal(await pause.isDisabled(),victory);
        assert.equal(await pause.textContent(),paused?'Resume':'Pause');
        assert.equal(await reset.isEnabled(),true);
      };
      const shot=async label=>{
        const path=`evidence/import-${viewport.name}-${label}.png`;
        await page.screenshot({path});view.screenshots.push(path);
      };
      await state(0);
      assert.equal(await page.locator('html').getAttribute('lang'),'en');
      assert.equal(await page.title(),'Coin Trail');
      assert.equal(await page.locator('h1').textContent(),'Coin Trail');
      assert.equal(await page.locator('main > p').first().textContent(),'Each coin adds 2 points. Reach 10 to win.');
      assert.equal(await reset.textContent(),'New game');
      assert.equal(await coin.getAttribute('aria-label'),'Collect coin');
      for(const selector of ['#logo','#coin img']){
        await page.locator(selector).evaluate(img=>img.decode());
        assert.equal(await page.locator(selector).evaluate(img=>img.complete&&img.naturalWidth>0),true);
      }
      assert.deepEqual(await page.locator('#coin img').evaluate(img=>[img.naturalWidth,img.naturalHeight,img.getBoundingClientRect().width,img.getBoundingClientRect().height]),[96,96,96,96]);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      for(const control of [coin,pause,reset]){
        const b=await control.boundingBox();
        assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=viewport.width&&b.y+b.height<=viewport.height,'Controls fit viewport');
      }
      const svgResponse=await page.request.get(new URL('assets/coin.svg',url).href);
      assert.equal(svgResponse.status(),200);
      const svg=await svgResponse.text();
      assert.match(svg,/width="96" height="96" viewBox="0 0 96 96"/);
      assert.match(svg,/#f59e0b/);assert.match(svg,/#b45309/);assert.match(svg,/#78350f/);assert.match(svg,/★/);
      const favicon=await page.locator('link[rel="icon"]').getAttribute('href');
      assert.equal((await page.request.get(new URL(favicon,url).href)).status(),200);
      view.checks.push('English UI and original labels; initial state; final amber SVG and favicon load; 96x96; controls fit viewport');
      await shot('initial');
      const b=await coin.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
      // Keep the original CSS unchanged. Test held :active with mouse in both
      // viewports; all subsequent mobile gameplay uses emulated touchscreen taps.
      await page.mouse.move(x,y);await page.mouse.down();
      await page.waitForTimeout(220);
      assert.match(await coin.evaluate(el=>getComputedStyle(el).transform),/matrix\(0\.9, 0, 0, 0\.9,/);
      assert.equal(await coin.evaluate(el=>getComputedStyle(el).transitionDuration),'0.15s');
      await shot('pressed');
      await page.mouse.up();
      await state(2);
      await page.waitForTimeout(220);
      assert.equal(await coin.evaluate(el=>getComputedStyle(el).transform),'none');
      view.checks.push('Mouse-held press in this viewport: scale(.9), 0.15s animation and release recovery; first click adds 2');
      await activate(coin);await state(4);
      await activate(pause);await state(4,true);await shot('paused');
      for(let i=0;i<3;i++)await physicalCoin();
      await page.evaluate(()=>document.activeElement.blur());
      await coin.focus();
      assert.equal(await coin.evaluate(el=>document.activeElement===el),false,'Disabled coin cannot receive keyboard focus');
      await page.keyboard.press('Enter');await page.keyboard.press('Space');
      await state(4,true);
      // Separate diagnostic bypasses native disabled to check the defensive event guard.
      await coin.dispatchEvent('click');await state(4,true);
      await activate(pause);await state(4);await shot('resumed');
      await activate(coin);await state(6);
      for(let i=0;i<3;i++){await activate(pause);await state(6,true);await activate(pause);await state(6);}
      await activate(coin);await state(8);await activate(coin);await state(10,false,true);
      await shot('won');
      for(let i=0;i<3;i++)await physicalCoin();
      await page.evaluate(()=>document.activeElement.blur());
      await coin.focus();
      assert.equal(await coin.evaluate(el=>document.activeElement===el),false,'Disabled coin cannot receive keyboard focus');
      await page.keyboard.press('Enter');await page.keyboard.press('Space');
      await coin.dispatchEvent('click');await pause.dispatchEvent('click');
      await state(10,false,true);
      view.checks.push('0→2→4→6→8→10; paused physical touch/click and keyboard cannot score; Resume preserves score; repeated toggles; win locks coin and pause; synthetic guard diagnostic');
      await activate(reset);await state(0);await shot('reset');
      await activate(coin);await state(2);
      await activate(reset);await state(0);
      await activate(coin);await state(2);await activate(pause);await state(2,true);
      await activate(reset);await state(0);await shot('reset-from-paused');
      await activate(coin);await state(2);
      await activate(reset);await state(0);
      await coin.focus();await page.keyboard.press('Enter');await state(2);
      await page.keyboard.press('Space');await state(4);
      await pause.focus();await page.keyboard.press('Space');await state(4,true);
      await page.keyboard.press('Enter');await state(4);
      for(const score of [6,8,10]){await activate(coin);await state(score,false,score===10);}
      await activate(reset);await state(0);await activate(coin);await state(2);
      view.checks.push('New game during play, pause and win clears score/pause; immediate scoring; second full win cycle; Enter/Space coin and pause controls');
      await shot('final');
      await page.waitForTimeout(100);
      assert.deepEqual(errors,[]);
      view.passed=true;
    } finally {await context.close();}
  }
  report.passed=true;
  console.log('Coin Trail 桌面/手机 +2/10分、暂停、重开、动画及保护文件核验通过');
} catch(error){
  report.failure=error.stack;
  console.error(error);
  process.exitCode=1;
} finally {
  await writeFile('evidence/import-browser.json',JSON.stringify(report,null,2)+'\n');
  // Platform's supplemental smoke check replaces import-browser.json afterwards.
  await writeFile('evidence/code-browser.json',JSON.stringify(report,null,2)+'\n');
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
