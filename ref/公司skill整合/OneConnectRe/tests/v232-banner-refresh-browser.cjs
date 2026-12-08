const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]);
const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.json':'application/json'})[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 for(const kind of ['sdk','bridge']){
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://www.hippoobox.com/**',r=>r.abort());
  await ctx.addInitScript(kind=>{localStorage.setItem('oneconnect.currentLevel.candidate.v1','5');if(window!==top)return;
   window.bannerCalls=[];const old=setTimeout;window.setTimeout=function(fn,ms,...args){return old.call(window,fn,ms===90000?1800:ms,...args);};
   window.h5sdk={init(){},gameLoadingCompleted(){},athenaSend(){},adConfig(){},adBreak(){}};
   if(kind==='sdk'){window.h5sdk.showBanner=()=>bannerCalls.push('round');window.h5sdk.showBanner1=()=>bannerCalls.push('interval');}
   else window.bridgeCore={callBridge(method,data,cb){bannerCalls.push({method,data});cb({code:0});}};
  },kind);
  await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  const ui=p.frameLocator('#iframe');await ui.locator('#oc-loading').waitFor({state:'hidden',timeout:60000});
  const child=p.frames().find(x=>x!==p.mainFrame());await child.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu');assert.deepEqual(await p.evaluate(()=>bannerCalls),[]);
  await child.evaluate(()=>c2_callFunction('levelStart'));await p.waitForFunction(()=>bannerCalls.length>=1);
  const requests=await p.evaluate(()=>bannerCalls.slice());assert.equal(requests.length,1);
  if(kind==='bridge')assert.deepEqual(requests[0],{method:'/ad/showBanner',data:{appKey:5027342}});
  else assert.equal(requests[0],'round');
  await p.waitForFunction(()=>bannerCalls.length>=2);if(kind==='sdk')assert.equal(await p.evaluate(()=>bannerCalls[1]),'interval');
  await child.evaluate(()=>c2_callFunction('levelFailQuit'));await child.waitForFunction(()=>cr_getC2Runtime().running_layout.name==='menu');await p.waitForTimeout(400);
  const count=await p.evaluate(()=>bannerCalls.length);await p.waitForTimeout(2100);assert.equal(await p.evaluate(()=>bannerCalls.length),count,'no interval refresh on home');
  await child.evaluate(()=>c2_callFunction('levelStart'));await p.waitForFunction(n=>bannerCalls.length===n+1,count);assert.equal(await p.evaluate(()=>document.querySelectorAll('.foot ins').length),1,'existing adsbygoogle slot never recreated');
  assert.deepEqual(errors,[]);await ctx.close();
  console.log('Banner actual round start + periodic refresh + home pause + reentry ('+kind+' mock) PASS');
 }
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
