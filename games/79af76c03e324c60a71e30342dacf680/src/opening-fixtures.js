import * as T from './vendor/three.module.js';

export function trainingFixtures(scene,[l,t,r,b]){
  const root=new T.Group();scene.add(root);
  const navy=0x214257,sand=0xe8ba72,cyan=0x68f4ff;
  const box=new T.BoxGeometry(),drum=new T.CylinderGeometry(1,1,1,6);
  function mesh(geo,color,x,y,z,w,h,d){const m=new T.Mesh(geo,new T.MeshLambertMaterial({color}));m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m;}
  const girder=(...args)=>mesh(box,...args);
  const x=(l+r)/2,z=(t+b)/2;
  // Cantilever hood: open mouth, low ribbed roof, and a day-glow edge.
  girder(navy,x,.48,z,r-l,.15,b-t);
  for(let i=0;i<5;i++)girder(i%2?sand:0x58869a,x,.575,t+.16+.22*i,r-l,.045,.075);
  girder(cyan,x,.445,b,.88,.032,.032);
  const base=mesh(drum,navy,0,.09,0,.71,.18,.71),core=mesh(drum,sand,0,.68,0,.25,.87,.25);
  const petals=Array.from({length:3},(_,i)=>{const m=girder(sand,0,.66,0,.25,.78,.47);m.rotation.y=i*2*Math.PI/3;return m;});
  const wake=new T.Mesh(new T.TorusGeometry(.31,.045,6,18),new T.MeshBasicMaterial({color:cyan}));wake.rotation.x=-Math.PI/2;root.add(wake);
  return world=>{
    const u=world.units[0],v=world.beacon;
    wake.visible=u.dive;wake.position.set(u.x,.066,u.z);wake.scale.setScalar(1+.16*Math.sin(world.tick*.32));
    base.position.set(v.x,.09,v.z);core.position.set(v.x,.57+v.charge*.08,v.z);core.material.color.setHex(v.charge===3?cyan:sand);
    petals.forEach((m,i)=>{const a=i*2*Math.PI/3,open=v.charge>i,rad=open?.66:.34;m.position.set(v.x+Math.cos(a)*rad,open?.29:.66,v.z+Math.sin(a)*rad);m.rotation.z=open?1.06:0;m.material.color.setHex(open?0x2487d8:sand);});
  };
}
