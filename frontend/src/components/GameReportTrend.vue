<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { fetchGameReports } from '../api/gameReports.js'
import { auth } from '../data/auth.js'
import {
  MAX_TREND_GAMES, defaultTrendIds, loadTrendPreferences, saveTrendPreferences, trendDays, trendValues,
} from '../data/reportTrend.js'
import ReportTrendPlot from './ReportTrendPlot.vue'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({
  report: { type: Object, required: true },
  metrics: { type: Array, required: true },
  from: { type: String, required: true },
  to: { type: String, required: true },
  refreshVersion: { type: Number, required: true },
  disabled: Boolean,
})
const colors = ['#1967d2', '#008474', '#cf640e', '#9053c7', '#ce3e6b']
const common = ['avgPlayDurationPlayuvMin', 'pctr', 'playRet1Rate', 'h5PlayUv', 'h5PlayDurtimeExclLoadHour', 'uctr', 'avgPlayCnt', 'arpu10k']
const metricNames = { pctr: '点击率（PCTR）', uctr: '用户点击率（UCTR）', playRet1Rate: '次日留存率' }
// 首次取数前恢复偏好，避免先请求默认五款游戏。日报筛选只影响当前可见范围。
const username = auth.user?.username
const saved = loadTrendPreferences(username, props.metrics)
const field = ref(saved.field || common[0])
const span = ref(7)
const manualIds = ref(saved.ids)
const dialog = ref(null)
const draft = ref([])
const followRanking = ref(false)
const search = ref('')
const history = shallowRef(new Map())
const loading = ref(false)
const retry = ref(0)
const latestPending = ref('')

watch([field, manualIds], ([key, ids]) => saveTrendPreferences(username, key, ids))

// 共用日报的字段和比例单位，未提供的点击总 UV 不出现在选项里。
const metrics = computed(() => props.metrics.filter(column => column.field).map(column => ({
  ...column, name: metricNames[column.field] || (column.shortLabel || column.label).replace('\n', ' · '),
})))
const primary = computed(() => common.map(key => metrics.value.find(m => m.field === key)))
const other = computed(() => metrics.value.filter(m => !common.includes(m.field)))
const metric = computed(() => metrics.value.find(m => m.field === field.value))
const days = computed(() => trendDays(props.from, props.to, span.value))
const games = computed(() => new Map(props.report.games.map(game => [game.game_id, game])))
const defaults = computed(() => defaultTrendIds(props.report.games, props.report.rows))
// 只有完整登记清单可以判断游戏已删除，按名称或 ID 临时筛选不应清空用户偏好。
watch(games, available => {
  if (available.size !== props.report.total_registered) return
  const remaining = manualIds.value.filter(id => available.has(id))
  if (remaining.length !== manualIds.value.length) manualIds.value = remaining
}, { immediate: true })
const selected = computed(() => {
  const valid = manualIds.value.filter(id => games.value.has(id))
  return valid.length ? valid : defaults.value
})
const options = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return props.report.games.filter(game =>
    game.game_id.includes(keyword) || game.game_name?.toLowerCase().includes(keyword))
})
function openPicker() {
  search.value = ''
  draft.value = [...selected.value]
  followRanking.value = !manualIds.value.length
  dialog.value.showModal()
}
function restoreRanking() {
  draft.value = [...defaults.value]
  followRanking.value = true
}
function applyGames() {
  if (!draft.value.length || draft.value.length > MAX_TREND_GAMES) return
  // 即使当前恰好选中前五名，手选名单仍应在排名变化后保留。
  manualIds.value = followRanking.value ? [] : [...draft.value]
  dialog.value.close()
}

// 仅当全部游戏的最新日报两种次留均为零时标为待回填，不修改历史真实零值。
watch(() => props.report, result => {
  if (props.from || result.games.length !== result.total_registered) return
  const latest = result.rows.filter(row => row.dwDate === props.to && row.h5PlayUv > 0)
  latestPending.value = latest.length > 1 && latest.every(r => r.playRet1Rate === 0 && r.newuserPlayRetentionRate === 0)
    ? props.to : ''
}, { immediate: true })
const pendingDay = computed(() =>
  ['playRet1Rate', 'newuserPlayRetentionRate'].includes(field.value) && days.value.includes(latestPending.value)
    ? latestPending.value : '')

