(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MergeTownWeeklyFestival = api;
})(globalThis, () => {
  "use strict";

  const marker = "mergeTownWeeklyCoffeeFestival";
  const thresholds = Object.freeze([5, 12, 20]);
  const day = 86400;
  const week = 7 * day;
  const limit = thresholds.at(-1);
  const prefix = "merge-town.operations.coffee-memento.v1.";
  const rotationStart = Date.UTC(2026, 10, 30) / 1000;
  const themes = Object.freeze(["coffee", "tea", "market"]);
  const themeBits = Object.freeze({coffee: 1, tea: 2, market: 4});

  function scheduledTheme(start) {
    const elapsed = Math.max(0, Math.floor((start - rotationStart) / week));
    return themes[elapsed % themes.length];
  }

  function qualifyingThemes(items) {
    let result = themeBits.market;
    if (items.some(item => item?.TypeId === "Coffee")) result |= themeBits.coffee;
    if (items.some(item => item?.TypeId === "Cake" || item?.TypeId === "Candy")) result |= themeBits.tea;
    return result;
  }

  function weekStart(seconds) {
    const days = Math.floor(seconds / day);
    return (days - ((days + 3) % 7)) * day;
  }

  function isReceiptStorageKey(key) {
    return typeof key === "string" && key.startsWith(prefix);
  }

  function orderIdentity(value) {
    return typeof value === "string" && value.length > 0 && value.length <= 180;
  }

  function savedOrders(save) {
    const orders = new Map();
    for (const row of save?.containers ?? []) {
      if (typeof row?.key !== "string" || !/^Tasks_[a-f0-9-]{36}$/.test(row.key)) continue;
      try {
        const visible = JSON.parse(row.json)?.ClientOrders;
        if (!Array.isArray(visible)) continue;
        orders.set(row.key, new Map(visible.filter(order => orderIdentity(order?.TaskId) &&
          Array.isArray(order.Items) && order.Items.length > 0)
          .map(order => [order.TaskId, qualifyingThemes(order.Items)])));
      } catch {
        // Preserve remaining rows when a legacy zone row cannot be read.
      }
    }
    return orders;
  }

  function entries(save, currentWeek) {
    const cycles = save?.[marker]?.cycles;
    const result = new Map();
    if (!Array.isArray(cycles)) return result;
    for (const row of cycles) {
      if (row?.start !== currentWeek && row?.start !== currentWeek - week) continue;
      if (!Array.isArray(row.orders)) continue;
      // The first Coffee Festival shipped without a theme field.
      const theme = row.theme ?? "coffee";
      if (!Object.hasOwn(themeBits, theme)) continue;
      result.set(row.start, {theme, orders: new Set(row.orders.filter(orderIdentity).slice(0, limit))});
    }
    return result;
  }

  function create({ storage, readSave, now }) {
    let lastCounter = 0;
    let pending = new Map();

    function prepare(previous, next, counter) {
      if (!Number.isSafeInteger(counter) || counter < lastCounter) return null;
      const seconds = now();
      const currentWeek = weekStart(seconds);
      const cycles = entries(previous, currentWeek);
      const outstanding = new Map(pending);
      const before = savedOrders(previous);
      const after = savedOrders(next);
      for (const [zone, orders] of after) {
        for (const [id, qualifies] of before.get(zone) ?? []) {
          if (!orders.has(id)) outstanding.set(id, qualifies);
        }
        for (const id of orders.keys()) outstanding.delete(id);
      }

      const difference = counter - lastCounter;
      if (difference > 0 && difference === outstanding.size) {
        const current = cycles.get(currentWeek) ?? {theme: scheduledTheme(currentWeek), orders: new Set()};
        for (const [id, mask] of outstanding) {
          if ((mask & themeBits[current.theme]) && current.orders.size < limit) current.orders.add(id);
        }
        if (current.orders.size) cycles.set(currentWeek, current);
      }
      const nextPending = difference > 0 || outstanding.size > limit ? new Map() : outstanding;
      return {
        data: cycles.size ? {version: 2, cycles: [...cycles].map(([start, event]) =>
          ({start, theme: event.theme, orders: [...event.orders]}))} : null,
        committed() {
          lastCounter = counter;
          pending = nextPending;
        },
      };
    }

    function badgeKey(start, points) {
      return prefix + start + "." + points;
    }

    function summary() {
      const seconds = now();
      const start = weekStart(seconds);
      const cycles = entries(readSave(), start);
      const sinceLast = start - week;
      const previous = cycles.has(sinceLast) ? sinceLast : null;
      function describe(period) {
        const saved = cycles.get(period);
        const points = saved?.orders.size ?? 0;
        return {start: period, theme: saved?.theme ?? scheduledTheme(period), points,
          tiers: thresholds.map(tier => ({points: tier, eligible: points >= tier,
            claimed: storage.getItem(badgeKey(period, tier)) === "1"}))};
      }
      return {current: describe(start), previous: previous === null ? null : describe(previous),
        hoursLeft: Math.ceil((start + week - seconds) / 3600)};
    }

    function claim(start, points) {
      if (!thresholds.includes(points)) return false;
      const current = weekStart(now());
      const count = entries(readSave(), current).get(start)?.orders.size ?? 0;
      if (count < points) return false;
      const key = badgeKey(start, points);
      if (storage.getItem(key) === "1") return false;
      try {
        storage.setItem(key, "1");
        return storage.getItem(key) === "1";
      } catch {
        return false;
      }
    }

    return Object.freeze({prepare, summary, claim});
  }
  return Object.freeze({create, marker, weekStart, scheduledTheme, isReceiptStorageKey});
});
