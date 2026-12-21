import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { collectImages, collectJobImages } from '../tools/game-download/archive.js'

const runId = 'failed-art'
const task = { kind: 'run', run_id: runId, project_id: 'project', status: 'failed', event_cursor: 12 }
const token = 'local-test-only'
const digest = data => createHash('sha256').update(data).digest('hex')
const contents = id => Buffer.from('图片快照-' + id)

function image(id, name = id + '.png') {
  const data = contents(id)
  return {
    id, name, kind: 'image', provenance: 'generated_asset', size: data.length, sha256: digest(data),
    // 故意加入异域地址，验证接入页只按已知的同源接口和编号请求文件。
    download_url: 'https://example.invalid/' + id,
  }
}

function list(artifacts, total = artifacts.length) {
  return { ...task, output: { artifacts, artifact_count: total } }
}

// 每次访问都截获在内存中，失败用例也能断言请求到了哪一步。
function mockFetch(t, responses) {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    requests.push({ url: String(url), ...init, headers: new Headers(init.headers) })
    const response = responses[String(url)]
    if (response instanceof Response) return response
    if (response instanceof Uint8Array) return new Response(response)
    return response ? Response.json(response) : new Response(null, { status: 404 })
  })
  return requests
}

test('失败任务只打包已生成的图片，令牌随同源请求发送且不跟随跳转', async t => {
  const item = image('one', '选择界面.png')
  const requests = mockFetch(t, {
    '/api/tasks/failed-art?limit=50': list([
      { ...image('ref'), provenance: 'reference_asset' },
      { ...image('text'), kind: 'text' },
      item,
    ]),
    '/mcp/artifacts/failed-art/one': contents('one'),
  })
  const result = await collectImages(runId, token)
  assert.equal(result.count, 1)
  assert.deepEqual(requests.map(r => r.url), ['/api/tasks/failed-art?limit=50', '/mcp/artifacts/failed-art/one'])
  for (const request of requests) {
    assert.equal(request.headers.get('authorization'), 'Bearer ' + token)
    assert.equal(request.mode, 'same-origin')
    assert.equal(request.redirect, 'error')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.cache, 'no-store')
  }
  const files = unzipSync(result.bytes)
  assert.deepEqual(Object.keys(files).sort(), ['SHA256SUMS.txt', item.name])
  assert.deepEqual(Buffer.from(files[item.name]), contents('one'))
  assert.equal(strFromU8(files['SHA256SUMS.txt']).trim(), item.sha256 + '  ' + item.name)
})

test('使用工作台登录会话时只领取当前运行的图片，不携带令牌', async t => {
  const requests = mockFetch(t, {
    '/api/tasks/failed-art?limit=1': task,
    '/api/workflow/projects/project/activity': { runs: [
      { id: 'other', artifacts: [image('other-run')] },
      { id: runId, artifacts: [image('one'), { ...image('ref'), provenance: 'reference_asset' }] },
    ] },
    '/api/workflow/artifacts/failed-art/one': contents('one'),
  })
  const result = await collectImages(runId)
  assert.equal(result.count, 1)
  assert.deepEqual(requests.map(r => r.url), [
    '/api/tasks/failed-art?limit=1', '/api/workflow/projects/project/activity', '/api/workflow/artifacts/failed-art/one',
  ])
  assert.deepEqual(JSON.parse(requests[1].headers.get('X-Workflow-Cursors')), { [runId]: task.event_cursor })
  for (const request of requests) {
    assert.equal(request.headers.get('authorization'), null)
    assert.equal(request.credentials ?? 'same-origin', 'same-origin')
    assert.equal(request.redirect, 'error')
  }
})

test('同名快照不覆盖，文件名不能引入子目录，清单与归档逐项对应', async t => {
  const items = [image('one', 'base.png'), image('two', 'BASE.png'), image('three', '../dir\\CON.png')]
  mockFetch(t, {
    '/api/tasks/failed-art?limit=50': list(items),
    ...Object.fromEntries(items.map(({ id }) => ['/mcp/artifacts/failed-art/' + id, contents(id)])),
  })
  const files = unzipSync((await collectImages(runId, token)).bytes)
  const names = Object.keys(files).filter(name => name !== 'SHA256SUMS.txt')
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, 3)
  assert.deepEqual(names.map(name => digest(files[name])).sort(), items.map(i => i.sha256).sort())
  const sums = strFromU8(files['SHA256SUMS.txt']).trim().split('\n')
  assert.equal(sums.length, 3)
  for (const name of names) {
    assert.doesNotMatch(name, /[\\/\r\n]/)
    assert.doesNotMatch(name, /^con\./i)
    assert.ok(sums.includes(digest(files[name]) + '  ' + name))
  }
})

