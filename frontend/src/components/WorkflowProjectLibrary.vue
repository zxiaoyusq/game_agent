<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { statusLabels, workflowSteps } from '../data/gameWorkflow.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({
  projects: { type: Array, required: true },
  loaded: Boolean,
  loading: Boolean,
  loadError: String,
  deleteError: String,
  deletingProjectId: String,
  failedProjectId: String,
})
const emit = defineEmits(['create', 'open', 'delete', 'refresh'])
const search = ref('')
const pages = reactive({ pipeline: 1, standalone: 1 })
const groups = [
  { id: 'pipeline', name: '全流程项目', mode: 'Pipeline', icon: 'layers', pageSize: 4 },
  { id: 'standalone', name: '独立任务', mode: 'Standalone', icon: 'code', pageSize: 6 },
]
const keyword = computed(() => search.value.trim().toLowerCase())
const sections = computed(() => {
  // 使用服务端的历史归类，旧服务未返回类型时仍可打开原项目。
  const projectsByType = { pipeline: [], standalone: [] }
  for (const project of props.projects) {
    projectsByType[project.task_type === 'standalone' ? 'standalone' : 'pipeline'].push(project)
  }
  return groups.map(group => {
    const all = projectsByType[group.id]
    const matches = all.filter(project => String(project.name || '').toLowerCase().includes(keyword.value))
    const pageCount = Math.max(1, Math.ceil(matches.length / group.pageSize))
    const page = Math.min(pages[group.id], pageCount)
    return {
      ...group, total: all.length, matched: matches.length, page, pageCount,
      items: matches.slice((page - 1) * group.pageSize, page * group.pageSize),
    }
  })
})

// 搜索时回到各组首页，删除最后一条或服务端刷新后则保留仍存在的页。
watch(keyword, () => { pages.pipeline = 1; pages.standalone = 1 })
watch(sections, value => {
  for (const group of value) pages[group.id] = group.page
})

const stageNames = Object.fromEntries(workflowSteps.map(stage => [stage.id, stage.name]))
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false,
})

function projectTechnology(project) {
  const brief = project.brief && typeof project.brief === 'object' ? project.brief : {}
  return [...new Set([brief.engine || brief['引擎'], brief.platform || brief['平台']].filter(Boolean))].join(' · ')
}

function confirmation(project, stageId) {
  const stage = project.stages?.find(item => item.id === stageId)
  return !!stage?.confirmed_at || stage?.status === 'completed'
}

function projectTime(project) {
  const value = project.standalone_run?.updated_at || project.standalone_run?.created_at
    || project.updated_at || project.created_at
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—'
}
</script>

