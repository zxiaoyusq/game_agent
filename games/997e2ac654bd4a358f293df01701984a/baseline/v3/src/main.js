import {create,step,counts,index,HZ,STEPS,TOTAL} from './rules.js';
import {createBot} from './bot.js';
import {installInput} from './input.js';
import {createView} from './view.js';
const $=id=>document.getElementById(id),app=$('app'),field=$('field'),panel=$('panel'),action=$('action');
const active=['Training','Countdown','Playing'];
let state='Loading',before,id=0,world=create(id),bot,view,input,raf=0,stamp=0,carry=0,countdown=0,restored=true,displayVersion=-1,displayWorld;
const canvas=document.createElement('canvas');canvas.setAttribute('aria-label','3D paint arena');field.prepend(canvas);
const lessons=['Move the left stick to drive.','Drag the right stick to aim and spray.','Keep moving on your color and hold Dive (or Shift) to refill.'];
function modal(title,detail,label){
  $('title').textContent=title;$('description').textContent=detail;action.textContent=label;action.disabled=(state==='Paused'&&(!restored||document.hidden))||state==='Loading';
  $('summary').hidden=state!=='Results';if(!panel.open)panel.showModal();if(!action.disabled)action.focus();
}
function speak(){
  app.dataset.state=state;$('pause').disabled=!active.includes(state);$('lesson').hidden=state!=='Training';$('count').hidden=state!=='Countdown';
  if(active.includes(state)){if(panel.open)panel.close();return;}
  if(state==='Loading')modal('Loading…','','Loading…');
  if(state==='Ready')modal('Chroma Current','Cover more ground than your rival. Direct spray briefly costs traction — duck behind cover to recover.','Play');
  if(state==='Error')modal('Graphics unavailable','This arena needs WebGL 2.','Retry');
  if(state==='Paused')modal('Paused',restored?'Take a breather. Your round is frozen.':'Waiting for graphics to recover.','Resume');
  if(state==='Results'){
    const {teal,coral,neutral,label}=world.result;
    $('summary').replaceChildren(...[['◆ Teal',teal,'teal'],['● Coral',coral,'coral'],['Unpainted',neutral,'']].map(([name,n,color])=>{const line=document.createElement('p'),value=document.createElement('b');line.className=color;line.append(name,value);value.textContent=`${n} tiles · ${(n/TOTAL*100).toFixed(1)}%`;return line;}));
    modal(label,'Territory at the final buzzer.','Play Again');
  }
}
function update(dt){
  const car=world.cars[0],live=state==='Playing'||state==='Training',own=world.cells[index(car.x,car.z)]===car.team;
  if(displayWorld!==world||displayVersion!==world.version||state==='Training'){
    const [,teal,coral]=counts(world.cells);$('teal').textContent=world.training?'–':teal;$('coral').textContent=world.training?'–':coral;displayWorld=world;displayVersion=world.version;
    if(world.training)$('lessonText').textContent=lessons[world.lesson]??'';
  }
  const sec=Math.max(0,Math.ceil((STEPS-(world.training?0:world.tick))/HZ));$('clock').textContent=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;
  $('ink').value=car.ink;const dive=$('dive');dive.disabled=!live;
  dive.toggleAttribute('data-ready',live&&own);dive.toggleAttribute('data-active',live&&car.dive);
  $('mode').textContent=!live?'':car.dive?'Diving':car.low?'Low Ink':own?'Dive ready':dive.hasAttribute('data-held')?'Find Teal':'';
  const traction=$('traction'),coated=car.traction<100,value=`${car.traction}%`;
  traction.hidden=!['Playing','Countdown'].includes(state);traction.toggleAttribute('data-coated',coated);
  if($('tractionValue').value!==value)$('tractionValue').value=value;
  $('coated').hidden=!coated;
  if(state==='Countdown')$('count').textContent=Math.ceil(countdown/HZ);
  app.dataset.x=car.x.toFixed(4);app.dataset.z=car.z.toFixed(4);app.dataset.tick=world.tick;
  if(view&&restored)view.draw(world,dt);
}
function schedule(){if(!raf&&active.includes(state))raf=requestAnimationFrame(frame);}
function transition(next){
  input?.clear();for(const car of world.cars){car.dive=false;car.shot=false;car.low=false;}if(raf)cancelAnimationFrame(raf);raf=0;stamp=performance.now();carry=0;state=next;world.paused=next==='Paused';speak();update(0);schedule();
}
function newRound(training){world=create(++id,training);bot=createBot();countdown=3*HZ;transition(training?'Training':'Countdown');}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(100,now-stamp));stamp=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;
    if(state==='Countdown'){if(--countdown===0){transition('Playing');return;}}
    else {
      step(world,[input.sample(),world.training?null:bot(world)],id);
      for(const car of world.cars)if(car.hit?.tick===world.tick){
        const shooter=world.cars[2-car.team];
        app.dispatchEvent(new CustomEvent('chroma-hit',{detail:{...car.hit,target:car.team,traction:car.traction,targetX:car.x,targetZ:car.z,sourceX:shooter.x,sourceZ:shooter.z}}));
      }
      if(world.result){transition('Results');return;}
      if(world.training&&world.lesson===3){newRound(false);return;}
    }
  }
  update(delta/1000);schedule();
}
function pause(){input?.clear();if(active.includes(state)){before=state;transition('Paused');}}
function init(){
  try{view=createView(field,canvas,$('rival'));restored=true;app.dataset.three=view.revision;}
  catch(error){console.warn('WebGL initialization failed',error.message);transition('Error');return;}
  input??=installInput({move:$('move'),aim:$('aim'),dive:$('dive'),canvas,enabled:()=>state==='Playing'||state==='Training',mouseAim:(x,y)=>view.mouseAim(x,y,world.cars[0])});
  transition('Ready');
}
action.addEventListener('click',()=>{
  if(state==='Error')init();else if(state==='Ready')newRound(true);else if(state==='Results')newRound(false);else if(state==='Paused'&&restored&&!document.hidden)transition(before);
});
$('skip').addEventListener('click',()=>{if(state==='Training')newRound(false);});$('pause').addEventListener('click',pause);
panel.addEventListener('cancel',e=>e.preventDefault());
window.addEventListener('blur',pause);window.addEventListener('pagehide',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();if(state==='Paused')speak();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();restored=false;pause();if(state==='Paused')speak();});
canvas.addEventListener('webglcontextrestored',()=>{restored=true;queueMicrotask(()=>{if(state==='Paused')speak();update(0);});});
const resize=()=>{input?.clear();if(!active.includes(state))update(0);};
new ResizeObserver(resize).observe(field);window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
speak();requestAnimationFrame(init);
