<script setup>
import { apiFetch } from '../api/http.js'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import '../styles/workflow-create.css'
import StudioIcon from '../components/StudioIcon.vue'
import WorkflowCreationSidebar from '../components/WorkflowCreationSidebar.vue'
import WorkflowProjectLibrary from '../components/WorkflowProjectLibrary.vue'
import WorkflowGameShowcase from '../components/WorkflowGameShowcase.vue'
import WorkflowRunWorkspace from '../components/WorkflowRunWorkspace.vue'
import WorkflowPublishDialog from '../components/WorkflowPublishDialog.vue'
import WorkflowTemplatePicker from '../components/WorkflowTemplatePicker.vue'
import WorkflowPlanEditor from '../components/WorkflowPlanEditor.vue'
import WorkflowExecutionOptions from '../components/WorkflowExecutionOptions.vue'
import ReferenceGameLibrary from '../components/ReferenceGameLibrary.vue'
import { renderMarkdown } from '../utils/markdown.js'
import WorkflowRevisionChat from '../components/WorkflowRevisionChat.vue'
import WorkflowSubmission from '../components/WorkflowSubmission.vue'
import { useTaskSubmission } from '../data/taskSubmission.js'
import {
  ballSortBrief, ballSortReferences, createBrief, createPlan, deliveryPlan,
  executionError, runStep, statusLabels, taskOptions, verificationLabels,
} from '../data/gameWorkflow.js'
import WorkflowProjectImport from '../components/WorkflowProjectImport.vue'
import {
  DEFAULT_MODEL_ID, DEFAULT_MODEL_PROVIDER, fetchWorkflowActivity, savedWorkflowModel, deleteWorkflowProject,
  answerWorkflowRun, cancelWorkflowRun, fetchEarlierEvents, fetchWorkflowProject, fetchWorkflowRun,
  fetchWorkflowRuns, publishWorkflowProject, resumeWorkflowRun,
} from '../api/workflow.js'
import { fetchKbItems, kbRawUrl } from '../api/knowledge.js'
import { refreshGamesAfterDeletion } from '../data/producedGames.js'
import { getWorkflowLibrary } from '../data/workflowLibrary.js'

const emit = defineEmits(['navigate'])
const library = getWorkflowLibrary()
const projects = computed(() => library.projects.state.data ?? [])
const project = ref(null)
const page = ref('projects')
const workspaceMode = ref('live')
const liveWorkspace = computed(() => page.value === 'workspace' && !!project.value && workspaceMode.value !== 'details')
const brief = reactive(createBrief())
// 同一页面连续新建时也要清空上一次的 ZIP 检测与文件选择。
const creationKey = ref(0)
const sourceImport = ref(null)
const sourceUrl = ref('')
const hasSource = computed(() => Boolean(sourceImport.value || sourceUrl.value))
const prepareOnly = ref(false)
const importPending = ref(false)
const workspace = ref('')
const templates = computed(() => library.templates.state.data ?? [])
const templateError = computed(() => library.templates.state.error)
const productionPlan = ref(createPlan())
const confirmedPlan = computed(() => deliveryPlan(productionPlan.value))
const execution = computed(() => prepareOnly.value ? undefined : confirmedPlan.value.execution)
const planError = computed(() => {
  if (importPending.value) return '请先完成工程上传并选择工程根目录。'
  if (sourceUrl.value && sourceImport.value) return '链接与 ZIP 只能选一个作为工程起点。'
  if (hasSource.value && workspace.value.trim()) return '已有工程与工作目录不能同时指定。'
  return executionError(execution.value, hasSource.value || !!workspace.value.trim())
})
// 执行方式与制作计划共用一份状态；请求、导出和确认摘要始终保持一致。
const autonomous = computed({
  get: () => productionPlan.value?.autonomous === true,
  set: (value) => {
    if (productionPlan.value) productionPlan.value = { ...productionPlan.value, autonomous: value }
  },
})
const launchSummary = computed(() => {
  if (prepareOnly.value) return '只准备工程，不开始开发。'
  return autonomous.value ? '模型自行处理常规取舍，实际操作受所选权限和预算约束。' : '缺少关键信息时再向我提问。'
})
const planApproved = ref(false)
const creationTab = ref('project')
const creationTabs = [
  { id: 'project', label: '项目设定', icon: 'game' },
  { id: 'art', label: '美术与参考', icon: 'image' },
  { id: 'delivery', label: '执行与交付', icon: 'settings' },
]
const exportTemplate = computed(() => productionPlan.value ? {
  schema_version: 2, id: productionPlan.value.template_id, name: brief.name || '自定义游戏模板',
  description: '从工作台导出的统一制作需求', brief: { ...brief }, genre_id: genreId.value,
  framework_id: frameworkId.value, ...selectedModel(), references: referencePaths.value,
  knowledge_paths: extraKnowledge.value, production_plan: confirmedPlan.value,
} : null)
const references = ref('')
const referencePaths = computed(() => [...new Set(references.value.split('\n').map((item) => item.trim()).filter(Boolean))])
const modelProvider = ref(DEFAULT_MODEL_PROVIDER)
const modelId = ref(DEFAULT_MODEL_ID)
const runtimeQuery = shallowRef(library.runtimeFor(modelProvider.value, modelId.value))
const runtime = computed(() => runtimeQuery.value.state.data)
const runtimeError = computed(() => runtimeQuery.value.state.error)
const runtimeLoading = computed(() => runtimeQuery.value.state.loading || (!runtime.value && !runtimeError.value))
const skills = computed(() => library.skills.state.data ?? [])
const catalog = computed(() => library.catalog.state.data ?? { genres: [], frameworks: [], documents: [] })
const catalogError = computed(() => library.catalog.state.error)
const catalogLoading = computed(() => library.catalog.state.loading || (!library.catalog.state.data && !catalogError.value))
const genreId = ref('general')
const frameworkId = ref('cocos-web')
const extraKnowledge = ref([])
const knowledgePreview = ref(null)
const knowledgeText = ref('')
const knowledgeLoading = ref(false)
const knowledgeError = ref('')
let knowledgeController
let knowledgeRequest = 0
const runs = ref([])
const run = ref(null)
const deletingProjectId = ref('')
const projectDeleteError = ref('')
const failedProjectId = ref('')
const submitting = ref(false)
const taskControl = ref(null)
const taskControlError = ref('')
const error = ref('')
const notice = ref('')
const selectedArtifactId = ref(null)
const artifactText = ref('')
const artifactLoading = ref(false)
const artifactError = ref('')
const publishSlug = ref('')
const publishing = ref(false)
const publicationError = ref('')
let pollTimer
let lastActivity = null
const loadingEarlier = ref(false)
let toastTimer
let disposed = false
let artifactController
let requestVersion = 0

