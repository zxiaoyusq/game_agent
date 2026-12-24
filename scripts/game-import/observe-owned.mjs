// 只访问管理员登记的自有静态发布目录。Chromium 断网运行，通过专用套接字向宿主请求本次游戏文件。
import { createHash } from 'node:crypto'
import dns from 'node:dns/promises'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { createServer, get as localGet } from 'node:http'
import { get as httpsGet } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createBrotliDecompress, createGunzip } from 'node:zlib'
import { enterMenu, probeRow, stageControls, stagePlan } from './portal-actions.mjs'
import { launchBrowser, runBrowserWorker } from './portal-sandbox.mjs'

const maxMember = 100_000_000
const maxBytes = 500_000_000
const maxFiles = 10_000
const gameAsset = /\.(gb|glb|gltf|bin|json|png|jpe?g|webp|avif|ktx2?|dds|basis|ogg|wav|mp3|m4a|atlas|fnt|obj|mtl|fbx|dae|webm|mp4|wasm|data|tmx|tmj|tsj|pack|bundle|tilemap|dat|unityweb)$/i
const browserAsset = /\.(m?js|cjs|css|svg|gif|ico|txt|xml|woff2?|ttf|otf|webmanifest|gz|br|skel|zip|pck|arcd|arci|dmanifest|plist)$/i
const restricted = /(?:^|[./_-])(?:auth(?:orization)?|credentials?|passwd|passwords?|tokens?|secrets?|api[-_]?key|private|cookies?|sessions?|id_rsa|node_modules|package(?:-lock)?|ads?|adverts?|purchases?|payments?|checkout|orders?|rewarded)(?:[./_-]|$)/i
const sessionPayload = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\bBearer +[\w.+/=-]{24,}|["'](?:access[_-]?token|refresh[_-]?token|session[_-]?id|api[_-]?key|authorization)["']\s*:\s*["'][\w.+/%=-]{16,}/i

// 对发布根、一级游戏名和固定入口逐项核对，禁止借子域、端口或 URL 规范化扩大授权。
export function authorizedEntry(value) {
  const url = URL.parse(value)
  const roots = (process.env.GAME_IMPORT_OWNED_ROOTS || '').split(',').map(item => item.trim()).filter(Boolean)
  if (!url || value !== url.href || url.protocol !== 'https:' || url.port || url.username || url.password ||
      isIP(url.hostname) || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
      /(?:^|\.)(?:crazygames\.com|poki\.com|y8\.com)$/i.test(url.hostname) ||
      !roots.some(root => /^https:\/\/[a-z0-9.-]+\/(?:[A-Za-z0-9_-]+\/)+$/.test(root) &&
        value.startsWith(root) && /^[A-Za-z0-9_-]{1,100}\/index\.html$/.test(value.slice(root.length)))) {
    throw new Error('只接受已授权发布目录下标准的 HTTPS 游戏入口')
  }
  return url
}

