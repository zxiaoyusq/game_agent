// 在内存构建页面，浏览器全部请求由测试接管，避免触发上传、模型调用或发布。
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { build } from 'vite'
import { deliveryPlan, executionError, projectSteps, runStep, verificationLabels } from '../data/gameWorkflow.js'
import { activityDetails, currentActivity, runActivity } from '../utils/workflowActivity.js'

test('正式流程保留默认值，编辑器源工程不会提交隐藏的自动执行配置', () => {
  const plan = { auto_publish: true, stages: {} }
  assert.equal(deliveryPlan(plan, false), plan)
  const draft = { ...plan, standalone_code: true, execution: { verification: 'none' } }
  assert.deepEqual(deliveryPlan(draft, true), { stages: {}, auto_publish: false, publish_slug: '' })
  assert.equal(deliveryPlan(draft, false).auto_publish, false)
  assert.equal(draft.auto_publish, true)
  const baseline = { baseline_mode: 'reuse', baseline_path: 'docs/review.txt' }
  assert.match(executionError(baseline, false), /导入原工程/)
  assert.equal(executionError(baseline, true), '')
  for (const path of ['', '../doc', 'a/./doc', '/doc', 'C:\\doc']) {
    assert.match(executionError({ ...baseline, baseline_path: path }, true), /相对路径/)
  }
  const version = { name: 'R1', request: '交付首版' }
  assert.match(executionError({ milestones: Array(13).fill(version) }), /12/)
  assert.match(executionError({ milestones: [{ ...version, requirements: Array(51).fill('测试') }] }), /50/)
  assert.match(executionError({ milestones: [{ ...version, requirements: ['测'.repeat(301)] }] }), /300/)
})

test('新建时各版本只构建，旧模板和历史运行保留原记录', () => {
  const legacy = { verification: 'full', intermediate_verification: 'full', baseline_mode: 'full' }
  const plan = { standalone_code: true, execution: legacy }
  assert.deepEqual(deliveryPlan({ standalone_code: true }, false).execution, { verification: 'basic' })
  assert.deepEqual(deliveryPlan(plan, false).execution, { verification: 'basic', intermediate_verification: 'basic' })
  assert.deepEqual(deliveryPlan({ execution: legacy }, false).execution, {})
  assert.deepEqual(deliveryPlan({ execution: { verification: 'none', intermediate_verification: 'none' } }, false).execution, {})
  assert.deepEqual(plan.execution, { verification: 'full', intermediate_verification: 'full', baseline_mode: 'full' })
  assert.equal(verificationLabels.full, '完整验收')
  const project = { production_plan: {}, stages: [{ id: 'test', run_id: 'last' }] }
  const oldRun = { id: 'last', stage: 'test', verification: 'full' }
  const delivery = { ...oldRun, verification: 'basic' }
  assert.equal(projectSteps(project, []).at(-1).name, '构建交付')
  assert.equal(projectSteps(project, [delivery]).at(-1).name, '构建交付')
  assert.equal(projectSteps(project, [oldRun]).at(-1).name, '测试验收')
  assert.equal(projectSteps({}, []).at(-1).name, '测试验收')
  assert.equal(runStep(delivery).name, '构建交付')
  assert.equal(runStep(oldRun).name, '测试验收')
  const active = { status: 'running', activity: { phase: 'tool', tool: 'run_validation' } }
  assert.match(currentActivity({ ...delivery, ...active }), /执行构建$/)
  assert.match(currentActivity({ ...oldRun, ...active }), /执行构建与测试$/)
})

test('图步耗尽和空转分别标识，版本启动与完成状态分开', () => {
  const events = ['graph_segment_started', 'graph_budget_warning', 'graph_budget_stopped', 'milestone_started', 'milestone_completed']
  const entries = runActivity({ id: 'test', events: events.map((type, seq) => ({ type, seq })) })
  assert.deepEqual(entries.map(entry => entry.status), ['started', 'warning', 'failed', 'started', 'completed'])
  assert.match(currentActivity({ status: 'failed', activity: { error_kind: 'graph_stalled' } }), /停止/)
  assert.match(activityDetails({ status: 'failed', activity: { remaining_steps: 0, step_limit: 1000 } }), /0\/1000/)
})

