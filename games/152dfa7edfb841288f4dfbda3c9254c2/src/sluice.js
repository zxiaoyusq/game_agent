import {index,contact} from './rules.js';

// Twin intakes feed a single submerged, north–south culvert under the splitter.
const point=(x,z)=>Object.freeze({x,z,tile:index(x,z)});
export const SLUICE=Object.freeze({
  west:4.5,east:5.5,north:9.5,south:11.5,
  mouths:Object.freeze([point(4.75,9.25),point(4.75,11.75)]),
  capacity:6,signalTicks:38,clearance:.2,
});
export const createSluice=()=>({owner:0,team:0,charge:0,signalUntil:0,contests:0});
export const contested=(gate,tick)=>tick<gate.signalUntil;
export const intakeHit=(car,a,b,walls)=>SLUICE.mouths.some(p=>contact(car,p,a,b,walls));

// Each crew contributes at most one pressure pulse per tick, from either intake.
export function flow(gate,mask,tick){
  if(!mask)return;
  if(mask&(mask-1)){gate.signalUntil=tick+SLUICE.signalTicks;gate.contests++;return;}
  const team=Math.log2(mask);
  if(gate.team&&gate.team!==team){
    gate.signalUntil=tick+SLUICE.signalTicks;gate.contests++;
    if(!--gate.charge){gate.owner=gate.team=0;}
  }else{
    gate.team=team;
    if(gate.charge<SLUICE.capacity&&++gate.charge===SLUICE.capacity){gate.owner=team;gate.signalUntil=0;}
  }
}
export const ownsMouth=(s,team,side)=>s.cells[SLUICE.mouths[side].tile]===team;
export const sluiceAccess=(s,team,side)=>s.sluice.owner===team&&ownsMouth(s,team,side);

// Admit only on collision with the splitter, inside the marked throat. The
// static wall still blocks all normal movement and all surface spray. Culvert
// transit is longitudinal and submerged; a lost lease reverses to the same
// clear mouth rather than turning a moving hull into a wall overlap.
export function trySluice(s,car,dz){
  const {x,z,team}=car,{west,east,north,south,clearance}=SLUICE;
  if(x<west+clearance||x>east-clearance||Math.abs(dz)<=.01)return false;
  const side=dz>0?0:1;
  if(side===0?z>north-clearance+1e-8:z<south+clearance-1e-8)return false;
  if(!sluiceAccess(s,team,side)||s.cells[index(x,z)]!==team)return false;
  car.transit={side,returning:false};return true;
}
export function advanceSluice(s,car,dive,dz,speed){
  const t=car.transit,sign=t.side===0?1:-1;
  if(!dive||dz*sign<=.01||!sluiceAccess(s,car.team,t.side))t.returning=true;
  const end=SLUICE.mouths[t.returning?t.side:1-t.side].z,delta=end-car.z;
  car.z+=Math.sign(delta)*Math.min(Math.abs(delta),speed);
  car.dive=true;car.face=(t.returning?-sign:sign)>0?0:Math.PI;
  if(Math.abs(delta)<=speed){car.transit=null;return t.returning?'eject':'exit';}
  return null;
}