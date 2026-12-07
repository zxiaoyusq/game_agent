// 对解压后通过 HTTP 提供的渠道包运行。本测试只模拟第三方 SDK，游戏、按钮和存档均使用成品。
import assert from 'node:assert/strict'

const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const entry = process.argv[2]
if (!entry) throw new Error('请传入渠道包根目录 index.html 的 HTTP 地址')
const origin = new URL(entry).origin
const sdkUrl = 'https://www.hippoobox.com/static/sdk/adsdk_1.8.0.0.js'

function installTestSdk() {
  const probe = window.adProbe = { requests: [], scenes: [], starts: [], shown: 0, mode: 'manual' }
  window.h5sdk = {
    init(gameId, a, b, c, d, config) {
      probe.gameId = gameId
      probe.config = config
      config.adsence.callback()
    },
    athenaSend(event) { probe.starts.push(event) },
    gameLoadingCompleted() { probe.scenes.push(document.querySelector('iframe').contentWindow.cc.director.getScene().name) },
    adConfig(config) { config.onReady() },
    adBreak(options) {
      probe.requests.push(options)
      if (probe.mode === 'throw') throw new Error('模拟渠道异常')
      if (options.type === 'preroll') options.adBreakDone({ breakStatus: 'viewed' })
      if (options.type === 'reward' && probe.mode === 'manual') {
        options.beforeReward(() => probe.shown++)
        options.beforeReward(() => probe.shown++)
      }
    }
  }
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })

async function findButton(game, name) {
  return game.waitForFunction(name => window.cc?.director?.getScene()?.getComponentsInChildren(cc.Button)
    .find(button => button.node.activeInHierarchy && (button.node.name === name ||
      button.clickEvents.some(event => event.handler === name))), name, { timeout: 12000 })
}

async function tapButton(page, game, name) {
  const button = await findButton(game, name)
  // 将原 Cocos 节点坐标换算为当前 iframe 的浏览器触点，覆盖像素缩放和底部 Banner。
  const point = await button.evaluate(({ node }) => {
    const canvas = cc.game.canvas, box = canvas.getBoundingClientRect(), view = cc.view.getViewportRect()
    const world = node.convertToWorldSpaceAR(cc.v2((0.5 - node.anchorX) * node.width, (0.5 - node.anchorY) * node.height))
    return { x: box.x + (world.x * cc.view.getScaleX() + view.x) * box.width / canvas.width,
      y: box.bottom - (world.y * cc.view.getScaleY() + view.y) * box.height / canvas.height }
  })
  await button.dispose()
  const frameBox = await page.locator('#iframe').boundingBox()
  await page.touchscreen.tap(frameBox.x + point.x, frameBox.y + point.y)
}

async function enterLocalRoom(game) {
  // 模式轮播和人数选择走原按钮的 Cocos 事件；真正请求插屏的 Play 按钮走浏览器触摸。
  for (const name of ['btnPlayLocal', 'btnFour']) {
    const button = await findButton(game, name)
    await button.evaluate(b => cc.Component.EventHandler.emitEvents(b.clickEvents, { target: b.node }))
    await button.dispose()
  }
  // 房间弹出动画结束后，Play 的屏幕位置才是用户实际看到的位置。
  await game.waitForTimeout(550)
}

function readWallet() {
  const user = window.__require('UserInfoManager').default.getInstance()
  return { gold: user.getMyselfUserInfo().getGoldNum(), cooldown: user.getTimeReward() }
}

