
(() => {
    "use strict";
    const shedId = "cd462b59-84c1-4e39-8c3f-e177f0070cf6";
    const shadowAsset = 240319482;
    const [x0, x1, z0, z1] = [-22, 18, -26, 19];
    const receiverY = 0.107;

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
        uniform sampler2D shedMask;
        void main(void) {
            gl_FragColor = vec4(0.10, 0.07, 0.05, texture2D(shedMask, footprint).a);
        }
    `;

    function install(app, texture) {
        const device = app.graphicsDevice;
        const material = new pc.Material();
        material.name = "HarvestShedShadow";
        material.shader = pc.createShaderFromCode(device, vertex, fragment, material.name, {
            aPosition:pc.SEMANTIC_POSITION, aUv0:pc.SEMANTIC_TEXCOORD0,
        });
        material.blendType = pc.BLEND_NORMAL;
        material.depthWrite = false;
        material.cull = pc.CULLFACE_NONE;
        material.setParameter("shedMask", texture);

        let manager, shadow;
        function bindShed() {
            const active = window.GameManager?.instance;
            if (!active || active === manager) return;
            const shed = app.root.findByGuid(shedId);
            if (!shed?.parent) return;
            if (shadow?.parent) shadow.destroy();

            const mesh = new pc.Mesh(device);
            mesh.setPositions([x0,0,z0, x1,0,z0, x1,0,z1, x0,0,z1]);
            mesh.setUvs(0,[0,0, 1,0, 1,1, 0,1]);
            mesh.setIndices([0,2,1, 0,3,2]);
            mesh.update();

            shadow = new pc.Entity("HarvestShedShadow");
            const instance = new pc.MeshInstance(mesh, material, shadow);
            shadow.addComponent("render",{meshInstances:[instance],castShadows:false,receiveShadows:false});
            app.root.addChild(shadow);
            const point = shed.getPosition();
            shadow.setPosition(point.x, receiverY, point.z);
            manager = active;
        }
        bindShed();
        app.on("update",bindShed);
    }

    const deadline = performance.now() + 30000;
    (function wait() {
        const app = window.pc?.Application?.getApplication();
        const shed = app?.root.findByGuid(shedId);
        if (!shed) {
            if (performance.now() < deadline) setTimeout(wait, 50);
            return;
        }
        const texture = app.assets.get(shadowAsset)?.resource;
        if (texture) install(app, texture);
    })();
})();
