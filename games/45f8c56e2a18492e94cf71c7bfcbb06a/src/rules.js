export const W=20,H=28,C=.5, TOTAL=536,HZ=30, STEPS=60*HZ, RANGE=3;
export const WALLS=[[2.5,4.5,4,6.5],[6,7.5,7.5,9.5]];
export const idle={mx:0,mz:0,ax:0,az:0,hold:false,dive:false};
export const center=i=>[(i%W+.5)*C,(Math.floor(i/W)+.5)*C];
export const index=(x,z)=>Math.floor(z/C)*W+Math.floor(x/C);
export const length=Math.hypot;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const spawn=[[9,24],[10,3]];
export function create(id,training=false){
  const cells=Array.from({length:W*H},(_,i)=>{const [x,z]=center(i);return WALLS.some(([a,b,c,d])=>x>a&&x<c&&z>b&&z<d)?-1:0});
  const cars=spawn.slice(0,training?1:2).map(([c,r],i)=>{
    for(let y=r-1;y<=r+1;y++)for(let x=c-1;x<=c+1;x++)cells[y*W+x]=i+1;
    return {x:(c+.5)*C,z:(r+.5)*C,face:i?0:Math.PI,ink:100,traction:100,hit:null,team:i+1,next:0,dive:false,shot:false,low:false};
  });
  return {id,training,cells,cars,tick:0,version:0,result:null,paused:false,lesson:0,progress:0};
}
export function counts(cells){const out=[0,0,0];for(const c of cells)if(c>=0)out[c]++;return out;}
export function clear(x,z,r=.2,walls=WALLS){return x>=r&&z>=r&&x<=W*C-r&&z<=H*C-r&&walls.every(([a,b,c,d])=>length(x-clamp(x,a,c),z-clamp(z,b,d))>=r-1e-9);}
export function blocked(x,z,dx,dz,walls=WALLS){
  return walls.some(([a,b,c,d])=>{
    let lo=0,hi=1;
    for(const [p,v,min,max] of [[x,dx,a,c],[z,dz,b,d]]){
      if(!v){if(p<min||p>max)return false;continue;}
      const p1=(min-p)/v,p2=(max-p)/v;lo=Math.max(lo,Math.min(p1,p2));hi=Math.min(hi,Math.max(p1,p2));
    }
    return lo<=hi;
  });
}
export function targets(cells,x,z,ax,az,walls=WALLS){
  const hits=[];
  for(let r=Math.max(0,Math.floor((z-RANGE)/C));r<=Math.min(H-1,Math.floor((z+RANGE)/C));r++)for(let c=Math.max(0,Math.floor((x-RANGE)/C));c<=Math.min(W-1,Math.floor((x+RANGE)/C));c++){
    const i=r*W+c;if(cells[i]<0)continue;
    const dx=(c+.5)*C-x,dz=(r+.5)*C-z,p=clamp(dx*ax+dz*az,0,RANGE);
    if(dx*dx+dz*dz<=RANGE*RANGE&&length(dx-p*ax,dz-p*az)<=.35&&!blocked(x,z,dx,dz,walls))hits.push(i);
  }
  return hits;
}
const vector=(x,z)=>{const n=length(x,z);return n>0&&Number.isFinite(n)?[x/n,z/n]:[0,0];};
export const TRACTION=Object.freeze({radius:.34,loss:18,delay:15,recovery:3,maxSlow:.28,flash:8});
// Ground writes and car contact are separate; a car does not stop the ground spray.
export function contact(car,rival,ax,az,walls=WALLS){
  const dx=rival.x-car.x,dz=rival.z-car.z,p=dx*ax+dz*az,r=TRACTION.radius;
  const side=dx*az-dz*ax;
  if(p<=0||dx*dx+dz*dz>RANGE*RANGE||Math.abs(side)>r||blocked(car.x,car.z,dx,dz,walls))return null;
  const t=Math.max(0,p-Math.sqrt(Math.max(0,r*r-side*side)));
  if(blocked(car.x,car.z,t*ax,t*az,walls))return null;
  return {x:car.x+t*ax,z:car.z+t*az};
}
export function step(s,intents,id=s.id){
  if(s.result||s.paused||id!==s.id)return;
  let distance=0,painted=0;
  const writes=[],hits=[];
  const aims=s.cars.map((car,i)=>{
    const {mx,mz,ax,az,hold,dive:requestDive}=intents[i]??idle;
    const [u,v]=vector(mx,mz),[a,b]=vector(ax,az);
    const moving=Boolean(u||v),aim=Boolean(hold&&(a||b));
    const dive=Boolean(moving&&requestDive&&!aim&&s.cells[index(car.x,car.z)]===car.team);
    car.dive=dive;car.shot=false;car.low=aim&&car.ink<5;
    if(car.hit&&s.tick+1-car.hit.tick>TRACTION.delay)car.traction=Math.min(100,car.traction+TRACTION.recovery);
    const speed=(dive?4.2:2.8)*(1-TRACTION.maxSlow*(1-car.traction/100))/HZ,x=car.x,z=car.z;
    if(clear(x+u*speed,z))car.x+=u*speed;
    if(clear(car.x,z+v*speed))car.z+=v*speed;
    if(i===0)distance=length(car.x-x,car.z-z);
    if(aim)car.face=Math.atan2(a,b);else if(moving)car.face=Math.atan2(u,v);
    return aim?[a,b]:null;
  });
  s.cars.forEach((car,i)=>{
    const aim=aims[i],rival=s.cars[1-i];
    if(aim&&car.ink>=5&&s.tick>=car.next){
      car.shot=true;car.next=s.tick+4;car.ink-=5;
      const [a,b]=aim;
      writes[i]=targets(s.cells,car.x,car.z,a,b);
      const spot=rival&&contact(car,rival,a,b);
      if(spot)hits[1-i]={...spot,team:car.team,tick:s.tick+1,diving:rival.dive};
    }else car.ink=Math.min(100,car.ink+(car.dive?32:8)/HZ);
  });
  hits.forEach((hit,i)=>{const car=s.cars[i];car.traction=Math.max(0,car.traction-TRACTION.loss);car.hit=hit;});
  const mask=new Set(writes[1]);
  for(const i of writes[0]??[]){if(mask.delete(i))continue;if(s.cells[i]!==1){s.cells[i]=1;painted++;}}
  for(const i of mask){if(s.cells[i]!==2){s.cells[i]=2;painted++;}}
  if(painted)s.version++;
  if(s.training&&s.lesson<3){
    s.progress+=[distance,painted,s.cars[0].dive?1:0][s.lesson];
    if(s.progress+1e-9>=[1.5,4,15][s.lesson]){s.lesson++;s.progress=0;}
  }
  s.tick++;
  if(!s.training&&s.tick===STEPS){
    const [neutral,teal,coral]=counts(s.cells);s.result=Object.freeze({neutral,teal,coral,label:teal===coral?'Draw':teal>coral?'You Win':'You Lose'});
  }
}
