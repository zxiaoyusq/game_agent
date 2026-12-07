// 在隔离的 Chromium 中，只通过玩家输入操作页面；每步截图供原型阶段复核。
export async function probeGameplay(page, actions, mobile, directory) {
  const { width, height } = page.viewportSize()
  const touch = mobile ? await page.context().newCDPSession(page) : null
  const screenshots = []
  for (const [index, step] of actions.entries()) {
    const x = Math.round(step.x * (width - 1)), y = Math.round(step.y * (height - 1))
    const endX = Math.round(step.end_x * (width - 1)), endY = Math.round(step.end_y * (height - 1))
    // 复测持久化时保留同一浏览器上下文、端口和存储分区。
    if (step.action === 'reload') await page.reload({waitUntil: 'networkidle'})
    if (step.action === 'press') await page.keyboard.press(step.key)
    if (step.action === 'tap') {
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
    }
    if (step.action === 'swipe') {
      if (mobile) {
        for (const [type, touchPoints] of [
          ['touchStart', [{x, y}]], ['touchMove', [{x: endX, y: endY}]], ['touchEnd', []],
        ]) await touch.send('Input.dispatchTouchEvent', {type, touchPoints})
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(endX, endY, {steps: 6})
        await page.mouse.up()
      }
    }
    await page.waitForTimeout(step.wait_ms)
    const file = directory + '/step-' + (index + 1) + '.png'
    await page.screenshot({path: file})
    screenshots.push(file)
  }
  return screenshots
}
