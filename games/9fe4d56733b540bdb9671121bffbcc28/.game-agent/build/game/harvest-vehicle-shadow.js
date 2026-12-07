(() => {
    "use strict";
    const shadowAsset = 240319481;
    const bounds = [-5.65, 5.65, -6.72, 5.42];
    const height = 0.047;
    const solarX = -0.08, solarZ = -0.27;
    const steps = 16, columns = 4;
    const tile = 128;

    const vertex = `
        attribute vec3 aPosition;
        attribute vec2 aUv0;
        uniform mat4 matrix_model;
        uniform mat4 matrix_viewProjection;
        varying vec2 footprint;
        void main(void) {
            footprint = vec2(aUv0.x, 1.0 - aUv0.y);
            gl_Position = matrix_viewProjection * matrix_model * vec4(aPosition, 1.0);
        }
    `;
    const fragment = `
        precision mediump float;
        varying vec2 footprint;
        uniform sampler2D shadowMap;
        uniform vec4 shadowOffsets;
        uniform float shadowFraction;
        void main(void) {
            vec2 pixel = (footprint * 127.0 + 0.5) / 512.0;
            float left = texture2D(shadowMap, shadowOffsets.xy + pixel).a;
            float right = texture2D(shadowMap, shadowOffsets.zw + pixel).a;
            gl_FragColor = vec4(0.12, 0.048, 0.033, mix(left, right, shadowFraction));
        }
    `;

    function install(app, texture) {
        const device = app.graphicsDevice;
        const material = new pc.Material();
        material.shader = pc.createShaderFromCode(device, vertex, fragment, "HarvestVehicleShadow", {
            aPosition:pc.SEMANTIC_POSITION, aUv0:pc.SEMANTIC_TEXCOORD0,
        });
        material.name = "HarvestVehicleShadow";
        material.blendType = pc.BLEND_NORMAL;
        material.depthWrite = false;
        material.cull = pc.CULLFACE_NONE;
        material.setParameter("shadowMap", texture);
        const offsets = new Float32Array(4);
        material.setParameter("shadowOffsets", offsets);

        function makeShadow(car) {
            const [x0, x1, z0, z1] = bounds;
            const mesh = new pc.Mesh(device);
            mesh.setPositions([x0,0,z0, x1,0,z0, x1,0,z1, x0,0,z1]);
            mesh.setUvs(0, [0,0, 1,0, 1,1, 0,1]);
            mesh.setIndices([0,2,1, 0,3,2]);
            mesh.update();
            const entity = new pc.Entity("HarvestVehicleShadow");
            const instance = new pc.MeshInstance(mesh, material, entity);
            entity.addComponent("render",{meshInstances:[instance],castShadows:false,receiveShadows:false});
            car.addChild(entity);
            return entity;
        }

        let owner = null, shadow = null;
        const heading = new pc.Quat();
        const uvScale = tile / texture.width;

        function track() {
            const car = window.CarMovement?.instance?.entity;
            if (!car?.parent) return;
            if (car !== owner) {
                if (shadow?.parent) shadow.destroy();
                owner = car;
                // Destroying a scene releases the old instance's mesh buffers.
                shadow = makeShadow(car);
            }
            const position = car.getPosition();
            const right = car.right;
            const forward = car.forward;
            const lightX = right.x * solarX + right.z * solarZ;
            const lightZ = -(forward.x * solarX + forward.z * solarZ);
            const radians = Math.atan2(lightZ, lightX);
            const step = (radians * steps / (2 * Math.PI) + steps) % steps;
            const from = Math.floor(step), to = (from + 1) % steps;
            offsets[0] = (from % columns) * uvScale;
            offsets[1] = Math.floor(from / columns) * uvScale;
            offsets[2] = (to % columns) * uvScale;
            offsets[3] = Math.floor(to / columns) * uvScale;
            material.setParameter("shadowOffsets", offsets);
            material.setParameter("shadowFraction", step - from);
            shadow.setPosition(position.x, height, position.z);
            shadow.setRotation(heading.setFromEulerAngles(0, car.getEulerAngles().y, 0));
        }
        app.on("prerender", track);
    }

    const start = performance.now();
    (function wait() {
        const app = window.pc?.Application?.getApplication();
        const car = window.CarMovement?.instance?.entity;
        if (!app || !car) {
            if (performance.now() - start < 30000) setTimeout(wait, 50);
            return;
        }
        const texture = app.assets.get(shadowAsset)?.resource;
        if (texture) install(app, texture);
    })();
})();
