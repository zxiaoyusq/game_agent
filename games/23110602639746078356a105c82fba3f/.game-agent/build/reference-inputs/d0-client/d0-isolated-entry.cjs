// D0 read-only original entry investigation; no SDK stubs, no game-state injection.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { chromium } = require('D:/QwenOffice/App/1.3.2-26101704/resources/agent-sdk/components/qwencode/0.0.1-26101501/runtime/qwen-code/bundled/browser-use/runtime/node_modules/playwright-core');
const source = 'E:/AIlab/SubwaySurfersRe/baseline/www.volcanoh5game.com/Subway_Surfers_Bali';
const browserExe = 'C:/Users/nenghong.zhao/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe';
const natural = process.argv.includes('--natural-loop');
const interactive = process.argv.includes('--interactive-loop');
const outputDir = interactive ? path.join(__dirname,'full-round-20261120') : __dirname;
if(interactive)fs.mkdirSync(outputDir,{recursive:true});
const requestLog = [];
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.ogg':'audio/ogg','.gb':'application/octet-stream','.woff':'font/woff','.woff2':'font/woff2'};
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const server = http.createServer((req,res)=>{
  let file, p;
  try { p=decodeURIComponent(new URL(req.url,'http://localhost').pathname); file=path.resolve(source,'.'+(p==='/'?'/index.html':p)); }
  catch { res.writeHead(400); return res.end(); }
  if(!file.startsWith(path.resolve(source)+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(file,(err,b)=>{
    requestLog.push({path:p,status:err?404:200,bytes:b?.length||0});
    if(err){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(b);
  });
});
const cleanURL = u => { try {const v=new URL(u);return v.origin+v.pathname;}catch{return String(u).slice(0,200);} };
(async()=>{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const samplePath='/assets/boards/board-bigkahuna.gb';
  const sampleResponse=await fetch(origin+samplePath);
  const sample=Buffer.from(await sampleResponse.arrayBuffer());
  const preflight={path:samplePath,httpStatus:sampleResponse.status,contentType:sampleResponse.headers.get('content-type'),bytes:sample.length,sha256:sha(sample),matchesOriginal:sha(sample)===sha(fs.readFileSync(source+samplePath))};
  const browser=await chromium.launch({executablePath:browserExe,headless:true,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1','--no-proxy-server']});
  const result={scope:'Fresh isolated desktop Chromium. Byte-identical original served on loopback only; all non-loopback page requests blocked; no SDK response substitution, no internal state mutation or production calls. Not AHA or 2 GB device evidence.',originalSha256:'2761fa4fbb66ceaa51a38d21d69324fad3cf2b18a141e70057ff622360f45bf2',origin,preflight,cases:[]};
  try{
    for(const [name,viewport] of (natural||interactive?[['natural-mobile',{width:390,height:844}]]:[['desktop',{width:1280,height:800}],['mobile-viewport',{width:390,height:844}]])){
      const context=await browser.newContext({viewport,serviceWorkers:'block',deviceScaleFactor:1,...(interactive?{recordHar:{path:path.join(outputDir,'network.har'),content:'omit'}}:{})});
      const caseResult={name,viewport,blockedExternal:[],responses:[],requestFailed:[],pageErrors:[],console:[]};
      await context.route('**/*',async route=>{
        const url=route.request().url();
        if(new URL(url).origin===origin) return route.continue();
        caseResult.blockedExternal.push(cleanURL(url));
        return route.abort('blockedbyclient');
      });
      if(typeof context.routeWebSocket==='function') await context.routeWebSocket('**/*',ws=>ws.close());
      const page=await context.newPage();
      page.on('response',r=>caseResult.responses.push({url:cleanURL(r.url()),status:r.status()}));
      page.on('requestfailed',r=>caseResult.requestFailed.push({url:cleanURL(r.url()),error:r.failure()?.errorText}));
      page.on('pageerror',e=>caseResult.pageErrors.push(String(e.message).slice(0,500)));
      page.on('console',m=>{if(['error','warning'].includes(m.type()))caseResult.console.push({type:m.type(),text:m.text().slice(0,350)});});
      const started=Date.now();
      try{const res=await page.goto(origin+'/index.html',{waitUntil:'load',timeout:20000});caseResult.entryStatus=res?.status();}catch(e){caseResult.navigationError=e.message;}
      try{await page.waitForLoadState('networkidle',{timeout:15000});}catch(e){caseResult.idleTimeout=true;}
      await page.waitForTimeout(2500);
      caseResult.elapsedMs=Date.now()-started;
      caseResult.frames=[];
      for(const f of page.frames()){
        try{caseResult.frames.push({url:cleanURL(f.url()),bodyText:(await f.locator('body').innerText({timeout:1000})).slice(0,300),canvasCount:await f.locator('canvas').count()});}catch{}
      }
      await page.screenshot({path:path.join(outputDir,name+'-entry.png')});
      if(interactive){
        const readline=require('node:readline');
        const rl=readline.createInterface({input:process.stdin,output:process.stdout});
        let ix=0;
        caseResult.actions=[];
        async function capture(command,wait){
          await page.waitForTimeout(wait);
          const file='step-'+String(++ix).padStart(3,'0')+'.png';
          await page.screenshot({path:path.join(outputDir,file)});
          caseResult.actions.push({command,elapsedMs:Date.now()-started,wait,file});
          console.log(JSON.stringify({file,command,elapsedMs:Date.now()-started}));
        }
        console.log('READY: click x y [waitMs], key ArrowUp [waitMs], wait ms, quit');
        try{
          for await(const line of rl){
            const [cmd,a,b,c]=line.trim().split(/\s+/);
            if(cmd==='quit')break;
            if(cmd==='click'){await page.mouse.click(Number(a),Number(b));await capture(line,Number(c)||500);}
            else if(cmd==='key'){await page.keyboard.press(a);await capture(line,Number(b)||500);}
            else if(cmd==='wait'){await capture(line,Math.min(Number(a)||500,30000));}
            else console.log('unknown command');
          }
        }finally{rl.close();}
      }
      if(natural){
        // Coordinates selected from the observed mobile-viewport-entry.png title screen;
        // these are standard user input events, never internal game-state manipulation.
        caseResult.actions=[];
        async function capture(label,waitMs){
          await page.waitForTimeout(waitMs);
          await page.screenshot({path:path.join(__dirname,'natural-'+label+'.png')});
          caseResult.actions.push({label,elapsedMs:Date.now()-started,waitMs});
        }
        async function swipe(label,x,y,x2,y2){
          await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:10});await page.mouse.up();
          await capture(label,1100);
        }
        await page.mouse.click(195,570);
        await capture('01-start',2500);
        await swipe('02-left',245,584,90,584);
        await swipe('03-right',110,584,300,584);
        await swipe('04-up',195,650,195,440);
        await swipe('05-down',195,440,195,650);
        await capture('06-after-idle-10s',10000);
        await capture('07-after-idle-10s',10000);
      }
      result.cases.push(caseResult);
      await context.close();
    }
  }finally{await browser.close();server.close();}
  result.serverRequests=requestLog;
  fs.writeFileSync(path.join(outputDir,interactive?'full-round-evidence.json':natural?'natural-loop-evidence.json':'isolated-entry-evidence.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({preflight,cases:result.cases.map(c=>({name:c.name,entryStatus:c.entryStatus,elapsedMs:c.elapsedMs,frames:c.frames,blockCount:c.blockedExternal.length,http404:c.responses.filter(r=>r.status===404).length,errors:c.pageErrors})),server404:requestLog.filter(x=>x.status===404).length}));
})().catch(e=>{console.error(e.stack);server.close();process.exitCode=1;});
