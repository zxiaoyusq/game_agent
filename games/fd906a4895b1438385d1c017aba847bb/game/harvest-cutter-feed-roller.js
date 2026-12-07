(function () {
    "use strict";

    function updateRollers(dt) {
        const cutter = window.Cutter?.instance;
        const speed = window.CarMovement?.instance?.currentSpeed;
        if (!cutter?.is_down || !(speed < -0.2)) return;
        const step = Math.min(-speed * 14, 480) * Math.min(dt, 0.05);
        for (const segment of cutter.segments) {
            segment.findByName("CutterFeedRoller")?.rotateLocal(step, 0, 0);
        }
    }

    function install() {
        const app = window.pc?.Application?.getApplication();
        if (app) app.on("update", updateRollers);
        else window.addEventListener("load", install, { once: true });
    }

    install();
})();

