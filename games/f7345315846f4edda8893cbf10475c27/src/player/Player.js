import * as THREE from 'three';
import { portalHoleAt } from '../weapons/hitscan.js';
import { MOVE } from '../core/config.js';

const _seg = new THREE.Line3();
const _box = new THREE.Box3();
const _triPt = new THREE.Vector3();
const _capPt = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _savedPos = new THREE.Vector3();

// Jugador en primera persona con colisión de cápsula contra el BVH del mundo.
// position = punto de los pies. world debe tener .bvh (MeshBVH).
export class Player {
  constructor(world) {
    this.world = world;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.height = MOVE.standHeight;

    this.grounded = false;
    this.groundNormal = new THREE.Vector3(0, 1, 0);
    this.wallNormal = new THREE.Vector3(); // pared que se toca (horizontal), o (0,0,0)
    this.crouching = false;
    this.sliding = false;
    this.slideTime = 0;
    this.slideCooldown = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;

    this.impactVy = 0; // velocidad vertical más negativa al tocar suelo este frame
    this.landImpact = 0; // lo consume la cámara para el "golpe" al aterrizar
    this.justJumped = false;
    this.lastSpawn = null;
    this.onLand = null; // (impactSpeed) => void

    this.speedMult = 1; // lo ajusta el arma equipada (cuchillo más rápido, apuntar más lento)
    this.fovMult = 1; // zoom al apuntar
    this.aim = 0; // 0..1 apuntando (lo pone el arma)
    this.lookSmoothX = 0;
    this.lookSmoothY = 0;
  }

  spawn(sp) {
    this.lastSpawn = sp;
    this.position.copy(sp.pos);
    this.velocity.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.crouching = this.sliding = false;
    this.height = MOVE.standHeight;
  }

  // Altura de los ojos sobre los pies (la usa la IA de los bots)
  get eyeHeight() {
    return this.height - 0.18 * (this.height / MOVE.standHeight);
  }

  get horizontalSpeed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  update(dt, input) {
    // --- Mirar ---
    // Al apuntar: la sensibilidad baja (zoom y un 35 % extra) y el movimiento del ratón se suaviza
    const sens = this.fovMult * (1 - 0.35 * this.aim);
    const k = 1 - 0.5 * this.aim;
    this.lookSmoothX += (input.lookX - this.lookSmoothX) * k;
    this.lookSmoothY += (input.lookY - this.lookSmoothY) * k;
    this.yaw -= this.lookSmoothX * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - this.lookSmoothY * sens, -1.55, 1.55);

    // --- Dirección deseada (relativa a la cámara) ---
    // Pegado al suelo (granada de pegamento): ni andar ni saltar
    const glued = this.glueT > 0;
    if (glued) { this.glueT -= dt; this.velocity.x = this.velocity.z = 0; }
    if (this.iceT > 0) this.iceT -= dt;
    if (this.launchT > 0 && this.grounded) this.launchT -= dt; // cuenta solo ya en el suelo
    const mx = glued ? 0 : input.moveX, my = glued ? 0 : input.moveY;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    _wishDir.set(-sin * my + cos * mx, 0, -cos * my - sin * mx);
    const wishAmount = Math.min(_wishDir.length(), 1);
    if (wishAmount > 0) _wishDir.normalize();

    // --- Temporizadores ---
    this.jumpBuffer = input.jumpPressed && !glued ? MOVE.jumpBuffer : this.jumpBuffer - dt;
    this.coyote = this.grounded ? MOVE.coyoteTime : this.coyote - dt;
    this.slideCooldown -= dt;

    // --- Agacharse / deslizarse (Shift o C) ---
    const crouchHeld = input.crouchHeld;
    if (input.crouchPressed && this.grounded && !this.sliding) this.tryStartSlide();

    if (this.sliding) {
      this.slideTime += dt;
      const n = this.groundNormal;
      // Cuesta abajo el slide no se acaba por tiempo
      const downhill = n.y < 0.98 && (this.velocity.x * n.x + this.velocity.z * n.z) > 0;
      const timeUp = this.slideTime > MOVE.slideMaxTime && !downhill;
      if (!crouchHeld || timeUp || this.horizontalSpeed < MOVE.slideEndSpeed) this.sliding = false;
    }

    if (crouchHeld || this.sliding) this.crouching = true;
    else if (this.crouching && this.canStand()) this.crouching = false; // no se levanta bajo un techo bajo
    this.height = this.crouching ? MOVE.crouchHeight : MOVE.standHeight;

