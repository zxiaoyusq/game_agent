import{D as e,E as t,M as n,N as r,P as i,T as a,a as o,h as s,l as c,p as l,t as u,w as d}from"./renderer-BrN04bX0.js";import{t as f}from"./Geometry-DZ48z-nn.js";import{t as p}from"./Texture-QtV49alw.js";import{n as m}from"./day-sky-BXNxQhjm.js";import{i as h,o as g,r as _,u as v}from"./world-DT_1NXa4.js";import{_ as y}from"./blocks-C0yoo4rK.js";import{C as b,O as x,T as S,o as C,p as w,s as T,w as ee}from"./world.proto-CPOZIhm5.js";var E=y.indexOf(`lantern_glass`),D=y.indexOf(`festive_gold`),O=y.indexOf(`star_ivory`),k=1<<27,A=1<<28;function j(t){let n=t.gl,r=new f(n,{corner:{size:2,data:new Float32Array([-1,-1,-1,1,1,-1,1,1])}}),i=t.makeProgram({vertex:s+`
      in vec2 corner;
      uniform vec4 uStar;
      out vec2 vOffset;
      void main() {
        vec4 eye = viewMatrix * vec4(uStar.xyz, 1.);
        eye.xy += corner * 10.;
        gl_Position = projectionMatrix * eye;
        vOffset = corner;
      }`,fragment:o+`
      uniform vec4 uStar;
      in vec2 vOffset;
      out vec4 fragColor;
      void main() {
        float r2 = dot(vOffset, vOffset);
        float glow = (1. - smoothstep(.18, 1., r2)) * exp(-4. * r2);
        fragColor = colorGradeAdditive(vec4(vec3(.32, .19, .065) * glow * uStar.w, 0.));
      }`,uniforms:{uStar:{value:new Float32Array(4)}},lit:!1,transparent:!0,depthWrite:!1,cullFace:!1});i.setBlendFunc(n.ONE,n.ONE);let a=new e(n,{geometry:r,program:i,mode:n.TRIANGLE_STRIP,frustumCulled:!1});return a.visible=!1,a.setParent(t.scene),a}var te=class{constructor(e,t=!1){this.gfx=e,this.cityMode=t,this.chunks=new Map,this.halo=j(e)}updateChunk(e,t,n,r){let i,a=this.cityMode;for(let e=n*2,o=(n+r)*2;e<o;e+=2){let n=t[e+1],r=n>>>8&255;if(r!==E&&r!==O&&!(a&&r===D))continue;let o=t[e],s=o>>>27,c=r===O?k:r===D?A:0,l=(o&134217727)+c,u=s<2?1024:1,d=s===2||s===3?1024:1<<20;i??=new Set;for(let e=0;e<=(n>>>4&15);e++)for(let t=0;t<=(n&15);t++)i.add(l+t*u+e*d)}let o=this.chunks.get(e);return i?o?.size===i.size&&[...i].every(e=>o.has(e))?!1:(this.chunks.set(e,i),!0):this.chunks.delete(e)}rebuild(){let e=Math.ceil(v/4),t=Math.ceil(g/4),n=Math.ceil(_/4),r=e*t*n;this.field&&this.field.length===r||(this.field=new Uint8Array(r));let i=this.field;i.fill(0);function a(r,a,o,s,c){let l=(e,t)=>Math.min(t-1,Math.floor((e+s)/4)),u=e=>Math.max(0,Math.floor((e-s)/4)),d=l(r,e),f=l(a,t),p=l(o,n),m=u(r),h=u(a),g=u(o);for(let n=g;n<=p;n++)for(let l=h;l<=f;l++)for(let u=m;u<=d;u++){let d=(u+.5)*4-r,f=(l+.5)*4-a,p=(n+.5)*4-o,m=Math.max(0,1-(d*d+f*f+p*p)/(s*s)),h=u+e*(l+t*n);i[h]=Math.min(255,i[h]+Math.round(c*m**3))}}let o=0,s=0,c=0,l=0,u=this.cityMode;for(let e of this.chunks.values())for(let t of e){let e=(t&1023)+.5,n=(t>>>20&127)+.5,r=(t>>>10&1023)+.5;t&k?((!u||n>=95)&&(o+=e,s+=n,c+=r,l++),u&&a(e,n,r,10,175)):t&A?a(e,n,r,10,135):a(e,n,r,u?13:11,u?215:235)}if(this.halo.visible=l>0,l){let e=u?Math.min(1,.75+.25*Math.min(1,l/5)):Math.min(1,.28+.72*Math.min(1,l/40));a(o/l,s/l,c/l,u?22:19,255*e),this.halo.program.uniforms.uStar.value.set([o/l,s/l,c/l,e])}this.gfx.setLampVolume(i,e,t,n,this.gfx.gl.LINEAR)}dispose(){this.halo.setParent(null),this.halo.geometry.remove(),this.halo.program.remove(),this.gfx.setLampVolume(new Uint8Array(1),1,1,1)}},M=[.42,.62,.8,1],N=class{constructor(e,t){this.gl=e,this.maxRows=e.getParameter(e.MAX_TEXTURE_SIZE),this.rows=Math.max(1,Math.ceil(t/w)),this.capacity=this.rows*w,this.warned=!1,this.uploadBytes=0,this.uploadCalls=0,this.reallocations=0,this.texture=new p(e,{width:w,height:this.rows,internalFormat:e.RG32UI,format:e.RG_INTEGER,type:e.UNSIGNED_INT,generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST,wrapS:e.CLAMP_TO_EDGE,wrapT:e.CLAMP_TO_EDGE,flipY:!1}),this.texture.update()}ensure(e){if(this.maxRows||=this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE),!this.maxRows)return!1;let t=Math.ceil(e/w);if(t<=this.rows)return!1;let n=this.rows;for(;n<t;)n*=2;return n>this.maxRows&&(n=this.maxRows,this.warned||(this.warned=!0,console.warn(`voxel records past ${n*w}; the record texture is full`)),n<=this.rows)?!1:(this.rows=n,this.capacity=n*w,this.texture.height=n,this.texture.needsUpdate=!0,this.reallocations++,!0)}begin(){let e=this.gl;this.texture.update(0),e.renderer.activeTexture(0),e.bindTexture(e.TEXTURE_2D,this.texture.texture),e.renderer.state.textureUnits[0]=this.texture.id,e.renderer.state.flipY&&(e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!1),e.renderer.state.flipY=!1)}uploadChunk(e,t,n,r=t*2){if(n===0)return;let i=this.gl,a=Math.ceil(n/w);i.texSubImage2D(i.TEXTURE_2D,0,0,t>>11,w,a,i.RG_INTEGER,i.UNSIGNED_INT,e,r),this.uploadBytes+=a*w*2*4,this.uploadCalls++}},P=class extends f{restore(){super.restore(),this.multi=this.gl.getExtension(`WEBGL_multi_draw`)}constructor(e,t=256){super(e,{}),this.multi=e.getExtension(`WEBGL_multi_draw`),this.firsts=new Int32Array(t),this.vcounts=new Int32Array(t).fill(4),this.instances=new Int32Array(t),this.draws=0}draw({program:e,mode:t=this.gl.TRIANGLES}){if(this.draws===0)return;let n=this.gl;if(this.bindVAO(e),this.multi)this.multi.multiDrawArraysInstancedWEBGL(t,this.firsts,0,this.vcounts,0,this.instances,0,this.draws);else for(let e=0;e<this.draws;e++)n.renderer.drawArraysInstanced(t,this.firsts[e],4,this.instances[e])}};function F(e){return 31-Math.clz32(e&-e)}function I(e){return 31-Math.clz32(e)}function L(e,t,n,r,i){let a=b(n),o=S(n),s=ee(n),c=t*6;e[c]=(r+F(a))*16,e[c+1]=F(s)*16,e[c+2]=(i+F(o))*16,e[c+3]=(r+I(a)+1)*16,e[c+4]=(I(s)+1)*16,e[c+5]=(i+I(o)+1)*16}function R(e,t,n){for(let r=0;r<6;r++){let i=e[r],a=i.x>0?t[n+3]:t[n],o=i.y>0?t[n+4]:t[n+1],s=i.z>0?t[n+5]:t[n+2];if(i.x*a+i.y*o+i.z*s+i.constant<0)return!1}return!0}var z=[[1,0,0],[0,0,0],[0,1,0],[0,0,0],[0,0,1],[0,0,0]],B=[[0,0,1],[0,0,1],[1,0,0],[1,0,0],[1,0,0],[1,0,0]],V=[[0,1,0],[0,1,0],[0,0,1],[0,0,1],[0,1,0],[0,1,0]],H=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],U=[[1,1],[0,1],[0,0],[0,0],[0,1],[1,1]],W=[[-1,-1],[1,-1],[1,1],[1,1],[1,-1],[-1,-1]],G=[[1,0],[0,0],[0,1],[1,1],[0,0],[1,0],[1,1],[0,1],[0,1],[1,1],[1,0],[0,0],[0,0],[1,0],[1,1],[0,1],[0,0],[1,0],[1,1],[0,1],[1,0],[0,0],[0,1],[1,1]],K=e=>e.map(e=>`vec3(${e[0]}.0, ${e[1]}.0, ${e[2]}.0)`).join(`, `),q=e=>e.map(e=>`vec2(${e[0]}.0, ${e[1]}.0)`).join(`, `);function J(e){return s+`
precision highp usampler2D;

uniform usampler2D uRecords; // one texel = one 8-byte quad record
uniform int uWaterPass; // 0 = opaque/depth, 1 = water, 2 = debug outlines

out float vAO;
out vec2 vTileUv;
flat out float vTileRows;
out float vTileLayer;
out vec3 vNormal;
out vec3 vWorld;
flat out vec3 vWaterFlow;

const float aoLevels[4] = float[4](${M.map(e=>e.toFixed(4)).join(`, `)});
const vec3 faceBase[6] = vec3[6](${K(z)});
const vec3 faceDu[6] = vec3[6](${K(B)});
const vec3 faceDv[6] = vec3[6](${K(V)});
const vec3 faceN[6] = vec3[6](${K(H)});
const vec2 uvA[6] = vec2[6](${q(U)});
const vec2 uvB[6] = vec2[6](${q(W)});
const vec2 cornerQ[24] = vec2[24](${q(G)});
// how the four vertices walk the corner ring — see voxelVS. The strip's 0,1,3,2
// draws (0,1,3) then (3,1,2), which is the same two triangles and the same
// winding the indexed cube had.
const int vertCorner[4] = int[4](${e.join(`, `)});

void main() {
    int vid = gl_VertexID;
    int inst = gl_InstanceID;
    // vid runs 4*base .. 4*base+3 for the chunk being drawn (see the header),
    // so the high bits carry this sub-draw's record base and the low two the
    // corner. Both built-ins are read once, right here, and never inside a
    // function — that is an ANGLE/D3D11 crash on Firefox, not a style rule.
    int idx = (vid >> 2) + inst;
    uvec2 rec = texelFetch(uRecords, ivec2(idx & ${w-1}, idx >> 11), 0).xy;
    uint w0 = rec.x;
    uint w1 = rec.y;
    bool water = (w0 & (1u << 30u)) != 0u;
    if (water && uWaterPass == 0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    int face = int((w0 >> 27u) & 7u);
    int corner = vertCorner[vid & 3];
    vec2 q = cornerQ[face * 4 + corner];
    vec2 size = vec2(float((w1 & 15u) + 1u), float(((w1 >> 4u) & 15u) + 1u));

    vec3 cell = vec3(float(w0 & 1023u), float((w0 >> 20u) & 127u), float((w0 >> 10u) & 1023u));
    vec3 wpos = cell + faceBase[face] + faceDu[face] * (q.x * size.x) + faceDv[face] * (q.y * size.y);

    if (water && (face == 2 || (face != 3 && q.y == 1.0))) {
        float height = float(((w1 >> uint(16 + corner * 4)) & 15u) + 1u) / 16.0;
        wpos.y -= 1.0 - height;
    }

    vAO = water ? 1.0 : aoLevels[int(((w1 >> 16u) >> uint(corner * 2)) & 3u)];
    vTileUv = (uvA[face] + uvB[face] * q) * size;
    vTileRows = size.y;
    // Clip the tile with the surface instead of squeezing a whole tile into
    // each shallow side. Mapping actual Y also keeps stacked waterfall rows
    // aligned, including the lowered top row and greedily merged full sides.
    if (water && face != 2 && face != 3) vTileUv.y = size.y - (wpos.y - cell.y);
    vTileLayer = float((w1 >> 8u) & 255u);
    vNormal = faceN[face]; // voxels are axis-aligned and never rotated
    vWorld = wpos;
    vWaterFlow = vec3(0.0);
    if (water && face == 2) {
        // Corner heights in 1/16-block steps:
        // 0:(x,z+1), 1:(x+1,z+1), 2:(x+1,z), 3:(x,z)
        float h0 = float(((w1 >> 16u) & 15u) + 1u);
        float h1 = float(((w1 >> 20u) & 15u) + 1u);
        float h2 = float(((w1 >> 24u) & 15u) + 1u);
        float h3 = float(((w1 >> 28u) & 15u) + 1u);
        // Downhill XZ slope (positive toward the lower side).
        vec2 slope = vec2((h0 + h3) - (h1 + h2), (h2 + h3) - (h0 + h1)) * (0.5 / 16.0);
        float slopeLen = length(slope);
        if (slopeLen > 0.001) {
            // Snap to 8-way directions (cardinals + 45 deg diagonals) so streams
            // and crater rims tile seamlessly across neighboring sloped cells
            // and align pixel-for-pixel with vertical waterfall edges.
            vec2 a = abs(slope);
            vec2 qdir = vec2(
                a.x > a.y * 0.41421356 ? sign(slope.x) : 0.0,
                a.y > a.x * 0.41421356 ? sign(slope.y) : 0.0
            );
            vWaterFlow = vec3(normalize(qdir), slopeLen);
        }
    }

    gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.0);
}
`}var Y=J([0,1,3,2]),X=y.indexOf(`glass`),Z=y.indexOf(`glass_blue`),ne=y.indexOf(`glass_teal`),re=y.indexOf(`glass_bronze`),ie=y.indexOf(`ice`);function Q(e,t=!1){return o+l+(t?`#define SHADOW_PIXEL_FILTER
`:``)+c+m+`
${t?a+`
uniform bool uWaterSurfacePass;
`:``}
${t?`// Smooth 3D value noise returning analytical (d/dx, d/dy) gradient so sun/moon
// glints gently undulate in place without glitter or noisy micro-ripples.
float waterHash3(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}
vec2 waterNoiseGrad3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = p - i;
    vec3 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f.xy * (1.0 - f.xy);
    float n000 = waterHash3(i);
    float n100 = waterHash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = waterHash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = waterHash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = waterHash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = waterHash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = waterHash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = waterHash3(i + vec3(1.0, 1.0, 1.0));
    float a = mix(n000, n001, u.z);
    float b = mix(n100, n101, u.z);
    float c = mix(n010, n011, u.z);
    float d = mix(n110, n111, u.z);
    return du * vec2(
        (b - a) + (a - b - c + d) * u.y,
        (c - a) + (a - b - c + d) * u.x
    );
}
float waterCover(vec3 V, vec3 geomN) {
    float fresnel = pow(1.0 - abs(dot(V, geomN)), 3.0);
    return mix(0.30, 0.54, fresnel);
}
// Translucent voxel water lighting: flat tops match diffuseLightAOSh, while
// vertical waterfall sides transmit overhead sunlight so cliff drops stay a
// crisp, luminous blocky step instead of turning dark navy.
vec3 waterDiffuseLight(vec3 n, vec3 wpos, float aoLin, out float outSh) {
    vec3 nn = normalize(n);
    if (uBackroomsLighting > 0.5 || inTrainInterior(nn, wpos)) {
        return diffuseLightAOSh(nn, wpos, aoLin, outSh);
    }
    float sh = sunShadow(wpos, nn);
    outSh = sh;
    float upness = clamp(nn.y, 0.0, 1.0);
    float hemi = nn.y < -0.5 ? smoothstep(-0.85, 0.75, nn.y) : mix(0.78, 1.0, upness);
    vec3 ambient = mix(uGroundAmbient, uAmbient, hemi);
    float topNdl = max(-uSunDir.y, 0.0);
    float faceNdl = max(dot(nn, -uSunDir), 0.0);
    float topSun = topNdl > 0.0 ? pow(topNdl, 0.58) * 1.06 : 0.0;
    float faceSun = faceNdl > 0.0 ? pow(faceNdl, 0.58) : 0.0;
    float sideSun = topSun * 0.62 + faceSun * 0.16;
    float sunTerm = nn.y < -0.5 ? (topSun * 0.55) : mix(sideSun, topSun, upness);
    float fillAmt = mix(0.24, max(dot(nn, -uFillDir), 0.0), upness);
    vec3 lit = ambient + uFillColor * fillAmt + winterLight(nn, wpos) + blastLight(nn, wpos);
    if (sunTerm > 0.0) lit += uSunColor * sunTerm * sh;
    return lit;
}`:``}
in float vAO;
in vec2 vTileUv;
in float vTileLayer;
in vec3 vNormal;
in vec3 vWorld;
${t?`flat in vec3 vWaterFlow;`:``}

uniform sampler2DArray uAtlas;
${t?``:`uniform highp sampler2DArray uGrassSide;
flat in float vTileRows;`}
uniform vec3 cameraPosition;
out vec4 fragColor;

void main() {
    vec2 baseUv = vTileUv;
    vec2 uv = baseUv;
    vec2 dx = dFdx(uv), dy = dFdy(uv);
${t?`    // Compute world derivatives unconditionally (before any branch or
    // discard) for both shadow pixel filtering and sloped-water UV gradients.
    vec3 dWx = dFdx(vWorld);
    vec3 dWy = dFdy(vWorld);
