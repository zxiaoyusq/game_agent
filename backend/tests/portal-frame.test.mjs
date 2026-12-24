import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// 将当前测试脚本作为正式断网沙箱的工作进程，游戏数据只来自下面的自制页面。
const worker = fileURLToPath(import.meta.url) === '/opt/tools/portal-frame.test.mjs'
const base = worker ? './' : '../../scripts/game-import/'
const { authorizedStages, probePortalStages } = await import(base + 'portal-actions.mjs')
const { runBrowserWorker, launchBrowser } = await import(base + 'portal-sandbox.mjs')
const detail = 'https://portal.owned.test/games/sample'
const entry = 'https://build.owned.test/demo/index.html'

async function sample() {
  const browser = await launchBrowser()
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const page = await context.newPage()
    const loaded = new Set(), failed = new Set()
    const game = `<meta charset="utf-8"><button data-action="select-level" onclick="choose()">选择关卡</button>
      <div id="levels" hidden>
        <button data-map="A" onclick="fetch('a.glb')">A</button>
        <button data-map="Ad" onclick="fetch('ignored.glb')">观看广告</button>
        <button data-map="B" onclick="fetch('missing.glb')">B</button>
        <button data-map="C" onclick="document.querySelector('#levels').hidden=true">C</button>
        <button data-map="D" onclick="fetch('ignored.glb')">D</button>
      </div>
      <script>async function choose(){await fetch('menu.json');document.querySelector('#levels').hidden=false}</script>`
    await context.route('**/*', async route => {
      const url = route.request().url()
      if (url === detail) return route.fulfill({ contentType: 'text/html', body:
        '<button data-map="portal" onclick="fetch(\'/ignored.glb\')">广告</button><iframe width="700" height="480" src="' + entry + '"></iframe>' })
      if (url === entry) return route.fulfill({ contentType: 'text/html', body: game })
      const name = new URL(url).pathname.split('/').pop()
      if (name === 'missing.glb') { failed.add(name); return route.fulfill({ status: 404 }) }
      loaded.add(name)
      return route.fulfill({ body: 'fixture' })
    })
    await page.goto(detail)
    const frame = page.frames().find(item => item.url() === entry)
    const options = { frame, entry, detail, valid: () => true, deadline: Date.now() + 15_000,
      snapshot: () => ({ loaded: new Set(loaded), failed: new Set(failed), pending: 0, lastActivity: 0 }) }
    const denied = await probePortalStages({ ...options, detail: detail + '-other' })
    const replaced = await probePortalStages({ ...options, valid: () => false })
    await page.evaluate(() => { document.querySelector('iframe').style.visibility = 'hidden' })
    const hidden = await probePortalStages(options)
    await page.evaluate(() => { document.querySelector('iframe').style.visibility = 'visible' })
    const stages = await probePortalStages(options)
    await writeFile('/result/probes.json', JSON.stringify({ denied, replaced, hidden, stages, loaded: [...loaded] }))
  } finally { await browser.close() }
}

if (worker) await sample()
else {
  test('精确登记的单个页面允许选关，手动试玩或不匹配的地址均不触发', t => {
    const previous = process.env.GAME_IMPORT_STAGE_PAGES
    t.after(() => {
      if (previous === undefined) delete process.env.GAME_IMPORT_STAGE_PAGES
      else process.env.GAME_IMPORT_STAGE_PAGES = previous
    })
    delete process.env.GAME_IMPORT_STAGE_PAGES
    assert.equal(authorizedStages(detail), false)
    process.env.GAME_IMPORT_STAGE_PAGES = 'https://other.owned.test/game, ' + detail
    assert.equal(authorizedStages(detail), true)
    assert.equal(authorizedStages(detail, [{ action: 'wait', ms: 0 }]), false)
    for (const other of [detail + '/', detail + '2', detail + '?k=1', detail + '#game', entry,
      detail.replace('https://', 'http://'), detail.replace('https://', 'https://user@')]) {
      assert.equal(authorizedStages(other), false)
    }
  })

  const playwright = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
  const enabled = existsSync(playwright) && existsSync('/usr/bin/bwrap')
  test('自制门户仅操作可见且仍匹配的游戏帧，菜单消失后停止并保留缺失记录',
    { skip: enabled ? false : '需要平台浏览器和隔离环境' }, async t => {
      const output = await mkdtemp(path.join(tmpdir(), 'portal-frame-'))
      t.after(() => rm(output, { recursive: true, force: true }))
      await runBrowserWorker(import.meta.url, [], { output, network: false })
      const result = JSON.parse(await readFile(path.join(output, 'probes.json')))
      for (const skip of [result.denied, result.replaced, result.hidden]) {
        assert.deepEqual(skip, { stage_probes: [], stage_probes_truncated: true })
      }
      assert.deepEqual(result.loaded, ['menu.json', 'a.glb'], JSON.stringify(result))
      assert.equal(result.stages.stage_probes_truncated, true)
      assert.deepEqual(result.stages.stage_probes.map(row => [row.marker, row.status, row.local_loaded, row.local_failures]), [
        ['A', 'observed', ['a.glb'], []], ['B', 'incomplete', [], ['missing.glb']],
        ['C', 'uncovered', [], []], ['D', 'uncovered', [], []],
      ])
    })
}
