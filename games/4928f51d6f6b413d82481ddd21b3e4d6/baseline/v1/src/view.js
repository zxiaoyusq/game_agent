import * as T from './vendor/three.module.js';
import {W,H,C,WALLS,center,RANGE,blocked} from './rules.js';
const palette=[0x506578,0x16ad9e,0xec6c59];
export function createView(field,canvas,rival){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  const scene=new T.Scene();scene.background=new T.Color(0x172535);
  const camera=new T.OrthographicCamera(-4,4,4,-4,.1,80);
  const face=new T.HemisphereLight(0xe5faff,0x4b586d,2.1);scene.add(face);
  const sun=new T.DirectionalLight(0xffebd2,2.0);sun.position.set(-5,12,2);scene.add(sun);
  const dummy=new T.Object3D(),color=new T.Color(),boxGeo=new T.BoxGeometry(1,1,1);
  const metal=new T.MeshStandardMaterial({color:0x344657,roughness:.85});
  const trim=new T.MeshStandardMaterial({color:0xc2a779,roughness:.78});
  function box(parent,x,y,z,w,h,d,mat){const m=new T.Mesh(boxGeo,mat);m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;}
  box(scene,5,-.205,7,10.26,.32,14.26,metal);
  for(const [x,z,w,d] of [[5,-.12,10.5,.16],[5,14.12,10.5,.16],[-.13,7,.16,14],[10.13,7,.16,14]])box(scene,x,.105,z,w,.30,d,metal);
  const tiles=new T.InstancedMesh(boxGeo,new T.MeshStandardMaterial({roughness:.9}),W*H);scene.add(tiles);
  for(let i=0;i<W*H;i++){const [x,z]=center(i);dummy.position.set(x,-.036,z);dummy.scale.set(.478,.072,.478);dummy.updateMatrix();tiles.setMatrixAt(i,dummy.matrix);}
  for(const [x,z,X,Z] of WALLS){const w=X-x,d=Z-z;box(scene,x+w/2,.24,z+d/2,w,.48,d,metal);for(const t of [.18,.82])box(scene,x+w*t,.49,z+d/2,.12,.035,d-.12,trim);}
  const rings=new T.RingGeometry(.26,.32,24);rings.rotateX(-Math.PI/2);
  const bead=new T.IcosahedronGeometry(.076,0),cone=new T.ConeGeometry(.155,.36,4);cone.rotateX(Math.PI/2);
  const body=new T.CapsuleGeometry(.17,.23,4,8);body.rotateX(Math.PI/2);
  const cars=palette.slice(1).map((c,i)=>{
    const g=new T.Group(),shell=new T.Group(),fx=new T.Group();scene.add(g,fx);g.add(shell);
    const team=new T.MeshStandardMaterial({color:c,roughness:.5}), bright=new T.MeshBasicMaterial({color:i?0xff9b86:0x65f0db});
    const hood=new T.Mesh(body,team);hood.position.y=.23;shell.add(hood);
    box(shell,0,.15,0,.54,.19,.43,metal);
    const nose=new T.Mesh(cone,bright);nose.position.set(0,.22,.27);shell.add(nose);
    const mark=i?new T.CylinderGeometry(.085,.085,.035,12):new T.BoxGeometry(.13,.035,.13);
    const symbol=new T.Mesh(mark,bright);symbol.position.y=.403;symbol.rotation.y=Math.PI/4;shell.add(symbol);
    const ring=new T.Mesh(rings,bright);ring.position.y=.024;g.add(ring);
    const drops=Array.from({length:10},()=>{const p=new T.Mesh(bead,bright);fx.add(p);return p;});
    return {g,shell,ring,fx,drops,lastShot:-100};
  });
  let width=0,height=0,prev=null,version=-1,tx=5,tz=7;
  const p=new T.Vector3(),q=new T.Vector3(),plane=new T.Plane(new T.Vector3(0,1,0),0), ray=new T.Ray();
  function mouseAim(x,y,car){const r=canvas.getBoundingClientRect();p.set((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2,-1).unproject(camera);q.set(0,0,-1).transformDirection(camera.matrixWorld);ray.set(p,q);return ray.intersectPlane(plane,q)?[q.x-car.x,q.z-car.z]:[0,0];}
  function draw(s,dt=0){
    const w=field.clientWidth,h=field.clientHeight;if(!w||!h)return;
    if(w!==width||h!==height){width=w;height=h;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(w,h,false);const unit=Math.min(w/7.6,h/5.8);camera.left=-w/(2*unit);camera.right=-camera.left;camera.top=h/(2*unit);camera.bottom=-camera.top;camera.updateProjectionMatrix();}
    const fresh=prev!==s;
    if(fresh||version!==s.version){for(let i=0;i<s.cells.length;i++){color.setHex(s.cells[i]<0?0x415467:palette[s.cells[i]]).multiplyScalar((i+Math.floor(i/W))%2?.9:1);tiles.setColorAt(i,color);}tiles.instanceColor.needsUpdate=true;version=s.version;}
    const human=s.cars[0],mix=fresh||!dt||matchMedia('(prefers-reduced-motion: reduce)').matches?1:1-Math.exp(-dt*23);
    tx+=(T.MathUtils.clamp(human.x,.65,9.35)-tx)*mix;tz+=(T.MathUtils.clamp(human.z,.65,13.35)-tz)*mix;
    camera.position.set(tx,12,tz+8);camera.lookAt(tx,0,tz);camera.updateMatrixWorld();
    cars.forEach((v,i)=>{
      const c=s.cars[i];v.g.visible=v.fx.visible=Boolean(c);if(!c)return;
      if(fresh)v.lastShot=-100;
      if(c.shot)v.lastShot=s.tick;
      v.g.position.set(c.x,0,c.z);v.g.rotation.y=c.face;v.shell.scale.y=c.dive?.28:1;v.ring.scale.setScalar(c.dive?1.23:1);
      const age=s.tick-v.lastShot,dx=Math.sin(c.face),dz=Math.cos(c.face);
      v.drops.forEach((m,n)=>{
        const d=c.dive?-n*.075:Math.min(RANGE,(n+1)*.29),side=Math.sin(n*7.3+s.tick)*.1;
        const u=dx*d+dz*side,t=dz*d-dx*side;
        m.visible=(c.dive||age<4)&&!blocked(c.x,c.z,u,t)&&c.x+u>=0&&c.x+u<=10&&c.z+t>=0&&c.z+t<=14;
        m.position.set(c.x+u,c.dive?.043:.10+Math.sin(n*.49)*.048,c.z+t);m.scale.setScalar(c.dive?Math.max(.14,1-n*.09):1-age*.15);
      });
    });
    prev=s;
    const c=s.cars[1];rival.hidden=true;
    if(c){p.set(c.x,.2,c.z).project(camera);const x=p.x*w/2,y=-p.y*h/2,ratio=Math.max(Math.abs(x)/Math.max(1,w/2-18),Math.abs(y)/Math.max(1,h/2-18));if(ratio>1){rival.hidden=false;rival.style.left=w/2+x/ratio+'px';rival.style.top=h/2+y/ratio+'px';rival.style.setProperty('--turn',Math.atan2(y,x)+'rad');}}
    renderer.render(scene,camera);
  }
  return {draw,mouseAim,revision:T.REVISION};
}
