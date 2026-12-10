// 在 frontend 目录用 direct-node.mjs 运行。构建只在内存中，所有浏览器请求都由测试接管。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

test('美术预览随轻量活动更新，只能通过会话产物地址查看和下载', async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const { output } = await build({ configLoader: 'native', build: { write: false, copyPublicDir: false } })
  const assets = new Map(output.map(file => ['/' + file.fileName, file]))
  const origin = 'https://studio.test'
  const run = { id: 'art-run', stage: 'art', status: 'running', created_at: '2026-01-01', updated_at: '2026-01-01', events: [], artifacts: [] }
  const project = { id: 'art-test', name: '美术预览测试', brief: {}, stages: [
    { id: 'prototype', status: 'completed' }, { id: 'art', status: 'running', run_id: run.id },
  ] }
  const projectPath = '/api/workflow/projects/' + project.id
  const runPath = '/api/workflow/runs/' + run.id
  const filePath = '/api/workflow/artifacts/art-run/early'
  const preview = { id: 'early', name: '效果图.png', kind: 'image', preview: true, url: filePath + '?v=1' }
  const report = { id: 'report', name: '阶段报告.md', kind: 'text', url: '/api/workflow/artifacts/art-run/report' }
  const reads = { activity: 0, history: 0, detail: 0, image: 0 }
  const unexpected = []
  const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] })
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => unexpected.push(error.message))
    await context.addCookies([{ name: 'test_session', value: 'offline', url: origin }])
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname
      if (url.origin !== origin || (req.method() !== 'GET' && !path.endsWith('/skill-selection'))) {
        unexpected.push(req.method() + ' ' + req.url())
        return route.abort()
      }
      const asset = assets.get(path === '/' ? '/index.html' : path)
      if (asset) return route.fulfill({ body: asset.code ?? asset.source,
        contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html' })
      if (path === filePath) {
        reads.image++
        assert.match(await req.headerValue('cookie'), /test_session=offline/)
        return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WL8hKIAAAAASUVORK5CYII=', 'base64') })
      }
      if (path === projectPath + '/activity') {
        reads.activity++
        const events = run.events.map(event => ({ ...event, data: {} }))
        return route.fulfill({ json: { project, runs: [{ ...run, events }] } })
      }
      if (path === projectPath + '/runs') { reads.history++; return route.fulfill({ json: [run] }) }
      if (path === runPath) { reads.detail++; return route.fulfill({ json: run }) }
      const fixtures = {
        '/api/auth/session': { user: { username: 'tester' } }, '/api/produced-games': { items: [] },
        '/api/workflow/projects': [project], [projectPath]: project,
        '/api/workflow/runtime': { ready: true }, '/api/workflow/catalog': { genres: [], frameworks: [], documents: [] },
        '/api/workflow/templates': [], '/api/workflow/skills': [],
        [projectPath + '/skill-selection']: { items: [], recommended_items: [], selected_paths: [] },
      }
      if (path.startsWith('/api/workflow/') && !(path in fixtures)) unexpected.push(path)
      return route.fulfill({ json: fixtures[path] ?? {} })
    })
    await page.goto(origin)
    await page.locator('.production-entry').click()
    await page.locator('.project-open').click()
    await page.locator('.run-group').waitFor()

    // 工作阶段发生变化时，即使没有新增模型消息，页面也必须从轻量轮询换成真实活动。
    const phaseStart = new Date().toISOString()
    run.activity = { phase: 'final_verification', active: true, started_at: phaseStart, last_activity_at: phaseStart }
    await page.getByText('正在核验最终交付', { exact: true }).waitFor()
    assert.match(await page.locator('.current-activity small').innerText(), /当前操作已用.*开始.*最近活动/)
    run.activity.phase = 'archiving'
    await page.getByText('正在归档交付文件', { exact: true }).waitFor()
    run.activity = null

    // 不增加事件、不修改时间戳，覆盖活动分组的渲染缓存以及同一预览地址的更新。
    const invalidUrls = [undefined, '/public/example.png', origin + '/api/workflow/artifacts/other-run/bad-2',
      'https://external.test/api/workflow/artifacts/art-run/bad-3']
    run.artifacts = [preview, ...invalidUrls.map((url, i) => ({ ...preview, id: 'bad-' + i, url }))]
    const feed = page.locator('.activity-feed')
    const view = feed.getByRole('link', { name: '查看 ' + preview.name })
    await view.waitFor()
    assert.equal(await view.getAttribute('href'), preview.url)
    assert.equal(await feed.getByText('预览/未验收', { exact: true }).count(), 1 + invalidUrls.length)
    assert.equal(await feed.getByText('暂无认证链接').count(), invalidUrls.length)
    assert.equal(await feed.getByText(/已归档/).count(), 0)
    assert.equal(reads.image, 0)
    preview.url = filePath + '?v=2'
    run.artifacts = [preview, { ...report, preview: 'true' }]
    await feed.getByText('已归档 1 份产物').waitFor()
    assert.equal(await view.getAttribute('href'), preview.url)
    assert.equal(await feed.getByText('预览/未验收', { exact: true }).count(), 1)
    const [original] = await Promise.all([page.waitForEvent('popup'), view.click()])
    assert.equal(original.url(), origin + preview.url)
    await original.close()
    const [download] = await Promise.all([page.waitForEvent('download'), feed.getByRole('link', { name: '下载 ' + preview.name }).click()])
    assert.equal(download.suggestedFilename(), preview.name)
    assert.deepEqual([reads.history, reads.detail], [0, 0])
    assert(reads.activity >= 3)

    // 人为组合“待确认 + 仅预览”，确保单有预览仍不能送审；正式文件出现后仍需人工勾选。
    run.status = project.stages[1].status = 'awaiting_confirmation'
    run.artifacts = [preview]
    run.events = [{ seq: 1, type: 'test_event', message: '已有证据', data: { output: '首次完整证据' } }]
    await page.getByRole('button', { name: '项目详情' }).click()
    await page.locator('.artifact-list button').click()
    await page.waitForFunction(() => document.querySelector('.artifact-preview img')?.naturalWidth > 0)
    assert.equal(await page.locator('.artifact-preview .preview-label').textContent(), '预览/未验收')
    const check = page.locator('.review-panel input'), confirm = page.getByRole('button', { name: '确认本阶段' })
    assert(await check.isDisabled())
    assert(await confirm.isDisabled())
    const fullReads = [reads.history, reads.detail]

    // 同一快照可以转为正式产物；一旦只剩未验收预览，旧的评审勾选必须撤销。
    run.artifacts = [{ ...preview, preview: false }]
    await page.locator('.artifact-preview .preview-label').waitFor({ state: 'detached' })
    await check.check()
    assert(await confirm.isEnabled())
    run.artifacts = [preview]
    await page.locator('.artifact-preview .preview-label').waitFor()
    assert(!(await check.isChecked()))
    assert(await confirm.isDisabled())
    run.artifacts = [report]
    run.events.push({ seq: 2, type: 'test_event', message: '新事件', data: { output: '后续完整证据' } })
    await page.getByText('新事件', { exact: true }).waitFor()
    assert.equal(await page.locator('.artifact-preview').count(), 0)
    assert.match(await page.locator('.events').textContent(), /首次完整证据/)
    assert.doesNotMatch(await page.locator('.events').textContent(), /后续完整证据/)
    assert.deepEqual([reads.history, reads.detail], fullReads)
    assert(await check.isEnabled())
    assert(await confirm.isDisabled())
    await page.getByRole('button', { name: '刷新完整事件' }).click()
    await page.locator('.events pre').filter({ hasText: '后续完整证据' }).waitFor({ state: 'attached' })
    assert.equal(reads.detail, fullReads[1] + 1)
    await check.check()
    assert(await confirm.isEnabled())
    assert.deepEqual(unexpected, [])
  } finally { await browser.close() }
})
