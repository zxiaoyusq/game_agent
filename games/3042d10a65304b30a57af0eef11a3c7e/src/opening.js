import {HZ} from './rules.js';
import {installInput} from './input.js';
import {openingRound,stepOpening,pontoon} from './opening-rules.js';
import {seaView} from './sea-view.js';

const $=id=>document.getElementById(id),app=$('opening'),canvas=$('arena'),cue=$('cue'),target=$('target');
const hints={move:'Slide the left stick',spray:'Drag right stick toward red',practice:'Drag right stick toward red',marked:'Direct hit!'};
let world=openingRound(),view,input,raf=0,prev=0,carry=0,ready=false;
function paint(dt){
  view.frame(world,dt);
  const stage=world.stage,u=world.units[0],v=world.units[1];
  app.dataset.stage=stage;
  if(cue.textContent!==hints[stage])cue.textContent=hints[stage];
  $('actions').hidden=stage!=='marked';
  target.hidden=true;
  if(v&&!v.out){
    const {x,y}=view.project(v.x,1.64,v.z);
    if(Math.abs(x)<.88&&Math.abs(y)<.9){
      target.hidden=false;target.style.left=`${50+x*50}%`;target.style.top=`${50-y*50}%`;
      target.firstElementChild.style.width=`${v.hp}%`;target.toggleAttribute('data-hit',Boolean(v.hit&&world.tick-v.hit<8));
    }
  }
  Object.assign(app.dataset,{tick:world.tick,x:u.x.toFixed(4),z:u.z.toFixed(4)});
}
function schedule(){if(ready&&!document.hidden&&!raf)raf=requestAnimationFrame(frame);}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(95,now-prev));prev=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;stepOpening(world,input.sample());view.bursts(world.events);
    for(const e of world.events)if(e.type!=='splat')app.dispatchEvent(new CustomEvent('opening-action',{detail:{...e}}));
  }
  paint(delta/1000);schedule();
}
function stop(){input?.clear();cancelAnimationFrame(raf);raf=carry=0;}
function resume(){prev=performance.now();schedule();}
function notice(text){const box=$('inactive');box.hidden=!text;box.textContent=text;}
try{
  view=seaView(canvas,pontoon);
  input=installInput({move:$('move'),aim:$('aim'),canvas,enabled:role=>ready&&(role!==1||world.stage!=='move'),mouseAim:(x,y)=>view.mouseAim(x,y,world.units[0])});
  app.addEventListener('opening-sample',()=>app.dispatchEvent(new CustomEvent('opening-data',{detail:{stage:world.stage,tick:world.tick,units:world.units.map(u=>({...u,...view.rigState(u.i)})),checkpoints:structuredClone(world.checkpoints),paintVersion:world.version,camera:view.framing(),render:view.metrics()}})));
  $('retry').onclick=()=>{stop();world=openingRound();paint(0);resume();};
  new ResizeObserver(()=>{input.clear();if(ready)paint(0);}).observe(canvas);
  window.addEventListener('blur',()=>input.clear());
  window.addEventListener('pagehide',stop);window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>document.hidden?stop():resume());
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;stop();notice('Graphics interrupted. Waiting to reconnect…');});
  canvas.addEventListener('webglcontextrestored',()=>{ready=true;notice('');paint(0);resume();});
  ready=true;paint(0);resume();
}catch(error){console.warn('Training deck graphics unavailable',error.message);app.dataset.stage='error';notice('This training deck needs WebGL 2.');}
