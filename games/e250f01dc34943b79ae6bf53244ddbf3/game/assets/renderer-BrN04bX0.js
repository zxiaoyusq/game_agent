import{n as e,r as t,t as n}from"./Texture-QtV49alw.js";import{t as r}from"./Quat-C_SffUsx.js";import{t as i}from"./Program-tBpVtaWp.js";import{h as a,i as o,l as s,o as c,p as l,r as u,u as d}from"./world-DT_1NXa4.js";import{o as f}from"./world.proto-CPOZIhm5.js";import{B as p,Bt as m,Gt as h,Ht as g,I as _,J as v,Rt as y,Ut as b,Wt as x,et as S,zt as C}from"./state-B5jv-Igk.js";import{a as w}from"./particles.proto-DiA0Onj0.js";import{a as T,u as E}from"./signals-core.module-I0WOeZe6.js";import{h as D}from"./blocks-C0yoo4rK.js";import{t as O}from"./recovery-T1yVQHap.js";var k=new e,A=1,j=class{constructor({canvas:e=document.createElement(`canvas`),width:t=300,height:n=150,dpr:r=1,alpha:i=!1,depth:a=!0,stencil:o=!1,antialias:s=!1,premultipliedAlpha:c=!1,preserveDrawingBuffer:l=!1,powerPreference:u=`default`,autoClear:d=!0,webgl:f=2}={}){let p={alpha:i,depth:a,stencil:o,antialias:s,premultipliedAlpha:c,preserveDrawingBuffer:l,powerPreference:u};if(this.dpr=r,this.alpha=i,this.color=!0,this.depth=a,this.stencil=o,this.premultipliedAlpha=c,this.autoClear=d,this.id=A++,this.contextLost=!1,this.contextGeneration=0,this.resources=new Set,this.restoreHandlers=new Set,this.contextListeners=new Map,this.renderList=[],this.compareDrawOrder=(e,t)=>e.program.transparent?t.program.transparent?e.program.depthTest?t.program.depthTest?this.sortTransparent(e,t):-1:t.program.depthTest?1:this.sortUI(e,t):1:t.program.transparent?-1:this.sortOpaque(e,t),e.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),this.contextLost=!0,this.contextGeneration++,this.emitContext(`lost`)}),e.addEventListener(`webglcontextrestored`,()=>this.restoreContext()),this.gl=e.getContext(f===2?`webgl2`:`webgl`,p),this.isWebgl2=f===2&&!!this.gl,!this.gl){let e=Error(`Unable to create WebGL${f===2?`2`:`1`} context`);throw e.code=f===2?`WEBGL2_UNAVAILABLE`:`WEBGL1_UNAVAILABLE`,e}this.gl.renderer=this,this.setSize(t,n),this.resetState(),this.initExtensions()}resetState(){this.state??={};for(let e of Object.keys(this.state))delete this.state[e];this.state.blendFunc={src:this.gl.ONE,dst:this.gl.ZERO},this.state.blendEquation={modeRGB:this.gl.FUNC_ADD},this.state.cullFace=!1,this.state.frontFace=this.gl.CCW,this.state.depthMask=!0,this.state.depthFunc=this.gl.LESS,this.state.premultiplyAlpha=!1,this.state.flipY=!1,this.state.unpackAlignment=4,this.state.framebuffer=null,this.state.viewport={x:0,y:0,width:null,height:null},this.state.textureUnits=[],this.state.activeTextureUnit=0,this.state.boundBuffer=null,this.state.uniformLocations=new Map,this.state.currentProgram=null,this.currentGeometry=null}invalidateState(){let e=this.state.uniformLocations;for(let e of Object.keys(this.state))delete this.state[e];this.state.blendFunc={},this.state.blendEquation={},this.state.viewport={},this.state.textureUnits=[],e.clear(),this.state.uniformLocations=e,this.currentGeometry=null}initExtensions(){this.extensions={},this.isWebgl2?(this.getExtension(`EXT_color_buffer_float`),this.getExtension(`OES_texture_float_linear`)):(this.getExtension(`OES_texture_float`),this.getExtension(`OES_texture_float_linear`),this.getExtension(`OES_texture_half_float`),this.getExtension(`OES_texture_half_float_linear`),this.getExtension(`OES_element_index_uint`),this.getExtension(`OES_standard_derivatives`),this.getExtension(`EXT_sRGB`),this.getExtension(`WEBGL_depth_texture`),this.getExtension(`WEBGL_draw_buffers`)),this.getExtension(`KHR_parallel_shader_compile`),this.getExtension(`WEBGL_compressed_texture_astc`),this.getExtension(`EXT_texture_compression_bptc`),this.getExtension(`WEBGL_compressed_texture_s3tc`),this.getExtension(`WEBGL_compressed_texture_etc1`),this.getExtension(`WEBGL_compressed_texture_pvrtc`),this.getExtension(`WEBKIT_WEBGL_compressed_texture_pvrtc`),this.vertexAttribDivisor=this.getExtension(`ANGLE_instanced_arrays`,`vertexAttribDivisor`,`vertexAttribDivisorANGLE`),this.drawArraysInstanced=this.getExtension(`ANGLE_instanced_arrays`,`drawArraysInstanced`,`drawArraysInstancedANGLE`),this.drawElementsInstanced=this.getExtension(`ANGLE_instanced_arrays`,`drawElementsInstanced`,`drawElementsInstancedANGLE`),this.createVertexArray=this.getExtension(`OES_vertex_array_object`,`createVertexArray`,`createVertexArrayOES`),this.bindVertexArray=this.getExtension(`OES_vertex_array_object`,`bindVertexArray`,`bindVertexArrayOES`),this.deleteVertexArray=this.getExtension(`OES_vertex_array_object`,`deleteVertexArray`,`deleteVertexArrayOES`),this.drawBuffers=this.getExtension(`WEBGL_draw_buffers`,`drawBuffers`,`drawBuffersWEBGL`),this.parameters={},this.parameters.maxTextureUnits=this.gl.getParameter(this.gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS),this.parameters.maxAnisotropy=this.getExtension(`EXT_texture_filter_anisotropic`)?this.gl.getParameter(this.getExtension(`EXT_texture_filter_anisotropic`).MAX_TEXTURE_MAX_ANISOTROPY_EXT):0}registerResource(e){this.resources.add(new WeakRef(e))}onContext(e,t){let n=this.contextListeners.get(e);return n||this.contextListeners.set(e,n=new Set),n.add(t),()=>n.delete(t)}emitContext(e,t){for(let n of this.contextListeners.get(e)||[])n(t)}addRestoreHandler(e){return this.restoreHandlers.add(e),()=>this.restoreHandlers.delete(e)}async waitForPrograms(e=null,t=this.contextGeneration){let n=[];if(e)for(let t of e)t&&t.linkPending&&!t.removed&&n.push(t);else for(let e of this.resources){let t=e.deref();t&&!t.removed&&t.linkPending&&n.push(t)}if(!n.length)return;let r=()=>t===this.contextGeneration&&!this.gl.isContextLost(),i=()=>new Promise(e=>{typeof requestAnimationFrame==`function`?requestAnimationFrame(e):setTimeout(e,16)});if(this.extensions.KHR_parallel_shader_compile)for(;n.length&&r();){for(let e=n.length-1;e>=0;e--){let t=n[e];(t.removed||!t.linkPending||t.isReady())&&n.splice(e,1)}n.length&&r()&&await i()}else{if(await i(),!r())return;for(let e of n){if(!r())return;e.finalizeLink()}}}async restoreContext(){let e=this.contextGeneration;try{if(this.resetState(),this.initExtensions(),this.emitContext(`before-restore`),e!==this.contextGeneration||this.gl.isContextLost())return;for(let t of this.resources){let n=t.deref();if(n&&!n.removed){if(n.restore(),e!==this.contextGeneration||this.gl.isContextLost())return}else this.resources.delete(t)}if(await this.waitForPrograms(null,e),e!==this.contextGeneration||this.gl.isContextLost())return;for(let t of this.restoreHandlers)if(await t(),e!==this.contextGeneration||this.gl.isContextLost())return;if(e!==this.contextGeneration||this.gl.isContextLost())return;this.contextLost=!1,this.emitContext(`restored`)}catch(t){e===this.contextGeneration&&!this.gl.isContextLost()&&this.emitContext(`error`,t)}}setSize(e,t){this.width=e,this.height=t,this.gl.canvas.width=e*this.dpr,this.gl.canvas.height=t*this.dpr,this.gl.canvas.style&&Object.assign(this.gl.canvas.style,{width:e+`px`,height:t+`px`})}setViewport(e,t,n=0,r=0){(this.state.viewport.width!==e||this.state.viewport.height!==t||this.state.viewport.x!==n||this.state.viewport.y!==r)&&(this.state.viewport.width=e,this.state.viewport.height=t,this.state.viewport.x=n,this.state.viewport.y=r,this.gl.viewport(n,r,e,t))}setScissor(e,t,n=0,r=0){this.gl.scissor(n,r,e,t)}enable(e){this.state[e]!==!0&&(this.gl.enable(e),this.state[e]=!0)}disable(e){this.state[e]!==!1&&(this.gl.disable(e),this.state[e]=!1)}setBlendFunc(e,t,n,r){(this.state.blendFunc.src!==e||this.state.blendFunc.dst!==t||this.state.blendFunc.srcAlpha!==n||this.state.blendFunc.dstAlpha!==r)&&(this.state.blendFunc.src=e,this.state.blendFunc.dst=t,this.state.blendFunc.srcAlpha=n,this.state.blendFunc.dstAlpha=r,n===void 0?this.gl.blendFunc(e,t):this.gl.blendFuncSeparate(e,t,n,r))}setBlendEquation(e,t){e||=this.gl.FUNC_ADD,(this.state.blendEquation.modeRGB!==e||this.state.blendEquation.modeAlpha!==t)&&(this.state.blendEquation.modeRGB=e,this.state.blendEquation.modeAlpha=t,t===void 0?this.gl.blendEquation(e):this.gl.blendEquationSeparate(e,t))}setCullFace(e){this.state.cullFace!==e&&(this.state.cullFace=e,this.gl.cullFace(e))}setFrontFace(e){this.state.frontFace!==e&&(this.state.frontFace=e,this.gl.frontFace(e))}setDepthMask(e){this.state.depthMask!==e&&(this.state.depthMask=e,this.gl.depthMask(e))}setDepthFunc(e){this.state.depthFunc!==e&&(this.state.depthFunc=e,this.gl.depthFunc(e))}setStencilMask(e){this.state.stencilMask!==e&&(this.state.stencilMask=e,this.gl.stencilMask(e))}setStencilFunc(e,t,n){(this.state.stencilFunc!==e||this.state.stencilRef!==t||this.state.stencilFuncMask!==n)&&(this.state.stencilFunc=e||this.gl.ALWAYS,this.state.stencilRef=t||0,this.state.stencilFuncMask=n||0,this.gl.stencilFunc(e||this.gl.ALWAYS,t||0,n||0))}setStencilOp(e,t,n){(this.state.stencilFail!==e||this.state.stencilDepthFail!==t||this.state.stencilDepthPass!==n)&&(this.state.stencilFail=e,this.state.stencilDepthFail=t,this.state.stencilDepthPass=n,this.gl.stencilOp(e,t,n))}activeTexture(e){this.state.activeTextureUnit!==e&&(this.state.activeTextureUnit=e,this.gl.activeTexture(this.gl.TEXTURE0+e))}bindFramebuffer({target:e=this.gl.FRAMEBUFFER,buffer:t=null}={}){this.state.framebuffer!==t&&(this.state.framebuffer=t,this.gl.bindFramebuffer(e,t))}getExtension(e,t,n){return t&&this.gl[t]?this.gl[t].bind(this.gl):(this.extensions[e]||(this.extensions[e]=this.gl.getExtension(e)),t?this.extensions[e]?this.extensions[e][n].bind(this.extensions[e]):null:this.extensions[e])}sortOpaque(e,t){return e.renderOrder===t.renderOrder?e.program.id===t.program.id?e.zDepth===t.zDepth?t.id-e.id:e.zDepth-t.zDepth:e.program.id-t.program.id:e.renderOrder-t.renderOrder}sortTransparent(e,t){return e.renderOrder===t.renderOrder?e.zDepth===t.zDepth?t.id-e.id:t.zDepth-e.zDepth:e.renderOrder-t.renderOrder}sortUI(e,t){return e.renderOrder===t.renderOrder?e.program.id===t.program.id?t.id-e.id:e.program.id-t.program.id:e.renderOrder-t.renderOrder}getRenderList({scene:e,camera:t,frustumCull:n,sort:r},i=[]){let a=0;return t&&n&&t.updateFrustum(),e.traverse(e=>{if(!e.visible)return!0;e.draw&&(n&&e.frustumCulled&&t&&!t.frustumIntersectsMesh(e)||(i[a++]=e,r&&(e.zDepth=0,e.renderOrder===0&&e.program.depthTest&&t&&(e.worldMatrix.getTranslation(k),k.applyMatrix4(t.projectionViewMatrix),e.zDepth=k.z))))}),i.length=a,r&&i.sort(this.compareDrawOrder),i}render({scene:e,camera:t,target:n=null,update:r=!0,sort:i=!0,frustumCull:a=!0,clear:o}){if(this.contextLost||this.gl.isContextLost())return;n===null?(this.bindFramebuffer(),this.setViewport(this.width*this.dpr,this.height*this.dpr)):(this.bindFramebuffer(n),this.setViewport(n.width,n.height)),(o||this.autoClear&&o!==!1)&&(this.depth&&(!n||n.depth)&&(this.enable(this.gl.DEPTH_TEST),this.setDepthMask(!0)),(this.stencil||!n||n.stencil)&&(this.enable(this.gl.STENCIL_TEST),this.setStencilMask(255)),this.gl.clear((this.color?this.gl.COLOR_BUFFER_BIT:0)|(this.depth?this.gl.DEPTH_BUFFER_BIT:0)|(this.stencil?this.gl.STENCIL_BUFFER_BIT:0))),r&&e.updateMatrixWorld(),t&&t.updateMatrixWorld();let s=this.renderList??[];this.renderList=null;try{let n=this.getRenderList({scene:e,camera:t,frustumCull:a,sort:i},s);for(let e=0;e<n.length;e++)n[e].draw({camera:t})}finally{s.fill(null),this.renderList=s}}},ee=1e-6;function te(e,t){return e[0]=t[0],e[1]=t[1],e[2]=t[2],e[3]=t[3],e[4]=t[4],e[5]=t[5],e[6]=t[6],e[7]=t[7],e[8]=t[8],e[9]=t[9],e[10]=t[10],e[11]=t[11],e[12]=t[12],e[13]=t[13],e[14]=t[14],e[15]=t[15],e}function ne(e,t,n,r,i,a,o,s,c,l,u,d,f,p,m,h,g){return e[0]=t,e[1]=n,e[2]=r,e[3]=i,e[4]=a,e[5]=o,e[6]=s,e[7]=c,e[8]=l,e[9]=u,e[10]=d,e[11]=f,e[12]=p,e[13]=m,e[14]=h,e[15]=g,e}function re(e){return e[0]=1,e[1]=0,e[2]=0,e[3]=0,e[4]=0,e[5]=1,e[6]=0,e[7]=0,e[8]=0,e[9]=0,e[10]=1,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,e}function ie(e,t){let n=t[0],r=t[1],i=t[2],a=t[3],o=t[4],s=t[5],c=t[6],l=t[7],u=t[8],d=t[9],f=t[10],p=t[11],m=t[12],h=t[13],g=t[14],_=t[15],v=n*s-r*o,y=n*c-i*o,b=n*l-a*o,x=r*c-i*s,S=r*l-a*s,C=i*l-a*c,w=u*h-d*m,T=u*g-f*m,E=u*_-p*m,D=d*g-f*h,O=d*_-p*h,k=f*_-p*g,A=v*k-y*O+b*D+x*E-S*T+C*w;return A?(A=1/A,e[0]=(s*k-c*O+l*D)*A,e[1]=(i*O-r*k-a*D)*A,e[2]=(h*C-g*S+_*x)*A,e[3]=(f*S-d*C-p*x)*A,e[4]=(c*E-o*k-l*T)*A,e[5]=(n*k-i*E+a*T)*A,e[6]=(g*b-m*C-_*y)*A,e[7]=(u*C-f*b+p*y)*A,e[8]=(o*O-s*E+l*w)*A,e[9]=(r*E-n*O-a*w)*A,e[10]=(m*S-h*b+_*v)*A,e[11]=(d*b-u*S-p*v)*A,e[12]=(s*T-o*D-c*w)*A,e[13]=(n*D-r*T+i*w)*A,e[14]=(h*y-m*x-g*v)*A,e[15]=(u*x-d*y+f*v)*A,e):null}function ae(e){let t=e[0],n=e[1],r=e[2],i=e[3],a=e[4],o=e[5],s=e[6],c=e[7],l=e[8],u=e[9],d=e[10],f=e[11],p=e[12],m=e[13],h=e[14],g=e[15],_=t*o-n*a,v=t*s-r*a,y=t*c-i*a,b=n*s-r*o,x=n*c-i*o,S=r*c-i*s,C=l*m-u*p,w=l*h-d*p,T=l*g-f*p,E=u*h-d*m,D=u*g-f*m;return _*(d*g-f*h)-v*D+y*E+b*T-x*w+S*C}function oe(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=t[9],p=t[10],m=t[11],h=t[12],g=t[13],_=t[14],v=t[15],y=n[0],b=n[1],x=n[2],S=n[3];return e[0]=y*r+b*s+x*d+S*h,e[1]=y*i+b*c+x*f+S*g,e[2]=y*a+b*l+x*p+S*_,e[3]=y*o+b*u+x*m+S*v,y=n[4],b=n[5],x=n[6],S=n[7],e[4]=y*r+b*s+x*d+S*h,e[5]=y*i+b*c+x*f+S*g,e[6]=y*a+b*l+x*p+S*_,e[7]=y*o+b*u+x*m+S*v,y=n[8],b=n[9],x=n[10],S=n[11],e[8]=y*r+b*s+x*d+S*h,e[9]=y*i+b*c+x*f+S*g,e[10]=y*a+b*l+x*p+S*_,e[11]=y*o+b*u+x*m+S*v,y=n[12],b=n[13],x=n[14],S=n[15],e[12]=y*r+b*s+x*d+S*h,e[13]=y*i+b*c+x*f+S*g,e[14]=y*a+b*l+x*p+S*_,e[15]=y*o+b*u+x*m+S*v,e}function se(e,t,n){let r=n[0],i=n[1],a=n[2],o,s,c,l,u,d,f,p,m,h,g,_;return t===e?(e[12]=t[0]*r+t[4]*i+t[8]*a+t[12],e[13]=t[1]*r+t[5]*i+t[9]*a+t[13],e[14]=t[2]*r+t[6]*i+t[10]*a+t[14],e[15]=t[3]*r+t[7]*i+t[11]*a+t[15]):(o=t[0],s=t[1],c=t[2],l=t[3],u=t[4],d=t[5],f=t[6],p=t[7],m=t[8],h=t[9],g=t[10],_=t[11],e[0]=o,e[1]=s,e[2]=c,e[3]=l,e[4]=u,e[5]=d,e[6]=f,e[7]=p,e[8]=m,e[9]=h,e[10]=g,e[11]=_,e[12]=o*r+u*i+m*a+t[12],e[13]=s*r+d*i+h*a+t[13],e[14]=c*r+f*i+g*a+t[14],e[15]=l*r+p*i+_*a+t[15]),e}function ce(e,t,n){let r=n[0],i=n[1],a=n[2];return e[0]=t[0]*r,e[1]=t[1]*r,e[2]=t[2]*r,e[3]=t[3]*r,e[4]=t[4]*i,e[5]=t[5]*i,e[6]=t[6]*i,e[7]=t[7]*i,e[8]=t[8]*a,e[9]=t[9]*a,e[10]=t[10]*a,e[11]=t[11]*a,e[12]=t[12],e[13]=t[13],e[14]=t[14],e[15]=t[15],e}function le(e,t,n,r){let i=r[0],a=r[1],o=r[2],s=Math.hypot(i,a,o),c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j;return Math.abs(s)<ee?null:(s=1/s,i*=s,a*=s,o*=s,c=Math.sin(n),l=Math.cos(n),u=1-l,d=t[0],f=t[1],p=t[2],m=t[3],h=t[4],g=t[5],_=t[6],v=t[7],y=t[8],b=t[9],x=t[10],S=t[11],C=i*i*u+l,w=a*i*u+o*c,T=o*i*u-a*c,E=i*a*u-o*c,D=a*a*u+l,O=o*a*u+i*c,k=i*o*u+a*c,A=a*o*u-i*c,j=o*o*u+l,e[0]=d*C+h*w+y*T,e[1]=f*C+g*w+b*T,e[2]=p*C+_*w+x*T,e[3]=m*C+v*w+S*T,e[4]=d*E+h*D+y*O,e[5]=f*E+g*D+b*O,e[6]=p*E+_*D+x*O,e[7]=m*E+v*D+S*O,e[8]=d*k+h*A+y*j,e[9]=f*k+g*A+b*j,e[10]=p*k+_*A+x*j,e[11]=m*k+v*A+S*j,t!==e&&(e[12]=t[12],e[13]=t[13],e[14]=t[14],e[15]=t[15]),e)}function ue(e,t){return e[0]=t[12],e[1]=t[13],e[2]=t[14],e}function de(e,t){let n=t[0],r=t[1],i=t[2],a=t[4],o=t[5],s=t[6],c=t[8],l=t[9],u=t[10];return e[0]=Math.hypot(n,r,i),e[1]=Math.hypot(a,o,s),e[2]=Math.hypot(c,l,u),e}function fe(e){let t=e[0],n=e[1],r=e[2],i=e[4],a=e[5],o=e[6],s=e[8],c=e[9],l=e[10],u=t*t+n*n+r*r,d=i*i+a*a+o*o,f=s*s+c*c+l*l;return Math.sqrt(Math.max(u,d,f))}var pe=(function(){let e=[1,1,1];return function(t,n){let r=e;de(r,n);let i=1/r[0],a=1/r[1],o=1/r[2],s=n[0]*i,c=n[1]*a,l=n[2]*o,u=n[4]*i,d=n[5]*a,f=n[6]*o,p=n[8]*i,m=n[9]*a,h=n[10]*o,g=s+d+h,_=0;return g>0?(_=Math.sqrt(g+1)*2,t[3]=.25*_,t[0]=(f-m)/_,t[1]=(p-l)/_,t[2]=(c-u)/_):s>d&&s>h?(_=Math.sqrt(1+s-d-h)*2,t[3]=(f-m)/_,t[0]=.25*_,t[1]=(c+u)/_,t[2]=(p+l)/_):d>h?(_=Math.sqrt(1+d-s-h)*2,t[3]=(p-l)/_,t[0]=(c+u)/_,t[1]=.25*_,t[2]=(f+m)/_):(_=Math.sqrt(1+h-s-d)*2,t[3]=(c-u)/_,t[0]=(p+l)/_,t[1]=(f+m)/_,t[2]=.25*_),t}})();function me(e,n,r,i){let a=t([e[0],e[1],e[2]]),o=t([e[4],e[5],e[6]]),s=t([e[8],e[9],e[10]]);ae(e)<0&&(a=-a),r[0]=e[12],r[1]=e[13],r[2]=e[14];let c=e.slice(),l=1/a,u=1/o,d=1/s;c[0]*=l,c[1]*=l,c[2]*=l,c[4]*=u,c[5]*=u,c[6]*=u,c[8]*=d,c[9]*=d,c[10]*=d,pe(n,c),i[0]=a,i[1]=o,i[2]=s}function he(e,t,n,r){let i=e,a=t[0],o=t[1],s=t[2],c=t[3],l=a+a,u=o+o,d=s+s,f=a*l,p=a*u,m=a*d,h=o*u,g=o*d,_=s*d,v=c*l,y=c*u,b=c*d,x=r[0],S=r[1],C=r[2];return i[0]=(1-(h+_))*x,i[1]=(p+b)*x,i[2]=(m-y)*x,i[3]=0,i[4]=(p-b)*S,i[5]=(1-(f+_))*S,i[6]=(g+v)*S,i[7]=0,i[8]=(m+y)*C,i[9]=(g-v)*C,i[10]=(1-(f+h))*C,i[11]=0,i[12]=n[0],i[13]=n[1],i[14]=n[2],i[15]=1,i}function ge(e,t){let n=t[0],r=t[1],i=t[2],a=t[3],o=n+n,s=r+r,c=i+i,l=n*o,u=r*o,d=r*s,f=i*o,p=i*s,m=i*c,h=a*o,g=a*s,_=a*c;return e[0]=1-d-m,e[1]=u+_,e[2]=f-g,e[3]=0,e[4]=u-_,e[5]=1-l-m,e[6]=p+h,e[7]=0,e[8]=f+g,e[9]=p-h,e[10]=1-l-d,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,e}function _e(e,t,n,r,i){let a=1/Math.tan(t/2),o=1/(r-i);return e[0]=a/n,e[1]=0,e[2]=0,e[3]=0,e[4]=0,e[5]=a,e[6]=0,e[7]=0,e[8]=0,e[9]=0,e[10]=(i+r)*o,e[11]=-1,e[12]=0,e[13]=0,e[14]=2*i*r*o,e[15]=0,e}function ve(e,t,n,r,i,a,o){let s=1/(t-n),c=1/(r-i),l=1/(a-o);return e[0]=-2*s,e[1]=0,e[2]=0,e[3]=0,e[4]=0,e[5]=-2*c,e[6]=0,e[7]=0,e[8]=0,e[9]=0,e[10]=2*l,e[11]=0,e[12]=(t+n)*s,e[13]=(i+r)*c,e[14]=(o+a)*l,e[15]=1,e}function ye(e,t,n,r){let i=t[0],a=t[1],o=t[2],s=r[0],c=r[1],l=r[2],u=i-n[0],d=a-n[1],f=o-n[2],p=u*u+d*d+f*f;p===0?f=1:(p=1/Math.sqrt(p),u*=p,d*=p,f*=p);let m=c*f-l*d,h=l*u-s*f,g=s*d-c*u;return p=m*m+h*h+g*g,p===0&&(l?s+=1e-6:c?l+=1e-6:c+=1e-6,m=c*f-l*d,h=l*u-s*f,g=s*d-c*u,p=m*m+h*h+g*g),p=1/Math.sqrt(p),m*=p,h*=p,g*=p,e[0]=m,e[1]=h,e[2]=g,e[3]=0,e[4]=d*g-f*h,e[5]=f*m-u*g,e[6]=u*h-d*m,e[7]=0,e[8]=u,e[9]=d,e[10]=f,e[11]=0,e[12]=i,e[13]=a,e[14]=o,e[15]=1,e}function be(e,t,n){return e[0]=t[0]+n[0],e[1]=t[1]+n[1],e[2]=t[2]+n[2],e[3]=t[3]+n[3],e[4]=t[4]+n[4],e[5]=t[5]+n[5],e[6]=t[6]+n[6],e[7]=t[7]+n[7],e[8]=t[8]+n[8],e[9]=t[9]+n[9],e[10]=t[10]+n[10],e[11]=t[11]+n[11],e[12]=t[12]+n[12],e[13]=t[13]+n[13],e[14]=t[14]+n[14],e[15]=t[15]+n[15],e}function xe(e,t,n){return e[0]=t[0]-n[0],e[1]=t[1]-n[1],e[2]=t[2]-n[2],e[3]=t[3]-n[3],e[4]=t[4]-n[4],e[5]=t[5]-n[5],e[6]=t[6]-n[6],e[7]=t[7]-n[7],e[8]=t[8]-n[8],e[9]=t[9]-n[9],e[10]=t[10]-n[10],e[11]=t[11]-n[11],e[12]=t[12]-n[12],e[13]=t[13]-n[13],e[14]=t[14]-n[14],e[15]=t[15]-n[15],e}function Se(e,t,n){return e[0]=t[0]*n,e[1]=t[1]*n,e[2]=t[2]*n,e[3]=t[3]*n,e[4]=t[4]*n,e[5]=t[5]*n,e[6]=t[6]*n,e[7]=t[7]*n,e[8]=t[8]*n,e[9]=t[9]*n,e[10]=t[10]*n,e[11]=t[11]*n,e[12]=t[12]*n,e[13]=t[13]*n,e[14]=t[14]*n,e[15]=t[15]*n,e}var M=class extends Array{constructor(e=1,t=0,n=0,r=0,i=0,a=1,o=0,s=0,c=0,l=0,u=1,d=0,f=0,p=0,m=0,h=1){return super(e,t,n,r,i,a,o,s,c,l,u,d,f,p,m,h),this}get x(){return this[12]}get y(){return this[13]}get z(){return this[14]}get w(){return this[15]}set x(e){this[12]=e}set y(e){this[13]=e}set z(e){this[14]=e}set w(e){this[15]=e}set(e,t,n,r,i,a,o,s,c,l,u,d,f,p,m,h){return e.length?this.copy(e):(ne(this,e,t,n,r,i,a,o,s,c,l,u,d,f,p,m,h),this)}translate(e,t=this){return se(this,t,e),this}rotate(e,t,n=this){return le(this,n,e,t),this}scale(e,t=this){return ce(this,t,typeof e==`number`?[e,e,e]:e),this}add(e,t){return t?be(this,e,t):be(this,this,e),this}sub(e,t){return t?xe(this,e,t):xe(this,this,e),this}multiply(e,t){return e.length?t?oe(this,e,t):oe(this,this,e):Se(this,this,e),this}identity(){return re(this),this}copy(e){return te(this,e),this}fromPerspective({fov:e,aspect:t,near:n,far:r}={}){return _e(this,e,t,n,r),this}fromOrthogonal({left:e,right:t,bottom:n,top:r,near:i,far:a}){return ve(this,e,t,n,r,i,a),this}fromQuaternion(e){return ge(this,e),this}setPosition(e){return this.x=e[0],this.y=e[1],this.z=e[2],this}inverse(e=this){return ie(this,e),this}compose(e,t,n){return he(this,e,t,n),this}decompose(e,t,n){return me(this,e,t,n),this}getRotation(e){return pe(e,this),this}getTranslation(e){return ue(e,this),this}getScaling(e){return de(e,this),this}getMaxScaleOnAxis(){return fe(this)}lookAt(e,t,n){return ye(this,e,t,n),this}determinant(){return ae(this)}fromArray(e,t=0){return this[0]=e[t],this[1]=e[t+1],this[2]=e[t+2],this[3]=e[t+3],this[4]=e[t+4],this[5]=e[t+5],this[6]=e[t+6],this[7]=e[t+7],this[8]=e[t+8],this[9]=e[t+9],this[10]=e[t+10],this[11]=e[t+11],this[12]=e[t+12],this[13]=e[t+13],this[14]=e[t+14],this[15]=e[t+15],this}toArray(e=[],t=0){return e[t]=this[0],e[t+1]=this[1],e[t+2]=this[2],e[t+3]=this[3],e[t+4]=this[4],e[t+5]=this[5],e[t+6]=this[6],e[t+7]=this[7],e[t+8]=this[8],e[t+9]=this[9],e[t+10]=this[10],e[t+11]=this[11],e[t+12]=this[12],e[t+13]=this[13],e[t+14]=this[14],e[t+15]=this[15],e}};function Ce(e,t,n=`YXZ`){return n===`XYZ`?(e[1]=Math.asin(Math.min(Math.max(t[8],-1),1)),Math.abs(t[8])<.99999?(e[0]=Math.atan2(-t[9],t[10]),e[2]=Math.atan2(-t[4],t[0])):(e[0]=Math.atan2(t[6],t[5]),e[2]=0)):n===`YXZ`?(e[0]=Math.asin(-Math.min(Math.max(t[9],-1),1)),Math.abs(t[9])<.99999?(e[1]=Math.atan2(t[8],t[10]),e[2]=Math.atan2(t[1],t[5])):(e[1]=Math.atan2(-t[2],t[0]),e[2]=0)):n===`ZXY`?(e[0]=Math.asin(Math.min(Math.max(t[6],-1),1)),Math.abs(t[6])<.99999?(e[1]=Math.atan2(-t[2],t[10]),e[2]=Math.atan2(-t[4],t[5])):(e[1]=0,e[2]=Math.atan2(t[1],t[0]))):n===`ZYX`?(e[1]=Math.asin(-Math.min(Math.max(t[2],-1),1)),Math.abs(t[2])<.99999?(e[0]=Math.atan2(t[6],t[10]),e[2]=Math.atan2(t[1],t[0])):(e[0]=0,e[2]=Math.atan2(-t[4],t[5]))):n===`YZX`?(e[2]=Math.asin(Math.min(Math.max(t[1],-1),1)),Math.abs(t[1])<.99999?(e[0]=Math.atan2(-t[9],t[5]),e[1]=Math.atan2(-t[2],t[0])):(e[0]=0,e[1]=Math.atan2(t[8],t[10]))):n===`XZY`&&(e[2]=Math.asin(-Math.min(Math.max(t[4],-1),1)),Math.abs(t[4])<.99999?(e[0]=Math.atan2(t[6],t[5]),e[1]=Math.atan2(t[8],t[0])):(e[0]=Math.atan2(-t[9],t[10]),e[1]=0)),e}var we=new M,Te=class extends Array{constructor(e=0,t=e,n=e,r=`YXZ`){super(e,t,n),this.order=r,this.onChange=()=>{},this._target=this;let i=[`0`,`1`,`2`];return new Proxy(this,{set(e,t){let n=Reflect.set(...arguments);return n&&i.includes(t)&&e.onChange(),n}})}get x(){return this[0]}get y(){return this[1]}get z(){return this[2]}set x(e){this._target[0]=e,this.onChange()}set y(e){this._target[1]=e,this.onChange()}set z(e){this._target[2]=e,this.onChange()}set(e,t=e,n=e){return e.length?this.copy(e):(this._target[0]=e,this._target[1]=t,this._target[2]=n,this.onChange(),this)}copy(e){return this._target[0]=e[0],this._target[1]=e[1],this._target[2]=e[2],this.onChange(),this}reorder(e){return this._target.order=e,this.onChange(),this}fromRotationMatrix(e,t=this.order){return Ce(this._target,e,t),this.onChange(),this}fromQuaternion(e,t=this.order,n){return we.fromQuaternion(e),this._target.fromRotationMatrix(we,t),n||this.onChange(),this}fromArray(e,t=0){return this._target[0]=e[t],this._target[1]=e[t+1],this._target[2]=e[t+2],this}toArray(e=[],t=0){return e[t]=this[0],e[t+1]=this[1],e[t+2]=this[2],e}},N=class{constructor(){this.parent=null,this.children=[],this.visible=!0,this.matrix=new M,this.worldMatrix=new M,this.matrixAutoUpdate=!0,this.worldMatrixNeedsUpdate=!1,this.position=new e,this.quaternion=new r,this.scale=new e(1),this.rotation=new Te,this.up=new e(0,1,0),this.rotation._target.onChange=()=>this.quaternion.fromEuler(this.rotation,!0),this.quaternion._target.onChange=()=>this.rotation.fromQuaternion(this.quaternion,void 0,!0)}setParent(e,t=!0){this.parent&&e!==this.parent&&this.parent.removeChild(this,!1),this.parent=e,t&&e&&e.addChild(this,!1)}addChild(e,t=!0){~this.children.indexOf(e)||this.children.push(e),t&&e.setParent(this,!1)}removeChild(e,t=!0){~this.children.indexOf(e)&&this.children.splice(this.children.indexOf(e),1),t&&e.setParent(null,!1)}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.worldMatrixNeedsUpdate||e)&&(this.parent===null?this.worldMatrix.copy(this.matrix):this.worldMatrix.multiply(this.parent.worldMatrix,this.matrix),this.worldMatrixNeedsUpdate=!1,e=!0);for(let t=0,n=this.children.length;t<n;t++)this.children[t].updateMatrixWorld(e)}updateMatrix(){this.matrix.compose(this.quaternion,this.position,this.scale),this.worldMatrixNeedsUpdate=!0}traverse(e){if(!e(this))for(let t=0,n=this.children.length;t<n;t++)this.children[t].traverse(e)}decompose(){this.matrix.decompose(this.quaternion._target,this.position,this.scale),this.rotation.fromQuaternion(this.quaternion)}lookAt(e,t=!1){t?this.matrix.lookAt(this.position,e,this.up):this.matrix.lookAt(e,this.position,this.up),this.matrix.getRotation(this.quaternion._target),this.rotation.fromQuaternion(this.quaternion)}},Ee=new M,De=new e,Oe=new e,P=class extends N{constructor(t,{near:n=.1,far:r=100,fov:i=45,aspect:a=1,left:o,right:s,bottom:c,top:l,zoom:u=1}={}){super(),Object.assign(this,{near:n,far:r,fov:i,aspect:a,left:o,right:s,bottom:c,top:l,zoom:u}),this.projectionMatrix=new M,this.viewMatrix=new M,this.projectionViewMatrix=new M,this.worldPosition=new e,this.type=o||s?`orthographic`:`perspective`,this.type===`orthographic`?this.orthographic():this.perspective()}perspective({near:e=this.near,far:t=this.far,fov:n=this.fov,aspect:r=this.aspect}={}){return Object.assign(this,{near:e,far:t,fov:n,aspect:r}),this.projectionMatrix.fromPerspective({fov:Math.PI/180*n,aspect:r,near:e,far:t}),this.type=`perspective`,this}orthographic({near:e=this.near,far:t=this.far,left:n=this.left||-1,right:r=this.right||1,bottom:i=this.bottom||-1,top:a=this.top||1,zoom:o=this.zoom}={}){return Object.assign(this,{near:e,far:t,left:n,right:r,bottom:i,top:a,zoom:o}),n/=o,r/=o,i/=o,a/=o,this.projectionMatrix.fromOrthogonal({left:n,right:r,bottom:i,top:a,near:e,far:t}),this.type=`orthographic`,this}updateMatrixWorld(){return super.updateMatrixWorld(),this.viewMatrix.inverse(this.worldMatrix),this.worldMatrix.getTranslation(this.worldPosition),this.projectionViewMatrix.multiply(this.projectionMatrix,this.viewMatrix),this}updateProjectionMatrix(){return this.type===`perspective`?this.perspective():this.orthographic()}lookAt(e){return super.lookAt(e,!0),this}project(e){return e.applyMatrix4(this.viewMatrix),e.applyMatrix4(this.projectionMatrix),this}unproject(e){return e.applyMatrix4(Ee.inverse(this.projectionMatrix)),e.applyMatrix4(this.worldMatrix),this}updateFrustum(){this.frustum||=[new e,new e,new e,new e,new e,new e];let t=this.projectionViewMatrix;this.frustum[0].set(t[3]-t[0],t[7]-t[4],t[11]-t[8]).constant=t[15]-t[12],this.frustum[1].set(t[3]+t[0],t[7]+t[4],t[11]+t[8]).constant=t[15]+t[12],this.frustum[2].set(t[3]+t[1],t[7]+t[5],t[11]+t[9]).constant=t[15]+t[13],this.frustum[3].set(t[3]-t[1],t[7]-t[5],t[11]-t[9]).constant=t[15]-t[13],this.frustum[4].set(t[3]-t[2],t[7]-t[6],t[11]-t[10]).constant=t[15]-t[14],this.frustum[5].set(t[3]+t[2],t[7]+t[6],t[11]+t[10]).constant=t[15]+t[14];for(let e=0;e<6;e++){let t=1/this.frustum[e].distance();this.frustum[e].multiply(t),this.frustum[e].constant*=t}}frustumIntersectsMesh(e,t=e.worldMatrix){if(!e.geometry.attributes.position||(e.geometry.bounds&&e.geometry.bounds.radius!==1/0||e.geometry.computeBoundingSphere(),!e.geometry.bounds))return!0;let n=De;n.copy(e.geometry.bounds.center),n.applyMatrix4(t);let r=e.geometry.bounds.radius*t.getMaxScaleOnAxis();return this.frustumIntersectsSphere(n,r)}frustumIntersectsSphere(e,t){let n=Oe;for(let r=0;r<6;r++){let i=this.frustum[r];if(n.copy(i).dot(e)+i.constant<-t)return!1}return!0}},ke=class{constructor(e=8){this.limit=e,this.count=0,this.rects=new Float64Array((e+1)*4)}clear(){this.count=0}add(e,t,n,r){if(e>=n||t>=r)return;let i=this.rects,a=this.count++*4;for(i[a]=e,i[a+1]=t,i[a+2]=n,i[a+3]=r;;){let e=-1,t=-1,n=1/0;for(let r=0;r<this.count;r++){let a=r*4,o=(i[a+2]-i[a])*(i[a+3]-i[a+1]);for(let s=r+1;s<this.count;s++){let c=s*4,l=o+(i[c+2]-i[c])*(i[c+3]-i[c+1]),u=(Math.max(i[a+2],i[c+2])-Math.min(i[a],i[c]))*(Math.max(i[a+3],i[c+3])-Math.min(i[a+1],i[c+1])),d=u-l;(u<=l*1.2||this.count>this.limit)&&d<n&&(e=r,t=s,n=d)}}if(e<0)break;let r=e*4,o=t*4;i[r]=Math.min(i[r],i[o]),i[r+1]=Math.min(i[r+1],i[o+1]),i[r+2]=Math.max(i[r+2],i[o+2]),i[r+3]=Math.max(i[r+3],i[o+3]),a=--this.count*4,o!==a&&i.copyWithin(o,a,a+4)}}},F=1e-4,I=32,Ae=class{constructor(e){this.heads=new Int32Array(I),this.tails=new Int32Array(I),this.next=new Int32Array(e),this.groups=new Int32Array(e),this.count=0}reset(e,t){this.heads.fill(-1),this.count=0,this.enabled=t,this.camera=e.worldMatrix,this.scale=I/Math.max(1,e.far)}add(e,t){let n=0;if(this.enabled){let r=e*6,i=this.camera,a=-((t[r]+t[r+3])*.5-i[12])*i[8]-((t[r+1]+t[r+4])*.5-i[13])*i[9]-((t[r+2]+t[r+5])*.5-i[14])*i[10];n=Math.max(0,Math.min(31,Math.floor(a*this.scale)))}this.heads[n]<0?this.heads[n]=e:this.next[this.tails[n]]=e,this.tails[n]=e,this.next[e]=-1}finish(){for(let e=0;e<I;e++)for(let t=this.heads[e];t>=0;t=this.next[t])this.groups[this.count++]=t}},je=class{constructor(e){this.groups=Int32Array.from({length:e},(e,t)=>t),this.buckets=new Uint8Array(e).fill(I),this.dirty=!0,this.enabled=void 0,this.compare=(e,t)=>this.buckets[e]-this.buckets[t]||e-t}update(e,t,n,r,i,a){let o=I;if(a){let a=e*6,s=-(n[2]*(t[a]+t[a+3])*.5+n[6]*(t[a+1]+t[a+4])*.5+n[10]*(t[a+2]+t[a+5])*.5+n[14]);o=Math.max(0,Math.min(31,Math.floor((s-r)*I/Math.max(1,i-r))))}this.buckets[e]!==o&&(this.buckets[e]=o,this.dirty=!0)}get(e){if(this.dirty||this.enabled!==e){if(e)this.groups.sort(this.compare);else for(let e=0;e<this.groups.length;e++)this.groups[e]=e;this.dirty=!1,this.enabled=e}return this.groups}};function Me(e,t,n,r,i){let a=63;return n<e[t]-F&&(a&=-2),n>e[t+3]+F&&(a&=-3),r<e[t+1]-F&&(a&=-5),r>e[t+4]+F&&(a&=-9),i<e[t+2]-F&&(a&=-17),i>e[t+5]+F&&(a&=-33),a}function Ne(e){let t=63;for(let n=0;n<3;n++)e[n]>F&&(t&=~(1<<n*2)),e[n]<-1e-4&&(t&=~(2<<n*2));return t}function Pe(e,t,n,r,i){return i?n&&e[n-1]/4+t[n-1]===r?(t[n-1]+=i,n):(e[n]=r*4,t[n]=i,n+1):n}var L=4,Fe=256,Ie=4,Le=.25,Re=8,R=2,ze=`
uniform sampler2DShadow uShadowNear; // level 0: the live map when entities are up
uniform sampler2DShadow uShadowFar;  // the cascade atlas (levels 1+)
uniform mat4 uShadowView;            // world -> light view; XY spans the map, -Z is depth
uniform vec4 uLevelPos[4];           // element i: center.xy, 1/extent, cells per block
uniform vec4 uLevelUv[4];            // element i: uv scale, uv offset.xy, map px
uniform vec2 uShadowDepth;           // light-view z -> [0,1] map depth: scale, bias
uniform int uShadowLevels;

#ifdef SHADOW_PIXEL_FILTER
#define SHADOW_PIXEL_DERIVATIVES
// Water has no voxel-grid edge to preserve. Its caller evaluates these before
// discards, so even a cutout/early return cannot invalidate the derivatives.
vec3 shadowPixelX;
vec3 shadowPixelY;
#endif

// 4-tap hardware-PCF shadow filter with receiver-plane depth correction.
// - Voxel receivers (sunShadow) snap lookups to the world's per-level cell grid
//   (up to 8 cells/block) so shadows stay crisp, block-aligned pixel art with a
//   soft stepped penumbra from 4 hardware bilinear sampler2DShadow fetches at
//   (±0.5, ±0.5) cells.
// - Rotating bodies (sunShadowFree) sample unsnapped at (±0.5, ±0.5) texels.
// - Water (SHADOW_PIXEL_FILTER) uses a rotated 2x2 hardware-PCF coverage
//   pattern inside one render-target pixel.
//
// Each 2x2 hardware bilinear tap evaluates the receiver plane at its
// minimum-depth corner so lit sloped faces never self-shadow, and clamps half a
// texel inside the level's region so bilinear fetches cannot bleed across
// neighbouring quadrants.
float shadowTaps(sampler2DShadow map, vec2 p, float pz, vec2 d1, vec2 d2, vec2 dz, vec2 filterX, vec2 filterY, vec4 uvc, float gradMax) {
    float det = d1.x * d2.y - d1.y * d2.x;
    vec2 grad = abs(det) > 1e-12
        ? vec2(d2.y * dz.x - d1.y * dz.y, d1.x * dz.y - d2.x * dz.x) / det
        : vec2(0.0);
    grad = clamp(grad, vec2(-gradMax), vec2(gradMax));
    float px = uvc.w;
    vec2 lo = uvc.yz + 0.5 / px;
    vec2 hi = uvc.yz + vec2(uvc.x) - 0.5 / px;

    // All that is left to cover is depth quantization (1/2^24) and the float
    // error between our depth and the rasterizer's. This is deliberately near
    // the floor, and it only holds if the sampler is highp — see FS_HEAD.
    float bias = 0.00006;
    vec2 cornerOff = vec2(grad.x >= 0.0 ? 0.5 : 1.5, grad.y >= 0.0 ? 0.5 : 1.5);
    float sum = 0.0;
    for (int y = 0; y < 2; y++) {
        float fy = float(y) * 2.0 - 1.0;
        for (int x = 0; x < 2; x++) {
            float fx = float(x) * 2.0 - 1.0;
            vec2 q = clamp(p + filterX * fx + filterY * fy, lo, hi);
            vec2 tb = floor(q * px - 0.5);
            vec2 tMin = clamp((tb + cornerOff) / px, lo, hi);
            float z = pz + dot(grad, tMin - p) - bias;
            sum += texture(map, vec3(q, z));
        }
    }
    return sum * 0.25;
}

// The finest window that holds the point with enough margin for the kernel and
// the lookup's own displacement. Windows are concentric around the player, so
// this is a max-abs test per level and no matrix work until one is chosen. The
// point is the UNSNAPPED one — the margin is what covers the difference.
// Returns -1 for a point off the coarsest fit, i.e. off the world.
int shadowLevel(vec2 vxy) {
#ifdef SHADOW_PIXEL_FILTER
    vec2 pixelSpan = abs((mat3(uShadowView) * shadowPixelX).xy)
                   + abs((mat3(uShadowView) * shadowPixelY).xy);
#endif
    for (int i = 0; i < 4; i++) {
        if (i >= uShadowLevels) break;
        vec4 pos = uLevelPos[i];
        vec2 lc = abs(vxy - pos.xy) * pos.z;      // 0 at centre, 0.5 at the edge
        float margin = 0.5 - 2.5 * pos.z / pos.w; // kernel + snap stay inside
#ifdef SHADOW_PIXEL_FILTER
        if (i + 1 < uShadowLevels) margin -= 0.5 * max(pixelSpan.x, pixelSpan.y) * pos.z;
#endif
        if (max(lc.x, lc.y) < margin) return i;
    }
    return -1;
}

// The sampling both entry points share, once they have settled where to look
// (sp, on the receiving surface), how the kernel steps across it (t1 and t2,
// world-space tangents one tap apart) and which copy of the level to read
// (uvc + useNear, which pick the texture between them — no backticks in here,
// this GLSL is a template literal and one would end the string). Everything
// here is level arithmetic: into the level's uv window, into map depth, and
// the tangents carried through the same transform so shadowTaps can solve the
// receiver plane in map space.
float shadowAt(int lvl, vec4 uvc, bool useNear, vec3 sp, vec3 t1, vec3 t2) {
    vec4 pos = uLevelPos[lvl];
    vec3 pv = (uShadowView * vec4(sp, 1.0)).xyz;
#ifdef SHADOW_PIXEL_FILTER
    vec3 pixelX = mat3(uShadowView) * shadowPixelX;
    vec3 pixelY = mat3(uShadowView) * shadowPixelY;
    // Scale the receiving-plane basis to world-sized vectors before solving
    // its gradient. Tiny close-up pixel derivatives must not trip the small
    // determinant guard. These also follow sloping water, unlike voxel axes.
    float scaleX = max(max(abs(shadowPixelX.x), abs(shadowPixelX.y)), max(abs(shadowPixelX.z), 1e-8));
    float scaleY = max(max(abs(shadowPixelY.x), abs(shadowPixelY.y)), max(abs(shadowPixelY.z), 1e-8));
    vec3 v1 = pixelX / scaleX;
    vec3 v2 = pixelY / scaleY;
#else
    vec3 v1 = mat3(uShadowView) * t1;
    vec3 v2 = mat3(uShadowView) * t2;
#endif

    vec2 p = ((pv.xy - pos.xy) * pos.z + 0.5) * uvc.x + uvc.yz;
    float pz = pv.z * uShadowDepth.x + uShadowDepth.y;
    if (pz > 1.0) return 1.0;
    vec2 d1 = v1.xy * pos.z * uvc.x;
    vec2 d2 = v2.xy * pos.z * uvc.x;
    vec2 dz = vec2(v1.z, v2.z) * uShadowDepth.x;
    vec2 filterX = d1 * 0.5, filterY = d2 * 0.5;
#ifdef SHADOW_PIXEL_FILTER
    // Rotated 2x2 hardware-PCF coverage pattern inside ONE target pixel:
    // (±0.5, ±0.2) and (±0.2, ±0.5) give four distinct coordinates on both
    // axes, each hardware bilinearly filtered across a 2x2 texel block.
    filterX = (pixelX.xy * 0.35 + pixelY.xy * 0.15) * pos.z * uvc.x;
    filterY = (pixelY.xy * 0.35 - pixelX.xy * 0.15) * pos.z * uvc.x;
#endif
    // receiver-slope ceiling: 8 units of depth per tangent unit, in map units
    float gradMax = 8.0 * -uShadowDepth.x / (pos.z * uvc.x);
    return useNear
        ? shadowTaps(uShadowNear, p, pz, d1, d2, dz, filterX, filterY, uvc, gradMax)
        : shadowTaps(uShadowFar, p, pz, d1, d2, dz, filterX, filterY, uvc, gradMax);
}

// BLOCK-ALIGNED clipmap PCF — the world, and everything else that sits on the
// voxel grid. The lookup is snapped to a fixed world grid of the chosen level's
// cells-per-block instead of using the fragment's exact position, so every
// fragment inside a cell reads the same texel and the shadow's pixel grid is
// the *world's* grid — sampling at wpos directly would expose the map's own
// texel grid, which is rotated into the sun's frame and lines up with nothing.
// Only the two axes tangent to the face are snapped (abs(n) is a 1-hot mask for
// the axis-aligned faces nearly everything here is made of), and the snapped
// point is slid back onto the face's plane so the lookup never leaves the
// surface.
//
// THE 1-HOT MASK IS THE WHOLE CONTRACT. Feed this a face at a free angle and
// the two ternaries below can pick the same axis (both fall to Y whenever
// |n.x| and |n.z| are each >= 0.5, i.e. any vertical face yawed into the
// 30..60 degree band), t1 and t2 come out identical, det in shadowTaps is
// exactly zero and the receiver-plane gradient is discarded. Losing that
// gradient is losing the reason the bias can sit near zero, and the surface
// bands. That is what sunShadowFree below exists for — do not widen this one.
float sunShadow(vec3 wpos, vec3 nn) {
    int lvl = shadowLevel((uShadowView * vec4(wpos, 1.0)).xy);
    if (lvl < 0) return 1.0; // off the world: lit
    vec4 pos = uLevelPos[lvl];
    float cell = 1.0 / pos.w;

    vec3 axis = abs(nn);
#ifdef SHADOW_PIXEL_FILTER
    vec3 sp = wpos;
#else
    vec3 snapped = (floor(wpos * pos.w) + 0.5) * cell;
    vec3 sp = snapped - nn * dot(snapped - wpos, nn);
#endif

    vec3 m = 1.0 - axis; // the two axes that were snapped
    vec3 t1 = (m.x > 0.5) ? vec3(cell, 0.0, 0.0) : vec3(0.0, cell, 0.0);
    vec3 t2 = (m.z > 0.5) ? vec3(0.0, 0.0, cell) : vec3(0.0, cell, 0.0);
    t1 -= nn * dot(t1, nn); // ditto for the kernel (a no-op on block faces)
    t2 -= nn * dot(t2, nn);

    // The world receives EVERYTHING, entities included: level 0 through
    // uShadowNear, which is the live map on any frame a caster moved.
    return shadowAt(lvl, uLevelUv[lvl], lvl == 0, sp, t1, t2);
}

// FREE-ANGLE PCF — bodies that rotate: creepers, villagers, the aeroplane, the
// tumbling ordnance and debris. Same maps, same taps, with three changes for
// surfaces off the voxel grid:
//
// - No world-grid snap. The snap buys a shadow that steps on the world's own
//   grid, and it costs a lookup displaced by up to half a cell along the
//   surface. On a wall that is a fair trade; on a creeper's leg, 0.3 blocks
//   wide, the displaced lookup lands on the torso. A rotating body has no grid
//   to align to anyway — there is nothing to buy — so it samples at wpos.
//
// - Tangents from an orthonormal basis rather than an axis pick, which is what
//   keeps det well away from zero at every angle and is the actual fix for the
//   banding (see sunShadow's warning). The Y-vs-X guard is only for the
//   degenerate cross product at the poles.
//
// - Taps one TEXEL apart, not one cell. A cell is the world's quantum, and
//   refit sizes it at or above a texel by construction (cells is the power of
//   two under the level's texels-per-block), so stepping by cells can only ever
//   be the coarser of the two — equal at a 256 extent, ~2/3 of a cell on the
//   cap. That matters at this scale: a creeper's leg is 0.3 blocks wide, so
//   every tap the kernel can save from walking off it is one that reads the leg
//   instead of the ground behind. A texel is the finest spacing that still
//   reads nine distinct texels.
//
// Level 0 uses the live copy, just like sunShadow: bodies cast onto each
// other and themselves. Keep the receiver-plane correction and texel-sized
// kernel above to limit self-shadow artifacts on small, rotating parts.
float sunShadowFree(vec3 wpos, vec3 nn) {
    int lvl = shadowLevel((uShadowView * vec4(wpos, 1.0)).xy);
    if (lvl < 0) return 1.0;
    vec4 pos = uLevelPos[lvl];
    vec4 uvc = uLevelUv[lvl];
    // one map texel in world units — the same count across the level, since
    // the atlas is twice the live map at half the uv scale, which is why it is
    // derived rather than passed in
    float texel = 1.0 / (uvc.w * pos.z * uvc.x);

    vec3 t1 = normalize(abs(nn.y) < 0.99
        ? cross(nn, vec3(0.0, 1.0, 0.0))
        : cross(nn, vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(nn, t1);

    return shadowAt(lvl, uvc, lvl == 0, wpos, t1 * texel, t2 * texel);
}
`;function z(e,t,r=!0){let i=r?e.LINEAR:e.NEAREST,a=new n(e,{width:t,height:t,format:e.DEPTH_COMPONENT,internalFormat:e.DEPTH_COMPONENT24,type:e.UNSIGNED_INT,generateMipmaps:!1,minFilter:i,magFilter:i,wrapS:e.CLAMP_TO_EDGE,wrapT:e.CLAMP_TO_EDGE,flipY:!1});a.update();let o={texture:a,fbo:{target:e.FRAMEBUFFER,buffer:null,width:t,height:t,depth:!0}},s=()=>{if(r&&(e.renderer.activeTexture(0),a.bind(),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_COMPARE_MODE,e.COMPARE_REF_TO_TEXTURE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_COMPARE_FUNC,e.LEQUAL)),o.fbo.buffer=e.createFramebuffer(),e.renderer.bindFramebuffer(o.fbo),e.framebufferTexture2D(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.TEXTURE_2D,a.texture,0),e.drawBuffers([e.NONE]),e.readBuffer(e.NONE),!e.isContextLost()&&e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw Error(`Shadow framebuffer incomplete`);e.renderer.bindFramebuffer()};return s(),e.renderer.addRestoreHandler(s),o}function Be(e,t){let n=e.program;e.program=e.depthProgram;try{e.draw({camera:t})}finally{e.program=n}}var Ve=class{constructor(e,t,n=C.shadowMapSize){this.renderer=e,this.gl=e.gl,this.sunDir=t,this.world=null,this.atlasSize=n,this.levelPx=n/2,this.atlas=z(this.gl,this.atlasSize),this.live=z(this.gl,this.levelPx),this.cams=[];for(let e=0;e<L;e++)this.cams.push(new P(this.gl,{left:-1,right:1,bottom:-1,top:1,near:1,far:2}));this.levels=1,this.extent=new Float64Array(L),this.cells=new Float64Array(L),this.centerX=new Float64Array(L),this.centerY=new Float64Array(L),this.fullDirty=new Uint8Array(L),this.levelChanged=new Uint8Array(L),this.rects=new Float32Array(o*4),this.rectValid=new Uint8Array(o),this.groupOrder=new je(o),this.sortShadows=new URLSearchParams(globalThis.location?.search??``).get(`shadowSort`)!==`0`,this.pending=new ke,this.firsts=new Int32Array(o*6),this.instances=new Int32Array(o*6),this.stats={quads:0,draws:0,pixels:0,levels:0,rects:0,liveBlits:0},this.fitW=-1,this.fitD=-1,this.fitH=-1,this.near=0,this.far=1,this.liveActive=!1,this.uniforms={uShadowNear:{value:this.atlas.texture},uShadowFar:{value:this.atlas.texture},uShadowView:{value:new M},uLevelPos:{value:new Float32Array(16)},uLevelUv:{value:new Float32Array(16)},uShadowDepth:{value:new Float32Array(2)},uShadowLevels:{value:1}},this.refit(),e.addRestoreHandler(()=>{this.fullDirty.fill(1),this.liveActive=!1,this.applyLevelUv(0),this.uniforms.uShadowNear.value=this.atlas.texture})}setMapSize(e){if(e!==this.atlasSize){for(let[t,n]of[[this.atlas,e],[this.live,e/2]])t.texture.width=t.texture.height=n,t.texture.needsUpdate=!0,this.renderer.contextLost||t.texture.update(),t.fbo.width=t.fbo.height=n;this.atlasSize=e,this.levelPx=e/2,this.liveActive=!1,this.uniforms.uShadowNear.value=this.atlas.texture,this.refit()}}refit(){this.fitW=d,this.fitD=u,this.fitH=c;let e=d/2,t=c/2,n=u/2,r=.5*Math.hypot(d,c,u)+10,i=this.sunDir;for(let a=0;a<L;a++){let o=this.cams[a];o.position.set(e-i[0]*r,t-i[1]*r,n-i[2]*r),o.lookAt([e,t,n]),o.updateMatrixWorld()}let a=this.cams[0].viewMatrix;this.uniforms.uShadowView.value=a;let o=1/0,s=1/0,l=1/0,f=-1/0,p=-1/0,m=-1/0;for(let e=0;e<8;e++){let t=e&1?d:0,n=e&2?c:0,r=e&4?u:0,i=a[0]*t+a[4]*n+a[8]*r+a[12],h=a[1]*t+a[5]*n+a[9]*r+a[13],g=a[2]*t+a[6]*n+a[10]*r+a[14];o=Math.min(o,i),f=Math.max(f,i),s=Math.min(s,h),p=Math.max(p,h),l=Math.min(l,g),m=Math.max(m,g)}let h=Math.max(f-o,p-s)+8,g=1;for(;g<L&&h/(1<<g-1)>Fe;)g++;this.levels=g,this.uniforms.uShadowLevels.value=g,this.near=-m-Ie,this.far=-l+Ie;let _=this.uniforms.uShadowDepth.value;_[0]=-1/(this.far-this.near),_[1]=-this.near/(this.far-this.near);let v=(o+f)/2,y=(s+p)/2;for(let e=0;e<g;e++){let t=h/(1<<g-1-e);this.extent[e]=t;let n=this.levelPx/t,r=1;for(;r<Re&&r*2<=n;)r*=2;this.cells[e]=r;let i=t/this.levelPx;this.centerX[e]=Math.round(v/i)*i,this.centerY[e]=Math.round(y/i)*i,this.applyLevel(e),this.fullDirty[e]=1}this.pending.clear(),this.world&&this.recomputeRects()}applyLevel(e){let t=this.extent[e],n=this.centerX[e],r=this.centerY[e];this.cams[e].orthographic({left:n-t/2,right:n+t/2,bottom:r-t/2,top:r+t/2,near:this.near,far:this.far});let i=this.uniforms.uLevelPos.value;i[e*4]=n,i[e*4+1]=r,i[e*4+2]=1/t,i[e*4+3]=this.cells[e],this.applyLevelUv(e)}applyLevelUv(e){let t=this.uniforms.uLevelUv.value;e===0&&this.liveActive?(t[0]=1,t[1]=0,t[2]=0,t[3]=this.levelPx):(t[e*4]=.5,t[e*4+1]=e&1?.5:0,t[e*4+2]=e>>1?.5:0,t[e*4+3]=this.atlasSize)}attachWorld(e){this.world=e,this.recomputeRects()}computeRect(e){let t=this.world;if(this.groupOrder.update(e,t.shadowBounds,this.cams[0].viewMatrix,this.near,this.far,t.shadowCount[e]>0),t.shadowCount[e]===0){this.rectValid[e]=0;return}let n=t.shadowBounds,r=e*6,i=this.cams[0].viewMatrix,a=1/0,o=1/0,s=-1/0,c=-1/0;for(let e=0;e<8;e++){let t=n[r+(e&1?3:0)],l=n[r+1+(e&2?3:0)],u=n[r+2+(e&4?3:0)],d=i[0]*t+i[4]*l+i[8]*u+i[12],f=i[1]*t+i[5]*l+i[9]*u+i[13];a=Math.min(a,d),s=Math.max(s,d),o=Math.min(o,f),c=Math.max(c,f)}let l=e*4;this.rects[l]=a,this.rects[l+1]=o,this.rects[l+2]=s,this.rects[l+3]=c,this.rectValid[e]=1}recomputeRects(){for(let e=0;e<o;e++)this.computeRect(e)}invalidateSection(e){let t=e%64*16+8,n=(e/64|0)%64*16+8,r=(e/s|0)*16+8,i=this.cams[0].viewMatrix,a=i[0]*t+i[4]*r+i[8]*n+i[12],o=i[1]*t+i[5]*r+i[9]*n+i[13],c=8*(Math.abs(i[0])+Math.abs(i[4])+Math.abs(i[8])),l=8*(Math.abs(i[1])+Math.abs(i[5])+Math.abs(i[9]));this.pending.add(a-c,o-l,a+c,o+l)}worldChanged(e,t=!1){if(d!==this.fitW||u!==this.fitD||c!==this.fitH)return;if(!t&&e.length===1024&&e[0]===4294967295){t=!0;for(let n=1;n<e.length;n++)if(e[n]!==4294967295){t=!1;break}}if(t){this.recomputeRects(),this.fullDirty.fill(1),this.pending.clear();return}for(let e=0;e<o;e++)this.world.shadowGroupDirty[e]&&this.computeRect(e);let n=!0;for(let e=0;e<this.levels;e++)this.fullDirty[e]||(n=!1);if(!n)for(let t=0;t<e.length;t++){let n=e[t];for(;n;){let e=31-Math.clz32(n&-n);this.invalidateSection(t*32+e),n&=n-1}}}warmCasters(e){this.renderer.bindFramebuffer(this.live.fbo),this.setViewport(0,0,this.levelPx,this.levelPx);for(let t of e)t.depthProgram&&t.castShadow!==!1&&Be(t,this.cams[0])}update(e,t,n){let r=this.stats;r.quads=r.draws=r.pixels=r.levels=r.rects=r.liveBlits=0,(d!==this.fitW||u!==this.fitD||c!==this.fitH)&&this.refit();let i=this.gl,a=this.renderer,o=this.cams[0].viewMatrix,s=e.position,l=o[0]*s.x+o[4]*s.y+o[8]*s.z+o[12],f=o[1]*s.x+o[5]*s.y+o[9]*s.z+o[13];for(let e=0;e<this.levels-1&&!this.fullDirty[e];e++){let t=this.extent[e];if(Math.abs(l-this.centerX[e])<=t*Le&&Math.abs(f-this.centerY[e])<=t*Le)continue;let n=t/this.levelPx;this.centerX[e]=Math.round(l/n)*n,this.centerY[e]=Math.round(f/n)*n,this.applyLevel(e),this.fullDirty[e]=1;break}let p=!1;for(let e=0;e<L;e++)this.levelChanged[e]=0;if(this.world)for(let e=0;e<this.levels;e++)(this.fullDirty[e]||this.pending.count!==0)&&(this.renderLevel(e)&&(this.levelChanged[e]=1,r.levels++,p=!0),this.fullDirty[e]=0);this.pending.clear(),p&&a.disable(i.SCISSOR_TEST);let m=!1,h=!1;for(let e=0;e<t.length;e++){let n=t[e];n.shadowDirty&&(n.shadowDirty=!1,h=!0),n.visible&&n.castShadow!==!1&&(m=!0)}if(m){if(h||this.levelChanged[0]||!this.liveActive){r.liveBlits++,n.updateMatrixWorld(),a.setDepthMask(!0),i.bindFramebuffer(i.READ_FRAMEBUFFER,this.atlas.fbo.buffer),i.bindFramebuffer(i.DRAW_FRAMEBUFFER,this.live.fbo.buffer),i.blitFramebuffer(0,0,this.levelPx,this.levelPx,0,0,this.levelPx,this.levelPx,i.DEPTH_BUFFER_BIT,i.NEAREST),i.bindFramebuffer(i.FRAMEBUFFER,this.live.fbo.buffer),a.state.framebuffer=this.live.fbo.buffer,this.setViewport(0,0,this.levelPx,this.levelPx),a.enable(i.DEPTH_TEST);for(let e=0;e<t.length;e++){let n=t[e];n.visible&&n.castShadow!==!1&&Be(n,this.cams[0])}}this.liveActive||(this.liveActive=!0,this.applyLevelUv(0))}else this.liveActive&&(this.liveActive=!1,this.applyLevelUv(0));this.uniforms.uShadowNear.value=this.liveActive?this.live.texture:this.atlas.texture}renderLevel(e){let t=this.extent[e],n=this.centerX[e]-t/2,r=this.centerY[e]-t/2,i=t/this.levelPx,a=this.pending.rects,o=this.fullDirty[e]?1:this.pending.count,s=!1;for(let t=0;t<o;t++){let o=0,c=0,l=this.levelPx,u=this.levelPx;if(!this.fullDirty[e]){let e=t*4;if(o=Math.max(0,Math.floor((a[e]-n)/i)-R),c=Math.max(0,Math.floor((a[e+1]-r)/i)-R),l=Math.min(this.levelPx,Math.ceil((a[e+2]-n)/i)+R),u=Math.min(this.levelPx,Math.ceil((a[e+3]-r)/i)+R),o>=l||c>=u)continue}this.renderRegion(e,o,c,l,u,n,r,i),s=!0}return s}renderRegion(e,t,n,r,i,a,s,c){let l=a+t*c,u=s+n*c,d=a+r*c,p=s+i*c,m=this.world,h=this.rects,g=this.stats,_=Ne(this.sunDir),v=this.groupOrder.get(this.sortShadows),y=0;for(let e=0;e<o;e++){let t=v[e];if(!this.rectValid[t])continue;let n=t*4;if(h[n+2]<l||h[n]>d||h[n+3]<u||h[n+1]>p)continue;let r=m.shadowBase[t];for(let e of f){let n=m.faceCounts[t*6+e];_&1<<e&&(y=Pe(this.firsts,this.instances,y,r,n),g.quads+=n),r+=n}}g.draws+=y,g.pixels+=(r-t)*(i-n),g.rects++;let b=this.gl,x=this.renderer,S=e&1?this.levelPx:0,C=e>>1?this.levelPx:0;x.bindFramebuffer(this.atlas.fbo),x.enable(b.DEPTH_TEST),x.setDepthMask(!0),x.enable(b.SCISSOR_TEST),this.setViewport(S,C,this.levelPx,this.levelPx),b.scissor(S+t,C+n,r-t,i-n),b.clear(b.DEPTH_BUFFER_BIT),y>0&&m.drawShadow(this.cams[e],this.firsts,this.instances,y)}setViewport(e,t,n,r){let i=this.renderer.state.viewport;(i.x!==e||i.y!==t||i.width!==n||i.height!==r)&&(i.x=e,i.y=t,i.width=n,i.height=r,this.gl.viewport(e,t,n,r))}},He=1.7,Ue=.35,We=6,Ge=[.5,.5,.5,.2,.3,.8,.8,.7,.2,.3,.8,.25,.7,.2,.75],Ke=[0,0,.35,.35,-.35,-.35,-.35,.35,.35,-.35],qe=5;function Je(e){let t=1-e/144;return t<=0?0:He*t*t/(1+.09*e)}function Ye(e,t,n,r,i,a,o,s,c){let l=Math.floor(r),u=Math.floor(i),d=Math.floor(a),f=o>0?1:-1,p=s>0?t:-t,m=c>0?n:-n,h=Math.abs(1/o),g=Math.abs(1/s),_=Math.abs(1/c),v=o===0?1/0:(o>0?l+1-r:r-l)*h,y=s===0?1/0:(s>0?u+1-i:i-u)*g,b=c===0?1/0:(c>0?d+1-a:a-d)*_,x=l+u*t+d*n;for(;;){let t=Math.min(v,y,b);if(t>=1)return!0;let n=v-t<1e-8?f:0,r=y-t<1e-8?p:0,i=b-t<1e-8?m:0;if((n&&r||r&&i||i&&n)&&(n&&e[x+n]||r&&e[x+r]||i&&e[x+i]||n&&r&&i&&(e[x+n+r]||e[x+n+i]||e[x+r+i]))||(x+=n+r+i,e[x]))return!1;n&&(v+=h),r&&(y+=g),i&&(b+=_)}}var Xe=class{constructor(e,t){this.gfx=e,this.world=t,this.on=!1,this.torch=!1,this.level=1,this.flickerLeft=0,this.flickerWait=4,this.flickerT=0,this.seed=49734321,this.eye=[0,0,0],this.dir=[0,0,-1]}rand(){let e=this.seed;return e^=e<<13,e^=e>>>17,e^=e<<5,this.seed=e>>>0,this.seed/4294967296}enable(e){let t=d*c*u;this.solid=new Uint8Array(t);let n=1369*c;this.blur=[new Float32Array(n),new Float32Array(n)],this.volume=new Float32Array(t),this.lamps=e.lamps,this.active=new Uint8Array(this.lamps.length),this.lampFields=new Uint8Array(2*n*this.lamps.length),this.changed=null,this.bake(this.lamps),this.world.onSolidityChange=e=>{let t=l(e),n=a(e),r=this.changed;r?(r.x0=Math.min(r.x0,t),r.x1=Math.max(r.x1,t),r.z0=Math.min(r.z0,n),r.z1=Math.max(r.z1,n)):this.changed={x0:t,x1:t,z0:n,z1:n}},this.gfx.setBackroomsLighting(!0,e.ambient,e.lampColor),this.on=!0,this.torch=!1,this.level=1}bake(e,t=null){let n=d,r=c,i=u,a=n*r,{solid:o,volume:s,lampFields:l,active:f}=this,p=t||{x0:0,z0:0,x1:n-1,z1:i-1};for(let e=p.z0;e<=p.z1;e++)for(let t=0;t<r;t++){let r=t*n+e*a;for(let n=p.x0;n<=p.x1;n++)o[r+n]=+this.world.solidAt(n,t,e)}let m=1369*r*2;for(let e=0;e<s.length;e++)s[e]=+!o[e];for(let t=0;t<e.length;t++){let{x:c,y:u,z:d}=e[t];if(c<0||c>=n||u<1||u>=r||d<0||d>=i)continue;let h=Math.max(0,c-18),g=Math.min(n-1,c+18),_=Math.max(0,d-18),v=Math.min(i-1,d+18),y=t*m;if(h-1<=p.x1&&g+1>=p.x0&&_-1<=p.z1&&v+1>=p.z0){let e=c+u*n+d*a;f[t]=o[e]&&!o[e-n]?1:0,l.fill(0,y,y+m),f[t]&&this.bakeLamp(c,u,d,y)}if(f[t])for(let e=_;e<=v;e++)for(let t=0;t<r;t++){let i=t*n+e*a,o=y+2*(((e-d+18)*r+t)*37-c+18);for(let e=h;e<=g;e++)s[i+e]+=l[o+e*2+1]/110}}this.gfx.setBackroomsLampVolume(s,n,r,i),this.gfx.backroomsShadows.setLights(e,f,l,r)}bakeLamp(e,t,n,r){let i=d,a=c,o=u,s=i*a,{solid:l,blur:f,lampFields:p}=this,m=37*a,h=Math.max(0,e-18),g=Math.min(i-1,e+18),_=Math.max(0,n-18),v=Math.min(o-1,n+18),y=e+.5,b=t-.1,x=n+.5,S=(18-n)*m+18-e,C=Math.max(0,Math.floor(b-12)),w=Math.min(a-1,Math.floor(b+12));f[0].fill(0),f[1].fill(0);let T=f[0];for(let t=Math.max(_,n-12);t<=Math.min(v,n+12);t++)for(let n=C;n<=w;n++){let a=n*i+t*s,o=S+t*m+n*37;for(let c=Math.max(h,e-12);c<=Math.min(g,e+12);c++){if(l[a+c])continue;let e=c+.5-y,u=n+.5-b,d=t+.5-x,f=Je(e*e+u*u+d*d);if(f<=0)continue;let m=0;for(let e=0;e<qe;e++){let r=y+Ke[e*2],a=x+Ke[e*2+1];Ye(l,i,s,r,b,a,c+Ge[e*3]-r,n+Ge[e*3+1]-b,t+Ge[e*3+2]-a)&&m++}let h=f*m/qe;T[o+c]=h,p[r+2*(o+c)]=Math.round(h*110)}}for(let t=1;t<=We;t++){let r=f[t%2],c=12+t;for(let u=Math.max(_,n-c);u<=Math.min(v,n+c);u++)for(let n=Math.max(0,C-t);n<=Math.min(a-1,w+t);n++){let t=n*i+u*s,d=S+u*m+n*37;for(let f=Math.max(h,e-c);f<=Math.min(g,e+c);f++){let e=t+f,c=d+f;if(l[e])continue;let p=T[c],y=1;f>0&&!l[e-1]&&(f>h&&(p+=T[c-1]),y++),f<i-1&&!l[e+1]&&(f<g&&(p+=T[c+1]),y++),n>0&&!l[e-i]&&(p+=T[c-37],y++),n<a-1&&!l[e+i]&&(p+=T[c+37],y++),u>0&&!l[e-s]&&(u>_&&(p+=T[c-m]),y++),u<o-1&&!l[e+s]&&(u<v&&(p+=T[c+m]),y++),r[c]=p/y}}T=r}for(let e=_;e<=v;e++)for(let t=0;t<a;t++){let n=S+e*m+t*37;for(let e=h;e<=g;e++){let t=n+e,i=r+2*t;p[i+1]=Math.min(255,p[i]+Math.round(Ue*T[t]*110))}}}disable(){this.on&&(this.on=!1,this.torch=!1,this.world.onSolidityChange=null,this.solid=this.blur=this.volume=this.lampFields=this.active=this.lamps=this.changed=null,this.gfx.setBackroomsLighting(!1),this.gfx.setBackroomsLampVolume(new Float32Array(1),1,1,1),this.gfx.backroomsShadows.setLights([],null,null,1))}frame(e,t){if(!this.on)return;this.changed&&=(this.bake(this.lamps,this.changed),null),this.flickerT+=e;let n=.96+.04*Math.sin(this.flickerT*37)*Math.sin(this.flickerT*11.3);this.flickerLeft>0?(this.flickerLeft-=e,this.rand()<.35&&(n*=.15+this.rand()*.4)):(this.flickerWait-=e,this.flickerWait<=0&&(this.flickerLeft=.25+this.rand()*.7,this.flickerWait=3+this.rand()*7)),this.level+=(n-this.level)*Math.min(1,e*40);let r=t.position,i=this.gfx.cameraForward();this.eye[0]=r.x,this.eye[1]=r.y-.15,this.eye[2]=r.z,this.dir[0]=i.x,this.dir[1]=i.y,this.dir[2]=i.z,this.gfx.setBackroomsLightingFrame(this.eye,this.dir,+!!this.torch,this.level)}},B=4,V=384,Ze=12,Qe=166,$e=Math.tan(Qe*Math.PI/360),H=.045,et=13,tt=.18,nt=`
uniform highp sampler2D uBackroomsShadowAtlas;
uniform highp sampler2DArray uBackroomsLampFields;
uniform vec4 uBackroomsShadowLamps[${Ze}]; // camera xyz, original lamp index
uniform int uBackroomsShadowCount;

ivec2 backroomsShadowTile(int slot) {
    return ivec2(slot % ${B}, slot / ${B}) * ${V};
}

bool backroomsPanelCovered(int slot) {
    const float depth = ${.215.toFixed(3)};
    const float near = ${H}, far = ${et.toFixed(1)};
    const float limit = (far - near * far / depth) / (far - near);
    ivec2 tile = backroomsShadowTile(slot);
    // Test the centre and the four sampled corners of the emitting panel.
    // A block farther down can shade receivers while the source stays lit.
    for (int i = 0; i < 5; i++) {
        vec2 corner = i == 4 ? vec2(0.0) : vec2(i & 1, i >> 1) * 2.0 - 1.0;
        vec2 uv = 0.5 + corner * (0.35 / (2.0 * depth * ${$e}));
        ivec2 tap = ivec2(uv * float(${V}));
        if (texelFetch(uBackroomsShadowAtlas, tile + tap, 0).r >= limit) return false;
    }
    return true;
}

float backroomsOcclusion(vec3 p, vec3 n, int slot, bool freeReceiver) {
    const float tanHalfFov = ${$e};
    const float near = ${H}, far = ${et.toFixed(1)};
    vec3 delta = p - uBackroomsShadowLamps[slot].xyz;
    if (any(greaterThan(abs(delta.xz), vec2(${13.5.toFixed(1)})))) return 0.0;
    float depth = -delta.y;
    if (depth <= near || depth >= far) return 0.0;
    vec2 uv = vec2(delta.x, -delta.z) / (depth * tanHalfFov) * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return 0.0;

    const int size = ${V};
    ivec2 tile = backroomsShadowTile(slot);
    vec2 pixel = uv * float(size) - 0.5;
    int taps = freeReceiver ? 3 : 2;
    float radius = freeReceiver ? 1.5 : 1.0;
    ivec2 start = ivec2(floor(pixel + (freeReceiver ? 0.5 : 0.0))) - (taps - 2);
    float blocked = 0.0;
    float total = 0.0;
    for (int i = 0; i < taps * taps; i++) {
        ivec2 index = start + ivec2(i % taps, i / taps);
        ivec2 tap = clamp(index, ivec2(0), ivec2(size - 1));
        vec2 st = ((vec2(tap) + 0.5) / float(size) * 2.0 - 1.0) * tanHalfFov;
        // Compare with the receiver plane at the same tap to avoid acne on
        // slanted props and on wall faces viewed at a grazing angle.
        vec3 ray = vec3(st.x, -1.0, -st.y);
        float facing = dot(n, ray);
        float receiver = depth;
        if (freeReceiver) {
            // Fade plane correction at grazing incidence, where a very small
            // rotation can otherwise flip a texel from fully lit to self-shadowed.
            float slope = dot(n, delta - depth * ray) * facing / (facing * facing + 0.0025);
            receiver += clamp(slope, -depth * 0.25, depth * 0.25);
        } else if (facing < -0.01) {
            receiver = clamp(dot(n, delta) / facing, depth * 0.75, depth * 1.25);
        }
        float stored = texelFetch(uBackroomsShadowAtlas, tile + tap, 0).r;
        float hit = near * far / (far - stored * (far - near));
        vec2 w = max(vec2(0.0), radius - abs(vec2(index) - pixel));
        float weight = w.x * w.y;
        total += weight;
        float distanceBehind = receiver - hit;
        blocked += weight * (freeReceiver
            ? smoothstep(0.012, 0.04, distanceBehind)
            : step(0.012, distanceBehind));
    }
    float visibility = 1.0;
    if (freeReceiver) {
        // Blend out at the projected map edge so a grazing lamp does not
        // leave a hard line across a moving mesh.
        vec2 edge = min(uv, 1.0 - uv);
        visibility = smoothstep(0.0, 3.0 / float(size), min(edge.x, edge.y));
    }
    return visibility * blocked / total;
}

const float BACKROOMS_FIELD_SCALE = ${110 .toFixed(1)};
const vec2 BACKROOMS_FIELD_EXTENT = vec2(${19.5.toFixed(1)});

vec2 backroomsLampField(ivec3 cell, ivec2 center, int lamp, int height) {
    const int radius = 18;
    const int width = 37;
    ivec2 local = cell.xz - center + radius;
    if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, ivec2(width)))) return vec2(0.0);
    return texelFetch(uBackroomsLampFields, ivec3(local.x, local.y * height + cell.y, lamp), 0).rg * (255.0 / BACKROOMS_FIELD_SCALE);
}
`,rt=class{constructor(e){this.renderer=e,this.gl=e.gl,this.empty=this.fieldTexture(new Uint8Array(2),1,1,1),this.fallback=new n(this.gl,{image:new Uint8Array([255]),width:1,height:1,internalFormat:this.gl.R8,format:this.gl.RED,type:this.gl.UNSIGNED_BYTE,generateMipmaps:!1,minFilter:this.gl.NEAREST,magFilter:this.gl.NEAREST,unpackAlignment:1,flipY:!1}),this.uniforms={uBackroomsShadowAtlas:{value:this.fallback},uBackroomsLampFields:{value:this.empty},uBackroomsShadowLamps:{value:new Float32Array(48)},uBackroomsShadowCount:{value:0}},(this.camera=new P(this.gl,{near:H,far:et,fov:Qe})).up.set(0,0,-1),this.lookDown=[0,0,0],this.sources=[],this.nearby=[],this.casters=[]}fieldTexture(e,t,r,i){let a=this.gl;return new n(a,{image:e,width:t,height:r,length:i,target:a.TEXTURE_2D_ARRAY,internalFormat:a.RG8,format:a.RG,minFilter:a.NEAREST,magFilter:a.NEAREST,generateMipmaps:!1,unpackAlignment:1,flipY:!1})}setLights(e,t,n,r){let i=this.uniforms.uBackroomsLampFields;n===i.value.image?i.value.needsUpdate=!0:(i.value!==this.empty&&i.value.remove(),i.value=n?this.fieldTexture(n,37,37*r,e.length):this.empty,this.sources=e.map(({x:e,y:t,z:n},r)=>({x:e+.5,y:t+tt,z:n+.5,i:r,distance:0})),this.active=t,this.uniforms.uBackroomsShadowCount.value=0)}update(e,t,n){let r=this.uniforms.uBackroomsShadowCount;if(r.value=0,!this.sources.length)return;let i=this.casters;i.length=0;for(let e of n)e.visible&&e.castShadow!==!1&&e.depthProgram&&(!e.geometry.isInstanced||e.geometry.instancedCount)&&i.push(e);if(!i.length)return;let a=this.nearby;a.length=0,e.updateMatrixWorld().updateFrustum();let o=e.position,s=this.lookDown;for(let t of this.sources)this.active[t.i]&&(s[0]=t.x,s[1]=t.y,s[2]=t.z,e.frustumIntersectsSphere(s,19.5)&&(t.distance=(t.x-o.x)**2+(t.z-o.z)**2,a.push(t)));a.sort((e,t)=>e.distance-t.distance);let c=Math.min(a.length,Ze);if(!c)return;let{gl:l,renderer:u,camera:d,lookDown:f}=this;this.atlas||(this.atlas=z(l,B*V,!1),this.uniforms.uBackroomsShadowAtlas.value=this.atlas.texture),t.updateMatrixWorld(),u.bindFramebuffer(this.atlas.fbo),u.disable(l.SCISSOR_TEST),u.setDepthMask(!0),l.clear(l.DEPTH_BUFFER_BIT);let p=this.uniforms.uBackroomsShadowLamps.value;for(let e=0;e<c;e++){let{x:t,y:n,z:r,i:o}=a[e];p.set([t,n,r,o],e*4),d.position.set(t,n,r),f[0]=t,f[1]=n-1,f[2]=r,d.lookAt(f).updateMatrixWorld(),u.setViewport(V,V,e%B*V,Math.floor(e/B)*V);for(let e of i)Be(e,d)}u.bindFramebuffer(),r.value=c}},U=new Set,W=null;for(let e of[`keydown`,`keyup`,`mousemove`,`wheel`])window.addEventListener(e,e=>{p.value&&e.stopImmediatePropagation()},!0);function it(e){if(!W){W=document.createElement(`div`),W.id=`graphics-recovery`,W.setAttribute(`role`,`alert`),W.style.cssText=`position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;gap:20px;align-items:center;justify-content:center;padding:24px;background:#0b0d0eee;color:#fff;font:18px sans-serif;text-align:center;`;let e=document.createElement(`p`);W.appendChild(e);let t=document.createElement(`button`);t.textContent=`Reload game`,t.style.cssText=`padding:12px 24px;font:inherit;cursor:pointer;`,t.addEventListener(`click`,()=>location.reload()),W.appendChild(t),document.body.appendChild(W)}W.firstChild.textContent=e?`Graphics could not be restored. Reload the game to try again.`:`Graphics interrupted. Restoring your game…`}function at(e,t){let n=e.onContext(`lost`,()=>{U.add(e),p.value=!0,_.value!==`menu`&&(S.value=!0),t.suspend(),it(),document.pointerLockElement&&document.exitPointerLock()}),r=e.onContext(`restored`,()=>{U.delete(e),U.size||(_.value!==`menu`&&(S.value=!0),p.value=!1,W?.remove(),W=null,t.resume())}),i=e.onContext(`error`,e=>{console.error(`Failed to restore graphics:`,e),it(e)});return()=>{n(),r(),i(),U.delete(e)}}var ot=Object.freeze({exposure:1,contrast:1,saturation:1.12}),st=E(ot.exposure),ct=E(ot.contrast),lt=E(ot.saturation),G={uColorGrade:{value:new Float32Array(3)},uWaterFog:{value:new Float32Array([0,.075,.1,600])},uDistanceFog:{value:new Float32Array(4)},uDistanceFogColor:{value:new Float32Array(3)},uAerialFog:{value:new Float32Array(4)},uAerialColor:{value:new Float32Array(3)}};T(()=>{G.uColorGrade.value.set([st.value,ct.value,lt.value])});var ut=`
uniform vec3 uColorGrade; // exposure, contrast, saturation

// Display-space grade, after gamma encoding. The contrast offset is scaled by
// coverage for premultiplied layers and omitted for additive contributions.
// Leave HDR values intact: the smoke target is float, and bright effects rely
// on values above 1 before blending. The final framebuffer clamps the result.
vec3 gradeColorRGB(vec3 rgb, float coverage) {
    if (all(equal(uColorGrade, vec3(1.0)))) return rgb;
    vec3 col = rgb * uColorGrade.x * uColorGrade.y
        + vec3(0.5 * (1.0 - uColorGrade.y) * coverage);
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    return mix(vec3(luma), col, uColorGrade.z);
}
`,dt=m+ut+`
uniform vec4 uWaterFog;
uniform sampler2D uWaterDepth;
uniform sampler2D uWaterExitDepth;
uniform bool uWaterActive;
uniform bool uWaterAbsorption;
uniform vec2 uWaterTargetSize;
uniform vec2 uWaterClip;
uniform vec2 uWaterRayScale;
uniform vec3 uWaterViewUp;

vec3 waterFog(vec3 rgb, float coverage) {
    if (uWaterFog.x <= 0.0) return rgb;
    float depth = uWaterFog.z * uWaterFog.w /
        max(uWaterFog.w - gl_FragCoord.z * (uWaterFog.w - uWaterFog.z), 0.0001);
    float fog = 1.0 - exp(-depth * uWaterFog.y);
    vec3 tinted = rgb * vec3(0.62, 0.88, 1.06);
    vec3 submerged = mix(tinted, vec3(0.05, 0.26, 0.42) * coverage, fog);
    return mix(rgb, submerged, uWaterFog.x);
}

float waterViewDepth(float depth) {
    return uWaterClip.x * uWaterClip.y /
        max(uWaterClip.y - depth * (uWaterClip.y - uWaterClip.x), 0.0001);
}
// Absorb each fragment using its own depth, before MSAA combines foreground
// and background coverage. Never infer background depth from a resolved edge.
vec3 absorbWater(vec3 rgb, float coverage, float surface) {
    if (gl_FragCoord.z <= surface + 0.0000001 || uWaterFog.x >= 1.0) return rgb;
    vec2 ray = (gl_FragCoord.xy / uWaterTargetSize * 2.0 - 1.0) * uWaterRayScale;
    vec3 viewRay = vec3(ray, -1.0);
    float rayLength = length(viewRay);
    // Looking down, continue to the fragment: a last sea surface or tiny slope
    // is not a reliable end to the water above a solid seabed. Retain the cap
    // toward the sky, blending over the last ~9 degrees below the horizon.
    float cap = smoothstep(-0.15, 0.0, dot(uWaterViewUp, viewRay) / rayLength);
    float endDepth = waterViewDepth(gl_FragCoord.z);
    if (cap > 0.0) {
        float exitDepth = texture(uWaterExitDepth, gl_FragCoord.xy / uWaterTargetSize).r;
        // A single boundary has no closing face; keep the fragment endpoint.
        if (exitDepth > surface) {
            endDepth = mix(endDepth, min(endDepth, waterViewDepth(exitDepth)), cap);
        }
    }
    float thickness = max(0.0, endDepth - waterViewDepth(surface)) * rayLength;
    float absorbed = (1.0 - exp(-0.095 * thickness)) * (1.0 - uWaterFog.x);
    return mix(rgb, gradeColorRGB(vec3(0.03, 0.17, 0.38), 1.0) * coverage, absorbed);
}
vec4 colorGrade(vec4 color) {
    vec3 rgb = waterFog(gradeColorRGB(distanceFog(color.rgb, 1.0), 1.0), 1.0);
    if (uWaterActive && uWaterAbsorption && uWaterFog.x < 1.0) {
        float surface = texture(uWaterDepth, gl_FragCoord.xy / uWaterTargetSize).r;
        rgb = absorbWater(rgb, 1.0, surface);
    }
    return vec4(rgb, color.a);
}
vec4 colorGradePremultiplied(vec4 color) {
    return vec4(waterFog(gradeColorRGB(distanceFog(color.rgb, color.a), color.a), color.a), color.a);
}
vec4 colorGradeAdditive(vec4 color) {
    return vec4(waterFog(gradeColorRGB(distanceFog(color.rgb, 0.0), 0.0), 0.0), color.a);
}
`;function ft(e){let t=st.value,n=ct.value,r=lt.value,i=e.map(e=>e*t*n+.5*(1-n)),a=i[0]*.2126+i[1]*.7152+i[2]*.0722,o=G.uWaterFog.value[0],s=[.05,.26,.42];return i.map((e,t)=>(a+(e-a)*r)*(1-o)+s[t]*o)}function pt(e,t){return e[0]=t[0],e[1]=t[1],e[2]=t[2],e[3]=t[4],e[4]=t[5],e[5]=t[6],e[6]=t[8],e[7]=t[9],e[8]=t[10],e}function mt(e,t){let n=t[0],r=t[1],i=t[2],a=t[3],o=n+n,s=r+r,c=i+i,l=n*o,u=r*o,d=r*s,f=i*o,p=i*s,m=i*c,h=a*o,g=a*s,_=a*c;return e[0]=1-d-m,e[3]=u-_,e[6]=f+g,e[1]=u+_,e[4]=1-l-m,e[7]=p-h,e[2]=f-g,e[5]=p+h,e[8]=1-l-d,e}function ht(e,t){return e[0]=t[0],e[1]=t[1],e[2]=t[2],e[3]=t[3],e[4]=t[4],e[5]=t[5],e[6]=t[6],e[7]=t[7],e[8]=t[8],e}function gt(e,t,n,r,i,a,o,s,c,l){return e[0]=t,e[1]=n,e[2]=r,e[3]=i,e[4]=a,e[5]=o,e[6]=s,e[7]=c,e[8]=l,e}function _t(e){return e[0]=1,e[1]=0,e[2]=0,e[3]=0,e[4]=1,e[5]=0,e[6]=0,e[7]=0,e[8]=1,e}function vt(e,t){let n=t[0],r=t[1],i=t[2],a=t[3],o=t[4],s=t[5],c=t[6],l=t[7],u=t[8],d=u*o-s*l,f=-u*a+s*c,p=l*a-o*c,m=n*d+r*f+i*p;return m?(m=1/m,e[0]=d*m,e[1]=(-u*r+i*l)*m,e[2]=(s*r-i*o)*m,e[3]=f*m,e[4]=(u*n-i*c)*m,e[5]=(-s*n+i*a)*m,e[6]=p*m,e[7]=(-l*n+r*c)*m,e[8]=(o*n-r*a)*m,e):null}function yt(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=n[0],p=n[1],m=n[2],h=n[3],g=n[4],_=n[5],v=n[6],y=n[7],b=n[8];return e[0]=f*r+p*o+m*l,e[1]=f*i+p*s+m*u,e[2]=f*a+p*c+m*d,e[3]=h*r+g*o+_*l,e[4]=h*i+g*s+_*u,e[5]=h*a+g*c+_*d,e[6]=v*r+y*o+b*l,e[7]=v*i+y*s+b*u,e[8]=v*a+y*c+b*d,e}function bt(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=n[0],p=n[1];return e[0]=r,e[1]=i,e[2]=a,e[3]=o,e[4]=s,e[5]=c,e[6]=f*r+p*o+l,e[7]=f*i+p*s+u,e[8]=f*a+p*c+d,e}function xt(e,t,n){let r=t[0],i=t[1],a=t[2],o=t[3],s=t[4],c=t[5],l=t[6],u=t[7],d=t[8],f=Math.sin(n),p=Math.cos(n);return e[0]=p*r+f*o,e[1]=p*i+f*s,e[2]=p*a+f*c,e[3]=p*o-f*r,e[4]=p*s-f*i,e[5]=p*c-f*a,e[6]=l,e[7]=u,e[8]=d,e}function St(e,t,n){let r=n[0],i=n[1];return e[0]=r*t[0],e[1]=r*t[1],e[2]=r*t[2],e[3]=i*t[3],e[4]=i*t[4],e[5]=i*t[5],e[6]=t[6],e[7]=t[7],e[8]=t[8],e}function Ct(e,t){let n=t[0],r=t[1],i=t[2],a=t[3],o=t[4],s=t[5],c=t[6],l=t[7],u=t[8],d=t[9],f=t[10],p=t[11],m=t[12],h=t[13],g=t[14],_=t[15],v=n*s-r*o,y=n*c-i*o,b=n*l-a*o,x=r*c-i*s,S=r*l-a*s,C=i*l-a*c,w=u*h-d*m,T=u*g-f*m,E=u*_-p*m,D=d*g-f*h,O=d*_-p*h,k=f*_-p*g,A=v*k-y*O+b*D+x*E-S*T+C*w;return A?(A=1/A,e[0]=(s*k-c*O+l*D)*A,e[1]=(c*E-o*k-l*T)*A,e[2]=(o*O-s*E+l*w)*A,e[3]=(i*O-r*k-a*D)*A,e[4]=(n*k-i*E+a*T)*A,e[5]=(r*E-n*O-a*w)*A,e[6]=(h*C-g*S+_*x)*A,e[7]=(g*b-m*C-_*y)*A,e[8]=(m*S-h*b+_*v)*A,e):null}var wt=class extends Array{constructor(e=1,t=0,n=0,r=0,i=1,a=0,o=0,s=0,c=1){return super(e,t,n,r,i,a,o,s,c),this}set(e,t,n,r,i,a,o,s,c){return e.length?this.copy(e):(gt(this,e,t,n,r,i,a,o,s,c),this)}translate(e,t=this){return bt(this,t,e),this}rotate(e,t=this){return xt(this,t,e),this}scale(e,t=this){return St(this,t,e),this}multiply(e,t){return t?yt(this,e,t):yt(this,this,e),this}identity(){return _t(this),this}copy(e){return ht(this,e),this}fromMatrix4(e){return pt(this,e),this}fromQuaternion(e){return mt(this,e),this}fromBasis(e,t,n){return this.set(e[0],e[1],e[2],t[0],t[1],t[2],n[0],n[1],n[2]),this}inverse(e=this){return vt(this,e),this}getNormalMatrix(e){return Ct(this,e),this}},Tt=0;function Et(e,t,n){for(let r=0,i=e.length;r<i;r++){let i=e[r];i&&i({mesh:t,camera:n})}}var Dt=class extends N{constructor(e,{geometry:t,program:n,mode:r=e.TRIANGLES,frustumCulled:i=!0,renderOrder:a=0}={}){super(),e.canvas||console.error(`gl not passed as first argument to Mesh`),this.gl=e,this.id=Tt++,this.geometry=t,this.program=n,this.mode=r,this.frustumCulled=i,this.renderOrder=a,this.modelViewMatrix=new M,this.normalMatrix=new wt,this.beforeRenderCallbacks=[],this.afterRenderCallbacks=[]}onBeforeRender(e){return this.beforeRenderCallbacks.push(e),this}onAfterRender(e){return this.afterRenderCallbacks.push(e),this}draw({camera:e}={}){e&&(this.program.uniforms.modelMatrix||Object.assign(this.program.uniforms,{modelMatrix:{value:null},viewMatrix:{value:null},modelViewMatrix:{value:null},normalMatrix:{value:null},projectionMatrix:{value:null},cameraPosition:{value:null}}),this.program.uniforms.projectionMatrix.value=e.projectionMatrix,this.program.uniforms.cameraPosition.value=e.worldPosition,this.program.uniforms.viewMatrix.value=e.viewMatrix,this.modelViewMatrix.multiply(e.viewMatrix,this.worldMatrix),this.normalMatrix.getNormalMatrix(this.modelViewMatrix),this.program.uniforms.modelMatrix.value=this.worldMatrix,this.program.uniforms.modelViewMatrix.value=this.modelViewMatrix,this.program.uniforms.normalMatrix.value=this.normalMatrix),Et(this.beforeRenderCallbacks,this,e);let t=this.program.cullFace&&this.worldMatrix.determinant()<0;this.program.use({flipFaces:t})&&(this.geometry.draw({mode:this.mode,program:this.program}),Et(this.afterRenderCallbacks,this,e))}},Ot=class{constructor(e){this.gfx=e,this.supported=null,this.frame=-1,this.width=this.height=0,e.renderer.addRestoreHandler(()=>this.restore())}restore(){if(this.frame=-1,!this.supported)return;let e=this.gfx.gl,t=e.renderer;this.buffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.buffer}),e.framebufferTexture2D(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.TEXTURE_2D,this.texture.texture,0),e.drawBuffers([e.NONE]),e.readBuffer(e.NONE),t.bindFramebuffer()}init(){let e=this.gfx.gl,t=e.renderer;this.supported=!1,this.buffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.buffer}),e.drawBuffers([e.NONE]),e.readBuffer(e.NONE),t.bindFramebuffer();let r=e.getParameter(e.DEPTH_BITS),i=r===16?[[e.DEPTH_COMPONENT16,e.DEPTH_COMPONENT,e.UNSIGNED_SHORT]]:r===32?[[e.DEPTH32F_STENCIL8,e.DEPTH_STENCIL,e.FLOAT_32_UNSIGNED_INT_24_8_REV],[e.DEPTH_COMPONENT32F,e.DEPTH_COMPONENT,e.FLOAT]]:[[e.DEPTH24_STENCIL8,e.DEPTH_STENCIL,e.UNSIGNED_INT_24_8],[e.DEPTH_COMPONENT24,e.DEPTH_COMPONENT,e.UNSIGNED_INT]];for(let[t,r,a]of i){let i=new n(e,{width:1,height:1,internalFormat:t,format:r,type:a,generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST,flipY:!1});i.update(),e.bindFramebuffer(e.DRAW_FRAMEBUFFER,this.buffer),e.framebufferTexture2D(e.DRAW_FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.TEXTURE_2D,i.texture,0);let o=e.checkFramebufferStatus(e.DRAW_FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE;o&&e.blitFramebuffer(0,0,1,1,0,0,1,1,e.DEPTH_BUFFER_BIT,e.NEAREST);let s=e.getError();if(e.bindFramebuffer(e.FRAMEBUFFER,null),o&&s===e.NO_ERROR){this.texture=i,this.supported=!0;return}i.remove()}e.deleteFramebuffer(this.buffer)}capture(){if(this.supported===null&&this.init(),!this.supported)return!1;let e=this.gfx.gl,t=e.drawingBufferWidth,n=e.drawingBufferHeight;return(t!==this.width||n!==this.height)&&(this.width=this.texture.width=t,this.height=this.texture.height=n,this.texture.needsUpdate=!0,this.texture.update(),this.frame=-1),this.frame!==this.gfx.frameId&&(e.bindFramebuffer(e.DRAW_FRAMEBUFFER,this.buffer),e.blitFramebuffer(0,0,t,n,0,0,t,n,e.DEPTH_BUFFER_BIT,e.NEAREST),e.bindFramebuffer(e.FRAMEBUFFER,null),this.frame=this.gfx.frameId),!0}},kt=`
uniform sampler2D uWaterColor;
// Colour is already graded. Coverage is alpha for premultiplied colour,
// zero for additive light, or one for straight-alpha colour.
// W + T * (C + (1-a) * B) == (T*C + a*W) + (1-a) * (W + T*B).
// Preserve the water contribution W when an effect darkens its background.
vec4 compositeThroughWater(vec4 color, float coverage) {
    if (!uWaterActive) return color;
    vec2 uv = gl_FragCoord.xy / uWaterTargetSize;
    float surface = texture(uWaterDepth, uv).r;
    if (gl_FragCoord.z <= surface + 0.0000001) return color;
    color.rgb = absorbWater(color.rgb, coverage, surface);
    vec4 water = texture(uWaterColor, uv); // capture stores premultiplied colour
    color.rgb = color.rgb * (1.0 - water.a) + coverage * water.rgb;
    return color;
}
`,At=`
uniform sampler2D uWaterColor;
uniform bool uWaterReuseColor;
bool visibleWaterSurface(out bool captured) {
    vec2 size = vec2(textureSize(uWaterDepth, 0));
    ivec2 pixel = ivec2(gl_FragCoord.xy / uWaterTargetSize * size);
    float surface = texelFetch(uWaterDepth, pixel, 0).r;
    captured = surface < 1.0;
    vec2 samplePoint = (vec2(pixel) + 0.5) * uWaterTargetSize / size;
    vec2 slope = vec2(dFdx(gl_FragCoord.z), dFdy(gl_FragCoord.z));
    float projected = gl_FragCoord.z + dot(slope, samplePoint - gl_FragCoord.xy);
    // Leave room for MSAA's per-sample depth test and depth quantization.
    float tolerance = 0.5 * fwidth(gl_FragCoord.z) + 2.0 / 16777215.0;
    return surface == 1.0 || projected <= surface + tolerance;
}
`,jt=`#version 300 es
precision highp float;
void main() {}
`,Mt=class{constructor(e){this.gfx=e,this.gl=e.gl,this.width=this.height=1,this.reuseColor=!0,this.needsColor=!0,this.clearColor=new Float32Array(4),this.clearFarDepth=new Float32Array([0]),this.sceneDepth=e.sceneDepth=new Ot(e);let t=this.gl;this.depth=new n(t,{width:1,height:1,internalFormat:t.DEPTH_COMPONENT24,format:t.DEPTH_COMPONENT,type:t.UNSIGNED_INT,minFilter:t.NEAREST,magFilter:t.NEAREST,generateMipmaps:!1,flipY:!1}),this.depth.update(),this.exitDepth=new n(t,{width:1,height:1,internalFormat:t.DEPTH_COMPONENT24,format:t.DEPTH_COMPONENT,type:t.UNSIGNED_INT,minFilter:t.NEAREST,magFilter:t.NEAREST,generateMipmaps:!1,flipY:!1}),this.exitDepth.update(),this.color=new n(t,{width:1,height:1,internalFormat:t.RGBA8,minFilter:t.LINEAR,magFilter:t.LINEAR,generateMipmaps:!1,flipY:!1}),this.color.update(),this.effectUniforms={uWaterDepth:{value:this.depth},uWaterColor:{value:this.color},uWaterExitDepth:{value:this.exitDepth},uWaterActive:{value:!1},uWaterTargetSize:{value:[1,1]},uWaterClip:{value:[.1,600]},uWaterRayScale:{value:[1,1]},uWaterViewUp:{value:[0,1,0]},uWaterReuseColor:{value:!0}},this.fallback=new n(t,{image:new Uint8Array([255,255,255,255]),width:1,height:1,generateMipmaps:!1,minFilter:t.NEAREST,magFilter:t.NEAREST}),this.captureUniforms={uWaterDepth:{value:this.fallback},uWaterColor:{value:this.fallback},uWaterActive:{value:!1},uWaterExitDepth:{value:this.fallback},uWaterAbsorption:{value:!1},uWaterReuseColor:{value:!1},uWaterSurfacePass:{value:!1}},this.buffer=null,this.exitBuffer=null,this.initialized=!1,e.renderer.addRestoreHandler(()=>{this.initialized&&this.restore()})}get active(){return this.effectUniforms.uWaterActive.value}set active(e){this.effectUniforms.uWaterActive.value=e}restore(){let e=this.gl,t=e.renderer;if(this.buffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.buffer}),e.framebufferTexture2D(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.TEXTURE_2D,this.depth.texture,0),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this.color.texture,0),e.drawBuffers([e.COLOR_ATTACHMENT0]),this.colorEnabled=!0,!e.isContextLost()&&e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw Error(`Water surface framebuffer is incomplete`);if(this.exitBuffer=e.createFramebuffer(),t.bindFramebuffer({buffer:this.exitBuffer}),e.framebufferTexture2D(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.TEXTURE_2D,this.exitDepth.texture,0),e.drawBuffers([e.NONE]),e.readBuffer(e.NONE),!e.isContextLost()&&e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw Error(`Water exit framebuffer is incomplete`);t.bindFramebuffer()}attach(e,t){this.initialized||(this.initialized=!0,this.restore()),this.waterMesh=e,this.exitMesh=t,this.captureProgramUniforms={...e.program.uniforms,...this.captureUniforms},e.renderOrder=-5,this.trigger=new Dt(this.gl,{geometry:e.geometry,program:t.program,frustumCulled:!1,renderOrder:-20}),this.trigger.draw=({camera:e})=>this.capture(e),this.trigger.visible=!1,this.trigger.setParent(this.gfx.scene)}prepare(){this.needsColor=this.reuseColor,this.active&&!this.needsColor&&this.gfx.scene.traverse(e=>{if(!e.visible)return!0;e!==this.waterMesh&&e.draw&&e.program?.waterColor&&(this.needsColor=!0)})}capture(e){let t=this.gl,n=t.renderer,r=t.drawingBufferWidth,i=t.drawingBufferHeight,a=Math.ceil(r/2),o=Math.ceil(i/2),s=this.effectUniforms;s.uWaterClip.value[0]=e.near,s.uWaterClip.value[1]=e.far,s.uWaterRayScale.value[0]=1/e.projectionMatrix[0],s.uWaterRayScale.value[1]=1/e.projectionMatrix[5];let c=s.uWaterViewUp.value,l=e.worldMatrix;c[0]=l[1],c[1]=l[5],c[2]=l[9];let u=s.uWaterRayScale.value,d=-c[2]+Math.abs(c[0])*u[0]+Math.abs(c[1])*u[1],f=G.uWaterFog.value[0]<1&&(d>=0||d/Math.hypot(u[0],u[1],1)>-.15001);if(s.uWaterReuseColor.value=this.needsColor,(a!==this.width||o!==this.height)&&(this.width=this.depth.width=a,this.height=this.depth.height=o,this.depth.needsUpdate=!0,this.depth.update(),this.exitDepth.width=a,this.exitDepth.height=o,this.exitDepth.needsUpdate=!0,this.exitDepth.update(),this.color.width=a,this.color.height=o,this.color.needsUpdate=!0,this.color.update()),this.effectUniforms.uWaterTargetSize.value[0]=r,this.effectUniforms.uWaterTargetSize.value[1]=i,n.bindFramebuffer({buffer:this.buffer}),n.setViewport(a,o),n.setDepthMask(!0),this.colorEnabled!==this.needsColor&&(t.drawBuffers([this.needsColor?t.COLOR_ATTACHMENT0:t.NONE]),this.colorEnabled=this.needsColor),this.needsColor){t.clearBufferfv(t.COLOR,0,this.clearColor),t.clear(t.DEPTH_BUFFER_BIT);let n=this.waterMesh.program,r=n.uniforms,i=n.blendFunc.src,a=n.depthWrite;n.uniforms=this.captureProgramUniforms,n.blendFunc.src=void 0,n.depthWrite=!0;try{this.waterMesh.draw({camera:e})}finally{n.uniforms=r,n.blendFunc.src=i,n.depthWrite=a}}else t.clear(t.DEPTH_BUFFER_BIT),this.exitMesh.program.depthFunc=t.LEQUAL,this.exitMesh.draw({camera:e});f&&(n.bindFramebuffer({buffer:this.exitBuffer}),n.setDepthMask(!0),t.clearBufferfv(t.DEPTH,0,this.clearFarDepth),this.exitMesh.program.depthFunc=t.GEQUAL,this.exitMesh.draw({camera:e})),n.bindFramebuffer(),n.setViewport(r,i)}},Nt=[-.369949,-.615661,-.695772],K=[.89,-.2,.41],Pt=[1,.925,.8],Ft=[.56,.65,.8],q=.22,It=1.95,Lt=[.5,.57,.69],Rt=[.41,.41,.41],zt=[.63,.79,.93],Bt=[.565,.75,.925],Vt=[120,.0032,.22,0],Ht=[.13,.08,.19],Ut=[.19,.255,.38],Wt=[.08,.096,.132],Gt={ambient:[.4,.44,.58],groundAmbient:[.34,.3,.29],moonColor:[.84,.88,1],moonIntensity:.68,fillColor:[.95,.76,.52],fillIntensity:.28,fillDir:K},Kt={ambient:[.31,.37,.49],groundAmbient:[.2,.24,.34],moonColor:[.66,.78,1],moonIntensity:.32,fillColor:[.42,.53,.76],fillIntensity:.14,fillDir:K},qt={ambient:[.34,.3,.43],groundAmbient:[.24,.2,.31],moonColor:[.9,.93,1],moonIntensity:.65,fillColor:[.65,.58,.8],fillIntensity:.22,fillDir:[.664463,-.34202,.664463]};function J(e,t=1){return[e[0]**2.2*t,e[1]**2.2*t,e[2]**2.2*t]}var Y=`#version 300 es
precision highp float;
precision highp int;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
`,X=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
precision highp sampler2DArray;
precision highp sampler3D;
`+dt,Jt=`
vec2 texelAA(vec2 pixel, vec2 footprint) {
    vec2 boundary = floor(pixel + 0.5);
    return boundary + clamp((pixel - boundary) / clamp(footprint, 0.00001, 1.0), -0.5, 0.5);
}
`,Yt=`
vec3 toneMapDaylight(vec3 c) {
    vec3 col = max(c, vec3(0.0));
    float peak = max(col.r, max(col.g, col.b));
    const float knee = 0.62;
    if (peak <= knee) return col;
    float rawLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    const float ceilVal = 0.95;
    const float d = ceilVal - knee;
    float over = peak - knee;
    float newPeak = knee + d * over / (over + 0.72);
    col *= newPeak / peak;
    float g = 1.0 - 1.0 / (0.65 * max(0.0, rawLuma - 0.72) + 1.0);
    return mix(col, vec3(newPeak), g);
}
`,Z=`
uniform vec3 uAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uFillColor;
uniform vec3 uFillDir;
uniform vec4 uBlastCenters[4]; // xyz, light radius
uniform vec4 uBlastPower;
uniform float uBackroomsLighting; // 1 for Backrooms lighting, 0 under the sun
uniform highp sampler3D uLampVolume; // coarse winter spill
uniform vec3 uLampVolumeSize; // the volume's extent in cells: x, y, z
uniform highp sampler3D uBackroomsLampVol; // per cell: 0 solid, else 1 + light
uniform vec3 uBackroomsLampVolSize; // the volume's extent in cells: x, y, z
uniform vec3 uBackroomsLampColor; // a full-strength lamp, linear, flicker included
uniform vec3 uBackroomsAmbient; // what is left with every lamp out
uniform vec4 uBackroomsFlashPos; // the torch: the eye, and its strength in w (0 = off)
uniform vec3 uBackroomsFlashDir; // where it points, unit length
uniform float uTrainInterior;
uniform vec4 uTrainCars[6]; // front z, rear z, working lamps, spare
uniform bool uWinterNight;
uniform float uDaySky;      // 1 in outdoor daylight, 0 in Halloween/Backrooms
uniform float uTime;        // seconds (wrapped) for gentle water surface motion
`+ze+nt+`
// BACKROOMS LIGHTING. Ceiling lamps baked per cell with line of sight and
// smooth distance falloff (backrooms-lighting.js, setLampVolume),
// plus the player's torch.
//
// The lamp sample is taken half a cell out along the normal — at the centre of
// the air cell the face looks into, exactly, on the normal's axis — and blended
// across the face by hand. Only face-connected air cells in the interpolation
// cube contribute. Air cells that meet only at a diagonal across a wall seam
// cannot pass light to one another.
//
// The torch is a spot at the eye, and it needs no shadow: a light where the
// eye is can only reach what the eye can see. Its cone has a soft edge and a
// windowed falloff, and a little of it spills all round so the player never
// stands in pure black.
float backroomsLampAt(vec3 p, vec3 receiver, vec3 n, bool freeReceiver) {
    vec3 q = p - 0.5;
    vec3 b = floor(q);
    vec3 f = q - b;
    ivec3 hi = ivec3(uBackroomsLampVolSize) - 1;
    float energy[8];
    float weights[8];
    int air = 0;
    for (int i = 0; i < 8; i++) {
        ivec3 off = ivec3(i & 1, (i >> 1) & 1, i >> 2);
        ivec3 c = clamp(ivec3(b) + off, ivec3(0), hi);
        float v = texelFetch(uBackroomsLampVol, c, 0).r;
        if (v >= 0.5) air |= 1 << i;
        vec3 t = mix(1.0 - f, f, vec3(off));
        weights[i] = t.x * t.y * t.z;
        energy[i] = round((v - 1.0) * BACKROOMS_FIELD_SCALE) / BACKROOMS_FIELD_SCALE;
    }

    ivec3 side = ivec3(step(vec3(0.5), f));
    int connected = 1 << (side.x + 2 * side.y + 4 * side.z);
    if ((connected & air) == 0) return 0.0;
    if (air == 255) {
        connected = air;
    } else {
        for (int i = 0; i < 3; i++) {
            // Toggling the X, Y, or Z bit moves to a face neighbour. Masks
            // select the entries on each side before shifting them across.
            int adjacent = ((connected & 0x55) << 1) | ((connected & 0xaa) >> 1)
                         | ((connected & 0x33) << 2) | ((connected & 0xcc) >> 2)
                         | ((connected & 0x0f) << 4) | ((connected & 0xf0) >> 4);
            connected |= adjacent & air;
        }
    }

    float sum = 0.0, wsum = 0.0;
    for (int i = 0; i < 8; i++) {
        if ((connected & (1 << i)) == 0) continue;
        sum += weights[i] * energy[i];
        wsum += weights[i];
    }
    if (sum <= 0.0 || wsum <= 1e-5) return 0.0;
    for (int slot = 0; slot < uBackroomsShadowCount; slot++) {
        vec4 lamp = uBackroomsShadowLamps[slot];
        if (any(greaterThan(abs(p.xz - lamp.xz), BACKROOMS_FIELD_EXTENT))) continue;
        bool covered = backroomsPanelCovered(slot);
        float blocked = covered ? 1.0 : backroomsOcclusion(receiver, n, slot, freeReceiver);
        if (blocked <= 0.0) continue;
        float shade = 0.0;
        for (int i = 0; i < 8; i++) {
            if ((connected & (1 << i)) == 0) continue;
            ivec3 off = ivec3(i & 1, (i >> 1) & 1, i >> 2);
            ivec3 c = clamp(ivec3(b) + off, ivec3(0), hi);
            vec2 field = backroomsLampField(c, ivec2(lamp.xz), int(lamp.w), hi.y + 1);
            shade += weights[i] * (covered ? field.g : field.r);
        }
        sum -= shade * blocked;
    }
    if (sum <= 1e-5) return 0.0;
    return clamp(sum / wsum, 0.0, 254.0 / 170.0);
}

