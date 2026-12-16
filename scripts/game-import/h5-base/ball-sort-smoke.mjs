// 对已有 Cocos 游戏做兼容性验证。只通过游戏公开的只读状态定位管子并检查操作结果。
import assert from 'node:assert/strict'

export default async function smoke({page, step}) {
  await page.waitForFunction(() => Boolean(window.ballSortGame))
  await step({action:'observe', wait_ms:150})
  const state = () => page.evaluate(() => window.ballSortGame.getState())
  const before = await state()
  const {width, height} = page.viewportSize()
  const rect = await page.locator('canvas').boundingBox()
  const scale = Math.min(rect.width / 540, rect.height / 960)
  // 使用项目原有测试的第一步合法移动，从第 1 管移动到第 4 管。
  for (const index of [0, 3]) {
    const point = before.tubePositions[index]
    await step({action:'tap', x:(rect.x + rect.width / 2 + point.x * scale) / width,
      y:(rect.y + rect.height / 2 - point.y * scale) / height, wait_ms:350})
  }
  await page.waitForFunction(() => !window.ballSortGame.getState().busy)
  const after = await state()
  assert.equal(after.moves, before.moves + 1)
  assert.notDeepEqual(after.board, before.board)
}
