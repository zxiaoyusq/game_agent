import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants } from 'node:zlib'

const worker = fileURLToPath(import.meta.url) === '/opt/tools/portal-unity.test.mjs'
const { launchBrowser, runBrowserWorker, unityResponseReader } = await import(
  worker ? './portal-sandbox.mjs' : '../../scripts/game-import/portal-sandbox.mjs')

// 在断网沙箱里用自制二进制文件复现压缩响应超过默认调试缓存的情况。
async function sample() {
  const browser = await launchBrowser()
  const data = Buffer.alloc(27 * 1024 * 1024, 0x61)
  const compressed = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 0 } })
  let count = 0
  const server = createServer((req, res) => {
    if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<iframe src="/index.html"></iframe>')
    if (req.url === '/index.html') return res.writeHead(200, { 'Content-Type': 'text/html' })
      .end('<script>fetch("sample.data.unityweb").then(response => response.arrayBuffer())</script>')
    if (req.url !== '/sample.data.unityweb') return res.writeHead(404).end()
    count++
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'br' }).end(compressed)
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    const page = await browser.newPage()
    const read = await unityResponseReader(page, () => origin + '/index.html')
    const pending = page.waitForResponse(response => response.url().endsWith('sample.data.unityweb'))
    await page.goto(origin)
    const response = await pending
    const body = await read(response)
    const hash = bytes => createHash('sha256').update(bytes).digest('hex')
    await writeFile('/result/check.json', JSON.stringify({ count, identical: !!body && hash(body) === hash(data) }))
  } finally {
    await browser.close()
    server.close()
  }
}

if (worker) await sample()
else {
  const playwright = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
  test('Unity 大响应在断网环境中按相同字节读取，不再次请求',
    { skip: existsSync(playwright) && existsSync('/usr/bin/bwrap') ? false : '需要隔离浏览器' }, async t => {
      const output = await mkdtemp(path.join(tmpdir(), 'unity-response-'))
      t.after(() => rm(output, { recursive: true, force: true }))
      await runBrowserWorker(import.meta.url, [], { output, network: false })
      assert.deepEqual(JSON.parse(await readFile(path.join(output, 'check.json'))), { count: 1, identical: true })
    })

  test('不读取其他帧、其他版本、带查询参数或重复地址的响应', async () => {
    const session = new EventEmitter()
    const calls = []
    session.send = async (method, data) => {
      if (method === 'Network.enable') return
      assert.equal(method, 'Network.getResponseBody')
      calls.push(data.requestId)
      return { body: 'AGFzbQ==', base64Encoded: true }
    }
    const entry = 'https://game.example/v1/index.html'
    const read = await unityResponseReader({ context: () => ({ newCDPSession: async () => session }) }, () => entry)
    const send = (url, change = {}) => session.emit('Network.responseReceived', {
      type: 'Fetch', requestId: 'req', frameId: 'game', loaderId: 'one', response: { url, status: 200 }, ...change,
    })
    const readUrl = url => read({ url: () => url, status: () => 200, request: () => ({ method: () => 'GET' }), finished: async () => null })
    send(entry, { type: 'Document' })
    for (const [name, change] of [['frame.wasm', { frameId: 'other' }], ['old.data', { loaderId: 'two' }],
      ['../v2/other.data', {}], ['other.js', {}], ['token.data?x=1', {}], ['token.data?x=.data', {}]]) {
      const url = new URL(name, entry).href
      send(url, change)
      assert.equal(await readUrl(url), null)
    }
    const url = new URL('main.wasm.unityweb', entry).href
    send(url)
    assert.equal((await readUrl(url)).toString('hex'), '0061736d')
    send(url, { requestId: 'again' })
    assert.equal(await readUrl(url), null)
    assert.deepEqual(calls, ['req'])
  })
}
