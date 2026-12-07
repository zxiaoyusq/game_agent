import {HZ} from './rules.js';
import {installInput} from './input.js';
import {openingRound,stepOpening,pontoon,BEACON_CAPACITY} from './opening-rules.js';
import {tile} from './sea-rules.js';
import {seaView} from './sea-view.js';

const $=id=>document.getElementById(id),app=$('opening'),canvas=$('arena'),cue=$('cue'),target=$('target');
const hints={move:'Move with the left stick',spray:'Aim with the right stick',practice:'Aim with the right stick'};
const params=new URLSearchParams(location.search);
const saveKey='chroma-current:sea-training:v1',practice=params.has('practice');
const calibration=matchMedia('(min-aspect-ratio: 7/5)');
const setCalibration=()=>app.toggleAttribute('data-calibration',calibration.matches);
setCalibration();calibration.addEventListener('change',setCalibration);
const playerPlate=$('player-plate');
function completed(){try{return localStorage.getItem(saveKey)==='complete';}catch{return false;}}
function save(){try{localStorage.setItem(saveKey,'complete');}catch{/* The lobby remains reachable when storage is unavailable. */}}
let world=openingRound(),view,input,raf=0,prev=0,carry=0,ready=false;
function paint(dt){
  view.frame(world,dt);
  const stage=world.stage,u=world.units[0],v=world.units[1],d=$('dive'),blue=world.cells[tile(u.x,u.z)]===u.team;
  app.dataset.stage=stage;
  $('aim').setAttribute('aria-label',stage==='move'?'Drag to try the spray stick. Move to unlock spray.':'Drag to aim and spray'); // maritime-layer
  const line=stage==='dive'?(u.dive?'Stay low · steer through':d.hasAttribute('data-held')&&!blue?'Find the blue strip first':world.tick-world.checkpoints.hit.tick<22?'Direct hit · blue strip primed':'On blue, hold Dive + steer through'):stage==='beacon'?`Spray the beacon · ${world.beacon.charge}/${BEACON_CAPACITY}`:hints[stage]??'';
  if(cue.textContent!==line)cue.textContent=line;
  $('actions').hidden=stage!=='complete';document.querySelector('.controls').hidden=stage==='complete';
  d.hidden=stage==='beacon'||stage==='complete';d.setAttribute('aria-disabled',String(stage!=='dive'));d.toggleAttribute('data-ready',stage==='dive'&&blue);d.toggleAttribute('data-active',u.dive);
  function plate(el,a,hp){
    if(!a||a.out){el.hidden=true;return;}
    const {x,y}=view.project(a.x,a.dive?.70:1.26,a.z);
    el.hidden=Math.abs(x)>.96||Math.abs(y)>.95||stage==='complete';
    el.style.left=`${50+x*50}%`;el.style.top=`${50-y*50}%`;
    el.querySelector('i').style.width=`${a.hp}%`;el.querySelector('span').textContent=hp;
    el.toggleAttribute('data-hit',Boolean(a.hit&&world.tick-a.hit<8));
  }
  plate(playerPlate,u,u.hp*3);plate(target,v,v?.hp);
  Object.assign(app.dataset,{tick:world.tick,x:u.x.toFixed(4),z:u.z.toFixed(4),diving:Number(u.dive),inside:Number(Boolean(world.entry)),charge:world.beacon.charge});
}
function schedule(){if(ready&&!document.hidden&&!raf&&world.stage!=='complete')raf=requestAnimationFrame(frame);}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(95,now-prev));prev=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;const before=world.stage;stepOpening(world,input.sample());view.bursts(world.events);
    if(before==='move'&&world.stage!=='move')input.clearAim(); // maritime-layer
    for(const e of world.events)if(e.type!=='splat')app.dispatchEvent(new CustomEvent('opening-action',{detail:{...e}}));
    if(before==='dive'&&world.stage!=='dive')input.clear();
    if(world.stage==='complete'){input.clear();save();break;}
  }
  paint(delta/1000);schedule();
}
function stop(){input?.clear();cancelAnimationFrame(raf);raf=carry=0;}
function resume(){prev=performance.now();schedule();}
function notice(text){const box=$('inactive');box.hidden=!text;box.textContent=text;}
if(!practice&&completed())location.replace('./modes.html');
else try{
  view=seaView(canvas,pontoon);
  input=installInput({move:$('move'),aim:$('aim'),dive:$('dive'),canvas,analog:true,enabled:role=>ready&&world.stage!=='complete'&&(role!==2||world.stage==='dive'),mouseAim:(x,y)=>view.mouseAim(x,y,world.units[0])}); // maritime-replace
  app.addEventListener('opening-sample',()=>app.dispatchEvent(new CustomEvent('opening-data',{detail:{stage:world.stage,tick:world.tick,units:world.units.map(u=>({...u,...view.rigState(u.i)})),checkpoints:structuredClone(world.checkpoints),beacon:{...world.beacon},inside:Boolean(world.entry),own:world.cells[tile(world.units[0].x,world.units[0].z)]===1,paintVersion:world.version,camera:view.framing(),render:view.metrics()}})));
  new ResizeObserver(()=>{input.clear();if(ready)paint(0);}).observe(canvas);
  window.addEventListener('blur',()=>input.clear());
  window.addEventListener('pagehide',stop);window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>document.hidden?stop():resume());
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;stop();notice('Graphics interrupted. Waiting to reconnect…');});
  canvas.addEventListener('webglcontextrestored',()=>{ready=true;notice('');paint(0);resume();});
  ready=true;paint(0);resume();
}catch(error){console.warn('Training deck graphics unavailable',error.message);app.dataset.stage='error';notice('This training deck needs WebGL 2.');}
