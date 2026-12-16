// Outer shell = companion surface for the 10 contracts, daily context, range tasks, exploration,
// collection and achievements. It never touches the game's modules directly: everything it knows
// comes from the shared save keys or from the session handle the game publishes on its own window.
import {translator, resolve, LOCALES} from "./i18n.js";
import {createHost, openLedger} from "./host.js";
import * as core from "./core.js";

const SHELL_KEY = "tnt-shell";
const PLAYTIME_KEY = "tnt-playtime";

const $ = id => document.getElementById(id);
const game = $("game");
const sheet = $("sheet");
const body = $("body");
const tabs = $("tabs");
const toastEl = $("toast");

const host = createHost(window);
const memory = new Map();
const memStore = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k)
};
const store = host.storage || memStore;

let flags = core.readFlags(store);
let tabsState = "contracts";
let open = false;

function resolveLocale() {
  const snap = host.snapshot;
  return resolve({
    hostLang: snap.languageSource === "host" ? snap.language : null,
    stored: store.getItem(core.SAVE_KEYS.language),
    navigatorLang: navigator.language
  });
}

let locale = resolveLocale();
let T = translator(locale);

/* ------------------------------------------------------------------ shell state */

function readShell() {
  const base = {version: 1, days: [], tiers: 0, weekly: {}, explored: [], claims: [], lastPlayed: null, dailyMission: null};
  try {
    const raw = store.getItem(SHELL_KEY);
    if (!raw) return base;
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || value.version !== 1) return base;
    return {...base, ...value};
  } catch {
    return base;
  }
}

function writeShell(next) {
  try { store.setItem(SHELL_KEY, JSON.stringify(next)) } catch { /* read-only storage still plays */ }
}

let shell = readShell();

function progressReport() {
  return core.readProgress(store);
}

let ledger = null;
openLedger(window).then(handle => { ledger = handle; });

async function claim(record) {
  const report = progressReport();
  const id = core.claimId({
    saveGeneration: (report.progress && report.progress.generation) || 0,
    campaign: record.campaign || "main",
    periodId: record.periodId || "",
    tier: record.tier || "daily"
  });
  if (shell.claims.includes(id)) return {ok: true, duplicate: true, id};
  if (!ledger) return {ok: false, id, error: "ledger-unavailable"};
  const result = await ledger.claim({...record, claimId: id});
  if (result.ok) { shell.claims.push(id); writeShell(shell); }
  return result;
}

/* ------------------------------------------------------------------ playtime (C03) */

const playtime = core.createPlaytime({
  dayKey: core.dayKey(new Date()),
  onSave(state) {
    try { store.setItem(PLAYTIME_KEY, JSON.stringify(state)) } catch { /* ignore */ }
    if (state.day !== core.dayKey(new Date())) return;
    const tiers = state.tiers.length;
    if (tiers > (shell.tiers || 0)) {
      shell.tiers = tiers;
      writeShell(shell);
      claim({kind: "playtime", tier: `tier-${tiers}`, periodId: state.day, seconds: state.seconds});
      render();
    }
  }
});
playtime.setHiddenProvider(() => document.hidden);

try {
  const saved = JSON.parse(store.getItem(PLAYTIME_KEY) || "null");
  if (saved && saved.day === core.dayKey(new Date())) shell.tiers = Math.max(shell.tiers || 0, (saved.tiers || []).length);
} catch { /* start from zero */ }

/* ------------------------------------------------------------------ game session handle */

function gameSession() {
  try {
    const win = game.contentWindow;
    const session = win && win.__tntSession;
    return session && typeof session.enterCampaign === "function" ? session : null;
  } catch {
    return null;
  }
}

function sandboxMap() {
  const session = gameSession();
  if (!session || typeof session.getSandboxMap !== "function") return null;
  try {
    const key = session.getSandboxMap();
    return core.SANDBOX_MAPS.includes(key) ? key : null;
  } catch {
    return null;
  }
}

let run = null;
function observeRange() {
  if (!flags.sandboxTasks) return;
  const map = sandboxMap();
  if (!map) { run = null; return; }
  if (!run || run.map !== map) {
    run = core.createTaskRun({map, runId: `${map}-${Date.now()}`});
  }
}

