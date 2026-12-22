// 不透明沙箱禁止访问网站存储。部分游戏或广告 SDK 在初始化时直接访问 Web Storage。
(() => {
  function memoryStorage() {
    const values = Object.create(null);
    const api = {
      get length() { return Object.keys(values).length; },
      key(index) { return Object.keys(values)[Number(index) >>> 0] ?? null; },
      getItem(key) { return Object.hasOwn(values, key) ? values[key] : null; },
      setItem(key, value) { values[key] = String(value); },
      removeItem(key) { delete values[key]; },
      clear() { for (const key of Object.keys(values)) delete values[key]; },
      [Symbol.toStringTag]: "Storage",
    };
    // 同时支持 storage.setItem("level", 2) 和 storage.level = 2，两种写法读到同一份字符串。
    return new Proxy(values, {
      // localForage 等库先用 in 探测方法，再选择本地存储驱动。
      has(target, key) { return key in api || key in target; },
      get(target, key) { return key in api ? api[key] : target[key]; },
      set(target, key, value) { target[key] = String(value); return true; },
    });
  }

  for (const name of ["sessionStorage", "localStorage"]) {
    try {
      void window[name].length;
    } catch (error) {
      if (error?.name !== "SecurityError") continue;
      // 两份内存均只属于当前文档，重载即清空，不向父页面或其他运行读写任何数据。
      Object.defineProperty(window, name, {configurable: true, enumerable: true, value: memoryStorage()});
    }
  }
})();
