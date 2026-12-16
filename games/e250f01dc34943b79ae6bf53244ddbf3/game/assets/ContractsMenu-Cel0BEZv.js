import{i as e,u as t}from"./signals-core.module-I0WOeZe6.js";import{B as n,H as r,Ht as i,I as a,It as o,Jt as s,Lt as c,M as l,O as u,Pt as d,Rt as f,b as p,g as m,gt as h,h as g,i as _,j as v,m as y,n as b,qt as x,u as S,wt as C,x as w,xt as T}from"./widgets-DmQTeqKn.js";import{i as E}from"./reactive-DF436CT6.js";import{F as D,Qt as O,Rt as k,S as A,Zt as j,c as M}from"./state-B5jv-Igk.js";import{a as N,n as P,u as F}from"./i18n-7BCai5yP.js";import{r as I}from"./game-events-DdxoW_Lq.js";import{n as L}from"./game-events-ew6GEP3V.js";import{n as R,t as z}from"./campaign-Bs7nB7JN.js";import{n as B,o as V,r as H}from"./campaign-progress-ADSoahr-.js";import{t as U}from"./advent-clock-Ca7nYo0P.js";import{c as W,s as G,t as ee}from"./screen-Dx6Ig11H.js";import{t as K}from"./Program-tBpVtaWp.js";import{I as q,O as te,d as ne,f as re,i as ie,k as ae,m as oe,n as se,r as ce,v as le,x as ue}from"./renderer-BrN04bX0.js";import{b as de,n as fe,r as pe,t as me}from"./blocks-C0yoo4rK.js";import{t as he}from"./Geometry-DZ48z-nn.js";import{a as ge,d as _e,o as ve,r as ye}from"./structures-CGP7Dcig.js";import{t as be}from"./voxelgpu-Cc46I7wu.js";import{r as xe}from"./isle-host-CHG22LBU.js";import{t as Se}from"./dirty-CCadsGOM.js";import{n as Ce}from"./CampaignProgress-BG22rdut.js";import{r as we}from"./menu-chrome-4DhadYNM.js";var Te=[{n:[1,0,0],axis:0,tile:1,corners:[[1,0,1],[1,0,0],[1,1,0],[1,1,1]],uv:e=>[1-e[2],1-e[1]]},{n:[-1,0,0],axis:0,tile:1,corners:[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],uv:e=>[e[2],1-e[1]]},{n:[0,1,0],axis:1,tile:0,corners:[[0,1,1],[1,1,1],[1,1,0],[0,1,0]],uv:e=>[e[0],e[2]]},{n:[0,-1,0],axis:1,tile:2,corners:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],uv:e=>[e[0],e[2]]},{n:[0,0,1],axis:2,tile:1,corners:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],uv:e=>[e[0],1-e[1]]},{n:[0,0,-1],axis:2,tile:1,corners:[[1,0,0],[0,0,0],[0,1,0],[1,1,0]],uv:e=>[1-e[0],1-e[1]]}],J=1024;function Ee(e){let t=new Map,n=1/0,r=1/0,i=1/0,a=-1/0,o=-1/0,s=-1/0,c=(e,c,l,u)=>{e<-512||c<-512||l<-512||e>=512||c>=512||l>=512||(t.set(e+512+(c+512)*J+(l+512)*J*J,u),u!==0&&(e<n&&(n=e),e>a&&(a=e),c<r&&(r=c),c>o&&(o=c),l<i&&(i=l),l>s&&(s=l)))};e.buildPreview({setBlock(e,t,n,r){c(e,t,n,fe[r].id)},stampStructure(e,t,n,r=0,i=0){let a=ye[e];if(!a)return;let o=r&3,s=_e(a,t,n,o);a.build((e,t,n,r)=>c(s.x+ge(a,o,e,n),i+t,s.z+ve(a,o,e,n),fe[r].id))}}),a<n&&(n=a=r=o=i=s=0);let l=a-n+1,u=o-r+1,d=s-i+1,f=new Uint8Array(l*u*d);return t.forEach((e,t)=>{let a=t%J-512-n,o=Math.floor(t/J)%J-512-r,s=Math.floor(t/(J*J))-512-i;a>=0&&a<l&&o>=0&&o<u&&s>=0&&s<d&&(f[a+s*l+o*l*d]=e)}),{grid:f,gw:l,gh:u,gd:d}}function De(e){return e!==0&&!me[e].transparent}function Oe(e,t){let n=t.grid,r=t.gw,i=t.gh,a=t.gd,o=(e,t,o)=>e<0||e>=r||t<0||t>=i||o<0||o>=a?0:n[e+o*r+t*r*a],s=r,c=-1,l=i,u=-1,d=a,f=-1;for(let e=0;e<i;e++)for(let t=0;t<a;t++)for(let i=0;i<r;i++)n[i+t*r+e*r*a]!==0&&(i<s&&(s=i),i>c&&(c=i),e<l&&(l=e),e>u&&(u=e),t<d&&(d=t),t>f&&(f=t));c<0&&(s=l=d=0,c=u=f=0);let p=(s+c+1)/2,m=(l+u+1)/2,h=(d+f+1)/2,g=c-s+1,_=f-d+1,v=fe.lantern_glass?.id??-1,y=fe.star_ivory?.id??-1,b=[];for(let e=l;e<=u;e++)for(let t=d;t<=f;t++)for(let i=s;i<=c;i++){let o=n[i+t*r+e*r*a];(o===v||o===y)&&b.push(i+.5,e+.5,t+.5,o===y?1.2:1)}let x=[],S=[],C=[],w=[],T=[],E=[],D=[],O=[0,0,0,0],k=0,A=0;for(let e=l;e<=u;e++)for(let t=d;t<=f;t++)for(let i=s;i<=c;i++){let s=n[i+t*r+e*r*a];if(s===0)continue;let c=pe[s];if(c)for(let n=0;n<Te.length;n++){let r=Te[n],a=r.n,l=i+a[0],u=e+a[1],d=t+a[2],f=o(l,u,d);if(f!==0&&(De(f)||f===s))continue;let g=(r.axis+1)%3,_=(r.axis+2)%3;for(let n=0;n<4;n++){let f=r.corners[n],D=f[g]*2-1,k=f[_]*2-1,j=g===0?D:0,M=g===1?D:0,N=g===2?D:0,P=_===0?k:0,F=_===1?k:0,I=_===2?k:0,L=+!!De(o(l+j,u+M,d+N)),R=+!!De(o(l+P,u+F,d+I)),z=+!!De(o(l+j+P,u+M+F,d+N+I));O[n]=L&&R?0:3-(L+R+z);let B=i+f[0],V=e+f[1],H=t+f[2],U=B-p,W=V-m,G=H-h,ee=U*U+G*G;ee>A&&(A=ee),x.push(U,W,G),S.push(a[0],a[1],a[2]);let K=r.uv(f);C.push(K[0],K[1]),w.push(c[r.tile]),T.push(be[O[n]]);let q=s===v||s===y?1.35:0;if(q===0&&b.length>0){let e=B+a[0]*.25,t=V+a[1]*.25,n=H+a[2]*.25;for(let r=0;r<b.length;r+=4){let i=b[r]-e,o=b[r+1]-t,s=b[r+2]-n,c=i*i+o*o+s*s;if(c>=49)continue;let l=Math.max(0,1-c/49),u=Math.max(.3,(i*a[0]+o*a[1]+s*a[2])/Math.max(.5,Math.sqrt(c))*.65+.35);q+=b[r+3]*l*l*u*1.15}}E.push(Math.min(1.4,q))}O[0]+O[2]>O[1]+O[3]?D.push(k,k+1,k+2,k,k+2,k+3):D.push(k+1,k+2,k+3,k+1,k+3,k),k+=4}}return{geometry:new he(e,{position:{size:3,data:new Float32Array(x)},normal:{size:3,data:new Float32Array(S)},uv:{size:2,data:new Float32Array(C)},layer:{size:1,data:new Float32Array(w)},ao:{size:1,data:new Float32Array(T)},lamp:{size:1,data:new Float32Array(E)},index:{data:new Uint32Array(D)}}),radius:Math.sqrt(A),halfHeight:(u-l+1)/2,footprintAspect:Math.max(g,_)/Math.min(g,_),quads:k/4}}var ke=`#version 300 es
precision highp float;
uniform mat4 uModel, uView, uProjection;
uniform float uTime;
in vec3 position, normal, cell;
out vec3 vInk;

float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.11369, 0.13787));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec4 lo = vec4(hash(i), hash(i + vec3(1,0,0)), hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)));
    vec4 hi = vec4(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), hash(i + vec3(0,1,1)), hash(i + 1.0));
    vec4 plane = mix(lo, hi, f.z);
    return mix(mix(plane.x, plane.y, f.x), mix(plane.z, plane.w, f.x), f.y);
}

void main() {
    vec3 sampleAt = cell * 0.32 + vec3(5.2, 1.8, 8.3) + uTime * vec3(0.17, -0.23, 0.1);
    float field = 0.73 * noise3(sampleAt) + 0.27 * noise3(sampleAt * 2.1 + 4.7);
    float radius = length(cell / vec3(9.0, 7.0, 9.0));
    float density = field - 0.28 * radius * radius;
    if (density < 0.35) {
        gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
        return;
    }
    vec3 face = normalize(mat3(uModel) * normal);
    float light = clamp(dot(face, vec3(-0.45, 0.8, 0.4)), 0.0, 1.0);
    float grain = hash(cell + 17.0);
    vInk = mix(vec3(0.027, 0.038, 0.067), vec3(0.24, 0.31, 0.42), light) * (0.7 + 0.45 * grain);
    vInk += vec3(0.12, 0.20, 0.27) * smoothstep(0.91, 1.0, grain) * (1.0 - smoothstep(0.35, 0.49, density));
    gl_Position = uProjection * uView * uModel * vec4(cell + position, 1.0);
}
`,Ae=`#version 300 es
precision mediump float;
in vec3 vInk;
out vec4 fragColor;
void main() { fragColor = vec4(vInk, 1.0); }
`;function je(e,{uProjection:t,uView:n,uModel:r}){let{geometry:i}=Oe(e,Ee({buildPreview:e=>e.setBlock(0,0,0,`stone`)})),a=[];for(let e=-7;e<=7;e++)for(let t=-9;t<=9;t++)for(let n=-9;n<=9;n++)(n*n+t*t)/81+e*e/49<=1&&a.push(n,e,t);return i.addAttribute(`cell`,{size:3,data:new Float32Array(a),instanced:1}),{geometry:i,program:new K(e,{vertex:ke,fragment:Ae,cullFace:e.BACK,uniforms:{uProjection:t,uView:n,uModel:r,uTime:{value:0}}}),radius:10,halfHeight:7.5}}var Me=.34,Ne=1.4,Pe=.22,Fe=.06,Ie=4.7;function Le(e,t){return Math.min(e*.34,t*.46)*Ne}function Re(e,t){return Math.min(e*.62,Le(e,t)*2.6)}function ze(e,t,n,r,i,a,o=!1){let s=e-t,c=Math.min(Math.abs(s),1)*Pe,l=1+c,u=o&&a?Math.min(1.5,Math.sqrt(a.footprintAspect)):1,d=a?Math.min(Le(r*u,i)/a.radius,i*.42*Ne/(a.halfHeight*Math.cos(Me)+a.radius*Math.sin(Me))):0,f=a?Math.sin(2*Math.PI/Ie*n+e*1.7)*Fe*a.radius*d:0;return{x:s*Re(r,i),y:-f/l,depth:c,spread:l,modelScale:d}}var Be=Math.PI/180*30,Ve=100,He=1,Ue=400,We=.2,Ge=[1,1,1],Ke=`#version 300 es
precision highp float;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
in vec3 position;
in vec3 normal;
in vec2 uv;
in float layer;
in float ao;
in float lamp;
out vec2 vUv;
out float vLayer;
out float vAO;
out float vLamp;
out vec3 vNormal;
void main() {
    vUv = uv;
    vLayer = layer;
    vAO = ao;
    vLamp = lamp;
    // Uniform scale throughout, so the model's own 3x3 is a rotation times a
    // positive number and normalizing in the fragment is the whole of it.
    vNormal = mat3(uModel) * normal;
    gl_Position = uProjection * uView * uModel * vec4(position, 1.0);
}
`,qe=`#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUv;
in float vLayer;
in float vAO;
in float vLamp;
in vec3 vNormal;
uniform highp sampler2DArray uAtlas;
uniform vec3 uAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uFillColor;
uniform vec3 uFillDir;
uniform vec3 uTint;
uniform float uBlackout;
out vec4 fragColor;
${te}
${oe}
void main() {
    vec2 dx = dFdx(vUv), dy = dFdy(vUv);
    // Keep texel interiors crisp; blend only within a screen pixel of each
    // boundary. Continuous gradients select the mips as the island turns.
    vec2 pixel = vUv * ${16 .toFixed(1)};
    vec2 footprint = clamp((abs(dx) + abs(dy)) * ${16 .toFixed(1)}, vec2(0.00001), vec2(1.0));
    vec2 boundary = floor(pixel + 0.5);
    vec2 filteredUv = (boundary + clamp((pixel - boundary) / footprint, -0.5, 0.5)) / ${16 .toFixed(1)};
    vec3 t = vec3(filteredUv, vLayer);
    vec4 tex = textureGrad(uAtlas, t, dx, dy);
    if (tex.a < 0.004) discard;
    vec3 albedo = tex.rgb * uTint;
    vec3 nn = normalize(vNormal);
    float aoLin = vAO * vAO;
    vec3 ambient = mix(uGroundAmbient, uAmbient, smoothstep(-0.85, 0.75, nn.y));
    float ndl = max(dot(nn, -uSunDir), 0.0);
    float faceBias = 1.0 + 0.06 * max(nn.y, 0.0) + 0.12 * max(nn.x, 0.0) - 0.10 * max(nn.z, 0.0);
    float sunNdl = ndl > 0.0 ? pow(ndl, 0.58) * faceBias : 0.0;
    float ambScale = 1.0 - 0.22 * min(1.0, sunNdl) * (1.0 - max(nn.y, 0.0));
    vec3 lit = (ambient * ambScale + uFillColor * max(dot(nn, -uFillDir), 0.0)) * pow(max(aoLin, 0.0001), 1.08)
        + (sunNdl > 0.0 ? uSunColor * sunNdl * mix(vec3(0.28, 0.25, 0.22), vec3(1.0), aoLin) : vec3(0.0));
    if (uBlackout > 0.5) {
        float shade = clamp(0.18 + 0.52 * sunNdl + 0.24 * max(nn.y, 0.0), 0.0, 1.0) * mix(0.45, 1.0, aoLin);
        vec3 silhouette = mix(vec3(0.022, 0.028, 0.042), vec3(0.082, 0.100, 0.132), shade);
        vec3 rgb = gradeColorRGB(silhouette, 1.0);
        fragColor = vec4(rgb * tex.a, tex.a);
        return;
    }
    // Warm amber lantern pools stay clearly visible in bright unlocked winter-night islands.
    float pool = clamp(vLamp, 0.0, 1.4) * mix(0.65, 1.0, aoLin);
    vec3 baseCol = albedo * lit;
    baseCol = mix(baseCol, baseCol * vec3(1.16, 0.85, 0.50), clamp(pool * 0.52, 0.0, 0.58));
    vec3 warmPool = tex.rgb * vec3(1.25, 0.64, 0.18) * pool * mix(vec3(0.70), vec3(0.55), uTint);
    // Grade after tone-mapped gamma encoding, then premultiply for the HUD's source-over blend.
    vec3 rgb = gradeColorRGB(pow(toneMapDaylight(baseCol + warmPool), vec3(0.4545454545)) * mix(0.82, 1.0, aoLin), 1.0);
    fragColor = vec4(rgb * tex.a, tex.a);
}
`,Je=[.42,.48,.59],Ye=[.35,.35,.35],Xe=1.45,Y={on:!1,node:null,count:0,missions:[],locked:null,focus:0,pos:0,spin:0,clock:0,dragging:!1,dragFrom:0,spacing:1},X=null,Z=[],Ze=z.length,Qe=t(0);function $e(e){return!!(X&&X.isles[e])}function et(e,t){for(let n=0;n<e.length;n++)for(let r=0;r<(n===0?1:2);r++){let i=r===0?t+n:t-n;if(i<0||i>=e.length)continue;let a=e[i];a===Ze||Z[a]||(Z[a]=null,R(a).then(e=>{Z[a]=e}))}}function tt(e,t,n,r){Y.on=!0,Y.node=e,Y.missions=t.slice(),Y.count=t.length,Y.locked=n,Y.focus=r,Y.pos=r,Y.dragging=!1,et(t,r),Se()}function nt(e){e&&Y.node!==e||(Y.on=!1,Y.node=null,Y.locked=null)}function rt(e){if(X)return X;let t=e.gl,n=de(),r=new K(t,{vertex:Ke,fragment:qe,cullFace:t.BACK,uniforms:{uColorGrade:ae.uColorGrade,uProjection:{value:new q},uView:{value:new q},uModel:{value:new q},uAtlas:{value:le(t,n,16,{texelAA:!0})},uAmbient:{value:ue(Je)},uGroundAmbient:{value:ue(Ye)},uSunColor:{value:ue(ne,Xe)},uSunDir:{value:re},uFillColor:{value:ue(se,ie)},uFillDir:{value:ce},uTint:{value:[1,1,1]},uBlackout:{value:0}}});return r.setBlendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),X={gl:t,program:r,isles:[],order:[]},X}function it(e){let t=new q,n=new q,r=new q,i=window.matchMedia(`(prefers-reduced-motion: reduce)`),a=()=>Y.on&&Y.node!==null&&!k.value&&!M.value,o=()=>{if(!a())return;let e=performance.now()/1e3,t=Y.clock?e-Y.clock:0;if(Y.clock=e,t>.1&&(t=.1),Y.spin+=t*We,!Y.dragging){let e=1-Math.exp(-9*t);Y.pos+=(Y.focus-Y.pos)*e,Math.abs(Y.focus-Y.pos)<.001&&(Y.pos=Y.focus)}},s={};return{update:o,draw:()=>{if(!a())return;let o=Y.node;if(!o.visible||o.width<=0||o.height<=0)return;let c=g(o,s),l=o.width*c.a,u=o.height*c.d;if(l<=0||u<=0)return;let d=c.tx+l/2,f=c.ty+u/2,p=rt(e),m=p.gl,h=e.width,_=e.height,v=200*Math.tan(Be/2)/_,y=Le(l,u),b=Re(l,u);Y.spacing=b,t.fromPerspective({fov:Be,aspect:h/_,near:He,far:Ue}),n.identity(),n.translate([0,0,-100]),p.program.uniforms.uProjection.value=t,p.program.uniforms.uView.value=n;let x=l/2+y,S=p.order;S.length=0;for(let e=0;e<Y.count;e++)S.push(e);S.sort((e,t)=>Math.abs(e-Y.pos)-Math.abs(t-Y.pos));for(let e=0;e<S.length;e++){let t=Y.missions[S[e]];if(!p.isles[t]){if(t===Ze)p.isles[t]=je(m,p.program.uniforms);else if(Z[t])p.isles[t]=Oe(m,Ee(Z[t]));else continue;Qe.value++;break}}let C=0;for(;C<S.length&&Math.abs(S[C]-Y.pos)*b<x;)C++;S.length=C,e.setDepthMask(!0),m.clear(m.DEPTH_BUFFER_BIT);for(let e=S.length-1;e>=0;e--){let t=S[e],n=p.isles[Y.missions[t]];if(!n)continue;let a=Y.missions[t]===Ze,o=a&&i.matches,s=ze(t,Y.pos,o?0:Y.clock,l,u,n,h<=_&&!a),c=s.modelScale*v;r.identity(),r.translate([(d-h/2+s.x)*v*s.spread,(_/2-f-s.y)*v*s.spread,-s.depth*Ve]),r.rotate(Me,[1,0,0]),r.rotate(o?.45:Y.spin+t*.7,[0,1,0]),r.scale([c,c,c]),p.program.uniforms.uModel.value=r;let m=n.program||p.program;if(a)m.uniforms.uTime.value=o?0:Y.clock;else{let e=!!(Y.locked&&Y.locked(t));m.uniforms.uTint.value=Ge,m.uniforms.uBlackout.value=+!!e}if(!m.use())break;n.geometry.draw({program:m})}m.renderer.currentGeometry=null},active:a,destroy:()=>{if(X){for(let e=0;e<X.isles.length;e++)X.isles[e]?.geometry.remove(),X.isles[e]?.program?.remove();X.program.remove(),X=null}}}}xe(it);function at(e){let t=Math.sin(e*78.233+4.19)*43758.5453;return t-Math.floor(t)}function Q(e,t,n,r,i,a,o,s){f(e,t,n,i-o/2,a-s/2,o,s,r.x,r.y,r.w,r.h,r.layer)}var ot=class extends c{constructor(e){super(e),this.dot=F(l),this.glow=F(a)}build(e,t,n,r){if(!this.visible||this.width<=0||r<=0)return;let i=this.beginQuads(e,t,n,r);if(i.wtx>n.x1||i.wtx+i.wa*this.width<n.x0){e.popWorld();return}e.animated=!0;let a=performance.now()*.001,o=this.width/4,s=this.width*.5,c=this.height*.5,l=i.ta,u=.72+.16*Math.sin(a*21)+.11*Math.sin(a*47+1.4);i.tr=255,i.tg=104,i.tb=18,i.ta=Math.round(l*u),Q(this,e,i,this.glow,s,c,1.9*o,1.45*o),i.tg=133,i.tb=27,i.ta=l,Q(this,e,i,this.dot,s-.12*o,c,.57*o,.31*o),i.tg=234,i.tb=163,Q(this,e,i,this.dot,s,c,.29*o,.19*o);for(let t=0;t<8;t++){let n=a*(1.18+t*.084)+t*.618,r=Math.floor(n),u=n-r,d=r*8+t,f=u/(.5+.35*at(d));if(f>=1)continue;let p=(at(d+19)-.5)*3.6,m=1.3+2*at(d+51),h=s+o*p*f,g=c+o*f*(1.65*f-m),_=Math.max(1,o*(.15-.065*f)),v=Math.min(f,.065);i.tr=255,i.tg=122,i.tb=31,i.ta=Math.round(l*(1-f)*.65),Q(this,e,i,this.dot,h-o*p*v,g-o*(3.3*f-m)*v,_,_),i.tg=Math.round(244-132*f),i.tb=Math.round(169*(1-f)),i.ta=Math.round(l*(1-f*f)),Q(this,e,i,this.dot,h,g,_,_)}e.popWorld()}},st=Array.from({length:z.length},(e,t)=>t),$=t(0),ct={ready:{paper:16770741,ink:3747124,band:9846829,icon:r.play},stars:{paper:12834528,ink:2439503,band:3757421,icon:`progress-star.svg`},timed:{paper:4545397,ink:15988735,band:2702680,icon:`icon-finish-clock.svg`},unpublished:{paper:6451847,ink:16777215,band:3623005,icon:`classified-block.svg`}};function lt(e){let t=Math.ceil(e/1e3),n=e=>String(e).padStart(2,`0`);return`${n(Math.floor(t/3600))}:${n(Math.floor(t/60)%60)}:${n(t%60)}`}function ut(e,t,n){if(e===`timed`){let e=j(t)-n,r=864e5;if(e<r)return lt(e);let i=Math.ceil(e/r);return N(i===1?`1 DAY`:`{count} DAYS`,{count:i},P.value)}return e===`stars`?`${H.value}/${O(t)}`:e===`ready`?`PLAY!`:`SOON`}function resumeLevel(){
    const first=z.findIndex((level,index)=>B(index)==="ready"&&!A.value.missions[level.key]?.completed);
    return first<0?Math.max(0,V()):first;
 }function dt(){return $.value=resumeLevel(),R($.peek())}function ft({index:t,unit:r,stride:a,select:s,now:c,frontier:l}){let f=()=>Math.min(4.9*r(),a()*.81),m=()=>f()*96/84,g=()=>(a()-f())/2,_=()=>2.16*r(),b=()=>.89*r(),S=()=>4.8*r(),C=()=>$.value===t,E=e(()=>B(t,c.value)),D=e(()=>ut(E.value,t,c.value)),O=e(()=>E.value===`timed`&&D.value.length>=7),k=()=>f()*(O.value?.14:.18),j=z[t],M=e(()=>{let e=j&&A.value.missions[j.key];return!!(e?.best||e?.completed||e?.medal)}),N=()=>M.value?`advent-tag-torn.svg`:`advent-tag.svg`,P=()=>ct[E.value],F=t===st.length-1,I=()=>t===l.value,L=()=>a()+.5,R=()=>1.52*r(),V=()=>a()*.46;return w(i,{group:!0,width:a,height:()=>7.8*r(),...y(()=>s(t)),children:[!F&&w(i,{floating:!0,x:()=>a()/2,y:()=>.44*r(),width:L,height:R,children:[p(i,{floating:!0,fill:!0,visible:()=>t<=l.value,clip:()=>I()?new x(0,0,V(),R()):null,children:p(o,{floating:!0,fill:!0,texture:`advent-fuse-charred.svg`})}),p(i,{floating:!0,fill:!0,visible:()=>t>=l.value,clip:()=>I()?new x(V(),0,L()-V(),R()):null,children:p(o,{floating:!0,fill:!0,texture:`advent-fuse.svg`,tint:()=>I()?v:10661299})})]}),p(o,{floating:!0,x:()=>g()-.16*r(),y:()=>_()-.16*r(),width:()=>f()+.32*r(),height:()=>m()+.32*r(),texture:N,tint:n,visible:C}),p(o,{floating:!0,x:g,y:_,width:f,height:m,texture:N,tint:()=>P().paper}),p(o,{floating:!0,x:g,y:_,width:f,height:m,texture:N,alpha:0,states:{"group-hover":{alpha:.12}},transition:{alpha:.12}}),w(i,{floating:!0,x:g,y:_,width:f,height:m,children:[w(i,{floating:!0,x:()=>f()*.08,y:()=>m()*.07,width:()=>f()*.84,height:()=>m()*.21,align:`center`,justify:`center`,children:[p(o,{floating:!0,fill:!0,texture:T,tint:()=>P().band}),p(d,{font:u,text:`DEC`,size:()=>f()*.19,letterSpacing:()=>f()*.025,tint:16777215})]}),p(i,{floating:!0,y:()=>m()*.275,width:f,height:()=>m()*.4,align:`center`,justify:`center`,children:p(d,{font:h,text:String(t+1).padStart(2,`0`),size:()=>f()*.49,tint:()=>P().ink})}),w(i,{floating:!0,y:()=>m()*.71,width:f,height:()=>m()*.26,visible:()=>!M.value,direction:`row`,align:`center`,justify:`center`,gap:()=>f()*(O.value?.02:.045),children:[p(o,{texture:()=>P().icon,width:k,height:k,tint:()=>E.value===`stars`?8409866:P().ink}),p(d,{font:u,text:D,size:()=>f()*(O.value?.16:.19),tint:()=>P().ink})]})]}),p(o,{floating:!0,x:()=>a()/2-.12*r(),y:b,width:()=>.24*r(),height:()=>_()-b()+.31*r(),texture:T,tint:12561824}),p(ot,{floating:!0,x:()=>(F?.5:1)*a()-S()/2,y:()=>(F?b():1.53*r())-S()/2,width:S,height:S,visible:()=>t===l.value})]})}function pt(e,t){return!z[e]||t===`timed`||t===`unpublished`}function mt({index:e,classified:t,width:n,height:r,now:a}){let o=t?Ze:e;return w(i,{width:n,height:r,align:`center`,justify:`center`,ref:t=>{tt(t,[o],()=>B(e,a.peek())===`stars`,0),E(()=>nt(t))},children:[p(s,{floating:!0}),p(i,{floating:!0,fill:!0,align:`center`,justify:`center`,visible:()=>(Qe.value,!$e(o)),children:p(_,{size:()=>Math.min(n(),r())*.08})})]})}function ht({index:t,classified:n,tall:r,unit:a,width:s,now:c}){let l=n?null:z[t],f=()=>l&&A.value.missions[l.key],g=e(()=>B(t,c.value)),_=()=>g.value===`ready`,v=()=>g.value===`timed`?lt(j(t)-c.value):ut(g.value,t,c.value),b=l?.name||`CLASSIFIED`,x=r?0:new d({font:h,text:b,size:1}).width,S=()=>r?2.45*a():Math.min(3.35*a(),(s()-1)/x),E=()=>r?a():Math.max(a(),Math.min(68/3.2,1.4*a())),O=r?`center`:`start`;return w(i,{width:s,direction:`column`,align:O,gap:()=>(l?1.1:.65)*a(),children:[w(i,{direction:`column`,align:O,children:[p(d,{font:h,text:b,size:S,offsetY:()=>l?S()*.185:0,wrapWidth:s,align:r?`center`:`left`,lineSpacing:r?.91:.72,tint:C}),l&&p(m,{each:()=>[f()],children:e=>p(Ce,{count:e?.medal||0,score:e?.best?.score,size:r?1.65:1.8,unit:E})})]}),w(i,{group:!0,width:()=>11*E(),height:()=>3.2*E(),align:`center`,justify:`center`,direction:`row`,gap:()=>.65*E(),...y(()=>{_()&&(I.measure(`deploy`,l.key,`interact`),D.startCampaign(t))}),children:[p(o,{floating:!0,fill:!0,texture:T,tint:()=>_()?16763504:2440531}),p(o,{floating:!0,fill:!0,texture:T,visible:_,alpha:0,states:{"group-hover":{alpha:.18}},transition:{alpha:.1}}),p(o,{floating:!0,y:()=>3.01*E(),width:()=>11*E(),height:()=>.19*E(),texture:T,tint:()=>_()?13403468:4546680}),p(o,{texture:()=>ct[g.value].icon,width:()=>1.05*E(),height:()=>1.05*E(),tint:()=>_()?3351346:12111322}),p(d,{font:u,size:()=>1.08*E(),letterSpacing:()=>.12*E(),text:v,visible:()=>!_(),tint:12111322}),l&&p(d,{font:`chakra-petch-700.woff2`,size:()=>1.08*E(),letterSpacing:()=>.12*E(),text:`DEPLOY`,visible:_,tint:3351346,ref:L(`menu`,`deploy`,l.key)})]})]})}function gt({tall:t,back:a}){let s=e(()=>!t&&window.self!==window.top&&Math.min(W(),G())<640),c=()=>Math.min(ee({preserveBaseMinimum:!0}),W()/(t?25:62),G()/(t?26:38)),l=()=>Math.min(.06*W(),4*c()),f=()=>t?l():.75*c(),h=()=>5.2*c(),g=()=>{let e=t?c():Math.max(c(),Math.min(11.25,10.7*c()/9));return s.value?1.32*e:e},_=()=>s.value?8.8*g():10.7*c(),v=()=>G()-_(),y=()=>v()-h(),x=()=>Math.max(5.85*g(),(W()-f()-l())/st.length),T=()=>W()*(t?.96:.6),E=()=>Math.min(W()*.035,Math.max(0,(1280-W())*.14)),D=()=>t?y()-10.4*c():G()-h(),O=()=>t?W()-2*l():W()*.38,k=U(1e3),A=e(()=>V(k.value)),j=e(()=>{let e=$.value;return`${e}:${+!!pt(e,B(e,k.value))}`}),M,N=e=>f()+(e+.5)*x()-W()/2,P=e=>{$.value=e,M?.smoothTo(N(e))};return w(i,{floating:!0,width:W,height:G,children:[w(i,{floating:!0,width:W,height:h,direction:`row`,align:`center`,justify:()=>s.value?`start`:`between`,padding:()=>({x:s.value?l()/2:l()}),gap:()=>s.value?c():0,children:[p(b,{winter:!0,label:t?void 0:`BACK`,icon:r.exit,press:a,unit:c,width:()=>t?Math.max(44,3.4*c()):7.3*c(),height:()=>Math.max(44,3.1*c()),size:1}),p(we,{text:`DECEM`,suffix:`BOOM`,size:t?1.38:1.85,spacing:.08,tall:!0,unit:c}),w(i,{visible:()=>!s.value,direction:`row`,align:`center`,gap:()=>.42*c(),children:[p(o,{texture:`progress-star.svg`,tint:n,width:()=>1.22*c(),height:()=>1.22*c()}),p(d,{font:u,text:()=>`${H.value}/${z.length*3}`,size:()=>1.05*c(),tint:C})]})]}),p(i,{floating:!0,x:()=>t?(W()-T())/2:W()-T()+E(),y:()=>h()-(s.value?1.5*c():0),children:p(m,{each:()=>[j.value],children:e=>{let[t,n]=e.split(`:`);return p(mt,{index:Number(t),classified:n===`1`,width:T,height:D,now:k})}})}),p(i,{floating:!0,x:l,y:()=>h()+(t?D():0),width:O,height:()=>t?y()-D():y(),direction:`column`,justify:`center`,children:p(m,{each:()=>[j.value],children:e=>{let[n,r]=e.split(`:`);return p(ht,{index:Number(n),classified:r===`1`,tall:t,width:O,unit:c,now:k})}})}),p(S,{floating:!0,direction:`row`,align:`center`,initialAlign:()=>N($.peek()),ref:e=>{M=e},y:v,width:W,height:_,padding:()=>({left:f(),right:l()}),children:st.map(e=>p(ft,{index:e,unit:g,stride:x,select:P,now:k,frontier:A}))}),!1]})}export{gt as LevelsScreen,dt as prepareCampaign};