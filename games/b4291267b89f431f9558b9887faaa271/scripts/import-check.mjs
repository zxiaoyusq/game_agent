// 只操作用户可见的按钮和牌。验收时使用磁盘入口并关闭网络，检查不依赖服务器。
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
const staged = existsSync('.game-agent/build/index.html')
const base = resolve(staged ? '.game-agent/build' : '.')
const { move } = createRequire(import.meta.url)(base + '/rules.js')
const local = resolve('.game-agent/browser/node_modules/playwright/index.mjs')
const { chromium } = await import(existsSync(local) ? pathToFileURL(local).href : 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const results = []
await mkdir('evidence', { recursive: true })
try {
  for (const mobile of [false, true]) {
    const label = mobile ? 'portrait' : 'desktop'
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1152, height: 720 }
    const page = await browser.newPage({ viewport, hasTouch: mobile, offline: true })
    const errors = [],
      external = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('requestfailed', (r) => errors.push(r.url()))
    page.on('request', (r) => {
      if (!r.url().startsWith('file:')) external.push(r.url())
    })
    const read = async () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.cell')].map((el) =>
          Number(
            el
              .querySelector('img')
              ?.getAttribute('src')
              .match(/(\d+)\.png$/)[1] || 0,
          ),
        ),
      )
    const tap = async (selector) => {
      const el = page.locator(selector)
      const box = await el.boundingBox()
      assert.ok(box, selector)
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
    }
    const clickTile = (i) => tap('[data-index="' + i + '"]')
    async function image(name) {
      await page.screenshot({ path: 'evidence/' + label + '-' + name + '.png' })
    }
    await page.goto(pathToFileURL(base + '/index.html').href)
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.tile').count(), 32)
    assert.ok(
      await page.evaluate(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0)),
    )
    await image('opening')
    await tap('#soundBtn')
    assert.equal(await page.locator('#soundBtn').getAttribute('aria-label'), '开启音效')
    await tap('#mix')
    await page.waitForTimeout(350)
    await tap('#hint')
    const hint = await page.locator('.hinted').evaluateAll((btns) => btns.map((b) => Number(b.dataset.index)))
    assert.equal(hint.length, 2)
    await clickTile(hint[0])
    assert.equal(await page.locator('.selected').count(), 1)
    await clickTile(hint[1])
    await page.waitForTimeout(540)
    assert.equal(await page.locator('#score').textContent(), '10')
    assert.equal(await page.locator('.tile').count(), 30)
    await image('paired')
    if (mobile) {
      const before = await read()
      await page.setViewportSize({ width: 844, height: 390 })
      await page.waitForTimeout(200)
      assert.deepEqual(await read(), before)
      assert.equal(await page.locator('#score').textContent(), '10')
      await image('landscape')
    }
    await tap('#pauseBtn')
    await page.getByRole('button', { name: '继续' }).click()
    for (let k = 1; k < 16; k++) {
      const cells = await read()
      const pair = move({ w: 8, h: 4, cells })
      assert.ok(pair, '当前还应有可连的一对')
      await clickTile(pair[0])
      await clickTile(pair[1])
      await page.waitForFunction((n) => document.querySelectorAll('.tile').length === n, 32 - 2 * (k + 1))
      await page.waitForTimeout(310)
    }
    await page.locator('dialog[open]').waitFor()
    assert.match(await page.locator('#heading').textContent(), /过关/)
    await image('clear')
    const score = Number(await page.locator('#score').textContent())
    assert.ok(score >= 160)
    await page.getByRole('button', { name: '下一关' }).click()
    await page.waitForTimeout(400)
    assert.equal(await page.locator('#level').textContent(), '第 2 关')
    assert.equal(await page.locator('.tile').count(), 36)
    await image('next')
    await page.reload()
    await page.waitForTimeout(300)
    assert.equal(await page.locator('#level').textContent(), '第 2 关')
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
    results.push({
      viewport,
      touch: mobile,
      landscape: mobile,
      firstScore: 10,
      pairs: 16,
      score,
      next: 2,
      afterReload: 2,
      errors,
      external,
    })
    await page.close()
  }
  await writeFile('evidence/offline-check.json', JSON.stringify(results, null, 2))
  console.log('离线试玩通过', JSON.stringify(results))
} finally {
  await browser.close()
}
