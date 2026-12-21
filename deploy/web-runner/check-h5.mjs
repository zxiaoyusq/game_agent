// 每个本机套接字只服务一个地址。Chromium 在断网沙箱中渲染，脚本只代取公开 HTTPS 资源。
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { createRequire } from 'node:module'
import { BlockList } from 'node:net'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const require = createRequire(import.meta.url)
const { PNG } = require('./node_modules/playwright-core/lib/utilsBundle.js')
const denied = new BlockList()
for (const cidr of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]) {
  const [address, bits] = cidr.split('/')
  denied.addSubnet(address, Number(bits))
}

// 直接连接校验过的 IPv4 地址，Host 和证书仍按原域名核对。跳转和 iframe 也走同一入口。
async function fetchResource(address, budget, referrer) {
  const url = new URL(address)
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      url.hostname.startsWith('[') || ++budget.requests > 180) throw new Error('请求不符合检查范围')
  const addresses = await lookup(url.hostname, { family: 4, all: true })
  if (!addresses.length || addresses.some(ip => denied.check(ip.address))) throw new Error('不是公网地址')
  const headers = { 'user-agent': 'GameAgent-H5Check/1.0', accept: '*/*', 'accept-encoding': 'identity' }
  // 门户的嵌入入口会校验来源，只传真实页面的源，避免转发路径和查询参数。
  if (referrer?.startsWith('https://')) headers.referer = new URL(referrer).origin + '/'
  const response = await new Promise((resolve, reject) => {
    get(url, { headers, family: 4, agent: false, signal: AbortSignal.timeout(12000),
      lookup: (_, options, done) => done(null, addresses[0].address, 4) }, resolve).on('error', reject)
  })
  const chunks = []
  for await (const chunk of response) {
    budget.bytes += chunk.length
    if (budget.bytes > 40 * 1024 * 1024) throw new Error('超过检查流量上限')
    chunks.push(chunk)
  }
  // 不把站点 Cookie 带入后续请求，不让浏览器复用连接或使用其他传输协议。
  const safeHeaders = {}
  for (const name of ['content-type', 'content-encoding', 'location', 'access-control-allow-origin',
    'content-security-policy', 'x-frame-options', 'cross-origin-embedder-policy', 'cross-origin-opener-policy']) {
    if (response.headers[name]) safeHeaders[name] = response.headers[name]
  }
  return {status: response.statusCode, headers: safeHeaders, body: Buffer.concat(chunks)}
}

// 门户先从本游戏的详情页取得启动入口。普通 H5 则检查实际画面或游戏控件。
function inspectDocument() {
  if (!document.body) return null
  const text = document.title + '\n' + document.body.innerText.slice(0, 500)
  if (/access denied|404 not found|403 forbidden|verify you are human|checking your browser|just a moment|页面不存在|请验证您是真人/i.test(text)) return 'error'
  const visible = el => el && el.getBoundingClientRect().width >= 64 && el.getBoundingClientRect().height >= 48 &&
    el.checkVisibility({visibilityProperty: true, opacityProperty: true})
  const {hostname, pathname} = location
  const slug = pathname.replace(/\/$/, '').split('/').pop()
  if (/^(www\.)?crazygames\.com$/.test(hostname) && pathname.startsWith('/game/')) {
    const state = JSON.parse(document.querySelector('#__NEXT_DATA__')?.textContent || '{}')
    const game = state.props?.pageProps?.game
    if (game?.slug === slug && game.loaderConfig?.url && visible(document.querySelector('#gamePageMainContainer'))) {
      return {entry: game.loaderConfig.url}
    }
    return null
  }
  if (hostname === 'poki.com' && pathname.includes('/g/')) {
    const game = Object.values(window.INITIAL_STATE?.api?.queries || {}).find(q =>
      q?.endpointName === 'getGame' && q.data?.slug === slug)
    if (game?.data.file?.content && visible(document.querySelector('#game-player'))) return {entry: game.data.file.content}
    return null
  }
  if (hostname.endsWith('.y8.com') && pathname.startsWith('/games/')) {
    const game = document.querySelector('#item-container')
    // Y8 的“播放”按钮会把隐藏的模板转换为游戏 iframe，检查模板中指定的真实地址。
    if (game?.dataset.slug === slug && (visible(game) || document.querySelector('#play-game'))) {
      const template = document.createElement('template')
      template.innerHTML = game.getAttribute('async_content') || ''
      const frame = game.querySelector('#item-direct-container') || template.content.querySelector('#item-direct-container')
      const entry = frame?.dataset.src || frame?.getAttribute('src')
      if (entry) return {entry: new URL(entry, location.href).href}
    }
    return null
  }
  const index = [...document.querySelectorAll('canvas')].findIndex(visible)
  if (index >= 0) return index
  const controls = document.querySelectorAll('button, [role="button"]')
  if ([...controls].some(el => el.checkVisibility() && !el.disabled && (
    /^(play|play now|start game|new game|开始游戏|进入游戏|继续游戏|新游戏)$/i.test(el.innerText.trim()) ||
    (el.matches('[data-action="start"],.start-button,#start-game') && controls.length > 1)))) {
    return 'game_controls'
  }
  return null
}

