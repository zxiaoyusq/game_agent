// 从 Y8 正常试玩会话记录当前构建真正加载的完整响应。stdout 供隔离子进程回传 JSON。
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { authorizedStages, probePortalStages, stagePlan } from './portal-actions.mjs'

const require = createRequire(import.meta.url)
const run = promisify(execFile)
const modulePath = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
const cachePath = process.env.GAME_IMPORT_BROWSER_PATH || process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache/ms-playwright')
const executable = process.env.GAME_IMPORT_CHROMIUM_EXECUTABLE
const runtimeLimit = 85_000

function cleanUrl(value) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return null
  // 保留普通版本、尺度和构建参数的原值；鉴权/签名参数及含凭证地址不能写进观察清单。
  const secret = /^(?:(?:access|refresh|id|auth|csrf|xsrf)[_-]?token|token|auth|jwt|authorization|(?:jsession|session|sess|phpsess)[_-]?(?:id|key)?|password|api[_-]?key|client[_-]?secret|secret|signature|sig|credential|x-amz-.*|x-goog-.*)$/i
  if ([...url.searchParams.keys()].some(name => secret.test(name))) return null
  url.hash = ''
  return url
}

function checkInput(detailUrl, entryUrl) {
  const detail = cleanUrl(detailUrl)
  const entry = cleanUrl(entryUrl)
  if (!detail || !/^(?:[a-z]{2,3}(?:-[a-z]{2})?\.)?y8\.com$/.test(detail.hostname) || !/^\/games\/[\w-]+\/?$/.test(detail.pathname)) {
    throw new Error('请输入 Y8 公开游戏详情页的 HTTPS 地址')
  }
  if (!entry || entry.hostname !== 'item-cdn.y8.com' || !/\/[^/]+\/[^/]+\.(?:html?|xhtml)$/i.test(entry.pathname)) {
    throw new Error('请输入详情页内已解析的 Y8 CDN 游戏 HTML 入口')
  }
  return { detail, entry }
}

async function isolatedWorker(detail, entry, probeStages) {
  // 所有宿主都沿用项目的只读挂载模式。发布包和宿主工作区都不挂载，抓取结果仅从 stdout 传回。
  const args = ['--unshare-all', '--share-net', '--die-with-parent', '--new-session', '--clearenv']
  if (process.getuid?.() === 0) args.push('--uid', '65534', '--gid', '65534')
  for (const dir of ['/usr', '/bin', '/lib', '/lib64', '/etc/ssl', '/etc/fonts', '/etc/ld.so.cache', '/etc/resolv.conf', '/etc/hosts', '/etc/localtime', '/etc/nsswitch.conf', '/etc/passwd', '/etc/group']) {
    if (existsSync(dir)) args.push('--ro-bind', dir, dir)
  }
  const modules = path.resolve(modulePath)
  if (path.basename(path.dirname(modules)) !== 'node_modules') throw new Error('隔离模式下 GAME_IMPORT_PLAYWRIGHT_MODULE 应为 node_modules/playwright 的绝对目录')
  args.push('--ro-bind', path.dirname(modules), '/opt/browser/node_modules', '--setenv', 'GAME_IMPORT_PLAYWRIGHT_MODULE', '/opt/browser/node_modules/' + path.basename(modules))
  if (executable) {
    const bin = path.resolve(executable)
    args.push('--ro-bind', path.dirname(bin), '/opt/chrome', '--setenv', 'GAME_IMPORT_CHROMIUM_EXECUTABLE', '/opt/chrome/' + path.basename(bin))
  } else {
    args.push('--ro-bind', path.resolve(cachePath), '/opt/browsers', '--setenv', 'GAME_IMPORT_BROWSER_PATH', '/opt/browsers')
  }
  args.push('--ro-bind', fileURLToPath(import.meta.url), '/opt/observe-y8.mjs',
    '--ro-bind', fileURLToPath(new URL('./portal-actions.mjs', import.meta.url)), '/opt/portal-actions.mjs',
    '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--chdir', '/tmp', '--setenv', 'HOME', '/tmp',
    '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'PATH', '/usr/bin:/bin', '--', 'node', '/opt/observe-y8.mjs',
    '--worker', detail.href, entry.href, probeStages ? '1' : '0')
  const result = await run('bwrap', args, { timeout: runtimeLimit + 5_000, maxBuffer: 12 * 1024 * 1024, encoding: 'utf8' })
  return JSON.parse(result.stdout)
}

