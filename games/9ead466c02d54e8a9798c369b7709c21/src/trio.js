import {W,H,C,HZ,center,index,clear,targets,contact,idle,TRACTION} from './rules.js';

export const TEAMS=Object.freeze([
  Object.freeze({id:1,key:'teal',name:'Teal',mark:'◆',color:0x16ad9e,light:0x81ffe3}),
  Object.freeze({id:2,key:'coral',name:'Coral',mark:'●',color:0xec6c59,light:0xffaf94}),
  Object.freeze({id:3,key:'amber',name:'Amber',mark:'▲',color:0xe9a32d,light:0xffd87d}),
]);
export const TRIO_SECONDS=174;
// A triangular layout: two offset baffles and a central splitter, with open outer lanes.
export const TRIO_WALLS=[[4,5.5,6,6.5],[2,8,3,9.5],[7,8,8,9.5]];
export const DOCK_SPAWNS=[[9,24],[4,5],[15,5]].map(([x,z])=>[(x+.5)*C,(z+.5)*C]);
export const COMBAT=Object.freeze({damage:25,recoverAfter:45,recoverPerTick:2,outTicks:66,shieldTicks:30});
const zones=[[9,24],[4,5],[15,5]];
const offsets=[[0,0],[-1,-1],[1,-1]];
const terrain=Array.from({length:W*H},(_,i)=>{const [x,z]=center(i);return TRIO_WALLS.some(([a,b,c,d])=>x>a&&x<c&&z>b&&z<d)?-1:0;});
export const TRIO_TOTAL=terrain.filter(c=>c>=0).length;
export function createTrio(id,seconds=TRIO_SECONDS){
  if(!Number.isSafeInteger(seconds)||seconds<1||seconds>3600)throw new RangeError('Trio round must be 1–3600 whole seconds');
  const cells=terrain.slice(),cars=[];
  zones.forEach(([col,row],t)=>{
    const team=t+1;
    for(let z=row-1;z<=row+1;z++)for(let x=col-1;x<=col+1;x++)cells[z*W+x]=team;
    for(const [dx,dz] of offsets){
      const x=(col+dx+.5)*C,z=(row+(t? -dz:dz)+.5)*C;
      const face=Math.atan2(5-x,7-z);
      cars.push({x,z,face,home:[x,z,face],team,ink:100,traction:100,integrity:100,outUntil:0,shieldUntil:0,hit:null,next:0,dive:false,shot:false,low:false});
    }
  });
  return {id,mode:'trio',cells,cars,tick:0,version:0,limit:seconds*HZ,result:null,paused:false,
    combat:[],stats:cars.map(()=>({distance:0,pulses:0,dives:0,painted:0,stolen:0,hits:0,outs:0,returns:0,knockouts:0})),
    transfers:Array.from({length:4},()=>[0,0,0,0]),contested:0};
}
export function trioCounts(cells){const out=[0,0,0,0];for(const c of cells)if(c>=0)out[c]++;return out;}
const unit=(x,z)=>{const n=Math.hypot(x,z);return n>0&&Number.isFinite(n)?[x/n,z/n]:[0,0];};
export function stepTrio(s,intents,id=s.id){
  if(s.result||s.paused||id!==s.id)return;
  const tick=s.tick+1;s.combat=[];
  const aims=s.cars.map((car,i)=>{
    if(car.outUntil){
      if(tick>=car.outUntil){
        [car.x,car.z,car.face]=car.home;
        Object.assign(car,{ink:100,traction:100,integrity:100,outUntil:0,shieldUntil:tick+COMBAT.shieldTicks,hit:null,next:0});
        s.stats[i].returns++;s.combat.push({type:'return',tick,target:i});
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
    if(clear(x+u*speed,z,.2,TRIO_WALLS))car.x+=u*speed;
    if(clear(car.x,z+v*speed,.2,TRIO_WALLS))car.z+=v*speed;
    s.stats[i].distance+=Math.hypot(car.x-x,car.z-z);
    if(car.dive)s.stats[i].dives++;
    if(aim)car.face=Math.atan2(a,b);else if(moving)car.face=Math.atan2(u,v);
    return aim?[a,b]:null;
  });
  // One claim per team per tile; lowest same-team slot gets telemetry credit only.
  // Hits are independent of ground and capped at one application per victim per tick.
  const claims=new Map(),hits=[];
  s.cars.forEach((car,i)=>{
    const aim=aims[i];
    if(car.outUntil||car.shieldUntil===tick+COMBAT.shieldTicks)return;
    if(!aim||car.ink<5||s.tick<car.next){car.ink=Math.min(100,car.ink+(car.dive?32:8)/HZ);return;}
    const [a,b]=aim,bit=1<<car.team;
    car.shot=true;car.next=s.tick+4;car.ink-=5;s.stats[i].pulses++;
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
      car.outUntil=tick+COMBAT.outTicks;car.dive=car.low=false;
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
    cars:s.cars.map(({x,z,team,ink,traction,next,dive,shot,integrity,outUntil,shieldUntil})=>({x,z,team,ink,traction,next,dive,shot,integrity,outUntil,shieldUntil})),
    stats:s.stats.map(m=>({...m})),transfers:s.transfers.map(row=>row.slice()),contested:s.contested,result:s.result};
}
