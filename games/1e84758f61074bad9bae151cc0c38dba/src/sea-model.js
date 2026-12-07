import * as T from './vendor/three.module.js';
import {COLORS,MUZZLES} from './sea-rules.js';
import {rigDetails} from './maritime.js'; // maritime-layer
// Shared local primitives; instance transforms are dimensions in metres. All rigs face +Z.
const box=new T.BoxGeometry(1,1,1), ball=new T.IcosahedronGeometry(1,1), tube=new T.CylinderGeometry(1,1,1,8), torus=new T.TorusGeometry(1,.18,5,12);
const palette=new Map();
const mat=c=>{if(!palette.has(c))palette.set(c,new T.MeshLambertMaterial({color:c,flatShading:true}));return palette.get(c);};
function piece(p,g,c,x,y,z,sx,sy,sz){const m=new T.Mesh(g,mat(c));m.position.set(x,y,z);m.scale.set(sx,sy,sz);p.add(m);return m;}
const node=(p,name,x=0,y=0,z=0)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);p.add(g);return g;};
const navy=0x101e35, ivory=0xf3f8ec;
const diamond=new T.CylinderGeometry(1,1,1,4), bakedMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
// Bake rigid pieces into one mesh per movable node; retain the manipulable joints.
const baked=new Map();
function bake(node,key,except){
  const meshes=node.children.filter(m=>m.isMesh&&m!==except);
  if(!meshes.length)return;
  const id=key+':'+node.name+':'+meshes.map(m=>m.position.x).join(',');
  if(!baked.has(id)){
    const positions=[],normals=[],colors=[];
    for(const m of meshes){
      m.updateMatrix();const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(m.matrix);
      for(const p of g.attributes.position.array)positions.push(p);
      for(const n of g.attributes.normal.array)normals.push(n);
      for(let i=0;i<g.attributes.position.count;i++){let c=m.material.color;colors.push(c.r,c.g,c.b);}g.dispose();
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));baked.set(id,g);
  }
  node.remove(...meshes);node.add(new T.Mesh(baked.get(id),bakedMat));
}
export function makeDeckhand(team,variant,training=false,trainingRig){
  const color=COLORS[team],trim=team===1?0x91edff:0xffab82,skin=variant?0xbd785f:0xefab7e;
  const root=new T.Group();root.name=`${team===1?'Blue':'Red'} ${variant?'Kite':'Skiff'}`;
  const lower=node(root,'hip yaw'),upper=node(root,'shoulder yaw');
  const trunk=node(upper,'body / respirator');
  const torso=piece(trunk,ball,color,0,.83,0,.315,.30,.208);torso.rotation.x=.09;
  piece(trunk,ball,navy,0,.565,0,.237,.118,.17);
  for(const s of [-1,1]){
    piece(trunk,box,ivory,s*.157,.84,.179,.068,.40,.034).rotation.z=-s*.19;
    piece(trunk,tube,trim,s*.116,.83,-.251,.097,.37,.097);
    piece(trunk,tube,navy,s*.116,.99,-.251,.101,.064,.101);
  }
  piece(trunk,box,navy,0,.84,-.227,.102,.32,.146);
  piece(trunk,tube,navy,0,1.083,.02,.101,.143,.105);
  const head=node(upper,'neck / head',0,1.195,.015);
  piece(head,ball,skin,0,0,.015,.245,.231,.221);
  if(variant){
    piece(head,ball,color,0,.115,-.036,.286,.195,.256);
    piece(head,box,trim,.188,.18,-.026,.134,.16,.14).rotation.z=-.29;
    piece(head,box,navy,0,.047,.19,.407,.13,.105);
    piece(head,box,trim,0,.067,.25,.31,.042,.018);
    piece(head,box,ivory,0,-.098,.207,.18,.09,.07);
  }else{
    piece(head,tube,color,0,.137,-.008,.288,.24,.274);
    piece(head,box,ivory,0,.055,.138,.545,.056,.415);
    piece(head,box,navy,0,-.022,.203,.39,.128,.087);
    for(const x of [-.108,.108])piece(head,box,trim,x,-.011,.253,.094,.044,.02);
  }
  for(const z of [-.328,.20]){
    const mark=piece(trunk,tube,ivory,0,.905,z,.086,.033,.086);
    if(team===1){mark.geometry=diamond;mark.rotation.y=Math.PI/4;}
    mark.rotation.x=Math.PI/2;
  }
  const legs=[-.143,.143].map(x=>{
    const hip=node(lower,'leg hip',x,.56,0);
    piece(hip,ball,color,0,-.104,0,.115,.154,.123);
    const knee=node(hip,'knee',0,-.245,0);
    piece(knee,ball,trim,0,-.006,.05,.091,.068,.084);
    piece(knee,ball,navy,0,-.135,.011,.084,.14,.091);
    const ankle=node(knee,'ankle',0,-.245,0);
    piece(ankle,ball,ivory,0,0,.075,.115,.065,.18);
    piece(ankle,box,trim,0,-.036,.099,.191,.042,.271);
    return [hip,knee,ankle];
  });
  const arms=[-1,1].map(s=>{
    const shoulder=node(upper,'arm shoulder',s*.299,.962,.015);
    piece(shoulder,ball,color,0,-.049,0,.135,.132,.137);
    piece(shoulder,box,color,0,-.144,0,.167,.191,.185);
    const elbow=node(shoulder,'elbow',0,-.231,0);
    piece(elbow,box,ivory,0,-.092,0,.127,.169,.143);
    piece(elbow,ball,skin,0,-.199,0,.099,.098,.101);
    return [shoulder,elbow];
  });
  const [gx,gy,gz]=MUZZLES[variant];
  const tool=node(upper,variant?'Kite / twin-pod spool':'Skiff / cartridge sprayer',gx,gy,.30);
  const along=(color,x,y,z,r,w)=>{const m=piece(tool,tube,color,x,y,z,r,w,r);m.rotation.x=Math.PI/2;return m;};
  piece(tool,box,navy,0,-.102,-.041,.101,.23,.12).rotation.x=-.22;
  if(variant){
    piece(tool,box,navy,0,0,.11,.221,.173,.43);
    for(const x of [-.13,.13]){along(ivory,x,.077,.10,.079,.34);along(trim,x,.077,.246,.081,.06);}
    along(color,0,0,.347,.107,.153);
  }else{
    along(navy,0,0,.04,.111,.39);along(ivory,0,.13,.02,.111,.32);
    along(trim,0,.13,.153,.115,.062);along(color,0,0,.282,.106,.166);
  }
  along(navy,0,0,gz-.32,.078,.04);
  const outlet=node(tool,'muzzle',0,0,gz-.30);
  const halo=piece(root,torus,color,0,.027,0,.462,.462,.12);halo.rotation.x=-Math.PI/2;
  if(training&&trainingRig)trainingRig({trunk,head,legs,arms,tool,team,gz,piece,box,ball,tube});
  else if(training){
    const white=0xf5faff,tint=team===1?0x2095f5:0xf12b50,glass=0x254478;
    trunk.clear();head.clear();
    piece(trunk,ball,white,0,.73,0,.276,.274,.185);
    piece(trunk,ball,tint,0,.90,-.046,.269,.122,.17);
    piece(trunk,ball,tint,0,.625,-.172,.179,.235,.114);
    piece(trunk,tube,white,0,.69,-.242,.137,.37,.132);
    piece(trunk,tube,tint,0,.85,-.243,.142,.079,.137);
    piece(head,ball,tint,0,-.01,0,.254,.205,.226);
    piece(head,ball,white,0,-.112,.025,.229,.109,.208);
    piece(head,ball,glass,0,-.044,.161,.205,.103,.094);
    piece(head,ball,0xd0f2ff,-.071,.002,.227,.083,.025,.027);
    for(const [,knee,ankle] of legs){
      knee.clear();knee.add(ankle);ankle.clear();
      piece(knee,ball,white,0,-.102,0,.091,.153,.093);
      piece(ankle,ball,tint,0,-.012,.074,.119,.065,.166);
    }
    for(const m of [...tool.children])if(m.isMesh)tool.remove(m);
    along(tint,0,0,.066,.113,.43);along(white,0,0,.199,.119,.172);
    along(tint,0,0,gz-.374,.133,.103);along(glass,0,0,gz-.311,.077,.022);
  }else rigDetails({trunk,head,legs,tool,halo,team,variant,color,gz,piece,box,ball,tube,navy,ivory});
  root.traverse(n=>{if(n.isGroup)bake(n,`${team}/${variant}/${training}/${trainingRig?.name??'default'}`,halo);});
  return {root,upper,lower,head,legs,arms,tool,outlet,halo,training};
}
export function poseDeckhand(r,u,tick,dt=0,reset=false){
  const {root,upper,lower,head,legs,arms,halo}=r;
  root.position.set(u.x,0,u.z);root.visible=!u.out;
  const turn=(value,target,rate)=>value+Math.atan2(Math.sin(target-value),Math.cos(target-value))*(1-Math.exp(-rate*dt));
  const smooth=r.training&&!reset&&r.unit===u;r.unit=u;
  lower.rotation.y=smooth?turn(lower.rotation.y,u.face,20):u.face;
  // While firing, the displayed nozzle follows the same heading as the collision ray.
  upper.rotation.y=smooth&&!u.firing?turn(upper.rotation.y,u.aim,23):u.aim;
  const gait=u.moving?Math.sin(u.gait):0,bob=u.moving?.044*Math.abs(gait):0;
  lower.position.y=bob; halo.scale.setScalar(tick<u.shield?.57:.45);halo.scale.z=.065;
  head.rotation.z=gait*.075;
  head.position.y=(r.training?1.08:1.195)+bob*.9;
  for(let i=0;i<2;i++){
    const s=i?1:-1,[hip,knee]=legs[i],[arm,elbow]=arms[i];
    const foot=r.legs[i][2],stride=u.moving?s*gait*.23:0;
    const lift=u.moving?Math.max(0,s*Math.cos(u.gait))*.14:0;
    const down=.477-lift-(u.dive?.062:0)+bob*.19;
    const bend=2*Math.acos(Math.min(1,Math.hypot(stride,down)/.49));
    hip.rotation.x=-Math.atan2(stride,down)-bend*.5;knee.rotation.x=bend;
    foot.rotation.x=-hip.rotation.x-bend;
    // Right hand remains on the grip. Free arm swings, or braces the receiver on firing.
    arm.rotation.x=i?-.66:u.firing?-.91:gait*.49;
    arm.rotation.z=i?.14:u.firing?.61:-.13;
    elbow.rotation.x=i?-1.14:u.firing?-.86:-.12;
  }
  upper.visible=true;halo.visible=!r.training;
  if(u.dive)head.position.y=1.08;
  halo.position.y=.057; // maritime-layer
}
export function deckhandPose(r){
  return {hipYaw:r.lower.rotation.y,shoulderYaw:r.upper.rotation.y,
    stride:r.legs.map(([hip,knee])=>[hip.rotation.x,knee.rotation.x]),
    arms:r.arms.map(([shoulder,elbow])=>[shoulder.rotation.x,shoulder.rotation.z,elbow.rotation.x])};
}
