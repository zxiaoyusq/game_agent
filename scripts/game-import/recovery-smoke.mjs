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

// 只观察页面自己创建的 WebGL 上下文，保留引擎在初始化时选择的配置。
function watchUnityCanvas(reskin) {
  const contexts = new WeakMap()
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const gl = original.apply(this, args)
    if (gl instanceof WebGLRenderingContext || gl instanceof WebGL2RenderingContext) contexts.set(this, gl)
    return gl
  }
  let inputs = 0
  function surface() {
    const instance = window.unityInstance
    const canvas = instance?.Module?.canvas
    const gl = contexts.get(canvas)
    if (typeof window.createUnityInstance !== 'function' || typeof instance?.SendMessage !== 'function' ||
        !gl || gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight ||
        !canvas.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) return null
    const rect = canvas.getBoundingClientRect()
    const x = Math.max(0, Math.ceil(rect.left)), y = Math.max(0, Math.ceil(rect.top))
    const width = Math.min(innerWidth, Math.floor(rect.right)) - x
    const height = Math.min(innerHeight, Math.floor(rect.bottom)) - y
    if (width < 64 || height < 64) return null
    // 避免把遮住整个画布的加载页当作游戏画面。
    for (const dx of [0.5, 0.25, 0.75]) {
      for (const dy of [0.5, 0.25, 0.75]) {
        if (document.elementFromPoint(x + width * dx, y + height * dy) === canvas) return {x, y, width, height}
      }
    }
    return null
  }
  for (const event of ['pointerdown', 'keydown']) {
    addEventListener(event, e => {
      const canvas = window.unityInstance?.Module?.canvas
      if (e.isTrusted && (e.target === canvas || (event === 'keydown' && e.target === document.body)) && surface()) inputs++
    }, true)
  }
  Object.defineProperty(window, '__unitySmoke', {value: () => ({canvas: surface(), inputs})})
  // 仅为外部换皮启用，绘制时先做轻量的画布身份检查，命中外部候选后再检查可见性。
  if (reskin) Object.defineProperty(window, '__activeUnityCanvas', {
    value: () => inputs ? window.unityInstance?.Module?.canvas : null,
  })
}

// 只签收四项指定文件的完整同源 GET。加载器初始化成功前的点击不能充当局内操作。
async function observeUnityBuild(page, origin, plan, view) {
  view.unityReady = false
  view.unityLoaded = []
  const required = ['loader', 'framework', 'wasm', 'data'].map(key => plan.unity?.[key])
  if (new Set(required).size !== 4 || required.some(file => typeof file !== 'string' ||
      file.split('/').some(part => !part || part === '.' || part === '..'))) {
    throw new Error('Unity 简测缺少可核对的四个构建文件路径')
  }
  const pending = new WeakMap()
  page.on('response', response => {
    const url = new URL(response.url())
    if (url.origin !== origin || response.status() !== 200 || response.request().method() !== 'GET') return
    try {
      const path = decodeURIComponent(url.pathname.slice(1))
      if (required.includes(path)) pending.set(response.request(), path)
    } catch { /* 无法解析为包内路径的请求不能作为证据。 */ }
  })
  page.on('requestfinished', request => {
    const file = pending.get(request)
    if (file && !view.unityLoaded.includes(file)) view.unityLoaded.push(file)
  })
  // 触屏操作可能立即销毁旧文档。离站时尽快结束实操，避免等待已经失效的帧截图。
  let leave
  const left = new Promise(resolve => { leave = resolve })
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame() && new URL(frame.url()).origin !== origin) {
      view.errors.push('Unity 游戏离开了本次构建')
      leave(null)
    }
  })
  // 部分 Unity 版本把纹理上传失败写成警告。只对已指定 Unity 的任务补查，保留普通 H5 的控制台规则。
  page.on('console', message => {
    const text = message.text()
    if (/(?:failed|unable) to (?:load|upload|create|decode) (?:a |the )?(?:2d )?texture|unsupported texture format|WebGL: INVALID_\w+: (?:compressed)?tex(?:Sub)?Image2D/i.test(text)
        && view.textureErrors.length < 10) view.textureErrors.push(text.slice(0, 300))
  })
  await page.addInitScript(watchUnityCanvas, plan.reskin === true)
  function verify() {
    const missing = required.filter(file => !view.unityLoaded.includes(file))
    if (missing.length) throw new Error('Unity 未完整加载本地构建文件：' + missing.join('、'))
    if (!view.unityInput) throw new Error('请在 createUnityInstance 完成后设置 window.unityInstance，先 observe 再操作可见的 WebGL 游戏画布')
    if (view.textureErrors.length) throw new Error('Unity 出现贴图错误：' + view.textureErrors[0])
    if (plan.reskin === true && !view.unityDrawn?.length) {
      throw new Error('未在实际操作后的 Unity 主画布绘制包内外部贴图')
    }
    view.unityReady = !view.errors.length
  }
  return {left, verify}
}

