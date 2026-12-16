import * as THREE from 'three';
import { GLBMap } from '../core/GLBMap.js';
import { makeGLTFLoader } from '../core/gltf.js';
import { t } from './i18n/index.js';
import { Dummy } from '../characters/Dummy.js';

// ---------- Backrooms: easter egg ----------
// Si te bugeas (metido en un muro, debajo del mapa, al vacío, fuera del mapa) caes directamente a las
// backrooms, sin cargar ni avisar: el mapa vive lejos en la misma escena y te cambia el suelo bajo los pies.
// Allí hay pintadas y un botón / tecla E para volver a la partida.

const URL_GLB = 'assets/maps/backrooms.glb';
const OFFSET = new THREE.Vector3(4000, 0, 4000); // lejos de cualquier mapa (la niebla lo tapa todo)

const _o = new THREE.Vector3(), _ray = new THREE.Ray(), _n = new THREE.Vector3();
const HDIRS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0.7, 0, -0.7], [-0.7, 0, -0.7]].map((v) => new THREE.Vector3(...v).normalize());
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

export class Backrooms {
  constructor({ engine, world, player, input, sound, hud, specials }) {
    Object.assign(this, { engine, world, player, input, sound, hud, specials });
    this.inside = false;
    this.stuckT = 0; this.underT = 0; this.voidT = 0; this.acc = 0;
    this.last = new THREE.Vector3(); this.stillT = 0;
    this.map = null;
    // Se carga en segundo plano (345 KB) para que el salto sea instantáneo
    this.preload();
    // Red de seguridad del jugador: en vez de volver al spawn, a las backrooms
    // Caerse al vacío o salirse del mapa NO lleva a las backrooms: solo bugearse (metido en un muro o bajo el suelo)
  }

