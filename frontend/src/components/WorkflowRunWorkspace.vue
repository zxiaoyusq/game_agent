<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { pipelineCheckpointRun, statusLabels, verificationLabels, workflowSteps } from '../data/gameWorkflow.js'
import { activityDetails, currentActivity, elapsedTime } from '../utils/workflowActivity.js'
import StudioIcon from './StudioIcon.vue'
import WorkflowActivityFeed from './WorkflowActivityFeed.vue'
import WorkflowMilestones from './WorkflowMilestones.vue'
import WorkflowLivePreview from './WorkflowLivePreview.vue'
import WorkflowHumanInput from './WorkflowHumanInput.vue'
import WorkflowRevisionChat from './WorkflowRevisionChat.vue'
import WorkflowTaskControls from './WorkflowTaskControls.vue'

const props = defineProps({
  project: Object,
  runs: { type: Array, default: () => [] },
  standalone: Boolean,
  hasStandaloneHistory: Boolean,
  busy: Boolean,
  error: String,
  controlAction: String,
  controlError: String,
})
const emit = defineEmits([
  'back',
  'details',
  'workflow',
  'standalone',
  'start',
  'task-action',
  'answer',
  'refresh',
])
const stageFilter = ref('')
const approved = ref(false)
const now = ref(Date.now())
const monotonicNow = ref(performance.now())
const revisionMessages = ref([])
const selectedRunId = ref('')
const selectedArtifactRunId = ref('')
const pipeline = computed(() => props.standalone ? null : props.project.pipeline)
const orderedRuns = computed(() =>
  [...props.runs].sort((a, b) => b.created_at.localeCompare(a.created_at)),
)
const activeRun = computed(
  () =>
    (props.standalone && orderedRuns.value.find(run => run.id === selectedRunId.value)) ||
    orderedRuns.value.find((run) => run.id === pipeline.value?.run_id) ||
    orderedRuns.value.find((run) =>
      ['running', 'queued', 'awaiting_input'].includes(run.status),
    ) ||
    orderedRuns.value[0],
)
// 测试阶段仍能查看本次编码的快照；独立副本只展示所选运行，不能串到其他历史任务。
const versionRun = computed(() => {
  if (props.standalone || activeRun.value?.milestones?.length) return activeRun.value
  const codeId = props.project.stages?.find(stage => stage.id === 'code')?.run_id
  return props.runs.find(run => run.id === codeId)
})
const verification = computed(() => verificationLabels[activeRun.value?.verification])
const unverified = computed(() => ['basic', 'none'].includes(activeRun.value?.verification))
// 独立任务在各自的工程副本里交付；历史运行的游戏、产物与左侧记录使用同一个运行 ID。
const previewRoot = computed(() => {
  if (!props.standalone) return `/api/workflow/projects/${encodeURIComponent(props.project.id)}/preview/`
  return activeRun.value ? `/api/workflow/runs/${encodeURIComponent(activeRun.value.id)}/preview/` : ''
})
const preview = computed(() => {
  const source = props.standalone ? activeRun.value?.preview : props.project.preview
  if (source?.status !== 'ready') return source
  // 同源入口也必须属于当前项目或运行，避免历史副本串版。
  try {
    const url = new URL(source.url, window.location.origin)
    if (previewRoot.value && url.origin === window.location.origin && !url.username && !url.password
        && url.pathname.startsWith(previewRoot.value)) return source
  } catch { /* 缺失或无效的入口同样不可试玩。 */ }
  return { status: 'unavailable', reason: '本次试玩地址无效，请刷新后重试。' }
})
const runHasGame = computed(() => props.standalone && preview.value?.status === 'ready')
const narrowLayout = window.matchMedia('(max-width: 700px)')
const narrow = ref(narrowLayout.matches)
// 首次打开可玩的独立运行就展示游戏，报告任务默认展示产物；轮询不覆盖用户主动选择的页签。
const mobileActivity = ref(null)
const selectedOutput = ref('')
const outputView = computed(() => selectedOutput.value || (props.standalone && !runHasGame.value ? 'artifacts' : 'preview'))
const activeView = computed(() => {
  const mobileDefaultActivity = !runHasGame.value && !(props.standalone && activeRun.value?.status === 'completed')
  return narrow.value && (mobileActivity.value ?? mobileDefaultActivity) ? 'activity' : outputView.value
})
const viewTabs = computed(() => [
  ...(narrow.value ? [{ id: 'activity', label: props.standalone ? '执行记录' : '制作进展', icon: 'activity' }] : []),
  { id: 'preview', label: '游戏预览', icon: 'game' },
  { id: 'artifacts', label: '任务产物', icon: 'file' },
])
const openedPreviewRoot = ref(null)

