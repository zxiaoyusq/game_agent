// 使用独立浏览器和本地回执验证发布确认、门禁、失败提示和成功地址，不发送正式发布请求。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

test('执行页仅允许当前已核验的交付版本发布，失败可重试', async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
  const { output } = await build({ configLoader: 'native', build: { write: false, copyPublicDir: false } })
  const assets = new Map(output.map(file => ['/' + file.fileName, file]))
  const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server'] })
  let count = 0
  const errors = []
  try {
    for (const status of ['pending', 'unverified', 'previous', 'completed']) {
      const project = { id: 'publish-test', name: '发布验收', brief: {}, current_version: {
        run_id: status === 'previous' ? 'different' : 'last', verification: status === 'unverified' ? 'none' : 'browser',
      } }
      const runs = [{ id: 'last', stage: 'code', status: status === 'pending' ? 'running' : 'completed',
        created_at: '2026-12-16', delivery_check: { verification: project.current_version.verification },
        preview: { status: 'ready', revision: 'v1', url: '/api/workflow/runs/last/preview/ticket/index.html' }, events: [] }]
      const origin = 'https://studio.test'
      const path = '/api/workflow/projects/' + project.id
      const page = await browser.newPage()
      page.setDefaultTimeout(6000)
      page.on('pageerror', error => errors.push(error.message))
      await page.route('**/*', async route => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.origin !== origin) return route.abort()
        const asset = assets.get(url.pathname === '/' ? '/index.html' : url.pathname)
        if (asset) return route.fulfill({ body: asset.code ?? asset.source,
          contentType: url.pathname.endsWith('.js') ? 'text/javascript' : url.pathname.endsWith('.css') ? 'text/css' : 'text/html' })
        if (url.pathname === runs[0].preview.url) return route.fulfill({ contentType: 'text/html', body: '<h1>测试游戏</h1>' })
        if (url.pathname === path + '/publish') {
          count++
          assert.equal(request.method(), 'POST')
          assert.equal(await request.headerValue('x-requested-with'), 'GameAgent')
          assert.deepEqual(request.postDataJSON(), { slug: 'light-star', run_id: 'last' })
          if (count === 1) return route.fulfill({ status: 409, json: { detail: '该路径已被占用' } })
          project.publication = { project_id: project.id, slug: 'light-star', published_at: '2026-12-16',
            url: origin + '/games/light-star/index.html' }
          return route.fulfill({ json: project.publication })
        }
        const fixtures = {
          '/api/auth/session': { user: { username: 'tester' } }, '/api/produced-games': { items: [] },
          '/api/workflow/projects': [project], [path + '/activity']: { project, runs },
          '/api/workflow/runtime': { configured: true }, '/api/workflow/catalog': { genres: [], frameworks: [], documents: [] },
          '/api/workflow/templates': [], '/api/workflow/skills': [],
        }
        return route.fulfill({ json: fixtures[url.pathname] ?? {} })
      })
      await page.goto(origin)
      await page.locator('.production-entry').click()
      await page.locator('.project-open').click()
      await page.locator('.run-workspace').first().waitFor()
      const trigger = page.getByRole('button', { name: '一键发布' })
      await page.locator('.live-preview iframe').waitFor()
      await trigger.click()
      const modal = page.getByRole('dialog')
      const confirm = modal.getByRole('button', { name: '确认发布' })
      if (status !== 'completed') {
        assert(await confirm.isDisabled())
        assert.equal(count, 0)
        if (status === 'unverified') assert.match(await modal.innerText(), /未验收/)
        if (status === 'previous') assert.match(await modal.innerText(), /当前交付版本/)
      } else {
        await modal.getByRole('textbox').fill('../bad')
        assert(await confirm.isDisabled())
        await modal.getByRole('textbox').fill('light-star')
        await confirm.click()
        await modal.getByRole('alert').waitFor()
        assert.match(await modal.innerText(), /该路径已被占用/)
        await confirm.click()
        await modal.getByText('游戏已发布', { exact: true }).waitFor()
        assert.equal(await modal.getByRole('link').getAttribute('href'), project.publication.url)
        assert.equal(count, 2)
      }
      await page.close()
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