  async preload() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const gltf = await makeGLTFLoader().loadAsync(URL_GLB).catch(() => null);
      if (!gltf) return;
      // Desplazado lejos; GLBMap hornea la posición en la colisión. Se crea fuera de escena y se añade al entrar
      const model = gltf.scene;
      model.position.copy(OFFSET);
      this.map = new GLBMap(new THREE.Scene(), model, { ceilingY: 4.1, spawn: [OFFSET.x, OFFSET.z, 0] });
      this.map.group.removeFromParent();
      // precompila sus shaders para que el salto no dé tirón
      this.engine.renderer?.compile?.(this.map.group, this.engine.camera, this.engine.scene);
    })();
    return this.loading;
  }

  // ---------- Vigilante ----------
  update(dt) {
    const p = this.player;
    if (this.inside) { this.updateInside(dt); return; }
    if (!p.alive || p.pinned) { this.stuckT = this.underT = 0; return; }
    const b = this.world.bounds, pos = p.position;
    // Fuera del mapa por los lados o cayendo al vacío: directo
    this.acc += dt;
    if (this.acc < 0.15) return;
    const step = this.acc; this.acc = 0;
    const bvh = this.world.bvh;
    _o.copy(pos).setY(pos.y + p.eyeHeight * 0.55);
    // 1) Debajo del suelo: mirando hacia arriba se ve la cara de abajo de un suelo, y no hay suelo debajo
    const up = cast(bvh, _o, UP, 40), down = cast(bvh, _o, DOWN, 60);
    const under = up && up.back && (!down || down.back);
    this.underT = under ? this.underT + step : 0;
    // 2) Cayendo sin nada debajo un buen rato (por fuera del mapa, aunque esté dentro de los límites)
    // 3) Dentro de un muro: varias caras de detrás alrededor, o encajonado sin poder moverte
    let backs = 0, close = 0;
    for (const d of HDIRS) {
      const h = cast(bvh, _o, d, 3);
      if (!h) continue;
      if (h.back) backs++;
      if (h.dist < 0.6) close++;
    }
    const moved = pos.distanceTo(this.last); this.last.copy(pos);
    const wants = Math.abs(this.input?.moveX ?? 0) + Math.abs(this.input?.moveY ?? 0) > 0.3 || this.input?.jumpPressed;
    this.stillT = wants && moved < 0.04 * (step / 0.15) ? this.stillT + step : 0;
    const wall = backs >= 2 || (backs >= 1 && up?.back) || (close >= 5);
    this.stuckT = wall || (this.stillT > 0 && close >= 3) ? this.stuckT + step : Math.max(0, this.stuckT - step);
    if (this.underT > 0.5 || this.stuckT > 1.0 || this.stillT > 2.5) this.enter();
  }

  // ---------- Caer a las backrooms ----------
  enter() {
    if (this.inside) return true;
    if (!this.map) { this.preload(); return false; } // aún no cargó: la red de seguridad normal hace su trabajo
    const p = this.player, scene = this.engine.scene;
    this.inside = true;
    this.specials?.clearPunches?.(); // que no se quede el muelle cruzando el mapa
    this.timeIn = 0;
    this.mainWorld = p.world;
    if (!this.decorated) this.decorate();
    scene.add(this.map.group);
    p.world = this.map;
    // Te caes desde el techo en un punto al azar de un pasillo, manteniendo hacia dónde mirabas
    const sp = this.pickSpot();
    p.position.copy(sp).setY(this.map.bounds.min.y + 1.3);
    p.velocity.set(0, -4, 0);
    p.grounded = false;
    p.invulnerable = 1e9;
    // Ambiente: luz plana amarilla y bruma
    const e = this.engine;
    this.saved = { bg: scene.background, fog: scene.fog, hemi: [e.hemi.color.clone(), e.hemi.groundColor.clone(), e.hemi.intensity], sun: [e.sun.intensity, e.sun.castShadow] };
    scene.background = new THREE.Color('#2a2512');
    scene.fog = new THREE.Fog('#bfae62', 5, 34);
    e.hemi.color.set('#fff2bf'); e.hemi.groundColor.set('#b8a356'); e.hemi.intensity = 2.4;
    e.sun.intensity = 0.15; e.sun.castShadow = false;
    this.showUi(true);
    this.startHum();
    return true;
  }

  updateInside(dt) {
    const p = this.player;
    this.updateLost(dt);
    p.invulnerable = 1e9;
    // Si te sales también de las backrooms, vuelves a caer en ellas
    if (p.position.y < this.map.bounds.min.y - 8) { p.position.copy(this.pickSpot()).setY(this.map.bounds.min.y + 1.3); p.velocity.set(0, -4, 0); }
  }

  exit() {
    if (!this.inside) return;
    const p = this.player, scene = this.engine.scene, e = this.engine, s = this.saved;
    this.inside = false;
    this.specials?.clearPunches?.(); // que no se quede el muelle cruzando el mapa
    this.stuckT = this.underT = this.voidT = this.stillT = 0;
    scene.remove(this.map.group);
    p.world = this.mainWorld;
    scene.background = s.bg; scene.fog = s.fog;
    e.hemi.color.copy(s.hemi[0]); e.hemi.groundColor.copy(s.hemi[1]); e.hemi.intensity = s.hemi[2];
    e.sun.intensity = s.sun[0]; e.sun.castShadow = s.sun[1];
    p.invulnerable = 2;
    p.spawn(this.world.spawn);
    this.last.copy(p.position);
    this.showUi(false);
    this.stopHum();
  }

  pickSpot() {
    const m = this.map, b = m.bounds;
    for (let i = 0; i < 40; i++) {
      const x = THREE.MathUtils.lerp(b.min.x + 2, b.max.x - 2, Math.random()), z = THREE.MathUtils.lerp(b.min.z + 2, b.max.z - 2, Math.random());
      const g = m.groundAt(x, z, b.max.y - 0.5);
      if (Math.abs(g - b.min.y) > 0.4) continue;
      _o.set(x, g + 1.2, z);
      if (HDIRS.slice(0, 4).every((d) => { const h = cast(m.bvh, _o, d, 0.9); return !h; })) return _o.clone();
    }
    return m.spawn.pos.clone();
  }

  // ---------- Perdidos: muñecos que tiraste al vacío con la gravitatoria ----------
  // Cada uno hace algo raro. Como mucho 20; el resto simplemente desaparece.
  // Si aguantas 20 s seguidos aquí dentro, todos van a por ti: te rodean a un metro y te señalan.
  addLost(src) {
    this.lost ??= [];
    if (!this.map || this.lost.length >= 20) return;
    const all = ['circle', 'wall', 'stare', 'follow', 'pace', 'spin', 'cry', 'twitch', 'float', 'lie', 'sway', 'bang'];
    const free = all.filter((k) => !this.lost.some((l) => l.kind === k));
    const pool = free.length ? free : all;
    const kind = pool[Math.floor(Math.random() * pool.length)];
    const pos = this.pickSpot().setY(this.map.bounds.min.y);
    const d = new Dummy(this.engine.scene, this.map, { position: pos, color: '#' + (src.char.material?.color.getHexString() ?? 'ffffff'), name: src.name });
    d.char.unarmed = true;
    d.bar.visible = false;
    const l = { d, kind, t: Math.random() * 10, home: pos.clone(), pos: pos.clone(), yaw: Math.random() * Math.PI * 2, vel: new THREE.Vector3(), still: 0 };
    if (kind === 'wall' || kind === 'bang') {
      // de cara a la pared más cercana, a un palmo
      let best = null;
      for (const dir of HDIRS) { const h = cast(this.map.bvh, _o.copy(pos).setY(pos.y + 1.2), dir, 20); if (h && (!best || h.dist < best.dist)) best = { dist: h.dist, dir }; }
      if (best) { l.home.addScaledVector(best.dir, Math.max(0, best.dist - (kind === 'bang' ? 0.75 : 0.45))); l.yaw = Math.atan2(best.dir.x, best.dir.z); l.wallDir = best.dir.clone(); }
    }
    l.pos.copy(l.home);
    this.lost.push(l);
  }

  updateLost(dt) {
    if (!this.lost?.length) return;
    this.timeIn = (this.timeIn ?? 0) + dt;
    const hunt = this.timeIn > 20;
    const cam = this.engine.camera.position, p = this.player.position, pv = this.player.velocity;
    const pSpeed = Math.hypot(pv.x, pv.z);
    const n = this.lost.length;
    this.lost.forEach((l, i) => {
      const ch = l.d.char, r = ch.root, pos = l.pos;
      l.t += dt;
      let look = null, pose = null, point = false, lift = 0;
      l.vel.set(0, 0, 0);
      if (hunt) {
        // Su sitio en el corro alrededor de ti (a 6 m)
        const ang = (i / n) * Math.PI * 2 + 0.3;
        const slot = _o.set(p.x + Math.sin(ang) * 6, this.map.bounds.min.y, p.z + Math.cos(ang) * 6);
        const toMe = _n.subVectors(pos, p).setY(0);
        const dist = toMe.length() || 1;
        // ¿Vas a por él? Huye
        const chased = pSpeed > 1.2 && (pv.x * toMe.x + pv.z * toMe.z) / (pSpeed * dist) > 0.75 && dist < 7;
        if (chased) {
          const away = toMe.multiplyScalar(1 / dist);
          pos.addScaledVector(away, 7.5 * dt);
          l.vel.copy(away).multiplyScalar(7.5);
          l.yaw = Math.atan2(away.x, away.z);
          l.still = 0;
        } else {
          const to = _ray.direction.subVectors(slot, pos).setY(0), dd = to.length();
          if (dd > 0.08) {
            const sp = Math.min(dd / dt, pSpeed > 0.5 ? 8 : 5.5);
            to.multiplyScalar(1 / dd);
            pos.addScaledVector(to, sp * dt);
            l.vel.copy(to).multiplyScalar(sp);
            if (dd > 0.4) l.still = 0;
          }
          l.still += dt;
          l.yaw = Math.atan2(p.x - pos.x, p.z - pos.z);
          point = l.still > 1; // quietos un segundo... y te señalan
        }
        look = cam;
      } else {
        const home = l.home;
        switch (l.kind) {
          case 'circle': { // corre en círculos sin parar
            const a = l.t * 1.6;
            pos.set(home.x + Math.cos(a) * 2.2, home.y, home.z + Math.sin(a) * 2.2);
            l.vel.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(3.5);
            l.yaw = Math.atan2(l.vel.x, l.vel.z);
            break;
          }
          case 'wall': pos.copy(home); break; // quieto mirando a la pared
          case 'bang': { // se da cabezazos contra la pared, despacio
            const k = Math.max(0, Math.sin(l.t * 2.2));
            pos.copy(home).addScaledVector(l.wallDir ?? _n.set(0, 0, 1), k * 0.3);
            break;
          }
          case 'stare': pos.copy(home); l.yaw = Math.atan2(p.x - pos.x, p.z - pos.z); look = cam; break; // inmóvil, mirándote
          case 'follow': { // te sigue... solo cuando no lo miras
            const to = _o.subVectors(p, pos).setY(0), dist = to.length();
            const fwd = this.engine.camera.getWorldDirection(_n).setY(0).normalize();
            const seen = fwd.dot(_ray.direction.copy(to).multiplyScalar(-1 / (dist || 1))) < -0.5;
            if (!seen && dist > 2.2) {
              to.normalize();
              if (!cast(this.map.bvh, _ray.origin.copy(pos).setY(pos.y + 1), to, 0.7)) pos.addScaledVector(to, 2.2 * dt);
              l.vel.copy(to).multiplyScalar(2.2);
            }
            l.yaw = Math.atan2(p.x - pos.x, p.z - pos.z);
            look = cam;
            break;
          }
          case 'pace': { // va y viene por el pasillo, siempre igual
            pos.copy(home).x += Math.sin(l.t * 0.6) * 3;
            l.vel.set(Math.cos(l.t * 0.6) * 1.8, 0, 0);
            l.yaw = l.vel.x > 0 ? Math.PI / 2 : -Math.PI / 2;
            break;
          }
          case 'spin': pos.copy(home); l.yaw += dt * 0.7; break; // gira despacio sobre sí mismo
          case 'cry': pos.copy(home); break; // sentado en el suelo, llorando
          case 'twitch': pos.copy(home); if (Math.random() < dt * 2.5) l.yaw += (Math.random() - 0.5) * 2.4; break; // tics: se gira de golpe
          case 'float': pos.copy(home); lift = 0.35 + Math.sin(l.t * 0.8) * 0.08; l.yaw += dt * 0.15; break; // flota un palmo
          case 'lie': pos.copy(home); pose = 'down'; break; // tirado, sin moverse
          case 'sway': pos.copy(home); break; // se balancea de lado a lado
        }
      }
      r.position.set(pos.x, pos.y + lift, pos.z);
      r.quaternion.setFromAxisAngle(UP, l.yaw);
      // Señalar: el brazo derecho "con arma" apunta al frente (el arma no se ve)
      ch.unarmed = !point;
      if (point) ch.aimPitch = Math.atan2(cam.y - (pos.y + 1.6), Math.hypot(cam.x - pos.x, cam.z - pos.z));
      ch.update(dt, { velocity: l.vel, lookAt: look, pose });
      if (ch.weapon) ch.weapon.visible = false;
      if (!hunt) this.poseLost(l, ch);
    });
  }

  // Retoques de pose encima de la animación normal
  poseLost(l, ch) {
    const t = l.t;
    if (l.kind === 'cry') {
      // sentado con las rodillas dobladas, la cabeza entre las manos y los hombros temblando
      ch.root.position.y -= 0.55 * ch.root.scale.y;
      ch.offsetEuler('thigh_L', -1.45, 0, 0.1); ch.offsetEuler('thigh_R', -1.45, 0, -0.1);
      ch.offsetEuler('shin_L', 1.9, 0, 0); ch.offsetEuler('shin_R', 1.9, 0, 0);
      const sob = Math.sin(t * 9) * 0.06 * (Math.sin(t * 0.7) > -0.3 ? 1 : 0.2);
      ch.offsetEuler('spine', 0.35 + sob, 0, 0); ch.offsetEuler('chest', 0.25 + sob, 0, 0);
      ch.offsetEuler('head', 0.55, 0, 0);
      ch.offsetEuler('upperarm_L', -1.1, 0, 0.6); ch.offsetEuler('upperarm_R', -1.1, 0, -0.6);
      ch.offsetEuler('forearm_L', -1.9, 0, 0); ch.offsetEuler('forearm_R', -1.9, 0, 0);
    } else if (l.kind === 'twitch') {
      ch.offsetEuler('head', Math.sin(t * 31) * 0.05, Math.sin(Math.floor(t * 3) * 12.9) * 0.9, Math.sin(Math.floor(t * 2) * 7.1) * 0.5);
    } else if (l.kind === 'sway') {
      ch.offsetEuler('hips', 0, 0, Math.sin(t * 1.1) * 0.25);
      ch.offsetEuler('head', 0.2, 0, -Math.sin(t * 1.1) * 0.3);
    } else if (l.kind === 'wall' || l.kind === 'bang') {
      ch.offsetEuler('head', 0.25, 0, 0);
    } else if (l.kind === 'float') {
      ch.offsetEuler('head', -0.5, 0, 0); // mirando al techo
      ch.offsetEuler('upperarm_L', 0, 0, 1.3); ch.offsetEuler('upperarm_R', 0, 0, -1.3); // brazos en cruz
    }
  }

  // ---------- Decoración (una vez): materiales, pintadas ----------
  decorate() {
    this.decorated = true;
    const m = this.map, b = m.bounds;
    m.group.traverse((o) => {
      if (!o.isMesh) return;
      const name = (o.material?.name ?? '') + o.name;
      // luz plana de fluorescentes: todo sin sombreado (como se ve el mapa original)
      if (o.material && !o.material.isMeshBasicMaterial) o.material = new THREE.MeshBasicMaterial({ map: o.material.map ?? null, color: o.material.color ?? 0xffffff, name: o.material.name });
      if (/Ceiling_Lights/i.test(name)) o.material = new THREE.MeshBasicMaterial({ color: '#fffbe8' });
      else if (/CeilingTile/i.test(name)) o.material.color.setRGB(2.2, 2.1, 1.7); // el mapa sale casi negro sin esto
      else if (/Carpet/i.test(name)) o.material.color.setRGB(1.9, 1.75, 1.2);
    });
    const texts = [1, 2, 3, 4, 5, 6, 7].map((i) => t('br.w' + i));
    const placed = [];
    let s = 1234;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let tries = 0; tries < 160 && placed.length < 10; tries++) {
      const o = new THREE.Vector3(THREE.MathUtils.lerp(b.min.x + 2, b.max.x - 2, rnd()), b.min.y + 1.9, THREE.MathUtils.lerp(b.min.z + 2, b.max.z - 2, rnd()));
      if (Math.abs(m.groundAt(o.x, o.z, b.min.y + 3.5) - b.min.y) > 0.4) continue;
      const a = rnd() * Math.PI * 2;
      _ray.origin.copy(o); _ray.direction.set(Math.cos(a), 0, Math.sin(a));
      const h = m.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (!h || h.distance < 1.5 || h.distance > 9) continue;
      const n = h.face.normal.clone();
      if (n.dot(_ray.direction) > 0) n.negate();
      if (Math.abs(n.y) > 0.2 || placed.some((p) => p.distanceTo(h.point) < 5)) continue;
      placed.push(h.point.clone());
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.0), new THREE.MeshBasicMaterial({ map: graffiti(texts[placed.length % texts.length], rnd), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      mesh.position.copy(h.point).addScaledVector(n, 0.02).setY(b.min.y + 1.4 + rnd() * 1.4);
      mesh.lookAt(mesh.position.clone().add(n));
      mesh.rotateZ((rnd() - 0.5) * 0.16);
      m.group.add(mesh);
    }
  }

  // ---------- Interfaz: aviso abajo + botón en el menú de pausa + tecla E ----------
  showUi(on) {
    if (!this.ui) {
      const L = { respawn: t('br.respawn'), hint: t('br.hint') };
      const hint = document.createElement('div');
      hint.id = 'backrooms-hint';
      const touch = document.body.classList.contains('touch');
      hint.innerHTML = touch ? L.respawn : L.hint; // en móvil no hay tecla E: el aviso es un botón
      if (touch) { hint.style.pointerEvents = 'auto'; hint.style.zIndex = 33; hint.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.exit(); }); }
      const btn = document.createElement('button');
      btn.id = 'cp-respawn';
      btn.className = 'lb-btn lb-wide lb-quick';
      btn.textContent = L.respawn;
      btn.addEventListener('click', () => this.exit());
      window.addEventListener('keydown', (e) => { if (this.inside && e.code === 'KeyE' && !e.repeat) this.exit(); });
      this.ui = { hint, btn };
    }
    if (on) {
      document.body.appendChild(this.ui.hint);
      document.querySelector('.lb-actions')?.prepend(this.ui.btn);
    } else {
      this.ui.hint.remove();
      this.ui.btn.remove();
    }
  }

  // Zumbido de fluorescentes (archivo en bucle; si no está, uno sintetizado muy bajito)
  startHum() {
    if (this.hum) return;
    const src = this.sound?.loop?.('backrooms_hum');
    if (src) { this.hum = { src }; return; }
    const ctx = this.sound?.ctx;
    if (!ctx) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    gain.connect(ctx.destination);
    const oscs = [[120, 'sawtooth'], [240, 'triangle']].map(([f, type]) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f;
      o.connect(gain); o.start();
      return o;
    });
    this.hum = { gain, oscs };
  }

  stopHum() {
    if (!this.hum) return;
    if (this.hum.src) { try { this.hum.src.stop(); } catch { /* ya parado */ } }
    else { for (const o of this.hum.oscs) o.stop(); this.hum.gain.disconnect(); }
    this.hum = null;
  }
}