vec3 torchLight(vec3 nn, vec3 wpos) {
    vec3 L = wpos - uBackroomsFlashPos.xyz;
    float d = max(length(L), 1e-3);
    vec3 ld = L / d;
    float cone = smoothstep(0.87, 0.975, dot(ld, uBackroomsFlashDir));
    float win = clamp(1.0 - pow(d / 30.0, 4.0), 0.0, 1.0);
    float att = win * win / (1.0 + 0.04 * d * d);
    float ndl = 0.3 + 0.7 * max(dot(nn, -ld), 0.0);
    return vec3(1.0, 0.93, 0.8) * uBackroomsFlashPos.w * (cone * 2.4 + 0.12) * att * ndl;
}

vec3 backroomsLighting(vec3 nn, vec3 wpos, bool freeReceiver) {
    // Sample mesh edges at the same position from both adjoining faces.
    // Only a surface inside a voxel needs a small offset to escape it.
    vec3 samplePoint = wpos;
    if (freeReceiver) {
        ivec3 cell = clamp(ivec3(floor(wpos)), ivec3(0), ivec3(uBackroomsLampVolSize) - 1);
        if (texelFetch(uBackroomsLampVol, cell, 0).r < 0.5) samplePoint += nn * 0.03;
    } else {
        samplePoint += nn * 0.5;
    }
    float lamp = backroomsLampAt(samplePoint, wpos, nn, freeReceiver);
    return uBackroomsAmbient + uBackroomsLampColor * lamp + torchLight(nn, wpos);
}

