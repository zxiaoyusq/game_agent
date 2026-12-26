<script setup>
import { computed, ref, watch } from 'vue'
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
const page = ref(1)
const pageSize = 12
const keyword = computed(() => search.value.trim().toLowerCase())
// 历史项目和新任务都以最新运行摘要呈现。按项目名或编号检索，删除后保留仍存在的页。
const matches = computed(() => props.projects.filter(item =>
  [item.name, item.id, item.latest_run?.id].join(' ').toLowerCase().includes(keyword.value)))
const pageCount = computed(() => Math.max(1, Math.ceil(matches.value.length / pageSize)))
const items = computed(() => matches.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch(keyword, () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })

const stageNames = Object.fromEntries(workflowSteps.map(stage => [stage.id, stage.name]))
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false,
})

function projectTechnology(project) {
  const brief = project.brief && typeof project.brief === 'object' ? project.brief : {}
  return [...new Set([brief.engine || brief['引擎'], brief.platform || brief['平台']].filter(Boolean))].join(' · ')
}

function projectTime(project) {
  const value = project.latest_run?.updated_at || project.latest_run?.created_at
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
        <input v-model="search" type="search" placeholder="搜索名称或编号…" aria-label="搜索项目" />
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
    <section class="project-section" aria-label="最近的项目">
        <div class="section-actions">
          <button type="button" class="create-project" @click="emit('create', false)">＋ 创建新项目</button>
          <button type="button" class="load-example" @click="emit('create', true)">
            加载 Ball Sort 融合简报 <StudioIcon name="diagonal" :size="13" />
          </button>
        </div>

        <div v-if="items.length" class="project-grid">
          <article v-for="item in items" :key="item.id" class="project-card">
            <button type="button" class="project-open" :aria-label="`打开项目 ${item.name}`"
                    :disabled="!!deletingProjectId || item.deletion_pending" @click="emit('open', item)">
              <h3>{{ item.name }}</h3>
              <span v-if="item.deletion_pending" class="project-meta">待清理，请重试删除</span>
              <span v-else-if="item.latest_run" class="project-meta task-meta">
                <span v-if="item.latest_run?.stage">
                  {{ stageNames[item.latest_run.stage] || item.latest_run.stage }}
                </span>
                <span class="run-state" :data-status="item.latest_run?.status">
                  {{ statusLabels[item.latest_run?.status] || item.latest_run?.status || '暂无运行' }}
                </span>
              </span>
              <span v-else-if="projectTechnology(item)" class="project-meta">{{ projectTechnology(item) }}</span>
              <span v-if="item.current_version" class="project-meta">当前版本 · {{ item.current_version.run_id.slice(0, 8) }}</span>
            </button>
            <footer class="project-card-footer">
              <span class="project-date">{{ projectTime(item) }}</span>
              <div class="project-card-actions">
                <button type="button" class="project-enter" :disabled="!!deletingProjectId || item.deletion_pending"
                        @click="emit('open', item)">
                  打开工作台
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
          {{ !loaded ? (loadError ? '暂时无法读取项目。' : '正在加载项目…') : keyword ? '没有匹配的项目。' : '暂时没有游戏项目。' }}
        </p>

        <nav v-if="pageCount > 1" class="section-pagination" aria-label="项目分页">
          <button type="button" :disabled="page === 1" @click="page--">上一页</button>
          <span>{{ page }} / {{ pageCount }}</span>
          <button type="button" :disabled="page === pageCount" @click="page++">下一页</button>
        </nav>
    </section>
  </section>
</template>

<style scoped>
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
.project-section { min-width: 0; overflow: hidden; border: 1px solid #d8e0d2; border-radius: 11px; background: #f9fbf6; }
.section-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; padding: 13px 14px 0; }
.section-actions button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-size: 12px; padding: 7px 10px; border-radius: 6px; }
.create-project { background: #3d6247; color: #fff; }
.create-project:hover { background: #305039; }
.load-example { color: #4d6690; }
.load-example:hover, .library-refresh:hover:not(:disabled) { background: #eaf0f8; }
.project-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 285px), 1fr)); gap: 10px; padding: 13px 14px; }
.project-card { display: flex; flex-direction: column; min-width: 0; border: 1px solid #dce4d7; border-radius: 8px; background: #fff; }
.project-card:hover { border-color: #acbda4; }
.project-open { flex: 1; padding: 12px 12px 5px; width: 100%; min-width: 0; text-align: left; letter-spacing: normal; }
.project-open:focus-visible { outline-offset: -2px; }
.project-open h3 { font-size: 14px; line-height: 1.46; overflow-wrap: anywhere; }
.project-meta { display: block; margin-top: 4px; color: #65745e; font-size: 11px; overflow-wrap: anywhere; }
.task-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 8px; color: #5a6e8c; }
.run-state { padding: 0 6px; border-radius: 4px; background: #edf1f7; color: #47638d; line-height: 1.65; }
.run-state[data-status="completed"] { background: #e8f2e8; color: #396951; }
.run-state[data-status="failed"] { background: #faede8; color: #9e4537; }
.run-state[data-status="awaiting_input"] { background: #faf1dd; color: #865a22; }
.project-card-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 3px 8px; padding: 5px 12px 9px; }
.project-date { color: #65745e; font-size: 11px; font-variant-numeric: tabular-nums; }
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
}
@media (max-width: 530px) {
  .library-heading { align-items: flex-start; flex-direction: column; gap: 9px; }
  .library-controls { width: 100%; }
  .library-controls input { flex: 1; width: auto; }
  .project-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
