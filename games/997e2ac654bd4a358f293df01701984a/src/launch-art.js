import * as T from './vendor/three.module.js';

// World-space additive swells, not a tiled normal map. High-frequency bands
// fade at the pixel footprint; the shader uses one pass and no samples.
// Shader output is display RGB (this custom material has no colorspace chunk).
export const launchSeaFar=[.34,.70,.82];
export const launchWater=`uniform float t; varying vec2 p;
void main(){
  vec2 q=p;
  float extent=max(length(dFdx(q)),length(dFdy(q)));
  float warp=sin(dot(q,vec2(.32,.59))+t*.44);
  float swell=sin(dot(q,vec2(.54,-.26))-t*.41+.55*warp);
  float a=sin(dot(q,vec2(1.23,4.10))+t*1.23+1.22*warp);
  float b=sin(dot(q,vec2(-2.51,3.15))-t*.93+.94*swell);
  float fine=1.-smoothstep(.13,.53,extent);
  float silk=smoothstep(.29,1.,.76*a+.24*b)*fine;
  vec3 near=mix(vec3(.12,.46,.65),vec3(.28,.65,.77),.48+.23*swell+.14*warp);
  near+=vec3(.041,.051,.051)*silk+vec3(.011,.018,.020)*b*fine;
  float far=smoothstep(9.,34.,distance(q,cameraPosition.xz));
  gl_FragColor=vec4(mix(near,vec3(${launchSeaFar.join(',')}),far),1.);
}`;

export function launchDeck(deck,cover,box,_c,soft){
  for(const [l,t,r,b] of deck){
    const w=r-l,d=b-t,x=(r+l)/2,z=(b+t)/2;
    box(x,-.10,z,w,.20,d,0xe4ece3);
    box(x,-.25,z,w,.10,d,0x78aab3);
    box(x,-.455,z,w,.31,d,0x365b70);
    soft(x,-.669,z,w-.08,.23,d-.07,0x26495e);
    for(const side of [l+.11,r-.11]){
      box(side,.005,z,.047,.01,d-.14,0xa4b6af);
      for(let p=t+.29;p<b-.22;p+=.84){
        box(side,.009,p,.077,.017,.34,0xdca853);
        box(side+(side<x?-.125:.125),-.365,p,.065,.29,.18,0x567c8b);
      }
    }
    if(b===deck.at(-1)[3]){
      box(x,.007,b-.12,w-.20,.014,.067,0xdca853);
      box(x,-.205,b+.012,w-.14,.065,.038,0x94bac0);
      for(const s of [-1,1]){
        soft(x+s*1.24,-.381,b+.042,1.51,.22,.13,0x294353);
        for(let i=0;i<4;i++)box(x+s*1.24+(i-1.5)*.26,-.384,b+.105,.146,.029,.034,0x668b96);
        soft(x+s*(w/2-.26),-.38,b+.051,.26,.28,.14,0x687c7c);
      }
    }
  }
  // Preserve the exact plan extents of all three blocking footprints.
  cover.forEach(([l,t,r,b],i)=>{
    const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t,h=i===2?.44:.53;
    box(x,.037,z,w,.074,d,0x597178);
    soft(x,h*.48,z,w,h*.94,d,0x819d9d);
    soft(x,h-.03,z,w-.059,.13,d-.056,0xb3caca);
    box(x,.15,b-.008,w-.12,.088,.029,0x55727b);
    for(const s of [-1,1]){
      box(x+s*w*.33,h+.038,z,.062,.022,d-.18,0xd9c185);
      box(x+s*w*.32,.204,b+.003,.081,.105,.029,0xa3bdba);
    }
  });
}

export function launchMarks(cover){
  const cv=document.createElement('canvas');cv.width=768;cv.height=1152;
  const g=cv.getContext('2d');g.scale(64,64);
  // Subtle panel joints behind the independently rendered gameplay ink.
  g.lineWidth=.022;g.strokeStyle='#557d831f';
  for(const z of [4.13,5.79,6.56,7.91,9.67,11.68,13.26,15.23]){
    g.beginPath();g.moveTo(z<6?3.97:3.42,z);g.lineTo(z<6?8.03:8.58,z);g.stroke();
  }
  for(const [l,t,r,b] of cover){
    const shade=g.createLinearGradient(0,t,0,b+.35);shade.addColorStop(0,'#24435256');shade.addColorStop(.72,'#24435240');shade.addColorStop(1,'#24435200');
    g.fillStyle=shade;g.beginPath();g.moveTo(l,t);g.lineTo(r,t);g.lineTo(Math.min(8.75,r+.21),b+.35);g.lineTo(l+.09,b+.35);g.closePath();g.fill();
  }
  g.fillStyle='#51737c';g.font='800 .22px system-ui';g.textAlign='center';g.fillText('T I D E   /   0 1',6,15.73);
  g.strokeStyle='#61818c80';g.lineWidth=.035;
  for(const s of [-1,1]){g.beginPath();g.moveTo(6+s*.82,15.88);g.lineTo(6+s*1.26,15.88);g.lineTo(6+s*1.26,15.46);g.stroke();}
  // Neutral target station with a restrained coral key, not false red ink.
  g.save();g.translate(5.64,10.65);g.fillStyle='#6e929622';g.beginPath();g.arc(0,0,.56,0,2*Math.PI);g.fill();
  g.strokeStyle='#757e77a0';g.lineWidth=.037;g.beginPath();g.arc(0,0,.56,0,2*Math.PI);g.stroke();
  g.strokeStyle='#bd685f';g.lineWidth=.057;for(const a of [.22,Math.PI+.22]){g.beginPath();g.arc(0,0,.57,a,a+.50);g.stroke();}g.restore();
  return cv;
}

