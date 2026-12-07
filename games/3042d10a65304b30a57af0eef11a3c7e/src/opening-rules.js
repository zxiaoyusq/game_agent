import {COLS,ROWS,center,makeSurface,seaRound,stepSea} from './sea-rules.js';

// An independent practice pontoon; collision, ink and scenery share its footprint.
const deck=[[3.8,3,8.2,6],[3.25,6,8.75,16]],cover=[[3.72,8.22,4.74,9.26],[7.24,7,8.28,8.28]];
export const pontoon={deck,cover,surface:makeSurface(deck,cover),training:true};
export const MOVE_DISTANCE=.73;
export function openingRound(){
  const [blue,red]=seaRound().units;
  Object.assign(blue,{x:6,z:14.4});
  Object.assign(red,{x:5.64,z:10.65});
  const cells=Int8Array.from({length:COLS*ROWS},(_,i)=>pontoon.surface(...center(i))?0:-1);
  return {...pontoon,cells,units:[blue],reserve:red,tick:0,version:0,events:[],stage:'move',distance:0,checkpoints:{}};
}
export function stepOpening(world,intent){
  const u=world.units[0],{x,z}=u,was=world.stage;
  // The first prompt cannot be bypassed by shooting; diving is not taught here.
  stepSea(world,[{...intent,hold:was!=='move'&&intent.hold,dive:false}]);
  if(was==='move'&&(intent.mx||intent.mz)){
    world.distance+=Math.hypot(u.x-x,u.z-z);
    if(world.distance>=MOVE_DISTANCE){
      world.stage='spray';world.checkpoints.move={tick:world.tick,x:u.x,z:u.z,distance:world.distance};
      world.units.push(world.reserve);
    }
  }
  for(const e of world.events){
    if(e.source!==0)continue;
    if(e.type==='spray'&&!world.checkpoints.spray){world.stage='practice';world.checkpoints.spray={...e,ink:u.ink,paintVersion:world.version};}
    if(e.type==='hit'&&!world.checkpoints.hit){world.stage='marked';world.checkpoints.hit={...e};}
  }
}
