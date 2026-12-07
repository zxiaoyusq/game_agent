import * as T from './vendor/three.module.js';

// Candidate water: independently advected wave normals in world space. The
// static Unity intensity is only an anchor, not a recovered runtime material.
export const trainingWater=`uniform float t; varying vec2 p;
vec2 slope(vec2 q){
  float w=sin(dot(q,vec2(.71,1.1))+t*.91);
  float a=dot(q,vec2(6.7,4.1))+t*2.0+w*.9;
  float b=dot(q,vec2(-4.9,8.7))-t*1.7+w*.7;
  float c=dot(q,vec2(17.0,10.2))+t*2.9+sin(b)*.62;
  float d=dot(q,vec2(-9.2,14.8))-t*2.3+sin(a)*.71;
  float fine=1.-smoothstep(.28,1.9,max(length(dFdx(q)),length(dFdy(q)))*12.);
  return vec2(.75,.49)*cos(a)*.29+vec2(-.45,.88)*cos(b)*.23
    +fine*(vec2(.88,.48)*cos(c)*.12+vec2(-.53,.85)*cos(d)*.12);
}
void main(){
  vec2 s=slope(p*vec2(1.,1.3333));
  vec3 n=normalize(vec3(s.x,1.,s.y));
  vec3 v=normalize(cameraPosition-vec3(p.x,-.82,p.y));
  vec3 h=normalize(v+vec3(-.49,.67,-.55));
  float gloss=pow(max(0.,dot(n,h)),39.);
  float fresnel=pow(1.-max(0.,dot(n,v)),3.);
  vec3 base=mix(vec3(.022,.33,.80),vec3(.044,.58,.93),.40+.30*s.x+.26*s.y+fresnel*.41);
  vec3 farBlue=vec3(22.,122.,218.)/255.;
  float haze=smoothstep(13.,36.,distance(p,cameraPosition.xz));
  gl_FragColor=vec4(mix(base+gloss*.338*vec3(.27,.77,.74),farBlue,haze),1.);
}`;

export function trainingDeck(deck,cover,b,c,round){
  const paint=(x,y,z,w,h,d,col)=>b(x,y,z,w,h,d,col);
  const yellow=0xffd138,dark=0x292637;
  for(const [l,t,r,d] of deck){
    const x=(l+r)/2,z=(t+d)/2,w=r-l,len=d-t;
    paint(x,-.09,z,w,.18,len,0xf1f7ff);
    round(x,-.345,z,w+.018,.33,len,0x96c4f2);
    round(x,-.588,z,w-.21,.19,len-.10,0x5f96cf);
    for(const a of [l+.036,r-.036]){
      paint(a,.036,z,.093,.075,len,yellow);
      for(let p=t+.035;p<d-.035;p+=.205)round(a,.057,p,.096,.054,.092,dark);
    }
    if(d===deck.at(-1)[3]){
      paint(x,.038,d-.037,w,.078,.096,yellow);
      for(let p=l+.035;p<r-.035;p+=.205)round(p,.06,d-.037,.091,.054,.096,dark);
    }
  }
  cover.forEach(([l,t,r,d],i)=>{
    const x=(l+r)/2,z=(t+d)/2,w=r-l,len=d-t,h=i===2?.50:.63;
    round(x,h/2,z,w,h,len,0x8e9db9);
    round(x,h-.04,z,w-.035,.13,len-.03,0xc1d1e6);
    for(const q of [-.29,.29])paint(x,h+.029,z+q*len,w-.09,.024,.105,yellow);
    paint(x,h*.31,d-.018,w-.06,.072,.026,0x536482);
  });
}

export function trainingMarks(cover){
  const cv=document.createElement('canvas');cv.width=768;cv.height=1152;
  const g=cv.getContext('2d');g.scale(64,64);
  // Contact shadows fall toward the camera; not baked into the deck colors.
  for(const [l,t,r,b] of cover){
    g.fillStyle='#24365f6e';g.beginPath();g.moveTo(l,t+.04);g.lineTo(r,t);g.lineTo(r+.30,b+.38);
    g.lineTo(l+.30,b+.38);g.lineTo(l,b);g.fill();
  }
  g.save();g.translate(5.64,10.65);g.scale(1,.87);
  g.fillStyle='#ad2443';g.beginPath();g.ellipse(0,0,.63,.71,.3,0,7);g.fill();
  g.fillStyle='#ea3554';g.beginPath();g.ellipse(-.015,-.035,.62,.65,.2,0,7);g.fill();
  g.fillStyle='#ff9fa9';g.beginPath();g.ellipse(-.28,-.33,.11,.028,.38,0,7);g.fill();g.restore();
  return cv;
}

export function curvedGate(scene,[l,t,r,b]){
  const gray=new T.MeshLambertMaterial({color:0x8795ad}),white=new T.MeshLambertMaterial({color:0xf4f7fc}),red=new T.MeshLambertMaterial({color:0xd81a43});
  // The overhead pipe has no additional ground collider; the existing tutorial
  // hood/cover remains authoritative for the submerged passage.
  const mid=(l+r)/2,z=(t+b)/2;
  const path=new T.CatmullRomCurve3([new T.Vector3(l-.22,.19,z),new T.Vector3(l-.18,.72,z),new T.Vector3(l+.22,.96,z),new T.Vector3(r-.22,.96,z),new T.Vector3(r+.18,.72,z),new T.Vector3(r+.22,.19,z)]);
  const pipe=new T.Mesh(new T.TubeGeometry(path,18,.128,10,false),gray);scene.add(pipe);
  for(const side of [-1,1]){
    const g=new T.Group();g.position.set(mid+side*(r-l)*.62,.50,b-.16);g.rotation.y=side*.33;
    for(let i=-2;i<=2;i++){
      const slat=new T.Mesh(new T.BoxGeometry(.109,.22,.055),i%2?white:red);slat.position.x=i*.109;g.add(slat);
    }
    scene.add(g);
  }
  return world=>{pipe.visible=world.entry===null;};
}