bool inTrainInterior(vec3 nn, vec3 wpos) {
    vec3 p = wpos + nn * 0.03;
    return uTrainInterior > 0.5 && p.x > 37.0 && p.x < 44.0 && p.y > 25.0 && p.y < 30.0
        && p.z > uTrainCars[5].x && p.z < uTrainCars[0].y;
}

vec3 trainInteriorLighting(vec3 nn, vec3 wpos) {
    float light = 0.075; // vestibules
    for (int i = 0; i < 6; i++) {
        vec4 car = uTrainCars[i];
        if (wpos.z < car.x || wpos.z > car.y) continue;
        light = 0.0015; // a sealed car with failed lights
        if (car.z > 0.5) {
            vec3 a = vec3(40.5, 29.6, car.x + 4.5), b = vec3(40.5, 29.6, car.x + 10.5);
            float da = length(wpos - a), db = length(wpos - b);
            light = 0.12 + 1.6 / (1.0 + 0.09 * da * da) + 1.6 / (1.0 + 0.09 * db * db);
        }
    }
    return vec3(0.92, 0.96, 1.0) * light + torchLight(nn, wpos);
}

// Held items with Backrooms lighting: lit by the lamps where the eye is
// (the item is a hand's length from it, and sampling at its own surface
// would reach into the wall the player leans on), faces turned up a little
// brighter — and NOT by the torch, which shines away from its own body.
vec3 heldBackroomsLighting(vec3 nn) {
    float lamp = backroomsLampAt(uBackroomsFlashPos.xyz, uBackroomsFlashPos.xyz, vec3(0.0), false);
    return uBackroomsAmbient + uBackroomsLampColor * lamp * (0.65 + 0.35 * nn.y);
}

