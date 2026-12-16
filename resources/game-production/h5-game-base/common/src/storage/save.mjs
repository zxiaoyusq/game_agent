// 不同项目、不同大版本各自保存。损坏或浏览器禁止写入时由调用方决定提示和回退。
export function createSave(name, version = 1, scope = new URL('.', document.baseURI).pathname) {
  const key = 'h5:' + scope + ':' + name + ':v' + version
  return {
    key,
    load(fallback, validate = () => true) {
      try {
        const raw = localStorage.getItem(key)
        if (raw !== null) {
          const value = JSON.parse(raw)
          if (validate(value)) return value
        }
      } catch { /* 无存储权限或旧数据损坏。 */ }
      return fallback
    },
    write(value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true }
      catch { return false }
    },
  }
}
