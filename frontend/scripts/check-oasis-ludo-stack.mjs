// 在已装载的四人局里构造拥挤棋格。测试数据只存在于这次浏览器上下文。
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const entry = process.argv[2] || 'http://127.0.0.1:24681/games/oasis-ludo/index.html'
const device = process.argv[3] || 'mobile'
const evidence = process.argv[4]
const mobile = device === 'mobile'
const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

try {
  const page = await browser.newPage(mobile
    ? { ...devices['Pixel 7'], viewport: { width: 390, height: 720 }, deviceScaleFactor: 2 }
    : { viewport: { width: 1280, height: 800 } })
  // 静态包内的资源全部走实际 HTTP，第三方广告不参与走棋验收。
  const origin = new URL(entry).origin
  const failed = []
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    return url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort()
  })
  page.on('response', response => {
    if (new URL(response.url()).origin === origin && response.status() >= 400) failed.push(response.url())
  })
  assert.equal((await page.goto(entry)).status(), 200)
  const iframe = page.locator('iframe[name="caravan-game"]')
  const game = await (await iframe.elementHandle()).contentFrame()
  for (const name of ['btnPlayLocal', 'btnFour', 'btnPlay']) {
    // 经大厅和房间的原生按钮进入四人局，确保四队的预制体、材质和输入组件均已装配。
    const button = await game.waitForFunction(name => window.cc?.director?.getScene()
      ?.getComponentsInChildren(cc.Button).find(button => button.node.activeInHierarchy && button.node.name === name), name)
    await button.evaluate(button => cc.Component.EventHandler.emitEvents(button.clickEvents, { target: button.node }))
    await button.dispose()
  }
  await game.waitForFunction(() => {
    const scene = window.cc.director.getScene()
    const pieces = scene.getComponentsInChildren('Chess').filter(piece => piece.node.activeInHierarchy && piece.sprChess.spriteFrame)
    return scene.name === 'Game_grass' && pieces.length === 16 && scene.getComponentInChildren('GameScene')._turnPlayerIndex >= 0
  })
  const checks = await game.evaluate(() => {
    const scene = cc.director.getScene().getComponentInChildren('GameScene')
    const chess = window.__require('ChessManager').default.getInstance()
    const map = window.__require('MapGridManager').default.getInstance()
    const pieces = scene.node.getComponentsInChildren('Chess').filter(piece => piece.node.activeInHierarchy)
    const blue = pieces.filter(piece => piece.sprChess.spriteFrame.name.endsWith('_lan'))
    const amber = pieces.find(piece => piece.sprChess.spriteFrame.name.endsWith('_huang'))
    const bluePath = map.getPlayerPathInfo(blue[0].getOwnerPlayerIndex())
    const grid = map.getMapGrid(bluePath.normal[0])
    const blueStack = blue.slice(0, 3)
    const homeBounds = new Map(pieces.map(piece => [piece, piece.sprChess.node.getBoundingBoxToWorld()]))
    const ordered = [...blueStack, amber, ...pieces.filter(piece => !blueStack.includes(piece) && piece !== amber)]
    const layout = (target = grid) => target.getAllChess().map(piece => {
      const bounds = piece.sprChess.node.getBoundingBoxToWorld()
      const home = homeBounds.get(piece)
      return {
        width: bounds.width / home.width, height: bounds.height / home.height,
        x: piece.node.x - target.node.x, y: piece.node.y - target.node.y,
        color: piece.sprChess.spriteFrame.name, selectable: piece.nodeClick.active
      }
    })
    function place(piece, target) {
      piece.getCurPosGrid()?.leaveGrid(piece)
      target.enterGrid(piece)
      piece._curPosIndex = target.getGridIndex()
    }
    function restore(piece) {
      piece.getCurPosGrid().leaveGrid(piece)
      piece.setChessInBase(piece._orginalPos)
      piece.setOriginalSize()
    }
    // 按入格和离格顺序逐步测量，覆盖同队、混色和四队全部十六枚棋子。
    const states = []
    for (const piece of ordered) {
      place(piece, grid)
      states.push(layout())
    }
    for (const piece of ordered) {
      restore(piece)
      states.push(layout())
    }
    // 普通赛道和终点前一格也允许同队叠放，独立检查其落定和拆分。
    const otherGrids = []
    const ordinary = bluePath.normal.map(index => map.getMapGrid(index)).find(target => !target.isSafe() && !target.isRocket())
    for (const target of [ordinary, map.getMapGrid(bluePath.terminal.at(-2))]) {
      for (const piece of blue) {
        place(piece, target)
        otherGrids.push(layout(target))
      }
      for (const piece of blue) {
        restore(piece)
        otherGrids.push(layout(target))
      }
    }
    // 金棋从蓝方出发格的上一格正常走入，构成截图中的三蓝一金，再用实际指针输入移走蓝棋。
    blueStack.forEach(piece => place(piece, grid))
    const path = map.getPlayerPathInfo(amber.getOwnerPlayerIndex()).normal
    const previous = path[(path.indexOf(grid.getGridIndex()) - 1 + path.length) % path.length]
    place(amber, map.getMapGrid(previous))
    window.stackQA = { scene, chess, grid, blue, amber, layout }
    scene.setTurnPlayerIndex(amber.getOwnerPlayerIndex())
    scene.onRollTheDice(1)
    return { states, otherGrids }
  })
  await game.waitForFunction(() => window.stackQA.grid.getAllChess().length === 4)
  const resting = await game.evaluate(() => window.stackQA.layout())
  const box = await iframe.boundingBox()
  // 格心和点击区坐标经过 Cocos 视口转换，兼容手机像素比和桌面居中显示。
  const screenPoint = await game.evaluateHandle(() => (node, relativeY = 0) => {
    const canvas = cc.game.canvas
    const bounds = canvas.getBoundingClientRect()
    const viewport = cc.view.getViewportRect()
    const point = node.convertToWorldSpaceAR(cc.v2(0, relativeY))
    return {
      x: bounds.left + (point.x * cc.view.getScaleX() + viewport.x) * bounds.width / canvas.width,
      y: bounds.bottom - (point.y * cc.view.getScaleY() + viewport.y) * bounds.height / canvas.height
    }
  })
  if (evidence) {
    // 走棋结束后等落点闪光收起，前后两张截图取同一静止状态。
    await game.waitForFunction(() => window.stackQA.grid.sprGreenCircle.getNumberOfRunningActions() === 0)
    await mkdir(evidence, { recursive: true })
    const center = await screenPoint.evaluate(project => project(window.stackQA.grid.node, 15))
    const clip = { x: Math.round(box.x + center.x - 75), y: Math.round(box.y + center.y - 51), width: 150, height: 102 }
    await page.screenshot({ path: path.join(evidence, device + '-stack.png'), clip })
  }
  const { selected, cancelled, point } = await screenPoint.evaluate(project => {
    const { scene, chess, grid, blue, layout } = window.stackQA
    const owner = blue[0].getOwnerPlayerIndex()
    scene.setTurnPlayerIndex(owner)
    scene.onRollTheDice(1)
    const selected = layout()
    chess.disablePlayerAllChesss(owner)
    const cancelled = layout()
    scene.onRollTheDice(1)
    const piece = grid.getAllChess().find(piece => piece.nodeClick.active)
    return { selected, cancelled, point: project(piece.nodeClick) }
  })
  if (mobile) await page.touchscreen.tap(box.x + point.x, box.y + point.y)
  else await page.mouse.click(box.x + point.x, box.y + point.y)
  await game.waitForFunction(() => {
    const { grid, blue } = window.stackQA
    return grid.getAllChess().length === 3 && blue.some(piece => !piece.isAtTheBase() && piece.getCurPosGrid() !== grid
      && piece.getCurPosGrid().getAllChess().includes(piece))
  }, undefined, { timeout: 6000 })
  const afterMove = await game.evaluate(() => window.stackQA.layout())
  if (evidence) await writeFile(path.join(evidence, device + '-stack.json'), JSON.stringify({ resting, selected, cancelled, afterMove, checks }, null, 2))
  assert.deepEqual(failed, [], '游戏资源加载失败')
  assert.deepEqual(checks.states.map(state => state.length), [...Array.from({ length: 16 }, (_, i) => i + 1), ...Array.from({ length: 16 }, (_, i) => 15 - i)])
  assert.equal(resting.filter(piece => piece.color.endsWith('_lan')).length, 3)
  assert.equal(resting.filter(piece => piece.color.endsWith('_huang')).length, 1)
  assert.equal(selected.filter(piece => piece.selectable && piece.color.endsWith('_lan')).length, 3)
  assert.ok(selected.filter(piece => piece.color.endsWith('_huang')).every(piece => !piece.selectable))
  assert.ok(cancelled.every(piece => !piece.selectable))
  assert.equal(checks.otherGrids.length, 16)
  for (const state of [...checks.states, ...checks.otherGrids, resting, selected, cancelled, afterMove]) {
    for (const piece of state) {
      assert.ok(Math.abs(piece.width - 1) < 0.0001 && Math.abs(piece.height - 1) < 0.0001, state.length + ' 枚同格时棋子尺寸异常 ' + JSON.stringify(piece))
      assert.ok(Math.abs(piece.x) <= 10 && Math.abs(piece.y) <= 10, '棋子落点超出格心附近')
    }
    assert.equal(new Set(state.map(piece => [piece.x, piece.y].join(','))).size, state.length, '同格棋子落点重合')
    if (state.length === 1) assert.deepEqual([state[0].x, state[0].y], [0, 0], '单枚棋子没有归中')
  }
  console.log((mobile ? '手机触控' : '桌面鼠标') + '已通过 1 至 16 枚入格、离格及三蓝一金的待选、取消和实点走棋')
} finally {
  await browser.close()
}
