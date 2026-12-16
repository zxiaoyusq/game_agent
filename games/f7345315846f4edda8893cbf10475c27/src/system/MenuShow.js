import * as THREE from 'three';
import { Dummy } from '../characters/Dummy.js';

// Fondo del menú como un tráiler: planos de cámara DENTRO del mapa (nunca se ve el vacío) encuadrando a un
// grupo de muñecos, con cortes cada pocos segundos, y a los muñecos les pasan cosas (home run, globo,
// cabezón, mazazo, explosión de pintura...). En las arenas se ponen unos muñecos solo para el menú.
const SHOT_TIME = 7;
const _v = new THREE.Vector3(), _ray = new THREE.Ray();

export class MenuShow {
  constructor({ engine, world, dummies, specials, colors, makeSplat }) {
    Object.assign(this, { engine, world, specials, makeSplat });
    this.t = 0; this.shotT = 0; this.actT = 1.2; this.shotIdx = -1;
    // Muñecos de escaparate: los del Laboratorio, o unos propios alrededor del punto de aparición
    this.own = [];
    if (dummies?.length) this.cast = dummies;
    else {
      const sp = world.spawn.pos, yaw = world.spawn.yaw ?? 0;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      this.cast = [];
      [[6, 0], [8, -2.6], [8, 2.6], [10.5, -1.2], [10.5, 1.4]].forEach(([d, s], i) => {
        const x = sp.x + fx * d + rx * s, z = sp.z + fz * d + rz * s;
        const g = world.groundAt(x, z, sp.y + 3);
        if (!Number.isFinite(g) || Math.abs(g - sp.y) > 2.5) return;
        const dm = new Dummy(engine.scene, world, { position: new THREE.Vector3(x, g, z), yaw: yaw + Math.PI + (Math.random() - 0.5), color: colors[(i + 2) % colors.length] });
        dm.char.unarmed = true; if (dm.char.weapon) dm.char.weapon.visible = false;
        dm.bar.visible = false;
        this.own.push(dm); this.cast.push(dm);
      });
      if (!this.cast.length) this.cast = [];
    }
    this.shots = this.buildShots();
    this.cut = document.createElement('div');
    this.cut.id = 'menu-cut';
    document.body.appendChild(this.cut);
  }

  focus() {
    const c = new THREE.Vector3();
    if (!this.cast.length) return this.world.spawn.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    for (const d of this.cast) c.add(d.home);
    return c.multiplyScalar(1 / this.cast.length).add(new THREE.Vector3(0, 1.1, 0));
  }

  // ¿Se ve algo detrás? Rayos hacia donde mira la cámara (centro y bordes): todos tienen que chocar con el mapa
  backdropOk(pos, dir) {
    const bvh = this.world.bvh;
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    for (const [sx, sy] of [[0, 0], [-0.55, 0.12], [0.55, 0.12], [0, 0.28], [-0.4, -0.1], [0.4, -0.1]]) {
      _ray.origin.copy(pos);
      _ray.direction.copy(dir).addScaledVector(right, sx).add(new THREE.Vector3(0, sy, 0)).normalize();
      const h = bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (!h || h.distance > 140) return false;
    }
    return true;
  }

  // Planos alrededor del grupo: distintos ángulos, distancias y alturas; se quedan los que no ven el vacío
  buildShots() {
    const f = this.focus(), bvh = this.world.bvh, out = [];
    for (let i = 0; i < 48 && out.length < 6; i++) {
      const a = (i / 48) * Math.PI * 2 * 3 + Math.random() * 0.4;
      const dist = 6.5 + (i % 4) * 2.2, h = 1.2 + (i % 3) * 1.4;
      const pos = new THREE.Vector3(f.x + Math.sin(a) * dist, f.y + h, f.z + Math.cos(a) * dist);
      // la cámara tiene que estar sobre suelo del mapa y ver al grupo sin nada en medio
      const g = this.world.groundAt(pos.x, pos.z, pos.y + 1, -1e9);
      if (!(g > f.y - 4 && g < pos.y - 0.8)) continue;
      const to = _v.subVectors(f, pos); const d = to.length(); to.normalize();
      _ray.origin.copy(pos); _ray.direction.copy(to);
      const blk = bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (blk && blk.distance < d - 1.5) continue;
      if (!this.backdropOk(pos, to)) continue;
      out.push({ pos, look: f.clone(), drift: new THREE.Vector3(-to.z, 0, to.x).multiplyScalar((i % 2 ? 1 : -1) * 0.35), push: to.clone().multiplyScalar(0.45) });
    }
    // sin planos buenos (mapa raro): uno cercano al punto de aparición mirando al frente
    if (!out.length) {
      const sp = this.world.spawn.pos, yaw = this.world.spawn.yaw ?? 0;
      const pos = sp.clone().add(new THREE.Vector3(0, 2.2, 0));
      out.push({ pos, look: pos.clone().add(new THREE.Vector3(-Math.sin(yaw) * 10, -0.6, -Math.cos(yaw) * 10)), drift: new THREE.Vector3(), push: new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(0.4) });
    }
    return out;
  }

