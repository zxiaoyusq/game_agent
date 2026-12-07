// Diagnostic only; run through the authorized isolated runner. Never package this file.
// node scripts/harvest-perf-baseline.mjs .game-agent/build evidence/perf-before
// Resolve the isolated Node-only dependency at runtime; it is not a document-root resource.
const browserModule = new URL(['..', '.game-agent', 'browser', 'node_modules', 'playwright', 'index.mjs'].join('/'), import.meta.url);
const { chromium } = await import(browserModule.href);
const builtin = name => import('node:' + name);
const { createServer } = await builtin('http');
const { readFile, readdir, mkdir, writeFile } = await builtin('fs/promises');
const { resolve, extname, join, sep } = await builtin('path');
const { createHash } = await builtin('crypto');
const { cpus, platform, release, totalmem } = await builtin('os');

const root = resolve(process.argv[2] || '.game-agent/build');
const out = resolve(process.argv[3] || 'evidence/perf-before');
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.wasm':'application/wasm','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.mp3':'audio/mpeg','.glb':'model/gltf-binary'};
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
await mkdir(out,{recursive:true});
const files = {};
async function inventory(relative = '') {
  for (const entry of (await readdir(resolve(root,relative),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
    const path = join(relative,entry.name);
    if (entry.isDirectory()) await inventory(path);
    else if (entry.isFile()) {
      const bytes = await readFile(resolve(root,path));
      files[path.split(sep).join('/')] = {bytes:bytes.length,sha256:hash(bytes)};
    }
  }
}
await inventory();
const server = createServer(async (req,res) => {
  try {
    const path = resolve(root,'.'+decodeURIComponent(new URL(req.url,origin).pathname));
    if (!path.startsWith(root+sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)] || 'application/octet-stream','Content-Length':body.length,'Cache-Control':'public, max-age=3600'}).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
const origin = ['http:', '', '127.0.0.1:' + server.address().port].join('/');
const data = {root,host:{platform:platform(),release:release(),cpu:cpus()[0]?.model,ramBytes:totalmem()},conditions:{origin,entry:'index.html',external:'abort all except exact loopback origin',headless:true,httpEncoding:'identity',mobileDpr:1,cpuThrottle:1,repeats:3,warm:'same context/cache; clear only local_storage,indexeddb before new nav'},bytes:Object.values(files).reduce((a,f)=>a+f.bytes,0),fileCount:Object.keys(files).length,files,runs:[]};
const save = () => writeFile(join(out,'perf.json'),JSON.stringify(data,null,2));
let browser;
function summary(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  if (!values.length) return null;
  const at = p => sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
  return {n:values.length,p50:at(.5),p95:at(.95),p99:at(.99),slowOver33ms:values.filter(t=>t>1000/30).length/values.length};
}
try {
  browser = await chromium.launch();
  data.browserVersion = browser.version();
  for (const mobile of [false,true]) for (let n=1;n<=3;n++) {
    const viewport = mobile ? {width:390,height:844} : {width:1280,height:800};
    const context = await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    // Require egress denied by the isolated runner. Also abort non-project HTTP(S)
    // at CDP's request stage. Do not assume interception preserves warm cache: prove hits below.
    await cdp.send('Network.enable');
    await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
    let record;
    cdp.on('Fetch.requestPaused', e => {
      const local = e.request.url.startsWith(new URL('.', origin).href);
      if (!local) record?.blocked.push(e.request.url);
      cdp.send(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId:e.requestId}:{requestId:e.requestId,errorReason:'BlockedByClient'}).catch(()=>{});
    });
    page.on('pageerror',e=>record?.errors.push(String(e)));
    page.on('response',r=>{if(r.url().startsWith(new URL('.',origin).href) && r.status()>=400) record?.errors.push(`${r.status()} ${r.url()}`);});
    await context.addInitScript(() => {
      const s = window.__harvestPerf = {ready:null, playable:null, frames:[], input:false, sample:false, prev:null, slow:[], segment:'startup'};
      try {new PerformanceObserver(list=>s.slow.push(...list.getEntries().map(x=>[x.startTime,x.duration]))).observe({type:'longtask',buffered:true});} catch {}
      const read = () => {
        const car = window.CarMovement?.instance, p=car?.entity?.getPosition();
        return {x:p?.x,z:p?.z,cargo:window.Trunk?.instance?.current,allow:car?.allow_input};
      };
      s.read=read;
      function tick(t) {
        const r=read();
        if (s.ready===null && Number.isFinite(r.x)&&r.allow && window.Controls?.instance &&
          document.documentElement.dataset.harvestStartup==='ready' && !document.getElementById('application-splash-wrapper')) {
          s.ready=t; s.start=r;
        }
        if(s.input && s.playable===null && s.start && Math.hypot(r.x-s.start.x,r.z-s.start.z)>.15) s.playable=t;
        if(s.sample && s.prev!==null) {
          const app=window.pc?.Application?.getApplication();
          s.frames.push([s.segment,t-s.prev,app?.stats?.drawCalls?.total??null,performance.memory?.usedJSHeapSize??null]);
        }
        s.prev=t;
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    for (const phase of ['cold','warm']) {
      record={n,mobile,phase,viewport,errors:[],blocked:[]}; data.runs.push(record);
      const label=`${mobile?'mobile':'desktop'}-${n}-${phase}`;
      try {
        if(phase==='warm') {
          await page.goto('about:blank');
          await cdp.send('Storage.clearDataForOrigin',{origin,storageTypes:'local_storage,indexeddb'});
        }
        await page.goto(new URL('index.html', origin).href,{waitUntil:'commit',timeout:15000});
        const frame = await page.locator('#iframe').contentFrame();
        await frame.locator('html[data-harvest-startup="ready"]').waitFor({timeout:15000});
        const child = page.frames().find(f=>f.url()===new URL('game/index.html', origin).href);
        if(!child) throw Error('inner frame not found');
        await child.waitForFunction(()=>Number.isFinite(window.__harvestPerf?.ready),undefined,{timeout:15000});
        await child.evaluate(()=>{window.__harvestPerf.input=true;window.__harvestPerf.sample=true;window.__harvestPerf.segment='drive';});
        if(mobile) {
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:328,y:750}]});
        } else {
          await child.locator('canvas#application-canvas').focus();
          await page.keyboard.down('ArrowUp');
        }
        await page.waitForTimeout(1600);
        if(mobile) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        else await page.keyboard.up('ArrowUp');
        await child.evaluate(()=>window.__harvestPerf.segment='settle');
        await page.waitForTimeout(500);
        const snapshot = f => f.evaluate(()=>({nav:performance.getEntriesByType('navigation').map(x=>x.toJSON()),resources:performance.getEntriesByType('resource').map(x=>x.toJSON())}));
        record.child = await snapshot(child);
        record.outer = await snapshot(page);
        record.observed = await child.evaluate(()=>{
          const {ready,playable,frames,slow,start,read} = window.__harvestPerf;
          return {readyMs:ready,movedMs:playable,frames,slow,start,end:read(),canvas:[document.querySelector('canvas').width,document.querySelector('canvas').height]};
        });
        record.browserNavToMoveMs = record.observed.movedMs===null ? null : record.child.nav[0].startTime+await child.evaluate(()=>performance.timeOrigin) - await page.evaluate(()=>performance.timeOrigin) + record.observed.movedMs;
        record.driveFrames = summary(record.observed.frames.filter(x=>x[0]==='drive').map(x=>x[1]));
        record.cacheProven = phase==='warm' && record.child.resources.some(x=>x.name.startsWith(new URL('.',origin).href) && x.transferSize===0 && x.decodedBodySize>0);
        record.ok = record.browserNavToMoveMs!==null && record.errors.length===0;
        if(!record.ok) process.exitCode=1;
        await page.screenshot({path:join(out,`${label}.png`)});
      } catch(error) {
        record.errors.push(String(error)); record.ok=false; process.exitCode=1;
        await page.screenshot({path:join(out,`${label}-failure.png`)}).catch(()=>{});
      }
      await save();
      console.log(JSON.stringify({label,ok:record.ok,navToMoveMs:record.browserNavToMoveMs,cacheProven:record.cacheProven,driveFrames:record.driveFrames,errors:record.errors}));
    }
    await context.close();
  }
} finally {
  await browser?.close();
  server.close();
  await save();
}
