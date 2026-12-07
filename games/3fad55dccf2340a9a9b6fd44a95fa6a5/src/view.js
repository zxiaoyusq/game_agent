import * as T from './vendor/three.module.js';
import {W,H,C,HZ,WALLS,RANGE,TRACTION,blocked} from './rules.js';
import {createInk} from './ink.js';
const clamp=T.MathUtils.clamp;
function reach(x,z,dx,dz){
  let end=Math.min(RANGE,dx>0?(W*C-x)/dx:dx<0?-x/dx:Infinity,dz>0?(H*C-z)/dz:dz<0?-z/dz:Infinity);
  if(blocked(x,z,end*dx,end*dz)){let start=0;for(let i=0;i<8;i++){const m=(start+end)/2;if(blocked(x,z,m*dx,m*dz))end=m;else start=m;}end=start;}
  return Math.max(0,end-.035);
}
const palette=[0x506578,0x16ad9e,0xec6c59];
export function createView(field,canvas,rival){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  const scene=new T.Scene();scene.background=new T.Color(0x172535);
  scene.fog=new T.FogExp2(0x172535,.038);
  const camera=new T.PerspectiveCamera(54,1,.16,70);
  scene.add(new T.HemisphereLight(0xdcfaff,0x46526d,1.95));
  const sun=new T.DirectionalLight(0xffe3bd,2.5);sun.position.set(-6,8,4);scene.add(sun);
  const boxGeo=new T.BoxGeometry(),planeGeo=new T.PlaneGeometry();
  const mat=(color,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});
  const metal=mat(0x344657),trim=mat(0xd7af70),cap=mat(0x75919f),dark=mat(0x1b2b3b),rubber=mat(0x111a26);
  function mesh(parent,geo,x,y,z,w,h,d,material){const m=new T.Mesh(geo,material);m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;}
  const box=(parent,x,y,z,w,h,d,material)=>mesh(parent,boxGeo,x,y,z,w,h,d,material);
  function flat(parent,x,y,z,w,d,material){const m=mesh(parent,planeGeo,x,y,z,w,d,1,material);m.rotation.x=-Math.PI/2;return m;}
  const ink=createInk();flat(scene,5,0,7,10,14,new T.MeshStandardMaterial({map:ink.map,roughness:.86}));
  box(scene,5,-.23,7,11,.36,15,metal);flat(scene,5,-.43,7,72,72,mat(0x2c3f50));
  for(const [x,z,w,d] of [[5,-.22,10.8,.44],[5,14.22,10.8,.44],[-.22,7,.44,14],[10.22,7,.44,14]]){
    box(scene,x,.018,z,w,.17,d,metal);box(scene,x,.108,z,w,.022,d,cap);
    const along=w>d,span=along?w:d;for(let n=0;n<Math.floor(span/1.5);n++)box(scene,x+(along?(n+.55)*1.5-span/2:0),.124,z+(!along?(n+.55)*1.5-span/2:0),along?.28:.20,.014,along?.20:.28,trim);
  }
  const stamp=document.createElement('canvas');stamp.width=stamp.height=64;
  const ctx=stamp.getContext('2d'),fade=ctx.createRadialGradient(32,32,9,32,32,31);fade.addColorStop(0,'#0a1724dc');fade.addColorStop(1,'#0a172400');ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  const shadow=new T.MeshBasicMaterial({map:new T.CanvasTexture(stamp),transparent:true,depthWrite:false});
  for(const [x,z,X,Z] of WALLS){const w=X-x,d=Z-z,cx=x+w/2,cz=z+d/2;
    flat(scene,cx,.012,cz,w+.70,d+.66,shadow);
    box(scene,cx,.10,cz,w,.20,d,dark);box(scene,cx,.36,cz,w-.04,.46,d-.05,metal);box(scene,cx,.61,cz,w-.14,.085,d-.14,cap);
    box(scene,cx,.66,cz,w*.75,.023,.14,trim).rotation.y=.28;
    for(const a of [x+.15,X-.15])for(const b of [z+.15,Z-.15])box(scene,a,.43,b,.16,.34,.16,trim);
  }
  const rings=new T.RingGeometry(.26,.32,24);rings.rotateX(-Math.PI/2);
  const bead=new T.IcosahedronGeometry(.086,0),body=new T.SphereGeometry(1,12,8);
  const tyre=new T.CylinderGeometry(1,1,1,12);tyre.rotateZ(Math.PI/2);
  const cars=palette.slice(1).map((c,i)=>{
    const g=new T.Group(),shell=new T.Group(),fx=new T.Group();scene.add(g,fx);g.add(shell);
    const team=mat(c,.46),bright=new T.MeshBasicMaterial({color:i?0xffaf94:0x81ffe3});
    flat(g,0,.018,0,1.16,1.45,shadow);
    box(shell,0,.18,0,.54,.21,.69,dark);mesh(shell,body,0,.33,-.02,.30,.20,.36,team);
    mesh(shell,body,0,.48,-.11,.19,.14,.18,cap);
    box(shell,0,.46,.16,.24,.15,.31,dark);box(shell,0,.47,.29,.29,.18,.28,team);box(shell,0,.47,.434,.18,.064,.016,bright);
    const wheels=[];for(const x of [-.29,.29])for(const z of [-.24,.24]){
      const w=new T.Group();w.position.set(x,.155,z);shell.add(w);wheels.push(w);
      mesh(w,tyre,0,0,0,.15,.145,.145,rubber);box(w,Math.sign(x)*.08,.04,0,.03,.055,.125,cap);
    }
    const mark=i?new T.CylinderGeometry(.091,.091,.032,14):new T.BoxGeometry(.13,.032,.13);
    const symbol=mesh(g,mark,0,.61,-.11,1,1,1,bright);symbol.rotation.y=Math.PI/4;
    const ring=mesh(g,rings,0,.024,0,1.25,1,1.25,bright);
    const rippleMat=()=>new T.MeshBasicMaterial({color:bright.color,transparent:true,depthWrite:false});
    const ripple=mesh(g,rings,0,.03,0,1,1,1,rippleMat());
    const wake=Array.from({length:4},()=>mesh(g,rings,0,.026,0,1,1,1,rippleMat()));
    const drops=Array.from({length:14},()=>mesh(fx,bead,0,0,0,1,1,1,bright));
    return {g,shell,ring,fx,drops,ripple,wake,wheels,symbol,lastShot:-100,dip:0,lastDive:false,burst:-100,face:0,phase:0,px:0,pz:0,sx:0,sz:0,aim:0,len:0};
  });
  const status=[...field.querySelectorAll('.car-status')].map(el=>({el,meter:el.querySelector('meter')}));
  const splash=palette.slice(1).reverse().map(color=>{
    const m=new T.InstancedMesh(bead,new T.MeshBasicMaterial({color:new T.Color(color).lerp(new T.Color(0xffffff),.32)}),8);
    m.frustumCulled=false;scene.add(m);return m;
  });
  const dropPose=new T.Object3D();
  let width=0,height=0,prev=null,version=-1,tx=5,tz=7,lead=1.42,clock=0;
  const ease=T.MathUtils.smoothstep;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function impact(i,hit){
    const m=splash[i],age=hit?clamp((clock*HZ-hit.tick)/TRACTION.flash,0,1):1;
    m.visible=age<1;if(!m.visible)return;
    const t=reduced.matches?0:age;
    for(let n=0;n<m.count;n++){
      const a=n*2.39996,r=n?(.08+.35*t)*(1+(n%3)*.24):0;
      dropPose.position.set(hit.x+Math.cos(a)*r,(hit.diving?.15:.39)+(n?.025*(n%4)+Math.sin(Math.PI*t)*.23:0),hit.z+Math.sin(a)*r);
      dropPose.scale.setScalar((n?.70:1.6)*(1-.65*t));dropPose.updateMatrix();m.setMatrixAt(n,dropPose.matrix);
    }
    m.instanceMatrix.needsUpdate=true;
  }
  const p=new T.Vector3(),q=new T.Vector3(),plane=new T.Plane(new T.Vector3(0,1,0),0), ray=new T.Raycaster();
  function mouseAim(x,y,car){const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return [0,0];ray.setFromCamera(p.set((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2,0),camera);return ray.ray.intersectPlane(plane,q)?[q.x-car.x,q.z-car.z]:[0,0];}
  function draw(s,dt=0){
    const w=field.clientWidth,h=field.clientHeight;if(!w||!h)return;
    if(w!==width||h!==height){width=w;height=h;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=clamp(T.MathUtils.radToDeg(2*Math.atan(.39/camera.aspect)),42,62);camera.updateProjectionMatrix();}
    const fresh=prev!==s;
    if(fresh||version!==s.version){ink.paint(s.cells);version=s.version;}
    const human=s.cars[0],mix=fresh||!dt||reduced.matches?1:1-Math.exp(-dt*18);
    // Keep world X/Z aligned with the sticks: translate and pitch, never yaw.
    // At the far rail the old fixed forward look put the vanishing area inside the field.
    const follow=fresh?1:1-Math.exp(-dt*18),edge=1-ease(human.z,1.45,7);
    // Shorter combat windows need extra headroom for the far-corner silhouette.
    const pitchShift=2.60+.72*ease(camera.fov,54,62);
    const targetLead=1.42-pitchShift*edge,halfFov=T.MathUtils.degToRad(camera.fov/2);
    const pitch=Math.atan2(4.55,3.7+targetLead);
    // Allow a small visible drop-off, not a large apron, below the near rail.
    const nearGround=3.7-4.55/Math.tan(Math.min(Math.PI/2,pitch+halfFov));
    const nearEdge=ease(human.z,12.25,13.75);
    const nearLimit=clamp(H*C+.15-nearGround,11.8,12.15);
    const targetZ=clamp(human.z,.7+.38*edge,12.15+(nearLimit-12.15)*nearEdge);
    const depth=4.55*Math.sin(pitch)+(targetZ+3.7-human.z)*Math.cos(pitch);
    const halfWidth=depth*camera.aspect*Math.tan(halfFov);
    // Shift in from side rails but leave room for the car at the narrowest/nearest corner.
    const railInset=1.9-.55*nearEdge;
    const side=Math.min(railInset,Math.max(0,.74*halfWidth-.3));
    const targetX=clamp(clamp(human.x,railInset,W*C-railInset),human.x-side,human.x+side);
    tx+=(targetX-tx)*follow;tz+=(targetZ-tz)*follow;lead+=(targetLead-lead)*follow;
    camera.position.set(tx,4.55,tz+3.7);camera.lookAt(tx,0,tz-lead);camera.updateMatrixWorld();
    clock=fresh?s.tick/HZ:Math.min(s.tick/HZ+.032,Math.max(s.tick/HZ,clock+dt));
    cars.forEach((v,i)=>{
      const c=s.cars[i],badge=status[i];v.g.visible=v.fx.visible=Boolean(c);
      impact(i,!s.paused&&c?.hit);
      badge.el.hidden=true;if(!c)return;
      if(fresh){v.lastShot=v.burst=-100;v.lastDive=c.dive;v.dip=Number(c.dive);v.face=c.face;v.px=c.x;v.pz=c.z;v.phase=0;}
      const mx=c.x-v.px,mz=c.z-v.pz,dist=Math.hypot(mx,mz);v.px=c.x;v.pz=c.z;v.phase+=dist*13;
      if(v.lastDive!==c.dive){v.burst=clock;v.lastDive=c.dive;}
      v.dip+=(Number(c.dive)-v.dip)*(fresh||!dt||reduced.matches?1:1-Math.exp(-dt*25));
      v.face+=Math.atan2(Math.sin(c.face-v.face),Math.cos(c.face-v.face))*mix;
      v.g.position.set(c.x,0,c.z);v.g.rotation.y=v.face;v.shell.scale.y=1-.89*v.dip;
      v.shell.position.y=dist>.001&&!reduced.matches?Math.sin(v.phase*2)*.022*(1-v.dip):0;
      v.symbol.position.y=.61-.52*v.dip;v.symbol.scale.setScalar(1+.33*v.dip);
      if(c.traction<100&&!s.paused&&!s.result&&(!i||!blocked(human.x,human.z,c.x-human.x,c.z-human.z))){
        p.set(c.x,.91-.53*v.dip,c.z).project(camera);
        const x=(p.x+1)*w/2,y=(1-p.y)*h/2;
        if(Math.abs(p.z)<=1&&x>28&&x<w-28&&y>22&&y<h){
          badge.el.style.left=x+'px';badge.el.style.top=y+'px';badge.el.hidden=false;
          if(badge.meter.value!==c.traction)badge.meter.value=c.traction;
        }
      }
      v.ring.scale.set(1.25+.34*v.dip,1,1.25+.34*v.dip);v.wheels.forEach(m=>{m.rotation.x=v.phase;});
      const burst=clamp((clock-v.burst)/.23,0,1);v.ripple.visible=burst<1&&!reduced.matches&&!s.paused;
      v.ripple.scale.setScalar(.85+burst*1.7);v.ripple.material.opacity=1-burst;
      const back=dist>.001?Math.atan2(mx,mz)-v.face:0;
      v.wake.forEach((m,n)=>{const k=(n/4+(reduced.matches?0:clock*3))%1;m.visible=c.dive;
        m.position.x=-Math.sin(back)*(.18+k*.7);m.position.z=-Math.cos(back)*(.18+k*.7);m.scale.setScalar(.65+k*.58);m.material.opacity=(1-k)*.7;
      });
      if(c.shot&&v.lastShot!==s.tick){v.lastShot=s.tick;v.sx=c.x;v.sz=c.z;v.aim=c.face;v.len=reach(c.x,c.z,Math.sin(c.face),Math.cos(c.face));}
      const age=clock-v.lastShot/HZ,dx=Math.sin(v.aim),dz=Math.cos(v.aim);
      v.shell.position.z=c.dive||reduced.matches?0:-.072*(1-clamp(age/.085,0,1));
      v.drops.forEach((m,n)=>{
        const jet=n<8,k=jet?n/7:(n-8)/5,f=jet?clamp(age*5.8+k*.51,0,1):1,d=v.len*f;
        const side=jet?Math.sin(n*7.3)*.095*(.35+f):Math.sin(k*18)*.34*clamp((age-.045)*8,0,1);
        const u=dx*d+dz*side,t=dz*d-dx*side,x=v.sx+u,z=v.sz+t;
        m.visible=!s.paused&&age>=0&&age<(jet?.127:.215)&&(jet||age>.053)&&x>0&&x<10&&z>0&&z<14&&!blocked(v.sx,v.sz,u,t);
        m.position.set(x,jet?.44*(1-f)+.05+Math.sin(f*Math.PI)*.12:.048+Math.sin(clamp((age-.053)/.16,0,1)*Math.PI)*(.14+k*.17),z);
        m.scale.setScalar(jet?1.12-k*.43:1.16-age*2);if(jet)m.scale.z*=1.8;m.rotation.y=v.aim;
      });
    });
    prev=s;
    const c=s.cars[1];rival.hidden=true;
    if(c){p.set(c.x,.2,c.z).project(camera);const behind=p.z>1;if(behind){p.x=-p.x;p.y=-p.y;}const x=p.x*w/2,y=-p.y*h/2,ratio=Math.max(Math.abs(x)/Math.max(1,w/2-18),Math.abs(y)/Math.max(1,h/2-18));if(ratio>1||behind){const edge=ratio||1;rival.hidden=false;rival.style.left=w/2+x/edge+'px';rival.style.top=h/2+y/edge+'px';rival.style.setProperty('--turn',Math.atan2(y,x)+'rad');}}
    renderer.render(scene,camera);
  }
  return {draw,mouseAim,revision:T.REVISION};
}
