(() => {
    "use strict";
    const cutMeshAsset = 240319418;
    const states = new Map();

    const report = () => [...states.values()].map(state => ({
            plot: state.plot.plot_index,
            visible: state.count,
            nativeHarvested: state.crop.harvestedCount,
            crop: state.crop.crop_index,
            meshAsset: state.asset,
            sample: state.positions.slice(0, 6),
        }));
    window.HarvestCropStubble = Object.freeze({ report });
    window.HarvestCaneStubble = Object.freeze({ report: () => report().filter(r => r.crop === 0) });

    function install(app, meshes) {
        const device = app.graphicsDevice;
        const format = pc.VertexFormat.getDefaultInstancingFormat(device);
        let game, plots=[];
        app.on("update", () => {
            if(game!==window.GameManager?.instance){
                game=window.GameManager?.instance;
                plots=game?app.root.findComponents("script").map(s=>s.plotField).filter(Boolean):[];
            }
            const active = new Set();
            for (const plot of plots) {
                const crop = plot.current_harvest?.script?.harvest;
                if (!crop?.instanceBuffer || !crop.harvested?.length) continue;
                const stock=meshes[crop.crop_index];
                if(!stock)continue;
                active.add(crop);
                if (!crop.harvestedCount && crop.instanceCount === crop.harvested.length) continue;
                let state = states.get(crop);
                if (!state) {
                    const entity = new pc.Entity("HarvestCropStubble-" + crop.crop_index);
                    crop.entity.addChild(entity);
                    const renderer = new pc.MeshInstance(stock.mesh, crop.plantMaterial.resource, entity);
                    entity.addComponent("render", {meshInstances:[renderer], castShadows:false});
                    state = {plot,crop,entity,renderer,asset:stock.asset,count:0,lastHarvested:-1,lastInstances:-1,
                        seen:new Uint8Array(crop.harvested.length),positions:[],buffer:null,matrices:null};
                    states.set(crop,state);
                }
                if (state.lastHarvested === crop.harvestedCount && state.lastInstances === crop.instanceCount) continue;
                state.lastHarvested = crop.harvestedCount;
                state.lastInstances = crop.instanceCount;

                const additions = [];
                for (let i=0;i<crop.harvested.length;i++) {
                    if (crop.harvested[i] && !state.seen[i]) additions.push(i);
                }
                const size = state.count + additions.length;
                if (!additions.length) continue;
                if (!state.matrices || state.matrices.length < size*16) {
                    const capacity = Math.min(crop.harvested.length,2**Math.ceil(Math.log2(Math.max(128,size))));
                    const next = new Float32Array(capacity*16);
                    if (state.matrices) next.set(state.matrices);
                    const buffer = new pc.VertexBuffer(device,format,capacity,pc.BUFFER_DYNAMIC,next);
                    state.renderer.setInstancing(buffer);
                    state.buffer?.destroy();
                    state.buffer = buffer;
                    state.matrices = next;
                }
                for (const id of additions) {
                    state.seen[id] = 1;
                    const src = id * 16, dest = state.count * 16;
                    const x = crop.matrices[src + 12], z = crop.matrices[src + 14];
                    const height = 0.72 + ((id * 137) % 29) / 62;
                    state.matrices[dest] = 1;
                    state.matrices[dest + 5] = height;
                    state.matrices[dest + 10] = 1;
                    state.matrices[dest + 12] = x;
                    state.matrices[dest + 13] = crop.matrices[src + 13];
                    state.matrices[dest + 14] = z;
                    state.matrices[dest + 15] = 1;
                    if (state.positions.length < 6) state.positions.push({x,z,height});
                    // Switch off the native flattened seedling visual for this harvested cell.
                    // The native harvest flags, position, counts and save path stay in its owner.
                    crop.matrices.fill(0, src, src + 12);
                    state.count++;
                }
                state.buffer.setData(state.matrices);
                state.renderer.instancingCount = state.count;
                crop.instanceBuffer.setData(crop.matrices);
            }

            for (const [crop,state] of states) {
                if (active.has(crop)) continue;
                state.renderer.setInstancing(null);
                state.buffer?.destroy();
                if (state.entity.parent) state.entity.destroy();
                states.delete(crop);
            }
        });
    }

    const deadline = performance.now() + 35000;
    (function wait(){
        const app = window.pc?.Application?.getApplication();
        const meshes=Array.from({length:11},(_,crop)=>{
            const asset=crop===0?cutMeshAsset:240319441+crop;
            const mesh=app?.assets.get(asset)?.resource?.meshes?.[0];
            return mesh?{asset,mesh}:null;
        });
        const fiveCropArt=window.HarvestFiveCropArt;
        if (meshes.every(Boolean) && (!fiveCropArt || fiveCropArt.meshesReady() || performance.now()>=deadline)) install(app,meshes);
        else if (performance.now() < deadline) setTimeout(wait,160);
    })();
})();
