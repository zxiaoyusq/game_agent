import * as T from './vendor/three.module.js';
import {annex,shutter,stations} from './r2-rules.js';

// Procedural signal works. Transforms read the lesson model; nothing here
// mutates a charge, the walkable surface, an opponent, or the outcome.
export function tideWorks(scene,hood){
  const root=new T.Group();root.visible=false;scene.add(root);
  const box=new T.BoxGeometry(),drum=new T.CylinderGeometry(1,1,1,12),lens=new T.IcosahedronGeometry(1,1);
  const navy=0x224853,steel=0x83ada8,pale=0xd4d9be,amber=0xe5a358;
  const material=(color,emissive=0)=>new T.MeshStandardMaterial({color,emissive,roughness:.73});
  const m=Object.fromEntries(Object.entries({navy,steel,pale,amber}).map(([k,c])=>[k,material(c)]));
  function piece(g,mat,x,y,z,w,h,d,parent=root){
    const part=new T.Mesh(g,mat);part.position.set(x,y,z);part.scale.set(w,h,d);parent.add(part);return part;
  }
  function slab([l,t,r,b]){
    const x=(l+r)/2,z=(t+b)/2;
    piece(box,m.navy,x,-.42,z,r-l,.49,b-t);
    piece(box,m.pale,x,-.096,z,r-l,.19,b-t);
    for(const edge of [l+.06,r-.06])piece(box,m.steel,edge,.022,z,.12,.044,b-t);
  }
  annex.forEach(slab);
  for(const [l,t,r,b] of annex)for(const x of [l+.16,r-.16])for(const z of [t+.19,b-.19]){
    piece(drum,m.navy,x,.22,z,.065,.43,.065);
    piece(drum,m.amber,x,.43,z,.083,.07,.083);
  }
  const [l,t,r,b]=hood;
  // Gold chevrons mark the throat without implying that the trough is inked.
  for(const zz of [b+.34,b+.77,b+1.2])for(const sign of [-1,1]){
    piece(box,m.amber,(l+r)/2+sign*.19,.013,zz,.40,.016,.067).rotation.y=sign*.56;
  }
  const low=new T.Group();root.add(low);
  for(const x of [l,r])piece(box,m.navy,x,.21,(t+b)/2,.09,.42,b-t,low);
  for(let j=0;j<5;j++)piece(box,j%2?m.amber:m.steel,(l+r)/2,.49,t+.12+j*.23,r-l,.075,.091,low);
  for(const x of [l+.12,r-.12])piece(box,m.steel,x,.48,(t+b)/2,.058,.062,b-t,low);
  const [gl,gt,gr,gb]=shutter,z=(gt+gb)/2,x=(gl+gr)/2;
  const panel=new T.Group();panel.position.set(x,0,z);root.add(panel);
  for(const s of [gl+.08,gr-.08])piece(box,m.navy,s,.73,z,.16,1.46,.30);
  piece(box,m.steel,x,1.48,z,gr-gl,.16,.32);
  piece(box,m.navy,0,.56,0,gr-gl-.15,1.10,gb-gt,panel);
  for(let j=0;j<9;j++)piece(box,m.amber,-1.68+j*.42,.75,.155,.22,.10,.035,panel).rotation.z=-.55;
  const gateLamp=material(0xf39d55,0x8f2309);
  piece(box,gateLamp,x,1.50,z+.19,.52,.095,.058);
  const lenses=stations.map(({x,z,id})=>{
    const glow=material(0xedd39b,0x6c4318),blue=material(0x7bcafb,0x0767e9);
    piece(drum,m.navy,x,.08,z,.43,.16,.43);
    piece(drum,m.steel,x,.31,z,.29,.46,.29);
    piece(drum,m.navy,x,.56,z,.36,.18,.36);
    const bulb=piece(lens,glow,x,.86,z,.27,.31,.27);
    const bars=[-.14,.14].map(d=>piece(box,m.pale,x+d,.43,z+.29,.11,.12,.07));
    if(id==='relay')for(const s of [-1,1])piece(box,m.amber,x+s*.41,.46,z,.075,.89,.075);
    return {bulb,bars,glow,blue};
  });
  return world=>{
    root.visible=Boolean(world.advanced&&world.checkpoints.hit&&world.tick-world.checkpoints.hit.tick>=12);
    if(!world.advanced)return;
    const {gateOpen,stations}=world.advanced;
    // The panel moves sideways beyond the walkway at the same tick as the
    // collision opens; no misleading solid panel remains in an open lane.
    panel.position.x=gateOpen?gl-(gr-gl)/2-.1:x;
    gateLamp.color.setHex(gateOpen?0x72efc3:0xf39d55);
    gateLamp.emissive.setHex(gateOpen?0x138750:0x8f2309);
    stations.forEach((s,i)=>{
      const {bulb,bars,glow,blue}=lenses[i];
      bulb.material=s.charge===s.capacity?blue:glow;
      bulb.rotation.y=world.tick*.035;
      bars.forEach((b,j)=>b.material=j<s.charge?blue:m.pale);
    });
  };
}
