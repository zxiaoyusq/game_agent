import {W,C,HZ,index,targets,contact,idle,TRACTION} from './rules.js';
import {BERTHS,PUMP,TERRAIN,TRIO_WALLS,canTravel} from './trio-map.js';
import {SLUICE,createSluice,contested,intakeHit,flow,trySluice,advanceSluice} from './sluice.js';
export {DOCK_SPAWNS,TRIO_WALLS} from './trio-map.js';

export const TEAMS=Object.freeze([
  Object.freeze({id:1,key:'teal',name:'Teal',mark:'◆',color:0x16ad9e,light:0x81ffe3}),
  Object.freeze({id:2,key:'coral',name:'Coral',mark:'●',color:0xec6c59,light:0xffaf94}),
  Object.freeze({id:3,key:'amber',name:'Amber',mark:'▲',color:0xe9a32d,light:0xffd87d}),
]);
export const TRIO_SECONDS=174;
export const COMBAT=Object.freeze({damage:25,recoverAfter:45,recoverPerTick:2,outTicks:66,shieldTicks:30});
const offsets=[[0,0],[-1,-1],[1,-1]];
export const TRIO_TOTAL=TERRAIN.filter(c=>c>=0).length;
export function createTrio(id,seconds=TRIO_SECONDS){
  if(!Number.isSafeInteger(seconds)||seconds<1||seconds>3600)throw new RangeError('Trio round must be 1–3600 whole seconds');
  const cells=TERRAIN.slice(),cars=[];
  BERTHS.forEach(([col,row],t)=>{
    const team=t+1;
    for(let z=row-1;z<=row+1;z++)for(let x=col-1;x<=col+1;x++)cells[z*W+x]=team;
    for(const [dx,dz] of offsets){
      const x=(col+dx+.5)*C,z=(row+(t? -dz:dz)+.5)*C;
      const face=Math.atan2(PUMP[0]-x,PUMP[1]-z);
      cars.push({x,z,face,home:[x,z,face],team,ink:100,traction:100,integrity:100,outUntil:0,shieldUntil:0,hit:null,next:0,dive:false,shot:false,low:false});
    }
  });
  return {id,mode:'trio',cells,cars,tick:0,version:0,limit:seconds*HZ,result:null,paused:false,
    sluice:createSluice(),route:[],combat:[],stats:cars.map(()=>({distance:0,pulses:0,dives:0,painted:0,stolen:0,hits:0,outs:0,returns:0,knockouts:0})),
    transfers:Array.from({length:4},()=>[0,0,0,0]),contested:0};
}
export function trioCounts(cells){const out=[0,0,0,0];for(const c of cells)if(c>=0)out[c]++;return out;}
const unit=(x,z)=>{const n=Math.hypot(x,z);return n>0&&Number.isFinite(n)?[x/n,z/n]:[0,0];};
const speedForTransit=car=>4.2*(1-TRACTION.maxSlow*(1-car.traction/100))/HZ;
export function stepTrio(s,intents,id=s.id){
  if(s.result||s.paused||id!==s.id)return;
  const tick=s.tick+1;s.combat=[];s.route=[];
  const aims=s.cars.map((car,i)=>{
    if(car.outUntil){
      if(tick>=car.outUntil){
        [car.x,car.z,car.face]=car.home;
        Object.assign(car,{ink:100,traction:100,integrity:100,outUntil:0,shieldUntil:tick+COMBAT.shieldTicks,hit:null,next:0});
        s.stats[i].returns++;s.combat.push({type:'return',tick,target:i,integrity:car.integrity});
      }
      return null;
    }
    if(tick>=car.shieldUntil)car.shieldUntil=0;
    if(car.hit&&tick-car.hit.tick>COMBAT.recoverAfter)car.integrity=Math.min(100,car.integrity+COMBAT.recoverPerTick);
    const {mx,mz,ax,az,hold,dive}=intents[i]??idle;
    const [u,v]=unit(mx,mz),[a,b]=unit(ax,az),moving=Boolean(u||v),aim=Boolean(hold&&(a||b));
    car.dive=Boolean(moving&&dive&&!aim&&s.cells[index(car.x,car.z)]===car.team);
    car.shot=false;car.low=aim&&car.ink<5;
    if(car.hit&&tick-car.hit.tick>TRACTION.delay)car.traction=Math.min(100,car.traction+TRACTION.recovery);
    const speed=(car.dive?4.2:2.8)*(1-TRACTION.maxSlow*(1-car.traction/100))/HZ,x=car.x,z=car.z;
    if(car.transit){
      const type=advanceSluice(s,car,moving&&dive&&!aim,v,speedForTransit(car));
      if(type)s.route.push({type,tick,slot:i,x:car.x,z:car.z});
      s.stats[i].distance+=Math.abs(car.z-z);s.stats[i].dives++;
      return null;
    }
    if(canTravel(x+u*speed,z))car.x+=u*speed;
    if(canTravel(car.x,z+v*speed))car.z+=v*speed;
    else if(car.dive&&trySluice(s,car,v)){
      advanceSluice(s,car,true,v,speedForTransit(car));s.route.push({type:'enter',tick,slot:i});
    }
    s.stats[i].distance+=Math.hypot(car.x-x,car.z-z);
    if(car.dive)s.stats[i].dives++;
    if(aim)car.face=Math.atan2(a,b);else if(moving)car.face=Math.atan2(u,v);
    return aim?[a,b]:null;
  });
  // One claim per team per tile; lowest same-team slot gets telemetry credit only.
  // Hits are independent of ground and capped at one application per victim per tick.
  const claims=new Map(),hits=[],pressureSlots=[];let pressure=0;
  s.cars.forEach((car,i)=>{
    const aim=aims[i];
    if(car.outUntil||car.shieldUntil===tick+COMBAT.shieldTicks)return;
    if(!aim||car.ink<5||s.tick<car.next){car.ink=Math.min(100,car.ink+(car.dive?32:8)/HZ);return;}
    const [a,b]=aim,bit=1<<car.team;
    car.shot=true;car.next=s.tick+4;car.ink-=5;s.stats[i].pulses++;
    if(intakeHit(car,a,b,TRIO_WALLS)){pressure|=bit;pressureSlots.push(i);}
    for(const tile of targets(s.cells,car.x,car.z,a,b,TRIO_WALLS)){
      const prior=claims.get(tile);
      if(prior)prior.mask|=bit;else claims.set(tile,{mask:bit,source:i});
    }
    s.cars.forEach((rival,j)=>{
      if(rival.team===car.team||rival.outUntil||rival.shieldUntil)return;
      const spot=contact(car,rival,a,b,TRIO_WALLS);
      if(!spot)return;
      const d=(rival.x-car.x)**2+(rival.z-car.z)**2;
      if(!hits[j]||d<hits[j].d)hits[j]={...spot,team:car.team,source:i,tick,diving:rival.dive,d};
    });
  });
  hits.forEach((hit,i)=>{
    const car=s.cars[i];car.traction=Math.max(0,car.traction-TRACTION.loss);
    car.integrity=Math.max(0,car.integrity-COMBAT.damage);car.hit=hit;s.stats[hit.source].hits++;
    if(!car.integrity){
      if(car.transit)car.z=SLUICE.mouths[car.transit.side].z;
      car.outUntil=tick+COMBAT.outTicks;car.dive=car.low=false;car.transit=null;
      s.stats[i].outs++;s.stats[hit.source].knockouts++;
      s.combat.push({type:'out',tick,target:i,source:hit.source});
    }
  });
  let changed=false;
  for(const [tile,{mask,source}] of claims){
    if(mask&(mask-1)){s.contested++;continue;}
    const team=s.cars[source].team,prior=s.cells[tile];if(prior===team)continue;
    s.cells[tile]=team;s.transfers[prior][team]++;s.stats[source].painted++;
    if(prior)s.stats[source].stolen++;
    changed=true;
  }
  if(changed)s.version++;
  if(pressure){
    const {owner,charge,team,contests}=s.sluice;
    flow(s.sluice,pressure,tick);
    if(owner!==s.sluice.owner||charge!==s.sluice.charge||team!==s.sluice.team||contests!==s.sluice.contests)
      s.route.push({type:'pressure',tick,mask:pressure,sources:pressureSlots,...s.sluice,captured:owner!==s.sluice.owner&&Boolean(s.sluice.owner)});
  }
  s.tick=tick;
  if(tick===s.limit){
    const scores=Object.freeze(trioCounts(s.cells)),best=Math.max(...scores.slice(1));
    const leaders=Object.freeze(TEAMS.filter(t=>scores[t.id]===best).map(t=>t.id));
    const winner=leaders.length===1?leaders[0]:null;
    s.result=Object.freeze({scores,leaders,winner,label:winner===null?'Draw':winner===1?'You Win':`${TEAMS[winner-1].name} Wins`});
  }
}

export function trioSnapshot(s){
  return {id:s.id,tick:s.tick,limit:s.limit,scores:trioCounts(s.cells),
    sluice:{...s.sluice,contested:contested(s.sluice,s.tick),ink:SLUICE.mouths.map(p=>s.cells[p.tile])},
    cars:s.cars.map(({x,z,team,ink,traction,next,dive,shot,integrity,outUntil,shieldUntil,transit})=>({x,z,team,ink,traction,next,dive,shot,integrity,outUntil,shieldUntil,transit:Boolean(transit)})),
    stats:s.stats.map(m=>({...m})),transfers:s.transfers.map(row=>row.slice()),contested:s.contested,result:s.result};
}
