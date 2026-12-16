import * as THREE from 'three';
import { SIZE, fitFov } from './core/config.js';
import { Engine } from './core/Engine.js';
import { GameLoop } from './core/GameLoop.js';
import { Input } from './core/Input.js';
import { LabRoom } from './core/LabRoom.js';
import { applyMapTheme } from './core/MapThemes.js';
import { GLBMap } from './core/GLBMap.js';
import { labLevel, LAB_SPAWN, LAB_DUMMIES } from './core/LabLevel.js';
import { arenaLevel, ARENA_SPAWN } from './core/ArenaLevel.js';
import { temploLevel, TEMPLO_SPAWN } from './core/TemploLevel.js';
import { playaLevel, PLAYA_SPAWN } from './core/PlayaLevel.js';
import { Player } from './player/Player.js';
import { CameraRig } from './player/CameraRig.js';
import { WeaponSystem } from './weapons/WeaponSystem.js';
import { Viewmodel } from './weapons/Viewmodel.js';
import { Effects } from './weapons/Effects.js';
import { Specials } from './weapons/Specials.js';
import { strikeColor } from './weapons/SpecialsExtra.js';
import { ComboMeter } from './system/ComboMeter.js';
import { loadWeaponTemplates, setWeaponTeamColor, buildWeaponModel } from './weapons/models.js';
import { WEAPONS, SLOT_ORDER, DEFAULT_LOADOUT } from './weapons/weapons.js';
import { HUD } from './system/HUD.js';
import { SoundFX } from './system/SoundFX.js';
import { Music } from './system/Music.js';
import { SettingsMenu } from './system/SettingsMenu.js';
import { Arsenal } from './system/Arsenal.js';
import { Rooms } from './system/Rooms.js';
import { loadCharacterTemplate, SKIN_COLORS } from './characters/Character.js';
import { Dummy } from './characters/Dummy.js';
import { Backrooms } from './system/Backrooms.js';
import { MenuShow } from './system/MenuShow.js';
import { initMenuFx } from './system/MenuFx.js';
import { EpicKills } from './system/EpicKills.js';
import { LabSwitch } from './core/LabSwitch.js';
import { Onboarding } from './system/Onboarding.js';
import { Rounds } from './system/Rounds.js';
import { initUiScale } from './system/UiScale.js';
import { Crazy } from './system/CrazySDK.js';
import { Daily } from './system/Daily.js';
import { Economy } from './system/Economy.js';
import { Character } from './characters/Character.js';
import { Paint } from './characters/Paint.js';

const DEATH_CAM_TIME = 1.7; // segundos viendo tu muerte en tercera persona antes de volver
const SPAWN_SHIELD = 2.5; // escudo al reaparecer
import { Storage } from './system/storage.js';
import { applyI18n, onLangChange, t, weaponName } from './system/i18n/index.js';
import { NavGraph } from './ai/NavGraph.js';
import { BotManager } from './ai/BotManager.js';
import { makeCombatant } from './player/PlayerCombat.js';

// Mapas: el Laboratorio (zona pequeña de pruebas) y 5 trozos del Prototype Map para la Arena.
// Prototype Map (AngeloMaN87, Unity Asset Store) convertido a GLB.
const MAP_URL = 'assets/maps/prototype_map.glb';
const MAPS = {
  // Laboratorio: nivel de pruebas hecho a mano (src/core/LabLevel.js)
  lab: { lab: true, level: labLevel, spawn: LAB_SPAWN, dummies: LAB_DUMMIES },
  // Arena de Bloques: mapa grande hecho a mano (src/core/ArenaLevel.js), lleno de bots
  bloques: { level: arenaLevel, spawn: ARENA_SPAWN, bots: 16 },
  // Arena · Templo: mapa grande y vertical hecho a mano (src/core/TemploLevel.js)
  templo: { level: temploLevel, spawn: TEMPLO_SPAWN, bots: 24 },
  // Arena · Playa: plataformas de arena y piscinas, mapa enorme hecho a mano (src/core/PlayaLevel.js)
  playa: { level: playaLevel, spawn: PLAYA_SPAWN, bots: 24 },
  // Mapas propios (.glb aparte, limpiados en Blender): el recorte solo los cierra con paredes
  tdm: { url: 'assets/maps/tdm.glb', crop: [-33.2, 33.2, -41.2, 41.2] },
  torres: { crop: [-60, 5, -98, -42] }, // rejilla prototipo, sin tema
  rp: { url: 'assets/maps/rp.glb', crop: [-53, 53, -115, 115], bots: 8 },
  // Cocina gigante (Cute Low Poly Kitchen Pack, la de paredes verdes, ×3,5): los personajes son del tamaño de un ratón
  cocina: { url: 'assets/maps/cocina.glb', crop: [-25.1, 25.1, -25.5, 25.5], wallHeight: 24, wallColor: '#4f7d4a', ceiling: { y: 23.2, color: '#eef3e6' } },
  // Sci-Fi Styled Modular Pack (karboosx): el interior del puesto avanzado con su techo, ×6 (personajes diminutos)
  scifi: { url: 'assets/maps/scifi.glb', crop: [-59.1, 59.1, -58.4, 58.4], wallHeight: 26, wallColor: '#3a4150', ceilingY: 22.6, ceiling: { y: 24.1, color: '#2a2f3a' }, floor: { y: 0.03, color: '#454c5c' }, spawn: [-40, -44, -2.4] },
};
// Datos de cada mapa para las tarjetas del menú: icono, color, tamaño y bots
const MAP_INFO = {
  lab: { icon: '🧪', color: '#3cc8ff', size: '40×48 m', mode: 'lab' },
  bloques: { icon: '🧱', color: '#ff9a3c', size: '92×92 m' },
  templo: { icon: '🏛️', color: '#ff7a45', size: '220×160 m' },
  playa: { icon: '🏖️', color: '#3cb4ff', size: '240×180 m' },
  tdm: { icon: '🎯', color: '#ff5d6c', size: '66×82 m' },
  torres: { icon: '🗼', color: '#a78bff', size: '65×56 m' },
  rp: { icon: '🔧', color: '#9fb4c8', size: '106×230 m' },
  cocina: { icon: '🍳', color: '#7ed36b', size: '50×51 m' },
  scifi: { icon: '🛰️', color: '#5ee0d0', size: '118×117 m' },
};
const MAP_KEY = 'lab.map';
// Cambiar de mapa: la misma pantalla de carga que al arrancar aparece ANTES de salir y sigue al cargar el
// mapa nuevo (sin parpadeo ni página en blanco entre medias)
function coverAndGo(url) {
  let c = document.getElementById('boot-cover');
  if (!c) {
    c = document.createElement('div');
    c.id = 'boot-cover';
    c.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#0b0f1a;opacity:0;transition:opacity .2s';
    c.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:18px"><div style="font:italic 900 52px/0.9 'Barlow Condensed',system-ui,sans-serif;color:#ffc93c;text-align:center;text-shadow:0 5px 0 rgba(0,0,0,.35)"><small style="display:block;font-size:22px;color:#fff;letter-spacing:.08em">DUMMY SMASH</small>ARENA</div><div style="width:42px;height:42px;border-radius:50%;border:4px solid rgba(255,255,255,.18);border-top-color:#ffd23c;animation:bootSpin .8s linear infinite"></div></div><style>@keyframes bootSpin{to{transform:rotate(360deg)}}</style>`;
    document.body.appendChild(c);
    void c.offsetWidth;
    c.style.opacity = '1';
  }
  setTimeout(() => location.replace(url), 220); // replace: sin entrada nueva en el historial
}
const _tpDir = new THREE.Vector3(), _tpRay = new THREE.Ray(); // cámara en tercera persona (cabezón)
const MAP_ID = (() => {
  const q = new URLSearchParams(location.search).get('map');
  if (MAPS[q] || q === 'boxes') return q;
  // Primera vez: directo al Laboratorio (las micro-misiones van ahí)
  if (!Onboarding.done) return 'lab';
  const saved = Storage.get(MAP_KEY);
  return MAPS[saved] ? saved : 'lab';
})();
const IS_LAB = MAP_ID === 'lab' || MAP_ID === 'boxes';

// Bots (IA de Rivals): en la Arena, todos contra todos; en el Laboratorio, ninguno.
// ?bots=0 los quita, ?bots=10 pone diez.
// En móvil, como mucho 8 bots (la IA y los personajes son lo que más cuesta)
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
const BOT_COUNT = Math.max(0, Math.min(IS_MOBILE ? 8 : 32, Number(new URLSearchParams(location.search).get('bots') ?? (IS_LAB ? 0 : MAPS[MAP_ID]?.bots ?? 6))));
// Nombre del arma (o del golpe) en el registro de bajas
const KILL_LABEL = {
  homerun: 'bate_home_run', return_to_sender: 'bate_home_run', golf_helado: 'bate_home_run', meteorito: 'mazo_sismico',
  bomba_andante: 'pistola_chicle', escala_grande: 'pistola_escala', escala_pequena: 'pistola_escala',
};
const killWeapon = (source) => (!source || source === 'impact' ? '💥' : weaponName(KILL_LABEL[source] ?? source));

// Armas equipadas: las elegidas en el Arsenal (guardadas); la URL manda si trae ?loadout=sniper,revolver,katana
const LOADOUT_KEY = 'lab.loadout';
// Monedas y armas desbloqueadas (fuera del Laboratorio solo se puede llevar lo desbloqueado)
const ECO = new Economy();
function readLoadout() {
  const out = { ...DEFAULT_LOADOUT };
  const saved = Storage.getJSON(LOADOUT_KEY) ?? {};
  // Las armas labOnly (Pistola de Gravedad) solo se pueden llevar en el Laboratorio
  const allowed = (id) => WEAPONS[id] && (IS_LAB || !WEAPONS[id].labOnly);
  for (const s of SLOT_ORDER) if (allowed(saved[s]) && WEAPONS[saved[s]].slot === s) out[s] = saved[s];
  // En el Laboratorio la Pistola de Gravedad es el arma principal: siempre se empieza con ella
  if (IS_LAB) out[WEAPONS.pistola_gravedad.slot] = 'pistola_gravedad';
  // Primera vez: el bate en el hueco 1 (la 3.ª misión es un HOME RUN)
  if (IS_LAB && !Onboarding.done) out.melee = 'bate_home_run';
  const ids = new URLSearchParams(location.search).get('loadout')?.split(',') ?? [];
  for (const id of ids) if (allowed(id)) out[WEAPONS[id].slot] = id;
  // Fuera del Laboratorio, un arma bloqueada se cambia por la de inicio de ese hueco
  if (!IS_LAB) for (const s of SLOT_ORDER) if (!ECO.isUnlocked(out[s])) out[s] = DEFAULT_LOADOUT[s];
  return out;
}

