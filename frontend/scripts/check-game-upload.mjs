// 本地页面 + 模拟上传接口。整个检查不接触工厂、真实文件和用户凭据。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const ticket = 'demo_'.padEnd(43, 'x')
const bearer = 'manual-test-only'
const zip = { name: 'Tile-Pile-Quest-v43-countfix-local.zip', mimeType: 'application/zip', buffer: Buffer.from('PK-测试包') }
const picture = { name: '图 1.png', mimeType: 'image/png', buffer: Buffer.from('测试图片') }
const digest = file => createHash('sha256').update(file.buffer).digest('hex')
const details = file => ({
  filename: file.name, request_id: 'upload-' + file.buffer.length,
  size_bytes: file.buffer.length, sha256: digest(file),
})
const receipt = { upload_id: 'a'.repeat(32), bytes: zip.buffer.length, sha256: digest(zip) }
const reference = { reference_path: 'test/image.png', bytes: picture.buffer.length, sha256: digest(picture) }
const files = new Map()
for (const [name, type] of [['index.html', 'text/html'], ['upload.js', 'text/javascript'], ['upload.css', 'text/css']]) {
  files.set('/tools/game-upload/' + name, { type, data: await readFile(new URL('../public/tools/game-upload/' + name, import.meta.url)) })
}