// 自定义日期直接用已查到的日报。默认模式只查对比中的游戏，指标切换不触发网络请求。
watch([() => props.report, days, selected, () => props.refreshVersion, retry],
  async ([report, dates, ids, version], [oldReport, oldDays, , oldVersion], onCleanup) => {
    const refresh = oldVersion != null && version !== oldVersion
    // 日期切换时立即清空旧区间，避免请求中途改选游戏后复用旧区间的行。
    if (report !== oldReport || dates !== oldDays) history.value = new Map()
    if (props.from || !dates.length || !ids.length) {
      history.value = new Map()
      loading.value = false
      return
    }
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const { signal } = controller
    loading.value = true
    const entries = await Promise.all(ids.map(async gameId => {
      const cached = history.value.get(gameId)
      if (cached && !cached.failed && !cached.stale) return [gameId, cached]
      try {
        const result = await fetchGameReports({ gameId, from: dates[0], to: dates.at(-1) }, { refresh, signal })
        const status = result.games[0]?.status
        return [gameId, { rows: result.rows, failed: status === 'error', stale: status === 'stale' }]
      } catch {
        return [gameId, { rows: [], failed: true }]
      }
    }))
    if (signal.aborted) return
    history.value = new Map(entries)
    loading.value = false
  }, { immediate: true })

const series = computed(() => selected.value.map((id, index) => {
  const game = games.value.get(id)
  const slice = props.from ? props.report : history.value.get(id)
  return {
    id, name: game.game_name || '#' + id, color: colors[index],
    failed: props.from ? game.status === 'error' : slice?.failed,
    stale: props.from ? game.status === 'stale' : slice?.stale,
    values: trendValues(slice?.rows ?? [], id, days.value, field.value, pendingDay.value),
  }
}))
const hasPoints = computed(() => series.value.some(game => game.values.some(Number.isFinite)))
const hasIssues = computed(() => series.value.some(game => game.failed || game.stale))
</script>

<template>
  <section v-if="games.size" class="trend" aria-labelledby="trend-title" :aria-busy="loading">
    <div class="toolbar">
      <div class="controls">
        <h2 id="trend-title">每日趋势</h2>
        <select v-model="field" aria-label="趋势指标">
          <optgroup label="常用指标">
            <option v-for="item in primary" :key="item.field" :value="item.field">{{ item.name }}</option>
          </optgroup>
          <optgroup label="其他指标">
            <option v-for="item in other" :key="item.field" :value="item.field">{{ item.name }}</option>
          </optgroup>
        </select>
        <span v-if="days.length" class="period">{{ days[0] }} 至 {{ to }}</span>
      </div>
      <div class="controls">
        <div v-if="!from" role="group" aria-label="趋势天数" class="ranges">
          <button v-for="n in [7, 14, 30]" :key="n" type="button" :aria-pressed="span === n"
                  :disabled="disabled" @click="span = n">近{{ n }}天</button>
        </div>
        <button type="button" class="control choose" aria-haspopup="dialog" :disabled="disabled" @click="openPicker">
          <StudioIcon name="layers" :size="16" />对比游戏 {{ selected.length }}/{{ MAX_TREND_GAMES }}
          <StudioIcon name="chevron" :size="15" />
        </button>
      </div>
    </div>
    <p v-if="!loading && hasIssues" class="warning" role="status">
      部分游戏同步失败，已保留可用数据。
      <button v-if="!from" type="button" @click="retry++">重试</button>
    </p>
    <p v-if="pendingDay" class="period">{{ pendingDay }} 各游戏次留均为 0，可能尚未回填。</p>
    <div v-if="loading" class="state" role="status"><StudioIcon name="clock" :size="18" />正在读取趋势…</div>
    <ReportTrendPlot v-else-if="hasPoints" :days="days" :series="series" :metric="metric" :pending-day="pendingDay" />
    <div v-else class="state" role="status">所选游戏在该区间暂无此指标数据</div>

    <dialog ref="dialog" aria-labelledby="trend-picker-title" @click.self="dialog.close()">
      <form @submit.prevent="applyGames">
        <header>
          <h3 id="trend-picker-title">对比游戏</h3>
          <span>已选 {{ draft.length }} / {{ MAX_TREND_GAMES }}</span>
          <button type="button" class="close" title="关闭" aria-label="关闭" @click="dialog.close()">
            <StudioIcon name="close" :size="19" />
          </button>
        </header>
        <input v-model="search" type="search" aria-label="搜索对比游戏" placeholder="搜索游戏名称或 ID" autofocus>
        <div class="choices">
          <label v-for="game in options" :key="game.game_id">
            <input v-model="draft" type="checkbox" :value="game.game_id" @change="followRanking = false"
                   :disabled="draft.length >= MAX_TREND_GAMES && !draft.includes(game.game_id)">
            <span>{{ game.game_name || '未命名游戏' }}</span><small>#{{ game.game_id }}</small>
          </label>
          <p v-if="!options.length">未找到匹配的游戏</p>
        </div>
        <footer>
          <button type="button" @click="restoreRanking">恢复默认</button>
          <button type="button" :disabled="!draft.length" @click="draft = []">清空</button>
          <button type="submit" class="control apply" :disabled="!draft.length">确定</button>
        </footer>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.trend { padding-block: 14px 16px; border-bottom: 1px solid var(--border-color); }
