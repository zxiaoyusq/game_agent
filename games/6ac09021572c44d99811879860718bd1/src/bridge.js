// Superseded stamp. The shipped source of this module is patches/bridge.js.txt: it imports the
// built game modules by name, so it must not be parsed as a standalone module from this folder.
// See workflow/code.md for the mapping and for the A01 packaging rules.
export const PATCH_SOURCE = "patches/bridge.js.txt";


const copy={
  en:["TAP AGAIN FOR AD","NO BONUS","BONUS READY"],
  fr:["RETOUCHER POUR PUB","PAS DE BONUS","BONUS PRÊT"],
  es:["TOCA PARA ANUNCIO","SIN BONUS","BONUS LISTO"],
  it:["TOCCA PER VIDEO","NESSUN BONUS","BONUS PRONTO"],
  pt:["TOQUE PARA VÍDEO","SEM BÔNUS","BÔNUS PRONTO"],
  de:["TIPPEN FÜR VIDEO","KEIN BONUS","BONUS BEREIT"]
};
let timer, armed, pending=false;
function tell(index){
  notice.value=(copy[locale.peek()]||copy.en)[index];
  clearTimeout(timer);
  timer=setTimeout(()=>notice.value="",2200);
}
function cancel(){armed=null}
document.addEventListener("visibilitychange",cancel);
window.addEventListener("pagehide",cancel);
async function redeem(id,scope,valid,apply){
  if(pending||!valid()) return false;
  if(!provider){ apply(); return true }
  if(document.hidden||paused.peek()) return false;
  const now=performance.now();
  if(!armed||armed.id!==id||armed.scope!==scope||now-armed.at>2200){
    armed={id,scope,at:now}; tell(0); return false;
  }
  if(now-armed.at<300) return false;
  cancel();
  pending=true;
  const pointer=!!document.pointerLockElement;
  try{
    busy.value=true;
    mute(true);
    if(pointer) document.exitPointerLock();
    const earned=await request(provider);
    if(!earned||!valid()){ tell(1); return false }
    apply(); tell(2); return true;
  }finally{
    pending=false;
    busy.value=false;
    mute(false);
    if(pointer&&!document.hidden&&!paused.peek()) api.lockPointer();
  }
}
function supply(key,index,item,scope){
  const run=mission.peek();
  return redeem(group(key,index),scope,
    ()=>!scope.disposed && mode.peek()==="campaign" && mission.peek()===run &&
        phase.peek()==="active" && locked(key,index) &&
        slots.peek().some(s=>s.sealed && s.adGroup===index && s.key===item && s.amount>0),
    ()=>grant(group(key,index)));
}
function sandbox(key){
  if(!sandboxLocked(key)) return Promise.resolve(true);
  return redeem(groups[key],key,()=>mode.peek()==="sandbox" && inventory.peek() && sandboxLocked(key),()=>grantSandbox(key));
}
const noop=()=>{}, skip=()=>Promise.resolve(), unavailable=()=>Promise.resolve(false), device=()=>null;
export {skip as a,unavailable as c,noop as i,supply as l,device as n,noop as o,noop as r,noop as s,skip as t,sandbox as u};

