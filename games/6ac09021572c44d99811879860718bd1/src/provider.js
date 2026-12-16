// Host opt-in must be settled before the game module starts. Standalone is explicitly free.
function resolveHost(){
  try {
    const host=window.parent;
    if(host.TNT_AHA_REWARDED===true && typeof host.h5sdk?.adBreak==="function") return host.h5sdk;
  } catch {}
  return null;
}
export const provider=resolveHost();
export function request(sdk, timeout=90000){
  return new Promise(resolve=>{
    let closed=false,shown=false;
    function finish(ok){
      if(closed) return;
      closed=true;
      clearTimeout(timer);
      resolve(ok);
    }
    const timer=setTimeout(()=>finish(false),timeout);
    try {
      const pending=sdk.adBreak({
        type:"reward",
        beforeReward(show){
          if(shown||closed) return;
          shown=true;
          try { show() } catch { finish(false) }
        },
        adBreakDone(info){ finish(shown && info?.breakStatus==="viewed") }
      });
      pending?.catch?.(()=>finish(false));
    } catch { finish(false) }
  });
}