// 同一发布任务只解析一次。任意保留、回环或私网地址都拒绝，避免同一主机在重试时切换到内网。
async function publicAddress(hostname) {
  const denied = new BlockList()
  for (const cidr of [
    '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
    '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
    '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  ]) {
    const [address, bits] = cidr.split('/')
    denied.addSubnet(address, Number(bits))
  }
  const addresses = await dns.lookup(hostname, { family: 4, all: true })
  if (!addresses.length || addresses.some(({ address }) => isIP(address) !== 4 || denied.check(address))) {
    throw new Error('发布站点只允许公网 IPv4 地址')
  }
  return addresses[0].address
}

// 补件仅接受具体静态资产，不能指定额外脚本、查询、隐藏文件、敏感文件或其他目录。
function safeName(name, repair) {
  if (name === 'index.html') return true
  return typeof name === 'string' && name.length <= 512 && !restricted.test(name) &&
    (!repair || !/\.(?:m?js|cjs|tsx?|jsx|html?|php|py|sh)\./i.test(name)) &&
    name.split('/').every(part => !part.startsWith('.') && !/[. ]$/.test(part) &&
      /^[\p{L}\p{N}_@()+ .-]+$/u.test(part) && Buffer.byteLength(part) <= 255) &&
    (gameAsset.test(name) || (!repair && browserAsset.test(name)))
}

export function repairPaths(value) {
  const names = JSON.parse(value)
  if (!Array.isArray(names) || names.length > 65 || !names.every(name => safeName(name, true))) throw new Error('补件清单包含非游戏资产')
  const unique = [...new Set(['index.html', ...names])]
  if (unique.length > 65) throw new Error('每次补件最多核对 64 个资源')
  return unique
}

function member(entry, url) {
  const base = new URL('.', entry)
  if (!url || url.origin !== base.origin || url.username || url.password || url.hash || !url.pathname.startsWith(base.pathname) ||
      (url.search && !/^\?(v|version|hash|t|cache)=(?:[a-f0-9]{1,64}|[0-9.]{1,24})$/i.test(url.search))) return null
  const raw = url.pathname.slice(base.pathname.length)
  if (/%2f|%5c/i.test(raw)) return null
  try {
    const name = decodeURIComponent(raw)
    return safeName(name, false) ? name : null
  } catch { return null }
}

function failure(reason, status, retry = false) {
  return Object.assign(new Error(reason), { reason, status, retry })
}

// 与 deploy/web-runner/published-games.conf 中的发布规则成对维护。
// 仅撤去本站网关紧贴 head 注入的第一段脚本，保留网页原有字节和游戏自己的脚本。
export function publicationEntry(url, headers, body) {
  const policy = "sandbox allow-scripts allow-pointer-lock; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"
  if (!/^\/games\/[A-Za-z0-9_-]+\/index\.html$/.test(url.pathname) ||
      headers['content-security-policy'] !== policy || headers['access-control-allow-origin'] !== '*') return { body }
  const marker = Buffer.from('<head><script src="/game-runtime.js"></script>')
  const start = body.indexOf(marker)
  if (start < 0 || body.indexOf('<head>') !== start) return { body }
  const original = Buffer.concat([body.subarray(0, start + 6), body.subarray(start + marker.length)])
  return { body: original, gateway: { removed: '/game-runtime.js', response_bytes: body.length,
    response_sha256: createHash('sha256').update(body).digest('hex') } }
}

// 从零构造无状态 GET，不透传任何浏览器请求头，不跟随重定向。只接受完整响应，解压后仍受限。
async function readAsset(url, name, deadline, budget) {
  const signal = AbortSignal.timeout(Math.max(1, Math.min(9000, deadline - Date.now())))
  const response = await new Promise((resolve, reject) => {
    // 连接只使用核准的 IPv4，TLS 证书、SNI 和 Host 始终对应原始站点。
    httpsGet(url, {
      signal, family: 4, agent: false, rejectUnauthorized: true, servername: url.hostname,
      headers: { 'Accept-Encoding': 'identity' }, lookup: (_, options, done) => done(null, budget.address, 4),
    }, resolve).on('error', reject)
  })
  const status = response.statusCode
  const headers = response.headers
  const type = headers['content-type'] || 'application/octet-stream'
  try {
    if (status !== 200 && status !== 206) throw failure('发布资源状态异常', status, status === 408 || status >= 500)
    const range = /^bytes 0-(\d+)\/(\d+)$/i.exec(headers['content-range'] || '')
    if ((status === 206 || headers['content-range']) && (!range || Number(range[1]) + 1 !== Number(range[2]))) {
      throw failure('只收到分段响应', status, true)
    }
    if (Number(headers['content-length']) > maxMember) throw failure('文件超出单项预算', status)
    if (name === 'index.html' && !/^(text\/html|application\/xhtml\+xml)\b/i.test(type)) throw failure('入口类型不是 HTML', status)
    if (name !== 'index.html' && /text\/html/i.test(type)) throw failure('游戏资产返回了 HTML', status)
    if (gameAsset.test(name) && /(?:java|ecma)script/i.test(type)) throw failure('游戏数据意外返回脚本', status)
    const encoding = headers['content-encoding']
    if (encoding && !['gzip', 'br', 'identity'].includes(encoding)) throw failure('不支持的响应编码', status)
    const stream = encoding === 'gzip' ? response.pipe(createGunzip()) :
      encoding === 'br' ? response.pipe(createBrotliDecompress()) : response
    if (stream !== response) response.on('error', error => stream.destroy(error))
    let total = 0
    const chunks = []
    for await (const block of stream) {
      total += block.length
      budget.remaining -= block.length
      if (budget.remaining < 0) throw failure('超出发布包总量预算')
      if (total > maxMember) throw failure('文件超出解码预算', status)
      chunks.push(block)
    }
    if (!response.complete || !total || (range && Number(range[2]) !== total)) throw failure('未取得完整内容', status, true)
    const body = Buffer.concat(chunks)
    if (/\.(html|json|m?js|txt)$/i.test(name) && sessionPayload.test(body.toString('utf8'))) throw failure('响应含会话数据', status)
    // 有些静态站把缺件回退为 200 的错误页。关卡配置须能作为 JSON 读取。
    if (/\.(json|gltf|tmj|tsj)$/i.test(name)) {
      try { JSON.parse(body.toString('utf8').replace(/^\uFEFF/, '')) }
      catch { throw failure('关卡配置不是有效的 JSON', status) }
    }
    if (name === 'index.html' && !/<(?:html|body|canvas|script)\b/i.test(body.toString('utf8', 0, 512000))) throw failure('入口不是游戏页面', status)
    return name === 'index.html' ? { ...publicationEntry(url, headers, body), type } : { body, type }
  } finally { response.destroy() }
}

// 同一路径只做一次有界重试。跨关卡复用字节，不重复下载首屏，也不接受同路径的版本冲突。
function assetStore(entry, folder, address) {
  const deadline = Date.now() + 75_000
  let gateway
  const files = new Map(), jobs = new Map(), failures = new Map(), retries = []
  const budget = { remaining: maxBytes, address }
  async function save(name, url) {
    let result
    try {
      result = await readAsset(url, name, deadline, budget)
    } catch (error) {
      if (error.retry === false || Date.now() >= deadline || retries.length >= 64) throw error
      const retry = { path: name, status: error.status, reason: error.reason || '首次请求未完成', recovered: false }
      retries.push(retry)
      await delay(150)
      result = await readAsset(url, name, deadline, budget)
      retry.recovered = true
    }
    if (result.gateway) gateway = result.gateway
    const digest = createHash('sha256').update(result.body).digest('hex')
    const prior = files.get(name)
    if (prior && prior.sha256 !== digest) throw failure('同一发布路径对应不同字节')
    if (!prior) {
      const filename = path.join(folder, name)
      await mkdir(path.dirname(filename), { recursive: true })
      await writeFile(filename, result.body, { flag: 'wx' })
      files.set(name, { path: name, url: url.origin + url.pathname, bytes: result.body.length, sha256: digest })
    }
    return { filename: path.join(folder, name), type: result.type }
  }
  function get(url) {
    const name = member(entry, url)
    if (name && jobs.has(url.href)) return jobs.get(url.href)
    if (!name || Date.now() >= deadline || jobs.size >= maxFiles || budget.remaining <= 0) {
      failures.set(null, { path: null, reason: '文件请求超出范围或预算' })
      return null
    }
    jobs.set(url.href, save(name, url).catch(error => {
      failures.set(name, { path: name, reason: error.reason || '获取发布文件失败', status: error.status })
      return null
    }))
    return jobs.get(url.href)
  }
  return {
    get,
    async finish() {
      await Promise.all(jobs.values())
      return { files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)), failures: [...failures.values()],
        gateway, retries, retried_files: retries.map(row => row.path) }
    },
  }
}

