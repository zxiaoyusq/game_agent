// Player-side rules for the R1.1 candidate. Pure: no DOM, no storage access, no timers of its own.
// Everything here is deterministic and unit-tested from tools/, so the browser layer stays thin.

/* ---------------------------------------------------------------- flags (F03) */

// Kill order: a later feature may depend on an earlier one, so switches close in reverse.
export const FLAG_ORDER = [
  "portraitShell", "localeBridge",
  "evergreen", "starGuide", "sessionGoal",
  "sandboxTasks", "exploration",
  "daily", "playtime", "collection",
  "hostReward", "trial", "resultExtra",
  "onlineGift", "onlineTime", "weekly", "stageChest"
];

export function defaultFlags() {
  const on = ["portraitShell", "localeBridge", "evergreen", "starGuide", "sessionGoal",
    "sandboxTasks", "exploration", "daily", "playtime", "collection", "hostReward", "resultExtra", "weekly"];
  return Object.fromEntries(FLAG_ORDER.map(name => [name, on.includes(name)]));
}

export function readFlags(storage) {
  const base = defaultFlags();
  try {
    const raw = storage.getItem("tnt-flags");
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return base;
    for (const name of FLAG_ORDER) {
      if (typeof parsed[name] === "boolean") base[name] = parsed[name];
    }
    return base;
  } catch {
    return base;
  }
}

export function withFlag(flags, name, on) {
  if (!FLAG_ORDER.includes(name)) throw Error(`Unknown rollback switch: ${name}`);
  return {...flags, [name]: !!on};
}

export function shutdownPlan(flags) {
  return FLAG_ORDER.filter(name => flags[name]).reverse();
}

/* ---------------------------------------------------------------- save mirror (A06, B02) */

export const MISSIONS = [
  {key: "training", name: "TRAINING DAY"},
  {key: "watchtower", name: "WATCHTOWER"},
  {key: "chain", name: "CHAIN REACTION"},
  {key: "viaduct", name: "TWIN VIADUCTS"},
  {key: "domino", name: "DOMINO CASCADE"},
  {key: "gantry", name: "GANTRY GORGE"},
  {key: "silo", name: "REACTOR SILO"},
  {key: "gravity", name: "GRAVITY WELL"},
  {key: "terrace", name: "WRECKING TERRACE"},
  {key: "sniper", name: "SNIPER FUSE"}
];

export const SAVE_KEYS = {
  progress: "pg-campaign-progress",
  backup: "pg-campaign-progress-backup",
  language: "tnt-language",
  graphics: "tnt-graphics",
  volume: "tnt-volume"
};

export const STAR_STEPS = [0.5, 0.8, 0.95];

// Strict, unrounded comparison: 0.7999 is two-star territory and must never read as 80%.
export function medalFor(score) {
  if (!Number.isFinite(score) || score < 0) return 0;
  if (score >= 0.95) return 3;
  if (score >= 0.8) return 2;
  if (score >= 0.5) return 1;
  return 0;
}

export function displayPercent(score) {
  if (!Number.isFinite(score) || score <= 0) return 0;
  return Math.floor(Math.min(score, 1) * 100);
}

export function starGate(index) {
  return index < 5 ? index : index * 2;
}

export function missionStars(record) {
  const saved = record && Number.isInteger(record.medal) ? record.medal : 0;
  const fromBest = record && record.best && Number.isFinite(record.best.score) ? medalFor(record.best.score) : 0;
  return Math.max(0, Math.min(3, Math.max(saved, fromBest)));
}

// Total is always recomputed from the save, never incremented in place.
export function totalStars(progress) {
  const missions = (progress && progress.missions) || {};
  return MISSIONS.reduce((sum, m) => sum + missionStars(missions[m.key]), 0);
}

export function nextThreshold(medal) {
  return medal >= 3 ? null : STAR_STEPS[medal];
}

export function starGap(progress) {
  return Math.max(0, 30 - totalStars(progress));
}

