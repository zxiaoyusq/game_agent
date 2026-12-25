// 只保存官方详情页正常试玩时实际送达的构建响应。浏览器不重发 CDN 请求，不写入会话或查询参数。
import { createHash } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { launchBrowser, runBrowserWorker, unityResponseReader } from './portal-sandbox.mjs'
import { authorizedStages, parseActions, performActions, probePortalStages } from './portal-actions.mjs'

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const pokiLauncher = new RegExp('^/[0-9]+/(' + uuid + ')$')
const pokiDocument = new RegExp('^/' + uuid + '/index\\.html$')
const maxMember = 500_000_000
const maxTotal = 2_000_000_000
const timeBudget = 90_000
const credentialKey = /^(?:token|auth|jwt|credential|cookie|session(?:id|key)?|ticket|password|secret|signature|sig|api[_-]?key|(?:access|refresh|id|auth|csrf|xsrf)[_-]?token|x-(?:amz|goog)-.*)$/i
const sessionPayload = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\bBearer +[\w.+/=-]{24,}|(?:[?&](?:access[_-]?token|refresh[_-]?token|session[_-]?id|x-amz-signature)=|["'](?:access[_-]?token|refresh[_-]?token|session[_-]?id|api[_-]?key|authorization)["']\s*:\s*["'])[\w.+/%=-]{20,}/i
const publicError = /Sorry! .{1,100} has moved|sorry, you have been blocked|access denied|403 forbidden|404 not found|verify you are human|checking your browser|this game (?:is only available|can only be played)|请验证您是真人/i

function publicUrl(value) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return null
  return url
}

function urlPath(url) {
  return url ? url.origin + url.pathname : null
}

function checkedInput(platform, detailValue, sourceValue) {
  const detail = publicUrl(detailValue)
  const source = publicUrl(sourceValue)
  if (!detail || !source || [detail, source].some(u => u.search || u.hash)) throw new Error('请输入没有查询、片段和凭据的官方 HTTPS 地址')
  if (platform === 'crazygames') {
    const slug = /^\/game\/([a-z0-9-]+)$/.exec(detail.pathname)?.[1]
    if (detail.hostname !== 'www.crazygames.com' || !slug || source.hostname !== slug + '.game-files.crazygames.com' ||
        !new RegExp('^/' + slug + '/[0-9]+/index\\.html$').test(source.pathname)) throw new Error('CrazyGames 详情页游戏标识和发行目录须完全一致')
    return { platform, detail, source, slug, host: source.hostname }
  }
  const slug = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?g\/([a-z0-9-]+)$/.exec(detail.pathname)?.[1]
  const id = pokiLauncher.exec(source.pathname)?.[1]
  if (platform !== 'poki' || detail.hostname !== 'poki.com' || !slug || source.hostname !== 'games.poki.com' || !id) throw new Error('请输入 Poki 官方详情页及该页声明的启动器地址')
  return { platform, detail, source, slug, host: id + '.gdn.poki.com' }
}

