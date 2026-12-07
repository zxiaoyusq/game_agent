import * as T from './vendor/three.module.js';
import {COLS,ROWS,center} from './sea-rules.js';
import {inkPalette,inkLip} from './maritime.js';

const tilePixels=48, variants=8, columns=8;
const noise=n=>((Math.sin(n*173.71+7.3)*43758.54)%1+1)%1;
// Separate rasterization from ownership updates. The atlas is immutable; playing
// uploads only a packed vertex buffer for the currently painted cells.
export function seaInk(scene,deck,cover){
  const cv=document.createElement('canvas');cv.width=512;cv.height=128;
  const ctx=cv.getContext('2d');
  for(let t=1;t<=2;t++)for(let v=0;v<variants;v++){
    const x=v*tilePixels+24,y=(t-1)*tilePixels+24;
    function blob(color, radius,dy){
      ctx.fillStyle=color;ctx.beginPath();
      for(let j=0;j<20;j++){
        const a=j*Math.PI/10,r=radius*(inkLip[0]+inkLip[1]*noise(v*23+j));
        const u=x+Math.cos(a)*r,k=y+dy+Math.sin(a)*r;
        if(j===0)ctx.moveTo(u,k);else ctx.lineTo(u,k);
      }
      ctx.closePath();ctx.fill();
    }
    blob(inkPalette.dark[t],23,0);blob(inkPalette.own[t],21,-1.4);
    if(v<2){ctx.fillStyle=inkPalette.rim[t];ctx.globalAlpha=.63;ctx.beginPath();ctx.ellipse(x-5,y-6,2+noise(v+1)*5,1.6,-.2,0,2*Math.PI);ctx.fill();ctx.globalAlpha=1;}
  }
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  const group=new T.Group();scene.add(group);
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  // Only deck rectangles submit ink. Clip the edge fragments against the exact
  // gameplay footprint, including cover cutouts, without a second texture.
  const inside=([l,t,r,b])=>`(inkXZ.x>=${l.toFixed(4)}&&inkXZ.x<${r.toFixed(4)}&&inkXZ.y>=${t.toFixed(4)}&&inkXZ.y<${b.toFixed(4)})`;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 inkXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ninkXZ=position.xz;');
    shader.fragmentShader='varying vec2 inkXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`if(!(${deck.map(inside).join('||')})||(${cover.map(inside).join('||')||'false'}))discard;\n#include <map_fragment>`);
  };
  const n=COLS*ROWS,pos=new Float32Array(n*12),uv=new Float32Array(n*8),idx=new Uint16Array(n*6);
  const geo=new T.BufferGeometry(),positions=new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage),uvs=new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',positions);geo.setAttribute('uv',uvs);geo.setIndex(new T.BufferAttribute(idx,1));geo.setDrawRange(0,0);
  for(let i=0;i<n;i++){const j=i*4;idx.set([j,j+1,j+2,j,j+2,j+3],i*6);}
  const mesh=new T.Mesh(geo,material);mesh.renderOrder=2;mesh.frustumCulled=false;group.add(mesh);
  const locations=Array.from({length:n},(_,i)=>center(i)),shapes=locations.map((_,i)=>Math.floor(noise(i)*columns));
  function redraw({cells}){
    let count=0;
    for(let i=0;i<cells.length;i++){
      const team=cells[i];if(team<=0)continue;
      const [x,z]=locations[i],r=tilePixels/128,y=.037;
      const a=shapes[i]*tilePixels/cv.width,b=a+tilePixels/cv.width;
      const d=1-(team-1)*tilePixels/cv.height,c=d-tilePixels/cv.height;
      pos.set([x-r,y,z-r,x-r,y,z+r,x+r,y,z+r,x+r,y,z-r],count*12);
      uv.set([a,d,a,c,b,c,b,d],count*8);count++;
    }
    for(const [attr,len] of [[positions,count*12],[uvs,count*8]]){
      attr.clearUpdateRanges();if(len){attr.addUpdateRange(0,len);attr.needsUpdate=true;}
    }
    geo.setDrawRange(0,count*6);
  }
  return redraw;
}
