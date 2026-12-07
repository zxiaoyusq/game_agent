import * as T from './vendor/three.module.js';
import {CELL,COLS,ROWS,center} from './sea-rules.js';

// Saltglass: foam-blue water, porcelain flotation panels and amber safety keys.
// Display RGB, one opaque pass, no texture reads or reflection render target.
export const farWater=[.19,.64,.87];
export const water=`uniform float t; varying vec2 p;
void main(){
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float detail=1.-smoothstep(.075,.32,footprint);
  float swell=sin(dot(p,vec2(.58,.43))+t*.64);
  float cross=sin(dot(p,vec2(-.51,.71))-t*.42);
  vec2 q=p+vec2(.23*swell,.22*cross);
  float w=sin(dot(q,vec2(2.7,5.7))+t*1.4);
  float v=sin(dot(q,vec2(-3.1,4.3))-t*.95);
  float foam=smoothstep(.72,.99,w*.58+v*.42)*detail;
  float glint=smoothstep(.93,1.,w)*smoothstep(.32,.81,cross)*detail;
  vec3 c=mix(vec3(.03,.36,.72),vec3(.11,.68,.91),.53+.19*swell+.17*cross);
  float foamBand=smoothstep(-.36,.56,swell+cross*.32);
  c+=vec3(.22,.20,.12)*foam*(.38+.62*foamBand)+vec3(.10,.13,.10)*glint;
  float distanceFade=smoothstep(11.,38.,distance(p,cameraPosition.xz));
  gl_FragColor=vec4(mix(c,vec3(${farWater.join(',')}),distanceFade),1.);
}`;

export function floatingDeck(deck,cover,box,drum,soft){
  for(const [l,t,r,b] of deck){
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t;
    box(x,-.09,z,w,.18,d,0xe9f1ed);
    box(x,-.235,z,w,.13,d,0x32a3c8);
    soft(x,-.50,z,w+.07,.40,d,0x18517d);
    for(const s of [-1,1]){
      const e=x+s*(w/2-.09);
      box(e,.008,z,.055,.016,d-.06,0x537f97);
      for(let p=t+.32;p<b-.12;p+=1.18){
        soft(e+s*.15,-.315,p,.25,.32,.44,0x235876);
        box(e+s*.265,-.25,p,.035,.09,.30,0x62d1eb);
        box(e,.022,p,.12,.024,.27,0xfab645);
      }
      for(const p of [t+.54,b-.64]){
        drum(e-s*.18,-.61,p,.37,.35,.37,0x133b63);
        drum(e-s*.18,-.72,p,.41,.10,.41,0x369ac0);
      }
    }
    box(x,.012,b-.10,w-.19,.018,.075,0x538098);
    for(const s of [-1,1])soft(x+s*w*.26,-.37,b+.052,w*.34,.24,.19,0x1e4970);
  }
  cover.forEach(([l,t,r,b],i)=>{
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t,h=i===2?.30:.39;
    box(x,.035,z,w,.07,d,0x547986);
    soft(x,h*.51,z,w,h*.96,d,0x8daab6);
    soft(x,h,z,w-.09,.095,d-.10,0xbad4d9);
    box(x,.14,b-.007,w-.17,.09,.026,0x56788c);
    for(const s of [-1,1])box(x+s*w*.38,h+.046,z,.081,.018,d-.19,0xf1b65b);
  });
}

export function deckPrint(cover){
  const cv=document.createElement('canvas');cv.width=576;cv.height=864;
  const g=cv.getContext('2d');g.scale(48,48);
  for(const [l,t,r,b] of cover){
    const sh=g.createLinearGradient(0,b-.14,0,b+.37);sh.addColorStop(0,'#143c6070');sh.addColorStop(1,'#143c6000');
    g.fillStyle=sh;g.fillRect(l-.04,t,r-l+.08,b-t+.37);
  }
  for(let z=4.1;z<16.3;z+=1.17){
    const l=z<6?3.91:3.38,r=12-l;
    g.strokeStyle='#37668b28';g.lineWidth=.016;g.beginPath();g.moveTo(l+.03,z);g.lineTo(r-.03,z);g.stroke();
    g.fillStyle='#37668b50';for(const x of [l+.11,r-.11])for(const j of [-1,1]){g.beginPath();g.arc(x,z+j*.065,.019,0,7);g.fill();}
  }
  // Non-lettered hatch identity. Large, quiet fields behind actors and ink.
  g.fillStyle='#6baec315';g.fillRect(3.46,10,.48,6.18);g.fillRect(8.06,10,.48,6.18);
  return cv;
}

