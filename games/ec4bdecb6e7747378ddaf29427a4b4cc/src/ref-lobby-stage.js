import * as T from './vendor/three.module.js';
import {teams} from './ref-lobby-result.js';

const unitBall = () => new T.SphereGeometry(1, 24, 16);
const finish = color => new T.MeshStandardMaterial({color, roughness:.62});
const group = (parent,x=0,y=0,z=0) => {
  const g = new T.Group(); parent.add(g); g.position.set(x,y,z); return g;
};
function part(g, geo, mat, x,y,z) {
  const mesh = new T.Mesh(geo,mat); mesh.position.set(x,y,z); g.add(mesh); return mesh;
}
function oval(g,mat,x,y,z,a,b,c) {
  const m = part(g,unitBall(),mat,x,y,z); m.scale.set(a,b,c); return m;
}
const box = (g,mat,x,y,z,w,h,d) => part(g,new T.BoxGeometry(w,h,d),mat,x,y,z);
const ring = (g,mat,x,y,z,a,b,h,n=32) => part(g,new T.CylinderGeometry(a,b,h,n),mat,x,y,z);
function softBox(g,mat,x,y,z,w,h,d,r=.12) {
  const a=w/2,b=h/2,s=new T.Shape();
  s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);
  s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
  const geo=new T.ExtrudeGeometry(s,{depth:d-2*r,bevelEnabled:true,bevelThickness:r,bevelSize:r*.52,bevelSegments:3,steps:1,curveSegments:6});
  geo.translate(0,0,-(d-2*r)/2); return part(g,geo,mat,x,y,z);
}
function actor(parent,color) {
  const g=group(parent), suit=finish(0xf6fcff), seams=finish(0xabbfda), ink=finish(color), visor=finish(0x102c53), purple=finish(0x784ad1), gold=finish(0xffcb25), amber=finish(0xffec80);
  for (const side of [-1,1]) {
    oval(g,seams,side*.38,.56,.01,.26,.53,.24);
    oval(g,suit,side*.42,.21,.18,.32,.23,.45).rotation.y=side*.17;
    oval(g,ink,side*.40,.11,.29,.305,.105,.33);
    oval(g,suit,side*.58,1.42,.02,.24,.46,.28).rotation.z=side*.34;
    oval(g,ink,side*.57,1.12,.45,.19,.20,.21);
  }
  softBox(g,ink,0,1.30,-.32,1.18,.99,.5,.20);
  oval(g,suit,0,1.20,.02,.65,.70,.40);
  oval(g,seams,0,1.70,.04,.54,.19,.40);
  oval(g,suit,0,2.56,-.065,1.00,.87,.73);
  oval(g,ink,0,2.46,.30,.955,.745,.58);
  for (const side of [-1,1]) {
    oval(g,seams,side*.92,2.53,.015,.15,.275,.25);
    oval(g,suit,side*.40,2.52,.766,.326,.352,.119).rotation.z=side*.09;
    oval(g,visor,side*.37,2.49,.871,.128,.174,.036);
    oval(g,suit,side*.37-.035,2.562,.902,.038,.048,.009);
  }
  oval(g,visor,0,2.156,.834,.095,.039,.018);
  const gun=group(g,.10,1.31,.65); gun.rotation.z=.24;gun.rotation.y=-.16;
  softBox(gun,purple,-.08,-.19,-.015,.27,.56,.34,.072).rotation.z=-.29;
  softBox(gun,gold,0,.08,0,1.54,.42,.43,.10);
  softBox(gun,amber,0,.30,-.02,.75,.14,.31,.055);
  ring(gun,purple,.73,.08,0,.265,.265,.24).rotation.z=Math.PI/2;
  ring(gun,visor,.86,.08,0,.17,.17,.04).rotation.z=Math.PI/2;
  ring(gun,purple,-.68,.08,0,.23,.23,.20).rotation.z=Math.PI/2;
  for(let i=0;i<3;i++) box(gun,purple,-.42+i*.18,.115,.222,.095,.13,.026);
  oval(g,ink,-.48,1.28,.89,.19,.17,.15);
  g.name='front-facing ink player'; return g;
}
function shadow(g,x,y,z,w,d) {
  const m=part(g,new T.PlaneGeometry(w,d),new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 p; void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 p; void main(){gl_FragColor=vec4(.10,.19,.30,.24*(1.-smoothstep(.06,.5,length(p))));}'}),x,y,z);
  m.rotation.x=-Math.PI/2;
}
function harbor(scene) {
  const pale=finish(0xf5fcff), edge=finish(0xbddef0), cobalt=finish(0x258af0), dark=finish(0x1967b8);
  const harbor=group(scene);
  const day=new T.Mesh(new T.SphereGeometry(130,32,20),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 p; void main(){vec3 d=normalize(p); float a=smoothstep(-.02,.33,d.y); vec3 c=mix(vec3(.65,.89,1.),vec3(.19,.60,.96),a);
    float cloud=smoothstep(.74,1.,sin(d.x*19.+sin(d.y*38.)*.6)*.62+sin(d.x*37.-d.y*24.)*.38);
    cloud*=smoothstep(.008,.036,d.y)*(1.-smoothstep(.046,.13,d.y)); gl_FragColor=vec4(mix(c,vec3(.95,.984,1.),cloud*.53),1.);}` }));
  day.renderOrder=-5;harbor.add(day);
  const sea=part(harbor,new T.PlaneGeometry(235,235),new T.ShaderMaterial({uniforms:{tick:{value:0}},
    vertexShader:'varying vec2 w; void main(){w=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float tick; varying vec2 w; void main(){vec2 q=w;
    float wave=sin(q.y*5.+sin(q.x*1.6+tick*.4)*1.8+tick*.8)*.48+sin(q.x*4.-q.y*3.-tick*.7)*.31+cos(q.y*10.+q.x*2.+tick)*.21;
    float farWater=smoothstep(5.,47.,length(w)); vec3 c=mix(vec3(.075,.44,.78),vec3(.28,.72,.94),farWater);
    c+=wave*.053*(1.-farWater)+vec3(.10,.18,.20)*smoothstep(.55,.87,wave)*(1.-farWater*.90); gl_FragColor=vec4(c,1.);}`}),0,-.54,0);
  sea.rotation.x=-Math.PI/2;
  softBox(harbor,edge,0,-.37,-.27,11.7,7.6,.33,.14).rotation.x=-Math.PI/2;
  softBox(harbor,pale,0,-.13,-.27,11.8,7.7,.26,.12).rotation.x=-Math.PI/2;
  for(const x of [-4.4,-2.2,2.2,4.4]) box(harbor,edge,x,.002,-.28,.018,.012,6.85);
  for(const z of [-3.41,3.01]) box(harbor,edge,0,.003,z,10.96,.014,.035);
  const pole=group(harbor,-1.73,0,-2.64);
  ring(pole,edge,0,.12,0,.23,.28,.23);ring(pole,pale,0,1.68,0,.036,.047,3.2);oval(pole,pale,0,3.30,0,.074,.074,.074);
  const flagGeo=new T.PlaneGeometry(1.46,.84,18,6);
  const flag=part(pole,flagGeo,new T.MeshStandardMaterial({color:0x086eec,side:T.DoubleSide,roughness:.87}),.74,2.80,0);
  const mark=group(flag,-.08,.02,.034);
  part(mark,new T.TorusGeometry(.144,.026,8,24),pale,0,0,0);
  box(mark,pale,0,0,.009,.29,.036,.013);
  const turrets=[-1,1].map(side=>{
    const g=group(harbor,side*3.73,.02,-1.61);g.rotation.y=side*.48;g.name='blue and white turret';
    shadow(g,0,.007,0,1.9,1.5);
    ring(g,edge,0,.09,0,.71,.76,.18,8);ring(g,pale,0,.25,0,.54,.63,.24,8);ring(g,cobalt,0,.43,0,.45,.50,.16,10);
    softBox(g,pale,0,.64,.015,.78,.45,.59,.12);
    ring(g,cobalt,0,.68,.37,.17,.19,.54).rotation.x=Math.PI/2;ring(g,pale,0,.68,.65,.202,.202,.18).rotation.x=Math.PI/2;
    ring(g,dark,0,.68,.747,.107,.107,.018).rotation.x=Math.PI/2; return g;
  });
  shadow(harbor,0,.008,.30,2.5,1.25);
  const player=actor(harbor,teams.blue);player.position.z=.40;
  return {harbor,player,turrets,pole,animate(t){
    sea.material.uniforms.tick.value=t;
    const p=flagGeo.attributes.position;
    for(let i=0;i<p.count;i++) { const w=(p.getX(i)+.73)/1.46; p.setZ(i,Math.sin(w*7-t*2.7)*w*.18); }
    p.needsUpdate=true;flagGeo.computeVertexNormals();
    const w=.65/1.46;
    mark.position.z=Math.sin(w*7-t*2.7)*w*.18+.04;
    player.position.y=Math.sin(t*2.2)*.036;
  }};
}

