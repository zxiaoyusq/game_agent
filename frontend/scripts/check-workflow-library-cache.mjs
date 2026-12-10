import assert from 'node:assert/strict'
import test from 'node:test'
import { auth } from '../src/data/auth.js'
import { getWorkflowLibrary } from '../src/data/workflowLibrary.js'

function setUp(t) {
  let now = 1_000
  const requests = []
  const browser = new EventTarget()
  browser.location = { origin: 'http://localhost' }
  globalThis.window = browser
  auth.user = { username: 'tester' }
  t.mock.method(Date, 'now', () => now)
  // 模拟已经到达服务端的读取，即使前端取消，仍可主动送回迟到响应。
  t.mock.method(globalThis, 'fetch', (url, { signal }) => new Promise(resolve => {
    requests.push({
      url, signal,
      reply: (data, status = 200) => resolve(Response.json(data, { status })),
    })
  }))
  t.after(() => { auth.user = null; delete globalThis.window })
  return { browser, requests, advance: (ms) => { now += ms } }
}

test('重入共用在途请求，过期先保留快照，手动刷新跳过保鲜期', async (t) => {
  const { requests, advance } = setUp(t)
  const resource = getWorkflowLibrary().projects
  const initial = resource.load()
  assert.equal(getWorkflowLibrary().projects.load(), initial)
  assert.equal(requests.length, 1)
  requests[0].reply([{ id: 'first' }])
  await initial

  advance(29_999)
  assert.equal(resource.load(), undefined)
  assert.equal(requests.length, 1)
  advance(1)
  const revalidation = resource.load()
  assert.equal(resource.state.loading, true)
  assert.deepEqual(resource.state.data, [{ id: 'first' }])
  requests[1].reply([{ id: 'changed' }])
  await revalidation
  assert.deepEqual(resource.state.data, [{ id: 'changed' }])

  const refresh = resource.load(true)
  requests[2].reply([])
  await refresh
  assert.deepEqual(resource.state.data, [])
})

test('刷新失败和异常响应保留最近一次成功结果', async (t) => {
  const { requests } = setUp(t)
  const resource = getWorkflowLibrary().projects
  const initial = resource.load()
  requests[0].reply([{ id: 'keep' }])
  await initial
  const unavailable = resource.load(true)
  requests[1].reply({ detail: '临时失败' }, 503)
  await unavailable
  assert.equal(resource.state.error, '临时失败')
  assert.deepEqual(resource.state.data, [{ id: 'keep' }])
  const invalid = resource.load()
  requests[2].reply({ items: [] })
  await invalid
  assert.match(resource.state.error, /数据格式/)
  assert.deepEqual(resource.state.data, [{ id: 'keep' }])
})

test('删除与创建后，旧列表响应不能恢复已删项目或覆盖新项目', async (t) => {
  const { requests } = setUp(t)
  const library = getWorkflowLibrary()
  const initial = library.projects.load()
  requests[0].reply([{ id: 'deleted' }, { id: 'also-deleted' }])
  await initial
  const obsolete = library.projects.load(true)

  library.removeProjects(['deleted', 'also-deleted'])
  library.projects.invalidate(items => [{ id: 'created' }, ...items])
  assert.equal(requests[1].signal.aborted, true)
  requests[1].reply([{ id: 'deleted' }])
  await obsolete
  assert.deepEqual(library.projects.state.data, [{ id: 'created' }])
  const current = library.projects.load()
  requests[2].reply([{ id: 'created' }, { id: 'other' }])
  await current
  assert.deepEqual(library.projects.state.data, [{ id: 'created' }, { id: 'other' }])
})

test('退出登录清理数据和请求，同名新会话也不接收旧回包', async (t) => {
  const { browser, requests } = setUp(t)
  const oldLibrary = getWorkflowLibrary()
  const initial = oldLibrary.projects.load()
  requests[0].reply([{ id: 'private-old' }])
  await initial
  const obsolete = oldLibrary.projects.load(true)
  auth.user = null
  assert.equal(oldLibrary.projects.state.data, null)
  assert.equal(requests[1].signal.aborted, true)
  auth.user = { username: 'tester' }
  const newLibrary = getWorkflowLibrary()
  assert.equal(newLibrary.projects.state.data, null)
  let expired = false
  browser.addEventListener('auth-expired', () => { expired = true })
  requests[1].reply({ detail: '旧会话已退出' }, 401)
  await obsolete
  oldLibrary.projects.invalidate(() => [{ id: 'late-mutation' }])
  assert.equal(expired, false)
  assert.equal(oldLibrary.projects.state.data, null)
  assert.equal(newLibrary.projects.state.data, null)
})