const selectedRunId = ref('')
const revision = ref('')
const revisionPlan = ref(createPlan())
const revisionBase = ref('')
const revisionReferences = ref('')
const { receipt, phase, error: submissionError, cancelling, submit, cancel } = useTaskSubmission(openSubmission)
const activeRun = computed(() => runs.value.find((item) => ['queued', 'running', 'awaiting_input'].includes(item.status)))
const runtimeUnavailable = computed(() => runtimeLoading.value || !!runtimeError.value || !runtime.value || runtime.value.available === false || runtime.value.ready === false)
const modelOptions = computed(() => {
  const options = (runtime.value?.models || []).map(item => typeof item === 'string' ? { id: item, name: item } : { id: item.id, name: item.name || item.label || item.id })
  return options.some(item => item.id === modelId.value) ? options : [{ id: modelId.value, name: modelId.value }, ...options]
})
const runtimeStatus = computed(() => {
  if (runtimeLoading.value) return '执行配置核验中'
  if (runtimeUnavailable.value) return '执行配置待完善'
  return runtime.value.connection_checked ? '模型连接已核验' : '配置就绪 · 尚未连通验证'
})
// 发布绑定当前选择的运行。构建指纹、可发布状态和路径归属由服务端复核。
const publishBlocked = computed(() => {
  if (activeRun.value) return '制作任务尚未结束，请在任务结束后发布。'
  if (!run.value || run.value.status !== 'completed' || run.value.preview?.status !== 'ready')
    return '请先选择有可运行游戏的已完成任务。'
  const current = project.value.current_version
  if (current?.run_id !== run.value.id) return '只能发布项目的当前交付版本，请切换任务。'
  if (current.verification !== 'browser') return '当前版本未验收，可预览和下载。请先完成运行检查再发布。'
  if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(publishSlug.value)) {
    return '路径需为 3–64 位小写字母、数字或连字符，首尾不能是连字符。'
  }
  return ''
})
const canPublish = computed(() => !publishBlocked.value && !submitting.value && !publishing.value)
const projectBrief = computed(() => project.value?.brief && typeof project.value.brief === 'object' ? project.value.brief : {})
const selectedGenre = computed(() => catalog.value.genres.find((item) => item.id === genreId.value))
const selectedFramework = computed(() => catalog.value.frameworks.find((item) => item.id === frameworkId.value))
const catalogReady = computed(() => !catalogLoading.value && !catalogError.value && !!selectedGenre.value && !!selectedFramework.value)
const requiredKnowledge = computed(() => [...new Set([...(selectedGenre.value?.knowledge_paths || []), ...(selectedFramework.value?.knowledge_paths || [])])])
const optionalKnowledge = computed(() => catalog.value.documents.filter((item) => !requiredKnowledge.value.includes(item.path)))
// 项目的方案是创建时的冻结快照，后续目录更新不得改写旧项目的指引。
const productionProfile = computed(() => project.value?.production_profile || null)
const projectKnowledge = computed(() => project.value?.knowledge_paths || productionProfile.value?.knowledge_paths || [])
const runKnowledge = computed(() => run.value?.knowledge_paths || run.value?.knowledge_snapshot?.map((item) => item.path) || run.value?.production_profile?.knowledge_paths || [])
const knowledgeReads = computed(() => (run.value?.events || []).filter((item) => item.type === 'knowledge_read'))
const skillReads = computed(() => (run.value?.events || []).filter((item) => item.type === 'skill_read'))
const runSkillItems = computed(() => run.value?.skill_selection?.items || (run.value?.skill_paths || []).map((path) => ({ path, name: skills.value.find((item) => item.path === path)?.name || path })))
const skillSnapshotByPath = computed(() => Object.fromEntries((run.value?.skill_snapshot || []).map((item) => [item.path, item])))
const knowledgeHtml = computed(() => renderMarkdown(knowledgeText.value))
// 服务端项目也允许自由简报字段，完整展示中文或扩展键，避免只识别表单字段。
const briefEntries = computed(() => {
  const names = { engine: '引擎', audience: '目标玩家', idea: '核心想法', scope: '首版范围', cycle: '本次目标' }
  return Object.entries(projectBrief.value).filter(([key]) => !['name', 'genre', 'platform'].includes(key))
    .map(([key, value]) => [names[key] || key, typeof value === 'object' ? JSON.stringify(value, null, 2) : value])
})
// 预览只使用后端为本运行、本文件返回的会话地址；缺失或不匹配时只显示名称，不拼下载地址。
function artifactsForDisplay(record) {
  return (record?.artifacts || []).map((item) => {
    try {
      const url = new URL(item.url, document.baseURI)
      if (url.origin === window.location.origin && url.pathname === `/api/workflow/artifacts/${record.id}/${item.id}`) return item
    } catch { /* 无效地址与缺失地址一样不提供操作。 */ }
    return { ...item, url: '' }
  })
}
const liveRuns = computed(() => runs.value.map((item) => ({ ...item, artifacts: artifactsForDisplay(item) })))
const runArtifacts = computed(() => artifactsForDisplay(run.value))
// 轮询可能撤回预览或用正式快照替换它，打开的文件也必须来自最新清单。
const selectedArtifact = computed(() => runArtifacts.value.find((item) => item.id === selectedArtifactId.value))
const markdownArtifact = computed(() => /\.md$/i.test(selectedArtifact.value?.path || ''))
const artifactHtml = computed(() => markdownArtifact.value ? renderMarkdown(artifactText.value, {
  internalPathPrefixes: ['/api/workflow/artifacts/'],
  // 相对链接只解析到已收集的产物快照，避免跳到前端页面或读取任意工作目录。
  resolveRelativeUrl: (relative) => {
    try {
      const currentPath = selectedArtifact.value?.path || ''
      const target = new URL(relative, `https://workflow.local/${currentPath}`)
      if (target.origin !== 'https://workflow.local') return ''
      const path = decodeURIComponent(target.pathname.slice(1))
      const candidates = runArtifacts.value
      return candidates.find((item) => item.preview !== true && item.path === path)?.url || ''
    } catch { return '' }
  },
}) : '')

function label(status) { return statusLabels[status] || status || '待执行' }
function providerLabel(provider) { return provider === 'api-key' ? '服务器 API Key' : provider === 'codex-login' ? 'Codex CLI（登录）' : provider || '来源未记录' }
function selectedModel() { return { model_provider: modelProvider.value, model_id: modelId.value } }
function changeModelProvider() { modelId.value = DEFAULT_MODEL_ID }
function loadRuntime(force = false) {
  return runtimeQuery.value.load(force)
}
watch([modelProvider, modelId], ([provider, model]) => {
  runtimeQuery.value = library.runtimeFor(provider, model)
  loadRuntime()
})
// 区分本轮实际写入、验证输出和引用快照，避免把并行观察到的文件都归为模型生成。
function provenanceLabel(value) {
  return { agent_edit: '本轮工具写入', generated_asset: '工程图片 API 生成', processed_asset: '图片裁切与装配', validation_output: '验证产生', reference_asset: '引用资源快照', workspace_observation: '工作区文件快照' }[value] || '历史文件快照'
}
function formatTime(value) { return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—' }
function toast(message) { notice.value = message; clearTimeout(toastTimer); toastTimer = setTimeout(() => { notice.value = '' }, 4000) }
function resetArtifact() { artifactController?.abort(); selectedArtifactId.value = null; artifactText.value = ''; artifactError.value = ''; artifactLoading.value = false }
function knowledgeTitle(path) { return catalog.value.documents.find((item) => item.path === path)?.title || path }
function chooseGenre() { if (selectedGenre.value) brief.genre = selectedGenre.value.label }
function chooseFramework() { if (selectedFramework.value) brief.engine = selectedFramework.value.label }
// 公司游戏选择器逐个传回信息文件和实际ZIP路径，不引用整个素材库。
function addGameReference(path) {
  references.value = [...new Set([...referencePaths.value, path])].join('\n')
}
function toggleKnowledge(path) {
  extraKnowledge.value = extraKnowledge.value.includes(path) ? extraKnowledge.value.filter((item) => item !== path) : [...extraKnowledge.value, path]
}

function closeKnowledge() {
  knowledgeController?.abort(); knowledgeRequest++; knowledgePreview.value = null; knowledgeText.value = ''; knowledgeError.value = ''; knowledgeLoading.value = false
}
// 原文仍从现有知识库只读接口取出，路径仅用于匹配元信息，不拼任意文件下载地址。
async function viewKnowledge(path) {
  closeKnowledge()
  const version = knowledgeRequest
  knowledgePreview.value = { path, title: knowledgeTitle(path), url: '' }
  knowledgeLoading.value = true
  try {
    let url = catalog.value.documents.find((item) => item.path === path)?.url
    if (!url) {
      const [module, category, ...rest] = path.split('/')
      const response = await fetchKbItems({ module, category })
      if (version !== knowledgeRequest) return
      const relative = rest.join('/')
      const item = (response.items || []).find((value) => [value.folder, value.stored_name || value.filename].filter(Boolean).join('/') === relative)
      if (!item) throw new Error('知识库中未找到这份资料，请刷新目录或在知识库中检查文件。')
      url = kbRawUrl(module, category, item.id)
    }
    knowledgePreview.value = { path, title: knowledgeTitle(path), url }
    knowledgeController = new AbortController()
    const raw = await apiFetch(url, { signal: knowledgeController.signal })
    if (!raw.ok) throw new Error(`HTTP ${raw.status}`)
    const content = await raw.text()
    if (version === knowledgeRequest) knowledgeText.value = content
  } catch (cause) {
    if (version === knowledgeRequest && cause.name !== 'AbortError') knowledgeError.value = `资料读取失败：${cause.message}`
  } finally { if (version === knowledgeRequest) knowledgeLoading.value = false }
}
// 用户提交操作时使旧轮询失效，避免迟到的响应覆盖新运行或评审结果。
function stopPolling() { requestVersion++; clearTimeout(pollTimer); lastActivity = null }

// 列表、执行配置和目录独立完成，较慢的目录请求不会挡住已有项目。
function loadLibrary(force = false) {
  library.projects.load(force)
  library.skills.load(force)
  library.catalog.load(force)
  library.templates.load(force)
  loadRuntime(force)
}
function invalidateProjectList() {
  library.projects.invalidate()
  if (!disposed && page.value === 'projects') library.projects.load()
}
watch(catalog, () => {
  if (page.value !== 'create') return
  if (!brief.genre) chooseGenre()
  if (!brief.engine) chooseFramework()
})

async function deleteProject(item) {
  if (deletingProjectId.value) return
  const confirmed = window.confirm(`确定删除项目《${item.name}》？\n\n将永久清理项目记录、生成历史、独立工程和关联发布产出。其他项目共用的工程目录会保留。此操作无法撤销。`)
  if (!confirmed) return
  deletingProjectId.value = item.id
  projectDeleteError.value = ''
  failedProjectId.value = ''
  try {
    const result = await deleteWorkflowProject(item.id)
    library.removeProjects([item.id, ...(result.deleted_project_ids || [])])
    if (disposed) return
    await refreshGamesAfterDeletion(result.deleted_ids || [])
    if (!disposed) toast(result.workspace_preserved ? '项目已删除，共享工程目录已保留。' : '项目及关联产出已删除。')
  } catch (cause) {
    if (disposed) return
    projectDeleteError.value = `《${item.name}》删除失败：${cause.message || '请重试。'}`
    failedProjectId.value = item.id
  } finally {
    deletingProjectId.value = ''
  }
}
function newProject(example = false) {
  stopPolling()
  project.value = null
  run.value = null
  runs.value = []
  creationKey.value++
  page.value = 'create'
  error.value = ''
  submissionError.value = ''
  prepareOnly.value = false
  importPending.value = false
  sourceUrl.value = ''
  modelProvider.value = DEFAULT_MODEL_PROVIDER; modelId.value = DEFAULT_MODEL_ID; publicationError.value = ''
  sourceImport.value = null
  Object.assign(brief, example ? ballSortBrief() : createBrief())
  genreId.value = example ? 'sorting' : 'general'; frameworkId.value = example ? 'cocos-web' : 'canvas-web'; extraKnowledge.value = []
  if (!example) chooseGenre()
  chooseFramework()
  // 示例只填简报，新项目仍由后端分配独立目录，避免覆盖已验收成品。
  workspace.value = ''
  references.value = example ? ballSortReferences.join('\n') : ''
  productionPlan.value = createPlan()
  planApproved.value = false
  creationTab.value = 'project'
  resetArtifact()
}
function focusCreationSettings(tab = 'project') {
  creationTab.value = tab
  nextTick(() => document.getElementById('creation-settings')?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start',
  }))
}
function navigateCreationTabs(event, current) {
  // 配置页签支持方向键切换，仅当前页签进入 Tab 顺序。
  const index = creationTabs.findIndex(item => item.id === current)
  const last = creationTabs.length - 1
  const next = { ArrowRight: (index + 1) % creationTabs.length, ArrowLeft: (index + last) % creationTabs.length, Home: 0, End: last }[event.key]
  if (next === undefined) return
  event.preventDefault()
  creationTab.value = creationTabs[next].id
  nextTick(() => document.getElementById(`creation-tab-${creationTab.value}`)?.focus())
}
function revealInvalidField(event) {
  // 折叠分区中的必填项也能被定位，避免浏览器无法聚焦隐藏字段。
  const field = event.target
  const tab = field.closest('[data-creation-tab]')?.dataset.creationTab
  const details = field.closest('details')
  const hidden = (tab && creationTab.value !== tab) || (details && !details.open)
  if (hidden) event.preventDefault()
  if (tab) creationTab.value = tab
  if (details) details.open = true
  nextTick(() => { field.focus(); if (hidden) field.reportValidity() })
}
function useIdeaPrompt(value) {
  brief.idea = brief.idea.trim() ? `${brief.idea}\n${value}` : value
}
function applyTemplate(value, { imported = false } = {}) {
  // 仅填入输入，始终为新项目分配独立目录，避免复用模板覆盖既有游戏。
  Object.assign(brief, createBrief(), value.brief)
  genreId.value = value.genre_id; frameworkId.value = value.framework_id
  modelProvider.value = value.model_provider || DEFAULT_MODEL_PROVIDER
  modelId.value = value.model_id || DEFAULT_MODEL_ID
  extraKnowledge.value = [...value.knowledge_paths]; references.value = value.references.join('\n')
  // 点击内置模板保留用户当前的执行方式；导入文件则完整恢复其中的设置。
  const nextAutonomous = imported ? value.production_plan.autonomous === true : autonomous.value
  productionPlan.value = { ...createPlan(), ...JSON.parse(JSON.stringify(value.production_plan)), autonomous: nextAutonomous }
  workspace.value = ''
  planApproved.value = false
  toast('模板已填入，请检查玩法、美术与交付设置。')
}

