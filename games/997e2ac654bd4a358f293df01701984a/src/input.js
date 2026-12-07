import {idle} from './rules.js';
export function installInput({move,aim,dive,canvas,enabled,mouseAim,analog=false}){
  const stick=(x,y,dead,radius)=>{const d=Math.hypot(x,y);if(d<=dead)return [0,0];const k=Math.min(1,(d-dead)/(radius-dead))/d;return [x*k,y*k];};
  const pads=[move,aim,dive],held=[null,null,null],keys=new Set();let mouse=null;
  function clearRole(i){
    const p=held[i],el=pads[i];held[i]=null;if(!el)return;delete el.dataset.held;
    if(i<2)for(const key of ['--cx','--cy','--dx','--dy'])el.style.removeProperty(key);
    if(p&&el.hasPointerCapture(p.id))el.releasePointerCapture(p.id);
  }
  function clearMouse(){const p=mouse;mouse=null;if(p&&canvas.hasPointerCapture(p.id))canvas.releasePointerCapture(p.id);}
  pads.forEach((el,i)=>{
    if(!el)return;
    el.addEventListener('pointerdown',e=>{
      if(!enabled(i)||e.button!==0||held[i]||held.some(p=>p?.id===e.pointerId)||mouse?.id===e.pointerId)return;
      try{el.setPointerCapture(e.pointerId);}catch{return;}
      if(i===1)clearMouse();
      if(i===2){held[i]={id:e.pointerId};el.dataset.held='';return;}
      const r=el.getBoundingClientRect();held[i]={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0};el.dataset.held='';
      for(const [k,v] of Object.entries({cx:e.clientX-r.left,cy:e.clientY-r.top,dx:0,dy:0}))el.style.setProperty('--'+k,v+'px');
    });
    el.addEventListener('pointermove',e=>{
      const p=held[i];if(i===2||p?.id!==e.pointerId)return;
      p.dx=e.clientX-p.x;p.dy=e.clientY-p.y;const m=Math.max(1,Math.hypot(p.dx,p.dy)/(analog?30:22));
      el.style.setProperty('--dx',p.dx/m+'px');el.style.setProperty('--dy',p.dy/m+'px');
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>{if(held[i]?.id===e.pointerId)clearRole(i);});
  });
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0&&!mouse&&!held[1]&&enabled()){
    try{canvas.setPointerCapture(e.pointerId);}catch{return;}
    mouse={id:e.pointerId,x:e.clientX,y:e.clientY};
  }});
  canvas.addEventListener('pointermove',e=>{if(mouse?.id===e.pointerId){mouse.x=e.clientX;mouse.y=e.clientY;}});
  for(const t of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(t,e=>{if(mouse?.id===e.pointerId)clearMouse();});
  const valid=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight']);
  window.addEventListener('keydown',e=>{if(enabled()&&valid.has(e.code)&&(!e.repeat||keys.has(e.code))){e.preventDefault();keys.add(e.code);}});
  window.addEventListener('keyup',e=>keys.delete(e.code));
  return {clearAim(){clearRole(1);clearMouse();}, // maritime-layer
    clear(){pads.forEach((_,i)=>clearRole(i));clearMouse();keys.clear();}, // maritime-replace
    retreat(){
      // Keep the move finger's capture across the berth transfer. Require a
      // new drag from that finger (or a fresh press); never resume stale aim.
      if(held[0]){
        held[0].dx=held[0].dy=0;
        for(const key of ['--dx','--dy'])move.style.setProperty(key,'0px');
      }
      clearRole(1);clearRole(2);clearMouse();keys.clear();
    },sample(){
    const intent={...idle},[l,r,d]=held,has=(a,b)=>keys.has(a)||keys.has(b);
    if(l){if(analog){[intent.mx,intent.mz]=stick(l.dx,l.dy,6,32);}else if(Math.hypot(l.dx,l.dy)>8){intent.mx=l.dx;intent.mz=l.dy;}}else{
      intent.mx=Number(has('KeyD','ArrowRight'))-Number(has('KeyA','ArrowLeft'));intent.mz=Number(has('KeyS','ArrowDown'))-Number(has('KeyW','ArrowUp'));
    }
    intent.dive=Boolean(d||has('ShiftLeft','ShiftRight'));
    if(r){
      const d=Math.hypot(r.dx,r.dy);
      r.spraying=d>(analog?(r.spraying?6:11):12);
      if(r.spraying){intent.hold=true;intent.ax=r.dx;intent.az=r.dy;}
    }
    else if(!r&&mouse){const [x,z]=mouseAim(mouse.x,mouse.y);if(Math.hypot(x,z)>.1){intent.hold=true;intent.ax=x;intent.az=z;}}
    return intent;
  }};
}