  nextShot() {
    this.shotIdx = (this.shotIdx + 1) % this.shots.length;
    this.shotT = 0;
    this.cut.classList.remove('on'); void this.cut.offsetWidth; this.cut.classList.add('on');
  }

  // Algo divertido le pasa a un muñeco al azar
  act() {
    const ready = this.cast.filter((d) => d.alive && d.state === 'stand');
    if (!ready.length) return;
    const d = ready[Math.floor(Math.random() * ready.length)];
    const cam = this.engine.camera.position;
    // de lado respecto a la cámara: se ve bien el vuelo
    const side = new THREE.Vector3().subVectors(d.position, cam).setY(0).normalize();
    const across = new THREE.Vector3(-side.z, 0, side.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
    const r = Math.random();
    const S = this.specials;
    if (r < 0.3) { // home run
      d.launch(across.clone().multiplyScalar(22).setY(11), { spin: 14, gravityScale: 0.6, source: 'menu' });
      S.pow(d.center(), 1.4, '#ffe14d');
    } else if (r < 0.48) { // mazazo: salen dos por los aires
      for (const o of ready.slice(0, 2)) { o.launch(new THREE.Vector3((Math.random() - 0.5) * 4, 13, (Math.random() - 0.5) * 4), { spin: 8, source: 'menu' }); S.pow(o.center(), 1, '#ff9a3c'); }
    } else if (r < 0.62) { // globo
      d.attachBalloon?.(4);
    } else if (r < 0.76) { // cabezón
      d.setBigHead?.(2.6, 4);
      S.pow(d.center().add(new THREE.Vector3(0, 0.8, 0)), 0.9, '#ffb02e');
    } else { // ¡explota en pintura! (y reaparece)
      const on = Dummy.damageOn; Dummy.damageOn = true;
      d.takeDamage(9999, 'body', null, { source: 'menu', push: across });
      Dummy.damageOn = on;
    }
  }

  update(dt) {
    if (!this.shots.length) return;
    this.t += dt; this.shotT += dt; this.actT -= dt;
    if (this.shotIdx < 0 || this.shotT > SHOT_TIME) this.nextShot();
    if (this.actT <= 0) { this.act(); this.actT = 2.2 + Math.random() * 1.6; }
    const s = this.shots[this.shotIdx], k = this.shotT;
    const cam = this.engine.camera;
    // dolly suave hacia el grupo + deriva lateral + un balanceo de "cámara en mano"
    cam.position.copy(s.pos).addScaledVector(s.push, k).addScaledVector(s.drift, k);
    cam.position.y += Math.sin(this.t * 0.9) * 0.06;
    _v.copy(s.look).add(new THREE.Vector3(Math.sin(this.t * 0.4) * 0.3, Math.sin(this.t * 0.55) * 0.12, 0));
    cam.lookAt(_v);
    this.engine.followShadow(s.look);
    for (const d of this.own) d.update(dt, { camera: cam, lookAt: cam.position });
    for (const d of this.cast) d.bar.visible = false; // en el menú, sin barras de vida
  }

  // Al empezar a jugar: fuera los muñecos de escaparate
  dispose() {
    const scene = this.engine.scene;
    for (const d of this.own) {
      // todo lo que cuelga del muñeco fuera de su cuerpo: globo, botas de hielo...
      d.popBalloon?.(true);
      if (d.balloon?.g) scene.remove(d.balloon.g);
      for (const b of d.iceBoots ?? []) scene.remove(b);
      d.char.root.removeFromParent(); d.bar.removeFromParent();
      d.alive = false; d.disposed = true;
    }
    this.own = [];
    // Los del Laboratorio vuelven a su sitio de pie (no se quedan a medio vuelo o con el globo)
    for (const d of this.cast) {
      d.popBalloon?.(true);
      d.position.copy(d.home);
      d.reset();
      d.com?.copy(d.position).add(new THREE.Vector3(0, 1.2, 0));
      d.char.root.position.copy(d.position);
      d.bar.visible = true;
    }
    this.cast = [];
    this.cut.remove();
  }
}
