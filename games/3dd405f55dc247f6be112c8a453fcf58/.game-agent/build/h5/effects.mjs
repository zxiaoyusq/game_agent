import {fetchLocal,image,originalBase} from './art.mjs';
const props=['SPAWN_RATE','SIZE_X','SIZE_Y','PARTICLE_LIFE_TIME','PARTICLE_SIZE','PARTICLE_SPEED','PARTICLE_ALPHA'];
export const compactEmitters=defs=>defs.map(e=>[e.frame,e.duration,e.delay,e.max,e.x,e.y,+e.add,
  ...props.map(k=>{const p=e.props['EMITTER_KEY_'+k];return p?[p.points[0]?.[1]??null,p.spread]:null;}),
  e.props.PARTICLE_KEY_SCALE?.points??null,e.props.PARTICLE_KEY_ALPHA?.points??null]);
const unpackEmitters=defs=>defs.map(([frame,duration,delay,max,x,y,add,...data])=>({frame,duration,delay,max,x,y,add,
  props:{...Object.fromEntries(props.flatMap((k,i)=>data[i]?[['EMITTER_KEY_'+k,{points:[[0,data[i][0]]],spread:data[i][1]}]]:[])),
    PARTICLE_KEY_SCALE:{points:data[props.length]},PARTICLE_KEY_ALPHA:{points:data[props.length+1]}}}));
