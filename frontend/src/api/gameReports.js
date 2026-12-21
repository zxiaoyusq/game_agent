import { request } from './http.js'

// 日报表和趋势图共用相同的游戏、日期筛选与服务端缓存。
export async function fetchGameReports({ name, gameId, from, to }, { refresh, signal }) {
  const params = new URLSearchParams()
  if (name) params.set('name', name)
  if (gameId) params.set('game_id', gameId)
  if (from) params.set('date_from', from)
  if (to) params.set('date_to', to)
  const search = params.toString()
  const path = `/game-reports${refresh ? '/refresh' : ''}${search ? `?${search}` : ''}`
  const result = await request(path, { method: refresh ? 'POST' : 'GET', signal })
  if (!Array.isArray(result?.rows) || !Array.isArray(result?.games)) throw new Error('日报响应格式不正确。')
  return result
}
