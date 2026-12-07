import * as T from './vendor/three.module.js';
import {HZ} from './rules.js';

// A bounded, opaque mesh pass. Only actual rule events allocate a slot.
// Instant pulses after first contact start *at full reach*: their splash and
// health change already happened on that tick, so don't invent a new delay.
const INK=[null,[0x1474ed,0x7be1ff,0xd6f7ff],[0xf12e50,0xff8d90,0xffd6ba]];
const EXCHANGE=[null,[0x0865ef,0x38c8ff,0xb2ecff],[0xe32043,0xff7042,0xffb477]];
const wave=n=>Math.sin(n*32.715+7.13)*.5+.5;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function sprayDeckFx(scene){
  const count=36,slots=Array.from({length:count},()=>({used:false}));let cursor=0;
  const mesh=new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.MeshPhongMaterial({shininess:46,specular:0x8aa9bf,emissive:0x090f16}),256);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);
  const form=new T.Object3D(),up=new T.Vector3(0,1,0),direction=new T.Vector3(),color=new T.Color();
  let n=0;
  function put(x,y,z,w,h,d,col){
    if(n>=mesh.instanceMatrix.count)return;
    form.position.set(x,y,z);form.scale.set(w,h,d);form.updateMatrix();mesh.setMatrixAt(n,form.matrix);mesh.setColorAt(n++,color.setHex(col));
  }
  function bursts(events,exchange){
    for(const e of events){
      if(e.type!=='spray'&&e.type!=='hit'&&e.type!=='splat')continue;
      const s=slots[cursor];cursor=(cursor+1)%count;s.used=true;s.e=e;s.exchange=exchange;
    }
  }
  const visible=[];
  function frame(tick){
    n=0;visible.length=0;
    // Reserve beam silhouettes for both teams before adding impact garnish.
    for(let pass=0;pass<2;pass++)for(const s of slots){
      if(!s.used)continue;
      const e=s.e,spray=e.type==='spray';
      if(spray!==(pass===0))continue;
      const duel=s.exchange,age=(tick-e.tick)/HZ,palette=(duel?EXCHANGE:INK)[e.team];
      if(age<0||!palette)continue;
      if(spray){
        const duration=(e.flightTicks??0)/HZ,tailLife=duel?.18:.156;
        if(age>duration+tailLife){s.used=false;continue;}
        const [x,y,z]=e.from,[a,b,c]=e.end,dx=a-x,dy=b-y,dz=c-z;
        const distance=Math.hypot(dx,dz),base=n;
        const front=duration?clamp((age+1/HZ)/duration,.13,1):1;
        const shrink=clamp((age-duration)/tailLife,0,1);
        const tail=duel?shrink**1.6:shrink;
        const rise=(duel?(e.team===1?.075:.13):.11)*Math.min(distance,2.4);
        const width=1-shrink*(duel?.65:.80);
        const nx=distance?dz/distance:0,nz=distance?-dx/distance:0;
        const wobble=(p)=>Math.sin(p*21+e.tick*1.8)*p*.056;
        const sections=clamp(Math.ceil(distance*(front-tail)*4),1,13);
        for(let j=0;j<sections;j++){
          const p=tail+(front-tail)*(j+.5)/sections;
          const length=Math.hypot(distance,dy)*(front-tail)/sections;
          const w=(duel?.048+.044*p:.039+.023*p)*width+.017*wave(j+e.tick)*width;
          direction.set(dx,dy+rise*4*(1-2*p),dz).normalize();form.quaternion.setFromUnitVectors(up,direction);
          const xx=x+dx*p+nx*wobble(p),yy=y+dy*p+4*rise*p*(1-p),zz=z+dz*p+nz*wobble(p);
          put(xx,yy,zz,w,length*(j%3===2?.48:.65)+.017,w,palette[0]);
          put(xx,yy+w*.68,zz,w*.38,length*.41,w*.43,palette[j%4===1?2:1]);
          if(j%2===1&&p>.38){
            if(duel){
              const s=w*(j%4===1?-2.1:2.1)*p;
              put(xx+nx*s,yy+.073+p*.034,zz+nz*s,w*.35,w*.95,w*.35,palette[1]);
            }else{
              form.rotation.set(.34,0,.2);
              put(xx+w*(j%3-1)*2.8,yy+.073+p*.034,zz+w*1.45,w*.37,w*.71,w*.35,palette[1]);
            }
          }
        }
        if(tail===0){form.rotation.set(0,0,0);put(x,y,z,.073,.075,.072,palette[1]);}
        if(n>base)visible.push({event:e,tail,front});
      }else{
        const hit=e.type==='hit',life=hit?.40:.29;
        if(age>life){s.used=false;continue;}
        const f=clamp((age+.02)/life,0,1);
        for(let j=0;j<(hit?13:4);j++){
          const seed=e.tick*4.7+j*1.73+e.x*3,angle=j*2.4+wave(seed)*.7;
          const r=f*(hit?.74:.42)*(.44+wave(seed+5)*.63);
          const h=4*f*(1-f)*(.20+wave(seed+2)*(hit?.46:.14));
          const w=(hit?.071:.048)*(1-f*.80)*(.48+wave(seed+6)*.69);
          form.rotation.set(Math.sin(angle)*.62,0,Math.cos(angle)*.62);
          put(e.x+Math.cos(angle)*r,(hit?.78*(1-f*f):.049)+h,e.z+Math.sin(angle)*r,w,w*(1.15+wave(seed+3)),w*.9,palette[j%6===0?2:j%3===0?1:0]);
        }
      }
    }
    mesh.count=n;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  return {bursts,frame,pulses:()=>visible,reset:()=>{for(const s of slots)s.used=false;cursor=0;}};
}