document.addEventListener("pointerdown", event => {
  if (event.target && event.target.closest && event.target.closest("#sheet,#hub")) return;
  if (run && !run.counted) {
    const result = run.recordAction("interact");
    if (result.counted) render();
  }
}, true);

/* ------------------------------------------------------------------ playtime sampling */

let lastTick = performance.now();
setInterval(() => {
  const now = performance.now();
  if (document.hidden) { lastTick = now; return; }
  playtime.sample(now, false);
  lastTick = now;
}, 1000);

function markInteraction() {
  playtime.sample(performance.now(), true);
}
window.addEventListener("pointerdown", markInteraction, true);
window.addEventListener("keydown", markInteraction, true);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) playtime.pause(); else playtime.resume(performance.now());
});
window.addEventListener("pagehide", () => playtime.flush());

/* ------------------------------------------------------------------ daily + weekly (C02, E03) */

let daily = core.createDaily({date: new Date(), runId: `daily-${Date.now()}`});

function dailyCleared() {
  return shell.days.includes(daily.periodId);
}

function weekState() {
  const week = core.weekKey(new Date());
  const days = shell.weekly[week] || [];
  return {week, days, ...core.weeklyProgress(days)};
}

function exploredState() {
  const state = core.createExploration(shell.explored || []);
  return state.state();
}

/* ------------------------------------------------------------------ rendering */

const TAB_KEYS = [
  ["contracts", "nav.contracts"],
  ["daily", "nav.daily"],
  ["tasks", "nav.tasks"],
  ["explore", "nav.explore"],
  ["collection", "nav.collection"]
];

function chip(id, text, extra = "") {
  const el = $(id);
  el.textContent = text;
  el.className = `chip${extra ? " " + extra : ""}`;
}

function renderTabs() {
  tabs.innerHTML = "";
  for (const [id, key] of TAB_KEYS) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(tabsState === id));
    button.dataset.tab = id;
    button.textContent = T.t(key);
    button.addEventListener("click", () => { tabsState = id; render(); });
    tabs.append(button);
  }
}

function starsText(count) {
  return "★".repeat(0) + `${"★".repeat(Math.min(3, count))}${"☆".repeat(Math.max(0, 3 - count))}`;
}

function contractRow(index, report) {
  const mission = core.MISSIONS[index];
  const record = (report.progress && report.progress.missions && report.progress.missions[mission.key]) || null;
  const stars = core.missionStars(record);
  const required = core.starGate(index);
  const unlocked = !!(record && record.unlocked) || core.totalStars(report.progress) >= required;
  const row = document.createElement("div");
  row.className = "row";
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = `${index + 1}. ${mission.name}`;
  const state = document.createElement("span");
  state.className = "stars";
  state.textContent = unlocked ? starsText(stars) : T.t("contracts.stars", {stars: core.totalStars(report.progress), total: required});
  const action = document.createElement("button");
  action.type = "button";
  action.className = "go";
  action.textContent = unlocked ? (stars > 0 ? T.t("ui.done") : T.t("ui.start")) : T.t("ui.locked");
  action.disabled = !unlocked;
  action.dataset.mission = mission.key;
  action.addEventListener("click", () => launch(index, unlocked));
  row.append(name, state, action);
  if (!unlocked) state.classList.add("off");
  return row;
}

function launch(index, unlocked) {
  if (!unlocked) return;
  const session = gameSession();
  if (!session) {
    window.__tntShellLog = "session-handle-missing";
    return;
  }
  try {
    session.enterCampaign(index);
    shell.lastPlayed = core.MISSIONS[index].key;
    writeShell(shell);
    closeSheet();
  } catch (error) {
    window.__tntShellLog = `launch-failed:${error && error.message}`;
  }
}

