
(() => {
    "use strict";

    const cropCount = 11;
    const materialId = 239846380;
    const cargoAsset = crop => 240319431 + crop;
    const triangleBudget = 7600;
    const tiers = [
        { columns:6, rows:6, width:2.00, depth:1.58, height:1.57 },
        { columns:6, rows:6, width:1.84, depth:1.42, height:1.76 },
        { columns:5, rows:5, width:1.48, depth:1.12, height:1.94 },
        { columns:4, rows:4, width:1.00, depth:.68, height:2.13 }
    ];
    const caneTiers = [
        { columns:6, rows:4, width:2.38, depth:1.49, height:1.57 },
        { columns:6, rows:3, width:2.23, depth:1.32, height:1.79 },
        { columns:6, rows:4, width:1.99, depth:1.17, height:2.01 },
        { columns:5, rows:5, width:1.74, depth:1.00, height:2.19 },
        { columns:4, rows:4, width:1.34, depth:.78, height:2.29 },
        { columns:3, rows:2, width:.83, depth:.57, height:2.34 }
    ];
    function pileCells(tiers, firstLayerFocusZ = 0) {
        return tiers.flatMap(({columns,rows,width,depth,height},tier) => {
            const cells = [];
            const focusZ = tier === 0 ? firstLayerFocusZ : 0;
            for (let row=0; row<rows; row++) {
                for (let column=0; column<columns; column++) {
                    const index=tier*43+row*columns+column;
                    const dx=((index*37)%29-14)/14*0.105;
                    const dz=((index*43)%31-15)/15*0.085;
                    const x=(column/(columns-1)-.5)*width+dx;
                    const z=(row/(rows-1)-.5)*depth+dz;
                    const lift=((index*11)%19)/19*0.036;
                    cells.push({x, y:height+lift, z:-2.325+z, rank:x*x+(z-focusZ)*(z-focusZ)*.83});
                }
            }
            return cells.sort((a,b)=>a.rank-b.rank);
        });
    }
    // Place the first loads toward the cab, where the tailgate cannot hide them.
    const layout = pileCells(tiers, .54);
    const caneLayout = pileCells(caneTiers);
    const bedBounds = [[-1.47,1.47],[1.515,2.665],[-3.50,-1.15]];

    let active;
    window.HarvestCropCargo = Object.freeze({
        ready: owner => active?.owner === owner,
        report: () => active?.report ?? null
    });

    function readMeshes(app) {
        const data=[];
        for (let crop=0; crop<cropCount; crop++) {
            const mesh=app.assets.get(cargoAsset(crop))?.resource?.meshes?.[0];
            if (!mesh) return null;
            const positions=[], normals=[], colors=[], indices=[];
            mesh.getPositions(positions);
            mesh.getNormals(normals);
            mesh.getColors(colors);
            mesh.getIndices(indices);
            if (!positions.length || positions.length!==normals.length ||
                positions.length/3*4!==colors.length || !indices.length) return null;
            const format=mesh.vertexBuffer.format.elements.find(item=>item.name===pc.SEMANTIC_COLOR);
            // getColors exposes raw integers for normalized packed attributes.
            if(format?.normalize && format.dataType===pc.TYPE_UINT8){
                for(let i=0;i<colors.length;i++) colors[i]/=255;
            }
            data.push({positions,normals,colors,indices});
        }
        return data;
    }

    function apportion(cargo, count) {
        const total=cargo.reduce((sum,n)=>sum+n,0);
        const activeCount=cargo.filter(n=>n>0).length;
        const sizes=cargo.map(n=>n>0?1:0);
        const extra=count-activeCount;
        const quotas=cargo.map(n=>extra*n/total);
        quotas.forEach((quota,i)=>{sizes[i]+=Math.floor(quota);});
        const fractions=quotas.map((quota,i)=>({crop:i,fraction:quota-Math.floor(quota)}));
        fractions.sort((a,b)=>b.fraction-a.fraction||a.crop-b.crop);
        const missing=count-sizes.reduce((sum,n)=>sum+n,0);
        for(let i=0;i<missing;i++) sizes[fractions[i].crop]++;
        return sizes;
    }

    function fitCargoPiece(positions, start) {
        const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
        for(let p=start;p<positions.length;p+=3){
            for(let axis=0;axis<3;axis++){
                min[axis]=Math.min(min[axis],positions[p+axis]);
                max[axis]=Math.max(max[axis],positions[p+axis]);
            }
        }
        const offset=bedBounds.map(([low,high],axis)=>Math.max(low-min[axis],Math.min(high-max[axis],0)));
        if(offset.some(Boolean)){
            for(let p=start;p<positions.length;p+=3){
                for(let axis=0;axis<3;axis++)positions[p+axis]+=offset[axis];
            }
        }
        return max[1]+offset[1];
    }

    function model(state, meshes, sizes, count, material) {
        const {mesh,entity}=state;
        const used=sizes.map(()=>0);
        const positions=[],normals=[],colors=[],indices=[];
        const caneDominates=sizes[0]>count/2;
        const cells=caneDominates?caneLayout:layout;
        let top=0;
        for (let i=0; i<count; i++){
            let crop=-1, rank=-Infinity;
            for (let candidate=0; candidate<sizes.length; candidate++){
                if(used[candidate]===sizes[candidate]) continue;
                const score=sizes[candidate]*(i+1)/count-used[candidate];
                if(score<=rank) continue;
                crop=candidate;
                rank=score;
            }
            used[crop]++;
            const source=meshes[crop], cell=cells[i];
            const theta=((i*79+crop*41)%360)*Math.PI/180;
            const cos=Math.cos(theta),sin=Math.sin(theta);
            const size=.82+(i*137%29)/100;
            const tilt=((i*31+crop*11)%35-17)*Math.PI/180;
            const tiltCos=Math.cos(tilt),tiltSin=Math.sin(tilt);
            const offset=positions.length;
            const base=offset/3;
            let pieceTop=0;
            const shade=.88+(i*59%13)/100;
            for(let n=0;n<source.positions.length;n+=3){
                const x=source.positions[n], y=source.positions[n+1], z=source.positions[n+2];
                const pitchedZ=y*tiltSin+z*tiltCos;
                const ay=cell.y+(y*tiltCos-z*tiltSin)*size;
                positions.push(cell.x+(cos*x-sin*pitchedZ)*size,ay,cell.z+(sin*x+cos*pitchedZ)*size);
                pieceTop=Math.max(pieceTop,ay);
                const nx=source.normals[n], ny=source.normals[n+1], nz=source.normals[n+2];
                const pitchedNormalZ=ny*tiltSin+nz*tiltCos;
                normals.push(cos*nx-sin*pitchedNormalZ,ny*tiltCos-nz*tiltSin,sin*nx+cos*pitchedNormalZ);
            }
            const fitsBed=caneDominates||crop===0||window.HarvestFiveCropGeometry?.slots.includes(crop);
            top=Math.max(top,fitsBed?fitCargoPiece(positions,offset):pieceTop);
            for(let n=0;n<source.colors.length;n+=4){
                colors.push(source.colors[n]*shade,source.colors[n+1]*shade,source.colors[n+2]*shade,source.colors[n+3]);
            }
            for (const index of source.indices) indices.push(base+index);
        }
        mesh.setPositions(positions);
        mesh.setNormals(normals);
        mesh.setColors(colors);
        mesh.setIndices(indices);
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        if (!entity.render) {
            entity.addComponent("render",{ meshInstances:[new pc.MeshInstance(mesh,material,entity)], castShadows:false });
        }
        entity.enabled=true;
        return {top, triangles:indices.length/3};
    }

    function install(app, meshes, material) {
        app.on("update", () => {
            const owner=window.Trunk?.instance;
            if(owner!==active?.owner){
                if(active){
                    active.entity.destroy();
                    active.mesh.destroy();
                    active=null;
                }
                if (!owner?.pile?.render) return;
                const entity=new pc.Entity("HarvestCropLoad");
                const mesh=new pc.Mesh(app.graphicsDevice);
                owner.pile.parent.addChild(entity);
                active={owner,entity,mesh,key:null,report:null,geometry:null,lastStock:[],capacity:0};
            }
            if(!active)return;
            owner.pile.render.enabled=false;
            const cargo=owner.current_crops_harvested;
            const capacity=owner.max_capacity;
            if (!Number.isFinite(capacity) || capacity<=0 || !Array.isArray(cargo) || cargo.length!==cropCount) return;
            if (active.capacity===capacity && cargo.every((value,slot)=>value===active.lastStock[slot])) return;
            active.capacity=capacity;
            active.lastStock=cargo.slice();
            const total=cargo.reduce((sum,n)=>sum+n,0), fill=Math.min(total/capacity,1);
            const present=cargo.filter(n=>n>0).length;
            const countGoal=Math.max(present,Math.ceil(fill*layout.length));
            if (!countGoal) {
                active.entity.enabled=false;
                active.report={total:0,fill:0,pieces:0,visible:false,stocks:[]};
                return;
            }
            let count=countGoal, sizes=apportion(cargo,count);
            const triangles=distribution=>distribution.reduce((sum,pieces,crop)=>
                sum+pieces*meshes[crop].indices.length/3,0);
            while (count>present && triangles(sizes)>triangleBudget) sizes=apportion(cargo,--count);
            const key=sizes.join("/");
            if (active.key!==key) {
                active.geometry=model(active,meshes,sizes,count,material);
                active.key=key;
            } else active.entity.enabled=true;
            active.report={total,fill,pieces:count,visible:true,...active.geometry,
               stocks:sizes.flatMap((pieces,crop)=>pieces?[{crop,pieces,count:cargo[crop],meshAsset:cargoAsset(crop)}]:[])};
        });
    }

    const deadline=performance.now()+35000;
    (function wait(){
        const app=window.pc?.Application?.getApplication();
        const material=app?.assets.get(materialId)?.resource;
        const fiveCropArt=window.HarvestFiveCropArt;
        const updated=!fiveCropArt || fiveCropArt.meshesReady();
        const meshes=material && (updated || performance.now()>=deadline) && readMeshes(app);
        if(meshes) install(app,meshes,material);
        else if(performance.now()<deadline)setTimeout(wait,160);
    })();
})();

