import {W,H,center,index,targets,idle,contact} from './rules.js';
export const SEED=0xc01a2026;
const dirs=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
function neighbors(i){return [i%W>0?i-1:-1,i%W<W-1?i+1:-1,i>=W?i-W:-1,i<W*(H-1)?i+W:-1].filter(j=>j>=0);}
function search(cells,start,accept,offset){
  const parent=new Int16Array(W*H).fill(-2);parent[start]=-1;
  const q=[start];
  for(let k=0;k<q.length;k++){
    const i=q[k];
    if(accept(i)){let next=i;while(parent[next]!==start&&parent[next]>=0)next=parent[next];return next;}
    const ns=neighbors(i);for(let n=0;n<ns.length;n++){
      const j=ns[(n+offset)%ns.length];if(cells[j]<0||parent[j]!==-2)continue;parent[j]=i;q.push(j);
    }
  }
  return -1;
}
export function createBot(seed=SEED){
  let plan=null,reload=false,rng=seed>>>0;
  return s=>{
    const car=s.cars[1];if(!car)return idle;
    if(s.tick%8===0||!plan){
      rng=(Math.imul(rng,1664525)+1013904223)>>>0;
      const at=index(car.x,car.z),cells=s.cells,own=i=>cells[i]===2;
      if(car.ink<=20)reload=true;else if(car.ink>=60)reload=false;
      const next=reload?(own(at)?neighbors(at).filter(own)[(rng>>>24)%Math.max(1,neighbors(at).filter(own).length)]??-1:search(cells,at,own,rng>>>24)):
        search(cells,at,i=>cells[i]!==2&&(neighbors(i).some(own)||i===at),rng>>>24);
      const [x,z]=next<0?[car.x,car.z]:center(next);
      let best=0,ax=0,az=0;
      if(!reload)for(let d=0;d<dirs.length;d++){
        const [a,b]=dirs[(d+(rng>>>20))%dirs.length];const score=targets(cells,car.x,car.z,a,b).filter(i=>!own(i)).length;
        if(score>best){best=score;ax=a;az=b;}
      }
      plan={x,z,ax,az,hold:Boolean(best),dive:reload&&next>=0};
    }
    const mx=plan.x-car.x,mz=plan.z-car.z,moving=Math.hypot(mx,mz)>.071;
    const rival=s.cars[0],dx=rival.x-car.x,dz=rival.z-car.z,d=Math.hypot(dx,dz);
    // Keep the territory route and ink retreat; take a clear shot when the rival comes close.
    const aim=!reload&&d>.02&&contact(car,rival,dx/d,dz/d)?{ax:dx/d,az:dz/d,hold:true}:null;
    return {...plan,...aim,mx:moving?mx:0,mz:moving?mz:0};
  };
}
