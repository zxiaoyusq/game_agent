import {create,step,counts,index,HZ,STEPS,TOTAL} from './rules.js';
import {createBot} from './bot.js';
import {installInput} from './input.js';
import {createView} from './view.js';
import {createTrio,stepTrio,trioCounts,trioSnapshot,TRIO_TOTAL,TEAMS} from './trio.js';
import {createTrioBots} from './trio-bot.js';
import {SLUICE,contested,sluiceAccess} from './sluice.js';
import {consumeLobbyMatch} from './lobby-match.js';
import {trioDebrief,showTrioDebrief,trioUnitName} from './trio-debrief.js';
const $=id=>document.getElementById(id),app=$('app'),field=$('field'),panel=$('panel'),action=$('action'),debrief=$('debrief');
const lobbyMatch=consumeLobbyMatch();
if(lobbyMatch)app.dataset.entry='lobby';
let shownRound=null;
const active=['Training','Countdown','Playing'];
let state='Loading',before,id=0,world=create(id),bot,view,input,raf=0,stamp=0,carry=0,countdown=0,restored=true,displayVersion=-1,displayWorld;
let feedUntil=0,playerFeedUntil=0,audio=null;
let graphicsResume=false,resumeFinger=null,resumeClickId=null;
function lockChime(){
  if(audio?.state!=='running')return;
  // Two short, synthesized ceramic pings; no samples or network requests.
  const start=audio.currentTime;
  [466,622].forEach((hz,i)=>{
    const osc=audio.createOscillator(),gain=audio.createGain(),t=start+i*.075;
    osc.frequency.value=hz;gain.gain.setValueAtTime(.001,t);
    gain.gain.exponentialRampToValueAtTime(.027,t+.012);gain.gain.exponentialRampToValueAtTime(.001,t+.11);
    osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+.12);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  });
}
const unitName=i=>i===0?'You':`${TEAMS[world.cars[i].team-1].mark} ${trioUnitName(world.cars[i].team,i)}`;
function combatNotice(text,ticks,personal=false){
  if(!personal&&world.tick<playerFeedUntil)return;
  $('combatFeed').textContent=text;
  feedUntil=world.tick+ticks;
  if(personal)playerFeedUntil=feedUntil;
}
const canvas=document.createElement('canvas');canvas.setAttribute('aria-label','3D paint arena');field.prepend(canvas);
const lessons=['Move the left stick to drive.','Drag the right stick to aim and spray.','Keep moving on your color and hold Dive (or Shift) to refill.'];
const coarse=matchMedia('(pointer: coarse)');
let keyboard=false;
window.addEventListener('pointerdown',()=>{keyboard=false;delete app.dataset.keyboard;},true);
window.addEventListener('keydown',()=>{keyboard=true;app.dataset.keyboard='';},true);
function modal(title,detail,label){
  $('title').textContent=title;$('description').textContent=detail;action.textContent=label;action.disabled=(!restored&&['Paused','Results'].includes(state))||(state==='Paused'&&document.hidden)||state==='Loading';
  $('summary').hidden=state!=='Results';$('trio').hidden=state!=='Ready';$('modes').hidden=state!=='Results';$('retrain').hidden=state!=='Ready';$('lobby-entry').hidden=state!=='Ready';
  if(!panel.open)panel.showModal();if(!action.disabled)(state==='Ready'?(coarse.matches&&!keyboard?panel.querySelector('a.sea-entry'):$('trio')):action).focus({preventScroll:true});
}
function speak(){
  app.dataset.state=state;$('pause').disabled=!active.includes(state);$('lesson').hidden=state!=='Training';$('count').hidden=state!=='Countdown';
  if(active.includes(state)){if(panel.open)panel.close();if(debrief.open)debrief.close();return;}
  if(state==='Results'&&lobbyMatch&&world.mode==='trio'){
    $('debrief-replay').disabled=!restored;
    if(shownRound!==world.id){
      const data=trioDebrief(world);
      if(data){if(panel.open)panel.close();showTrioDebrief(debrief,data);shownRound=world.id;}
    }
    return;
  }
  if(state==='Loading')modal('Loading…','','Loading…');
  $('panelTag').textContent=state==='Ready'?'SERVICE PONTOON':world.mode==='trio'?'DELTA DOCKS':'SWITCHBACK YARD'; // maritime-replace
  if(state==='Ready')panel.insertBefore(panel.querySelector('a.sea-entry'),$('trio')); // maritime-layer
  if(state==='Ready')modal('Choose a berth','', 'Duel Trial'); // maritime-replace
  if(state==='Error')modal('Graphics unavailable','This arena needs WebGL 2.','Retry');
  if(state==='Paused')modal('Paused',restored?'Take a breather. Your round is frozen.':'Waiting for graphics to recover.','Resume');
  if(state==='Results'){
    const {teal,coral,neutral,label,scores,leaders}=world.result,trio=world.mode==='trio';
    const rows=trio?[...TEAMS.map(t=>[`${t.mark} ${t.name}`,scores[t.id],t.key]),['Unpainted',scores[0],'']]:[['◆ Teal',teal,'teal'],['● Coral',coral,'coral'],['Unpainted',neutral,'']];
    const total=trio?TRIO_TOTAL:TOTAL;
    $('summary').replaceChildren(...rows.map(([name,n,color])=>{const line=document.createElement('p'),value=document.createElement('b');line.className=color;line.append(name,value);value.textContent=`${n} tiles · ${(n/total*100).toFixed(1)}%`;return line;}));
    modal(label,trio&&leaders.length>1?`${leaders.map(t=>TEAMS[t-1].name).join(' / ')} tied for the lead. No overtime.`:'Territory at the final buzzer.','Play Again');
  }
}
const sluiceHUD=$('sluice'),sluiceText=sluiceHUD.querySelector('output');
function showSluice(car,live){
  if(world.mode!=='trio'){
    sluiceHUD.hidden=true;delete app.dataset.sluiceOwner;delete app.dataset.sluiceCharge;delete app.dataset.transit;return;
  }
  const gate=world.sluice,side=car.z<(SLUICE.north+SLUICE.south)/2?0:1,p=SLUICE.mouths[side];
  app.dataset.sluiceOwner=gate.owner;app.dataset.sluiceCharge=gate.charge;
  app.dataset.transit=Number(Boolean(car.transit));
  sluiceHUD.hidden=!live||Boolean(car.outUntil)||(!car.transit&&Math.hypot(car.x-p.x,car.z-p.z)>3.15);
  if(sluiceHUD.hidden)return;
  sluiceHUD.dataset.owner=gate.owner;
  const prefix=contested(gate,world.tick)?'Contested · ':'';
  const team=TEAMS[gate.team-1]?.name;
  const text=prefix+(car.transit?(car.transit.returning?'Returning to intake':'Underway · hold Dive'):gate.owner?(gate.owner!==car.team?`${team} lock · spray intake`:sluiceAccess(world,car.team,side)?'Teal open · move + hold Dive':'Teal lock · ink this intake'):(gate.charge?`${team} ${gate.charge}/${SLUICE.capacity}`:'Closed · spray ring'));
  if(sluiceText.value!==text)sluiceText.value=text;
}
function update(dt){
  const car=world.cars[0],live=state==='Playing'||state==='Training',own=world.cells[index(car.x,car.z)]===car.team;
  if(displayWorld!==world||displayVersion!==world.version||state==='Training'){
    const [,teal,coral,amber]=world.mode==='trio'?trioCounts(world.cells):counts(world.cells);
    $('teal').textContent=world.training?'–':teal;$('coral').textContent=world.training?'–':coral;$('amber').textContent=amber??'';
    if(lobbyMatch&&world.mode==='trio')for(const t of TEAMS){
      const crew=world.cars.filter(car=>car.team===t.id).length;
      $(`${t.key}Crew`).textContent=`${crew} crew`;
      $(`${t.key}Crew`).hidden=false;
    }
    displayWorld=world;displayVersion=world.version;
    if(world.training)$('lessonText').textContent=lessons[world.lesson]??'';
  }
  const sec=Math.max(0,Math.ceil(((world.limit??STEPS)-(world.training?0:world.tick))/HZ));$('clock').textContent=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;
  $('clock').toggleAttribute('data-urgent',sec<=15);
  $('ink').value=car.ink;const dive=$('dive');dive.disabled=!live||Boolean(car.outUntil);
  dive.toggleAttribute('data-ready',live&&own);dive.toggleAttribute('data-active',live&&car.dive);
  $('mode').textContent=!live?'':car.dive?'Diving':car.low?'Low Ink':own?'Dive ready':dive.hasAttribute('data-held')?'Find Teal':'';
  const trio=world.mode==='trio',traction=$('traction'),coated=car.traction<100,value=trio?(car.outUntil?`Return in ${((car.outUntil-world.tick)/HZ).toFixed(1)}s`:car.shieldUntil?'Shielded':`${car.integrity}%`):`${car.traction}%`;
  traction.firstElementChild.textContent=trio?'Hull':'Traction';
  $('combatFeed').hidden=!trio||!live||world.tick>=feedUntil;
  showSluice(car,live||state==='Countdown');
  app.dataset.integrity=car.integrity??'';app.dataset.out=car.outUntil??0;app.dataset.shield=car.shieldUntil??0;
  traction.hidden=!['Playing','Countdown'].includes(state);traction.toggleAttribute('data-coated',coated);
  if($('tractionValue').value!==value)$('tractionValue').value=value;
  $('coated').hidden=!coated;
  if(state==='Countdown')$('count').textContent=Math.ceil(countdown/HZ);
  app.dataset.x=car.x.toFixed(4);app.dataset.z=car.z.toFixed(4);app.dataset.tick=world.tick;
  if(view&&restored)view.draw(world,dt);
}
function schedule(){if(!raf&&active.includes(state))raf=requestAnimationFrame(frame);}
function transition(next){
  graphicsResume=false;resumeFinger=null;
  input?.clear();for(const car of world.cars){car.dive=false;car.shot=false;car.low=false;}if(raf)cancelAnimationFrame(raf);raf=0;stamp=performance.now();carry=0;state=next;world.paused=next==='Paused';speak();update(0);schedule();
}
function reportTrio(){app.dispatchEvent(new CustomEvent('chroma-round',{detail:trioSnapshot(world)}));}
function setArena(trio){
  const name=trio?'Delta Docks':'Switchback Yard';app.dataset.match=trio?'trio':'duel';
  $('arenaName').textContent=` / ${name.toUpperCase()}`;$('amberScore').hidden=!trio;field.setAttribute('aria-label',`${name} 3D arena`);
}
function newRound(training,trio=world.mode==='trio'){
  input?.clear();feedUntil=playerFeedUntil=0;world=trio?createTrio(++id):create(++id,training);bot=trio?createTrioBots():createBot();
  setArena(trio);countdown=3*HZ;transition(training?'Training':'Countdown');if(trio)reportTrio();
}
function frame(now){
  raf=0;const delta=Math.max(0,Math.min(100,now-stamp));stamp=now;carry+=delta;
  while(carry+1e-6>=1000/HZ){
    carry-=1000/HZ;
    if(state==='Countdown'){if(--countdown===0){transition('Playing');return;}}
    else {
      const trio=world.mode==='trio',intent=input.sample();
      if(trio)stepTrio(world,[intent,...bot.map(driver=>driver(world))],id);else step(world,[intent,world.training?null:bot(world)],id);
      if(trio)for(const event of world.route){
        app.dispatchEvent(new CustomEvent('chroma-route',{detail:event}));
        if(event.captured&&!sluiceHUD.hidden)lockChime();
      }
      if(trio&&world.combat.length){
        for(const event of world.combat){
          app.dispatchEvent(new CustomEvent('chroma-combat',{detail:event}));
          if(event.target===0&&event.type==='out')input.retreat();
        }
        const e=world.combat.find(e=>e.target===0||e.source===0)??world.combat.at(-1);
        combatNotice(e.type==='out'?`${unitName(e.source)} → ${unitName(e.target)} · OUT`:`${unitName(e.target)} · BACK IN`,85,e.target===0||e.source===0);
      }
      for(const car of world.cars)if(car.hit?.tick===world.tick){
        const shooter=world.cars[trio?car.hit.source:2-car.team];
        if(trio&&car===world.cars[0]&&!car.outUntil)combatNotice(`${unitName(car.hit.source)} hit you · ${car.integrity}% hull`,52,true);
        app.dispatchEvent(new CustomEvent('chroma-hit',{detail:{...car.hit,target:car.team,slot:world.cars.indexOf(car),integrity:car.integrity,traction:car.traction,targetX:car.x,targetZ:car.z,sourceX:shooter.x,sourceZ:shooter.z}}));
      }
      if(world.result){transition('Results');if(trio)reportTrio();return;}
      if(trio&&world.tick%6===0)reportTrio();
      if(world.training&&world.lesson===3){newRound(false);return;}
    }
  }
  update(delta/1000);schedule();
}
function pause(){resumeFinger=null;input?.clear();if(active.includes(state)){before=state;transition('Paused');}}
function init(){
  try{view=createView(field,canvas,$('rival'));restored=true;app.dataset.three=view.revision;}
  catch(error){console.warn('WebGL initialization failed',error.message);transition('Error');return;}
  input??=installInput({move:$('move'),aim:$('aim'),dive:$('dive'),canvas,enabled:role=>(state==='Playing'||state==='Training')&&(!world.cars[0].outUntil||role===0),mouseAim:(x,y)=>view.mouseAim(x,y,world.cars[0])});
  if(lobbyMatch)newRound(false,true);
  else {world=createTrio(id);setArena(true);transition('Ready');}
}
function resume(){if(state==='Paused'&&restored&&!document.hidden)transition(before);}
const canTouchResume=()=>graphicsResume&&state==='Paused'&&restored&&panel.open&&!action.disabled&&!document.hidden&&document.hasFocus();
const onAction=e=>action.contains(document.elementFromPoint(e.clientX,e.clientY));
// A restored Duel Resume cannot depend on the browser synthesizing a click.
// Follow one trusted finger, hit-testing even under implicit pointer capture.
window.addEventListener('pointerdown',e=>{
  if(!e.isTrusted)return;
  if(e.pointerId===resumeClickId||e.pointerType==='touch'&&e.isPrimary)resumeClickId=null;
  if(e.pointerType!=='touch')return;
  resumeFinger=e.isPrimary&&e.button===0&&canTouchResume()&&action.contains(e.target)&&onAction(e)?e.pointerId:null;
},true);
window.addEventListener('pointermove',e=>{if(e.pointerId===resumeFinger&&!onAction(e))resumeFinger=null;},true);
for(const type of ['pointercancel','lostpointercapture'])window.addEventListener(type,e=>{if(e.pointerId===resumeFinger)resumeFinger=null;},true);
action.addEventListener('blur',()=>{resumeFinger=null;});
window.addEventListener('pointerup',e=>{
  if(e.pointerId!==resumeFinger)return;
  resumeFinger=null;
  if(!e.isTrusted||e.pointerType!=='touch'||!e.isPrimary||!canTouchResume()||!onAction(e))return;
  resumeClickId=e.pointerId;resume();
},true);
window.addEventListener('click',e=>{
  const touch=e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents;
  const handled=resumeClickId!==null&&(e.pointerId===resumeClickId||(e.pointerId==null&&touch));
  if(!handled&&!(touch&&graphicsResume&&action.contains(e.target)))return;
  e.preventDefault();e.stopImmediatePropagation();
},true);
action.addEventListener('click',()=>{
  if(state==='Error')init();else if(state==='Ready')newRound(true,false);else if(state==='Results')newRound(false);else resume();
});
function enableAudio(){
  if(window.AudioContext){try{audio??=new AudioContext();audio.resume().catch(()=>{});}catch{/* Visual cues remain available. */}}
}
$('trio').addEventListener('click',()=>{if(state==='Ready'){enableAudio();newRound(false,true);}});
if(lobbyMatch){
  // The click on the other document doesn't transfer transient audio activation.
  const unlock=e=>{
    if(!e.isTrusted)return;
    enableAudio();
    window.removeEventListener('pointerup',unlock);window.removeEventListener('keydown',unlock);
  };
  window.addEventListener('pointerup',unlock);window.addEventListener('keydown',unlock);
}
$('debrief-replay').addEventListener('click',()=>{if(lobbyMatch&&state==='Results'&&debrief.open&&restored){enableAudio();newRound(false,true);}});
debrief.addEventListener('cancel',e=>e.preventDefault());
$('modes').addEventListener('click',()=>{if(state==='Results'){world=createTrio(++id);bot=null;setArena(true);transition('Ready');}});
$('skip').addEventListener('click',()=>{if(state==='Training')newRound(false);});$('pause').addEventListener('click',pause);
panel.addEventListener('cancel',e=>e.preventDefault());
window.addEventListener('blur',pause);window.addEventListener('pagehide',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();if(state==='Paused')speak();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();graphicsResume=false;restored=false;pause();if(['Paused','Results'].includes(state))speak();});
canvas.addEventListener('webglcontextrestored',()=>queueMicrotask(()=>{
  graphicsResume=!restored&&state==='Paused'&&world.mode!=='trio';
  restored=true;if(['Paused','Results'].includes(state))speak();update(0);
}));
const resize=()=>{input?.clear();if(!active.includes(state))update(0);};
new ResizeObserver(resize).observe(field);window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
speak();requestAnimationFrame(init);