// 同一次运行切换页签保留试玩进度；更换副本即销毁旧 iframe 和待返回的入口检查。
watch([previewRoot, activeView], ([root, view]) => {
  if (view === 'preview') openedPreviewRoot.value = root
}, { immediate: true })

function selectView(view) {
  mobileActivity.value = view === 'activity'
  if (!mobileActivity.value) selectedOutput.value = view
}
function selectStandaloneRun(id) {
  if (id === activeRun.value?.id) return
  // 新选中的运行按自己的交付决定默认页签，原运行的手动选择只在原副本内保留。
  selectedRunId.value = id
  selectedOutput.value = ''
  mobileActivity.value = null
}
function navigateViewTabs(event, index) {
  const count = viewTabs.value.length
  const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 }[event.key]
  if (next === undefined) return
  event.preventDefault()
  selectView(viewTabs.value[next].id)
  event.currentTarget.parentElement.children[next]?.focus()
}
function syncLayout(event) {
  narrow.value = event.matches
}

let clock
onMounted(() => {
  narrowLayout.addEventListener('change', syncLayout)
  clock = setInterval(() => {
    now.value = Date.now()
    monotonicNow.value = performance.now()
  }, 1000)
})
onBeforeUnmount(() => {
  narrowLayout.removeEventListener('change', syncLayout)
  clearInterval(clock)
})
const status = computed(
  () => pipeline.value?.status || activeRun.value?.status || 'pending',
)
const isRunning = computed(() => ['running', 'queued'].includes(status.value))
// 旧阶段的历史运行可能已被替换，只有当前阶段引用的任务才允许继续。
const resumable = computed(() => props.standalone
  ? !!activeRun.value
  : !!pipeline.value || props.project.stages?.some(stage => stage.run_id === activeRun.value?.id))
const artifactRun = computed(() => (
  !props.standalone && orderedRuns.value.find(run => run.id === selectedArtifactRunId.value)
) || activeRun.value)
// 将当前运行的两个交付包和对照报告排在素材前面，保留其他附件的原始顺序。
const packageLabels = new Map([
  ['releases/game-h5.zip', 'H5 运行包'],
  ['releases/modified-project.zip', '完整工程'],
  ['releases/package-report.json', '包体报告'],
  ['releases/delivery.json', '交付校验'],
])
const artifacts = computed(() => {
  const items = artifactRun.value?.artifacts || []
  const order = [...packageLabels.keys()]
  const rank = item => packageLabels.has(item.path) ? order.indexOf(item.path) : order.length
  return [...items].sort((a, b) => rank(a) - rank(b))
})
function artifactTitle(item) {
  if (!packageLabels.has(item.path)) return item.name
  const preview = item.path === 'releases/game-h5.zip' && artifactRun.value?.stage === 'art'
  const label = preview ? '美术预览包（未完整验收）' : packageLabels.get(item.path)
  const size = item.name.endsWith('.zip') && Number.isFinite(item.size) ? ` · ${(item.size / 1e6).toFixed(2)} MB` : ''
  return `${label}${size} · ${item.name}`
}
function stageName(id) {
  return workflowSteps.find(step => step.id === id)?.name || id
}
function showRunDetails(_stageId, runId) {
  // 产物按运行 ID 打开，正式流程仍控制当前执行阶段。
  if (props.standalone) {
    selectStandaloneRun(runId)
  } else {
    selectedArtifactRunId.value = runId
  }
  selectView('artifacts')
}
const taskMetrics = computed(() => {
  if (props.standalone) return activeRun.value?.metrics
  return pipeline.value ? pipeline.value.metrics : props.project.metrics || activeRun.value?.metrics
})
const snapshotAt = ref(performance.now())
const tokenFormat = new Intl.NumberFormat('zh-CN')
watch(taskMetrics, () => { snapshotAt.value = performance.now() }, { flush: 'sync' })

