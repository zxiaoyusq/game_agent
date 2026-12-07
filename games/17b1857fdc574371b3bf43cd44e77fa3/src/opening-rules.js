import {CELL,COLS,ROWS,center,makeSurface,seaRound,stepSea,tile,walkable} from './sea-rules.js';
import {beginAdvanced,rigAdvanced,stepAdvanced} from './r2-rules.js';

// The low clearance hood spans a narrow, ink-fed maintenance slot.
const deck=[[3.8,3,8.2,6],[3.25,6,8.75,16.42]],cover=[[3.25,8.25,5.35,9.45],[6.65,8.25,8.75,9.45],[7.24,6.75,8.28,7.85]];
const surface=makeSurface(deck,cover),hood=[5.35,8.25,6.65,9.45];
const under=(x,z)=>x>=hood[0]&&x<hood[2]&&z>=hood[1]&&z<hood[3];
const dry=(x,z)=>surface(x,z)&&!under(x,z);
export const pontoon={deck,cover,surface,training:true,hood};
export const MOVE_DISTANCE=.73;
export const BEACON_CAPACITY=3;
export function openingRound({advanced=false}={}){
  const [blue,red]=seaRound().units;
  Object.assign(blue,{x:6,z:14.4});
  Object.assign(red,{x:5.64,z:10.65});
  const cells=Int8Array.from({length:COLS*ROWS},(_,i)=>surface(...center(i))?0:-1);
  const world={...pontoon,surface:dry,cells,units:[blue],reserve:red,beacon:{x:6,z:4.75,radius:.61,charge:0},entry:null,tick:0,version:0,events:[],stage:'move',distance:0,checkpoints:{}};
  if(advanced)rigAdvanced(world,pontoon);
  return world;
}
export function stepOpening(world,intent){
  if(world.advanced&&world.checkpoints.hit)return stepAdvanced(world,intent);
  if(world.stage==='complete')return;
  const u=world.units[0],{x,z}=u,was=world.stage;
  const hold=Boolean(was!=='move'&&intent.hold&&(intent.ax||intent.az));
  const dive=was==='dive'&&intent.dive&&!hold&&world.cells[tile(x,z)]===u.team;
  // Losing ink or letting go before clearing the hood returns to the last safe lip.
  if(world.entry&&!dive){Object.assign(u,world.entry);world.entry=null;}
  const from={x:u.x,z:u.z};
  world.surface=dive?(px,pz)=>surface(px,pz)&&(!under(px,pz)||world.cells[tile(px,pz)]===u.team):dry;
  if(world.checkpoints.hit&&world.tick>=world.checkpoints.hit.tick+12)world.reserve.out=world.tick+1;
  stepSea(world,[{...intent,hold,dive}]);
  if(was==='move'&&(intent.mx||intent.mz)){
    world.distance+=Math.hypot(u.x-x,u.z-z);
    if(world.distance>=MOVE_DISTANCE){
      world.stage='spray';world.checkpoints.move={tick:world.tick,x:u.x,z:u.z,distance:world.distance};
      world.units.push(world.reserve);
    }
  }
  if(dive&&!walkable(u.x,u.z,dry)){
    world.entry??=from;
    if(!world.checkpoints.enter){const e={type:'dive-enter',tick:world.tick,x:u.x,z:u.z};world.checkpoints.enter=e;world.events.push(e);}
  }
  if(world.entry&&walkable(u.x,u.z,dry)){
    world.entry=null;
    if(u.z<hood[1]){
      const exit={type:'dive-exit',tick:world.tick,x:u.x,z:u.z};
      world.checkpoints.exit=exit;world.events.push(exit);
      world.stage='beacon';world.receiver=world.beacon;u.dive=false;
    }
  }
  for(const e of world.events){
    if(e.source!==0)continue;
    if(e.type==='spray'&&!world.checkpoints.spray){world.stage='practice';world.checkpoints.spray={...e,ink:u.ink,paintVersion:world.version};}
    if(e.type==='hit'&&!world.checkpoints.hit){
      if(world.advanced){beginAdvanced(world,e);continue;}
      world.stage='dive';world.checkpoints.hit={...e};
      // Prime every column that overlaps the physical opening, including
      // edge cells sampled by the unchanged collision footprint. Cover still
      // clips both movement and the visible ink within the hood's depth.
      world.primer=[];
      for(let i=0;i<world.cells.length;i++){
        const [px,pz]=center(i);
        if(px+CELL/2<=hood[0]||px-CELL/2>=hood[2]||pz<7.5||pz>=11.5)continue;
        world.primer.push(i);
        // A boundary tile can have its center in cover but still overlap the slit.
        if(world.cells[i]<=0)world.cells[i]=u.team;
      }
      world.version++; // The primer can become visible over already blue cells.
    }
    if(e.type==='receiver'&&was==='beacon'){
      const charge=++world.beacon.charge;(world.checkpoints.beacon??=[]).push({...e,charge});
      if(charge===BEACON_CAPACITY){world.stage='complete';u.firing=u.moving=u.dive=false;}
    }
  }
}
