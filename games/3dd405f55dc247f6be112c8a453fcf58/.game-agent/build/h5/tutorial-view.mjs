// Canvas projection of help_in_tutorial.gui and v_hint.lua. Coordinates are
// design units, so examples never share the tile input layer or block touch.
export const examplePaths = [
  [[-136,8],[136,8]],
  [[-136,-33],[-136,44],[136,44]],
  [[-136,-28],[-136,48],[136,48],[136,-28]],
];
export const exampleFlash = elapsed => {
  if (elapsed < .5) return 0;
  if (elapsed >= 3.5) return 1;
  const phase=(elapsed-.5)%1;
  return Math.sin(Math.PI*Math.min(phase,1-phase));
};
function gold(ctx,fn,opacity=1,weight=8) {
  ctx.save();ctx.globalAlpha=opacity;ctx.shadowBlur=19;ctx.shadowColor='#ffed35';
  ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=weight;ctx.strokeStyle='#fff041';
  ctx.beginPath();fn();ctx.stroke();ctx.shadowBlur=0;ctx.lineWidth=weight*.38;ctx.strokeStyle='#fffcc1';ctx.stroke();ctx.restore();
}
function edge(ctx,x,y,w,h,opacity,weight) {
  gold(ctx,()=>ctx.roundRect(x-w/2,y-h/2,w,h,12),opacity,weight);
}
export const clamp=(n)=>Math.min(1,Math.max(0,n));
export function drawLesson(ctx,lesson,elapsed,tr,tile,reduced=false) {
  if(!lesson?.title||lesson.done)return;
  ctx.save();
  ctx.fillStyle='#292217e8';ctx.beginPath();ctx.roundRect(168,107,1140,365,34);ctx.fill();
  ctx.fillStyle='#fff06c';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 40px system-ui';
  ctx.fillText(tr('txt_tutor_title','Find two identical tiles to connect'),738,163,1070);
  for (const [i,points] of examplePaths.entries()) {
    const num=i+1,example=lesson.examples?.[num-1] ?? null;
    if(!example?.frame)continue;
    const x=358+i*380,y=307;
    const alpha=num===lesson.step&&!reduced?exampleFlash(elapsed):1;
    gold(ctx,()=>points.forEach(([dx,dy],j)=>j?ctx.lineTo(x+dx,y+dy):ctx.moveTo(x+dx,y+dy)),.8+.2*alpha,10);
    for (const [dx,dy] of [points[0],points.at(-1)]) {
      edge(ctx,x+dx,y+dy,104,104,.38+.62*alpha,8);
      tile({frame:example.frame,col:0},x+dx,y+dy);
    }
    ctx.font='900 42px system-ui';ctx.fillText(tr(`txt_line_${num}`,num===1?'1 LINE':`${num} LINES`),x,422,320);
  }
  ctx.restore();
}
const width=105,height=112,corners=[[-width/2,-height/2],[-width/2,height/2],[width/2,height/2],[width/2,-height/2]];
// animate.obj_fly_to uses distance / (100 * speed) in the original world.
export function rimPoint(sec,emitter) {
  const lengths=[height,width,height,width], perimeter=2*(height+width);
  const offset=emitter===0?height+width+height:height;
  let distance=((offset+sec*300)%perimeter+perimeter)%perimeter;
  let i=0;while(distance>=lengths[i])distance-=lengths[i++];
  const p=corners[i],q=corners[(i+1)%4], f=distance/lengths[i];
  return [p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];
}
export function drawHintEdge(ctx,x,y,elapsed) {
  edge(ctx,x,y,101,105,.88,7);
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(let stream=0;stream<2;stream++) {
    // Two looping layers per emitter (55/s for 0.5s and 50/s for 0.3s).
    for(const [rate,life,size,speed] of [[55,.5,15,10],[50,.3,8,77]]) {
      const first=Math.floor(Math.max(0,elapsed-life)*rate);
      for(let j=first;j<=elapsed*rate;j++) {
        const born=j/rate,age=elapsed-born,f=age/life;
        if(f>=1)continue;
        const [a,b]=rimPoint(born,stream), angle=j*2.399963+stream;
        const px=x+a+Math.cos(angle)*(4+speed*age),py=y+b+Math.sin(angle)*(5+speed*age);
        ctx.globalAlpha=(1-f)*.8;ctx.fillStyle=j%4?'#fff6a8':'#fff';
        const r=size*(.26-.14*f);
        ctx.beginPath();ctx.moveTo(px,py-r*1.5);ctx.lineTo(px+r*.45,py-r*.38);ctx.lineTo(px+r,py);
        ctx.lineTo(px+r*.4,py+r*.38);ctx.lineTo(px,py+r*1.5);ctx.lineTo(px-r*.45,py+r*.38);
        ctx.lineTo(px-r,py);ctx.lineTo(px-r*.45,py-r*.38);ctx.closePath();ctx.fill();
      }
    }
  }
  ctx.restore();
}
