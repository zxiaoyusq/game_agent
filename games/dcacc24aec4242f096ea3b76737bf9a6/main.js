/* Browser entry point for the existing Unity WebGL build. */
var unityInstance = null;
const cwMark = k => performance.mark("cw:"+k);
window.cwLoadTiming = () => performance.getEntriesByType("mark").filter(x=>x.name.startsWith("cw:")).map(x=>[x.name.slice(3),Math.round(x.startTime)]);
const cwNetwork=[];
window.cwLoadNetworkTiming=()=>cwNetwork.map(x=>({...x}));
async function loadGamePayloads(update, started=()=>{}) {
  // Fingerprints match the decompressed Unity bytes; the generated packedSize fields match the shipped XZ resources.
  /* CW_BOOT_JOBS */
  const jobs=[{"id":"code","url":"Build/game-code.bin","size":43999841,"rawSize":43999841,"packedSize":8446380,"version":"74b6dd0941e845daa07930483e71397aa37335681251ca45f189c3dfe6634c6b"},{"id":"data","url":"Build/game-data.bin","size":25741856,"rawSize":25741840,"packedSize":10615960,"version":"555a4761c3616e8e8809c64d0281b69d8dcac889e30aa72aa60e48e520e2bfcc"}].map(job=>{
    const url=new URL(job.url,document.baseURI);
    const requestUrl=new URL(url);
    requestUrl.searchParams.set('v',job.version+'-xz4m2');
    return {...job,url:url.href,requestUrl:requestUrl.href};
  });
  const result={}, packed=Object.fromEntries(jobs.map(j=>[j.id,j.packedSize])), stats={}, progress={}, noted=new Set();
  function note(id,what,n) {
    const key=id+':'+what;
    if(!noted.has(key)){noted.add(key);cwNetwork.push({id,what,n,t:Math.round(performance.now())});}
  }
  let lastChange=performance.now();
  function beat(){lastChange=performance.now();}
  function show(){
    const left=jobs.filter(j=>!result[j.id]);
    const total=jobs.reduce((n,j)=>n+(stats[j.id]?.total||packed[j.id]),0);
    const got=jobs.reduce((n,j)=>n+(result[j.id]?(stats[j.id]?.total||packed[j.id]):Math.min(stats[j.id]?.received||0,stats[j.id]?.total||packed[j.id])),0);
    const decoded=jobs.reduce((n,j)=>n+(result[j.id]?1:(progress[j.id]||0)),0)/jobs.length;
    const downloading=left.some(j=>!stats[j.id]?.complete);
    const ratio=Math.min(1,got/Math.max(total,1));
    const fraction=.62*ratio+.1*decoded;
    const caption=downloading?'Downloading game: '+(got/1000000).toFixed(1)+' / '+(total/1000000).toFixed(1)+' MB':'Preparing game files…';
    update(caption,fraction);
  }
  function bytes(id,received,total,complete){
    if(!stats[id]||received>stats[id].received||complete&&!stats[id].complete)beat();
    stats[id]={received,total,complete};
    note(id,'first-byte',received);
    if(complete)note(id,'downloaded',received);
    show();
  }
  function decode(id,value){if(value>(progress[id]||0))beat();progress[id]=value;show();}
  function complete(id,data){
    result[id]=data;beat();note(id,'decoded',data.byteLength);show();
  }
  function loadScript(file,ready){return new Promise((resolve,reject)=>{
    if(ready())return resolve();
    const script=document.createElement('script');
    const finish=(ok)=>{clearTimeout(timer);script.onload=script.onerror=null;
      if(ok&&ready())resolve();else{script.remove();reject(Object.assign(new Error('Could not load '+file),{kind:'network'}));}};
    const timer=setTimeout(()=>finish(false),9000);
    script.src=file;script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.appendChild(script);
  });}
  await loadScript('Build/payload-cache.js?v=3',()=>!!window.GamePayloadCache);
  const records=await Promise.all(jobs.map(job=>GamePayloadCache.get(job)));
  jobs.forEach((job,i)=>{if(records[i]){result[job.id]=records[i];note(job.id,'cache-hit',records[i].byteLength);}});
  const pending=jobs.filter(job=>!result[job.id]);
  show();
  if(!pending.length){started();return result;}
  const stalled=(fail)=>setInterval(()=>{
    // WebViews can freeze while backgrounded; resume the watchdog only when foregrounded.
    if(document.hidden){beat();return;}
    if(performance.now()-lastChange>=15000)fail(Object.assign(new Error('No download progress for 15 seconds.'),{kind:'stall'}));
  },350);
  if(typeof Worker==='function'){
    try {
      return await new Promise((resolve,reject)=>{
        let worker,seenStart=false,finished=false,alarm=null;
        const shutdown=()=>{clearInterval(alarm);worker?.terminate();};
        const fail=(error)=>{shutdown();if(!finished){finished=true;reject(error);}};
        try{worker=new Worker('Build/payload-worker.js?v=boot1');}
        catch(error){fail(Object.assign(error,{kind:'worker'}));return;}
        beat();alarm=stalled(fail);
        worker.onerror=event=>{event.preventDefault();fail(Object.assign(new Error(event.message||'Resource worker unavailable'),{kind:seenStart?'decode':'worker'}));};
        worker.onmessage=event=>{
          const a=event.data;
          if(a.done){shutdown();return;}
          if(a.started){seenStart=true;beat();started(shutdown);return;}
          if(a.error){fail(Object.assign(new Error(a.error),{kind:a.kind}));return;}
          if(a.data){
            complete(a.id,a.data);
            if(result.code&&result.data&&!finished){finished=true;clearInterval(alarm);resolve(result);}
          }else if(typeof a.received==='number')bytes(a.id,a.received,a.total,a.complete);
          else if(typeof a.decoded==='number')decode(a.id,a.decoded);
        };
        worker.postMessage(pending);
      });
    }catch(error){if(error.kind!=='worker')throw error;cwMark('worker-unavailable');}
  }
  // A real download error is not retried invisibly. The fallback is only for unavailable worker infrastructure.
  await Promise.all([
    loadScript('Build/payload-transfer.js?v=boot1',()=>!!window.CWBootTransfer),
    loadScript('Build/payload-decoder.js?v=3',()=>!!window.GamePayloadCodec)
  ]);
  const controller=new AbortController();
  started(()=>controller.abort());beat();
  let rejectStall;
  const abort=new Promise((_,reject)=>{rejectStall=reject;});
  const alarm=stalled(error=>{controller.abort();rejectStall(error);});
  try{
    await Promise.race([abort,Promise.all(pending.map(async job=>{
      const data=await CWBootTransfer.read(job,controller.signal,(a,b,c)=>bytes(job.id,a,b,c),v=>decode(job.id,v));
      complete(job.id,data);
      void GamePayloadCache.put(job,data);
    }))]);
  }finally{clearInterval(alarm);}
  return result;
}