export function launchGate(scene,[l,t,r,b]){
  const root=new T.Group();scene.add(root);
  const pad=(x,y,z,w,h,d,color)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshLambertMaterial({color}));
    mesh.position.set(x,y,z);root.add(mesh);return mesh;
  };
  // Two small conduit shoulders stay within the cover edge. A slim bridge at
  // the far lip keeps the slot visible instead of crossing the target's head.
  const x=(l+r)/2,z=t+.16;
  const bridge=pad(x,.54,z,r-l+.12,.075,.12,0x88a9ac);
  for(const xx of [l-.035,r+.035]){
    pad(xx,.516,z,.088,.14,.28,0x738e95);
    pad(xx,.587,z,.108,.029,.105,0xc1aa72);
  }
  return world=>{bridge.visible=world.entry===null;};
}

// Keep the existing joint transforms and the authoritative muzzle outlet.
// Each rigid node is baked by sea-model, just as in the imported rig.
export function launchRig({trunk,head,legs,arms,tool,team,gz,piece,box,ball,tube}){
  const blue=team===1,cloth=blue?0x1455a3:0xbb343a,tape=blue?0x51b6ed:0xfa8e79;
  const shadow=blue?0x293f66:0x67353c,white=0xf4e6cd,skin=blue?0xbf8260:0xdd9e71;
  const brim=0x344b53,amber=0xebae56,p=piece;
  trunk.clear();head.clear();
  p(trunk,ball,cloth,0,.765,0,.213,.257,.153);
  p(trunk,ball,shadow,0,.567,0,.191,.102,.132);
  p(trunk,ball,white,0,.939,.013,.165,.061,.14);
  p(trunk,ball,amber,-.094,.927,-.102,.137,.046,.071).rotation.z=-.22;
  p(trunk,box,tape,0,.744,-.143,.305,.060,.036);
  p(trunk,ball,cloth,0,.764,-.173,.106,.158,.067);
  p(trunk,box,tape,0,.782,-.237,.135,.057,.020);
  p(trunk,box,white,.085,.856,.126,.063,.058,.026).rotation.z=.26;
  p(head,ball,skin,0,.002,.019,.186,.168,.163);
  p(head,ball,brim,0,.064,-.035,.191,.141,.151);
  p(head,ball,cloth,0,.105,-.012,.212,.123,.187);
  p(head,ball,cloth,0,.049,.072,.216,.038,.170);
  p(head,box,tape,0,.101,-.179,.095,.061,.028);
  p(head,ball,brim,0,.009,.145,.160,.058,.062);
  for(const s of [-1,1])p(head,ball,tape,s*.067,.020,.201,.040,.019,.009);
  for(const [hip,knee,ankle] of legs){
    hip.clear();hip.add(knee);knee.clear();knee.add(ankle);ankle.clear();
    hip.position.x=Math.sign(hip.position.x)*.123;
    p(hip,ball,shadow,0,-.109,0,.091,.153,.092);
    p(knee,ball,shadow,0,-.115,.007,.075,.139,.071);
    p(knee,box,tape,0,-.036,.064,.098,.047,.033);
    p(ankle,ball,white,0,-.008,.052,.086,.059,.135);
    p(ankle,box,cloth,0,-.042,.062,.140,.030,.194);
  }
  for(const [arm,elbow] of arms){
    arm.clear();arm.add(elbow);elbow.clear();
    p(arm,ball,white,0,-.080,0,.092,.135,.093);
    p(arm,ball,cloth,0,-.137,0,.076,.056,.078);
    p(elbow,ball,skin,0,-.081,0,.053,.119,.054);
    p(elbow,ball,brim,0,-.169,0,.071,.066,.065);
  }
  for(const m of [...tool.children])if(m.isMesh)tool.remove(m);
  const bore=(col,y,z,r,len)=>{const mesh=p(tool,tube,col,0,y,z,r,len,r);mesh.rotation.x=Math.PI/2;};
  p(tool,box,brim,0,-.104,-.048,.084,.218,.104).rotation.x=-.18;
  p(tool,ball,white,0,.029,.044,.111,.098,.197);
  p(tool,box,cloth,0,.051,.05,.184,.061,.212);
  bore(tape,.093,-.024,.062,.194);
  bore(brim,0,gz-.414,.056,.163);
  bore(amber,0,gz-.334,.084,.063);
  bore(brim,0,gz-.302,.050,.016);
}
