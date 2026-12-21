import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_TREND_GAMES, defaultTrendIds, loadTrendPreferences, saveTrendPreferences, trendDays, trendValues,
} from '../src/data/reportTrend.js'

test('指定起点时包含首尾和闰日，忽略最近天数', () => {
  assert.deepEqual(trendDays('2024-02-28', '2024-03-01', 1), [
    '2024-02-28', '2024-02-29', '2024-03-01',
  ])
  assert.deepEqual(trendDays('2024-03-01', '2024-03-01', 7), ['2024-03-01'])
})

test('最近天数跨夏令时切换日仍连续，缺少结束日或区间倒置时返回空数组', () => {
  assert.deepEqual(trendDays('', '2024-03-11', 3), ['2024-03-09', '2024-03-10', '2024-03-11'])
  assert.deepEqual(trendDays('2024-03-01', '', 7), [])
  assert.deepEqual(trendDays('2024-03-02', '2024-03-01', 7), [])
})

test('两种日期范围都只保留截至结束日的最近 31 天', () => {
  const dates = trendDays('', '2025-01-01', 60)
  assert.equal(dates.length, 31)
  assert.equal(dates[0], '2024-12-02')
  assert.equal(dates.at(-1), '2025-01-01')
  assert.deepEqual(trendDays('2024-11-01', '2025-01-01', 7), dates)
})

test('仅按登记游戏的最新日报日期、当日 UV 和 ID 排序，最多选五款且不修改输入', () => {
  const games = [6, 5, 4, 3, 2, 1].map((game_id) => ({ game_id }))
  const rows = [
    { gameId: '2', dwDate: '2025-01-03', h5PlayUv: 10 },
    { gameId: '3', dwDate: '2025-01-02', h5PlayUv: 500 },
    { gameId: '1', dwDate: '2025-01-03', h5PlayUv: 10 },
    { gameId: '4', dwDate: '2025-01-03', h5PlayUv: 20 },
    { gameId: '2', dwDate: '2025-01-01', h5PlayUv: 900 },
    { gameId: '5', dwDate: '2025-01-01', h5PlayUv: 1 },
    { gameId: '6', dwDate: '2025-01-01', h5PlayUv: 0 },
    { gameId: '7', dwDate: '2025-01-04', h5PlayUv: 999 },
  ]
  const original = structuredClone({ games, rows })
  assert.equal(MAX_TREND_GAMES, 5)
  assert.deepEqual(defaultTrendIds(games, rows), ['4', '1', '2', '3', '5'])
  assert.deepEqual({ games, rows }, original)
})

test('有日报的游戏优先，其余登记游戏按字符串 ID 补齐', () => {
  const games = [{ game_id: '2' }, { game_id: '10' }, { game_id: '3' }]
  const rows = [{ gameId: 3, dwDate: '2025-01-01', h5PlayUv: 0 }]
  assert.deepEqual(defaultTrendIds(games, rows), ['3', '10', '2'])
  assert.deepEqual(defaultTrendIds([], rows), [])
})

test('按指定游戏和日期对齐指标，保留零值，缺失或无效值留空', () => {
  const dates = trendDays('', '2025-01-07', 7)
  const rows = [
    { gameId: 1, dwDate: dates[2], h5PlayUv: 12 },
    { gameId: 1, dwDate: dates[0], h5PlayUv: 0 },
    { gameId: 2, dwDate: dates[1], h5PlayUv: 99 },
    { gameId: 1, dwDate: dates[3], h5PlayUv: null },
    { gameId: 1, dwDate: dates[4], h5PlayUv: NaN },
    { gameId: 1, dwDate: dates[5], h5PlayUv: Infinity },
    { gameId: 1, dwDate: dates[6], h5PlayUv: '12' },
  ]
  assert.deepEqual(trendValues(rows, '1', dates, 'h5PlayUv', dates[0]), [0, null, 12, null, null, null, null])
})

