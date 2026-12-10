// 在断网沙箱里原样启动 HTML5 发布包，记录画面、资源缺失、外部依赖及站点跳转。
import { createServer } from 'node:http'
import { open, realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync, constants as zlibConstants } from 'node:zlib'
import { parseActions, performActions } from './portal-actions.mjs'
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

async function observe(outputName, steps) {
  const server = createServer(serveFile)
  let browser
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
    const origin = `http://127.0.0.1:${server.address().port}`
    browser = await launchBrowser()
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: false })
    const page = await context.newPage()
    const failures = new Set(), origins = new Set(), navigations = new Set(), errors = new Set()
    let entryStatus = null, hostRedirect = null
    // 网络命名空间已断开公网。路由同时记录尝试访问的来源，不向目标站点发送请求。
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url())
      if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
      if (/^https?:$/.test(url.protocol)) {
        if (origins.size < 100) origins.add(url.origin)
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
          if (navigations.size < 30) navigations.add(url.origin)
          if (/^(?:www\.)?poki\.com$/.test(url.hostname) && /^\/sitelock\/?$/.test(url.pathname)) hostRedirect = url.origin + url.pathname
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
    page.on('response', response => {
      const url = new URL(response.url()), request = response.request()
      if (url.origin !== origin) return
      if (entryStatus === null && url.pathname === '/index.html' && request.isNavigationRequest() && request.frame() === page.mainFrame()) entryStatus = response.status()
      if (response.status() >= 400 && failures.size < 100) failures.add(url.pathname.slice(1))
    })
    page.on('requestfailed', request => {
      const url = new URL(request.url())
      if (url.origin === origin && request.failure()?.errorText !== 'net::ERR_ABORTED' && failures.size < 100) failures.add(url.pathname.slice(1))
    })
    page.on('pageerror', error => {
      // 异常可能附带网址，只保留来源和路径，避免将查询参数带入工厂报告。
      if (errors.size < 20) errors.add(error.message.replace(/https?:\/\/[^\s"'<>]+/gi, text => {
        const url = URL.parse(text)
        return url ? url.origin + url.pathname : ''
      }).slice(0, 240))
    })
    const deadline = Date.now() + 10_000
    await page.goto(origin + '/index.html', { waitUntil: 'commit', timeout: 7_000 }).catch(() => {})
    while (!hostRedirect && !navigations.size && Date.now() < deadline) await delay(250)
    // 只对本地原入口执行调用方给出的操作；站点跳转后的错误页和浏览器自带小游戏均不能通过验收。
    const checks = URL.parse(page.url())?.origin === origin ? await performActions(page.mainFrame(), steps) :
      steps.slice(0, 1).map(step => ({ action: step.action, passed: false }))
    const state = await inspectFrames(page, origin)
    const firstPlay = checks.findIndex(check => ['click', 'tap', 'press'].includes(check.action))
    const bracketedPlay = firstPlay > 0 && checks.slice(0, firstPlay).some(check => check.action === 'expect') && checks.at(-1)?.action === 'expect'
    const report = { entry_status: entryStatus, ...state, local_failures: [...failures].sort(), external_origins: [...origins].sort(),
      external_navigation_origins: [...navigations].sort(), host_redirect: hostRedirect, page_errors: [...errors], checks,
      gameplay_verified: bracketedPlay && checks.some(check => check.state_changed) && checks.length === steps.length &&
        checks.every(check => check.passed) && !hostRedirect && URL.parse(page.url())?.origin === origin }
    // 截图是启动状态的证据；只有能复现具体操作的独立验收才可确认玩法。
    if (await page.screenshot({ path: '/result/replay.png', timeout: 2500 }).then(() => true, () => false)) report.screenshot = 'replay.png'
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
