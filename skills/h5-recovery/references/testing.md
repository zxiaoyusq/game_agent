# 增量测试与交付

## 开发

缺陷从原入口和同一存档复现。定位首个错误状态，连续两次按同一判断修复无效就先核实前提。在已有用例中覆盖正常操作、一条可能推翻判断的反例、受影响的相邻功能。输入时序问题同时记录触摸时点、即时反馈和动画结束后的状态，防止旧回调覆盖新输入。

只有性能专项才做同条件对比。固定设备、网络、缓存与场景，冷暖分测，起点一致，分别记录可操作和首次有效操作产生反馈的时间。比较多轮中位数并保留失败与波动。桌面模拟、浏览器、宿主与真机证据分列。

用 `tests/*.test.mjs` 验证受影响的规则、状态和输入。在测试里固定随机条件并确认前置状态，勿改玩家规则或反复重跑掩盖失败。局部验证可用 `validate_imported_project(action="test", cases=["tests/guide.test.mjs"])`。最后执行 `build` 和不传 cases 的 `test`，由平台判断关联范围。只改普通测试且无指定复验、已知缺陷时，可省去动效取证。

新工程交付 `tests/smoke.mjs`，可沿用以下函数签名。

```js
export default async ({ page, viewport, step }) => {
  await step({action: 'observe'})
  await step({action: 'tap', x: 0.5, y: 0.6, wait_ms: 250})
  // 按实际玩法检查可见反馈和规则进展。
  await page.getByText('Score 1', {exact: true}).waitFor({timeout: 3000})
}
```

每端独立运行，`viewport` 为 `desktop` 或 `mobile`。也可用 `tests/smoke.json`，按这两个键分别给出操作数组。每端 2–24 步，先 `observe`，再 `tap`、`swipe` 或 `press`，坐标是视口比例。手机端至少一次点按或滑动。需要存档验证时用 `reload`。操作数组每端至少在真实输入后用一次 `expect_text` 断言可见文字。纯画布请用 `tests/smoke.mjs` 断言实际进展，结合代表帧判断。覆盖核心操作、成功反馈及关卡推进，适用时覆盖结算与存档恢复。仅等待或渲染变化不能证明行为正确。

仅 `validation_mode=full` 需要完整回归脚本 `scripts/import-check.mjs`，从 `../.game-agent/browser/node_modules/playwright/index.mjs` 导入 Chromium，使用本地服务器实测 `.game-agent/build`。平台独立报告 `evidence/import-browser.json` 不可被覆盖。

## 独立测试

核对 `workflow/code.md` 和本次范围。只允许新增补测脚本，不得修改上游。调用 `check_motion_plan`，用 `validate_imported_project(action="check")` 执行一次双端简测。无简测文件的旧工程用 `actions_by_view` 传同结构操作数组。平台准备浏览器依赖，无需重复安装。

仅在 `keys` 非空时执行 `probe_original_motion`，按本轮报告和代表帧核对触发条件、目标、层级及状态变化。优先覆盖反馈、教学及历史缺陷，轻微颜色、粒子数量、时长差异可接受。未抽查、宿主专用和未启用场景分别保留原标记。

开发和测试均用 `submit_recovery_review` 交接，`summary` 概述改动、行为证据及限制。测试通过时传 `comparisons`，以实测场景 key 对应原版依据、当前帧与差异。发现运行错误、遮挡、错指、状态异常或遗漏时，传 `verdict="REPAIR"`，在摘要附复现条件、实测、预期和证据，有缺陷场景时传 `defects`。无须凑齐通过结论。历史结果仅作参考。
