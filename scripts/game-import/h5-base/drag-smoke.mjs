// 坐标由设计尺寸折算到实际视口，桌面鼠标和移动触屏使用同一组断言。
export default async function smoke({page, step}) {
  const {width, height} = page.viewportSize()
  const scale = Math.min(width / 540, height / 960)
  await page.getByText('请向右拖动').waitFor({timeout: 4000})
  await step({action:'observe', wait_ms: 100})
  await step({action:'swipe', x:.5, y:.5, end_x:.5 + 135 * scale / width, end_y:.5,
    expect_text:'已进入下一关', wait_ms: 300})
  await step({action:'reload', wait_ms:100, expect_text:'已恢复进度'})
}
