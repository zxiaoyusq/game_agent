import {center,COLS,ROWS,makeSurface,stepSea,tile,walkable} from './sea-rules.js';

// North extension joins the original launch deck at z=3. All collision rectangles
// are also consumed by the renderer; water outside the corridor is not a bypass.
export const annex=[[4.72,1.76,7.28,3],[4.24,.24,7.76,1.76]];
export const shutter=[3.8,3.45,8.2,3.73];
export const stations=[
  {id:'west',label:'1 · Port',x:4.6,z:5.23,radius:.49,capacity:2},
  {id:'east',label:'2 · Starboard',x:7.43,z:5.03,radius:.49,capacity:2},
  {id:'relay',label:'3 · Relay',x:6.2,z:1.02,radius:.52,capacity:2}
];
const inBox=(x,z,[l,t,r,b])=>x>=l&&x<r&&z>=t&&z<b;
export function rigAdvanced(world,pontoon){
  const deck=[...pontoon.deck,...annex],ground=makeSurface(deck,pontoon.cover);
  world.cells=Int8Array.from({length:COLS*ROWS},(_,i)=>ground(...center(i))?0:-1);
  world.advanced={stations:stations.map(s=>({...s,charge:0})),hits:0,defeats:0,gateOpen:false,crossed:false,reward:null};
  world.layout={deck,ground,hood:pontoon.hood};
}

// Match rays are lateral to the right shoulder. Solve for that fixed offset
// for the sparring rival's return fire, without changing player aim.
function rivalIntent(world,u,v){
  const age=world.tick-world.checkpoints.hit.tick;
  if(age<72||v.out)return {};
  const cycle=(age-72)%42;
  const dx=u.x-v.x,dz=u.z-v.z,n=Math.hypot(dx,dz);
  const a=Math.atan2(dx,dz)-Math.asin(Math.min(.99,.36/Math.max(n,.01)));
  world.advanced.warning=n<5.4&&cycle<24;
  return {ax:Math.sin(a),az:Math.cos(a),hold:n<5.4&&cycle>=24&&cycle<=29};
}

export function beginAdvanced(world,hit){
  world.stage='combat';world.advanced.hits=1;
  // Preserve the first impact and any already emitted pulses. No primer or
  // synthetic paint is added to the player's route.
  world.checkpoints.hit={...hit};
}
export function stepAdvanced(world,intent){
  const a=world.advanced,u=world.units[0],v=world.reserve,was=world.stage;
  if(was==='complete'||was==='failed')return;
  const {ground,hood}=world.layout;
  const covered=(x,z)=>inBox(x,z,hood);
  const shaft=(x,z)=>ground(x,z)&&!covered(x,z);
  const hold=Boolean(intent.hold&&(intent.ax||intent.az));
  const own=(x,z)=>world.cells[tile(x,z)]===u.team;
  const dive=was==='dive'&&intent.dive&&!hold&&own(u.x,u.z);
  let ejected=false;
  if(world.entry&&!dive){Object.assign(u,world.entry);world.entry=null;ejected=true;}
  const from={x:u.x,z:u.z};
  const gateFree=(x,z)=>a.gateOpen||!inBox(x,z,shutter);
  // Shot rays can get under the grate and reach the paint gutter. The player's
  // footprint still requires low posture, plus owned ink at the centreline.
  world.surface=(x,z)=>gateFree(x,z)&&(shaft(x,z)||dive&&ground(x,z)&&covered(x,z));
  world.shotSurface=(x,z)=>gateFree(x,z)&&ground(x,z)&&(was!=='combat'||!covered(x,z));
  world.moveConstraint=(x,z)=>was==='dive'?walkable(x,z,shaft)||dive&&own(x,z):
    was!=='calibrate'||a.stations.every(s=>Math.hypot(x-s.x,z-s.z)>=.59);
  world.paintGutter=was==='dive'?hood:null;
  world.receivers=was==='calibrate'?a.stations.filter(s=>s.id==='relay'?a.crossed:true):null;
  a.warning=false;
  stepSea(world,[{...intent,hold,dive},was==='combat'?rivalIntent(world,u,v):{}]);
  const emit=(type,fields={})=>{const e={type,tick:world.tick,...fields};world.events.push(e);return e;};
  if(ejected)emit('dive-release',{...from});
  if(was==='dive'&&dive&&!walkable(u.x,u.z,shaft)){
    if(!world.entry){world.entry=from;world.checkpoints.enter=emit('dive-enter',{x:u.x,z:u.z});}
  }
  if(world.entry&&walkable(u.x,u.z,shaft)){
    world.entry=null;
    if(u.z<hood[1]){
      world.checkpoints.exit=emit('dive-exit',{x:u.x,z:u.z});world.stage='calibrate';u.dive=false;
    }
  }
  if(was==='calibrate'&&a.gateOpen&&!a.crossed&&u.z<2.84){
    a.crossed=true;world.checkpoints.transit=emit('gate-cross',{x:u.x,z:u.z});
  }
  for(const e of [...world.events]){
    if(e.type==='hit'&&e.source===0&&e.target===v.i){
      a.hits++;
      if(e.hp===0&&a.defeats===0){a.defeats++;world.checkpoints.defeat=emit('practice-defeat',{target:v.i,hits:a.hits});world.stage='dive';}
    }
    if(e.type==='receiver'&&e.source===0&&e.team===u.team){
      const s=a.stations.find(s=>s.id===e.receiver);
      if(!s||s.charge>=s.capacity)continue;
      s.charge++;
      emit('node-charge',{id:s.id,charge:s.charge,source:0});
      if(s.id!=='relay'&&!a.gateOpen&&a.stations.slice(0,2).every(s=>s.charge===s.capacity)){
        a.gateOpen=true;world.checkpoints.gate=emit('gate-open');
      }
      if(s.id==='relay'&&s.charge===s.capacity){
        a.reward='Tide Service Pin';world.stage='complete';world.checkpoints.finish=emit('training-complete',{reward:a.reward});
      }
    }
  }
  if(u.out){world.stage='failed';world.checkpoints.failure=emit('training-failed');}
  if(world.stage==='failed'||world.stage==='complete')u.firing=u.moving=u.dive=false;
}