// ?map=boxes usa la sala de pruebas de cajas; si el .glb no carga, también
async function loadWorld(scene) {
  if (MAP_ID === 'boxes') return new LabRoom(scene);
  try {
    return await GLBMap.load(scene, MAPS[MAP_ID].url ?? MAP_URL, MAPS[MAP_ID]);
  } catch (e) {
    console.warn('[Mapa] no se pudo cargar, se usa la sala de pruebas', e);
    return new LabRoom(scene);
  }
}

// Muñecos de pruebas delante del punto de aparición: varios quietos (te siguen con la mirada)
// y uno corriendo en círculos. Cada uno con un color y un arma al azar.
function spawnDummies(scene, world) {
  const sp = world.spawn, yaw = sp.yaw;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); // delante
  const rx = Math.cos(yaw), rz = -Math.sin(yaw); // derecha
  const ids = Object.keys(WEAPONS);
  const at = (d, s) => {
    const x = sp.pos.x + fx * d + rx * s, z = sp.pos.z + fz * d + rz * s;
    return new THREE.Vector3(x, world.groundAt(x, z), z);
  };
  // Laboratorio: 5 muñecos quietos y sin nada en las manos. Arena: ninguno (están los bots).
  if (!IS_LAB) return [];
  const spots = MAPS[MAP_ID]?.dummies;
  const layout = spots ?? [[9, 0], [11, -3.5], [11, 3.5], [13.5, -5.5], [13.5, 5.5]];
  return layout.map(([d, s, move], i) => {
    const position = spots ? new THREE.Vector3(d, world.groundAt(d, s), s) : at(d, s);
    const dummy = new Dummy(scene, world, {
      position, move, yaw: yaw + Math.PI,
      color: SKIN_COLORS[i % SKIN_COLORS.length],
      weaponId: ids[0],
    });
    dummy.char.unarmed = true;
    dummy.char.weapon.visible = false;
    return dummy;
  });
}

