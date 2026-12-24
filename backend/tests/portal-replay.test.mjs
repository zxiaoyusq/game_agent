import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const replay = fileURLToPath(new URL('../../scripts/game-import/replay-portal.mjs', import.meta.url))
const playwright = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
const canReplay = existsSync(playwright) && process.env.PATH?.split(path.delimiter).some(dir => existsSync(path.join(dir, 'bwrap')))
const settings = { skip: canReplay ? false : '需要平台浏览器和断网沙箱' }

// 仅在真实断网沙箱内运行自制 HTML 夹具。目录和本地服务随测试销毁，不接触外部游戏。
async function runReplay(t, html, files, actions = []) {
  const root = await mkdtemp(path.join(tmpdir(), 'portal-replay-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const build = path.join(root, 'build')
  const output = path.join(root, 'result', 'replay.json')
  await mkdir(build)
  for (const [name, content] of Object.entries({ 'index.html': html, ...files })) {
    await writeFile(path.join(build, name), content)
  }
  await promisify(execFile)(process.execPath, [replay, build, output, JSON.stringify(actions)], { timeout: 45_000 })
  return JSON.parse(await readFile(output, 'utf8'))
}

test('断网选关收录延迟请求、保留主回放和缺件，跳过广告、付费及外链', settings, async t => {
  const report = await runReplay(t, `<!doctype html><meta charset="utf-8">
    <button id="play" onclick="document.querySelector('output').textContent='已开始'; setTimeout(() => fetch('play.bin'), 350)">开始</button><output></output>
    <button data-level="1" onclick="setTimeout(() => fetch('第一关.GB?v=private'), 320)">第一关</button>
    <select onchange="fetch(this.value + '.glb')"><option>选择</option><option data-map="2" value="second">地图二</option></select>
    <button data-stage="3" onclick="fetch('missing.glb?token=private')">第三关</button>
    <button data-level="4" onclick="fetch('blocked')">观看广告</button>
    <div class="advert"><button data-level="4a" onclick="fetch('blocked')">关卡四</button></div>
    <button data-level="4b" onclick="fetch('blocked')"><span aria-label="Rewarded ad">关卡四</span></button>
    <button data-map="5" onclick="fetch('blocked')">购买</button>
    <a href="other.html"><button data-level="6" onclick="fetch('blocked')">第六关</button></a>
    <button disabled data-level="7" onclick="fetch('blocked')">第七关</button>
    <button data-level="8?token=private">第八关</button>
    <script>
      fetch('head.bin', {method:'HEAD'})
      fetch('partial.bin', {headers: {Range:'bytes=0-1'}})
      fetch('full.bin', {headers: {Range:'bytes=0-'}})
    </script>`,
  { '第一关.GB': 'one', 'second.glb': 'two', 'head.bin': 'head', 'partial.bin': 'more', 'full.bin': 'full', 'play.bin': 'play' },
  [{ action: 'expect', text: '开始' }, { action: 'click', selector: '#play' }, { action: 'expect', text: '已开始' }])
  assert.equal(report.gameplay_verified, true)
  assert.equal(report.stage_probes_truncated, false)
  assert.deepEqual(report.local_loaded, ['full.bin', 'index.html', 'play.bin', 'second.glb', '第一关.GB'])
  assert.deepEqual(report.local_failures, ['missing.glb'])
  assert.deepEqual(report.stage_probes.map(item => item.marker), ['1', '2', '3', undefined])
  assert.deepEqual(report.stage_probes.map(item => [item.kind, item.status, item.local_loaded, item.local_failures]), [
    ['level', 'observed', ['第一关.GB'], []],
    ['map', 'observed', ['second.glb'], []],
    ['stage', 'incomplete', [], ['missing.glb']],
    ['level', 'uncovered', [], []],
  ])
  assert.doesNotMatch(JSON.stringify(report), /private|blocked/)
})

test('延迟呈现的选关按钮复用启动资源时不冒充覆盖，过多入口标明截断', settings, async t => {
  const report = await runReplay(t, `<!doctype html><meta charset="utf-8">
    <select data-stage hidden onchange="fetch('menu.bin')">
      <option>选择关卡</option>${Array.from({ length: 8 }, (_, i) => '<option>' + (i + 1) + '</option>').join('')}
    </select>
    <script>
      setTimeout(() => {
        fetch('menu.bin')
        document.querySelector('select').hidden = false
      }, 200)
    </script>`, { 'menu.bin': 'menu' })
  assert.equal(report.gameplay_verified, false)
  assert.equal(report.stage_probes_truncated, true)
  assert.ok(report.stage_probes.length >= 1 && report.stage_probes.length <= 6)
  assert.ok(report.stage_probes.every(item => item.status === 'uncovered' && !item.local_loaded.length))
  assert.deepEqual(report.local_loaded, ['index.html', 'menu.bin'])
  assert.deepEqual(report.local_failures, [])
})