async function run(withSdk) {
  const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 720 } })
  const page = await context.newPage()
  const errors = [], missing = []
  let sdkRequests = 0
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.href === sdkUrl) {
        sdkRequests++
        if (withSdk) return route.fulfill({ contentType: 'application/javascript', body: '(' + installTestSdk.toString() + ')()' })
      }
      if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue()
      return route.abort()
    })
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', r => { if (new URL(r.url()).origin === origin && r.status() >= 400) missing.push(r.url()) })
    // 一次模拟有原生容器标志的装载时序，另一次走普通浏览器和 SDK 断网路径。
    if (withSdk) await page.addInitScript(() => { if (window === parent) window.a_bridge = {} })
    assert.equal((await page.goto(entry)).status(), 200)
    const game = page.frame({ name: 'caravan-game' })
    await game.waitForFunction(() => window.cc?.director?.getScene()?.name === 'Hall')
    const start = await game.evaluate(readWallet)
    assert.equal(start.cooldown, 0)

    if (withSdk) {
      await page.waitForFunction(() => window.adProbe?.scenes.length && adProbe.requests.length)
      const boot = await page.evaluate(() => ({
        gameId: adProbe.gameId, scenes: adProbe.scenes, starts: adProbe.starts, types: adProbe.requests.map(r => r.type),
        channel: adProbe.config.adsence['data-ad-channel'], test: 'data-adbreak-test' in adProbe.config.adsence,
        banner: document.querySelector('.foot ins').dataset.adSlot
      }))
      assert.deepEqual(boot, { gameId: 5027498, scenes: ['Hall'], starts: ['game_start'], types: ['preroll'],
        channel: '8536733430', test: false, banner: '4976762373' })
      assert.equal(await game.locator('ins.adsbygoogle').count(), 0)
      const count = n => page.waitForFunction(n => adProbe.requests.length === n, n, { timeout: 10000 })
      const resumed = () => game.waitForFunction(() => !cc.director.isPaused(), null, { timeout: 12000 })

      await tapButton(page, game, 'btn_receive')
      await count(2)
      assert.equal(await game.evaluate(() => cc.director.isPaused()), true)
      assert.equal(await page.evaluate(() => adProbe.shown), 1)
      await game.evaluate(() => window.OasisAds.request('reward', () => { window.overlapReward = true }))
      await page.evaluate(() => adProbe.requests[1].adDismissed())
      await resumed()
      assert.deepEqual(await game.evaluate(readWallet), start)

      // 无回调时确实等待成品使用的请求超时；迟到的完成事件不能结算下一次领取。
      await page.evaluate(() => { adProbe.mode = 'silent' })
      await tapButton(page, game, 'btn_receive')
      await count(3)
      await resumed()
      assert.deepEqual(await game.evaluate(readWallet), start)
      await page.evaluate(() => { adProbe.mode = 'manual' })
      await tapButton(page, game, 'btn_receive')
      await count(4)
      await page.evaluate(() => {
        adProbe.requests[1].adBreakDone({ breakStatus: 'viewed' })
        adProbe.requests[2].adBreakDone({ breakStatus: 'viewed' })
      })
      assert.equal(await game.evaluate(() => cc.director.isPaused()), true)
      assert.deepEqual(await game.evaluate(readWallet), start)
      await page.evaluate(() => {
        adProbe.requests[3].adBreakDone({ breakStatus: 'viewed' })
        adProbe.requests[3].adBreakDone({ breakStatus: 'viewed' })
      })
      await resumed()
      const reward = await game.evaluate(readWallet)
      assert.equal(reward.gold, start.gold + 1000)
      assert.ok(reward.cooldown > Date.now())
      assert.equal(await game.evaluate(() => !!window.overlapReward), false)

      // 广告异常时，不把玩家或弹窗在广告前持有的暂停解除。
      await page.evaluate(() => { adProbe.mode = 'throw' })
      await game.evaluate(() => {
        cc.director.pause()
        window.OasisAds.request('next', () => { window.finishedDuringPause = true })
      })
      await game.waitForFunction(() => window.finishedDuringPause)
      assert.equal(await game.evaluate(() => cc.director.isPaused()), true)
      await game.evaluate(() => cc.director.resume())
      await page.evaluate(() => { adProbe.mode = 'manual' })
      await enterLocalRoom(game)
      await tapButton(page, game, 'btnPlay')
      await count(6)
      assert.equal(await page.evaluate(() => adProbe.requests.at(-1).type), 'next')
      assert.equal(await game.evaluate(() => cc.director.isPaused() && cc.director.getScene().name === 'Hall'), true)
      await page.evaluate(() => {
        adProbe.requests.at(-1).adBreakDone({ breakStatus: 'frequencyCapped' })
        adProbe.requests.at(-1).adBreakDone({ breakStatus: 'viewed' })
      })
      await game.waitForFunction(() => cc.director.getScene().name === 'Game_grass' && !cc.director.isPaused())
      assert.equal(await page.evaluate(() => adProbe.requests.length), 6)
      // 通过原设置弹窗退局，这次走插屏成功分支；返回大厅时不重复上报首帧和开屏。
      const settings = await findButton(game, 'onClickGameQuit')
      await settings.evaluate(b => cc.Component.EventHandler.emitEvents(b.clickEvents, { target: b.node }))
      await settings.dispose()
      await (await findButton(game, 'onClickExit')).dispose()
      await game.waitForTimeout(500)
      await tapButton(page, game, 'onClickExit')
      await count(7)
      assert.equal(await page.evaluate(() => adProbe.requests[6].type), 'next')
      await page.evaluate(() => adProbe.requests[6].adBreakDone({ breakStatus: 'viewed' }))
      await game.waitForFunction(() => cc.director.getScene().name === 'Hall')
      assert.deepEqual(await page.evaluate(() => adProbe.scenes), ['Hall'])
      assert.equal(sdkRequests, 1)
      await page.reload()
      const fresh = page.frame({ name: 'caravan-game' })
      await fresh.waitForFunction(() => window.cc?.director?.getScene()?.name === 'Hall')
      assert.deepEqual(await fresh.evaluate(readWallet), reward)
    } else {
      await page.waitForFunction(() => document.querySelector('.foot').hidden)
      await tapButton(page, game, 'btn_receive')
      await game.waitForFunction(() => !cc.director.isPaused())
      assert.deepEqual(await game.evaluate(readWallet), start)
      await enterLocalRoom(game)
      await tapButton(page, game, 'btnPlay')
      await game.waitForFunction(() => cc.director.getScene().name === 'Game_grass' && !cc.director.isPaused())
      assert.equal(sdkRequests, 1)
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(missing, [])
    console.log(withSdk ? '通过：加载、开屏、激励失败与超时、并发、迟到和重复回调、金币存档、插屏后开局与退局、暂停恢复。'
      : '通过：无 SDK 时释放 Banner 空间，激励不发奖，本地四人局可开局。')
  } catch (error) {
    const state = await page.evaluate(() => {
      const game = document.querySelector('iframe')?.contentWindow
      const scene = game?.cc?.director.getScene()
      return { scene: scene?.name, paused: game?.cc?.director.isPaused(), requests: window.adProbe?.requests.map(r => r.type),
        buttons: scene?.getComponentsInChildren(game.cc.Button).filter(b => b.node.activeInHierarchy).map(b => b.node.name) }
    }).catch(() => null)
    console.error('验收失败时的游戏状态', state, errors, missing)
    throw error
  } finally { await context.close() }
}

try {
  await run(true)
  await run(false)
} finally { await browser.close() }