// Winter fixtures share a four-block R8 grid. Sample just outside the face
// so surfaces facing a lamp pick up more of its warm light.
vec3 winterLight(vec3 n, vec3 wpos) {
    if (!uWinterNight) return vec3(0.0);
    float spill = texture(uLampVolume, (wpos + n * 1.25) / (${4 .toFixed(1)} * uLampVolumeSize)).r;
    return spill * vec3(2.4, 1.12, 0.36);
}

vec3 blastLight(vec3 n, vec3 wpos) {
    vec3 light = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        if (uBlastPower[i] <= 0.001) continue;
        vec3 delta = uBlastCenters[i].xyz - wpos;
        float d = length(delta);
        float reach = max(0.0, 1.0 - d / uBlastCenters[i].w);
        float facing = 0.22 + 0.78 * max(dot(n, delta / max(d, 0.01)), 0.0);
        light += vec3(1.0, 0.47, 0.12) * uBlastPower[i] * reach * reach * facing;
    }
    return light;
}

vec3 diffuseLightAOSh(vec3 n, vec3 wpos, float aoLinear, out float outSh) {
    vec3 nn = normalize(n);
    outSh = 0.0;
    if (uBackroomsLighting > 0.5) return backroomsLighting(nn, wpos, false) * aoLinear;
    if (inTrainInterior(nn, wpos)) return (trainInteriorLighting(nn, wpos) + blastLight(nn, wpos)) * aoLinear;
    // Bias hemisphere slightly toward sky on vertical walls so shaded concrete
    // stays airy cool sky-blue while neutral ground bounce anchors undersides.
    float hemi = smoothstep(-0.85, 0.75, nn.y);
    vec3 ambient = mix(uGroundAmbient, uAmbient, hemi);
    // Split AO: keep full-depth AO on ambient/fill light (slightly steeper
    // curve so airy sky shadows retain crisp sculptural grounding under eaves,
    // foundations, and terraced terrain), and warm contact relief in direct sun.
    float ambAO = pow(max(aoLinear, 0.0001), 1.08);
    vec3 sunAO = mix(vec3(0.28, 0.25, 0.22), vec3(1.0), aoLinear);
    float ndl = max(dot(nn, -uSunDir), 0.0);
    float faceBias = 1.0 + 0.06 * max(nn.y, 0.0) + 0.12 * max(nn.x, 0.0) - 0.10 * max(nn.z, 0.0);
    float sunNdl = ndl > 0.0 ? pow(ndl, 0.58) * faceBias : 0.0;
    float sh = ndl > 0.0 ? sunShadow(wpos, nn) : 0.0;
    outSh = sh;
    // Damp cool sky-blue ambient on directly sunlit vertical walls so golden
    // sunlight stays pure on brick/wood/spire while +Y horizontal treads keep
    // full bright sky-dome fill for crisp tread-vs-riser step contrast.
    float ambScale = 1.0 - 0.22 * sh * min(1.0, sunNdl) * (1.0 - max(nn.y, 0.0));
    vec3 lit = (ambient * ambScale + uFillColor * max(dot(nn, -uFillDir), 0.0)) * ambAO
        + (winterLight(nn, wpos) + blastLight(nn, wpos)) * mix(0.5, 1.0, aoLinear);
    if (sunNdl > 0.0) lit += uSunColor * sunNdl * sh * sunAO;
    return lit;
}