async function observe(detail, entry, probeStages) {
  // 让出厂浏览器加载对应的 Playwright 缓存；显式路径可选。Chrome 开启自身 sandbox，环境不继承服务器凭据。
  process.env.PLAYWRIGHT_BROWSERS_PATH = cachePath
  const { chromium } = require(modulePath)
  const end = Date.now() + runtimeLimit
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: executable || chromium.executablePath(),
    timeout: 15_000, env: { PATH: '/usr/bin:/bin', HOME: os.tmpdir(), LANG: 'C.UTF-8' }, args: ['--disable-dev-shm-usage', '--no-proxy-server', '--enable-unsafe-swiftshader'] })
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const base = new URL('.', entry).href
    const urls = new Set()
    const externalOrigins = new Set()
    const pending = new Set()
    let lastChange = 0
    let readySince = 0
    let entrySeen = false
    let entryFrame = null
    let stages = probeStages ? { stage_probes: [], stage_probes_truncated: true } : {}
    const loaded = new Set(), failed = new Set()
    let surface = null
    let stopReason = 'time_budget'

    function belongsToGame(request) {
      try {
        let frame = request.frame()
        while (frame && frame !== page.mainFrame()) {
          if (frame.url().startsWith(base)) return true
          frame = frame.parentFrame()
        }
      } catch { /* 浏览器启动中的请求可能暂未关联页面框架。 */ }
      return false
    }

    // 只为已授权的实际游戏帧记录新路径，不把同门户广告、查询串和版本参数带入探测报告。
    function recordStage(request, success) {
      if (!probeStages || !entryFrame || request.method() !== 'GET') return
      try {
        const url = cleanUrl(request.url())
        if (!url?.href.startsWith(base) || request.frame() !== entryFrame) return
        const name = decodeURIComponent(url.pathname.slice(new URL(base).pathname.length))
        if (!name || name.length > 512 || /[\\?#\x00-\x1f]/.test(name) ||
            name.split('/').some(part => !part || part.startsWith('.'))) return
        if (success) loaded.add(name)
        else failed.add(name)
      } catch { /* 忽略无归属帧或路径格式错误的请求。 */ }
    }

    // 仅浏览当前详情页、官方渠道前端和 CDN。其他来源只留下源站名，试玩过程中不向第三方写入数据。
    await context.route('**/*', route => {
      const request = route.request()
      const url = URL.parse(request.url())
      const portalAsset = url && (url.hostname === 'y8.com' || url.hostname.endsWith('.y8.com'))
      // Y8 门户通过 cdnjs 加载 jQuery 再创建游戏 iframe；这条必要前端依赖只允许其库目录。
      const portalLibrary = url?.hostname === 'cdnjs.cloudflare.com' && url.pathname.startsWith('/ajax/libs/') && request.resourceType() === 'script'
      if (url?.protocol === 'https:' && !url.username && !url.password && !url.port && (portalAsset || portalLibrary) && ['GET', 'HEAD'].includes(request.method())) {
        return route.continue()
      }
      if (belongsToGame(request) && ['http:', 'https:'].includes(url?.protocol)) externalOrigins.add(url.origin)
      return route.abort('blockedbyclient')
    })
    await context.routeWebSocket('**/*', socket => socket.close())
    context.on('page', popup => { if (popup !== page) void popup.close().catch(() => {}) })
    page.on('request', request => {
      if (request.method() === 'GET' && request.url().startsWith(base)) {
        pending.add(request)
        lastChange = Date.now()
      }
    })
    page.on('requestfailed', request => {
      if (pending.delete(request)) { lastChange = Date.now(); recordStage(request, false) }
    })
    // requestfinished 之后再读取状态，避免把只收到头部、Range 或下载中断的资源计为完整响应。
    let stopped = false
    const checks = new Set()
    async function finish(request) {
      const started = pending.has(request)
      try {
        const url = cleanUrl(request.url())
        if (!url || request.method() !== 'GET') return
        if (!url.href.startsWith(base)) {
          if (belongsToGame(request) && url.origin !== entry.origin) externalOrigins.add(url.origin)
          return
        }
        const response = await request.response()
        if (!response || response.status() !== 200 || request.headers().range || response.headers()['content-range'] || stopped) {
          if (!response || response.status() >= 400) recordStage(request, false)
          return
        }
        urls.add(url.href)
        if (request.isNavigationRequest() && request.resourceType() === 'document' && url.pathname === entry.pathname && request.frame() !== page.mainFrame()) {
          entrySeen = true
          if (probeStages && url.href === entry.href && request.frame().parentFrame() === page.mainFrame()) entryFrame = request.frame()
        }
        recordStage(request, true)
      } finally {
        if (started) { pending.delete(request); lastChange = Date.now() }
      }
    }
    page.on('requestfinished', request => {
      const check = finish(request).catch(() => {})
      checks.add(check)
      void check.finally(() => checks.delete(check))
    })
    let pageStatus = null
    try {
      const result = await page.goto(detail.href, { waitUntil: 'domcontentloaded', timeout: 32_000 })
      pageStatus = result?.status() ?? null
    } catch { /* 详情页超时仍可能已经载入可用的游戏框架，继续观察。 */ }
    while (Date.now() < end) {
      if (entrySeen) {
        for (const frame of page.frames()) {
          if (frame === page.mainFrame() || !frame.url().startsWith(base)) continue
          // 先按原启动判据确认画面。仅对已登记详情页的确切游戏帧允许后续选关。
          const candidate = frame.locator('canvas:visible, [role="application"]:visible').first()
          let box = await candidate.boundingBox({ timeout: 350 }).catch(() => null)
          if (!box && frame === entryFrame && frame.url() === entry.href && page.url() === detail.href) {
            // 授权的纯 HTML 游戏可能没有画布，只在存在明确的游戏控件时才接受可见应用区域。
            const plan = await stagePlan(frame, entry.href).catch(() => null)
            if (plan?.menu || plan?.controls.length) box = await frame.locator('body').boundingBox({ timeout: 350 }).catch(() => null)
          }
          if (!box || box.width < 64 || box.height < 64) continue
          surface = { width: Math.round(box.width), height: Math.round(box.height) }
          if (!readySince) readySince = Date.now()
          break
        }
      }
      if (surface && !pending.size && Date.now() - lastChange > 3_000 && Date.now() - readySince > 6_000) {
        if (probeStages && entryFrame) {
          const frame = entryFrame
          stages = await probePortalStages({
            frame, detail: detail.href, entry: entry.href, deadline: end,
            valid: () => frame === entryFrame && frame.parentFrame() === page.mainFrame(),
            snapshot: () => ({ loaded: new Set(loaded), failed: new Set(failed),
              pending: pending.size + checks.size, lastActivity: lastChange }),
          })
        }
        stopReason = 'idle_after_surface'
        break
      }
      await delay(300)
    }
    await Promise.allSettled([...checks])
    stopped = true
    return { entry: entry.href, urls: [...urls].sort(), external_origins: [...externalOrigins].sort(), loaded: entrySeen && Boolean(surface), document_seen: entrySeen, surface, page_status: pageStatus, stop_reason: stopReason, complete: false, ...stages }
  } finally { await browser.close() }
}