#ifdef SHADOW_PIXEL_DERIVATIVES
    shadowPixelX = dWx;
    shadowPixelY = dWy;
#endif
    bool pouringSlope = vWaterFlow.z > 0.001;
    bool falling = abs(vNormal.y) <= 0.5 || pouringSlope;
    if (pouringSlope) {
        vec2 dir = vWaterFlow.xy;
        vec2 perp = vec2(dir.y, -dir.x);
        // Project world position into the downhill flow frame and include -y
        // so crests pour pixel-for-pixel seamlessly from sloped lips over
        // vertical waterfall edges.
        baseUv = vec2(dot(vWorld.xz, perp), dot(vWorld.xz, dir) - vWorld.y);
        dx = vec2(dot(dWx.xz, perp), dot(dWx.xz, dir) - dWx.y);
        dy = vec2(dot(dWy.xz, perp), dot(dWy.xz, dir) - dWy.y);
    }
    // Gentle pixel-tile flow: slow drift on calm tops, steady pour on slopes & waterfalls.
    uv = falling
        ? (baseUv + vec2(0.0, -uTime * 0.55))
        : (baseUv + vec2(uTime * 0.09, uTime * 0.04));`:``}
${t?`    vec4 captured = vec4(0.0);
    float reuseWeight = 0.0;
    if (uWaterSurfacePass) {
        float edgeDetail = 1.0;
        if (uWaterReuseColor) {
            captured = texture(uWaterColor, gl_FragCoord.xy / uWaterTargetSize);
            vec3 capturedRgb = captured.rgb / max(captured.a, 0.0001);
            // Before discard: a capture pixel cannot resolve a subpixel shadow
            // edge. Shade only these high-contrast pixels at full resolution.
            vec3 change = fwidth(capturedRgb);
            edgeDetail = smoothstep(0.015, 0.04, max(max(change.r, change.g), change.b));
        }
        bool hasCapture;
        if (!visibleWaterSurface(hasCapture)) discard;
        if (uWaterReuseColor && hasCapture) {
            // Thin silhouettes absent from the capture still shade at full
            // resolution, keeping the geometry's MSAA coverage intact.
            if (captured.a > 0.0) {
                // Reconstruct colour, retaining full-resolution face coverage.
                if (edgeDetail == 0.0) {
                    fragColor = vec4(captured.rgb / captured.a, waterCover(normalize(cameraPosition - vWorld), vNormal));
                    return;
                }
                reuseWeight = 1.0 - edgeDetail;
            }
        }
    }`:``}
    // Snap texel interiors to their centers, blending within one screen pixel
    // of a boundary. At footprints >= one texel this becomes ordinary linear
    // sampling. Keep the continuous gradients for distance mip selection.
    float size = ${16 .toFixed(1)};
    vec2 footprint = (abs(dx) + abs(dy)) * size;
    vec2 filteredUv = texelAA(uv * size, footprint) / size;
${t?`    vec4 tex = textureGrad(uAtlas, vec3(filteredUv, vTileLayer), dx, dy);`:`    int tileId = int(vTileLayer + 0.5);
    vec4 tex;
    if (tileId == ${y.indexOf(`grass_side`)}) {
        // An MSAA pixel center can lie just outside a covered face. Select a
        // row that exists on the quad, then let the sampler clamp every tap.
        float row = clamp(floor(uv.y), 0.0, vTileRows - 1.0);
        tex = textureGrad(uGrassSide, vec3(filteredUv.x, filteredUv.y - row, 0.0), dx, dy);
    } else {
        tex = textureGrad(uAtlas, vec3(filteredUv, vTileLayer), dx, dy);
    }`}
${t?`    // Layer a second crisp pixel-snapped offset of the 16x16 water tile so
    // swells gently interlock in pure pixel art without realistic noise bumps.
    vec2 uv2 = falling
        ? (baseUv + vec2(0.5, -uTime * 0.82))
        : (baseUv * 0.75 + vec2(-uTime * 0.06, uTime * 0.08));
    vec2 fuv2 = texelAA(uv2 * size, footprint) / size;
    vec4 tex2 = textureGrad(uAtlas, vec3(fuv2, vTileLayer), dx, dy);
    tex.rgb = mix(tex.rgb, tex2.rgb, 0.36);
    vec3 toCam = cameraPosition - vWorld;
    float viewDist = length(toCam);
    vec3 V = toCam / max(viewDist, 0.0001);
    float cover = waterCover(V, vNormal);`:e?`    if (tex.a < 0.004) discard;
    float cover = tex.a;`:`    if (textureLod(uAtlas, vec3(filteredUv, vTileLayer), 0.0).a < 0.3) discard;
    float cover = 1.0;`}
    vec3 normal = gl_FrontFacing ? vNormal : -vNormal;
    float aoLin = vAO * vAO;
    float sunSh;
    vec3 irradiance = ${t?`waterDiffuseLight`:`diffuseLightAOSh`}(normal, vWorld, aoLin, sunSh);
${t?``:`    if (tileId >= ${E} && tileId <= ${y.indexOf(`festive_blue`)}) {
        // Light passing through coloured glass dominates reflected light.
        // Keep a little face shading to show the depth of the voxel fittings.
        float emission = tileId == ${O} ? 2.8 : tileId == ${E} ? 1.45
            : tileId == ${D} ? 1.12 : 0.82;
        irradiance = vec3(emission) + irradiance * 0.12;
    }`}
    vec3 color = gammaOut(tex.rgb * irradiance);
${t?`    // Clean stylized voxel water: flat block-aligned faces, rich cerulean-cobalt
    // body tint, crisp 16x16 sunlit crest highlights, soft Fresnel sky sheen,
    // and toned-down sun/moon glints broken up by gentle evolving swells.
    float ndv = clamp(abs(dot(V, normal)), 0.0, 1.0);
    float reflFresnel = 0.06 + 0.36 * pow(1.0 - ndv, 3.0);
    vec3 sunDir = normalize(-uSunDir);
    vec3 glintN = normal;
    if (abs(normal.y) > 0.5) {
        float fade = 1.0 - smoothstep(45.0, 200.0, viewDist);
        vec2 g = waterNoiseGrad3(vec3(vWorld.xz * 0.55, uTime * 0.65)) * (0.045 * fade);
        glintN = normalize(normal + vec3(g.x, 0.0, g.y));
    }
    vec3 H = normalize(V + sunDir);
    float ndh = max(dot(glintN, H), 0.0);
    float glintFace = mix(0.35, 1.0, abs(normal.y));
    if (uDaySky > 0.5) {
        color *= mix(vec3(0.48, 0.68, 1.02), vec3(0.56, 0.78, 1.06), sunSh);
        // Subtle pixel-art sunlit crest shimmer straight from the 16x16 water tile.
        float crest = smoothstep(0.42, 0.62, tex.b);
        float crestLit = falling ? mix(0.35, 1.0, sunSh) : sunSh;
        color += vec3(0.10, 0.14, 0.18) * crest * crestLit;
        vec3 R = reflect(-V, normal);
        R.y = clamp(abs(R.y) * 0.75 + 0.28, 0.0, 1.0);
        vec3 skyRefl = sampleDaySky(normalize(R), sunDir) * vec3(0.84, 0.90, 0.99);
        color = mix(color, skyRefl, reflFresnel * mix(0.20, 0.42, sunSh));
        // Toned-down sun shimmer: gentle golden glints tied softly to pixel crests.
        float glint = (pow(ndh, 48.0) * 0.24 + pow(ndh, 14.0) * 0.05) * mix(0.82, 1.18, crest);
        color += vec3(1.0, 0.97, 0.90) * glint * glintFace * sunSh;
    } else if (uBackroomsLighting < 0.5) {
        // Moonlit sheen and crisp silver glint at night (midnight-blue on city/winter nights).
        vec3 nightSheen = uWinterNight ? vec3(0.14, 0.19, 0.34) : vec3(0.16, 0.14, 0.28);
        color = mix(color, nightSheen, reflFresnel * 0.42);
        color += vec3(0.78, 0.85, 1.0) * pow(ndh, 48.0) * 0.18 * glintFace * sunSh;
    }`:`    color *= voxelContactAO(aoLin);
    // Subtle Fresnel sky reflection & sun specular sheen on curtain glass,
    // clear window frames, and ice. Reflections sample rich mid-sky and stay
    // gated in cast shadows/recessed AO so skyscrapers retain deep cobalt depth.
    bool isCurtainGlass = tileId == ${Z} || tileId == ${ne} || tileId == ${re};
    bool isCrystal = tileId == ${X} || tileId == ${ie};
    if ((isCurtainGlass || isCrystal) && uDaySky > 0.5 && !inTrainInterior(normal, vWorld)) {
        vec3 V = normalize(cameraPosition - vWorld);
        float ndv = max(dot(normal, V), 0.0);
        float fresnel = (isCurtainGlass ? 0.06 : 0.03) + (isCurtainGlass ? 0.28 : 0.18) * pow(1.0 - ndv, 3.2);
        vec3 reflN = normal;
        if (isCurtainGlass && abs(normal.y) < 0.5) {
            float paneWave = sin(floor(vWorld.y * 0.25) * 1.7 + floor((vWorld.x + vWorld.z) * 0.5) * 0.9);
            reflN = normalize(normal + vec3(0.0, 0.055 * paneWave, 0.0));
        }
        vec3 R = reflect(-V, reflN);
        if (abs(normal.y) < 0.5) {
            // Avoid clamping downward overview reflections onto pale horizon white.
            R.y = clamp(abs(R.y) * 0.65 + 0.30, 0.0, 1.0);
            R = normalize(R);
        }
        vec3 sunDir = normalize(-uSunDir);
        vec3 skyRefl = sampleDaySky(R, sunDir);
        if (isCurtainGlass) {
            skyRefl = mix(skyRefl, skyRefl * (color * 1.45 + 0.30), 0.32);
        }
        float reflWeight = fresnel * mix(0.18, 1.0, aoLin) * mix(0.42, 1.0, sunSh);
        color = mix(color, skyRefl, reflWeight);
        if (sunSh > 0.0) {
            vec3 H = normalize(V + sunDir);
            float specPow = isCurtainGlass ? 56.0 : 40.0;
            float spec = pow(max(dot(reflN, H), 0.0), specPow);
            float specAmt = (isCurtainGlass ? 0.28 : 0.22) * spec * sunSh * mix(0.35, 1.0, aoLin);
            color += vec3(1.0, 0.96, 0.88) * specAmt;
        }
    }`}
    fragColor = colorGrade(vec4(color, cover));
${t?`    if (uWaterSurfacePass) {
        fragColor.rgb = mix(fragColor.rgb, captured.rgb / max(captured.a, 0.0001), reuseWeight);
    } else {
        fragColor.rgb *= fragColor.a; // filter safely beside empty capture pixels
    }`:``}
}
`}function $(e){let{gl:t,program:n}=e,r=t.SAMPLE_ALPHA_TO_COVERAGE;e.onBeforeRender(({mesh:e})=>{e.program===n&&t.renderer.enable(r)}),e.onAfterRender(()=>t.renderer.disable(r))}var ae=class{constructor(r,i,a){this.gfx=r,this.gl=r.gl,this.geometry=new P(this.gl,h*6),this.records=new N(this.gl,T),this.tileArrayTexture=i,this.waterChunks=new Map,this.waterBase=new Int32Array(256),this.waterCount=new Int32Array(256),this.waterCapacity=new Int32Array(256),this.waterDirty=new Uint8Array(256),this.waterBounds=new Float32Array(1536),this.waterWords=new Uint32Array(w*2),this.waterRecords=null,this.waterGeometry=null,this.waterMesh=null,this.waterPass=r.waterPass=new t(r),this.base=new Int32Array(256),this.count=new Int32Array(256),this.clipped=new Uint8Array(256),this.bounds=new Float32Array(1536),this.visible=new Uint8Array(256),this.shadowBase=new Int32Array(h),this.shadowCount=new Int32Array(h),this.shadowBounds=new Float32Array(h*6),this.shadowGroupDirty=new Uint8Array(h),this.faceCounts=new Int32Array(h*6),this.groupVisible=new Uint8Array(h),this.cameraGroupOrder=new n(h),this.sortTerrain=new URLSearchParams(globalThis.location?.search??``).get(`terrainSort`)!==`0`,this.mutationStats={updates:0,milliseconds:0},this.drawnQuads=0,this.totalQuads=0;let o=this.gl,s=o.getParameter(o.SAMPLES)>0,c=r.makeProgram({vertex:Y,fragment:Q(s),uniforms:{uAtlas:{value:i},uGrassSide:{value:a},uRecords:{value:this.records.texture},uWaterPass:{value:0}}});this.mesh=new e(this.gl,{geometry:this.geometry,program:c,mode:this.gl.TRIANGLE_STRIP,frustumCulled:!1}),this.mesh.visible=!1,this.mesh.setParent(r.scene),s&&$(this.mesh),this.depthProgram=r.makeDepthProgram(Y,u,{uRecords:{value:this.records.texture},uWaterPass:{value:0}}),r.shadows&&r.shadows.attachWorld(this),r.on(`cull`,e=>this.cull(e))}setWinterLights(e,t=!1){this.winterLights?.dispose(),this.winterLights=e?new te(this.gfx,t):null}update(e,t,n,r,i=!1,a,o){let s=performance.now(),c=this.records.ensure(n)||i,l=this.records.capacity;this.totalQuads=t;let u=!1,d=!1,f=!1,p=!1;for(let t=0;t<256;t++){let n=t*4,i=r[n+0],a=r[n+1],o=r[n+2],s=o>=l?0:Math.min(i,l-o);s>0&&(c||r[n+3])&&(d||=(this.records.begin(),!0),this.records.uploadChunk(e,o,s)),(c||r[n+3])&&(this.winterLights?.updateChunk(t,e,o,s)&&(u=!0),this.cacheWater(t,e,o,s)&&(f=!0),(this.clipped[t]||s<i)&&(p=!0)),this.clipped[t]=+(s<i),this.base[t]=o,this.count[t]=s,i!==0&&L(this.bounds,t,a,t%16*4,(t/16|0)*4)}this.shadowGroupDirty.fill(0);for(let e=0;e<h;e++){let t=e%32,n=e/32|0,i=(t/2|0)+(n/2|0)*16;if(!c&&!r[i*4+3])continue;let o=e*9,s=a[o+2],u=a[o+0];this.shadowBase[e]=s;let d=s,f=0;for(let t of C){let n=a[o+3+t],r=Math.max(0,Math.min(n,l-d));this.faceCounts[e*6+t]=r,f+=r,d+=n}this.shadowCount[e]=f,this.shadowGroupDirty[e]=1,u&&L(this.shadowBounds,e,a[o+1],t*2,n*2)}this.gfx.shadows?.worldChanged(o,i||p),u&&this.winterLights.rebuild(),(f||i)&&this.uploadWater(i),this.mutationStats.updates++,this.mutationStats.milliseconds+=performance.now()-s}cacheWater(e,t,n,r){let i=this.waterChunks.get(e),a=(n+r)*2,o=0,s=!0;for(let e=n*2;e<a;e+=2)t[e]&1<<30&&(i&&t[e]===i[o]&&t[e+1]===i[o+1]||(s=!1),o+=2);if(s&&o===(i?.length??0))return!1;if(this.waterDirty[e]=1,this.waterCount[e]=o/2,!o)return this.waterChunks.delete(e),!0;let c=new Uint32Array(o),l=this.waterBounds,u=e*6;l[u]=l[u+1]=l[u+2]=1/0,l[u+3]=l[u+4]=l[u+5]=-1/0;let d=0;for(let e=n*2;e<a;e+=2){let n=t[e];if(!(n&1<<30))continue;let r=t[e+1],i=n>>>27&7;c[d++]=n,c[d++]=r;let a=n&1023,o=n>>>20&127,s=n>>>10&1023,f=(r&15)+1,p=(r>>>4&15)+1,m=B[i],h=V[i];l[u]=Math.min(l[u],a),l[u+1]=Math.min(l[u+1],o),l[u+2]=Math.min(l[u+2],s),l[u+3]=Math.max(l[u+3],a+Math.max(1,m[0]*f+h[0]*p)),l[u+4]=Math.max(l[u+4],o+Math.max(1,m[1]*f+h[1]*p)),l[u+5]=Math.max(l[u+5],s+Math.max(1,m[2]*f+h[2]*p))}return this.waterChunks.set(e,c),!0}ensureWater(){if(this.waterMesh)return;let t=this.gl,n=this.gfx;this.waterRecords=new N(t,w),this.waterGeometry=new P(t),this.waterMesh=new e(t,{geometry:this.waterGeometry,program:n.makeProgram({vertex:Y,fragment:Q(!1,!0),uniforms:{uRecords:{value:this.waterRecords.texture},uWaterPass:{value:1},uAtlas:{value:this.tileArrayTexture},uWaterAbsorption:{value:!1},uWaterSurfacePass:{value:!0},...this.waterPass.effectUniforms},transparent:!0,depthWrite:!1,cullFace:!1}),mode:t.TRIANGLE_STRIP,frustumCulled:!1}),this.waterMesh.visible=!1,this.waterMesh.setParent(n.scene),this.waterPass.attach(this.waterMesh,new e(t,{geometry:this.waterGeometry,mode:t.TRIANGLE_STRIP,frustumCulled:!1,program:n.makeProgram({vertex:Y,fragment:d,lit:!1,cullFace:!1,depthFunc:t.GEQUAL,uniforms:{uRecords:{value:this.waterRecords.texture},uWaterPass:{value:1}}})}))}uploadWater(e=!1){if(!this.waterChunks.size&&!this.waterMesh){this.waterDirty.fill(0);return}this.ensureWater();let t=!1;for(let[e,n]of this.waterChunks)n.length/2>this.waterCapacity[e]&&(t=!0);if(t){let e=0;for(let t=0;t<256;t++){this.waterBase[t]=e;let n=(this.waterChunks.get(t)?.length??0)/2;this.waterCapacity[t]=x(n),e+=this.waterCapacity[t]}}let n=this.waterBase[255]+this.waterCapacity[255],r=this.waterRecords.ensure(n)||t||e,i=!1;for(let[e,t]of this.waterChunks){let n=this.waterBase[e],a=Math.max(0,Math.min(t.length/2,this.waterRecords.capacity-n));if(this.waterCount[e]=a,!a||!r&&!this.waterDirty[e])continue;let o=Math.ceil(a/w)*w*2;this.waterWords.length<o&&(this.waterWords=new Uint32Array(o)),this.waterWords.set(a*2===t.length?t:t.subarray(0,a*2)),i||=(this.waterRecords.begin(),!0),this.waterRecords.uploadChunk(this.waterWords,n,a,0)}this.waterDirty.fill(0)}waterHeight(e,t,n){let r=Math.floor(e/64)+Math.floor(n/64)*16,i=this.waterChunks.get(r);if(!i)return 1;for(let r=0;r<i.length;r+=2){let a=i[r],o=i[r+1];if((a>>>27&7)!=2||(a>>>20&127)!==t)continue;let s=a&1023,c=a>>>10&1023,l=(o&15)+1,u=(o>>>4&15)+1;if(e<s||e>=s+l||n<c||n>=c+u)continue;let d=(e-s)/l,f=(n-c)/u,p=(o>>>16&15)+1,m=(o>>>20&15)+1,h=(o>>>24&15)+1,g=(o>>>28&15)+1;return(d>=f?g+(h-g)*d+(m-h)*f:g+(m-p)*d+(p-g)*f)/16}return 1}drawShadow(e,t,n,r){let i=this.geometry,a=this.mesh,o=i.firsts,s=i.instances,c=i.draws;i.firsts=t,i.instances=n,i.draws=r;let l=a.program;a.program=this.depthProgram,a.draw({camera:e}),a.program=l,i.firsts=o,i.instances=s,i.draws=c}cull(e){e.updateFrustum();let t=e.frustum,n=e.worldMatrix,a=this.geometry,o=0,s=0;this.visible.fill(0),this.groupVisible.fill(0);let c=this.cameraGroupOrder;c.reset(e,this.sortTerrain);for(let e=0;e<256;e++){if(!this.count[e]||!R(t,this.bounds,e*6))continue;let n=e%16*2,r=(e/16|0)*2;for(let e=0;e<2;e++)for(let i=0;i<2;i++){let a=n+i+(r+e)*32;this.shadowCount[a]&&R(t,this.shadowBounds,a*6)&&c.add(a,this.shadowBounds)}}c.finish();for(let e=0;e<c.count;e++){let t=c.groups[e],l=i(this.shadowBounds,t*6,n[12],n[13],n[14]),u=this.shadowBase[t],d=0;for(let e of C){let n=this.faceCounts[t*6+e];l&1<<e&&(o=r(a.firsts,a.instances,o,u,n),d+=n),u+=n}if(d){this.groupVisible[t]=1;let e=Math.floor(t%32/2)+Math.floor(t/32/2)*16;this.visible[e]=1}s+=d}if(a.draws=o,this.drawnQuads=s,this.mesh.visible=o>0,!this.waterMesh){this.waterPass.active=!1;return}let l=this.waterGeometry,u=0;for(let e=0;e<256;e++)this.waterCount[e]&&R(t,this.waterBounds,e*6)&&(l.firsts[u]=this.waterBase[e]*4,l.instances[u++]=this.waterCount[e]);l.draws=u,this.waterMesh.visible=this.waterPass.trigger.visible=this.waterPass.active=u>0}};export{Q as i,ae as n,$ as r,M as t};