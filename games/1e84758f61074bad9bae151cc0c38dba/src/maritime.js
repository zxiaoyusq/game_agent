// Original procedural art for the service pontoon. Units are world metres.
import * as T from './vendor/three.module.js';

const hull=0x153b55, shadow=0x355b73, mineral=0xa3bfca, ceramic=0xe0ebea, gasket=0x54758a, hazard=0xeeb64f;
export const inkPalette={own:[0,'#1b57d8','#d91f3b'],dark:[0,'#123894','#95182e'],rim:[0,'#9cdaff','#ffafb4']};
export const inkLip=[.91,.09];
export const seaLight={sky:0x69bde0,ambient:[0xe1f6ff,0x97add2,2.1],key:[0xfff5ec,1.95]};
export const seaFragment=`uniform float t; varying vec2 p;
void main(){
  vec2 q=p;float swell=sin(q.y*.71+q.x*.24+t*.64+sin(q.x*.3-t*.4));
  float depth=smoothstep(-13.,28.,q.y);
  vec3 water=mix(vec3(.14,.57,.75),vec3(.035,.30,.51),depth);
  water+=swell*vec3(.015,.038,.051);
  float shear=sin(q.y*4.1-q.x*.31+t*.81+swell*.68);
  float seam=smoothstep(.95,1.,shear)*smoothstep(.18,.94,sin(q.x*1.25+q.y*.85-t*.45));
  float glint=smoothstep(.986,1.,sin(q.y*7.2+q.x*1.6-t*.64))*smoothstep(.66,1.,sin(q.x*3.4-q.y*.8));
  gl_FragColor=vec4(water+seam*vec3(.12,.18,.19)+glint*vec3(.14,.18,.17),1.);
}`;

