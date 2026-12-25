// 两种浏览器观察共用相同的只读运行环境。在线试玩允许公网，离线回放仅有自己的回环网络。
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const require = createRequire(import.meta.url)
const modulePath = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
const cache = process.env.GAME_IMPORT_BROWSER_PATH || process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache/ms-playwright')
const executable = process.env.GAME_IMPORT_CHROMIUM_EXECUTABLE

export async function runBrowserWorker(scriptUrl, args, { input, output, network }) {
  const script = fileURLToPath(scriptUrl)
  const target = '/opt/tools/' + path.basename(script)
  await mkdir(output, { recursive: true })
  // 即使输出 JSON 与其他文件同目录，沙箱也只能写入本次新建的空目录。
  const scratch = await mkdtemp(path.join(output, '.browser-'))
  try {
    const cmd = ['--unshare-all', '--die-with-parent', '--new-session', '--clearenv']
    if (network) cmd.push('--share-net')
    if (process.getuid() === 0) {
      // Bubblewrap 的用户命名空间把宿主调用者映射为此 UID；暂存目录保持调用者所有、0700。
      cmd.push('--uid', '65534', '--gid', '65534')
    }
    for (const dir of ['/usr', '/bin', '/lib', '/lib64', '/etc/ssl', '/etc/fonts', '/etc/ld.so.cache', '/etc/resolv.conf', '/etc/hosts', '/etc/localtime', '/etc/nsswitch.conf', '/etc/passwd', '/etc/group']) {
      if (existsSync(dir)) cmd.push('--ro-bind', dir, dir)
    }
    const modules = path.resolve(modulePath)
    if (path.basename(path.dirname(modules)) !== 'node_modules') throw new Error('请将浏览器模块设为 node_modules/playwright 的绝对路径')
    cmd.push('--ro-bind', path.dirname(modules), '/opt/browser/node_modules', '--setenv', 'GAME_IMPORT_PLAYWRIGHT_MODULE', '/opt/browser/node_modules/' + path.basename(modules))
    if (executable) {
      const bin = path.resolve(executable)
      cmd.push('--ro-bind', path.dirname(bin), '/opt/chrome', '--setenv', 'GAME_IMPORT_CHROMIUM_EXECUTABLE', '/opt/chrome/' + path.basename(bin))
    } else {
      cmd.push('--ro-bind', path.resolve(cache), '/opt/browsers', '--setenv', 'GAME_IMPORT_BROWSER_PATH', '/opt/browsers')
    }
    cmd.push('--ro-bind', fileURLToPath(import.meta.url), '/opt/tools/portal-sandbox.mjs', '--ro-bind', script, target,
      '--ro-bind', fileURLToPath(new URL('./portal-actions.mjs', import.meta.url)), '/opt/tools/portal-actions.mjs')
    if (input) cmd.push('--ro-bind', path.resolve(input), '/input')
    cmd.push('--bind', path.resolve(scratch), '/result', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--chdir', '/tmp',
      '--setenv', 'HOME', '/tmp', '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'PATH', '/usr/bin:/bin', '--', 'node', target, '--worker', ...args)
    await exec('bwrap', cmd, { timeout: 125_000, maxBuffer: 1024 * 1024, killSignal: 'SIGKILL' })
    for (const name of await readdir(scratch)) {
      const source = path.join(scratch, name)
      const info = await lstat(source)
      const destination = path.join(output, name)
      if ((!info.isFile() && !info.isDirectory()) || existsSync(destination)) throw new Error('浏览器输出含异常条目或目标已存在')
      await rename(source, destination)
    }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

export async function launchBrowser() {
  if (process.getuid() === 0) throw new Error('浏览器工作进程须在非 root 身份下运行')
  process.env.PLAYWRIGHT_BROWSERS_PATH = cache
  const { chromium } = require(modulePath)
  return await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: executable || chromium.executablePath(),
    timeout: 15_000, env: { PATH: '/usr/bin:/bin', HOME: os.tmpdir(), LANG: 'C.UTF-8' },
    args: ['--disable-dev-shm-usage', '--no-proxy-server', '--enable-unsafe-swiftshader'] })
}

// Chromium 默认的调试缓存可能在 Playwright 读到大型 Unity 文件之前就已淘汰响应。
// 使用独立且有上限的缓冲区，仅在原读取明确报缓存淘汰时读取同一次响应，不重发请求。
export async function unityResponseReader(page, currentEntry) {
  const session = await page.context().newCDPSession(page)
  const records = new Map()
  let document
  session.on('Network.responseReceived', ({ type, response, frameId, loaderId, requestId }) => {
    if (!frameId || !loaderId || response.status !== 200) return
    const entry = currentEntry()
    if (!entry) return
    if (type === 'Document' && response.url.split(/[?#]/, 1)[0] === entry) {
      document = { frameId, loaderId, base: new URL('.', entry).href }
      records.clear()
      return
    }
    if (!document || frameId !== document.frameId || loaderId !== document.loaderId || !['Fetch', 'XHR'].includes(type)) return
    // 只匹配当前发布目录中的无参数文件。同一地址多次响应时不猜测是哪一次。
    if (!response.url.startsWith(document.base) || /[?#]/.test(response.url) ||
        !/\.(?:data|wasm)(?:\.unityweb|\.br|\.gz)?$/i.test(response.url)) return
    if (records.has(response.url)) records.set(response.url, null)
    else if (records.size < 256) records.set(response.url, requestId)
  })
  await session.send('Network.enable', { maxTotalBufferSize: 160 * 1024 * 1024, maxResourceBufferSize: 96 * 1024 * 1024 })
  return async response => {
    // 两个会话的响应头事件可能先后到达。等当前请求完整结束，再查缓存索引。
    if (response.status() !== 200 || response.request().method() !== 'GET' || await response.finished()) return null
    const requestId = records.get(response.url())
    if (!requestId) return null
    const { body, base64Encoded } = await session.send('Network.getResponseBody', { requestId })
    if (!base64Encoded || !body || records.get(response.url()) !== requestId) return null
    return Buffer.from(body, 'base64')
  }
}
