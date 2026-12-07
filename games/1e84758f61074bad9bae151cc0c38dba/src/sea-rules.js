import {HZ, idle} from './rules.js';
export const CELL=.5, COLS=24, ROWS=36, LIMIT=60*HZ;
export const TEAM=['', 'Blue', 'Red'];
export const COLORS=[0,0x1767ef,0xe33750];
// x/z coordinates from the north-west corner. Both ends are deep enough to turn around in.
export const DECK=[[2,0,10,3],[.5,3,11.5,7],[1.5,7,10.5,11],[.5,11,11.5,15],[2,15,10,18]];
export const COVER=[[3,5,4.5,6.5],[7.5,11.5,9,13],[5,8,7,10]];
export const BERTHS=[[4.25,14.25],[7.75,3.75],[8.25,13.75],[3.75,4.25]];
export const MUZZLES=[[.36,.96,.68],[.36,.96,.76]];
const inside=(x,z,[l,t,r,b])=>x>=l&&z>=t&&x<r&&z<b;
export const tile=(x,z)=>x<0||x>=COLS*CELL||z<0||z>=ROWS*CELL?-1:Math.floor(z/CELL)*COLS+Math.floor(x/CELL);
export const center=i=>[(i%COLS+.5)*CELL,(Math.floor(i/COLS)+.5)*CELL];
export const makeSurface=(deck,cover)=>(x,z)=>deck.some(b=>inside(x,z,b))&&!cover.some(b=>inside(x,z,b));
export const surface=makeSurface(DECK,COVER);
const radius=.30, unit=(x,z)=>{const n=Math.hypot(x,z);return n&&Number.isFinite(n)?[x/n,z/n]:[0,0];};
export const walkable=(x,z,ground=surface)=>[[-1,0],[1,0],[0,1],[0,-1],[-.71,-.71],[.71,.71],[-.71,.71],[.71,-.71]].every(([a,b])=>ground(x+a*radius,z+b*radius));
export const muzzle=(car)=>{const [x,y,z]=MUZZLES[car.variant],a=Math.sin(car.aim),b=Math.cos(car.aim);return [car.x+x*b+z*a,y,car.z+z*b-x*a];};
const ALLOWED=Array.from({length:COLS*ROWS},(_,i)=>surface(...center(i))?0:-1);
export const TOTAL=ALLOWED.filter(x=>x===0).length;
export function seaRound(){
  const cells=Int8Array.from(ALLOWED);
  const units=BERTHS.map(([x,z],i)=>{
    const team=i%2+1, face=team===1?Math.PI:0;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const k=tile(x+a*CELL,z+b*CELL);if(cells[k]===0)cells[k]=team;}
    return {i,team,variant:i>=2?1:0,x,z,face,aim:face,gait:0,moving:false,hp:100,ink:100,next:0,out:0,shield:0,dive:false,firing:false,hit:0,shot:0,way:0};
  });
  return {cells,units,tick:0,version:0,events:[],result:null,paused:false};
}
export function seaCounts(cells){const scores=[0,0,0];for(const c of cells)if(c>=0)scores[c]++;return scores;}
const R=5.2;
function fire(world,u,ax,az,writes,ground){
  const [x,y,z]=muzzle(u),tick=world.tick;
  let d=0, victim, receiver;
  const fixture=world.receiver; // Optional fixed spray receiver; ordinary matches have none.
  const gutter=world.paintGutter,gutterPaint=gutter&&u.team===1?new Set():null;
  ground=world.shotSurface??ground;
  for(let ds=.055;ds<=R;ds+=.055){
    const px=x+ax*ds,pz=z+az*ds;
    if(!ground(px,pz))break;
    d=ds;
    victim=world.units.find(v=>v.team!==u.team&&!v.out&&Math.hypot(v.x-px,v.z-pz)<.49);
    if(victim)break;
    if(fixture&&Math.hypot(fixture.x-px,fixture.z-pz)<fixture.radius){receiver=fixture;break;}
    if(world.receivers){receiver=world.receivers.find(s=>Math.hypot(s.x-px,s.z-pz)<s.radius);if(receiver)break;}
    if(gutterPaint&&px>=gutter[0]&&px<gutter[2]&&pz>=gutter[1]-.55&&pz<gutter[3]+1.35){
      // The recessed trough catches the actual stream along its path. Wet
      // neighbouring tiles only where the stream's splash overlaps them.
      for(const offset of [-.48,-.24,0,.24,.48]){const i=tile(px+offset,pz);if(world.cells[i]>=0)gutterPaint.add(i);}
    }
  }
  // Catch nozzle overspray on the near lip when the stream actually enters
  // the trough; otherwise the overhanging nozzle would leave a dry seam.
  if(gutterPaint?.size&&u.x>=gutter[0]&&u.x<gutter[2]&&u.z>=gutter[3]&&u.z<gutter[3]+1.35&&az<-.4){
    for(let pz=u.z;pz>=gutter[3]-.15;pz-=.1){
      for(const offset of [-.24,0,.24]){const i=tile(u.x+offset,pz);if(world.cells[i]>=0)gutterPaint.add(i);}
    }
  }
  const end=[x+ax*d,victim||receiver ? .78 : .025,z+az*d];
  // Only R1's first contact uses flight time. Match and later lesson rules
  // retain their existing instantaneous pulse and receiver semantics.
  const flightTicks=world.training&&world.checkpoints&&!world.checkpoints.hit?Math.max(1,Math.ceil(d*HZ/33)):0;
  world.events.push({type:'spray',source:u.i,team:u.team,from:[x,y,z],end,tick,...(flightTicks?{flightTicks}:{})});
  const contact={u,x,z,ax,az,d,end,victim,receiver,gutterPaint,due:tick+flightTicks};
  if(flightTicks)(world.inFlight??=[]).push(contact);
  else land(world,contact,writes);
}
function land(world,{u,x,z,ax,az,d,end,victim,receiver,gutterPaint},writes){
  const tick=world.tick;
  if(gutterPaint)for(const i of gutterPaint)writes.set(i,(writes.get(i)??0)|(1<<u.team));
  if(d>.07){
    for(const k of [Math.max(.08,d-.75),Math.max(.08,d-.34),d]){
      const px=x+ax*k,pz=z+az*k;
      for(const [dx,dz] of [[0,0],[.25,0],[-.25,0],[0,.25],[0,-.25]]){
        const idx=tile(px+dx,pz+dz);if(world.cells[idx]>=0)writes.set(idx,(writes.get(idx)??0)|(1<<u.team));
      }
      world.events.push({type:'splat',x:px,z:pz,team:u.team,tick});
    }
  }
  if(receiver)world.events.push({type:'receiver',source:u.i,team:u.team,x:end[0],z:end[2],tick,...(receiver.id?{receiver:receiver.id}:{})});
  if(victim&&tick>=victim.shield&&(!world.advanced||(!victim.out&&!u.out))){
    victim.hp=Math.max(0,victim.hp-25);victim.hit=tick;
    world.events.push({type:'hit',source:u.i,target:victim.i,team:u.team,x:end[0],z:end[2],hp:victim.hp,tick});
    if(!victim.hp){victim.out=tick+64;victim.moving=victim.firing=victim.dive=false;world.events.push({type:'out',target:victim.i,tick});}
  }
}
export function stepSea(world,intents){
  if(world.result||world.paused)return;
  const tick=++world.tick,ground=world.surface??surface;world.events=[];const writes=new Map();
  world.units.forEach((u,i)=>{
    if(u.out){
      if(world.training||tick<u.out)return;
      [u.x,u.z]=BERTHS[i];u.hp=u.ink=100;u.out=u.hit=0;u.shield=tick+45;u.face=u.aim=u.team===1?Math.PI:0;u.gait=0;
      world.events.push({type:'return',target:i,tick});return;
    }
    const {mx,mz,ax,az,hold,dive}=intents[i]??idle;
    const [dx,dz]=unit(mx,mz),[a,b]=unit(ax,az),moving=Boolean(dx||dz);
    u.firing=Boolean(hold&&(a||b));u.dive=Boolean(dive&&!u.firing&&world.cells[tile(u.x,u.z)]===u.team);
    const throttle=world.training?Math.min(1,Math.hypot(mx,mz)):1;
    const speed=throttle*(u.dive?4.65:3.65)*(u.hit && tick-u.hit<10 ? .81 : 1)/HZ;
    const x=u.x,z=u.z;
    if(walkable(u.x+dx*speed,u.z,ground)&&(!world.moveConstraint||world.moveConstraint(u.x+dx*speed,u.z)))u.x+=dx*speed;
    if(walkable(u.x,u.z+dz*speed,ground)&&(!world.moveConstraint||world.moveConstraint(u.x,u.z+dz*speed)))u.z+=dz*speed;
    const moved=Math.hypot(u.x-x,u.z-z);u.moving=moved>.001;u.gait=(u.gait+moved*8)%(Math.PI*2);
    if(moving)u.face=Math.atan2(dx,dz);
    if(u.firing)u.aim=Math.atan2(a,b);else if(moving)u.aim=u.face;
    if(!u.firing||u.ink<6)u.ink=Math.min(100,u.ink+(u.dive?46:u.firing?10:17)/HZ);
  });
  if(world.inFlight?.length){
    const landed=world.inFlight.filter(p=>p.due<=tick);
    world.inFlight=world.inFlight.filter(p=>p.due>tick);
    for(const p of landed)land(world,p,writes);
  }
  world.units.forEach(u=>{
    if(!u.out&&u.firing&&u.ink>=6&&tick>=u.next){u.shot=tick;u.ink-=6;u.next=tick+5;fire(world,u,Math.sin(u.aim),Math.cos(u.aim),writes,ground);}
  });
  for(const [i,mask] of writes){const t=mask===2?1:mask===4?2:0;if(t&&world.cells[i]!==t){world.cells[i]=t;world.version++;}}
  if(!world.training&&tick>=LIMIT){const scores=seaCounts(world.cells);world.result={scores,label:scores[1]===scores[2]?'Even Tide':scores[1]>scores[2]?'Blue Takes the Deck':'Red Takes the Deck'};}
}
const lanes=[[],[[8.4,6.9],[8.6,10.7],[4.1,12],[3.7,8],[6,4]],[[8.6,10.8],[8.8,7.2],[5.3,6.9],[3.9,8.8],[4.2,13]],[[3.4,7.4],[3.45,10.7],[5.7,12.6],[7.6,10.8],[8.2,7.1],[5,5.2]]];
export function crewIntent(w,u){
  if(u.out)return idle;
  const path=lanes[u.i],p=path[u.way%path.length];
  if(Math.hypot(p[0]-u.x,p[1]-u.z)<.5)u.way++;
  const [x,z]=path[u.way%path.length];
  let [mx,mz]=unit(x-u.x,z-u.z);
  if(!walkable(u.x+mx*.35,u.z+mz*.35)){
    const a=Math.atan2(mz,mx), offsets=[.65,-.65,1.2,-1.2,1.7,-1.7];
    const free=offsets.find(d=>walkable(u.x+Math.cos(a+d)*.55,u.z+Math.sin(a+d)*.55));
    if(free!==undefined){mx=Math.cos(a+free);mz=Math.sin(a+free);}
  }
  const foe=w.units.filter(v=>v.team!==u.team&&!v.out).sort((a,b)=>Math.hypot(a.x-u.x,a.z-u.z)-Math.hypot(b.x-u.x,b.z-u.z)).find(v=>{
    const dx=v.x-u.x,dz=v.z-u.z,n=Math.hypot(dx,dz);
    if(n>4.9||n<1)return false;
    for(let t=.1;t<1;t+=.12)if(!surface(u.x+t*dx,u.z+t*dz))return false;
    return true;
  });
  let [ax,az]=foe?unit(foe.x-u.x,foe.z-u.z):[mx,mz];
  if(foe){const d=Math.min(.26,.23/Math.hypot(foe.x-u.x,foe.z-u.z)),a=ax;ax-=az*d;az+=a*d;}
  const inked=w.cells[tile(u.x,u.z)]===u.team;
  return {mx,mz,ax,az,hold:(foe? w.tick%57<27 : (w.tick+u.i*15)%70<30)&&u.ink>16,dive:inked&&u.ink<53};
}
