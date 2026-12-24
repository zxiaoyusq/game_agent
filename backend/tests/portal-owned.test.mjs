import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import dns from 'node:dns/promises'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { Agent, createServer } from 'node:https'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { connect } from 'node:tls'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { authorizedEntry, captureOwned, publicationEntry, repairPaths } from '../../scripts/game-import/observe-owned.mjs'

const root = 'https://game.owned.test/releases/'
const entry = root + 'demo/index.html'
const run = promisify(execFile)
const playwright = process.env.GAME_IMPORT_PLAYWRIGHT_MODULE || '/opt/game-agent-tools/browser/node_modules/playwright'
const settings = { skip: existsSync(playwright) && existsSync('/usr/bin/bwrap') && existsSync('/usr/bin/openssl')
  ? false : '需要隔离浏览器和本地证书工具' }

function allowFixture(t) {
  const saved = process.env.GAME_IMPORT_OWNED_ROOTS
  process.env.GAME_IMPORT_OWNED_ROOTS = root
  t.after(() => {
    if (saved === undefined) delete process.env.GAME_IMPORT_OWNED_ROOTS
    else process.env.GAME_IMPORT_OWNED_ROOTS = saved
  })
}

test('自有发布根、单层游戏名与补件名按严格范围识别', t => {
  allowFixture(t)
  assert.equal(authorizedEntry(entry).href, entry)
  for (const value of [root + 'index.html', root + 'demo/a/index.html', root + 'a/../demo/index.html',
    entry + '?token=secret', entry + '#fragment', entry.replace('https://', 'https://user@'),
    entry.replace('https://', 'http://'), entry.replace('owned.test', 'owned.test.evil.test')]) {
    assert.throws(() => authorizedEntry(value))
  }
  assert.deepEqual(repairPaths('["maps/level1.GB","maps/level1.GB","地图/湖.glb"]'), ['index.html', 'maps/level1.GB', '地图/湖.glb'])
  for (const value of ['../../a.glb', 'a%2fb.GB', '/asset.glb', 'app.js', 'b.svg', 'a.json?token=secret', '.env',
    'private.json', 'credentials.json', 'scripts/order.json', 'ads/ad.bin', 'app.js.bin', 'https://game.owned.test/a.GB']) {
    assert.throws(() => repairPaths(JSON.stringify([value])))
  }
  assert.throws(() => repairPaths(JSON.stringify(Array.from({ length: 65 }, (_, i) => i + '.glb'))))
})

test('拒绝回环、内网、地址混用和保留网段，解析被拒绝时不发 TLS 请求', async t => {
  allowFixture(t)
  const work = await mkdtemp(path.join(tmpdir(), 'owned-dns-'))
  t.after(() => rm(work, { recursive: true, force: true }))
  const connect = t.mock.method(Agent.prototype, 'createConnection', () => { throw new Error('不允许连接') })
  const lookup = t.mock.method(dns, 'lookup')
  for (const address of ['127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.1.1', '192.0.2.1', '::1']) {
    lookup.mock.mockImplementation(async () => [{ address: '8.8.8.8' }, { address }])
    await assert.rejects(captureOwned(entry, work, '[]'), /公网 IPv4/)
  }
  assert.equal(connect.mock.callCount(), 0)
})

