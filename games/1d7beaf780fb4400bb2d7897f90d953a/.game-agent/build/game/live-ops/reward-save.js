(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.MergeTownRewardSave = api;
    let scheduled = false;
    let queueDrop = null;
    root.mergeTownSaveBridge = api.create(root.localStorage, drop => {
      if (drop) queueDrop = drop;
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        const detail = queueDrop;
        queueDrop = null;
        root.dispatchEvent(new CustomEvent("merge-town-save-committed", {detail}));
      });
    }, () => {
      const exports = root.unityInstance?.Module?.asm;
      return ["coffee", "cake", "soda"].map(type => exports?.["merge_ops_recipe_" + type]?.value);
    }, {construction: root.MergeTownConstruction, weeklyFactory: root.MergeTownWeeklyFestival,
      onConflict: () => queueMicrotask(() => root.dispatchEvent(new Event("merge-town-save-conflict"))),
      readOrderTotal: () => root.unityInstance?.Module?.asm?.merge_ops_order_total?.value});
  }
})(globalThis, () => {
  "use strict";

  const saveKey = "build_20260817_140310_save";
  const marker = "mergeTownDailyTaskReceipt";
  const amount = 15;
  const recipesMarker = "mergeTownRecipeDiscoveries";
  const collectionMarkers = Object.freeze({
    album: "mergeTownPostcardAlbumReceipt",
    recipes: "mergeTownRecipeCollectionReceipt",
  });
  const returnMarker = "mergeTownReturnSupply";
  const renovationMarker = "mergeTownRenovationReceipt";
  // Limited courtyard decoration: a live-ops-only receipt. Unity has no field for it and it grants no energy.
  const courtyardGoalMarker = "mergeTownCourtyardGoalReceipt";
  const courtyardGoalDecoration = "courtyard-limited-1";
  const courtyardGoalTarget = 3;
  const weekPattern = /^\d{4}-W\d{2}$/;
  const storedMetadata = [marker, recipesMarker, returnMarker, renovationMarker, courtyardGoalMarker,
    ...Object.values(collectionMarkers)];
  const secondsPerDay = 86400;
  const returnDefaults = Object.freeze({after: 3 * secondsPerDay, cooldown: 7 * secondsPerDay, window: secondsPerDay});
  const returnTypes = ["Coffee", "Cake", "Soda", "Candy"];
  const postcardTotal = 7;
  const recipeChains = Object.freeze({
    Coffee: Object.freeze({ size: 12, label: "coffee", icon: "recipe-coffee.webp" }),
    Cake: Object.freeze({ size: 12, label: "pastry", icon: "recipe-pastry.webp" }),
    Soda: Object.freeze({ size: 5, label: "soda", icon: "recipe-soda.webp" }),
  });
  const recipeTypes = Object.keys(recipeChains);
  const requiredRecipeMasks = recipeTypes.map(type => (1 << recipeChains[type].size) - 1);
  const completeRecipes = masks => masks.every((mask, index) => mask === requiredRecipeMasks[index]);
  const isDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

  function parse(raw) {
    try {
      const save = JSON.parse(raw);
      return save && Array.isArray(save.containers) ? save : null;
    } catch {
      return null;
    }
  }

  function dayOf(save) {
    const receipt = save?.[marker];
    return isDay(receipt?.day) && receipt?.amount === amount ? receipt.day : null;
  }

  function savedEnergy(save) {
    const row = save?.containers.find(entry => entry.key === "Resources");
    try {
      const value = JSON.parse(row?.json).Energy;
      return Number.isSafeInteger(value) && value >= 0 ? value : null;
    } catch {
      return null;
    }
  }

  function boardCells(save) {
    try {
      const row = save?.containers.find(entry => entry.key === "MergeGrid");
      const cells = JSON.parse(row?.json)?.Cells;
      return Array.isArray(cells) ? cells : [];
    } catch {
      return [];
    }
  }

  function albumGrades(save) {
    return new Set(boardCells(save).filter(cell => cell?.TypeId === "Placeholders" &&
      cell.IsLocked === false && Number.isInteger(cell.Grade) &&
      cell.Grade >= 1 && cell.Grade <= postcardTotal).map(cell => cell.Grade));
  }

  function positiveSeconds(value) {
    return Number.isSafeInteger(value) && value > 0;
  }

  function returnClaimedAt(save) {
    const receipt = save?.[returnMarker]?.claim;
    return receipt?.version === 1 && receipt.amount === amount && positiveSeconds(receipt.at) ? receipt.at : null;
  }

  function zoneOf(save) {
    try {
      return JSON.parse(save?.containers.find(row => row.key === "Zone")?.json)?.CurrentZoneId;
    } catch {
      return null;
    }
  }

  function spawnerQueue(save) {
    try {
      const row = save?.containers.find(entry => entry.key === "SpawnerQueue");
      const entries = JSON.parse(row?.json)?.Entries;
      return Array.isArray(entries) ? entries : null;
    } catch {
      return null;
    }
  }

  function committedQueueDrop(before, after) {
    const queue = spawnerQueue(before);
    const remaining = spawnerQueue(after);
    if (!queue || !remaining || queue.length !== remaining.length + 1) return null;
    const zone = zoneOf(before);
    if (!zone || zone !== zoneOf(after)) return null;
    const sameItem = (a, b) => a?.TypeId === b?.TypeId && a?.Grade === b?.Grade;
    const item = queue.at(-1);
    if (!item?.TypeId || !Number.isInteger(item.Grade) ||
        !remaining.every((entry, index) => sameItem(entry, queue[index]))) return null;
    const empty = new Set(boardCells(before).filter(cell => cell?.TypeId === null &&
      !cell.IsLocked && !cell.IsHalfLocked).map(cell => `${cell.X},${cell.Y}`));
    const targets = boardCells(after).filter(cell => sameItem(item, cell) &&
      !cell.IsLocked && !cell.IsHalfLocked && empty.has(`${cell.X},${cell.Y}`));
    if (targets.length !== 1) return null;
    const [{X: x, Y: y}] = targets;
    if (!Number.isInteger(x) || x < 0 || x > 6 || !Number.isInteger(y) || y < 0 || y > 8) return null;
    return {type: item.TypeId, grade: item.Grade, x, y};
  }

  function buildingSteps(save) {
    try {
      const row = save?.containers.find(entry => entry.key === "Building");
      const buildings = JSON.parse(row?.json)?.Buildings;
      if (Array.isArray(buildings)) {
        return new Map(buildings.filter(entry => typeof entry?.BuildingId === "string" &&
          Number.isInteger(entry.UpgradeStep) && entry.UpgradeStep >= 0 && entry.UpgradeStep <= 3)
          .map(entry => [entry.BuildingId, entry.UpgradeStep]));
      }
    } catch {}
    return new Map();
  }

  // Lifetime courtyard upgrades: sum of (UpgradeStep - 1) over every zone's buildings. Steps only grow, so the
  // difference between two snapshots is the number of upgrades made in between. Zone switches change nothing.
  function courtyardUpgrades(save) {
    try {
      const buildings = JSON.parse(save?.containers.find(entry => entry.key === "Building")?.json)?.Buildings;
      if (!Array.isArray(buildings)) return 0;
      return buildings.filter(entry => typeof entry?.BuildingId === "string" &&
        /_building_\d+$/.test(entry.BuildingId) && Number.isInteger(entry.UpgradeStep))
        .reduce((sum, entry) => sum + Math.max(0, entry.UpgradeStep - 1), 0);
    } catch {
      return 0;
    }
  }

  // Natural week: Monday 00:00 UTC (the same boundary as MergeTownWeeklyFestival.weekStart), in epoch seconds.
  function weekStart(seconds) {
    const days = Math.floor(seconds / 86400);
    return (days - ((days + 3) % 7)) * 86400;
  }

  // ISO-8601 week id of the week containing `seconds`, e.g. "2026-W34". Ids sort chronologically as strings.
  function weekId(seconds) {
    const thursday = weekStart(seconds) + 3 * 86400;
    const year = new Date(thursday * 1000).getUTCFullYear();
    const dayOfYear = (thursday - Date.UTC(year, 0, 1) / 1000) / 86400;
    return year + "-W" + String(Math.floor(dayOfYear / 7) + 1).padStart(2, "0");
  }

  // Receipt: {version: 2, week, baseline, decoration, claimed}. `baseline` is the lifetime upgrade count at the
  // start of `week`; progress = upgrades - baseline. A version 1 receipt has no week and counts as an older week.
  function courtyardReceipt(record) {
    if (record?.version === 2 && record.decoration === courtyardGoalDecoration && weekPattern.test(record.week) &&
        Number.isSafeInteger(record.baseline) && record.baseline >= 0 && typeof record.claimed === "boolean") {
      return {week: record.week, baseline: record.baseline, claimed: record.claimed};
    }
    if (record?.version === 1 && record.decoration === courtyardGoalDecoration) {
      return {week: null, baseline: 0, claimed: true};
    }
    return null;
  }

  function courtyardRecord(receipt) {
    return {version: 2, week: receipt.week, baseline: receipt.baseline, decoration: courtyardGoalDecoration,
      claimed: receipt.claimed};
  }

  // A receipt from an earlier week (or a legacy one) is stale. A receipt from a later week means the device clock
  // moved backwards; it stays in force so the claim cannot be repeated.
  function currentCourtyardReceipt(receipt, week) {
    return receipt && receipt.week !== null && receipt.week >= week ? receipt : null;
  }

  // Receipt to persist with a native save. A new week starts from the previous snapshot, so the upgrade that
  // triggers the first save of the week counts. Without a current receipt and without an upgrade nothing is
  // written; the progress is 0 anyway. A baseline above the lifetime total (rolled-back save) is clamped.
  function nextCourtyardReceipt(receipt, previous, save, week) {
    const total = courtyardUpgrades(save);
    const active = currentCourtyardReceipt(receipt, week);
    if (active) return active.baseline <= total ? active : {...active, baseline: total};
    const before = previous ? courtyardUpgrades(previous) : 0;
    return before >= total ? null : {week, baseline: before, claimed: false};
  }

  function courtyardProgress(save, week) {
    const total = courtyardUpgrades(save);
    const active = currentCourtyardReceipt(rewardReceipts(save).courtyardGoal, week);
    const baseline = active ? Math.min(active.baseline, total) : total;
    return {week: active?.week ?? week, baseline, claimed: active?.claimed ?? false,
      upgrades: total - baseline};
  }

  function zoneProjects(region, steps) {
    const buildings = region.costs.map((prices, index) => {
      const stage = steps.get(region.id + "_building_" + (index + 1)) ?? 0;
      return {stage, total: prices.length, cost: prices[stage] ?? null};
    });
    return {buildings, complete: buildings.every(item => item.stage === item.total)};
  }

  function pendingOrders(save) {
    try {
      const zone = zoneOf(save);
      if (typeof zone !== "string" || !zone) return [];
      const orders = JSON.parse(save.containers.find(row => row.key === "Tasks_" + zone)?.json)?.ClientOrders;
      return Array.isArray(orders) ? orders : [];
    } catch {
      return [];
    }
  }

  function orderSummary(order) {
    if (typeof order?.TaskId !== "string" || !order.TaskId.length || order.TaskId.length > 180 ||
        !Array.isArray(order.Items)) return null;
    const items = order.Items.filter(item => returnTypes.includes(item?.TypeId) &&
      Number.isInteger(item.Grade) && item.Grade >= 1 && item.Grade <= 12)
      .map(item => ({type: item.TypeId, grade: item.Grade}));
    return {id: order.TaskId, items: items.length === order.Items.length ? items : []};
  }

  function returnOffer(save, current, policy) {
    const offer = save?.[returnMarker]?.offer;
    if (positiveSeconds(offer?.at) && offer.at <= current && current - offer.at < policy.window &&
        (offer.orderId === null || (typeof offer.orderId === "string" &&
          offer.orderId.length > 0 && offer.orderId.length <= 180))) {
      return {at: offer.at, orderId: offer.orderId};
    }
    return null;
  }

  function createReturnOffer(save, current, policy) {
    const existing = returnOffer(save, current, policy);
    if (existing) return existing;
    const last = save?.lastSavedUnix;
    const previousClaim = returnClaimedAt(save);
    if (!positiveSeconds(last) || current - last < policy.after ||
        (previousClaim && current - previousClaim < policy.cooldown)) return null;
    const first = pendingOrders(save).map(orderSummary).find(Boolean);
    return {at: current, orderId: first?.id ?? null};
  }

  function rewardReceipts(save) {
    const record = save?.[renovationMarker];
    const renovation = record?.version === 1 && record.amount === amount &&
      Number.isInteger(record.regions) && record.regions >= 0 && record.regions <= 7 ? record.regions : 0;
    const receipts = {day: dayOf(save), returnAt: returnClaimedAt(save), renovation,
      courtyardGoal: courtyardReceipt(save?.[courtyardGoalMarker])};
    for (const [kind, id] of Object.entries(collectionMarkers)) {
      const receipt = save?.[id];
      receipts[kind] = receipt?.version === 1 && receipt.amount === amount;
    }
    return receipts;
  }

  function sameCourtyardReceipt(left, right) {
    return left === right || (Boolean(left) && Boolean(right) && left.week === right.week &&
      left.baseline === right.baseline && left.claimed === right.claimed);
  }

  function sameReceipts(left, right) {
    return left.day === right.day && left.returnAt === right.returnAt &&
      left.renovation === right.renovation && sameCourtyardReceipt(left.courtyardGoal, right.courtyardGoal) &&
      Object.keys(collectionMarkers).every(kind => left[kind] === right[kind]);
  }

  function recipeMasks(save) {
    const result = recipeTypes.map(type => {
      const mask = save?.[recipesMarker]?.[type];
      return Number.isInteger(mask) && mask >= 0 && mask < (1 << recipeChains[type].size) ? mask : 0;
    });
    for (const cell of boardCells(save)) {
      const index = recipeTypes.indexOf(cell?.TypeId);
      if (index < 0 || cell.IsLocked !== false || cell.IsHalfLocked !== false) continue;
      const grade = cell.Grade;
      if (Number.isInteger(grade) && grade >= 1 && grade <= recipeChains[cell.TypeId].size) {
        result[index] |= 1 << (grade - 1);
      }
    }
    return result;
  }

  function create(storage, onCommit = () => {}, readNativeRecipes = () => [],
      {now = () => Math.floor(Date.now() / 1000), returnPolicy = returnDefaults, construction = [], weeklyFactory,
       readOrderTotal = () => undefined, onConflict = () => {}} = {}) {
    const readSave = () => parse(storage.getItem(saveKey));
    let currentRaw = storage.getItem(saveKey);
    const initial = parse(currentRaw);
    const weekly = weeklyFactory?.create({storage, readSave, now});
    const metadata = weekly ? [...storedMetadata, weeklyFactory.marker] : storedMetadata;
    const sessionOffer = createReturnOffer(initial, now(), returnPolicy);
    let knownReceipts = rewardReceipts(initial);
    let pending = null;
    let hasSaved = false;
    let nativeRead = false;
    let saveConflicted = false;

    function canWrite(current) {
      if (saveConflicted) return false;
      if (current === currentRaw) return true;
      saveConflicted = true;
      onConflict();
      return false;
    }

    function readGame(key) {
      const raw = storage.getItem(key);
      if (key !== saveKey) return raw;
      if (!nativeRead && !hasSaved && !saveConflicted) {
        nativeRead = true;
        currentRaw = raw;
        knownReceipts = rewardReceipts(parse(raw));
      }
      if (!raw || metadata.every(id => !raw.includes(id))) return raw;
      const save = parse(raw);
      if (!save) return raw;
      // Unity continues to receive its own save schema.
      for (const id of metadata) delete save[id];
      return JSON.stringify(save);
    }

    function writeGame(key, raw) {
      if (key !== saveKey) return storage.setItem(key, raw);
      const previous = storage.getItem(key);
      if (!canWrite(previous)) return;
      const existing = parse(previous);
      const persisted = rewardReceipts(existing);
      if (!sameReceipts(persisted, knownReceipts)) throw new Error("Reward save changed in another game instance.");
      const save = parse(raw);
      if (!save && (Object.values(persisted).some(Boolean) || pending)) throw new Error("Native save envelope unavailable.");
      if (pending && savedEnergy(save) !== pending.energy) {
        throw new Error("Native reward has not reached the saved energy balance.");
      }
      const receipts = pending?.receipts ?? persisted;
      const weeklyCommit = save ? weekly?.prepare(existing, save, readOrderTotal()) : null;
      let output = raw;
      let courtyard = null;
      if (save) {
        // Observe the previous snapshot too, so the first save preserves visible
        // recipes from an older game even if the player has since used the item.
        const prior = recipeMasks(existing);
        const observed = readNativeRecipes();
        const discovered = recipeMasks(save).map((mask, index) => {
          const seen = observed[index];
          const limit = 1 << recipeChains[recipeTypes[index]].size;
          const nativeMask = Number.isInteger(seen) && seen >= 0 && seen < limit ? seen : 0;
          return mask | prior[index] | nativeMask;
        });
        if (discovered.some(Boolean)) {
          save[recipesMarker] = Object.fromEntries(recipeTypes.map((type, index) => [type, discovered[index]]));
        }
        if (receipts.day) save[marker] = {day: receipts.day, amount};
        for (const [kind, id] of Object.entries(collectionMarkers)) {
          if (receipts[kind]) save[id] = {version: 1, amount};
        }
        if (receipts.renovation) {
          save[renovationMarker] = {version: 1, amount, regions: receipts.renovation};
        }
        // The week receipt follows the clock here: a stale one is replaced, or dropped when no upgrade happened.
        courtyard = nextCourtyardReceipt(receipts.courtyardGoal, existing, save, weekId(now()));
        if (courtyard) save[courtyardGoalMarker] = courtyardRecord(courtyard);
        const current = now();
        const offer = activeOffer(existing, current);
        if (offer || receipts.returnAt) {
          save[returnMarker] = {
            offer,
            claim: receipts.returnAt ? {version: 1, at: receipts.returnAt, amount} : null,
          };
        }
        const weeklyData = weekly ? (weeklyCommit ? weeklyCommit.data : existing?.[weeklyFactory.marker]) : null;
        if (weeklyData) save[weeklyFactory.marker] = weeklyData;
        if (Object.values({...receipts, courtyardGoal: courtyard}).some(Boolean) || save[recipesMarker] || offer ||
            weeklyData) output = JSON.stringify(save);
      }
      if (!canWrite(storage.getItem(key))) return;
      storage.setItem(key, output);
      currentRaw = output;
      hasSaved = true;
      weeklyCommit?.committed();
      knownReceipts = save ? {...receipts, courtyardGoal: courtyard} : receipts;
      if (pending) pending.written = true;
      onCommit(committedQueueDrop(existing, save));
    }

    function recipes() {
      const save = readSave();
      const masks = recipeMasks(save);
      const chains = masks.map((mask, index) => {
        const { size, label, icon } = recipeChains[recipeTypes[index]];
        const grades = Array.from({length: size}, (_, index) => index + 1)
          .filter(grade => mask & (1 << (grade - 1)));
        return { size, label, icon, grades };
      });
      const total = chains.reduce((count, chain) => count + chain.size, 0);
      return {chains, total, complete: completeRecipes(masks), claimed: rewardReceipts(save).recipes};
    }

    function claimedDay() {
      return dayOf(readSave());
    }

    function album() {
      const save = readSave();
      return {grades: albumGrades(save), claimed: rewardReceipts(save).album};
    }

    function award(day, hooks) {
      if (!isDay(day)) return "unavailable";
      const existing = rewardReceipts(readSave());
      if (existing.day && existing.day >= day) return "claimed";
      return transactEnergy(existing, {...existing, day}, hooks);
    }

    function awardAlbum(hooks) {
      const save = readSave();
      const existing = rewardReceipts(save);
      if (existing.album) return "claimed";
      if (albumGrades(save).size !== postcardTotal) return "unavailable";
      return transactEnergy(existing, {...existing, album: true}, hooks);
    }

    function awardRecipes(hooks) {
      const save = readSave();
      const existing = rewardReceipts(save);
      if (existing.recipes) return "claimed";
      if (!completeRecipes(recipeMasks(save))) return "unavailable";
      return transactEnergy(existing, {...existing, recipes: true}, hooks);
    }

    function activeOffer(save, current) {
      const existing = returnOffer(save, current, returnPolicy);
      if (existing) return existing;
      if (sessionOffer && sessionOffer.at <= current && current - sessionOffer.at < returnPolicy.window) return sessionOffer;
      return null;
    }

    function returnGift() {
      const save = readSave();
      const current = now();
      const offer = activeOffer(save, current);
      if (!offer) return null;
      const claim = returnClaimedAt(save);
      const order = orderSummary(pendingOrders(save).find(item => item?.TaskId === offer.orderId));
      return {claimed: claim !== null && claim >= offer.at, order: order?.items ?? []};
    }

    function awardReturn(hooks) {
      const save = readSave();
      const existing = rewardReceipts(save);
      const current = now();
      const offer = activeOffer(save, current);
      if (!offer) return "unavailable";
      if (existing.returnAt && existing.returnAt >= offer.at) return "claimed";
      if (existing.returnAt && current - existing.returnAt < returnPolicy.cooldown) return "unavailable";
      return transactEnergy(existing, {...existing, returnAt: current}, hooks);
    }

    function projects() {
      const save = readSave();
      const current = zoneOf(save);
      const steps = buildingSteps(save);
      const claimed = rewardReceipts(save).renovation;
      const regions = construction.flatMap((region, index) => {
        if (region.id !== current && !steps.has(region.id + "_building_1")) return [];
        return [{id: region.id, number: index + 1, claimed: Boolean(claimed & (1 << index)),
          ...zoneProjects(region, steps)}];
      });
      return {current, regions};
    }

    function awardRenovation(zoneId, hooks) {
      const index = construction.findIndex(region => zoneId === region.id);
      if (index < 0) return "unavailable";
      const save = readSave();
      const existing = rewardReceipts(save);
      const bit = 1 << index;
      if (existing.renovation & bit) return "claimed";
      if (!zoneProjects(construction[index], buildingSteps(save)).complete) return "unavailable";
      return transactEnergy(existing, {...existing, renovation: existing.renovation | bit}, hooks);
    }

    function courtyardGoal() {
      const week = weekId(now());
      const {upgrades, claimed} = courtyardProgress(readSave(), week);
      const progress = Math.min(upgrades, courtyardGoalTarget);
      return {week, progress, target: courtyardGoalTarget, claimed,
        state: claimed ? "claimed" : progress >= courtyardGoalTarget ? "available" : "locked"};
    }

    // The decoration is not an energy reward, so it is written straight into the save as a receipt.
    // It shares the canWrite/knownReceipts checks so a second tab still raises saveConflict.
    function awardCourtyardGoal() {
      const raw = storage.getItem(saveKey);
      const save = parse(raw);
      if (!save) return "unavailable";
      const existing = rewardReceipts(save);
      const progress = courtyardProgress(save, weekId(now()));
      if (progress.claimed) return "claimed";
      if (progress.upgrades < courtyardGoalTarget) return "unavailable";
      if (!canWrite(raw) || pending || !sameReceipts(existing, knownReceipts)) return "reload";
      const receipt = {week: progress.week, baseline: progress.baseline, claimed: true};
      save[courtyardGoalMarker] = courtyardRecord(receipt);
      const output = JSON.stringify(save);
      try {
        storage.setItem(saveKey, output);
      } catch {
        return "reload";
      }
      currentRaw = output;
      knownReceipts = {...existing, courtyardGoal: receipt};
      return "awarded";
    }

    function transactEnergy(existing, receipts, { getEnergy, grant } = {}) {
      if (typeof getEnergy !== "function" || typeof grant !== "function") return "unavailable";
      if (!canWrite(storage.getItem(saveKey))) return "reload";
      if (pending || !sameReceipts(existing, knownReceipts)) return "reload";
      const before = getEnergy();
      if (!Number.isSafeInteger(before) || before < 0 || before >= 2147483647 - amount) return "unavailable";
      const transaction = { receipts, energy: before + amount, written: false };
      pending = transaction;
      try {
        if (grant() !== 1) {
          pending = null;
          return "unavailable";
        }
        // The courtyard week receipt follows the clock inside writeGame, so only the energy receipts are compared.
        const energyOnly = value => ({...value, courtyardGoal: null});
        if (transaction.written && sameReceipts(energyOnly(rewardReceipts(readSave())), energyOnly(receipts))) {
          pending = null;
          return "awarded";
        }
      } catch {
        // A failed storage call leaves an in-memory grant uncertain. Do not re-grant.
        return "reload";
      }
      return "reload";
    }

    return Object.freeze({ readGame, writeGame, claimedDay, award, album, awardAlbum, recipes, awardRecipes,
      returnGift, awardReturn, projects, awardRenovation, courtyardGoal, awardCourtyardGoal, weekly, get hasSaved() { return hasSaved; },
      get nativeSaveSnapshot() { return currentRaw; },
      get saveConflicted() { return saveConflicted; } });
  }

  return Object.freeze({ create, saveKey, amount });
});