export function readProgress(storage) {
  const parse = key => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return {kind: "missing"};
      const value = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) return {kind: "corrupt"};
      if (!Number.isInteger(value.version) || value.version < 1) return {kind: "corrupt"};
      if (value.version > 2) return {kind: "unsupported"};
      if (!value.missions || typeof value.missions !== "object") return {kind: "corrupt"};
      return {kind: "valid", progress: value};
    } catch {
      return {kind: "corrupt"};
    }
  };
  const primary = parse(SAVE_KEYS.progress);
  const backup = parse(SAVE_KEYS.backup);
  const usable = [primary, backup].filter(s => s.kind === "valid").map(s => s.progress);
  // Generation wins; equal generation merges the better medal and the better score per mission.
  let merged = null;
  for (const candidate of usable) {
    if (!merged) { merged = candidate; continue; }
    const newer = (a, b) => ((a.generation || 0) > (b.generation || 0) ? a : b);
    const head = newer(merged, candidate);
    const tail = head === merged ? candidate : merged;
    const missions = {...(tail.missions || {})};
    for (const [key, value] of Object.entries(head.missions || {})) {
      const other = missions[key];
      if (!other) { missions[key] = value; continue; }
      const best = !other.best || (value.best && value.best.score > other.best.score) ? value.best : other.best;
      missions[key] = {
        unlocked: !!(value.unlocked || other.unlocked),
        completed: !!(value.completed || other.completed),
        medal: Math.max(value.medal || 0, other.medal || 0),
        best: best || null
      };
    }
    merged = {...head, missions};
  }
  const blocked = [primary, backup].some(s => s.kind === "unsupported");
  const corrupt = [primary, backup].some(s => s.kind === "corrupt");
  return {
    progress: merged,
    primary: primary.kind,
    backup: backup.kind,
    blocked,          // a future version owns the save: never overwrite it
    corrupt,          // at least one side is unreadable: keep it, repair from the other
    healthy: !!merged && !blocked && !corrupt
  };
}

/* ---------------------------------------------------------------- star guide (B02) */

export function starGuide(report, lastMissionKey) {
  const progress = report && report.progress;
  if (!progress || (report && report.blocked)) return {kind: "blocked"};
  const missions = progress.missions || {};
  const candidates = [];
  MISSIONS.forEach((mission, index) => {
    const record = missions[mission.key];
    if (!record || !record.unlocked) return;
    const medal = missionStars(record);
    const target = nextThreshold(medal);
    if (target === null) return;
    const best = record.best && Number.isFinite(record.best.score) ? record.best.score : 0;
    candidates.push({mission: mission.key, index, medal, target, distance: Math.max(0, target - best)});
  });
  if (!candidates.length) return {kind: "complete"};
  candidates.sort((a, b) =>
    a.distance - b.distance ||
    (a.mission === lastMissionKey ? 1 : 0) - (b.mission === lastMissionKey ? 1 : 0) ||
    a.index - b.index);
  const pick = candidates[0];
  return {kind: "pick", ...pick, gap: starGap(progress)};
}

/* ---------------------------------------------------------------- session goal + result copy (B03) */

export function createSession(limit = 3) {
  const done = new Set();
  return {
    get count() { return done.size },
    get complete() { return done.size >= limit },
    clear() { done.clear() },
    record(missionKey) {
      if (typeof missionKey === "string") done.add(missionKey);
      return {count: done.size, total: limit, complete: done.size >= limit};
    }
  };
}

export function resultLine({won, score, nextIndex, progress, t}) {
  const stars = totalStars(progress);
  const medal = medalFor(score);
  if (!won) return {kind: "retry", text: t("result.retry", {target: 50})};
  if (nextIndex < 0) return {kind: "complete", text: t("result.complete")};
  const required = starGate(nextIndex);
  if (stars < required) {
    return {kind: "stars", text: t("result.starGap", {current: stars, required, missing: required - stars})};
  }
  const mission = MISSIONS[nextIndex];
  return {kind: "next", text: t("result.next", {mission: mission ? mission.name : ""}), medal};
}

/* ---------------------------------------------------------------- effective playtime (C03) */

export const TIER_SECONDS = [180, 480, 900];
export const SAMPLE_GAP_MS = 3000;
export const IDLE_MS = 30000;