// 全部 HTTPS 连接只允许进入本机临时 TLS 服务。浏览器运行在正式断网沙箱，绝不依赖公网或真实域名。
test('自制页面先取关卡索引，逐项触发加载和重试，阻断敏感请求并可离线回放', settings, async t => {
  allowFixture(t)
  const work = await mkdtemp(path.join(tmpdir(), 'owned-test-'))
  t.after(() => rm(work, { recursive: true, force: true }))
  const certFile = path.join(work, 'fixture.pem'), keyFile = path.join(work, 'key.pem')
  await run('/usr/bin/openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1', '-subj', '/CN=game.owned.test',
    '-addext', 'subjectAltName=DNS:game.owned.test', '-keyout', keyFile, '-out', certFile])
  const cert = await readFile(certFile)
  const requests = []
  const html = `<!doctype html><meta charset="utf-8">
    <button data-action="select-level" onclick="showLevels()">选择关卡</button>
    <button data-action="select-level" onclick="fetch('ignored.bin')">观看广告</button>
    <div hidden id="levels">
      <button data-map="lake" onclick="setTimeout(() => fetch('lake.glb'), 150)">湖</button>
      <button data-level="2" onclick="fetch('missing.GB')">雪山</button>
      <button data-map="3" onclick="fetch('ignored.bin')">购买</button>
      <form><button data-stage="4" onclick="fetch('ignored.bin')">关卡四</button></form>
    </div>
    <script>
      async function showLevels() {
        await fetch('levels.json')
        document.getElementById('levels').hidden = false
      }
      if (location.protocol === 'https:') {
        fetch('../other/outside.json').catch(() => {})
        fetch('blocked.json?token=private').catch(() => {})
        fetch('score.json', {method: 'POST'}).catch(() => {})
        fetch('https://outside.owned.test/third.json').catch(() => {})
      }
    </script>`
  const server = createServer({ key: await readFile(keyFile), cert }, (req, res) => {
    requests.push(req.url)
    assert.equal(req.method, 'GET')
    assert.equal(req.headers.cookie, undefined)
    assert.equal(req.headers.authorization, undefined)
    if (req.url.endsWith('index.html')) return res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'private=yes' }).end(html)
    if (req.url.endsWith('levels.json')) return res.end('[1,2]')
    if (req.url.endsWith('lake.glb')) {
      if (requests.filter(name => name.endsWith('lake.glb')).length === 1) return res.writeHead(503).end()
      return res.end('lake')
    }
    if (req.url.endsWith('invalid.json')) return res.end('<p>missing</p>')
    if (req.url.endsWith('extra.json')) return res.end('[]')
    if (req.url.endsWith('redirect.json')) return res.writeHead(302, { Location: '/other/ignored.json' }).end()
    if (req.url.endsWith('partial.bin')) {
      if (requests.filter(name => name.endsWith('partial.bin')).length === 1) {
        return res.writeHead(206, { 'Content-Range': 'bytes 0-1/4' }).end('pa')
      }
      return res.end('part')
    }
    res.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); server.close() })
  const dnsCalls = t.mock.method(dns, 'lookup', async (host, options) => {
    assert.equal(host, 'game.owned.test')
    assert.deepEqual(options, { family: 4, all: true })
    return [{ address: '8.8.8.8' }]
  })
  t.mock.method(Agent.prototype, 'createConnection', opts => {
    assert.equal(opts.host, 'game.owned.test')
    assert.equal(opts.servername, opts.host)
    assert.equal(opts.rejectUnauthorized, true)
    opts.lookup(opts.host, {}, (error, address, family) => {
      assert.deepEqual([error, address, family], [null, '8.8.8.8', 4])
    })
    return connect({ host: '127.0.0.1', port: server.address().port, ca: cert, servername: opts.servername })
  })
  const output = path.join(work, 'online')
  await captureOwned(entry, output)
  const report = JSON.parse(await readFile(path.join(output, 'observation.json')))
  assert.ok(report.loaded, JSON.stringify(report))
  assert.equal(dnsCalls.mock.callCount(), 1)
  assert.ok(report.blocked_requests >= 4)
  assert.deepEqual(requests, ['index.html', 'levels.json', 'lake.glb', 'lake.glb', 'missing.GB'].map(name => '/releases/demo/' + name))
  assert.deepEqual(report.stage_probes.map(row => [row.marker, row.status, row.local_loaded, row.local_failures]),
    [['lake', 'observed', ['lake.glb'], []], ['2', 'incomplete', [], ['missing.GB']]])
  assert.deepEqual(report.failures.map(row => row.path), ['missing.GB'])
  assert.deepEqual(report.retries.map(row => [row.path, row.status, row.recovered]), [['lake.glb', 503, true]])
  assert.equal(report.files.find(row => row.path === 'lake.glb').sha256, createHash('sha256').update('lake').digest('hex'))
  assert.doesNotMatch(JSON.stringify(report), /private|ignored/)
  const repair = path.join(work, 'repair')
  await captureOwned(entry, repair, '["extra.json","redirect.json","invalid.json","partial.bin"]')
  const summary = JSON.parse(await readFile(path.join(repair, 'observation.json')))
  assert.equal(summary.repair_only, true)
  assert.equal(summary.loaded, false)
  assert.deepEqual(requests.slice(5).sort(), ['extra.json', 'index.html', 'invalid.json', 'partial.bin', 'partial.bin', 'redirect.json'].map(name => '/releases/demo/' + name))
  assert.deepEqual(summary.failures.map(row => [row.path, row.status]).sort(), [['invalid.json', 200], ['redirect.json', 302]])
  assert.deepEqual(summary.retries.map(row => [row.path, row.status, row.recovered]), [['partial.bin', 206, true]])
  assert.equal(await readFile(path.join(repair, 'files/partial.bin'), 'utf8'), 'part')
  const replay = fileURLToPath(new URL('../../scripts/game-import/replay-portal.mjs', import.meta.url))
  const offline = path.join(work, 'replay.json')
  await run(process.execPath, [replay, path.join(output, 'files'), offline], { timeout: 45000 })
  const local = JSON.parse(await readFile(offline))
  assert.equal(local.gameplay_verified, false)
  assert.deepEqual(local.stage_probes.map(row => [row.marker, row.status]), [['lake', 'observed'], ['2', 'incomplete']])
  assert.deepEqual(local.local_failures, ['missing.GB'])
})


test('仅还原带本站发布响应头的第一段网关注入，记录线上摘要并保留项目原有脚本', () => {
  const url = new URL('https://game.owned.test/games/demo/index.html')
  const headers = { 'access-control-allow-origin': '*',
    'content-security-policy': "sandbox allow-scripts allow-pointer-lock; object-src 'none'; base-uri 'none'; frame-ancestors 'self'" }
  const tag = '<script src="/game-runtime.js"></script>'
  const original = Buffer.from('<html><head>' + tag + '<title>自有项目</title></head></html>')
  const response = Buffer.from(original.toString().replace('<head>', '<head>' + tag))
  const result = publicationEntry(url, headers, response)
  assert.deepEqual(result.body, original)
  assert.equal(result.gateway.response_sha256, createHash('sha256').update(response).digest('hex'))
  assert.equal(result.gateway.response_bytes, response.length)
  assert.equal(publicationEntry(url, {}, response).body, response)
  assert.equal(publicationEntry(new URL(entry), headers, response).body, response)
  const inner = Buffer.from('<head><title>原版</title>' + tag + '</head>')
  assert.equal(publicationEntry(url, headers, inner).body, inner)
})
