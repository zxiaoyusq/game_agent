/* v169 additive art adapter: existing asset IDs, mesh instances, panels and plots. */
(() => {
    'use strict';
    const {slots,bake}=window.HarvestFiveCropGeometry;
    const names={1:'Sorghum',4:'Cowpea',5:'Hibiscus',8:'Okra',10:'Marigold'};
    const base='../public/assets/harvest93047/';
    const report={crops:{}, icons:[], field:null, errors:[]};
    window.HarvestFiveCropArt=Object.freeze({
        report:()=>JSON.parse(JSON.stringify(report)),
        meshesReady:()=>Object.keys(report.crops).length===slots.length
    });
    function image(file) {
        return new Promise((resolve,reject)=>{
            const img=new Image();
            img.onload=()=>resolve(img);
            img.onerror=()=>reject(new Error('Unable to load '+file));
            img.src=base+file;
        });
    }
    const fieldImage=image('field-red-soil-256.webp').catch(e=>{report.errors.push(e.message);return null;});
    function texture(app, canvas, mipmaps) {
        const tex=new pc.Texture(app.graphicsDevice,{
            width:canvas.width,height:canvas.height, format:pc.PIXELFORMAT_R8_G8_B8_A8,mipmaps,
            minFilter:mipmaps?pc.FILTER_LINEAR_MIPMAP_LINEAR:pc.FILTER_LINEAR,
            magFilter:pc.FILTER_LINEAR,
            addressU:mipmaps?pc.ADDRESS_REPEAT:pc.ADDRESS_CLAMP_TO_EDGE,
            addressV:mipmaps?pc.ADDRESS_REPEAT:pc.ADDRESS_CLAMP_TO_EDGE
        });
        tex.setSource(canvas);
        return tex;
    }
    function canvas(w,h) {const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
    function makeMesh(app,slot,state) {
        const data=bake(slot,state),mesh=new pc.Mesh(app.graphicsDevice);
        mesh.setPositions(data.positions);mesh.setNormals(data.normals);
        mesh.setColors(data.colors);mesh.setIndices(data.indices);
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        return {mesh,triangles:data.indices.length/3};
    }
    function setRenderMesh(asset,mesh) {
        const resource=asset.resource;
        resource.meshes=[mesh,...resource.meshes.slice(1)];
    }
    function installMeshes(app,gm) {
        const growth=new Map();
        for(const slot of slots) {
            const crop=gm.crops[slot];
            const resources={mature:crop.model,cargo:app.assets.get(240319431+slot),stubble:app.assets.get(240319441+slot)};
            const entry={name:names[slot],model:resources.mature.id,cargo:resources.cargo.id,stubble:resources.stubble.id,icon:crop.icon.id,triangles:{}};
            crop.crop_name=names[slot];
            const variants={};
            for(const state of ['mature','young','cargo','stubble']) {
                const data=makeMesh(app,slot,state);
                variants[state]=data.mesh;
                // The young variant is kept alive across plot destruction and replanting.
                if(state==='young')data.mesh.incRefCount();
                entry.triangles[state]=data.triangles;
                if(resources[state])setRenderMesh(resources[state],data.mesh);
            }
            report.crops[slot]=entry;
            growth.set(slot,variants);
        }
        let level,plots=[];
        const selectGrowthMesh=()=>{
            const current=gm.current_level;
            if(!plots.length||level!==current) {
                level=current;
                plots=(current||app.root).findComponents('script').map(s=>s.plotField).filter(Boolean);
            }
            for(const plot of plots) {
                const h=plot.current_harvest?.script?.harvest;
                const variants=h&&growth.get(h.crop_index);
                if(!variants||!h.meshInstance)continue;
                // Same render instance, same transforms and timing from v169.
                const target=h.grow_progress<.48?variants.young:variants.mature;
                if(h.meshInstance.mesh!==target)h.meshInstance.mesh=target;
            }
        };
        selectGrowthMesh();
        app.on('update',selectGrowthMesh);
        window.HarvestCropBind?.refresh();
        window.HarvestL10n?.refresh();
    }
    function tileCanvas(img) {
        const S=256,cv=canvas(S,S),ctx=cv.getContext('2d');
        ctx.drawImage(img,0,0,S,S);
        const imgData=ctx.getImageData(0,0,S,S),d=imgData.data;
        // Make opposing edge samples identical with a localized correction;
        // keep the clod texture and furrow phase of the retained GPT source.
        for(const vertical of [false,true])for(let j=0;j<S;j++)for(let c=0;c<3;c++) {
            const ix=(h,k)=>4*(vertical?h*S+k:k*S+h)+c;
            const delta=(d[ix(S-1,j)]-d[ix(0,j)])*.5;
            for(let i=0;i<12;i++) {
                const w=.5+.5*Math.cos(Math.PI*i/12);
                d[ix(i,j)]+=w*delta; d[ix(S-1-i,j)]-=w*delta;
            }
        }
        ctx.putImageData(imgData,0,0);
        return cv;
    }
    function installField(app,img,deadline) {
        const field=window.HarvestFieldSurface;
        if(!field?.applied) {
            if(performance.now()<deadline)setTimeout(()=>installField(app,img,deadline),100);
            else report.errors.push('v169 field material not found');
            return;
        }
        const materials=new Map();
        const road=app.assets.get(239846381)?.resource;
        app.root.forEach(node=>{
            const underPlot=()=>{for(let e=node.parent;e;e=e.parent)if(e.name==='plot')return true;return false;};
            for(const mi of node.render?.meshInstances||[]) {
                const bounds=mi.mesh?.aabb?.halfExtents,m=mi.material;
                if(m!==road&&bounds?.x>=50&&bounds.y<=.01&&m.diffuseMap?.width===256&&
                    m.diffuseMapTiling?.x===field.tiling&&underPlot()) materials.set(m,(materials.get(m)||0)+1);
            }
        });
        if(materials.size!==1||[...materials.values()][0]!==field.applied) {
            report.errors.push('Unexpected seedable field material count');return;
        }
        const mat=materials.keys().next().value, previous=mat.diffuseMap;
        mat.diffuseMap=texture(app,tileCanvas(img),true);
        mat.update();
        previous.destroy();
        field.texture='field-red-soil-256.webp / wrapped 256px';
        report.field={planes:field.applied,tiling:field.tiling,mipmaps:true};
    }
    const deadline=performance.now()+35000;
    (function wait(){
        const app=window.pc?.Application?.getApplication(),gm=window.GameManager?.instance;
        if(!gm?.crops||!slots.every(slot=>gm.crops[slot]?.model?.resource?.meshes?.length&&gm.crops[slot].icon?.resource&&
            app?.assets.get(240319431+slot)?.resource?.meshes?.length&&app?.assets.get(240319441+slot)?.resource?.meshes?.length)) {
            if(performance.now()<deadline)setTimeout(wait,50);
            else report.errors.push('v169 crop assets not ready');
            return;
        }
        try{installMeshes(app,gm);}catch(e){report.errors.push(String(e));console.error('[FiveCropArt]',e);}
        report.icons=slots.filter(slot=>gm.crops[slot].icon.resource?.atlas===app.assets.get(240319452)?.resource);
        fieldImage.then(img=>img&&installField(app,img,deadline)).catch(e=>report.errors.push(String(e)));
    })();
})();
