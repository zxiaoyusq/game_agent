import{$ as e,A as t,B as n,Ct as r,Dt as i,Et as a,H as o,Ht as s,I as c,It as l,L as u,O as d,Ot as f,Pt as p,Q as m,R as h,St as g,Tt as _,V as v,_ as y,b,g as x,gt as S,ht as C,i as w,kt as T,m as E,n as ee,qt as D,r as te,u as O,v as ne,wt as re,x as k,xt as A,z as j}from"./widgets-DmQTeqKn.js";import{i as M}from"./signals-core.module-I0WOeZe6.js";import{r as ie}from"./game-events-DdxoW_Lq.js";import{r as ae}from"./game-events-ew6GEP3V.js";import{F as oe}from"./state-B5jv-Igk.js";import{i as N,n as P}from"./worldgen-B7Zd10em.js";import{a as se,c as F,n as ce,o as le,s as I,t as ue}from"./screen-Dx6Ig11H.js";import{n as L,o as R,r as de}from"./icons-BoF08_0l.js";import{t as z}from"./glnode-Dz1PynMK.js";import{t as B}from"./Program-tBpVtaWp.js";import{t as V}from"./Geometry-DZ48z-nn.js";import{f as fe,u as pe}from"./i18n-7BCai5yP.js";import{t as H}from"./Texture-QtV49alw.js";import{n as me,t as he}from"./faces-BGLqCf6L.js";import{n as ge}from"./constants-CvNomrco.js";import{a as _e,i as ve,n as U,r as W,t as G}from"./menu-chrome-4DhadYNM.js";var ye=`#version 300 es
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat3 uTransform;
uniform vec4 uViewport;
uniform vec2 uSize;
uniform float uTime;
uniform float uScale;
uniform vec4 uTile;
uniform vec2 uPage;
out vec2 vUV;
out float vLight;
void main() {
  // One turn every twelve seconds, at an isometric elevation.
  float angle = 0.7853981634 + uTime * 0.5235987756;
  float c = cos(angle), s = sin(angle);
  float cp = 0.8164965809, sp = 0.5773502692;
  mat3 rotation = mat3(c, -s * sp, s * cp,
                      0.0, cp, sp,
                      -s, -c * sp, c * cp);
  vec3 p = rotation * (position * uScale);
  float size = min(uSize.x, uSize.y);
  vec2 local = uSize * 0.5 + vec2(p.x, -p.y) * size * 0.5;
  local.y -= sin(uTime * 1.0471975512) * size * 0.02;
  vec2 screen = (uTransform * vec3(local, 1.0)).xy;
  vec2 ndc = (screen - uViewport.xy) / uViewport.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, -p.z * 0.5, 1.0);
  vUV = (uTile.xy + mix(vec2(0.5), uTile.zw - 0.5, uv)) / uPage;
  vLight = 0.55 + 0.45 * max(dot(rotation * normal, normalize(vec3(-0.5, 0.8, 1.0))), 0.0);
}
`,be=`#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uTint;
uniform float uAlpha;
uniform float uOutline;
in vec2 vUV;
in float vLight;
out vec4 fragColor;
void main() {
  if (uOutline > 0.5) {
    fragColor = vec4(uTint * uAlpha, uAlpha);
    return;
  }
  vec4 texel = texture(uAtlas, vUV);
  fragColor = vec4(texel.rgb * vLight, texel.a) * uAlpha;
}
`,xe=[[1,0,0,1,3,7,5],[-1,0,0,0,4,6,2],[0,1,0,2,6,7,3],[0,-1,0,0,1,5,4],[0,0,1,4,5,7,6],[0,0,-1,0,2,3,1]];function K(e,t){let n=new Float32Array(72),r=new Float32Array(72),i=new Float32Array(48),a=new Uint16Array(36);for(let e=0;e<6;e++){let o=xe[e];for(let t=0;t<4;t++){let a=e*4+t,s=o[3+t],c=s&1?.5:-.5,l=s&2?.5:-.5,u=s&4?.5:-.5;n.set([c,l,u],a*3),r.set(o.slice(0,3),a*3),i[a*2]=o[0]?.5-u*o[0]:o[1]?.5+c:.5+c*o[2],i[a*2+1]=o[1]?.5+u*o[1]:.5-l}let s=e*4;a.set(t?[s,s+2,s+1,s,s+3,s+2]:[s,s+1,s+2,s,s+2,s+3],e*6)}return new V(e,{position:{size:3,data:n},normal:{size:3,data:r},uv:{size:2,data:i},index:{data:a}})}var Se={label:`hud.sponge-cube`,animated:!0,init(e){let t={uAtlas:{value:0},uTransform:{value:[1,0,0,0,1,0,0,0,1]},uViewport:{value:[0,0,1,1]},uSize:{value:[1,1]},uTime:{value:0},uScale:{value:1},uAlpha:{value:1},uTile:{value:[0,0,0,0]},uPage:{value:[1,1]},uTint:{value:[0,0,0]},uOutline:{value:0}},n=new B(e,{label:`hud.sponge-cube`,vertex:ye,fragment:be,uniforms:t,transparent:!0});return n.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),{uniforms:t,body:n,cube:K(e,!1),shell:K(e,!0),bodyDraw:{program:n},faces:{flipFaces:!1},started:performance.now()/1e3}},draw(e,t){let n=R(L.water_sponge);if(!n)return 0;let r=pe(n),i=t.uniforms,a=e.world,o=e.gl,s=i.uTransform.value;s[0]=a.a,s[1]=a.b,s[3]=a.c,s[4]=a.d,s[6]=a.tx,s[7]=a.ty,i.uViewport.value=e.viewportCss,i.uSize.value[0]=e.width,i.uSize.value[1]=e.height,i.uTime.value=e.time-t.started,i.uAlpha.value=e.alpha,i.uTint.value=e.node.tint,i.uTile.value[0]=r.x,i.uTile.value[1]=r.y,i.uTile.value[2]=r.w,i.uTile.value[3]=r.h;let c=fe(r.layer);return i.uPage.value[0]=c.width,i.uPage.value[1]=c.height,t.faces.flipFaces=a.a*a.d-a.b*a.c<0,se().atlas.bindPage(r.layer,0),o.renderer.setDepthMask(!0),o.clearDepth(1),o.clear(o.DEPTH_BUFFER_BIT),i.uScale.value=1,i.uOutline.value=0,t.body.depthWrite=!0,t.body.use(t.faces)?(t.cube.draw(t.bodyDraw),i.uScale.value=1+8/Math.min(e.width,e.height),i.uOutline.value=1,t.body.depthWrite=!1,t.body.use(t.faces)?(t.shell.draw(t.bodyDraw),2):1):0},dispose(e,t){t.cube.remove(),t.shell.remove(),t.body.remove()}},Ce=class extends z{constructor(e){super({...e,renderer:Se}),this.color=e?.tint??1053460,this.tint=[1,1,1],this.setTint(this.color)}setTint(e){this.color=e,this.tint[0]=(e>>16&255)/255,this.tint[1]=(e>>8&255)/255,this.tint[2]=(e&255)/255}},q=128,we=12,Te=`#version 300 es
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform float uTime;
uniform float uScale;
out vec2 vUv;
out float vFront;
out float vLight;
void main() {
  // Face the camera, rocking gently rather than turning the face out of view.
  float yaw = 3.1415926536 + sin(uTime * 0.7) * 0.35;
  float pitch = 0.10 + sin(uTime * 0.9) * 0.06;
  float c = cos(yaw), s = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  mat3 rotation = mat3(c, 0.0, -s,
                      s * sp, cp, c * sp,
                      s * cp, -sp, c * cp);
  vec3 p = rotation * position * uScale;
  vec2 local = p.xy * 1.56;
  local.y += sin(uTime * 1.0471975512) * 0.04;
  gl_Position = vec4(local, -p.z * 0.5, 1.0);
  vUv = uv;
  vFront = position.z;
  vLight = 0.65 + 0.35 * max(dot(rotation * normal, normalize(vec3(-0.5, 0.8, 1.0))), 0.0);
}
`,Ee=`#version 300 es
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uTint;
uniform float uOutline;
in vec2 vUv;
in float vFront;
in float vLight;
out vec4 fragColor;
void main() {
  if (uOutline > 0.5) {
    fragColor = vec4(uTint, 1.0);
    return;
  }
  vec2 grid = vec2(${4 .toFixed(1)}, ${4 .toFixed(1)});
  vec2 dx = dFdx(vUv) / grid, dy = dFdy(vUv) / grid;
  bool face = vFront < 0.0 && all(greaterThanEqual(vUv, vec2(0.146, 0.027)))
    && all(lessThanEqual(vUv, vec2(0.854, 0.873)));
  // Sample the idle sad face on the front and tile zero on the body.
  vec3 albedo = face ? textureGrad(uAtlas, (vUv + vec2(${(we%4).toFixed(1)}, ${Math.floor(we/4).toFixed(1)})) / grid, dx, dy).rgb
    : textureLod(uAtlas, vec2(0.5) / grid, 0.0).rgb;
  fragColor = vec4(albedo * vec3(${ge.map(e=>e.toFixed(8)).join(`, `)}) * vLight, 1.0);
}
`,De=`#version 300 es
precision highp float;
in vec2 position;
uniform mat3 uTransform;
uniform vec4 uViewport;
uniform vec2 uSize;
out vec2 vUv;
void main() {
  vec2 local = uSize * 0.5 + position * min(uSize.x, uSize.y) * 0.5;
  vec2 screen = (uTransform * vec3(local, 1.0)).xy;
  vec2 ndc = (screen - uViewport.xy) / uViewport.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  vUv = position * vec2(0.5, -0.5) + 0.5;
}
`,Oe=`#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform float uAlpha;
in vec2 vUv;
out vec4 fragColor;
void main() {
  fragColor = texture(uImage, vUv) * uAlpha;
}
`;function ke(e){let t=e.renderer,n=t.state.framebuffer,r=e.getParameter(e.RENDERBUFFER_BINDING),i=new H(e,{width:q,height:q,flipY:!1,generateMipmaps:!1,minFilter:e.LINEAR_MIPMAP_LINEAR,magFilter:e.LINEAR}),a=e.createFramebuffer(),o=e.createRenderbuffer();try{if(!a||!o)throw Error(`Cannot allocate Smileball badge render target`);if(i.update(),t.bindFramebuffer({buffer:a}),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,i.texture,0),e.bindRenderbuffer(e.RENDERBUFFER,o),e.renderbufferStorage(e.RENDERBUFFER,e.DEPTH_COMPONENT16,q,q),e.framebufferRenderbuffer(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.RENDERBUFFER,o),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw Error(`Incomplete Smileball badge render target`);return{texture:i,buffer:a,depth:o}}catch(t){throw i.remove(),e.deleteFramebuffer(a),e.deleteRenderbuffer(o),t}finally{e.bindRenderbuffer(e.RENDERBUFFER,r),t.bindFramebuffer({buffer:n})}}var Ae={label:`hud.sadly-sphere`,animated:!0,init(e){let t={uAtlas:{value:null},uTransform:{value:[1,0,0,0,1,0,0,0,1]},uViewport:{value:[0,0,1,1]},uSize:{value:[1,1]},uTime:{value:0},uScale:{value:1},uAlpha:{value:1},uTint:{value:[0,0,0]},uOutline:{value:0}},n=new B(e,{vertex:Te,fragment:Ee,uniforms:t,transparent:!0}),r,i;try{r=new B(e,{vertex:De,fragment:Oe,uniforms:t,transparent:!0,cullFace:null,depthTest:!1,depthWrite:!1}),i=ke(e)}catch(e){throw n.remove(),r?.remove(),e}n.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),r.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA);let a=new H(e,{flipY:!1}),o=new Image;return o.onload=()=>{a.image=o},o.onerror=()=>console.error(`Cannot load Smileball badge faces`),o.src=he,t.uAtlas.value=a,t.uImage={value:i.texture},{uniforms:t,body:n,composite:r,target:i,texture:a,image:o,sphere:me(e),quad:new V(e,{position:{size:2,data:new Float32Array([-1,-1,1,-1,-1,1,1,1])},index:{data:new Uint16Array([0,1,2,2,1,3])}}),bodyDraw:{program:n},compositeDraw:{program:r},started:performance.now()/1e3}},draw(e,t){if(!t.texture.image)return 0;let n=t.uniforms,r=e.world,i=e.gl,a=n.uTransform.value;a[0]=r.a,a[1]=r.b,a[3]=r.c,a[4]=r.d,a[6]=r.tx,a[7]=r.ty,n.uViewport.value=e.viewportCss,n.uSize.value[0]=e.width,n.uSize.value[1]=e.height,n.uTime.value=e.time-t.started,n.uAlpha.value=e.alpha,n.uTint.value=e.node.tint;let o=i.renderer,s=o.state.framebuffer,c=i.getParameter(i.COLOR_CLEAR_VALUE),l=0;try{if(o.bindFramebuffer({buffer:t.target.buffer}),o.setViewport(q,q),o.disable(i.SCISSOR_TEST),o.setDepthMask(!0),i.clearColor(0,0,0,0),i.clearDepth(1),i.clear(i.COLOR_BUFFER_BIT|i.DEPTH_BUFFER_BIT),n.uScale.value=1,n.uOutline.value=0,t.body.cullFace=i.BACK,t.body.depthWrite=!0,!t.body.use())return 0;if(t.sphere.draw(t.bodyDraw),l++,n.uScale.value=1+2/(.39*Math.min(e.width,e.height)),n.uOutline.value=1,t.body.cullFace=i.FRONT,t.body.depthWrite=!1,!t.body.use())return l;t.sphere.draw(t.bodyDraw),l++}finally{o.bindFramebuffer({buffer:s}),o.setViewport(e.viewport.width,e.viewport.height,e.viewport.x,e.viewport.y),o.enable(i.SCISSOR_TEST),o.setScissor(e.scissor.width,e.scissor.height,e.scissor.x,e.scissor.y),i.clearColor(...c)}return t.target.texture.update(),i.generateMipmap(i.TEXTURE_2D),t.composite.use()?(t.quad.draw(t.compositeDraw),l+1):l},dispose(e,t){t.image.onload=null,t.image.onerror=null,t.sphere.remove(),t.texture.remove(),t.quad.remove(),t.target.texture.remove(),e.deleteFramebuffer(t.target.buffer),e.deleteRenderbuffer(t.target.depth),t.body.remove(),t.composite.remove()}},je=class extends z{constructor(e){super({...e,renderer:Ae}),this.tint=[1,1,1],this.setTint(e?.tint??1053460)}setTint(e){this.tint[0]=(e>>16&255)/255,this.tint[1]=(e>>8&255)/255,this.tint[2]=(e&255)/255}},Me=1.25,J=13,Y=.5,Ne=2.25,Pe=6.5,X=J-2*Y,Fe=15.25,Z=31.75;function Ie({width:e,height:t}){let n=M(()=>R(L.flying_key)),r=()=>n.value||`white.png`;return k(s,{width:e,height:t,visible:()=>!!n.value,children:[Array.from({length:8},(n,i)=>{let a=i*Math.PI/4;return b(l,{floating:!0,texture:r,tint:C,x:2*Math.cos(a),y:2*Math.sin(a),width:e,height:t})}),b(l,{floating:!0,texture:r,width:e,height:t})]})}var Le={sound:{name:`SUPER SPONGE`,compactName:`SUPER
SPONGE`,Icon:Ce},"last-salute":{name:`SADLY`,Icon:je},moon:{name:`O ALGO`,Icon:Ie}};function Re(e){if(!e.tall)return b(Q,{...e,columnCount:2});let t=M(()=>F()>=520&&F()>=I()*.72?3:2);return b(x,{floating:!0,each:()=>[t.value],children:t=>b(Q,{...e,columnCount:t})})}function Q(e){let t=e.tall,n=e.columnCount,r=t?.875:Me,a=N.find(e=>P[e].key===`cap`),c=N.findIndex(e=>P[e].key===`cap`),u=c>=0?N.slice(0,c):N,d=c>=0?N.slice(c+1):[],p=n*J+(n-1)*r,m=2*Fe+r-Ne-2*Y,h=()=>Math.min(ue({preserveBaseMinimum:!0}),F()/26,I()/(t?32:24)),g=()=>t?Math.max(55,4*h()):4.5*h(),_=()=>t?0:3.75*h(),v=()=>g()+_(),y=()=>t?Math.min(h(),(F()-2.5*h()-2)/p):Math.min(h(),(I()-v()-2)/Z),x=()=>Math.min(h(),1.3*y()),S=()=>b($,{index:a,shotHeight:m,image:`cap-tall`,unit:y,labelUnit:x}),C=b(s,{floating:!0,x:()=>.75*h(),y:()=>.75*h(),children:b(ee,{winter:!0,label:t?void 0:`BACK`,icon:o.exit,press:e.back,unit:h,size:1,padX:t?.5:1.25,padY:.5,width:()=>t?Math.max(44,3.25*h()):Pe*h(),height:()=>t?Math.max(44,3*h()):2.5*h()})});if(t){let e=()=>p*y(),t=()=>(F()-e())/2,o=[],c=t=>{for(let i=0;i<t.length;i+=n)o.push(b(s,{direction:`row`,align:`start`,width:e,gap:()=>r*y(),children:t.slice(i,i+n).map(e=>b($,{index:e,shotHeight:X,unit:y,labelUnit:x}))}))};if(a===void 0)c(u);else{let t=u.length%n,i=u.length-t;c(u.slice(0,i));let a=[...u.slice(i),...d],l=a.slice(0,n-1).map((e,t)=>b(s,{direction:`column`,gap:()=>r*y(),children:[e,a[t+n-1]].filter(e=>e!==void 0).map(e=>b($,{index:e,shotHeight:X,unit:y,labelUnit:x}))}));l.splice(t,0,S()),o.push(b(s,{direction:`row`,align:`start`,width:e,gap:()=>r*y(),children:l})),c(a.slice(2*(n-1)))}let m=()=>Math.max(0,I()-g()-_()),v=()=>1.5*h(),w=null;return k(s,{floating:!0,width:F,height:I,children:[b(O,{floating:!0,ref:e=>{w=e},direction:`column`,align:`center`,initialAlign:`start`,y:g,width:F,height:m,gap:()=>r*y(),padding:()=>({y:1*h(),x:1.25*h()}),children:o}),b(l,{floating:!0,x:t,y:g,width:e,height:v,texture:A,tint:f,visible:()=>!!w&&w.scroll.value>1}),b(l,{floating:!0,x:t,y:()=>g()+m()-v(),width:e,height:v,texture:A,tint:i,visible:()=>!!w&&w.maxScroll.value-w.scroll.value>1}),b(s,{floating:!0,width:F,height:g,direction:`column`,align:`center`,justify:`center`,padding:()=>({x:h()}),children:b(W,{tall:!0,text:`SELECT MAP`,size:1.95,spacing:.18,unit:h})}),b(Be,{box:()=>w,top:g,height:m,unit:h}),C]})}let w=[],T=Math.ceil(u.length/2);for(let e=0;e<T;e++){let t=[u[e]];e+T<u.length&&t.push(u[e+T]),w.push(b(s,{direction:`column`,align:`start`,height:()=>Z*y(),gap:()=>r*y(),children:t.map(e=>b($,{index:e,shotHeight:X,unit:y,labelUnit:x}))}))}a!==void 0&&w.push(S());for(let e=0;e<d.length;e+=2){let t=d.slice(e,e+2);w.push(b(s,{direction:`column`,align:`start`,height:()=>Z*y(),gap:()=>r*y(),children:t.map(e=>b($,{index:e,shotHeight:X,unit:y,labelUnit:x}))}))}let E=()=>{let e=Math.max(0,I()-g()-_()-Z*y());return g()+e/2},D=null;return k(s,{floating:!0,width:F,height:I,children:[b(O,{floating:!0,ref:e=>{D=e},direction:`row`,align:`center`,initialAlign:`center`,gap:()=>r*y(),padding:()=>({top:g(),bottom:_(),x:1.5*h()}),width:F,height:I,children:w}),b(s,{floating:!0,width:F,height:E,direction:`column`,align:`center`,justify:`center`,padding:()=>({x:h()}),children:b(W,{tall:!0,text:`SELECT MAP`,size:2.35,spacing:.22,unit:h})}),b(ze,{box:()=>D,unit:h}),C]})}function ze(e){let t=()=>.625*e.unit(),r=()=>.46*F(),i=()=>{let t=e.box();return!!t&&t.maxScroll.value>0&&r()>4*e.unit()},a=()=>{let t=e.box(),n=r();if(!t||n<=0)return 0;let i=t.maxScroll.value,a=F()/(F()+i);return Math.min(n,Math.max(2.5*e.unit(),n*a))};return k(s,{floating:!0,group:!0,visible:i,x:()=>(F()-r())/2,y:()=>I()-2*e.unit()-t()/2,width:r,height:t,onPointerDown:t=>{let n=e.box();n&&t.button<=0&&n.grab(t.clientX)},onPointerMove:t=>{let n=e.box();if(!n||!n.dragging)return;let i=n.maxScroll.peek(),o=r()-a();i<=0||o<=0||n.to(n.dragFrom+(t.clientX-n.dragPos)*(i/o))},onPointerUp:()=>{e.box()?.release()},children:[b(l,{floating:!0,fill:!0,texture:A,tint:T,alpha:.92}),b(l,{floating:!0,fill:!0,texture:h,ninePatch:j,tint:_}),b(l,{floating:!0,x:()=>{let t=e.box();if(!t)return 0;let n=t.maxScroll.value;return n<=0?0:t.scroll.value/n*(r()-a())},y:1,width:a,height:()=>Math.max(2,t()-2),texture:A,tint:v,states:{"group-hover":{tint:n}},transition:{tint:.12}})]})}function Be(e){let t=()=>.55*e.unit(),r=()=>Math.max(0,e.height()-1.5*e.unit()),i=()=>{let t=e.box();return!!t&&t.maxScroll.value>0&&r()>4*e.unit()},a=()=>{let t=e.box(),n=r();if(!t||n<=0)return 0;let i=t.maxScroll.value,a=Math.max(1,e.height()),o=a/(a+i);return Math.min(n,Math.max(2.5*e.unit(),n*o))};return k(s,{floating:!0,group:!0,visible:i,x:()=>F()-t()-.35*e.unit(),y:()=>e.top()+.75*e.unit(),width:t,height:r,onPointerDown:t=>{let n=e.box();n&&t.button<=0&&n.grab(t.clientY)},onPointerMove:t=>{let n=e.box();if(!n||!n.dragging)return;let i=n.maxScroll.peek(),o=r()-a();i<=0||o<=0||n.to(n.dragFrom+(t.clientY-n.dragPos)*(i/o))},onPointerUp:()=>{e.box()?.release()},children:[b(l,{floating:!0,fill:!0,texture:A,tint:T,alpha:.92}),b(l,{floating:!0,fill:!0,texture:h,ninePatch:j,tint:_}),b(l,{floating:!0,x:1,y:()=>{let t=e.box();if(!t)return 0;let n=t.maxScroll.value;return n<=0?0:t.scroll.value/n*(r()-a())},width:()=>Math.max(2,t()-2),height:a,texture:A,tint:v,states:{"group-hover":{tint:n}},transition:{tint:.12}})]})}function $(t){let n=P[t.index],i=Le[n.key],o=t.unit,d=n.thumbnail!==!1,f=t.shotHeight>X,v=()=>X*o(),x=()=>t.shotHeight*o(),C=()=>d?de(t.image||n.key):``;return k(s,{group:!0,direction:`column`,align:`stretch`,width:()=>J*o(),padding:()=>Y*o(),states:ve,transition:U,...ae(E(()=>{ie.measure(`map`,n.key,`interact`),oe.startSandbox(t.index)}),`menu`,`map`,n.key),children:[b(l,{floating:!0,fill:!0,texture:c,ninePatch:u,fillMargin:()=>14/16*o(),tint:r,alpha:0,states:{"group-hover":{alpha:.28}},transition:{alpha:.16}}),b(l,{floating:!0,fill:!0,texture:A,tint:a}),b(l,{floating:!0,fill:!0,texture:A,tint:g}),b(l,{floating:!0,fill:!0,texture:m,ninePatch:e,tint:_,states:G,transition:U}),k(s,{width:v,height:x,clip:f?()=>new D(0,0,v(),x()):null,justify:`center`,align:`center`,children:[d?k(y,{children:[b(ne,{when:()=>!C(),children:()=>b(w,{size:()=>_e*o()})}),b(te,{texture:C,boxWidth:v,boxHeight:x,cover:f})]}):k(y,{children:[b(l,{floating:!0,fill:!0,texture:A,tint:T,alpha:.85}),b(l,{floating:!0,fill:!0,texture:h,ninePatch:j,tint:_,alpha:.45})]}),i&&b(Ve,{unit:o,...i})]}),b(s,{height:()=>Ne*o(),justify:`center`,align:`center`,children:b(p,{font:S,text:n.name,size:t.labelUnit,letterSpacing:()=>.0625*t.labelUnit(),tint:re,states:G,transition:U})})]})}function Ve({unit:e,name:r,compactName:i=``,Icon:a}){let o=()=>2.625*e(),c=M(()=>!le()&&!ce()&&(F()<=836||I()<=470));return b(s,{floating:!0,fill:!0,direction:`column`,align:`start`,justify:`end`,padding:()=>.375*e(),children:k(s,{direction:`row`,align:`center`,gap:()=>.375*e(),padding:()=>({x:.5*e(),y:.25*e()}),children:[b(l,{floating:!0,fill:!0,texture:A,tint:n}),b(s,{width:o,height:o,justify:`center`,align:`center`,children:b(a,{width:o,height:o})}),k(s,{direction:`column`,children:[b(p,{font:t,text:`NEW!!!`,size:()=>.625*e(),tint:C,visible:()=>!i||!c.value}),b(p,{font:d,text:()=>c.value&&i?i:r,size:()=>(c.value?1:.875)*e(),tint:C})]})]})})}export{Re as MapSelect};