export function groundGuides(scene){
  const shape=new T.Shape();shape.moveTo(-.24,.02);shape.lineTo(0,.22);shape.lineTo(.24,.02);shape.lineTo(.24,-.07);shape.lineTo(0,.10);shape.lineTo(-.24,-.07);shape.closePath();
  const geo=new T.ShapeGeometry(shape).rotateX(-Math.PI/2);
  const move=new T.Group();scene.add(move);
  for(let j=0;j<3;j++){const a=new T.Mesh(geo,new T.MeshBasicMaterial({color:[0x559fc6,0x338cba,0x2474aa][j]}));a.position.set(0,0,-j*.39);move.add(a);}
  const ring=new T.Mesh(new T.RingGeometry(.49,.53,32).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0xbd5a68}));scene.add(ring);
  return world=>{
    const [u,v]=world.units;move.visible=world.stage==='move';move.position.set(u.x,.025,u.z-.85);
    ring.visible=Boolean(v&&!v.out&&!world.checkpoints.hit);if(v)ring.position.set(v.x,.026,v.z);
  };
}

// A wide fold-over blue helmet and twin air cells vs. a red crest and single
// oval canister. The articulated joint and muzzle positions are unchanged.
export function saltRig({trunk,head,legs,arms,tool,team,gz,piece:p,box,ball,tube}){
  const blue=team===1,color=blue?0x1268e5:0xe3274c,hi=blue?0x56d9ff:0xff975e;
  const navy=0x172c4c,cream=0xf3f3dc,glass=0x0e2842;
  trunk.clear();head.clear();
  p(trunk,ball,color,0,.76,0,.249,.263,.18);
  p(trunk,ball,navy,0,.564,0,.20,.092,.145);
  p(trunk,ball,cream,0,.963,.013,.192,.075,.166);
  for(const s of [-1,1])p(trunk,box,cream,s*.145,.805,.145,.046,.24,.057).rotation.z=s*.23;
  p(trunk,box,navy,0,.783,-.167,.338,.35,.16);
  for(const x of blue?[-.104,.104]:[0]){
    const w=blue?.094:.148;
    p(trunk,tube,hi,x,.775,-.264,w,.318,.108);
    p(trunk,tube,cream,x,.908,-.264,w*1.04,.07,.113);
    p(trunk,tube,navy,x,.622,-.264,w*1.06,.074,.115);
    p(trunk,box,color,x,.758,-.367,w*1.45,.079,.032);
  }
  p(head,ball,navy,0,.01,0,.232,.184,.227);
  p(head,ball,color,0,.107,-.025,blue?.267:.23,.171,.23);
  p(head,ball,glass,0,.025,.154,.209,.096,.126);
  p(head,ball,hi,-.074,.06,.246,.095,.024,.024).rotation.z=.11;
  p(head,ball,cream,0,-.048,.07,.218,.067,.171);
  if(blue){
    p(head,ball,hi,0,.099,.042,.276,.044,.239);
    for(const s of [-1,1])p(head,box,cream,s*.226,.014,-.02,.085,.121,.13).rotation.z=s*.19;
  }else{
    p(head,ball,color,0,.223,-.069,.113,.128,.175).rotation.x=.29;
    p(head,box,hi,0,.234,-.192,.083,.108,.066).rotation.x=-.38;
    p(head,ball,hi,0,.118,.144,.234,.027,.137);
  }
  for(const [hip,knee,ankle] of legs){
    hip.clear();hip.add(knee);knee.clear();knee.add(ankle);ankle.clear();
    p(hip,ball,navy,0,-.11,0,.102,.153,.117);
    p(knee,ball,color,0,-.09,.005,.08,.145,.087);
    p(knee,box,hi,0,-.048,.073,.122,.069,.043);
    p(ankle,ball,cream,0,-.008,.053,.113,.071,.161);
    p(ankle,box,navy,0,-.043,.062,.181,.037,.23);
  }
  for(const [arm,elbow] of arms){
    arm.clear();arm.add(elbow);elbow.clear();
    p(arm,ball,color,0,-.081,0,.116,.139,.12);
    p(arm,ball,hi,0,-.035,0,.12,.062,.124);
    p(elbow,ball,cream,0,-.077,0,.065,.115,.068);
    p(elbow,ball,navy,0,-.167,0,.084,.072,.081);
  }
  for(const m of [...tool.children])if(m.isMesh)tool.remove(m);
  const bore=(col,y,z,r,len)=>{p(tool,tube,col,0,y,z,r,len,r).rotation.x=Math.PI/2;};
  p(tool,box,navy,0,-.089,-.047,.099,.18,.122).rotation.x=-.22;
  p(tool,ball,cream,0,.002,.018,.151,.114,.207);
  p(tool,box,color,0,.064,.011,.243,.086,.248);
  bore(hi,.107,.025,.069,.217);
  bore(navy,0,gz-.424,.082,.182);bore(hi,0,gz-.343,.098,.061);bore(glass,0,gz-.314,.063,.025);
}

