import { shallowReactive, watch } from 'vue'
import { auth } from './auth.js'
import {
  fetchWorkflowCatalog, fetchWorkflowProjects, fetchWorkflowRuntime, fetchWorkflowSkills, fetchWorkflowTemplates,
} from '../api/workflow.js'

const STATUS_FRESH_MS = 30_000
const CATALOG_FRESH_MS = 5 * 60_000
const READ_TIMEOUT_MS = 30_000
let library = null

// 结果随登录会话保存在内存；视图重复挂载时仍可共用成功快照和在途请求。
function cachedRead(owner, fetchValue, freshMs, isValid) {
  const state = shallowReactive({ data: null, loading: false, error: '' })
  let loadedAt = null
  let inFlight = null

  function cancel() {
    const previous = inFlight
    inFlight = null
    previous?.controller.abort()
    state.loading = false
  }

  function load(force = false) {
    if (auth.user !== owner) return
    if (inFlight) return inFlight.promise
    if (!force && !state.error && loadedAt !== null && Date.now() - loadedAt < freshMs) return

    const entry = { controller: new AbortController(), promise: null }
    inFlight = entry
    state.loading = true
    state.error = ''
    const isCurrent = () => auth.user === owner && inFlight === entry
    const timeout = setTimeout(() => entry.controller.abort(), READ_TIMEOUT_MS)
    entry.promise = (async () => {
      try {
        const value = await fetchValue({ signal: entry.controller.signal, cache: 'no-store' })
        if (!isCurrent()) return
        if (!isValid(value)) throw new Error('服务端返回的数据格式有误')
        state.data = value
        loadedAt = Date.now()
      } catch (cause) {
        // 刷新失败时保留最后一次成功的内容，下一次读取仍可重试。
        if (isCurrent()) {
          state.error = entry.controller.signal.aborted ? '服务端响应超时，请重试' : cause.message || '加载失败，请重试'
        }
      } finally {
        clearTimeout(timeout)
        if (isCurrent()) {
          inFlight = null
          state.loading = false
        }
      }
    })()
    return entry.promise
  }

  function invalidate(update) {
    if (auth.user !== owner) return
    // 先撤销写入之前的读取，再更新已有列表，迟到的 GET 不会覆盖创建或删除结果。
    cancel()
    loadedAt = null
    if (update && state.data !== null) state.data = update(state.data)
  }

  function clear() {
    cancel()
    loadedAt = null
    state.data = null
    state.error = ''
  }

  return { state, load, invalidate, clear }
}

export function getWorkflowLibrary() {
  const owner = auth.user
  if (!owner) return null
  if (library) return library

  const projects = cachedRead(owner, fetchWorkflowProjects, STATUS_FRESH_MS, Array.isArray)
  const skills = cachedRead(owner, fetchWorkflowSkills, CATALOG_FRESH_MS, Array.isArray)
  const templates = cachedRead(owner, fetchWorkflowTemplates, CATALOG_FRESH_MS, Array.isArray)
  const catalog = cachedRead(owner, fetchWorkflowCatalog, CATALOG_FRESH_MS, value =>
    ['genres', 'frameworks', 'documents'].every(key => Array.isArray(value?.[key])),
  )
  let runtime

  library = {
    projects, skills, templates, catalog,
    runtimeFor(provider, modelId) {
      // 配置核验只保留最近选择的一组模型，切换模型时重查对应配置。
      if (!runtime || runtime.provider !== provider || runtime.modelId !== modelId) {
        runtime?.query.clear()
        const query = cachedRead(owner, options => fetchWorkflowRuntime(provider, modelId, options),
          STATUS_FRESH_MS, value => Array.isArray(value?.models))
        runtime = { provider, modelId, query }
      }
      return runtime.query
    },
    removeProjects(ids) {
      const removed = new Set(ids)
      projects.invalidate(items => items.filter(project => !removed.has(project.id)))
    },
    clear() {
      for (const query of [projects, skills, templates, catalog, runtime?.query]) query?.clear()
    },
  }
  return library
}

// 显式退出、跨标签页退出和 401 都会替换身份；旧响应不得进入新会话。
watch(() => auth.user, () => {
  const previous = library
  library = null
  previous?.clear()
}, { flush: 'sync' })

export function invalidateWorkflowKnowledge() {
  library?.skills.invalidate()
  library?.catalog.invalidate()
}