test('两种次留指标仅隐藏待统计日的零值，其他日期和非零值不受影响', () => {
  const dates = ['2025-01-01', '2025-01-02']
  for (const field of ['playRet1Rate', 'newuserPlayRetentionRate']) {
    const rows = dates.map((dwDate) => ({ gameId: '1', dwDate, [field]: 0 }))
    assert.deepEqual(trendValues(rows, '1', dates, field, dates[1]), [0, null])
    assert.deepEqual(trendValues(rows, '1', dates, field), [0, 0])
    rows[1][field] = 0.25
    assert.deepEqual(trendValues(rows, '1', dates, field, dates[1]), [0, 0.25])
  }
})

// 每个用例独立模拟存储，结束后恢复运行环境原有的属性。
function mockLocalStorage(t, get) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
}

const metrics = [{ field: 'h5PlayUv' }, {}, { field: 'pctr' }]
const empty = { field: '', ids: [] }

test('趋势偏好按账号隔离，清空手动 ID 后保留指标并跟随默认排序', t => {
  const data = new Map()
  mockLocalStorage(t, () => ({
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }))
  saveTrendPreferences('alice', 'pctr', ['3', '1'])
  assert.deepEqual(loadTrendPreferences('bob', metrics), empty)
  saveTrendPreferences('bob', 'h5PlayUv', ['2'])
  assert.deepEqual(loadTrendPreferences('alice', metrics), { field: 'pctr', ids: ['3', '1'] })
  saveTrendPreferences('alice', 'pctr', [])
  assert.deepEqual(loadTrendPreferences('alice', metrics), { field: 'pctr', ids: [] })
  assert.deepEqual(loadTrendPreferences('bob', metrics), { field: 'h5PlayUv', ids: ['2'] })
})

test('读写均只保留指标和 1 至 24 位数字字符串 ID，去重保序后限量', t => {
  let raw
  mockLocalStorage(t, () => ({ getItem: () => raw, setItem: (_, value) => { raw = value } }))
  const long = '9'.repeat(24)
  const ids = ['03', 2, null, '', ' 1', '-2', '1a', long + '0', long, '03', '4', '1', '5', '6']
  const expected = { field: 'pctr', ids: ['03', long, '4', '1', '5'] }
  saveTrendPreferences('alice', 'pctr', ids)
  assert.deepEqual(JSON.parse(raw), expected)
  raw = JSON.stringify({ field: 'pctr', ids, extra: true })
  assert.deepEqual(loadTrendPreferences('alice', metrics), expected)
})

test('损坏的偏好回退为空，指标和 ID 独立校验，忽略模板中无字段的列', t => {
  let raw = '{'
  mockLocalStorage(t, () => ({ getItem: () => raw }))
  assert.deepEqual(loadTrendPreferences('alice', metrics), empty)
  raw = JSON.stringify({ field: 'pctr', ids: '123' })
  assert.deepEqual(loadTrendPreferences('alice', metrics), { field: 'pctr', ids: [] })
  for (const field of ['removed', undefined, 1, ' ']) {
    raw = JSON.stringify({ field, ids: ['123'] })
    assert.deepEqual(loadTrendPreferences('alice', [...metrics, { field: 1 }, { field: ' ' }]),
      { field: '', ids: ['123'] })
  }
})

test('未登录不访问存储，登录后存储禁用也不影响读写调用', t => {
  let accesses = 0
  mockLocalStorage(t, () => {
    accesses++
    throw new Error('存储已禁用')
  })
  for (const username of [undefined, null, '', '  ']) {
    saveTrendPreferences(username, 'pctr', ['1'])
    assert.deepEqual(loadTrendPreferences(username, metrics), empty)
  }
  assert.equal(accesses, 0)
  saveTrendPreferences('alice', 'pctr', ['1'])
  assert.deepEqual(loadTrendPreferences('alice', metrics), empty)
})