vec3 diffuseLightAO(vec3 n, vec3 wpos, float aoLinear) {
    float sh;
    return diffuseLightAOSh(n, wpos, aoLinear, sh);
}

// Post-tonemap contact occlusion for outdoor voxels so the highlight shoulder
// does not compress away concave step/eave relief on bright sunlit surfaces
// while giving shaded terraces and overhangs crisp voxel depth.
float voxelContactAO(float aoLinear) {
    if (uBackroomsLighting > 0.5 || uTrainInterior > 0.5) return 1.0;
    return mix(0.82, 1.0, aoLinear);
}

vec3 diffuseLight(vec3 n, vec3 wpos) {
    return diffuseLightAO(n, wpos, 1.0);
}

// Same, for a surface that does NOT sit on the voxel grid — anything that
// yaws, rolls or tumbles. Identical but for the shadow lookup it reaches for:
// the block-snapped one is built around axis-aligned faces and bands on a
// rotated one, which is the whole argument in shadows.js. Both lookups read
// the live near shadow map, so bodies receive shadows from the world and
// other bodies. Every instanced body in the game (creepers, villagers, the
// aeroplane, ordnance, debris) wants this; the world, the placement highlight
// and anything else drawn on the grid want diffuseLight above.
vec3 diffuseLightFree(vec3 n, vec3 wpos, float shadowNormalOffset) {
    vec3 nn = normalize(n);
    if (uBackroomsLighting > 0.5) return backroomsLighting(nn, wpos, true);
    if (inTrainInterior(nn, wpos)) return trainInteriorLighting(nn, wpos) + blastLight(nn, wpos);
    float hemi = smoothstep(-0.85, 0.75, nn.y);
    vec3 ambient = mix(uGroundAmbient, uAmbient, hemi);
    float ndl = max(dot(nn, -uSunDir), 0.0);
    float faceBias = 1.0 + 0.06 * max(nn.y, 0.0) + 0.12 * max(nn.x, 0.0) - 0.10 * max(nn.z, 0.0);
    float sunNdl = ndl > 0.0 ? pow(ndl, 0.58) * faceBias : 0.0;
    float sh = ndl > 0.0 ? sunShadowFree(wpos + nn * shadowNormalOffset, nn) : 0.0;
    float ambScale = 1.0 - 0.22 * sh * min(1.0, sunNdl) * (1.0 - max(nn.y, 0.0));
    vec3 lit = ambient * ambScale + winterLight(nn, wpos) + blastLight(nn, wpos);
    if (sunNdl > 0.0) lit += uSunColor * sunNdl * sh;
    lit += uFillColor * max(dot(nn, -uFillDir), 0.0);
    return lit;
}