(async function () {
  const canvas = document.getElementById('game');
  const limitedDevice = (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
  const pixelBudget = limitedDevice ? 921600 : 2073600;
  const ratioLimit = limitedDevice ? 1.25 : 2;
  let renderQuality = 1;
  let renderRatio = 1;
  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderRatio = Math.min(window.devicePixelRatio || 1, ratioLimit,
      Math.sqrt(pixelBudget / (width * height))) * renderQuality;
    if (unityInstance && unityInstance.Module) unityInstance.Module.devicePixelRatio = renderRatio;
    const targetWidth = Math.max(1, Math.round(width * renderRatio));
    const targetHeight = Math.max(1, Math.round(height * renderRatio));
    if (canvas.width !== targetWidth) canvas.width = targetWidth;
    if (canvas.height !== targetHeight) canvas.height = targetHeight;
  }
  function adaptResolution() {
    // Sustained slow frames reduce fill rate; isolated loading/GC stalls do not.
    const graceUntil = performance.now() + 8000;
    let last = 0, windowStart = 0, total = 0, frames = 0, slowWindows = 0;
    function tick(now) {
      if (document.hidden || now < graceUntil || !last || now - last > 2000) {
        windowStart = now; total = frames = slowWindows = 0;
      } else {
        total += Math.min(now - last, 200); frames++;
        if (now - windowStart >= 2500 && frames >= 10) {
          slowWindows = total / frames > 40 ? slowWindows + 1 : 0;
          if (slowWindows >= 2 && renderQuality > .73) {
            renderQuality = Math.max(.72, renderQuality * .85);
            resize(); slowWindows = 0;
          }
          windowStart = now; total = frames = 0;
        }
      }
      last = now;
      if (renderQuality > .73) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  resize();
  window.addEventListener('resize', resize);
  const loading = document.getElementById('loading');
  const status = document.getElementById('status');
  const progress = document.getElementById('progress');
  let sceneInitialized = false;
  let gameRevealed = false;
  let readySince=0, runtimeReady=false;
  function loadingPhase(text,value,stage){window.cwBootPhase?.(text,value,stage);}
  function revealGame() {
    if (gameRevealed || !unityInstance || window.cwBootIsBlocked?.()) return;
    if (!runtimeReady) return;
    const asm=unityInstance.Module?.asm;
    const ready=(asm?.cwCameraFrames?.value>0 || asm?.cwLocalLobby?.value===1);
    if (ready && !readySince) { readySince=performance.now(); cwMark('native-scene-ready'); }
    if (!ready) readySince=0;
    if (!readySince || performance.now()-readySince<480) return;
    gameRevealed = true;
    // Finish the scene's Unity frame, then allow the browser to present it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      cwMark('visible');
      if(window.cwBootIsBlocked?.())return;
      window.cwBootFinish?.();
      window.parent.postMessage('gameLoadingCompleted', '*');
      canvas.focus();
    }));
  }
  function showError(message) { window.cwBootFail?.(message); }

  if (location.protocol === 'file:') {
    showError('Please open the game through an HTTP or HTTPS server.');
    return;
  }
  try {
    cwMark('payload-start');
    loadingPhase('Checking game files…',0,'download');
    let signalStarted;
    const started=new Promise(resolve=>{signalStarted=resolve;});
    const payloadPromise = loadGamePayloads((caption,value) => loadingPhase(caption,value,'download'),signalStarted);
    const cancel=await Promise.race([started,payloadPromise.then(()=>null)]);
    if (!canvas.getContext('webgl2', {alpha:false, antialias:false, depth:true, stencil:true,
      premultipliedAlpha:true, preserveDrawingBuffer:false, powerPreference:'high-performance'})) {
      if(typeof cancel==='function')cancel();
      void payloadPromise.catch(()=>{});
      showError('This browser cannot start WebGL 2. Update it and tap Retry.');
      return;
    }
    let payloads = await payloadPromise;
    cwMark('payloads-ready');
    cwMark('unity-start');
    loadingPhase('Starting game engine…',.73,'engine');
    unityInstance = await createUnityInstance(canvas, {
      wasmBinary: payloads.code,
      preloadedData: payloads.data,
      dataUrl: 'Build/game-data.bin',
      frameworkUrl: 'Build/webgl.framework.js?v=primary-touch-v37',
      codeUrl: 'Build/game-code.bin',
      streamingAssetsUrl: 'StreamingAssets',
      companyName: 'WebGame',
      productName: 'Dye Hard',
      productVersion: '1.0',
      onPlayerLog: message => {
        // LoadIndex starts this build's final in-game loading transition.
        if (typeof message === 'string' && (message.includes('[DBG-OW] LoadIndex: statsMgr=ok') ||
          message.trim() === 'Current Call Black')) {
          if (!sceneInitialized) {
            sceneInitialized = true;
            cwMark('native-load-index');
            loadingPhase('Entering the arena…',.95,'arena');
          }
        }
      },
      postMainLoop: revealGame,
      devicePixelRatio: renderRatio,
      webglContextAttributes: {alpha:false, antialias:false, depth:true, stencil:true,
        premultipliedAlpha:true, preserveDrawingBuffer:false, powerPreference:2},
      showBanner: (message, type) => {
        if (type === 'error') showError('Game error: ' + message);
        else console.warn(message);
      },
      onRuntimeInitialized: function () {
        cwMark('runtime-initialized');
        runtimeReady=true;
        loadingPhase('Opening the arena…',.9,'scene');
        // SDK calls may occur during Unity's first frame, before the promise resolves.
        const module = this;
        delete module.preloadedData;
        delete module.wasmBinary;
        payloads = null;
        window.unityInstance = unityInstance = {
          Module: module,
          SendMessage: (...args) => module.SendMessage(...args)
        };
      }
    }, value => {
      if(!runtimeReady)loadingPhase('Starting game engine…',.73 + value*.16,'engine');
    });
    window.unityInstance = unityInstance;
    cwMark('unity-ready');
    // The arena camera or the actual native lobby is authoritative; never reveal on a timer.
    resize();
    adaptResolution();
    canvas.focus();
    canvas.addEventListener('pointerdown', () => canvas.focus());
  } catch (error) {
    console.error(error);
    const net=['network','stall','http'].includes(error.kind);
    showError(net?'Download interrupted. Check your connection and tap Retry.':'Could not open the game. Tap Retry to load again.');
  }
})();

