import * as T from './vendor/three.module.js';
import {DOCK_SPAWNS,TEAMS} from './trio.js';

// All decorative trim is outside collision space or flush with the scoring deck.
export function dressDocks(scene,box,flat,mat){
  const g=new T.Group();scene.add(g);
  const steel=mat(0x345262),tread=mat(0x728d91),edge=mat(0xf2ce84),deep=mat(0x225267);
  flat(g,5,-.415,7,72,72,deep);
  for(const [x,z,w,d] of [[-.52,7,.45,13.8],[10.52,7,.45,13.8],[5,14.52,10.4,.5],[5,-.52,10.4,.5]]){
    box(g,x,-.14,z,w,.30,d,steel);
    const across=w>d;
    for(let n=1;n<(across?w:d);n+=.58)box(g,x+(across?n-w/2:0),.017,z+(across?0:n-d/2),across?.21:w*.85,.027,across?d*.85:.21,tread);
  }
  for(const x of [-.65,10.65])for(const z of [1.1,3.9,7.15,10.1,12.6]){
    box(g,x,.04,z,.28,.72,.28,steel);box(g,x,.414,z,.31,.045,.31,edge);
  }
  for(const [i,[x,z]] of DOCK_SPAWNS.entries()){
    const color=new T.MeshBasicMaterial({color:TEAMS[i].color});
    const side=i===0?1:-1;
    box(g,x,-.07,side>0?14.88:-.88,2.12,.35,.48,steel);
    for(const dx of [-.84,.84]){
      const pz=side>0?14.72:-.72;
      box(g,x+dx,.37,pz,.18,1.12,.20,steel);box(g,x+dx,.94,pz,.24,.14,.25,color);
      box(g,x+dx,.022,z,.055,.022,1.7,color);
    }
    box(g,x,.022,z+side*.82,1.67,.021,.045,color);
  }
  // Repeated floating wave marks give the drop-off scale, not another route.
  const glint=new T.MeshBasicMaterial({color:0x6098a2,opacity:.34,transparent:true,depthWrite:false});
  for(let i=0;i<84;i++){
    const x=-13+(i*13.83)%36,z=-10+(i*7.792)%34;
    if(x>-.9&&x<10.9&&z>-.9&&z<14.9)continue;
    flat(g,x,-.409,z,.24+.13*(i%5),.028,glint);
  }
  return g;
}
