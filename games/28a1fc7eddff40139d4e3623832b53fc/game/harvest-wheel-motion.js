
(function () {
    "use strict";

    const frontRadius = 1.850686 / 2;
    const rearRadius = 0.925;
    const settleDistance = 0.001;
    const maxContinuousStep = 10;

    function track(node, heading, radius, direction) {
        return {
            node, heading, radius, direction,
            rest: node.getLocalRotation().clone(),
            previous: node.getPosition().clone(),
            angle: 0,
        };
    }

    function wheelsFor(car) {
        const leftPivot = car.wheel_left;
        const rightPivot = car.wheel_right;
        const axle = leftPivot.parent;
        const left = leftPivot.findByName("wheel_left");
        const right = rightPivot.findByName("wheel_right");
        const rearLeft = axle.findByName("wheel_rear_left");
        const rearRight = axle.findByName("wheel_rear_right");
        if (!left?.render || !right?.render || !rearLeft?.render || !rearRight?.render) return [];
        return [
            track(left, leftPivot, frontRadius, 1),
            track(right, rightPivot, frontRadius, -1),
            track(rearLeft, axle, rearRadius, 1),
            track(rearRight, axle, rearRadius, 1),
        ];
    }

    function install(app) {
        const delta = new pc.Vec3();
        const spin = new pc.Quat();
        const pose = new pc.Quat();
        let owner, wheels = [];
        app.on("update", () => {
            const trunk = window.Trunk?.instance;
            const load = trunk?.pile?.render;
            if (load && Number.isFinite(trunk.current) && !window.HarvestCropCargo?.ready(trunk)) {
                const visible = trunk.current > 0;
                if (load.enabled !== visible) load.enabled = visible;
                const fill = Math.min(1, Math.max(0, trunk.current / trunk.max_capacity));
                if (Number.isFinite(fill)) {
                    // Keep the new visual mound centred in the rebuilt open bed.
                    trunk.pile.setLocalPosition(0, 2.05 + 0.91 * Math.sqrt(fill), -2.32);
                }
            }

            const car = window.CarMovement?.instance;
            if (!car?.entity?.enabled) return;
            if (owner !== car) {
                wheels = wheelsFor(car);
                if (!wheels.length) return;
                owner = car;
            }
            for (const wheel of wheels) {
                const current = wheel.node.getPosition();
                delta.sub2(current, wheel.previous);
                wheel.previous.copy(current);
                const distance = -delta.dot(wheel.heading.forward);
                if (Math.abs(distance) < settleDistance || delta.lengthSq() > maxContinuousStep * maxContinuousStep) continue;

                // Roll about the mesh's axle after the stock steering pivot has turned.
                wheel.angle = (wheel.angle + wheel.direction * distance * pc.math.RAD_TO_DEG / wheel.radius) % 360;
                spin.setFromEulerAngles(wheel.angle, 0, 0);
                pose.mul2(wheel.rest, spin);
                wheel.node.setLocalRotation(pose);
            }
        });
    }

    const began = performance.now();
    (function start() {
        const app = window.pc?.Application?.getApplication();
        if (app) install(app);
        else if (performance.now() - began < 60000) setTimeout(start, 100);
    })();
})();

