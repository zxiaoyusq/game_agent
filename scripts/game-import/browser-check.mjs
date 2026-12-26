// 平台独立浏览器检查：只加载已构建静态文件，补充模型编写的功能验收脚本。
import { mkdir, writeFile } from 'node:fs/promises'
import { serveBuild } from './build-server.mjs'
import { artVerdict, captureArt } from './art-preview.mjs'
import { probeGameplay } from './gameplay-probe.mjs'
import { watchRecoveryImages } from './recovery-probe.mjs'
import { runRecoverySmoke } from './recovery-smoke.mjs'
import { browserVerdict, hasGameSurface, inspectAdFrames, inspectUnityFrames, observePage } from './browser-health.mjs'
import { chromium } from '/workspace/.game-agent/browser/node_modules/playwright/index.mjs'
// 探查报告与正式基线分别保存，操作截图不能改变基线结论。
const plan = process.argv[2] ? JSON.parse(process.argv[2]) : null
const probe = plan?.actions ? plan : null
const inspection = plan?.mode === 'runtime'
const writeback = plan?.mode === 'unity-writeback'
const delivery = plan?.mode === 'delivery'
const smoke = plan?.mode === 'recovery-smoke'
const requireAdFree = plan?.requireAdFree === true
const server = await serveBuild()
let browser
async function checkBuild() {
  const args = ['--no-sandbox', '--no-proxy-server', '--disable-dev-shm-usage']
  if (smoke) args.push('--enable-unsafe-swiftshader')
  browser = await chromium.launch({ headless: true, args })
  const views = []
  const origin = `http://127.0.0.1:${server.address().port}`
  // 美术检查仍按贴图回执判定，开启去广告时额外核对每个视口，含手机横屏。
  async function artView(page, name) {
    const health = requireAdFree && observePage(page, origin, plan)
    const view = await captureArt(page, origin, plan, name)
    if (health) {
      await inspectAdFrames(page, health)
      Object.assign(view, health)
    }
    return view
  }
  if (plan?.mode === 'bake') {
    // 预处理只在独立空白页执行离线脚本，不加载游戏入口或覆盖试玩报告。
    const { bakeAssets } = await import('./package-bake.mjs')
    return bakeAssets(browser, origin, plan.directory)
  }
  await mkdir('evidence', { recursive: true })
  const viewports = [['desktop', 1280, 800], ['mobile', 390, 844]]
  if (smoke) {
    // 简测限两个独立上下文。并行等待动画与操作，按约定顺序汇总两端证据。
    const results = await Promise.all(viewports.map(async ([name, width, height]) => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: name === 'mobile' })
      try {
        return await runRecoverySmoke(page, origin, name, plan)
      } finally {
        await page.close()
      }
    }))
    views.push(...results)
  }
  for (const [name, width, height] of smoke ? [] : viewports) {
    if (probe && name !== probe.viewport) continue
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: name === 'mobile' })
    if (plan?.mode === 'art') {
      const view = await artView(page, name)
      views.push(view)
      await page.close()
      // 横屏游戏在手机竖屏上通常只显示旋转提示。另开触摸视口并保留两份原始截图。
      if (name === 'mobile' && view.requiresLandscape) {
        const landscape = await browser.newPage({ viewport: { width: height, height: width }, hasTouch: true })
        views.push(await artView(landscape, 'mobile-landscape'))
        await landscape.close()
      }
      continue
    }
    const observations = observePage(page, origin, {
      captureConsoleErrors: inspection || writeback || Boolean(probe), resources: plan?.resources, requireAdFree,
    })
    // 仅恢复管线核对局内图像实际绘制与原始代码数据请求。普通原包不注入观察逻辑。
    const recoveryImages = probe?.recovery && await watchRecoveryImages(page, origin)
    const entry = plan?.entry || 'index.html'
    const response = await page.goto(`${origin}/${entry.split('/').map(encodeURIComponent).join('/')}`, { waitUntil: 'networkidle', timeout: 30000 })
    let screenshots = []
    if (probe) {
      await mkdir(probe.directory, { recursive: true })
      screenshots = await probeGameplay(page, probe.actions, name === 'mobile', probe.directory)
      if (recoveryImages) Object.assign(observations, await recoveryImages())
    } else if (!inspection && !writeback && !delivery) {
      await page.screenshot({ path: `evidence/import-${name}.png`, fullPage: true })
    }
    const unity = (inspection || probe || writeback || delivery) && observations.unityAssets.length ? await inspectUnityFrames(page, origin) : []
    if (delivery) {
      // 交付只检查两个真实视口。给异步首帧留出绘制时间，不截取整张长页面。
      await page.waitForTimeout(800)
      await page.screenshot({path: `evidence/import-${name}.png`})
    }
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
    await inspectAdFrames(page, observations)
    views.push({ name, width, height, status: response.status(), ...observations, gameSurface, unity, ...(probe && {screenshots}) })
    await page.close()
  }
  const art = plan?.mode === 'art'
  const ad = views.find(view => view.adViolations?.length)?.adViolations[0]
  const verdict = art ? artVerdict(views, plan.sha256, plan.portrait?.sha256) : browserVerdict(views)
  if (art && ad) Object.assign(verdict, {passed: false, developmentReady: false})
  const report = { browser: 'chromium', views, ...verdict, ...(requireAdFree && { requireAdFree }) }
  const output = art ? plan.directory + '/report.json' : probe ? probe.directory + '/report.json' : inspection || writeback ? plan.report : 'evidence/import-browser.json'
  await writeFile(output, JSON.stringify({...report, ...(plan && {entry: plan.entry}), ...(probe && {actions: probe.actions})}, null, 2))
  if (report.passed) {
    console.log(art ? '已核对桌面和手机加载的贴图，实际显示情况见截图' : probe ? '已记录操作和截图，玩法结果须结合截图核验' : '桌面与手机浏览器检查通过')
  } else if (ad) {
    throw new Error('广告清理未通过，仍检测到 ' + ad.url + '，详见 ' + output)
  } else if (report.developmentReady && !probe) {
    // 专用非零退出码只有原版基线会识别为可继续开发。最终验证仍按失败处理。
    process.exitCode = 20
    console.log('外部广告 SDK 不可用且页面有运行异常，已观测到游戏画布。可继续开发，最终运行仍需重验，详见 ' + output)
  } else {
    throw new Error('原工程浏览器检查未通过，详见 ' + output)
  }
}
try {
  await checkBuild()
} finally {
  if (browser) await browser.close()
  await new Promise(resolve => server.close(resolve))
}
