import * as T from './vendor/three.module.js';
import {CELL,DECK as MATCH_DECK,COVER as MATCH_COVER,COLORS,center} from './sea-rules.js';
import {trainingFixtures} from './opening-fixtures.js';
import {makeDeckhand,poseDeckhand,deckhandPose} from './sea-model.js';
import {trackDeck} from './sea-camera.js';
import {seaInk} from './sea-ink.js';
import {inkPalette,inkLip,seaLight,seaFragment,roundedModule,pontoonArt,deckMarkings,serviceFixtures} from './maritime.js'; // maritime-layer
import {launchWater as trainingWater,launchSeaFar,launchDeck as trainingDeck,launchMarks as trainingMarks,launchGate as curvedGate,launchRig} from './launch-art.js';
import {tideWorks} from './r2-view.js';
import {annex} from './r2-rules.js';
import {water,farWater,floatingDeck,deckPrint,groundGuides,saltRig,contactTexture,wetPrint} from './spray-deck-art.js';
import {sprayDeckFx} from './spray-deck-fx.js';
const noise=n=>((Math.sin(n*173.71+7.3)*43758.54)%1+1)%1;
export function seaView(canvas,{deck:DECK=MATCH_DECK,cover:COVER=MATCH_COVER,training=false,hood,advanced=false}={}){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});
  const scene=new T.Scene(),camera=training?new T.PerspectiveCamera(55.4,1,.10,110):new T.OrthographicCamera(-7,7,12,-12,.1,110);
  scene.background=new T.Color(0x72e1ef);
  scene.add(new T.HemisphereLight(0xf0fcff,0xa8bfd9,2.0));
  const sun=new T.DirectionalLight(0xfff0dc,2.35);sun.position.set(-7,13,5);scene.add(sun);
  // One water mesh, no reflection target or readbacks. World-space bands drift on two axes.
  const surf=new T.Mesh(new T.PlaneGeometry(85,85),new T.ShaderMaterial({uniforms:{t:{value:0}},vertexShader:`varying vec2 p; void main(){p=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float t; varying vec2 p; void main(){vec2 q=p; float a=sin(q.x*.39+q.y*.22+t*.55)*.65+sin(q.y*.47-q.x*.26-t*.42)*.35; float w=sin(q.x*.74+q.y*3.7+a*2.+t*.63)*sin(q.y*.83-q.x*.33-t*.68);float streak=smoothstep(.83,.99,w); float band=sin(q.y*.35+q.x*.14+a)*.5+.5; vec3 water=mix(vec3(.02,.42,.75),vec3(.04,.68,.83),band*.75+a*.13);water+=streak*vec3(.21,.28,.26);gl_FragColor=vec4(water,1.);}` }));
  surf.rotation.x=-Math.PI/2;surf.position.set(6,-2.3,9);if(!training)surf.renderOrder=.5;scene.add(surf);
  scene.background.setHex(seaLight.sky);scene.children[0].color.setHex(seaLight.ambient[0]);scene.children[0].groundColor.setHex(seaLight.ambient[1]);scene.children[0].intensity=seaLight.ambient[2];sun.color.setHex(seaLight.key[0]);sun.intensity=seaLight.key[1];surf.material.fragmentShader=seaFragment; // maritime-layer
  const boxes=[],cyls=[];
  const rounded=[];
  const roundedPart=(...p)=>rounded.push(p);
  if(training){surf.position.y=-.82;surf.material.fragmentShader=advanced?water:trainingWater;scene.background.setRGB(...(advanced?farWater:launchSeaFar),T.SRGBColorSpace);sun.intensity=1.65;}
  if(training)(advanced?floatingDeck:trainingDeck)(DECK,COVER,b,c,roundedPart);
  else pontoonArt(DECK,COVER,false,hood,b,c,roundedPart);
  function b(x,y,z,w,h,d,c){boxes.push([x,y,z,w,h,d,c]);}
  function c(x,y,z,w,h,d,col){cyls.push([x,y,z,w,h,d,col]);}
  const ivory=0xe8e9db,blue=0x194157,under=0x426779,orange=0xeaa656,mid=0x89a8a7;
  if(false){ // maritime-layer
  DECK.forEach(([l,t,r,d],i)=>{
    const w=r-l,h=d-t,x=(l+r)/2,z=(t+d)/2;
    b(x,-.21,z,w,.42,h,i%2?0xdbdfd4:ivory);
    b(x,-.56,z,w+.12,.27,h,blue);b(x,-.81,z,w-.35,.21,h-.12,under);
    for(const s of [l+.14,r-.14]){
      b(s,.009,z,.13,.016,h-.07,i%2?orange:mid);
      for(let p=t+.45;p<d-.16;p+=.63)b(s,.022,p,.045,.014,.17,blue);
      for(let p=t+.48;p<d-.18;p+=1.34)b(s,-.18,p,.25,.28,.12,ivory);
    }
    for(const p of [t+.56,d-.57])for(const s of [l+.74,r-.74]){
      c(s,-1.48,p,.27,1.53,.27,blue);c(s,-1.04,p,.385,.17,.385,orange);c(s,-2.09,p,.36,.26,.36,under);
    }
    if(i%2&&w>9){for(const s of [l+.38,r-.38]){
      for(const p of [t+.22,t+.92,d-.9,d-.22])b(s,.20,p,.09,.44,.09,blue);
      for(const p of [t+.57,d-.57])b(s,.39,p,.11,.09,.82,orange);
    }}
    for(let p=t+.45;p<d;p+=1.02)for(const s of [-1,0,1])b(x+s*(training?w/3:2.05),.009,p,training?w/3-.16:1.94,.014,.025,0xb2beb9);
  });
  COVER.forEach(([l,t,r,d],i)=>{
    const x=(l+r)/2,z=(t+d)/2,w=r-l,h=d-t,y=i===2?.85:.68;
    b(x,.028,z,w,.055,h,under);b(x,y/2,z,w-.12,y,h-.12,0x718d93);
    b(x,y,z,w-.04,.16,h-.04,blue);b(x,y+.09,z,w-.23,.06,h-.22,0xaad5ce);
    b(x,y+.125,z,w*.55,.024,h*.49,0xc8e1d7);
    for(const p of [-1,1])for(const q of [-1,1])b(x+p*(w*.5-.14),y+.12,z+q*(h*.5-.15),.16,.075,.16,orange);
    for(let a=l+.38;a<r-.15;a+=.23)b(a,.37,d-.05,.11,.31,.05,blue);
  });
  } // maritime-layer
  // Bow and stern typography lives on a small local texture; no imported art.
  const tex=(cv)=>{const v=new T.CanvasTexture(cv);v.colorSpace=T.SRGBColorSpace;v.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return v;};
  function layer(texture,y){const g=new T.Mesh(new T.PlaneGeometry(12,18),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));g.rotation.x=-Math.PI/2;g.position.set(6,y,9);scene.add(g);return g;}
  layer(tex(training?(advanced?deckPrint(COVER):trainingMarks(COVER)):deckMarkings(DECK,false,hood)),.026).renderOrder=1; // maritime-layer
  if(!training&&!rounded.length){ // maritime-replace
  const signs=document.createElement('canvas');signs.width=768;signs.height=1152;
  const sign=signs.getContext('2d');
  function legend(x,z,n,caption,color){
    sign.save();sign.translate(x*64,z*64);sign.fillStyle=color;sign.textAlign='center';sign.font='900 84px system-ui';sign.fillText(n,0,12);sign.font='bold 16px system-ui';sign.fillText(caption,0,41);sign.fillRect(-56,22,112,3);sign.restore();
  }
  legend(6,1.46,'02','RED  /  NORTH BERTH','#a24749');legend(6,16.64,'01','BLUE  /  SOUTH BERTH','#28577c');
  sign.font='800 14px system-ui';sign.fillStyle='#42676b';sign.fillText('←  WEST BYPASS',110,572);sign.fillText('EAST BYPASS  →',531,572);
  layer(tex(signs),.026).renderOrder=1;
  }
  const ink=training?document.createElement('canvas'):null,ps=32;
  if(ink){ink.width=12*ps;ink.height=18*ps;}
  const ctx=training?ink.getContext('2d'):null,texture=training?tex(ink):null;
  if(training)layer(texture,.037).renderOrder=2;
  const paintCells=training?redraw:seaInk(scene,DECK,COVER);
  let own=[0,'#2264df','#d5324d'],dark=[0,'#104098','#9f243c'],rim=[0,'#85caff','#ff8b94']; // maritime-replace
  ({own,dark,rim}=inkPalette); // maritime-layer
  let version=-1,worldRef;
  function redraw(world){
    ctx.clearRect(0,0,ink.width,ink.height);ctx.save();ctx.scale(ps/64,ps/64);ctx.beginPath();
    (advanced?[...DECK,...annex]:DECK).forEach(([l,t,r,b])=>ctx.rect(l*64,t*64,(r-l)*64,(b-t)*64));ctx.clip();
    for(const [l,t,r,b] of COVER){ctx.clearRect(l*64,t*64,(r-l)*64,(b-t)*64);}
    function each(pass){for(let i=0;i<world.cells.length;i++){
      const team=world.cells[i];if(team<=0)continue;
      const [x,z]=center(i);pass(i,team,x*64,z*64);
    }}
    function blob(i,x,y,s){ctx.beginPath();for(let j=0;j<20;j++){
      const a=j*Math.PI/10,k=s*(inkLip[0]+inkLip[1]*noise(i*23+j));const p=x+Math.cos(a)*k,q=y+Math.sin(a)*k; // maritime-replace
      if(j===0)ctx.moveTo(p,q);else ctx.lineTo(p,q);
    }ctx.closePath();ctx.fill();}
    // The training primer is continuous across its wet tiles. Clip it to the
    // physical deck/cover like regular paint, and never draw over lost ink.
    if(hood&&world.primer){
      ctx.fillStyle=dark[1];
      for(const i of world.primer)if(world.cells[i]===1){
        const [x,z]=center(i);ctx.fillRect((x-CELL/2)*64,(z-CELL/2)*64,CELL*64,CELL*64);
      }
    }
    if(advanced)wetPrint(ctx,world);
    else{
    each((i,t,x,y)=>{ctx.fillStyle=dark[t];blob(i,x,y,26);});
    each((i,t,x,y)=>{ctx.fillStyle=own[t];blob(i,x,y-1.4,24);});
    each((i,t,x,y)=>{
      ctx.fillStyle=rim[t];ctx.globalAlpha=.40+noise(i+3)*.25;
      for(let j=0;j<3;j++){
        const k=i*37+j;ctx.beginPath();ctx.ellipse(x-15+noise(k)*25,y-12+noise(k+7)*18,1.6+noise(k+1)*3.2,.9+noise(k+5)*1.15,-.52,0,Math.PI*2);ctx.fill();
      }
      ctx.globalAlpha=1;
    });
    }
    for(const [l,t,r,b] of COVER)ctx.clearRect(l*64,t*64,(r-l)*64,(b-t)*64);
    ctx.restore();texture.needsUpdate=true;
  }
  if(false){ // maritime-replace
    // An off-deck tide gauge gives the launch berth an asymmetrical landmark.
    c(2.25,-1.72,13.1,.74,1.28,.74,blue);c(2.25,-.78,13.1,.46,.94,.46,ivory);
    c(2.25,-.61,13.1,.48,.17,.48,orange);b(2.25,-.22,13.1,.94,.16,.25,blue);
  }
  const fixtures=hood&&rounded.length===0&&trainingFixtures(scene,hood); // maritime-replace
  if(false) // maritime-layer
  for(const [x,z] of [[.22,2.5],[11.7,4],[-.28,10.7],[12.2,11.8],[1,16.2],[10.8,17.3],[5,-2],[8,20.6]]){
    c(x,-2.27,z,.4,.27,.4,blue);c(x,-2.07,z,.28,.19,.28,orange);c(x,-1.91,z,.1,.3,.1,ivory);
  }
  const temp=new T.Object3D(),color=new T.Color();
  function batch(geo,rows,material=new T.MeshLambertMaterial()){const m=new T.InstancedMesh(geo,material,rows.length);
    rows.forEach(([x,y,z,w,h,d,col],i)=>{temp.position.set(x,y,z);temp.rotation.set(0,0,0);temp.scale.set(w,h,d);temp.updateMatrix();m.setMatrixAt(i,temp.matrix);m.setColorAt(i,color.setHex(col));});scene.add(m);return m;
  }
  const solid=new T.MeshLambertMaterial(),boxGeo=new T.BoxGeometry(),cylGeo=new T.CylinderGeometry(1,1,1,8),roundedGeo=roundedModule();
  function deckBatch(geo,rows){
    if(training){batch(geo,rows);return;}
    // Assign whole instances to spatial buckets; their true bounds are still used.
    const bands=new Map();
    for(const row of rows){const key=Math.floor(row[2]/3);if(!bands.has(key))bands.set(key,[]);bands.get(key).push(row);}
    for(const band of bands.values()){const m=batch(geo,band,solid);m.frustumCulled=false;m.computeBoundingBox();staticDeck.push(m);}
  }
  const staticDeck=[];
  deckBatch(boxGeo,boxes);deckBatch(cylGeo,cyls);deckBatch(roundedGeo,rounded);
  const clip=new T.Frustum(),clipMatrix=new T.Matrix4(),particleBounds=new T.Sphere(new T.Vector3(),.11);
  const service=hood&&serviceFixtures(scene,hood,batch,{legacyBeacon:!advanced}),gate=training&&hood&&!advanced&&curvedGate(scene,hood);
  const tide=advanced&&tideWorks(scene,hood),guide=advanced&&groundGuides(scene);
  const shadowGeo=(advanced?new T.PlaneGeometry(2,2):new T.CircleGeometry(1,16)).rotateX(-Math.PI/2);
  const shadow=new T.InstancedMesh(shadowGeo,new T.MeshBasicMaterial({color:0x142640,map:advanced?tex(contactTexture()):null,opacity:advanced?.55:.30,transparent:true,depthWrite:false}),training?2:4);shadow.frustumCulled=false;shadow.renderOrder=3;scene.add(shadow);
  const rigs=(training?[1,2]:[1,2,1,2]).map((team,i)=>{const r=makeDeckhand(team,Number(i>=2),training,training?(advanced?saltRig:launchRig):undefined);scene.add(r.root);return r;});
  const liquid=advanced?sprayDeckFx(scene):null;
  const fx=new T.InstancedMesh(training?new T.SphereGeometry(1,8,6):new T.IcosahedronGeometry(1,0),training?new T.MeshPhongMaterial({shininess:52,specular:0xc4f4ff}):new T.MeshBasicMaterial(),training?256:176);fx.count=0;fx.frustumCulled=false;scene.add(fx);
  const particles=[],follow={x:0,z:0,px:0,pz:0};let t=0,lastWorld,width,height,lastDraw=0;
  function bursts(events,exchange=false){
    if(liquid){liquid.bursts(events,exchange);return;}
    for(const e of events){
      const ink=e.team===1?0x218af7:0xef3051;
      if(e.type==='spray')for(let i=0;i<(training?15:13);i++)particles.push({kind:0,age:-i*(training?.006:.012),time:e.flightTicks?e.flightTicks/30:training?.14:.20,start:e.from,end:e.end,seed:i+e.tick,c:training?(i%5===3?(e.team===1?0x8ce3ff:0xff9aaf):ink):COLORS[e.team]});
      if(e.type==='splat'||e.type==='hit')for(let i=0;i<(e.type==='hit'?(training?12:8):(training?4:3));i++)particles.push({kind:e.type==='hit'?2:1,age:0,start:[e.x,e.type==='hit'?.72:.06,e.z],seed:i+e.tick*.63,c:training?(i%4===0?0xd9f6ff:ink):e.type==='hit'?0xffe5a6:COLORS[e.team]});
    }
    const cap=training?256:176;if(particles.length>cap)particles.splice(0,particles.length-cap);
  }
  function frame(world,dt){
    if(worldRef!==world||version!==world.version){paintCells(world);version=world.version;worldRef=world;}
    const newRound=lastWorld!==world;
    if(newRound){lastWorld=world;particles.length=0;liquid?.reset?.();t=0;}
    t+=dt;surf.material.uniforms.t.value=t;
    const w=canvas.clientWidth,h=canvas.clientHeight,resized=width!==w||height!==h;
    if(resized){width=w;height=h;renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));renderer.setSize(w,h,false);}
    trackDeck(camera,world,dt,w,h,follow,newRound||resized);
    if(!training){
      clip.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      for(const m of staticDeck)m.visible=clip.intersectsBox(m.boundingBox);
    }
    if(fixtures)fixtures(world); // maritime-replace
    if(service)service(world);
    if(gate){if(!world.advanced||!world.checkpoints.hit||world.tick-world.checkpoints.hit.tick<12)gate(world);else gate({entry:{}});}
    if(tide)tide(world);
    if(guide)guide(world);
    rigs.forEach((r,i)=>{if(!world.units[i])r.root.visible=false;});
    world.units.forEach((u,i)=>{
      poseDeckhand(rigs[i],u,world.tick,dt,newRound);rigs[i].root.scale.y=u.dive?(hood?.23:.68):1;temp.position.set(u.x+.08,.045,u.z+.10);temp.rotation.set(0,0,0);temp.scale.set(u.out?0:.43,1,u.out?0:.35);temp.updateMatrix();shadow.setMatrixAt(i,temp.matrix); // maritime-replace
    });shadow.count=world.units.length;shadow.instanceMatrix.needsUpdate=true;
    let n=0;
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.age+=dt;
      const life=p.kind===0?p.time:p.kind===1?.26:.35;
      if(p.age>life){particles.splice(i,1);continue;}if(p.age<0)continue;
      const s=p.age/life,[x,y,z]=p.start, a=noise(p.seed)*6.28;
      temp.rotation.set(0,0,0);
      if(p.kind===0){const [ex,ey,ez]=p.end,spread=(.14+noise(p.seed+1)*.25)*s*s;temp.position.set(x+(ex-x)*s+Math.cos(a)*spread,y+(ey-y)*s+(training?.56:.17)*s*(1-s)*3,z+(ez-z)*s+Math.sin(a)*spread);
        if(training){const q=.044+noise(p.seed+2)*.047;temp.scale.set(q,q*.83,q*(2.15-s));temp.rotation.y=Math.atan2(ex-x,ez-z);}
        else temp.scale.set(.074,.055,.088);
      }else{const d=s*(p.kind===1?.34:.63)*(training?.55+noise(p.seed+6):1);temp.position.set(x+Math.cos(a)*d,y+4*s*(1-s)*(p.kind===1?.21:.51),z+Math.sin(a)*d);const q=.09*(1-s*.68);temp.scale.set(q,q*(training?1.45:1),q);}
      if(!training&&!clip.intersectsSphere(particleBounds.set(temp.position,.11)))continue;
      temp.updateMatrix();fx.setMatrixAt(n,temp.matrix);fx.setColorAt(n,color.setHex(p.c));n++;
    }
    fx.count=n;fx.instanceMatrix.needsUpdate=true;if(fx.instanceColor)fx.instanceColor.needsUpdate=true;
    liquid?.frame(world.tick);
    const start=performance.now();renderer.render(scene,camera);lastDraw=performance.now()-start;
  }
  const ray=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),0),point=new T.Vector3(),ndc=new T.Vector2();
  function mouseAim(x,y,u){const b=canvas.getBoundingClientRect();ndc.set((x-b.left)/b.width*2-1,1-(y-b.top)/b.height*2);ray.setFromCamera(ndc,camera);return ray.ray.intersectPlane(ground,point)?[point.x-u.x,point.z-u.z]:[0,0];}
  function project(x,y,z){return point.set(x,y,z).project(camera);}
  function metrics(){return {...renderer.info.render,drawMs:lastDraw,buffer:[canvas.width,canvas.height],geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures};}
  function outlet(i){return rigs[i].outlet.getWorldPosition(point).toArray();}
  function rigState(i){return {outlet:outlet(i),pose:deckhandPose(rigs[i])};}
  function framing(){return {target:[follow.x,follow.z],span:training?2*Math.hypot(camera.position.y,camera.position.z-follow.z)*Math.tan(camera.fov*Math.PI/360)*camera.aspect:camera.right-camera.left,projection:training?'perspective':'orthographic',fov:training?camera.fov:null,...(advanced?{close:follow.close,guide:follow.guide}:null)};}
  return {frame,bursts,mouseAim,project,metrics,outlet,rigState,framing,pulses:()=>liquid?.pulses()??[]};
}
