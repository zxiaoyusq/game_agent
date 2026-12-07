const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {pathToFileURL}=require('node:url');
const A=require('node:assert/strict');
const {chromium}=require('playwright');
const {pack,extract}=require('./archive.cjs');
const dist=path.resolve('dist');
const evidence=path.resolve('evidence');fs.mkdirSync(evidence,{recursive:true});
const result={checks:[],coldStarts:[],errors:[],external:[],requests:[]};
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'tideglass-'));
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://127.0.0.1').pathname;
  const file=path.resolve(dist,`.${name==='/'?'/index.html':name}`);
  if(!file.startsWith(`${dist}${path.sep}`)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
  res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream','Cache-Control':'no-store'}).end(fs.readFileSync(file));
});
const keys=['tideglass.save.a','tideglass.save.b'];
const readSave=p=>p.evaluate(keys=>keys.map(k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}).filter(Boolean).sort((a,b)=>b.revision-a.revision)[0],keys);
const cell=(p,i)=>p.locator(`[data-index="${i}"]`), id=(p,x)=>p.locator(`#${x}`);
async function status(p,pattern){A.match(await id(p,'status').innerText(),pattern);}
async function point(locator){const b=await locator.boundingBox();A.ok(b);return {x:b.x+b.width/2,y:b.y+b.height/2};}
async function drag(p,from,to,touch){
  await cell(p,from).scrollIntoViewIfNeeded();const a=await point(cell(p,from)),b=to<0?{x:2,y:2}:await point(cell(p,to));
  if(touch){
    const c=await p.context().newCDPSession(p);
    try{await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});for(let i=1;i<=7;i++)await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*i/7,y:a.y+(b.y-a.y)*i/7}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}finally{await c.detach();}
  }else{await p.mouse.move(a.x,a.y);await p.mouse.down();await p.mouse.move(b.x,b.y,{steps:7});await p.mouse.up();}
}
async function main(){
  let browser;
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base=`http://127.0.0.1:${server.address().port}`;
    const exists=x=>x&&fs.existsSync(x);
    const system=[process.env.CHROMIUM_PATH,'/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(exists);
    browser=await chromium.launch(system?{executablePath:system}:{});
    result.environment={node:process.version,os:`${os.platform()} ${os.release()} ${os.arch()}`,browser:browser.version(),viewport:[{width:390,height:844},{width:1280,height:900},{width:320,height:780}]};
    result.archives=pack();extract(result.archives.play.path,temp);
    async function page(name,options){
      const context=await browser.newContext({locale:'zh-CN',...options});
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin===base||url.protocol==='file:')return route.continue();
        result.external.push({name,url:url.href});return route.abort();
      });
      const p=await context.newPage();
      p.on('request',req=>{const url=new URL(req.url());result.requests.push({name,resource:url.protocol==='file:'?path.basename(url.pathname):url.pathname});});
      p.on('pageerror',e=>result.errors.push(`${name}: ${e.message}`));
      p.on('console',e=>{if(e.type()==='error')result.errors.push(`${name}: ${e.text()}`);});
      return p;
    }
    async function start(p,url){
      await p.goto(url);await p.waitForSelector('html[data-ready=true]');
      A.equal(await p.title(),'Tideglass Courtyard');A.equal(await p.locator('html').getAttribute('lang'),'en');
      A.equal(await p.evaluate(()=>navigator.language),'zh-CN');
      const metrics=await p.evaluate(()=>({ms:Math.round(performance.now()),w:innerWidth,scroll:document.documentElement.scrollWidth,painted:[...document.querySelector('#board-art').getContext('2d').getImageData(0,0,document.querySelector('#board-art').width,document.querySelector('#board-art').height).data].some((x,i)=>i%4===3&&x)}));
      A.ok(metrics.ms<=7000);A.equal(metrics.w,metrics.scroll);A.ok(metrics.painted);
      const size=await cell(p,0).boundingBox();A.ok(size.width>=44&&size.height>=44,JSON.stringify(size));
      return metrics.ms;
    }
    const mobile=await page('手机触摸',{viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    result.coldStarts.push({mode:'HTTP 手机模拟',ms:await start(mobile,base)});
    await mobile.screenshot({path:`${evidence}/mobile-workshop.png`,fullPage:true});
    await id(mobile,'deliver-intro').tap({force:true});await status(mobile,/Not enough items/);
    await id(mobile,'supply-glass').tap();await drag(mobile,1,0,true);
    A.match(await cell(mobile,0).getAttribute('aria-label'),/Level 2/);A.match(await cell(mobile,1).getAttribute('aria-label'),/Empty/);
    await id(mobile,'deliver-intro').tap();A.equal((await readSave(mobile)).coins,12);
    await id(mobile,'yard-tab').tap();await id(mobile,'repair-porch-1').tap();
    const initial=await readSave(mobile);A.equal(initial.coins,0);A.deepEqual(initial.done,['porch.1']);
    await mobile.screenshot({path:`${evidence}/mobile-first-repair.png`,fullPage:true});
    await mobile.reload();await mobile.waitForSelector('html[data-ready=true]');A.deepEqual(await readSave(mobile),initial);A.ok(await id(mobile,'supply-wood').isEnabled());
    await id(mobile,'supply-glass').tap();await id(mobile,'supply-glass').tap();await cell(mobile,1).tap();await cell(mobile,0).tap();await id(mobile,'deliver-main').tap();
    await id(mobile,'yard-tab').tap();await id(mobile,'repair-porch-2').tap();await id(mobile,'work-tab').tap();
    await id(mobile,'supply-wood').tap();await id(mobile,'supply-wood').tap();await cell(mobile,0).tap();await cell(mobile,0).tap();
    A.match(await cell(mobile,0).getAttribute('aria-label'),/Sanded Slat/);await id(mobile,'deliver-main').tap();
    await id(mobile,'yard-tab').tap();await id(mobile,'repair-porch-3').tap();A.equal((await readSave(mobile)).orders.main.templateId,'walk-plant');
    A.equal(await id(mobile,'area-title').innerText(),'Saltwind Walk');await mobile.screenshot({path:`${evidence}/mobile-area-unlock.png`,fullPage:true});
    await mobile.reload();await mobile.waitForSelector('html[data-ready=true]');A.ok(await id(mobile,'supply-plant').isEnabled());
    result.checks.push('手机触摸拖拽、点选、双点、缺件、首单首修、刷新、B 区与种子供给解锁');
    const desktop=await page('桌面键鼠',{viewport:{width:1280,height:900}});
    result.coldStarts.push({mode:'HTTP 桌面',ms:await start(desktop,base)});
    await id(desktop,'supply-glass').focus();await desktop.keyboard.press('Enter');
    await cell(desktop,0).focus();await desktop.keyboard.press('ArrowRight');A.ok(await cell(desktop,1).evaluate(el=>el===document.activeElement));await desktop.keyboard.press('m');
    await id(desktop,'deliver-intro').focus();await desktop.keyboard.press('Space');await desktop.keyboard.press('Enter');await id(desktop,'repair-porch-1').focus();await desktop.keyboard.press('Enter');A.equal((await readSave(desktop)).done.length,1);
    await id(desktop,'work-tab').click();await id(desktop,'supply-glass').click();await id(desktop,'supply-glass').click();const before=await readSave(desktop);
    await drag(desktop,0,-1,false);A.deepEqual(await readSave(desktop),before);await drag(desktop,1,0,false);A.match(await cell(desktop,0).getAttribute('aria-label'),/Level 2/);
    await id(desktop,'supply-glass').click();await id(desktop,'supply-glass').click();await cell(desktop,1).dblclick();A.match(await cell(desktop,1).getAttribute('aria-label'),/Level 2/);
    await cell(desktop,1).click();await id(desktop,'discard').click();await desktop.keyboard.press('Escape');A.ok(await cell(desktop,1).getAttribute('data-filled')==='true');
    await id(desktop,'discard').click();await desktop.getByRole('button',{name:'Discard item'}).click();await desktop.waitForFunction(()=>document.querySelector('[data-index="1"]').dataset.filled==='false');
    await id(desktop,'supply-glass').click();await id(desktop,'supply-glass').click();await id(desktop,'deliver-help').dblclick();A.equal((await readSave(desktop)).coins,2);
    await desktop.screenshot({path:`${evidence}/desktop-workshop.png`,fullPage:true});
    result.checks.push('桌面键盘完成首修；鼠标拖拽、越界取消、双击、丢弃确认和防重复交付');
    const small=await page('320 宽',{viewport:{width:320,height:780},hasTouch:true,isMobile:true});
    result.coldStarts.push({mode:'HTTP 320 宽模拟',ms:await start(small,base)});
    const boundary=await page('异常恢复',{viewport:{width:1280,height:900}});await start(boundary,base);
    await boundary.clock.install({time:new Date(2026,1,1)});
    await boundary.evaluate(keys=>keys.forEach(k=>localStorage.removeItem(k)),keys);await boundary.reload();await boundary.waitForSelector('html[data-ready=true]');
    for(let i=0;i<16;i++)await id(boundary,'supply-glass').click();
    await id(boundary,'supply-glass').click();await status(boundary,/Out of energy/);
    await boundary.clock.fastForward(600000);A.equal((await readSave(boundary)).energy,20);
    for(let i=0;i<13;i++)await id(boundary,'supply-glass').click();
    const full=await readSave(boundary);await id(boundary,'supply-glass').click();await status(boundary,/Board full/);A.deepEqual(await readSave(boundary),full);
    await cell(boundary,0).click();await id(boundary,'discard').click();await boundary.getByRole('button',{name:'Discard item'}).click();await boundary.waitForFunction(()=>document.querySelector('[data-index="0"]').dataset.filled==='false');
    await boundary.evaluate(keys=>{const k=keys.sort((a,b)=>JSON.parse(localStorage.getItem(b)).revision-JSON.parse(localStorage.getItem(a)).revision)[0];localStorage.setItem(k,'{bad');},keys);
    await boundary.reload();await boundary.waitForSelector('html[data-ready=true]');A.match(await id(boundary,'save-notice').innerText(),/Recovered an earlier save/);A.equal((await readSave(boundary)).revision,full.revision);
    await boundary.evaluate(keys=>keys.forEach(k=>localStorage.setItem(k,'{broken')),keys);await boundary.reload();await boundary.waitForSelector('html[data-ready=true]');A.match(await id(boundary,'save-notice').innerText(),/Starting fresh/);
    await boundary.evaluate(()=>{const set=Storage.prototype.setItem;window.restoreSet=()=>Storage.prototype.setItem=set;Storage.prototype.setItem=function(){throw Error('quota');};});
    await id(boundary,'supply-glass').click();A.ok(await id(boundary,'save-error').isVisible());await boundary.evaluate(()=>window.restoreSet());await id(boundary,'retry').click();A.ok(await id(boundary,'save-error').isHidden());A.equal((await readSave(boundary)).board.filter(Boolean).length,2);
    result.checks.push('真实点击耗尽、时钟快进回能、满盘与腾格、单槽和双槽损坏、写入失败及重试');
    for(let i=0;i<3;i++){
      const offline=await page(`离线-${i+1}`,{viewport:{width:1280,height:900},offline:true});
      result.coldStarts.push({mode:'ZIP 解压 file:// 桌面',ms:await start(offline,pathToFileURL(path.join(temp,'index.html')).href)});
      await id(offline,'supply-glass').click();await drag(offline,1,0,false);await id(offline,'deliver-intro').click();A.equal(await id(offline,'coins').innerText(),'12');
      await offline.reload();await offline.waitForSelector('html[data-ready=true]');A.equal(await id(offline,'coins').innerText(),'12');await offline.context().close();
    }
    result.checks.push('三次解压后 file:// 断网冷启动、鼠标实操首单及同路径存档');
    A.deepEqual(result.errors,[]);A.deepEqual(result.external,[]);
    result.passed=true;
    console.log(JSON.stringify({environment:result.environment,checks:result.checks,coldStarts:result.coldStarts,play:{bytes:result.archives.play.bytes,expandedBytes:result.archives.play.expandedBytes,sha256:result.archives.play.sha256},source:{bytes:result.archives.source.bytes,sha256:result.archives.source.sha256},errors:result.errors,external:result.external},null,2));
  }catch(error){result.passed=false;result.failure=error.stack;throw error;}
  finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(temp,{recursive:true,force:true});fs.writeFileSync(path.join(evidence,'browser.json'),JSON.stringify(result,null,2));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
