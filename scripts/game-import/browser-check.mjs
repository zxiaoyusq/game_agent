// 平台独立浏览器检查：只加载已构建静态文件，补充模型编写的功能验收脚本。
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { captureArt } from './art-preview.mjs'
import { probeGameplay } from './gameplay-probe.mjs'
import { browserVerdict, hasGameSurface, inspectUnityFrames, observePage } from './browser-health.mjs'
import { chromium } from '/workspace/.game-agent/browser/node_modules/playwright/index.mjs'
// 探查报告与正式基线分别保存，操作截图不能改变基线结论。
const plan = process.argv[2] ? JSON.parse(process.argv[2]) : null
const probe = plan?.actions ? plan : null
const inspection = plan?.mode === 'runtime'
const writeback = plan?.mode === 'unity-writeback'
const root = path.resolve('.game-agent/build')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' }
const server = createServer(async (request, response) => {
  try {
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html')))
    if (!file.startsWith(root + path.sep)) throw new Error('越界路径')
    // 部署配置、说明和备份可在私有暂存中核对；隔离浏览器与工作台均不提供这些文件。
    const parts = path.relative(root, file).split(path.sep)
    const name = path.basename(file).toLowerCase()
    if (parts.some(part => part.startsWith('.')) || ['_headers', 'readme.md'].includes(name) || name.endsWith('.js-bak')) {
      throw new Error('私有构建文件')
    }
    const data = await readFile(file)
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }
    if (file.toLowerCase().endsWith('.unityweb')) {
      // 与工作台试玩一致，识别原文件的压缩标记；未压缩的包不能误发 br。
      const inner = path.extname(file.slice(0, -9)).toLowerCase()
      headers['Content-Type'] = ({'.wasm': 'application/wasm', '.js': 'application/javascript', '.json': 'application/json'})[inner] || 'application/octet-stream'
      const marker = data.subarray(0, 64).indexOf('UnityWeb Compressed Content (brotli)')
      if (data[0] === 31 && data[1] === 139 && data[2] === 8) headers['Content-Encoding'] = 'gzip'
      else if (marker >= 0 && marker <= 3) headers['Content-Encoding'] = 'br'
    }
    response.writeHead(200, headers)
    response.end(data)
  } catch { response.writeHead(404); response.end('资源不存在') }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server', '--disable-dev-shm-usage'] })
  const views = []
  const origin = `http://127.0.0.1:${server.address().port}`
  await mkdir('evidence', { recursive: true })
  for (const [name, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]]) {
    if (probe && name !== probe.viewport) continue
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: name === 'mobile' })
    if (plan?.mode === 'art') {
      views.push(await captureArt(page, origin, plan, name))
      await page.close()
      continue
    }
    const observations = observePage(page, origin, {captureConsoleErrors: inspection || writeback || Boolean(probe)})
    const entry = plan?.entry || 'index.html'
    const response = await page.goto(`${origin}/${entry.split('/').map(encodeURIComponent).join('/')}`, { waitUntil: 'networkidle', timeout: 30000 })
    let screenshots = []
    if (probe) {
      await mkdir(probe.directory, { recursive: true })
      screenshots = await probeGameplay(page, probe.actions, name === 'mobile', probe.directory)
    } else if (!inspection && !writeback) {
      await page.screenshot({ path: `evidence/import-${name}.png`, fullPage: true })
    }
    const unity = (inspection || probe || writeback) && observations.unityAssets.length ? await inspectUnityFrames(page, origin) : []
    if (writeback) {
      // 等第一幅游戏画面绘制后取证，初始化完成后仍可能发生贴图转码错误。
      await page.waitForTimeout(1600)
      await page.screenshot({path: 'evidence/' + name + '.png'})
      if (!observations.unityAssets.some(asset => decodeURIComponent(asset.path) === '/' + plan.dataEntry && asset.status === 200)) {
        observations.errors.push('浏览器未加载本次回写的数据文件')
      }
    }
    const gameSurface = (inspection || probe || writeback || observations.warnings.length > 0) && await hasGameSurface(page, origin)
    if (writeback && (!gameSurface || !unity.some(frame => frame.initialized))) {
      observations.errors.push('未能确认 Unity 初始化并显示游戏画布')
    }
    views.push({ name, width, height, status: response.status(), ...observations, gameSurface, unity, ...(probe && {screenshots}) })
    await page.close()
  }
  const art = plan?.mode === 'art'
  const verdict = art ? { passed: views.every(view => view.status === 200 && view.receivedSha256 === plan.sha256) } : browserVerdict(views)
  const report = { browser: 'chromium', views, ...verdict }
  const output = art ? plan.directory + '/report.json' : probe ? probe.directory + '/report.json' : inspection || writeback ? plan.report : 'evidence/import-browser.json'
  await writeFile(output, JSON.stringify({...report, ...(plan && {entry: plan.entry}), ...(probe && {actions: probe.actions})}, null, 2))
  if (report.passed) {
    console.log(art ? '已核对两个视口加载的贴图，实际显示情况见截图' : probe ? '已记录操作和截图，玩法结果须结合截图核验' : '桌面与手机浏览器检查通过')
  } else if (report.developmentReady && !probe) {
    // 专用非零退出码只有原版基线会识别为可继续开发。最终验证仍按失败处理。
    process.exitCode = 20
    console.log('外部广告 SDK 不可用且页面有运行异常，已观测到游戏画布。可继续开发，最终运行仍需重验，详见 ' + output)
  } else {
    throw new Error('原工程浏览器检查未通过，详见 ' + output)
  }
} finally {
  if (browser) await browser.close()
  await new Promise(resolve => server.close(resolve))
}
