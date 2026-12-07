import * as T from './vendor/three.module.js';
import {W,H} from './rules.js';

// Presentation only: the fixed-step grid remains the sole source of ownership.
export function createInk(trio=false){
  const canvas=document.createElement('canvas'),base=document.createElement('canvas'),unit=32;
  const colors=[['#168e82','#4bc3b0'],['#c05748','#f6927c'],['#a76c22','#ffd177']];
  canvas.width=base.width=W*unit;canvas.height=base.height=H*unit;
  const ctx=canvas.getContext('2d'),b=base.getContext('2d'),map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  const gradient=b.createLinearGradient(0,0,base.width,base.height);
  gradient.addColorStop(0,'#566b7e');gradient.addColorStop(.55,'#455768');gradient.addColorStop(1,'#536678');
  b.fillStyle=gradient;b.fillRect(0,0,base.width,base.height);
  b.fillStyle='#d0e1eb16';for(let k=0;k<4000;k++)b.fillRect((k*137.13)%base.width,(k*193.7)%base.height,1.5+(k%3),1.3);
  b.strokeStyle='#b8ced677';b.lineWidth=2;b.strokeRect(10,10,base.width-20,base.height-20);
  b.strokeStyle='#a8bcc84e';b.setLineDash([20,12]);b.beginPath();b.moveTo(base.width/2,35);b.lineTo(base.width/2,base.height-35);b.stroke();
  if(trio){
    b.fillStyle='#364653';b.fillRect(0,0,base.width,base.height);b.setLineDash([]);
    const slab=(x,z,w,d,color)=>{b.fillStyle=color;b.fillRect(x*64,z*64,w*64,d*64);b.strokeStyle='#152b36';b.lineWidth=3;b.strokeRect(x*64,z*64,w*64,d*64);};
    slab(.24,.25,1.6,13.5,'#455b63');slab(8.16,.25,1.6,13.5,'#455b63');
    slab(3.24,4.48,3.52,5.27,'#586768');slab(3.24,10.05,3.52,3.65,'#41565a');
    b.textAlign='center';b.font='900 22px system-ui';b.fillStyle='#d6e9d58c';
    b.fillText('PUMP COURT',320,7.35*64);b.fillText('BERTH 01',4.75*64,13.42*64);b.fillText('02',2.25*64,1.18*64);b.fillText('03',7.75*64,1.18*64);
    b.strokeStyle='#f6d99d9c';b.lineWidth=3;
    for(const x of [1.05,8.95])for(const z of [3.8,6.9,10.35]){b.beginPath();b.moveTo(x*64-11,z*64+7);b.lineTo(x*64,z*64-7);b.lineTo(x*64+11,z*64+7);b.stroke();}
    b.fillStyle='#e4e8d465';for(let n=0;n<22;n++){b.fillRect(15,n*39+23,11,2);b.fillRect(614,n*39+23,11,2);}
  }
  function paint(cells){
    ctx.drawImage(base,0,0);
    const at=(x,y)=>x<0||x>=W||y<0||y>=H?-1:cells[y*W+x];
    for(const [i,[ink,rim]] of colors.slice(0,trio?3:2).entries()){
      const owner=i+1;ctx.beginPath();
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        if(at(x,y)!==owner)continue;
        const l=+(at(x-1,y)===owner),r=+(at(x+1,y)===owner),u=+(at(x,y-1)===owner),d=+(at(x,y+1)===owner);
        const n=(x*19+y*13)%7,ox=x*unit,oy=y*unit;
        ctx.roundRect(ox+2-2.5*l,oy+2-2.5*u,unit-4+2.5*(l+r),unit-4+2.5*(u+d),[l||u?0:8+n/2,r||u?0:11-n/2,r||d?0:7+n,l||d?0:10]);
        if(!r&&!d){const sx=ox+26+n/2,sy=oy+27+n/3;ctx.moveTo(sx+3,sy);ctx.ellipse(sx,sy,3,1.4,n,0,Math.PI*2);}
      }
      ctx.fillStyle=ink;ctx.fill();ctx.strokeStyle=rim;ctx.lineWidth=1.4;ctx.beginPath();
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(at(x,y)===owner&&at(x,y-1)!==owner){const ox=x*unit,oy=y*unit;ctx.moveTo(ox+7,oy+5);ctx.quadraticCurveTo(ox+17,oy+2,ox+25,oy+5);}
      ctx.globalAlpha=.62;ctx.stroke();ctx.globalAlpha=1;
    }
    map.needsUpdate=true;
  }
  return {map,paint};
}
