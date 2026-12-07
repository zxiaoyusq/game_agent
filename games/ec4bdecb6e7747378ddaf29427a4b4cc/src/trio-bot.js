import {W,H,center,index,targets,contact} from './rules.js';
import {PATROL,TRIO_WALLS,canTravel} from './trio-map.js';
import {SLUICE,intakeHit,sluiceAccess} from './sluice.js';
const mouths=SLUICE.mouths.map(m=>m.tile);

const centers=Array.from({length:W*H},(_,i)=>center(i));
const neighbors=centers.map(([x,z],i)=>[i%W>0?i-1:-1,i%W<W-1?i+1:-1,i-W,i+W].filter(j=>{
  if(!centers[j])return false;
  const [a,b]=centers[j];return canTravel(x,z)&&canTravel(a,b)&&canTravel((a+x)/2,(b+z)/2);
}));
const dirs=Array.from({length:10},(_,i)=>[Math.cos(i*Math.PI/5),Math.sin(i*Math.PI/5)]);
const points=PATROL.map(([x,z])=>index(x,z));
const loops=[[],[0,4,1,2,7,3,6,5],[2,5,1,0,6,3,7,4],[6,3,7,2,5,1,0,4],
  [0,6,3,7,2,5,1,4],[1,2,7,3,6,0,4,5],[7,3,6,0,4,1,5,2],
  [2,7,3,6,0,4,1,5],[1,0,6,3,7,2,5,4]];
// Rival crews paint their home-side lanes before crossing the pump court.
// These are ordinary reachable objectives, not an elapsed-time gate: rivals
// can fire and hit at every step, including during the opening sweep.
const opening=[[],[],[],[[.75,2.75],[3.75,1.25],[5.25,4.75]],
  [[1.75,1.25],[.75,4.75],[3.75,4.75]],[[5.75,2.25],[7.75,1.25],[5.75,4.75]],
  [[9.25,2.75],[6.25,1.25],[5.25,4.75]],[[4.25,2.25],[2.25,1.25],[4.25,4.75]],
  [[8.25,1.25],[9.25,4.75],[6.25,4.75]]].map(path=>path.map(([x,z])=>index(x,z)));
export function trioHop(s,team,start,accept,order){
  const shortcuts=mouths.map((_,i)=>sluiceAccess(s,team,i)?mouths[1-i]:-1);
  const first=new Int16Array(centers.length).fill(-1),q=[start];first[start]=start;
  for(let k=0;k<q.length;k++){
    const i=q[k];if(i!==start&&accept(i))return first[i];
    const edge=shortcuts[mouths.indexOf(i)],ns=edge>=0?[...neighbors[i],edge]:neighbors[i];for(let n=0;n<ns.length;n++){
      const j=ns[(n+order)%ns.length];if(first[j]>=0)continue;
      first[j]=i===start?j:first[i];q.push(j);
    }
  }
  return -1;
}
export function createTrioBots(){
  return loops.slice(1).map((loop,n)=>{
    const id=n+1;let cursor=0,openingLeg=0,next=-1,reload=false,aim=null;
    let entry=-1;
    return s=>{
      const car=s.cars[id],{x,z,team,ink}=car,at=index(x,z),own=i=>s.cells[i]===team;
      if(car.outUntil){next=entry=-1;reload=false;aim=null;return null;}
      if(car.transit)return {mx:0,mz:car.transit.side===0?1:-1,dive:true};
      if(entry>=0&&(at!==mouths[entry]||!sluiceAccess(s,team,entry)))next=entry=-1;
      const refill=reload?ink<62:ink<=19;
      if(refill!==reload){reload=refill;next=-1;aim=null;}
      if(next<0||Math.hypot(centers[next][0]-x,centers[next][1]-z)<.069){
        if(reload)next=trioHop(s,team,at,own,id);
        if(next<0||!reload){
          const sweep=opening[id];
          if(at===sweep[openingLeg])openingLeg++;
          if(openingLeg>=sweep.length&&at===points[loop[cursor]])cursor=(cursor+1)%loop.length;
          const goal=sweep[openingLeg]??points[loop[cursor]];
          next=trioHop(s,team,at,i=>i===goal,id);
        }
        const side=mouths.indexOf(at);
        entry=side>=0&&next===mouths[1-side]?side:-1;
      }
      const [tx,tz]=centers[next]??[x,z];
      if(entry>=0){
        const dx=SLUICE.mouths[entry].x-x;
        // Axis-aligned finish: avoid drifting into a shoulder of the throat.
        if(Math.abs(dx)>.05)return {mx:dx,mz:0};
        return {mx:0,mz:tz-z,dive:true};
      }
      if(!reload&&(!aim||(s.tick+id)%9===0)){
        let best=0;aim={ax:0,az:0,hold:false};
        const enemy=s.cars.filter(c=>c.team!==team).map(c=>{
          const dx=c.x-x,dz=c.z-z,d=Math.hypot(dx,dz);return {c,d,dx,dz};
        }).filter(({d})=>d>.02&&d<=3);
        const angles=[...dirs.slice(id%10),...dirs.slice(0,id%10),...enemy.map(({dx,dz,d})=>[dx/d,dz/d])];
        for(const [ax,az] of angles){
          let score=0;
          for(const tile of targets(s.cells,x,z,ax,az,TRIO_WALLS))if(!own(tile))score+=s.cells[tile]===0?1:1.7;
          if(enemy.some(({c})=>!c.outUntil&&!c.shieldUntil&&contact(car,c,ax,az,TRIO_WALLS)))score+=8;
          if(cursor>0&&s.sluice.owner!==team&&intakeHit(car,ax,az,TRIO_WALLS))score+=5;
          if(score>best){best=score;aim={ax,az,hold:true};}
        }
      }
      return {...(!reload?aim:null),mx:tx-x,mz:tz-z,dive:reload};
    };
  });
}