export function contactTexture(){
  const cv=document.createElement('canvas');cv.width=cv.height=64;
  const g=cv.getContext('2d'),s=g.createRadialGradient(32,32,6,32,32,32);
  s.addColorStop(0,'#fff');s.addColorStop(.45,'#fffd');s.addColorStop(1,'#fff0');g.fillStyle=s;g.fillRect(0,0,64,64);
  return cv;
}

// Pattern reads only owned cells. Neighbor seams align exactly; outside
// edges wobble without advertising color on an unowned square.
export function wetPrint(g,world){
  const half=CELL*32;
  for(const team of [1,2]){
    const same=(i,dx,dz)=>{const x=i%COLS+dx,z=Math.floor(i/COLS)+dz;return x>=0&&x<COLS&&z>=0&&z<ROWS&&world.cells[z*COLS+x]===team;};
    const edges=[],rims=[];
    g.beginPath();
    for(let i=0;i<world.cells.length;i++){
      if(world.cells[i]!==team)continue;
      const [x,z]=center(i),l=Math.round(x*64)-half,t=Math.round(z*64)-half,r=l+2*half,b=t+2*half;
      const top=same(i,0,-1),right=same(i,1,0),bottom=same(i,0,1),left=same(i,-1,0);
      const corners=[[l,t],[r,t],[r,b],[l,b]],joined=[top,right,bottom,left];
      for(let j=0;j<4;j++){
        const [a,c]=corners[j],[d,e]=corners[(j+1)%4], [prevX,prevY]=corners[(j+3)%4];
        const rounded=!joined[j]&&!joined[(j+3)%4];
        const k=rounded?(.20+((i*17+j*13)%8)*.019):0;
        const sx=a+(prevX-a)*k,sy=c+(prevY-c)*k;
        if(j===0)g.moveTo(sx,sy);else g.lineTo(sx,sy);
        g.quadraticCurveTo(a,c,a+(d-a)*k,c+(e-c)*k);
        if(!joined[j]){
          const ix=Math.sign(c-e)*2,iy=Math.sign(d-a)*2;
          const turn=.30+((i*19+j*7)%5)*.08,depth=2.4+((i*31+j*11)%7)*.51;
          const mid=[a+(d-a)*turn+ix*depth,c+(e-c)*turn+iy*depth],tip=[a+(d-a)*.83,c+(e-c)*.83];
          g.quadraticCurveTo(...mid,...tip);
          rims.push([a+(d-a)*k,c+(e-c)*k,...mid,...tip,d,e]);
          if((i+j)%3!==0)edges.push([a+(d-a)*.39+ix*2.6,c+(e-c)*.39+iy*2.6,a+(d-a)*.66+ix*2.2,c+(e-c)*.66+iy*2.2]);
        }
      }
      g.closePath();
    }
    const fill=g.createLinearGradient(0,0,80,117);
    fill.addColorStop(0,team===1?'#1152d3':'#a70f36');fill.addColorStop(.50,team===1?'#237af4':'#f13159');fill.addColorStop(1,team===1?'#1258db':'#ca1946');
    g.save();g.clip();g.fillStyle=fill;g.fill();
    g.strokeStyle=team===1?'#133879':'#701737';g.lineWidth=2.8;g.beginPath();
    for(const [x,z,a,b,c,d,e,f] of rims){g.moveTo(x,z);g.quadraticCurveTo(a,b,c,d);g.lineTo(e,f);}g.stroke();
    g.strokeStyle=team===1?'#b0eaffba':'#ffcfb9bb';g.lineWidth=1.65;g.lineCap='round';g.beginPath();
    for(const [x,z,a,b] of edges){g.moveTo(x,z);g.quadraticCurveTo((x+a)*.5-1,(z+b)*.5+1,a,b);}
    g.stroke();g.restore();
  }
}