// CW22: second-finger dive augments native Unity multi-touch without replacing movement/UI.
(() => {
  const fingers=new Set();
  const canvas=document.getElementById('game');
  const write=()=>{const g=window.unityInstance?.Module?.asm?.cwManualDive;if(g)g.value=fingers.size>1?1:0;};
  if(!canvas)return;
  canvas.addEventListener('touchstart',e=>{for(const t of e.changedTouches) fingers.add(t.identifier); write();},{passive:true});
  for(const t of ['touchend','touchcancel'])window.addEventListener(t,e=>{for(const c of e.changedTouches)fingers.delete(c.identifier);write();},{passive:true});
  const reset=()=>{fingers.clear();write();};
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
})();

// CW37: the game still sees a native first touch. The second touch belongs to the dive bridge.
function createCWUnityTouchRouter(readState,canvas){
  let primary=null;
  const routed=new WeakMap();
  function reset(){primary=null;}
  function route(e){
    if(routed.has(e))return routed.get(e);
    const record=v=>{routed.set(e,v);return v;};
    const a=readState();
    if(!a||!a.cwLocalRun?.value||a.cwLocalLobby.value||a.cwLocalResultVisible.value||
      ![1,2].includes(a.cwLocalCurrentMode.value)){reset();return record(e);}
    if(e.target!==canvas)return record(e);
    const changed=Array.from(e.changedTouches);
    const type=e.type;
    if(type==='touchstart'&&primary===null&&changed.length)primary=changed[0].identifier;
    if(primary===null)return record(type==='touchcancel'?e:null);
    const id=primary;
    const only=t=>Array.from(t).filter(p=>p.identifier===id);
    const selected=only(changed);
    if(!selected.length){if(type==='touchcancel'&&!e.touches.length){reset();return record(e);}return record(null);}
    const forwarded={
      touches:only(e.touches),changedTouches:selected,targetTouches:only(e.targetTouches),
      ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,metaKey:e.metaKey,
      preventDefault:()=>e.preventDefault(),
    };
    if(type==='touchend'||type==='touchcancel')reset();
    return record(forwarded);
  }
  return {route,reset};
}
// End CW37 function. The DOM remains untouched so the existing manual-dive bridge sees both fingers.
(()=> {
  const canvas=document.getElementById('game');
  if(!canvas)return;
  const r=createCWUnityTouchRouter(()=>window.unityInstance?.Module?.asm,canvas);
  window.cwRouteUnityTouch=r.route;
  window.addEventListener('blur',r.reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)r.reset()});
})();