export function createPlaytime({dayKey, now, onSave = () => {}, saveEveryMs = 10000} = {}) {
  let state = {day: dayKey || "", ms: 0, tiers: [], unknown: 0, idle: false};
  let last = null;
  let lastInteraction = null;
  let dirty = 0;
  let timedOut = false;

  function tierCount(ms) {
    return TIER_SECONDS.filter(t => ms >= t * 1000).length;
  }

  function stopClock() {
    // A gap we cannot explain is not playtime: drop the segment and restart the clock.
    last = null;
  }

  function sample(stamp, interacting) {
    if (interacting) lastInteraction = stamp;
    if (last === null) { last = stamp; return state; }
    const delta = stamp - last;
    const idleNow = lastInteraction !== null && stamp - lastInteraction > IDLE_MS;
    state.idle = idleNow;
    if (!(delta > SAMPLE_GAP_MS) && !idleNow && !documentHidden()) {
      state.ms += delta;
      const tiers = tierCount(state.ms);
      if (tiers > state.tiers.length) {
        state.tiers = TIER_SECONDS.slice(0, tiers);
        timedOut = true;
      }
    } else if (delta > SAMPLE_GAP_MS) {
      state.unknown += 1;
    }
    last = stamp;
    dirty += delta;
    const shouldSave = timedOut || dirty >= saveEveryMs;
    if (shouldSave) { dirty = 0; timedOut = false; onSave(snapshot()); }
    return state;
  }

  let hiddenProvider = () => false;
  function documentHidden() { return hiddenProvider() }

  function snapshot() {
    return {
      day: state.day,
      seconds: Math.floor(state.ms / 1000),
      tiers: state.tiers.slice(),
      unknown: state.unknown,
      idle: state.idle
    };
  }

  return {
    setHiddenProvider(fn) { hiddenProvider = fn },
    get state() { return snapshot() },
    resume(stamp, {interacting = false} = {}) { last = null; return sample(stamp, interacting) },
    pause() { onSave(snapshot()); stopClock() },
    flush() { onSave(snapshot()); },
    sample,
    nextTier() {
      const seconds = state.ms / 1000;
      const next = TIER_SECONDS.find(t => seconds < t);
      return next === undefined ? null : next;
    },
    tierOf() { return tierCount(state.ms) },
    resetDay(day) { state = {day, ms: 0, tiers: [], unknown: 0, idle: false}; last = null }
  };
}

/* ---------------------------------------------------------------- daily context (C02) + weekly (E03) */

export function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function weekKey(date) {
  // Monday 00:00 local starts the week.
  const day = (date.getDay() + 6) % 7;
  const monday = new Date(date.getTime());
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - day);
  return dayKey(monday);
}

export function createDaily({date, missionCount = MISSIONS.length, runId}) {
  const periodId = dayKey(date);
  const seed = Number(periodId.replace(/-/g, "")) % Math.max(1, missionCount);
  return {
    challengeId: `daily-${periodId}`,
    periodId,
    runId,
    missionKey: MISSIONS[seed].key,
    // A run that started before midnight still settles against the day it started.
    settlesTo: (settleDate) => dayKey(settleDate) === periodId ? periodId : periodId,
    matches: (other) => other && other.periodId === periodId && other.challengeId === `daily-${periodId}`
  };
}

export function weeklyProgress(days) {
  const unique = new Set(days || []);
  return {days: unique.size, complete: unique.size >= 3, reward: unique.size >= 3 ? 2 : 0};
}

/* ---------------------------------------------------------------- sandbox tasks (B04) + exploration (E01) */

export const SANDBOX_MAPS = [
  "refinery", "sound", "cap", "last-salute", "paris", "frost",
  "backrooms", "tidal-range", "moon", "valley", "badlands"
];

export function createTaskRun({map, runId, seed = 0}) {
  const index = Math.abs(Math.floor(seed)) % SANDBOX_MAPS.length;
  return {
    map: map || SANDBOX_MAPS[index],
    runId,
    counted: false,
    // Debris destroyed, shots fired and time are all wrong: only the first accepted action counts.
    recordAction(kind) {
      if (this.counted) return {counted: false, reason: "already-counted"};
      if (kind !== "interact") return {counted: false, reason: "not-an-action"};
      this.counted = true;
      return {counted: true, map: this.map, runId: this.runId};
    }
  };
}

