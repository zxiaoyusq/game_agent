// 所有请求都在本地拦截，删除用例不得连接真实看板。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

test('按完整 ID 确认删除，更新日报和趋势，保留其他登记及筛选', async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const { output } = await build({ configLoader: 'native', build: { write: false, copyPublicDir: false } })
  const assets = new Map(output.map(file => ['/' + file.fileName, file]))
  const origin = 'https://reports.test'
  const user = { username: 'tester', role: 'admin' }
  const games = new Map([['0012', '拼图'], ['12', '赛车'], ['123', '消除']])
  const writes = []
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(5000)
    await page.route('**/*', route => {
      const req = route.request()
      const { origin: host, pathname, searchParams } = new URL(req.url())
      if (host !== origin) return route.abort()
      const asset = assets.get(pathname === '/dashboard' ? '/index.html' : pathname)
      if (asset) return route.fulfill({
        body: asset.code ?? asset.source,
        contentType: pathname.endsWith('.js') ? 'text/javascript' : pathname.endsWith('.css') ? 'text/css' : 'text/html',
      })
      if (pathname === '/api/auth/session') return route.fulfill({ json: { user } })
      if (req.method() !== 'GET') {
        const { game_id } = req.postDataJSON()
        writes.push([req.method(), pathname, game_id, req.headers()['x-requested-with']])
        return route.fulfill({ json: { game_id, removed: games.delete(game_id) } })
      }
      if (pathname !== '/api/game-reports') return route.abort()
      const id = searchParams.get('game_id')
      const result = [...games].filter(([key]) => !id || key === id)
      return route.fulfill({ json: {
        total_registered: games.size,
        games: result.map(([game_id, game_name]) => ({ game_id, game_name, status: 'ready' })),
        rows: result.map(([gameId, gameName]) => ({
          gameId, gameName, dwDate: '2026-12-12', h5PlayUv: 8, avgPlayDurationPlayuvMin: 3,
        })),
      } })
    })

    await page.goto(origin + '/dashboard')
    await page.waitForFunction(() => document.querySelectorAll('.trend .entry').length === 3)
    const input = page.getByPlaceholder('输入数字 ID')
    const button = name => page.getByRole('button', { name, exact: true })
    const remove = async id => {
      await input.fill(id)
      await button('删除').click()
    }
    await remove('0'.repeat(25))
    await page.getByText(/请输入 1 到 24 位/).waitFor()
    await remove('13')
    await page.getByText(/尚未录入看板/).waitFor()
    await remove('0012')
    const dialog = page.getByRole('dialog')
    await dialog.getByText('拼图').waitFor()
    await dialog.getByText('游戏 ID：0012').waitFor()
    await button('取消').click()
    assert.deepEqual(writes, [])
    await remove('0012')
    await button('确认删除').click()
    await page.getByText('游戏 0012 已从看板删除。').waitFor()
    await page.waitForFunction(() => document.querySelectorAll('.report-table tbody tr').length === 2
      && document.querySelectorAll('.trend .entry').length === 2)
    assert.deepEqual(await page.locator('.core-game-name').allTextContents(), ['赛车', '消除'])
    assert.deepEqual(writes, [['POST', '/api/game-reports/games/remove', '0012', 'GameAgent']])

    // 窄屏按 ID 筛选后，仍能核对筛选范围之外的游戏，取消不改变筛选。
    await page.setViewportSize({ width: 360, height: 800 })
    await page.getByPlaceholder('输入游戏 ID').fill('12')
    await button('查询').click()
    await page.waitForFunction(() => document.querySelectorAll('.report-table tbody tr').length === 1)
    await remove('123')
    await dialog.getByText('消除').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.keyboard.press('Escape')
    assert.equal(writes.length, 1)
    assert.equal(await page.getByPlaceholder('输入游戏 ID').inputValue(), '12')
    user.role = 'viewer'
    await page.reload()
    await input.waitFor()
    assert.equal(await button('删除').count(), 0)
  } finally {
    await browser.close()
  }
})
