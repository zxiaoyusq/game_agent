import * as T from './vendor/three.module.js';
import {W,H,C,HZ,WALLS,RANGE,TRACTION,blocked} from './rules.js';
import {createInk} from './ink.js';
import {TEAMS,TRIO_WALLS} from './trio.js';
import {COVER} from './trio-map.js';
import {trioCamera} from './trio-camera.js';
import {dressDocks,dressSluice} from './docks.js';
import {SLUICE} from './sluice.js';
import {maritimeWater,seaLight} from './maritime.js';
const clamp=T.MathUtils.clamp;
function reach(x,z,dx,dz,walls){
  let end=Math.min(RANGE,dx>0?(W*C-x)/dx:dx<0?-x/dx:Infinity,dz>0?(H*C-z)/dz:dz<0?-z/dz:Infinity);
  if(blocked(x,z,end*dx,end*dz,walls)){let start=0;for(let i=0;i<8;i++){const m=(start+end)/2;if(blocked(x,z,m*dx,m*dz,walls))end=m;else start=m;}end=start;}
  return Math.max(0,end-.035);
}
const splatColors=TEAMS.map(t=>new T.Color(t.color).lerp(new T.Color(0xffffff),.32));
export function createView(field,canvas,rival){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  const scene=new T.Scene();scene.background=new T.Color(seaLight.sky);
  scene.fog=new T.FogExp2(seaLight.sky,.025);
  const water=maritimeWater(5,-.57,7);scene.add(water);
  const camera=new T.PerspectiveCamera(54,1,.16,70);
  scene.add(new T.HemisphereLight(...seaLight.ambient));
  const sun=new T.DirectionalLight(...seaLight.key);sun.position.set(-6,8,4);scene.add(sun);
  const boxGeo=new T.BoxGeometry(),planeGeo=new T.PlaneGeometry();
  const mat=(color,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});
  const metal=mat(0x355b73),trim=mat(0xeeb64f),cap=mat(0xa3bfca),dark=mat(0x153b55),rubber=mat(0x111a26),ceramic=mat(0xe0ebea);
  function mesh(parent,geo,x,y,z,w,h,d,material){const m=new T.Mesh(geo,material);m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;}
  const box=(parent,x,y,z,w,h,d,material)=>mesh(parent,boxGeo,x,y,z,w,h,d,material);
  function flat(parent,x,y,z,w,d,material){const m=mesh(parent,planeGeo,x,y,z,w,d,1,material);m.rotation.x=-Math.PI/2;return m;}
  const grounds=[createInk(),createInk(true)].map((ink,i)=>({ink,mesh:flat(scene,5,0,7,10,14,new T.MeshStandardMaterial({map:ink.map,roughness:.86,alphaTest:i?.5:0}))}));
  const yard=new T.Group();scene.add(yard);
  box(yard,5,-.23,7,10.4,.36,14.4,metal);
  const shore=dressDocks(scene,box,flat,mat),drawSluice=dressSluice(scene,box,flat,mat);
  for(const [x,z,w,d] of [[5,-.22,10.8,.44],[5,14.22,10.8,.44],[-.22,7,.44,14],[10.22,7,.44,14]]){
    box(yard,x,.018,z,w,.17,d,metal);box(yard,x,.108,z,w,.022,d,cap);
    const along=w>d,span=along?w:d;for(let n=0;n<Math.floor(span/1.5);n++)box(yard,x+(along?(n+.55)*1.5-span/2:0),.124,z+(!along?(n+.55)*1.5-span/2:0),along?.28:.20,.014,along?.20:.28,trim);
  }
  const stamp=document.createElement('canvas');stamp.width=stamp.height=64;
  const ctx=stamp.getContext('2d'),fade=ctx.createRadialGradient(32,32,9,32,32,31);fade.addColorStop(0,'#0a1724dc');fade.addColorStop(1,'#0a172400');ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  const shadow=new T.MeshBasicMaterial({map:new T.CanvasTexture(stamp),transparent:true,depthWrite:false});
  const docks=[WALLS,TRIO_WALLS].map((walls,variant)=>{
    const group=new T.Group();scene.add(group);
    for(const [k,[x,z,X,Z]] of (variant?COVER:walls).entries()){const w=X-x,d=Z-z,cx=x+w/2,cz=z+d/2;
      flat(group,cx,.012,cz,w+.70,d+.66,shadow);
      box(group,cx,.10,cz,w,.20,d,dark);
      if(variant){
        const top=k===5?1.06:k===2?.83:.72;
        if(k===5){
          // The full footprint remains a surface wall; the middle is a submerged lane.
          for(const [a,b] of [[x,SLUICE.west],[SLUICE.east,X]]){
            box(group,(a+b)/2,(top+.2)/2,cz,b-a,top-.2,d-.025,metal);
            box(group,(a+b)/2,top-.02,cz,b-a,.085,d-.08,cap);
          }
          continue;
        }
        box(group,cx,(top+.2)/2,cz,w-.025,top-.2,d-.025,metal);
        box(group,cx,top-.02,cz,w-.08,.085,d-.08,cap);
        box(group,cx,top+.027,cz,w>.9?w-.20:w*.75,.023,.09,trim);
      }else{
        box(group,cx,.36,cz,w-.04,.46,d-.05,metal);box(group,cx,.61,cz,w-.14,.085,d-.14,cap);
        box(group,cx,.66,cz,w*.75,.023,.14,trim).rotation.y=.28;
        for(const a of [x+.15,X-.15])for(const b of [z+.15,Z-.15])box(group,a,.43,b,.16,.34,.16,trim);
      }
    }
    return group;
  });
  const rings=new T.RingGeometry(.26,.32,24);rings.rotateX(-Math.PI/2);
  const bead=new T.IcosahedronGeometry(.086,0),body=new T.SphereGeometry(1,12,8);
  const tyre=new T.CylinderGeometry(1,1,1,12);tyre.rotateZ(Math.PI/2);
  const glider=new T.CylinderGeometry(.36,.325,.17,6);
  const markers=[new T.BoxGeometry(.14,.032,.14),new T.CylinderGeometry(.096,.096,.032,14),new T.CylinderGeometry(.12,.12,.032,3)];
  const rigs=[TEAMS.slice(0,2),TEAMS.flatMap(team=>[team,team,team])].map((roster,trio)=>roster.map(({id,color,light},i)=>{
    const g=new T.Group(),shell=new T.Group(),fx=new T.Group();scene.add(g,fx);g.add(shell);
    const team=mat(color,.46),bright=new T.MeshBasicMaterial({color:light});
    flat(g,0,.018,0,1.16,1.45,shadow);
    const wheels=[];
    if(trio){
      mesh(shell,glider,0,.24,0,1.21,1.6,1.36,team);
      mesh(shell,body,0,.46,-.10,.24,.22,.23,team);
      mesh(shell,body,0,.49,.045,.19,.105,.16,dark);
      for(const x of [-.32,.32])box(shell,x,.16,-.052,.16,.15,.63,cap);
      box(shell,0,.37,.34,.21,.14,.39,dark);box(shell,0,.37,.55,.18,.085,.045,bright);
    }else{
      box(shell,0,.18,0,.54,.21,.69,dark);mesh(shell,body,0,.33,-.02,.30,.20,.36,team);
      mesh(shell,body,0,.48,-.11,.19,.14,.18,cap);
      box(shell,0,.46,.16,.24,.15,.31,dark);box(shell,0,.47,.29,.29,.18,.28,team);box(shell,0,.47,.434,.18,.064,.016,bright);
      for(const x of [-.29,.29])for(const z of [-.24,.24]){
        const w=new T.Group();w.position.set(x,.155,z);shell.add(w);wheels.push(w);
        mesh(w,tyre,0,0,0,.15,.145,.145,rubber);box(w,Math.sign(x)*.08,.04,0,.03,.055,.125,cap);
      }
    }
    // Low-profile service craft retain their original envelope and jet origins.
    // Ceramic collars, tanks and viewport trims echo the training deckhands.
    for(const x of [-.18,.18])box(shell,x,.31,-.16,.09,.095,.40,ceramic);
    box(shell,0,.51,.055,.26,.045,.19,cap);
    box(shell,0,.52,.147,.17,.028,.044,bright);
    const symbol=mesh(g,markers[id-1],0,.61,-.11,1,1,1,bright);symbol.rotation.y=Math.PI/4;
    const ring=mesh(g,rings,0,.024,0,1.25,1,1.25,trio&&!i?new T.MeshBasicMaterial({color:0xffffff}):bright);
    const rippleMat=()=>new T.MeshBasicMaterial({color:bright.color,transparent:true,depthWrite:false});
    const ripple=mesh(g,rings,0,.03,0,1,1,1,rippleMat());
    const wake=Array.from({length:4},()=>mesh(g,rings,0,.026,0,1,1,1,rippleMat()));
    const drops=Array.from({length:14},()=>mesh(fx,bead,0,0,0,1,1,1,bright));
    const stream=flat(fx,0,.045,0,1,1,new T.MeshBasicMaterial({color:light,transparent:true,depthWrite:false}));
    return {g,shell,ring,fx,drops,stream,team,ripple,wake,wheels,symbol,lastShot:-100,dip:0,lastDive:false,burst:-100,face:0,phase:0,px:0,pz:0,sx:0,sz:0,aim:0,len:0};
  }));
  const status=[...field.querySelectorAll('.car-status')].map(el=>({el,meter:el.querySelector('meter')}));
  const trioStatus=TEAMS.flatMap(({key,mark})=>Array.from({length:3},()=>{
    const el=document.createElement('div'),meter=document.createElement('meter');el.className=`car-status ${key}`;el.hidden=true;
    meter.max=100;el.append(mark,' ',meter);el.setAttribute('aria-hidden','true');
    const label=document.createElement('b');el.replaceChildren(label,meter);
    return {el,meter,label,mark,key};
  }));
  const amber=rival.cloneNode();amber.id='rivalAmber';amber.setAttribute('aria-label','Offscreen Amber direction');rival.after(amber);
  const splash=Array.from({length:9},()=>{
    const m=new T.InstancedMesh(bead,new T.MeshBasicMaterial(),8);m.visible=false;
    m.frustumCulled=false;scene.add(m);return m;
  });
  const dropPose=new T.Object3D();
  let width=0,height=0,prev=null,version=-1,tx=5,tz=7,lead=1.42,clock=0,cameraX=5,cameraZ=7,cameraHeight=7.6,cameraBack=4.25,cameraLead=1.52;
  const ease=T.MathUtils.smoothstep;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function impact(i,hit){
    const m=splash[i],age=hit?clamp((clock*HZ-hit.tick)/TRACTION.flash,0,1):1;
    m.visible=age<1;if(!m.visible)return;
    m.material.color.copy(splatColors[hit.team-1]);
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
    if(w!==width||h!==height){width=w;height=h;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
    const fresh=prev!==s;
    const trio=Number(s.mode==='trio'),walls=trio?TRIO_WALLS:WALLS;
    const fov=trio?clamp(57-(camera.aspect-.46)*24,48,59):clamp(T.MathUtils.radToDeg(2*Math.atan(.39/camera.aspect)),42,62);
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    if(fresh){
      shore.visible=Boolean(trio);yard.visible=!trio;
      grounds.forEach(({mesh},i)=>mesh.visible=i===trio);docks.forEach((group,i)=>group.visible=i===trio);
      rigs[1-trio].forEach(v=>v.g.visible=v.fx.visible=false);
      status.forEach(({el})=>el.hidden=true);
      trioStatus.forEach(({el})=>{el.hidden=true;if(trio)field.append(el);else el.remove();});splash.forEach(m=>m.visible=false);
    }
    drawSluice(s);
    if(fresh||version!==s.version){grounds[trio].ink.paint(s.cells);version=s.version;}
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
    camera.position.set(tx,4.55,tz+3.7);camera.lookAt(tx,0,tz-lead);
    if(trio){
      const pose=trioCamera(human.x,human.z,camera.fov);
      const track=fresh||!dt||reduced.matches||Math.hypot(pose.x-cameraX,pose.z-cameraZ)>3?1:follow;
      cameraX+=(pose.x-cameraX)*track;cameraZ+=(pose.z-cameraZ)*track;
      cameraHeight+=(pose.height-cameraHeight)*track;cameraBack+=(pose.back-cameraBack)*track;cameraLead+=(pose.lead-cameraLead)*track;
      camera.position.set(cameraX,cameraHeight,cameraZ+cameraBack);
      camera.lookAt(cameraX,0,cameraZ-cameraLead);
    }
    camera.updateMatrixWorld();
    clock=fresh?s.tick/HZ:Math.min(s.tick/HZ+.032,Math.max(s.tick/HZ,clock+dt));
    water.material.uniforms.t.value=clock;
    rigs[trio].forEach((v,i)=>{
      const c=s.cars[i],badge=(trio?trioStatus:status)[i];v.g.visible=v.fx.visible=Boolean(c);
      impact(i,!s.paused&&c?.hit);
      badge.el.hidden=true;if(!c)return;
      v.g.visible=!c.outUntil;
      if(trio){
        v.team.emissive.setHex(c.hit&&s.tick-c.hit.tick<5?0x8a4024:c.shieldUntil?0x296566:0);
        if(c.outUntil){v.fx.visible=false;v.lastShot=-100;return;}
      }
      if(fresh){v.lastShot=v.burst=-100;v.lastDive=c.dive;v.dip=Number(c.dive);v.face=c.face;v.px=c.x;v.pz=c.z;v.phase=0;}
      const mx=c.x-v.px,mz=c.z-v.pz,dist=Math.hypot(mx,mz);v.px=c.x;v.pz=c.z;v.phase+=dist*13;
      if(v.lastDive!==c.dive){v.burst=clock;v.lastDive=c.dive;}
      v.dip+=(Number(c.dive)-v.dip)*(fresh||!dt||reduced.matches?1:1-Math.exp(-dt*25));
      v.face+=Math.atan2(Math.sin(c.face-v.face),Math.cos(c.face-v.face))*mix;
      v.g.position.set(c.x,0,c.z);v.g.rotation.y=v.face;v.shell.scale.y=1-.89*v.dip;
      v.shell.position.y=dist>.001&&!reduced.matches?Math.sin(v.phase*2)*.022*(1-v.dip):0;
      v.symbol.position.y=.61-.52*v.dip;v.symbol.scale.setScalar(1+.33*v.dip);
      if((trio||c.traction<100)&&!s.paused&&!s.result&&(!i||!blocked(human.x,human.z,c.x-human.x,c.z-human.z,walls))){
        p.set(c.x,(trio?.98:.91)-.53*v.dip,c.z).project(camera);
        const x=(p.x+1)*w/2,y=(1-p.y)*h/2;
        if(Math.abs(p.z)<=1&&x>28&&x<w-28&&y>22&&y<h){
          badge.el.style.left=x+'px';badge.el.style.top=y+'px';badge.el.hidden=false;
          const hp=trio?c.integrity:c.traction;
          if(badge.meter.value!==hp)badge.meter.value=hp;
          if(trio){badge.el.toggleAttribute('data-player',!i);const label=!i?'YOU':c.team===1?`${badge.mark}${i+1}`:badge.mark;if(badge.label.textContent!==label)badge.label.textContent=label;
            badge.el.toggleAttribute('data-hit',Boolean(c.hit&&s.tick-c.hit.tick<5));badge.el.toggleAttribute('data-shield',Boolean(c.shieldUntil));}
        }
      }
      v.ring.scale.set(1.25+.34*v.dip,1,1.25+.34*v.dip);v.wheels.forEach(m=>{m.rotation.x=v.phase;});
      const burst=clamp((clock-v.burst)/.23,0,1);v.ripple.visible=burst<1&&!reduced.matches&&!s.paused;
      v.ripple.scale.setScalar(.85+burst*1.7);v.ripple.material.opacity=1-burst;
      const back=dist>.001?Math.atan2(mx,mz)-v.face:0;
      v.wake.forEach((m,n)=>{const k=(n/4+(reduced.matches?0:clock*3))%1;m.visible=c.dive;
        m.position.x=-Math.sin(back)*(.18+k*.7);m.position.z=-Math.cos(back)*(.18+k*.7);m.scale.setScalar(.65+k*.58);m.material.opacity=(1-k)*.7;
      });
      if(c.shot&&v.lastShot!==s.tick){v.lastShot=s.tick;v.sx=c.x;v.sz=c.z;v.aim=c.face;v.len=reach(c.x,c.z,Math.sin(c.face),Math.cos(c.face),walls);}
      const age=clock-v.lastShot/HZ,dx=Math.sin(v.aim),dz=Math.cos(v.aim);
      v.shell.position.z=c.dive||reduced.matches?0:-.072*(1-clamp(age/.085,0,1));
      v.stream.visible=Boolean(trio&&!s.paused&&age>=0&&age<.113&&v.len>.2);
      if(v.stream.visible){
        v.stream.position.set(v.sx+dx*v.len*.52,.045,v.sz+dz*v.len*.52);
        v.stream.rotation.set(-Math.PI/2,0,v.aim);
        v.stream.scale.set(.10+.21*(1-age/.113),v.len*.94,1);v.stream.material.opacity=.68*(1-age/.113);
      }
      v.drops.forEach((m,n)=>{
        const jet=n<8,k=jet?n/7:(n-8)/5,f=jet?clamp(age*5.8+k*.51,0,1):1,d=v.len*f;
        const side=jet?Math.sin(n*7.3)*.095*(.35+f):Math.sin(k*18)*.34*clamp((age-.045)*8,0,1);
        const u=dx*d+dz*side,t=dz*d-dx*side,x=v.sx+u,z=v.sz+t;
        m.visible=!s.paused&&age>=0&&age<(jet?.127:.215)&&(jet||age>.053)&&x>0&&x<10&&z>0&&z<14&&!blocked(v.sx,v.sz,u,t,walls);
        m.position.set(x,jet?.44*(1-f)+.05+Math.sin(f*Math.PI)*.12:.048+Math.sin(clamp((age-.053)/.16,0,1)*Math.PI)*(.14+k*.17),z);
        m.scale.setScalar(jet?1.12-k*.43:1.16-age*2);if(jet)m.scale.z*=1.8;m.rotation.y=v.aim;
      });
    });
    prev=s;
    rival.hidden=amber.hidden=true;
    function edgeMarker(el,c,inset){
      if(!c)return;
      p.set(c.x,.2,c.z).project(camera);const behind=p.z>1;if(behind){p.x=-p.x;p.y=-p.y;}
      const x=p.x*w/2,y=-p.y*h/2,ratio=Math.max(Math.abs(x)/Math.max(1,w/2-inset),Math.abs(y)/Math.max(1,h/2-inset));
      if(ratio>1||behind){const edge=ratio||1;el.hidden=false;el.style.left=w/2+x/edge+'px';el.style.top=h/2+y/edge+'px';el.style.setProperty('--turn',Math.atan2(y,x)+'rad');}
    }
    function nearest(team){return s.cars.filter(c=>c.team===team).reduce((best,c)=>!best||Math.hypot(c.x-human.x,c.z-human.z)<Math.hypot(best.x-human.x,best.z-human.z)?c:best,null);}
    edgeMarker(rival,trio?nearest(2):s.cars[1],18);
    if(trio){amber.textContent='▲';edgeMarker(amber,nearest(3),46);}
    renderer.render(scene,camera);
  }
  return {draw,mouseAim,revision:T.REVISION};
}
