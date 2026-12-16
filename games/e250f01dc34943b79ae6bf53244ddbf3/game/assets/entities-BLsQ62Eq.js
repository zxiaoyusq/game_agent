import{n as e,p as t,r as n,t as r}from"./blocks-C0yoo4rK.js";import{r as i,u as a}from"./world-DT_1NXa4.js";import{L as o,M as s}from"./state-B5jv-Igk.js";import{t as c}from"./Texture-QtV49alw.js";import{C as l,D as u,F as d,a as f,c as p,h as m}from"./renderer-BrN04bX0.js";import{t as h}from"./Program-tBpVtaWp.js";import{t as g}from"./Geometry-DZ48z-nn.js";import{a as _,c as v,o as y}from"./smoke.proto-CB5mP1ts.js";import{n as ee}from"./cubemesh-BCF7rDeH.js";import{n as b,t as x}from"./blast-types-nxYPEZ-w.js";import{d as S,o as C,u as w}from"./sound-gXG3tnTN.js";var T=`#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`,E=`
uniform sampler2D uDepth;
uniform vec2 uSize;
uniform vec2 uLowSize;
uniform sampler2D uWaterDepth;
uniform bool uWaterActive;
ivec2 lowPixel(ivec2 p) { return clamp(p, ivec2(0), ivec2(uLowSize) - 1); }
float sceneDepth(ivec2 p) {
    ivec2 source = ivec2((vec2(lowPixel(p)) + 0.5) * uSize / uLowSize);
    return texelFetch(uDepth, source, 0).r;
}
float edgeDepth(ivec2 source) {
    float depth = texelFetch(uDepth, source, 0).r;
    if (uWaterActive) depth = min(depth, texture(uWaterDepth, (vec2(source) + 0.5) / uSize).r);
    return depth;
}
float lowEdgeDepth(ivec2 p) {
    return edgeDepth(ivec2((vec2(lowPixel(p)) + 0.5) * uSize / uLowSize));
}
`,te=`#version 300 es
precision highp float;
precision highp sampler2D;
${E}
out vec4 fragColor;
void main() {
    gl_FragDepth = sceneDepth(ivec2(gl_FragCoord.xy));
    fragColor = vec4(0.0);
}
`,D=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSmoke;
${E}
uniform vec2 uClip;
out vec4 fragColor;
void main() {
    vec2 uv = gl_FragCoord.xy / uSize;
    vec2 p = uv * uLowSize - 0.5;
    vec2 f = fract(p);
    ivec2 a = ivec2(floor(p));
    ivec2 b = a + ivec2(1, 0), c = a + ivec2(0, 1), d = a + ivec2(1, 1);
    float depth = edgeDepth(ivec2(gl_FragCoord.xy));
    float remaining = uClip.y / (uClip.y - uClip.x) - depth;
    // A 1% relative distance tolerance, expressed in buffer depth so the four
    // neighbouring samples need no linearization. Keep it relative even at
    // the near plane, where a world-unit minimum would admit distant smoke.
    float tolerance = remaining * 0.01;
    vec4 neighbors = vec4(lowEdgeDepth(a), lowEdgeDepth(b), lowEdgeDepth(c), lowEdgeDepth(d));
    vec4 keep = 1.0 - smoothstep(vec4(tolerance), vec4(tolerance * 2.0), abs(neighbors - depth));
    // Most pixels lie on one surface or the sky. Hardware filtering is enough
    // there; only silhouettes need four colour taps and renormalized weights.
    if (all(greaterThan(keep, vec4(0.999)))) {
        fragColor = texture(uSmoke, uv);
        return;
    }
    // Bilinear reconstruction, excluding taps from the other side of a wall
    // or terrain silhouette. Plain linear filtering leaks smoke onto them.
    vec4 bilinear = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y),
        (1.0 - f.x) * f.y, f.x * f.y);
    vec4 weights = bilinear * keep;
    float total = dot(weights, vec4(1.0));
    // At grazing angles even adjacent ground pixels can differ by more than
    // the depth tolerance. Rejecting all four makes alternate rows transparent.
    // Fall back to the nearest depth on the camera side of this pixel's
    // surface: its smoke already passed a stricter occlusion test. A thin
    // foreground object with no such sample still stays clear of distant smoke.
    if (total <= 0.0001) {
        vec4 delta = depth - neighbors;
        vec4 candidates = mix(vec4(2.0), delta, step(vec4(0.0), delta));
        float closest = min(min(candidates.x, candidates.y), min(candidates.z, candidates.w));
        if (closest == 2.0) { fragColor = vec4(0.0); return; }
        weights = bilinear * vec4(equal(candidates, vec4(closest)));
        total = dot(weights, vec4(1.0));
    }
    vec4 color = texelFetch(uSmoke, lowPixel(a), 0) * weights.x + texelFetch(uSmoke, lowPixel(b), 0) * weights.y
        + texelFetch(uSmoke, lowPixel(c), 0) * weights.z + texelFetch(uSmoke, lowPixel(d), 0) * weights.w;
    fragColor = total > 0.0001 ? color / total : vec4(0.0);
}
`;function O(e,t){return new c(e,{generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST,flipY:!1,width:1,height:1,...t})}var k=class{constructor(e){this.gfx=e,this.gl=e.gl,this.enabled=!0,this.supported=null,this.width=this.height=0,this.sceneDepth=e.sceneDepth,e.renderer.addRestoreHandler(()=>this.restore())}restore(){if(!this.supported)return;let e=this.gl,t=e.renderer;this.colorBuffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.colorBuffer}),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this.color.texture,0),this.lowDepth=e.createRenderbuffer(),e.bindRenderbuffer(e.RENDERBUFFER,this.lowDepth),e.renderbufferStorage(e.RENDERBUFFER,e.DEPTH_COMPONENT24,this.lowWidth||1,this.lowHeight||1),e.framebufferRenderbuffer(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.RENDERBUFFER,this.lowDepth),e.bindRenderbuffer(e.RENDERBUFFER,null),t.bindFramebuffer()}worthwhile(e){return e.coverage>=(e.lowResolution?2.5:3)}init(){let e=this.gl,t=e.renderer;if(this.supported=!1,!t.isWebgl2||!t.getExtension(`EXT_color_buffer_float`)||!this.sceneDepth.capture())return;if(this.color=O(e,{internalFormat:e.RGBA16F,type:e.HALF_FLOAT,minFilter:e.LINEAR,magFilter:e.LINEAR}),this.color.update(),this.colorBuffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.colorBuffer}),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this.color.texture,0),this.lowDepth=e.createRenderbuffer(),e.bindRenderbuffer(e.RENDERBUFFER,this.lowDepth),e.renderbufferStorage(e.RENDERBUFFER,e.DEPTH_COMPONENT24,1,1),e.framebufferRenderbuffer(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.RENDERBUFFER,this.lowDepth),e.bindRenderbuffer(e.RENDERBUFFER,null),this.supported=e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE,t.bindFramebuffer(),!this.supported){e.deleteFramebuffer(this.colorBuffer),this.color.remove(),e.deleteRenderbuffer(this.lowDepth);return}this.uniforms={uSmoke:{value:this.color},uDepth:{value:this.sceneDepth.texture},uWaterDepth:{value:this.gfx.waterPass.depth},uWaterActive:{value:!1},uSize:{value:[1,1]},uLowSize:{value:[1,1]},uClip:{value:[.1,600]}};let n=new h(e,{vertex:T,fragment:D,uniforms:this.uniforms,transparent:!0,depthTest:!1,depthWrite:!1,cullFace:!1});n.setBlendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA);let r=new g(e,{position:{size:2,data:new Float32Array([-1,-1,3,-1,-1,3])}});this.composite=new u(e,{program:n,geometry:r}),this.downsample=new u(e,{geometry:r,program:new h(e,{vertex:T,fragment:te,uniforms:this.uniforms,depthFunc:e.ALWAYS,cullFace:!1})})}resize(e,t){if(e===this.width&&t===this.height)return;this.width=e,this.height=t,this.lowWidth=Math.ceil(e/2),this.lowHeight=Math.ceil(t/2),this.color.width=this.lowWidth,this.color.height=this.lowHeight,this.color.needsUpdate=!0,this.color.update();let n=this.gl;n.bindRenderbuffer(n.RENDERBUFFER,this.lowDepth),n.renderbufferStorage(n.RENDERBUFFER,n.DEPTH_COMPONENT24,this.lowWidth,this.lowHeight),n.bindRenderbuffer(n.RENDERBUFFER,null),this.uniforms.uSize.value[0]=e,this.uniforms.uSize.value[1]=t,this.uniforms.uLowSize.value[0]=this.lowWidth,this.uniforms.uLowSize.value[1]=this.lowHeight}draw(e,t){let n=this.gl,r=n.renderer,i=n.drawingBufferWidth,a=n.drawingBufferHeight,o=r.state.viewport;e.lowResolution=this.enabled&&this.supported!==!1&&t&&r.state.framebuffer===null&&o.x===0&&o.y===0&&o.width===i&&o.height===a&&this.worthwhile(e,t),e.lowResolution&&this.supported===null&&this.init(),!e.lowResolution||!this.supported?(e.lowResolution=!1,e.program.uniforms.uWaterTargetSize.value[0]=i,e.program.uniforms.uWaterTargetSize.value[1]=a,u.prototype.draw.call(e,{camera:t})):(this.resize(i,a),this.sceneDepth.capture(),r.bindFramebuffer({buffer:this.colorBuffer}),r.setViewport(this.lowWidth,this.lowHeight),this.downsample.draw(),e.program.uniforms.uWaterTargetSize.value[0]=this.lowWidth,e.program.uniforms.uWaterTargetSize.value[1]=this.lowHeight,u.prototype.draw.call(e,{camera:t}),r.bindFramebuffer(),r.setViewport(i,a),this.uniforms.uClip.value[0]=t.near,this.uniforms.uClip.value[1]=t.far,this.uniforms.uWaterActive.value=this.gfx.waterPass.active,this.composite.draw())}},A=32,j=4;function M(){let e=new Uint8Array(65536);for(let t=0;t<16;t++){let n=t/15,r=Math.max(0,(n-.1)/.9)*1.1;for(let i=0;i<A;i++)for(let a=0;a<A;a++){let o=(a+.5)/A*2-1,s=(i+.5)/A*2-1,c=Math.atan2(s,o),l=.9*(1+.045*Math.sin(c*7)+.035*Math.cos(c*5)),u=Math.hypot(o,s);if(u>l||Math.hypot(o+.16,s-.12)<r)continue;let d=(a*13+i*7^a*i*3)&15;if(n>.72&&d/15<(n-.72)*2.5)continue;let f=Math.sqrt(Math.max(0,1-(u/l)**2)),p=Math.max(0,Math.min(1,f*.7-o*.24+s*.28)),m=Math.round((.48+p*.52)*6)/6,h=Math.round(m*255),g=t%j*A+a,_=((Math.floor(t/j)*A+i)*128+g)*4;e[_]=e[_+1]=e[_+2]=h,e[_+3]=255}}return{data:e,width:128,height:128}}function N(e,t,n,r,i,a){e[t]=n,e[t+1]=r,e[t+2]=i,e[t+3]=a}var P=m+`
in vec2 position;
in vec4 aFrom;      // xyz/radius at snapshot start
in vec4 aCenter;    // xyz/radius at snapshot end
in vec4 aShapeFrom; // aspect/heat/alpha/seed
in vec4 aShape;
in vec4 aMotion;    // birth/lifetime/material/rotation
in vec4 aStyle;     // fade profile/base opacity/view fade
uniform float uTime;
uniform vec2 uSnapshot;
out vec2 vUv;
out vec4 vShape;
out vec2 vMotion;
void main() {
    float age = uTime - aMotion.x;
    float life = max(aMotion.y, 0.00001);
    float t = clamp(age / life, 0.0, 1.0);
    float interval = uSnapshot.y - uSnapshot.x;
    float blend = interval > 0.000001 ? clamp((uTime - uSnapshot.x) / interval, 0.0, 1.0) : 1.0;
    vec4 centerSize = mix(aFrom, aCenter, blend);
    vShape = mix(aShapeFrom, aShape, blend);
    float fade = 1.0;
    int profile = int(aStyle.x);
    if (profile == 1) fade = (1.0 - t) * (1.0 - t);
    if (profile == 2) fade = min(1.0, (1.0 - t) / 0.65);
    if (profile == 3) fade = min(1.0, (1.0 - t) * 4.0);
    if (profile == 4 || profile == 5) fade = 1.0 - smoothstep(0.0, 1.0, t);
    if (profile == 4 && aMotion.z == 9.0) fade *= smoothstep(0.0, 1.0, max(0.0, age) * 24.0);
    if (profile == 6) fade = pow(1.0 - t, 1.4);
    if (profile != 0) vShape.z = aStyle.y * aStyle.z * fade;
    vUv = position;
    vMotion = vec2(aMotion.z == 12.0 ? t : max(0.0, age), aMotion.z);
    // Lifetime is evaluated every rendered frame, even while waiting for a
    // new worker snapshot. Birth time and animation use the same paused clock.
    if (age < 0.0 || age >= life) {
        gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    vec4 center = viewMatrix * vec4(centerSize.xyz, 1.0);
    vec2 corner = position * centerSize.w * vec2(1.0, vShape.x);
    float c = cos(aMotion.w), sn = sin(aMotion.w);
    center.xy += mat2(c, sn, -sn, c) * corner;
    gl_Position = projectionMatrix * center;
}
`,F=f+`
uniform sampler2D uNoise;
uniform sampler2D uExplosion;
${l}
in vec2 vUv;
in vec4 vShape;
in vec2 vMotion;
out vec4 fragColor;
float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 uv = i.xy + vec2(37.0, 17.0) * i.z + f.xy + 0.5;
    return mix(texture(uNoise, uv / 128.0).r,
        texture(uNoise, (uv + vec2(37.0, 17.0)) / 128.0).r, f.z);
}
float turbulence(vec3 p) {
    return noise3(p) * 0.56 + noise3(p * 2.07 + 11.7) * 0.28
        + noise3(p * 4.13 + 23.1) * 0.16;
}
vec4 smokeColor(vec4 color) {
    vec4 graded = colorGradePremultiplied(color);
    return compositeThroughWater(graded, graded.a);
}
void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float age = vMotion.x, kind = vMotion.y;
    if (kind > 11.5 && kind < 12.5) {
        float frame = min(15.0, floor(age * 16.0));
        vec2 cell = vec2(mod(frame, 4.0), floor(frame / 4.0));
        // Nearest sampling and texel centres keep the pixel edges crisp and
        // prevent an adjacent animation frame bleeding into this one.
        vec2 pixel = clamp(floor((vUv * 0.5 + 0.5) * 32.0), vec2(0.0), vec2(31.0));
        vec4 sprite = texture(uExplosion, (cell * 32.0 + pixel + 0.5) / 128.0);
        if (sprite.a < 0.5) discard;
        float alpha = sprite.a * vShape.z;
        fragColor = smokeColor(vec4(sprite.rgb * alpha, alpha));
        return;
    }
    // Broad additive glow has no opaque centre; it spills around the fireball.
    if (kind > 3.5 && kind < 4.5) {
        float glow = exp(-r2 * 5.5) * (1.0 - smoothstep(0.6, 1.0, r2));
        fragColor = smokeColor(vec4(vec3(1.0, 0.35, 0.055) * glow * vShape.z, 0.0));
        return;
    }
    // The nozzle is also visible end-on, where a longitudinal flame ribbon
    // projects to a line. A white core sits inside its broader orange glow.
    if (kind > 9.5 && kind < 10.5) {
        float core = exp(-r2 * 9.0);
        float edge = 1.0 - smoothstep(0.12, 1.0, r2);
        vec3 color = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.98, 0.83), core);
        float a = edge * vShape.z;
        fragColor = smokeColor(vec4(color * a * (1.0 + core), a * 0.45));
        return;
    }
    if (kind == ${v.FIREWORK_PINK}.0) {
        float glow = exp(-r2 * 3.7) * (1.0 - smoothstep(0.66, 1.0, r2));
        float core = exp(-r2 * 21.0) * vShape.y;
        fragColor = smokeColor(vec4((vec3(1.0, 0.22, 0.51) * glow + vec3(1.0, 0.98, 0.9) * core) * vShape.z, 0.0));
        return;
    }
    float z = sqrt(max(0.0, 1.0 - r2));
    vec3 p = vec3(vUv * 2.7, z * 1.8) + vec3(vShape.w, -age * 0.33, age * 0.18);
    float n = turbulence(p);
    float fine = noise3(p * 7.0 + n * 2.0);
    float edge = 1.0 - smoothstep(0.55 + n * 0.32, 0.95, sqrt(r2));
    float density = smoothstep(0.12, 0.74, n + z * 0.24);
    float alpha = edge * density * vShape.z;
    if (alpha < 0.003) discard;
    // A rounded lobe with dark folds and a sunlit upper rim. Colour is already
    // display-space, like the sky and the other translucent effect shaders.
    float light = clamp(0.46 + vUv.y * 0.24 + z * 0.27 + (n - 0.5) * 0.7, 0.0, 1.0);
    vec3 smoke = mix(vec3(0.075, 0.065, 0.060), vec3(0.49, 0.45, 0.39), light);
    if (kind > 10.5) {
        smoke = mix(vec3(0.035, 0.15, 0.018), vec3(0.40, 0.95, 0.085), light);
        smoke += vec3(0.08, 0.18, 0.015) * fine;
        fragColor = smokeColor(vec4(smoke * alpha, alpha));
        return;
    }
    if ((kind > 1.5 && kind < 2.5) || (kind > 6.5 && kind < 7.5))
        smoke = mix(vec3(0.20, 0.15, 0.105), vec3(0.59, 0.49, 0.34), light);
    if (kind > 4.5 && kind < 5.5) smoke = mix(vec3(0.62, 0.65, 0.67), vec3(0.96, 0.95, 0.88), light);
    if (kind > 7.5 && kind < 8.5) smoke = mix(vec3(0.055, 0.04, 0.03), vec3(0.27, 0.22, 0.17), light);
    if (kind > 8.5) smoke = mix(vec3(0.22, 0.23, 0.24), vec3(0.73, 0.75, 0.74), light);
    // Hot fissures keep opening inside the cooling cap as the lobes roll.
    float pulse = (kind < 0.5 ? sin(age * 3.4 + vShape.w) * 0.12 : 0.0);
    float heat = clamp(vShape.y * (0.62 + n * 0.65 + pulse) - (1.0 - n) * 0.22, 0.0, 1.0);
    vec3 fire = mix(vec3(0.7, 0.065, 0.008), vec3(1.0, 0.43, 0.025), smoothstep(0.05, 0.55, heat));
    fire = mix(fire, vec3(1.0, 0.91, 0.56), smoothstep(0.54, 0.9, heat));
    fire = mix(fire, vec3(1.0, 0.99, 0.91), smoothstep(0.9, 1.0, heat));
    fire *= 0.84 + fine * 0.25;
    vec3 color = mix(smoke, fire, smoothstep(0.02, 0.44, heat));
    fragColor = smokeColor(vec4(color * alpha + fire * heat * heat * edge * vShape.z * 0.12, alpha));
}
`,I=new WeakMap,L=new WeakMap;function R(e){if(L.has(e))return L.get(e);let{data:t,width:n,height:r}=M(),i=new c(e,{image:t,width:n,height:r,generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST,flipY:!1});return L.set(e,i),i}function z(e){if(I.has(e))return I.get(e);let t=new Uint8Array(16384),n=2654435769;for(let e=0;e<t.length;e++)n^=n<<13,n^=n>>>17,n^=n<<5,t[e]=n&255;let r=new c(e,{image:t,width:128,height:128,format:e.RED,internalFormat:e.R8,generateMipmaps:!1,minFilter:e.LINEAR,magFilter:e.LINEAR,wrapS:e.REPEAT,wrapT:e.REPEAT,flipY:!1});return I.set(e,r),r}function B(e,t,n,r,i,a={},o=u,s=null){let c=e.gl,l=new g(c,{position:{size:2,data:t},aCenter:{size:4,data:new Float32Array(n*4),instanced:1,usage:c.DYNAMIC_DRAW},aShape:{size:4,data:new Float32Array(n*4),instanced:1,usage:c.DYNAMIC_DRAW}}),d=s||e.makeProgram({vertex:r,fragment:i,uniforms:{...e.waterPass.effectUniforms,...a},lit:!1,transparent:!0,depthWrite:!1,cullFace:!1});s||d.setBlendFunc(c.ONE,c.ONE_MINUS_SRC_ALPHA);let f=new o(c,{geometry:l,program:d,mode:c.TRIANGLE_STRIP,frustumCulled:!1});return f.visible=!1,f.setParent(e.scene),f}var V=class extends u{draw({camera:e}={}){this.smokePass.draw(this,e)}},H=new WeakMap;function U(e){let t=e.gl,n=new g(t,{position:{size:2,data:new Float32Array([-1,-1,1,-1,-1,1,1,1])}}),r=new p(t,n,_,24,y,!0),i=e.makeProgram({vertex:P,fragment:F,uniforms:{uNoise:{value:z(t)},uExplosion:{value:R(t)},uTime:{value:0},uSnapshot:{value:[0,0]},...e.waterPass.effectUniforms,uWaterTargetSize:{value:[1,1]}},lit:!1,transparent:!0,depthWrite:!1,cullFace:!1});i.setBlendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA);let a=new V(t,{geometry:n,program:i,mode:t.TRIANGLE_STRIP,frustumCulled:!1});return a.instances=r,a.visible=!1,a.setParent(e.scene),H.has(e)||H.set(e,new k(e)),a.smokePass=H.get(e),a.renderOrder=1,a}function W(e,t){return t&&e.buffer===t.buffer&&e.byteOffset===t.byteOffset}var G=class{constructor(e,t,n,r){let i=e=>Array.from({length:n/4},(t,n)=>e+(n+1));this.geometry=t,this.a=new p(e,t,i(`iPrev`),n,r,!0),this.b=new p(e,t,i(`iCur`),n,r,!0),this.select(!0),this.initialized=!1,this.count=0,e.renderer.registerResource(this)}select(e){this.currentB=e;let t=e?this.a:this.b,n=e?this.b:this.a;for(let e=0;e<this.a.names.length;e++)this.geometry.attributes[this.a.names[e]].buffer=t.buffer,this.geometry.attributes[this.b.names[e]].buffer=n.buffer;this.geometry.vaoVariant=e?`:snapshotB`:`:snapshotA`}upload(e,t,n,r=W(e,this.curView)){if(this.advanced=this.initialized&&r,this.advanced){let r=this.currentB?this.b:this.a,i=this.currentB?this.a:this.b;n>this.count&&r.uploadRangeFrom(e,this.count,n),i.uploadFrom(t,n),this.select(!this.currentB)}else this.a.uploadFrom(e,n),this.b.uploadFrom(t,n),this.select(!0);this.prevView=e,this.curView=t,this.count=n,this.initialized=!0}uploadSlot(e){let t=this.currentB?this.a:this.b,n=this.currentB?this.b:this.a;t.uploadRangeFrom(this.prevView,e,e+1),n.uploadRangeFrom(this.curView,e,e+1)}restore(){this.initialized=!1,this.curView&&this.upload(this.prevView,this.curView,this.count)}},K=Math.PI/180,q=1.6,J=1.28,Y=1.15,X=1.5,Z=1024,ne=new Set([`tnt`,`mega`,`cluster`,`c4`].map(t=>e[t].id)),Q=class{constructor(e,o,s,c,l,u={}){this.sys=e,this.blockId=o,this.blastType=u.bomb?x.airstrike:u.isBomblet?x.bomblet:o;let d=r[o].explosive;this.power=u.power??(d.nuke?t(Math.max(a,i)):d.power),this.fuse=u.fuse??d.fuse,this.isNuke=!!d.nuke,this.hole=!!d.hole,this.water=!!d.water,this.physics=!!d.physics,this.jackoh=!!d.jackoh,this.cluster=u.isBomblet?0:d.cluster??0,this.size=u.size??.98,this.bomb=!!u.bomb,this.playerLit=!!u.playerLit,this.projectileKind=ne.has(o)?`tnt`:null,this.smileballPrimed=!1,this.held=!1,this.stuck=!1,this.armed=!1,this.pierceLeft=15,this.aimYaw=0,this.aimPitch=-Math.PI/2,this.x=s,this.y=c,this.z=l,this.vx=u.vx??(Math.random()-.5)*1.2,this.vy=u.vy??3.2,this.vz=u.vz??(Math.random()-.5)*1.2,this.age=0,this.dead=!1,this.blinkOn=!1;let f=n[o];this.tiles=f[0]|f[1]<<8|f[2]<<16,this.isNuke?S(this.fuse,s,c,l):this.bomb||C(Math.min(2.5,this.fuse),s,c,l)}update(e){if(this.age+=e,this.fuse-=e,this.isNuke&&!this.leadPlayed&&this.fuse<=.48&&(this.leadPlayed=!0,w(this.x,this.y,this.z,Math.max(0,this.fuse))),this.stuck&&(this.vx!==0||this.vy!==0||this.vz!==0)&&(this.stuck=!1),this.bomb)!this.stuck&&!this.held&&this.sys.ordnance?.stepBomb(this,e);else if(!this.stuck&&!this.held){this.vy+=-22*o.peek().gravityScale*e;let t=this.size/2,n=this.x+this.vx*e,r=this.y+this.vy*e,i=this.z+this.vz*e,a=this.sys.world;a.solidAt(Math.floor(n),Math.floor(this.y-t+.05),Math.floor(this.z))&&(this.vx*=-.3,n=this.x),a.solidAt(Math.floor(n),Math.floor(r-t),Math.floor(this.z))&&(this.vy<0?(this.vy=0,this.vx*=.6,this.vz*=.6,r=Math.floor(r-t)+1+t):(this.vy*=-.3,r=this.y)),a.solidAt(Math.floor(n),Math.floor(r-t+.05),Math.floor(i))&&(this.vz*=-.3,i=this.z),this.x=n,this.y=r,this.z=i}let t=this.fuse<.5?14:this.fuse<1?8:5;this.blinkOn=Math.floor(this.age*t)%2==0,this.fuse<=0&&(!this.bomb||this.armed)&&this.detonate()}detonate(){if(!this.dead&&(this.dead=!0,this.sys.boom.explode(this.x,this.y,this.z,this.power,{blastType:this.blastType,nuke:this.isNuke,hole:this.hole,water:this.water,jackoh:this.jackoh,physics:this.physics}),this.cluster>0))for(let e=0;e<this.cluster;e++){let t=e/this.cluster*Math.PI*2+Math.random();this.sys.spawnFused(this.blockId,this.x,this.y+.5,this.z,{power:b[x.bomblet],fuse:.55+Math.random()*.9,size:.45,isBomblet:!0,vx:Math.cos(t)*(6+Math.random()*6),vy:9+Math.random()*6,vz:Math.sin(t)*(6+Math.random()*6)})}}pickDistance(e,t,n,r,i,a){return this.sys.ordnance?this.sys.ordnance.pickFused(this,e,t,n,r,i,a):1/0}destroy(){}},re=class{constructor(e,t,n){let r=e.gl;this.geometry=ee(r),this.inst=new p(r,this.geometry,[`iCur1`,`iCur2`,`iCur3`],12,Z),this.mesh=t.configure(new u(r,{geometry:this.geometry,program:t.program,frustumCulled:!1}),{poseMode:1,mode:0,tileMode:1}),this.mesh.visible=!1,this.mesh.setParent(n),e.addCaster(this.mesh,t.depthProgram,!0)}write(e){let t=this.inst.data,n=this.inst.u32,r=0;for(let i=0;i<e.length&&r<1024;i++){let a=e[i];if(a.bomb)continue;let o=r*12,s=1+Math.max(0,.5-a.fuse)*.35,c=a.age*15*K;t[o]=a.x,t[o+1]=a.y,t[o+2]=a.z,t[o+3]=a.size*s,t[o+4]=0,t[o+5]=Math.sin(c),t[o+6]=0,t[o+7]=Math.cos(c),t[o+8]=+!!a.blinkOn,n[o+9]=a.tiles,t[o+10]=0,t[o+11]=0,r++}this.inst.upload(r),(r>0||this.mesh.visible)&&(this.mesh.shadowDirty=!0),this.mesh.visible=r>0}};function $(e){let t=0;for(let n=0;n<e.length;n++){let r=e[n];r.dead||(n!==t&&(e[t]=r),t++)}e.length=t}var ie=class{constructor(e,t,n,r,i){this.gfx=e,this.world=t,this.boom=n,this.npc=i,this.root=new d,this.root.setParent(e.scene),this.list=[],this.fused=[],this.rockets=[],this.fireworks=[],this.holeRockets=[],this.sponges=[],this.stickies=[],this.grenadeModels={__proto__:null,hand_grenade:[],water_balloon:[],sf_shell:[]},this.drawLists=[this.fused,this.rockets,this.fireworks,this.holeRockets,this.sponges,this.stickies,...Object.values(this.grenadeModels)],this.holes=[],this.plane=null,this.rocketCount=0,this.grenadeCount=0,this.stickyCount=0,this.nextSpongeId=1,this.spongePieces=[],this.rigid=e.getRigidPrograms(r),this.fusedInstancer=new re(e,this.rigid,this.root),this.spongeInstancer=null,this.bombInstancer=null,this.rocketInstancer=null,this.fireworkInstancer=null,this.grenadeInstancer=null,this.waterBalloonInstancer=null,this.launcherGrenadeInstancer=null,this.stickyInstancer=null,this.ordnance=null,n.sim.onSpongeAbsorbed=(e,t)=>{for(let n of this.sponges)if(n.id===e&&!n.dead){n.consumed+=t;break}},this.onFuseLit=null,n.entities=this}carrierPose(e,t){return this.ordnance?this.ordnance.carrierPose(e,t):!1}add(e,t){this.list.push(e),t?.push(e)}spawnFused(e,t,n,r,i={}){this.add(new Q(this,e,t,n,r,i),this.fused),this.onFuseLit?.(t,n,r)}spawnRocket(e,t,n,r,i,a,o){return this.ordnance?this.ordnance.spawnRocket(e,t,n,r,i,a,o):!1}spawnHoleRocket(e,t,n,r,i,a,o={}){return this.ordnance?this.ordnance.spawnHoleRocket(e,t,n,r,i,a,o):!1}spawnLauncher(e,t,n,r,i,a,o,s={}){return this.ordnance?this.ordnance.spawnLauncher(e,t,n,r,i,a,o,s):!1}spawnSticky(e,t,n,r,i,a,o){return this.ordnance?this.ordnance.spawnSticky(e,t,n,r,i,a,o):!1}spawnGrenade(e,t,n,r,i,a,o,s){return this.ordnance?this.ordnance.spawnGrenade(e,t,n,r,i,a,o,s):!1}spawnWaterBalloon(e,t,n,r,i,a,o){return this.ordnance?this.ordnance.spawnWaterBalloon(e,t,n,r,i,a,o):!1}spawnWaterSponge(e,t,n,r,i,a,o,s){return this.ordnance?this.ordnance.spawnWaterSponge(e,t,n,r,i,a,o,s):!1}burstSponge(e){this.ordnance?.burstSponge(e)}onExplosion(e,t,n,r){for(let i=0;i<this.list.length;i++){let a=this.list[i];if(a.dead||a.firework)continue;let o=a.x-e,s=a.y-t,c=a.z-n,l=Math.max(.5,Math.hypot(o,s,c));if(l<r*1.8){let e=r*6/(l*l+2);a.vx+=o/l*e,a.vy+=s/l*e+e*.4,a.vz+=c/l*e}}}writeThreats(e,t,n,r){return this.ordnance?this.ordnance.writeThreats(e,t,n,r):0}pick(e,t,n,r,i,a,o){return this.ordnance?this.ordnance.pick(e,t,n,r,i,a,o):null}update(e){for(let t=0;t<this.list.length;t++)this.list[t].dead||this.list[t].update(e);let t=!1;for(let e=this.list.length-1;e>=0;e--){let n=this.list[e];n.dead&&(this.ordnance?.onRetire(n),n.destroy(),t=!0)}if(t){$(this.list);for(let e of this.drawLists)$(e)}this.fusedInstancer.write(this.fused),this.ordnance?.updateInstancers(e),s.value=this.list.length}clear(){for(let e=0;e<this.list.length;e++)this.list[e].destroy();this.list.length=0;for(let e of this.drawLists)e.length=0;this.rocketCount=0,this.grenadeCount=0,this.stickyCount=0,this.fusedInstancer.write(this.list),this.ordnance?.clearInstancers(),s.value=0}};export{ie as a,G as c,N as d,J as i,U as l,q as n,Q as o,X as r,$ as s,Y as t,B as u};