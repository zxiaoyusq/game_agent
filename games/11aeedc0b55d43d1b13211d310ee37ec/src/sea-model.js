import * as T from './vendor/three.module.js';
import {COLORS,MUZZLES} from './sea-rules.js';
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
export function makeDeckhand(team,variant){
  const color=COLORS[team],trim=team===1?0x91edff:0xffab82,skin=variant?0xbd785f:0xefab7e;
  const root=new T.Group();root.name=`${team===1?'Blue':'Red'} ${variant?'Kite':'Skiff'}`;
  const lower=node(root,'hip yaw'),upper=node(root,'shoulder yaw');
  const trunk=node(upper,'body / respirator');
  const torso=piece(trunk,box,color,0,.78,0,.53,.49,.33);torso.rotation.x=.09;
  piece(trunk,box,ivory,0,.68,.171,.48,.095,.024);
  piece(trunk,box,navy,0,.57,0,.46,.13,.31);
  piece(trunk,box,navy,0,.83,-.222,.41,.39,.18);
  for(const x of [-.125,.125])piece(trunk,tube,trim,x,.86,-.29,.085,.26,.085);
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
    const hip=node(lower,'leg hip',x,.53,0);
    piece(hip,box,color,0,-.11,0,.203,.245,.222);
    const knee=node(hip,'knee',0,-.226,0);
    piece(knee,box,navy,0,-.091,.025,.169,.203,.174);
    piece(knee,box,ivory,0,-.232,.079,.218,.131,.341);
    piece(knee,box,trim,0,-.251,.192,.219,.062,.12);
    return [hip,knee];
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
  root.traverse(n=>{if(n.isGroup)bake(n,`${team}/${variant}`,halo);});
  return {root,upper,lower,head,legs,arms,tool,outlet,halo};
}
export function poseDeckhand(r,u,tick){
  const {root,upper,lower,head,legs,arms,halo}=r;
  root.position.set(u.x,0,u.z);root.visible=!u.out;
  lower.rotation.y=u.face;upper.rotation.y=u.aim;
  const gait=u.moving?Math.sin(u.gait):0,bob=u.moving?.044*Math.abs(gait):0;
  lower.position.y=bob; halo.scale.setScalar(tick<u.shield?.57:.45);halo.scale.z=.065;
  head.rotation.z=gait*.075;
  head.position.y=1.195+bob*.9;
  for(let i=0;i<2;i++){
    const s=i?1:-1,[hip,knee]=legs[i],[arm,elbow]=arms[i];
    hip.rotation.x=s*gait*.62; knee.rotation.x=Math.max(0,-s*gait)*.55;
    // Right hand remains on the grip. Free arm swings, or braces the receiver on firing.
    arm.rotation.x=i?-.66:u.firing?-.91:gait*.49;
    arm.rotation.z=i?.14:u.firing?.61:-.13;
    elbow.rotation.x=i?-1.14:u.firing?-.86:-.12;
  }
  upper.visible=true;halo.visible=true;
  if(u.dive){head.position.y=1.08;legs[0][0].rotation.x-=.21;legs[1][0].rotation.x-=.21;}
}
