import * as T from './vendor/three.module.js';
import {W,H,C} from './rules.js';
import {deckSlabs,onDeck,DOCK_SPAWNS} from './trio-map.js';
import {TEAMS} from './trio.js';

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
