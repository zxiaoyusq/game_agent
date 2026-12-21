export const MAX_TREND_GAMES = 5

const DAY_MS = 86_400_000

export function trendDays(from, to, days) {
  if (!to) return []

  // 按 UTC 零点计算含首尾的自然日数，超出上限时保留结束日及其前 30 天。
  const end = Date.parse(`${to}T00:00:00Z`)
  const count = from ? (end - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1 : days
  const length = Math.min(count, 31)
  if (!Number.isFinite(end) || !Number.isInteger(length) || length < 1) return []

  return Array.from({ length }, (_, index) => {
    const time = end - (length - 1 - index) * DAY_MS
    return new Date(time).toISOString().slice(0, 10)
  })
}

export function defaultTrendIds(games, rows) {
  // 只在登记游戏中选取各自最新的日报，保留暂无日报的游戏作为候选。
  const latest = new Map(games.map((game) => [String(game.game_id), null]))
  for (const row of rows) {
    const id = String(row.gameId)
    if (!latest.has(id)) continue
    const previous = latest.get(id)
    if (!previous || row.dwDate > previous.dwDate) latest.set(id, row)
  }

  // 日期越新越优先，同日按游玩 UV 降序，最后按字符串 ID 升序。
  return [...latest]
    .sort(([idA, a], [idB, b]) =>
      (b?.dwDate ?? '').localeCompare(a?.dwDate ?? '') ||
      (b?.h5PlayUv ?? -1) - (a?.h5PlayUv ?? -1) ||
      idA.localeCompare(idB))
    .slice(0, MAX_TREND_GAMES)
    .map(([id]) => id)
}

export function trendValues(rows, gameId, dates, field, pendingDay = '') {
  // 先按游戏筛选，再按传入的日期顺序补齐缺口。
  const id = String(gameId)
  const byDate = new Map()
  for (const row of rows) {
    if (String(row.gameId) === id) byDate.set(row.dwDate, row[field])
  }

  const isRetention = field === 'playRet1Rate' || field === 'newuserPlayRetentionRate'
  return dates.map((date) => {
    const value = byDate.get(date)
    // 只有待统计日的次留零值表示数据尚未就绪。
    if (isRetention && date === pendingDay && value === 0) return null
    return Number.isFinite(value) ? value : null
  })
}

function trendPreferenceKey(username) {
  return typeof username === 'string' && username.trim() ? `game-agent:report-trend:${username}` : ''
}

function normalizeTrendPreferences(field, ids) {
  // 只保留手动选择的合法 ID，游戏是否仍可用由上层判断。
  const validIds = Array.isArray(ids)
    ? ids.filter(id => typeof id === 'string' && /^\d{1,24}$/.test(id))
    : []
  return {
    field: typeof field === 'string' && field.trim() ? field : '',
    ids: [...new Set(validIds)].slice(0, MAX_TREND_GAMES),
  }
}

export function loadTrendPreferences(username, metrics) {
  const key = trendPreferenceKey(username)
  const empty = { field: '', ids: [] }
  if (!key) return empty

  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (!saved) return empty
    // 模板可能已变更，失效指标不影响手动选择的游戏。
    const field = metrics.some(column => column?.field === saved.field) ? saved.field : ''
    return normalizeTrendPreferences(field, saved.ids)
  } catch {
    return empty
  }
}

export function saveTrendPreferences(username, field, ids) {
  const key = trendPreferenceKey(username)
  if (!key) return

  try {
    // 只保存指标和手动 ID，空数组表示跟随默认排序。
    localStorage.setItem(key, JSON.stringify(normalizeTrendPreferences(field, ids)))
  } catch { /* 存储受限或序列化失败不影响趋势展示。 */ }
}