// 服务端累计所有已执行区间。浏览器只补本次同步后的运行秒数，不依赖本机墙钟。
const taskElapsed = computed(() => {
  const metrics = taskMetrics.value
  if (!Number.isFinite(metrics?.elapsed_seconds)) return '—'
  const live = metrics.running && status.value === 'running' && !props.error
  const sinceSnapshot = live ? Math.max(0, monotonicNow.value - snapshotAt.value) : 0
  return elapsedTime(0, metrics.elapsed_seconds * 1000 + sinceSnapshot)
})
const measuredTokens = computed(() => Number.isFinite(taskMetrics.value?.total_tokens)
  ? tokenFormat.format(taskMetrics.value.total_tokens) : '—')
const partialTokens = computed(() => measuredTokens.value !== '—' && taskMetrics.value?.usage_complete === false)
const tokenHint = computed(() => {
  if (measuredTokens.value === '—') return '尚无可用的 Token 用量回执'
  return partialTokens.value ? '部分调用缺少用量回执，当前展示已记录的 Token' : '上游回传的输入与输出 Token 合计'
})
const statusLabel = computed(() => status.value === 'cancelled' ? '已停止' : statusLabels[status.value] || status.value)
const activity = computed(() => currentActivity(activeRun.value))
const activityDetail = computed(() => activityDetails(activeRun.value, now.value))
const duration = computed(() => {
  const run = activeRun.value
  // 发布重试也会追加运行日志；已完成阶段的耗时应截止于确认，不能累加等待发布的时间。
  const finishedAt = run?.status === 'completed'
    ? [...(run.events || [])].reverse().find((event) => event.type === 'confirmed')?.time
    : null
  return elapsedTime(run?.created_at, isRunning.value ? now.value : finishedAt || run?.updated_at)
})
const brief = computed(() =>
  typeof props.project.brief === 'string'
    ? props.project.brief
    : props.project.brief?.idea || props.project.brief?.scope || '',
)
// 独立运行各有检查点。回答、恢复和右侧产物都指向用户当前选中的副本。
const pendingRun = computed(() => props.standalone
  ? (activeRun.value?.status === 'awaiting_input' ? activeRun.value : null)
  : props.runs.find(run => run.status === 'awaiting_input'))
const stageStatus = (id) =>
  props.project.stages?.find((stage) => stage.id === id)?.status || 'pending'
</script>