function viewContracts(report) {
  const stars = core.totalStars(report.progress);
  const guide = core.starGuide(report, shell.lastPlayed);
  const wrap = document.createDocumentFragment();

  const card = document.createElement("div");
  card.className = "card";
  const h = document.createElement("h2");
  h.textContent = T.t("guide.title");
  const p = document.createElement("p");
  if (guide.kind === "pick") {
    const mission = core.MISSIONS.find(m => m.key === guide.mission);
    p.textContent = T.t("guide.body", {mission: mission ? mission.name : guide.mission, target: Math.round(guide.target * 100)});
    if (guide.gap > 0) p.textContent += ` · ${T.t("guide.missing", {gap: guide.gap})}`;
  } else if (guide.kind === "complete") {
    p.textContent = T.t("guide.none");
  } else {
    p.textContent = T.t("ui.locked");
  }
  card.append(h, p);
  const meter = document.createElement("div");
  meter.className = "meter";
  const fill = document.createElement("i");
  fill.style.width = `${Math.min(100, Math.round(stars / 30 * 100))}%`;
  meter.append(fill);
  card.append(meter);
  wrap.append(card);

  const list = document.createElement("div");
  list.className = "card";
  for (let i = 0; i < core.MISSIONS.length; i++) list.append(contractRow(i, report));
  wrap.append(list);

  if (report.corrupt || report.blocked) {
    const warn = document.createElement("div");
    warn.className = "card";
    const note = document.createElement("p");
    note.textContent = report.blocked
      ? "SAVE v3+ DETECTED — kept untouched"
      : "SAVE BACKUP USED — primary unreadable, nothing cleared";
    warn.append(note);
    wrap.append(warn);
  }
  return wrap;
}

function viewDaily() {
  const wrap = document.createDocumentFragment();
  const today = document.createElement("div");
  today.className = "card";
  const h = document.createElement("h2");
  h.textContent = T.t("daily.title");
  const mission = core.MISSIONS.find(m => m.key === daily.missionKey);
  const p = document.createElement("p");
  p.textContent = `${T.t("daily.today")}: ${mission ? mission.name : daily.missionKey}`;
  today.append(h, p);
  const period = document.createElement("p");
  period.textContent = `${T.t("daily.period", {period: daily.periodId})} · ${dailyCleared() ? T.t("daily.cleared") : "—"}`;
  today.append(period);
  wrap.append(today);

  const state = playtime.state;
  const play = document.createElement("div");
  play.className = "card";
  const ph = document.createElement("h2");
  ph.textContent = T.t("playtime.label", {minutes: Math.floor(state.seconds / 60)});
  play.append(ph);
  const next = playtime.nextTier();
  if (next !== null) {
    const np = document.createElement("p");
    np.textContent = T.t("playtime.next", {seconds: next});
    play.append(np);
  }
  const tierRow = document.createElement("div");
  tierRow.className = "states";
  for (const tier of core.TIER_SECONDS) {
    const label = document.createElement("span");
    label.textContent = `${tier}s`;
    const value = document.createElement("b");
    value.textContent = state.seconds >= tier ? "✓" : "—";
    tierRow.append(label, value);
  }
  play.append(tierRow);
  wrap.append(play);

  const week = weekState();
  const weekly = document.createElement("div");
  weekly.className = "card";
  const wh = document.createElement("h2");
  wh.textContent = `WEEK ${week.week}`;
  const wp = document.createElement("p");
  wp.textContent = `${week.days} / 3 · ${week.complete ? "+2" : "+0"}`;
  weekly.append(wh, wp);
  wrap.append(weekly);

  const medals = medallionState();
  const coll = document.createElement("div");
  coll.className = "card";
  const ch = document.createElement("h2");
  ch.textContent = T.t("collect.medals", {count: medals.medals});
  const cp = document.createElement("p");
  cp.textContent = medals.title ? medals.title : (medals.next ? T.t("collect.next", {count: medals.next.need, name: medals.next.name}) : "—");
  coll.append(ch, cp);
  wrap.append(coll);

  return wrap;
}

