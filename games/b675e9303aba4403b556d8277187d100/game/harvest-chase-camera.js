
(() => {
    "use strict";

    const preferredNear = 4.05;
    const vehicleMargin = 0.32;
    const deadline = performance.now() + 35000;

    function keepVehicleInView(app) {
        const offset = new pc.Vec3();
        const center = new pc.Vec3();
        let camera, car, parts = [];

        app.on("prerender", () => {
            if (!camera?.entity.enabled) {
                camera = app.root.findComponents("camera").find(component =>
                    component.entity.enabled && component.entity.script?.cameraMovement);
            }
            if (!camera) return;

            const liveCar = window.CarMovement?.instance?.entity;
            if (liveCar !== car) {
                car = liveCar;
                parts = car ? car.findComponents("render").filter(render =>
                    /^(?:harvester_|wheel)/.test(render.entity.name)) : [];
            }

            const eye = camera.entity.getPosition();
            const forward = camera.entity.forward;

            let closest = Infinity;
            for (const render of parts) {
                if (!render.enabled || !render.entity.enabled) continue;
                for (const mesh of render.meshInstances) {
                    const box = mesh.mesh.aabb;
                    const transform = mesh.node.getWorldTransform();
                    const m = transform.data;
                    transform.transformPoint(box.center, center);
                    // Project the local box axes so turning keeps the correct extents.
                    const hx = Math.abs(m[0] * forward.x + m[1] * forward.y + m[2] * forward.z);
                    const hy = Math.abs(m[4] * forward.x + m[5] * forward.y + m[6] * forward.z);
                    const hz = Math.abs(m[8] * forward.x + m[9] * forward.y + m[10] * forward.z);
                    const depth = offset.sub2(center, eye).dot(forward) -
                        (box.halfExtents.x * hx + box.halfExtents.y * hy + box.halfExtents.z * hz);
                    closest = Math.min(closest, depth);
                }
            }

            // The damped chase camera may move nearer to the vehicle in reverse.
            // Keep the plane in front of the cab, wheels and bed in those frames.
            const safeDepth = Number.isFinite(closest) ? closest - vehicleMargin : 0.1;
            const near = Math.max(0.1, Math.min(preferredNear, Math.floor(safeDepth * 100) / 100));
            if (camera.nearClip !== near) camera.nearClip = near;
        });
    }

    (function waitForCamera() {
        const app = window.pc?.Application?.getApplication();
        if (app) keepVehicleInView(app);
        else if (performance.now() < deadline) setTimeout(waitForCamera, 150);
    })();
})();