// 浏览器无网络，仅允许在此私有 Unix 套接字上向宿主申请已核准的静态文件。
async function readLocal(url) {
  return await new Promise((resolve, reject) => {
    const req = localGet({ socketPath: '/input/files.sock', path: url.pathname + url.search }, async response => {
      try {
        const chunks = []
        for await (const block of response) chunks.push(block)
        resolve({ status: response.statusCode, contentType: response.headers['content-type'], body: Buffer.concat(chunks) })
      } catch (error) { reject(error) }
    })
    req.on('error', reject)
  })
}

async function observe(entry) {
  const report = { stage_probes: [], stage_probes_truncated: false, blocked_requests: 0, surface: null,
    loaded: false, page_status: null, entry_status: null, stop_reason: 'no_game_document' }
  const browser = await launchBrowser()
  const deadline = Date.now() + 55_000
  const initial = new Set()
  let stages
  // 每关从同一入口重新打开。保存触发动作之后的请求，菜单和启动时的通用文件只计入总清单。
  async function visit(target) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: false })
    const page = await context.newPage()
    const timeout = setTimeout(() => { void context.close().catch(() => {}) }, Math.max(1, deadline - Date.now()))
    const row = target && probeRow(target)
    const loaded = new Set(), missing = new Set()
    let active = false, pending = 0, last = Date.now(), errors = false, requests = 0
    const queue = []
    context.on('page', other => { if (other !== page) void other.close().catch(() => {}) })
    page.on('pageerror', () => { errors = true })
    async function settle(minimum) {
      const start = Date.now()
      while (Date.now() < Math.min(deadline, start + 19000)) {
        if (!pending && Date.now() - last > 450 && Date.now() - start >= minimum) return
        await delay(100)
      }
    }
    try {
      await context.routeWebSocket('**/*', socket => socket.close())
      await context.route('**/*', async route => {
        const req = route.request(), url = URL.parse(req.url())
        const name = member(entry, url)
        let main = false
        try { main = req.frame() === page.mainFrame() } catch { /* 无归属帧的请求一律拒绝。 */ }
        if (!main || !name || req.method() !== 'GET' || (req.isNavigationRequest() && url.href !== entry.href) ||
            ++requests > maxFiles || pending >= 256 || Date.now() >= deadline) {
          report.blocked_requests++
          return route.abort('blockedbyclient').catch(() => {})
        }
        const after = active
        pending++
        try {
          // 大型关卡模型同时到达会放大浏览器与代理的内存开销。多出的请求按原顺序排队。
          if (pending > 4) await new Promise(resolve => queue.push(resolve))
          if (page.isClosed() || Date.now() >= deadline) {
            missing.add(name)
            return route.abort('timedout').catch(() => {})
          }
          const result = await readLocal(url)
          await route.fulfill(result)
          if (result.status !== 200) missing.add(name)
          else if (!target) initial.add(name)
          else if (after && !initial.has(name)) loaded.add(name)
        } catch {
          missing.add(name)
          await route.abort('failed').catch(() => {})
        } finally { pending--; last = Date.now(); queue.shift()?.() }
      })
      const navigation = await page.goto(entry.href, { waitUntil: 'domcontentloaded', timeout: 20_000 })
      if (!target) report.page_status = report.entry_status = navigation?.status() ?? null
      if (navigation?.status() !== 200 || page.url() !== entry.href) throw new Error('游戏入口未正确打开')
      if (!target) {
        await settle(1800)
        report.surface = await page.evaluate(() => {
          const nodes = document.querySelectorAll('canvas,[role="application"],button,select')
          for (const node of nodes) {
            const rect = node.getBoundingClientRect()
            if (node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && rect.width > 0 && rect.height > 0) {
              return { kind: node.matches('canvas') ? 'canvas' : 'dom', visible: true, width: Math.round(rect.width), height: Math.round(rect.height) }
            }
          }
          return null
        })
        report.loaded = Boolean(report.surface)
        report.stop_reason = report.loaded ? 'idle_after_surface' : 'blank_surface'
        stages = await stagePlan(page, entry.href)
        if (stages?.menu) {
          stages = await enterMenu(page, entry.href, stages.menu, deadline)
          await settle(450)
        }
        report.stage_probes_truncated = !!stages?.truncated
      } else {
        if (stages.menu) await enterMenu(page, entry.href, stages.menu, deadline)
        const action = { entry: entry.href, target }
        await page.waitForFunction(stageControls, action, { timeout: 2500 })
        active = true
        if (!await page.evaluate(stageControls, { ...action, activate: true })) return
        await settle(1500)
      }
    } catch {
      if (row) row.truncated = true
      else report.stage_probes_truncated = true
    } finally {
      clearTimeout(timeout)
      if (row) {
        row.local_loaded = [...loaded].sort().slice(0, 128)
        row.local_failures = [...missing].sort().slice(0, 100)
        row.truncated ||= !!pending || loaded.size > 128 || missing.size > 100 || Date.now() >= deadline
        if (missing.size || errors || row.truncated) row.status = 'incomplete'
        else if (loaded.size) row.status = 'observed'
        report.stage_probes.push(row)
        report.stage_probes_truncated ||= row.truncated
      }
      await context.close().catch(() => {})
    }
  }
  try {
    await visit()
    for (const target of stages?.controls || []) {
      if (Date.now() + 2000 >= deadline) { report.stage_probes_truncated = true; break }
      await visit(target)
    }
    await writeFile('/result/browser.json', JSON.stringify(report), { flag: 'wx' })
  } finally { await browser.close() }
}

