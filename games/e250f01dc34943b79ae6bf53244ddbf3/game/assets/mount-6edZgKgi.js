const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./ContractsMenu-Cel0BEZv.js","./signals-core.module-I0WOeZe6.js","./widgets-DmQTeqKn.js","./dirty-CCadsGOM.js","./i18n-7BCai5yP.js","./en-m3wAnW3D.js","./preload-helper-ChxXz101.js","./reactive-DF436CT6.js","./screen-Dx6Ig11H.js","./state-B5jv-Igk.js","./gamerules-Ds348hfm.js","./weapon-stats-1q1L17VL.js","./blocks-C0yoo4rK.js","./game-events-DdxoW_Lq.js","./game-events-ew6GEP3V.js","./campaign-Bs7nB7JN.js","./campaign-progress-ADSoahr-.js","./advent-clock-Ca7nYo0P.js","./Program-tBpVtaWp.js","./renderer-BrN04bX0.js","./Texture-QtV49alw.js","./Quat-C_SffUsx.js","./world-DT_1NXa4.js","./world.proto-CPOZIhm5.js","./particles.proto-DiA0Onj0.js","./recovery-T1yVQHap.js","./Geometry-DZ48z-nn.js","./structures-CGP7Dcig.js","./voxelgpu-Cc46I7wu.js","./day-sky-BXNxQhjm.js","./isle-host-CHG22LBU.js","./CampaignProgress-BG22rdut.js","./menu-chrome-4DhadYNM.js","./SandboxMenu-CrNKA_F6.js","./worldgen-B7Zd10em.js","./mapkit-BkqE4y4p.js","./menu-stage-TNHddIXL.js","./backrooms-bounds-C4YHsVLa.js","./icons-BoF08_0l.js","./atlas.proto-Dni_soYj.js","./glnode-Dz1PynMK.js","./faces-BGLqCf6L.js","./constants-CvNomrco.js","./GameplayHud-BWrJ-mcP.js","./Modals-BWEeogLK.js","./poki-DHfzdrlf.js","./sound-gXG3tnTN.js","./poki-sdk-FgvNN0QY.js","./weapon-model-BnaneY4A.js","./weapon-icon-outline-xz1gYxNg.js"])))=>i.map(i=>d[i]);
import{a as e,c as t,i as n,s as r,u as i}from"./signals-core.module-I0WOeZe6.js";import{_ as a,d as o,f as s,g as c,h as l,m as u,n as d,o as f,p,u as m}from"./i18n-7BCai5yP.js";import{A as h,L as g,a as _}from"./renderer-BrN04bX0.js";import{n as v,t as y}from"./dirty-CCadsGOM.js";import{B as b,Bt as x,C as S,Ct as ee,D as te,E as ne,Et as re,F as ie,Gt as ae,H as oe,Ht as C,I as se,It as w,L as ce,O as le,Pt as T,R as ue,S as de,St as fe,Tt as pe,Ut as me,Vt as he,Wt as ge,Xt as E,Y as _e,Yt as ve,_ as ye,_t as be,b as D,bt as xe,dt as O,gt as Se,ht as Ce,i as we,l as Te,m as Ee,n as De,ot as Oe,r as ke,rt as Ae,st as k,v as A,vt as j,wt as je,x as M,xt as N,y as Me,yt as P,z as Ne}from"./widgets-DmQTeqKn.js";import{t as F}from"./Program-tBpVtaWp.js";import{c as Pe,i as Fe,o as Ie,t as Le}from"./reactive-DF436CT6.js";import{B as Re,Et as ze,F as Be,I,J as Ve,N as He,O as Ue,Rt as We,U as Ge,W as Ke,Z as qe,b as Je,c as Ye,et as Xe,q as Ze,st as Qe,u as $e,w as et,xt as tt}from"./state-B5jv-Igk.js";import{c as L,i as nt,n as rt,r as R,s as z}from"./screen-Dx6Ig11H.js";import{a as it,i as at,l as ot,o as st,s as ct}from"./Modals-BWEeogLK.js";import{i as lt,n as ut,t as dt}from"./isle-host-CHG22LBU.js";import{t as B}from"./glnode-Dz1PynMK.js";import{c as ft}from"./campaign-progress-ADSoahr-.js";import{r as V}from"./game-events-DdxoW_Lq.js";import{n as pt,r as mt}from"./game-events-ew6GEP3V.js";import{r as ht}from"./menu-stage-TNHddIXL.js";import{t as gt}from"./Texture-QtV49alw.js";import{a as _t,i as vt,n as yt,r as bt}from"./menu-chrome-4DhadYNM.js";import{t as xt}from"./preload-helper-ChxXz101.js";var H=null;function St(e,t){let n=Error(`HUD atlas page ${t.page} ${t.stage} failed: ${e?.message||e}`,{cause:e});return n.name=e?.name||`Error`,n.atlasRequest={...t},n}var Ct=class{constructor(e){this.gl=e,this.dynamic=new Map,this.pageSources=new Map,this.epoch=0,this.allocate(),this.stopRestore=e.renderer.addRestoreHandler(()=>this.restore()),H=this,u(()=>{H===this&&this.flushDynamic()}),this.flushDynamic()}allocate(){let e=this.gl;if(this.epoch++,this.ready=!1,this.textures=[],this.loading=new Map,this.loaded=new Set,this.allocatedBytes=0,this.empty=e.createTexture(),!this.empty&&!e.isContextLost())throw Error(`HUD atlas placeholder creation returned null`);this.bindTexture(this.empty,0),e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),this.setFilter()}setFilter(){let e=this.gl;e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE)}ensurePage(e){if(this.textures[e]||this.gl.isContextLost())return;let t=this.gl,{width:n,height:r}=s(e),i=t.createTexture();if(!i){if(t.isContextLost())return;throw Error(`HUD atlas page ${e} texture creation returned null`)}this.textures[e]=i,this.bindTexture(i,0),t.texStorage2D(t.TEXTURE_2D,1,t.RGBA8,n,r),this.allocatedBytes+=n*r*4,this.setFilter()}async restore(){if(!this.destroyed){this.allocate();for(let[e,{source:t,name:n}]of this.dynamic)this.upload(e,t,n);await this.load(),y()}}destroy(){if(!this.destroyed){this.destroyed=!0,this.epoch++,this.ready=!1,this.pageSources.clear(),this.stopRestore(),H===this&&(H=null,u(null));for(let{source:e}of this.dynamic.values())e.close?.();this.dynamic.clear();for(let e of this.textures)e&&this.gl.deleteTexture(e);this.gl.deleteTexture(this.empty)}}async load(){if(this.destroyed)return this;let e=this.epoch,t=this.gl.renderer.contextGeneration,n=o(),r=this.loading;this.ready=!1;let i=[];for(let r=0;r<c.pages.length;r++){let a=c.pages[r];if(a.language&&a.language!==n)this.textures[r]&&(this.gl.deleteTexture(this.textures[r]),delete this.textures[r],this.allocatedBytes-=a.width*a.height*4,this.loaded.delete(r));else if(!this.loaded.has(r)){if(!this.loading.has(r)){let n=this.loading,i=this.loadPage(r,e,t).finally(()=>n.delete(r));n.set(r,i)}i.push(this.loading.get(r))}}return await Promise.all(i),this.isCurrent(e,t)&&r===this.loading&&n===o()&&(this.ready=!0),this}isCurrent(e,t){return!this.destroyed&&e===this.epoch&&t===this.gl.renderer.contextGeneration&&!this.gl.isContextLost()}requestDetails(e,t){let n=a[e];return{page:e,file:c.pages[e].file,stage:t,url:n&&globalThis.location?new URL(n,globalThis.location.href).href:n}}pageSource(e){if(this.pageSources.has(e))return this.pageSources.get(e);let t=this.requestDetails(e,`fetch`),n=(async()=>{try{return await f(e)}catch(e){throw St(e,t)}})();return this.pageSources.set(e,n),n.catch(()=>{this.pageSources.get(e)===n&&this.pageSources.delete(e)}),n}async loadPage(e,t=this.epoch,n=this.gl.renderer.contextGeneration){let r=this.pageSource(e),i=await r;if(!this.isCurrent(t,n))return;let a;try{a=await createImageBitmap(i,{premultiplyAlpha:`premultiply`,colorSpaceConversion:`none`})}catch(i){if(!this.isCurrent(t,n))return;throw this.pageSources.get(e)===r&&this.pageSources.delete(e),St(i,this.requestDetails(e,`decode`))}let{width:l,height:u}=s(e);try{let r=c.pages[e].language;if(!this.isCurrent(t,n)||r&&r!==o())return;this.write(e,0,0,l,u,a,!0),this.loaded.add(e)}catch(t){throw St(t,this.requestDetails(e,`upload`))}finally{a.close()}y()}flushDynamic(){let e=l();if(e.length!==0){for(let t=0;t<e.length;t++){let n=e[t].f,r=e[t].source,i=this.dynamic.get(n);i&&i.source!==r&&i.source.close?.(),this.dynamic.set(n,{source:r,name:e[t].name}),this.gl.isContextLost()||this.upload(n,r,e[t].name)}y()}}upload(e,t){let n=s(e.layer).kind===`image`?0:1;this.write(e.layer,e.x-n,e.y-n,e.w+n*2,e.h+n*2,t,!0)}write(e,t,n,r,i,a,o){let s=this.gl;s.isContextLost()||(this.ensurePage(e),s.isContextLost()||(this.bindForWrite(e,o),s.texSubImage2D(s.TEXTURE_2D,0,t,n,r,i,s.RGBA,s.UNSIGNED_BYTE,a)))}bindForWrite(e,t){let n=this.gl,r=n.renderer.state;this.bindPage(e,0),r.flipY!==!1&&(n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),r.flipY=!1),r.premultiplyAlpha!==t&&(n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,t),r.premultiplyAlpha=t)}bindTexture(e,t){let n=this.gl,r=n.renderer.state;n.activeTexture(n.TEXTURE0+t),r.activeTextureUnit=t,n.bindTexture(n.TEXTURE_2D,e),r.textureUnits[t]=null}bindPage(e,t){this.bindTexture(this.textures[e]||this.empty,t)}bind(e,t){for(let n=0;n<t;n++)this.bindPage(e[n],n)}},wt=`#version 300 es
precision highp float;

layout(location = 0) in vec4 iXform;    // a, b, c, d — column-major 2x2
layout(location = 1) in vec2 iOrigin;
layout(location = 2) in vec3 iGradS;    // s0, ds/du, ds/dv
layout(location = 8) in vec3 iGradT;    // t0, dt/du, dt/dv
layout(location = 3) in vec2 iInvSize;
layout(location = 4) in vec4 iUV;       // u0, v0, u1, v1
layout(location = 5) in vec4 iClip;     // x0, y0, x1, y1, in pixels
layout(location = 6) in vec4 iTint;
layout(location = 7) in vec3 iMisc;     // texture slot, ramp row, radial

uniform vec2 uResolution;
uniform float uRampRows;

out vec2 vUV;
out vec2 vGrad;
out vec4 vTint;
flat out vec3 vMisc;                    // texture slot, ramp row v, radial

// The four corners of the unit quad in TRIANGLE_STRIP order. Face winding is
// irrelevant here — the batch draws with culling off — so this is the plain
// 2x2 grid order rather than voxelgpu's corner ring.
//
// THE ORDER PICKS WHICH DIAGONAL THE QUAD SPLITS ON, and that is not cosmetic:
// a strip's internal edge is always between its middle two vertices, so this
// order puts it on (0,0)-(1,1) and the obvious 2x2 order — 00, 10, 01, 11 —
// puts it on (1,0)-(0,1). On a full-screen wash that edge runs corner to
// corner, and on the OTHER diagonal it shows: a faint dashed hairline where a
// sliver of the wash is missing, measured at +2.7 levels of luminance over the
// sky against a noise floor of 0.02, along a line that fits the drawing
// buffer's corners exactly. On this one it measures 0.02 — gone, not faint.
// A/B'd both ways in the same window, so it is the split and not the geometry.
//
// WHY one diagonal and not its mirror is a rasteriser question this file cannot
// answer: the two triangulations cover identical pixels and every varying is
// affine over the whole quad (visual.js writes the gradient as planes, and uv
// has no cross term), so nothing the shader computes can differ across either
// seam — only coverage can. A sub-pixel crack that only some samples fall into
// would explain the dashes, and MSAA's sample grid is symmetric under rotation
// but not under mirroring, which is the kind of thing that separates one
// diagonal from the other. Verified on Chrome/Windows only. If a seam ever
// turns up on the other diagonal on some other GPU, this line is the suspect —
// but do not "tidy" it back to grid order without looking at a wash first.
const vec2 corners[4] = vec2[4](vec2(0.0, 1.0), vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(1.0, 0.0));

void main() {
  // gl_VertexID is read ONCE, at the top of main(): reading it inside a
  // function crashes Firefox's ANGLE/D3D11 backend (see notes/webgl-shaders.md).
  int vid = gl_VertexID;

  vec2 corner = corners[vid];
  vec2 p = iOrigin + mat2(iXform.xy, iXform.zw) * corner;
  vec2 q = clamp(p, iClip.xy, iClip.zw);
  // Where the clamped corner ended up, in the quad's own [0,1] space. When
  // nothing clamped this is exactly \`corner\` — the displacement is zero, so a
  // zero iInvSize on a rotated quad cannot produce a NaN.
  vec2 l = corner + (q - p) * iInvSize;

  vUV = mix(iUV.xy, iUV.zw, l);
  vTint = iTint;
  // The POSITION in gradient space, both planes affine over l and so both
  // exact under interpolation. What is done with it is the fragment's business
  // — a radial fill takes its length, which is not affine and cannot be
  // interpolated from four corners.
  vGrad = vec2(iGradS.x + iGradS.y * l.x + iGradS.z * l.y,
               iGradT.x + iGradT.y * l.x + iGradT.z * l.y);
  vMisc = vec3(iMisc.x, (iMisc.y + 0.5) / uRampRows, iMisc.z);

  vec2 ndc = q / uResolution * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
`,Tt=e=>_+`
in vec2 vUV;
in vec2 vGrad;
in vec4 vTint;
flat in vec3 vMisc;

${Array.from({length:e},(e,t)=>`uniform sampler2D uAtlas${t};`).join(`
`)}
uniform sampler2D uRamps;

out vec4 fragColor;

// Samplers require constant indices in GLSL ES 3.00. Each sprite's flat page
// ID has been mapped to a slot; empty slots sample the shared transparent texel.
vec4 atlasTexel() {
  ${Array.from({length:e},(e,t)=>`if (vMisc.x < ${t}.5) return texture(uAtlas${t}, vUV);`).join(`
  `)}
  return vec4(0.0);
}

void main() {
  vec4 texel = atlasTexel();
  float t;
  if (vMisc.z > 1.5) {
    // atan(0, 0) is undefined at the exact centre of the colour wheel.
    vec2 p = dot(vGrad, vGrad) < 1e-12 ? vec2(1.0, 0.0) : vGrad;
    t = fract(atan(p.y, p.x) / 6.28318530718 + 1.0);
  } else {
    t = mix(vGrad.x, length(vGrad), vMisc.z);
  }
  vec4 ramp = texture(uRamps, vec2(t, vMisc.y));
  float a = ramp.a * vTint.a;
  fragColor = vec4(texel.rgb * ramp.rgb * vTint.rgb * a, texel.a * a);
}
`,Et=[{loc:0,size:4,type:`FLOAT`,norm:!1,off:E.XFORM},{loc:1,size:2,type:`FLOAT`,norm:!1,off:E.ORIGIN},{loc:2,size:3,type:`FLOAT`,norm:!1,off:E.GRADS},{loc:8,size:3,type:`FLOAT`,norm:!1,off:E.GRADT},{loc:3,size:2,type:`FLOAT`,norm:!1,off:E.INVSZ},{loc:4,size:4,type:`UNSIGNED_SHORT`,norm:!0,off:E.UV},{loc:5,size:4,type:`UNSIGNED_SHORT`,norm:!1,off:E.CLIP},{loc:6,size:4,type:`UNSIGNED_BYTE`,norm:!0,off:E.TINT},{loc:7,size:3,type:`UNSIGNED_BYTE`,norm:!1,off:E.MISC}],Dt={a:1,b:0,c:0,d:1,tx:0,ty:0},Ot=class{constructor(e,t,n=1024){this.gl=e,this.atlas=t,this.count=0,this.capacity=n,this.seam=-1,this.seamGL=-1,this.glNodes=[],this.animated=!1,this.textureSlots=Math.min(8,e.getParameter(e.MAX_TEXTURE_IMAGE_UNITS)-1),this.runs=[],this.runCount=0,this.program=new F(e,{vertex:wt,fragment:Tt(this.textureSlots),transparent:!0,depthTest:!1,depthWrite:!1,cullFace:!1,uniforms:{uResolution:{value:[1,1]},uRampRows:{value:1},...Object.fromEntries(Array.from({length:this.textureSlots},(e,t)=>[`uAtlas${t}`,{value:t}])),uRamps:{value:this.textureSlots}}}),this.program.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),this.buffer=e.createBuffer(),this.vao=e.createVertexArray(),this.alloc(),this.q={wa:1,wb:0,wc:0,wd:1,wtx:0,wty:0,a:1,b:0,c:0,d:1,tx:0,ty:0,isx:0,isy:0,s0:0,dsdu:0,dsdv:0,t0:0,dtdu:0,dtdv:0,esx:0,esy:0,es0:0,etx:0,ety:0,et0:0,radial:0,u0:0,v0:0,u1:1,v1:1,cx0:0,cy0:0,cx1:ve,cy1:ve,tr:255,tg:255,tb:255,ta:255,layer:0,ramp:0},this.worlds=[],this.worldDepth=0,this.clips=[],this.clipDepth=0,this.stopRestore=e.renderer.addRestoreHandler(()=>{this.buffer=e.createBuffer(),this.vao=e.createVertexArray(),this.alloc()})}destroy(){this.stopRestore(),this.program.remove(),this.gl.deleteBuffer(this.buffer),this.gl.deleteVertexArray(this.vao)}alloc(){let e=this.gl;this.bytes=new ArrayBuffer(this.capacity*80),this.f32=new Float32Array(this.bytes),this.u16=new Uint16Array(this.bytes),this.u8=new Uint8Array(this.bytes),e.bindBuffer(e.ARRAY_BUFFER,this.buffer),e.bufferData(e.ARRAY_BUFFER,this.bytes.byteLength,e.DYNAMIC_DRAW),e.renderer.state.boundBuffer=this.buffer,e.bindVertexArray(this.vao),this.point(0),e.bindVertexArray(null),e.renderer.currentGeometry=null}point(e){let t=this.gl,n=e*80;for(let e=0;e<Et.length;e++){let r=Et[e];t.enableVertexAttribArray(r.loc),t.vertexAttribPointer(r.loc,r.size,t[r.type],r.norm,80,n+r.off),t.vertexAttribDivisor(r.loc,1)}}grow(){for(;this.capacity<this.count+1;)this.capacity*=2;let e=this.u8;this.alloc(),this.u8.set(e.subarray(0,this.count*80))}pushWorld(){return this.worldDepth===this.worlds.length&&this.worlds.push({a:1,b:0,c:0,d:1,tx:0,ty:0}),this.worlds[this.worldDepth++]}popWorld(){this.worldDepth--}pushClip(){return this.clipDepth===this.clips.length&&this.clips.push({x0:0,y0:0,x1:0,y1:0}),this.clips[this.clipDepth++]}popClip(){this.clipDepth--}push(){this.count===this.capacity&&this.grow();let e=this.q,t=this.count*80,n=t>>2,r=t>>1;this.f32[n]=e.a,this.f32[n+1]=e.b,this.f32[n+2]=e.c,this.f32[n+3]=e.d,this.f32[n+4]=e.tx,this.f32[n+5]=e.ty,this.f32[n+6]=e.s0,this.f32[n+7]=e.dsdu,this.f32[n+8]=e.dsdv,this.f32[n+9]=e.t0,this.f32[n+10]=e.dtdu,this.f32[n+11]=e.dtdv,this.f32[n+12]=e.isx,this.f32[n+13]=e.isy;let i=r+(E.UV>>1);this.u16[i]=U(e.u0*65535),this.u16[i+1]=U(e.v0*65535),this.u16[i+2]=U(e.u1*65535),this.u16[i+3]=U(e.v1*65535);let a=r+(E.CLIP>>1);this.u16[a]=U(e.cx0),this.u16[a+1]=U(e.cy0),this.u16[a+2]=U(e.cx1),this.u16[a+3]=U(e.cy1),this.u8[t+E.TINT]=e.tr,this.u8[t+E.TINT+1]=e.tg,this.u8[t+E.TINT+2]=e.tb,this.u8[t+E.TINT+3]=e.ta;let o=this.runs[this.runCount-1],s=o?o.pages.indexOf(e.layer):-1;s<0&&(o&&o.pageCount!==this.textureSlots||(o=this.runs[this.runCount],o||(o={first:0,count:0,pages:Array(this.textureSlots),pageCount:0},this.runs.push(o)),this.runCount++,o.first=this.count,o.count=0,o.pageCount=0,o.pages.fill(-1)),s=o.pageCount++,o.pages[s]=e.layer),o.count++,this.u8[t+E.MISC]=s,this.u8[t+E.MISC+1]=e.ramp,this.u8[t+E.MISC+2]=e.radial,this.count++}render(e,t,n,r){this.pixelRatioX=this.gl.drawingBufferWidth/t,this.pixelRatioY=this.gl.drawingBufferHeight/n,this.count=0,this.runCount=0,this.seam=-1,this.seamGL=-1,this.glNodes.length=0,this.animated=!1,this.worldDepth=0,this.clipDepth=0,e.build(this,Dt,ae,1);let i=this.gl;this.program.uniforms.uResolution.value[0]=t,this.program.uniforms.uResolution.value[1]=n,this.program.uniforms.uRampRows.value=x(),this.count>0&&(i.bindBuffer(i.ARRAY_BUFFER,this.buffer),i.bufferSubData(i.ARRAY_BUFFER,0,this.u8,0,this.count*80),i.renderer.state.boundBuffer=this.buffer);let a=this.seam<0?this.count:this.seam,o=this.seamGL<0?this.glNodes.length:this.seamGL,s=0;for(let e=0;e<=this.glNodes.length;e++){r&&e===o&&(a>s&&this.draw(s,a-s),r(),s=a);let c=this.glNodes[e];if(!c)break;c.first>s&&this.draw(s,c.first-s),c.draw(i,t,n),s=c.first}return s<this.count&&this.draw(s,this.count-s),this.count}draw(e,t){let n=e+t;for(let t=0;t<this.runCount;t++){let r=this.runs[t];if(r.first>=n)break;let i=Math.max(e,r.first),a=Math.min(n,r.first+r.count);a>i&&this.drawRun(i,a-i,r.pages)}}drawRun(e,t,n){let r=this.gl;this.program.use()&&(this.atlas.bind(n,this.textureSlots),r.activeTexture(r.TEXTURE0+this.textureSlots),r.renderer.state.activeTextureUnit=this.textureSlots,r.bindTexture(r.TEXTURE_2D,he(r)),r.renderer.state.textureUnits[this.textureSlots]=null,r.bindBuffer(r.ARRAY_BUFFER,this.buffer),r.renderer.state.boundBuffer=this.buffer,r.bindVertexArray(this.vao),e!==0&&this.point(e),r.drawArraysInstanced(r.TRIANGLE_STRIP,0,4,t),e!==0&&this.point(0),r.bindVertexArray(null),r.renderer.currentGeometry=null)}};function U(e){let t=Math.round(e);return t<0?0:t>65535?65535:t}var kt={a:1,b:0,c:0,d:1,tx:0,ty:0},At=[],jt=[];function Mt(e,t,n){return Nt(e,kt,ae,t,n,null,0)}function Nt(e,t,n,r,i,a,o){if(!e.visible||e.alpha<=0)return a;At[o]||(At[o]={...kt});let s=e.worldOf(t,At[o]),c=n;if(e.clip){let t=s.a*e.clip.x+s.tx,r=s.d*e.clip.y+s.ty,i=s.a*e.clip.right+s.tx,l=s.d*e.clip.bottom+s.ty;if(jt[o]||(jt[o]={x0:0,y0:0,x1:0,y1:0}),c=jt[o],c.x0=Math.max(n.x0,Math.min(t,i)),c.y0=Math.max(n.y0,Math.min(r,l)),c.x1=Math.min(n.x1,Math.max(t,i)),c.y1=Math.min(n.y1,Math.max(r,l)),c.x1<=c.x0||c.y1<=c.y0)return a}if(e.interactive&&Pt(e,s,c,r,i)&&(a=e),e.children)for(let t=0;t<e.children.length;t++)a=Nt(e.children[t],s,c,r,i,a,o+1);return a}function Pt(e,t,n,r,i){if(e.width<=0||e.height<=0||r<n.x0||r>n.x1||i<n.y0||i>n.y1)return!1;let a=t.a*t.d-t.b*t.c;if(a===0)return!1;let o=r-t.tx,s=i-t.ty,c=(t.d*o-t.c*s)/a,l=(t.a*s-t.b*o)/a;return c>=0&&c<=e.width&&l>=0&&l<=e.height}function Ft(e,t,n){let r=Math.min(e,t);return e/t<=.75?n?Math.max(11,Math.min(3.8*r/100,24)):Math.max(9,Math.min(3.2*r/100,20)):n?Math.max(11,Math.min(2.5*r/100,26)):Math.max(9,Math.min(2*r/100,21))}var It=class{constructor(e,t){this.gl=e,this.canvas=t,this.atlas=new Ct(e),this.ready=this.atlas.load(),this.batch=new Ot(e,this.atlas),this.root=new ge({}),this.scope=new Le(null),this.count=0,this.width=i(0),this.height=i(0),this.rem=i(16),this.touch=i(!1),this.acceptInput=()=>!0,this.pointerAt=null,this.hovered=null,this.hoverChain=[],this.captures=new Map,this.pressChains=new Map,this.pressChain=[],this.clock=0,this.builtStamp=0,this.builtW=0,this.builtH=0,this.onDown=this.down.bind(this),this.onUp=this.up.bind(this),this.onMove=this.move.bind(this),this.onWheel=this.wheel.bind(this),window.addEventListener(`pointerdown`,this.onDown,!0),window.addEventListener(`pointerup`,this.onUp,!0),window.addEventListener(`pointercancel`,this.onUp,!0),window.addEventListener(`pointermove`,this.onMove,!0),window.addEventListener(`wheel`,this.onWheel,{capture:!0,passive:!1})}mount(e){let t=this.scope.child(),n=Pe(t,e);return Me(this.root,n),{node:n,remove:()=>{t.dispose(),n&&n.parent===this.root&&this.root.removeChild(n),this.clearChains()}}}update(e,t){r(()=>{this.width.value=e,this.height.value=t,this.rem.value=Ft(e,t,this.touch.value)});let n=performance.now()/1e3,i=this.clock?n-this.clock:0;return this.clock=n,i>.1&&(i=.1),de(i),this.batch.animated||v()!==this.builtStamp||e!==this.builtW||t!==this.builtH}render(e,t,n){return this.builtStamp=v(),this.builtW=e,this.builtH=t,me(this.root),this.count=this.batch.render(this.root,e,t,n),this.count}pick(e){if(!this.acceptInput())return null;let t=this.local(e);return Mt(this.root,t.x,t.y)}local(e){let t=this.pointerAt?this.pointerAt(e):null,n=this.canvas.getBoundingClientRect();return{x:(t?t.x:e.clientX)-n.left,y:(t?t.y:e.clientY)-n.top}}dispatch(e,t,n){e&&e[t]&&(n.preventDefault(),t===`onPointerDown`?window.focus():n.stopPropagation(),y(),e[t](n))}down(e){let t=this.pick(e);this.setPress(e.pointerId,t?Lt(t):[]),t&&this.captures.set(e.pointerId,t),this.dispatch(t,`onPointerDown`,e)}up(e){let t=this.captures.get(e.pointerId)||this.pick(e);this.setPress(e.pointerId,[]),this.captures.delete(e.pointerId),this.dispatch(t,`onPointerUp`,e)}wheel(e){let t=this.pick(e);for(;t&&!t.onWheel;)t=t.parent;this.dispatch(t,`onWheel`,e)}move(e){let t=this.pick(e),n=this.captures.get(e.pointerId)||null;this.dispatch(n||t,`onPointerMove`,e),t!==this.hovered&&(this.hovered=t,this.setHover(t?Lt(t):[],e))}setHover(e,t){let n=this.hoverChain;for(let r=0;r<n.length;r++){let i=n[r];e.indexOf(i)>=0||(i.stateHover=!1,i.onPointerOut&&i.onPointerOut(t))}for(let r=e.length-1;r>=0;r--){let i=e[r];n.indexOf(i)>=0||(i.stateHover=!0,i.onPointerOver&&i.onPointerOver(t))}this.hoverChain=e,S()}setPress(e,t){t.length>0?this.pressChains.set(e,t):this.pressChains.delete(e);let n=[];this.pressChains.forEach(e=>{for(let t=0;t<e.length;t++)n.indexOf(e[t])<0&&n.push(e[t])});let r=this.pressChain;for(let e=0;e<r.length;e++)n.indexOf(r[e])<0&&(r[e].statePress=!1);for(let e=0;e<n.length;e++)n[e].statePress=!0;this.pressChain=n,S()}clearChains(){for(let e=0;e<this.hoverChain.length;e++)this.hoverChain[e].stateHover=!1;for(let e=0;e<this.pressChain.length;e++)this.pressChain[e].statePress=!1;this.hoverChain.length=0,this.pressChain.length=0,this.pressChains.clear(),this.hovered=null,this.captures.clear(),S()}destroy(){for(this.batch.destroy(),this.atlas.destroy(),window.removeEventListener(`pointerdown`,this.onDown,!0),window.removeEventListener(`pointerup`,this.onUp,!0),window.removeEventListener(`pointercancel`,this.onUp,!0),window.removeEventListener(`pointermove`,this.onMove,!0),window.removeEventListener(`wheel`,this.onWheel,!0),this.scope.dispose();this.root.children.length>0;)this.root.removeChild(this.root.children[0]);this.clearChains()}};function Lt(e){let t=[],n=e;for(;n;)t.push(n),n=n.parent;return t}var Rt=`#version 300 es
precision highp float;
uniform vec4 uViewport;
uniform mat3 uTransform;
uniform vec2 uSize;
out vec2 vUV;
const vec2 corners[4] = vec2[4](vec2(0.0, 1.0), vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(1.0, 0.0));
void main() {
  int vid = gl_VertexID;
  vUV = corners[vid];
  vec2 screen = (uTransform * vec3(vUV * uSize, 1.0)).xy;
  vec2 ndc = (screen - uViewport.xy) / uViewport.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
`,zt=`#version 300 es
precision highp float;
uniform float uFalloff;
uniform vec3 uTint;
uniform float uAlpha;
in vec2 vUV;
out vec4 fragColor;
void main() {
  // Distance to the nearest edge on each axis, in fractions of the viewport.
  vec2 edge = min(vUV, 1.0 - vUV);
  vec2 clear = smoothstep(vec2(0.0), vec2(uFalloff), edge);
  // Blend the two edge fades at corners, with a fully clear central region.
  float alpha = pow(1.0 - clear.x * clear.y, 1.35) * uAlpha;
  fragColor = vec4(uTint * alpha, alpha);
}
`,Bt={label:`hud.vignette`,init(e){let t={uViewport:{value:[0,0,1,1]},uTransform:{value:[1,0,0,0,1,0,0,0,1]},uSize:{value:[1,1]},uFalloff:{value:.16},uTint:{value:[(O>>16&255)/255,(O>>8&255)/255,(O&255)/255]},uAlpha:{value:1}},n=new F(e,{label:`hud.vignette`,vertex:Rt,fragment:zt,uniforms:t,transparent:!0,depthTest:!1,depthWrite:!1,cullFace:!1});return n.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),{program:n,uniforms:t,vao:e.createVertexArray(),generation:e.renderer.contextGeneration}},draw(e,t){let n=t.uniforms,r=e.world,i=n.uTransform.value;return i[0]=r.a,i[1]=r.b,i[3]=r.c,i[4]=r.d,i[6]=r.tx,i[7]=r.ty,n.uViewport.value=e.viewportCss,n.uSize.value[0]=e.width,n.uSize.value[1]=e.height,n.uAlpha.value=e.alpha,t.program.use()?(e.gl.bindVertexArray(t.vao),e.gl.drawArrays(e.gl.TRIANGLE_STRIP,0,4),1):0},dispose(e,t){t.program.remove(),t.generation===e.renderer.contextGeneration&&e.deleteVertexArray(t.vao)}};function Vt(){return D(C,{floating:!0,width:L,height:z,children:D(w,{floating:!0,fill:!0,texture:N,tint:ie,alpha:()=>Math.max(He.value,qe.value)})})}function Ht(){return D(B,{floating:!0,width:L,height:z,renderer:Bt,alpha:.22,visible:()=>I.value!==`menu`})}function Ut(e){return M(C,{floating:!0,width:L,height:z,direction:`column`,justify:`center`,align:`center`,gap:()=>.375*R(),children:[D(w,{floating:!0,fill:!0,texture:N,tint:O,alpha:xe}),D(T,{font:Se,text:e.title,size:()=>1.75*R(),letterSpacing:()=>.25*R(),tint:b,state:st(it),states:{dim:{alpha:.45}},transition:{alpha:it/2}}),D(T,{font:le,text:e.sub,size:()=>.6875*R(),letterSpacing:()=>.1875*R(),tint:be})]})}function Wt(){return D(A,{when:()=>Ye.value,children:()=>D(Ut,{title:`AD BREAK`,sub:`THE RANGE IS ON HOLD`})})}function Gt(){return D(A,{when:()=>$e.value,children:()=>D(C,{floating:!0,width:L,height:z,justify:`center`,align:`end`,children:D(C,{offsetY:()=>-11.5*R(),children:M(C,{direction:`row`,align:`center`,padding:()=>({x:.875*R(),y:.375*R()}),state:ct(),states:{enter:{alpha:0,offsetY:8}},transition:{alpha:.2,offsetY:.2,ease:`out`},children:[D(w,{floating:!0,fill:!0,texture:N,tint:Ce,alpha:.92}),D(w,{floating:!0,fill:!0,texture:ue,ninePatch:Ne,tint:te}),D(T,{font:le,text:()=>$e.value,size:()=>.9*R(),letterSpacing:()=>.06*R(),tint:ne})]})})})})}var Kt={error:`PROGRESS COULD NOT BE SAVED`,corrupt:`SAVED PROGRESS COULD NOT BE READ`,unsupported:`UPDATE THE GAME TO LOAD YOUR SAVE`};function qt(){let e=()=>Math.min(R(),(L()-16)/30);return D(A,{when:()=>et.value!==`saved`&&!Ye.value&&(I.value===`menu`||Xe.value||I.value===`campaign`&&Je()),children:()=>D(C,{floating:!0,width:L,height:z,align:`center`,justify:`end`,direction:`column`,padding:()=>({bottom:.5*e()}),children:M(C,{direction:`column`,align:`center`,gap:()=>.3*e(),padding:()=>({x:e(),y:.5*e()}),children:[D(w,{floating:!0,fill:!0,texture:N,tint:Ce,alpha:.96}),D(T,{font:le,text:()=>Kt[et.value]||Kt.error,size:()=>.75*e(),tint:b,align:`center`,wrapWidth:()=>27*e()}),D(De,{label:`RETRY SAVE`,size:.7,unit:e,press:ft})]})})})}var Jt=`#version 300 es
precision highp float;
uniform vec4 uViewport;
uniform mat3 uTransform;
uniform vec2 uSize;
out vec2 vUV;
const vec2 corners[4] = vec2[4](vec2(0.0, 1.0), vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(1.0, 0.0));
void main() {
  int vid = gl_VertexID;
  vUV = corners[vid];
  vec2 screen = (uTransform * vec3(vUV * uSize, 1.0)).xy;
  vec2 ndc = (screen - uViewport.xy) / uViewport.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
`,Yt=`
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
`,W=768,Xt=`#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`,Zt=`#version 300 es
precision highp float;
out vec4 fragColor;
${Yt}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.05 + vec2(17.1, 9.7);
    amp *= 0.5;
  }
  return v;
}

float ridgedFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(2.0 * vnoise(p) - 1.0);
    v += amp * n * n;
    p = rot * p * 2.18 + vec2(5.3, 13.7);
    amp *= 0.48;
  }
  return v;
}

// Voronoi crystal lookup: returns (F2 - F1 edge distance, per-cell random 0..1)
// so both the etched glass facets and the freeze/thaw front snap to the same
// crystalline ice shards.
vec2 voronoiCrystal(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 bestCell = n;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 cell = n + g;
      vec2 o = hash22(cell);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        bestCell = cell;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec2(sqrt(f2) - sqrt(f1), hash21(bestCell));
}

void main() {
  vec2 q = gl_FragCoord.xy * (2.0 / ${W.toFixed(1)}) - 1.0;
  float macro = fbm(q * 5.2 + vec2(2.4, -1.7));
  float warp = fbm(q * 11.0 + vec2(4.1, 8.3));

  vec2 crystal = voronoiCrystal(q * 17.5 + (warp - 0.5) * 0.85);
  float facets = 1.0 - smoothstep(0.015, 0.15, crystal.x);
  float cellRand = crystal.y;
  float ferns = smoothstep(0.32, 0.88, ridgedFbm(q * 24.0 + (macro - 0.5) * 1.1));
  float ridges = clamp(facets * 0.72 + ferns * 0.55, 0.0, 1.0);
  fragColor = vec4(macro, cellRand, ridges, 1.0);
}
`,Qt=`#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uAlpha;
uniform float uCover;
uniform highp sampler2D uFrost;
uniform bool uAurora;
uniform bool uIceSheet;
in vec2 vUV;
out vec4 fragColor;

${Yt}

// Signed distance below the hem of a curtain. Its narrow lower edge opens
// into much taller shafts of light above it.
float curtain(float x, float y, float phase) {
  float fold = sin(4.6 * x + phase) + 0.35 * sin(10.2 * x - phase);
  float hem = 0.24 + 0.11 * x + 0.078 * fold;
  float d = y - hem;
  float shafts = 0.76 + 0.16 * sin(45.0 * x + 5.0 * fold)
                      + 0.08 * sin(117.0 * x + 9.0 * fold);
  return exp2(-abs(d) * (d > 0.0 ? 80.0 : 11.0)) * shafts;
}

vec3 adventSky(vec2 px) {
  float x = (px.x - 0.5 * uSize.x) / uSize.y;
  float y = vUV.y;
  vec3 sky = mix(vec3(0.042, 0.074, 0.145), vec3(0.11, 0.21, 0.27),
                 smoothstep(0.0, 0.68, y));
  float arc = curtain(x, y, 0.9);
  float veil = curtain(x + 0.16, y + 0.065, 1.65);
  sky += vec3(0.047, 0.32, 0.27) * arc + vec3(0.12, 0.08, 0.21) * veil;

  // Place one possible star per cell, away from its boundaries. Size it in
  // CSS pixels and smooth its rim across a framebuffer pixel on any DPR.
  vec2 cell = px / 48.0;
  vec2 seed = hash22(floor(cell));
  vec2 offset = (fract(cell) - (0.12 + 0.76 * seed)) * 48.0;
  float distanceToStar = length(offset);
  float aa = fwidth(px.x);
  float star = 1.0 - smoothstep(0.0, 0.55 + seed.x + aa, distanceToStar);
  sky += vec3(0.59, 0.77, 0.90) * star * seed.y * (1.0 - smoothstep(0.35, 0.75, y));
  sky = mix(sky, vec3(0.047, 0.094, 0.14), smoothstep(0.55, 0.95, y));
  return sky + (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
}

void main() {
  vec2 px = vUV * uSize;
  if (uAurora) {
    fragColor = vec4(adventSky(px) * uAlpha, uAlpha);
    return;
  }
  float refSize = clamp(min(uSize.x, uSize.y), 420.0, 1200.0);
  float cover = clamp(uCover, 0.0, 1.0);

  // Front-menu deep twilight-blue wash (left side in landscape, top/bottom in portrait).
  // Slightly deeper midnight indigo near the top lifting toward frosty twilight lower down.
  float skyGrad = smoothstep(0.0, 1.0, vUV.y);
  vec3 washDeep = mix(vec3(0.020, 0.066, 0.175), vec3(0.032, 0.098, 0.235), skyGrad);
  vec3 washMid  = mix(vec3(0.042, 0.132, 0.295), vec3(0.062, 0.172, 0.355), skyGrad);
  vec3 washEdge = vec3(0.095, 0.235, 0.435);
  float washAlpha = 0.0;
  vec3 washColor = washDeep;
  if (uSize.x <= uSize.y) {
    float y = vUV.y;
    float topA = y < 0.27
      ? mix(0.88, 0.24, smoothstep(0.0, 0.27, y))
      : mix(0.24, 0.0, smoothstep(0.27, 0.41, y));
    float botA = y < 0.81
      ? mix(0.0, 0.54, smoothstep(0.68, 0.81, y))
      : mix(0.54, 0.82, smoothstep(0.81, 1.0, y));
    washAlpha = max(topA, botA);
    float edgeT = clamp(1.0 - washAlpha / 0.88, 0.0, 1.0);
    washColor = mix(mix(washDeep, washMid, smoothstep(0.0, 0.55, edgeT)), washEdge, smoothstep(0.45, 1.0, edgeT));
  } else {
    float x = vUV.x;
    washAlpha = x < 0.36
      ? mix(0.86, 0.56, smoothstep(0.0, 0.36, x))
      : mix(0.56, 0.0, smoothstep(0.36, 0.64, x));
    washColor = mix(mix(washDeep, washMid, smoothstep(0.0, 0.36, x)), washEdge, smoothstep(0.32, 0.64, x));
  }

  // Soft midnight-winter perimeter framing (replaces the black vignette).
  vec2 edgeUV = min(vUV, 1.0 - vUV);
  vec2 clearUV = smoothstep(vec2(0.0), vec2(0.18), edgeUV);
  float darkMask = pow(1.0 - clearUV.x * clearUV.y, 1.4);
  vec3 edgeBlue = vec3(0.022, 0.072, 0.180);
  vec3 centerBlue = vec3(0.042, 0.118, 0.252);

  float openDim = max(washAlpha, darkMask * 0.32);
  vec3 openColor = mix(edgeBlue, washColor, smoothstep(0.0, 0.22, washAlpha));

  // Corner-weighted frost envelope in isotropic pixel units so crystal size
  // stays consistent from portrait phones up to ultrawide monitors.
  vec2 edgePx = min(px, uSize - px);
  vec2 e = edgePx / refSize;
  float cornerField = 1.0 - smoothstep(0.0, 0.36, length(e));
  cornerField *= cornerField;
  float rimField = 1.0 - smoothstep(0.0, 0.075, min(e.x, e.y));
  rimField = rimField * rimField * 0.40;
  float vignetteEnv = clamp(cornerField + rimField * (1.0 - cornerField * 0.35), 0.0, 1.0);

  if (!uIceSheet && cover <= 0.001 && vignetteEnv <= 0.001) {
    float a = openDim * uAlpha;
    fragColor = vec4(openColor * a, a);
    return;
  }

  // Isotropic coordinates centered on the viewport so crystal scale and
  // proportions are identical in all four corners with no stretching or seams.
  vec2 q = (px - 0.5 * uSize) / refSize;

  vec3 frost = texture(uFrost, q * 0.5 + 0.5).rgb;
  float macro = frost.r;
  float cellRand = frost.g;
  float ridges = frost.b;

  // Single crystal-faceted freeze field: each Voronoi shard freezes/thaws as a
  // unit so the dark backdrop edge and the ice crystal edge are literally the
  // same jagged boundary. frostD spans [-0.158, 1.158], so frontPos in
  // [-0.20, 1.20] with half-width 0.035 guarantees sweep == 0 at cover == 0
  // and sweep == 1 at cover == 1.
  vec2 u = edgePx / (uSize * 0.5);
  float d = mix(length(u) * 0.70710678, min(u.x, u.y), 0.35);
  float frostD = d - (macro - 0.5) * 0.24 - (cellRand - 0.5) * 0.075;
  if (uIceSheet) {
    // Pin the first crystals to the rim and the last to the centre. Each
    // patch thickens as the front passes it, on the same clock in reverse on exit.
    float arrival = mix(d, frostD, 4.0 * d * (1.0 - d));
    const float feather = 0.19;
    float a = smoothstep(0.0, feather, cover - (1.0 - feather) * arrival) * uAlpha;
    vec3 pane = mix(vec3(0.055, 0.090, 0.145), vec3(0.175, 0.255, 0.370),
                    clamp(0.70 * macro + 0.30 * cellRand + 0.14 * (1.0 - d), 0.0, 1.0));
    pane = mix(pane, vec3(0.285, 0.390, 0.530), ridges * 0.38);
    fragColor = vec4(pane * a, a);
    return;
  }

  float frontPos = mix(-0.20, 1.20, cover);
  float sweep = 1.0 - smoothstep(frontPos - 0.035, frontPos + 0.035, frostD);
  float frontIce = smoothstep(0.28, 0.72, sweep) * (1.0 - smoothstep(0.72, 1.0, sweep));

  // Twilight winter backdrop locked 1:1 to sweep.
  vec3 filledColor = mix(centerBlue, edgeBlue, clamp(darkMask * 0.85 + (1.0 - d) * 0.25, 0.0, 1.0));
  vec3 darkColor = mix(openColor, filledColor, sweep);
  float filledDark = mix(0.84, 0.91, darkMask);
  float darkAlpha = mix(openDim, filledDark, sweep);

  // Corner/rim frost rime + etched frosted-glass texture + crisp frozen edge rim.
  float reach = vignetteEnv * (0.55 + 0.90 * macro);
  float frostHaze = smoothstep(0.07, 0.72, reach);
  float crystalMask = smoothstep(0.04, 0.52, reach);

  // Subtle pinpoint crystalline rime glints on the frosted ridges.
  float glint = pow(hash21(floor(px * 0.65)), 24.0) * ridges * max(crystalMask, frontIce);

  // Cool glacial blue shadow lifting to crisp frost-white crystal edges.
  vec3 iceShadow = vec3(0.42, 0.69, 0.91);
  vec3 iceLight = vec3(0.78, 0.91, 1.00);
  vec3 iceRidge = vec3(0.93, 0.98, 1.00);
  vec3 frostColor = mix(iceShadow, iceLight, clamp(frostHaze * 0.75 + 0.20, 0.0, 1.0));
  frostColor = mix(frostColor, iceRidge, clamp(ridges * 0.75 + glint + frontIce * 0.30, 0.0, 1.0));

  float cornerScale = mix(1.0, 0.80, sweep);
  float cornerFrost = (frostHaze * 0.22 + ridges * crystalMask * 0.26) * cornerScale;
  float centerFrost = sweep * (1.0 - frostHaze * 0.6) * (0.025 + ridges * 0.055);
  float waveFrost = frontIce * (0.06 + ridges * 0.20);
  float frostAlpha = clamp(cornerFrost + centerFrost + waveFrost + glint * 0.24, 0.0, 0.54);

  // Premultiplied Porter-Duff "over": frost rime above the winter twilight base.
  vec3 darkPremul = darkColor * darkAlpha;
  vec3 frostPremul = frostColor * frostAlpha;
  vec3 outRgb = frostPremul + darkPremul * (1.0 - frostAlpha);
  float outA = frostAlpha + darkAlpha * (1.0 - frostAlpha);
  fragColor = vec4(outRgb * uAlpha, outA * uAlpha);
}
`,$t=new WeakMap;function en(e){let t=e.renderer,n=$t.get(e);if(n?.generation===t.contextGeneration)return n.texture;let r=n?.texture??new gt(e,{width:W,height:W,internalFormat:e.RGBA8,generateMipmaps:!1,flipY:!1,wrapS:e.MIRRORED_REPEAT,wrapT:e.MIRRORED_REPEAT}),i=t.state.framebuffer,a=e.createFramebuffer(),o;try{if(!a)throw Error(`Cannot allocate frost framebuffer`);if(r.update(),t.bindFramebuffer({buffer:a}),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,r.texture,0),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw Error(`Incomplete frost framebuffer`);return o=new F(e,{label:`hud.bakeFrost`,vertex:Xt,fragment:Zt,depthTest:!1,depthWrite:!1,cullFace:!1}),o.use()&&(t.setViewport(W,W),t.disable(e.SCISSOR_TEST),e.bindVertexArray(null),e.drawArrays(e.TRIANGLES,0,3),$t.set(e,{texture:r,generation:t.contextGeneration})),r}catch(t){throw r.remove(),$t.delete(e),t}finally{t.bindFramebuffer({buffer:i}),e.deleteFramebuffer(a),o?.remove()}}var tn={label:`hud.winterVignette`,init(e){let t={uViewport:{value:[0,0,1,1]},uTransform:{value:[1,0,0,0,1,0,0,0,1]},uSize:{value:[1,1]},uAlpha:{value:1},uFrost:{value:en(e)},uCover:{value:0},uAurora:{value:!1},uIceSheet:{value:!1}},n=new F(e,{label:`hud.winterVignette`,vertex:Jt,fragment:Qt,uniforms:t,transparent:!0,depthTest:!1,depthWrite:!1,cullFace:!1});return n.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),{program:n,uniforms:t,vao:e.createVertexArray(),generation:e.renderer.contextGeneration}},draw(e,t){let n=t.uniforms,r=e.world,i=n.uTransform.value;return i[0]=r.a,i[1]=r.b,i[3]=r.c,i[4]=r.d,i[6]=r.tx,i[7]=r.ty,n.uViewport.value=e.viewportCss,n.uSize.value[0]=e.width,n.uSize.value[1]=e.height,n.uAlpha.value=e.alpha,n.uCover.value=e.node.cover||0,n.uAurora.value=!!e.node.aurora,n.uIceSheet.value=!!e.node.iceSheet,t.program.use()?(e.gl.bindVertexArray(t.vao),e.gl.drawArrays(e.gl.TRIANGLE_STRIP,0,4),1):0},dispose(e,t){t.program.remove(),t.generation===e.renderer.contextGeneration&&e.deleteVertexArray(t.vao)}},nn=.42,rn=.34,an=class extends B{constructor(e){super({...e,renderer:tn}),this.aurora=!!e?.aurora,this.target=+!!e?.filled,this.cover=this.target,this.from=this.target,this.startTime=0,this.duration=nn,this.animating=!1}get filled(){return this.target>.5}set filled(e){let t=+!!e;if(t===this.target)return;this.from=this.cover,this.target=t,this.startTime=performance.now()/1e3;let n=t>this.from?nn:rn;this.duration=Math.max(.08,Math.abs(t-this.from)*n),this.animating=!0,y()}build(e,t,n,r){if(this.animating){let e=performance.now()/1e3,t=Math.min(1,Math.max(0,(e-this.startTime)/this.duration)),n=this.iceSheet?t:t*t*(3-2*t);this.cover=this.from+(this.target-this.from)*n,t>=1&&(this.cover=this.target,this.animating=!1)}super.build(e,t,n,r),this.animating&&!this.disposed&&this.visible&&this.alpha>0&&r>0&&(e.animated=!0)}},on=class extends an{iceSheet=!0;settled=null;move(e){return this.filled=e,this.duration=nn*(e?.4:.6),new Promise(e=>{this.settled=e})}draw(e,t,n){super.draw(e,t,n),!this.animating&&this.settled&&(this.settled(),this.settled=null)}destroy(){this.settled?.(),this.settled=null,super.destroy()}},G=Math.PI*2,sn=180,cn=26,ln=64,un=4,dn=12,fn=48,pn=`#version 300 es
precision highp float;

layout(location = 0) in vec4 iPosSize;  // x, y, radiusPx, stretch
layout(location = 1) in vec4 iVelMeta;  // dirX, dirY, alpha, unused
layout(location = 2) in vec4 iLook;     // kind (0=snow, 1=ember), softness, warmth, spin

uniform vec4 uViewport;
uniform mat3 uTransform;
uniform float uAlpha;

out vec2 vLocal;
out vec4 vLook;
out float vAlpha;
out float vStretch;

const vec2 corners[4] = vec2[4](
  vec2(-1.0,  1.0),
  vec2(-1.0, -1.0),
  vec2( 1.0,  1.0),
  vec2( 1.0, -1.0)
);

void main() {
  int vid = gl_VertexID;
  vec2 c = corners[vid];
  vLocal = c;
  vLook = iLook;
  vAlpha = iVelMeta.z * uAlpha;
  vStretch = iPosSize.w;

  float r = iPosSize.z;
  vec2 dir = iVelMeta.xy;
  vec2 perp = vec2(-dir.y, dir.x);
  // Elongate smoothly along the travel direction during shockwave gusts and spark streaks.
  float along = r * (1.0 + vStretch);
  float across = r * mix(1.0, 0.68, clamp(vStretch * 0.35, 0.0, 1.0));
  vec2 localPx = iPosSize.xy + dir * (c.x * along) + perp * (c.y * across);

  vec2 screen = (uTransform * vec3(localPx, 1.0)).xy;
  vec2 ndc = (screen - uViewport.xy) / uViewport.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
`,mn=`#version 300 es
precision highp float;

in vec2 vLocal;
in vec4 vLook;
in float vAlpha;
in float vStretch;

out vec4 fragColor;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0 || vAlpha <= 0.001) discard;
  float r = sqrt(r2);

  if (vLook.x > 0.5) {
    // Blast ember / spark: hot core + luminous additive halo in premultiplied blending.
    float hot = smoothstep(0.56, 0.0, r);
    float halo = exp(-r2 * 3.4) * smoothstep(1.0, 0.0, r);
    float heat = vLook.z;
    vec3 deep = vec3(0.92, 0.24, 0.05);
    vec3 amber = vec3(1.00, 0.58, 0.14);
    vec3 whiteHot = vec3(1.00, 0.95, 0.78);
    vec3 col = mix(deep, amber, smoothstep(0.0, 0.55, heat));
    col = mix(col, whiteHot, smoothstep(0.45, 1.0, heat) * (0.45 + 0.55 * hot));
    float energy = (hot * 1.45 + halo * 0.92) * vAlpha;
    float a = clamp(hot * 0.62 + halo * 0.22, 0.0, 1.0) * vAlpha;
    fragColor = vec4(col * energy, a);
    return;
  }

  // Snowflake: blend between crisp-soft drifting snow crystal and creamy foreground bokeh.
  float softness = vLook.y;
  float core = exp(-r2 * 3.6) * smoothstep(1.0, 0.18, r);
  float ang = atan(vLocal.y, vLocal.x) + vLook.w;
  float calm = 1.0 - smoothstep(0.0, 0.9, vStretch);
  float star = (0.5 + 0.5 * cos(6.0 * ang)) * smoothstep(0.92, 0.12, r) * calm;
  float crystal = clamp(core + star * 0.20 * (1.0 - softness), 0.0, 1.0);

  float disc = smoothstep(1.0, 0.40, r);
  float rim = smoothstep(0.46, 0.76, r) * smoothstep(1.0, 0.76, r);
  float bokeh = clamp(disc * 0.76 + rim * 0.26, 0.0, 1.0);
  float mask = mix(crystal, bokeh, softness);

  // Glacial-white snow lifting to pure white at the core, catching warm amber blast light.
  vec3 edgeCol = vec3(0.84, 0.93, 1.00);
  vec3 snowCol = mix(edgeCol, vec3(0.99, 1.00, 1.00), smoothstep(0.95, 0.15, r));
  float warmth = vLook.z;
  vec3 blastTint = vec3(1.00, 0.72, 0.34);
  snowCol = mix(snowCol, blastTint, warmth * 0.72);

  float a = clamp(mask * vAlpha, 0.0, 1.0);
  // Subtle additive boost on blast-illuminated snow so lit flakes gleam cleanly.
  float gleam = 1.0 + warmth * 0.35;
  fragColor = vec4(snowCol * (a * gleam), a);
}
`;function K(e,t,n){return e<t?t:e>n?n:e}function q(e,t,n){let r=K((n-e)/(t-e),0,1);return r*r*(3-2*r)}function hn(e){let t=e?.14+Math.random()**1.25*.58:.76+Math.random()*.24,n=e?(t-.14)/.58:(t-.76)/.24,r=e?.036+n*.078:.105+n*.085,i=e?-(.012+n*.03):-(.028+n*.036);return{x:-.06+Math.random()*1.12,y:-.06+Math.random()*1.12,vx:i,vy:r,baseVx:i,baseVy:r,z:t,radiusFrac:e?.0023+n*.0045:.011+n*.012,alpha:e?.3+n*.48:.15+n*.16,softness:e?Math.max(0,(n-.65)*.45):.78+n*.22,swayAmp:e?.009+n*.02:.022+n*.02,swayFreq:.6+Math.random()*1.15,twinkleFreq:1.4+Math.random()*2.2,phase:Math.random()*G,spin:Math.random()*G,spinRate:(Math.random()-.5)*.9,swirlSign:Math.random()<.5?-1:1,rand:Math.random(),warmth:0}}function gn(){return{x:0,y:0,vx:0,vy:0,age:0,life:0,radiusFrac:.003,phase:0,curl:0}}var _n=class{constructor(){this.backFlakes=Array.from({length:sn},()=>hn(!0)),this.frontFlakes=Array.from({length:cn},()=>hn(!1)),this.embers=Array.from({length:ln},gn),this.emberCursor=0,this.waves=[],this.windX=0,this.windY=0,this.muffle=0,this.lastTime=-1,this.lastW=0,this.lastH=0,this.simTime=0,this.lastBlastId=Ze.peek()?.id??0,this.backData=new Float32Array(2928),this.frontData=new Float32Array(312),this.backCount=0,this.frontCount=0}triggerBlast(e,t,n){let r=K((n||10)/10,.6,1.55),i=r*(1-this.muffle*.84);this.waves.length>=un&&this.waves.shift(),this.waves.push({x:e,y:t,age:0,prevR:0,currR:0,speed:1.9,strength:i,maxR:2.3});let a=e>.5?-1:1;if(this.windX=K(this.windX+a*.44*i,-.85,.85),this.windY=K(this.windY-.1*i,-.45,.45),this.muffle<.55){let n=this.waves.length>1?24:46,i=1-this.muffle*1.4;for(let o=0;o<n;o++){let n=this.embers[this.emberCursor];this.emberCursor=(this.emberCursor+1)%ln;let o=Math.random()*G,s=.012+Math.random()*.045,c=(.32+Math.random()**.72*.92)*r;n.x=e+Math.cos(o)*s,n.y=t+Math.sin(o)*s,n.vx=Math.cos(o)*c+a*.08*r,n.vy=Math.sin(o)*c-(.1+Math.random()*.16)*r,n.age=0,n.life=(.85+Math.random()*1.45)*K(i,.4,1),n.radiusFrac=.0024+Math.random()*.0036,n.phase=Math.random()*G,n.curl=(Math.random()<.5?-1:1)*(.22+Math.random()*.35)}}}step(e,t,n,r){if(t<=0||n<=0||this.lastTime>=0&&e-this.lastTime<.002&&t===this.lastW&&n===this.lastH)return;let i=this.lastTime<0?1/60:K(e-this.lastTime,0,.05);this.lastTime=e,this.lastW=t,this.lastH=n,this.simTime+=i;let a=+!!r,o=i/.36;this.muffle<a?this.muffle=Math.min(a,this.muffle+o):this.muffle>a&&(this.muffle=Math.max(a,this.muffle-o));let s=Ze.peek();s&&s.id!==this.lastBlastId&&(this.lastBlastId=s.id,this.triggerBlast(s.x,s.y,s.power));let c=K(Math.min(t,n),420,1200),l=t/c,u=n/c,d=1/l,f=1/u,p=this.simTime;for(let e=this.waves.length-1;e>=0;e--){let t=this.waves[e];t.prevR=t.age*t.speed,t.age+=i,t.currR=t.age*t.speed,t.prevR>t.maxR&&this.waves.splice(e,1)}let m=Math.exp(-1.55*i);this.windX*=m,this.windY*=m;let h=1-this.muffle*.25;this.stepFlakeList(this.backFlakes,i,p,c,l,u,d,f,h),this.stepFlakeList(this.frontFlakes,i,p,c,l,u,d,f,h),this.stepEmbers(i,p,d,f),this.packBack(t,n,c,p),this.packFront(t,n,c,p)}stepFlakeList(e,t,n,r,i,a,o,s,c){let l=this.waves,u=l.length,d=this.windX,f=this.windY;for(let r=0;r<e.length;r++){let p=e[r];for(let e=0;e<u;e++){let t=l[e],n=(p.x-t.x)*i,r=(p.y-t.y)*a,o=Math.hypot(n,r);if(o>=t.prevR&&o<t.currR){let e=1/(o+.025),i=n*e,a=r*e,s=t.strength/(.24+o*1.15),c=.55+.9*p.z,l=(.5+.46*p.rand)*s*c,u=p.swirlSign*(.2+.26*p.rand)*s*c,d=Math.max(0,1-o/.58)*.26*t.strength*c;p.vx+=i*l-a*u,p.vy+=a*l+i*u-d,p.warmth=Math.min(1,p.warmth+Math.max(0,1-o/.72)*.95*t.strength)}}let m=Math.sin(n*p.swayFreq+p.phase)*p.swayAmp,h=Math.cos(n*p.swayFreq*.72+p.phase)*p.swayAmp*.22,g=.55+.7*p.z,_=(p.baseVx+m)*c+d*g,v=(p.baseVy+h)*c+f*g,y=Math.exp(-(2.35+(1-p.z)*1.45)*t);p.vx=_+(p.vx-_)*y,p.vy=v+(p.vy-v)*y,p.x+=p.vx*o*t,p.y+=p.vy*s*t,p.spin+=(p.spinRate+p.vx*1.8)*t,p.warmth>0&&(p.warmth=Math.max(0,p.warmth-t*1.35)),p.x<-.06?p.x+=1.12:p.x>1.06&&(p.x-=1.12),p.y>1.06?(p.y-=1.12,p.x=-.06+Math.random()*1.12,p.warmth=0):p.y<-.06&&(p.y+=1.12)}}stepEmbers(e,t,n,r){let i=this.embers,a=Math.exp(-2.15*e),o=1+this.muffle*3.5;for(let s=0;s<i.length;s++){let c=i[s];if(c.life<=0)continue;if(c.age+=e*o,c.age>=c.life){c.life=0;continue}let l=Math.sin(t*7.5+c.phase)*c.curl,u=Math.cos(t*6.2+c.phase)*c.curl*.65;c.vx=c.vx*a+(l+this.windX*.45)*e,c.vy=c.vy*a+(u-.16)*e,c.x+=c.vx*n*e,c.y+=c.vy*r*e}}packBack(e,t,n,r){let i=this.backData,a=1-this.muffle*.32,o=0;for(let s=0;s<this.backFlakes.length;s++){let c=this.backFlakes[s],l=Math.hypot(c.vx,c.vy),u=l>1e-4?c.vx/l:0,d=l>1e-4?c.vy/l:1,f=K(Math.max(0,l-.17)*2.4,0,2.6),p=.88+.12*Math.sin(r*c.twinkleFreq+c.phase),m=Math.max(1.8,c.radiusFrac*n),h=c.alpha*p*a;i[o++]=c.x*e,i[o++]=c.y*t,i[o++]=m,i[o++]=f,i[o++]=u,i[o++]=d,i[o++]=h,i[o++]=0,i[o++]=0,i[o++]=c.softness,i[o++]=c.warmth,i[o++]=c.spin}let s=K(1-this.muffle*1.4,0,1);if(s>.01)for(let a=0;a<this.embers.length;a++){let c=this.embers[a];if(c.life<=0)continue;let l=c.age/c.life,u=Math.hypot(c.vx,c.vy),d=u>1e-4?c.vx/u:0,f=u>1e-4?c.vy/u:-1,p=K(u*3.8,.1,4.2),m=.72+.28*Math.sin(r*24+c.phase),h=q(0,.06,l)*(1-q(.45,1,l))*m*s*.92;if(h<=.005)continue;let g=K(1-l*.92,0,1),_=Math.max(2,c.radiusFrac*n*(1-l*.35));i[o++]=c.x*e,i[o++]=c.y*t,i[o++]=_,i[o++]=p,i[o++]=d,i[o++]=f,i[o++]=h,i[o++]=0,i[o++]=1,i[o++]=0,i[o++]=g,i[o++]=0}this.backCount=o/dn}packFront(e,t,n,r){let i=this.frontData,a=1-this.muffle*.76,o=e<=t,s=0;for(let c=0;c<this.frontFlakes.length;c++){let l=this.frontFlakes[c],u=Math.hypot(l.vx,l.vy),d=u>1e-4?l.vx/u:0,f=u>1e-4?l.vy/u:1,p=K(Math.max(0,u-.24)*1.65,0,1.9),m=.92+.08*Math.sin(r*l.twinkleFreq+l.phase),h=Math.max(6.5,l.radiusFrac*n),g=1;if(o){let e=1-q(.18,.28,l.y),t=q(.72,.82,l.y);g=1-Math.max(e,t)*.45}else g=1-(1-q(.32,.48,l.x))*(1-(1-q(0,.09,Math.min(l.x,1-l.x,l.y,1-l.y))))*.48;let _=l.alpha*m*a*g;_<=.003||(i[s++]=l.x*e,i[s++]=l.y*t,i[s++]=h,i[s++]=p,i[s++]=d,i[s++]=f,i[s++]=_,i[s++]=0,i[s++]=0,i[s++]=l.softness,i[s++]=l.warmth,i[s++]=l.spin)}this.frontCount=s/dn}},vn={label:`hud.winterSnow`,animated:!0,init(e,t){let n={uViewport:{value:[0,0,1,1]},uTransform:{value:[1,0,0,0,1,0,0,0,1]},uAlpha:{value:1}},r=new F(e,{label:`hud.winterSnow`,vertex:pn,fragment:mn,uniforms:n,transparent:!0,depthTest:!1,depthWrite:!1,cullFace:!1});r.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA);let i=t.layer===`front`?cn:244,a=e.createVertexArray(),o=e.createBuffer();e.bindVertexArray(a),e.bindBuffer(e.ARRAY_BUFFER,o),e.bufferData(e.ARRAY_BUFFER,i*fn,e.DYNAMIC_DRAW);for(let t=0;t<3;t++)e.enableVertexAttribArray(t),e.vertexAttribPointer(t,4,e.FLOAT,!1,fn,t*16),e.vertexAttribDivisor(t,1);return e.bindVertexArray(null),e.bindBuffer(e.ARRAY_BUFFER,null),e.renderer.state.boundBuffer=null,{program:r,uniforms:n,vao:a,vbo:o,generation:e.renderer.contextGeneration}},draw(e,t){let n=e.node,r=n.field;if(!r)return 0;r.step(e.time,e.width,e.height,n.muffled);let i=n.layer===`front`,a=i?r.frontCount:r.backCount;if(a<=0)return 0;let o=e.gl,s=t.uniforms,c=e.world,l=s.uTransform.value;if(l[0]=c.a,l[1]=c.b,l[3]=c.c,l[4]=c.d,l[6]=c.tx,l[7]=c.ty,s.uViewport.value=e.viewportCss,s.uAlpha.value=e.alpha,!t.program.use())return 0;let u=i?r.frontData:r.backData;return o.bindVertexArray(t.vao),o.bindBuffer(o.ARRAY_BUFFER,t.vbo),o.bufferSubData(o.ARRAY_BUFFER,0,u.subarray(0,a*dn)),o.drawArraysInstanced(o.TRIANGLE_STRIP,0,4,a),o.bindBuffer(o.ARRAY_BUFFER,null),o.renderer.state.boundBuffer=null,1},dispose(e,t){t.program.remove(),t.generation===e.renderer.contextGeneration&&(e.deleteVertexArray(t.vao),e.deleteBuffer(t.vbo))}},yn=class extends B{constructor(e){super({...e,renderer:vn}),this.field=e?.field||null,this.layer=e?.layer===`front`?`front`:`back`,this._muffled=!!e?.muffled,this.field&&this._muffled&&(this.field.muffle=1)}get muffled(){return this._muffled}set muffled(e){this._muffled=!!e}},J=i(null),bn=null;function xn(){return J.peek()?Promise.resolve(J.peek()):(bn||=xt(()=>import(`./ContractsMenu-Cel0BEZv.js`).then(e=>(J.value=e,e),e=>{throw bn=null,e}),__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32]),import.meta.url),bn)}var Y=i(null),Sn=null;function Cn(){return Y.peek()?Promise.resolve(Y.peek()):(Sn||=xt(()=>import(`./SandboxMenu-CrNKA_F6.js`).then(e=>(Y.value=e,e),e=>{throw Sn=null,e}),__vite__mapDeps([33,2,3,4,1,5,6,7,8,9,10,11,12,13,14,34,23,22,35,27,36,37,38,39,40,18,26,20,41,42,32]),import.meta.url),Sn)}var wn=n(()=>rt()),Tn=n(()=>!wn.value);function X(e){return M(C,{floating:!0,children:[D(A,{when:wn,children:()=>e.children(!0)}),D(A,{when:Tn,children:()=>e.children(!1)})]})}function En(){return D(C,{floating:!0,width:L,height:z,justify:`center`,align:`center`,children:D(we,{size:()=>_t*R()})})}function Z(){return rt()?Math.min(R(),z()/50):Math.min(26,.37*L()/21.25,z()/28)}function Dn(){let e=i(`root`),t=n(()=>e.value===`root`&&!ze.value),r=n(()=>e.value===`levels`?J.value:null);Ie(()=>{Ve.value=!!r.value&&!Ge.value}),Fe(()=>{Ve.value=!1});let a=n(()=>e.value===`maps`?Y.value:null),o=n(()=>e.value===`maps`&&!Y.value),s=i(!1),c,l=async t=>{if(!(s.peek()||t===e.peek())){if(t===`levels`||e.peek()===`levels`){s.value=!0;let n=t!==`levels`||xn().then(e=>e.prepareCampaign()).catch(e=>(console.error(`Failed to load contracts menu:`,e),!1)),[r]=await Promise.all([n,c.move(!0)]);if(c.disposed)return;r&&(V.resetVisibility(`menu`),e.value=t),await c.move(!1),s.value=!1}else V.resetVisibility(`menu`),t===`maps`&&Cn().catch(t=>{console.error(`Failed to load sandbox menu:`,t),e.peek()===`maps`&&(e.value=`root`)}),e.value=t}},u=()=>{l(`root`)},d=new _n;return M(C,{floating:!0,width:L,height:z,children:[D(an,{floating:!0,width:L,height:z,filled:()=>e.value===`maps`||ze.value,aurora:()=>!!r.value}),D(yn,{floating:!0,width:L,height:z,field:d,layer:`back`,muffled:()=>!t.value}),D(A,{when:t,children:()=>D(X,{children:e=>D(On,{tall:e,go:l})})}),D(A,{when:r,children:()=>{let{LevelsScreen:e}=r.peek();return D(X,{children:t=>D(e,{tall:t,back:u})})}}),D(A,{when:a,children:()=>{let{MapSelect:e}=a.peek();return D(X,{children:t=>D(e,{tall:t,back:u})})}}),D(A,{when:o,children:()=>D(En,{})}),D(yn,{floating:!0,width:L,height:z,field:d,layer:`front`,muffled:()=>!t.value}),D(on,{floating:!0,interactive:!0,width:L,height:z,visible:s,ref:e=>{c=e}})]})}function On(e){let t=e.tall,n=()=>M(C,{direction:`column`,align:`stretch`,gap:()=>.5*Z(),children:[M(C,{direction:`row`,gap:()=>.75*Z(),children:[D(Mn,{tall:t,name:`DECEM`,suffix:`BOOM`,event:`campaign`,illustration:`mode-campaign.png`,accent:b,preload:xn,press:()=>{V.measure(`menu`,`campaign`,`interact`),e.go(`levels`)}}),D(Mn,{tall:t,name:`SANDBOX`,event:`sandbox`,illustration:`mode-sandbox.png`,accent:7719893,preload:Cn,press:()=>{V.measure(`menu`,`sandbox`,`interact`),e.go(`maps`)}})]}),D(De,{panel:!0,winter:!0,icon:oe.settings,label:`SETTINGS`,unit:Z,size:1.05,padY:.4,height:()=>t?Math.max(42,3*Z()):2.3*Z(),press:()=>{ze.value=!0}})]});return D(C,{floating:!0,width:L,height:z,ref:pt(`menu`,`menu`,`root`),children:t?M(ye,{children:[D(C,{floating:!0,y:()=>.04*z(),width:L,direction:`column`,align:`center`,children:D(jn,{tall:!0})}),D(C,{floating:!0,y:()=>Math.min(.73*z(),z()-Math.min(10.25*Z(),(.84*L()-.75*Z())/2,.176*z())-Math.max(42,3*Z())-1.5*Z()),width:L,direction:`column`,align:`center`,children:n()})]}):D(Te,{align:`start`,padding:()=>({left:.07*L(),y:2*Z()}),children:M(C,{direction:`column`,align:`start`,children:[D(jn,{tall:!1}),D(C,{padding:()=>({top:1.25*Z()}),children:n()})]})})})}var kn=60,An=52/3;function jn(e){let t=()=>e.tall?Math.min(.84*L(),.2*z()*m(j).w/m(j).h):21.25*Z(),n=()=>t()/m(j).w,r=()=>{let t=(m(j).w-m(P).w)/2;return(e.tall?t:kn)*n()},i=()=>m(j).h*n();return M(C,{width:t,height:i,children:[D(w,{floating:!0,texture:N,tint:_e,x:()=>-.38*t(),y:()=>-.55*i(),width:()=>1.76*t(),height:()=>2.1*i(),state:st(4.2),states:{dim:{alpha:.8}},transition:{alpha:2.1}}),D(w,{floating:!0,texture:j,width:t,height:i}),D(w,{floating:!0,texture:P,x:r,y:()=>An*n(),width:()=>m(P).w*n(),height:()=>m(P).h*n()})]})}function Mn(e){let t=!!e.disabled,n=()=>e.tall?Math.min(10.25*Z(),(.84*L()-.75*Z())/2,.176*z()):10.25*Z(),r=n,i={"group-hover":{tint:e.accent}},a=()=>Math.min(Z(),n()/9),o=.04/1.2,s=e=>new T({font:Se,text:e,size:1,letterSpacing:o}).width,c=s(e.name)+(e.suffix?s(e.suffix):0),l=()=>Math.min(1.2*a(),.9*n()/c);return M(C,{group:!t,direction:`column`,align:`center`,width:n,height:r,alpha:t?.45:1,states:t?void 0:vt,transition:t?void 0:yt,onPointerOver:t||!e.preload?void 0:()=>{e.preload().catch(()=>{})},...t?{}:mt(Ee(e.press),`menu`,`menu`,e.event),children:[D(w,{floating:!0,fill:!0,texture:se,ninePatch:ce,fillMargin:()=>14/16*Z(),tint:ee,alpha:0,states:t?void 0:{"group-hover":{alpha:.32}},transition:t?void 0:{alpha:.16}}),D(w,{floating:!0,fill:!0,texture:Ae,ninePatch:k,tint:re}),D(w,{floating:!0,fill:!0,texture:Ae,ninePatch:k,tint:fe}),D(w,{floating:!0,fill:!0,texture:Oe,ninePatch:k,tint:pe,states:t?void 0:i,transition:yt}),D(C,{floating:!0,y:()=>.06*r(),width:n,height:()=>.64*r(),direction:`column`,align:`center`,justify:`center`,children:D(ke,{texture:e.illustration,boxWidth:()=>.86*n(),boxHeight:()=>.64*r()})}),D(C,{floating:!0,y:()=>.76*r(),width:n,direction:`column`,align:`center`,children:e.suffix?D(bt,{text:e.name,suffix:e.suffix,size:1,spacing:o,tall:!0,glow:!1,unit:l}):D(T,{font:Se,text:e.name,size:l,letterSpacing:()=>o*l(),tint:je,states:t?void 0:i,transition:yt})})]})}var Q=i(null),$=null;function Nn(){return Q.peek()?Promise.resolve(Q.peek()):($||=xt(()=>import(`./GameplayHud-BWrJ-mcP.js`).then(e=>(Q.value=e,e),e=>{throw $=null,e}),__vite__mapDeps([43,1,2,3,4,5,6,7,8,9,10,11,12,44,45,46,13,47,38,39,48,49,14,27,15,31,22,16,17,40,18]),import.meta.url),$)}Be.preloadGameplayHud=Nn,Be.gameplayHudReady=()=>!!Q.peek();function Pn(){let e=n(()=>I.value===`menu`),t=()=>!Ge.value,r=n(()=>I.value===`menu`?null:Q.value);return Ie(()=>{(I.value!==`menu`||tt.value)&&Nn().catch(e=>console.error(`Failed to load gameplay HUD:`,e))}),M(C,{width:L,height:z,children:[M(C,{floating:!0,width:L,height:z,visible:t,children:[D(Vt,{}),D(Ht,{}),D(A,{when:e,children:()=>D(Dn,{})}),D(A,{when:r,children:()=>{let{GameplayLayer:e}=r.peek();return D(e,{})}})]}),D(A,{when:r,children:()=>{let{PauseMenu:e}=r.peek();return D(e,{})}}),D(at,{}),D(qt,{}),M(C,{floating:!0,width:L,height:z,visible:t,children:[D(Wt,{}),D(Gt,{})]})]})}var Fn=60,In=.4,Ln=2;function Rn(){return Math.min(window.devicePixelRatio||1,Ln)}function zn(){return new URLSearchParams(location.search).get(`hud`)!==`one`}async function Bn(n){let r=zn(),i=n.renderer;if(r){let e=Vn();e?i=e:r=!1}(i.contextLost||i.gl.isContextLost())&&await new Promise((e,t)=>{let n=[],r=r=>{for(let e of n)e();r?t(r):e()};n.push(i.onContext(`restored`,()=>r())),n.push(i.onContext(`error`,r))});let a=r?h(i,n):()=>{},o=i.addRestoreHandler(()=>y()),s=i.gl;p(d.peek());let c=new It(s,s.canvas),l=e(()=>{Ge.value&&c.clearChains()}),u,f=new Promise((e,t)=>{u=e,c.ready.catch(t)});f.catch(()=>{}),nt(c);let m=e(()=>{c.touch.value=Ke.value===`touch`});c.acceptInput=()=>!Ue.value&&!Re.value&&!We.value&&!Qe.value;let g=e(()=>{(Re.value||We.value||Ue.value)&&c.clearChains()}),_,v=Pn,b=e(()=>{let e=d.value;t(()=>{p(e),_&&(c.clearChains(),_.remove(),c.ready=c.atlas.load(),c.ready.catch(e=>console.error(`Failed to load language fonts:`,e))),_=c.mount(v)})});lt(i);let x=0,S=null;r&&(S=()=>{i.dpr=Rn(),i.setSize(window.innerWidth,window.innerHeight),x=0,y()},window.addEventListener(`resize`,S),S());let ee=()=>{if(Re.value||s.isContextLost())return;let e=c.update(i.width,i.height),t=ut(),n=!!t&&t.active();(!r||e||n)&&(n&&t.update(),i.bindFramebuffer(),i.setViewport(i.width*i.dpr,i.height*i.dpr),r&&(s.clearColor(0,0,0,0),s.clear(s.COLOR_BUFFER_BIT)),c.render(i.width,i.height,n?t.draw:null),c.atlas.ready&&u&&(u(),u=null),ot())};return n.on(`frameend`,r?()=>{let e=performance.now(),t=1e3/Fn;if(x===0)x=e;else if(e<x-t*In)return;x=Math.max(e,x)+t,ee()}:ee),{ready:f,stage:c,split:r,renderer:i,destroy:()=>{b(),a(),o(),g(),l(),m(),S&&window.removeEventListener(`resize`,S),c.destroy(),dt(i),r&&i.gl.canvas.remove()}}}function Vn(){let e=document.createElement(`canvas`);e.id=`hud`,document.body.appendChild(e);try{return new g({canvas:e,dpr:Rn(),alpha:!0,premultipliedAlpha:!0,depth:!0,stencil:!1,antialias:!1})}catch(t){if(e.remove(),t.code===`WEBGL2_UNAVAILABLE`)return null;throw t}}export{Bn as attachHud};