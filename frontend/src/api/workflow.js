import { request } from './http.js'

// 请求失败必须显示真实错误，不回退到本地生成。
const base = '/workflow'
export const DEFAULT_MODEL_PROVIDER = 'api-key'
export const DEFAULT_MODEL_ID = 'gpt-6.2-sol'
// 早期工程允许省略模型字段；读取时按其原有执行配置还原。
export function savedWorkflowModel(record) {
  return { provider: record.provider || record.model_provider || 'codex-login', id: record.model || record.model_id || 'gpt-6.1-sol' }
}
const segment = (value) => encodeURIComponent(value)
export const fetchWorkflowProjects = (options) => request(`${base}/projects`, options)
export const deleteWorkflowProject = (id) => request(`${base}/projects/${segment(id)}`, { method: 'DELETE' })
export const fetchWorkflowRuntime = (provider = DEFAULT_MODEL_PROVIDER, modelId = DEFAULT_MODEL_ID, options) => {
  const query = new URLSearchParams({ provider, model_id: modelId })
  return request(`${base}/runtime?${query}`, options)
}
export const fetchWorkflowSkills = (options) => request(`${base}/skills`, options)
export const fetchWorkflowCatalog = (options) => request(`${base}/catalog`, options)
export const fetchWorkflowTemplates = (options) => request(`${base}/templates`, options)
export const validateWorkflowTemplate = (body) => request(`${base}/templates/validate`, { method: 'POST', body })
export const startWorkflowPipeline = (id) => request(`${base}/projects/${segment(id)}/pipeline/start`, { method: 'POST' })
export const resumeWorkflowPipeline = (id, model) => request(`${base}/projects/${segment(id)}/pipeline/resume`, { method: 'POST', body: model })
export const cancelWorkflowPipeline = (id) => request(`${base}/projects/${segment(id)}/pipeline/cancel`, { method: 'POST' })
export const answerWorkflowRun = (id, answers) => request(`${base}/runs/${segment(id)}/answers`, { method: 'POST', body: { answers } })
// 来源同步先展示计划，提交时携带摘要以防止把过期预览应用到新文件。
export const fetchSkillSourceSync = () => request(`${base}/skills/source-sync`)
export const syncSkillSources = (body) => request(`${base}/skills/source-sync`, { method: 'POST', body })
// 公司游戏参考保持独立只读目录，不混入知识库的文件上传、删除接口。
export const fetchReferenceGames = () => request(`${base}/reference-games`)
export const fetchReferenceGame = (id) => request(`${base}/reference-games/${segment(id)}`)
export const fetchResearchDocument = (path) => request(`${base}/reference-games/research-document?${new URLSearchParams({ path })}`)
export const createWorkflowProject = (body) => request(`${base}/projects`, { method: 'POST', body })
export const fetchWorkflowProject = (id) => request(`${base}/projects/${segment(id)}`)
// 仅复用调用方保留的本项目历史。运行状态、耗时、预览和产物始终采用最新响应。
export async function fetchWorkflowActivity(id, previous) {
  const path = `${base}/projects/${segment(id)}/activity`
  const runs = previous?.project?.id === id ? previous.runs : []
  const history = new Map()
  const cursors = Object.create(null)
  let remaining = 4000 - 2
  for (const run of runs) {
    if (!Number.isSafeInteger(run.event_cursor) || run.event_cursor < 0 || !Array.isArray(run.events)) continue
    if (!/^[a-zA-Z0-9_-]+$/.test(run.id)) continue
    // 请求头只用 ASCII。预算计入引号、冒号和逗号，未附带游标的运行由服务端完整返回。
    remaining -= run.id.length + String(run.event_cursor).length + 4
    if (remaining < 0) break
    cursors[run.id] = run.event_cursor
    history.set(run.id, run)
  }
  const result = await request(path, { headers: { 'X-Workflow-Cursors': JSON.stringify(cursors) } })
  for (const run of result.runs) {
    if (!run.events_after) continue
    const prior = history.get(run.id)
    // 基线不匹配时重新同步，避免断线或切换运行后拼错事件。
    if (prior?.event_cursor !== run.events_after) return request(path)
    run.events = run.events.length ? prior.events.concat(run.events) : prior.events
  }
  return result
}
export const fetchWorkflowRuns = (id) => request(`${base}/projects/${segment(id)}/runs?summary=true`)
// 只读计算下一次运行的 Skill 选择；最终启动仍由后端重新计算并冻结。
export const fetchWorkflowSkillSelection = (id, body) => request(`${base}/projects/${segment(id)}/skill-selection`, { method: 'POST', body })
// 初次只取最近一页，切换阶段或服务端重置游标时重新同步。历史详情不混入活动摘要。
export async function fetchWorkflowRun(id, previous) {
  const path = `${base}/runs/${segment(id)}`
  const after = previous?.id === id ? previous.next_event_cursor : null
  if (!Number.isSafeInteger(after)) return request(path)
  const delta = await request(`${path}?after=${after}`)
  if (delta.id !== id || !Number.isSafeInteger(delta.event_cursor) || delta.event_cursor < after) return request(path)
  return {
    ...previous, ...delta, has_more_events: previous.has_more_events,
    events: delta.events.length ? previous.events.concat(delta.events) : previous.events,
  }
}

export async function fetchEarlierEvents(run) {
  const before = run.events[0].seq
  const page = await request(`${base}/runs/${segment(run.id)}/events?before=${before}&limit=101`)
  return { ...run, events: page.slice(-100).concat(run.events), has_more_events: page.length > 100 }
}
export const startWorkflowRun = (id, body) => request(`${base}/projects/${segment(id)}/runs`, { method: 'POST', body })
// 用点击停止时看到的轮次约束请求，兼容没有 attempt 字段的首次运行。
export const cancelWorkflowRun = (id, attempt = 1) => request(
  `${base}/runs/${segment(id)}/cancel?expected_attempt=${segment(attempt)}`, { method: 'POST' },
)
export const resumeWorkflowRun = (id, model) => request(`${base}/runs/${segment(id)}/resume`, { method: 'POST', body: model })
export const confirmWorkflowStage = (id, stage, note = '') => request(`${base}/projects/${segment(id)}/stages/${segment(stage)}/confirm`, { method: 'POST', body: { note } })
export const publishWorkflowProject = (id, slug) => request(`${base}/projects/${segment(id)}/publish`, { method: 'POST', body: { slug } })