    // --- Salto (con buffer y coyote time) ---
    this.justJumped = false;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = MOVE.jumpSpeed;
      this.sliding = false; // el slide-jump conserva la velocidad
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.justJumped = true;
    }

    // --- Física en subpasos ---
    const wasGrounded = this.grounded;
    this.impactVy = 0;
    const h = dt / MOVE.physicsSteps;
    for (let i = 0; i < MOVE.physicsSteps; i++) {
      this.integrate(h, _wishDir, wishAmount, input.sprint);
      this.position.addScaledVector(this.velocity, h);
      this.collide(true);
    }

    if (wasGrounded && !this.grounded && !this.justJumped && this.velocity.y <= 0) this.snapToGround();

    // --- Aterrizaje (si se aterriza con Shift pulsado, se sigue deslizando) ---
    if (!wasGrounded && this.grounded) {
      if (this.impactVy < -4) {
        this.landImpact = -this.impactVy;
        this.onLand?.(this.landImpact);
      }
      if (crouchHeld && !this.sliding) this.tryStartSlide();
    }

    // Red de seguridad: si se cae del mundo, vuelve al punto de aparición
    if (this.position.y < -25 && this.lastSpawn && !this.onVoid?.()) this.spawn(this.lastSpawn);
  }

  integrate(h, wishDir, wishAmount, sprint) {
    const v = this.velocity;
    // Contra una pared, lo que empuja hacia ella se convierte en avanzar a lo largo de ella (no se queda pegado)
    const wn = this.wallNormal, into = wishDir.x * wn.x + wishDir.z * wn.z;
    if (into < 0) {
      wishDir.x -= wn.x * into;
      wishDir.z -= wn.z * into;
      const len = Math.hypot(wishDir.x, wishDir.z);
      if (len > 0.05) wishDir.multiplyScalar(1 / len);
      else wishAmount = 0;
    }

    if (this.grounded) {
      if (this.sliding) {
        this.applyFriction(h, MOVE.slideFriction);
        // En pendiente, la gravedad empuja el slide cuesta abajo
        const n = this.groundNormal;
        if (n.y < 0.999) {
          v.x += MOVE.gravity * n.y * n.x * h;
          v.z += MOVE.gravity * n.y * n.z * h;
        }
        this.accelerate(wishDir, wishAmount * MOVE.crouchSpeed, MOVE.slideSteer, h);
      } else {
        // Botas de hielo: casi sin rozamiento y cuesta mucho cambiar de dirección
        const ice = this.iceT > 0;
        // Recién lanzado por los aires: al tocar suelo resbala un poco en vez de frenar en seco
        const launched = (this.launchT ?? 0) > 0;
        this.applyFriction(h, MOVE.friction * (ice ? 0.012 : launched ? 0.25 : 1));
        const baseSpeed = this.crouching ? MOVE.crouchSpeed : sprint ? MOVE.sprintSpeed : MOVE.walkSpeed;
        this.accelerate(wishDir, wishAmount * baseSpeed * this.speedMult, MOVE.groundAccel * (ice ? 0.06 : 1), h);
      }
    } else {
      this.accelerate(wishDir, wishAmount * MOVE.airWishSpeed, MOVE.airAccel, h);
    }
    v.y -= MOVE.gravity * h;

    const sp = Math.hypot(v.x, v.z);
    if (sp > MOVE.maxHorizontalSpeed) {
      const k = MOVE.maxHorizontalSpeed / sp;
      v.x *= k;
      v.z *= k;
    }
  }

  applyFriction(h, friction) {
    const v = this.velocity;
    const sp = Math.hypot(v.x, v.z);
    if (sp < 1e-4) { v.x = v.z = 0; return; }
    const drop = Math.max(sp, MOVE.stopSpeed) * friction * h;
    const k = Math.max(sp - drop, 0) / sp;
    v.x *= k;
    v.z *= k;
  }

  // Aceleración estilo Quake/Source: solo añade velocidad hasta wishSpeed en esa dirección
  accelerate(dir, wishSpeed, accel, h) {
    if (wishSpeed <= 0) return;
    const v = this.velocity;
    const current = v.x * dir.x + v.z * dir.z;
    const add = wishSpeed - current;
    if (add <= 0) return;
    const amount = Math.min(accel * wishSpeed * h, add);
    v.x += dir.x * amount;
    v.z += dir.z * amount;
  }

  // Empieza a deslizarse si va lo bastante rápido; da un pequeño impulso
  tryStartSlide() {
    const sp = this.horizontalSpeed;
    if (this.slideCooldown > 0 || sp < MOVE.slideMinSpeed) return false;
    this.sliding = true;
    this.crouching = true;
    this.slideTime = 0;
    this.slideCooldown = MOVE.slideCooldown;
    const boost = Math.min(MOVE.slideBoost, MOVE.slideMaxBoostSpeed - sp);
    if (boost > 0) {
      this.velocity.x += (this.velocity.x / sp) * boost;
      this.velocity.z += (this.velocity.z / sp) * boost;
    }
    return true;
  }

  setCapsule(height) {
    const r = MOVE.radius, p = this.position;
    _seg.start.set(p.x, p.y + height - r, p.z);
    _seg.end.set(p.x, p.y + r, p.z);
    _box.makeEmpty();
    _box.expandByPoint(_seg.start);
    _box.expandByPoint(_seg.end);
    _box.min.addScalar(-r);
    _box.max.addScalar(r);
  }

  // Empuja la cápsula fuera de la geometría y recorta la velocidad contra paredes/techos
  collide(clipVelocity) {
    const r = MOVE.radius;
    const v = this.velocity;
    this.setCapsule(this.height);
    let grounded = false;
    const canStep = this.grounded && v.y < 1; // solo andando: en el aire no se trepa
    if (clipVelocity) this.wallNormal.set(0, 0, 0);

    this.world.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(_box),
      intersectsTriangle: (tri) => {
        const d = tri.closestPointToSegment(_seg, _triPt, _capPt);
        if (d >= r) return false;
        // Puerta de un portal: la pared se "abre" para poder cruzarla andando
        if (this.world.portalHoles?.length && portalHoleAt(this.world.portalHoles, _triPt, -0.02)) return false;
        if (d > 1e-6) _dir.subVectors(_capPt, _triPt).divideScalar(d);
        else {
          // La cápsula atraviesa el triángulo: se empuja hacia atrás (contra la velocidad), nunca hacia dentro
          tri.getNormal(_dir);
          if (_dir.dot(v) > 0) _dir.negate();
        }
        // Escalón: un borde bajo (bordillo, alfombra, tabla en el suelo...) se sube en vez de frenar en seco
        if (canStep && _dir.y <= MOVE.groundNormalY && _dir.y > -0.3) {
          const feet = _seg.end.y - r;
          const lift = Math.max(tri.a.y, tri.b.y, tri.c.y) - feet;
          if (lift > 0.005 && lift < MOVE.stepHeight) {
            _seg.start.y += lift + 0.01;
            _seg.end.y += lift + 0.01;
            grounded = true;
            return false;
          }
        }
        const depth = r - d;
        if (_dir.y > MOVE.groundNormalY) {
          // Suelo (también bultos y bordes redondeados): se sale solo hacia arriba, sin empujes hacia atrás
          const up = Math.min(depth / _dir.y, r);
          _seg.start.y += up;
          _seg.end.y += up;
        } else {
          _seg.start.addScaledVector(_dir, depth);
          _seg.end.addScaledVector(_dir, depth);
        }

        if (_dir.y > MOVE.groundNormalY) {
          // Subiendo tras un salto no contamos el contacto como "estar en el suelo"
          if (v.y < 2) {
            grounded = true;
            this.groundNormal.copy(_dir);
          }
          if (clipVelocity && v.y < 0) {
            this.impactVy = Math.min(this.impactVy, v.y);
            v.y = 0;
          }
        } else if (clipVelocity) {
          const vn = v.dot(_dir);
          if (vn < 0) v.addScaledVector(_dir, -vn);
          const hl = Math.hypot(_dir.x, _dir.z);
          if (hl > 0.5) this.wallNormal.set(_dir.x / hl, 0, _dir.z / hl);
        }
        return false;
      },
    });

    this.position.set(_seg.end.x, _seg.end.y - r, _seg.end.z);
    this.grounded = grounded;
  }

  // Mantiene al jugador pegado al suelo al bajar rampas o pequeños escalones
  // Baja en pasos cortos (de golpe se clavaría en bordes y la colisión lo expulsaría hacia atrás)
  // y nunca lo mueve en horizontal
  snapToGround() {
    _savedPos.copy(this.position);
    for (let i = 1; i <= 4; i++) {
      this.position.set(_savedPos.x, _savedPos.y - MOVE.snapDistance * i / 4, _savedPos.z);
      this.collide(false);
      if (this.grounded) {
        this.position.x = _savedPos.x;
        this.position.z = _savedPos.z;
        this.velocity.y = Math.max(this.velocity.y, 0);
        return;
      }
    }
    this.position.copy(_savedPos);
  }

  // ¿Cabe de pie? (al soltar Shift bajo un techo bajo sigue agachado)
  canStand() {
    const r = MOVE.radius - 0.02;
    this.setCapsule(MOVE.standHeight);
    let blocked = false;
    this.world.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(_box),
      intersectsTriangle: (tri) => {
        if (tri.closestPointToSegment(_seg, _triPt, _capPt) < r) {
          // Ignora el suelo que pisamos: solo cuenta lo que esté por encima de la cintura
          if (_triPt.y > this.position.y + MOVE.crouchHeight * 0.5) blocked = true;
        }
        return blocked;
      },
    });
    return !blocked;
  }
}