// 用本机随机端口记录浏览器实际发出的请求，确认空探针、字节流、身份与重定向行为。
const calls = []
const leaks = []
let reply
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  leaks.push(req.url, req.headers.referer || '')
  if (files.has(url.pathname)) {
    const { type, data } = files.get(url.pathname)
    res.writeHead(200, { 'Content-Type': type })
    return res.end(data)
  }
  if (url.pathname === '/favicon.ico') return res.writeHead(204).end()
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  calls.push({ method: req.method, url, headers: req.headers, body: Buffer.concat(chunks) })
  const [status, value, headers] = reply || [500, {}]
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  res.end(JSON.stringify(value))
})
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] })

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const base = origin + '/tools/game-upload/index.html'
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  page.setDefaultTimeout(5000)
  page.on('console', message => leaks.push(message.text()))
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().addCookies([{ url: origin, name: 'session', value: 'cookie-not-needed' }])
  const inputs = page.locator('#source')
  const submit = page.locator('#submit')
  const expectStatus = text => page.locator('#status').filter({ hasText: text }).waitFor()
  async function openLink(kind, file) {
    reply = [200, details(file)]
    await page.goto(base + '?kind=' + kind + '#upload=' + ticket)
    await expectStatus('临时授权已就绪')
    const probe = calls.at(-1)
    assert.equal(probe.url.pathname + probe.url.search, '/mcp/' + kind + '/upload?check=1')
    assert.equal(probe.headers['x-mcp-upload'], ticket)
    assert.equal(probe.headers['content-type'], undefined)
    assert.equal(probe.body.length, 0)
    assert.equal(new URL(page.url()).hash, '')
    assert(await page.locator('#token').isHidden())
    assert(await page.locator('#kind').isDisabled())
    assert.equal(await page.locator('#kind').inputValue(), kind)
    assert.equal(await page.locator('#filename').innerText(), file.name)
    assert.match(await page.locator('#size').innerText(), new RegExp(file.buffer.length + ' 字节'))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    leaks.push(await page.content(), await page.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage])))
  }
  await openLink('projects', zip)
  const initial = calls.length
  for (const bad of [{ ...zip, name: '另一份.zip' }, { ...zip, buffer: Buffer.from('少') }]) {
    await inputs.setInputFiles(bad)
    await expectStatus('文件名或大小不符')
    assert(await submit.isDisabled())
  }
  assert.equal(calls.length, initial)
  await inputs.setInputFiles(zip)
  reply = [409, { error: '内容摘要不符' }]
  await submit.click()
  await expectStatus('409')
  assert(await submit.isEnabled())
  reply = [200, receipt]
  await submit.click()
  await expectStatus('工程已上传')
  assert.deepEqual(JSON.parse(await page.locator('#receipt').textContent()), receipt)
  assert(await submit.isDisabled())
  for (const upload of calls.slice(initial)) {
    assert.equal(upload.headers['x-mcp-upload'], ticket)
    assert.equal(upload.headers['content-type'], 'application/octet-stream')
    assert.equal(upload.url.pathname, '/mcp/projects/upload')
    assert.deepEqual(Object.fromEntries(upload.url.searchParams), { filename: zip.name, request_id: details(zip).request_id })
    assert.deepEqual(upload.body, zip.buffer)
  }
  await page.reload()
  await expectStatus('重新申请链接')
  assert(await page.locator('#token').isHidden())
  assert.equal(calls.length, initial + 2)

  await openLink('references', picture)
  await inputs.setInputFiles(picture)
  reply = [200, reference]
  await submit.click()
  await expectStatus('资料已上传')
  assert.equal(calls.at(-1).url.pathname, '/mcp/references/upload')
  assert.equal(calls.at(-1).url.searchParams.get('filename'), picture.name)
  assert.deepEqual(calls.at(-1).body, picture.buffer)
  assert.deepEqual(JSON.parse(await page.locator('#receipt').textContent()), reference)

  // 失效和错误链接不能诱导用户输入长期密钥。收到跳转时也不能将授权转发到其他地址。
  const before = calls.length
  await page.goto(base + '?kind=projects#upload=bad')
  await expectStatus('重新申请链接')
  assert.equal(calls.length, before)
  reply = [401, { error: '过期' }]
  await page.goto(base + '?kind=projects#upload=' + ticket)
  await expectStatus('重新申请链接')
  assert(await page.locator('#token').isHidden())
  assert(await submit.isDisabled())
  reply = [307, {}, { Location: '/unexpected' }]
  await page.goto(base + '?kind=projects#upload=' + ticket)
  await expectStatus('没有取得有效')
  assert(!calls.some(call => call.url.pathname === '/unexpected'))

  await openLink('projects', zip)
  await inputs.setInputFiles(zip)
  for (const changes of [{ bytes: 1 }, { sha256: 'c'.repeat(64) }, { upload_id: '' }]) {
    reply = [200, { ...receipt, ...changes }]
    await submit.click()
    await expectStatus('未通过校验')
    assert(await page.locator('#receipt').isHidden())
  }
  reply = [401, {}]
  await submit.click()
  await expectStatus('临时授权已失效')
  assert(await submit.isDisabled())
  assert(await page.locator('#token').isHidden())
  assert(calls.every(call => call.headers['x-mcp-upload'] === ticket && !call.headers.authorization))

  // 无票据的原页面继续接受手动令牌和无凭据连接诊断。
  reply = [401, { error: '需要 Bearer' }]
  await page.goto(base + '?kind=projects&check=1')
  await expectStatus('连接成功')
  assert(!calls.at(-1).headers.authorization)
  assert(!calls.at(-1).headers['x-mcp-upload'])
  assert.equal(calls.at(-1).body.length, 0)
  await inputs.setInputFiles(zip)
  await page.locator('#token').fill(bearer)
  await page.locator('#request-id').fill('repeat-id')
  reply = [200, receipt]
  await submit.click()
  await expectStatus('工程已上传')
  assert.equal(calls.at(-1).headers.authorization, 'Bearer ' + bearer)
  assert(!calls.at(-1).headers['x-mcp-upload'])
  assert.equal(calls.at(-1).url.searchParams.get('request_id'), 'repeat-id')
  assert.equal(await page.locator('#token').inputValue(), '')
  assert(calls.every(call => call.method === 'POST' && !call.headers.cookie))
  assert(!leaks.some(value => value.includes(ticket) || value.includes(bearer)))
  assert.deepEqual(errors, [])
  console.log('浏览器上传检查通过，覆盖工程、资料、过期与重试、回执校验、手机布局和手动上传。')
} finally {
  await browser.close()
  server.close()
}
