# 场景计划与取证

首建先写 `tests/motion-plan.json`，返修优先沿用。按场景 key 索引，使用英文字母、数字、下划线或短横线，最多 48 字符。对应原版清单的每个编号恰好一次，单组最多 12 项，同一触发链可归组，每组最多一个独立教学步骤。以下对象展示一组场景配置。

```json
{
  "guide": {
    "items": "1,3-5",
    "trigger": "首次进入棋盘",
    "expected": "手势指向可选目标，正确点击后撤销",
    "file": "src/game/guide.mjs",
    "resources": ["resources/hand.png"],
    "tests": ["tests/guide.test.mjs"],
    "priority": true
  }
}
```

`file` 是真实游戏实现文件。多个功能共享脚本时，关联各自的测试和资源。仅对有来源证据的宿主专用或未启用内容，用 `outside` 取值 `host` 或 `unused` 及 `reason` 代替 `file`。关键反馈缺失不能排除。修改游戏前调用 `check_motion_plan`，返修传 `focus` 指明改动场景。

在 `scripts/motion-check.mjs` 导出命名对象 `scenes`，每个 key 对应独立测试。平台已打开本次构建，各场景独立页面和存档。可用测试专属的 `fixture({seed, storage, clock})` 在重载前固定随机数、真实存档字符串和毫秒时钟，配合 `page.clock.fastForward(ms)` 触发不同阶段。旧工程默认导出脚本仍可用。

```js
export const scenes = {
  async guide({page, frame, fixture}) {
    await fixture({seed: 42})
    const hand = page.locator('.hand')
    await hand.waitFor({state: 'visible'})
    await frame('guide', '目标上方出现引导手势')
    await page.locator('.target').click()
    await hand.waitFor({state: 'hidden'})
    await frame('guide', '点击后手势撤销')
  }
}
```

按项目实际元素和触发方式调整。每个场景保留 2–8 张阶段帧并断言状态变化，不复用其他场景的帧，不在页面中伪造效果。由最终测试按选中 key 实测。
