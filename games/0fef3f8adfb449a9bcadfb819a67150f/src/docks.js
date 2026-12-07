import * as T from './vendor/three.module.js';
import {W,H,C} from './rules.js';
import {deckSlabs,onDeck,DOCK_SPAWNS} from './trio-map.js';
import {TEAMS} from './trio.js';
import {SLUICE,contested,sluiceAccess} from './sluice.js';

export function dressDocks(scene,box,flat,mat){
  const g=new T.Group(),seams=[];scene.add(g);
  const steel=mat(0x334856),edge=mat(0xa8a88a),deep=mat(0x244452);
  flat(g,5,-.415,7,72,72,deep);
  for(const [a,b,c,d] of deckSlabs())box(g,(a+c)/2,-.18,(b+d)/2,c-a,.35,d-b,steel);
  for(let row=0;row<H;row++)for(let col=0;col<W;col++){
    const x=(col+.5)*C,z=(row+.5)*C;if(!onDeck(x,z))continue;
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])if(!onDeck(x+dx*C,z+dz*C))seams.push([x+dx*.205,z+dz*.205,dx?.035:.44,dz?.035:.44]);
  }
  const trim=new T.InstancedMesh(new T.BoxGeometry(),edge,seams.length),pose=new T.Object3D();
  seams.forEach(([x,z,w,d],i)=>{pose.position.set(x,.006,z);pose.scale.set(w,.012,d);pose.updateMatrix();trim.setMatrixAt(i,pose.matrix);});g.add(trim);
  for(const [i,[x,z]] of DOCK_SPAWNS.entries()){
    const color=new T.MeshBasicMaterial({color:TEAMS[i].color});
    for(const dx of [-.82,.82])box(g,x+dx,.008,z,.045,.014,1.4,color);
    box(g,x,.008,z+(i===0?.69:-.69),1.6,.014,.045,color);
  }
  return g;
}

export function dressSluice(scene,box,flat,mat){
  const {west,east,north,south,mouths,capacity}=SLUICE,g=new T.Group();scene.add(g);
  const x=(west+east)/2,z=(north+south)/2,steel=mat(0x344657),bed=mat(0x101c2b);
  const lamp=()=>new T.MeshBasicMaterial({color:0x536270});
  const stripes=lamp(),outline=lamp();
  flat(g,x,.022,z,east-west,south-north,bed);
  for(const dx of [-.43,.43])box(g,x+dx,.052,z,.06,.06,south-north,stripes);
  const ends=mouths.map((p,i)=>{
    const seam=i?south:north,indicator=lamp();
    const shutters=Array.from({length:5},(_,n)=>box(g,x+(n-2)*.183,.17,seam,.045,.34,.085,steel));
    box(g,x,.046,seam,.93,.075,.07,indicator);
    const ring=new T.Mesh(new T.RingGeometry(.185,.232,24),outline);ring.rotation.x=-Math.PI/2;ring.position.set(p.x,.024,p.z);g.add(ring);
    const lamps=Array.from({length:capacity},(_,n)=>{const m=lamp();box(g,x+(n-2.5)*.135,.036,p.z+(i?.17:-.17),.107,.027,.061,m);return m;});
    return {shutters,indicator,lamps};
  });
  return s=>{
    g.visible=s.mode==='trio';if(!g.visible)return;
    const gate=s.sluice,signal=contested(gate,s.tick),color=TEAMS[gate.team-1]?.light??0x9db7c3;
    outline.color.setHex(signal?0xffec9c:color);stripes.color.setHex(gate.owner?color:0x425667);
    ends.forEach(({shutters,indicator,lamps},i)=>{
      const ready=gate.owner&&sluiceAccess(s,gate.owner,i);
      for(const m of shutters)m.visible=!ready;
      indicator.color.setHex(ready?color:0xe28d56);
      lamps.forEach((m,n)=>m.color.setHex(n<gate.charge?color:0x536270));
    });
  };
}
