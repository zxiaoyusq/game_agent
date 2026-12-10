(() => {
  "use strict";

  const copy = window.MergeTownOpsLocale;
  const root = document.getElementById("merge-ops");
  const entry = root.querySelector("[data-open]");
  const panel = root.querySelector("dialog");
  const content = panel.querySelector("[data-content]");
  const title = panel.querySelector("h1");
  const close = panel.querySelector("[data-close]");
  const localeChoice = panel.querySelector("select");
  const nativeKey = "build_20260817_140310_save";
  const countryKey = "merge-town.operations.country.v1";
  const languageKey = "merge-town.operations.locale.v1";
  const preference = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const writePreference = (key, value) => {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  };
  let language = copy.createLanguageState({ preference: preference(languageKey) });
  let hostLanguageManaged = false;
  let view = "home";
  let chosen = null;
  let persistedCountry = preference(countryKey);
  let opener;
  let state;
  let lastSave;
  function syncHostLanguage() {
    if (document.hidden || rewardBusy) return false;
    let signal;
    try {
      const host = window.parent;
      if (host === window || typeof host.a_bridge?.call !== "function") return false;
      signal = copy.readAhaLanguage(host.bridgeCore);
    } catch {
      return false;
    }
    if (signal.status !== "available") return false;
    const previous = language.locale;
    if (!hostLanguageManaged) {
      language = copy.createLanguageState({ ahaManaged: true });
      hostLanguageManaged = true;
      localeChoice.hidden = true;
      localeChoice.disabled = true;
    }
    language.syncHost(signal);
    localeChoice.value = language.locale;
    return previous !== language.locale;
  }
  const t = (name, values) => copy.translate(language.locale, name, values);
  const exports = window.unityInstance?.Module?.asm;
  const nativeCounters = ["merge", "produce", "order"].map(name => exports?.["merge_ops_" + name + "_total"]);
  const nativeTotals = nativeCounters.every(counter => counter instanceof WebAssembly.Global)
    ? () => nativeCounters.map(counter => counter.value) : null;
  const dailyLibrary = window.MergeTownDailyTasks;
  const rewardBridge = window.mergeTownSaveBridge;
  const rewardAmount = window.MergeTownRewardSave?.amount;
  const energyRead = exports?.merge_ops_current_energy;
  const energyGrant = exports?.merge_ops_grant_daily_energy;
  const canAwardEnergy = Boolean(rewardBridge && Number.isInteger(rewardAmount) &&
    typeof energyRead === "function" && typeof energyGrant === "function");
  let rewardBusy = false;
  let rewardNeedsReload = false;
  let saveConflict = false;
  const rewardMessages = new Map();
  let selectedPostcard = null;
  let selectedProjectZone = null;
  let displayedPostcards = "";
  let displayedRecipes = "";
  let displayedFestival = "";
  let displayedCalendar;
  let calendarTimer;
  let dailyEntryCue;
  let dailyEntryTimer;
  let flight = null;
  const dailyProgressMotion = "daily-task-progress";
  const festivalBadgeMotion = "festival-badge-motion";
  const activeFestivalBadges = new Set();
  let finishFestivalProgress;

  function createDailyTasks() {
    if (!nativeTotals || !dailyLibrary) return null;
    // The session identifies a local journal, including in HTTP WebViews without randomUUID.
    const session = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
    return dailyLibrary.create(dailyLibrary.storageJournal(localStorage, session));
  }
  const daily = createDailyTasks();

  const save = (raw = preference(nativeKey)) => {
    if (!raw) return undefined;
    if (raw === lastSave) return state;
    try {
      const envelope = JSON.parse(raw);
      const rows = Object.fromEntries(envelope.containers
        .filter(entry => ["Zone", "Building"].includes(entry.key))
        .map(entry => [entry.key, JSON.parse(entry.json)]));
      const buildings = rows.Building?.Buildings;
      if (!Array.isArray(buildings)) return undefined;
      const levels = buildings.map(building => building.UpgradeStep).filter(Number.isInteger);
      const zoneId = rows.Zone?.CurrentZoneId;
      const zoneLevels = buildings.filter(building => zoneId && building.BuildingId?.startsWith(zoneId + "_building_"))
        .map(building => building.UpgradeStep).filter(Number.isInteger);
      state = {
        unlocked: levels.some(level => level >= 2),
        upgrades: zoneLevels.reduce((sum, level) => sum + Math.max(0, level - 1), 0),
      };
      lastSave = raw;
      return state;
    } catch { return undefined; }
  };
  const image = (name, folder = "webp") => {
    const icon = new Image();
    icon.src = "live-ops/assets/" + folder + "/" + name;
    icon.alt = "";
    return icon;
  };
  const make = (tag, value, className) => {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const button = (label, action, className) => {
    const node = make("button", label, className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  };
  function flagIcon(code) {
    return copy.countryCodes.includes(code)
      ? image("flag-" + code.toLowerCase() + ".png", "flags")
      : image("flag-globe.webp");
  }
  function go(next) {
    if (next === "home") syncHostLanguage();
    view = next;
    render();
    content.scrollTop = 0;
  }
  function card(icon, label, action, detail) {
    const box = make("article", undefined, "ops-card");
    box.append(image(icon, "webp"), make("h2", label));
    if (detail) box.append(make("p", detail));
    if (action) box.append(button(t("continue"), action));
    return box;
  }

  function updateDaily() {
    const raw = rewardBridge?.nativeSaveSnapshot;
    const latest = save(raw);
    return daily.observe({
      raw,
      counters: nativeTotals(),
      unlocked: Boolean(latest?.unlocked),
    });
  }
  function clearFlight() {
    flight?.remove();
    flight = null;
  }
  function animateReward(source, reward) {
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    clearFlight();
    const node = make("div", undefined, "ops-reward-flight");
    node.setAttribute("aria-hidden", "true");
    node.dataset.reward = reward.kind;
    node.append(image(reward.asset));
    if (reward.amount !== undefined) node.append(make("span", "+" +
      new Intl.NumberFormat(language.locale).format(reward.amount)));
    if (reward.cell) node.dataset.cell = `${reward.cell.x},${reward.cell.y}`;
    root.append(node);
    flight = node;
    const target = document.getElementById("canvas").getBoundingClientRect();
    const x = source.x + source.width / 2;
    const y = source.y + source.height / 2;
    const goalX = target.left + target.width * (reward.cell ? (40 + 51.7 * reward.cell.x) / 390 : reward.meterX);
    const goalY = target.top + (reward.cell ? target.height * (646 - 51.7 * reward.cell.y) / 794 : Math.min(26, target.height * .035));
    if (typeof node.animate !== "function") { clearFlight(); return; }
    node.animate([
      {transform: "translate(" + x + "px," + y + "px) scale(.85)", opacity: 1},
      {transform: "translate(" + ((x + goalX) / 2 + 18) + "px," + ((y + goalY) / 2) + "px) scale(1.04)", opacity: 1, offset: .48},
      {transform: "translate(" + goalX + "px," + goalY + "px) scale(.36)", opacity: 0},
    ], {duration: 720, easing: "ease-in-out", fill: "forwards"}).onfinish = () => {
      if (flight === node) clearFlight();
    };
  }
  const boardRewardIcons = {
    "Coins Chest": {3: "reward-coin-strongbox.webp", 4: "reward-coin-trunk.webp", 5: "reward-coin-treasury.webp"},
    "Gems Chest": {2: "reward-gem-coffer.webp", 3: "reward-gem-strongbox.webp",
      4: "reward-gem-trunk.webp", 5: "reward-gem-treasury.webp"},
    "Energy Chest": {4: "reward-energy-generator.webp", 5: "reward-energy-reactor.webp"},
    "Mixer Spawner": {8: "reward-stand-mixer.webp"},
  };
  window.addEventListener("merge-town-save-committed", ({detail}) => {
    if (!detail || panel.open) return;
    const canvas = document.getElementById("canvas").getBoundingClientRect();
    const asset = boardRewardIcons[detail.type]?.[detail.grade] ?? "gift-closed.webp";
    animateReward({x: canvas.left + canvas.width * 37 / 390,
      y: canvas.top + canvas.height * 165 / 794, width: 0, height: 0},
      {kind: "board-item", cell: detail, asset});
  });
  const adRewards = [
    {kind: "ad-gems", amount: 20, asset: "reward-gem.webp", meterX: .64, sourceX: .55, sourceY: .77,
      saveRow: "currency:1", saveField: "amount", nativeName: "gems"},
    {kind: "ad-energy", amount: 25, asset: "reward-energy.webp", meterX: .22, sourceX: .51, sourceY: .865,
      saveRow: "Resources", saveField: "Energy", nativeName: "energy"},
  ].flatMap(reward => {
    const prefix = "merge_ops_ad_" + reward.nativeName;
    const sequence = exports?.[prefix + "_sequence"];
    const total = exports?.[prefix + "_total"];
    return sequence instanceof WebAssembly.Global && total instanceof WebAssembly.Global
      ? [{...reward, sequence, total, seen: sequence.value}] : [];
  });
  if (adRewards.length) {
    window.addEventListener("merge-town-save-committed", () => {
      const pending = adRewards.filter(reward => reward.sequence.value !== reward.seen);
      if (!pending.length) return;
      const raw = preference(nativeKey);
      for (const reward of pending) {
        reward.seen = reward.sequence.value;
        try {
          const row = JSON.parse(raw)?.containers?.find(entry => entry.key === reward.saveRow);
          if (JSON.parse(row?.json)[reward.saveField] !== reward.total.value) continue;
        } catch {
          continue;
        }
        const canvas = document.getElementById("canvas").getBoundingClientRect();
        animateReward({x: canvas.left + canvas.width * reward.sourceX,
          y: canvas.top + canvas.height * reward.sourceY, width: 0, height: 0}, reward);
      }
    });
  }
  const energyHooks = {getEnergy: () => energyRead(0), grant: () => energyGrant()};

  async function collectEnergy(trigger, kind, attempt) {
    if (rewardBusy || rewardNeedsReload) return;
    rewardBusy = true;
    close.disabled = true;
    refreshActivityEntry();
    const source = trigger.getBoundingClientRect();
    trigger.disabled = true;
    let result;
    try {
      result = navigator.locks?.request
        ? await navigator.locks.request(nativeKey + ":daily-award", attempt)
        : attempt();
    } catch {
      result = "reload";
    } finally {
      rewardBusy = false;
    }
    // Until Unity reloads, the active wallet can differ from its persisted balance.
    rewardNeedsReload = saveConflict || result === "reload";
    close.disabled = rewardNeedsReload;
    const message = rewardNeedsReload ? "rewardReload" : result === "unavailable" ? "unavailable" : null;
    rewardMessages.set(kind, message);
    refreshActivityEntry();
    if (result === "awarded" && !saveConflict) {
      panel.close();
      animateReward(source, {kind, amount: rewardAmount, asset: "reward-energy.webp", meterX: .22});
    } else {
      render();
      if (rewardNeedsReload) content.querySelector("[data-reload-reward]")?.focus();
    }
  }

  function collectDaily(trigger) {
    return collectEnergy(trigger, "daily-energy", () => {
      updateDaily();
      const latest = daily.summary();
      return latest.reached >= 2 ? rewardBridge.award(latest.day, energyHooks) : "unavailable";
    });
  }
  function appendRewardFeedback(section, message) {
    if (!message) return;
    const notice = make("p", t(message), "ops-message");
    notice.setAttribute("role", "status");
    section.append(notice);
    if (message === "rewardReload" || message === "saveConflict") {
      const reload = button(t("reloadGame"), () => {
        reload.disabled = true;
        window.location.reload();
      });
      reload.dataset.reloadReward = "";
      section.append(reload);
    }
  }
  function dailyClaimState(summary) {
    if (!canAwardEnergy || !save()?.unlocked || summary.reached < 2) return null;
    const claimed = (rewardBridge.claimedDay() || "") >= summary.day;
    const waiting = !claimed && !rewardBridge.hasSaved;
    const disabled = claimed || waiting || rewardBusy || rewardNeedsReload;
    return {claimed, waiting, disabled};
  }
  function pendingActivityKeys() {
    const pending = new Set();
    if (rewardBusy || rewardNeedsReload || saveConflict) return pending;
    const claimState = daily ? dailyClaimState(daily.summary()) : null;
    if (claimState && !claimState.disabled) pending.add("tasks");
    if (rewardBridge?.courtyardGoal?.().state === "available") pending.add("courtyardProjects");
    if (canAwardEnergy && rewardBridge?.hasSaved) {
      const album = rewardBridge.album?.();
      const recipes = rewardBridge.recipes?.();
      if ((album?.grades.size === 7 && !album.claimed) || (recipes?.complete && !recipes.claimed)) pending.add("album");
      if (rewardBridge.projects?.()?.regions?.some(area => area.complete && !area.claimed)) pending.add("courtyardProjects");
      const ret = rewardBridge.returnGift?.();
      if (ret && !ret.claimed) pending.add("welcomeBack");
    }
    const week = rewardBridge?.weekly?.summary();
    if ([week?.current,week?.previous].some(event => event?.tiers.some(tier => tier.eligible && !tier.claimed))) {
      const theme = festivalThemes[week.current.theme];
      if (theme) pending.add(theme.title);
    }
    return pending;
  }
  function refreshActivityEntry() {
    window.clearTimeout(dailyEntryTimer);
    const pending = !entry.hidden && !document.hidden ? pendingActivityKeys() : new Set();
    const ready = pending.size > 0;
    entry.setAttribute("aria-label", ready ? t("activities") + " · " + t(pending.has("tasks") ? "dailyCueReady" : "activityRewardsReady") : t("activities"));
    if (ready && !dailyEntryCue) {
      dailyEntryCue = make("span", undefined, "ops-daily-entry-cue");
      dailyEntryCue.setAttribute("aria-hidden", "true");
      entry.append(dailyEntryCue);
    }
    if (dailyEntryCue) dailyEntryCue.hidden = !ready;
    if (ready) {
      const now = new Date();
      const nextDay = new Date(now).setHours(24, 0, 0, 0);
      dailyEntryTimer = window.setTimeout(refreshActivityEntry, nextDay - now.getTime());
    }
  }
  function taskList() {
    const summary = daily.summary();
    const claimState = dailyClaimState(summary);
    const section = make("section", undefined, "ops-task-list");
    section.dataset.taskDay = summary.day;
    const format = new Intl.NumberFormat(language.locale);
    if (claimState && !claimState.disabled) section.dataset.rewardReady = "true";
    const taskTitle = make("div", undefined, "ops-task-heading");
    const taskIcon = image("activity-checklist.webp");
    const headingText = make("div");
    const heading = make("h2", t("tasks"));
    const meter = make("progress");
    meter.max = 2;
    meter.value = Math.min(2, summary.reached);
    meter.setAttribute("aria-label", t("progress"));
    const progress = make("div", undefined, "ops-task-progress");
    progress.append(meter, make("bdi", format.format(meter.value) + "/" + format.format(meter.max)));
    headingText.append(heading, progress);
    taskTitle.append(taskIcon, headingText);
    section.append(taskTitle);
    if (!save()?.unlocked) section.append(make("p", t("activityRepairLock"), "ops-task-lock"));
    for (const task of summary.list) {
      const row = make("div", undefined, "ops-task");
      const value = make("bdi", format.format(task.count) + "/" + format.format(task.target));
      value.dataset.taskCount = task.count;
      const mark = make("span", task.count >= task.target ? "✓" : "", "ops-task-check");
      mark.dataset.finished = String(task.count >= task.target);
      mark.setAttribute("aria-hidden", "true");
      row.append(mark, make("span", t(task.label, {count: task.target})), value);
      section.append(row);
    }
    if (claimState) {
      const rewardMessage = rewardMessages.get("daily-energy");
      const row = make("div", undefined, "ops-task-reward");
      row.append(image("reward-energy.webp"),
        make("span", t("giftAmount", {count: rewardAmount})));
      const claim = button(t(claimState.claimed ? "claimed" : claimState.waiting ? "checking" : "claim"), () => collectDaily(claim));
      claim.disabled = claimState.disabled;
      if (claimState.waiting) claim.dataset.nativeSaveNeeded = "";
      row.append(claim);
      section.append(row);
      appendRewardFeedback(section, rewardMessage || (claimState.waiting ? "rewardNeedsSave" : null));
    }
    return section;
  }
  function clearProgressMotion() {
    finishFestivalProgress?.();
    for (const animation of activeFestivalBadges) animation.cancel();
    activeFestivalBadges.clear();
    const list = content.querySelector(".ops-task-list");
    for (const animation of list?.getAnimations?.({subtree:true}) ?? []) {
      if (animation.id === dailyProgressMotion) animation.cancel();
    }
  }
  function refreshDailyProgress(animate = true) {
    const previous = content.querySelector(".ops-task-list");
    if (!previous) return;
    const next = taskList();
    clearProgressMotion();
    previous.replaceWith(next);
    if (!animate || previous.dataset.taskDay !== next.dataset.taskDay || document.hidden ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const before = previous.querySelectorAll("[data-task-count]");
    next.querySelectorAll("[data-task-count]").forEach((counter, index) => {
      if (Number(counter.dataset.taskCount) <= Number(before[index].dataset.taskCount)) return;
      counter.animate?.([
        {transform:"scale(1)"},
        {transform:"scale(1.18)",color:"#13727a",offset:.36},
        {transform:"scale(1)"},
      ], {id:dailyProgressMotion,duration:320,easing:"ease-out"});
    });
  }
  function hubTile(icon, label, action, detail, hasReward = false) {
    const tile = make("article", undefined, "ops-hub-card");
    if (hasReward) tile.dataset.rewardReady = "true";
    const hit = button("", action, "ops-hub-hit");
    hit.setAttribute("aria-label", label);
    const copyText = make("span", label, "ops-hub-label");
    if (detail) copyText.append(make("small", detail));
    const chevron = make("span", "›", "ops-hub-chevron");
    chevron.setAttribute("aria-hidden", "true");
    hit.append(image(icon), copyText, chevron);
    tile.append(hit);
    return tile;
  }
  function showHome() {
    title.textContent = t("activities");
    if (daily) {
      updateDaily();
      content.append(taskList());
    }
    const primary = make("div", undefined, "ops-hub-primary");
    primary.append(hubTile("reward-energy.webp", t("onlineGift"), () => go("gift"), t("giftAmount", {count:20})),
      hubTile("weekly-trophy.webp", t("weeklyOrders"), () => go("rank")));
    content.append(primary);
    const more = make("div", undefined, "ops-hub-more");
    const latest = save();
    const pending = pendingActivityKeys();
    if (latest) more.append(hubTile("project-house.webp", t("courtyardProjects"), () => { selectedProjectZone = null; go("projects"); },
      null, pending.has("courtyardProjects")));
    if (rewardBridge?.album) more.append(hubTile("album-frame.webp", t("album"), () => go("album"), null, pending.has("album")));
    if (rewardBridge?.weekly) {
      const theme = festivalThemes[rewardBridge.weekly.summary().current.theme];
      more.append(hubTile(theme.icon, t(theme.title), () => go("festival"), null, pending.has(theme.title)));
    }
    if (rewardBridge?.returnGift?.()) more.append(hubTile("gift-closed.webp", t("welcomeBack"), () => go("returnGift"), null, pending.has("welcomeBack")));
    if (more.childElementCount) content.append(more);
    content.append(adStatusRow());
  }
  const postcardNames = [
    "postcardCafe", "postcardRoad", "postcardMountain", "postcardMeadow",
    "postcardForest", "postcardBeach", "postcardLake",
  ];

  function albumProgress({grades, claimed}) {
    return [...grades].sort().join(",") + "/" + claimed;
  }

  function collectionReward({kind, title, lockedMessage, ready, claimed, attempt,
      icon = "album-frame.webp"}) {
    const section = make("section", undefined, "ops-card ops-album-reward");
    const reward = kind + "-energy";
    const message = rewardMessages.get(reward);
    const waiting = canAwardEnergy && ready && !claimed && !rewardBridge.hasSaved;
    section.dataset[kind + "Reward"] = claimed ? "claimed" : ready ? "available" : "locked";
    const detail = t("giftAmount", {count: rewardAmount});
    section.append(image(icon), make("h2", title),
      make("p", ready || claimed ? detail : lockedMessage));
    if (canAwardEnergy && (ready || claimed)) {
      const claim = button(t(claimed ? "claimed" : waiting ? "checking" : "claim"),
        () => collectEnergy(claim, reward, attempt));
      claim.disabled = claimed || waiting || rewardBusy || rewardNeedsReload;
      if (waiting) claim.dataset.nativeSaveNeeded = "";
      section.append(claim);
    }
    appendRewardFeedback(section, message || (waiting ? "rewardNeedsSave" : null));
    return section;
  }

  function postcardImage(grade) {
    return image("postcards/postcard-" + grade + ".webp");
  }

  function collectionTabs(active) {
    const tabs = make("nav", undefined, "ops-collection-tabs");
    const cards = button(t("postcards"), () => go("album"));
    const recipes = button(t("recipes"), () => go("recipes"));
    cards.setAttribute("aria-pressed", String(active === "album"));
    recipes.setAttribute("aria-pressed", String(active === "recipes"));
    tabs.append(cards, recipes);
    return tabs;
  }

  function showRecipes() {
    title.textContent = t("album");
    const collection = rewardBridge.recipes();
    const {chains, total, complete, claimed} = collection;
    displayedRecipes = JSON.stringify(collection);
    const list = make("div", undefined, "ops-recipe-list");
    const number = new Intl.NumberFormat(language.locale);
    for (const { size, label, icon, grades } of chains) {
      const row = make("article", undefined, "ops-card ops-recipe-card");
      const count = make("bdi", number.format(grades.length) + "/" + number.format(size));
      count.dataset.recipeCount = label;
      const badgeList = make("ul", undefined, "ops-recipe-grades");
      for (let grade = 1; grade <= size; grade++) {
        const found = grades.includes(grade);
        const badge = make("li", number.format(grade));
        badge.dataset.discovered = String(found);
        badge.setAttribute("aria-label", t(found ? "recipeFound" : "recipeUnfound", {count: grade}));
        badgeList.append(badge);
      }
      row.append(image(icon), make("h2", t(label)), count, badgeList);
      list.append(row);
    }
    const reward = collectionReward({kind: "recipe", title: t("recipeReward"),
      lockedMessage: t("recipeRewardLocked", {count: total}), ready: complete, claimed,
      attempt: () => rewardBridge.awardRecipes(energyHooks)});
    content.append(collectionTabs("recipes"), list, reward, button(t("activities"), () => go("home")));
  }

  function showAlbum() {
    title.textContent = t("album");
    const album = rewardBridge.album();
    const {grades: discovered, claimed} = album;
    displayedPostcards = albumProgress(album);
    const total = postcardNames.length;
    const number = new Intl.NumberFormat(language.locale);
    const summary = make("div", undefined, "ops-album-progress");
    const bar = make("progress");
    bar.value = discovered.size;
    bar.max = total;
    bar.setAttribute("aria-label", t("postcards"));
    const count = make("bdi", number.format(discovered.size) + "/" + number.format(total));
    count.dataset.albumProgress = "";
    summary.append(bar, count);
    const grid = make("ul", undefined, "ops-album-grid");
    postcardNames.forEach((label, index) => {
      const grade = index + 1;
      const unlocked = discovered.has(grade);
      const slot = make("li");
      const tile = button("", () => {
        selectedPostcard = grade;
        go("postcard");
      }, "ops-album-tile");
      tile.disabled = !unlocked;
      tile.dataset.postcard = String(grade);
      tile.append(unlocked ? postcardImage(grade) : image("album-frame.webp"), make("span", t(label)));
      if (!unlocked) tile.setAttribute("aria-label", t(label) + " · " + t("postcardLocked"));
      slot.append(tile);
      grid.append(slot);
    });
    const reward = collectionReward({kind: "album", title: t("albumReward"),
      lockedMessage: t("albumRewardLocked"), ready: discovered.size === total, claimed,
      attempt: () => rewardBridge.awardAlbum(energyHooks)});
    content.append(collectionTabs("album"), summary, grid, reward, button(t("activities"), () => go("home")));
  }

  function showPostcard() {
    if (!rewardBridge.album().grades.has(selectedPostcard)) return showAlbum();
    const name = t(postcardNames[selectedPostcard - 1]);
    title.textContent = name;
    const artwork = postcardImage(selectedPostcard);
    artwork.alt = name;
    artwork.className = "ops-album-full";
    content.append(artwork, button(t("postcards"), () => go("album")));
  }

  function showRank() {
    title.textContent = t("weeklyOrders");
    // Fresh board every session (per page load), stable while the panel stays open.
    const seed = window.__opsRankSeed || (window.__opsRankSeed = Math.floor(Math.random() * 997) + 1);
    const field = [["PK", "Ayesha"], ["NG", "Tunde"], ["IN", "Sana"], ["NG", "Ngozi"],
      ["PK", "Imran"], ["KE", "Wanjiru"], ["IN", "Rohit"], ["NG", "Chidi"],
      ["BD", "Farhana"], ["TZ", "Amani"]];
    const board = make("div", undefined, "ops-rank-list");
    let base = 4600 + seed * 3;
    field.forEach(([code, name], index) => {
      base -= 120 + ((index * 53 + seed * 29) % 210);
      const row = make("div", undefined, "ops-rank-row" + (index < 3 ? " ops-rank-top" + (index + 1) : ""));
      const badge = flagIcon(code);
      badge.className = "ops-rank-flag";
      const nameCell = make("span", undefined, "ops-rank-namecell");
      nameCell.append(make("span", name, "ops-rank-name"));
      if (index < 3) {
        const chest = image(["rank-chest-gem.webp", "rank-chest-gold.webp", "rank-chest-silver.webp"][index]);
        chest.className = "ops-rank-chest";
        nameCell.append(chest);
      }
      row.append(make("bdi", String(index + 1), "ops-rank-no"), badge, nameCell,
        make("bdi", new Intl.NumberFormat(language.locale).format(base), "ops-rank-score"));
      board.append(row);
    });
    const me = 1500 + seed * 2;
    const mine = make("div", undefined, "ops-rank-row ops-rank-me ops-rank-pinned");
    // The flag control lives on the player's own flag badge, not on a separate row.
    const pickFlag = button("", () => {
      chosen = copy.countryCodes.includes(persistedCountry) ? persistedCountry : null;
      go("flags");
    }, "ops-rank-flagbtn");
    const myBadge = flagIcon(persistedCountry);
    myBadge.className = "ops-rank-flag";
    pickFlag.append(myBadge);
    // Without a saved country the neutral globe is shown alone with a small "+" cue: the
    // glossy red dot image used to stack on top of the globe inside a stretched pill.
    if (!copy.countryCodes.includes(persistedCountry)) pickFlag.dataset.unset = "true";
    pickFlag.setAttribute("aria-label", t("selectFlag"));
    const myName = make("span", undefined, "ops-rank-namecell");
    myName.append(make("span", t("you"), "ops-rank-name"));
    mine.append(make("bdi", "12", "ops-rank-no"), pickFlag, myName,
      make("bdi", new Intl.NumberFormat(language.locale).format(me), "ops-rank-score"));
    // The pinned row lives on the dialog, not inside the scrolling content: inside the
    // content it was clipped by the list box and could scroll away.
    content.append(board, button(t("activities"), () => go("home")));
    panel.append(mine);
  }
  function showFlags() {
    title.textContent = t("selectFlag");
    const flags = make("div", undefined, "ops-flags");
    const confirm = button(t("confirm"), () => {
      if (!chosen || !writePreference(countryKey, chosen)) return;
      persistedCountry = chosen;
      go("rank");
    });
    confirm.disabled = !chosen;
    for (const code of copy.countryCodes) {
      const option = button("", () => {
        chosen = code;
        confirm.disabled = false;
        for (const node of flags.children) node.setAttribute("aria-pressed", String(node === option));
      });
      option.append(flagIcon(code), make("span", copy.countryName(language.locale,code)));
      option.setAttribute("aria-pressed", String(chosen === code));
      flags.append(option);
    }
    content.append(flags, confirm);
  }
  const constructionLabels = ["house", "fountain", "patioSet", "fence", "garden"];

  // Weekly courtyard goal: 3 courtyard stages, progress = min(upgrades made this natural week, 3).
  // Its reward is a limited decoration (no energy) kept as its own receipt in the save.
  function claimDecoration(trigger) {
    if (rewardBusy || rewardNeedsReload || !rewardBridge?.awardCourtyardGoal) return;
    trigger.disabled = true;
    let result;
    try {
      result = rewardBridge.awardCourtyardGoal();
    } catch {
      result = "reload";
    }
    rewardNeedsReload = saveConflict || result === "reload";
    close.disabled = rewardNeedsReload;
    rewardMessages.set("courtyard-decoration", rewardNeedsReload ? "rewardReload" : null);
    render();
    if (rewardNeedsReload) content.querySelector("[data-reload-reward]")?.focus();
  }

  function courtyardGoalSection(number) {
    const goal = rewardBridge?.courtyardGoal?.() ??
      // Without the save bridge there is no weekly baseline, so the lifetime count must not be shown as progress.
      {progress: 0, target: 3, claimed: false, state: "locked"};
    const section = make("section", undefined, "ops-card ops-courtyard-goal");
    section.dataset.courtyardGoal = goal.state;
    const meter = make("progress");
    meter.max = goal.target;
    meter.value = goal.progress;
    meter.setAttribute("aria-label", t("courtyardStages"));
    const count = make("bdi", number.format(goal.progress) + "/" + number.format(goal.target));
    count.dataset.goalProgress = "";
    const row = make("div", undefined, "ops-goal-progress");
    row.append(meter, count);
    const stages = make("ul", undefined, "ops-goal-stages");
    for (let stage = 1; stage <= goal.target; stage++) {
      const item = make("li", number.format(stage));
      item.dataset.reached = String(goal.progress >= stage);
      stages.append(item);
    }
    section.append(make("h2", t("courtyardGoal")), row, stages);

    const reward = make("section", undefined, "ops-card ops-decoration");
    reward.dataset.decorationReward = goal.state;
    const stateText = {locked: "goalLocked", available: "goalReady", claimed: "claimed"}[goal.state];
    const detail = {locked: "limitedDecorationLocked", available: "limitedDecorationReady",
      claimed: "limitedDecorationClaimed"}[goal.state];
    const badge = image("weekly-trophy.webp");
    reward.append(badge, make("h2", t("limitedDecoration")), make("p", t(detail)));
    const claim = button(t(stateText), () => claimDecoration(claim));
    claim.dataset.decorationClaim = goal.state;
    claim.disabled = goal.state !== "available" || rewardBusy || rewardNeedsReload || !rewardBridge?.awardCourtyardGoal;
    reward.append(claim);
    appendRewardFeedback(reward, rewardMessages.get("courtyard-decoration"));
    return [section, reward];
  }

  function showProjects() {
    title.textContent = t("courtyardProjects");
    const state = rewardBridge?.projects?.();
    const areas = state?.regions ?? [];
    const active = areas.find(region => region.id === selectedProjectZone) ??
      areas.find(region => region.id === state?.current) ?? areas[0];
    const number = new Intl.NumberFormat(language.locale);
    content.append(...courtyardGoalSection(number));
    if (active) {
      if (areas.length > 1) {
        const regions = make("div", undefined, "ops-project-regions");
        for (const item of areas) {
          const tab = button(t("projectRegion", {count: number.format(item.number)}), () => {
            selectedProjectZone = item.id;
            render();
          });
          tab.setAttribute("aria-pressed", String(item.id === active.id));
          tab.dataset.projectRegion = String(item.number);
          regions.append(tab);
        }
        content.append(regions);
      }
      const projectList = make("div", undefined, "ops-project-list");
      active.buildings.forEach(({stage, total, cost}, index) => {

        const label = constructionLabels[index];
        const tile = make("article", undefined, "ops-card ops-project-tile");
        tile.dataset.project = label;
        const stageLabel = make("p", number.format(stage) + "/" + number.format(total));
        stageLabel.dataset.projectStage = "";
        // No price here: costs belong to the in-game construction screen, not to this activity.
        tile.append(image("project-" + label + ".webp"), make("h2", t(label)), stageLabel);
        if (cost === null) tile.dataset.projectDone = "";
        projectList.append(tile);
      });
      const reward = collectionReward({kind: "renovation", title: t("renovationReward"),
        lockedMessage: t("renovationLocked"), icon: "weekly-trophy.webp",
        ready: active.complete, claimed: active.claimed,
        attempt: () => rewardBridge.awardRenovation(active.id, energyHooks)});
      content.append(projectList, reward);
    } else {
      const latest = save();
      if (latest) content.append(make("p", t("progress") + " · " + number.format(latest.upgrades), "ops-message"));
    }
    content.append(button(t("activities"), () => go("home")));
  }

  const returnItems = {
    Coffee: {text: "coffee", icon: "recipe-coffee.webp"},
    Cake: {text: "pastry", icon: "recipe-pastry.webp"},
    Soda: {text: "soda", icon: "recipe-soda.webp"},
    Candy: {text: "candy", icon: "activity-cup.webp"},
  };

  function showReturnGift() {
    const gift = rewardBridge.returnGift();
    if (!gift) {
      view = "home";
      return showHome();
    }
    title.textContent = t("welcomeBack");
    const section = make("section", undefined, "ops-card");
    section.dataset.returnReward = gift.claimed ? "claimed" : "available";
    section.append(image(gift.claimed ? "gift-open.webp" : "gift-closed.webp"),
      make("h2", t("energyGift")), make("p", t("giftAmount", {count: rewardAmount})));
    if (canAwardEnergy) {
      const waiting = !gift.claimed && !rewardBridge.hasSaved;
      const claim = button(t(gift.claimed ? "claimed" : waiting ? "checking" : "claim"), () =>
        collectEnergy(claim, "return-energy", () => rewardBridge.awardReturn(energyHooks)));
      const message = rewardMessages.get("return-energy");
      claim.disabled = gift.claimed || waiting || rewardBusy || rewardNeedsReload;
      if (waiting) claim.dataset.nativeSaveNeeded = "";
      section.append(claim);
      appendRewardFeedback(section, message || (waiting ? "rewardNeedsSave" : null));
    }
    content.append(section);
    if (gift.order.length) {
      const first = returnItems[gift.order[0].type];
      const names = gift.order.map(item => t("returnOrderItem", {
        name: t(returnItems[item.type].text), level: new Intl.NumberFormat(language.locale).format(item.grade),
      }));
      const list = new Intl.ListFormat(language.locale).format(names);
      const order = card(first.icon, t("pendingOrder"), null, list);
      order.dataset.returnOrder = "";
      content.append(order);
    }
    content.append(leaveActivityButton(gift.order.length ? "continueOrder" : "returnToGame"));
  }

  const festivalThemes = Object.freeze({
    coffee: {title: "weeklyCoffeeFest", objective: "completeCoffeeOrders", icon: "recipe-coffee.webp"},
    tea: {title: "weeklyTeaWeek", objective: "completeTreatOrders", icon: "recipe-pastry.webp"},
    market: {title: "weeklyCourtyardMarket", objective: "completeMarketOrders", icon: "project-garden.webp"},
  });

  function playFestivalBadge(start, points, scales, options) {
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const badge = content.querySelector('[data-festival-tier="' + start + "-" + points + '"] img');
    const animation = badge?.animate?.(scales.map(scale => ({transform:"scale(" + scale + ")"})),
      {id:festivalBadgeMotion, ...options});
    if (!animation) return;
    activeFestivalBadges.add(animation);
    const remove = () => activeFestivalBadges.delete(animation);
    animation.finished.then(remove, remove);
  }

  function festivalTiers(event) {
    const tiers = make("div", undefined, "ops-festival-tiers");
    for (const {points, eligible, claimed} of event.tiers) {
      const caption = new Intl.NumberFormat(language.locale).format(points);
      const tile = button("", () => {
        if (!rewardBridge.weekly.claim(event.start, points)) return;
        render();
        playFestivalBadge(event.start, points, [.88, 1.16, 1], {duration:420});
      });
      tile.disabled = !eligible || claimed;
      tile.dataset.festivalTier = event.start + "-" + points;
      tile.dataset.festivalTierState = claimed ? "claimed" : eligible ? "available" : "locked";
      tile.setAttribute("aria-label", t(claimed ? "festivalEarned" : eligible ? "festivalClaim" : "festivalLocked",
        {count: caption}));
      tile.append(image("weekly-trophy.webp"), make("bdi", caption));
      if (claimed) tile.append(make("span", t("claimed")));
      tiers.append(tile);
    }
    return tiers;
  }

  function showFestival() {
    const summary = rewardBridge.weekly.summary();
    const theme = festivalThemes[summary.current.theme];
    title.textContent = t(theme.title);
    displayedFestival = JSON.stringify(summary);
    const fmt = new Intl.NumberFormat(language.locale);
    const hours = new Intl.NumberFormat(language.locale, {style: "unit", unit: "hour", unitDisplay: "short"});
    const header = card(theme.icon, t(theme.objective), null,
      t("endsIn", {duration: hours.format(summary.hoursLeft)}));
    const progress = make("div", undefined, "ops-album-progress");
    const bar = make("progress");
    bar.max = summary.current.tiers.at(-1).points;
    bar.value = summary.current.points;
    bar.setAttribute("aria-label", t("progress"));
    const count = make("bdi", fmt.format(bar.value) + "/" + fmt.format(bar.max));
    bar.setAttribute("aria-valuetext", count.textContent);
    count.dataset.festivalPoints = "";
    progress.append(bar, count);
    content.append(header, progress, festivalTiers(summary.current));
    if (summary.previous) {
      const previous = make("section", undefined, "ops-task-list");
      previous.dataset.festivalPrevious = "";
      const previousTitle = t(festivalThemes[summary.previous.theme].title);
      previous.append(make("h2", t("festivalPrevious") + " · " + previousTitle), festivalTiers(summary.previous));
      content.append(previous);
    }
    content.append(leaveActivityButton("viewOrders"));
  }
  function refreshFestivalProgress(animate = true) {
    const summary = rewardBridge.weekly.summary();
    if (JSON.stringify(summary) === displayedFestival) return;
    const previous = JSON.parse(displayedFestival || "null")?.current;
    render();
    const current = summary.current;
    if (!animate || !previous || previous.start !== current.start || previous.points >= current.points ||
        document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const {points, eligible, claimed} of current.tiers) {
      if (previous.points < points && eligible && !claimed) {
        playFestivalBadge(current.start, points, [1, 1.12, 1], {duration:760, iterations:2, easing:"ease-in-out"});
      }
    }
    const bar = content.querySelector("progress");
    const start = performance.now();
    let animationFrame;
    finishFestivalProgress = () => {
      window.cancelAnimationFrame(animationFrame);
      bar.value = current.points;
      finishFestivalProgress = undefined;
    };
    bar.value = previous.points;
    function fill(now) {
      const elapsed = Math.min(1, Math.max(0, now - start) / 360);
      if (elapsed >= 1) {
        finishFestivalProgress();
        return;
      }
      const eased = 1 - (1 - elapsed) ** 3;
      bar.value = previous.points + (current.points - previous.points) * eased;
      animationFrame = window.requestAnimationFrame(fill);
    }
    animationFrame = window.requestAnimationFrame(fill);
  }

  function showGift() {
    title.textContent = t("onlineGift");
    const gift = make("section", undefined, "ops-gift-hero");
    gift.append(image("gift-closed.webp"), make("h2", t("giftAmount", {count: 20})));
    content.append(gift);
    content.append(button(t("activities"), () => go("home")));
  }

  // One availability rule for rank, gift, album and ad (see online-service.js):
  // offline -> offline hint; online but the same-origin probe fails -> neutral "feature preparing".
  const gatedViews = {rank: "rank", flags: "rank", gift: "gift", album: "album", postcard: "album", recipes: "album"};
  const gateTitles = {rank: "weeklyOrders", flags: "weeklyOrders", gift: "onlineGift",
    album: "album", postcard: "album", recipes: "album"};
  function onlineStatus(kind) {
    const service = window.MergeTownOnline;
    if (!service) return navigator.onLine === false ? "offline" : "preparing";
    const known = service.peek();
    if (known) return known;
    service.status(kind).then(() => {
      if (panel.open && (gatedViews[view] === kind)) render();
    });
    return "checking";
  }
  function showOnlineGate(status) {
    title.textContent = t(gateTitles[view]);
    const notice = make("section", undefined, "ops-card ops-online-notice");
    notice.dataset.onlineStatus = status;
    notice.setAttribute("role", "status");
    notice.append(make("h2", t(status === "offline" ? "offline" : status === "checking" ? "checking" : "featurePreparing")));
    if (status === "offline") notice.append(make("p", t("offlineHint")));
    content.append(notice, button(t("activities"), () => go("home")));
  }
  // The ad entry lives in the game; the activity panel only reports whether ads can be offered.
  function adStatusRow() {
    const row = make("div", undefined, "ops-ad-status");
    row.hidden = true;
    const apply = status => {
      row.dataset.adStatus = status;
      root.dataset.adStatus = status;
      if (status === "ready") { row.hidden = true; return; }
      row.replaceChildren(make("span", t(status === "offline" ? "offlineHint" : "featurePreparing")));
      row.hidden = false;
    };
    const service = window.MergeTownOnline;
    if (!service) apply(navigator.onLine === false ? "offline" : "preparing");
    else service.status("ad").then(status => { if (row.isConnected) apply(status); });
    return row;
  }
  const views = { home: showHome, rank: showRank, flags: showFlags, gift: showGift, projects: showProjects, album: showAlbum, postcard: showPostcard, recipes: showRecipes, returnGift: showReturnGift, festival: showFestival };
  function calendarKey() {
    if (view === "festival") return Math.floor(Date.now() / 3600000);
    if (view === "projects") return rewardBridge?.courtyardGoal?.().week ?? null;
    if (view !== "home") return null;
    const day = daily ? dailyLibrary.dayKey() : "";
    const week = rewardBridge?.weekly ? window.MergeTownWeeklyFestival.weekStart(Date.now() / 1000) : "";
    return day + "/" + week;
  }
  function refreshCalendar() {
    if (panel.open && !document.hidden && calendarKey() !== displayedCalendar) render();
  }
  function render() {
    displayedCalendar = calendarKey();
    panel.dataset.opsView = view;
    root.lang = language.locale;
    root.dir = copy.direction(language.locale);
    refreshActivityEntry();
    close.setAttribute("aria-label", t("close"));
    clearProgressMotion();
    content.replaceChildren();
    if (saveConflict) {
      title.textContent = t("activities");
      appendRewardFeedback(content, "saveConflict");
      content.scrollTop = 0;
      return;
    }
    panel.querySelectorAll(".ops-rank-pinned").forEach(node => node.remove());
    const gate = gatedViews[view] ? onlineStatus(gatedViews[view]) : "ready";
    if (gate === "ready") views[view]();
    else showOnlineGate(gate);
    if (rewardNeedsReload && !content.querySelector("[data-reload-reward]")) {
      const recovery = make("section");
      appendRewardFeedback(recovery, "rewardReload");
      content.prepend(recovery);
      content.scrollTop = 0;
    }
  }
  function leaveActivityButton(label) {
    const exit = button(t(label), () => {
      if (!close.disabled) panel.close();
    });
    exit.disabled = close.disabled;
    return exit;
  }
  // Native anchor math: UI Main Canvas scales by width against a 1080x1920 reference.
  // Back Button (level1::962) sits at anchored (-120, 200) with a 160x160 rect, so the
  // activity cup reuses the same column, size and one row above it.
  const ENTRY_LAYOUT = {referenceWidth:1080, size:160, rightInset:120, bottomOffset:376};
  function positionEntry() {
    const canvas = document.getElementById("canvas");
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    const scale = box.width / ENTRY_LAYOUT.referenceWidth;
    const size = ENTRY_LAYOUT.size * scale;
    const centerX = box.left + box.width - ENTRY_LAYOUT.rightInset * scale;
    const centerY = box.top + box.height - ENTRY_LAYOUT.bottomOffset * scale;
    entry.style.left = (centerX - size / 2) + "px";
    entry.style.top = (centerY - size / 2) + "px";
    entry.style.width = size + "px";
    entry.style.height = size + "px";
    entry.style.right = "auto";
    entry.style.bottom = "auto";
  }
  const nativeUi = exports?.merge_home_visible instanceof WebAssembly.Global;
  function refreshEntryVisibility() {
    positionEntry();
    const blocked = ["merge_story_visible", "merge_settings_visible", "merge_construction_visible", "merge_zones_visible"]
      .some(key => exports?.[key]?.value === 1);
    const hidden = nativeUi ? !exports.merge_home_visible.value || blocked : !save()?.unlocked;
    if (entry.hidden !== hidden) {
      entry.hidden = hidden;
      refreshActivityEntry();
    }
  }
  function trackEntry() {
    refreshEntryVisibility();
    window.addEventListener("resize", positionEntry, {passive:true});
    let goalWeek = rewardBridge?.courtyardGoal?.().week;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      refreshEntryVisibility();
      // The courtyard goal restarts on a new natural week; refresh the entry cue when the week id changes.
      const week = rewardBridge?.courtyardGoal?.().week;
      if (week !== goalWeek) {
        goalWeek = week;
        refreshActivityEntry();
      }
    }, nativeUi ? 180 : 2000);
    window.addEventListener("pagehide", () => clearInterval(interval), {once:true});
  }
  function watchDailySave() {
    updateDaily();
    function refreshFromSave() {
      if (updateDaily() && panel.open && view === "home") {
        refreshDailyProgress();
      }
      refreshActivityEntry();
    }
    window.addEventListener("merge-town-save-committed", refreshFromSave);
    window.addEventListener("storage", event => {
      if (event.storageArea !== localStorage) return;
      const nativeChanged = event.key === nativeKey || event.key === null;
      const todayPrefix = dailyLibrary.storageJournalPrefix + dailyLibrary.dayKey() + ".";
      const tasksChanged = event.key?.startsWith(todayPrefix);
      if (!nativeChanged && !tasksChanged) return;
      if (panel.open && view === "home" && (tasksChanged || content.querySelector(".ops-task-reward"))) {
        refreshDailyProgress(false);
      }
      refreshActivityEntry();
    });
    window.addEventListener("pagehide", () => {
      updateDaily();
      clearProgressMotion();
      window.clearTimeout(dailyEntryTimer);
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) refreshActivityEntry();
    });
  }
  function tryUnlock() {
    syncHostLanguage();
    root.lang = language.locale;
    if (daily) watchDailySave();
    trackEntry();
  }
  const cup = image("activity-cup.webp");
  cup.className = "ops-entry-cup";
  entry.append(cup);
  entry.addEventListener("click", () => {
    opener = document.activeElement;
    go("home");
    panel.showModal();
    content.scrollTop = 0;
    calendarTimer = window.setInterval(refreshCalendar, 1000);
  });
  close.addEventListener("click", () => {
    if (view === "flags") go("rank");
    else if (view === "postcard") go("album");
    else panel.close();
  });
  panel.addEventListener("close", () => {
    window.clearInterval(calendarTimer);
    clearProgressMotion();
    if (opener instanceof HTMLElement) opener.focus({preventScroll: true});
  });
  panel.addEventListener("cancel", event => {
    if (close.disabled) {
      event.preventDefault();
    } else if (view === "flags" || view === "postcard") {
      event.preventDefault();
      go(view === "flags" ? "rank" : "album");
    }
  });
  function showSaveConflict() {
    if (saveConflict) return;
    saveConflict = true;
    rewardNeedsReload = true;
    close.disabled = true;
    render();
    if (!panel.open) panel.showModal();
    content.querySelector("[data-reload-reward]")?.focus();
  }
  window.addEventListener("merge-town-save-conflict", showSaveConflict);
  if (rewardBridge?.saveConflicted) showSaveConflict();
  localeChoice.value = language.locale;
  localeChoice.addEventListener("change", () => {
    if (hostLanguageManaged) return;
    language.applyPreference(localeChoice.value);
    writePreference(languageKey, language.locale);
    window.dispatchEvent(new CustomEvent("merge-town-language-changed", {detail:{locale:language.locale,source:"manual",hostManaged:false}}));
  });
  window.addEventListener("merge-town-language-changed", ({detail}) => {
    if (document.hidden || rewardBusy || !detail || !copy.normalizeLocale(detail.locale)) return;
    if (detail.source === "host" && detail.hostManaged) {
      if (!hostLanguageManaged) language = copy.createLanguageState({ahaManaged:true});
      hostLanguageManaged = true;
      language.syncHost({status:"available",locale:detail.locale});
      localeChoice.hidden = true;
      localeChoice.disabled = true;
    } else if (detail.source === "manual" && !hostLanguageManaged) {
      language.applyPreference(detail.locale);
    } else return;
    localeChoice.value = language.locale;
    if (panel.open) {
      const scroll = content.scrollTop;
      render();
      content.scrollTop = scroll;
    } else {
      root.lang = language.locale;
      root.dir = copy.direction(language.locale);
      refreshActivityEntry();
    }
  });
  window.addEventListener("merge-town-save-committed", () => {
    if (panel.open && content.querySelector("[data-native-save-needed]")) {
      render();
      return;
    }
    if (panel.open && view === "album" &&
        albumProgress(rewardBridge.album()) !== displayedPostcards) render();
    if (panel.open && view === "recipes" && JSON.stringify(rewardBridge.recipes()) !== displayedRecipes) render();
    if (panel.open && view === "festival") refreshFestivalProgress();
  });
  window.addEventListener("storage", ({key, storageArea}) => {
    if (!panel.open || view !== "festival" || storageArea !== localStorage) return;
    if (key === nativeKey || key === null || window.MergeTownWeeklyFestival.isReceiptStorageKey(key)) {
      refreshFestivalProgress(false);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearFlight();
      clearProgressMotion();
    } else if (panel.open && syncHostLanguage()) {
      const scroll = content.scrollTop;
      render();
      if (rewardNeedsReload) content.querySelector("[data-reload-reward]")?.focus();
      else content.scrollTop = scroll;
    } else {
      refreshCalendar();
    }
    refreshActivityEntry();
  });
  for (const event of ["online", "offline"]) window.addEventListener(event, () => {
    if (panel.open && (gatedViews[view] || view === "home")) render();
  });
  const loading = document.getElementById("webgl-loading");
  if (loading.style.display === "none") {
    tryUnlock();
  } else {
    const observer = new MutationObserver(() => {
      if (loading.style.display !== "none") return;
      observer.disconnect();
      tryUnlock();
    });
    observer.observe(loading, { attributes: true, attributeFilter: ["style"] });
  }
})();