// 工程检测结果决定适用的工具，不以模板覆盖用户已填写的美术和 Skill 偏好。
watch(hasSource, (value) => {
  if (!value) return
  if (!brief.engine.trim() || brief.engine === selectedFramework.value?.label) brief.engine = '保留原工程'
  frameworkId.value = 'native-web'
})
watch([brief, productionPlan, genreId, frameworkId, references, workspace, modelProvider, modelId,
  extraKnowledge, sourceImport, sourceUrl, prepareOnly], () => {
  planApproved.value = false
}, { deep: true })

function submitNewTask() {
  if (receipt.value || !planApproved.value || !catalogReady.value) return
  if (planError.value) { focusCreationSettings('delivery'); return }
  error.value = ''
  const normalized = Object.fromEntries(Object.entries(brief).map(([key, value]) => [key, value.trim()]))
  const options = prepareOnly.value
    ? { prepare_only: true, prompt: normalized.idea }
    : taskOptions(normalized.idea, productionPlan.value, normalized.scope)
  if (options.prompt.length > 20000) { error.value = '核心想法、制作范围、美术与补充要求合计最多 20000 字。'; return }
  submit({
    ...options, ...selectedModel(), name: normalized.name, brief: normalized,
    references: referencePaths.value, genre_id: genreId.value, framework_id: frameworkId.value,
    knowledge_paths: extraKnowledge.value, source_import: sourceImport.value || undefined,
    source_url: sourceUrl.value || undefined, workspace: workspace.value.trim() || undefined,
  })
}

function submitRevision() {
  if (!project.value || !revision.value.trim() || activeRun.value || submitting.value || receipt.value) return
  error.value = ''
  submit({
    ...taskOptions(revision.value, revisionPlan.value), ...selectedModel(),
    project_id: project.value.id, base_run_id: revisionBase.value || undefined,
    references: revisionReferences.value.split('\n').map(line => line.trim()).filter(Boolean),
  })
}

function openSubmission(task) {
  const saved = project.value?.id === task.project_id ? project.value : projects.value.find(item => item.id === task.project_id)
  invalidateProjectList()
  openProject({ name: brief.name, ...saved, id: task.project_id, ...selectedModel() }, task.run_id)
  toast(task.understanding || (task.run_id ? '任务已启动。' : '工程已保存，可以继续补充需求。'))
}
async function controlGeneration({ action, runId, model }) {
  if (submitting.value || !project.value || !['stop', 'resume'].includes(action)) return
  const projectId = project.value.id
  const stopRun = id => cancelWorkflowRun(id, runs.value.find(item => item.id === id)?.attempt)
  if (!runId) return
  const request = action === 'stop' ? stopRun : resumeWorkflowRun
  // 停止与继续复用真实任务接口；先使旧轮询失效，再等待后端确认，避免提前显示已停止。
  stopPolling()
  const version = requestVersion
  const isCurrent = () => !disposed && project.value?.id === projectId && page.value === 'workspace' && requestVersion === version
  submitting.value = true
  taskControl.value = { projectId, action }
  taskControlError.value = ''
  try {
    const result = await request(runId, model)
    invalidateProjectList()
    // 请求期间可以返回项目列表；迟到的响应不能覆盖另一个项目或新的页面状态。
    if (!isCurrent()) return
    // 控制接口只返回任务状态，保留同一任务的统计直到活动接口完成同步。
    runs.value = runs.value.map(item => item.id === runId
      ? { ...item, ...result, metrics: result.metrics ?? item.metrics }
      : item)
    if (run.value?.id === runId) run.value = { ...run.value, ...result }
    await refreshProject()
  } catch (cause) {
    if (!isCurrent()) return
    taskControlError.value = `${action === 'stop' ? '停止' : '继续'}未成功：${cause.message || '请检查连接后重试。'}`
    // 失败后重新读取实际状态，但保留操作错误，防止轮询把失败提示立即清掉。
    await refreshProject()
  } finally {
    taskControl.value = null
    submitting.value = false
  }
}
async function answerQuestions(id, answers) {
  if (submitting.value) return
  stopPolling(); submitting.value = true; error.value = ''
  try {
    await answerWorkflowRun(id, answers)
    invalidateProjectList()
    await refreshProject(); toast('回答已保存，正在继续制作。')
  }
  catch (cause) { error.value = cause.message; pollTimer = setTimeout(() => refreshProject(), 2000) }
  finally { submitting.value = false }
}
async function openProject(item, runId) {
  if (deletingProjectId.value || item.deletion_pending) return
  stopPolling()
  taskControlError.value = ''
  error.value = ''
  submissionError.value = ''
  project.value = item
  page.value = 'workspace'
  workspaceMode.value = 'live'
  run.value = null
  runs.value = []
  selectedRunId.value = runId || ''
  revision.value = ''
  revisionPlan.value = createPlan()
  revisionBase.value = ''
  revisionReferences.value = ''
  const savedModel = savedWorkflowModel(item)
  modelProvider.value = savedModel.provider
  modelId.value = savedModel.id
  resetPublication()
  resetArtifact()
  await refreshProject(true)
}
async function refreshProject(showLoading = false) {
  if (!project.value?.id || page.value !== 'workspace') return
  const id = project.value.id
  const version = requestVersion
  try {
    // 详情初次打开只取运行列表和当前一页。后续与实时台共用游标，不重放完整记录。
    const pollDetails = !liveWorkspace.value && !showLoading
    const activity = liveWorkspace.value || pollDetails ? await fetchWorkflowActivity(id, lastActivity) : null
    const [detail, history] = activity
      ? [activity.project, activity.runs]
      : await Promise.all([fetchWorkflowProject(id), fetchWorkflowRuns(id)])
    if (disposed || version !== requestVersion || project.value?.id !== id) return
    if (activity) lastActivity = activity
    project.value = detail
    // 所有历史使用同一个选择器。新建任务优先定位到服务端回执指定的运行。
    runs.value = [...history].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    const selectedId = selectedRunId.value || activeRun.value?.id || runs.value[0]?.id
    const selected = runs.value.find(item => item.id === selectedId)
    if (selected) selectedRunId.value = selected.id
    if (pollDetails && selected && selected.id === run.value?.id && selected.status === run.value.status) {
      // 活动即使没有新日志也可能更新产物。轻量事件不能覆盖已读的完整证据。
      const events = run.value.events || []
      const after = events.at(-1)?.seq || 0
      const added = (selected.events || []).filter(item => item.seq > after)
      run.value = { ...run.value, ...selected, artifacts: selected.artifacts || [], events: added.length ? events.concat(added) : events }
    } else if (selected && !liveWorkspace.value) {
      const detailRun = await fetchWorkflowRun(selectedId)
      if (disposed || version !== requestVersion) return
      run.value = detailRun
    } else run.value = selected || null
    error.value = ''
  } catch (cause) { if (version === requestVersion) error.value = `无法同步执行状态：${cause.message}。页面不会据此标记成功。` }
  finally {
    if (version === requestVersion && !disposed) {
      clearTimeout(pollTimer)
      // 仅轮询真实后端状态，页面关闭后运行仍由服务端管理。
      pollTimer = setTimeout(() => refreshProject(), 2000)
    }
  }
}
function showWorkspaceDetails() {
  stopPolling()
  workspaceMode.value = 'details'
  run.value = null
  resetArtifact()
  refreshProject(true)
}