const num='([-+.\\deE]+)';
const scalar=(text,key,otherwise=0)=>Number(text.match(new RegExp(`\\b${key}: ${num}`))?.[1]??otherwise);
function blocks(text,key) {
  const start=new RegExp(`\\b${key}\\s*\\{`,'g');
  const out=[];
  for (let m; (m=start.exec(text));) {
    let depth=1,i=start.lastIndex;
    for (;i<text.length&&depth;i++) { if(text[i]==='{') depth++; if(text[i]==='}') depth--; }
    out.push(text.slice(start.lastIndex,i-1)); start.lastIndex=i;
  }
  return out;
}
export function readEmitters(text) {
  return blocks(text,'emitters').map(e=>{
    const prop={};
    for (const scope of ['properties','particle_properties']) for(const p of blocks(e,scope)) {
      const key=p.match(/\bkey: (\w+)/)?.[1];
      if (key) prop[key]={points:blocks(p,'points').map(s=>[scalar(s,'x'),scalar(s,'y')]),spread:scalar(p,'spread')};
    }
    const pos=blocks(e,'position')[0]||'';
    return {frame:e.match(/\banimation: "([^"]+)"/)?.[1],props:prop,duration:scalar(e,'duration',.1),
      delay:scalar(e,'start_delay'),max:scalar(e,'max_particle_count',16),x:scalar(pos,'x'),y:scalar(pos,'y'),
      add:e.includes('BLEND_MODE_ADD'),loop:e.includes('PLAY_MODE_LOOP')};
  });
}
function linear(pts,t,def) {
  if (!pts?.length) return def;
  let i=1; while(i<pts.length && t>pts[i][0]) i++;
  if (i>=pts.length) return pts.at(-1)[1];
  const [x,a]=pts[i-1],[y,b]=pts[i];
  return a+(b-a)*Math.max(0,(t-x)/(y-x||1));
}
// Render the current cycle plus any older births still alive; never queue an unbounded stream.
export function drawParticleCycle(draw, {period,particles,end}, age) {
  let painted=0;
  for(let t=age%period;t<=Math.min(age,end)+1e-9;t+=period) painted+=draw(particles,t);
  return painted;
}
export async function loadEffects(art) {
  const defs=(await fetchLocal('h5/particles.json')).map(unpackEmitters);
  const glow=art.pictures.get('collections/blur')??await image(originalBase+'images/collections/blur.png');
  const particle=(e,x,y,i,n)=>{
    const random=(key,d)=>{
      const property=e.props['EMITTER_KEY_'+key];
      return (property?.points[0]?.[1]??d) + (Math.random()-.5)*(property?.spread??0);
    };
    const radial=Math.random()*Math.PI*2;
    return {x:x+e.x+Math.cos(radial)*Math.random()*random('SIZE_X',12)/2,
      y:y-e.y+Math.sin(radial)*Math.random()*random('SIZE_Y',12)/2,
      life:Math.max(.04,random('PARTICLE_LIFE_TIME',.4)),size:random('PARTICLE_SIZE',40),
      speed:random('PARTICLE_SPEED',35),alpha:random('PARTICLE_ALPHA',1),angle:radial,
      start:e.delay+i/n*e.duration,e};
  };
  const burst=(index,x,y)=>defs[index].flatMap(source=>{
    const e=source;
    const rate=e.props.EMITTER_KEY_SPAWN_RATE?.points[0]?.[1]??0;
    const n=Math.min(e.max,Math.max(1,Math.round(rate*e.duration)));
    return Array.from({length:n},(_,i)=>particle(e,x,y,i,n));
  });
  function draw(ctx,particles,time) {
    let painted=0;
    for (const p of particles) {
      const t=time-p.start, f=t/p.life;
      if(f<0||f>=1) continue;
      const e=p.e, scale=linear(e.props.PARTICLE_KEY_SCALE?.points,f,1-f*.5);
      const opacity=linear(e.props.PARTICLE_KEY_ALPHA?.points,f,1-f);
      if(opacity<=0)continue;
      const x=p.x+Math.cos(p.angle)*p.speed*t,y=p.y+Math.sin(p.angle)*p.speed*t;
      const size=Math.max(1,p.size*scale), img=e.frame==='blur' || (e.frame==='anim'&&(e.ui||e.fuse)) ? glow : null;
      ctx.save(); ctx.globalAlpha=Math.min(1,Math.max(0,p.alpha*opacity));
      if (e.add) ctx.globalCompositeOperation='lighter';
      if (img) {ctx.drawImage(img,x-size/2,y-size/2,size,size);painted++;}
      else if(art.frame(ctx,e.frame,x,y,size,size,p.angle,e.ui?['gui',e.frame]:undefined))painted++;
      ctx.restore();
    }
    return painted;
  }
  const paths={bomb:'bomb_explosion/bomb_explosion',fuse:'bomb_barker/bomb_barker',rocket:'rockets/expl_rocket',trail:'rockets/fly_rocket',tips:'tutorial_tips',gift:'gift_popup'};
  const emitters=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key,path])=>[
    key,readEmitters(await fetchLocal(`defold/sources/game/particles/${path}.particlefx`,'text')).map(e=>({...e,ui:key==='tips'||key==='gift'}))
  ])));
  if (!art.theme) await Promise.all(Object.values(emitters).flat().filter(e=>e.ui&&e.frame!=='anim').map(e=>art.fallback('gui',e.frame).ready));
  const effect=(key,x,y)=>emitters[key].flatMap(e=>{
    const rate=e.props.EMITTER_KEY_SPAWN_RATE?.points[0]?.[1]??0;
    const n=Math.min(e.max,Math.max(1,Math.round(rate*e.duration)));
    return Array.from({length:n},(_,i)=>particle(e,x,y,i,n));
  });
  const fuseCycles=()=>emitters.fuse.filter(e=>e.loop&&e.duration>0).map(source=>{
    const e={...source,fuse:true};
    const rate=e.props.EMITTER_KEY_SPAWN_RATE;
    const perSecond=rate.points[0][1]+(Math.random()-.5)*rate.spread;
    const n=Math.min(e.max,Math.max(1,Math.round(perSecond*e.duration)));
    const particles=Array.from({length:n},(_,i)=>particle(e,0,0,i,n));
    return {period:e.duration,particles,end:Math.max(...particles.map(p=>p.start+p.life))};
  });
  function drawFuse(ctx,cycles,age,x,y,scale){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    // Anchor over the fuse tip; do not wash out the turn count below it.
    ctx.beginPath();ctx.rect(-49,-52,66,73);ctx.clip();
    const painted=cycles.reduce((n,cycle)=>n+drawParticleCycle((p,t)=>draw(ctx,p,t),cycle,age),0);
    ctx.restore();return painted;
  }
  return {burst,draw,effect,fuseCycles,drawFuse};
}