.toolbar, .controls, header, footer, .control, .state { display: flex; align-items: center; gap: 10px; }
.toolbar, .controls { flex-wrap: wrap; }
.toolbar { justify-content: space-between; margin-bottom: 10px; }
h2, h3 { font-size: 16px; font-weight: 800; }
.period, header span, small { font-size: 12px; color: var(--text-secondary); }
.period:is(p), .warning { margin-bottom: 8px; }
.warning { color: #884611; }
.warning button, footer button { color: var(--shadow-blue); font-weight: 650; }
select, .control, input[type='search'] {
  min-height: 35px; padding: 5px 10px; font: inherit; border: 1px solid var(--border-color);
  border-radius: 6px; background: var(--bg-card); color: var(--text-primary);
}
select { width: 228px; max-width: 100%; font-weight: 650; cursor: pointer; }
.control { justify-content: center; font-weight: 700; gap: 6px; }
.choose { min-width: 146px; }
.choose:hover, select:hover { border-color: var(--accent-blue); }
.ranges { display: flex; padding: 2px; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 6px; }
.ranges button { min-height: 28px; min-width: 55px; font-size: 12px; color: var(--text-secondary); }
.ranges button[aria-pressed='true'] {
  background: var(--bg-card); box-shadow: 0 0 0 1px var(--border-color); border-radius: 4px;
  color: var(--shadow-blue); font-weight: 700;
}
button:disabled { opacity: .5; cursor: not-allowed; }
.state { min-height: 272px; justify-content: center; border: 1px dashed var(--border-color); border-radius: 6px; color: var(--text-secondary); }
dialog {
  margin: auto; padding: 0; width: min(420px, calc(100% - 28px)); border-radius: 8px;
  border: 1px solid var(--border-color); color: var(--text-primary); background: var(--bg-card);
}
dialog::backdrop { background: rgb(15 23 32 / 34%); }
form { padding: 14px 16px; }
header { margin-bottom: 10px; }
.close { display: grid; place-items: center; width: 32px; height: 32px; margin-left: auto; }
input[type='search'] { width: 100%; }
.choices { margin-block: 10px; height: min(380px, 48dvh); overflow-y: auto; overscroll-behavior: contain; }
.choices label { display: flex; gap: 9px; align-items: center; min-height: 40px; padding: 5px; cursor: pointer; }
.choices label:hover { background: var(--bg-hover); }
.choices label:has(:disabled) { cursor: not-allowed; color: var(--text-tertiary); }
.choices input { accent-color: var(--shadow-blue); flex: none; width: 16px; height: 16px; }
.choices span, small { overflow-wrap: anywhere; }
small { margin-left: auto; max-width: 40%; }
footer { padding-top: 12px; border-top: 1px solid var(--bg-tertiary); gap: 16px; }
.apply { background: var(--shadow-blue); border-color: var(--shadow-blue); color: white; min-width: 72px; margin-left: auto; }
@media (max-width: 760px) {
  .controls { width: 100%; gap: 7px; justify-content: space-between; }
  .ranges button { min-width: 46px; }
  .period { flex-basis: 100%; }
  .choose { min-width: 0; padding-inline: 7px; }
  select { flex: 1; min-width: 180px; }
}
</style>
