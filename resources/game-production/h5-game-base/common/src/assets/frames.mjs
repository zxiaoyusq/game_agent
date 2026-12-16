// 每张表只请求一次，回退限定为项目配置中同一资源的默认版本。
export async function loadFrames(theme, fallback = {}) {
  const sheets = new Map()
  function load(path) {
    if (!sheets.has(path)) {
      const image = new Image()
      image.src = path
      sheets.set(path, image.decode().then(() => image))
    }
    return sheets.get(path)
  }
  async function frame(spec) {
    const image = await load(spec.path)
    const [x, y, width, height] = spec.rect ?? [0, 0, image.naturalWidth, image.naturalHeight]
    if (!(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= image.naturalWidth && y + height <= image.naturalHeight)) {
      throw new Error('图集帧越界 ' + spec.path)
    }
    return {image, x, y, width, height}
  }
  const entries = await Promise.all(Object.entries({...fallback, ...theme}).map(async ([key, spec]) => {
    try { return [key, await frame(spec)] }
    catch (error) {
      if (!Object.hasOwn(fallback, key) || fallback[key] === spec) throw error
      console.warn('回退到默认贴图', key)
      return [key, await frame(fallback[key])]
    }
  }))
  return Object.fromEntries(entries)
}