async function runIsolated(entry, folder, store) {
  const socketRoot = await mkdtemp(path.join(tmpdir(), 'h5-'))
  const server = createServer(async (req, res) => {
    // 不信任页面或工作进程传入的路径。重新绑定到唯一授权发布目录，禁止绝对地址和重定向。
    const url = URL.parse(req.url, entry)
    if (req.method !== 'GET' || !req.url.startsWith('/') || !member(entry, url)) { res.writeHead(403).end(); return }
    const asset = await store.get(url)
    if (!asset) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'Content-Type': asset.type })
    createReadStream(asset.filename).on('error', () => res.destroy()).pipe(res)
  })
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path.join(socketRoot, 'files.sock'), resolve) })
    await runBrowserWorker(import.meta.url, [entry.href], { input: socketRoot, output: folder, network: false })
    return JSON.parse(await readFile(path.join(folder, 'browser.json'), 'utf8'))
  } finally {
    server.closeAllConnections()
    server.close()
    await rm(socketRoot, { recursive: true, force: true })
  }
}

export async function captureOwned(value, output, rawPaths) {
  const entry = authorizedEntry(value)
  const paths = rawPaths === undefined ? null : repairPaths(rawPaths)
  if (!output) throw new Error('请提供新的观察输出目录')
  await mkdir(output, { recursive: true })
  if ((await readdir(output)).length) throw new Error('输出目录必须为空，避免覆盖已有采集记录')
  const temp = await mkdtemp(path.join(output, '.owned-'))
  try {
    const folder = path.join(temp, 'files')
    await mkdir(folder)
    const store = assetStore(entry, folder, await publicAddress(entry.hostname))
    const report = { entry: entry.href, repair_only: !!paths, actions: [], external_origins: [], blocked_requests: 0,
      stage_probes: [], stage_probes_truncated: false, surface: null }
    if (paths) {
      // 附带同版本入口供上游比对；补件操作本身不产生游戏已启动或已试玩的证据。
      const index = await store.get(entry)
      if (index) {
        for (let i = 1; i < paths.length; i += 4) {
          await Promise.all(paths.slice(i, i + 4).map(name => store.get(new URL(name.split('/').map(encodeURIComponent).join('/'), entry))))
        }
      }
      Object.assign(report, { loaded: false, entry_status: index ? 200 : null, page_status: null, stop_reason: 'repair_only' })
    } else Object.assign(report, await runIsolated(entry, temp, store))
    Object.assign(report, await store.finish())
    await writeFile(path.join(temp, 'observation.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
    await rename(folder, path.join(output, 'files'))
    await rename(path.join(temp, 'observation.json'), path.join(output, 'observation.json'))
  } finally { await rm(temp, { recursive: true, force: true }) }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    if (process.argv[2] === '--worker') {
      if (process.argv[1] !== '/opt/tools/observe-owned.mjs') throw new Error('观察任务需要隔离执行')
      await observe(new URL(process.argv[3]))
    } else {
      await captureOwned(...process.argv.slice(2))
      console.log('自有发布包观察完成，请检查 observation.json')
    }
  } catch {
    console.error('自有发布包观察失败，请核对 HTTPS 入口、授权目录、输出路径和运行环境')
    process.exitCode = 1
  }
}