// Rayo contra el mapa: distancia y si se ha dado a la cara de DETRÁS (estás dentro / debajo de algo)
function cast(bvh, o, d, far) {
  _ray.origin.copy(o); _ray.direction.copy(d);
  const h = bvh.raycastFirst(_ray, THREE.DoubleSide);
  if (!h || h.distance > far) return null;
  _n.copy(h.face.normal);
  return { dist: h.distance, back: _n.dot(d) > 0.2 };
}

// Pintada: letras rojas oscuras irregulares, con chorretones
function graffiti(text, rnd) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 300;
  const g = c.getContext('2d');
  g.font = 'bold 92px "Comic Sans MS", "Marker Felt", "Segoe Print", cursive';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(1, 960 / g.measureText(text).width);
  g.save();
  g.translate(512, 140);
  g.scale(w, 1);
  g.fillStyle = 'rgba(110, 12, 8, 0.92)';
  g.fillText(text, 0, 0);
  g.restore();
  g.fillStyle = 'rgba(100, 10, 6, 0.85)';
  for (let i = 0; i < 14; i++) {
    const x = 60 + rnd() * 900, y = 150 + rnd() * 30, len = 20 + rnd() * 90;
    g.fillRect(x, y, 3 + rnd() * 3, len);
    g.beginPath(); g.arc(x + 2, y + len, 4, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
