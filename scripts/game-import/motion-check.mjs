// 只在平台隔离环境执行。工程脚本负责操作页面，平台按登记项截取真实浏览器画面。
import { realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from '/workspace/.game-agent/browser/node_modules/playwright/index.mjs'
import { serveBuild } from './build-server.mjs'
import { createEvidenceDirectory } from './evidence-dir.mjs'

const { directory, keys, unsampled = [] } = JSON.parse(process.argv[2])
if (!Array.isArray(keys) || !keys.length || new Set(keys).size !== keys.length ||
    keys.some(key => typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(key))) {
  throw new Error('请提供非空、合法且无重复的动画取证项')
}

const output = await createEvidenceDirectory(directory, 'motion')
const report = Object.fromEntries(keys.map(key => [key, []]))
const server = await serveBuild()
const base = `http://127.0.0.1:${server.address().port}`
let browser

// 隔离的测试夹具只在本场景生效；存档写一次，后续正常刷新不能重置玩家进度。
async function loadFixture(page, { seed, storage = {}, clock } = {}) {
  if (seed != null) {
    if (!Number.isSafeInteger(seed)) throw new Error('场景随机种子须为整数')
    await page.addInitScript(initial => {
      let value = initial >>> 0
      Math.random = () => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0
        return value / 4294967296
      }
    }, seed)
  }
  if (clock != null) {
    if (!Number.isSafeInteger(clock)) throw new Error('场景时钟须为整数毫秒时间戳')
    await page.clock.install({ time: new Date(clock) })
  }
  await page.evaluate(storage => {
    for (const [name, value] of Object.entries(storage)) localStorage.setItem(name, value)
  }, storage)
  const response = await page.reload({ waitUntil: 'load', timeout: 30000 })
  if (!response?.ok()) throw new Error('场景夹具重载失败')
}

async function capture(check, selected) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  let pageError
  page.on('pageerror', error => { pageError ??= error })
  const response = await page.goto(base + '/index.html', { waitUntil: selected ? 'load' : 'networkidle', timeout: 30000 })
  if (!response?.ok()) throw new Error('加载动画验收构建失败，HTTP ' + response?.status())

  // 兼容原有顺序脚本。到达下一未抽查场景才退出，让最后一个目标的后置断言执行完。
  const complete = Symbol('已完成重点场景')
  const skipped = new Set(unsampled)
  const screenshot = page.screenshot.bind(page)
  async function frame(key, observed) {
    if (selected && key !== selected) throw new Error('当前场景只允许登记 ' + selected)
    if (skipped.has(key)) {
      if (keys.every(item => report[item].length >= 2)) throw complete
      return
    }
    if (typeof key !== 'string' || !Object.hasOwn(report, key)) throw new Error('未登记的动画取证项：' + key)
    if (typeof observed !== 'string' || !observed.trim()) throw new Error(key + ' 需要填写当前帧实际观察到的状态')
    const frames = report[key]
    if (frames.length >= 8) throw new Error(key + ' 最多允许截取 8 帧')
    if (new URL(page.url()).origin !== base) throw new Error('动画验收页面已离开本次构建')
    const file = `${key}-${frames.length + 1}.png`
    const png = await screenshot({ type: 'png' })
    if (await realpath(output) !== output) throw new Error('动画取证目录已变化')
    await writeFile(path.join(output, file), png, { flag: 'wx' })
    frames.push({ file, observed: observed.trim() })
  }

  try {
    await check({ page, base, frame, keys: selected ? [selected] : [...keys], fixture: options => loadFixture(page, options) })
  } catch (error) {
    if (error !== complete) throw error
  } finally {
    await page.close()
  }
  if (pageError) throw new Error('动画验收中页面运行异常：' + pageError.message)
}

try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server', '--disable-dev-shm-usage'] })
  const script = '/workspace/scripts/motion-check.mjs'
  if (await realpath(script) !== script) throw new Error('动画验收脚本不能使用链接')
  const { default: check, scenes } = await import(script)
  if (scenes) {
    // 每个场景从独立上下文直接进入，未选场景不会运行前置流程。
    for (const key of keys) {
      if (!Object.hasOwn(scenes, key) || typeof scenes[key] !== 'function') {
        throw new Error('缺少动画场景 ' + key)
      }
      await capture(scenes[key], key)
    }
  } else {
    if (typeof check !== 'function') throw new Error('请导出 scenes 或默认导出 async ({page,base,frame,keys}) => { ... }')
    if (unsampled.length) console.log('沿用顺序脚本进入指定场景，编写独立 scenes 可跳过无关操作')
    await capture(check)
  }
  const missing = keys.filter(key => report[key].length < 2)
  if (missing.length) throw new Error('以下项目各至少需要 2 帧：' + missing.join('、'))
} finally {
  // 脚本报错也保留已完成的帧和说明，失败仍以非零退出码返回给平台。
  try {
    if (await realpath(output) !== output) throw new Error('动画取证目录已变化')
    await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' })
  } finally {
    if (browser) await browser.close()
    await new Promise(resolve => server.close(resolve))
  }
}
console.log('已完成动画取证，报告位于 ' + directory + '/report.json')
