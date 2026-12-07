(() => {
    "use strict";

    const capacity = 24;
    const verticesPerChip = 6;
    const fieldsPerVertex = 6;
    const burstInterval = .065;
    const gravity = 13;
    const randomBetween = (min, max) => min + Math.random() * (max - min);
    const corners = [[-.53,-.19],[.56,-.10],[-.31,.25],[.31,.29]];
    const indices = [0,1,2,1,3,2];

    let effect;
    window.HarvestCuttings = Object.freeze({
        report: () => effect?.report() ?? {active:0,maximum:capacity,vertices:0,total:0,particles:[]}
    });

    function cropPalette(app, crop) {
        const mesh = app.assets.get(240319431 + crop)?.resource?.meshes?.[0];
        const colors = [];
        mesh?.getColors(colors);
        const colorFormat = mesh?.vertexBuffer.format.elements.find(item => item.name === pc.SEMANTIC_COLOR);
        const divisor = colorFormat?.dataType === pc.TYPE_UINT8 ? 255 : 1;
        const options = new Map();
        for (let i = 0; i < colors.length; i += 4) {
            const r = colors[i] / divisor;
            const g = colors[i + 1] / divisor;
            const b = colors[i + 2] / divisor;
            const highest = Math.max(r,g,b), lowest = Math.min(r,g,b);
            if (highest < .43) continue;
            const key = r + "," + g + "," + b;
            const choice = options.get(key) ?? {rgb:[r,g,b],weight:0};
            choice.weight += .50 + highest * .38 + (highest - lowest) * 1.2;
            options.set(key, choice);
        }
        const sorted = Array.from(options.values()).sort((a,b) => b.weight - a.weight);
        const color = GameManager.instance.crops[crop].bar_color;
        const primary = sorted[0]?.rgb ?? [color.r,color.g,color.b];
        const secondary = sorted.find(({rgb}) =>
            Math.abs(rgb[0]-primary[0]) + Math.abs(rgb[1]-primary[1]) + Math.abs(rgb[2]-primary[2]) > .29
        )?.rgb ?? primary;
        return [primary,secondary];
    }

    function createRenderer(app) {
        const device = app.graphicsDevice;
        const vertices = new Float32Array(capacity * verticesPerChip * fieldsPerVertex);
        const format = new pc.VertexFormat(device, [
            {semantic:pc.SEMANTIC_POSITION, components:3, type:pc.TYPE_FLOAT32},
            {semantic:pc.SEMANTIC_COLOR, components:3, type:pc.TYPE_FLOAT32},
        ]);
        const buffer = new pc.VertexBuffer(device, format, capacity * verticesPerChip, pc.BUFFER_DYNAMIC, vertices);
        const mesh = new pc.Mesh(device);
        mesh.vertexBuffer = buffer;
        Object.assign(mesh.primitive[0], {type:pc.PRIMITIVE_TRIANGLES,base:0,count:0,indexed:false});
        const material = new pc.Material();
        material.name = "HarvestCuttings";
        material.cull = pc.CULLFACE_NONE;
        material.shader = pc.createShaderFromCode(device, `
            attribute vec3 aPosition;
            attribute vec3 aColor;
            uniform mat4 matrix_viewProjection;
            varying vec3 cuttingColor;
            void main(void) {
                cuttingColor = aColor;
                gl_Position = matrix_viewProjection * vec4(aPosition, 1.0);
            }
        `, `
            precision mediump float;
            varying vec3 cuttingColor;
            void main(void) { gl_FragColor = vec4(cuttingColor, 1.0); }
        `, material.name, {aPosition:pc.SEMANTIC_POSITION,aColor:pc.SEMANTIC_COLOR});
        const entity = new pc.Entity("HarvestCuttings");
        const instance = new pc.MeshInstance(mesh, material, entity);
        instance.cull = false;
        entity.addComponent("render", {meshInstances:[instance],castShadows:false,receiveShadows:false,enabled:false});
        app.root.addChild(entity);
        return {mesh,buffer,vertices,component:entity.render};
    }

    function writeChip(target, offset, chip) {
        const across = Math.cos(chip.yaw), along = Math.sin(chip.yaw);
        const tilt = Math.cos(chip.pitch), height = Math.sin(chip.pitch);
        const size = chip.size * chip.scale;
        for (let i = 0; i < indices.length; i++) {
            const corner = indices[i];
            const u = corners[corner][0] * size, v = corners[corner][1] * size;
            const fold = corner === 3 ? size * .21 : 0;
            const shade = i < 3 ? 1 : .75;
            target[offset++] = chip.x + across*u - along*v*tilt;
            target[offset++] = chip.y + v*height + fold;
            target[offset++] = chip.z + along*u + across*v*tilt;
            target[offset++] = chip.rgb[0] * shade;
            target[offset++] = chip.rgb[1] * shade;
            target[offset++] = chip.rgb[2] * shade;
        }
    }

    function install(app, harvestType) {
        const pool = Array.from({length:capacity}, () => ({}));
        const colors = [];
        let renderer, owner, count = 0, total = 0, nextBurst = 0;
        const update = dt => {
            if (nextBurst > 0) nextBurst -= dt;
            if (!count) return;
            if (owner !== window.GameManager?.instance || document.hidden) count = 0;
            const time = Math.min(dt,.1);
            for (let i = 0; i < count;) {
                const chip = pool[i];
                chip.age += time;
                chip.x += chip.vx*time;
                chip.y += (chip.vy - .5*gravity*time)*time;
                chip.z += chip.vz*time;
                chip.vy -= gravity*time;
                if (chip.age >= chip.life || chip.y < .08) {
                    pool[i] = pool[--count];
                    pool[count] = chip;
                    continue;
                }
                chip.yaw += chip.spin*time;
                chip.pitch -= chip.spin*.77*time;
                chip.scale = Math.min(1,(chip.life-chip.age)*5.1);
                writeChip(renderer.vertices,i*verticesPerChip*fieldsPerVertex,chip);
                i++;
            }
            renderer.mesh.primitive[0].count = count*verticesPerChip;
            renderer.component.enabled = count > 0;
            if (count) renderer.buffer.setData(renderer.vertices);
        };
        app.on("update", update);

        function emit(crop, point) {
            if (nextBurst > 0 || count >= capacity || document.hidden) return;
            const cutter = window.Cutter?.instance;
            const vehicle = window.CarMovement?.instance?.entity;
            const manager = window.GameManager?.instance;
            if (!cutter?.is_down || !vehicle || !manager?.crops?.[crop]) return;
            if (owner !== manager) {
                owner = manager;
                count = 0;
            }
            renderer ??= createRenderer(app);
            const palette = colors[crop] ??= cropPalette(app,crop);
            const nose = cutter.sub_cont.getPosition();
            const sign = vehicle.forward;
            // The vehicle template faces local -Z while audio and driving use the opposite direction.
            const fx = -sign.x, fz = -sign.z;
            const sx = fz, sz = -fx;
            const halfWidth = cutter.amount*.5;
            const lateral = point ? pc.math.clamp((point.x-nose.x)*sx + (point.z-nose.z)*sz,-halfWidth,halfWidth) : 0;
            nextBurst = burstInterval;
            for (let i = 0; i < 2 && count < capacity; i++) {
                const chip = pool[count++];
                const side = pc.math.clamp(lateral + (i-.5)*randomBetween(.45,1.1),-halfWidth,halfWidth);
                const flare = (side < 0 ? -1 : 1)*randomBetween(1.65,4.1)+(i-.5)*1.2;
                const forward = randomBetween(-.35,2.3);
                chip.id = ++total;
                chip.crop = crop;
                chip.rgb = palette[i];
                chip.x = nose.x + side*sx + .32*fx;
                chip.y = nose.y + randomBetween(.25,.53);
                chip.z = nose.z + side*sz + .32*fz;
                chip.vx = fx*forward + sx*flare;
                chip.vz = fz*forward + sz*flare;
                chip.vy = randomBetween(3.9,6.25);
                chip.yaw = randomBetween(0,6.28);
                chip.pitch = randomBetween(.3,1.9);
                chip.spin = randomBetween(-9,9);
                chip.size = randomBetween(.26,.45);
                chip.age = 0;
                chip.life = randomBetween(.58,.89);
                chip.scale = 1;
            }
        }

        const original = harvestType.prototype.harvestCell;
        harvestType.prototype.harvestCell = function (column, row, collect) {
            const point = collect ? this.positions?.[column + row*this.numCellsX] : null;
            const harvested = original.call(this,column,row,collect);
            if (collect && harvested) emit(this.crop_index,point);
            return harvested;
        };
        effect = {report: () => ({
            active:count,maximum:capacity,vertices:count*verticesPerChip,total,
            particles:pool.slice(0,count).map(({id,crop,rgb,x,y,z,scale})=>({id,crop,rgb,x,y,z,scale})),
        })};
    }

    const deadline = performance.now() + 35000;
    (function wait() {
        const app = window.pc?.Application?.getApplication();
        if (app && window.Harvest?.prototype.harvestCell) install(app,window.Harvest);
        else if (performance.now() < deadline) setTimeout(wait,80);
    })();
})();
