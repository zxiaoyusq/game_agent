(function (root, factory) {
  "use strict";
  const ops = factory();
  if (typeof module === "object" && module.exports) module.exports = ops;
  else root.MergeTownDailyTasks = ops;
})(globalThis, () => {
  "use strict";

  const tasks = Object.freeze({
    merge: Object.freeze({label: "mergeItems", target: 5}),
    order: Object.freeze({label: "completeOrder", target: 1}),
    produce: Object.freeze({label: "produceItems", target: 3}),
  });
  const names = ["merge","produce","order"];
  const empty = () => ({merge:0,produce:0,order:0});

  function dayKey(date = new Date()) {
    const part = value => String(value).padStart(2,"0");
    return [date.getFullYear(),part(date.getMonth()+1),part(date.getDate())].join("-");
  }

  function counts(values) {
    if (!Array.isArray(values) || values.length !== names.length ||
        !values.every(value => Number.isSafeInteger(value) && value >= 0)) return null;
    return Object.fromEntries(names.map((name, index) => [name,values[index]]));
  }

  function create({ readDay, writeSession, now = () => new Date() }) {
    let previous = null;
    let sessionDay = null;
    let sessionCounts = empty();
    let lastRevision;

    function observe({ raw, counters, unlocked }) {
      if (typeof raw !== "string" || raw.length === 0 || raw === lastRevision) return false;
      const checked = counts(counters);
      if (!checked) return false;
      const day = dayKey(now());
      const from = previous;
      if (!from || !from.unlocked || !unlocked || names.some(type => checked[type] < from.counters[type])) {
        lastRevision = raw;
        previous = { unlocked, counters: checked };
        return false;
      }
      const old = sessionDay === day ? sessionCounts : empty();
      const delta = names.map(name => checked[name] - from.counters[name]);
      const current = Object.fromEntries(names.map((name, index) =>
        [name,Math.min(tasks[name].target,old[name] + delta[index])]));
      if (!names.some(name => current[name] !== old[name])) {
        lastRevision = raw;
        previous = { unlocked, counters: checked };
        return false;
      }
      if (!writeSession(day, current)) return false;
      lastRevision = raw;
      sessionDay = day;
      sessionCounts = current;
      previous = { unlocked, counters: checked };
      return true;
    }

    function summary() {
      const day = dayKey(now());
      const total = readDay(day);
      const list = Object.entries(tasks).map(([name, task]) => ({
        ...task, count: Math.min(task.target,Math.max(0,total?.[name] || 0)),
      }));
      return { day, list, reached: list.filter(task => task.count >= task.target).length };
    }
    return Object.freeze({observe,summary});
  }

  const storageJournalPrefix = "merge-town.operations.tasks.v1.";

  function storageJournal(storage, session) {
    const prefix = storageJournalPrefix;
    return {
      readDay(day) {
        const sum = empty();
        try {
          const start = prefix + day + ".";
          for (let i=0;i<storage.length;i++) {
            const key = storage.key(i);
            if (!key?.startsWith(start)) continue;
            const item = JSON.parse(storage.getItem(key));
            for (const name of names) {
              const value = item?.[name];
              if (Number.isSafeInteger(value) && value >= 0) sum[name] += Math.min(value,tasks[name].target);
            }
          }
        } catch { /* Keep valid values already read on this device. */ }
        return sum;
      },
      writeSession(day, value) {
        try {
          storage.setItem(prefix + day + "." + session,JSON.stringify(value));
          return true;
        } catch { return false; }
      },
    };
  }

  return Object.freeze({create,storageJournal,dayKey,storageJournalPrefix});
});

