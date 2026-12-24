// 在断网沙箱里原样启动 HTML5 发布包，记录画面、资源缺失、外部依赖及站点跳转。
import { createServer } from 'node:http'
import { open, realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync, constants as zlibConstants } from 'node:zlib'
import { parseActions, performActions, stageControls, stagePlan, enterMenu, probeRow } from './portal-actions.mjs'
import { launchBrowser, runBrowserWorker } from './portal-sandbox.mjs'

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.webm': 'video/webm', '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.zip': 'application/zip',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.xml': 'application/xml', '.txt': 'text/plain',
}

async function serveFile(request, response) {
  let file
  try {
    if (!['HEAD', 'GET'].includes(request.method)) { response.writeHead(405).end(); return }
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/\/$/, '/index.html')
    // 先解析符号链接，静态服务只提供本次输入目录中的普通文件。
    const filename = await realpath(path.resolve('/input', '.' + pathname))
    if (!filename.startsWith('/input/')) { response.writeHead(404).end(); return }
    file = await open(filename, 'r')
    const info = await file.stat()
    if (!info.isFile()) { response.writeHead(404).end(); return }
    const head = Buffer.alloc(64)
    await file.read(head, 0, head.length, 0)
    const ext = path.extname(filename).toLowerCase()
    let mediaExt = ext, encoding
    if (['.gz', '.br', '.unityweb'].includes(ext)) {
      mediaExt = path.extname(filename.slice(0, -ext.length)).toLowerCase()
      // 浏览器采集的 .gz 和 .unityweb 也可能已经解码，按实际响应体判断 gzip 及 Unity 压缩标志。
      const marker = head.indexOf('UnityWeb Compressed Content (brotli)')
      if (head[0] === 31 && head[1] === 139 && head[2] === 8) encoding = 'gzip'
      else if (marker >= 0 && marker <= 3) encoding = 'br'
      else if (ext === '.br') {
        // 对明确的 .br 名称试解一个有限前缀。浏览器已解码的文件仍按实际 JS、WASM 等字节发送。
        const prefix = Buffer.alloc(Math.min(16_384, info.size))
        await file.read(prefix, 0, prefix.length, 0)
        try {
          if (brotliDecompressSync(prefix, { finishFlush: zlibConstants.BROTLI_OPERATION_FLUSH, maxOutputLength: 262_144 }).length) encoding = 'br'
        } catch (error) {
          if (error.code === 'ERR_BUFFER_TOO_LARGE') encoding = 'br'
        }
      }
    }
    const headers = { 'Content-Type': mimeTypes[mediaExt] || 'application/octet-stream', 'Content-Length': info.size, 'Accept-Ranges': 'bytes' }
    if (encoding) headers['Content-Encoding'] = encoding
    // 大型数据包和音视频可请求单个区间；流式传输同时避免整个 WASM 堆入内存。
    const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
    let start = 0, end = info.size - 1, status = 200
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]))
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
      if (start > end) { response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end(); return }
      headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`
      headers['Content-Length'] = end - start + 1
      status = 206
    }
    response.writeHead(status, headers)
    if (request.method === 'HEAD' || !info.size) { response.end(); return }
    const stream = file.createReadStream({ start, end })
    file = null // 文件句柄的关闭由下方数据流接管，包括客户端中途断开。
    response.on('close', () => stream.destroy())
    stream.on('error', () => response.destroy())
    stream.pipe(response)
  } catch {
    if (!response.headersSent) response.writeHead(404)
    response.end()
  } finally { await file?.close() }
}

// 仅查看结束时仍在本地来源的可见画布或应用区域，浏览器的错误页和离开后的旧画布不能作为证据。
async function inspectFrames(page, origin) {
  let surface = null
  const texts = []
  for (const frame of page.frames()) {
    if (URL.parse(frame.url())?.origin !== origin) continue
    if (frame.parentFrame()) {
      const embedding = await frame.frameElement().catch(() => null)
      const visible = await embedding?.isVisible().catch(() => false)
      await embedding?.dispose()
      if (!visible) continue
    }
    const state = await frame.evaluate(() => {
      const elements = [...document.querySelectorAll('canvas,[role="application"]')]
      const visible = node => {
        const box = node.getBoundingClientRect()
        return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.left < innerWidth && box.top < innerHeight &&
          node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      }
      const boxes = elements.filter(visible).map(node => {
        const box = node.getBoundingClientRect()
        return { kind: node.matches('canvas') ? 'canvas' : 'application', width: Math.round(box.width), height: Math.round(box.height) }
      }).filter(box => box.width >= 64 && box.height >= 64)
      const text = document.body?.innerText.trim().slice(0, 500) || ''
      let surface = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]
      // 部分休闲游戏直接用 HTML 显示按钮、数字和图形，仍记录其可见界面供后续操作验收。
      const controls = [...document.querySelectorAll('button,[role="button"],input,select,a:not([href])')].filter(visible).length
      if (!surface && controls && text.length >= 4) surface = { kind: 'dom', width: innerWidth, height: innerHeight, controls }
      return { surface, text }
    }).catch(() => null)
    if (!state) continue
    if (state.text.trim()) texts.push(state.text.trim())
    if (state.surface && (!surface || state.surface.width * state.surface.height > surface.width * surface.height)) surface = state.surface
  }
  return { surface, visible_text: texts.join('\n').slice(0, 600) }
}

// 只把实际传输完成的包内 GET 计入覆盖。HEAD、分段响应和中途放弃的下载均不能证明取得了完整文件。
function observeResources(page, origin, aggregate = null) {
  const loaded = new Set(), failures = new Set(), complete = new WeakMap()
  const requests = new WeakSet()
  let pending = 0, lastActivity = Date.now(), length = 0, truncated = false
  function record(name, failed) {
    aggregate?.record(name, failed)
    const paths = failed ? failures : loaded
    if (paths.has(name)) return
    if (paths.size >= (failed ? 100 : 3000) || (!failed && length + name.length > (aggregate ? 12_000 : 120_000))) {
      truncated = true
      return
    }
    paths.add(name)
    if (!failed) length += name.length
  }
  function localPath(request) {
    const url = new URL(request.url())
    let name = url.pathname.slice(1)
    try { name = decodeURIComponent(name) } catch { /* 格式错误的本地地址仍保留失败记录。 */ }
    if (!name || name.endsWith('/')) name += 'index.html'
    if (name.length > 512 || /[\x00-\x1f\\?#]/.test(name) || name.split('/').some(part => !part || part === '..' || part === '.')) {
      truncated = true
      return null
    }
    return name
  }
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.protocol !== 'http:' || url.origin !== origin) return
    requests.add(request)
    pending++
    lastActivity = Date.now()
  })
  page.on('response', response => {
    const request = response.request()
    if (!requests.has(request)) return
    const name = localPath(request)
    if (response.status() >= 400) record(name || '[路径异常]', true)
    if (!name || request.method() !== 'GET') return
    const headers = response.headers()
    const range = /^bytes 0-(\d+)\/(\d+)$/.exec(headers['content-range'] || '')
    if ((response.status() === 200 && !headers['content-range']) ||
        (response.status() === 206 && range && Number(range[1]) + 1 === Number(range[2]))) complete.set(request, name)
  })
  function finish(request, failed) {
    if (!requests.delete(request)) return
    pending--
    lastActivity = Date.now()
    if (failed && request.failure()?.errorText !== 'net::ERR_ABORTED') record(localPath(request) || '[路径异常]', true)
    if (!failed && complete.has(request)) record(complete.get(request), false)
  }
  page.on('requestfinished', request => finish(request, false))
  page.on('requestfailed', request => finish(request, true))
  return {
    record,
    // 允许输入后的过场动画延迟请求。持续联网的游戏也只等待有限时间。
    async settle(deadline = Infinity) {
      const start = Date.now()
      while (Date.now() < Math.min(deadline, start + 2200)) {
        if (Date.now() - start >= 1000 && !pending && Date.now() - lastActivity >= 250) return
        await delay(100)
      }
    },
    report: () => ({ local_loaded: [...loaded].sort(), local_failures: [...failures].sort(), local_loaded_truncated: truncated || !!pending }),
  }
}

// 单独记录每次操作后发起的请求。未出现新请求可能是资源已预载，不能由此宣称覆盖了该关卡。
async function probeStages(browser, origin, stages, aggregate, initial) {
  const deadline = Date.now() + 10_000
  const reports = []
  const entry = origin + '/index.html'
  // 选关页需先点开始时，在单独的上下文取索引，避免影响主页面的截图和验收结论。
  if (stages?.menu) {
    const session = await openReplay(browser, origin)
    const observed = observeResources(session.page, origin, aggregate)
    try {
      await session.page.goto(entry, { waitUntil: 'load', timeout: 2500 })
      stages = await enterMenu(session.page, entry, stages.menu, deadline)
      for (const name of observed.report().local_loaded) initial.add(name)
    } catch {
      return { stage_probes: [], stage_probes_truncated: true }
    } finally {
      await session.context.close()
    }
  }
  let truncated = !!stages?.truncated
  for (const target of stages?.controls || []) {
    if (deadline - Date.now() < 1500) { truncated = true; break }
    let session, observed, timer
    const row = probeRow(target)
    try {
      session = await openReplay(browser, origin)
      // 即使页面在事件处理过程中卡住，也将关闭本次临时上下文，保留主回放。
      timer = setTimeout(() => { void session.context.close().catch(() => {}) }, Math.max(1, deadline - Date.now()))
      const { page, navigations } = session
      await page.goto(origin + '/index.html', { waitUntil: 'load', timeout: Math.max(1, Math.min(2500, deadline - Date.now())) })
      if (navigations.size || URL.parse(page.url())?.origin !== origin) continue
      if (stages.menu) await enterMenu(page, entry, stages.menu, deadline)
      await page.waitForFunction(stageControls, { entry, target }, { timeout: Math.max(1, Math.min(1200, deadline - Date.now())) })
      // 控件出现后才记录新请求，避免把等待渲染时的首屏资源算成选关结果。
      observed = observeResources(page, origin, aggregate)
      if (!await page.evaluate(stageControls, { entry, target, activate: true })) continue
      await observed.settle(deadline)
    } catch {
      // 控件重载后可能消失，或游戏有自己的选关流程。记录未覆盖，不影响主回放的断言。
      row.truncated = true
    } finally {
      clearTimeout(timer)
      if (observed) {
        const result = observed.report()
        row.local_loaded = result.local_loaded.filter(name => !initial.has(name))
        row.local_failures = result.local_failures
        row.truncated ||= result.local_loaded_truncated || Date.now() >= deadline
        if (row.local_failures.length || session.errors.size || session.navigations.size || row.truncated) row.status = 'incomplete'
        else if (row.local_loaded.length) row.status = 'observed'
      }
      truncated ||= row.truncated
      reports.push(row)
      await session?.context.close().catch(() => {})
    }
  }
  return { stage_probes: reports, stage_probes_truncated: truncated }
}

// 主回放和每次关卡探测各用独立上下文，不共享存档、缓存和弹窗。始终沿用断网沙箱及同源限制。
async function openReplay(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: false })
  const page = await context.newPage()
  const origins = new Set(), navigations = new Set(), errors = new Set()
  const session = { context, page, origins, navigations, errors, hostRedirect: null }
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
    if (/^https?:$/.test(url.protocol)) {
      if (origins.size < 100) origins.add(url.origin)
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        if (navigations.size < 30) navigations.add(url.origin)
        if (/^(?:www\.)?poki\.com$/.test(url.hostname) && /^\/sitelock\/?$/.test(url.pathname)) session.hostRedirect = url.origin + url.pathname
      }
    }
    return route.abort('internetdisconnected')
  })
  await context.routeWebSocket('**/*', socket => {
    const url = new URL(socket.url())
    if (url.host !== new URL(origin).host && origins.size < 100) origins.add(url.origin)
    return socket.close()
  })
  context.on('page', popup => { if (popup !== page) void popup.close().catch(() => {}) })
  page.on('pageerror', error => {
    // 异常可能附带网址，只保留来源和路径，避免将查询参数带入工厂报告。
    if (errors.size < 20) errors.add(error.message.replace(/https?:\/\/[^\s"'<>]+/gi, text => {
      const url = URL.parse(text)
      return url ? url.origin + url.pathname : ''
    }).slice(0, 240))
  })
  return session
}

async function observe(outputName, steps) {
  const server = createServer(serveFile)
  let browser
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
    const origin = `http://127.0.0.1:${server.address().port}`
    browser = await launchBrowser()
    const session = await openReplay(browser, origin)
    const { page, origins, navigations, errors } = session
    const resources = observeResources(page, origin)
    let entryStatus = null
    page.on('response', response => {
      const url = new URL(response.url()), request = response.request()
      if (entryStatus === null && url.origin === origin && url.pathname === '/index.html' &&
          request.isNavigationRequest() && request.frame() === page.mainFrame()) entryStatus = response.status()
    })
    const deadline = Date.now() + 10_000
    await page.goto(origin + '/index.html', { waitUntil: 'commit', timeout: 7_000 }).catch(() => {})
    while (!session.hostRedirect && !navigations.size && Date.now() < deadline) await delay(250)
    const initial = new Set(resources.report().local_loaded)
    const stages = !navigations.size && URL.parse(page.url())?.origin === origin
      ? await stagePlan(page, origin + '/index.html').catch(() => null) : null
    // 只对本地原入口执行调用方给出的操作；站点跳转后的错误页和浏览器自带小游戏均不能通过验收。
    const checks = URL.parse(page.url())?.origin === origin ? await performActions(page.mainFrame(), steps) :
      steps.slice(0, 1).map(step => ({ action: step.action, passed: false }))
    const firstPlay = checks.findIndex(check => ['click', 'tap', 'press'].includes(check.action))
    if (firstPlay >= 0) await resources.settle()
    const state = await inspectFrames(page, origin)
    const bracketedPlay = firstPlay > 0 && checks.slice(0, firstPlay).some(check => check.action === 'expect') && checks.at(-1)?.action === 'expect'
    const { hostRedirect } = session
    const report = { entry_status: entryStatus, ...state, external_origins: [...origins].sort(),
      external_navigation_origins: [...navigations].sort(), host_redirect: hostRedirect, page_errors: [...errors], checks,
      gameplay_verified: bracketedPlay && checks.some(check => check.state_changed) && checks.length === steps.length &&
        checks.every(check => check.passed) && !hostRedirect && URL.parse(page.url())?.origin === origin }
    // 截图是启动状态的证据；只有能复现具体操作的独立验收才可确认玩法。
    if (await page.screenshot({ path: '/result/replay.png', timeout: 2500 }).then(() => true, () => false)) report.screenshot = 'replay.png'
    // 原回放的验收证据在此冻结。后续探测只补充资源回执，不能替代玩家操作或改写玩法结论。
    await session.context.close()
    const probes = await probeStages(browser, origin, !navigations.size && stages, resources, initial)
    Object.assign(report, resources.report(), probes)
    await writeFile(path.join('/result', outputName), JSON.stringify(report, null, 2) + '\n', 'utf8')
  } finally {
    await browser?.close()
    await new Promise(resolve => server.close(resolve))
  }
}