// Limited Spine JSON player for the shipped tutorial rig: region and weighted mesh slots.
// No generic Spine runtime, constraints, deform or custom materials are assumed.
const radians=n=>n*Math.PI/180;
function track(keys,t,k,d) {
  if (!keys || (keys[0].time??0)>t) return d;
  let i=1; while(i<keys.length && (keys[i].time??0)<=t) i++;
  const a=keys[i-1], b=keys[i];
  if (!b||a.curve==='stepped') return a[k]??d;
  const f=(t-(a.time??0))/((b.time??0)-(a.time??0)||1);
  return (a[k]??d)+((b[k]??d)-(a[k]??d))*f;
}
function mul(p,q) {
  return [p[0]*q[0]+p[2]*q[1],p[1]*q[0]+p[3]*q[1],p[0]*q[2]+p[2]*q[3],p[1]*q[2]+p[3]*q[3],
    p[0]*q[4]+p[2]*q[5]+p[4],p[1]*q[4]+p[3]*q[5]+p[5]];
}
const xy=(p,x,y)=>[p[0]*x+p[2]*y+p[4],p[1]*x+p[3]*y+p[5]];
function triangle(ctx,img,src,dst) {
  const [[u,v],[U,V],[W,X]]=src,[[x,y],[a,b],[c,d]]=dst;
  const j=U-u,k=V-v,l=W-u,m=X-v,det=j*m-k*l;
  if (Math.abs(det)<1e-4) return;
  const A=((a-x)*m-(c-x)*k)/det, C=((c-x)*j-(a-x)*l)/det;
  const B=((b-y)*m-(d-y)*k)/det, D=((d-y)*j-(b-y)*l)/det;
  // 抗锯齿会在相邻三角形之间露出背景。只让裁剪区域微量重叠，蒙皮 UV 和顶点不变。
  const midX=(x+a+c)/3,midY=(y+b+d)/3;
  ctx.save();
  const priorMatrix=ctx.getTransform();
  ctx.translate(midX,midY);ctx.scale(1.16,1.16);ctx.translate(-midX,-midY);
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.lineTo(c,d);ctx.closePath();ctx.clip();
  ctx.setTransform(priorMatrix);
  ctx.transform(A,B,C,D,x-A*u-C*v,y-B*u-D*v);ctx.drawImage(img,0,0);ctx.restore();
}
export async function loadRig(path,art) {
  const rig=await fetchLocal(path);
  const skins=rig.skins.find(a=>a.name==='default').attachments;
  const names=new Set(Object.values(skins).flatMap(slot=>Object.entries(slot).map(([name,def])=>def.path??name)));
  const imgs=Object.fromEntries(await Promise.all([...names].map(async name=>[name,await art.rigImage(name)])));
  const end=node=>Array.isArray(node)?Math.max(0,...node.map(n=>n.time??end(n))):node&&typeof node==='object'?Math.max(0,...Object.values(node).map(end)):0;
  const durations=Object.fromEntries(Object.entries(rig.animations).map(([key,anim])=>[key,end(anim)]));
  // 半透明蒙皮先在同一层合成，再统一应用插槽透明度，避免重复叠加的明线。
  let layer;
  const idx=new Map(rig.bones.map((b,i)=>[b.name,i]));
  function draw(ctx,x,y,second,kind, {loop=true,scale=.48,anchor}={}) {
    const anim=rig.animations[kind];if(!anim)return false;
    const duration=durations[kind];
    const t=duration>0?(loop?second%duration:Math.min(second,duration)):0;
    const mats=[];
    for (const b of rig.bones) {
      const a=anim.bones?.[b.name];
      const r=radians((b.rotation??0)+track(a?.rotate,t,'value',0));
      const sy=(b.scaleY??1)*track(a?.scale,t,'y',1),sx=(b.scaleX??1)*track(a?.scale,t,'x',1);
      const m=[Math.cos(r)*sx,Math.sin(r)*sx,-Math.sin(r)*sy,Math.cos(r)*sy,
        (b.x??0)+track(a?.translate,t,'x',0),(b.y??0)+track(a?.translate,t,'y',0)];
      mats.push(b.parent?mul(mats[idx.get(b.parent)],m):m);
    }
    // Anchor the rig at the animated tap point's setup origin, not at the large export bounds.
    const pivot=mats[idx.get(anchor)]??[1,0,0,1,0,0];
    ctx.save();ctx.translate(x-pivot[4]*scale,y+pivot[5]*scale);ctx.scale(scale,-scale);
    for (const slot of rig.slots) {
      const tr=anim.slots?.[slot.name], key=tr?.attachment?.filter(k=>(k.time??0)<=t).at(-1);
      const name=key?key.name:slot.attachment;
      const att=skins[slot.name]?.[name], im=imgs[att?.path??name];
      if(!att||!im) continue;
      const rgba=tr?.rgba?.map(k=>({...k,alpha:parseInt(k.color?.slice(6,8)??'ff',16)/255}));
      const alpha=track(rgba,t,'alpha',1);
      if (alpha<=0) continue;
      ctx.save();ctx.globalAlpha=alpha;
      const m=mats[idx.get(slot.bone)];
      if (att.type==='mesh') {
        const verts=[],vs=att.vertices; let j=0;
        for (let k=0;k<att.uvs.length;k+=2) {
          if(vs.length===att.uvs.length) { verts.push(xy(m,vs[j],vs[j+1]));j+=2;continue; }
          const n=vs[j++];let vx=0,vy=0;
          for(let q=0;q<n;q++) { const mi=mats[vs[j++]], [px,py]=xy(mi,vs[j++],vs[j++]), w=vs[j++];vx+=px*w;vy+=py*w; }
          verts.push([vx,vy]);
        }
        let surface=ctx,left=0,top=0;
        if(alpha<.999){
          if(!layer){
            const buffer=document.createElement('canvas');
            buffer.width=buffer.height=420;
            layer=buffer.getContext('2d');
          }
          surface=layer;
          left=Math.floor(Math.min(...verts.map(v=>v[0])))-4;
          top=Math.ceil(Math.max(...verts.map(v=>v[1])))+4;
          surface.setTransform(1,0,0,-1,-left,top);
          surface.clearRect(left,top-420,420,420);
        }
        for(let k=0;k<att.triangles.length;k+=3) {
          const ids=att.triangles.slice(k,k+3);
          triangle(surface,im,ids.map(i=>[att.uvs[2*i]*im.width,att.uvs[2*i+1]*im.height]),ids.map(i=>verts[i]));
        }
        if(surface!==ctx){
          ctx.scale(1,-1);
          ctx.drawImage(surface.canvas,left,-top);
        }
      } else {
        ctx.transform(...m);ctx.translate(att.x??0,att.y??0);ctx.rotate(radians(att.rotation??0));
        ctx.scale(att.scaleX??1,-(att.scaleY??1));const w=att.width??im.width,h=att.height??im.height;
        ctx.drawImage(im,-w/2,-h/2,w,h);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  return {durations,draw};
}
export async function loadGuide(art) {
  const rig=await loadRig('defold/sources/game/animations/finger/finger.spinejson',art);
  return {draw:(ctx,x,y,t,kind='finger_tap')=>rig.draw(ctx,x,y,t,kind==='swipe'?'finger_swipe':kind,{anchor:kind==='swipe'?undefined:'Dot_c',scale:kind==='swipe'?.26:.48})};
}