<template>
  <section class="project-library" aria-labelledby="project-library-title">
    <header class="library-heading">
      <h1 id="project-library-title">
        我的游戏项目 <span class="library-count">{{ loaded ? `${projects.length} 项` : '—' }}</span>
      </h1>
      <div class="library-controls">
        <input v-model="search" type="search" placeholder="搜索项目名称…" aria-label="搜索项目" />
        <button type="button" class="library-refresh" :disabled="loading || !!deletingProjectId" @click="emit('refresh')">
          <StudioIcon name="refresh" :size="15" />
          {{ loading ? (loaded ? '刷新中…' : '加载中…') : '刷新' }}
        </button>
      </div>
    </header>

    <p v-if="loadError" class="library-error" role="alert">
      {{ loaded ? '刷新项目失败，当前显示上次同步的列表。' : '读取项目列表失败。' }}{{ loadError }}
    </p>
    <p v-if="deleteError" class="library-error" role="alert">{{ deleteError }}</p>
    <div class="project-sections">
      <section v-for="group in sections" :key="group.id" class="project-section" :class="group.id"
               :aria-labelledby="`project-section-${group.id}`">
        <header class="section-heading">
          <span class="section-icon"><StudioIcon :name="group.icon" :size="20" /></span>
          <div class="section-title">
            <h2 :id="`project-section-${group.id}`">{{ group.name }}</h2>
            <span>{{ group.mode }}</span>
          </div>
          <span class="section-count">{{ !loaded ? '—' : keyword ? `${group.matched} / ${group.total}` : `${group.total} 项` }}</span>
        </header>

        <div v-if="group.id === 'pipeline'" class="section-actions">
          <button type="button" class="create-project" @click="emit('create', false)">＋ 创建新项目</button>
          <button type="button" class="load-example" @click="emit('create', true)">
            加载 Ball Sort 融合简报 <StudioIcon name="diagonal" :size="13" />
          </button>
        </div>

        <div v-if="group.items.length" class="project-grid">
          <article v-for="item in group.items" :key="item.id" class="project-card">
            <button type="button" class="project-open" :aria-label="`打开项目 ${item.name}`"
                    :disabled="!!deletingProjectId || item.deletion_pending" @click="emit('open', item)">
              <h3>{{ item.name }}</h3>
              <span v-if="item.deletion_pending" class="project-meta">待清理，请重试删除</span>
              <span v-else-if="group.id === 'standalone'" class="project-meta standalone-meta">
                <span v-if="item.standalone_run?.stage">
                  {{ stageNames[item.standalone_run.stage] || item.standalone_run.stage }}
                </span>
                <span class="run-state" :data-status="item.standalone_run?.status">
                  {{ statusLabels[item.standalone_run?.status] || item.standalone_run?.status || '暂无运行' }}
                </span>
              </span>
              <span v-else-if="projectTechnology(item)" class="project-meta">{{ projectTechnology(item) }}</span>
            </button>

            <div v-if="group.id === 'pipeline' && !item.deletion_pending" class="project-progress">
              <span class="stage-marks" aria-hidden="true">
                <i v-for="stage in workflowSteps" :key="stage.id" :class="{ confirmed: confirmation(item, stage.id) }" />
              </span>
              <span>{{ workflowSteps.filter(stage => confirmation(item, stage.id)).length }} / {{ workflowSteps.length }} 已确认</span>
            </div>

            <footer class="project-card-footer">
              <span class="project-date">{{ projectTime(item) }}</span>
              <div class="project-card-actions">
                <button type="button" class="project-enter" :disabled="!!deletingProjectId || item.deletion_pending"
                        @click="emit('open', item)">
                  {{ group.id === 'standalone' ? '查看任务' : '打开工作台' }}
                  <StudioIcon name="arrow" :size="13" />
                </button>
                <button type="button" class="project-delete" :aria-label="`删除项目 ${item.name}`"
                        :disabled="!!deletingProjectId" @click="emit('delete', item)">
                  {{ deletingProjectId === item.id ? '删除中…' : item.deletion_pending || failedProjectId === item.id ? '重试删除' : '删除' }}
                </button>
              </div>
            </footer>
          </article>
        </div>
        <p v-else class="section-empty" role="status">
          {{ !loaded ? (loadError ? '暂时无法读取项目。' : '正在加载项目…') : keyword ? '没有匹配的项目。' : `暂无${group.name}。` }}
        </p>

        <nav v-if="group.pageCount > 1" class="section-pagination" :aria-label="`${group.name}分页`">
          <button type="button" :disabled="group.page === 1" @click="pages[group.id] = group.page - 1">上一页</button>
          <span>{{ group.page }} / {{ group.pageCount }}</span>
          <button type="button" :disabled="group.page === group.pageCount" @click="pages[group.id] = group.page + 1">下一页</button>
        </nav>
      </section>
    </div>
  </section>
</template>

