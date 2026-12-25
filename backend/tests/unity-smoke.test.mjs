import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const tools = fileURLToPath(new URL('../../scripts/game-import/', import.meta.url))
const modules = process.env.GAME_WRITEBACK_BROWSER || '/opt/game-agent-tools/browser'
const browsers = process.env.GAME_IMPORT_BROWSER_PATH || path.join(homedir(), '.cache/ms-playwright')
const enabled = [modules, browsers, '/usr/bin/bwrap'].every(file => existsSync(file))
const options = {skip: enabled ? false : '需要隔离的 Chromium 和 Playwright 环境'}
const files = {loader: 'Build/demo.loader.js', framework: 'Build/demo.framework.js',
  wasm: 'Build/demo.wasm', data: 'Build/demo.data'}

// 仅构造接口桩和纯色 WebGL 画布，无游戏内容。两端均走原有浏览器检查脚本和断网隔离。
async function run(t, code = '', settings = {}) {
  const workspace = await mkdtemp(path.join(tmpdir(), 'unity-smoke-'))
  t.after(() => rm(workspace, {recursive: true, force: true}))
  const build = path.join(workspace, '.game-agent/build')
  await mkdir(path.join(build, 'Build'), {recursive: true})
  await writeFile(path.join(build, files.loader), 'window.createUnityInstance=async canvas=>({Module:{canvas},SendMessage(){}})')
  await writeFile(path.join(build, files.framework), 'window.loaded=true')
  await writeFile(path.join(build, files.wasm), Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]))
  await writeFile(path.join(build, files.data), 'sample')
  if (settings.reskin) {
    for (const [name, color] of Object.entries({start: 'red', play: 'blue', hidden: 'green', other: 'teal'})) {
      await writeFile(path.join(build, name + '.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4">' +
        '<rect width="4" height="4" fill="' + color + '"/></svg>')
    }
  }
  await writeFile(path.join(build, 'index.html'), [
    '<meta charset="utf-8"><canvas style="position:fixed;inset:0;width:100%;height:100%"></canvas>',
    '<script src="Build/demo.loader.js"></script><script src="Build/demo.framework.js"></script>',
    '<script type="module">',
    'await Promise.all(["Build/demo.wasm", "Build/demo.data?q=1"].map(url=>fetch(url).then(r=>r.arrayBuffer())))',
    'const canvas=document.querySelector("canvas")',
    'const gl=canvas.getContext("webgl2",{preserveDrawingBuffer:true})',
    'canvas.onpointerdown=()=>{gl.clearColor(1,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT)}',
    'window.unityInstance=await createUnityInstance(canvas)',
    code, '</script>',
  ].join('\n'))
  const steps = [{action: 'observe', wait_ms: 50}, {action: 'tap', wait_ms: 100}]
  const directory = () => 'evidence/gameplay/' + randomBytes(16).toString('hex')
  const plan = {mode: 'recovery-smoke', renderer: 'unity', unity: files,
    directories: {desktop: directory(), mobile: directory()}, actionsByView: {desktop: steps, mobile: steps}, ...settings}
  const command = ['--unshare-all', '--die-with-parent', '--new-session', '--clearenv']
  for (const dir of ['/usr', '/bin', '/lib', '/lib64', '/etc/fonts', '/etc/ld.so.cache', '/etc/hosts']) {
    if (existsSync(dir)) command.push('--ro-bind', dir, dir)
  }
  command.push('--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--setenv', 'HOME', '/tmp',
    '--setenv', 'PATH', '/usr/bin:/bin', '--bind', workspace, '/workspace', '--chdir', '/workspace',
    '--ro-bind', tools, '/opt/game-agent', '--ro-bind', modules, '/workspace/.game-agent/browser',
    '--ro-bind', browsers, '/opt/browsers', '--setenv', 'PLAYWRIGHT_BROWSERS_PATH', '/opt/browsers',
    '--', 'node', '/opt/game-agent/browser-check.mjs', JSON.stringify(plan))
  try {
    await exec('bwrap', command, {timeout: 45000})
  } catch (error) {
    if (!existsSync(path.join(workspace, 'evidence/import-browser.json'))) throw error
  }
  return {workspace, ...JSON.parse(await readFile(path.join(workspace, 'evidence/import-browser.json')))}
}

test('本地四项构建完整加载，双端实际操作可见 WebGL 画布', options, async t => {
  const result = await run(t)
  assert.equal(result.passed, true, JSON.stringify(result.views))
  for (const view of result.views) {
    assert.equal(view.unityReady, true)
    assert.deepEqual(view.unityLoaded.sort(), Object.values(files).sort())
    assert.deepEqual(view.unityCanvas, {x: 0, y: 0, width: view.width, height: view.height})
    assert.equal(view.unityInput, 2)
    const [before, after] = await Promise.all(view.screenshots.map(file => readFile(path.join(result.workspace, file))))
    assert.ok(!before.equals(after))
  }
})

test('未完成初始化、未显示真实画布都不能只交点击截图', options, async t => {
  const result = await run(t, 'if(innerWidth<500) canvas.style.opacity=0; else window.unityInstance={}')
  assert.equal(result.passed, false)
  assert.ok(result.views.every(view => !view.unityReady && view.errors.some(error => error.includes('WebGL'))))
})

test('未请求指定数据文件和纹理异常都要阻断', options, async t => {
  const missing = await run(t, '', {unity: {...files, data: 'Build/other.data'}})
  assert.ok(missing.views.every(view => !view.unityReady && view.errors.some(error => error.includes('other.data'))))
  const failed = await run(t, 'console.warn("Failed to upload texture")')
  assert.ok(failed.views.every(view => !view.unityReady && view.textureErrors.length))
})

test('可见 WebGL 下点击普通网页控件不能替代引擎实操', options, async t => {
  const result = await run(t, 'document.body.insertAdjacentHTML("beforeend",\'<button style="position:fixed;inset:42%">OK</button>\')')
  assert.equal(result.passed, false)
  assert.ok(result.views.every(view => !view.unityReady && !view.unityInput))
})

test('输入后离开本地构建时拒绝签收', options, async t => {
  // about:blank 不需要外部访问，也不再属于本次构建。
  const result = await run(t, 'canvas.onpointerdown=()=>location.href="about:blank"')
  assert.equal(result.passed, false)
  assert.ok(result.views.every(view => !view.unityReady && view.errors.some(error => error.includes('离开'))))
})

// 仅在当前着色器确实采样后计入，区别启动画面、预加载图片、普通网页及旁路画布。
const textureFixture = await readFile(new URL('./fixtures/unity-texture.js', import.meta.url), 'utf8')

test('换皮只认操作后主画布当前采样的外部纹理', options, async t => {
  const code = textureFixture + "canvas.addEventListener('pointerdown',()=>draw('play'))"
  const result = await run(t, code, {reskin: true})
  assert.equal(result.passed, true, JSON.stringify(result.views))
  for (const view of result.views) {
    assert.deepEqual(view.unityDrawn, ['play.svg'])
    assert.ok(view.received.includes('other.svg') && view.received.includes('hidden.svg'))
  }
})

test('仅加载页、预热、透明或旁路画布上的图都不算局内换皮', options, async t => {
  const result = await run(t, textureFixture, {reskin: true})
  assert.equal(result.passed, false)
  assert.ok(result.views.every(view => !view.unityReady && !view.unityDrawn.length &&
    view.errors.some(error => error.includes('外部贴图'))))
})