<template>
  <section class="run-workspace" :aria-label="standalone ? '独立任务工作台' : '游戏实时制作工作台'">
    <header class="run-topbar">
      <button
        class="run-back"
        aria-label="返回我的项目"
        title="返回我的项目"
        @click="emit('back')"
      >
        <StudioIcon name="back" :size="19" />
      </button>
      <div class="run-project-title">
        <span>
          AHA
          <b>创造</b>
          <i>/</i>
        </span>
        <h1 :title="project.name">{{ project.name }}</h1>
      </div>
      <dl class="run-task-metrics" aria-label="任务统计">
        <div title="累计实际执行时间。等待补充与停止期间暂停计时。">
          <dt>实际耗时</dt>
          <dd>{{ taskElapsed }} <small v-if="taskElapsed !== '—' && taskMetrics?.elapsed_complete === false">已记录</small></dd>
        </div>
        <div :title="tokenHint">
          <dt>总 Token</dt>
          <dd>{{ measuredTokens }} <small v-if="partialTokens">已记录</small></dd>
        </div>
      </dl>
      <span class="run-global-status" :class="status">
        <i />
        {{ statusLabel }}
      </span>
      <button v-if="standalone && !project.production_plan?.standalone_code" class="run-details-button" aria-label="打开项目工作台" :disabled="busy" @click="emit('workflow')">
        <StudioIcon name="layers" :size="15" />
        <span>项目工作台</span>
      </button>
      <button v-else-if="!standalone" class="run-details-button" aria-label="项目详情" @click="emit('details')">
        <StudioIcon name="layers" :size="15" />
        <span>项目详情</span>
      </button>
      <button v-if="!standalone && hasStandaloneHistory" class="run-details-button" aria-label="查看独立任务" :disabled="busy" @click="emit('standalone')">
        <StudioIcon name="code" :size="15" />
        <span>独立任务</span>
      </button>
      <!-- 独立任务只有自己的运行副本，不能通过它发布项目主工程。 -->
      <slot v-if="!standalone" name="publish" />
    </header>
    <div class="run-columns">
      <div class="run-view-tabs" role="tablist" aria-label="工作台视图">
        <button
          v-for="(tab, index) in viewTabs"
          :id="`run-view-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeView === tab.id"
          :aria-controls="`run-${tab.id}-panel`"
          :tabindex="activeView === tab.id ? 0 : -1"
          @click="selectView(tab.id)"
          @keydown="navigateViewTabs($event, index)"
        >
          <StudioIcon :name="tab.icon" :size="16" />
          {{ tab.label }}
        </button>
      </div>
      <section
        v-show="!narrow || activeView === 'activity'"
        id="run-activity-panel"
        class="run-activity-panel"
        :role="narrow ? 'tabpanel' : undefined"
        :aria-labelledby="narrow ? 'run-view-activity' : undefined"
        :aria-label="standalone ? '执行记录' : '制作进展'"
      >
        <header class="activity-panel-title">
          <div>
            <StudioIcon name="spark" :size="17" />
            <strong>{{ standalone ? '独立任务 · 执行记录' : '和 Agent 一起，把游戏做出来' }}</strong>
          </div>
          <span>{{ project.production_plan?.autonomous ? 'AI 自主决策 · 自动同步' : '每 2 秒同步' }}</span>
        </header>
        <label v-if="standalone && orderedRuns.length > 1" class="run-choice">
          当前独立运行
          <select :value="activeRun?.id" :disabled="busy" @change="selectStandaloneRun($event.target.value)">
            <option v-for="item in orderedRuns" :key="item.id" :value="item.id">
              {{ item.id.slice(0, 8) }} · {{ item.model || item.model_id }} · {{ statusLabels[item.status] || item.status }}
            </option>
          </select>
        </label>
        <nav v-if="!standalone" class="run-stage-strip" aria-label="制作阶段筛选">
          <button
            v-for="(step, index) in workflowSteps"
            :key="step.id"
            :class="[
              stageStatus(step.id),
              { selected: stageFilter === step.id },
            ]"
            :aria-pressed="stageFilter === step.id"
            @click="stageFilter = stageFilter === step.id ? '' : step.id"
          >
            <span>
              <StudioIcon
                v-if="stageStatus(step.id) === 'completed'"
                name="check"
                :size="12"
              />
              <template v-else>
                {{ String(index + 1).padStart(2, '0') }}
              </template>
            </span>
            <strong>{{ step.name }}</strong>
            <small>{{ statusLabels[stageStatus(step.id)] }}</small>
          </button>
        </nav>
        <div
          class="current-activity"
          :class="{ working: isRunning, waiting: status === 'awaiting_input' }"
          role="status"
        >
          <span class="activity-indicator">
            <StudioIcon
              :name="
                status === 'completed'
                  ? 'check'
                  : status === 'awaiting_input'
                    ? 'pause'
                    : 'spark'
              "
              :size="15"
            />
          </span>
          <div>
            <strong>
              {{
                (status === 'cancelled' ? '生成任务已停止，可以稍后继续' : activity) ||
                (status === 'completed'
                  ? (unverified || (standalone && !runHasGame) ? '任务已完成，可查看产物' : '制作已完成，可以试玩游戏')
                  : statusLabel || '等待开始制作')
              }}
            </strong>
            <small v-if="verification" :class="{ unverified }">{{ activeRun.milestones?.length ? '本版验收' : '验收方式' }} · {{ verification }}</small>
            <small v-if="activityDetail">{{ activityDetail }}</small>
            <small v-else-if="activeRun || !standalone">
              {{ activeRun ? `本阶段历时 ${duration}` : '四阶段自动衔接' }}
            </small>
          </div>
          <button v-if="stageFilter" @click="stageFilter = ''">看全部</button>
        </div>
        <WorkflowMilestones v-if="versionRun?.milestones?.length" :key="versionRun.id" :run="versionRun" />
        <div
          v-if="error || (pipeline?.error && status !== 'cancelled')"
          class="workspace-sync-error"
          role="alert"
        >
          {{ error || pipeline.error }}
          <button v-if="error" @click="emit('refresh')">重新同步</button>
        </div>
        <WorkflowActivityFeed
          :runs="runs"
          :active-id="activeRun?.id"
          :brief="brief"
          :stage="stageFilter"
          :revision-messages="revisionMessages"
          @details="showRunDetails"
        />
        <div class="run-interaction">
          <div v-if="pendingRun || pipeline?.status === 'draft'" class="run-action-context">
            <WorkflowHumanInput
              v-if="pendingRun"
              compact
              :run="pendingRun"
              :busy="busy"
              @answer="emit('answer', pendingRun.id, $event)"
            />
            <p v-else-if="project.source_import?.engine_profile?.requires_editor_build">源工程已保存。通过 MCP 指定项目 {{ project.id }} 即可单独做美术或原型分析；全流程需要可用的 Web 构建。</p>
            <div v-else-if="pipeline?.status === 'draft'" class="run-start-choice">
              <label>
                <input v-model="approved" type="checkbox" />
                确认需求与美术配置，开始制作
              </label>
              <button
                class="run-primary"
                :disabled="!approved || busy"
                @click="emit('start')"
              >
                开始全流程
                <StudioIcon name="arrow" :size="15" />
              </button>
            </div>
          </div>
          <WorkflowRevisionChat :project-id="project.id" @messages="revisionMessages = $event" />
          <WorkflowTaskControls
            :status="status" :resumable="resumable" :busy="busy"
            :run="pipeline ? pipelineCheckpointRun(project, runs) : activeRun"
            :action="controlAction" :error="controlError"
            @action="(action, model) => emit('task-action', { action, runId: pipeline ? null : activeRun?.id, model })"
          />
          <div class="run-control-bar">
            <span>
              <i :class="{ ready: !error }" />
              {{ error ? '同步暂时中断' : '进度已同步' }}
            </span>
            <div>
              <button
                v-if="!pipeline && !standalone"
                @click="emit('details', activeRun?.stage)"
              >
                阶段设置与确认
                <StudioIcon name="arrow" :size="12" />
              </button>
            </div>
          </div>
        </div>
      </section>
      <section
        v-show="activeView === 'preview'"
        id="run-preview-panel"
        class="run-output-panel"
        role="tabpanel"
        aria-labelledby="run-view-preview"
      >
        <WorkflowLivePreview
          v-if="openedPreviewRoot === previewRoot"
          :key="previewRoot"
          :preview="preview"
          :standalone-run="standalone ? activeRun : null"
          :name="project.name"
          :publication="standalone ? null : project.publication"
          @artifacts="selectView('artifacts')"
        />
      </section>
      <section
        v-show="activeView === 'artifacts'"
        id="run-artifacts-panel"
        class="run-output-panel run-artifacts"
        role="tabpanel"
        aria-labelledby="run-view-artifacts"
      >
        <header v-if="artifactRun" class="artifact-toolbar">
          <span>{{ stageName(artifactRun.stage) }} · {{ artifacts.length }} 份</span>
          <span v-if="standalone && unverified" class="unverified">{{ verification }}</span>
          <select v-if="!standalone && orderedRuns.length > 1" aria-label="选择查看产物的运行"
                  :value="artifactRun.id" @change="selectedArtifactRunId = $event.target.value">
            <option v-for="item in orderedRuns" :key="item.id" :value="item.id">
              {{ stageName(item.stage) }} · {{ item.id.slice(0, 8) }} · {{ statusLabels[item.status] || item.status }}
            </option>
          </select>
        </header>
        <ul v-if="artifacts.length">
          <li v-for="item in artifacts" :key="item.id">
            <span>{{ artifactTitle(item) }}</span>
            <a v-if="item.url" :href="item.url" :download="item.name" :aria-label="`下载 ${item.name}`">
              <StudioIcon name="download" :size="14" /> 下载
            </a>
          </li>
        </ul>
        <p v-else>这次运行暂无产物。</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.run-choice { display: flex; align-items: center; gap: 8px; padding: 5px 12px; font-size: 12px; }
