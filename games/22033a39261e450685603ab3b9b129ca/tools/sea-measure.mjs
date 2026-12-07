// Injected only into the loopback browser run, never into the shipped build.
export function measure({renderer,scene,camera,rigs,canvas,surface,DECK,T,u,grab}){
  const width=canvas.width,height=canvas.height,w=canvas.clientWidth,h=canvas.clientHeight;
  const scratch=document.createElement('canvas');scratch.width=width;scratch.height=height;
  const ctx=scratch.getContext('2d',{willReadFrequently:true});
  const pixels=()=>{renderer.render(scene,camera);ctx.clearRect(0,0,width,height);ctx.drawImage(canvas,0,0);return ctx.getImageData(0,0,width,height).data;};
  const rig=rigs[0],visible=rig.root.visible;
  // Exclude the team ground ring from both passes: count every body/equipment
  // pixel that actually survives depth testing, including antialiasing.
  const halo=rig.halo.visible;rig.halo.visible=false;
  const body=pixels();rig.root.visible=false;const noBody=pixels();
  rig.root.visible=visible;rig.halo.visible=halo;renderer.render(scene,camera);
  const png=grab?canvas.toDataURL():undefined;
  let x0=width,y0=height,x1=-1,y1=-1,count=0;
  for(let i=0;i<width*height;i++){
    const j=i*4;if(Math.max(Math.abs(body[j]-noBody[j]),Math.abs(body[j+1]-noBody[j+1]),Math.abs(body[j+2]-noBody[j+2]))<=4)continue;
    const x=i%width,y=(i/width)|0;x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);count++;
  }
  const hud=document.querySelector('.hud')?.getBoundingClientRect().bottom??0;
  const controls=document.querySelector('.console,.controls').getBoundingClientRect().top;
  const ray=new T.Raycaster(), at=new T.Vector3(), ground=new T.Plane(new T.Vector3(0,1,0),0);
  const ndc=new T.Vector2(),total={walk:0,cover:0,water:0},open={...total};
  for(let y=2;y<h;y+=4)for(let x=2;x<w;x+=4){
    ray.setFromCamera(ndc.set(x/w*2-1,1-y/h*2),camera);ray.ray.intersectPlane(ground,at);
    const k=surface(at.x,at.z)?'walk':DECK.some(([l,t,r,b])=>at.x>=l&&at.x<r&&at.z>=t&&at.z<b)?'cover':'water';
    total[k]++;if(y>=hud&&y<controls)open[k]++;
  }
  const xy=(x,y,z)=>{const p=at.set(x,y,z).project(camera);return [(p.x+1)*w/2,(1-p.y)*h/2];};
  // Find the longest visible continuous walkable ray from the player (excludes cover/water).
  let lane=null;
  for(let i=0;i<32;i++){
    const a=Math.PI*i/16,dx=Math.sin(a),dz=Math.cos(a);let length=0;
    for(let s=.15;s<=5.25;s+=.15){
      const x=u.x+dx*s,z=u.z+dz*s,[px,py]=xy(x,0,z);
      if(px<12||px>w-12||py<hud+10||py>controls-10||!surface(x,z)||!surface(x+dz*.29,z-dx*.29)||!surface(x-dz*.29,z+dx*.29))break;
      length=s;
    }
    if(!lane||length>lane.length)lane={length,end:xy(u.x+dx*length,0,u.z+dz*length)};
  }
  const ratio=(part,whole)=>part.walk/Object.values(whole).reduce((a,b)=>a+b,0);
  return {png,bbox:count?{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,pixels:count}:null,
    walkFull:ratio(total,total),walkOpen:ratio(open,open),walkUncovered:ratio(open,total),total,open,
    safe:[hud,controls],foot:xy(u.x,.02,u.z),lane,
    projected:rigs.map(r=>xy(r.root.position.x,1,r.root.position.z))};
}

export function installMeasure(ctx){
 return ctx.route('**/sea-view.js',async route=>{
  const res=await route.fetch();const src=await res.text();
  const hook=`window.measureSea=(u,grab)=>(${measure.toString()})({renderer,scene,camera,rigs,canvas,surface:lastWorld.surface??((x,z)=>DECK.some(([l,t,r,b])=>x>=l&&z>=t&&x<r&&z<b)&&!COVER.some(([l,t,r,b])=>x>=l&&z>=t&&x<r&&z<b)),DECK,T,u,grab});`;
  if(!src.includes('return {frame,bursts'))throw Error('Breakwater measurement hook not found');
  await route.fulfill({response:res,body:src.replace('return {frame,bursts',hook+'\n  return {frame,bursts')});
 });
}