export function createStage(canvas) {
  const renderer=new T.WebGLRenderer({canvas, alpha:true, antialias:true});
  renderer.setClearColor(0,0); renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
  const scene=new T.Scene();
  scene.add(new T.HemisphereLight(0xf2fbff,0x9fa9c2,1.5));
  const key=new T.DirectionalLight(0xfff3dd,1.8);key.position.set(-4,8,6);scene.add(key);
  const rim=new T.DirectionalLight(0xc9e9ff,.84);rim.position.set(5,4,-5);scene.add(rim);
  const lobby=harbor(scene), line=group(scene);
  const portraitCamera=new T.PerspectiveCamera(18,1,.05,180);
  const resultCamera=new T.OrthographicCamera(-1,1,1,-1,.01,180);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let view='lobby', raf=0, lost=false, roster=[];
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    renderer.setSize(w,h,false);
    const aspect=w/h, narrow=aspect<.95;
    if(view==='lobby') {
      const half=narrow ? Math.max(2.73,2.55/aspect) : 2.80;
      portraitCamera.aspect=aspect;
      portraitCamera.fov=T.MathUtils.radToDeg(2*Math.atan(half/16.6));
      portraitCamera.position.set(0,narrow?3.03:2.79,17);
      portraitCamera.lookAt(0,narrow?2.24:1.95,0);
      portraitCamera.updateProjectionMatrix();
      lobby.turrets.forEach((g,i)=>{g.position.x=(i===0?-1:1)*(narrow?1.91:3.73);g.scale.setScalar(narrow?.77:1);});
      lobby.pole.position.x=narrow?-1.54:-1.73;
    } else {
      resultCamera.left=-w/2;resultCamera.right=w/2;resultCamera.bottom=-h/2;resultCamera.top=h/2;
      resultCamera.position.set(0,0,800);resultCamera.far=1400;resultCamera.updateProjectionMatrix();
      roster.forEach(({model,label,top},i)=>{
        const offset=roster.length===1 ? 0 : i-1;
        const height=Math.min(h*(top?(narrow?.465:.53):.40),w*(roster.length===1?1.35:top?.47:.40));
        const x=w*(.5+offset*.265), foot=h*(narrow?(top?.778:.745):(top?.795:.77));
        model.position.set(x-w/2,h/2-foot,0);model.scale.setScalar(height/3.43);
        label.style.left=`${x}px`;label.style.top=`${foot+5}px`;
        label.style.setProperty('--crown-offset',`${height+43}px`);
      });
    }
  }
  function render(t=0) {
    if(lost||view==='select'||document.hidden) return;
    if(view==='lobby') lobby.animate(reduced.matches?0:t);
    renderer.render(scene,view==='lobby'?portraitCamera:resultCamera);
    canvas.dataset.renderer=`three-${T.REVISION}`;
    canvas.dataset.drawCalls=renderer.info.render.calls;
  }
  function loop(ms) { render(ms/1000); raf=requestAnimationFrame(loop); }
  function refresh() {
    cancelAnimationFrame(raf); resize(); render(performance.now()/1000);
    if(!reduced.matches && !document.hidden && !lost && view==='lobby') raf=requestAnimationFrame(loop);
  }
  const observer=new ResizeObserver(refresh);observer.observe(canvas);
  document.addEventListener('visibilitychange',refresh);reduced.addEventListener('change',refresh);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;cancelAnimationFrame(raf);delete canvas.dataset.renderer;});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;refresh();});
  return {show(next,data,labels=[]) {
    view=next;lobby.harbor.visible=next==='lobby';line.visible=next==='victory';
    for(const {model} of roster) {
      model.traverse(node=>{if(node.isMesh){node.geometry.dispose();node.material.dispose();}});
      line.remove(model);
    }
    roster=data?data.players.map((p,i)=>({model:actor(line,teams[data.team]),label:labels[i],top:p.id===data.topPlayerId})):[];
    refresh();
  }};
}