vec3 diffuseLightFree(vec3 n, vec3 wpos) {
    return diffuseLightFree(n, wpos, 0.0);
}

// Same, for the handful of surfaces that were flagged receiveShadows: false.
vec3 diffuseLightUnshadowed(vec3 n) {
    vec3 nn = normalize(n);
    if (uBackroomsLighting > 0.5) return uBackroomsAmbient + uBackroomsLampColor * 0.25;
    vec3 ambient = mix(uGroundAmbient, uAmbient, smoothstep(-0.85, 0.75, nn.y));
    float ndl = max(dot(nn, -uSunDir), 0.0);
    float faceBias = 1.0 + 0.06 * max(nn.y, 0.0) + 0.12 * max(nn.x, 0.0) - 0.10 * max(nn.z, 0.0);
    float sunNdl = ndl > 0.0 ? pow(ndl, 0.58) * faceBias : 0.0;
    float ambScale = 1.0 - 0.22 * min(1.0, sunNdl) * (1.0 - max(nn.y, 0.0));
    return ambient * ambScale
        + (sunNdl > 0.0 ? uSunColor * sunNdl : vec3(0.0))
        + uFillColor * max(dot(nn, -uFillDir), 0.0);
}
`+Yt+`
vec3 gammaOut(vec3 c) {
    return pow(toneMapDaylight(c), vec3(0.4545454545));
}
`,Q=.5/16,Xt=new Set([`glow`,`iPrev1`,`iPrev2`,`iCur1`,`iCur2`,`iCur3`]),Zt=Y+`
uniform mat4 modelMatrix;
uniform int uPoseMode;
uniform int uTileMode; // 0: baked uv, 1: per-face packed tiles in iCur3.y
uniform float uDebrisAlpha;
uniform float uDebrisTime;
uniform vec2 uShadowScale; // x: shadow-pass scale multiplier, y: colour-pass receiver normal offset factor

in vec3 position;
in vec3 normal;
in vec2 uv;
in float glow;
in vec4 iPrev1;     // debris prev: xyz pos, w scale
in vec4 iPrev2;     // debris prev: xyz euler, w tile + gen * 256
in vec4 iCur1;      // rigid: xyz pos, w scale | debris cur: xyz pos, w scale (<0 recovery)
in vec4 iCur2;      // rigid: xyzw quat        | debris cur: xyz euler/dest, w tile + gen * 256
in vec4 iCur3;      // rigid: x effect, y packed tiles (uint bitcast)

out vec2 vUv;
out vec3 vNormal;
out vec3 vWorld;
out float vEffect;
out float vGlow;
flat out int vTile;

vec3 quatRotate(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
    // Read gl_VertexID once near the top of main() (see notes/webgl-shaders.md).
    int vid = gl_VertexID;
    vEffect = 0.0;
    vGlow = 0.0;
    vTile = 0;

    if (uPoseMode == 0) {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormal = mat3(modelMatrix) * normal;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
        return;
    }

    if (uPoseMode == 1) {
        vec3 wpos = quatRotate(position * iCur1.w, iCur2) + iCur1.xyz;
        if (uTileMode == 1) {
            int face = vid >> 2;
            int tiles = int(floatBitsToUint(iCur3.y));
            int tile = (face == 2) ? (tiles & 255)
                     : (face == 3) ? ((tiles >> 16) & 255)
                     : ((tiles >> 8) & 255);
            vec2 f = clamp(uv, vec2(${Q}), vec2(${1-Q}));
            vUv = (vec2(float(tile % 8), float(tile / 8)) + f)
                / vec2(8.0, ${D}.0);
        } else {
            vUv = uv;
        }
        vNormal = quatRotate(normal, iCur2);
        vWorld = wpos;
        vEffect = iCur3.x;
        vGlow = glow;
        gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.0);
        return;
    }

    // uPoseMode == 2: GPU-interpolated debris / sparks / kinematic recovery
    float curKey = floor(iCur2.w / 256.0);
    float prevKey = floor(iPrev2.w / 256.0);
    float a = (curKey == prevKey) ? uDebrisAlpha : 1.0;

    float scale;
    vec3 wpos0;
    vec3 rot;
    if (iCur1.w < 0.0) {
        // Kinematic recovery advances at render cadence from immutable birth/dest.
        float t = clamp((uDebrisTime - (-iCur1.w - 1.0)) / ${O}, 0.0, 1.0);
        if (t >= 1.0) {
            vUv = vec2(0.0);
            vNormal = vec3(0.0, 1.0, 0.0);
            vWorld = vec3(0.0);
            gl_Position = vec4(0.0);
            return;
        }
        float ease = 1.0 - pow(1.0 - t, 3.0);
        float swirl = sin(t * 3.14159265359) * (1.0 - t) * 0.22;
        vec3 delta = iCur2.xyz - iCur1.xyz;
        wpos0 = iCur1.xyz + delta * ease + vec3(-delta.z, 0.0, delta.x) * swirl;
        scale = 0.12 + 0.88 * ease;
        rot = fract(iCur2.xyz * vec3(0.754877, 0.569840, 0.438579) + curKey * 0.318310)
            * 6.28318530718 * (1.0 - ease);
    } else {
        scale = mix(iPrev1.w, iCur1.w, a);
        wpos0 = mix(iPrev1.xyz, iCur1.xyz, a);
        rot = mix(iPrev2.xyz, iCur2.xyz, a);
    }
    if (scale <= 0.0) {
        vUv = vec2(0.0);
        vNormal = vec3(0.0, 1.0, 0.0);
        vWorld = vec3(0.0);
        gl_Position = vec4(0.0);
        return;
    }

    vec3 sn = sin(rot);
    vec3 cs = cos(rot);
    mat3 rx = mat3(1.0, 0.0, 0.0,  0.0, cs.x, sn.x,  0.0, -sn.x, cs.x);
    mat3 ry = mat3(cs.y, 0.0, -sn.y,  0.0, 1.0, 0.0,  sn.y, 0.0, cs.y);
    mat3 rz = mat3(cs.z, sn.z, 0.0,  -sn.z, cs.z, 0.0,  0.0, 0.0, 1.0);
    mat3 rm = rz * ry * rx;

    int tile = int(iCur2.w - curKey * 256.0);
    vTile = tile;
    vec2 f = clamp(uv, vec2(${Q}), vec2(${1-Q}));
    vUv = (vec2(float(tile % 8), float(tile / 8)) + f)
        / vec2(8.0, ${D}.0);

    vec3 wpos = rm * (position * (scale * uShadowScale.x)) + wpos0;
    vNormal = rm * normal;
    vWorld = wpos;
    vEffect = scale * uShadowScale.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(wpos, 1.0);
}
`,Qt=X+Z+`
in vec2 vUv;
in vec3 vNormal;
in vec3 vWorld;
in float vEffect;
in float vGlow;
flat in int vTile;

uniform sampler2D uAtlas;
uniform int uMode;
uniform vec3 uEmissive;
uniform vec3 uFireworkColors[${w.length}];
out vec4 fragColor;