// Low sea plane shared across the actual arenas. Draw after the opaque deck so
// its deeper fragments can fail depth before evaluating the animated bands.
export function maritimeWater(x,y,z){
  const mesh=new T.Mesh(new T.PlaneGeometry(85,85),new T.ShaderMaterial({uniforms:{t:{value:0}},vertexShader:`varying vec2 p; void main(){p=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:seaFragment}));
  mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);mesh.renderOrder=.5;
  return mesh;
}

// Rounded footprint, bevels remain on the vertical sides; normalized for instancing.
export function roundedModule(){
  const s=new T.Shape(),a=.5,r=.074;
  s.moveTo(-a+r,-a);s.lineTo(a-r,-a);s.quadraticCurveTo(a,-a,a,-a+r);
  s.lineTo(a,a-r);s.quadraticCurveTo(a,a,a-r,a);s.lineTo(-a+r,a);
  s.quadraticCurveTo(-a,a,-a,a-r);s.lineTo(-a,-a+r);s.quadraticCurveTo(-a,-a,-a+r,-a);
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false,curveSegments:2}).translate(0,0,-.5).rotateX(-Math.PI/2);
}

export function pontoonArt(deck,cover,training,hood,b,c,rounded){
  deck.forEach(([l,t,r,d],i)=>{
    const w=r-l,h=d-t,x=(l+r)/2,z=(t+d)/2;
    // Exact rectangular walkable top; only the fascia below it rounds off.
    b(x,-.13,z,w,.26,h,i%2?0xe1eae5:ceramic);
    rounded(x,-.426,z,w+.13,.34,h+.13,hull);
    rounded(x,-.698,z,w-.19,.23,h-.16,shadow);
    b(x,-.265,z,w+.022,.04,h+.022,mineral);
    for(const s of [l+.14,r-.14]){
      b(s,.009,z,.11,.016,h-.14,training?gasket:hazard);
      for(let a=t+.31;a<d-.25;a+=.55)b(s,.019,a,.12,.009,.055,training?hazard:hull);
      for(let a=t+.64;a<d-.36;a+=1.6)rounded(s,-.40,a,.32,.35,.39,hull);
      b(s,-.11,z,.027,.042,h-.22,0xb0c9d6);
    }
    for(const p of [t+.47,d-.47])for(const s of [l+.51,r-.51]){
      c(s,-1.39,p,.26,1.52,.26,shadow);c(s,-.99,p,.35,.20,.35,hull);c(s,-2.08,p,.35,.28,.35,mineral);
    }
  });
  cover.forEach(([l,t,r,d],i)=>{
    const x=(l+r)/2,z=(t+d)/2,w=r-l,h=d-t,y=training?.52:(i===2?.83:.66);
    // Compressor cabinets: their shadows and doors stay inside the solid footprint.
    rounded(x,.058,z,w,.116,h,hull);
    rounded(x,.116+(y-.12)/2,z,w-.04,y-.12,h-.04,shadow);
    rounded(x,y,z,w-.025,.12,h-.025,mineral);
    rounded(x,y+.067,z,w-.18,.035,h-.17,ceramic);
    b(x,y+.089,z,w*.48,.013,h*.32,gasket);
    for(const p of [-1,1])for(const q of [-1,1])b(x+p*(w*.5-.19),y+.089,z+q*(h*.5-.18),.22,.019,.092,hazard);
    for(let a=l+.32;a<r-.23;a+=.19)b(a,.29,d-.029,.105,.15,.027,hull);
  });
  // Waterline spar is outside the walkable area and never rises into the lane.
  if(hood){c(2.29,-1.77,13.26,.59,.57,.59,hull);c(2.29,-1.33,13.26,.31,.6,.31,ceramic);c(2.29,-1.06,13.26,.29,.13,.29,hazard);}
  for(const [x,z] of [[.22,2.5],[11.7,4],[-.28,10.7],[12.2,11.8],[1,16.2],[10.8,17.3],[5,-2],[8,20.6]]){
    c(x,-2.24,z,.39,.24,.39,hull);c(x,-2.05,z,.25,.18,.25,mineral);c(x,-1.91,z,.09,.21,.09,hazard);
  }
}

export function deckMarkings(deck,training,hood){
  const cv=document.createElement('canvas');cv.width=768;cv.height=1152;
  const g=cv.getContext('2d');g.scale(64,64);
  for(const [l,t,r,b] of deck){
    // Staggered shallow lozenges on the non-slip panels; quieter than ink.
    g.save();g.beginPath();g.rect(l+.23,t+.03,r-l-.46,b-t-.06);g.clip();
    for(let z=t+.13,j=0;z<b;z+=.17,j++)for(let x=l+.28+(j%2)*.08;x<r-.23;x+=.22){g.fillStyle='#45667c28';g.fillRect(x,z,.061,.018);g.fillStyle='#ffffff66';g.fillRect(x,z+.019,.061,.014);}
    for(let z=t+.8;z<b;z+=1.18){g.fillStyle='#536f823d';g.fillRect(l+.24,z,r-l-.48,.016);}
    g.restore();
  }
  function arrow(x,z,flip=1){g.save();g.translate(x,z);g.scale(1,flip);g.fillStyle='#375a70';g.beginPath();g.moveTo(0,-.19);g.lineTo(.24,.04);g.lineTo(.24,.17);g.lineTo(0,-.034);g.lineTo(-.24,.17);g.lineTo(-.24,.04);g.fill();g.restore();}
  if(training){
    for(const z of [12.25,12.58,12.91])arrow(6,z);
    const [l,t,r,b]=hood;
    for(const x of [l,r]){const s=x===l?-1:1;g.fillStyle='#886227';g.fillRect(s<0?x-.38:x,b+.07,.38,.18);g.fillRect(s<0?x-.38:x,t-.25,.38,.18);}
    arrow(6,7.41);arrow(6,7.07);
  }else{
    function berth(z,team){g.save();g.translate(6,z);g.strokeStyle=g.fillStyle=team===1?'#23477d':'#843347';g.lineWidth=.03;g.beginPath();
      if(team===1){g.moveTo(0,-.25);g.lineTo(.25,0);g.lineTo(0,.25);g.lineTo(-.25,0);g.closePath();}else g.arc(0,0,.20,0,2*Math.PI);g.stroke();
      g.font='800 .22px system-ui';g.textAlign='center';g.fillText(team===1?'BLUE BERTH':'RED BERTH',0,.51);g.restore();}
    berth(16.5,1);berth(1.38,2);
    for(const x of [3.12,8.87]){arrow(x,8.72);arrow(x,9.27,-1);}
  }
  return cv;
}

export function serviceFixtures(scene,[l,t,r,b],m,{legacyBeacon=true}={}){
  const root=new T.Group();scene.add(root);
  const box=new T.BoxGeometry(),soft=roundedModule(),drum=new T.CylinderGeometry(1,1,1,10),materials=new Map();
  const dark=0x102b46, frost=0xe7f4ef, ready=0x60dffc, live=0xffe28e;
  function solid(geo,col,x,y,z,w,h,d){if(!materials.has(col))materials.set(col,new T.MeshLambertMaterial({color:col}));const o=new T.Mesh(geo,materials.get(col));o.position.set(x,y,z);o.scale.set(w,h,d);root.add(o);return o;}
  function signal(geo,x,y,z,w,h,d){const o=new T.Mesh(geo,new T.MeshBasicMaterial());o.position.set(x,y,z);o.scale.set(w,h,d);root.add(o);return o;}
  const x=(l+r)/2,z=(t+b)/2;
  // Window in the hood leaves the moving dive silhouette readable from above.
  const gap=.67,w=((r-l)-gap)/2;
  for(const s of [-1,1])solid(soft,hull,x+s*(gap+w)/2,.487,z,w,.105,b-t);
  for(const q of [t+.045,b-.045])solid(soft,hull,x,.46,q,r-l,.10,.09);
  const stripeRows=[];
  for(let i=0;i<7;i++)stripeRows.push([l+.115+i*.177,.521,b-.037,.095,.031,.085,i%2?hazard:frost]);
  const stripes=m(box,stripeRows);
  const mouth=signal(box,x,.452,b,.63,.032,.043),exit=signal(box,x,.452,t,.63,.032,.044);
  const wake=signal(new T.TorusGeometry(1,.13,5,16).rotateX(-Math.PI/2),0,.057,0,.31,1,.24);
  const wash=signal(new T.RingGeometry(.85,1,24).rotateX(-Math.PI/2),0,.052,0,.86,1,.86);
  const beacon=new T.Group();root.add(beacon);
  const base=solid(soft,hull,0,.105,0,1.40,.21,1.20), foot=solid(drum,mineral,0,.225,0,.49,.10,.49);
  const stem=solid(drum,shadow,0,.52,0,.34,.53,.34),cap=solid(drum,frost,0,.86,0,.29,.16,.29);
  const lens=signal(drum,0,.959,0,.225,.105,.225),crown=signal(new T.TorusGeometry(1,.078,5,16).rotateX(-Math.PI/2),0,1.025,0,.38,1,.38);
  const vanes=Array.from({length:3},()=>signal(soft,0,.50,0,.22,.33,.28));
  beacon.add(base,foot,stem,cap,lens,crown,...vanes);
  if(!legacyBeacon){scene.add(wake);root.visible=stripes.visible=false;}
  return world=>{
    const u=world.units[0],v=world.beacon,n=v.charge,under=Boolean(world.entry)&&u.dive;
    mouth.material.color.setHex(u.dive?ready:world.stage==='dive'?hazard:0x658292);
    exit.material.color.setHex(under||world.checkpoints.exit?ready:0x658292);
    wake.visible=u.dive;wake.position.set(u.x,.057,u.z);wake.scale.set(.31+.055*Math.sin(world.tick*.43),.30,.24);
    wake.material.color.setHex(ready);
    beacon.position.set(v.x,0,v.z);
    lens.material.color.setHex(n===3?0xfff6c6:n?ready:dark);
    crown.visible=n===3;crown.material.color.setHex(live);
    wash.visible=n===3;wash.position.set(v.x,.052,v.z);wash.material.color.setHex(live);
    vanes.forEach((o,i)=>{
      const a=i*Math.PI*2/3+Math.PI/2,powered=n>i,rad=powered?.46:.365;
      o.position.set(Math.cos(a)*rad,powered?.60:.403,Math.sin(a)*rad);o.rotation.y=-a;
      o.material.color.setHex(n===3?live:powered?ready:0x39536a);
    });
  };
}

export function rigDetails({trunk,head,legs,tool,halo,team,variant,color,gz,piece,box,ball,tube,navy,ivory}){
  const tint=team===1?0x79ceff:0xff9098,glass=0x133752,skin=variant?0xb97763:0xe5aa86;
  const put=(p,g,c,x,y,z,w,h,d)=>piece(p,g,c,x,y,z,w,h,d);
  // Faceted fleece collar, double compression pack and a visible team harness.
  const shell=trunk.children[0];shell.scale.set(.311,.28,.225);
  put(trunk,ball,ivory,0,1.043,.04,.233,.073,.16);
  put(trunk,box,glass,0,.79,-.222,.385,.303,.17);
  put(trunk,box,tint,0,.80,-.323,.19,.07,.026);
  for(const [hip,knee,ankle] of legs){
    put(knee,box,tint,0,-.06,.079,.113,.057,.047);
    put(ankle,box,navy,0,-.023,-.017,.20,.047,.126);
  }
  head.clear();
  put(head,ball,skin,0,-.036,.025,.217,.199,.199);
  if(team===1){
    put(head,ball,color,0,.094,-.035,.289,.219,.252);
    put(head,box,ivory,0,.165,-.005,.09,.119,.282);
    put(head,box,color,0,.038,.126,.502,.056,.377);
    put(head,box,glass,0,-.014,.189,.398,.111,.108);
    put(head,box,tint,0,.002,.248,.248,.027,.014);
  }else{
    put(head,tube,color,0,.093,-.02,.268,.29,.24);
    put(head,tube,tint,0,.213,-.02,.225,.063,.205);
    put(head,tube,color,0,.007,.009,.294,.042,.262);
    put(head,ball,glass,0,-.032,.182,.214,.089,.105);
    put(head,box,tint,0,-.018,.278,.212,.028,.012);
  }
  put(head,ball,ivory,0,-.122,.207,.112,.062,.064);
  for(const m of [...tool.children])if(m.isMesh)tool.remove(m);
  const ring=(c,x,y,z,r,w)=>{const p=put(tool,tube,c,x,y,z,r,w,r);p.rotation.x=Math.PI/2;};
  put(tool,box,navy,0,-.10,-.055,.11,.226,.129).rotation.x=-.19;
  ring(glass,0,0,.073,.11,.44);
  for(const x of variant?[-.11,.11]:[0]){
    ring(ivory,x,.118,.035,.092,.26);ring(tint,x,.118,.146,.094,.057);
  }
  ring(color,0,0,gz-.398,.111,.126);
  ring(ivory,0,0,gz-.326,.102,.029);
  ring(navy,0,0,gz-.312,.061,.016);
  // Reading team at a glance does not depend on hue: diamond vs. circle.
  if(team===1)halo.geometry=teamDiamond;
}
const teamDiamond=new T.TorusGeometry(1,.16,5,4);
