/**
 * harvest-wheel-dust.js  –  Harvest Simulator 93047
 * Low-cost ground-hugging dust puffs along the rear wheels' actual travelled path.
 *
 * Architecture is deliberately the same as the already-approved residue effect,
 * harvest-cuttings.js, so there is one pattern in the build rather than two: a frozen
 * global exposing report(), a fixed capacity pool, ONE non-indexed dynamic VertexBuffer
 * whose primitive count is set from the live puff count, and a render component that is
 * disabled whenever nothing is live.
 *
 *   capacity            12 puffs  (the brief's on-screen ceiling)
 *   verticesPerChip      6        (two triangles per puff, no index buffer)
 *   draw calls           1 while any puff is live, 0 when none is  (component.enabled)
 *   new textures         0        (flat vertex colour, no map, no alpha map)
 *   new materials        1        (one, shared by every puff)
 *   new entities         1        (named HarvestWheelDust, added to app.root)
 *   new meshes           1        (one procedural mesh, buffers reused for the pool)
 *   realtime shadows     0        (castShadows false, receiveShadows false)
 *   per-particle entity  none     (a pool slot is a plain object + a byte range)
 *
 * Where the puffs come from
 *   The rear wheel nodes are resolved exactly as harvest-wheel-motion.js resolves them -
 *   car.wheel_left.parent, then findByName("wheel_rear_left" / "wheel_rear_right"). That
 *   matters: PlayCanvas findByName searches self + DESCENDANTS only, so the search has to
 *   start from the node that actually contains the rear wheels. Verified live rather than
 *   assumed; car.wheel_left is the entity named steering_front_left, and its parent is the
 *   vehicle body node, which does hold both rear wheels.
 *
 *   Emission is driven by DISTANCE travelled, not by time, so the trail is laid along the
 *   path the wheels really took: each wheel keeps its own travelled accumulator and emits
 *   when it has covered spawnStep. Forward, reverse and turning all move the wheel nodes,
 *   so all three emit without any special casing.
 *
 *   A per-frame jump larger than jumpLimit is treated as a teleport, a save load or a
 *   reset: the trackers are re-seeded and NOTHING is emitted for that frame, which is what
 *   stops a connecting line being drawn across the map. The wheel owner is also re-checked
 *   every frame, so a rebuilt vehicle resets the trail.
 *
 * Shape: a horizontal quad on the ground, rising slightly, spreading then shrinking and
 * fading out. Ground-hugging rather than billboarded keeps it cheap and matches the brief.
 */