void main() {
    if (uMode == 5) {
        vec3 glow = uEmissive;
        if (vTile != 0) glow = uFireworkColors[vTile - 1];
        fragColor = colorGrade(vec4(pow(glow, vec3(0.4545454545)), 1.0));
        return;
    }
    vec4 tex = texture(uAtlas, vUv);
    if (uMode == 4 && tex.a < 0.3) discard;
    vec3 albedo = tex.rgb;
    if (uMode == 2) {
        albedo = mix(albedo, albedo * vec3(0.45, 0.72, 0.85), vEffect);
    }
    vec3 lit = albedo * diffuseLightFree(vNormal, vWorld, uMode == 4 ? vEffect : 0.0);
    if (uMode == 0) {
        lit += vec3(vEffect);
    } else if (uMode == 1) {
        lit += albedo * (vEffect * vGlow) * 2.2;
    } else if (uMode == 3) {
        float charge = smoothstep(0.05, 0.3, albedo.g - albedo.r);
        lit += albedo * charge * 1.2;
    }
    fragColor = colorGrade(vec4(gammaOut(lit), 1.0));
}
`,$t=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uAtlas;
uniform float uCutout;
out vec4 fragColor;
void main() {
    if (uCutout > 0.5 && texture(uAtlas, vUv).a < 0.3) discard;
    fragColor = vec4(1.0);
}
`,en=new Set([`iLine1`,`iLine2`,`iLine3`]),tn=Y+`
uniform vec3 cameraPosition;
uniform int uVfxMode;
uniform vec3 uStart;
uniform vec3 uEnd;
uniform float uRadius;
uniform vec3 uPoint;
uniform float uSize;

in vec2 aSide;  // ribbons: x in [0,1], y in [-1,1]; billboards: xy in [-1,1]
in vec4 iLine1; // tracer: tail+halfW | smoke: start+halfW | flash: pos+radius | flame: tail+width
in vec4 iLine2; // tracer: head+life  | smoke: end+life    | flash: bright+rot | flame: axis+length
in vec4 iLine3; // tracer: t0,t1,seed,pal | smoke: age,len,seed,opac | flame: time+seed

out vec2 vQuad;
out vec4 vData;
out vec4 vExtra;

void main() {
    vQuad = aSide;
    vData = vec4(0.0);
    vExtra = vec4(0.0);

    if (uVfxMode == 0) {
        // Instanced incandescent bullet tracer bolt in view space:
        // - Clips against the near plane so rounds passing the camera never flip.
        // - Extrudes rounded head/tail caps in the screen plane so receding
        //   first-person rounds stay sleek glowing comets rather than clipped wedges.
        // - Computes screen-projected aspect ratio so the ovoid nose is always isotropic.
        vec3 a = iLine1.xyz, b = iLine2.xyz;
        vec3 seg = b - a;
        float segLen = length(seg);
        vec3 along = segLen > 1e-5 ? seg / segLen : vec3(0.0, 0.0, -1.0);

        vec3 va = (viewMatrix * vec4(a, 1.0)).xyz;
        vec3 vb = (viewMatrix * vec4(b, 1.0)).xyz;
        const float nearZ = -0.12;
        if (va.z > nearZ && vb.z > nearZ) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
        }
        float tClipA = 0.0, tClipB = 1.0;
        if (va.z > nearZ) {
            tClipA = (nearZ - va.z) / (vb.z - va.z);
            va = mix(va, vb, tClipA);
        } else if (vb.z > nearZ) {
            tClipB = (nearZ - va.z) / (vb.z - va.z);
            vb = mix(va, vb, tClipB);
        }

        float za = max(-va.z, 0.12);
        float zb = max(-vb.z, 0.12);
        vec2 sa = va.xy / za;
        vec2 sb = vb.xy / zb;
        vec2 sDelta = sb - sa;
        float sLen = length(sDelta);
        vec2 fwd2 = sLen > 1e-4 ? sDelta / sLen : vec2(1.0, 0.0);
        vec2 side2 = vec2(-fwd2.y, fwd2.x);

        vec3 viewDir = normalize(-vb);
        vec3 viewAlong = normalize(mat3(viewMatrix) * along);
        float headOn = abs(dot(viewAlong, viewDir));

        float nearScale = smoothstep(0.35, 2.2, zb);
        float baseW = iLine1.w * mix(0.56, 1.0, nearScale) * mix(1.0, 0.78, headOn * headOn);
        float headW = max(baseW, zb * 0.0068);
        float tailW = min(max(baseW, za * 0.0068), headW * (za / zb));
        float w = mix(tailW, headW, aSide.x);
        float widthComp = clamp(baseW / max(headW, 1e-5), 0.52, 1.0);

        // Extend rounded caps in the view XY plane so foreshortened shots keep
        // a full isotropic glowing slug tip.
        float headPad = headW * 1.45;
        float tailPad = tailW * 0.35;
        vec3 vaExt = va - vec3(fwd2, 0.0) * tailPad;
        vec3 vbExt = vb + vec3(fwd2, 0.0) * headPad;
        vec3 vp = mix(vaExt, vbExt, aSide.x) + vec3(side2, 0.0) * (aSide.y * w);

        // Apparent projected length at head depth zb (matches segLen when broadside).
        float projLen = sLen * zb;
        float projTotal = projLen + headPad + headW * 0.35;
        float headU = (headW * 0.35 + projLen) / max(projTotal, 1e-4);

        float trA = mix(iLine3.x, iLine3.y, tClipA);
        float trB = mix(iLine3.x, iLine3.y, tClipB);
        vData = vec4(
            iLine2.w * widthComp,
            mix(trA - tailPad, trB + headPad, aSide.x),
            iLine3.z,
            iLine3.w
        );
        vExtra = vec4(headU, projTotal / max(headW, 1e-4), headOn, zb);
        gl_Position = projectionMatrix * vec4(vp, 1.0);
        return;
    }

    if (uVfxMode == 1) {
        // Instanced view-aligned muzzle flash billboard.
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = iLine1.xyz + (right * aSide.x + up * aSide.y) * iLine1.w;
        vData.xy = iLine2.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        return;
    }

    if (uVfxMode == 2) {
        // Instanced view-space rocket exhaust ribbon.
        vec3 axis = mat3(viewMatrix) * -iLine2.xyz;
        vec2 side = vec2(-axis.y, axis.x);
        side = length(side) > 0.001 ? normalize(side) : vec2(1.0, 0.0);
        vec4 p = viewMatrix * vec4(iLine1.xyz, 1.0);
        p.xyz += axis * aSide.x * iLine2.w;
        p.xy += side * aSide.y * iLine1.w;
        vData.xy = iLine3.xy;
        gl_Position = projectionMatrix * p;
        return;
    }

    if (uVfxMode == 3) {
        // Uniform-endpoint camera-aligned laser beam.
        vec3 axis = uEnd - uStart;
        vec3 p = uStart + axis * aSide.x;
        vec3 side = cross(normalize(axis), cameraPosition - p);
        float len = length(side);
        p += (len > 1e-4 ? side / len : vec3(1.0, 0.0, 0.0)) * aSide.y * uRadius;
        vData.x = aSide.x * length(axis);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        return;
    }

    if (uVfxMode == 5) {
        // Instanced ballistic vapor / smoke contrail ribbon behind a bullet.
        vec3 a = iLine1.xyz, b = iLine2.xyz;
        vec3 seg = b - a;
        float segLen = length(seg);
        vec3 along = segLen > 1e-5 ? seg / segLen : vec3(0.0, 0.0, -1.0);
        float age = iLine3.x;
        float travel = aSide.x * iLine3.y;

        // Subtle warm-air buoyancy lift as the wake diffuses, anchored tighter at endpoints.
        float midMask = sin(aSide.x * 3.14159265);
        vec3 p = mix(a, b, aSide.x);
        p.y += age * 0.22 * (0.35 + 0.65 * midMask);

        vec3 toCamMid = cameraPosition - 0.5 * (a + b);
        float midDist = max(length(toCamMid), 1e-4);
        vec3 sideRaw = cross(along, toCamMid);
        float sl = length(sideRaw);
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 side = sl > midDist * 1e-4 ? sideRaw / sl : camRight;

        vec3 toCam = cameraPosition - p;
        float dist = length(toCam);
        vec3 viewDir = dist > 1e-5 ? toCam / dist : vec3(0.0, 0.0, 1.0);
        float expand = 1.0 + age * 2.6;
        float w = max(iLine1.w * expand, dist * 0.0042);
        p += side * (aSide.y * w);

        vData = vec4(iLine3.w * iLine2.w, travel, iLine3.z, age);
        vExtra = vec4(iLine3.y, dist, abs(dot(along, viewDir)), iLine2.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        return;
    }

    // uVfxMode == 4: uniform look-at laser impact flare.
    vec3 f = normalize(cameraPosition - uPoint);
    vec3 ref = abs(f.y) > 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 r = normalize(cross(ref, f));
    vec3 u = cross(f, r);
    vec3 p = uPoint + (r * aSide.x + u * aSide.y) * uSize;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`,nn=X+`
${kt}
uniform int uVfxMode;
uniform float uMuzzleWidthScale;
uniform vec3 uCore;
uniform vec3 uEdge;
uniform float uPower;
uniform vec3 uSmokeTint;

in vec2 vQuad;
in vec4 vData;
in vec4 vExtra;
out vec4 fragColor;

void main() {
    if (uVfxMode == 0) {
        float intensity = vData.x;
        float travel = vData.y;
        float seed = vData.z;
        float palette = vData.w;
        float headU = vExtra.x;
        float aspect = vExtra.y;
        float headOn = vExtra.z;

        float y = abs(vQuad.y);
        float du = (vQuad.x - headU) * aspect;
        float bodyT = clamp(vQuad.x / max(headU, 1e-4), 0.0, 1.0);
        float tailFade = smoothstep(0.0, 0.32, bodyT);

        // Taper from a rounded slug nose down to a sharp luminous tail needle.
        float profile = mix(0.10, 1.0, pow(bodyT, 0.85));
        float noseDist = max(0.0, du);
        float quadEdge = (1.0 - smoothstep(0.72, 1.0, y))
                       * (1.0 - smoothstep(0.92, 1.42, noseDist));

        float rCore = length(vec2(noseDist * 1.15, y / max(profile * 0.34, 0.06)));
        float rMantle = length(vec2(noseDist * 0.86, y / max(profile * 0.68, 0.10)));
        float rHalo = length(vec2(noseDist * 0.68, y / mix(0.45, 1.0, bodyT)));

        // World-space-anchored phosphor shimmer & tiny shedding ember knots.
        float wakeMask = 1.0 - smoothstep(0.68, 0.98, bodyT);
        float w1 = sin(travel * 5.8 + seed * 13.7);
        float w2 = sin(travel * 14.3 - seed * 7.1 + vQuad.y * 2.4);
        float sparkle = 1.0 + (w1 * 0.24 + w2 * 0.16) * wakeMask;
        float embers = pow(max(0.0, 0.5 + 0.5 * sin(travel * 9.5 + seed * 5.3)
                                              * sin(travel * 23.0 - seed * 11.1)), 5.0);
        float emberBoost = embers * wakeMask * tailFade;

        float headFocus = bodyT * bodyT;
        float duNose = du > 0.0 ? du * 1.55 : du * 0.72;
        float headHotspot = exp(-(duNose * duNose + y * y * 10.5)) * quadEdge * headFocus;
        float coreShape = exp(-rCore * rCore * 4.2);
        float core = clamp(coreShape * mix(0.28, 1.0, bodyT * bodyT) * sparkle + headHotspot * 1.05, 0.0, 1.75);

        float mantleShape = (1.0 - smoothstep(0.12, 1.0, rMantle)) * exp(-rMantle * 1.05);
        float mantle = mantleShape * mix(0.22, 1.0, pow(bodyT, 1.15)) * (sparkle + emberBoost * 0.75);

        float haloShape = pow(max(0.0, 1.0 - rHalo), 2.1);
        float noseHalo = exp(-(du * du * 0.42 + y * y * 2.4)) * quadEdge * headFocus * (0.55 + 0.42 * headOn);
        float halo = haloShape * mix(0.14, 0.95, bodyT * bodyT) + noseHalo;

        float mask = tailFade * intensity;
        if ((core + mantle + halo) * mask < 0.003) discard;

        // 0: golden-amber (rifles/SMG) | 1: hot tungsten white-gold (AWP/belted/ricochet)
        // 2: crimson-orange (soldiers) | 3: fiery copper-ember (buckshot pellets)
        vec3 cCore = vec3(1.0, 0.98, 0.88);
        vec3 cMantle = vec3(1.0, 0.52, 0.09);
        vec3 cHalo = vec3(1.0, 0.32, 0.03);
        if (palette > 0.5 && palette < 1.5) {
            cCore = vec3(1.0, 0.99, 0.95);
            cMantle = vec3(1.0, 0.76, 0.24);
            cHalo = vec3(1.0, 0.48, 0.10);
        } else if (palette >= 1.5 && palette < 2.5) {
            cCore = vec3(1.0, 0.90, 0.82);
            cMantle = vec3(1.0, 0.20, 0.06);
            cHalo = vec3(0.95, 0.06, 0.02);
        } else if (palette >= 2.5) {
            cCore = vec3(1.0, 0.92, 0.72);
            cMantle = vec3(1.0, 0.40, 0.06);
            cHalo = vec3(0.90, 0.20, 0.02);
        }

        // Premultiplied alpha: core & mantle carry coverage to stay vivid against
        // bright daylight sky & snow while the outer halo behaves like additive bloom.
        vec3 rgb = (cCore * core * 1.55 + cMantle * mantle * 1.48 + cHalo * halo * 0.92) * mask;
        float alpha = clamp((core * 0.76 + mantle * 0.70 + halo * 0.14) * mask, 0.0, 0.96);
        fragColor = colorGradePremultiplied(vec4(rgb, alpha));
        fragColor = compositeThroughWater(fragColor, fragColor.a);
        return;
    }

    if (uVfxMode == 1) {
        float r = length(vQuad);
        if (r > 1.0) discard;
        float a = atan(vQuad.y, vQuad.x) + vData.y;
        float core = exp(-r * 7.0);
        float p1 = pow(max(0.0, cos(a * 2.0)), 10.0);
        float p2 = pow(max(0.0, cos(a * 3.0 + 0.9)), 6.0);
        float petals = (p1 + p2 * 0.7) * exp(-r * 2.4);
        float edge = 1.0 - smoothstep(0.7, 1.0, r);
        float i = (core * 1.7 + petals * 0.8) * edge * vData.x;
        vec3 col = mix(vec3(1.0, 0.40, 0.08), vec3(1.0, 0.97, 0.86), min(1.0, core * 1.9));
        fragColor = compositeThroughWater(colorGradeAdditive(vec4(col * i, 1.0)), 0.0);
        return;
    }

    if (uVfxMode == 2) {
        float t = vQuad.x;
        float vTime = vData.x, vSeed = vData.y;
        float ripple = sin(t * 34.0 - vTime * 110.0 + vSeed) * 0.09
            + sin(t * 79.0 - vTime * 173.0) * 0.045;
        float width = (0.27 + sin(pow(t, 0.7) * 3.14159) * 0.63)
            * pow(1.0 - t, 0.42) * (1.0 + ripple);
        float edge = 1.0 - smoothstep(width * 0.45, width, abs(vQuad.y));
        float core = 1.0 - smoothstep(width * 0.10, width * 0.52, abs(vQuad.y));
        float diamonds = pow(0.5 + 0.5 * cos(t * 44.0 - vTime * 12.0), 8.0);
        vec3 outer = mix(vec3(0.24, 0.48, 1.0), vec3(1.0, 0.20, 0.012), smoothstep(0.02, 0.38, t));
        vec3 color = mix(outer, vec3(1.0, 0.96, 0.72), core * (0.82 + diamonds * 0.18));
        float fade = 1.0 - smoothstep(0.62, 1.0, t);
        float alpha = edge * fade * 0.88;
        fragColor = colorGradePremultiplied(vec4(color * alpha * (1.1 + diamonds * core * 0.35), alpha * 0.38));
        fragColor = compositeThroughWater(fragColor, fragColor.a);
        return;
    }

    if (uVfxMode == 3) {
        float width = min(1.0, uMuzzleWidthScale + 4.0 * vData.x);
        float r = abs(vQuad.y) / width;
        float t = max(0.0, 1.0 - r);
        float halo = t * t * sqrt(t);
        float core = pow(t, 8.0);
        fragColor = colorGradeAdditive(vec4((uEdge * halo + uCore * core) * uPower, 1.0));
        fragColor = compositeThroughWater(fragColor, 0.0);
        return;
    }

    if (uVfxMode == 5) {
        float strength = vData.x;
        float travel = vData.y;
        float seed = vData.z;
        float age = vData.w;
        float totalLen = vExtra.x;
        float camDist = vExtra.y;
        float headOn = vExtra.z;
        float lifeFrac = vExtra.w;

        // Fade in cleanly past the muzzle and soften near the camera so rapid
        // first-person fire never obscures the player's crosshair.
        float muzzleFade = smoothstep(0.6, 2.4, travel);
        float tipStart = max(0.0, totalLen - 0.8);
        float tipFade = 1.0 - smoothstep(tipStart, max(tipStart + 0.01, totalLen), travel);
        float camFade = smoothstep(0.9, 2.6, camDist);
        float angleFade = mix(1.0, 0.45, smoothstep(0.85, 0.995, headOn));

        // Organic helical curl & wispy breakup anchored in world travel distance.
        float drift = age * 1.5;
        float curl = (sin(travel * 1.35 + seed * 7.3 + drift) * 0.26
                    + sin(travel * 3.4 - seed * 11.1 + drift * 1.7) * 0.15)
                    * min(1.0, 0.28 + age * 2.4);
        float y = abs(vQuad.y - curl);

        float p1 = 0.5 + 0.5 * sin(travel * 2.1 + seed * 17.0 - age * 2.4);
        float p2 = 0.5 + 0.5 * sin(travel * 5.7 - seed * 9.4 + vQuad.y * 2.0 + age * 3.6);
        float wisps = mix(0.62, 1.0, p1 * 0.6 + p2 * 0.4);
        float dissolve = smoothstep(1.0 - lifeFrac, 1.0 - lifeFrac + 0.58, wisps * 0.85 + 0.15);

        float width = mix(0.52, 0.92, 1.0 - lifeFrac) * (0.76 + 0.24 * p1);
        float crossProfile = (1.0 - smoothstep(width * 0.08, width, y))
                           * (1.0 - smoothstep(0.76, 1.0, abs(vQuad.y)));

        float a = crossProfile * wisps * dissolve * muzzleFade * tipFade * camFade * angleFade * strength;
        if (a < 0.002) discard;

        // Brief warm glow right behind the fresh round, cooling into ambient-tinted vapor.
        float heatStart = max(0.0, totalLen - 6.0);
        float freshHeat = exp(-age * 16.0) * smoothstep(heatStart, max(heatStart + 0.01, totalLen), travel);
        vec3 col = mix(uSmokeTint, vec3(1.0, 0.74, 0.42), freshHeat * 0.55);

        fragColor = colorGradePremultiplied(vec4(col * a, a * 0.84));
        fragColor = compositeThroughWater(fragColor, fragColor.a);
        return;
    }

    // uVfxMode == 4: laser flare
    float d = length(vQuad);
    if (d > 1.0) discard;
    float t = 1.0 - d;
    fragColor = colorGradeAdditive(vec4((uEdge * t * t + uCore * pow(t, 5.0)) * uPower, 1.0));
    fragColor = compositeThroughWater(fragColor, 0.0);
}
`,rn=Y+`
uniform mat4 modelMatrix;
in vec3 position;
in vec3 normal;
in vec2 uv;
out vec3 vLocal;
out vec3 vNormal;
out vec3 vWorld;
out vec2 vUv;
void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vLocal = position;
    vWorld = wp.xyz;
    vNormal = mat3(modelMatrix) * normal;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
}
`,an=X+Z+`
${kt}
in vec3 vLocal;
in vec3 vNormal;
in vec3 vWorld;
in vec2 vUv;
uniform sampler2D uAtlas;
uniform vec3 uDiffuse;
uniform vec3 uEmissive;
uniform float uOpacity;
uniform float uTextured;
uniform float uDashedOutline;
out vec4 fragColor;
void main() {
    if (uDashedOutline > 0.5) {
        vec3 p = abs(vLocal);
        float edge = max(min(p.x, p.y), max(min(p.x, p.z), min(p.y, p.z)));
        float aa = max(fwidth(edge), 0.001);
        float outline = smoothstep(0.472 - aa, 0.472 + aa, edge);
        // The smallest coordinate runs along each edge, keeping dashes aligned
        // across adjoining faces and joined at cube corners.
        float along = min(p.x, min(p.y, p.z)) * 6.0;
        float dashAA = max(fwidth(along), 0.001);
        float dash = 1.0 - smoothstep(0.3 - dashAA, 0.3 + dashAA, abs(fract(along + 0.5) - 0.5));
        outline *= dash;
        vec3 albedo = texture(uAtlas, vUv).rgb;
        vec3 color = gammaOut(albedo * (diffuseLightUnshadowed(vNormal) + 0.25));
        fragColor = compositeThroughWater(
            colorGrade(vec4(mix(color, vec3(1.0, 0.94, 0.72), outline), mix(uOpacity, 0.95, outline))),
            1.0);
        return;
    }
    vec3 c;
    if (uTextured > 0.5) {
        vec3 t = texture(uAtlas, vUv).rgb;
        c = uDiffuse * t * diffuseLightUnshadowed(vNormal) + t * uEmissive;
    } else {
        c = uDiffuse * diffuseLight(vNormal, vWorld) + uEmissive;
    }
    fragColor = compositeThroughWater(colorGrade(vec4(gammaOut(c), uOpacity)), 1.0);
}
`,on=new Set([`color`,`uv`]),sn=Y+`
uniform mat4 modelMatrix;
in vec3 position;
in vec3 color;
in vec2 uv;
out vec3 vColor;
out vec2 vUv;
void main() {
    vColor = color;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`,cn=X+`
in vec3 vColor;
in vec2 vUv;
uniform int uOverlayMode;
uniform vec3 uColor;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
    if (uOverlayMode == 2) {
        vec4 icon = texture(uTex, vUv);
        if (icon.a < 0.01) discard;
        fragColor = colorGrade(icon);
        return;
    }
    vec3 rgb = uOverlayMode == 1 ? vColor : uColor;
    fragColor = colorGrade(vec4(rgb, 1.0));
}
`,ln=`#version 300 es
precision highp float;
out vec4 fragColor;
void main() { fragColor = vec4(1.0); }
`,un=.1;function dn(e,t){return t.onBeforeRender(()=>{e.depthRange(0,un)}),t.onAfterRender(()=>{e.depthRange(0,1)}),t}function $(e,t,r,i,a,o=e.NEAREST){let s=t instanceof Float32Array;return new n(e,{image:t,target:e.TEXTURE_3D,width:r,height:i,length:a,internalFormat:s?e.R16F:e.R8,format:e.RED,type:s?e.FLOAT:e.UNSIGNED_BYTE,generateMipmaps:!1,minFilter:o,magFilter:o,unpackAlignment:1,flipY:!1})}function fn(e,t){return new n(e,{image:t.pixels,width:t.width,height:t.height,internalFormat:e.SRGB8_ALPHA8,format:e.RGBA,type:e.UNSIGNED_BYTE,generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST,wrapS:e.CLAMP_TO_EDGE,wrapT:e.CLAMP_TO_EDGE,flipY:!1})}function pn(e,t,r,{texelAA:i=!1,clampVerticalLayer:a=null}={}){let o=r*r*4,s=a!==null;return new n(e,{image:s?t.layerPixels.subarray(a*o,(a+1)*o):t.layerPixels,target:e.TEXTURE_2D_ARRAY,width:r,height:r,length:s?1:t.layerCount,internalFormat:e.SRGB8_ALPHA8,format:e.RGBA,type:e.UNSIGNED_BYTE,generateMipmaps:!0,minFilter:i?e.LINEAR_MIPMAP_LINEAR:e.NEAREST_MIPMAP_LINEAR,magFilter:i?e.LINEAR:e.NEAREST,anisotropy:i?4:0,wrapS:e.REPEAT,wrapT:s?e.CLAMP_TO_EDGE:e.REPEAT,wrapR:e.CLAMP_TO_EDGE,flipY:!1})}var mn=class{constructor(e,t,n,r,i,a=!1){this.gl=e,this.geometry=t,this.names=n,this.floats=r,this.capacity=i,this.external=a,this.data=new Float32Array(a?0:i*r),this.u32=new Uint32Array(this.data.buffer),this.buffer=e.createBuffer(),this.alloc();for(let a=0;a<n.length;a++)t.addAttribute(n[a],{size:4,type:e.FLOAT,buffer:this.buffer,stride:r*4,offset:a*16,instanced:1,count:i});t.instancedCount=0,e.renderer.registerResource(this)}restore(){this.buffer=this.gl.createBuffer(),this.alloc();for(let e of this.names)this.geometry.attributes[e].buffer=this.buffer;this.external||this.upload(this.geometry.instancedCount)}alloc(){let e=this.gl;e.bindBuffer(e.ARRAY_BUFFER,this.buffer),e.bufferData(e.ARRAY_BUFFER,this.capacity*this.floats*4,e.DYNAMIC_DRAW),e.renderer.state.boundBuffer=this.buffer}grow(e){for(;this.capacity<e;)this.capacity*=2;this.external||(this.data=new Float32Array(this.capacity*this.floats),this.u32=new Uint32Array(this.data.buffer)),this.alloc()}upload(e){let t=this.gl;e>0&&(t.bindBuffer(t.ARRAY_BUFFER,this.buffer),t.renderer.state.boundBuffer=this.buffer,t.bufferSubData(t.ARRAY_BUFFER,0,this.data,0,e*this.floats)),this.geometry.instancedCount=e}uploadFrom(e,t){let n=this.gl;t>this.capacity&&this.grow(t),t>0&&(n.bindBuffer(n.ARRAY_BUFFER,this.buffer),n.renderer.state.boundBuffer=this.buffer,n.bufferSubData(n.ARRAY_BUFFER,0,e,0,t*this.floats)),this.geometry.instancedCount=t}uploadRangeFrom(e,t,n){if(n>this.capacity){this.uploadFrom(e,n);return}let r=this.gl;r.bindBuffer(r.ARRAY_BUFFER,this.buffer),r.renderer.state.boundBuffer=this.buffer,r.bufferSubData(r.ARRAY_BUFFER,t*this.floats*4,e,t*this.floats,(n-t)*this.floats)}},hn=class{constructor(e){this.canvas=e,this.renderer=new j({canvas:e,dpr:1,antialias:!0,alpha:!1});let t=this.gl=this.renderer.gl;this.nightTheme=null,this.moonEnvironmentActive=!1,this.stopColorGrade=T(()=>this.updateClearColor()),this.scene=new N;let n=globalThis.navigator?.deviceMemory;this._performanceSettings=Number.isFinite(n)&&n>0&&n<=2?b(C,{shadowMapSize:1024}):C,this.appliedPerformanceSettings=this._performanceSettings,this.worldFar=600,this.camera=new P(t,{fov:70,near:.1,far:this.worldFar,aspect:1}),this.forward={x:0,y:0,z:-1},this.up={x:0,y:1,z:0},this.viewCamera=this.camera,this.distanceFogUniforms={uDistanceFog:{value:new Float32Array(4)},uDistanceFogColor:{value:zt},uAerialFog:{value:new Float32Array(4)},uAerialColor:{value:Bt}},this.updateDistanceFog(),this.casters=[],this.resize(),window.addEventListener(`resize`,()=>this.resize()),this.shadows=new Ve(this.renderer,Nt,this._performanceSettings.shadowMapSize),this.renderer.onContext(`lost`,()=>{if(!this.shadows)return;let e=this.shadows.atlasSize,t=Math.min(this._performanceSettings.shadowMapSize,e>1024?e/2:e);this.setPerformanceSettings({shadowMapSize:t})}),this.renderer.onContext(`before-restore`,()=>{if(!this.shadows)return;let e=Math.min(this._performanceSettings.shadowMapSize,this.shadows.atlasSize);this.setPerformanceSettings({shadowMapSize:e}),this.shadows.setMapSize(e),this.appliedPerformanceSettings=b(this.appliedPerformanceSettings,{shadowMapSize:e})}),this.lightUniforms={uAmbient:{value:J(Lt)},uGroundAmbient:{value:J(Rt)},uSunColor:{value:J(Pt,It)},uSunDir:{value:Nt},uFillColor:{value:J(Ft,q)},uFillDir:{value:K},uBlastCenters:{value:new Float32Array(16)},uBlastPower:{value:new Float32Array(4)},uBackroomsLighting:{value:0},uLampVolume:{value:$(t,new Uint8Array(1),1,1,1)},uLampVolumeSize:{value:[1,1,1]},uBackroomsLampVol:{value:$(t,new Float32Array(1),1,1,1)},uBackroomsLampVolSize:{value:[1,1,1]},uBackroomsLampColor:{value:[0,0,0]},uBackroomsAmbient:{value:[0,0,0]},uBackroomsFlashPos:{value:[0,0,0,0]},uBackroomsFlashDir:{value:[0,0,-1]},uTrainInterior:{value:0},uTrainCars:{value:new Float32Array(24)},uWinterNight:{value:!1},uDaySky:{value:1},uTime:{value:0}},Object.assign(this.lightUniforms,this.shadows.uniforms),this.backroomsShadows=new rt(this.renderer),Object.assign(this.lightUniforms,this.backroomsShadows.uniforms),this.updateHandlers=[],this.listeners=new Map,this.raf=0,this.lastTime=0,this.frameId=0,this.running=!1,this.renderingEnabled=!1,at(this.renderer,this),this.renderer.addRestoreHandler(()=>{this.updateClearColor(),this.resize();for(let e of this.casters)e.shadowDirty=!0})}resize(){let e=window.innerWidth,t=window.innerHeight;this.renderer.setSize(e,t),this.camera.perspective({aspect:e/t}),this.viewCamera!==this.camera&&this.viewCamera.perspective({aspect:e/t})}freezeView(){if(this.viewCamera!==this.camera)return this.viewCamera;let e=this.camera,t=new P(this.gl,{fov:e.fov,near:e.near,far:e.far,aspect:e.aspect});return t.position.copy(e.position),t.quaternion.copy(e.quaternion),t.updateMatrixWorld(),this.viewCamera=t,t}unfreezeView(){this.viewCamera=this.camera}get viewFrozen(){return this.viewCamera!==this.camera}get performanceSettings(){return this._performanceSettings}setPerformanceSettings(e){return this._performanceSettings=b(this._performanceSettings,e),this._performanceSettings}fitWorldCamera(e,t,n){this.worldFar=x(e,t,n),this.updateRenderDistance()}updateRenderDistance(){let e=g(this.worldFar,this.appliedPerformanceSettings);this.camera.perspective({far:e}),this.viewCamera!==this.camera&&this.viewCamera.perspective({far:e}),this.updateDistanceFog()}applyPerformanceSettings(){let e=this._performanceSettings;e!==this.appliedPerformanceSettings&&(this.shadows?.setMapSize(e.shadowMapSize),this.appliedPerformanceSettings=e,this.updateRenderDistance())}updateDistanceFog(){let e=this.viewCamera;h(this.distanceFogUniforms.uDistanceFog.value,e.near,e.far,this.appliedPerformanceSettings);let t=!this.nightTheme&&!this.moonEnvironmentActive&&!(this.lightUniforms?.uBackroomsLighting.value>.5),n=this.distanceFogUniforms.uAerialFog.value;t?n.set(Vt):n.fill(0)}makeProgram(e){let t=Object.assign({},G,e.fog===!1?null:this.distanceFogUniforms,this.waterPass?.effectUniforms,{uWaterAbsorption:{value:!0}},e.lit===!1?null:this.lightUniforms,e.uniforms),n=new i(this.gl,{vertex:e.vertex,fragment:e.fragment,uniforms:t,transparent:!!e.transparent,depthWrite:e.depthWrite!==!1,depthTest:e.depthTest!==!1,depthFunc:e.depthFunc??this.gl.LEQUAL,cullFace:e.cullFace??this.gl.BACK});return n.waterColor=typeof e.fragment==`string`&&e.fragment.includes(`uWaterColor`),n.onLink=()=>{n.waterColor=!1;for(let e of n.uniformLocations.keys())if(e.uniformName===`uWaterColor`){n.waterColor=!0;break}},n}waitForPrograms(e=null){return this.renderer.waitForPrograms(e)}makeDepthProgram(e,t=ln,n={}){return new i(this.gl,{vertex:e,fragment:t,uniforms:n,cullFace:this.gl.BACK})}getRigidPrograms(e){this._rigidPrograms??=new WeakMap;let t=this._rigidPrograms.get(e);if(!t){let n={uAtlas:{value:e},uPoseMode:{value:0},uTileMode:{value:0},uMode:{value:0},uCutout:{value:0},uEmissive:{value:[0,0,0]},uFireworkColors:{value:new Float32Array(w.flatMap(e=>J(e,1.5)))},uDebrisAlpha:{value:0},uDebrisTime:{value:0},uShadowScale:{value:new Float32Array([1,0])}},r=this.makeProgram({vertex:Zt,fragment:Qt,uniforms:n});r.optionalAttributes=Xt;let i=this.makeDepthProgram(Zt,$t,{...n});i&&(i.optionalAttributes=Xt),t={program:r,depthProgram:i,uniforms:n,configure:(e,{poseMode:t=0,mode:r=0,tileMode:a=0,cutout:o=0,emissive:s=null,shadowScale:c=1}={})=>(e.shadowScale=c,e.onBeforeRender(()=>{n.uPoseMode.value=t,n.uTileMode.value=a,n.uMode.value=r,n.uCutout.value=o;let c=e.castShadow&&e.depthProgram?e.shadowScale:1,l=e.program===i;n.uShadowScale.value[0]=l?c:1,n.uShadowScale.value[1]=l?0:Math.max(0,.5*(c-1)),s&&(n.uEmissive.value=s)}),e)},this._rigidPrograms.set(e,t)}return t}getVfxQuadProgram(){if(!this._vfxQuadProgram){let e=this.gl,t=this.makeProgram({vertex:tn,fragment:nn,lit:!1,transparent:!0,depthWrite:!1,depthTest:!0,cullFace:!1,uniforms:{...this.waterPass?.effectUniforms,uVfxMode:{value:0},uStart:{value:[0,0,0]},uEnd:{value:[0,0,0]},uRadius:{value:.075},uMuzzleWidthScale:{value:1},uPoint:{value:[0,0,0]},uSize:{value:.62},uCore:{value:[1,1,1]},uEdge:{value:[1,1,1]},uPower:{value:1},uSmokeTint:{value:[.86,.88,.92]}}});t.setBlendFunc(e.ONE,e.ONE),t.optionalAttributes=en,this._vfxQuadProgram=t}return this._vfxQuadProgram}getPreviewProgram(e){this._previewPrograms??=new WeakMap;let t=this._previewPrograms.get(e);return t||(t=this.makeProgram({vertex:rn,fragment:an,transparent:!0,depthWrite:!1,uniforms:{...this.waterPass?.effectUniforms,uWaterAbsorption:{value:!1},uAtlas:{value:e},uDiffuse:{value:[1,1,1]},uEmissive:{value:[0,0,0]},uOpacity:{value:.3},uTextured:{value:0},uDashedOutline:{value:0}}}),this._previewPrograms.set(e,t)),t}getOverlayProgram(){if(!this._overlayProgram){let e=this.gl,t=new n(e,{image:new Uint8Array([255,255,255,255]),width:1,height:1,generateMipmaps:!1,minFilter:e.NEAREST,magFilter:e.NEAREST}),r=this.makeProgram({vertex:sn,fragment:cn,lit:!1,transparent:!0,depthWrite:!1,cullFace:!1,uniforms:{uOverlayMode:{value:0},uColor:{value:[1,1,1]},uTex:{value:t}}});r.optionalAttributes=on,this._overlayProgram={program:r,fallbackTex:t}}return this._overlayProgram}updateClearColor(){let e=this.lightUniforms?.uBackroomsLighting.value>.5||this.moonEnvironmentActive?[0,0,0]:this.nightTheme===`winter`?Ut:this.nightTheme===`paris`?Wt:this.nightTheme?Ht:zt;this.gl.clearColor(...ft(e),1)}setNightEnvironment(e){this.nightTheme=e;let t=!!e,n=e===`winter`,r=e===`paris`,i=this.lightUniforms,a=n?Kt:r?Gt:qt;i.uWinterNight.value=n||r,i.uAmbient.value=J(t?a.ambient:Lt),i.uGroundAmbient.value=J(t?a.groundAmbient:Rt),i.uSunColor.value=J(t?a.moonColor:Pt,t?a.moonIntensity:It),i.uFillColor.value=J(t?a.fillColor:Ft,t?a.fillIntensity:q),i.uFillDir.value=t?a.fillDir:K,this.distanceFogUniforms.uDistanceFogColor.value=n?Ut:r?Wt:t?Ht:zt,i.uDaySky.value=+(!t&&!this.moonEnvironmentActive&&i.uBackroomsLighting.value<.5),this.updateDistanceFog(),this.updateClearColor()}setMoonEnvironment(e){if(!!this.moonEnvironmentActive!==e&&(this.moonEnvironmentActive=e,this.setNightEnvironment(this.nightTheme),e)){let e=this.lightUniforms;e.uAmbient.value=J([.3,.32,.36]),e.uGroundAmbient.value=J([.3,.32,.36]),e.uSunColor.value=J([1,.98,.94],It),e.uFillColor.value=J([.35,.38,.44],q),this.distanceFogUniforms.uDistanceFogColor.value=[0,0,0]}}setBackroomsLighting(e,t,n){let r=this.lightUniforms;r.uBackroomsLighting.value=+!!e,r.uBackroomsAmbient.value=e?J(t):[0,0,0],this.backroomsLampColor=e?J(n):[0,0,0],r.uBackroomsLampColor.value=this.backroomsLampColor.slice(),r.uBackroomsFlashPos.value[3]=0,r.uDaySky.value=+(!e&&!this.nightTheme&&!this.moonEnvironmentActive),this.updateDistanceFog(),this.updateClearColor()}setTrainInterior(e){let t=this.lightUniforms;t.uTrainInterior.value=+!!e,t.uTrainCars.value.fill(0),e?.forEach((e,n)=>t.uTrainCars.value.set([e.z,e.z+15,+!!e.lit,0],n*4)),e||(t.uBackroomsFlashPos.value[3]=0)}setTrainHeadlamp(e){e.updateMatrixWorld();let t=e.worldMatrix,n=this.lightUniforms,r=n.uBackroomsFlashPos.value,i=n.uBackroomsFlashDir.value;r[0]=t[12],r[1]=t[13],r[2]=t[14],r[3]=1,i[0]=-t[8],i[1]=-t[9],i[2]=-t[10]}setLampVolume(e,t,n,r,i=this.gl.NEAREST){let a=this.lightUniforms,o=a.uLampVolume.value;o.width===t&&o.height===n&&o.length===r&&o.minFilter===i?(o.image=e,o.needsUpdate=!0):(o.remove(),a.uLampVolume.value=$(this.gl,e,t,n,r,i),a.uLampVolumeSize.value=[t,n,r])}setBackroomsLampVolume(e,t,n,r){let i=this.lightUniforms;i.uBackroomsLampVol.value.image===e?i.uBackroomsLampVol.value.needsUpdate=!0:(i.uBackroomsLampVol.value.remove(),i.uBackroomsLampVol.value=$(this.gl,e,t,n,r),i.uBackroomsLampVolSize.value=[t,n,r])}setBackroomsLightingFrame(e,t,n,r){let i=this.lightUniforms,a=i.uBackroomsFlashPos.value,o=i.uBackroomsFlashDir.value,s=i.uBackroomsLampColor.value,c=this.backroomsLampColor||[0,0,0];a[0]=e[0],a[1]=e[1],a[2]=e[2],a[3]=n,o[0]=t[0],o[1]=t[1],o[2]=t[2],s[0]=c[0]*r,s[1]=c[1]*r,s[2]=c[2]*r}addCaster(e,t){e.depthProgram=t,e.shadowDirty=!0,this.casters.push(e)}warmInstancedMesh(e){let t=this.gl,n=this.renderer,r=t.drawingBufferWidth,i=t.drawingBufferHeight;if(t.isContextLost()||!r||!i||e.program?.linkPending&&!e.program.isReady()||e.depthProgram?.linkPending&&!e.depthProgram.isReady())return!1;let a=e.geometry.instancedCount;try{e.geometry.instancedCount=1,n.enable(t.SCISSOR_TEST),n.setScissor(1,1),this.shadows?.warmCasters([e]),n.bindFramebuffer(),n.setViewport(r,i),this.viewCamera.updateMatrixWorld(),e.draw({camera:this.viewCamera})}finally{e.geometry.instancedCount=a,n.disable(t.SCISSOR_TEST),n.bindFramebuffer(),n.setViewport(r,i)}return!0}async warmInstancedDraws(e){let t=this.gl,n=this.renderer,r=t.drawingBufferWidth,i=t.drawingBufferHeight;if(t.isContextLost()||!r||!i)return;let a=e.map(e=>e.geometry.instancedCount);try{for(let t of e)t.geometry.instancedCount=1;n.enable(t.SCISSOR_TEST),n.setScissor(1,1),this.shadows?.warmCasters(e),n.bindFramebuffer(),n.setViewport(r,i),this.viewCamera.updateMatrixWorld();for(let t of e)t.draw({camera:this.viewCamera})}finally{for(let t=0;t<e.length;t++)e[t].geometry.instancedCount=a[t];n.disable(t.SCISSOR_TEST),n.bindFramebuffer(),n.setViewport(r,i)}let o=n.contextGeneration,s=t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE,0);if(!s)return;t.flush();let c=()=>o===n.contextGeneration&&!t.isContextLost();try{do await new Promise(e=>setTimeout(e,16));while(c()&&t.clientWaitSync(s,0,0)===t.TIMEOUT_EXPIRED)}finally{c()&&t.deleteSync(s)}}on(e,t){if(e===`update`){this.updateHandlers.push(t);return}let n=this.listeners.get(e);n||this.listeners.set(e,n=[]),n.push(t)}emit(e,t){let n=this.listeners.get(e);if(n)for(let e=0;e<n.length;e++)n[e](t)}frame(e){if(p.value||this.gl.isContextLost())return;this.frameId++;let t=this.lastTime?Math.min((e-this.lastTime)/1e3,.1):0;if(this.lastTime=e,!this.renderingEnabled||y.value)for(let e=0;e<this.updateHandlers.length;e++)this.updateHandlers[e](t);else if(this.emit(`frameupdate`),v.peek())this.emit(`frameend`,!1);else{this.lightUniforms.uTime.value=e*.001%3600;for(let e=0;e<this.updateHandlers.length;e++)this.updateHandlers[e](t);this.applyPerformanceSettings(),this.camera.updateMatrixWorld(),this.emit(`cull`,this.camera),this.lightUniforms.uBackroomsLighting.value>.5?this.backroomsShadows.update(this.viewCamera,this.scene,this.casters):this.shadows.update(this.camera,this.casters,this.scene),this.updateDistanceFog(),this.waterPass?.prepare(),this.renderer.render({scene:this.scene,camera:this.viewCamera,sort:!0,frustumCull:!1}),this.emit(`frameend`,!0)}}start(){this.running||(this.running=!0,this.resume())}suspend(){cancelAnimationFrame(this.raf),this.raf=0,this.lastTime=0}resume(){if(!this.running||this.raf||p.value)return;let e=t=>{this.raf=0,!this.running||p.value||this.gl.isContextLost()||(this.raf=requestAnimationFrame(e),this.frame(t))};this.lastTime=0,this.raf=requestAnimationFrame(e)}screenRay(e,t,n={o:{},d:{}}){let r=this.renderer.width,i=this.renderer.height,a=e??r/2,o=t??i/2,s=a/r*2-1,c=1-o/i*2,l=Math.tan(this.camera.fov*Math.PI/360),u=s*l*this.camera.aspect,d=c*l,f=this.camera.worldMatrix,p=f[0]*u+f[4]*d-f[8],m=f[1]*u+f[5]*d-f[9],h=f[2]*u+f[6]*d-f[10],g=1/Math.hypot(p,m,h);p*=g,m*=g,h*=g;let _=this.camera.position;return n.o.x=_.x,n.o.y=_.y,n.o.z=_.z,n.d.x=p,n.d.y=m,n.d.z=h,n}cameraForward(){let e=this.camera.worldMatrix,t=this.forward;return t.x=-e[8],t.y=-e[9],t.z=-e[10],t}cameraUp(){let e=this.camera.worldMatrix,t=this.up;return t.x=e[4],t.y=e[5],t.z=e[6],t}};function gn(e,t,n,r){let i=Math.PI/180*.5,a=Math.sin(t*i),o=Math.cos(t*i),s=Math.sin(n*i),c=Math.cos(n*i),l=Math.sin(r*i),u=Math.cos(r*i);e.set(a*c*u+o*s*l,o*s*u-a*c*l,o*c*l-a*s*u,o*c*u+a*s*l)}function _n(e,t,n,r){let i=Math.PI/180*.5;t*=i,n*=i,r*=i;let a=Math.sin(t),o=Math.cos(t),s=Math.sin(n),c=Math.cos(n),l=Math.sin(r),u=Math.cos(r);e.set(a*c*u-o*s*l,o*s*u+a*c*l,o*c*l-a*s*u,o*c*u+a*s*l)}export{at as A,kt as C,Dt as D,Mt as E,N as F,M as I,j as L,Ae as M,Pe as N,ut as O,Me as P,dn as S,At as T,fn as _,X as a,_n as b,mn as c,Pt as d,Nt as f,Ut as g,Y as h,q as i,Xe as j,G as k,Z as l,Yt as m,Ft as n,hn as o,Jt as p,K as r,Ht as s,ln as t,Wt as u,pn as v,jt as w,J as x,gn as y};