/* Browser entry point for the existing Unity WebGL build. */
var unityInstance = null;
async function loadGamePayloads(update, started = () => {}) {
  // Update each fingerprint and byte count when its packed build payload changes.
  const jobs = [
    {id:'code',url:'Build/game-code.bin',size:43996485,rawSize:43996485,version:'aa8ca1faf7df92e2543d0583d2d921924e602346e89643ed36cf45393a6cf635'},
    {id:'data',url:'Build/game-data.bin',size:44998914,rawSize:44152211,version:'a8badcd04429e346da2fc90349b352e8c6b33f4ba735fa24e0c51f82e6326edc'}
  ].map(job=>{
    const url=new URL(job.url,document.baseURI);
    const requestUrl=new URL(url);requestUrl.searchParams.set('v',job.version);
    return {...job,url:url.href,requestUrl:requestUrl.href};
  });
  const values={code:0,data:0};
  const report=(id,value)=>{values[id]=Math.max(values[id],value);update(values.code*.42+values.data*.58);};
  function loadScript(url, ready) { return new Promise((resolve,reject)=>{
    if(ready())return resolve();
    const script=document.createElement('script');script.src=url;script.onload=resolve;
    script.onerror=()=>reject(new Error('Could not load game resources. Please reload.'));document.head.appendChild(script);
  }); }
  await loadScript('Build/payload-cache.js?v=3',()=>!!window.GamePayloadCache);
  const result={};
  const cached=await Promise.all(jobs.map(job=>GamePayloadCache.get(job)));
  jobs.forEach((job,i)=>{if(cached[i]){result[job.id]=cached[i];report(job.id,1);}});
  const pending=jobs.filter(job=>!result[job.id]);
  if(!pending.length){started();return result;}
  if(typeof Worker==='function') {
    try {
      return await new Promise((resolve,reject)=>{
        const worker=new Worker('Build/payload-worker.js?v=3');
        let settled=false;
        function fail(error){worker.terminate();if(!settled){settled=true;reject(error);}}
        worker.onerror=event=>{event.preventDefault();fail(new Error(event.message||'Could not start the resource loader.'));};
        worker.onmessage=event=>{
          const message=event.data;
          if(message.done){worker.terminate();return;}
          if(message.started){started(()=>worker.terminate());return;}
          if(message.error)return fail(new Error(message.error));
          if(message.data){
            result[message.id]=message.data;report(message.id,1);
            if(result.code&&result.data&&!settled){settled=true;resolve(result);}
          }else report(message.id,message.progress);
        };
        worker.postMessage(pending);
      });
    }catch(error){console.warn('Loading resources on the main thread:',error.message);}
  }
  const controller=new AbortController();
  const sources=pending.map(async job=>{
    try{return {response:await fetch(job.requestUrl,{signal:controller.signal})};}catch(error){return {error};}
  });
  started(()=>controller.abort());
  for(let i=0;i<pending.length;i++){
    const job=pending[i],source=await sources[i];
    if(source.error)throw source.error;
    await loadScript('Build/payload-decoder.js?v=3',()=>!!window.GamePayloadCodec);
    const data=await GamePayloadCodec.decode(job.url,job.size,value=>report(job.id,value),source.response);
    if(!GamePayloadCache.valid(job,data))throw new Error('Invalid game resource');
    void GamePayloadCache.put(job,data);
    result[job.id]=data;
    report(job.id,1);
  }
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
  let sceneRevealAfter = Infinity;
  let lobbyRevealAfter = Infinity;
  let gameRevealed = false;
  function revealGame() {
    if (gameRevealed || !unityInstance) return;
    if (performance.now() < (sceneInitialized ? sceneRevealAfter : lobbyRevealAfter)) return;
    gameRevealed = true;
    // Finish the scene's Unity frame, then allow the browser to present it.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      loading.hidden = true;
      window.closeBase();
      window.parent.postMessage('gameLoadingCompleted', '*');
      canvas.focus();
    }));
  }
  function showError(message) {
    loading.hidden = false;
    status.textContent = message;
    progress.hidden = true;
    document.getElementById('retry').hidden = false;
  }
  if (location.protocol === 'file:') {
    showError('Please open the game through an HTTP or HTTPS server.');
    return;
  }
  try {
    let signalStarted;
    const started=new Promise(resolve=>{signalStarted=resolve;});
    const payloadPromise = loadGamePayloads(value => {
      progress.value = value * .65;
      status.textContent = 'Loading resources... ' + Math.round(value * 65) + '%';
    },signalStarted);
    const cancel=await Promise.race([started,payloadPromise.then(()=>null)]);
    if (!canvas.getContext('webgl2', {alpha:false, antialias:false, depth:true, stencil:true,
      premultipliedAlpha:true, preserveDrawingBuffer:false, powerPreference:'high-performance'})) {
      if(typeof cancel==='function')cancel();
      void payloadPromise.catch(()=>{});
      showError('WebGL 2 is required. Please update your browser.');
      return;
    }
    let payloads = await payloadPromise;
    unityInstance = await createUnityInstance(canvas, {
      wasmBinary: payloads.code,
      preloadedData: payloads.data,
      dataUrl: 'Build/game-data.bin',
      frameworkUrl: 'Build/webgl.framework.js?v=video2',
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
            // Keep the host plate through the built-in loading overlay and fade.
            sceneRevealAfter = performance.now() + 4000;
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
      progress.value = .65 + value * .30;
      status.textContent = 'Starting game...';
    });
    window.unityInstance = unityInstance;
    // Returning players open the lobby without emitting the level's LoadIndex log.
    lobbyRevealAfter = performance.now() + 8000;
    resize();
    adaptResolution();
    canvas.focus();
    canvas.addEventListener('pointerdown', () => canvas.focus());
  } catch (error) {
    console.error(error);
    showError('Could not start the game. Please reload.\n' + String(error));
  }
})();