// 不依赖文件名判断内联字标或绘制脚本。标记必须落到玩家能看到的元素，宿主还要核对来源是否已改动并被加载。
async function visibleBrand(page, view) {
  const current = await page.evaluate(() => {
    const sources = { logo: [], skin: [], headings: [] }
    for (const el of document.querySelectorAll('h1,[data-game-title],[data-game-logo],[data-game-skin]')) {
      const box = el.getBoundingClientRect()
      if (box.width < 4 || box.height < 4 || box.bottom <= 0 || box.right <= 0 ||
          box.top >= innerHeight || box.left >= innerWidth ||
          !el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) continue
      if (el.matches('h1,[data-game-title]') && sources.headings.length < 16) {
        sources.headings.push(el.textContent.trim().slice(0, 256))
      }
      // 标在图片上的属性以浏览器真正渲染的路径为准，避免改了外壳就把未改的图片当作新图。
      const image = el instanceof HTMLImageElement
      if (image && (!el.complete || !el.naturalWidth || !el.currentSrc.startsWith(location.origin + '/'))) continue
      for (const key of ['logo', 'skin']) {
        if (key === 'skin' && el.hasAttribute('data-game-logo') && !(el instanceof HTMLCanvasElement)) continue
        if (!el.hasAttribute('data-game-' + key)) continue
        const file = image ? decodeURIComponent(new URL(el.currentSrc).pathname.slice(1))
          : el.getAttribute('data-game-' + key).trim()
        if (file && file.length <= 512 && sources[key].length < 64) sources[key].push(file)
      }
    }
    return { title: document.title.trim().slice(0, 256), ...sources }
  })
  view.title = current.title
  for (const key of ['logo', 'skin', 'headings']) view[key] = [...new Set([...(view[key] ?? []), ...current[key]])]
}

export async function runRecoverySmoke(page, origin, name, plan) {
  const directory = plan.directories?.[name]
  const output = await createEvidenceDirectory(directory, 'gameplay')
  const actions = [], screenshots = []
  const view = { name, ...page.viewportSize(), status: 0, screenshots,
    ...observePage(page, origin, { captureConsoleErrors: true, requireAdFree: plan.requireAdFree, resources: plan.resources }) }
  const unity = plan.renderer === 'unity'
  const observe = await watchRecoveryImages(page, origin, { webgl: !unity, unity: unity && plan.reskin === true, three: plan.renderer === 'three' })
  const entry = 'index.html'
  try {
    const build = unity && await observeUnityBuild(page, origin, plan, view)
    let previousCanvas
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
      const unityBefore = unity && player && await page.evaluate(() => window.__unitySmoke().inputs)
      const probe = probeGameplay(page, [action], name === 'mobile', directory, actions.length)
      const files = await (unity ? Promise.race([probe, build.left]) : probe)
      if (!files) throw new Error('本次操作跳转到构建外，已停止截图')
      if (player && await page.evaluate(() => window.__readSmokeInputs()) <= before) {
        throw new Error('页面未收到玩家输入')
      }
      actions.push(action)
      screenshots.push(...files)
      // 逐步检查可见的广告框，防止下一步关闭弹窗后漏报。
      await inspectAdFrames(page, view)
      Object.assign(view, await observe())
      if (unity) {
        const current = await page.evaluate(() => window.__unitySmoke())
        if (player && previousCanvas && current.canvas && current.inputs > unityBefore && !view.unityInput) {
          // 使用从 1 开始的截图序号，宿主按实际画布范围比较输入前后的截图。
          view.unityInput = actions.length
          view.unityCanvas = previousCanvas
        }
        previousCanvas = current.canvas
      }
      if (plan.brand) await visibleBrand(page, view)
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
    if (unity) {
      if (!view.gameSurface || !await page.evaluate(() => window.__unitySmoke().canvas)) {
        throw new Error('Unity 未完成初始化或缺少可见 WebGL 画布')
      }
      build.verify()
    }
    if (plan.renderer === 'three') {
      view.playerInputs = actions.filter(a => ['tap', 'swipe', 'press'].includes(a.action)).length
      if (!view.gameSurface || view.playerInputs < 2) throw new Error('请完成进入游戏和实际局内操作，并保留可见画布')
    }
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
