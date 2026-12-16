import{t as e}from"./grab-outline-D5txKwjA.js";import{n as t,t as n}from"./cuboid-DG7-Hjwd.js";import{D as r,a as i,c as a,h as o,l as s}from"./renderer-BrN04bX0.js";import{n as c}from"./cubemesh-BCF7rDeH.js";import{c as l,n as u,r as d}from"./blocks-C0yoo4rK.js";import{n as f}from"./blast-types-nxYPEZ-w.js";import{f as p,h as m,m as h,p as g}from"./world-DT_1NXa4.js";import{x as _}from"./world.proto-CPOZIhm5.js";import{a as v,n as y,t as b}from"./physics.proto-ChXqNqLx.js";var x=.4;function S(e=!1){return o+`
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 iPrev1; in vec4 iPrev2;
in vec4 iCur1; in vec4 iCur2; in vec4 iCur3;
in vec4 iPrev4; in vec4 iCur4;
out float vContact;
uniform float uAlpha;
${e?`
uniform float uOutlineToken;
uniform vec3 cameraPosition;
out float vOutlineHeight;
flat out vec3 vOutlineLocalEye;
out vec3 vOutlineLocalPosition;
`:``}
out vec2 vUv;
flat out float vLayer;
out vec3 vNormal;
out vec3 vWorld;
vec3 turn(vec4 q, vec3 v) { return v + 2.0*cross(q.xyz, cross(q.xyz,v)+q.w*v); }
void main() {
  vec4 p = iPrev1, c = iCur1;
  vec4 pq = iPrev2, cq = iCur2;
  vec4 tiles = iCur3;
${e?`  if (c.w != uOutlineToken) { gl_Position = vec4(0.0); return; }`:``}
  // Shortest-arc normalized quaternion interpolation, including shadow passes.
  if (dot(pq,cq)<0.0) pq = -pq;
  vec4 q = normalize(mix(pq,cq,uAlpha));
  // Position signs map every face-local vertex to its shared geometric corner.
  int corner = (position.x > 0.0 ? 1 : 0) + (position.y > 0.0 ? 2 : 0) + (position.z > 0.0 ? 4 : 0);
  int shift = (corner & 1) * 8;
  float prevAO = float((int(iPrev4[corner >> 1]) >> shift) & 255) / 255.0;
  float curAO = float((int(iCur4[corner >> 1]) >> shift) & 255) / 255.0;
  vContact = mix(prevAO,curAO,uAlpha);
  int face = gl_VertexID >> 2;
  int tile = int(face == 2 ? tiles.x : face == 3 ? tiles.z : tiles.y);
  // Full face-local UVs match an unmerged terrain quad. Array layers isolate
  // neighbouring materials, so no atlas inset may squeeze the edge texels.
  vUv = uv;
  vLayer = float(tile);
  vec3 centre = mix(p.xyz,c.xyz,uAlpha);
  vec3 local = ${e?`position * 1.06`:`position`};
  vWorld = turn(q,local)+centre;
  vNormal = turn(q,normal);
${e?`
  vOutlineHeight = position.y + 0.5;
  vOutlineLocalEye = turn(vec4(-q.xyz,q.w),cameraPosition-centre);
  vOutlineLocalPosition = local;
`:``}
  gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.0);
}
`}var C=S();function w(e){return i+s+`
in vec2 vUv; in vec3 vNormal; in vec3 vWorld;
in float vContact;
uniform float uContactStrength;
flat in float vLayer;
uniform sampler2DArray uAtlas;
out vec4 fragColor;
void main() {
  // Match chunk rendering (voxelgpu.js): preserve continuous gradients for
  // mip selection, snapping interiors and smoothing one screen pixel at edges.
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec2 pixel = vUv * ${16 .toFixed(1)};
  vec2 footprint = clamp((abs(dx) + abs(dy)) * ${16 .toFixed(1)}, vec2(0.00001), vec2(1.0));
  vec2 boundary = floor(pixel + 0.5);
  vec2 filteredUv = (boundary + clamp((pixel - boundary) / footprint, -0.5, 0.5)) / ${16 .toFixed(1)};
  vec3 t = vec3(filteredUv, vLayer);
  vec4 texel = textureGrad(uAtlas, t, dx, dy);
${e?`  if (texel.a < 0.004) discard;
  float cover = texel.a;`:`  if (textureLod(uAtlas, t, 0.0).a < 0.3) discard;
  float cover = 1.0;`}
  fragColor = colorGrade(vec4(gammaOut(texel.rgb * diffuseLightFree(vNormal,vWorld) * (1.0-uContactStrength*vContact)),cover));
}
`}var T=`#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUv;
flat in float vLayer;
uniform sampler2DArray uAtlas;
out vec4 fragColor;
void main() { if (textureLod(uAtlas,vec3(vUv,vLayer),0.0).a<0.3) discard; fragColor=vec4(1.0); }
`,E=class{constructor(e,t,n){this.gfx=e,this.sim=n,this.epoch=0,this.serial=0,this.targetToken=0,this.targetPosition=new Float64Array(3),this.targetVelocity=new Float64Array(3),this.pickBasis=new Float64Array(9),this.pickPosition=new Float64Array(3),this.grabClients=[],this.holes=null,this.tokens=new Set,this.pendingSpawns=new Map,this.rubbleSpawns=[],this.rubble=new Set,this.rubbleBirthCells=new Map,this.cubeCells=new Set,this.cubeCellsDirty=!1,this.blasts=[],this.pendingBlast=null,this.meshSync=0,this.pendingMesh=0,this.present=new Float32Array(b),this.future=new Float32Array(b),this.presentU32=new Uint32Array(this.present.buffer),this.futureU32=new Uint32Array(this.future.buffer),this.presentHeader=new Uint32Array(this.present.buffer,0,16),this.futureHeader=new Uint32Array(this.future.buffer,0,16),this.cubeRecords=this.present,this.frameMessage={buffer:null,epoch:0},this.frameTransfer=[null],this.ready=!0,this.clock=0,this.count=0,this.live=0,this.stats=null,this.sentAt=0,this.uniforms={uAtlas:{value:t},uAlpha:{value:0},uContactStrength:{value:x}},this.geometry=c(e.gl);let i=e.gl;this.instances=new a(i,this.geometry,[`iCur1`,`iCur2`,`iCur3`,`iCur4`,`iPrev1`,`iPrev2`,`iPrev4`],28,64,!0),i.renderer.registerResource(this);let o=i.getParameter(i.SAMPLES)>0,s=e.makeProgram({vertex:C,fragment:w(o),uniforms:this.uniforms});this.mesh=new r(i,{geometry:this.geometry,program:s,frustumCulled:!1}),this.mesh.castShadow=!0,o&&(this.mesh.onBeforeRender(({mesh:e})=>{e.program===s&&i.renderer.enable(i.SAMPLE_ALPHA_TO_COVERAGE)}),this.mesh.onAfterRender(()=>i.renderer.disable(i.SAMPLE_ALPHA_TO_COVERAGE))),this.mesh.visible=!1,this.mesh.setParent(e.scene),e.addCaster(this.mesh,e.makeDepthProgram(C,T,this.uniforms)),this.outlineUniforms={uAlpha:this.uniforms.uAlpha,uOutlineToken:{value:0}},this.outline=null,this.worker=new Worker(new URL(`physics.worker-CTCY1MRp.js`,import.meta.url).href,{type:`module`}),this.send({tiles:d}),this.worker.onmessage=({data:e})=>{if(this.future=new Float32Array(e.buffer),this.futureU32=new Uint32Array(e.buffer),this.futureHeader=new Uint32Array(e.buffer,0,16),this.ready=!0,e.epoch!==this.epoch)this.future.fill(0,0,16);else{if(this.cubeCellsDirty=!0,e.knock)for(let t of e.knock)this.handleKnock(t);if(e.swallow)for(let t of e.swallow)this.tokens.has(t)&&(this.targetToken===t&&this.target(0,null),this.release(t),this.sim.retireCube(t));for(let e=this.futureHeader[1];e<this.futureHeader[2];e++){let t=16+e*28;this.grabOwner(this.future[t+3])?.physicsPose(this.future,t)}if(e.settle)for(let t of e.settle)this.tokens.has(t.token)&&(t.stand?this.grabOwner(t.token)?.stand(t.token,t.cell):this.canPlace&&!this.canPlace(...t.cell)||this.inActiveHole(...t.cell)?this.send({ack:{token:t.token,accepted:!1}}):this.sim.solidify(p(...t.cell),t.id,t.token))}},n.onPhysics=e=>this.receive(e),n.reserveLooseCubes=({count:e,smallest:t})=>{let r=y-this.tokens.size-(this.pendingBlast?.reserved??0);if(r<t||n.loading)return null;let i=this.serial+1,a=Math.min(e,r);for(let e=0;e<a;e++)this.tokens.add(++this.serial);return{firstToken:i,count:a}},n.onLooseCubes=(e,t)=>{let n=0;for(let e of t){let t=e.firstToken;_(e.runs,(e,n,r,i)=>{for(let a=n;a<n+i;a++){let n=p(e,a,r);this.rubbleBirthCells.set(t++,n),this.cubeCells.add(n)}}),n+=e.count}for(let t=n;t<e.count;t++)this.release(e.firstToken+t);n&&this.sendSynced({looseCubes:t},t.map(e=>e.runs.buffer))}}send(e,t){e.epoch=this.epoch,this.worker.postMessage(e,t)}sendSynced(e,t){let n=++this.meshSync;return this.pendingMesh=n,this.sim.deferMesh(n),e.meshSync=n,this.send(e,t),n}sendGameRules(e){this.send({gameRules:e})}snapshot(e){this.send({snapshot:e},[e])}cells(e,t){let n=e.slice(0,t*2);this.send({cells:n},[n.buffer])}damage(e,t){this.cells(e,t)}stamp(e,t,n,r,i){this.send({stamp:[e,t,n,r,i]})}dropWorld(){this.clear()}clear(){this.epoch++,this.worker.postMessage({reset:this.epoch}),this.tokens.clear(),this.pendingSpawns.clear(),this.rubble.clear(),this.rubbleSpawns.length=0,this.rubbleBirthCells.clear(),this.cubeCells.clear(),this.cubeCellsDirty=!1,this.target(0,null);for(let e of this.grabClients)e.grabs.clear();this.pendingMesh&&this.sim.presentPhysicsMesh(this.pendingMesh),this.pendingMesh=this.meshSync=0,this.blasts.length=0,this.pendingBlast=null,this.present.fill(0,0,16),this.ready&&this.future.fill(0,0,16),this.count=this.live=this.clock=this.targetToken=0,this.mesh.visible=!1,this.outline&&(this.outline.visible=!1),this.geometry.instancedCount=0}reserve(e=!0){if(this.tokens.size+(this.pendingBlast?.reserved??0)>=4096||this.sim.loading)return 0;let t=++this.serial;return this.tokens.add(t),e&&this.pendingSpawns.set(t,{}),t}release(e){this.pendingSpawns.delete(e),this.tokens.delete(e),this.rubble.delete(e),this.rubbleBirthCells.delete(e)}refreshCubeCells(){let e=this.sim.world,t=this.ready?this.future:this.present,n=(this.ready?this.futureHeader:this.presentHeader)[1],r=Math.sqrt(3)/2;this.cubeCells.clear();for(let i=0;i<n;i++){let n=16+i*28;this.rubbleBirthCells.delete(t[n+3]);let a=t[n],o=t[n+1],s=t[n+2];for(let t=Math.floor(o-r);t<o+r;t++)for(let n=Math.floor(s-r);n<s+r;n++)for(let i=Math.floor(a-r);i<a+r;i++)e.inBounds(i,t,n)&&this.cubeCells.add(p(i,t,n))}for(let e of this.rubbleBirthCells.values())this.cubeCells.add(e);this.cubeCellsDirty=!1}inActiveHole(e,t,n){let r=this.holes;if(!r||!r.length)return!1;let i=e+.5,a=t+.5,o=n+.5;for(let e=0;e<r.length;e++){let t=r[e];if(t.swallowed||t.age>=5.5)continue;let n=i-t.x,s=a-t.y,c=o-t.z;if(n*n+s*s+c*c<=t.reach*t.reach)return!0}return!1}canPlaceRubble(e,t,n){let r=this.sim.world;return!r.inBounds(e,t,n)||r.solidAt(e,t,n)||this.canPlace?.(e,t,n)===!1?!1:(this.cubeCellsDirty&&this.refreshCubeCells(),!this.cubeCells.has(p(e,t,n)))}throwRubble(e,t,n,r,i){if(this.rubble.size>=3072||!this.canPlaceRubble(e,t,n)||this.sim.world.solidAt(e,t+1,n))return!1;let a=this.reserve(!1);if(!a)return!1;this.rubble.add(a),this.sim.registerDetachedCube(a,r);let o=p(e,t,n);return this.rubbleBirthCells.set(a,o),this.cubeCells.add(o),this.rubbleSpawns.push(a,r,e+.5,t+.5,n+.5,i),!0}pull(e,t){let n=this.reserve();return n?(this.pendingSpawns.get(n).velocity=t,this.sim.pull(e,n),n):0}spawnReserved(e,t,n=!1){let r=this.pendingSpawns.get(e);r&&(this.pendingSpawns.delete(e),n?this.sendSynced(t):this.send(t),r.launch&&this.launch(e,r.launch))}launch(e,t){let n=this.pendingSpawns.get(e);n?n.launch=t:this.send({launch:{token:e,velocity:t}})}impact(e,t,n,r,i,a,o){if(this.sim.loading)return 0;let s=[e,t,n,r];return i!==f[r]&&s.push(i),a?.length?this.sendSynced({impact:s,cellsToSpawn:a,firstToken:o},[a.buffer]):(this.send({impact:s}),0)}get pendingBlasts(){return this.blasts.length+Number(!!this.pendingBlast)}blast(e,t,n,r,i){this.sim.loading||(this.blasts.push({x:e,y:t,z:n,radius:r,onResolved:i}),this.nextBlast())}nextBlast(){if(this.pendingBlast)return;let e=y-this.tokens.size,t=this.blasts.shift();if(!t)return;let n=this.serial+1;this.serial+=Math.max(1,e),t.reserved=e,t.firstToken=n,this.pendingBlast=t,this.sim.physicsBlast(t.x,t.y,t.z,t.radius,n,e)}finishBlast(e){let t=this.pendingBlast;this.pendingBlast=null,t.onResolved?.(e),this.nextBlast()}receive(e){for(let t of e){if(t.blast){let e=this.pendingBlast;if(t.firstToken!==e?.firstToken)continue;let n=t.cells.length/2;e.reserved=0;for(let e=0;e<n;e++)this.tokens.add(t.firstToken+e);let r=this.impact(Math.fround(e.x),Math.fround(e.y),Math.fround(e.z),u.physics_bomb.id,t.radius,t.cells,t.firstToken);if(r){e.meshSync=r,e.radius=t.radius;continue}this.finishBlast(t.radius);continue}let{token:e}=t;if(this.tokens.has(e)){if(t.pull){let n=this.pendingSpawns.get(e);if(!n)continue;if(!t.id){this.release(e);continue}let r=[g(t.cell)+.5,h(t.cell)+.5,m(t.cell)+.5];this.spawnReserved(e,{spawn:{token:e,id:t.id,cell:t.cell,p:r,v:n.velocity,tiles:d[t.id]}},!0)}else this.send({ack:t}),t.accepted&&this.release(e)}}}grabOwner(e){for(let t=0;t<this.grabClients.length;t++){let n=this.grabClients[t];if(n.grabs.has(e))return n}}handleKnock(e){for(let t=0;t<this.grabClients.length;t++){let n=this.grabClients[t];if(n.snapshot.body===e.body){if(n.knock(e.slot,e.gen,e.token))return;break}}this.send({ack:{token:e.token,accepted:!0}})}ensureOutline(){if(this.outline)return;let t=this.gfx.gl;this.outline=new r(t,{geometry:this.geometry,program:this.gfx.makeProgram({vertex:S(!0),fragment:e(.1),uniforms:this.outlineUniforms,cullFace:t.FRONT,lit:!1}),frustumCulled:!1,renderOrder:1}),this.outline.visible=!1,this.outline.setParent(this.gfx.scene)}syncOutline(){let e=this.count>0&&this.tokens.has(this.outlineUniforms.uOutlineToken.value);e&&this.ensureOutline(),this.outline&&(this.outline.visible=e)}target(e,t,n=0,r=0,i=0){let a=this.targetToken;this.targetToken=e;let o=this.grabOwner(e);a!==e&&(this.grabOwner(a)?.updateOutline(),o?.updateOutline()),this.outlineUniforms.uOutlineToken.value=o?0:e,this.syncOutline(),e&&(this.targetPosition.set(t),this.targetVelocity[0]=n,this.targetVelocity[1]=r,this.targetVelocity[2]=i)}position(e,t){let n=this.present;for(let r=0;r<this.live;r++){let i=16+r*28;if(n[i+3]===e)return this.positionAt(i,t)}return null}positionAt(e,t){let n=this.present,r=e+16,i=this.uniforms.uAlpha.value;return t[0]=n[r]+(n[e]-n[r])*i,t[1]=n[r+1]+(n[e+1]-n[r+1])*i,t[2]=n[r+2]+(n[e+2]-n[r+2])*i,t}pick(e,r,i){let a=0,o=i,s=this.pickBasis,c=this.pickPosition;for(let i=0;i<this.count;i++){let l=16+i*28,u=this.present;if(!this.tokens.has(u[l+3]))continue;n(u,s,l+4),this.positionAt(l,c);let d=e.x-c[0],f=e.y-c[1],p=e.z-c[2],m=t(s,d,f,p,r.x,r.y,r.z,.5,.5);m<=o&&(a=u[l+3],o=m)}return a?{token:a,dist:o}:null}update(e){if(this.rubbleSpawns.length&&(this.send({rubble:this.rubbleSpawns}),this.rubbleSpawns.length=0),this.clock+=e,this.clock>=.03333333333333333&&this.ready){this.clock%=v;let e=this.present;this.present=this.future,this.future=e;let t=this.presentU32;this.presentU32=this.futureU32,this.futureU32=t;let n=this.futureHeader;this.futureHeader=this.presentHeader,this.presentHeader=n,this.count=n[0]===this.epoch?n[1]:0,this.live=n[0]===this.epoch?n[2]:0,this.cubeRecords=this.count?this.present.subarray(16):this.present,this.uploadCubes();for(let e of this.grabClients)e.grabs.size&&e.syncPhysicsSnapshots(!0);if(this.mesh.visible=this.count>0,this.mesh.castShadow&&(this.mesh.shadowDirty=!0),n[0]===this.epoch){let e=n[14];if(this.pendingMesh&&e>=this.pendingMesh){let e=this.pendingMesh;this.pendingMesh=0,this.sim.presentPhysicsMesh(e)}this.pendingBlast?.meshSync&&e>=this.pendingBlast.meshSync&&this.finishBlast(this.pendingBlast.radius)}this.future[3]=v,this.futureHeader[4]=this.targetToken,this.future.set(this.targetPosition,5),this.future.set(this.targetVelocity,11);let r=0;if(this.tokens.size>0)for(let e=0;e<this.grabClients.length;e++)r=this.grabClients[e].packProxies(this.future,this.futureU32,r,624);let i=0,a=this.holes;if(a&&a.length&&this.tokens.size>0){let e=16+r*14;for(let t=0;t<a.length&&i<64;t++){let n=a[t];if(n.swallowed||n.age>=5.5)continue;let r=n.shut??0,o=n.reach*1.35*(1-r*.7),s=n.size??l(n.reach,n.age/5.5)*.9*(1-r*.94),c=r>.85?0:Math.max(1.2,s*.26);this.future[e]=n.x,this.future[e+1]=n.y,this.future[e+2]=n.z,this.future[e+3]=o,this.future[e+4]=c,e+=5,i++}}let o=Math.max(0,Math.min(255,y-this.tokens.size-(this.pendingBlast?.reserved??0)));this.futureHeader[15]=r|o<<16|i<<24,this.ready=!1,this.frameMessage.buffer=this.frameTransfer[0]=this.future.buffer,this.send(this.frameMessage,this.frameTransfer)}this.uniforms.uAlpha.value=Math.min(1,this.clock/v),this.syncOutline(),this.mesh.visible&&this.mesh.castShadow&&(this.mesh.shadowDirty=!0)}uploadCubes(){this.instances.uploadFrom(this.cubeRecords,this.count)}restore(){this.uploadCubes()}};export{E as PhysicsSystem};