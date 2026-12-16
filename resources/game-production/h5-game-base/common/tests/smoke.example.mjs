// 依据实际布局、规则修改后另存为 tests/smoke.mjs。平台已经打开本次构建。
export default async function smoke({page, step}) {
  await step({action: 'observe'})
  await step({action: 'tap', x: .5, y: .5})
  // 替换为本次任务的真实成功反馈、关卡或存档断言。
  await page.getByText('下一关', {exact: true}).waitFor({timeout: 5000})
}