try {
  if (process.argv[2] === '--worker') {
    if (fileURLToPath(import.meta.url) !== '/opt/tools/replay-portal.mjs') throw new Error('离线回放需要由隔离启动器执行')
    const name = process.argv[3]
    if (!name || name !== path.basename(name) || !/\.json$/i.test(name)) throw new Error('回放报告应为 JSON 文件')
    await observe(name, parseActions(process.argv[4]))
  } else {
    const [directory, filename, actions = '[]'] = process.argv.slice(2)
    if (!directory || !filename || !/\.json$/i.test(filename)) throw new Error('用法：node replay-portal.mjs <游戏目录> <输出 JSON> [步骤 JSON 数组]')
    const steps = parseActions(actions)
    const input = await realpath(directory), entry = await realpath(path.join(input, 'index.html')), output = path.resolve(filename)
    if (!entry.startsWith(input + path.sep) || !(await stat(entry)).isFile()) throw new Error('游戏目录内缺少可读取的 index.html')
    await runBrowserWorker(import.meta.url, [path.basename(output), JSON.stringify(steps)], { input, output: path.dirname(output), network: false })
    console.log('离线启动回放报告已写入 ' + output)
  }
} catch (error) {
  console.error('离线启动回放失败：' + String(error.stderr || error.message).split('\n').slice(0, 3).join(' ').slice(0, 380))
  process.exitCode = 1
}
