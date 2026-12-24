// 教学示意使用与实际棋盘相同的素材，所有坐标沿用原动效的逻辑单位。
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
export const clamp=(n)=>Math.min(1,Math.max(0,n));
export function drawLesson(ctx,lesson,elapsed,tr,tile,reduced,art) {
  if(!lesson?.title||lesson.done)return;
  ctx.save();
  ctx.fillStyle='#ffed78';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 41px system-ui';
  ctx.fillText(tr('txt_tutor_title','Find two identical tiles to connect'),787.5,268,1010);
  for (const [i,points] of examplePaths.entries()) {
    const num=i+1,example=lesson.examples?.[i];
    if(!example?.frame)continue;
    const x=437.5+i*350,y=394;
    const alpha=num===lesson.step&&!reduced?exampleFlash(elapsed):1;
    ctx.globalAlpha=.8+.2*alpha;
    // 三组图只缩短演示跨度，折点和示例闪烁时序不变。
    const path=points.map(([dx,dy])=>[x+.83*dx,y+dy]);
    for(let j=1;j<path.length;j++){
      const [a,b]=path[j-1],[c,d]=path[j];
      art.frame(ctx,'play_tile_line',(a+c)/2,(b+d)/2,Math.hypot(c-a,d-b)+8,60,Math.atan2(d-b,c-a));
      if(j>1)art.frame(ctx,'play_tile_turn',a,b,28);
    }
    for (const [px,py] of [path[0],path.at(-1)]) {
      ctx.globalAlpha=1;
      tile({frame:example.frame,col:0},px,py,.94);
      ctx.globalAlpha=.38+.62*alpha;
      art.frame(ctx,'play_tile_active',px,py,124,128);
    }
    ctx.globalAlpha=1;
    ctx.font='900 34px system-ui';ctx.fillText(tr(`txt_line_${num}`,num===1?'1 LINE':`${num} LINES`),x,539,310);
  }
  ctx.restore();
}
const width=105,height=112,corners=[[-width/2,-height/2],[-width/2,height/2],[width/2,height/2],[width/2,-height/2]];
// 发射器按原始速度沿四条边循环，保留拐角的行进距离。
export function rimPoint(sec,emitter) {
  const lengths=[height,width,height,width], perimeter=2*(height+width);
  const offset=emitter===0?height+width+height:height;
  let distance=((offset+sec*300)%perimeter+perimeter)%perimeter;
  let i=0;while(distance>=lengths[i])distance-=lengths[i++];
  const p=corners[i],q=corners[(i+1)%4], f=distance/lengths[i];
  return [p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f];
}
export function drawHintEdge(ctx,x,y,elapsed,art) {
  art.frame(ctx,'play_tile_active',x,y,133,137);
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(let stream=0;stream<2;stream++) {
    // 保留每个发射器的双层速率和粒子寿命。
    for(const [rate,life,size,speed] of [[55,.5,15,10],[50,.3,8,77]]) {
      const first=Math.floor(Math.max(0,elapsed-life)*rate);
      for(let j=first;j<=elapsed*rate;j++) {
        const born=j/rate,age=elapsed-born,f=age/life;
        if(f>=1)continue;
        const [a,b]=rimPoint(born,stream), angle=j*2.399963+stream;
        const px=x+a+Math.cos(angle)*(4+speed*age),py=y+b+Math.sin(angle)*(5+speed*age);
        ctx.globalAlpha=(1-f)*.8;
        const r=size*(1-.56*f);
        art.frame(ctx,'part_shine_blob',px,py,r,r);
      }
    }
  }
  ctx.restore();
}