function showRunWorkspace() {
  stopPolling()
  workspaceMode.value = 'live'
  resetArtifact()
  refreshProject()
}

async function loadEarlierEvents() {
  if (!run.value?.has_more_events || loadingEarlier.value) return
  stopPolling()
  const version = requestVersion
  loadingEarlier.value = true
  try {
    const detail = await fetchEarlierEvents(run.value)
    if (!disposed && version === requestVersion) run.value = detail
  } catch (cause) {
    if (version === requestVersion) error.value = `读取历史事件失败：${cause.message}`
  } finally {
    loadingEarlier.value = false
    if (!disposed && version === requestVersion) pollTimer = setTimeout(() => refreshProject(), 2000)
  }
}
function selectRun(id) {
  if (submitting.value) return
  stopPolling()
  taskControlError.value = ''
  selectedRunId.value = id
  run.value = runs.value.find(item => item.id === id)
  resetPublication()
  resetArtifact()
  refreshProject(true)
}
function resetPublication() {
  publishSlug.value = project.value.publication?.slug || project.value.id
  publicationError.value = ''
}
async function publishProject() {
  if (!canPublish.value) return
  const projectId = project.value.id
  // 发布使用服务端已确认的构建；导航离开后不把结果写回另一个项目。
  stopPolling(); publishing.value = true; submitting.value = true; publicationError.value = ''
  const version = requestVersion
  const isCurrent = () => !disposed && version === requestVersion && project.value?.id === projectId
  try {
    const publication = await publishWorkflowProject(projectId, publishSlug.value, run.value.id)
    invalidateProjectList()
    if (!isCurrent()) return
    if (publication?.project_id !== projectId || publication.slug !== publishSlug.value || !publication.url) {
      throw new Error('未收到当前项目的有效发布回执，请刷新后核对公开地址。')
    }
    project.value = { ...project.value, publication }
    toast('游戏已发布到独立试玩地址。')
    await refreshProject()
  } catch (cause) {
    if (!isCurrent()) return
    publicationError.value = cause.message || '发布失败，请检查构建和发布路径。'
    await refreshProject()
  } finally { publishing.value = false; submitting.value = false }
}
async function viewArtifact(item) {
  resetArtifact(); selectedArtifactId.value = item.id
  if (!item.url || item.preview === true || item.kind === 'image' || item.kind === 'preview') return
  if (item.size > 2 * 1024 * 1024) { artifactError.value = '文件较大，请下载后查看。'; return }
  const textFile = item.kind === 'text' || /\.(md|txt|json|jsonl|csv|ts|js|log|yaml|yml|html|css|xml|py)$/i.test(item.path || item.name)
  if (!textFile) return
  artifactController = new AbortController(); artifactLoading.value = true
  try {
    const response = await apiFetch(item.url, { signal: artifactController.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const content = await response.text()
    if (selectedArtifact.value?.id === item.id) artifactText.value = content
  } catch (cause) { if (cause.name !== 'AbortError') artifactError.value = `产物读取失败：${cause.message}` }
  finally { if (selectedArtifact.value?.id === item.id) artifactLoading.value = false }
}
function backToProjects() {
  stopPolling()
  page.value = 'projects'
  error.value = ''
  resetArtifact()
  loadLibrary()
}
function refreshOnVisible() {
  if (document.visibilityState === 'visible' && page.value === 'projects') loadLibrary()
}
onMounted(() => {
  loadLibrary()
  document.addEventListener('visibilitychange', refreshOnVisible)
})
onBeforeUnmount(() => {
  disposed = true; requestVersion++
  clearTimeout(pollTimer); clearTimeout(toastTimer)
  artifactController?.abort(); closeKnowledge()
  document.removeEventListener('visibilitychange', refreshOnVisible)
})
</script>

<template>
  <div class="studio-shell" :class="{ 'creation-studio': page === 'create', 'live-workspace': liveWorkspace }">
    <WorkflowSubmission
      v-if="receipt"
      :receipt="receipt"
      :phase="phase"
      :error="submissionError"
      :cancelling="cancelling"
      @cancel="cancel"
    />
    <WorkflowCreationSidebar
      v-if="page === 'create'"
      :projects="projects"
      :configured="!runtimeUnavailable"
      @new="newProject()"
      @projects="backToProjects"
      @navigate="emit('navigate', $event)"
      @open="openProject"
      @settings="focusCreationSettings('delivery')"
    />
    <header v-if="page !== 'create' && !liveWorkspace" class="studio-topbar">
      <button class="studio-brand" @click="emit('navigate', 'home')">
        <span>✦</span>
        <div>游戏研发工作台<small>GAME DEVELOPMENT WORKSPACE</small></div>
      </button>
      <div class="topbar-actions">
        <span class="runtime-chip" :class="{ unavailable: runtimeUnavailable }">{{ runtimeStatus }}</span
        ><button @click="emit('navigate', 'knowledge')">知识库与 Skill ↗</button
        ><button @click="emit('navigate', 'home')">返回首页</button>
      </div>
    </header>
    <main class="studio-main">
      <div v-if="error && !liveWorkspace" class="error-banner" role="alert">{{ error }}</div>
      <div v-if="submissionError && page === 'projects' && !receipt" class="error-banner" role="alert">
        {{ submissionError }}
      </div>
      <WorkflowProjectLibrary
        v-show="page === 'projects'"
        :projects="projects"
        :loaded="library.projects.state.data !== null"
        :loading="library.projects.state.loading"
        :load-error="library.projects.state.error"
        :delete-error="projectDeleteError"
        :deleting-project-id="deletingProjectId"
        :failed-project-id="failedProjectId"
        @create="newProject"
        @open="openProject"
        @delete="deleteProject"
        @refresh="loadLibrary(true)"
      />
      <template v-if="page === 'create'">
        <header class="creation-topbar">
          <div>
            <span>创作空间</span>
            <i>/</i>
            <strong>新建项目</strong>
          </div>
          <span class="creation-runtime" :class="{ unavailable: runtimeUnavailable }" :title="runtimeStatus">
            <i />
            {{ runtimeLoading ? '检查执行配置…' : runtimeUnavailable ? '执行配置待完善' : '执行配置就绪' }}
          </span>
        </header>
        <form class="creation-form" @submit.prevent="submitNewTask" @invalid.capture="revealInvalidField">
          <section class="creation-hero" aria-labelledby="creation-title">
            <div class="creation-eyebrow">
              <span />
              A LITTLE IDEA. A NEW WORLD.
            </div>
            <h1 id="creation-title">
              你想做一款
              <span>怎样的游戏？</span>
            </h1>
            <p class="creation-subtitle">从一个灵感，到真正可以玩的作品。下一款游戏，由你定义。</p>
            <div class="idea-composer" :class="{ 'has-idea': brief.idea.trim() }">
              <label for="creation-idea" class="sr-only">核心想法</label>
              <textarea
                id="creation-idea"
                v-model="brief.idea"
                :required="!prepareOnly"
                maxlength="20000"
                rows="3"
                placeholder="比如，一款保留经典美术、带真实摇骰和走子动画的 LUDO…"
                @keydown.meta.enter.prevent="focusCreationSettings()"
                @keydown.ctrl.enter.prevent="focusCreationSettings()"
              />
              <div class="composer-bottom">
                <div class="composer-tools">
                  <button
                    type="button"
                    class="composer-reference"
                    aria-label="添加美术与参考资料"
                    title="添加美术与参考资料"
                    @click="focusCreationSettings('art')"
                  >
                    <StudioIcon name="plus" :size="20" />
                  </button>
                  <span class="composer-divider" />
                  <label class="composer-model">
                    <StudioIcon name="spark" :size="16" />
                    <select
                      v-model="modelProvider"
                      aria-label="项目模型来源"
                      :disabled="submitting"
                      @change="changeModelProvider"
                    >
                      <option value="api-key">服务器 API Key</option>
                      <option value="codex-login">Codex CLI（服务器登录）</option>
                    </select>
                  </label>
                  <label class="composer-model model-choice">
                    <select v-model="modelId" aria-label="项目模型" :disabled="submitting">
                      <option v-for="item in modelOptions" :key="item.id" :value="item.id">
                        {{ item.name }}
                      </option>
                    </select>
                  </label>
                </div>
                <button
                  type="button"
                  class="composer-next"
                  aria-label="完善项目配置"
                  @click="focusCreationSettings()"
                >
                  <span>完善配置</span>
                  <StudioIcon name="arrow" :size="20" />
                </button>
              </div>
              <label class="creation-autonomy" :class="{ enabled: autonomous }">
                <input
                  v-model="autonomous"
                  type="checkbox"
                  aria-label="AI 自主决策"
                  aria-describedby="creation-autonomy-description"
                  :disabled="!productionPlan || submitting"
                />
                <span>
                  <strong>AI 自主决策</strong>
                  <small id="creation-autonomy-description">
                    自行处理常规取舍，缺少必需文件或超出预算时仍会提示。
                  </small>
                </span>
                <StudioIcon :name="autonomous ? 'check' : 'spark'" :size="17" />
              </label>
            </div>
            <div class="idea-suggestions">
              <span>试试这些灵感</span>
              <button
                type="button"
                @click="
                  useIdeaPrompt('制作一款经典 LUDO，保留原版十字棋盘和贴图质感，加入真实摇骰、逐格走子和吃子动画。')
                "
              >
                <StudioIcon name="game" :size="13" />
                经典棋盘
              </button>
              <button
                type="button"
                @click="
                  useIdeaPrompt('制作一款适合手机的轻量益智游戏，规则容易理解，有循序渐进的挑战与轻快的操作反馈。')
                "
              >
                <StudioIcon name="layers" :size="13" />
                轻量益智
              </button>
              <button type="button" @click="focusCreationSettings('art')">
                <StudioIcon name="image" :size="13" />
                让美术更出彩
              </button>
            </div>
          </section>

          <WorkflowProjectImport
            :key="creationKey"
            v-model="sourceImport"
            v-model:url="sourceUrl"
            :brief="brief"
            @pending="importPending = $event"
            @request-intent="useIdeaPrompt('基于上传工程来开发，保留原工程结构和未指定修改的功能。')"
          />
          <WorkflowTemplatePicker :templates="templates" :current="exportTemplate" @apply="applyTemplate" />
          <p v-if="templateError" class="creation-inline-error" role="alert">
            {{ templateError }}
            <button type="button" @click="library.templates.load(true)">重新加载模板</button>
          </p>

          <section id="creation-settings" class="creation-settings" aria-label="制作配置">
            <div class="creation-section-heading">
              <div>
                <h2>把想法，再打磨一点</h2>
                <p>基础配置已就位，你只需要补上在意的细节。</p>
              </div>
              <span class="settings-label">
                <StudioIcon name="settings" :size="14" />
                制作配置
              </span>
            </div>
            <div class="creation-settings-card">
              <div class="creation-tabs" role="tablist" aria-label="制作配置分区">
                <button
                  v-for="item in creationTabs"
                  :id="`creation-tab-${item.id}`"
                  :key="item.id"
                  type="button"
                  role="tab"
                  :aria-selected="creationTab === item.id"
                  :tabindex="creationTab === item.id ? 0 : -1"
                  @keydown="navigateCreationTabs($event, item.id)"
                  :aria-controls="`creation-panel-${item.id}`"
                  :class="{ active: creationTab === item.id }"
                  @click="creationTab = item.id"
                >
                  <StudioIcon :name="item.icon" :size="16" />
                  {{ item.label }}
                  <span v-if="item.id === 'art' && referencePaths.length">
                    {{ referencePaths.length }}
                  </span>
                </button>
              </div>
              <div
                v-show="creationTab === 'project'"
                id="creation-panel-project"
                class="creation-tab-panel"
                role="tabpanel"
                aria-labelledby="creation-tab-project"
                data-creation-tab="project"
              >
                <div v-if="catalogLoading" class="creation-notice" role="status">正在加载品类与技术方案…</div>
                <div v-else-if="catalogError" class="creation-inline-error" role="alert">
                  {{ catalogError }}
                  <button type="button" @click="library.catalog.load(true)">重新加载</button>
                </div>
                <label class="creation-field">
                  给项目起个名字
                  <em>必填</em>
                  <input
                    v-model="brief.name"
                    aria-label="项目名称"
                    required
                    maxlength="120"
                    placeholder="一个让人记住的名字，例如：星光棋旅"
                  />
                </label>
                <div class="creation-field-row">
                  <label class="creation-field">
                    游戏品类
                    <select v-model="genreId" :disabled="!catalogReady" aria-label="品类方案" @change="chooseGenre">
                      <option v-for="item in catalog.genres" :key="item.id" :value="item.id">
                        {{ item.label }}
                      </option>
                    </select>
                  </label>
                  <label class="creation-field">
                    技术方案
                    <select
                      v-model="frameworkId"
                      :disabled="!catalogReady"
                      aria-label="技术方案"
                      @change="chooseFramework"
                    >
                      <option v-for="item in catalog.frameworks" :key="item.id" :value="item.id">
                        {{ item.label }}
                      </option>
                    </select>
                  </label>
                </div>
                <label class="creation-field scope-field">
                  这次想做到什么程度？
                  <textarea
                    v-model="brief.scope"
                    aria-label="首版范围"
                    rows="2"
                    placeholder="比如，完整核心玩法、2～4 人同屏、基础音效和存档…"
                  />
                </label>
                <details class="creation-details">
                  <summary>
                    更多项目细节
                    <StudioIcon name="chevron" :size="14" />
                  </summary>
                  <div class="creation-field-row">
                    <label class="creation-field">
                      游戏类型
                      <input v-model="brief.genre" />
                    </label>
                    <label class="creation-field">
                      目标平台
                      <input v-model="brief.platform" />
                    </label>
                    <label class="creation-field">
                      目标玩家
                      <input v-model="brief.audience" />
                    </label>
                    <label class="creation-field">
                      本次目标
                      <input v-model="brief.cycle" />
                    </label>
                  </div>
                  <label class="creation-field">
                    引擎与运行方式
                    <input v-model="brief.engine" />
                  </label>
                </details>
              </div>
              <div
                v-show="creationTab === 'art'"
                id="creation-panel-art"
                class="creation-tab-panel"
                role="tabpanel"
                aria-labelledby="creation-tab-art"
                data-creation-tab="art"
              >
                <WorkflowPlanEditor
                  v-model="productionPlan"
                  :skills="skills"
                  :image-service="runtime?.capabilities?.image_service"
                  section="art"
                />
                <div class="creation-reference-heading">
                  <StudioIcon name="image" :size="16" />
                  <span>给创意一些视觉参考</span>
                  <small>
                    {{ referencePaths.length ? `已选 ${referencePaths.length} 份资料` : '可选' }}
                  </small>
                </div>
                <details class="company-reference-picker creation-details">
                  <summary>
                    选择公司游戏参考
                    <StudioIcon name="plus" :size="15" />
                  </summary>
                  <ReferenceGameLibrary compact :selected-paths="referencePaths" @select="addGameReference" />
                </details>
                <label class="creation-field reference-paths">
                  参考资料路径（含美术参考）
                  <small>每行一条，相对工程 ref/ 目录</small>
                  <textarea
                    v-model="references"
                    rows="3"
                    placeholder="选择上方游戏后会自动填入，也可以添加已有参考文件路径。"
                  />
                </label>
                <p class="creation-service-note">
                  <i :class="{ ready: runtime?.capabilities?.image_generation }" />
                  图片生成服务{{ runtime?.capabilities?.image_generation ? '已配置' : '尚未配置' }}
                  <span>原图参考、贴图与动画要求都可以在这里说明。</span>
                </p>
              </div>
              <div
                v-show="creationTab === 'delivery'"
                id="creation-panel-delivery"
                class="creation-tab-panel"
                role="tabpanel"
                aria-labelledby="creation-tab-delivery"
                data-creation-tab="delivery"
              >
                <label class="launch-consent prepare-choice">
                  <input v-model="prepareOnly" type="checkbox" />
                  <span>仅准备工程<small>创建项目或获取原包，稍后再下达开发需求。</small></span>
                </label>
                <WorkflowExecutionOptions
                  v-if="!prepareOnly"
                  v-model="productionPlan"
                  :imported="hasSource || !!workspace.trim()"
                />
                <details class="creation-details">
                  <summary>
                    模型与运行配置
                    <StudioIcon name="chevron" :size="14" />
                  </summary>
                  <p class="creation-help">
                    当前使用 {{ providerLabel(modelProvider) }} · {{ modelId }}。可在上方创意输入区切换。
                  </p>
                  <p class="creation-help">
                    {{
                      modelProvider === 'api-key'
                        ? '直接使用服务器已配置的 API Key，你无需提供或配置自己的密钥。'
                        : 'Codex CLI 使用服务器登录身份执行。'
                    }}
                  </p>
                  <p class="creation-help">
                    {{ runtimeStatus }}
                    <button type="button" :disabled="runtimeLoading" @click="loadRuntime(true)">重新检查配置</button>
                  </p>
                  <p v-if="runtimeError || runtime?.error" class="creation-inline-error">
                    {{ runtimeError || runtime.error }}
                  </p>
                  <label class="creation-field">
                    工作目录
                    <small>留空自动分配独立目录</small>
                    <input v-model="workspace" placeholder="留空，自动分配新项目目录" />
                  </label>
                </details>
                <details class="creation-details">
                  <summary>
                    品类与技术知识
                    <span>{{ requiredKnowledge.length }} 份已预选</span>
                    <StudioIcon name="chevron" :size="14" />
                  </summary>
                  <p class="creation-help">基础资料随品类和技术方案自动加入，可继续补充。</p>
                  <div v-for="path in requiredKnowledge" :key="path" class="creation-knowledge-row">
                    <span>
                      {{ knowledgeTitle(path) }}
                      <small>{{ path }}</small>
                    </span>
                    <button type="button" @click="viewKnowledge(path)">查看</button>
                  </div>
                  <details v-if="optionalKnowledge.length" class="creation-details">
                    <summary>
                      补充资料 · 已选
                      {{ extraKnowledge.filter((path) => !requiredKnowledge.includes(path)).length }}
                      份
                    </summary>
                    <div v-for="item in optionalKnowledge" :key="item.path" class="creation-knowledge-row">
                      <label>
                        <input
                          type="checkbox"
                          :checked="extraKnowledge.includes(item.path)"
                          @change="toggleKnowledge(item.path)"
                        />
                        {{ item.title }}
                      </label>
                      <button type="button" @click="viewKnowledge(item.path)">查看</button>
                    </div>
                  </details>
                </details>
                <WorkflowPlanEditor
                  v-if="!prepareOnly"
                  v-model="productionPlan"
                  :skills="skills"
                  section="advanced"
                />
              </div>
            </div>
          </section>

          <section class="creation-launch" aria-label="确认制作需求">
            <p v-if="submissionError" class="creation-inline-error" role="alert">{{ submissionError }}</p>
            <p v-if="planError" class="creation-inline-error" role="alert">{{ planError }}</p>
            <div class="launch-action">
              <label class="launch-consent">
                <input v-model="planApproved" type="checkbox" />
                <span>
                  我已确认玩法、美术、模型和交付设置。
                  <small>{{ launchSummary }}</small>
                  <small v-if="execution?.milestones?.length">
                    共 {{ execution.milestones.length }} 个版本，按顺序开发。
                    <template v-if="execution.milestones.length > 1"
                      >中间版本 ·
                      {{ verificationLabels[execution.intermediate_verification] || '按需求判断' }}</template
                    >
                  </small>
                </span>
              </label>
              <button
                class="creation-submit"
                :disabled="
                  submitting ||
                  !catalogReady ||
                  !productionPlan ||
                  !planApproved ||
                  !!planError ||
                  !!receipt ||
                  (!prepareOnly && runtimeUnavailable)
                "
              >
                {{ receipt ? '正在提交…' : prepareOnly ? '确认并保存工程' : '确认并开始任务' }}
                <StudioIcon name="arrow" :size="18" />
              </button>
            </div>
          </section>
        </form>
        <WorkflowGameShowcase @navigate="emit('navigate', $event)" />
        <footer class="creation-footer">
          <span>
            AHA 创造
            <span>让每个想法，都有机会被玩到。</span>
          </span>
          <span>
            由 DeepAgents 驱动
            <i />
          </span>
        </footer>
      </template>
      <WorkflowRunWorkspace
        v-else-if="liveWorkspace"
        :key="project.id"
        :project="project"
        :runs="liveRuns"
        :run-id="selectedRunId"
        @select-run="selectRun"
        :busy="submitting || !!receipt"
        :error="error || submissionError"
        @back="backToProjects"
        @details="showWorkspaceDetails"
        :control-action="taskControl?.projectId === project.id ? taskControl.action : ''"
        :control-error="taskControlError"
        @task-action="controlGeneration"
        @answer="answerQuestions"
        @refresh="refreshProject()"
      >
        <template #revision>
          <WorkflowRevisionChat
            v-model="revision"
            v-model:plan="revisionPlan"
            v-model:provider="modelProvider"
            v-model:model="modelId"
            v-model:base="revisionBase"
            v-model:references="revisionReferences"
            :current-run-id="project.current_version?.run_id"
            :skills="skills"
            :models="modelOptions"
            :runs="liveRuns"
            :runtime="runtime"
            :unavailable="runtimeUnavailable"
            :busy="submitting || !!receipt || !!activeRun"
            @provider-change="changeModelProvider"
            @submit="submitRevision"
          />
        </template>
        <template #publish>
          <WorkflowPublishDialog
            v-model="publishSlug"
            :project="project"
            :publishing="publishing"
            :can-publish="canPublish"
            :blocked="publishBlocked"
            :error="publicationError"
            @open="resetPublication"
            @confirm="publishProject"
          />
        </template>
      </WorkflowRunWorkspace>
      <template v-else-if="page === 'workspace' && project">
        <div class="workspace-breadcrumb">
          <button @click="backToProjects">← 我的项目</button><span>/</span><strong>{{ project.name }}</strong>
          <button class="button" @click="showRunWorkspace">返回实时工作台</button>
        </div>
        <div class="workspace-grid">
          <div class="stage-main">
            <section v-if="projectKnowledge.length" class="panel project-knowledge" aria-label="项目引用知识">
              <div class="panel-heading">
                <h2>品类与技术知识</h2>
                <span class="muted">已选 {{ projectKnowledge.length }} 份</span>
              </div>
              <p class="panel-description">
                这些资料随项目提供。选择记录与实际读取分别保留，可在运行事件中核对读取内容和哈希。
              </p>
              <div v-for="path in projectKnowledge" :key="path" class="knowledge-row">
                <span
                  >{{ knowledgeTitle(path) }}<small>{{ path }}</small></span
                ><button class="text-button" @click="viewKnowledge(path)">查看资料</button>
              </div>
            </section>
            <section class="panel run-panel">
              <div class="panel-heading">
                <h2><span class="section-number">02</span> 运行状态与事件</h2>
                <select
                  v-if="runs.length"
                  :value="run?.id"
                  aria-label="选择任务运行记录"
                  @change="selectRun($event.target.value)"
                >
                  <option v-for="item in runs" :key="item.id" :value="item.id">
                    {{ runStep(item)?.name || item.stage }} · {{ formatTime(item.created_at) }} ·
                    {{ label(item.status) }}
                  </option>
                </select>
              </div>
              <template v-if="run">
                <div class="run-status">
                  <span class="status-tag" :class="run.status">{{ label(run.status) }}</span>
                  <code>{{ run.id }}</code>
                  <strong>已加载 {{ run.events?.length || 0 }} 条事件</strong>
                  <button
                    v-if="run.has_more_events"
                    type="button"
                    class="secondary"
                    :disabled="loadingEarlier"
                    @click="loadEarlierEvents"
                  >
                    {{ loadingEarlier ? '正在读取…' : '加载更早事件' }}
                  </button>
                  <button
                    class="text-button"
                    type="button"
                    :disabled="submitting"
                    title="重新读取最近 100 条事件的完整数据，历史事件可分批查看"
                    @click="selectRun(run.id)"
                  >
                    刷新完整事件
                  </button>
                </div>
                <p v-if="run.prompt" class="run-summary">{{ run.prompt }}</p>
                <p v-if="run.summary" class="run-summary">{{ run.summary }}</p>
                <p v-if="run.error" class="error-banner" role="alert">{{ run.error }}</p>
                <p class="run-meta">
                  {{ run.model || run.model_id || '模型未记录' }} ·
                  {{ providerLabel(run.provider || run.model_provider) }} · 更新于 {{ formatTime(run.updated_at) }}
                </p>
                <details v-if="runSkillItems.length" class="references run-skill-selection">
                  <summary>
                    本次选择 Skill · {{ runSkillItems.length
                    }}<span v-if="run.skill_selection">
                      · {{ run.skill_selection.mode === 'manual' ? '手动选择' : '自动选择' }}</span
                    >
                  </summary>
                  <p v-for="item in runSkillItems" :key="item.path">
                    <strong>{{ item.name }}</strong>
                    <span v-if="item.reason" class="skill-run-reason">{{ item.reason }}</span>
                    <code>{{ item.path }}</code>
                    <code v-if="skillSnapshotByPath[item.path]?.sha256"
                      >冻结版本 {{ skillSnapshotByPath[item.path].version || '未标记' }} · SHA-256：{{
                        skillSnapshotByPath[item.path].sha256
                      }}</code
                    >
                  </p>
                  <p
                    v-for="warning in run.skill_selection?.warnings || []"
                    :key="warning"
                    class="skill-routing-warning"
                  >
                    {{ warning }}
                  </p>
                </details>
                <details v-if="skillReads.length" class="references run-skill-reads">
                  <summary>实际 Skill 读取 · {{ skillReads.length }} 条记录</summary>
                  <p v-for="event in skillReads" :key="event.seq">
                    {{ event.data?.path
                    }}<span class="skill-run-reason"
                      >{{ event.data?.frozen ? '读取本次冻结版本' : '历史读取记录'
                      }}<template v-if="event.data?.version"> · {{ event.data.version }}</template>
                    </span>
                    <code v-if="event.data?.sha256">SHA-256：{{ event.data.sha256 }}</code>
                  </p>
                </details>
                <details v-if="runKnowledge.length" class="references">
                  <summary>本次选择知识 · {{ runKnowledge.length }} 份</summary>
                  <p v-for="path in runKnowledge" :key="path">{{ knowledgeTitle(path) }} · {{ path }}</p>
                </details>
                <details v-if="knowledgeReads.length" class="references">
                  <summary>实际知识读取 · {{ knowledgeReads.length }} 条记录</summary>
                  <p v-for="event in knowledgeReads" :key="event.seq">
                    {{ event.data?.path }}<code v-if="event.data?.sha256">SHA-256：{{ event.data.sha256 }}</code>
                  </p>
                </details>
                <div class="events" role="log" aria-label="真实执行事件">
                  <article v-for="event in run.events || []" :key="event.seq">
                    <div>
                      <time>{{ formatTime(event.time) }}</time>
                      <span>{{ event.type }}</span>
                    </div>
                    <p>{{ event.message }}</p>
                    <details v-if="event.data && Object.keys(event.data).length">
                      <summary>查看事件数据</summary>
                      <pre>{{ JSON.stringify(event.data, null, 2) }}</pre>
                    </details>
                  </article>
                  <p v-if="!run.events?.length" class="muted">等待后端写入事件…</p>
                </div>
              </template>
              <div v-else class="stage-empty">暂时没有执行记录。</div>
            </section>
            <section class="panel artifact-panel">
              <div class="panel-heading">
                <h2><span class="section-number">03</span> 实际产物与执行记录</h2>
                <span class="muted">{{ runArtifacts.length }} 个文件</span>
              </div>
              <div v-if="runArtifacts.length" class="artifact-list">
                <button
                  v-for="item in runArtifacts"
                  :key="item.id"
                  :class="{ selected: selectedArtifact?.id === item.id }"
                  @click="viewArtifact(item)"
                >
                  <span>{{ item.kind === 'image' ? '▧' : '▤' }}</span>
                  <div>
                    <strong>{{ item.name }}</strong
                    ><small>{{ item.path }}</small>
                  </div>
                  <small v-if="item.preview === true" class="preview-label">预览/未验收</small>
                  <small v-else>{{ provenanceLabel(item.provenance) }}</small>
                </button>
              </div>
              <p v-else class="stage-empty">尚未产生真实文件。工程文件和执行记录将显示在这里。</p>
              <div v-if="selectedArtifact" class="artifact-preview">
                <div class="artifact-preview-heading">
                  <strong>{{ selectedArtifact.name }}</strong>
                  <span v-if="selectedArtifact.preview === true" class="preview-label">预览/未验收</span>
                  <template v-if="selectedArtifact.url">
                    <a :href="selectedArtifact.url" target="_blank" rel="noopener noreferrer">查看</a>
                    <a :href="selectedArtifact.url" :download="selectedArtifact.name">下载</a>
                  </template>
                </div>
                <p v-if="!selectedArtifact.url" class="muted">暂无认证链接</p>
                <p v-else-if="artifactLoading" role="status">正在读取产物…</p>
                <p v-else-if="artifactError" class="error-text">{{ artifactError }}</p>
                <img
                  v-else-if="selectedArtifact.kind === 'image'"
                  :src="selectedArtifact.url"
                  :alt="selectedArtifact.name"
                />
                <div
                  v-else-if="artifactText && markdownArtifact"
                  class="artifact-markdown"
                  v-html="artifactHtml"
                ></div>
                <pre v-else-if="artifactText">{{ artifactText }}</pre>
                <p v-else class="muted">请打开文件查看完整内容。</p>
              </div>
            </section>
          </div>
          <aside class="context-sidebar">
            <section class="panel context-card">
              <div class="eyebrow">项目简报</div>
              <h3>{{ project.name }}</h3>
              <p>{{ projectBrief.genre || '游戏研发项目' }} · {{ projectBrief.platform || projectBrief['平台'] }}</p>
              <dl>
                <template v-for="[key, value] in briefEntries" :key="key">
                  <dt>{{ key }}</dt>
                  <dd>{{ value || '未填写' }}</dd>
                </template>
              </dl>
              <p v-if="typeof project.brief === 'string'" class="brief-text">{{ project.brief }}</p>
              <template v-if="productionProfile">
                <div class="context-divider"></div>
                <h4>项目方案快照</h4>
                <p>品类：{{ productionProfile.genre?.label || productionProfile.genre_id }}</p>
                <p>技术：{{ productionProfile.framework?.label || productionProfile.framework_id }}</p>
                <p v-if="productionProfile.framework?.status">验证程度：{{ productionProfile.framework.status }}</p>
                <p v-if="productionProfile.version">版本：{{ productionProfile.version }}</p>
                <code v-if="productionProfile.sha256">SHA-256：{{ productionProfile.sha256 }}</code>
              </template>
              <div class="context-divider"></div>
              <h4>工程目录</h4>
              <code>{{ project.workspace }}</code>
              <details v-if="project.references?.length" class="references">
                <summary>参考资料 · {{ project.references.length }}</summary>
                <p v-for="item in project.references" :key="item">{{ item }}</p>
              </details>
            </section>
            <section class="panel context-card">
              <h4>执行信息</h4>
              <p>框架：DeepAgents</p>
              <p>下次执行：{{ modelId }}</p>
              <p>来源：{{ providerLabel(modelProvider) }}</p>
              <p>状态：{{ runtimeStatus }}</p>
              <p class="muted">工作台只显示后端记录的状态和产物。</p>
            </section>
          </aside>
        </div>
      </template>
    </main>
    <div v-if="knowledgePreview" class="knowledge-overlay" @click.self="closeKnowledge" @keydown.esc="closeKnowledge">
      <section
        class="knowledge-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="knowledgePreview.title"
        tabindex="-1"
      >
        <div class="knowledge-dialog-heading">
          <strong>{{ knowledgePreview.title }}</strong
          ><button class="button" @click="closeKnowledge">关闭</button>
        </div>
        <p class="muted">{{ knowledgePreview.path }}</p>
        <p class="muted">这里展示知识库当前原文；具体运行采用的内容与哈希请查看该次运行事件。</p>
        <a v-if="knowledgePreview.url" :href="knowledgePreview.url" target="_blank" rel="noopener" class="text-button"
          >打开原文 ↗</a
        >
        <p v-if="knowledgeLoading" role="status">正在读取知识资料…</p>
        <p v-else-if="knowledgeError" class="error-text">{{ knowledgeError }}</p>
        <div v-else class="artifact-markdown" v-html="knowledgeHtml"></div>
      </section>
    </div>
    <div v-if="notice" class="toast" role="status">{{ notice }}</div>
  </div>
</template>

<style scoped>
/* 实时制作台独占视口，左右区域分别滚动，游戏不会随日志移动。 */
.studio-shell.live-workspace { background: #121719; min-height: 100dvh; }
.studio-shell.live-workspace > .studio-main { max-width: none; width: 100%; padding: 0; margin: 0; }
.live-workspace .toast { background: #294337; border: 1px solid #7fc7a944; color: #d2e9d9; }

/* 模型来源与连通状态分开表达，密钥配置始终保留在服务器。 */
/* 推荐理由与实际读取分开显示，避免把“已选中”误认为运行已使用。 */
.skill-routing { margin-top: 22px; padding-top: 18px; border-top: 1px solid #e0e5d9; }
.skill-routing > .muted { margin-top: 12px; }
.skill-routing-warning { font-size: 11px; line-height: 1.8; color: #8d6934; background: #faf5e9; border-left: 3px solid #d5b879; padding: 8px 10px; margin-top: 10px; overflow-wrap: anywhere; }
.skill-run-reason { display: block; margin-top: 5px; color: #809175; }
/* 技能包默认折叠，包内保留独立勾选，摘要随当前阶段的选择实时更新。 */
.company-reference-picker { border: 1px solid #dce3d3; border-radius: 7px; padding: 15px; margin: 0 0 22px; }
.company-reference-picker > summary { font-size: 12px; color: #6b7e5d; cursor: pointer; }
.company-reference-picker[open] > summary { margin-bottom: 18px; }
.knowledge-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid #edf0e7; font-size: 12px; min-width: 0; }
.knowledge-row > label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.knowledge-row small { display: block; font-size: 10px; line-height: 1.8; margin-top: 5px; color: #8e9c82; overflow-wrap: anywhere; }
.knowledge-row .text-button { flex-shrink: 0; }
.knowledge-row label { display: flex; align-items: flex-start; gap: 10px; margin: 0; font-size: 12px; font-weight: 400; }
.knowledge-row label input { width: auto; margin: 3px 0 0; flex-shrink: 0; }
.references code { display: block; margin-top: 5px; font-size: 9px; overflow-wrap: anywhere; }
.knowledge-overlay { position: fixed; inset: 0; z-index: 100; background: #17202c88; display: flex; align-items: center; justify-content: center; padding: 18px; }
.knowledge-dialog { width: min(850px, 100%); max-height: 90vh; overflow-y: auto; background: #fff; border-radius: 10px; padding: 25px; box-shadow: 0 16px 50px #0003; }
.knowledge-dialog-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; }
.knowledge-dialog-heading strong { font-size: 17px; overflow-wrap: anywhere; }
.knowledge-dialog > p,.knowledge-dialog > a { margin-top: 12px; }
.knowledge-dialog .artifact-markdown { max-height: none; }
.studio-shell { min-height: 100vh; background: #f5f6f0; color: #3e4b39; font-family: var(--font-ui, sans-serif); }
button { cursor: pointer; }
button:disabled { opacity: .46; cursor: not-allowed; }
button:focus-visible,a:focus-visible { outline: 3px solid #93ace8; outline-offset: 3px; }
.studio-topbar { height: 88px; display: flex; align-items: center; justify-content: space-between; padding: 0 4.5%; border-bottom: 1px solid #e0e4d8; background: #fbfcf8; }
.studio-brand { display: flex; align-items: center; gap: 12px; font-size: 18px; font-weight: 700; text-align: left; }
.studio-brand > span { color: #769264; font-size: 33px; }
.studio-brand small { display: block; margin-top: 5px; letter-spacing: 2px; font-size: 7px; color: #919b87; }
.topbar-actions { display: flex; align-items: center; gap: 24px; font-size: 12px; color: #849179; }
.runtime-chip { background: #e9f0e1; color: #637e4e; padding: 5px 10px; border-radius: 5px; font-size: 10px; }
.runtime-chip.unavailable { color: #a17d40; background: #fff0d6; }
.studio-main { max-width: 1440px; margin: auto; padding: 0 4.5%; }
.eyebrow { color: #8a9a7a; font-size: 10px; letter-spacing: 2px; }
.button { display: inline-flex; align-items: center; justify-content: center; background: #fafcf7; color: #668054; border: 1px solid #d9e0d0; border-radius: 6px; font-size: 12px; padding: 11px 17px; }
.workspace-breadcrumb { padding: 24px 0; display: flex; gap: 14px; align-items: center; font-size: 11px; color: #929b89; }
.workspace-breadcrumb strong { color: #5e6b53; overflow-wrap: anywhere; }
.workspace-grid { display: grid; grid-template-columns: minmax(0, 1fr) 275px; gap: 24px; align-items: start; }
.stage-main { min-width: 0; }
.panel { padding: 24px; border: 1px solid #dce2d3; border-radius: 9px; background: white; margin-bottom: 20px; }
.panel-heading { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 20px; }
.panel-heading h2 { font-size: 14px; display: flex; gap: 10px; align-items: center; }
.section-number { font: 10px monospace; background: #edf2fa; color: #7d96bd; padding: 4px; border-radius: 3px; }
.muted { font-size: 10px; color: #929f86; line-height: 1.8; }
.panel-description { font-size: 12px; line-height: 1.9; color: #8a987e; }
.status-tag { font-size: 10px; padding: 4px 8px; background: #edf1e7; color: #8a9a77; border-radius: 4px; font-weight: 500; white-space: nowrap; }
.status-tag.running,.status-tag.queued { background: #e8efff; color: #416eb9; }
.status-tag.failed,.status-tag.interrupted { background: #fff0e9; color: #b3694b; }
.status-tag.completed { background: #eaf2e0; color: #688750; }
.status-tag.awaiting_confirmation { background: #fff3db; color: #aa8648; }
.run-panel select { min-width: 0; max-width: 57%; font-size: 10px; border: 1px solid #dce3d4; padding: 6px; color: #7b8b6d; border-radius: 4px; background: #fafcf7; }
.run-status { display: flex; align-items: center; gap: 12px; font-size: 10px; }
.run-status code { overflow-wrap: anywhere; color: #a0aa94; }
.run-status strong { margin-left: auto; color: #6785ad; }
.run-summary { font-size: 12px; line-height: 1.9; white-space: pre-wrap; overflow-wrap: anywhere; }
.run-meta { color: #99a58c; font-size: 9px; margin: 12px 0 20px; }
.events { max-height: 370px; overflow: auto; border-top: 1px solid #e7ecdf; }
.events article { padding: 13px 0; border-bottom: 1px solid #edf1e6; }
.events article > div { display: flex; gap: 12px; color: #9baa8d; font-size: 9px; }
.events article > p { color: #677d56; font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 7px; line-height: 1.8; }
.events details { margin-top: 8px; font-size: 10px; color: #7b8e6b; }
.events pre { font-size: 10px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; padding: 10px; background: #f5f8f0; margin-top: 8px; }
.stage-empty { padding: 30px 8px; font-size: 12px; text-align: center; color: #a2ac98; line-height: 1.9; }
.artifact-list { display: flex; flex-direction: column; gap: 8px; }
.artifact-list > button { display: flex; gap: 12px; align-items: center; text-align: left; padding: 12px; border: 1px solid #e3e8da; border-radius: 5px; }
.artifact-list > button.selected { border-color: #8ba7d8; background: #f4f7fd; }
.artifact-list > button > span { color: #7b9a6a; font-size: 22px; }
.artifact-list strong { font-size: 12px; overflow-wrap: anywhere; }
.artifact-list small { display: block; color: #a1ac94; font-size: 9px; overflow-wrap: anywhere; margin-top: 4px; }
.artifact-list > button > small { margin-left: auto; }
.artifact-list > button > div { min-width: 0; }
.artifact-preview { border-top: 1px solid #e7ecdf; margin-top: 20px; padding-top: 18px; }
.artifact-preview-heading { display: flex; justify-content: space-between; gap: 15px; font-size: 11px; }
.artifact-preview-heading a { color: #567cbc; flex-shrink: 0; }
.artifact-preview pre { background: #f7f9f3; font-size: 11px; line-height: 1.9; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 520px; overflow: auto; padding: 18px; margin-top: 15px; }
.artifact-markdown { font-size: 12px; line-height: 1.95; max-height: 650px; overflow: auto; overflow-wrap: anywhere; margin-top: 18px; }
.artifact-markdown :deep(h1),.artifact-markdown :deep(h2),.artifact-markdown :deep(h3) { margin: 22px 0 12px; color: #546f44; }
.artifact-markdown :deep(h1) { font-size: 20px; }
.artifact-markdown :deep(h2) { font-size: 17px; }
.artifact-markdown :deep(h3) { font-size: 14px; }
.artifact-markdown :deep(p),.artifact-markdown :deep(ul),.artifact-markdown :deep(ol) { margin: 10px 0; }
.artifact-markdown :deep(ul),.artifact-markdown :deep(ol) { padding-left: 22px; }
.artifact-markdown :deep(a) { color: #426bb1; text-decoration: underline; }
.artifact-markdown :deep(.md-table-wrap) { overflow-x: auto; }
.artifact-markdown :deep(table) { border-collapse: collapse; min-width: 100%; font-size: 11px; }
.artifact-markdown :deep(th),.artifact-markdown :deep(td) { border: 1px solid #dfe6d7; padding: 8px; }
.artifact-markdown :deep(th) { background: #f1f5eb; }
.artifact-preview img { max-width: 100%; max-height: 500px; object-fit: contain; display: block; margin: 18px auto; }
.artifact-preview > p { margin-top: 15px; }
.context-sidebar { position: sticky; top: 24px; }
.context-card h3 { font-size: 17px; margin-top: 15px; overflow-wrap: anywhere; }
.context-card > p { font-size: 10px; color: #8b9a7d; line-height: 1.9; margin-top: 9px; overflow-wrap: anywhere; }
.context-card dl { margin-top: 22px; }
.context-card dt,.context-card h4 { font-size: 11px; color: #6d825b; font-weight: 600; }
.context-card dd { font-size: 11px; color: #97a28b; line-height: 1.9; margin: 7px 0 17px; overflow-wrap: anywhere; white-space: pre-wrap; }
.context-divider { height: 1px; background: #e9eddf; margin: 20px 0; }
.context-card code { display: block; font-size: 10px; color: #9ca98e; margin-top: 9px; overflow-wrap: anywhere; }
.references { margin-top: 20px; font-size: 11px; color: #7e916c; }
.references p { overflow-wrap: anywhere; font-size: 10px; line-height: 1.8; margin-top: 10px; }
.brief-text { white-space: pre-wrap; }
.error-banner { padding: 13px 16px; border-radius: 6px; font-size: 12px; line-height: 1.8; margin: 16px 0; overflow-wrap: anywhere; }
.error-banner { background: #fff0e7; color: #a45f3f; border: 1px solid #f0d8ca; }
.error-banner button { text-decoration: underline; margin-left: 15px; font-size: 11px; }
.error-text { color: #af6848; font-size: 12px; line-height: 1.8; }
.toast { position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%); padding: 12px 22px; max-width: 90vw; background: #2d4250; color: white; font-size: 12px; border-radius: 7px; z-index: 50; box-shadow: 0 8px 25px #0002; }
@media(max-width:1100px) {
  .workspace-grid { grid-template-columns: minmax(0,1fr) 240px; gap: 18px; }
  .panel { padding: 20px; }
}
@media(max-width:800px) {
  .workspace-grid { grid-template-columns: 1fr; }
  .context-sidebar { position: static; display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .topbar-actions { gap: 15px; font-size: 10px; }
}
@media(max-width:550px) {
  .studio-main { padding: 0 16px; }
  .studio-topbar { padding: 0 16px; height: 75px; }
  .studio-brand { font-size: 14px; gap: 8px; }
  .studio-brand > span { font-size: 26px; }
  .studio-brand small { font-size: 5px; letter-spacing: 1px; }
  .topbar-actions { gap: 12px; }
  .topbar-actions > .runtime-chip,.topbar-actions > button:first-of-type { display: none; }
  .workspace-breadcrumb { font-size: 10px; gap: 10px; }
  .eyebrow { font-size: 9px; letter-spacing: 1px; }
  .context-sidebar { display: block; }
  .panel { padding: 19px 15px; }
  .panel-heading { gap: 7px; flex-wrap: wrap; }
  .panel-heading h2 { font-size: 13px; }
  .run-panel select { max-width: 100%; }
  .run-status { flex-wrap: wrap; }
  .run-status code { font-size: 9px; }
  .artifact-list > button { padding: 10px; }
  .error-banner { font-size: 11px; }
}
.artifact-panel .preview-label { color: #80581b; font-weight: 600; }
.artifact-preview-heading { align-items: baseline; flex-wrap: wrap; justify-content: flex-start; }
.artifact-preview-heading strong { overflow-wrap: anywhere; margin-right: auto; }
</style>