function viewTasks() {
  const wrap = document.createDocumentFragment();
  const card = document.createElement("div");
  card.className = "card";
  const h = document.createElement("h2");
  h.textContent = T.t("tasks.title");
  card.append(h);
  const p = document.createElement("p");
  if (run) {
    p.textContent = T.t("tasks.body", {map: run.map}) + ` · ${run.counted ? "✓ 1/1" : "0/1"}`;
  } else {
    p.textContent = T.t("tasks.body", {map: core.SANDBOX_MAPS[0]}) + " · waiting for a range";
  }
  card.append(p);
  wrap.append(card);

  const all = document.createElement("div");
  all.className = "card";
  const total = core.SANDBOX_MAPS.length;
  const counted = run && run.counted ? 1 : 0;
  const head = document.createElement("h2");
  head.textContent = T.t("tasks.progress", {count: counted, total});
  all.append(head);
  const grid = document.createElement("div");
  grid.className = "states";
  for (const map of core.SANDBOX_MAPS) {
    const label = document.createElement("span");
    label.textContent = map;
    const value = document.createElement("b");
    const visited = (shell.explored || []).includes(map);
    value.textContent = run && run.map === map && run.counted ? "task ✓" : visited ? "visited" : "—";
    grid.append(label, value);
  }
  all.append(grid);
  wrap.append(all);
  return wrap;
}

function viewExplore() {
  const state = exploredState();
  const wrap = document.createDocumentFragment();
  const card = document.createElement("div");
  card.className = "card";
  const h = document.createElement("h2");
  h.textContent = T.t("explore.progress", {found: state.found, total: state.total});
  card.append(h);
  const meter = document.createElement("div");
  meter.className = "meter";
  const fill = document.createElement("i");
  fill.style.width = `${Math.round(state.found / state.total * 100)}%`;
  meter.append(fill);
  card.append(meter);
  wrap.append(card);

  const list = document.createElement("div");
  list.className = "card";
  const grid = document.createElement("div");
  grid.className = "states";
  for (const map of core.SANDBOX_MAPS) {
    const label = document.createElement("span");
    label.textContent = map;
    const value = document.createElement("b");
    value.textContent = state.visited.includes(map) ? "✓" : "—";
    grid.append(label, value);
  }
  list.append(grid);
  wrap.append(list);
  return wrap;
}

function viewCollection(report) {
  const medals = medallionState();
  const explore = exploredState();
  const achievements = core.achievementList({
    progress: report.progress,
    explored: explore,
    challengeDays: shell.days
  });
  const wrap = document.createDocumentFragment();

  const card = document.createElement("div");
  card.className = "card";
  const h = document.createElement("h2");
  h.textContent = T.t("collect.medals", {count: medals.medals});
  const p = document.createElement("p");
  p.textContent = medals.title ? `TITLE · ${medals.title} · ${medals.border.toUpperCase()}` : T.t("collect.next", {count: medals.next ? medals.next.need : 0, name: medals.next ? medals.next.name : "—"});
  card.append(h, p);
  wrap.append(card);

  const ach = document.createElement("div");
  ach.className = "card";
  const scored = achievements.filter(a => a.done).length;
  const ah = document.createElement("h2");
  ah.textContent = T.t("ach.progress", {count: scored, total: achievements.length});
  ach.append(ah);
  const grid = document.createElement("div");
  grid.className = "states";
  for (const item of achievements) {
    const label = document.createElement("span");
    label.textContent = item.id;
    const value = document.createElement("b");
    value.textContent = `${item.done ? "✓" : "—"} ${item.count}/${item.need}`;
    grid.append(label, value);
  }
  ach.append(grid);
  wrap.append(ach);

  const snap = host.snapshot;
  const diag = document.createElement("div");
  diag.className = "card";
  const dh = document.createElement("h2");
  dh.textContent = "HOST";
  diag.append(dh);
  const states = document.createElement("div");
  states.className = "states";
  const rows = [
    ["mode", snap.mode],
    ["online", snap.online],
    ["activity", snap.activity],
    ["ads", snap.ads],
    ["free", snap.free ? `yes (${snap.freeReason})` : "no"]
  ];
  for (const [key, value] of rows) {
    const label = document.createElement("span");
    label.textContent = key;
    const bold = document.createElement("b");
    bold.textContent = String(value);
    states.append(label, bold);
  }
  diag.append(states);
  wrap.append(diag);

  const lang = document.createElement("div");
  lang.className = "card";
  const lh = document.createElement("h2");
  lh.textContent = T.t("ui.language");
  lang.append(lh);
  const list = document.createElement("div");
  list.className = "langs";
  for (const item of LOCALES) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(item.code === locale));
    button.textContent = item.name;
    button.dataset.lang = item.code;
    button.addEventListener("click", () => setLanguage(item.code));
    list.append(button);
  }
  lang.append(list);
  wrap.append(lang);
  return wrap;
}

