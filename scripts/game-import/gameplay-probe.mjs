// 在隔离的 Chromium 中，只通过玩家输入操作页面；每步截图供原型阶段复核。
export async function probeGameplay(page, actions, mobile, directory, offset = 0) {
  const { width, height } = page.viewportSize()
  const touch = mobile && actions.some(step => step.action === 'swipe')
    ? await page.context().newCDPSession(page) : null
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
    if (step.expect_text) {
      // 在玩家操作后读取真实可见状态，关卡或计分文字没有出现时，浏览器验收返回失败。
      await page.getByText(step.expect_text, {exact: false}).filter({visible: true}).first().waitFor({state: 'visible', timeout: 5000})
    }
    const file = directory + '/step-' + (offset + index + 1) + '.png'
    await page.screenshot({path: file})
    screenshots.push(file)
  }
  if (touch) await touch.detach()
  return screenshots
}
