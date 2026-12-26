// 真实浏览器验证统一受理生命周期。所有请求仅由本测试的内存回执响应。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

const origin = 'https://studio.test'
const project = { id: 'p1', name: '链接迭代', brief: {}, model_provider: 'api-key', model_id: 'gpt-6.2-sol' }
const skill = {
  path: 'art/SKILL.md', name: '换皮', category_labels: ['美术与素材生产'], engines: ['native-web'],
  guide_status: 'outline', entry_tokens: 100, full_tokens: 1000,
}

function delivered(id, date) {
  return {
    id, created_at: date, status: 'completed', stage: 'code', events: [],
    delivery_check: { verification: 'browser' },
    preview: { status: 'ready', revision: id, url: '/api/workflow/runs/' + id + '/preview/ticket/index.html' },
    artifacts: [{ id: 'zip', path: 'releases/modified-project.zip', name: 'modified-project.zip',
      url: '/api/workflow/artifacts/' + id + '/zip' }],
  }
}

test('浏览器只取链接、恢复受理、停止派发、续做、按运行查看交付和画面复核', async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const { output } = await build({ configLoader: 'native', build: { write: false, copyPublicDir: false } })
  const assets = new Map(output.map(file => ['/' + file.fileName, file]))
  const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] })
  const submissions = [], unexpected = [], runs = []
  const fixtures = {
    '/api/auth/session': { user: { username: 'tester' } },
    '/api/produced-games': { items: [] },
    '/api/workflow/projects': [], '/api/workflow/templates': [], '/api/workflow/skills': [skill],
    '/api/workflow/projects/p1/activity': { project, runs },
    '/api/workflow/runtime': { ready: true, models: [{ id: project.model_id }] },
    '/api/workflow/catalog': {
      genres: [{ id: 'general', label: '通用' }],
      frameworks: [{ id: 'canvas-web', label: 'Canvas' }, { id: 'native-web', label: '原生 Web' }], documents: [],
    },
    '/api/workflow/project-imports/intent': { explicit: false },
    '/api/workflow/tasks/first': { task_id: 'first', status: 'running', phase: 'preparing', message: '恢复后继续准备' },
    '/api/workflow/tasks/first/cancel': { task_id: 'first', status: 'cancelled', message: '已停止派发' },
  }
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(6500)
    page.on('pageerror', error => unexpected.push(error.message))
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname
      if (url.origin !== origin) return route.abort()
      const asset = assets.get(path === '/' ? '/index.html' : path)
      if (asset) return route.fulfill({ body: asset.code ?? asset.source,
        contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html' })
      const preview = runs.find(run => run.preview.url === path)
      if (preview) return route.fulfill({ contentType: 'text/html', body: '<h1>' + preview.id + '</h1>' })
      if (path === '/api/workflow/tasks' && req.method() === 'POST') {
        const body = req.postDataJSON()
        submissions.push(body)
        if (submissions.length === 1) {
          return route.fulfill({ status: 202, json: { task_id: 'first', status: 'queued', phase: 'submitted' } })
        }
        if (submissions.length === 2) {
          fixtures['/api/workflow/projects'] = [project]
          return route.fulfill({ status: 202, json: { task_id: 'second', status: 'completed', project_id: 'p1' } })
        }
        if (submissions.length === 3) {
          return route.fulfill({ status: 202, json: { task_id: 'third', status: 'needs_clarification', message: '请补充角色类型' } })
        }
        project.current_version = { run_id: 'new', verification: 'browser' }
        runs.push({
          ...delivered('new', '2026-12-16'), prompt: body.prompt, task_message: '主角换成熊猫',
          asset_check: { status: 'unverified', items: [{ object: '背景', status: 'unverified', reason: '素材绘制在代码内' }] },
          visual_review: { status: 'completed', results: [{ goal: '熊猫', status: '达成', reason: '已看到熊猫' }] },
        })
        return route.fulfill({ status: 202, json: { task_id: 'fourth', status: 'completed', project_id: 'p1', run_id: 'new' } })
      }
      if (req.method() !== 'GET' && !fixtures[path]) unexpected.push(path)
      return route.fulfill({ json: fixtures[path] ?? {} })
    })

    await page.goto(origin)
    await page.locator('.production-entry').click()
    async function prepareLink() {
      await page.getByRole('button', { name: '＋ 创建新项目' }).click()
      await page.getByLabel('项目名称').fill(project.name)
      await page.getByLabel(/已有游戏链接/).fill('https://game.example.test/demo/')
      await page.getByRole('tab', { name: '执行与交付' }).click()
      await page.getByLabel(/仅准备工程/).check()
      await page.getByLabel(/我已确认玩法/).check()
      await page.getByRole('button', { name: '确认并保存工程' }).click()
    }
    await prepareLink()
    await page.getByRole('dialog').getByText(/任务编号 first/).waitFor()
    await page.reload()
    await page.locator('.production-entry').click()
    await page.getByText('恢复后继续准备').waitFor()
    await page.getByRole('button', { name: '停止任务' }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].prepare_only, true)
    assert.equal(submissions[0].source_url, 'https://game.example.test/demo/')
    assert(!('execution' in submissions[0]))
    await prepareLink()
    const input = page.getByRole('textbox', { name: '修改建议' })
    await input.fill('换主角')
    await page.getByRole('button', { name: '提交续做任务' }).click()
    await page.getByText('请补充角色类型').waitFor()
    assert.equal(await input.inputValue(), '换主角')

    // 模拟另一用户已经交付一个版本，明确选中此版本后续做。
    runs.push(delivered('old', '2026-12-15'))
    await page.locator('.revision-composer > details > summary').click()
    await page.getByLabel(/开发起点/).selectOption('old')
    await page.locator('.revision-composer .advanced-plan summary').click()
    await page.getByLabel('按分类查找 Skill').selectOption('美术与素材生产')
    await page.getByText(/章节索引.*入口约 100/).waitFor()
    await page.getByLabel('选择 换皮').selectOption('skill_paths')
    await input.fill('把主角换成熊猫')
    await page.getByRole('button', { name: '提交续做任务' }).click()
    await page.getByText('主角换成熊猫', { exact: true }).waitFor()
    assert.equal(submissions.length, 4)
    assert.equal(new Set(submissions.map(body => body.request_id)).size, 4)
    assert.equal(submissions[3].project_id, 'p1')
    assert.equal(submissions[3].base_run_id, 'old')
    assert.deepEqual(submissions[3].skill_paths, [skill.path])
    assert(!('stage' in submissions[3]))
    const frame = page.frameLocator('.live-preview iframe')
    await frame.getByText('new').waitFor()
    await page.getByRole('tab', { name: '任务产物' }).click()
    await page.getByText('素材来源与保留范围 · 待核实').click()
    await page.getByText(/素材绘制在代码内/).waitFor()
    await page.getByText(/画面独立复核/).click()
    await page.getByText(/已看到熊猫/).waitFor()
    await page.locator('.run-choice select').selectOption('old')
    await frame.getByText('old').waitFor()
    assert.equal(await page.getByText(/画面独立复核/).count(), 0)
    assert.equal(await page.getByText(/素材来源与保留范围/).count(), 0)
    assert.deepEqual(unexpected, [])
  } finally {
    await browser.close()
  }
})