// Monta los sistemas y decide cuándo se juega (ratón capturado) y cuándo se está en pausa.
class Lab {
  constructor(engine, world) {
    this.engine = engine;
    this.world = world;
    this.player = new Player(this.world);
    this.player.spawn(this.world.spawn);
    this.player.meteor = false;
    this.hitstop = 0;
    // Tu color de esta partida (el de tu pintura al morir)
    this.playerColor = SKIN_COLORS[Math.floor(Math.random() * SKIN_COLORS.length)];
    setWeaponTeamColor(this.playerColor); // fusil, francotirador y escopeta llevan tu color
    this.playerBody = new Character({ color: this.playerColor, weaponId: 'rifle' });
    this.playerBody.root.visible = false;
    this.engine.scene.add(this.playerBody.root);
    // Tu propio cuerpo solo se dibuja dentro de las vistas de los portales (te ves al mirar por ellos)
    this.portalHooks = {
      before: () => { if (this.player.alive && !this.deathCam) this.playerBody.root.visible = true; },
      after: () => { if (!this.deathCam && !this.thirdPerson) this.playerBody.root.visible = false; },
    };
    this.engine.followShadow(this.player.position);
    this.rig = new CameraRig(this.engine.camera);
    this.input = new Input(this.engine.renderer.domElement);

    this.hud = new HUD();
    this.hud.camera = this.engine.camera;
    this.dummies = spawnDummies(this.engine.scene, this.world);
    // Laboratorio: interruptor para que los muñecos reciban daño o no (a un lado del punto de aparición)
    if (IS_LAB) {
      const sp = this.world.spawn, yaw = sp.yaw;
      const x = sp.pos.x - Math.sin(yaw) * 2 + Math.cos(yaw) * 3.5, z = sp.pos.z - Math.cos(yaw) * 2 - Math.sin(yaw) * 3.5;
      const pos = new THREE.Vector3(x, this.world.groundAt(x, z), z);
      this.labSwitch = new LabSwitch(this.engine.scene, pos, Math.atan2(sp.pos.x - x, sp.pos.z - z), {
        onToggle: (on) => {
          Dummy.damageOn = on;
          if (!on) for (const d of this.dummies) d.heal();
          this.sound.pop?.(0.6);
        },
      });
    }
    this.bots = [];
    this.playerTargets = [...this.dummies]; // a lo que disparas tú (muñecos y bots)
    this.allTargets = [...this.dummies, this.player]; // lo que afectan las armas especiales
    makeCombatant(this.player, {
      onDamaged: (amount, attacker) => {
        if (amount <= 0) return;
        this.hud.setHealth(this.player.health, true);
        // Con el Arsenal abierto en partida: el borde se pone rojo (te están dando)
        if (this.arsenal?.isOpen) { document.body.classList.remove('hurt-ars'); void document.body.offsetWidth; document.body.classList.add('hurt-ars'); }
        this.rig.shake(Math.min(0.5, amount / 60));
        this.sound.hit(false);
      },
      onDeath: (attacker, source) => {
        this.epicKills?.died(attacker);
        this.hud.setHealth(0);
        this.hud.death(attacker?.name ? t('death.by', { name: attacker.name }) : t('death.fall'));
        this.hud.killfeed(attacker?.name ?? '💥', this.player.name, killWeapon(source));
        if (attacker?.isBot) { attacker.kills++; attacker.brain.onKill(); }
        this.rounds?.kill(attacker, this.player);
        this.startDeathCam(attacker);
      },
      // Sartén: lo que te iba a dar se lo devuelves al que te lo hizo y lo dejas aturdido
      onParry: (attacker, amount) => {
        this.sound.clong();
        this.hud.banner(t('e.clong'), '', '#ffe14d');
        this.specials.pow(this.player.center(), 1.4, '#ffe14d');
        if (attacker && attacker !== this.player && attacker.takeDamage) {
          attacker.takeDamage(amount, 'body', this.player, { source: 'sarten_rebote', point: attacker.center?.() });
          attacker.stun?.(1);
        }
      },
    });
    this.effects = new Effects(this.engine.scene);
    this.paint = new Paint(this.engine.scene, this.world, this.effects);
    this.sound = new SoundFX();
    // Clic de los botones de los menús
    document.addEventListener('click', (e) => { if (e.target.closest?.('button')) this.sound.uiClick(); }, true);
    this.music = new Music(this.sound);
    this.viewmodel = new Viewmodel();
    this.combo = new ComboMeter(this.hud, this.sound);
    const shake = (a) => this.rig.shake(a);
    const hitstop = (s) => { this.hitstop = Math.max(this.hitstop, s); };
    this.specials = new Specials({
      scene: this.engine.scene, world: this.world, player: this.player, effects: this.effects, sound: this.sound,
      hud: this.hud, getTargets: () => this.allTargets, onShake: shake, onHitstop: hitstop,
    });
    // STRIKE: ×2 con el 2.º bolo y sube con cada uno más (el cartel cambia de color con el nivel)
    this.specials.onStrike = (t, count, owner) => { if (owner === this.player) { this.daily?.strike(count); this.combo.named(t, 'strike', count, strikeColor(count)[1]); if (count >= 3) this.epic(`STRIKE ×${count}`, count >= 5 ? t('e.strike.s5') : t('e.strike.s'), strikeColor(count)[1], count >= 5 ? 'big' : 'mid'); } };
    this.specials.onGumPop = (gum, hits) => { if (gum.host && hits.length >= 2) this.combo.named(gum.host, 'bomba_andante'); };
    this.weapons = new WeaponSystem({
      player: this.player, camera: this.engine.camera, world: this.world, effects: this.effects, specials: this.specials,
      hud: this.hud, sound: this.sound, viewmodel: this.viewmodel, loadout: readLoadout(), targets: this.playerTargets,
    });
    // Laboratorio: se empieza con la Pistola de Gravedad en la mano
    if (IS_LAB) {
      const start = 'pistola_gravedad';
      const gi = this.weapons.slots.findIndex((sl) => sl.def.id === start);
      if (gi >= 0) this.weapons.equip(gi, true);
    }
    this.weapons.onShake = shake;
    this.weapons.onHitstop = hitstop;
    this.weapons.onNamedCombo = (target, key) => this.combo.named(target, key);
    for (const d of this.dummies) d.onEvent = (type, e) => this.onDummyEvent(type, e);

    // Bots de Rivals por todo el mapa
    if (BOT_COUNT > 0) {
      this.nav = new NavGraph(this.world);
      console.info(`[IA] grafo de navegación: ${this.nav.nodes.length} puntos en ${this.nav.buildTime} ms`);
      this.botManager = new BotManager({
        scene: this.engine.scene, world: this.world, nav: this.nav, specials: this.specials, sound: this.sound,
        effects: this.effects, player: this.player, dummies: this.dummies, count: BOT_COUNT,
        onEvent: (type, e) => this.onDummyEvent(type, e),
        onKill: (killer, victim, source) => {
          this.hud.killfeed(killer?.name ?? '💥', victim.name, killWeapon(source), killer === this.player);
          if (killer === this.player) this.rewardKill();
          this.rounds?.kill(killer, victim);
        },
      });
      this.bots = this.botManager.bots;
      // Partida por rondas de 5 min (al entrar ya está empezada)
      if (!IS_LAB) this.rounds = new Rounds({
        player: this.player, bots: this.bots, sound: this.sound, onNewRound: () => this.newRound(), fresh: new URLSearchParams(location.search).has('fresh'),
        onEnd: () => this.roundEnded(), onX2: (n) => this.doubleCoins(n), onContinue: () => this.continueRound(), onMenu: () => this.goMainMenu(),
      });
      this.playerTargets.push(...this.bots);
      this.allTargets.unshift(...this.bots);
    }
    this.hud.setHealth(this.player.health);
    this.player.onLand = (speed) => {
      this.sound.land(speed > 12);
      this.lastLand = speed;
      if (speed > 9) {
        const at = this.player.position.clone();
        const k = Math.min(1, (speed - 9) / 14);
        const V = this.specials.vfx;
        for (let i = 0; i < 10 + k * 14; i++) {
          const a = Math.random() * Math.PI * 2;
          V.smoke.emit({ pos: at.clone().add(new THREE.Vector3(Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3)),
            vel: new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)).multiplyScalar(2 + k * 4), life: 0.7, size: [0.3, 1 + k],
            color: ['#d8cfbf', '#a89f90'], alpha: [0.35 + k * 0.2, 0], drag: 3 });
        }
        this.specials.casings.blast(at, 2 + k * 3, 3 + k * 5); this.specials.debris.blast(at, 2 + k * 3, 3 + k * 5);
        this.rig.shake(0.1 + k * 0.3);
      }
    };
    this.engine.onResize = () => this.viewmodel.onResize();
    // Música solo en los menús (inicio, pausa, ajustes, Arsenal); en partida, silencio
    this.sound.onUnlock = () => { if (!this.input.pointerLocked && !this.softPlay) this.music.start(); };

    // ---------- Modelos de armas que llegan por tandas (sin tirones) ----------
    // Todo el trabajo de preparar cada arma se parte en tareas pequeñas que se hacen en los ratos libres
    // del navegador, como mucho ~6 ms por fotograma (antes cada tanda costaba 60-120 ms de golpe: los
    // "11 tirones" de los primeros segundos).
    const R = this.engine.renderer, cam = this.engine.camera;
    const tasks = [];
    let pumping = false;
    const pumpTasks = () => {
      if (pumping || !tasks.length) return;
      pumping = true;
      const idle = window.requestIdleCallback ?? ((f) => setTimeout(() => f({ timeRemaining: () => 6 }), 16));
      idle((deadline) => {
        const end = performance.now() + Math.min(6, Math.max(2, deadline.timeRemaining?.() ?? 6));
        do tasks.shift()(); while (tasks.length && performance.now() < end);
        pumping = false;
        if (tasks.length) setTimeout(pumpTasks, 0);
      }, { timeout: 300 });
    };
    // Mini-escena solo para preparar las SOMBRAS de las armas nuevas (antes se dibujaba el mundo entero)
    const shadowScene = new THREE.Scene();
    const shadowSun = this.engine.sun.clone();
    shadowSun.shadow = this.engine.sun.shadow.clone();
    shadowScene.add(shadowSun, shadowSun.target);
    const shadowRT = new THREE.WebGLRenderTarget(8, 8);
    // Cámara que no ve nada en color (capa 1): así ese dibujado solo hace la pasada de sombra
    const shadowCam = cam.clone();
    shadowCam.layers.set(1);
    const warmWorld = (id) => {
      const m = buildWeaponModel(id);
      m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      m.position.copy(cam.position).add(new THREE.Vector3(0, 0, -2).applyQuaternion(cam.quaternion));
      shadowSun.position.copy(m.position).add(new THREE.Vector3(5, 10, 5));
      shadowSun.target.position.copy(m.position);
      shadowScene.add(m);
      // Shader con las luces y la niebla del mundo de verdad (si no, compilaría otra variante y daría tirón luego)
      R.compile(shadowScene, cam, this.engine.scene);
      const prev = R.getRenderTarget();
      R.setRenderTarget(shadowRT);
      R.render(shadowScene, shadowCam);
      R.setRenderTarget(prev);
      m.traverse((o) => {
        if (!o.isMesh) return;
        for (const mt of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) if (mt[k]) R.initTexture(mt[k]);
      });
      shadowScene.remove(m);
    };
    // ids: las armas que acaban de llegar; urgent: hacerlo ya (todavía en el menú/carga)
    const warmWeapons = (ids, urgent = false) => {
      const list = [];
      // Arma en la mano (solo las nuevas) y su compilado
      for (const id of ids) list.push(() => this.viewmodel.rebuildModels([id]));
      list.push(() => this.viewmodel.precompile(R, ids));
      // Muñecos y bots que usan alguna de estas armas: uno por tarea
      for (const d of [...this.dummies, ...this.bots]) {
        const own = d.weapons ? Object.values(d.weapons).map((w) => w.def.id) : [d.char.weaponId];
        if (!own.some((id) => ids.includes(id))) continue;
        list.push(() => {
          const current = d.isBot ? d.currentWeapon.def.id : d.char.weaponId;
          d.char.clearWeaponCache(ids);
          // Cada arma "de reserva" se compila al construirla (si no, al sacarla por primera vez: tirón)
          for (const id of own) if (ids.includes(id)) { d.char.setWeapon(id); R.compile(d.char.root, cam, this.engine.scene); }
          d.char.setWeapon(current);
        });
      }
      // En el mundo (bots, objetos lanzados): shader, sombra y texturas, de una en una
      for (const id of ids) list.push(() => warmWorld(id));
      if (urgent) for (const f of list) f();
      else { tasks.push(...list); pumpTasks(); }
    };
    // Todos los efectos especiales compilados desde ya (sin tirones la primera vez que salen)
    this.specials.warmUp(this.engine.renderer, this.engine.camera, [this.paint?.mesh, ...(this.effects.warmMeshes?.() ?? [])]);
    // Primero las armas que se ven nada más empezar: las tuyas y las de los bots
    const firstIds = new Set(Object.values(this.weapons.loadout));
    for (const b of this.bots) for (const w of Object.values(b.weapons)) firstIds.add(w.def.id);
    loadWeaponTemplates(undefined, {
      first: [...firstIds],
      onMore: (ids) => { const ok = ids.filter((id) => WEAPONS[id]); if (ok.length) warmWeapons(ok); },
    }).then(() => warmWeapons(Object.keys(WEAPONS), !this.started))
      .catch((e) => console.warn('[Armas] no se pudo cargar el modelo', e));

    this.setupMenus();
    onLangChange(() => this.weapons.refreshSlotNames());

    this.loop = new GameLoop(this.engine.renderer, {
      update: (dt) => this.update(dt),
      render: () => {
        this.specials.renderPortalViews(this.engine.renderer, this.engine.camera, this.portalHooks);
        this.engine.render(this.playing && this.player.alive && !this.thirdPerson ? this.viewmodel : null);
      },
    });
    // ?fps en la dirección: contador de FPS, peor fotograma y resolución interna (para buscar tirones)
    const fpsEl = new URLSearchParams(location.search).has('fps') ? Object.assign(document.createElement('div'), { id: 'fps' }) : null;
    if (fpsEl) {
      fpsEl.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#7f7;font:600 13px monospace;pointer-events:none;white-space:pre';
      document.body.appendChild(fpsEl);
    }
    let fN = 0, fT = 0, fMax = 0, fBad = 0;
    this.loop.onFrame = (ms, work) => {
      if (this.playing) this.engine.adaptQuality(ms, work);
      if (!fpsEl) return;
      fN++; fT += ms; fMax = Math.max(fMax, ms); if (ms > 33) fBad++;
      if (fT > 500) {
        fpsEl.textContent = `${Math.round(fN * 1000 / fT)} FPS  peor ${fMax.toFixed(0)} ms  tirones ${fBad}
resolución ×${this.engine.scale.toFixed(2)}`;
        fN = 0; fT = 0; fMax = 0;
      }
    };
    this.loop.start();
    // Primer frame dibujado: el rig coloca la cámara aunque aún no se juegue
    this.rig.update(0, this.player, this.input);
  }

  get menuOpen() {
    return this.settings.isOpen || this.arsenal.isOpen;
  }

  // softPlay: jugador nuevo (o entrando a una partida) que ya está jugando sin haber hecho clic todavía.
  // Las teclas funcionan; el primer clic captura el ratón para apuntar (el navegador exige ese clic).
  get playing() {
    return (this.input.pointerLocked || this.softPlay) && !this.menuOpen;
  }

  // En una arena la partida sigue mientras eliges en el Arsenal (los bots te pueden atacar)
  get live() {
    return this.playing || (this.started && !IS_LAB && this.arsenal?.isOpen && this.arsenal.live && !this.settings.isOpen);
  }

  // Cuenta atrás al terminar el tutorial y a una arena al azar
  toArena() {
    const el = Object.assign(document.createElement('div'), { id: 'to-arena' });
    document.body.appendChild(el);
    let n = 4;
    const tick = () => {
      el.innerHTML = `<b>${t('tut.go')}</b><span>${t('tut.goSub', { n })}</span>`;
      this.sound.uiClick?.();
      if (n-- <= 0) { Storage.set(MAP_KEY, ''); this.goArena?.(); return; }
      setTimeout(tick, 1000);
    };
    this.sound.epicSting?.('mid');
    tick();
  }

  // Al soltar el ratón / cerrar algo: dentro de una partida, el menú de PAUSA; si no, el menú principal
  // SEGUIR: la pausa NO se quita hasta que el ratón está capturado de verdad (si el navegador lo rechaza, sigue ahí)
  resumeGame() {
    this.lockTries = 0;
    this.input.lockPointer();
  }

  showMenuOrPause() {
    if (this.started && !this.rounds?.over) {
      this.endSoftPlay?.();
      this.clickPlay.classList.add('hidden');
      this.pauseEl?.classList.add('on');
    } else {
      this.pauseEl?.classList.remove('on');
      this.clickPlay.classList.remove('hidden');
    }
  }

  // Volver al menú principal (desde la pausa o el final de la partida): la partida se reinicia y se ve el menú
  goMainMenu() {
    Crazy.clearBanner('cg-banner-arsenal');
    this.pauseEl?.classList.remove('on');
    this.endSoftPlay?.();
    if (this.rounds) { this.rounds.endEl.classList.remove('on'); this.rounds.over = false; this.rounds.left = 300; for (const st of this.rounds.stats.values()) { st.k = 0; st.d = 0; } this.newRound(); }
    this.started = false;
    this.input.unlockPointer();
    this.hud.show(false);
    document.getElementById('cp-play-label').textContent = t('click.play');
    this.clickPlay.classList.remove('hidden');
    this.music.start();
  }

  // Ronda nueva: todos a cero y reaparecen
  // ---------- Anuncios (ver ADS.md): fin de ronda = la única transición natural de la partida ----------
  // Midgame en cada pausa natural. Al acabar la PARTIDA se pide siempre (CrazyGames: "pide en los momentos
  // buenos y deja que el SDK decida la frecuencia"). Al morir o al acabar el tutorial: si han pasado 3 min desde
  // el último que se VIO (si el SDK lo rechazó por cooldown o sin anuncio, se reintenta a los 30 s, no a los 3 min).
  midgameDue() {
    const p = this.playSec ?? 0;
    return Crazy.ready && !Crazy.adBusy && p >= 120 && p - (this.lastAdAt ?? -1e9) >= 180 && p - (this.lastAdTry ?? -1e9) >= 30;
  }

  async midgame({ force = false } = {}) {
    if (!Crazy.ready || Crazy.adBusy || (!force && !this.midgameDue())) return false;
    this.lastAdTry = this.playSec ?? 0;
    const wasPlaying = this.playing;
    this.input.unlockPointer(); // con el ratón capturado no se podría cerrar el anuncio
    const r = await Crazy.ad('midgame');
    if (r.ok) this.lastAdAt = this.playSec ?? 0;
    if (wasPlaying && !this.input.touchMode && !this.rounds?.over) this.showMenuOrPause(); // pausa: SEGUIR
    return r.ok;
  }

  async roundEnded() {
    this.input.unlockPointer();
    this.clickPlay.classList.add('hidden');
    this.hud.banner(t('round.end'), '', '#ffd23c');
    await new Promise((r) => setTimeout(r, 1300)); // un respiro antes de nada
    // Fin de la partida: directo a los resultados (el anuncio de transición va al EMPEZAR la siguiente)
    this.clickPlay.classList.add('hidden');
    const n = this.roundCoins ?? 0;
    this.rounds.showResults({ x2: Crazy.ready ? n : 0, adblock: Crazy.ready && n > 0 && await Crazy.adblock() });
  }

  // ▶ ×2: se dan las monedas solo si el anuncio se vio entero (con error o cerrado antes, nada)
  async doubleCoins(n) {
    const r = await Crazy.ad('rewarded');
    if (!r.ok) return false;
    this.lastAdAt = this.playSec;
    ECO.add(n, 'ad');
    return true;
  }

  // Siguiente partida: otro mapa, desde cero (0 bajas, 0 puntos, 5:00)
  continueRound() {
    Crazy.clearBanner('cg-banner-results');
    this.goArena?.(true);
  }

  // Banner en el Arsenal (donde lo pide CrazyGames): abajo a la izquierda, en el hueco libre junto a LISTO.
  // El tamaño más grande que quepa sin tocar nada; se refresca cada 35-40 s mientras está abierto y se borra al cerrar.
  startArsenalBanner() {
    this.stopArsenalBanner();
    const slot = this.arsenal?.root.querySelector('.a3-banner-slot');
    if (!slot || !Crazy.ready || this.input.touchMode || !this.arsenal.isOpen) return;
    const foot = slot.parentElement, btn = foot.querySelector('.big-btn');
    if (getComputedStyle(foot).display === 'none') return;
    const f = foot.getBoundingClientRect(), free = (btn?.getBoundingClientRect().left ?? innerWidth) - f.left - 24;
    const size = [[728, 90], [468, 60], [320, 50]].find(([w, h]) => w <= free && h <= f.height + 4);
    if (!size) return;
    const [w, h] = size;
    // Fuera del panel escalado: el banner siempre mide su tamaño real
    const el = Object.assign(document.createElement('div'), { id: 'cg-banner-arsenal', className: 'cg-banner' });
    el.style.cssText = `position:fixed;z-index:21;margin:0;left:${f.left}px;top:${f.top + (f.height - h) / 2}px;width:${w}px;height:${h}px`;
    document.body.appendChild(el);
    const ask = () => { if (this.arsenal.isOpen) Crazy.banner('cg-banner-arsenal', w, h); };
    ask();
    this.arsenalBannerTimer = setInterval(ask, 35000 + Math.random() * 5000);
    this.arsenalBannerKey = `${w}x${h}`;
    // Responsive: al cambiar el tamaño de la ventana, el banner se recoloca; si cabe otro tamaño (o ninguno), se pide de nuevo
    if (!this.bannerResizeHooked) {
      this.bannerResizeHooked = true;
      let tm = 0;
      const onResize = () => { clearTimeout(tm); tm = setTimeout(() => this.relayoutArsenalBanner(), 250); };
      addEventListener('resize', onResize);
      document.addEventListener('fullscreenchange', onResize);
    }
  }

  relayoutArsenalBanner() {
    const el = document.getElementById('cg-banner-arsenal');
    if (!this.arsenal?.isOpen) return;
    const slot = this.arsenal.root.querySelector('.a3-banner-slot');
    const foot = slot?.parentElement, btn = foot?.querySelector('.big-btn');
    if (!foot || getComputedStyle(foot).display === 'none') { if (el) this.stopArsenalBanner(); return; }
    const f = foot.getBoundingClientRect(), free = (btn?.getBoundingClientRect().left ?? innerWidth) - f.left - 24;
    const size = [[728, 90], [468, 60], [320, 50]].find(([w, h]) => w <= free && h <= f.height + 4);
    if (!size) { if (el) this.stopArsenalBanner(); return; }
    const [w, h] = size;
    if (el && this.arsenalBannerKey === `${w}x${h}`) {
      el.style.left = `${f.left}px`;
      el.style.top = `${f.top + (f.height - h) / 2}px`;
    } else this.startArsenalBanner(); // otro tamaño: banner nuevo con su tamaño
  }

  stopArsenalBanner() {
    clearInterval(this.arsenalBannerTimer);
    Crazy.clearBanner('cg-banner-arsenal');
    document.getElementById('cg-banner-arsenal')?.remove();
  }

  newRound() {
    this.roundCoins = 0;
    for (const b of this.bots ?? []) { b.kills = 0; if (b.alive) b.reset?.(); }
    if (this.player.alive && !this.deathCam) {
      this.backrooms?.exit();
      this.player.revive(this.world.spawn);
      this.player.invulnerable = SPAWN_SHIELD;
      this.hud.setHealth(this.player.health);
      this.weapons.equip(this.weapons.index, true);
    }
  }

  // Arsenal con la tecla B: se suelta el ratón mientras está abierto y al cerrarlo se vuelve a jugar
  toggleArsenal() {
    if (this.arsenal.isOpen) { this.arsenal.close(); return; }
    if (this.settings.isOpen) return;
    this.sound.unlock();
    this.clickPlay.classList.add('hidden');
    // El aviso "la partida sigue" solo si de verdad hay una partida en marcha (no desde el menú principal)
    this.arsenal.live = !IS_LAB && this.started && !this.rounds?.over;
    this.arsenal.open(SLOT_ORDER[this.weapons.index]);
    requestAnimationFrame(() => this.startArsenalBanner());
    this.input.unlockPointer();
  }

  setupMenus() {
    initMenuFx();
    initUiScale();
    // CONTROLES: antes solo se veían pasando el ratón (y en ventana pequeña se cortaban). Ahora un clic abre un panel
    const keysTag = document.querySelector('.lb-keys-tag'), keysList = document.querySelector('.lb-keys');
    if (keysTag && keysList) {
      const panel = Object.assign(document.createElement('div'), { id: 'controls-panel' });
      const draw = () => { panel.innerHTML = `<div class="set-card ctl-card"><h2>${t('menu.controls')}</h2><div class="lb-keys ctl-keys">${keysList.innerHTML}</div><button class="big-btn" data-ctl-close>${t('settings.done')}</button></div>`; };
      draw(); onLangChange(draw);
      document.body.appendChild(panel);
      keysTag.setAttribute('role', 'button'); keysTag.tabIndex = 0;
      const open = () => { this.sound.unlock(); draw(); panel.classList.add('on'); };
      keysTag.addEventListener('click', open);
      keysTag.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); open(); } });
      panel.addEventListener('click', (e) => { if (e.target === panel || e.target.closest('[data-ctl-close]')) panel.classList.remove('on'); });
    }
    // Audio en iOS/Android: se desbloquea en el PRIMER toque (touchend/click son los gestos que Safari acepta)
    // iPhone/iPad: el audio del juego (Web Audio) cuenta como "ambiente" y el sistema lo silencia hasta que suena un
    // <audio> de HTML (por eso antes empezaba al abrir Ajustes). En el primer toque: sesión de reproducción, un
    // <audio> mudo en bucle y la música preparada, todo dentro del gesto.
    let primed = false;
    const prime = () => {
      if (primed) return;
      primed = true;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nada */ }
      try {
        const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
        str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
        const el = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
        el.loop = true; el.setAttribute('playsinline', ''); el.volume = 0.01;
        el.play().catch(() => { primed = false; });
        this.silentKeepAlive = el;
      } catch { primed = false; }
      try { this.music.setup(); const a = this.music.audio; if (a && !this.music.playing) a.play().then(() => { if (!this.music.playing) a.pause(); }).catch(() => {}); } catch { /* nada */ }
    };
    const wake = () => {
      this.sound.unlock();
      prime();
      if (this.sound.ctx?.state === 'running' && primed) for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.removeEventListener(ev, wake, true);
    };
    for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(ev, wake, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      const resume = () => { this.sound.unlock(); this.silentKeepAlive?.play().catch(() => {}); };
      resume();
      for (const ev of ['touchend', 'click']) document.addEventListener(ev, resume, { capture: true, once: true });
    });
    document.body.classList.toggle('in-lab', IS_LAB);
    this.clickPlay = document.getElementById('click-play');
    const mapTitle = (id) => t('map.' + id).split('·').pop().replace('🧪', '').trim();
    // Si vienes de elegir una sala, el botón dice ENTRAR y lleva directo a la partida
    const roomName = new URLSearchParams(location.search).get('room');
    this.joined = !!roomName;
    document.getElementById('cp-map-name').textContent = roomName ? `${roomName} · ${mapTitle(MAP_ID)}` : mapTitle(MAP_ID);
    if (roomName) document.getElementById('cp-play-label').textContent = t('rooms.enter');
    // Navegador de lobbys: mapa y jugadores x/capacidad (los demás jugadores del lobby son bots)
    this.rooms = new Rooms(document.getElementById('rooms'), Object.keys(MAPS).map((id) => ({
      id, title: mapTitle(id), lab: !!MAPS[id].lab, bots: MAPS[id].bots ?? 6, big: (MAPS[id].bots ?? 6) >= 16,
      icon: MAP_INFO[id]?.icon ?? '🗺️', color: MAP_INFO[id]?.color ?? '#ffb627',
    })), {
      currentMap: MAP_ID,
      onBack: () => { this.rooms.close(); this.showMenuOrPause(); },
      onJoin: (r) => {
        Storage.set(MAP_KEY, r.map.id);
        const url = new URL(location.href);
        url.search = '';
        url.searchParams.set('map', r.map.id);
        url.searchParams.set('bots', String(r.players));
        url.searchParams.set('room', r.name);
        url.searchParams.set('go', '1');
        coverAndGo(url.toString());
      },
    });
    this.hint = document.getElementById('cp-hint');
    this.settings = new SettingsMenu(document.getElementById('settings'), {
      onClose: () => this.showMenuOrPause(),
    });

    // Monedas: contador siempre a la vista (menú y partida) que salta al ganar
    const coinEl = Object.assign(document.createElement('div'), { id: 'coins' });
    document.body.appendChild(coinEl);
    const showCoins = (c, delta = 0) => {
      coinEl.innerHTML = `🪙 <b>${c}</b>` + (delta > 0 ? `<i>+${delta}</i>` : '');
      if (delta) { coinEl.classList.remove('bump'); void coinEl.offsetWidth; coinEl.classList.add('bump'); }
    };
    showCoins(ECO.coins);
    ECO.onChange((c, d, why) => { if (d > 0 && why !== 'ad' && this.rounds && !this.rounds.over) this.roundCoins = (this.roundCoins ?? 0) + d; showCoins(c, d); if (d > 0) this.sound.coin(); if (why === 'buy' || why === 'free') this.sound.unlockSfx(); });
    // Ir a una arena (con bots) o al Laboratorio
    const goMap = (map, fresh = false) => {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('map', map);
      if (!MAPS[map].lab) {
        const cap = MAPS[map].bots ?? 6;
        url.searchParams.set('bots', String(Math.max(3, cap - 1 - Math.floor(Math.random() * 3))));
        url.searchParams.set('room', t('menu.quick'));
      }
      if (fresh) url.searchParams.set('fresh', '1'); // partida nueva desde el principio (no a mitad)
      url.searchParams.set('go', '1'); // ya has elegido jugar: al cargar, directo a la partida (sin pasar por el menú)
      coverAndGo(url.toString());
    };
    const arenas = Object.keys(MAPS).filter((id) => !MAPS[id].lab);
    // fresh: después de una partida, la siguiente en otro mapa y empezando de cero
    this.goArena = (fresh = false) => goMap(fresh && arenas.length > 1 ? arenas.filter((a) => a !== MAP_ID)[Math.floor(Math.random() * (arenas.length - 1))] : arenas[Math.floor(Math.random() * arenas.length)], fresh);
    // Panel principal (derecha). Psicología aplicada:
    //  · Una acción dominante (el Laboratorio, gratis y sin espera) → menos parálisis por elegir.
    //  · Meta visible y cercana: "próxima arma" con barra (efecto de gradiente de meta: cuanto más cerca, más se juega).
    //  · Arenas como tarjetas grandes de un clic (sin tabla de lobbys): elegir es instantáneo, la aleatoria la primera.
    //  · Lo último que jugaste marcado ("otra vez") para volver a entrar sin pensar.
    const hub = document.getElementById('hub');
    const renderHub = () => {
      if (!hub) return;
      const locked = ECO.locked().sort((a, b) => ECO.price(a) - ECO.price(b));
      const next = locked[0];
      const last = Storage.get(MAP_KEY);
      const pct = next ? Math.min(100, Math.round((ECO.coins / ECO.price(next)) * 100)) : 100;
      hub.innerHTML = `
        <button class="hub-lab${IS_LAB ? ' here' : ''}" data-map="lab">
          <span class="hub-badge">${t('hub.recommended')}</span>
          <span class="hub-lab-icon">🧪</span>
          <span class="hub-lab-txt"><b>${t('hub.labTitle')}</b><small>${t('hub.labSub')}</small></span>
          <span class="hub-go">${IS_LAB ? t('click.play') : t('rooms.enter')} ▶</span>
        </button>
        ${next ? `<button class="hub-next" data-arsenal>
          <span class="hub-next-l">${t('hub.next')}</span>
          <span class="hub-next-n">${weaponName(next)}</span>
          <span class="hub-bar"><i style="width:${pct}%"></i></span>
          <span class="hub-next-c">${ECO.coins >= ECO.price(next) ? t('hub.buyNow') : `🪙 ${ECO.coins} / ${ECO.price(next)}`}</span>
        </button>` : ''}
        <div class="hub-h">${t('hub.arenas')}<button class="hub-link" data-lobbies>${t('menu.lobbies')} ›</button></div>
        <div class="hub-maps">
          <button class="hub-map hub-rand" id="cp-quick"><i>🎲</i><b>${t('hub.random')}</b><small>${t('hub.randomSub')}</small></button>
          ${arenas.map((id) => `<button class="hub-map${id === last && !IS_LAB ? ' last' : ''}${id === MAP_ID ? ' cur' : ''}" data-map="${id}" style="--c:${MAP_INFO[id]?.color ?? '#ffb627'}">
            ${id === MAP_ID && !IS_LAB ? `<span class="hub-here">${t('hub.here')}</span>` : ''}<i>${MAP_INFO[id]?.icon ?? '🗺️'}</i><b>${mapTitle(id)}</b>${id === last ? `<small>${t('hub.again')}</small>` : ''}</button>`).join('')}
        </div>`;
      hub.querySelectorAll('[data-map]').forEach((b) => b.addEventListener('click', () => (b.dataset.map === MAP_ID ? document.getElementById('cp-play').click() : goMap(b.dataset.map))));
      hub.querySelector('#cp-quick')?.addEventListener('click', () => goMap(arenas[Math.floor(Math.random() * arenas.length)]));
      hub.querySelector('[data-arsenal]')?.addEventListener('click', () => document.getElementById('cp-arsenal').click());
      hub.querySelector('[data-lobbies]')?.addEventListener('click', () => document.getElementById('cp-lobbies').click());
    };
    renderHub();
    ECO.onChange(() => renderHub());
    onLangChange(() => renderHub());
    // Al cambiar de idioma se repinta todo lo que pone su texto una sola vez
    onLangChange(() => {
      this.daily?.render(document.getElementById('daily'));
      this.labSwitch?.draw?.();
      for (const d of this.dummies ?? []) if (!d.isBot) d.name = t('dummy.name');
      if (this.started) document.getElementById('cp-play-label').textContent = t('menu.resume');
    });
    // Racha diaria + desafío del día (tarjeta en el menú, avisos en partida)
    this.daily = new Daily({
      onProgress: (d) => { d.toast(); d.render(document.getElementById('daily')); },
      onComplete: (d) => {
        ECO.add(100, 'daily');
        d.render(document.getElementById('daily'));
        setTimeout(() => this.epic(t('e.daily'), t('e.daily.s', { n: d.streak.n }), '#5dff8a'), 900);
      },
    });
    // Premio de racha (una vez al día): lo que más hace volver al día siguiente
    const claim = this.daily.claimToday();
    if (claim) {
      let what;
      if (claim.reward === 'weapon') {
        const l = ECO.locked(), id = l[Math.floor(Math.random() * l.length)];
        if (id) { ECO.unlockFree(id); what = `🎁 ${weaponName(id)}`; } else { ECO.add(300, 'streak'); what = '+300 🪙'; }
      } else { ECO.add(claim.reward, 'streak'); what = `+${claim.reward} 🪙`; }
      const next = claim.next === 'weapon' ? t('e.tomorrowWeapon') : `${claim.next} 🪙`;
      // (durante el tutorial no se tapa la pantalla con el cartel: la recompensa ya está sumada)
      if (Onboarding.done) setTimeout(() => this.hud.epic(t('e.day', { n: claim.day }), t('e.day.s', { what, next }), '#ffb627'), 600);
    }
    this.daily.render(document.getElementById('daily'));
    // Micro-misiones de la primera partida
    this.onboarding = new Onboarding({
      hud: this.hud, sound: this.sound, touch: this.input.touchMode,
      // Al acabar el tutorial: ¡bien! y en unos segundos, directo a tu primera partida en una arena
      onFinish: () => { Crazy.happytime(); setTimeout(() => this.toArena(), 1600); },
    });
    document.getElementById('cp-play').addEventListener('click', () => {
      this.sound.unlock();
      // Primera vez: sin lista de lobbys, a jugar ya (la diversión antes que los menús)
      if (!Onboarding.done && IS_LAB && !this.started) {
        this.started = true;
        this.input.lockPointer();
        this.onboarding.start();
        return;
      }
      // JUGAR entra directo al mapa elegido (las arenas se eligen en las tarjetas; los lobbys siguen en su enlace)
      this.started = true;
      this.input.lockPointer();
    });
    this.arsenal = new Arsenal(document.getElementById('arsenal'), this.weapons.loadout, {
      lab: IS_LAB,
      live: !IS_LAB,
      economy: ECO,
      // Probar arma con anuncio: solo en arenas, con el SDK listo, sin bloqueador y como mucho una cada 2 min jugados
      canTry: () => !IS_LAB && Crazy.ready && Crazy._adblock !== true && (this.playSec ?? 0) - (this.lastTryAt ?? -1e9) >= 120,
      onTry: async () => {
        const r = await Crazy.ad('rewarded');
        if (r.ok) { this.lastTryAt = this.lastAdAt = this.playSec ?? 0; }
        return r.ok;
      },
      onChange: (loadout) => {
        this.weapons.setLoadout(loadout);
        Storage.setJSON(LOADOUT_KEY, loadout);
      },
      onClose: () => {
        this.stopArsenalBanner();
        this.showMenuOrPause();
        // Abierto desde el menú principal: se vuelve al menú, nunca a la partida
        if (this.started && !this.rounds?.over) this.input.lockPointer();
      },
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyB') this.toggleArsenal();
      // Menú con P (en CrazyGames Esc no se puede usar: sale de pantalla completa)
      else if (e.code === 'KeyP' && this.pauseEl?.classList.contains('on')) { e.preventDefault(); this.resumeGame(); }
      else if (e.code === 'KeyP' && this.playing) { e.preventDefault(); if (this.softPlay) { this.endSoftPlay?.(); this.input.neutralize(); this.hud.show(false); this.music.start(); this.showMenuOrPause(); } else this.input.unlockPointer(); }
    });
    document.getElementById('cp-arsenal').addEventListener('click', () => this.toggleArsenal());
    // Primera vez, o vienes de elegir una arena / terminar el tutorial (?go=1): nada de menús. El mapa de fondo y
    // un único "HAZ CLIC PARA JUGAR" en toda la pantalla (el navegador exige un clic para capturar el ratón);
    // ese clic te mete directo a jugar
    const go = new URLSearchParams(location.search).has('go');
    if ((!Onboarding.done && IS_LAB) || go) {
      if (go) { const u = new URL(location.href); u.searchParams.delete('go'); history.replaceState(null, '', u); } // al recargar, el menú normal
      // Directo al juego, sin pantalla previa (norma de CrazyGames para jugadores nuevos)
      this.clickPlay.classList.add('hidden');
      // Empieza una partida nueva (elegida en el menú, "Siguiente partida" o tras el tutorial): aquí va el anuncio
      // de transición, ANTES de jugar (nunca a mitad ni al morir). El SDK decide si toca según su frecuencia.
      if (go && !IS_LAB) this.startAd = Crazy.ad('midgame');
      this.started = true;
      if (!Onboarding.done && IS_LAB) this.onboarding.start();
      if (this.input.touchMode) { this.input.lockPointer(); this.hud.show(true); } // en móvil no hace falta ningún clic; el HUD se enciende ya
      else {
        this.softPlay = true;
        this.hud.show(true);
        const hint = Object.assign(document.createElement('div'), { id: 'aim-hint', textContent: t('tut.clickAim') });
        document.body.appendChild(hint);
        // El primer clic en el juego captura el ratón (y desbloquea el sonido)
        const first = (e) => {
          if (!this.softPlay || e.target.closest?.('button, a, input, #arsenal, #settings, #rooms')) return;
          this.sound.unlock();
          this.input.lockPointer();
        };
        document.addEventListener('mousedown', first);
        this.endSoftPlay = () => { this.softPlay = false; hint.remove(); document.removeEventListener('mousedown', first); };
      }
      // La primera tecla también despierta el sonido
      window.addEventListener('keydown', () => this.sound.unlock(), { once: true });
    }
    // Lista de lobbys siempre a mano (también desde la pausa o ya dentro de una partida)
    document.getElementById('cp-lobbies').addEventListener('click', () => {
      this.sound.unlock();
      this.clickPlay.classList.add('hidden');
      this.rooms.open();
    });

    // Menú de PAUSA (distinto del principal): SEGUIR, AJUSTES y MENÚ PRINCIPAL. Con él abierto todo está parado.
    this.pauseEl = Object.assign(document.createElement('div'), { id: 'pause-menu' });
    const drawPause = () => {
      this.pauseEl.innerHTML = `<div class="pm-card"><h2>${t('pause.title')}</h2>
        <button class="pm-btn pm-main" data-pm="resume">${t('menu.resume')}</button>
        <button class="pm-btn" data-pm="settings">${t('menu.settings')}</button>
        <button class="pm-btn" data-pm="menu">${t('pause.menu')}</button>
        ${this.input.touchMode ? '' : `<small><kbd>P</kbd> ${t('menu.resume')}</small>`}</div>`;
    };
    drawPause();
    onLangChange(drawPause);
    document.body.appendChild(this.pauseEl);
    this.pauseEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-pm]')?.dataset.pm;
      if (!a) return;
      this.sound.unlock();
      if (a === 'resume') this.resumeGame();
      else if (a === 'settings') { this.pauseEl.classList.remove('on'); this.settings.open(); }
      else if (a === 'menu') this.goMainMenu();
    });

    document.getElementById('cp-settings').addEventListener('click', () => {
      this.sound.unlock();
      this.clickPlay.classList.add('hidden');
      this.settings.open();
    });

    // Capturar el ratón = jugar; soltarlo (Esc) = pausa
    this.input.onPointerLockChange = (locked) => {
      if (locked) { this.endSoftPlay?.(); clearTimeout(this.lockRetry); this.lockTries = 0; }
      if (locked || this.menuOpen || this.rounds?.over) { this.clickPlay.classList.add('hidden'); this.pauseEl?.classList.remove('on'); }
      else this.showMenuOrPause();
      // En pausa el botón dice CONTINUAR
      if (this.started) document.getElementById('cp-play-label').textContent = t('menu.resume');
      this.hud.show(locked);
      if (locked) this.music.stop();
      else this.music.start();
      this.hint.textContent = '';
      if (locked) this.loop.resetDelta();
    };
    // El navegador no deja recapturar el ratón justo después de soltarlo con Esc
    this.input.onPointerLockError = () => {
      // Chrome no deja recapturar el ratón hasta ~1 s después de soltarlo: se sigue en la pausa y se reintenta solo
      if (this.input.pointerLocked || !this.started || this.menuOpen || this.rounds?.over) { if (!this.started) this.hint.textContent = t('menu.cursorHint'); return; }
      this.showMenuOrPause();
      clearTimeout(this.lockRetry);
      if ((this.lockTries = (this.lockTries ?? 0) + 1) <= 2) this.lockRetry = setTimeout(() => { if (this.pauseEl.classList.contains('on')) this.input.lockPointer(); }, 1300);
    };
  }

  // Menú: la cámara da vueltas despacio sobre el mapa elegido (se ve detrás de las tarjetas)
  updateMenuCam(dt) {
    // Fondo del menú: planos de cámara dentro del mapa con muñecos haciendo el loco (MenuShow)
    this.menuShow ??= new MenuShow({ engine: this.engine, world: this.world, dummies: this.dummies, specials: this.specials, colors: SKIN_COLORS });
    for (const d of this.menuShow.own) d.onEvent ??= (type, e) => this.onDummyEvent(type, e);
    this.menuShow.update(dt);
  }


  // Polvo bajo los pies al deslizarse y al aterrizar fuerte (como en Rivals)
  updateDust(dt) {
    const p = this.player, feet = p.position;
    // Pasos: al correr rápido, una nubecita de polvo en cada zancada
    const hs = Math.hypot(p.velocity.x, p.velocity.z);
    if (p.grounded && !p.sliding && hs > 7) {
      this.stepAcc = (this.stepAcc ?? 0) + hs * dt;
      if (this.stepAcc > 2.2) {
        this.stepAcc = 0;
        this.specials.vfx.smoke.emit({ pos: feet.clone().setY(feet.y + 0.06).addScaledVector(p.velocity, -0.04),
          vel: new THREE.Vector3(-p.velocity.x * 0.08, 0.5, -p.velocity.z * 0.08), life: 0.6, size: [0.15, 0.55],
          color: ['#d8cfbf', '#a89f90'], alpha: [0.22, 0], drag: 3 });
      }
    }
    if (p.sliding && p.grounded) {
      this.dustTimer = (this.dustTimer ?? 0) - dt;
      if (this.dustTimer <= 0) {
        this.effects.puff(feet.clone().setY(feet.y + 0.15), 0.45, 0.5, 2);
        this.dustTimer = 0.06;
      }
    }
    if (this.lastLand) {
      if (this.lastLand > 9) for (let i = 0; i < 4; i++) this.effects.puff(feet.clone().setY(feet.y + 0.1), 0.6, 0.6, 2.2);
      this.lastLand = 0;
    }
  }

  // Lo que les pasa a los muñecos: combos, polvo al chocar y récord de HOME RUN
  // Recompensa por baja (solo en partidas de verdad): monedas fijas + caja aleatoria de vez en cuando
  rewardKill() {
    if (IS_LAB) return;
    const first = !this.firstKillPaid;
    this.firstKillPaid = true;
    ECO.add(first ? 35 : 10, 'kill'); // la primera baja de la sesión vale más (enganche rápido)
    const crate = ECO.rollCrate();
    if (crate?.weapon) setTimeout(() => this.epic(t('e.freeWeapon'), weaponName(crate.weapon), '#5dff8a'), 400);
    else if (crate) setTimeout(() => this.hud.banner(t('e.crate'), `+${crate.coins} 🪙`, '#ffd23c'), 400);
  }

  // ¡Momento épico! Destello, temblor y cartel gigante
  // tier: 'small' | 'mid' | 'big' — cuánto suena (la fanfarria solo en los momentos gordos y con descanso)
  epic(title, sub = '', color = '#ffe14d', tier = 'big', streak = 0) {
    this.rig.shake(tier === 'small' ? 0.25 : tier === 'mid' ? 0.4 : 0.6);
    this.sound.epicSting?.(tier, streak);
    this.hud.epic(title, sub, color);
    Crazy.happytime();
  }

  onDummyEvent(type, e) {
    this.onboarding?.event(type, e);
    this.daily?.event(type, e, this.player);
    if (type === 'damage') {
      // Combos y números de daño solo de lo que haces tú (los bots también se pegan entre ellos)
      // Gotas de pintura del color del muñeco a cada golpe fuerte (de quien sea)
      if (e.amount >= 5 && e.source !== 'impact' && e.dummy?.char?.material && !(e.dummy.frozenT > 0) && e.point.distanceTo(this.engine.camera.position) < 35) {
        const dir = e.dummy.position.clone().sub(e.attacker?.position ?? e.dummy.position).setY(0);
        this.paint.spray(e.point, dir.lengthSq() > 0.01 ? dir.normalize() : new THREE.Vector3(1, 0, 0), '#' + e.dummy.char.material.color.getHexString(), Math.min(1.5, e.amount / 30));
      }
      if (e.killed && e.attacker === this.player && e.dummy) {
        const v = e.dummy;
        this.epicKills ??= new EpicKills({ show: (a, b, c, tier, streak) => this.epic(a, b, c, tier, streak) });
        this.epicKills.kill({ victim: v, source: e.source, zone: e.zone, airborne: v.airborne, frozen: v.frozenT > 0, impact: e.source === 'impact',
          dist: v.position.distanceTo(this.player.position), myAir: !this.player.grounded });
      }
      if (e.attacker !== this.player && e.source !== 'impact') return;
      this.combo.onDamage(e);
      if (e.source === 'impact' && e.amount > 0) this.hud.damageNumber(e.point, e.amount, false, e.killed);
    } else if (type === 'void') {
      // Lo has mandado fuera del mapa
      if (e.attacker === this.player) this.epic(t('e.void'), t('e.void.s'), '#c56bff', 'mid');
      // Easter egg: los que tiras al vacío con la gravitatoria acaban en las backrooms
      if (e.grav && IS_LAB) this.backrooms?.addLost(e.dummy);
    } else if (type === 'skid') {
      this.specials.scorch.scuff(e.point, new THREE.Vector3(0, 1, 0), 0.45, (e.dummy.skidKey ??= 'skid' + Math.random()));
      // Derrape por el suelo: polvo que se levanta detrás
      this.specials.vfx.smoke.emit({ pos: e.point, vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8),
        life: 0.9, size: [0.25, 0.9], color: ['#d8cfbf', '#a89f90'], alpha: [Math.min(0.5, e.speed * 0.05), 0], drag: 2 });
    } else if (type === 'impact') {
      if (e.speed > 7) {
        for (let i = 0; i < 3; i++) this.effects.puff(e.point, 0.5 + e.speed * 0.03, 0.5, 2.2);
        this.specials.pow(e.point, 0.4 + Math.min(e.speed, 25) * 0.03);
        this.sound.thunk();
      }
    } else if (type === 'pump') {
      this.sound.pump();
    } else if (type === 'splat') {
      this.splat(e.point, e.color);
    } else if (type === 'balloonPop') {
      this.specials.pow(e.point, 0.9, '#ff4d6d');
      this.sound.pop(0.8);
    } else if (type === 'thaw') {
      this.effects.burst(e.point, null, 16, this.effects.dustMat, 4);
      this.sound.freeze();
    } else if (type === 'land' && e.tag?.homerun) {
      const m = Math.round(e.distance);
      const best = Storage.getJSON('lab.homerun') ?? 0;
      const record = m > best;
      if (record) Storage.setJSON('lab.homerun', m);
      const sub = record ? t('homerun.record') : t('homerun.best', { m: best });
      // Lanzamientos largos o récords: cartel gigante con cámara lenta; los normales, el cartel de siempre
      if (m >= 50 || (record && m >= 25)) this.epic(`¡¡ ${m} M !!`, sub, record ? '#ffe14d' : '#7fe3ff', record || m >= 80 ? 'big' : 'mid');
      else this.hud.banner(`${t('homerun.title')} ${m} m`, sub, record ? '#ffe14d' : '#7fe3ff');
      this.hud.flight(null);
    }
  }

  // ¡SPLASH! de pintura del color del que muere (se queda en el mapa)
  splat(point, color, power = 1) {
    this.paint.splat(point, color, power);
    this.specials.pow(point, 1.5 * power, color);
    // Globo de pintura que revienta: destello, goterones gordos que caen con peso, salpicaduras rápidas y bruma
    const vfx = this.specials.vfx, c2 = '#' + new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35).getHexString();
    vfx.flash(point, { size: 2.6 * power, color: '#ffffff', life: 0.12 });
    vfx.flash(point, { size: 3.4 * power, color, life: 0.22 });
    vfx.burst(point, { kind: 'smoke', count: Math.round(34 * power), speed: 9 * power, up: 3, life: 1.1, size: [0.42, 0.18], color: [color, color], alpha: [1, 1], drag: 0.7, gravity: 16, spin: 0 });
    vfx.burst(point, { kind: 'smoke', count: Math.round(26 * power), speed: 15 * power, up: 1.5, life: 0.5, size: [0.16, 0.06], color: [c2, color], alpha: [1, 0.8], drag: 1.2, gravity: 12, spin: 0 });
    vfx.burst(point, { kind: 'smoke', count: 10, speed: 2.5, up: 0.6, life: 1.3, size: [0.9, 2.6], color: [c2, color], alpha: [0.45, 0], drag: 2.5, gravity: -0.3 });
    if (this.engine.camera.position.distanceTo(point) < 9) { this.rig.shake(0.22 * power); this.hitstop = Math.max(this.hitstop ?? 0, 0.045); }
    this.sound.splat();
    this.sound.pop(0.9);
  }

  // Tu muerte: la cámara sale de ti a tercera persona y ves cómo bombeas, implosionas y manchas el suelo
  startDeathCam(attacker) {
    const p = this.player, b = this.playerBody;
    this.deathCam = { t: 0, popped: false, pos: p.position.clone(), yaw: p.yaw, from: this.engine.camera.position.clone(), attacker };
    b.setWeapon(this.weapons.def.id);
    b.root.visible = true;
    b.root.position.copy(p.position);
    b.root.rotation.set(0, p.yaw + Math.PI, 0);
    b.root.scale.setScalar(SIZE);
    b.hit(new THREE.Vector3(0, 0, -1), 'head', 2);
  }

  updateDeathCam(dt) {
    const d = this.deathCam, b = this.playerBody, cam = this.engine.camera;
    d.t += dt;
    const center = new THREE.Vector3(d.pos.x, d.pos.y + 1.1 * SIZE, d.pos.z);
    // Se aleja hacia atrás y arriba, girando un poco alrededor
    const k = Math.min(1, d.t / 0.45), e = 1 - (1 - k) ** 3;
    const ang = d.yaw + d.t * 0.6;
    const target = new THREE.Vector3(center.x + Math.sin(ang) * 4.2, center.y + 1.8, center.z + Math.cos(ang) * 4.2);
    // Que no se meta dentro de una pared
    const dir = target.clone().sub(center);
    const len = dir.length();
    const hit = this.world.bvh.raycastFirst(new THREE.Ray(center.clone(), dir.normalize()), THREE.DoubleSide);
    if (hit && hit.distance < len) target.copy(center).addScaledVector(dir, Math.max(1, hit.distance - 0.3));
    cam.position.lerpVectors(d.from, target, e);
    cam.lookAt(center);
    const dfov = fitFov(75, cam.aspect);
    if (Math.abs(cam.fov - dfov) > 0.1) { cam.fov = dfov; cam.updateProjectionMatrix(); }
    // El cuerpo: un instante tambaleándose, bombea, implosiona y ¡splash!
    const PUMP0 = 0.35, PUMP = 0.45, IMPLODE = 0.13;
    b.update(dt, { lookAt: cam.position });
    if (!d.popped) {
      if (d.t > PUMP0 && d.t < PUMP0 + PUMP) {
        if (!d.pumped) { d.pumped = true; this.sound.pump(); }
        const q = (d.t - PUMP0) / PUMP;
        b.root.scale.setScalar(SIZE * (1 + 0.3 * q + Math.max(0, Math.sin((d.t - PUMP0) * 34)) * 0.24 * (0.4 + q)));
      } else if (d.t >= PUMP0 + PUMP && d.t < PUMP0 + PUMP + IMPLODE) {
        const q = (d.t - PUMP0 - PUMP) / IMPLODE;
        b.root.scale.setScalar(SIZE * 1.5 * (1 - q * q) + 0.001);
      } else if (d.t >= PUMP0 + PUMP + IMPLODE) {
        d.popped = true;
        b.root.visible = false;
        this.splat(center, this.playerColor, 1.3);
        this.rig.shake(0.4);
      }
    }
    if (d.t >= DEATH_CAM_TIME) {
      // De vuelta a la partida, con escudo
      this.deathCam = null;
      this.backrooms?.exit();
      this.player.revive(this.world.spawn);
      this.player.invulnerable = SPAWN_SHIELD;
      this.hud.death(null);
      this.hud.setHealth(this.player.health);
      this.weapons.equip(this.weapons.index, true);
    }
  }

  update(dt) {
    // Armas que todavía eran la caja provisional: se cambian por el modelo de verdad nada más llegar
    this.fixT = (this.fixT ?? 0) - dt;
    if (this.fixT <= 0) {
      this.fixT = 0.3;
      this.viewmodel?.fixWeapon();
      for (const d of [...(this.dummies ?? []), ...(this.bots ?? [])]) d.char?.fixWeapon?.();
    }
    // Anuncio pedido o en marcha: todo congelado (el SDK pone el vídeo encima)
    if (Crazy.adBusy) { this.input.neutralize(); return; }
    // Red de seguridad: sin jugar y sin ninguna pantalla abierta nunca te quedas colgado: sale la pausa o el menú
    if (!this.playing && !this.menuOpen && !this.rooms?.isOpen && !this.rounds?.over
      && this.clickPlay.classList.contains('hidden') && !this.pauseEl?.classList.contains('on')) {
      this.limboT = (this.limboT ?? 0) + dt;
      if (this.limboT > 0.25) { this.limboT = 0; this.showMenuOrPause(); }
    } else this.limboT = 0;
    // Móvil en vertical: el juego se queda parado con el aviso de girar el móvil
    if (this.input.touchMode && innerHeight > innerWidth) { this.input.neutralize(); return; }
    // Hitstop: en los golpes gordos el mundo se congela unos milisegundos
    let sim = dt;
    if (this.hitstop > 0) { this.hitstop -= dt; sim = 0; }
    const ctx = { camera: this.engine.camera, lookAt: this.engine.camera.position };
    // Con el Arsenal abierto en una arena el mundo sigue, pero tú no te mueves (sin teclas ni ratón)
    const live = this.live;
    if (live && !this.playing) this.input.neutralize();
    this.rounds?.update(live ? dt : 0, this.playing); // parado en pausa y en ajustes (juego sin conexión)
    if (live) this.playSec = (this.playSec ?? 0) + dt; // tiempo jugado de verdad (ritmo de los anuncios)
    if (live) {
      const p = this.player;
      p.invulnerable = Math.max(0, p.invulnerable - sim);
      if (p.alive) {
        // Fuerzas de las armas especiales (chicle, agujero negro de un bot...)
        p.velocity.addScaledVector(p.force, sim);
        p.force.set(0, 0, 0);
        // Dentro de una burbuja de tiempo vas a cámara lenta tú también
        let psim = sim;
        if (p.slowT > 0) { p.slowT -= sim; psim = sim * (p.slowK ?? 0.3); }
        if (p.pinned) {
          // Clavado por un tridente: vuelas recto hasta la pared y te quedas ahí un momento (puedes mirar y disparar)
          const pin = p.pinned;
          const step = 40 * sim, d = p.position.distanceTo(pin.to);
          if (pin.flying) {
            if (d <= step) { p.position.copy(pin.to); pin.flying = false; pin.onLand?.(); pin.onLand = null; this.rig.shake(0.5); this.sound.thunk?.(); this.hud.banner(t('e.pinned'), '', '#ffd23c'); }
            else p.position.lerp(pin.to, step / d);
          } else if ((pin.left -= sim) <= 0) { p.pinned = null; p.velocity.set(0, -1, 0); }
          p.velocity.set(0, 0, 0);
          p.grounded = false;
          // mirar sigue funcionando
          p.yaw -= this.input.lookX * p.fovMult;
          p.pitch = Math.max(-1.55, Math.min(1.55, p.pitch - this.input.lookY * p.fovMult));
        } else p.update(psim, this.input);
        // La cámara se coloca antes de disparar (si no, las armas usan la del frame anterior)
        this.rig.aim = this.weapons.aim;
        this.rig.update(dt, p, this.input);
        // Pasos: uno cada ~2,2 m andando por el suelo (más seguidos al correr)
        if (p.grounded && !p.sliding && p.horizontalSpeed > 2) {
          this.stepDist = (this.stepDist ?? 0) + p.horizontalSpeed * psim;
          if (this.stepDist > 2.2) { this.stepDist = 0; this.sound.step(); }
        }
        this.camPlaced = true;
        this.weapons.update(psim, this.input);
        // Los bots oyen tus disparos
        if (this.botManager && this.playing && (this.weapons.timeSinceShot === 0 || this.input.firePressed)) this.botManager.playerNoise();
      } else {
        // Eliminado: cámara en tercera persona viendo tu implosión, y vuelves enseguida
        p.force.set(0, 0, 0);
        if (this.deathCam) this.updateDeathCam(dt);
        this.camPlaced = true;
      }
      // Escudo al reaparecer (borde azul en la pantalla)
      document.body.classList.toggle('shielded', p.alive && p.invulnerable > 0);
      if (!this.camPlaced) {
        this.rig.aim = this.weapons.aim;
        this.rig.update(dt, p, this.input);
      }
      this.camPlaced = false;
      this.engine.followShadow(p.position);
      this.viewmodel.update(dt, p, this.input, this.weapons.viewmodelState());
      if (p.alive) this.weapons.lateUpdate(this.input);
      this.updateDust(sim);
      this.botManager?.update(sim, ctx);
    }
    else if (!this.started) this.updateMenuCam(dt);
    if (this.started && this.menuShow) { this.menuShow.dispose(); this.menuShow = null; }
    this.labSwitch?.update(sim, this.player, this.input, this.playing);
    this.epicKills?.update(dt);
    // Backrooms (easter egg): si te bugeas caes allí sin más
    this.backrooms ??= new Backrooms({ engine: this.engine, world: this.world, player: this.player, input: this.input, sound: this.sound, specials: this.specials });
    if (this.playing) this.backrooms.update(dt);
    // Con los dos portales puestos, tu cuerpo te sigue (para verte a través de ellos), andando y apuntando
    // Te han dado con la Pistola Cabezona: cámara en tercera persona para verte el cabezón
    const pl = this.player, big = pl.bigHeadT > 0 && pl.alive && !this.deathCam && this.playing;
    if (pl.bigHeadT > 0) pl.bigHeadT -= sim;
    if (pl.balloonT > 0) { pl.balloonT -= sim; pl.velocity.y = Math.max(pl.velocity.y, 3.2); pl.grounded = false; } // el globo tira de ti
    if (big !== !!this.thirdPerson) {
      this.thirdPerson = big;
      this.playerBody.root.visible = big;
      if (!big) this.playerBody.bones.head.scale.setScalar(1);
    }
    if ((this.specials.portals.A && this.specials.portals.B || this.thirdPerson) && this.player.alive && !this.deathCam) {
      const b = this.playerBody, p = this.player;
      if (b.weaponId !== this.weapons.def.id) b.setWeapon(this.weapons.def.id);
      b.root.position.copy(p.position);
      b.root.rotation.set(0, p.yaw + Math.PI, 0);
      b.root.scale.setScalar(SIZE);
      b.aimPitch = -p.pitch;
      b.update(sim, { velocity: p.velocity });
      if (this.thirdPerson) {
        // cabeza creciendo poco a poco y cámara detrás y un poco arriba (sin meterse en las paredes)
        const head = b.bones.head, hk = p.headK ?? 2;
        head.scale.setScalar(head.scale.x + (hk - head.scale.x) * Math.min(1, 8 * sim));
        const cam = this.engine.camera, back = cam.getWorldDirection(_tpDir).negate();
        const want = 3.6;
        _tpRay.origin.copy(cam.position); _tpRay.direction.copy(back);
        const wall = this.world.bvh.raycastFirst(_tpRay, THREE.DoubleSide);
        const dist = wall ? Math.min(want, wall.distance - 0.3) : want;
        cam.position.addScaledVector(back, Math.max(0.5, dist)).y += 0.5;
        cam.updateMatrixWorld();
      }
    }
    Crazy.setPlaying(this.started && this.playing);
    this.input.touchUI?.setWeapon(this.weapons.def);
    if (this.playing) this.onboarding?.update({ holding: !!this.specials.gravs?.get(this.player)?.target, player: this.player, weaponId: this.weapons.def.id, dummies: this.dummies, camera: this.engine.camera });
    else this.onboarding?.hide();
    this.specials.update(sim, { player: this.player });
    this.specials.vfx.update(sim, this.engine.camera, this.engine.renderer);
    for (const d of this.dummies) d.update(sim, ctx);
    this.combo.update(sim);
    // Metros del HOME RUN en vivo
    const flying = this.playerTargets.find((d) => d.tag?.homerun && !d.tag.landed && d.state === 'air');
    if (flying) this.hud.flight(`${Math.round(Math.hypot(flying.com.x - flying.tag.start.x, flying.com.z - flying.tag.start.z))} m`);
    else if (!this.playerTargets.some((d) => d.tag?.homerun && !d.tag.landed)) this.hud.flight(null);
    this.effects.update(sim);
    this.input.endFrame();
  }
}

