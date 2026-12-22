// 任务控制验收：拦截写接口验证路由、等待状态与竞态，不停止用户任务或触发模型计费。
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const output = path.resolve(process.env.OUTPUT_DIR || 'logs/workflow-controls')
await fs.mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(10000)
const errors = [], requests = [], requestBodies = [], unexpectedWrites = []
const taskMetrics = (seconds, tokens, running = true, complete = true) => ({
  elapsed_seconds: seconds, running, total_tokens: tokens, elapsed_complete: true, usage_complete: complete,
})
const projects = ['pipeline-control', 'manual-control'].map((id, index) => ({
  id, name: index ? '手动阶段控制验收' : '全流程控制验收', brief: { idea: '验证停止与继续' },
  ...(index ? {} : { production_plan: {}, pipeline: {
    id: 'pipeline-id', status: 'running', run_id: `${id}-run`, metrics: taskMetrics(90, 48_000),
  } }),
  stages: ['prototype', 'art', 'code', 'test'].map((stage, i) => ({
    id: stage, status: i < 2 ? 'completed' : i === 2 ? 'running' : 'pending',
    run_id: i === 2 ? `${id}-run` : null,
  })),
  preview: { status: 'ready', revision: 'v1', url: `/api/workflow/projects/${id}/preview/index.html` },
}))
const runs = projects.map(project => ({
  id: `${project.id}-run`, stage: 'code', status: 'running', attempt: 2,
  model_provider: 'api-key', model_id: 'claude-sonnet-5-5-kiro',
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), events: [], artifacts: [],
  metrics: taskMetrics(12, 8_000),
}))
const runPreview = id => ({ status: 'ready', revision: 'v1', url: `/api/workflow/runs/${id}/preview/test-ticket/index.html` })
const artCopies = ['first-art-copy', 'second-art-copy'].map((id, index) => ({
  ...runs[1], id, stage: 'art', status: index ? 'completed' : 'failed', execution_mode: 'standalone',
  created_at: `2026-01-0${index + 1}`, artifacts: [{ id: 'atlas', name: id + '.png' }],
  preview: index ? runPreview(id) : { status: 'unavailable', reason: '本次运行只交付了图集。' },
  metrics: taskMetrics(index === 0 ? 65 : 12, index === 0 ? 3_200 : null, false, false),
}))
const olderCopy = { ...artCopies[1], id: 'older-art-copy', created_at: '2025-11-01', preview: runPreview('older-art-copy') }
const reportRun = {
  ...artCopies[1], id: 'analysis-only', stage: 'prototype', created_at: '2025-12-01',
  preview: { status: 'unavailable', reason: '这次运行交付了分析报告。' }, artifacts: [{ id: 'report', name: 'analysis.md' }],
}
let failNext = false, holdNext = false, release, activityGate, frameLoads = 0
let previewGate
const runPreflights = []
function holdRunPreview(id) {
  previewGate = { id, release: Promise.withResolvers() }
  return previewGate
}
page.on('pageerror', error => errors.push(error.message))
page.on('framenavigated', frame => { if (frame !== page.mainFrame()) frameLoads++ })
function setStatus(index, status) {
  runs[index].status = status
  runs[index].metrics.running = status === 'running'
  runs[index].updated_at = new Date().toISOString()
  projects[index].stages[2].status = status
  if (projects[index].pipeline) {
    projects[index].pipeline.status = status
    projects[index].pipeline.metrics.running = status === 'running'
  }
}
await page.route(url => url.pathname.startsWith('/api/'), async route => {
  const request = route.request(), url = new URL(request.url()), pathname = url.pathname
  // 控制验收从已登录的测试会话开始，首页和工作台初始化均不读取正式项目。
  if (request.method() === 'GET') {
    const fixtures = {
      '/api/auth/session': { user: { username: 'tester' } },
      '/api/produced-games': { items: [] },
      '/api/workflow/catalog': { genres: [], frameworks: [], documents: [] },
      '/api/workflow/runtime': { ready: true, models: [
        { id: 'gpt-6.2-sol', name: 'GPT 6.2 Sol' }, { id: 'claude-sonnet-5-5-kiro', name: 'Claude Sonnet' },
      ] },
      '/api/workflow/templates': [], '/api/workflow/skills': [],
    }
    if (pathname in fixtures) return route.fulfill({ json: fixtures[pathname] })
  }
  const index = pathname.includes('manual-control') ? 1 : 0
  if (pathname.endsWith('/skill-selection')) return route.fulfill({ json: { items: [], recommended_items: [], selected_paths: [] } })
  if (request.method() === 'POST') {
    if (pathname === '/api/workflow/runs/first-art-copy/resume') {
      requests.push(pathname)
      requestBodies.push(request.postDataJSON())
      Object.assign(artCopies[0], request.postDataJSON(), { status: 'running', attempt: 3 })
      return route.fulfill({ json: artCopies[0] })
    }
    if (!/^\/api\/workflow\/(projects\/(pipeline-control|manual-control)\/pipeline|runs\/(pipeline-control|manual-control)-run)\/(cancel|resume)$/.test(pathname)) {
      unexpectedWrites.push(pathname)
      return route.abort()
    }
    requests.push(pathname + url.search)
    requestBodies.push(request.postData() ? request.postDataJSON() : null)
    if (holdNext) {
      holdNext = false
      await new Promise(resolve => { release = resolve })
      release = null
    }
    if (failNext) {
      failNext = false
      return route.fulfill({ status: 409, json: { detail: '验收用错误：请稍后重试' } })
    }
    if (pathname.endsWith('/resume')) runs[index].attempt++
    setStatus(index, pathname.endsWith('/cancel') ? 'cancelled' : 'running')
    // 控制回执与真实接口一致，只由活动接口提供统计。
    const { metrics: _metrics, ...runReceipt } = runs[index]
    if (!pathname.includes('/pipeline/')) return route.fulfill({ json: runReceipt })
    const { metrics: _pipelineMetrics, ...pipelineReceipt } = projects[index].pipeline
    return route.fulfill({ json: { ...projects[index], pipeline: pipelineReceipt } })
  }
  if (pathname.includes('/preview/')) {
    const owner = pathname.split('/')[4]
    if (pathname.startsWith('/api/workflow/runs/') && request.resourceType() === 'fetch') {
      runPreflights.push(owner)
      if (previewGate?.id === owner) {
        await previewGate.release.promise
      }
    }
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><h1>${owner}</h1><button onclick="this.textContent='游戏已开始'">开始游戏</button>` })
  }
  if (pathname.endsWith('/projects')) return route.fulfill({ json: projects })
  if (pathname.endsWith('/activity')) {
    if (activityGate) {
      const gate = activityGate
      activityGate = null
      await gate
    }
    return route.fulfill({ json: { project: projects[index], runs: index === 1 ? [runs[1], ...artCopies, olderCopy, reportRun] : [runs[0]] } })
  }
  if (pathname.includes('/projects/')) return route.fulfill({ json: projects[index] })
  return route.fulfill({ json: {} })
})
const stop = () => page.getByRole('button', { name: '停止生成', exact: true })
const resume = () => page.getByRole('button', { name: '继续任务', exact: true })
const previewTab = () => page.getByRole('tab', { name: '游戏预览', exact: true })
const artifactsTab = () => page.getByRole('tab', { name: '任务产物', exact: true })
const statistics = page.locator('.run-task-metrics')
async function openProject(index) {
  await page.locator('.project-card').filter({ hasText: projects[index].name }).locator('.project-open').click()
  await page.locator('.task-controls').waitFor()
}

try {
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:24681')
  await page.locator('.production-entry').click()
  await openProject(0)
  // 顶栏使用全流程汇总，切换预览不会以当前阶段的 Token 覆盖总量。
  await statistics.getByText('48,000', { exact: true }).waitFor()
  assert.equal(await statistics.getByText('8,000', { exact: true }).count(), 0)
  const frame = page.frameLocator('.live-preview iframe')
  await frame.getByRole('button', { name: '开始游戏' }).click()
  assert.equal(await page.locator('.live-preview iframe').getAttribute('sandbox'), 'allow-scripts allow-pointer-lock')
  const initialFrameLoads = frameLoads
  await artifactsTab().click()
  assert(await previewTab().isVisible())
  await previewTab().click()
  assert(await frame.getByRole('button', { name: '游戏已开始' }).isVisible())
  assert.equal(frameLoads, initialFrameLoads, '切换任务产物时应保留已有试玩')
  // 错误保持可见，轮询不能把失败的停止伪装成成功。
  failNext = true
  await stop().click()
  await page.locator('.task-control-error').waitFor()
  await page.waitForTimeout(2200)
  assert(await page.locator('.task-control-error').isVisible())
  assert(await stop().isEnabled())
  holdNext = true
  await stop().click()
  await page.getByRole('button', { name: '正在停止…', exact: true }).waitFor()
  assert(await page.getByRole('button', { name: '正在停止…', exact: true }).isDisabled())
  assert.equal(await resume().count(), 0)
  const pendingCount = requests.length
  await page.getByRole('button', { name: '正在停止…', exact: true }).evaluate(button => button.click())
  assert.equal(requests.length, pendingCount, '停止请求未结束时不得重复提交')
  const { promise, resolve: continueActivity } = Promise.withResolvers()
  activityGate = promise
  release()
  await page.locator('.run-global-status.cancelled').waitFor()
  assert.match(await statistics.innerText(), /48,000/, '活动接口同步期间保留同一流程的统计')
  continueActivity()
  await resume().waitFor()
  await statistics.getByText('1 分 30 秒', { exact: true }).waitFor()
  assert.match(await statistics.innerText(), /48,000/)
  assert(await page.getByText('生成任务已停止', { exact: true }).isVisible())
  assert.equal(requests.at(-1), '/api/workflow/projects/pipeline-control/pipeline/cancel')
  await page.screenshot({ path: path.join(output, 'stopped.png') })
  // 刷新后从服务端状态重建继续入口；继续请求与停止请求使用同一项目。
  await page.reload()
  await page.locator('.production-entry').click()
  await openProject(0)
  await resume().waitFor()
  holdNext = true
  await resume().click()
  await page.getByRole('button', { name: '正在继续…', exact: true }).waitFor()
  release()
  await stop().waitFor()
  assert.equal(requests.at(-1), '/api/workflow/projects/pipeline-control/pipeline/resume')
  assert.equal(requestBodies.at(-1), null, '直接继续应让服务端沿用检查点的模型')
  const restoredLoads = frameLoads
  // 手动阶段使用具体运行 ID；不能误调用全流程接口。
  await page.getByRole('button', { name: '返回我的项目', exact: true }).click()
  await openProject(1)
  await stop().click()
  await resume().waitFor()
  assert.equal(requests.at(-1), '/api/workflow/runs/manual-control-run/cancel?expected_attempt=2')
  await page.getByRole('button', { name: '更换模型' }).click()
  const modelSelect = page.getByLabel('恢复模型', { exact: true })
  await modelSelect.selectOption('gpt-6.2-sol')
  await page.waitForTimeout(2200)
  assert.equal(await modelSelect.inputValue(), 'gpt-6.2-sol', '轮询同一运行应保留尚未提交的选择')
  failNext = true
  await resume().click()
  await page.locator('.task-control-error').waitFor()
  assert(await resume().isEnabled())
  await resume().click()
  await stop().waitFor()
  assert.equal(requests.at(-1), '/api/workflow/runs/manual-control-run/resume')
  assert.deepEqual(requestBodies.at(-1), { model_provider: 'api-key', model_id: 'gpt-6.2-sol' })
  for (const [width, height] of [[1440, 720], [1024, 768], [390, 844], [320, 740]]) {
    await page.setViewportSize({ width, height })
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
      button: document.querySelector('.task-action-button').getBoundingClientRect().bottom,
    }))
    assert(layout.width <= width && layout.height <= height + 1 && layout.button <= height, `任务控制不得溢出：${JSON.stringify(layout)}`)
    assert(await statistics.isVisible())
    assert(await previewTab().isVisible())
    assert(await artifactsTab().isVisible())
  }
  await page.screenshot({ path: path.join(output, 'mobile-running.png') })
  await page.setViewportSize({ width: 1440, height: 900 })
  // 请求发出后切换项目，旧项目响应不能把新工作台覆盖掉。
  holdNext = true
  await stop().click()
  await page.getByRole('button', { name: '正在停止…', exact: true }).waitFor()
  assert.equal(requests.at(-1), '/api/workflow/runs/manual-control-run/cancel?expected_attempt=3')
  await page.getByRole('button', { name: '返回我的项目', exact: true }).click()
  await openProject(0)
  release()
  await page.waitForTimeout(500)
  assert(await page.getByRole('heading', { name: projects[0].name, exact: true }).isVisible())
  assert(await stop().isEnabled())
  const beforeControl = frameLoads
  await frame.getByRole('button', { name: '开始游戏' }).click()
  await stop().click()
  await resume().waitFor()
  assert.equal(frameLoads, beforeControl, '停止不能重载正在试玩的游戏')
  assert(await frame.getByRole('button', { name: '游戏已开始' }).isVisible())
  await page.getByRole('button', { name: '更换模型' }).click()
  await page.getByLabel('恢复模型', { exact: true }).selectOption('gpt-6.2-sol')
  await resume().click()
  await stop().waitFor()
  assert.equal(requests.at(-1), '/api/workflow/projects/pipeline-control/pipeline/resume')
  assert.deepEqual(requestBodies.at(-1), { model_provider: 'api-key', model_id: 'gpt-6.2-sol' })
  assert.equal(frameLoads, beforeControl, '继续不能重载已有试玩版本')
  setStatus(0, 'awaiting_input')
  await page.getByText('任务正在等待你的补充', { exact: true }).waitFor()
  await stop().click()
  await resume().waitFor()
  setStatus(0, 'completed')
  await page.locator('.task-controls').waitFor({ state: 'hidden' })
  // 同项目多次独立换皮时，产物、恢复按钮和目标 ID 必须属于所选的同一份副本。
  await page.getByRole('button', { name: '返回我的项目', exact: true }).click()
  await openProject(1)
  const slowPreview = holdRunPreview(artCopies[1].id)
  await page.getByRole('button', { name: '查看独立任务' }).click()
  const runSelector = page.getByLabel('当前独立运行')
  await page.getByText('正在加载新构建…', { exact: true }).waitFor()
  await page.waitForResponse(response => response.url().endsWith('/manual-control/activity'))
  slowPreview.release.resolve()
  await frame.getByRole('heading', { name: artCopies[1].id }).waitFor()
  assert.deepEqual(runPreflights, [artCopies[1].id], '轮询不能打断耗时的试玩入口检查')
  assert.equal(await runSelector.inputValue(), artCopies[1].id)
  assert.equal(await previewTab().getAttribute('aria-selected'), 'true', '已完成的可玩副本应默认打开预览')
  assert.equal(await page.locator('.live-preview iframe').getAttribute('sandbox'), 'allow-scripts allow-pointer-lock')
  await page.getByText('本次运行版本', { exact: true }).waitFor()
  await statistics.getByText('—', { exact: true }).waitFor()
  await frame.getByRole('button', { name: '开始游戏' }).click()
  const standaloneFrameLoads = frameLoads
  await artifactsTab().click()
  assert(await page.getByText('second-art-copy.png', { exact: true }).isVisible())
  await artifactsTab().press('ArrowLeft')
  assert.equal(await previewTab().getAttribute('aria-selected'), 'true')
  assert(await frame.getByRole('button', { name: '游戏已开始' }).isVisible())
  assert.equal(frameLoads, standaloneFrameLoads, '独立任务切换页签也应保留试玩')
  // 两次运行即使用同一个 revision，也必须加载各自的入口和全新游戏状态。
  await runSelector.selectOption(olderCopy.id)
  await frame.getByRole('heading', { name: olderCopy.id }).waitFor()
  assert(await frame.getByRole('button', { name: '开始游戏' }).isVisible())
  await runSelector.selectOption(artCopies[1].id)
  await frame.getByRole('heading', { name: artCopies[1].id }).waitFor()
  const stalePreview = holdRunPreview(olderCopy.id)
  await runSelector.selectOption(olderCopy.id)
  await page.getByText('正在加载新构建…', { exact: true }).waitFor()
  // 已完成的报告只展示该次运行的产物。慢请求稍后返回也不能让上一个游戏重新出现。
  await runSelector.selectOption(reportRun.id)
  await page.getByText('analysis.md', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await artifactsTab().getAttribute('aria-selected'), 'true')
  await previewTab().click()
  await page.getByRole('heading', { name: '本次运行没有可试玩版本' }).waitFor()
  assert(await page.getByText(reportRun.preview.reason, { exact: true }).isVisible())
  stalePreview.release.resolve()
  await page.waitForResponse(response => response.url().endsWith('/manual-control/activity'))
  assert.equal(await page.locator('.live-preview iframe').count(), 0)
  assert.equal(await page.getByRole('link', { name: '独立窗口试玩' }).count(), 0)
  await page.getByRole('button', { name: '查看任务产物' }).click()
  assert(await page.getByText('analysis.md', { exact: true }).isVisible())
  await page.setViewportSize({ width: 1440, height: 900 })
  // 若服务端错误关联同项目另一运行的试玩入口，前端拒绝跨副本加载。
  reportRun.preview = artCopies[1].preview
  const beforeInvalid = runPreflights.length
  await previewTab().click()
  await page.getByText('本次试玩地址无效，请刷新后重试。', { exact: true }).waitFor()
  assert.equal(runPreflights.length, beforeInvalid)
  await runSelector.selectOption(artCopies[0].id)
  await page.getByText('first-art-copy.png', { exact: true }).waitFor()
  assert.match(await statistics.innerText(), /1 分 5 秒[\s\S]*3,200\s*已记录/)
  await page.getByRole('button', { name: '更换模型' }).click()
  await page.getByLabel('恢复模型', { exact: true }).selectOption('gpt-6.2-sol')
  await resume().click()
  await stop().waitFor()
  assert.equal(requests.at(-1), '/api/workflow/runs/first-art-copy/resume')
  assert.deepEqual(requestBodies.at(-1), { model_provider: 'api-key', model_id: 'gpt-6.2-sol' })
  assert.equal(artCopies[1].status, 'completed', '其他独立任务应保留原状态')
  assert.deepEqual(errors, [])
  assert.deepEqual(unexpectedWrites, [])
  console.log('任务控制验收通过：' + JSON.stringify({ requests, initialFrameLoads, restoredLoads, errors, unexpectedWrites }))
} finally {
  release?.()
  previewGate?.release.resolve()
  await browser.close()
}
