// 在内存里模拟轮询响应，校验游标拼接以及旧接口回退，全程不连接真实服务。
import assert from 'node:assert/strict'
import test from 'node:test'

import { fetchEarlierEvents, fetchWorkflowActivity, fetchWorkflowRun } from '../src/api/workflow.js'

globalThis.window = { location: { origin: 'http://localhost' } }

test('详情页保留原始证据并向前、向后分别续页，切换运行时清空游标', async () => {
  const older = Array.from({ length: 101 }, (_, index) => ({ seq: index + 1 }))
  const receipt = { seq: 102, data: { proof: '原始回执' } }
  const queue = [
    ['a', { id: 'a', prompt: '提示', events: [receipt], next_event_cursor: 102, event_cursor: 102, has_more_events: true }],
    ['a?after=102', { id: 'a', events: [{ seq: 103 }], next_event_cursor: 103, event_cursor: 103, has_more_events: false }],
    ['a/events?before=102&limit=101', older],
    ['a/events?before=2&limit=101', older.slice(0, 1)],
    ['b', { id: 'b', events: [] }],
  ]
  globalThis.fetch = async url => {
    const [path, body] = queue.shift()
    assert.equal(url, '/api/workflow/runs/' + path)
    return Response.json(body)
  }
  const changed = await fetchWorkflowRun('a', await fetchWorkflowRun('a'))
  assert.equal(changed.prompt, '提示')
  assert.equal(changed.has_more_events, true)
  const complete = await fetchEarlierEvents(await fetchEarlierEvents(changed))
  assert.deepEqual(complete.events, [...older, receipt, { seq: 103 }])
  assert.equal(complete.has_more_events, false)
  assert.deepEqual((await fetchWorkflowRun('b', complete)).events, [])
  assert.equal(queue.length, 0)
})

function respond(projectId, ...pairs) {
  globalThis.fetch = async (url, { headers }) => {
    const [expected, runs] = pairs.shift()
    assert.equal(url, `/api/workflow/projects/${projectId}/activity`)
    const raw = headers.get('X-Workflow-Cursors')
    assert.ok(!raw || raw.length <= 4000)
    assert.deepEqual(JSON.parse(raw), expected)
    return Response.json({ project: { id: projectId }, runs })
  }
  return () => assert.equal(pairs.length, 0)
}

test('轮询只追加可见事件，更新状态和预览，移除已删除运行', async () => {
  const done = respond('game',
    [{}, [{ id: 'a', events: [{ seq: 1 }], event_cursor: 2 }, { id: 'b', events: [], event_cursor: 0 }]],
    [{ a: 2, b: 0 }, [{ id: 'a', events: [], status: 'running', events_after: 2, event_cursor: 3 }]],
    [{ a: 3 }, [{ id: 'a', events: [{ seq: 5 }], events_after: 3, event_cursor: 5, preview: { url: 'new' } }]],
  )
  const first = await fetchWorkflowActivity('game')
  const second = await fetchWorkflowActivity('game', first)
  assert.equal(second.runs.length, 1)
  assert.equal(second.runs[0].status, 'running')
  assert.equal(second.runs[0].events, first.runs[0].events)
  const last = await fetchWorkflowActivity('game', second)
  assert.deepEqual(last.runs[0].events, [{ seq: 1 }, { seq: 5 }])
  assert.equal(last.runs[0].preview.url, 'new')
  assert.equal(first.runs[0].events.length, 1)
  done()
})

test('切换项目、服务端重置、游标不匹配和旧接口都能重新同步', async () => {
  const done = respond('other',
    [{}, [{ id: 'a', events: [{ seq: 1 }], event_cursor: 1 }]],
    [{ a: 1 }, [{ id: 'a', events_after: 0, events: [{ seq: 2 }], event_cursor: 2 }]],
    [{ a: 2 }, [{ id: 'a', events_after: 3, events: [], event_cursor: 4 }]],
    [null, [{ id: 'a', events: [{ seq: 4 }] }]],
    [{}, [{ id: 'a', events: [{ seq: 5 }] }]],
  )
  const first = await fetchWorkflowActivity('other', { project: { id: 'game' }, runs: [{ id: 'a', event_cursor: 9, events: [] }] })
  const reset = await fetchWorkflowActivity('other', first)
  assert.deepEqual(reset.runs[0].events, [{ seq: 2 }])
  const fallback = await fetchWorkflowActivity('other', reset)
  assert.deepEqual(fallback.runs[0].events, [{ seq: 4 }])
  const old = await fetchWorkflowActivity('other', fallback)
  assert.deepEqual(old.runs[0].events, [{ seq: 5 }])
  done()
})
