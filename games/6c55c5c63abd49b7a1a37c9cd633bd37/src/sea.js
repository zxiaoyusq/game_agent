import {HZ} from './rules.js';
import {installInput} from './input.js';
import {TEAM,seaRound,stepSea,crewIntent,seaCounts,TOTAL,LIMIT,tile} from './sea-rules.js';
import {seaView} from './sea-view.js';
const $=id=>document.getElementById(id),app=$('sea'),canvas=$('arena'),sheet=$('sheet');
const tags=['◆ YOU','● REEF','◆ LARK','● RILL'];
const plates=tags.map((name,i)=>{const plate=document.createElement('div');plate.className=`plate ${i%2?'red':'blue'} ${i?'':'player'}`;plate.append(name);const bar=document.createElement('i');bar.append(document.createElement('span'));plate.append(bar);$('plates').append(plate);return plate;});
let world=seaRound(),view,input,phase='countdown',before,remaining=HZ*3,raf=0,prev=0,carry=0,round=1,cue='',cueEnd=0,lastVersion=-1,scores,restored=true,motion=null;
function announce(value,until){cue=value;cueEnd=until;}
function dialog(title,detail,button){$('headline').textContent=title;$('detail').textContent=detail;$('proceed').textContent=button;if(!sheet.open)sheet.showModal();}
function change(next){phase=next;app.dataset.phase=next;input?.clear();cancelAnimationFrame(raf);raf=0;carry=0;prev=performance.now();world.paused=next==='paused';
  if(next==='paused'){dialog('On Hold',restored?'The deck and your crew are frozen.':'Waiting for graphics to recover.','Resume');}
  else if(next==='results'){
    const lines=['Unpainted','◆ Blue','● Red'].map((team,i)=>{const row=document.createElement('div');row.className=['','blue','red'][i];const b=document.createElement('b');b.textContent=`${scores[i]} tiles · ${(scores[i]/TOTAL*100).toFixed(1)}%`;row.append(team,b);return row;});
    $('tally').replaceChildren(...lines);dialog(world.result.label,'Territory at the final horn.', 'Run It Back');
  }else if(sheet.open)sheet.close();
  $('freeze').disabled=!['countdown','playing'].includes(next);paint(0);schedule();
}
function paint(dt){
  if(!view||!restored)return;
  view.frame(world,dt);
  const u=world.units[0],sec=Math.max(0,Math.ceil((LIMIT-world.tick)/HZ));
  if(world.version!==lastVersion){lastVersion=world.version;scores=seaCounts(world.cells);$('blue').textContent=scores[1];$('red').textContent=scores[2];$('b-share').style.width=`${100*scores[1]/TOTAL}%`;$('r-share').style.width=`${100*scores[2]/TOTAL}%`;}
  $('time').textContent=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;$('time').toggleAttribute('data-urgent',sec<=12);
  $('health').value=u.hp;$('ink').value=u.ink;$('hp').value=u.hp;$('ammo').value=Math.floor(u.ink);
  $('dive').toggleAttribute('data-ready',world.cells[tile(u.x,u.z)]===1);$('dive').toggleAttribute('data-active',u.dive&&phase==='playing');$('dive').disabled=Boolean(u.out);
  $('launch').hidden=phase!=='countdown';$('launch').lastElementChild.textContent=Math.ceil(remaining/HZ);
  $('cue').textContent=u.out?`Back to berth · ${((u.out-world.tick)/HZ).toFixed(1)}s`:world.tick<cueEnd?cue:u.dive?'Refilling on blue paint':u.firing&&u.ink<6?'Low ink · release or refill':'';
  world.units.forEach((a,i)=>{
    const p=view.project(a.x,1.61,a.z),x=50+p.x*50,y=50-p.y*50,el=plates[i];
    el.hidden=Boolean(a.out)||x<3||x>97||y<6||y>94;el.style.left=`${x}%`;el.style.top=`${y}%`;
    el.lastElementChild.firstChild.style.width=`${a.hp}%`;el.toggleAttribute('data-hit',Boolean(a.hit&&world.tick-a.hit<8));
  });
  app.dataset.tick=world.tick;app.dataset.x=u.x.toFixed(3);app.dataset.z=u.z.toFixed(3);app.dataset.round=round;
}
function schedule(){if(!raf&&['countdown','playing'].includes(phase))raf=requestAnimationFrame(frame);}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(95,now-prev));prev=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;
    if(phase==='countdown'){if(--remaining===0){announce('Coat the deck',46);change('playing');return;}continue;}
    const u=world.units[0],from=[u.x,u.z],gait=u.gait,intent=input.sample();
    stepSea(world,[intent,...world.units.slice(1).map(u=>crewIntent(world,u))]);
    motion={tick:world.tick,from,to:[u.x,u.z],gaitFrom:gait,requested:Boolean(intent.mx||intent.mz)};
    view.bursts(world.events);
    for(const e of world.events){
      if(e.type==='hit'&&(e.source===0||e.target===0))announce(e.target===0?'Tagged · take cover':`Mark landed · ${e.hp}% vital`,world.tick+25);
      if(e.type==='out'){
        if(e.target===0)input.retreat();else announce(`${tags[e.target]} · back to berth`,world.tick+30);
      }
      if(e.type==='return'&&e.target===0)announce('Back in · shielded',world.tick+44);
      if(e.type!=='splat')app.dispatchEvent(new CustomEvent('sea-combat',{detail:e}));
    }
    if(world.result){paint(0);change('results');return;}
  }
  paint(delta/1000);schedule();
}
function pause(){if(['playing','countdown'].includes(phase)){before=phase;change('paused');}}
$('freeze').onclick=pause;
$('proceed').onclick=()=>{
  if(phase==='error'){location.reload();return;}
  if(phase==='paused'&&restored&&!document.hidden){change(before);return;}
  if(phase==='results'){world=seaRound();motion=null;lastVersion=-1;remaining=HZ*3;round++;cueEnd=0;$('tally').replaceChildren();change('countdown');}
};
sheet.addEventListener('cancel',e=>e.preventDefault());window.addEventListener('blur',pause);window.addEventListener('pagehide',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();restored=false;pause();if(phase==='paused')$('detail').textContent='Waiting for graphics to recover.';$('proceed').disabled=phase==='paused'||phase==='results';});
canvas.addEventListener('webglcontextrestored',()=>queueMicrotask(()=>{
  // Three restores its GPU objects during the same event dispatch.
  restored=true;$('proceed').disabled=false;
  if(phase==='paused')$('detail').textContent='The deck and your crew are frozen.';
  paint(0);
}));
try{
  view=seaView(canvas);input=installInput({move:$('move'),aim:$('aim'),dive:$('dive'),canvas,enabled:role=>phase==='playing'&&(!world.units[0].out||role===0),mouseAim:(x,y)=>view.mouseAim(x,y,world.units[0])});
  // Read-only telemetry for browser acceptance and performance sampling.
  app.addEventListener('sea-sample',()=>app.dispatchEvent(new CustomEvent('sea-data',{detail:{...view.metrics(),scores:[...scores],units:world.units.map(u=>({...u,...view.rigState(u.i)})),camera:view.framing(),motion,events:world.events.filter(e=>e.type!=='splat').map(e=>({...e}))}})));
  new ResizeObserver(()=>{input.clear();paint(0);}).observe(canvas);change('countdown');
}catch(error){console.warn('Sea platform graphics unavailable',error.message);phase='error';app.dataset.phase=phase;dialog('Graphics unavailable','Breakwater Run needs WebGL 2.','Retry');}
