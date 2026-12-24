// 把工程提供的 DOM 图像预处理脚本放在断网浏览器中执行，不向脚本开放 Node 或工作区写权限。
import { writeFile } from 'node:fs/promises'
import { createEvidenceDirectory } from './evidence-dir.mjs'

export async function bakeAssets(browser, origin, directory) {
  const target = await createEvidenceDirectory(directory, 'bake')
  const page = await browser.newPage({ serviceWorkers: 'block' })
  try {
    // 用同源空文档保证相对资源路径仍以工程根为准。禁止加载真实首页和外部服务。
    await page.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== origin || req.method() !== 'GET') return route.abort()
      if (req.resourceType() === 'document') {
        if (url.pathname !== '/__bake__.html') return route.abort()
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>离线图片预处理</title>' })
      }
      return route.continue()
    })
    await page.goto(origin + '/__bake__.html')
    const images = await page.evaluateHandle(async () => {
      const { default: bake } = await import('/scripts/package-bake.mjs')
      if (typeof bake !== 'function') throw new Error('请在 scripts/package-bake.mjs 默认导出异步函数')
      const result = await bake()
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('预处理应返回以图片名为键的对象')
      return result
    })
    // 只传输一个 PNG 的数据。文件名和大小在 Node 侧重新核对，不能相信页面内的检查。
    const names = await images.evaluate(value => Object.keys(value).slice(0, 129))
    if (!Array.isArray(names) || !names.length || names.length > 128) throw new Error('每次预处理只接收 1 至 128 张图片')
    let totalBytes = 0, totalPixels = 0
    for (const name of names) {
      if (typeof name !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(name)) throw new Error('图片名只能包含英文字母、数字、下划线和短横线，不含扩展名')
      const value = await images.evaluate(async (map, key) => {
        let source = map[key]
        if (typeof source === 'string') return source
        if (source instanceof HTMLImageElement) {
          await source.decode()
          const canvas = document.createElement('canvas')
          canvas.width = source.naturalWidth
          canvas.height = source.naturalHeight
          if (Math.max(canvas.width, canvas.height) > 8192 || canvas.width * canvas.height > 16777216) {
            throw new Error('预处理原图过大')
          }
          canvas.getContext('2d').drawImage(source, 0, 0)
          source = canvas
        }
        if (!(source instanceof HTMLCanvasElement)) throw new Error('输出值仅支持 canvas、Image 或 PNG data URL')
        if (Math.max(source.width, source.height) > 8192 || source.width * source.height > 16777216) {
          throw new Error('预处理画布过大')
        }
        return source.toDataURL('image/png')
      }, name)
      const prefix = 'data:image/png;base64,'
      if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > 13333358) {
        throw new Error('预处理输出必须是 10 MB 以内的 PNG')
      }
      const png = Buffer.from(value.slice(prefix.length), 'base64')
      if (png.length < 33 || png.length > 10000000 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG 文件无效')
      const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
      totalBytes += png.length
      totalPixels += w * h
      if (!w || !h || Math.max(w, h) > 8192 || w * h > 16777216 || totalBytes > 64000000 || totalPixels > 64000000) {
        throw new Error('预处理图片超限，请分批处理')
      }
      await writeFile(target + '/' + name + '.png', png, { flag: 'wx' })
    }
    console.log('预处理已生成 ' + names.length + ' 张候选图')
  } finally {
    await page.close()
  }
}
