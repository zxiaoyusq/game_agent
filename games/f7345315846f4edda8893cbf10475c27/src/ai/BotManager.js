import { Bot } from './Bot.js';
import { BOT_NAME_LIST } from './botNames.js';
import { randomPersonality } from './profiles.js';
import { SKIN_COLORS } from '../characters/Character.js';

const pickNames = (n) => [...BOT_NAME_LIST].sort(() => Math.random() - 0.5).slice(0, n);

// Bots de Rivals en este juego: todos contra todos (te atacan a ti y se atacan entre ellos).
// Reaparecen lejos del jugador al morir. onKill(killer, victim, source) para el registro de bajas.
export class BotManager {
  constructor({ scene, world, nav, specials, sound, effects, player, dummies, count = 6, skill = null, onKill, onEvent }) {
    Object.assign(this, { nav, player, dummies });
    this.noises = []; // disparos y ruidos que oyen los bots
    this.now = 0;
    this.bots = pickNames(count).map((name, i) => {
      const bot = new Bot({
        scene, world, nav, specials, sound, effects, player, name,
        color: SKIN_COLORS[(i + 3) % SKIN_COLORS.length],
        // Dificultad de la sala (con un poco de variación entre bots); sin sala, como antes
        skill: skill == null ? 0.4 + Math.random() * 0.35 : Math.min(1, Math.max(0.05, skill + (Math.random() - 0.5) * 0.16)),
        persona: randomPersonality(),
      });
      bot.noisesOut = [this.noises];
      bot.onKilled = (victim, killer, source) => {
        killer?.brain?.onKill();
        if (killer?.isBot) killer.kills++;
        onKill?.(killer, victim, source);
      };
      bot.onEvent = onEvent;
      return bot;
    });
    this.refreshTargets();
  }

  // Enemigos de cada bot: el jugador y los demás bots. Sus balas además chocan con los muñecos.
  refreshTargets() {
    for (const b of this.bots) {
      b.targets = [this.player, ...this.bots.filter((o) => o !== b)];
      b.hittables = [...b.targets, ...this.dummies];
    }
  }

  // El jugador también hace ruido al disparar (los bots lo oyen)
  playerNoise(radius = 70) {
    this.noises.push({ pos: this.player.position.clone(), radius, source: this.player, kind: 'shot' });
  }

  update(dt, ctx) {
    this.now += dt;
    const c = { ...ctx, now: this.now, canFire: this.player.alive || true, noises: this.noises };
    for (const b of this.bots) b.update(dt, c);
    // Los ruidos se oyen una vez y se olvidan
    this.noises.length = 0;
    for (const b of this.bots) b.brain.perception.noiseCursor = 0;
  }
}