export function createExploration(visited = []) {
  const seen = new Set(visited.filter(key => SANDBOX_MAPS.includes(key)));
  return {
    visit(map) { if (SANDBOX_MAPS.includes(map)) seen.add(map); return this.state() },
    get visited() { return [...seen].sort() },
    state() {
      const total = SANDBOX_MAPS.length;
      return {found: seen.size, total, complete: seen.size === total, visited: [...seen].sort()};
    }
  };
}

/* ---------------------------------------------------------------- achievements (E02) */

export function achievementList({progress, explored, challengeDays}) {
  const stars = totalStars(progress);
  const cleared = MISSIONS.filter(m => missionStars(((progress && progress.missions) || {})[m.key]) > 0).length;
  const days = new Set(challengeDays || []).size;
  const found = (explored && explored.found) || 0;
  const total = (explored && explored.total) || SANDBOX_MAPS.length;
  return [
    {id: "contracts-1", done: cleared >= 1, count: cleared, need: 1},
    {id: "contracts-5", done: cleared >= 5, count: cleared, need: 5},
    {id: "contracts-10", done: cleared >= 10, count: cleared, need: 10},
    {id: "stars-10", done: stars >= 10, count: stars, need: 10},
    {id: "stars-20", done: stars >= 20, count: stars, need: 20},
    {id: "stars-30", done: stars >= 30, count: stars, need: 30},
    {id: "explore-1", done: found >= 1, count: found, need: 1},
    {id: "explore-3", done: found >= 3, count: found, need: 3},
    {id: "explore-all", done: total > 0 && found >= total, count: found, need: total},
    {id: "days-1", done: days >= 1, count: days, need: 1},
    {id: "days-3", done: days >= 3, count: days, need: 3},
    {id: "days-7", done: days >= 7, count: days, need: 7}
  ];
}

/* ---------------------------------------------------------------- collection (C01) */

export const TITLES = [
  {need: 1, name: "RANGE HAND"},
  {need: 5, name: "DEMOLITION CREW"},
  {need: 12, name: "BLAST FOREMAN"}
];

export function collectionState(medals) {
  const count = Math.max(0, Math.floor(medals || 0));
  const owned = TITLES.filter(t => count >= t.need);
  const next = TITLES.find(t => count < t.need) || null;
  return {
    medals: count,
    titles: owned.map(t => t.name),
    title: owned.length ? owned[owned.length - 1].name : null,
    border: count >= 12 ? "gold" : count >= 5 ? "steel" : count >= 1 ? "brass" : "none",
    next
  };
}

// One medallion per completed daily, one per playtime tier, two per week, capped per day.
export function dailyMedallions({dailyCleared, tiers, weekly}) {
  return (dailyCleared ? 1 : 0) + Math.min(3, tiers || 0) + (weekly ? 2 : 0);
}

/* ---------------------------------------------------------------- claims (C04) */

export function claimId({player = "local", saveGeneration = 0, campaign = "main", periodId = "", tier = "daily"}) {
  return [player, `g${saveGeneration}`, campaign, periodId, tier].join(":");
}

export function createLedger({write, load, keyOf = claimId}) {
  // write(record) returns a promise once the transaction has committed.
  const pending = [];
  const done = new Set();
  return {
    get pending() { return pending.slice() },
    async claim(record) {
      const id = keyOf(record);
      if (done.has(id)) return {ok: true, duplicate: true, id};
      try {
        await write({...record, claimId: id});
        done.add(id);
        return {ok: true, id};
      } catch (error) {
        pending.push({...record, claimId: id, error: String(error && error.message || error)});
        return {ok: false, id, error};
      }
    },
    async retry() {
      const queue = pending.splice(0, pending.length);
      const results = [];
      for (const record of queue) {
        try {
          await write(record);
          done.add(record.claimId);
          results.push({ok: true, id: record.claimId});
        } catch (error) {
          pending.push(record);
          results.push({ok: false, id: record.claimId, error});
        }
      }
      return results;
    }
  };
}
