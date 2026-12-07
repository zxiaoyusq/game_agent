import {HZ} from './rules.js';
import {installInput} from './input.js';
import {openingRound,stepOpening,pontoon} from './opening-rules.js';
import {shutter} from './r2-rules.js';
import {bankTraining,trainingCleared} from './r2-save.js';
import {tile} from './sea-rules.js';
import {seaView} from './sea-view.js';

const $=id=>document.getElementById(id),app=$('opening'),canvas=$('arena'),cue=$('cue'),target=$('target');
const hints={move:'Drag left stick',spray:'Aim with right stick',practice:'Aim with right stick'};
const params=new URLSearchParams(location.search);
const practice=params.has('practice');
const storage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)};
const newRound=()=>openingRound({advanced:true});
const terminal=stage=>stage==='complete'||stage==='failed';
const calibration=matchMedia('(min-aspect-ratio: 7/5)');
const setCalibration=()=>app.toggleAttribute('data-calibration',calibration.matches);
setCalibration();calibration.addEventListener('change',setCalibration);
const playerPlate=$('player-plate');
let world=newRound(),view,input,raf=0,prev=0,carry=0,ready=false,saved=false,presented;
const labels=[...$('r2-labels').children];
const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
function lesson(stage,u,blue){
  const a=world.advanced,done=terminal(stage),active=Boolean(world.checkpoints.hit);
  app.toggleAttribute('data-r2',active);
  $('r2-hud').hidden=!active||done;
  const lit=a.stations.filter(s=>s.charge===s.capacity).length;
  $('r2-progress').hidden=stage!=='calibrate';
  if(stage==='calibrate')text($('r2-progress'),`Signals ${lit}/3 · ${a.gateOpen?'Gate open':'Gate locked'}`);
  $('r2-labels').hidden=stage!=='calibrate';
  if(stage==='calibrate'){
    function mark(el,x,y,z,caption,on,locked){
      const pt=view.project(x,y,z);el.hidden=Math.abs(pt.x)>.8||Math.abs(pt.y)>.82||pt.y<-.54||pt.y>.78;
      if(el.hidden)return;
      el.style.left=`${50+pt.x*50}%`;el.style.top=`${50-pt.y*50}%`;
      text(el,caption);el.toggleAttribute('data-lit',on);el.toggleAttribute('data-locked',locked);
    }
    a.stations.forEach((s,i)=>{
      if(s.id==='relay'&&!a.crossed){labels[i].hidden=true;return;}
      const on=s.charge===s.capacity;
      mark(labels[i],s.x,1.22,s.z,`${s.label} ${on?'✓':`${s.charge}/${s.capacity}`}`,on,false);
    });
    if(a.crossed)labels[3].hidden=true;else mark(labels[3],6,1.74,(shutter[1]+shutter[3])/2,a.gateOpen?'↑ OPEN':'LOCKED',a.gateOpen,!a.gateOpen);
  }
  if(!done)presented=stage;
  else if(stage!==presented){
    presented=stage;const success=stage==='complete';
    text($('result-title'),success?'Tide service cleared':'Drill stopped');
    text($('result-detail'),success?`${a.hits} hits · ${a.defeats} rival defeated · ${lit}/3 signals\nReward: ${a.reward}${saved?'':' (not stored on this device)'}`:`The sparring unit landed a knockout. ${a.hits} hits · ${a.defeats} defeated. Retry from the launch deck.`);
    $('next').hidden=$('replay').hidden=!success;$('retry').hidden=success;
    queueMicrotask(()=>$(success?'next':'retry').focus({preventScroll:true}));
  }
  if(stage==='combat')return a.warning?'Dodge incoming fire':'Spray the rival';
  if(stage==='dive')return world.entry?'Keep steering':u.dive?'Steer under the grate':blue?'Hold Dive + steer':'Spray the trough blue';
  if(stage==='calibrate')return a.crossed?'Spray the relay':a.gateOpen?'Walk through the gate':'Spray both signals';
  return hints[stage]??'';
}
function paint(dt){
  view.frame(world,dt);
  const stage=world.stage,u=world.units[0],v=world.units[1],d=$('dive'),blue=world.cells[tile(u.x,u.z)]===u.team;
  app.dataset.stage=stage;
  $('aim').setAttribute('aria-label',stage==='move'?'Drag to try the spray stick. Move to unlock spray.':'Drag to aim and spray'); // maritime-layer
  text(cue,lesson(stage,u,blue));
  cue.dataset.action=stage==='move'?'move':stage==='spray'||stage==='practice'?'aim':
    stage==='combat'&&app.hasAttribute('data-r2')?(world.advanced.warning?'move':'aim'):
    stage==='dive'?(world.entry||u.dive?'move':blue?'dive':'aim'):
    stage==='calibrate'?(world.advanced.gateOpen&&!world.advanced.crossed?'move':'aim'):'';
  $('actions').hidden=!terminal(stage);document.querySelector('.controls').hidden=terminal(stage);
  d.hidden=stage==='calibrate'||terminal(stage);d.setAttribute('aria-disabled',String(stage!=='dive'));d.toggleAttribute('data-ready',stage==='dive'&&blue);d.toggleAttribute('data-active',u.dive);
  target.toggleAttribute('data-warning',Boolean(world.advanced.warning));
  function plate(el,a,hp){
    if(!a||a.out){el.hidden=true;return;}
    const {x,y}=view.project(a.x,a.dive?.70:1.53,a.z);
    el.hidden=Math.abs(x)>.96||Math.abs(y)>.95||terminal(stage);
    el.style.left=`${50+x*50}%`;el.style.top=`${50-y*50}%`;
    el.querySelector('i').style.width=`${a.hp}%`;el.querySelector('span').textContent=hp;
    el.toggleAttribute('data-hit',Boolean(a.hit&&world.tick-a.hit<8));
  }
  plate(playerPlate,u,u.hp*3);plate(target,v,v?.hp);
  Object.assign(app.dataset,{tick:world.tick,x:u.x.toFixed(4),z:u.z.toFixed(4),diving:Number(u.dive),inside:Number(Boolean(world.entry)),own:Number(blue),hits:world.advanced.hits,gate:Number(world.advanced.gateOpen),crossed:Number(world.advanced.crossed),charge:world.advanced.stations.map(s=>s.charge).join(',')});
}
function schedule(){if(ready&&!document.hidden&&!raf&&!terminal(world.stage))raf=requestAnimationFrame(frame);}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(95,now-prev));prev=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;const before=world.stage;stepOpening(world,input.sample());view.bursts(world.events,before==='combat');
    if(before==='move'&&world.stage!=='move')input.clearAim(); // maritime-layer
    for(const e of world.events)if(e.type!=='splat')app.dispatchEvent(new CustomEvent('opening-action',{detail:{...e}}));
    // End the combat gesture at the knockout so a held aim doesn't lay
    // accidental paint during the separate trough exercise.
    if(before==='combat'&&world.stage==='dive')input.clearAim();
    if(before==='dive'&&world.stage!=='dive')input.clear();
    if(terminal(world.stage)){input.clear();if(world.stage==='complete')saved=bankTraining(storage,world);break;}
  }
  paint(delta/1000);schedule();
}
function stop(){input?.clear();cancelAnimationFrame(raf);raf=carry=0;}
function resume(){prev=performance.now();schedule();}
function notice(text){const box=$('inactive');box.hidden=!text;box.textContent=text;}
if(!practice&&trainingCleared(storage))location.replace('./reference-lobby.html');
else try{
  view=seaView(canvas,{...pontoon,advanced:true});
  input=installInput({move:$('move'),aim:$('aim'),dive:$('dive'),canvas,analog:true,enabled:role=>ready&&!terminal(world.stage)&&(role!==2||world.stage==='dive'),mouseAim:(x,y)=>view.mouseAim(x,y,world.units[0])});
  function restart(){stop();world=newRound();saved=false;paint(0);resume();}
  $('restart').addEventListener('click',restart);$('retry').addEventListener('click',restart);
  app.addEventListener('opening-sample',()=>{
    const px=(x,y,z)=>{const p=view.project(x,y,z);return [(1+p.x)*canvas.clientWidth/2,(1-p.y)*canvas.clientHeight/2].map(n=>Math.round(n*10)/10);};
    const [l,t,r,b]=pontoon.hood;
    const landmarks={bow:px(6,0,3),stern:px(6,0,16.42),lip:px((l+r)/2,.045,b+.27),grate:px((l+r)/2,.53,(t+b)/2),gate:px(6,1.48,(shutter[1]+shutter[3])/2)};
    const units=world.units.map(u=>({...u,...view.rigState(u.i)}));
    const actors=units.map(u=>({head:px(u.x,u.dive?.35:1.53,u.z),feet:px(u.x,0,u.z),muzzle:px(...u.outlet)}));
    const streams=view.pulses().map(({event:e,tail,front})=>({team:e.team,source:e.source,tick:e.tick,origin:px(...e.from),end:px(...e.end),tail,front}));
    app.dispatchEvent(new CustomEvent('opening-data',{detail:{stage:world.stage,tick:world.tick,units,checkpoints:structuredClone(world.checkpoints),advanced:structuredClone(world.advanced),inside:Boolean(world.entry),own:world.cells[tile(world.units[0].x,world.units[0].z)]===1,paintVersion:world.version,camera:view.framing(),render:view.metrics(),landmarks,actors,streams}}));
  });
  new ResizeObserver(()=>{input.clear();if(ready)paint(0);}).observe(canvas);
  window.addEventListener('blur',()=>input.clear());
  window.addEventListener('pagehide',stop);window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>document.hidden?stop():resume());
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;stop();notice('Graphics interrupted. Waiting to reconnect…');});
  canvas.addEventListener('webglcontextrestored',()=>{ready=true;notice('');paint(0);resume();});
  ready=true;paint(0);resume();
}catch(error){console.warn('Training deck graphics unavailable',error.message);app.dataset.stage='error';notice('This training deck needs WebGL 2.');}