<style scoped>
/* 全流程保留阶段进度卡，独立任务用更紧凑的运行列表。 */
.project-library { padding: clamp(22px, 3vw, 44px) 0 40px; }
.library-heading { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 20px; }
.library-heading h1 { display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px; font-size: clamp(21px, 2.2vw, 31px); line-height: 1.3; letter-spacing: -.024em; }
.library-count { color: #65745e; font-size: 13px; font-weight: 500; letter-spacing: 0; white-space: nowrap; }
.library-controls { display: flex; align-items: center; gap: 8px; }
.library-controls input { width: clamp(160px, 20vw, 280px); min-width: 0; background: #fff; border: 1px solid #d5ded0; border-radius: 7px; padding: 9px 12px; font: inherit; font-size: 13px; color: #354632; }
.library-refresh { display: inline-flex; flex-shrink: 0; align-items: center; gap: 5px; padding: 8px; color: #3e5b85; font-size: 13px; }
.library-error { margin: 0 0 14px; padding: 10px 14px; border: 1px solid #e7cec5; border-radius: 7px; background: #fbefeb; color: #9e4537; font-size: 13px; overflow-wrap: anywhere; }
.project-library :is(button, input):focus-visible { outline: 2px solid #5278b8; outline-offset: 2px; }
.project-library button:disabled { cursor: not-allowed; opacity: .52; }
.project-sections { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 18px; align-items: start; }
.project-section { min-width: 0; overflow: hidden; border: 1px solid #d8e0d2; border-radius: 11px; background: #f9fbf6; }
.project-section.standalone { border-color: #d6dfe9; background: #f7f9fc; }
.section-heading { display: flex; min-height: 66px; align-items: center; gap: 11px; padding: 12px 16px; background: #eaf0e4; border-bottom: 1px solid #dce5d7; }
.standalone .section-heading { background: #e8eef7; border-color: #dbe4f1; }
.section-icon { display: grid; place-items: center; flex: 0 0 36px; height: 36px; border: 1px solid #ccdac3; border-radius: 8px; background: #f5f9f0; color: #547247; }
.standalone .section-icon { border-color: #ccd9ed; background: #f5f8fd; color: #4c6591; }
.section-title { flex: 1; min-width: 0; }
.section-title h2 { font-size: 16px; line-height: 1.3; }
.section-title > span { display: block; margin-top: 2px; color: #65745e; font-size: 10px; font-weight: 600; letter-spacing: .035em; }
.standalone :is(.section-title h2, .section-title > span) { color: #3f587d; }
.section-count { color: #52674a; white-space: nowrap; font-size: 12px; font-weight: 600; }
.standalone .section-count { color: #4c6385; }
.section-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; padding: 13px 14px 0; }
.section-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-size: 12px; padding: 7px 10px; border-radius: 6px; }
.create-project { background: #3d6247; color: #fff; }
.create-project:hover { background: #305039; }
.load-example { color: #4d6690; }
.load-example:hover, .library-refresh:hover:not(:disabled) { background: #eaf0f8; }
.project-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 13px 14px; }
.standalone .project-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }
.project-card { display: flex; flex-direction: column; min-width: 0; border: 1px solid #dce4d7; border-radius: 8px; background: #fff; }
.standalone .project-card { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; border-color: #dce4f0; }
.project-card:hover { border-color: #acbda4; }
.standalone .project-card:hover { border-color: #9eb2d3; }
.project-open { flex: 1; padding: 12px 12px 5px; width: 100%; min-width: 0; text-align: left; letter-spacing: normal; }
.standalone .project-open { padding: 10px 0 10px 12px; }
.project-open:focus-visible { outline-offset: -2px; }
.project-open h3 { font-size: 14px; line-height: 1.46; overflow-wrap: anywhere; }
.project-meta { display: block; margin-top: 4px; color: #65745e; font-size: 11px; overflow-wrap: anywhere; }
.standalone-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 8px; color: #5a6e8c; }
.run-state { padding: 0 6px; border-radius: 4px; background: #edf1f7; color: #47638d; line-height: 1.65; }
.run-state[data-status="completed"] { background: #e8f2e8; color: #396951; }
.run-state[data-status="failed"] { background: #faede8; color: #9e4537; }
.run-state[data-status="awaiting_input"] { background: #faf1dd; color: #865a22; }
.project-progress { display: flex; align-items: center; gap: 8px; margin: 6px 12px 0; color: #526c49; font-size: 11px; }
.stage-marks { display: inline-flex; gap: 3px; flex-shrink: 0; }
.stage-marks i { width: 13px; height: 5px; border-radius: 2px; background: #e0e9db; }
.stage-marks i.confirmed { background: #719466; }
.project-card-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 3px 8px; padding: 5px 12px 9px; }
.standalone .project-card-footer { flex-direction: column; align-items: flex-end; padding: 9px 11px 9px 0; }
.project-date { color: #65745e; font-size: 11px; font-variant-numeric: tabular-nums; }
.standalone .project-date { color: #596d8b; white-space: nowrap; }
.project-card-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.project-card-actions button { display: inline-flex; align-items: center; gap: 3px; padding: 4px 5px; border-radius: 4px; white-space: nowrap; font-size: 11px; }
.project-enter { color: #3c5c91; }
.project-enter:hover:not(:disabled) { background: #edf2fa; }
.project-delete { color: #9e4537; background: #faeee9; }
.project-delete:hover:not(:disabled) { background: #f7ddd4; }
.section-empty { padding: 36px 15px; text-align: center; color: #65745e; font-size: 13px; }
.section-pagination { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 2px 14px 12px; color: #5b6f58; font-size: 11px; }
.section-pagination button { border: 1px solid #d8e1d2; border-radius: 5px; padding: 4px 8px; color: #3c5c91; background: #fff; font-size: 11px; }
.section-pagination button:hover:not(:disabled) { background: #edf2fa; }
@media (max-width: 920px) {
  .project-sections { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 530px) {
  .library-heading { align-items: flex-start; flex-direction: column; gap: 9px; }
  .library-controls { width: 100%; }
  .library-controls input { flex: 1; width: auto; }
  .project-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