try {
  const worker = process.argv[2] === '--worker'
  const [detailUrl, entryUrl, output] = process.argv.slice(worker ? 3 : 2)
  if (!detailUrl || !entryUrl || (!worker && !output)) throw new Error('用法：node observe-y8.mjs <详情页URL> <已解析入口URL> <输出JSON>')
  const { detail, entry } = checkInput(detailUrl, entryUrl)
  if (worker && (process.getuid?.() === 0 || fileURLToPath(import.meta.url) !== '/opt/observe-y8.mjs')) throw new Error('观察任务需要隔离启动器')
  const probeStages = worker ? output === '1' : authorizedStages(detailUrl)
  const report = !worker ? await isolatedWorker(detail, entry, probeStages) : await observe(detail, entry, probeStages)
  if (worker) process.stdout.write(JSON.stringify(report))
  else {
    await writeFile(output, JSON.stringify(report, null, 2) + '\n', 'utf8')
    console.log(`试玩观察结束，记录 ${report.urls.length} 个成功响应，观察到启动表面：${report.loaded ? '是' : '否'}`)
  }
} catch (error) {
  // 不向报告转录带环境或 URL 的命令行、请求头或浏览器控制台。
  const message = error.stderr || error.message || '未知错误'
  console.error('Y8 试玩观察失败：' + String(message).split('\n').filter(Boolean).slice(0, 3).join(' ').slice(0, 500))
  process.exitCode = 1
}
