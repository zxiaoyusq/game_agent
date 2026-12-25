import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { serveBuild } from '../../scripts/game-import/build-server.mjs'

test('私有验收服务按 Unity 后缀提供可解码的文件，拒绝其他压缩资源', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'unity-build-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const build = path.join(dir, '.game-agent/build')
  await mkdir(path.join(build, 'Build'), { recursive: true })
  await mkdir(path.join(build, 'lib'))
  const before = process.cwd()
  process.chdir(dir)
  const server = await serveBuild().finally(() => process.chdir(before))
  t.after(() => server.close())
  const request = name => fetch('http://127.0.0.1:' + server.address().port + '/' + name + '?v=1')
  const asset = Buffer.from('asset')
  const cases = [
    ['demo.data', asset, 'application/octet-stream', null],
    ['Build/demo.wasm.unityweb', gzipSync(asset), 'application/wasm', 'gzip'],
    ['demo.data.unityweb', asset, 'application/octet-stream', null],
  ]
  for (const [suffix, bytes, encoding] of [['br', brotliCompressSync(asset), 'br'], ['gz', gzipSync(asset), 'gzip']]) {
    cases.push(['demo.data.' + suffix, bytes, 'application/octet-stream', encoding],
      ['Build/42.wasm.' + suffix, bytes, 'application/wasm', encoding],
      ['Build/demo.framework.js.' + suffix, bytes, 'application/javascript', encoding])
  }
  for (const [name, bytes, mime, encoding] of cases) {
    await writeFile(path.join(build, name), bytes)
    const response = await request(name)
    assert.equal(response.status, 200, name)
    assert.equal(response.headers.get('content-type'), mime)
    assert.equal(response.headers.get('content-encoding'), encoding)
    assert.equal(await response.text(), 'asset')
  }
  for (const name of ['demo.js.br', 'Build/auth.json.gz', 'lib/file.data', 'lib/file.wasm.br', 'Build/a.gz']) {
    await writeFile(path.join(build, name), 'private')
    assert.equal((await request(name)).status, 404, name)
  }
})