.run-choice select { flex: 1; min-width: 0; padding: 4px; font: inherit; }
.run-workspace {
  height: 100dvh;
  min-height: 450px;
  display: flex;
  flex-direction: column;
  background: #121719;
  color: #c2ceca;
  font-size: 13px;
  color-scheme: dark;
  --bg-primary: #121719;
  --bg-secondary: #1d2827;
}
.run-workspace :deep(button),
.run-workspace :deep(a),
.run-workspace :deep(summary) {
  -webkit-tap-highlight-color: transparent;
}
.run-workspace :deep(:is(button, a, summary, input, textarea):focus-visible) {
  outline: 2px solid #70ceb4;
  outline-offset: 3px;
}
.run-workspace :deep(button:disabled) {
  opacity: 0.4;
  cursor: not-allowed;
}
.run-topbar {
  height: 64px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 24px 0 19px;
  border-bottom: 1px solid #ffffff0c;
  background: #171b1e;
}
.run-back {
  display: flex;
  color: #8caaa0;
  padding: 8px;
  border: 1px solid #ffffff0a;
  border-radius: 8px;
}
.run-project-title {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 15px;
  min-width: 0;
}
.run-project-title > span {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 17px;
  color: #6bd4ba;
  font-weight: 650;
  white-space: nowrap;
}
.run-project-title b {
  font-size: 12px;
  color: #a7bab2;
  font-weight: 400;
}
.run-project-title i {
  font-size: 15px;
  color: #3d514b;
  font-style: normal;
  margin: 0 7px;
  font-weight: 400;
}
.run-project-title h1 {
  font-size: 14px;
  font-weight: 500;
  color: #cbd7d3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.run-task-metrics {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
  margin-left: auto;
}
.run-task-metrics > div {
  display: flex;
  align-items: baseline;
  gap: 5px;
  white-space: nowrap;
}
.run-task-metrics dt { color: #90a9a1; font-size: 11px; }
.run-task-metrics dd { color: #d4e3dd; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.run-task-metrics small { color: #a49475; font-size: 10px; font-weight: 400; }
.run-global-status {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  color: #97aaa2;
  white-space: nowrap;
}
.run-global-status i {
  width: 5px;
  height: 5px;
  background: #87a392;
  border-radius: 50%;
}
.run-global-status.running {
  color: #8bd0b9;
}
.run-global-status.running i {
  background: #72d0ae;
}
.run-global-status.awaiting_input {
  color: #d4ba87;
}
.run-global-status.awaiting_input i {
  background: #c4a66f;
}
.run-global-status.failed {
  color: #d19a89;
}
.run-details-button {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  color: #8daba0;
  font-size: 11px;
  padding: 7px 10px;
  border: 1px solid #ffffff0b;
  border-radius: 6px;
}
.run-columns {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(410px, 43%) minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
}
.run-activity-panel {
  grid-area: 1 / 1 / span 2;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  border-right: 1px solid #ffffff10;
  background: #121719;
}
.run-view-tabs {
  grid-area: 1 / 2;
  display: flex;
  align-items: stretch;
  gap: 18px;
  min-height: 51px;
  padding: 0 22px;
  border-bottom: 1px solid #ffffff10;
  background: #171c21;
}
.run-view-tabs button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 6px;
  border-bottom: 2px solid transparent;
  color: #97aaa9;
  font-size: 13px;
  white-space: nowrap;
}
.run-view-tabs button[aria-selected='true'] {
  color: #c5e7dc;
  border-bottom-color: #75c19e;
}
.run-view-tabs button:focus-visible { outline-offset: -3px; }
.run-output-panel {
  grid-area: 2 / 2;
  min-width: 0;
  min-height: 0;
}
.run-artifacts { display: flex; flex-direction: column; background: #151d21; }
.artifact-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 22px; border-bottom: 1px solid #ffffff0b; color: #92a8a1; }
.artifact-toolbar select { max-width: 100%; min-width: 0; border: 1px solid #33433f; border-radius: 5px; padding: 5px; background: #1d2827; color: inherit; font: inherit; }
.run-artifacts > ul { min-height: 0; overflow-y: auto; padding: 12px 20px; }
.run-artifacts > p { padding: 22px 25px; color: #92a8a1; }
.run-artifacts li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 2px; border-bottom: 1px solid #ffffff12; overflow-wrap: anywhere; }
.run-artifacts li a { flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px; color: #8bcdb6; }
.activity-panel-title {
  height: 61px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 25px;
  border-bottom: 1px solid #ffffff07;
}
.activity-panel-title > div {
  display: flex;
  align-items: center;
  gap: 9px;
  color: #8eb3a5;
}
.activity-panel-title strong {
  font-size: 12px;
  font-weight: 500;
  color: #b7cdc3;
}
.activity-panel-title > span {
  color: #627d71;
  font-size: 9px;
}
.run-stage-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 19px 25px 15px;
  gap: 9px;
  flex-shrink: 0;
}
.run-stage-strip button {
  text-align: left;
  border-bottom: 2px solid #ffffff09;
  padding: 0 0 12px;
  color: #647c71;
}
.run-stage-strip button > span {
  display: flex;
  align-items: center;
  justify-content: center;
  font: 9px monospace;
  width: 20px;
  height: 20px;
  border: 1px solid #ffffff0d;
  background: #ffffff03;
  border-radius: 6px;
  margin-bottom: 9px;
}
.run-stage-strip strong {
  display: block;
  font-size: 11px;
  font-weight: 500;
  color: #93aaa0;
  white-space: nowrap;
}
.run-stage-strip small {
  display: block;
  font-size: 9px;
  margin-top: 4px;
}
.run-stage-strip button.completed > span {
  background: #36735422;
  color: #74b795;
  border-color: #6eab7833;
}
.run-stage-strip button.running,
.run-stage-strip button.selected,
.run-stage-strip button.awaiting_input {
  border-bottom-color: #68c7a5;
}
.run-stage-strip button.running strong,
.run-stage-strip button.selected strong {
  color: #a0d7bd;
}
.run-stage-strip button.awaiting_input strong {
  color: #d5bf8e;
}
.current-activity {
  display: flex;
  align-items: center;
  gap: 11px;
  flex-shrink: 0;
  margin: 0 25px 5px;
  padding: 12px 13px;
  border: 1px solid #ffffff09;
  background: #1c272344;
  border-radius: 9px;
}
.activity-indicator {
  display: flex;
  color: #80af99;
}
.current-activity strong {
  display: block;
  color: #a6c7b7;
  font-size: 11px;
  font-weight: 500;
}
.current-activity small {
  display: block;
  font-size: 9px;
  color: #687f72;
  margin-top: 3px;
}
.current-activity small.unverified, .artifact-toolbar .unverified { color: #e4bc86; }
.current-activity button {
  font-size: 10px;
  color: #85bda4;
  margin-left: auto;
  white-space: nowrap;
}
.current-activity.working .activity-indicator {
  animation: activity-pulse 2s ease-in-out infinite;
}
.current-activity.waiting {
  border-color: #bfa46f2e;
  background: #433a201c;
}
.current-activity.waiting strong,
.current-activity.waiting .activity-indicator {
  color: #c9b487;
}
.workspace-sync-error {
  font-size: 11px;
  color: #e0b4a0;
  background: #4b30273d;
  padding: 10px 25px;
  line-height: 1.7;
  max-height: 110px;
  overflow: auto;
}
.workspace-sync-error button {
  color: #efc8ae;
  text-decoration: underline;
  margin-left: 10px;
}
.run-interaction {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  border-top: 1px solid #ffffff0a;
  padding: 17px 23px 12px;
  background: #171e1e;
  max-height: 60%;
}
.run-action-context {
  min-height: 0;
  overflow-y: auto;
  margin-bottom: 14px;
}
.run-interaction :deep(.revision-composer) {
  flex-shrink: 0;
}
.run-control-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 13px;
  font-size: 9px;
  color: #6b8777;
}
.run-control-bar > span,
.run-control-bar > div,
.run-control-bar button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.run-control-bar > div {
  gap: 12px;
}
.run-control-bar i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #bd926d;
}
.run-control-bar i.ready {
  background: #609e7e;
}
.run-control-bar button {
  font-size: 10px;
  color: #a1b0a3;
}
.run-start-choice {
  display: flex;
  align-items: center;
  gap: 13px;
  font-size: 11px;
  flex-wrap: wrap;
}
.run-start-choice label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.run-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  background: #6ac6a5;
  color: #133526;
  border-radius: 7px;
  font-size: 11px;
}
.run-start-choice input {
  accent-color: #71c5a5;
}
.run-interaction :deep(.human-input) {
  padding: 16px;
  background: #30332355;
  border: 1px solid #b5a56c3d;
  border-radius: 10px;
}
.run-interaction :deep(.human-input h3) {
  font-size: 13px;
  color: #ddce9c;
  font-weight: 500;
}
.run-interaction :deep(.human-input p) {
  font-size: 11px;
  color: #a6a78b;
  margin: 8px 0;
}
.run-interaction :deep(.human-input legend) {
  font-size: 12px;
  color: #ddd8bd;
}
.run-interaction :deep(.human-input textarea) {
  background: #151d1b;
  color: #c9d8c7;
  border: 1px solid #566348;
  border-radius: 7px;
  font-size: 13px;
}
.run-interaction :deep(.answer-options button) {
  background: #2d3d2e;
  color: #c2cfaa;
  border-color: #5b69463b;
  border-radius: 6px;
  font-size: 11px;
}
.run-interaction :deep(.human-input .button.primary) {
  position: sticky;
  bottom: 0;
  background: #81bd9c;
  color: #172e1c;
  border: 0;
  border-radius: 6px;
  padding: 9px 13px;
  font-size: 12px;
}
.run-interaction :deep(.human-context) { margin: 8px 0 12px; color: #b3b397; font-size: 11px; }
.run-interaction :deep(.human-context summary) { cursor: pointer; }
@keyframes activity-pulse {
  50% {
    opacity: 0.3;
  }
}
@media (min-width: 1800px) {
  .run-columns {
    grid-template-columns: minmax(500px, 39%) minmax(0, 1fr);
  }
}
@media (max-width: 1100px) {
  .run-columns {
    grid-template-columns: minmax(350px, 45%) minmax(0, 1fr);
  }
  .activity-panel-title,
  .run-stage-strip {
    padding-inline: 18px;
  }
  .current-activity {
    margin-inline: 18px;
  }
  .run-interaction {
    padding-inline: 17px;
  }
  .activity-panel-title > span {
    display: none;
  }
}
@media (max-width: 700px) {
  .run-workspace {
    min-height: 360px;
  }
  .run-topbar {
    height: auto;
    flex-wrap: wrap;
    padding: 8px 13px;
    gap: 6px 10px;
  }
  .run-project-title > span {
    display: none;
  }
  .run-project-title h1 {
    font-size: 13px;
  }
  .run-details-button {
    padding: 7px;
  }
  .run-details-button > span {
    display: none;
  }
  .run-global-status {
    font-size: 10px;
  }
  .run-task-metrics {
    width: 100%;
    order: 1;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 3px 12px;
    padding-top: 5px;
    border-top: 1px solid #ffffff0b;
  }
  .run-columns {
    grid-template-columns: minmax(0, 1fr);
  }
  .run-activity-panel,
  .run-output-panel {
    grid-area: 2 / 1;
  }
  .run-view-tabs {
    grid-area: 1 / 1;
    gap: 0;
    min-height: 43px;
    padding: 0 8px;
  }
  .run-view-tabs button { flex: 1; gap: 4px; padding: 0 3px; font-size: 12px; }
  .artifact-toolbar { padding-inline: 14px; }
  .run-artifacts > ul { padding-inline: 14px; }
  .activity-panel-title {
    height: 42px;
  }
  .run-stage-strip {
    padding-top: 12px;
    padding-bottom: 10px;
  }
  .run-stage-strip button > span {
    margin-bottom: 5px;
  }
  .run-stage-strip button {
    padding-bottom: 9px;
  }
  .run-stage-strip small {
    font-size: 9px;
  }
  .current-activity {
    padding-block: 8px;
  }
  .run-interaction {
    max-height: 60%;
    padding-top: 12px;
  }
  .run-interaction :deep(.human-input textarea) {
    font-size: 16px;
  }
}
@media (max-width: 500px) {
  .run-global-status { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .current-activity.working .activity-indicator {
    animation: none;
  }
}
</style>
