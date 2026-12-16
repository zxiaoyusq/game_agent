import{D as e,F as t,S as n,a as r,h as i,l as a}from"./renderer-BrN04bX0.js";import{n as o,r as s,t as c}from"./faces-BGLqCf6L.js";import{t as l}from"./Texture-QtV49alw.js";import{i as u,l as d,n as f,o as p,s as m,t as h}from"./constants-CvNomrco.js";import{a as g}from"./signals-core.module-I0WOeZe6.js";import{I as _,L as v,et as y}from"./state-B5jv-Igk.js";import{S as b,a as x,f as S,g as C,m as w,s as T,v as E}from"./sound-gXG3tnTN.js";import{t as D}from"./laser-CfAfU6f9.js";import{r as O}from"./raycast-BHZ0SnDm.js";import{n as k}from"./blocks-C0yoo4rK.js";import{f as A,h as j,m as M,p as N}from"./world-DT_1NXa4.js";var P=Object.defineProperty,F=((e,t)=>{let n={};for(var r in e)P(n,r,{get:e[r],enumerable:!0});return t||P(n,Symbol.toStringTag,{value:`Module`}),n})({SMILEBALL_FS:()=>H,SMILEBALL_HELD_VS:()=>U,SMILEBALL_VS:()=>V,installHeldModel:()=>G,loadSmileball:()=>R,smileballGeometry:()=>o,smileballSphere:()=>s,smileballTexture:()=>B}),I=e=>e.map(e=>e<=.04045?e/12.92:((e+.055)/1.055)**2.4),L;function R(){return L||=new Promise((e,t)=>{let n=new Image;n.onload=()=>e(n),n.onerror=()=>t(Error(`Cannot load Smileball faces`)),n.src=c})}var z=new WeakMap;function B(e,t){return z.has(e)||z.set(e,new l(e,{image:t,flipY:!1,internalFormat:e.SRGB8_ALPHA8})),z.get(e)}var V=i+`
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 iPrev1;
in vec4 iPrev2;
in vec4 iPrev4;
in vec4 iCur1;
in vec4 iCur2;
in vec4 iCur3;
in vec4 iCur4;
uniform float uAlpha;
out vec2 vUv;
out vec3 vNormal;
out vec3 vWorld;
out float vHurt;
out float vFront;
flat out float vFace;
flat out vec3 vTint;
void main() {
    float al = iPrev2.w == iCur2.w ? uAlpha : 1.0;
    float yaw = mix(iPrev1.w, iCur1.w, al);
    float s = sin(yaw), c = cos(yaw);
    float pitch = mix(iPrev4.w, iCur4.w, al);
    float sp = sin(pitch), cp = cos(pitch);
    vec3 b = vec3(position.x, position.y * cp - position.z * sp, position.y * sp + position.z * cp);
    vec3 n = vec3(normal.x, normal.y * cp - normal.z * sp, normal.y * sp + normal.z * cp);
    b = (b + vec3(0.0, 0.5, 0.0)) * ${p.toFixed(2)};
    vec3 world = vec3(b.x * c + b.z * s, b.y, -b.x * s + b.z * c) + mix(iPrev1.xyz, iCur1.xyz, al);
    vUv = uv;
    vNormal = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
    vWorld = world;
    vHurt = iCur4.x;
    vFront = position.z;
    // Variant expressions are visual only; behavior and speech snapshots stay shared.
    vFace = iCur4.z;
    if (iCur3.z > 0.5 && iCur4.z >= 1.0 && iCur4.z <= 6.0) {
      // Shared stages 1/2, 3/4, 5/6 become sad, dread, crazy-sad.
      // Keep the silent/talking offset; poker/action faces stay untouched.
      vec3 stages = vec3(${h.map(e=>(e+1).toFixed(1)).join(`, `)});
      int stage = int(floor((iCur4.z - 1.0) / 2.0));
      vFace = stages[stage] + mod(iCur4.z - 1.0, 2.0);
    }
    vTint = iCur3.z > 0.5 ? vec3(${I(f).join(`, `)}) : vec3(${I(m).join(`, `)});
    gl_Position = iCur3.w == 0.0 || iCur4.z == 0.0
      ? vec4(0.0, 0.0, 0.0, 1.0) : projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`,H=r+a+`
in vec2 vUv;
in vec3 vNormal;
in vec3 vWorld;
in float vHurt;
in float vFront;
flat in float vFace;
flat in vec3 vTint;
uniform sampler2D uAtlas;
out vec4 fragColor;
void main() {
    // Derive the mip footprint from continuous projected UVs, before choosing
    // face or body. The atlas-coordinate jump at that boundary would otherwise
    // select coarse mips and pull dark facial details into the body edge.
    vec2 grid = vec2(${4 .toFixed(1)}, ${4 .toFixed(1)});
    vec2 dx = dFdx(vUv) / grid, dy = dFdy(vUv) / grid;
    bool face = vFront < 0.0 && all(greaterThanEqual(vUv, vec2(0.146, 0.027)))
      && all(lessThanEqual(vUv, vec2(0.854, 0.873)));
    vec2 faceUv = (vUv + vec2(mod(vFace, grid.x), floor(vFace / grid.x))) / grid;
    vec3 albedo = face ? textureGrad(uAtlas, faceUv, dx, dy).rgb
      : textureLod(uAtlas, vec2(0.5) / grid, 0.0).rgb;
    vec3 lit = albedo * vTint * diffuseLightFree(vNormal, vWorld) + vec3(0.75, 0.06, 0.04) * vHurt;
    fragColor = colorGrade(vec4(gammaOut(lit), 1.0));
}
`,U=i+`
uniform mat4 modelMatrix;
uniform vec3 uTint;
uniform float uFace;
in vec3 position;
in vec3 normal;
in vec2 uv;
out vec2 vUv;
out vec3 vNormal;
out vec3 vWorld;
out float vHurt;
out float vFront;
flat out float vFace;
flat out vec3 vTint;
void main() {
    vec4 world = modelMatrix * vec4(position * 0.255, 1.0);
    vUv = uv;
    vNormal = mat3(modelMatrix) * normal;
    vWorld = world.xyz;
    vHurt = 0.0;
    vFront = position.z;
    vFace = uFace;
    vTint = uTint;
    gl_Position = projectionMatrix * viewMatrix * world;
}
`,W=new WeakMap;function G(r,i,a=`smiley`){if(r.built[a])return;let{gfx:s,gl:c}=r,l=new t;l.setParent(r.rig),l.visible=!1;let u=I(a===`sadly`?f:m),d=a===`sadly`?12:1,p=W.get(s);p||(p=s.makeProgram({vertex:U,fragment:H,uniforms:{uAtlas:{value:B(c,i)},uTint:{value:u},uFace:{value:d}},transparent:!0,depthWrite:!0}),p.setBlendFunc(c.ONE,c.ZERO),W.set(s,p));let h=n(c,new e(c,{geometry:o(c),program:p,frustumCulled:!1,renderOrder:50}));h.onBeforeRender(()=>{p.uniforms.uTint.value=u,p.uniforms.uFace.value=d}),h.setParent(l),r.installItem(a,{holder:l,action:null,kind:null,rest:null,muzzle:null,use:`place`,at:[.24,-.225,-.44],rot:[.1,3.3,.05]})}var K=6,q=(e,t,n)=>Math.max(t,Math.min(n,e)),J=(e,t)=>Math.hypot(e.x-t.x,e.y-t.y,e.z-t.z);function Y(e){let t=e[3],n=e[15],r=Math.cos(n),i=Math.sin(n),a=(-.12*i-.52*r)*p;return{x:e[0]+a*Math.sin(t),y:e[1]+p*(.5-.12*r+.52*i),z:e[2]+a*Math.cos(t)}}function X(e,t,n,r=-1){let i=J(t,n);if(i<.01)return!0;let a=O(e,t.x,t.y,t.z,(n.x-t.x)/i,(n.y-t.y)/i,(n.z-t.z)/i,i);return!a||a.dist>=i-.05||A(a.x,a.y,a.z)===r}function Z(e,t,n,r){let i=Math.max(1,Math.ceil(J(t,n)/.15));for(let a=1;a<=i;a++){let o=a/i,s=t.x+(n.x-t.x)*o,c=t.y+(n.y-t.y)*o,l=t.z+(n.z-t.z)*o;for(let t=Math.floor(s-r);t<=Math.floor(s+r);t++)for(let n=Math.floor(c-r);n<=Math.floor(c+r);n++)for(let i=Math.floor(l-r);i<=Math.floor(l+r);i++)if(e.solidAt(t,n,i))return!1}return!0}function ee(e,t,n,r,i){let a=Math.max(.001,J(e,t)),o=(e.x-t.x)/a,s=(e.y-t.y)/a,c=(e.z-t.z)/a,l=Math.max(.001,Math.hypot(n,r,i));n/=l,r/=l,i/=l;let u=n*o+r*s+i*c;u<.25&&(n+=o*(.7-u),r+=s*(.7-u),i+=c*(.7-u));let d=l/Math.max(.001,Math.hypot(n,r,i));return{vx:n*d,vy:r*d,vz:i*d}}function Q(e,t,n,r,i=t.fuse){if(i<=.15)return null;let a=t.size/2,o=Math.max(t.power*2,t.cluster?27:0)+1.5,s=r.x-t.x,c=r.z-t.z,l=Math.hypot(s,c)>.1?Math.atan2(s,c):Math.atan2(t.x-n.x,t.z-n.z),d=Math.max(30,(o+2)/Math.max(.05,i-.2)),f=q(q(Math.hypot(s,c),o+2,28)/d,.3,.95),p=(r.y+.5-t.y+11*v.peek().gravityScale*f*f)/f;for(let r of[0,.5,-.5,1,-1,Math.PI])for(let s of[p,18,28,44,56]){let c={vx:Math.sin(l+r)*d,vy:s,vz:Math.cos(l+r)*d},f={x:t.x,y:t.y,z:t.z},p=c.vx,m=c.vy,h=c.vz,g=!0,_=u+a+.03,y=J(f,n)>=_;for(let t=0;t<i;){let r=Math.min(1/60,i-t);t+=r,m-=22*v.peek().gravityScale*r;let s={x:f.x+p*r,y:f.y+m*r,z:f.z+h*r};if(!Z(e,f,s,a)){let t=Math.floor(s.y-a),n={x:s.x,y:t+1+a+.001,z:s.z};if(m>=0||!e.solidAt(Math.floor(s.x),t,Math.floor(s.z))||!Z(e,f,n,a)){g=!1;break}s.y=n.y,m=0,p*=.6,h*=.6}let c=s.x-f.x,l=s.y-f.y,u=s.z-f.z,d=q(((n.x-f.x)*c+(n.y-f.y)*l+(n.z-f.z)*u)/Math.max(1e-6,c*c+l*l+u*u),0,1),b=Math.hypot(f.x+c*d-n.x,f.y+l*d-n.y,f.z+u*d-n.z);if((y?b<_:J(s,n)<J(f,n))||(y||=J(s,n)>=_,f=s,t>=i-.15&&J(f,n)<o)){g=!1;break}}if(g)return c}return null}function $(e,t=!1,n=null){if(n){e=e.slice();let t=n.x-e[0],r=n.z-e[2];e[3]=Math.atan2(t,r)+Math.PI,e[15]=Math.atan2(n.y-e[1]-u,Math.hypot(t,r))}let r={x:e[0],y:e[1]+u,z:e[2]},i=Y(e),a=Math.max(.001,J(i,r)),o=t?.8:.45;return{x:i.x+(i.x-r.x)/a*o,y:Math.max(e[1]+(t?.55:.32),i.y+(i.y-r.y)/a*o),z:i.z+(i.z-r.z)/a*o}}function te({world:e,entities:t,player:n,react:r,beam:i,thrown:a,ignite:o,random:s=Math.random}){let c=0,l=null,f=new Map,p=new WeakMap,m=new WeakSet,h=new WeakMap,g=-1,_=-1,y=()=>({x:n.x,y:n.y+.5,z:n.z}),b=e=>({x:e[0],y:e[1]+u,z:e[2]});function x(e,t=null){if(!e||!l||l.remaining<=0||e[7]!==c)return;let n=l.target,r=n.x-e[0],i=n.z-e[2],a=Math.atan2(r,i)+Math.PI,o=Math.atan2(n.y-e[1]-u,Math.hypot(r,i));for(let n of[e,t])n&&n[7]===c&&(n[3]=a,n[15]=o,n[14]=d(1-e[9],!0)+1)}function S(e,t,n,i){l={kind:e,target:t,remaining:n},r(e,t,n),x(i)}function C(e,t){t.target===e&&(t.remaining=0)}function w(e){let{e:t,velocity:n,effect:r}=e;t.held=!1,t.dead||Object.assign(t,n),C(t,r),f.delete(t)}function T(){for(let e of f.values())w(e);l=null,c=0,p=new WeakMap,m=new WeakSet,h=new WeakMap,g=_=-1}function E(e){if(p.has(e))return p.get(e);let t=e.projectileKind===`rocket`?_:g,n=t<0?s()<.5?0:1:s()<.7?1-t:t;return p.set(e,n),n}function D(e,t){e.projectileKind===`rocket`?_=t:e.projectileKind===`grenade`&&!e.sponge&&(g=t),m.add(e),p.delete(e)}function O(t,r,o=null){let s=b(r),c=t.projectileKind===`rocket`,l=t.projectileKind===`tnt`;if(t.detachForSmileball){t.detachForSmileball();let n=J(t,s),r=u+t.radius+.05;if(n<r){let i=r/Math.max(.001,n),a=n>.001?{x:s.x+(t.x-s.x)*i,y:s.y+(t.y-s.y)*i,z:s.z+(t.z-s.z)*i}:{x:s.x,y:s.y+r,z:s.z};if(Z(e,t,a,t.radius)||(a={x:s.x,y:s.y+r,z:s.z}),!Z(e,t,a,t.radius))return!1;Object.assign(t,a)}}let d=c&&!t.hole?{x:n.x,y:n.y-.02,z:n.z}:y(),p=Math.max(34,Math.hypot(t.vx,t.vy,t.vz)),m=c?q(J(t,d)/p,.08,1.5):q(Math.hypot(d.x-t.x,d.z-t.z)/20,.18,1.1),g=(d.y-t.y-.5*(c?t.gravity:-22)*v.peek().gravityScale*m*m)/m,_=l?Q(e,t,s,n):ee(t,s,(d.x-t.x)/m,c?g:q(g,-12,18),(d.z-t.z)/m);if(!_)return!1;if(c){let e=p/Math.max(.001,Math.hypot(_.vx,_.vy,_.vz));_.vx*=e,_.vy*=e,_.vz*=e,t.trailX=t.x-_.vx/p*.7,t.trailY=t.y-_.vy/p*.7,t.trailZ=t.z-_.vz/p*.7,t.trailCarry=0}return t.held=!1,Object.assign(t,_),l&&h.set(t,{..._,age:t.age}),c||(t.spinX=_.vz,t.spinZ=-_.vx),D(t,+!!c),f.delete(t),o&&C(t,o),S(1,d,l?t.fuse+(t.cluster?1.6:.15):.35,r),i(`force`,t,.16),a(t),!0}function A(r,i){if(!f.size)return;let a=f.keys().next().value;l?.kind===0?l.target=a:S(0,a,.9,i),x(i);let o=b(i);for(let a of f.values()){let s=a.e,c=s.projectileKind===`rocket`,l=s.projectileKind===`tnt`;if(s.dead||!t.list.includes(s)||i[7]!==a.gen||J(o,a.center)>4){w(a);continue}a.center=o,a.time+=r;let u=$(i,l),d=s.fuse-J(s,u)/32-.26;if(l&&(d<.65||!Q(e,{...s,...u},o,n,d))){O(s,i,a.effect)||w(a);continue}let f=(c?s.life-s.age:s.fuse)<=.35;if(!c&&(f||a.time>.75)){O(s,i,a.effect)||w(a);continue}let p=J(s,u),m=Math.min(1,r*32/Math.max(.001,p)),h={x:s.x+(u.x-s.x)*m,y:s.y+(u.y-s.y)*m,z:s.z+(u.z-s.z)*m};Z(e,s,h,l?s.size/2:s.radius||.25)?(Object.assign(s,h),p<.15&&(a.hold+=r),(a.hold>=.16||f&&p<.15)&&(O(s,i,a.effect)||w(a))):l&&O(s,i,a.effect)||w(a)}}function P(e,t){e.detachForSmileball?.(),S(0,e,.9,t);let n=i(`force`,e,1);f.set(e,{e,gen:c,center:b(t),time:0,hold:0,effect:n,velocity:{vx:e.vx,vy:e.vy,vz:e.vz}}),e.held=!0,e.projectileKind!==`rocket`&&(e.vx=e.vy=e.vz=0)}function F(t,n){if(!n||e.explosives.get(t)!==k.c4.id)return!1;let r={x:N(t)+.5,y:M(t)+.5,z:j(t)+.5},i=b(n);return J(r,i)>10||!X(e,i,r,t)?!1:(o(t),!0)}function I(r,a){if(!a){T();return}if(c!==a[7]&&(T(),c=a[7]),r<=0)return;l&&(l.remaining-=r,l.remaining<=0&&(l=null)),A(r,a);let o=b(a);for(let s of t.list){if(s.dead||s.held)continue;let t=s.sponge&&!s.smileballSpawned;if(s.water&&!t)continue;let c=s.projectileKind===`tnt`&&s.playerLit;if(!c&&s.projectileKind!==`grenade`&&s.projectileKind!==`rocket`)continue;let l=s.projectileKind===`rocket`,d=J(s,o);if(d>18)continue;let f=c&&h.get(s);if(f){if(Math.abs(s.vx-f.vx)+Math.abs(s.vz-f.vz)+Math.abs(s.vy-(f.vy-22*v.peek().gravityScale*(s.age-f.age)))<.01)continue;h.delete(s)}let p=s.x-o.x,g=s.y-o.y,_=s.z-o.z,y=p*s.vx+g*s.vy+_*s.vz;if(m.has(s)&&y>=0)continue;if(t){let t=u+s.radius+1;y<0&&d<=t+Math.hypot(s.vx,s.vy,s.vz)*r&&X(e,o,s)&&O(s,a);continue}if(c){if(d>10||!X(e,o,s))continue;s.blockId===k.c4.id&&!s.smileballPrimed&&(s.smileballPrimed=!0,s.fuse=Math.max(s.fuse,2));let t=$(a,!0,s),r=s.fuse-J(s,t)/32-.26;r>=.65&&Q(e,{...s,...t},o,n,r)?P(s,a):O(s,a);continue}let b=s.vx*s.vx+s.vy*s.vy+s.vz*s.vz,x=q(-y/Math.max(.001,b),0,l?.45:Math.min(.65,s.fuse)),C=Math.hypot(p+s.vx*x,g+s.vy*x+(l?s.gravity:-22)*v.peek().gravityScale*x*x*.5,_+s.vz*x),w=l?7.5:Math.max(8,s.power*2+.5);if((l?y>=0||C>w:d>w&&C>w)||!X(e,o,s))continue;let T=l&&s.hole?1:E(s),A=J(s,n)>=K;l?T===0&&A&&d>8?(S(2,s,.3,a),i(`laser`,{x:s.x,y:s.y,z:s.z},.25),D(s,0),s.detonate()):d<=5+Math.sqrt(b)*r&&P(s,a):T===1&&A&&d>s.power*2+.8?(s.detachForSmileball?.(),S(2,s,.3,a),i(`laser`,{x:s.x,y:s.y,z:s.z},.25),D(s,1),s.detonate()):d<=s.power*2+1&&(s.fuse<=.4?O(s,a):P(s,a))}}return{update:I,present:x,reset:T,interceptC4:F}}function ne(e,t,n,r){let i=null,a=()=>{i&&=(e.sponge(i.id,0,0,0,0),t.sponge(i.id,0,0,0,0,0),null)};return{start(e,t){a(),i={id:n.nextSpongeId++,gen:e,remaining:t,scan:0}},stop:a,update(n,o){i&&(o===i.gen?n<=0||(i.remaining-=n,i.remaining<=0?a():(t.sponge(i.id,r.x,r.y,r.z,6,.15),i.scan-=n,i.scan<=0&&(e.sponge(i.id,r.x,r.y,r.z,6),i.scan=.15))):a())}}}function re(e,t,n,r,i,a=Math.random){let o=a()*Math.PI*2,s=.16+a()*.08;for(let a=0;a<8;a++){let c=o+a*Math.PI/4,l=Math.sin(c),u=Math.cos(c),d=n+l,f=i+u,p=!0;for(let t=Math.floor(d-.24);t<=Math.floor(d+.24);t++)for(let n=Math.floor(f-.24);n<=Math.floor(f+.24);n++)for(let i=Math.floor(r-.24);i<=Math.floor(r+.24);i++)(!e.inBounds(t,i,n)||e.solidAt(t,i,n))&&(p=!1);if(p)return t.spawnWaterSponge(d,r,f,l*s,.02,u*s,void 0,{smileballSpawned:!0})}return!1}function ie(e,t,n,r,i){let a=Math.floor(n),o=Math.floor(r),s=Math.floor(i);if(!e.inBounds(a,o,s))return!1;let c=A(a,o,s);return e.explosives.has(c)?(t.ignite(c,!1),!0):!1}function ae(e,t,n,r,i,a,o,s){return e.swallowAt(r,i,a,o,s)?(t.closeHole(r,i,a),n.closeHole(r,i,a),!0):!1}function oe(e,t,n,r,i,a,o=Math.random){let s=r-n.x,c=a-n.z,l=Math.hypot(s,c)||1,u=[],d=Math.floor(i);for(let t=Math.floor(r)-3;t<=Math.floor(r)+3;t++)for(let f=Math.floor(a)-3;f<=Math.floor(a)+3;f++)for(let p=d;p<=d+2;p++){let d=Math.hypot(t+.5-r,p+.5-(i+.6),f+.5-a);if(d>3||!e.inBounds(t,p,f)||!e.solidAt(t,p,f)||p<Math.floor(n.y)&&Math.abs(t+.5-n.x)<1.5&&Math.abs(f+.5-n.z)<1.5)continue;let m=((t+.5-r)*s+(f+.5-a)*c)/l;u.push({index:A(t,p,f),score:m*2-d*.5+o()*1.5})}u.sort((e,t)=>t.score-e.score);for(let e of u.slice(0,3))t.erase(e.index,!0);return Math.min(3,u.length)}function se(e,t,n,r,i,a,o=Math.random){let s=[`cobble`,`stone`,`planks`],c=Math.atan2(t.x-r,t.z-a);for(let l=0;l<16;l++){let u=l<8?c+(o()-.5)*1.8:o()*Math.PI*2,d=1.5+o()*1.7,f=Math.floor(r+Math.sin(u)*d),p=Math.floor(a+Math.cos(u)*d);if((f+.5-r)*Math.sin(c)+(p+.5-a)*Math.cos(c)<-.25)continue;let m=Math.floor(i)+3;for(;m>=Math.floor(i)-4;m--)if(e.inBounds(f,m,p)&&e.solidAt(f,m,p)){m++;break}if(!e.inBounds(f,m,p)||e.solidAt(f,m,p)||!e.solidAt(f,m-1,p)||e.waterByIndex(A(f,m,p))||f+1>t.x-t.halfW&&f<t.x+t.halfW&&p+1>t.z-t.halfW&&p<t.z+t.halfW&&m+1>t.y&&m<t.y+t.height||n&&Math.abs(f+.5-n[0])<1.1&&Math.abs(p+.5-n[2])<1.1&&m+1>n[1]&&m<n[1]+1.2)continue;let h=s[Math.floor(o()*s.length)];return e.set(f,m,p,k[h].id),!0}return!1}var ce=new URL(`hello-BIq06QXp.ogg`,import.meta.url).href,le=new URL(`ask-me-anything-DTZ93MVs.ogg`,import.meta.url).href,ue=new URL(`why-are-you-attacking-me-CI-WHnM7.ogg`,import.meta.url).href,de=new URL(`scream-AdxEpec-.ogg`,import.meta.url).href,fe=new URL(`behind-you-CLCvXj8t.ogg`,import.meta.url).href,pe=new URL(`hello-BUENA4I6.ogg`,import.meta.url).href,me=new URL(`help-QpCCTQBd.ogg`,import.meta.url).href,he=new URL(`hurt-DPQ0CkjO.ogg`,import.meta.url).href,ge=new URL(`scream-C8y09l2o.ogg`,import.meta.url).href,_e=new URL(`behind-you-eDbrWcK7.ogg`,import.meta.url).href;async function ve(e,t,n){let[r,i,a]=await Promise.all([R(),w({0:ce,1:le,2:ue,3:de,4:fe}),w({0:pe,1:me,2:he,3:ge,4:_e}),e.smileball.loadBehavior()]);e.smileball.installModel(F,r),G(t,r),G(t,r,`sadly`);let o=null,s=0,c=0,l=null,u=0,f=0,p=null,{gfx:m,sim:h,world:v,entities:O,debris:k,singularities:A,player:j}=n,M=new D(m,h,v,k,e),N={x:0,y:0,z:0},P={x:0,y:0,z:0},I=ne(h,k,O,N),L=[],z=()=>{o?.(),o=null,c=0},B=()=>{if(!l||l[7]!==s||c<=0)return;let t=d(1-l[9])+1;for(let n of[l,e.smileball.past])n&&n[7]===s&&n[14]===t&&(n[14]=t+1)},V=()=>{u=0,M.stop(),p?.stop(),p=null},H=[],U=()=>{for(let e of H)e.remaining=0,e.laser.stop(),e.voice?.stop(),e.voice=null},W=te({world:v,entities:O,player:j,ignite(e){h.ignite(e,!1,!0)},react(t,n,r){V(),e.smileball.projectileReaction(t,n,r)},thrown(e){e.projectileKind===`rocket`?C(e.x,e.y,e.z):T(e.x,e.y,e.z)},beam(t,n,r){let i=H.find(e=>e.remaining<=0);!i&&H.length<8&&(i={laser:new D(m,h,v,k,e),remaining:0},H.push(i)),i||=H.reduce((e,t)=>e.remaining<t.remaining?e:t),i.laser.stop(),i.voice?.stop(),Object.assign(i,{target:n,remaining:r,gen:l[7]});let a=t===`force`;for(let e of[i.laser.beam,i.laser.flare])e.uniforms.uCore.value=a?[1,1,.65]:[1,.94,.9],e.uniforms.uEdge.value=a?[1,.8,.05]:[1,.16,.1];return i.laser.beam.uniforms.uRadius.value=a?.13:.075,i.laser.firing=!0,Object.assign(N,Y(l)),i.voice=b(N.x,N.y,N.z),i}});return e.smileball.onVoice=(e,t,n,r,l,u,d)=>{if(_.value!==`sandbox`||y.value)return;z(),s=l;let f=2**(-5*u/12),p=d?a:i;o=p.play(e,t,n,r,f),c=o?p.duration(e,f):0},e.smileball.onPose=t=>{l=t,W.present(l,e.smileball.past),l&&l[7]===s||z(),B(),l&&l[7]===f||V(),l||(I.stop(),W.reset(),U())},e.smileball.onAction=(e,t,n)=>{if(_.value!==`sandbox`||y.value)return;let[r,i,a,o,s,c,d]=t;if(Object.assign(N,{x:r,y:i,z:a}),e===0||e===1){if(e===1&&!ie(v,h,o,s,c))return;V(),f=n,u=d,Object.assign(P,{x:o,y:s,z:c}),M.firing=!0,p=b(r,i,a)}else if(e===2)re(v,O,o,s,c);else if(e===5)I.start(n,d),E(r,i,a);else if(e===3){let e={...N};ae(A,h,k,o,s,c,e,d)&&L.push({target:e,gen:n,remaining:d})}else if(e===4){let e=!1;for(let t=0;t<2;t++)e=se(v,j,l,o,s,c)||e;e&&S()}else e===6&&oe(v,h,j,o,s,c)&&x()},g(()=>{if((_.value!==`sandbox`||y.value)&&(z(),V(),I.stop()),_.value!==`sandbox`)L.length=0,W.reset(),U();else if(y.value)for(let e of H)e.laser.stop(),e.voice?.stop(),e.voice=null}),{interceptC4(e){return W.interceptC4(e,l)},beforeProjectiles(t){_.value===`sandbox`&&(W.update(t,l),W.present(l,e.smileball.past),B(),l&&t>0&&(Object.assign(N,Y(l)),e.smileball.draw.upload(e.smileball.past,e.smileball.current,e.smileball.count)))},update(e){c=Math.max(0,c-e),l&&Object.assign(N,Y(l));for(let t of H){if(!l||l[7]!==t.gen||t.remaining<=0){t.laser.stop(),t.voice?.stop(),t.voice=null,t.remaining=0;continue}if(e<=0)continue;t.remaining-=e,t.laser.firing=!0;let n=t.target;t.laser.draw(e,N,n.x,n.y,n.z,!0),t.voice||=b(N.x,N.y,N.z),t.voice?.update(N.x,N.y,N.z,!0)}I.update(e,l?.[7]);for(let t=L.length-1;t>=0;t--){let n=L[t];l&&l[7]===n.gen&&Object.assign(n.target,N),n.remaining-=e,n.remaining<=0&&L.splice(t,1)}u>0&&(u-=e,u<=0?V():(M.draw(e,N,P.x,P.y,P.z,!0),p?.update(N.x,N.y,N.z,!0)))}}}export{ve as initializeSmileball};