async function rendered(frame, index) {
  // 采样合成后的画面，避免未绘制的透明画布和纯色加载背景误判为成功。
  const box = await frame.locator('canvas').nth(index).boundingBox({timeout: 1200})
  if (!box || box.width > 4096 || box.height > 4096) return false
  const image = await frame.page().screenshot({clip: box, timeout: 1200, scale: 'css'})
  const {width, height, data} = PNG.sync.read(image)
  // 忽略圆角边缘。黑白棋盘和纯色背景上的单个目标同样是有效画面。
  const reference = data.readUInt32LE(4 * (Math.floor(height / 2) * width + Math.floor(width / 2)))
  let different = 0
  for (let y = 12; y < height - 12; y += 3) {
    for (let x = 12; x < width - 12; x += 3) {
      if (data.readUInt32LE(4 * (y * width + x)) !== reference && ++different >= 20) return true
    }
  }
  return false
}

async function check(browser, url) {
  const context = await browser.newContext({serviceWorkers: 'block', acceptDownloads: false})
  const page = await context.newPage()
  const budget = {requests: 0, bytes: 0}
  await context.route('**/*', async route => {
    try {
      if (route.request().method() !== 'GET') return await route.abort()
      await route.fulfill(await fetchResource(route.request().url(), budget, route.request().headers().referer))
    } catch {
      await route.abort().catch(() => {})
    }
  })
  const deadline = Date.now() + 26000
  const response = await page.goto(url, {waitUntil: 'commit', timeout: 16000})
  if (response?.status() !== 200 || !/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers()['content-type'] || '')) return null
  while (Date.now() < deadline) {
    for (const frame of page.frames().slice(0, 12)) {
      if (!frame.url().startsWith('https://')) continue
      if (frame !== page.mainFrame()) {
        const element = await frame.frameElement().catch(() => null)
        const box = await element?.boundingBox().catch(() => null)
        await element?.dispose()
        if (!box || box.width < 160 || box.height < 160) continue
      }
      const state = await frame.evaluate(inspectDocument).catch(() => null)
      if (state === 'error' && frame === page.mainFrame()) return null
      if (state?.entry && frame === page.mainFrame()) {
        const entry = await fetchResource(state.entry, budget, page.url())
        if (entry.status === 200 && /^text\/html\b/i.test(entry.headers['content-type']) &&
            /<(?:script|canvas|iframe)\b/i.test(entry.body.toString('utf8'))) return 'game_entry'
        return null
      }
      if (state === 'game_controls') return state
      if (Number.isInteger(state) && await rendered(frame, state).catch(() => false)) return 'canvas'
    }
    await delay(350)
  }
  return null
}

async function main() {
  const lines = createInterface({input: process.stdin})
  const {value} = await lines[Symbol.asyncIterator]().next()
  lines.close()
  const {url} = JSON.parse(value)
  const browser = await chromium.launch({executablePath: fileURLToPath(new URL('./h5-chromium.sh', import.meta.url)),
    timeout: 5000, args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader']})
  try {
    const evidence = await check(browser, url).catch(() => null)
    return evidence ? {evidence} : {error: 'unreachable'}
  } finally {
    await browser.close()
  }
}

// 回执只含固定枚举，避免网页文本、URL 参数、浏览器日志进入业务系统。
const result = await main().catch(() => ({error: 'unavailable'}))
process.stdout.write(JSON.stringify(result) + '\n', () => process.exit(0))