function medallionState() {
  const week = weekState();
  const medals = core.dailyMedallions({
    dailyCleared: dailyCleared(),
    tiers: Math.max(shell.tiers || 0, playtime.tierOf()),
    weekly: week.complete
  });
  return core.collectionState((shell.days.length) + Math.min(3, Math.max(shell.tiers || 0, playtime.tierOf())) + (week.complete ? 2 : 0));
}

function render() {
  const report = progressReport();
  chip("freeBadge", host.snapshot.free ? "FREE" : "AD", host.snapshot.free ? "free" : "");
  chip("starChip", T.t("contracts.stars", {stars: core.totalStars(report.progress), total: 30}));
  $("hubStars").textContent = String(core.totalStars(report.progress));
  $("sheetTitle").textContent = T.t(TAB_KEYS.find(([id]) => id === tabsState)[1]);
  $("close").textContent = T.t("ui.close").slice(0, 12);
  document.documentElement.dir = T.dir;
  document.documentElement.lang = locale;
  sheet.style.fontFamily = T.font;
  renderTabs();
  const view = tabsState === "contracts" ? viewContracts(report)
    : tabsState === "daily" ? viewDaily()
    : tabsState === "tasks" ? viewTasks()
    : tabsState === "explore" ? viewExplore()
    : viewCollection(report);
  body.innerHTML = "";
  body.append(view);
}

/* ------------------------------------------------------------------ language (A03) */

function setLanguage(code) {
  host.setLanguage(code);
  locale = resolveLocale();
  T = translator(locale);
  render();
  try { game.contentWindow.location.reload() } catch { /* iframe not reachable yet: next load reads the key */ }
}

/* ------------------------------------------------------------------ open/close */

function openSheet() {
  open = true;
  sheet.hidden = false;
  render();
}
function closeSheet() {
  open = false;
  sheet.hidden = true;
}

$("hub").addEventListener("click", () => (open ? closeSheet() : openSheet()));
$("close").addEventListener("click", closeSheet);
window.addEventListener("keydown", event => { if (event.key === "Escape" && open) closeSheet() });

/* ------------------------------------------------------------------ progress watching (B03, C02) */

let lastProgress = "";
let lastRevision = null;

function watchProgress() {
  const report = progressReport();
  const progress = report.progress;
  const revision = progress ? progress.revision : null;
  if (revision === null || revision === lastRevision) return;
  lastRevision = revision;
  const today = core.dayKey(new Date());
  if (flags.sessionGoal) {
    for (const mission of core.MISSIONS) {
      const record = progress.missions && progress.missions[mission.key];
      if (record && record.completed) session.record(mission.key);
    }
  }
  if (flags.daily && !dailyCleared()) {
    const record = progress.missions && progress.missions[daily.missionKey];
    if (record && record.completed) {
      shell.days.push(daily.periodId);
      const week = core.weekKey(new Date());
      shell.weekly[week] = [...new Set([...(shell.weekly[week] || []), daily.periodId])];
      writeShell(shell);
      claim({kind: "daily", tier: "daily", periodId: daily.periodId, mission: daily.missionKey, day: today});
      showToast(T.t("daily.cleared"));
    }
  }
  if (flags.collection) {
    const medals = medallionState();
    if (medals.title) claim({kind: "title", tier: medals.border, periodId: today, title: medals.title});
  }
  render();
}

const session = core.createSession(3);

function showToast(text) {
  toastEl.textContent = text;
  toastEl.dataset.on = "1";
  setTimeout(() => { toastEl.dataset.on = "0" }, 2200);
}

/* ------------------------------------------------------------------ range + map observation */

setInterval(() => {
  observeRange();
  if (run && shell.explored && !shell.explored.includes(run.map)) {
    if (flags.exploration) {
      shell.explored = [...new Set([...(shell.explored || []), run.map])];
      writeShell(shell);
      claim({kind: "explore", tier: "range", periodId: run.map, map: run.map});
    }
  }
  watchProgress();
}, 2000);

/* ------------------------------------------------------------------ boot */

host.subscribe(() => render());
render();
closeSheet();
window.__tntShell = {core, host, flags, get locale() { return locale }, render, openSheet, closeSheet, launch, report: progressReport};
