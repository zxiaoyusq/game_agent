// 恢复工程的最终简测。双端独立存档、同一浏览器，实际输入和截图均由平台记录。
import { realpath, writeFile } from 'node:fs/promises'
import { createEvidenceDirectory } from './evidence-dir.mjs'
import { probeGameplay } from './gameplay-probe.mjs'
import { watchRecoveryImages } from './recovery-probe.mjs'
import { browserVerdict, hasGameSurface, inspectAdFrames, observePage } from './browser-health.mjs'

// 旧工程补写脚本时，帮助信息直接说明如何把 Playwright 定位结果变成平台可核验的输入。
const stepHelp = "先 await step({action:'observe'})。用 const b=await locator.boundingBox(), v=page.viewportSize() 定位可见目标，" +
  "再 await step({action:'tap',x:(b.x+b.width/2)/v.width,y:(b.y+b.height/2)/v.height})。坐标按视口归一到 0–1。" +
  "直接 locator.click()/tap() 后再 observe 无法记录输入。手机用 tap 或 swipe（另传 end_x、end_y），桌面也可 press（传 key）。"

function normalizeAction(input) {
  const { action, x = 0.5, y = 0.5, end_x = 0.5, end_y = 0.5, key = 'Space',
    wait_ms = 500, expect_text } = input ?? {}
  if (!['observe', 'tap', 'swipe', 'press', 'reload'].includes(action) ||
      ![x, y, end_x, end_y].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
      !Number.isInteger(wait_ms) || wait_ms < 0 || wait_ms > 10000 ||
      typeof key !== 'string' || !key.length || key.length > 40 ||
      (expect_text != null && (typeof expect_text !== 'string' || !expect_text.trim() || expect_text.length > 200))) {
    throw new Error('step 接收单个动作对象，可选 wait_ms 为 0–10000 的整数，expect_text 为可见文字。' + stepHelp)
  }
  return { action, x, y, end_x, end_y, key, wait_ms, expect_text }
}

// 只查已由当前页面加载的引擎。静态页面即使在构建中附带引擎文件，也无法通过。
async function cocosStatus(page, received) {
  const entry = ['vendor/cocos/cc.js', 'engine/cc.js'].find(file => received.includes(file))
  if (!entry) return { active: false }
  return page.evaluate(async entry => {
    const cc = await import(new URL(entry, location.href))
    const scene = cc.director.getScene()
    return {
      active: Boolean(scene?.activeInHierarchy && cc.game.canvas?.isConnected),
      scene: scene?.name, version: cc.VERSION || cc.ENGINE_VERSION,
    }
  }, entry)
}

export async function runRecoverySmoke(page, origin, name, plan) {
  const directory = plan.directories?.[name]
  const output = await createEvidenceDirectory(directory, 'gameplay')
  const actions = [], screenshots = []
  const view = { name, ...page.viewportSize(), status: 0, screenshots,
    ...observePage(page, origin, { captureConsoleErrors: true, requireAdFree: plan.requireAdFree }) }
  const observe = await watchRecoveryImages(page, origin, { webgl: true })
  const entry = 'index.html'
  try {
    // 记录真实输入事件，单纯等待、刷新和程序派发的模拟事件不算操作。
    await page.addInitScript(() => {
      let inputs = 0
      for (const event of ['pointerdown', 'keydown']) {
        addEventListener(event, e => { if (e.isTrusted) inputs++ }, true)
      }
      Object.defineProperty(window, '__readSmokeInputs', { value: () => inputs })
    })
    const response = await page.goto(origin + '/' + entry, { waitUntil: 'networkidle', timeout: 30000 })
    view.status = response?.status()
    if (view.status !== 200) throw new Error('简测入口加载失败')
    const step = async input => {
      const action = normalizeAction(input)
      if (!actions.length && action.action !== 'observe') throw new Error(stepHelp)
      if (actions.length >= 24) throw new Error('每端简测最多 24 步')
      if (new URL(page.url()).origin !== origin || await realpath(directory) !== output) {
        throw new Error('简测入口或证据目录已变化')
      }
      const player = ['tap', 'swipe', 'press'].includes(action.action)
      const before = player && await page.evaluate(() => window.__readSmokeInputs())
      const files = await probeGameplay(page, [action], name === 'mobile', directory, actions.length)
      if (player && await page.evaluate(() => window.__readSmokeInputs()) <= before) {
        throw new Error('页面未收到玩家输入')
      }
      actions.push(action)
      screenshots.push(...files)
      // 逐步检查可见的广告框，防止下一步关闭弹窗后漏报。
      await inspectAdFrames(page, view)
      Object.assign(view, await observe())
    }
    if (plan.actionsByView != null) {
      const steps = plan.actionsByView[name]
      if (!Array.isArray(steps)) throw new Error('简测缺少 ' + name + ' 的操作序列')
      // 声明式动作不能把开局本就显示的标题当作配对、过关或存档进展。
      let previous = null
      let changed = false
      for (const [i, action] of steps.entries()) {
        if (previous === null && ['tap', 'press', 'swipe'].includes(action.action)) {
          previous = new Set()
          for (const text of new Set(steps.slice(i).map(s => s.expect_text).filter(Boolean))) {
            if (await page.getByText(text).filter({visible: true}).count()) previous.add(text)
          }
        }
        await step(action)
        if (previous && action.expect_text && !previous.has(action.expect_text)) changed = true
      }
      if (!changed && steps.some(s => s.expect_text)) {
        throw new Error('expect_text 需要包含操作后新出现的分数、进度或反馈，不能只核对开局已有文字')
      }
    } else {
      const script = '/workspace/tests/smoke.mjs'
      if (await realpath(script) !== script) throw new Error('简测脚本不能使用链接')
      // 同一进程内按视口分别加载测试入口，脚本顶层的可变状态不能在两端串用。
      const { default: smoke } = await import(script + '?viewport=' + name)
      if (typeof smoke !== 'function') throw new Error('请在 tests/smoke.mjs 默认导出 async ({page,base,viewport,step}) => { ... }。' + stepHelp)
      await smoke({ page, base: origin, viewport: name, step })
    }
    if (!actions.some(step => ['tap', 'swipe', 'press'].includes(step.action))) throw new Error('简测缺少实际玩家操作。' + stepHelp)
    if (name === 'mobile' && !actions.some(step => ['tap', 'swipe'].includes(step.action))) {
      throw new Error('手机简测须有实际触屏点击或拖动。' + stepHelp)
    }
    if (new URL(page.url()).origin !== origin) throw new Error('简测页面已离开本次构建')
    view.gameSurface = await hasGameSurface(page, origin)
    if (plan.renderer === 'cocos') {
      view.cocos = await cocosStatus(page, view.received)
      if (!view.cocos.active || !view.gameSurface || !view.webglDrawn.length) {
        throw new Error('缺少 Cocos 活动场景、可见画布或 WebGL 纹理绘制证据')
      }
    }
  } catch (error) {
    view.errors.push(String(error.message || error).slice(0, 700))
  }
  const report = { browser: 'chromium', entry, actions, views: [view], ...browserVerdict([view]),
    ...(plan.requireAdFree === true && { requireAdFree: true }) }
  if (await realpath(directory) !== output) throw new Error('简测证据目录已变化')
  await writeFile(output + '/report.json', JSON.stringify(report, null, 2), { flag: 'wx' })
  if (!report.passed) console.error(name + ' 简测失败，' + view.errors.slice(0, 3).join('，'))
  return view
}