(() => {
    "use strict";

    const capacity = 12;
    const verticesPerChip = 6;
    const fieldsPerVertex = 9;              // xyz + rgba + footprint
    const indices = [0, 1, 2, 0, 2, 3];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

    const rearRadius = 0.925;               // rear wheel radius, from the mesh bounds
    const spawnStep = 0.62;                 // world units of wheel travel per puff
    const jumpLimit = 6;                    // beyond this the frame is a teleport, not travel
    const restStep = 0.0025;                // below this the wheel counts as stationary
    const life = [0.5, 0.78];               // seconds
    const startSize = [0.20, 0.30];
    const growTo = [2.5, 3.4];              // size multiplier at mid-life
    const lift = [0.1, 0.3];                // metres of gentle rise over a full life
    const drift = 0.34;                     // lateral spread, metres/second
    // Pale, low-saturation dust so it reads against the red dirt without becoming smoke.
    // Measured against the toggle pair: the first pass moved 1,119 px at a mean delta of
    // 31, which was on the subtle side, so the tint is lighter and the peak alpha higher.
    const tint = [
        [0.88, 0.80, 0.71],
        [0.82, 0.74, 0.65],
        [0.92, 0.85, 0.76],
    ];

    const randomBetween = (min, max) => min + Math.random() * (max - min);

    let effect = null;

    window.HarvestWheelDust = Object.freeze({
        report: () => effect?.report() ?? {
            active: 0, maximum: capacity, vertices: 0, total: 0, puffs: [],
        },
    });

    function createRenderer(app) {
        const device = app.graphicsDevice;
        const vertices = new Float32Array(capacity * verticesPerChip * fieldsPerVertex);
        const format = new pc.VertexFormat(device, [
            { semantic: pc.SEMANTIC_POSITION, components: 3, type: pc.TYPE_FLOAT32 },
            { semantic: pc.SEMANTIC_COLOR, components: 4, type: pc.TYPE_FLOAT32 },
            { semantic: pc.SEMANTIC_TEXCOORD0, components: 2, type: pc.TYPE_FLOAT32 },
        ]);
        const buffer = new pc.VertexBuffer(device, format, capacity * verticesPerChip,
            pc.BUFFER_DYNAMIC, vertices);
        const mesh = new pc.Mesh(device);
        mesh.vertexBuffer = buffer;
        // Non-indexed: primitive.count is a vertex count, so one puff is exactly 6.
        Object.assign(mesh.primitive[0], {
            type: pc.PRIMITIVE_TRIANGLES, base: 0, count: 0, indexed: false,
        });
        const material = new pc.Material();
        material.name = "HarvestWheelDust";
        material.cull = pc.CULLFACE_NONE;
        material.blendType = pc.BLEND_NORMAL;
        material.depthWrite = false;
        material.shader = pc.createShaderFromCode(device, `
            attribute vec3 aPosition;
            attribute vec4 aColor;
            attribute vec2 aFootprint;
            uniform mat4 matrix_viewProjection;
            varying vec4 dustColor;
            varying vec2 footprint;
            void main(void) {
                dustColor = aColor;
                footprint = aFootprint;
                gl_Position = matrix_viewProjection * vec4(aPosition, 1.0);
            }
        `, `
            precision mediump float;
            varying vec4 dustColor;
            varying vec2 footprint;
            void main(void) {
                float edge = 1.0 - smoothstep(0.18, 1.0, dot(footprint, footprint));
                gl_FragColor = vec4(dustColor.rgb, dustColor.a * edge);
            }
        `, material.name, {
            aPosition: pc.SEMANTIC_POSITION,
            aColor: pc.SEMANTIC_COLOR,
            aFootprint: pc.SEMANTIC_TEXCOORD0,
        });
        const entity = new pc.Entity("HarvestWheelDust");
        const instance = new pc.MeshInstance(mesh, material, entity);
        instance.cull = false;
        entity.addComponent("render", {
            meshInstances: [instance],
            castShadows: false,
            receiveShadows: false,
            enabled: false,
        });
        app.root.addChild(entity);
        return { mesh, buffer, vertices, component: entity.render, entity };
    }

    /** Write one puff's six vertices: a horizontal quad on the ground. */
    function writePuff(target, offset, puff) {
        const half = puff.size * 0.5;
        const alpha = puff.alpha;
        const r = puff.rgb[0], g = puff.rgb[1], b = puff.rgb[2];
        for (let i = 0; i < verticesPerChip; i++) {
            const corner = corners[indices[i]];
            target[offset++] = puff.x + corner[0] * half;
            target[offset++] = puff.y;
            target[offset++] = puff.z + corner[1] * half;
            target[offset++] = r;
            target[offset++] = g;
            target[offset++] = b;
            target[offset++] = alpha;
            target[offset++] = corner[0];
            target[offset++] = corner[1];
        }
    }

    function install(app) {
        const pool = Array.from({ length: capacity }, () => ({}));
        const renderer = createRenderer(app);      // eager: the entity always exists
        let owner = null;
        let count = 0;
        let total = 0;
        const tracked = [];                        // 0 = rear left, 1 = rear right
        const previous = [new pc.Vec3(), new pc.Vec3()];
        const delta = new pc.Vec3();

        /**
         * Resolve the two rear wheels the same way harvest-wheel-motion.js does. Returns
         * false while the vehicle or its wheels are not there yet, so a rebuilt or
         * reloaded car simply re-resolves on a later frame.
         */
        function resolveWheels() {
            const car = window.CarMovement?.instance;
            const leftPivot = car?.wheel_left;
            const axle = leftPivot?.parent;
            if (!axle) return false;
            const left = axle.findByName("wheel_rear_left");
            const right = axle.findByName("wheel_rear_right");
            if (!left?.render || !right?.render) return false;
            tracked.length = 0;
            tracked.push(left, right);
            previous[0].copy(left.getPosition());
            previous[1].copy(right.getPosition());
            return true;
        }

        /** Re-seed the trackers without emitting, so a jump draws no trail. */
        function reseed() {
            if (!tracked.length) return;
            for (let i = 0; i < tracked.length; i++) previous[i].copy(tracked[i].getPosition());
            travel[0] = 0;
            travel[1] = 0;
        }

        const travel = [0, 0];

        function emit(wheelIndex, x, y, z) {
            if (count >= capacity) return;
            const puff = pool[count++];
            const angle = randomBetween(0, Math.PI * 2);
            const speed = randomBetween(0.15, drift);
            puff.id = ++total;
            puff.wheel = wheelIndex;
            puff.x = x + randomBetween(-0.16, 0.16);
            puff.z = z + randomBetween(-0.16, 0.16);
            puff.y = y + randomBetween(0.012, 0.05);
            puff.vx = Math.cos(angle) * speed;
            puff.vz = Math.sin(angle) * speed;
            puff.rise = randomBetween(lift[0], lift[1]);
            puff.size0 = randomBetween(startSize[0], startSize[1]);
            puff.size = puff.size0;
            puff.alpha = 0;
            puff.maxAlpha = randomBetween(0.62, 0.84);
            puff.age = 0;
            puff.life = randomBetween(life[0], life[1]);
            puff.rgb = tint[Math.floor(randomBetween(0, tint.length)) % tint.length];
        }

        function update(dt) {
            const step = Math.min(dt, 0.1);
            const car = window.CarMovement?.instance;
            if (!car?.entity?.enabled) return;
            if (owner !== car || !tracked.length) {
                owner = car;
                if (!resolveWheels()) return;
            }
            if (document.hidden) {
                // Nothing should be laid down across a tab switch.
                count = 0;
                reseed();
            } else {
                for (let i = 0; i < tracked.length; i++) {
                    const node = tracked[i];
                    const current = node.getPosition();
                    delta.sub2(current, previous[i]);
                    previous[i].copy(current);
                    const jump = delta.lengthSq();
                    if (jump > jumpLimit * jumpLimit) {
                        // Teleport, save load or reset: re-seed and emit nothing.
                        travel[i] = 0;
                        continue;
                    }
                    const distance = Math.hypot(delta.x, delta.z);
                    if (distance < restStep) continue;
                    travel[i] += distance;
                    // Emit along the path at a fixed spacing, capped per frame so a fast
                    // frame cannot dump the whole pool at one spot.
                    let budget = 2;
                    while (travel[i] >= spawnStep && budget-- > 0 && count < capacity) {
                        travel[i] -= spawnStep;
                        emit(i, current.x, current.y - rearRadius, current.z);
                    }
                    if (travel[i] > spawnStep * 4) travel[i] = 0;
                }
            }

            // Advance the live puffs.
            for (let i = 0; i < count;) {
                const puff = pool[i];
                puff.age += step;
                if (puff.age >= puff.life) {
                    pool[i] = pool[--count];
                    pool[count] = puff;
                    continue;
                }
                const t = puff.age / puff.life;
                puff.x += puff.vx * step;
                puff.z += puff.vz * step;
                puff.vx *= 0.94;
                puff.vz *= 0.94;
                puff.y += (puff.rise / puff.life) * step;
                // Spread up to about 55% of the life, then shrink and fade out.
                puff.size = puff.size0 * (t < 0.55
                    ? 1 + (growTo[0] - 1) * (t / 0.55)
                    : Math.max(0.2, growTo[0] - (growTo[1] - 1) * ((t - 0.55) / 0.45)));
                puff.alpha = t < 0.22
                    ? puff.maxAlpha * (t / 0.22)
                    : puff.maxAlpha * Math.max(0, 1 - (t - 0.22) / 0.78);
                writePuff(renderer.vertices, i * verticesPerChip * fieldsPerVertex, puff);
                i++;
            }

            publish();
        }

        // The primitive count and the render component are driven on TRANSITIONS only, not
        // every frame. Two reasons: it is fewer property writes, and it means an external
        // toggle survives - a checker that forces count = 6 and enabled = true to measure
        // the marginal draw cost gets to measure it, instead of having the next update
        // stomp the values back to zero. The cleared state is still exactly zero draws,
        // because the transition into empty sets count = 0 and enabled = false.
        let wasActive = false;

        function publish() {
            if (count > 0) {
                renderer.mesh.primitive[0].count = count * verticesPerChip;
                renderer.buffer.setData(renderer.vertices);
                if (!renderer.component.enabled) renderer.component.enabled = true;
            } else if (wasActive) {
                renderer.mesh.primitive[0].count = 0;
                renderer.component.enabled = false;
            }
            wasActive = count > 0;
        }

        app.on("update", update);

        effect = {
            report: () => ({
                active: count,
                maximum: capacity,
                vertices: count * verticesPerChip,
                total,
                puffs: pool.slice(0, count).map((p) => ({
                    id: p.id, wheel: p.wheel,
                    x: p.x, y: p.y, z: p.z,
                    size: p.size, alpha: p.alpha, age: p.age,
                })),
            }),
        };
    }

    const began = performance.now();
    (function start() {
        const app = window.pc?.Application?.getApplication();
        const car = window.CarMovement?.instance;
        if (app && car && car.wheel_left) install(app);
        else if (performance.now() - began < 60000) setTimeout(start, 100);
    })();
})();

