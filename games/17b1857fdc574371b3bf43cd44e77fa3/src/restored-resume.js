// Some restored WebGL dialogs receive a trusted touch pair without a click.
// Only the restored Duel Resume button uses this fallback; mouse and keyboard
// keep their native semantics. Check real coordinates despite pointer capture.
export function installRestoredResume(button,enabled,resume){
  let finger=null,handled=null;
  const clear=()=>{finger=null;};
  const inside=e=>button.contains(document.elementFromPoint(e.clientX,e.clientY));
  window.addEventListener('pointerdown',e=>{
    if(!e.isTrusted)return;
    handled=null;clear();
    if(e.pointerType==='touch'&&e.isPrimary&&e.button===0&&enabled()&&button.contains(e.target)&&inside(e))finger=e.pointerId;
  },true);
  window.addEventListener('pointermove',e=>{if(e.pointerId===finger&&!inside(e))clear();},true);
  for(const type of ['pointercancel','lostpointercapture'])window.addEventListener(type,e=>{if(e.pointerId===finger)clear();},true);
  button.addEventListener('blur',clear);
  window.addEventListener('pointerup',e=>{
    if(e.pointerId!==finger)return;
    clear();
    if(!e.isTrusted||e.pointerType!=='touch'||!e.isPrimary||!enabled()||!inside(e))return;
    handled=e.pointerId;resume();
  },true);
  window.addEventListener('click',e=>{
    const touch=e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents;
    const echo=handled!==null&&(e.pointerId===handled||e.pointerId==null);
    if(!touch||!(echo||enabled()&&button.contains(e.target)))return;
    handled=null;e.preventDefault();e.stopImmediatePropagation();
  },true);
  return {clear};
}