// CrazyGames: el SDK carga en paralelo; avisamos de la carga para sus métricas (anuncios: ver ADS.md)
Crazy.init();
Crazy.loadingStart();
applyI18n();
const engine = new Engine(document.getElementById('app'));
const [world] = await Promise.all([loadWorld(engine.scene), loadCharacterTemplate()]);
if (world instanceof GLBMap && MAPS[MAP_ID]?.themed) applyMapTheme(MAP_ID, engine, world, MAPS[MAP_ID]?.crop);
window.lab = new Lab(engine, world); // accesible desde la consola para depurar
// Anuncios: el sonido se calla solo cuando el vídeo EMPIEZA (norma de CrazyGames) y vuelve al acabar
// Silencio: el del botón de CrazyGames (muteAudio) o el de un anuncio en marcha. El volumen general va a 0
// (el sonido sigue "funcionando" por dentro, así al quitar el silencio todo vuelve al momento)
const applyMute = () => {
  const snd = window.lab.sound, g = snd.mainGain;
  if (!g) return; // aún sin audio: se aplica al desbloquearlo
  snd.mainVol ??= g.gain.value; // el volumen normal, guardado antes de tocarlo
  g.gain.value = Crazy.muted || Crazy._adMuted ? 0 : snd.mainVol;
};
Crazy.onMute = () => applyMute();
Crazy.onAdSound = (on) => { Crazy._adMuted = on; applyMute(); };
window.lab.sound.onUnlock = ((prev) => () => { prev?.(); applyMute(); })(window.lab.sound.onUnlock);
Crazy.loadingStop();
// Fuera la pantalla de carga (con un fundido; el juego ya está pintándose detrás)
{ const c = document.getElementById('boot-cover'); if (c) { c.style.opacity = '0'; setTimeout(() => c.remove(), 400); } }