// 每个 URL 片段单独解码。拒绝会改变目录层级、隐藏目录、Windows 保留名和二次编码的歧义路径。
function memberPath(url, base) {
  if (!url || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null
  const encoded = url.pathname.slice(base.pathname.length)
  if (!encoded || encoded.length > 3072) return null
  let parts
  try { parts = encoded.split('/').map(decodeURIComponent) } catch { return null }
  if (parts.some(s => !s || s.startsWith('.') || /[\\/<>:"|?*\x00-\x1f\x7f]/.test(s) || /%[\da-f]{2}/i.test(s) ||
      /[. ]$/.test(s) || /^(?:con|prn|aux|nul|(?:com|lpt)[1-9])(?:\.|$)/i.test(s) || Buffer.byteLength(s) > 255)) return null
  const name = parts.join('/')
  return name.length <= 1024 ? name : null
}

function requestFrame(request) {
  try { return request.frame() } catch { return null }
}

function sameDetail(frame, spec) {
  const u = publicUrl(frame?.url() || '')
  // 门户可能按浏览器语言切换 Poki 详情页语言，游戏标识必须相同。
  return Boolean(u && u.origin === spec.detail.origin && (u.pathname === spec.detail.pathname ||
    (spec.platform === 'poki' && new RegExp('^/(?:[a-z]{2}(?:-[a-z]{2})?/)?g/' + spec.slug + '$').test(u.pathname))))
}

function matchesParent(frame, spec, page) {
  if (!frame || frame === page.mainFrame() || !sameDetail(page.mainFrame(), spec)) return false
  const parent = frame.parentFrame()
  const u = publicUrl(parent?.url() || '')
  if (!u) return false
  if (spec.platform === 'poki') return urlPath(u) === spec.source.href && parent.parentFrame() === page.mainFrame()
  if (parent === page.mainFrame()) return true
  return parent.parentFrame() === page.mainFrame() && u.hostname === 'games.crazygames.com' &&
    new RegExp('^/(?:[a-z]{2}(?:_[A-Z]{2})?/)?' + spec.slug + '/index\\.html$').test(u.pathname)
}

// 第三方网站与服务不参与文件采集，允许官方页面及其静态域正常下发 SDK 和游戏数据。
function officialHost(url, platform) {
  if (!url) return false
  const domains = platform === 'crazygames' ? ['crazygames.com'] : ['poki.com', 'poki-cdn.com', 'poki-gdn.com']
  return domains.some(d => url.hostname === d || url.hostname.endsWith('.' + d))
}

const require = createRequire(import.meta.url)
let pngReader
// WebGL 的绘图缓冲区在合成后可被清空。读取浏览器已合成的截图，避免把画布尺寸等同于游戏画面。
async function hasRenderedCanvas(frame, index, deadline) {
  if (!pngReader) {
    const modules = path.dirname(process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright')
    pngReader = require(path.join(modules, 'playwright-core/lib/utilsBundle.js')).PNG.sync
  }
  const canvas = frame.locator('canvas').nth(index)
  // CPU 受限时合成 WebGL 首帧可能需要数秒。允许单次截图完成，但不延长整轮观察。
  // Playwright 的 timeout 为 0 会取消时限，预算耗尽时直接结束本次采样。
  const timeout = Math.min(15_000, deadline - Date.now())
  if (timeout <= 0) return false
  const screenshot = await canvas.screenshot({timeout, scale: 'css'})
  const {width, height, data} = pngReader.read(screenshot)
  const colors = new Set()
  for (let row = 1; row < 24; row++) {
    for (let col = 1; col < 24; col++) {
      const index = 4 * (Math.floor(height * row / 24) * width + Math.floor(width * col / 24))
      colors.add(data.readUInt32LE(index))
      if (colors.size > 3) return true
    }
  }
  return false
}

export async function inspectSurface(frame, canvasSeen, deadline) {
  const result = await frame.evaluate(() => {
    const body = document.body
    if (!body) return null
    const visible = el => {
      const r = el.getBoundingClientRect()
      return r.width >= 4 && r.height >= 4 && getComputedStyle(el).visibility !== 'hidden'
    }
    const raw = (body.innerText || '').trim()
    const canvases = [...body.querySelectorAll('canvas')]
    const canvasIndex = canvases.findIndex(el => visible(el) && el.offsetWidth >= 64 && el.offsetHeight >= 64)
    const canvas = canvases[canvasIndex]
    const controls = [...body.querySelectorAll('button,[role="button"],input,select,a:not([href])')].filter(visible).length
    const graphic = [...body.querySelectorAll('svg,img,[role="application"]')].some(visible)
    const viewport = {width: innerWidth, height: innerHeight}
    const hud = raw.length >= 8 && (controls >= 1 || graphic || (canvas && raw.length >= 35))
    return {kind: canvas ? 'canvas' : hud ? 'dom' : 'blank', ...viewport, controls, canvasIndex, rendered_pixels: false,
      visible_text_chars: Math.min(raw.length, 10000), visible: Boolean(hud), text: raw.slice(0, 340), title: document.title.slice(0, 120)}
  }).catch(() => null)
  if (result?.kind === 'canvas') {
    result.rendered_pixels = canvasSeen || await hasRenderedCanvas(frame, result.canvasIndex, deadline).catch(error => {
      // 把超时与采到纯色画面分开记录，不保存浏览器异常正文或截图。
      if (error.name === 'TimeoutError') result.screenshot_timeout = true
      return false
    })
    result.visible ||= result.rendered_pixels
  }
  if (result) {
    delete result.canvasIndex
    if (result.width < 64 || result.height < 64) result.visible = false
  }
  return result
}

function budgetReason(entry, accepted, surface) {
  if (!entry) return 'no_game_document'
  if (!accepted) return 'game_document_unavailable'
  return surface?.visible ? 'time_budget' : 'blank_surface'
}

async function observe(spec, steps, probeStages) {
  const browser = await launchBrowser()
  try {
    const context = await browser.newContext({ viewport: {width: 1440, height: 900}, locale: 'en-US', acceptDownloads: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const deadline = Date.now() + timeBudget
    const report = {entry: null, loaded: false, files: [], external_origins: [], failures: [], surface: null, actions: [], page_status: null, entry_status: null, stop_reason: 'no_game_document'}
    if (probeStages) Object.assign(report, { stage_probes: [], stage_probes_truncated: true })
    const files = new Map(), origins = new Set(), failures = new Map(), jobs = new Set(), pending = new Set(), conflicts = new Set()
    let game = null, base = null, cacheBytes = 0, lastActivity = Date.now(), surfaceSince = 0, nextAction = 0, restricted = false
    let documentAccepted = false, stopped = false, actionsFailed = false, canvasSeen = false
    function fail(name, reason, status = null) {
      const key = reason + ' ' + (name || '')
      if (failures.size >= 50_000 || failures.has(key)) return
      failures.set(key, {path: name, reason, ...(status !== null && {status})})
    }
    function isGameFrame(frame) {
      for (let f = frame; f && f !== page.mainFrame(); f = f.parentFrame()) if (f === game) return true
      return false
    }
    function currentEntry(frame) {
      return frame && frame === game && !frame.isDetached() && !restricted &&
        urlPath(publicUrl(frame.url())) === report.entry && matchesParent(frame, spec, page)
    }
    function markEntry(request, url) {
      if (!url || !request.isNavigationRequest() || request.resourceType() !== 'document' || url.hostname !== spec.host) return
      const frame = requestFrame(request)
      if (!matchesParent(frame, spec, page)) return
      const candidate = urlPath(url)
      if (spec.platform === 'poki' ? !pokiDocument.test(url.pathname) : candidate !== spec.source.href) return
      if (report.entry && report.entry !== candidate) { fail(null, '同次试玩出现多个发布版本'); restricted = true; return }
      report.entry = candidate
      base = new URL('.', candidate)
      game = frame
    }
    function inRelease(request, url) {
      return game && base && isGameFrame(requestFrame(request)) && url?.origin === base.origin && url.pathname.startsWith(base.pathname)
    }
    // 必须在导航前启用，才能关联已匹配游戏文档和同一帧内的大文件响应。
    const readBuffered = await unityResponseReader(page, () => report.entry).catch(() => null)
    await context.route('**/*', route => {
      const req = route.request(), url = publicUrl(req.url())
      if (['data:', 'blob:'].some(prefix => req.url().startsWith(prefix))) return route.continue()
      if (officialHost(url, spec.platform) && ['GET', 'HEAD'].includes(req.method())) return route.continue()
      if (url && isGameFrame(requestFrame(req)) && origins.size < 256) origins.add(url.origin)
      return route.abort('blockedbyclient')
    })
    await context.routeWebSocket('**/*', socket => socket.close())
    context.on('page', popup => { if (popup !== page) void popup.close().catch(() => {}) })
    page.on('request', req => {
      const u = publicUrl(req.url())
      markEntry(req, u)
      if (req.method() === 'GET' && inRelease(req, u)) { pending.add(req); lastActivity = Date.now() }
      else if (u && game && isGameFrame(requestFrame(req)) && u.origin !== base.origin && origins.size < 256) origins.add(u.origin)
    })
    page.on('requestfailed', req => {
      if (!pending.delete(req)) return
      lastActivity = Date.now()
      fail(memberPath(publicUrl(req.url()), base), '游戏请求未完成')
    })

    // 同一路径的并发响应都做指纹比较；发现内容歧义便移除文件，避免哪个请求最后完成就覆盖结果。
    async function save(response) {
      const req = response.request(), u = publicUrl(req.url())
      markEntry(req, u)
      if (req.method() !== 'GET' || !inRelease(req, u)) return
      const name = memberPath(u, base)
      if (!name) { fail(null, '资源相对路径不安全'); return }
      if ([...u.searchParams.keys()].some(k => credentialKey.test(k))) { fail(name, '跳过含凭据参数的请求'); return }
      const status = response.status(), headers = response.headers()
      const isEntry = urlPath(u) === report.entry && req.isNavigationRequest()
      if (isEntry) report.entry_status = status
      if (status !== 200 && status !== 206) {
        fail(name, '游戏响应状态异常', status)
        if (isEntry && status >= 400) restricted = true
        return
      }
      const range = /^bytes 0-(\d+)\/(\d+)$/i.exec(headers['content-range'] || '')
      if ((status === 206 || headers['content-range']) && (!range || Number(range[1]) + 1 !== Number(range[2]) || Number(range[2]) > maxMember)) {
        fail(name, '仅收到部分字节', status); return
      }
      if (Number(headers['content-length']) > maxMember) { fail(name, '资源超过单文件上限'); return }
      if (headers['content-type']?.includes('text/html') && !/\.x?html?$/i.test(name)) { fail(name, '资源返回 HTML 提示页'); return }
      let bytes
      try {
        bytes = await response.body()
      } catch (error) {
        const evicted = /evicted from inspector cache/i.test(error.message)
        if (evicted && readBuffered && requestFrame(req) === game && currentEntry(game)) {
          bytes = await readBuffered(response).catch(() => null)
        }
        if (!bytes) {
          fail(name, evicted ? '浏览器已清除缓存中的响应体' : '浏览器未提供完整响应体', status)
          return
        }
        report.buffered_responses = (report.buffered_responses || 0) + 1
      }
      if (bytes.length > maxMember || (range && bytes.length !== Number(range[2]))) { fail(name, '响应体长度异常'); return }
      if (isEntry) {
        const html = bytes.toString('utf8')
        if (!bytes.length || publicError.test(html.slice(0, 100_000).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''))) {
          restricted = true; fail(name, '入口返回空页面或访问提示页', status); return
        }
        // 原字节不能删改；若公开 HTML 内实际带有会话字面值，整个入口舍弃。
        if (sessionPayload.test(html)) { restricted = true; fail(name, '入口含会话数据'); return }
      }
      const digest = createHash('sha256').update(bytes).digest('hex')
      const dest = path.join('/result/files', name), prior = files.get(name)
      if (conflicts.has(name)) return
      if (prior) {
        if (prior.sha256 !== digest) {
          conflicts.add(name); files.delete(name)
          fail(name, '同一发布路径对应不同字节')
          await rm(dest, {force: true})
        }
        return
      }
      if (files.size >= 50_000 || cacheBytes + bytes.length > maxTotal) { fail(name, '已达工程文件读取上限'); return }
      cacheBytes += bytes.length
      files.set(name, {path: name, url: urlPath(u), bytes: bytes.length, sha256: digest})
      try {
        await mkdir(path.dirname(dest), {recursive: true})
        if (!conflicts.has(name)) await writeFile(dest, bytes, {flag: 'wx'})
        if (conflicts.has(name)) await rm(dest, {force: true})
        if (isEntry && !conflicts.has(name)) documentAccepted = true
      } catch {
        files.delete(name); fail(name, '无法写入安全的相对路径')
      }
    }
    page.on('response', res => {
      if (stopped) return
      const req = res.request(), u = publicUrl(req.url())
      markEntry(req, u)
      if (!inRelease(req, u) || req.method() !== 'GET') return
      const job = save(res).catch(() => fail(null, '读取游戏响应时失败'))
      jobs.add(job)
      void job.finally(() => { pending.delete(req); jobs.delete(job); lastActivity = Date.now() })
    })
    try { report.page_status = (await page.goto(spec.detail.href, {waitUntil: 'domcontentloaded', timeout: 30_000}))?.status() ?? null }
    catch { /* 只要 DOM 已建立，就仍可能继续创建游戏框架。 */ }
    let portalStarted = false
    while (Date.now() < deadline) {
      if (restricted || ((report.page_status || 0) >= 400)) { report.stop_reason = 'access_or_error_page'; break }
      if (!game && !portalStarted) {
        const portalText = await page.locator('body').innerText({timeout: 350}).catch(() => '')
        if (publicError.test(portalText.slice(0, 400))) { report.stop_reason = 'access_or_error_page'; break }
        const play = page.getByRole('button', {name: /^(?:play(?: now| game)?|start game|立即玩|开始游戏|玩游戏|立即开始)$/i})
        if (sameDetail(page.mainFrame(), spec) && await play.count() === 1 && await play.isVisible()) {
          portalStarted = await play.click({timeout: 1000}).then(() => true).catch(() => false)
        }
      }
      if (documentAccepted && currentEntry(game)) {
        const frame = game
        const surface = await inspectSurface(frame, canvasSeen, deadline)
        if (surface?.screenshot_timeout) report.screenshot_timeouts = (report.screenshot_timeouts || 0) + 1
        // 等待截图期间可能发生导航。旧帧的像素不能作为新入口的启动证据。
        if (!currentEntry(frame)) {
          report.surface = null
          canvasSeen = false
          surfaceSince = 0
          await delay(400)
          continue
        }
        canvasSeen ||= Boolean(surface?.rendered_pixels)
        if (surface) {
          const errorPage = publicError.test(surface.text) || publicError.test(surface.title)
          delete surface.text; delete surface.title
          report.surface = surface
          if (errorPage) { fail('index.html', '游戏帧显示访问或错误提示'); report.stop_reason = 'access_or_error_page'; break }
          if (surface.visible) {
            if (!surfaceSince) surfaceSince = Date.now()
            if (nextAction < steps.length && !actionsFailed && Date.now() - surfaceSince >= 1_500) {
              const [outcome] = await performActions(game, [steps[nextAction]])
              // 加载画面也可能已经画出 canvas。仅重复读取首条前置断言，绝不重放可能生效过的玩家操作。
              const startupPending = nextAction === 0 && outcome.action === 'expect' && !outcome.passed && Date.now() - surfaceSince < 35_000
              if (!startupPending) {
                nextAction++
                report.actions.push(outcome)
                actionsFailed = !outcome.passed
              }
              lastActivity = Date.now()
            }
            if ((nextAction === steps.length || actionsFailed) && !pending.size && !jobs.size && Date.now() - surfaceSince >= 12_000 && Date.now() - lastActivity >= 3_000) {
              if (probeStages && !steps.length) {
                Object.assign(report, await probePortalStages({
                  frame, detail: spec.detail.href, entry: report.entry, deadline,
                  valid: () => currentEntry(frame),
                  snapshot: () => ({ loaded: new Set(files.keys()), pending: pending.size + jobs.size, lastActivity,
                    failed: new Set([...failures.values()].map(row => row.path).filter(Boolean)) }),
                }))
              }
              report.stop_reason = 'idle_after_surface'; break
            }
          }
        }
      }
      await delay(400)
    }
    if (restricted) report.stop_reason = 'access_or_error_page'
    if (Date.now() >= deadline && report.stop_reason !== 'access_or_error_page') {
      report.stop_reason = budgetReason(report.entry, documentAccepted, report.surface)
    }
    if (report.stop_reason === 'no_game_document' && report.page_status === null) report.stop_reason = 'portal_unavailable'
    stopped = true
    // 先给已收到头部的响应收尾；结束后仍无完整字节的资源在缺口表中逐项登记。
    if (jobs.size) await Promise.race([Promise.allSettled([...jobs]), delay(4_000)])
    for (const req of pending) fail(memberPath(publicUrl(req.url()), base), '观察结束时资源仍在加载')
    await context.close()
    await Promise.allSettled([...jobs])
    while (nextAction < steps.length) report.actions.push({action: steps[nextAction++].action, passed: false, reason: '未到达可操作的游戏状态'})
    report.loaded = Boolean(documentAccepted && files.has('index.html') && report.surface?.visible && report.stop_reason !== 'access_or_error_page')
    report.files = [...files.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
    report.external_origins = [...origins].sort()
    report.failures = [...failures.values()]
    await writeFile('/result/observation.json', JSON.stringify(report,null,2) + '\n', {flag: 'wx'})
  } finally { await browser.close() }
}

async function main() {
  const worker = process.argv[2] === '--worker'
  const [platform, detail, source, fourth, fifth] = process.argv.slice(worker ? 3 : 2)
  const spec = checkedInput(platform, detail, source)
  const steps = parseActions(worker ? fourth : fifth)
  if (worker) {
    if (fileURLToPath(import.meta.url) !== '/opt/tools/observe-portal.mjs') throw new Error('试玩观察需要由隔离启动器执行')
    await observe(spec, steps, fifth === '1' && !steps.length)
  }
  else {
    if (!fourth) throw new Error('请提供新的临时输出目录')
    // 只向隔离器传入当前页的授权判断，不挂载部署配置，也不读取调用者额外提供的授权参数。
    const enabled = authorizedStages(detail, steps)
    await runBrowserWorker(import.meta.url, [platform, detail, source, JSON.stringify(steps), enabled ? '1' : '0'],
      {output: fourth, network: true})
    console.log('官方详情页试玩观察已完成，请查看 observation.json')
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) await main().catch(error => {
  // 隔离器错误含子进程命令，不转录其中的环境、会话、URL 或浏览器内部消息。
  console.error(error.cmd ? '隔离试玩观察未完成，请检查浏览器运行环境和时限' : String(error.message).slice(0, 180))
  process.exitCode = 1
})