test('独立编码从原包复用基线并顺序开发，页面按本次运行展示进度和未验收快照', async () => {
  const template = JSON.parse(await readFile(new URL('../../../resources/workflow-templates/03-existing-project.json', import.meta.url)))
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const { output } = await build({ configLoader: 'native', build: { write: false, copyPublicDir: false } })
  const assets = new Map(output.map(file => ['/' + file.fileName, file]))
  const origin = 'https://studio.test'
  const run = {
    id: 'test-run', stage: 'code', status: 'running', execution_mode: 'standalone', verification: 'none',
    created_at: '2026-01-01', updated_at: '2026-01-01', events: [],
    activity: { phase: 'model_inference', segment: 2, max_segments: 3, remaining_steps: 881, step_limit: 1000 },
    artifacts: [{ id: 'v1', name: 'R1.zip', url: '/api/workflow/artifacts/test-run/v1' }],
  }
  const fixtures = {
    '/api/auth/session': { user: { username: 'tester' } },
    '/api/produced-games': { items: [] }, '/api/knowledge/modules': { modules: {} }, '/api/knowledge/items': { items: [] },
    '/api/workflow/projects': [], '/api/workflow/templates': [template], '/api/workflow/skills': [],
    '/api/workflow/projects/example/skill-selection': { items: [], selected_paths: [], recommended_items: [] },
    '/api/workflow/runtime': { ready: true, models: [{ id: template.model_id, name: '测试模型' }] },
    '/api/workflow/catalog': {
      genres: [{ id: 'general', label: '通用', knowledge_paths: [] }],
      frameworks: [{ id: 'native-web', label: 'Web', knowledge_paths: [] }], documents: [],
    },
    '/api/workflow/project-imports/upload': { upload_id: 'test-upload', filename: 'game.zip' },
    '/api/workflow/project-imports/test-upload': {
      file_count: 3, skipped_count: 0, candidates: [''], supported: true, project_root: '', suggested_output_dir: '',
      engine_profile: { engine_label: 'Web', form_label: 'H5', evidence: [] },
    },
  }
  const unexpected = [], submissions = []
  const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(7000)
    page.on('pageerror', error => unexpected.push(error.message))
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname
      if (url.origin !== origin) return route.abort()
      const asset = assets.get(path === '/' ? '/index.html' : path)
      if (asset) return route.fulfill({ body: asset.code ?? asset.source,
        contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html' })
      if (path.endsWith('/project-imports/intent')) return route.fulfill({ json: { explicit: true } })
      if (path.endsWith('/templates/validate')) return route.fulfill({ json: req.postDataJSON() })
      if (path === '/api/workflow/projects' && req.method() === 'POST') {
        const payload = req.postDataJSON()
        submissions.push(payload)
        const project = { ...payload, task_type: 'standalone', id: 'example', stages: [] }
        run.milestones = payload.production_plan.execution.milestones.map((item, index) => ({
          ...item, verification: 'none', status: index ? 'running' : 'completed', artifact_id: index ? null : 'v1',
        }))
        fixtures['/api/workflow/projects/example/activity'] = { project, runs: [run] }
        return route.fulfill({ json: project })
      }
      if (req.method() !== 'GET' && !fixtures[path]) unexpected.push(path)
      return route.fulfill({ json: fixtures[path] ?? {} })
    })
    await page.goto(origin)
    await page.locator('.production-entry').click()
    await page.getByRole('button', { name: '＋ 创建新项目' }).click()
    await page.getByRole('button', { name: /使用 已有工程/ }).click()
    await page.locator('.import-upload input').setInputFiles({ name: 'game.zip', mimeType: 'application/zip', buffer: Buffer.from('测试') })
    await page.locator('.import-ready').waitFor()
    await page.getByRole('tab', { name: '执行与交付' }).click()
    const baseline = page.getByLabel(/原工程基线/)
    assert.equal(await baseline.locator('option[value="full"]').count(), 0)
    await baseline.selectOption('minimal')
    await page.locator('.launch-flow').getByText('构建交付').waitFor()
    await page.getByRole('button', { name: /独立编码副本/ }).click()
    assert.equal(await baseline.inputValue(), 'auto')
    assert.deepEqual(await baseline.locator('option').evaluateAll(rows => rows.map(row => row.value)), ['auto', 'reuse'])
    assert.equal(await page.locator('.publish-choice').count(), 0)
    const finalMode = page.getByLabel(/最终版本交付/)
    assert.equal(await finalMode.inputValue(), 'basic')
    assert.deepEqual(await finalMode.locator('option').evaluateAll(rows => rows.map(row => row.value)), ['basic', 'none'])
    await finalMode.selectOption('none')
    await page.getByRole('button', { name: /四阶段制作/ }).click()
    assert.equal(await finalMode.count(), 0)
    assert.equal(await page.locator('.publish-choice input').isChecked(), false)
    await page.getByRole('button', { name: /独立编码副本/ }).click()
    assert.equal(await finalMode.inputValue(), 'basic')
    await baseline.selectOption('reuse')
    await page.getByLabel(/已复核的清单路径/).fill('docs/review.txt')
    const add = page.getByRole('button', { name: '添加版本' })
    await add.click()
    await page.getByLabel('第 1 个版本需求').fill(' 换皮 ')
    await page.locator('.version-requirements summary').first().click()
    await page.locator('.version-requirements textarea').first().fill(' 保留动画\n\n修改贴图 ')
    await add.click()
    await page.getByLabel('第 2 个版本需求').fill('改玩法')
    const middleMode = page.getByLabel(/中间版本交付/)
    assert.equal(await middleMode.inputValue(), 'basic')
    assert.deepEqual(await middleMode.locator('option').evaluateAll(rows => rows.map(row => row.value)), ['basic', 'none'])
    await finalMode.selectOption('none')
    assert.equal(await middleMode.count(), 0)
    const consent = page.getByLabel(/我已确认玩法/)
    await consent.check()
    await page.getByLabel('第 2 个版本名').fill('r1')
    assert.equal(await consent.isChecked(), false)
    await page.getByText(/版本名「r1」重复/).waitFor()
    await page.getByLabel('第 2 个版本名').fill('R2')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 320, height: 810 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await consent.check()
    await page.getByRole('button', { name: '确认并开始独立编码' }).click()
    await page.locator('.run-versions').waitFor()
    assert.equal(submissions.length, 1)
    const { production_plan: plan, source_import: source, start_immediately: started } = submissions[0]
    assert.equal(started, true)
    assert.equal(source.upload_id, 'test-upload')
    assert.equal(plan.standalone_code, true)
    assert.equal(plan.auto_publish, false)
    assert.deepEqual(plan.execution, {
      verification: 'none', intermediate_verification: 'none', baseline_mode: 'reuse', baseline_path: 'docs/review.txt',
      milestones: [{ name: 'R1', request: '换皮', requirements: ['保留动画', '修改贴图'] }, { name: 'R2', request: '改玩法' }],
    })
    await page.getByText(/执行段 2\/3.*881\/1000/).waitFor()
    await page.getByText(/已完成 1\/2.*R2 执行中/).click()
    const link = page.getByRole('link', { name: '下载 R1 快照' })
    assert.equal(await link.getAttribute('href'), run.artifacts[0].url)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('tab', { name: '游戏预览' }).click()
    await page.getByText(/本次选择了跳过构建与测试/).waitFor()
    run.status = 'failed'
    await page.locator('.run-versions summary').getByText(/R2 执行失败/).waitFor()
    assert.deepEqual(unexpected, [])
  } finally {
    await browser.close()
  }
})