// 在下载任何文件前就应拒绝清单或身份异常，不能只打包其中一部分。
for (const [reason, response, hint] of [
  ['令牌无效', new Response(null, { status: 401 }), /令牌/],
  ['任务属于其他运行', { ...list([image('one')]), run_id: 'other' }, /运行 ID/],
  ['令牌清单不完整', list([image('one')], 51), /50/],
  ['只有参考图', list([{ ...image('ref'), provenance: 'reference_asset' }]), /没有.*生成图/],
  ['产物编号含路径', list([image('one'), image('../other')]), /清单/],
  ['图片超出打包上限', list([{ ...image('huge'), size: 200 * 1024 * 1024 + 1 }]), /200 MiB/],
]) {
  test(reason + '时不发起文件请求', async t => {
    const requests = mockFetch(t, { '/api/tasks/failed-art?limit=50': response })
    await assert.rejects(collectImages(runId, token), hint)
    assert.deepEqual(requests.map(r => r.url), ['/api/tasks/failed-art?limit=50'])
  })
}

test('非法运行编号不能发起请求', async t => {
  const requests = mockFetch(t, {})
  await assert.rejects(collectImages('../other', token))
  assert.equal(requests.length, 0)
})

for (const [reason, change] of [
  ['摘要不符', { sha256: '0'.repeat(64) }],
  ['大小不符', { size: 1 }],
]) {
  test('已有图片通过校验后遇到' + reason + '，拒绝交付残缺 ZIP', async t => {
    const requests = mockFetch(t, {
      '/api/tasks/failed-art?limit=50': list([image('one'), { ...image('two'), ...change }]),
      '/mcp/artifacts/failed-art/one': contents('one'),
      '/mcp/artifacts/failed-art/two': contents('two'),
    })
    await assert.rejects(collectImages(runId, token), /校验失败/)
    assert.equal(requests.length, 3)
  })
}

// 单图作业的产物没有工单来源字段，必须核对作业本身及唯一的图片回执。
function job(id, item = image(id)) {
  const { provenance, ...artifact } = item
  return {
    task_id: id, kind: 'image', status: 'completed',
    output: { artifact_count: 1, artifacts: [artifact] },
  }
}

test('多个单图作业先核对所有回执，再从同源领取原图并打包校验清单', async t => {
  const requests = mockFetch(t, {
    '/api/tasks/one?kind=image': job('one'),
    '/api/tasks/two?kind=image': job('two'),
    '/mcp/image-jobs/one/image': contents('one'),
    '/mcp/image-jobs/two/image': contents('two'),
  })
  const result = await collectJobImages(['one', 'two'], token)
  assert.deepEqual(requests.map(r => r.url), [
    '/api/tasks/one?kind=image', '/api/tasks/two?kind=image',
    '/mcp/image-jobs/one/image', '/mcp/image-jobs/two/image',
  ])
  for (const request of requests) {
    assert.equal(request.headers.get('authorization'), 'Bearer ' + token)
    assert.equal(request.mode, 'same-origin')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.redirect, 'error')
    assert.equal(request.cache, 'no-store')
  }
  assert.equal(result.count, 2)
  const files = unzipSync(result.bytes)
  assert.deepEqual(Object.keys(files).sort(), ['SHA256SUMS.txt', 'one.png', 'two.png'])
  const sums = strFromU8(files['SHA256SUMS.txt']).trim().split('\n')
  assert.equal(sums.length, 2)
  for (const id of ['one', 'two']) {
    assert.deepEqual(Buffer.from(files[id + '.png']), contents(id))
    assert.ok(sums.includes(digest(contents(id)) + '  ' + id + '.png'))
  }
})

test('令牌缺失、编号无效、重复或数量越界时不查询单图作业', async t => {
  const requests = mockFetch(t, {})
  await assert.rejects(collectJobImages(['one']))
  await assert.rejects(collectJobImages(['one'], '  '))
  for (const ids of [[], ['one', '../other'], ['one', 'one'], Array.from({ length: 21 }, (_, i) => 'id' + i)]) {
    await assert.rejects(collectJobImages(ids, token))
  }
  assert.equal(requests.length, 0)
})

for (const [reason, response] of [
  ['无权访问', new Response(null, { status: 404 })],
  ['任务编号不符', { ...job('two'), task_id: 'other' }],
  ['任务类型不符', { ...job('two'), kind: 'run' }],
  ['尚未完成', { ...job('two'), status: 'running' }],
  ['产物编号不符', job('two', image('other'))],
  ['产物不是图片', job('two', { ...image('two'), kind: 'text' })],
  ['清单不完整', { ...job('two'), output: { artifact_count: 2, artifacts: [image('two')] } }],
]) {
  test('第二个单图作业' + reason + '时不下载任何文件', async t => {
    const requests = mockFetch(t, {
      '/api/tasks/one?kind=image': job('one'),
      '/api/tasks/two?kind=image': response,
    })
    await assert.rejects(collectJobImages(['one', 'two'], token))
    assert.deepEqual(requests.map(r => r.url), ['/api/tasks/one?kind=image', '/api/tasks/two?kind=image'])
  })
}

test('单图作业下载内容大小正确但摘要不符时拒绝打包', async t => {
  const requests = mockFetch(t, {
    '/api/tasks/one?kind=image': job('one'),
    '/mcp/image-jobs/one/image': contents('two'),
  })
  await assert.rejects(collectJobImages(['one'], token))
  assert.deepEqual(requests.map(r => r.url), ['/api/tasks/one?kind=image', '/mcp/image-jobs/one/image'])
})
