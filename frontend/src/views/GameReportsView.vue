<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { fetchGameReports } from '../api/gameReports.js'
import { request } from '../api/http.js'
import GameReportTrend from '../components/GameReportTrend.vue'
import StudioIcon from '../components/StudioIcon.vue'
import { auth } from '../data/auth.js'

const emit = defineEmits(['navigate'])

// A 至 AJ 保持原模板顺序，AK 为追加的收入列。没有接口来源的列只保留表头。
const identityColumns = [
  { label: '日期', field: 'dwDate', pin: 'pin-date' },
  { label: '游戏ID', field: 'gameId', pin: 'pin-id' },
  { label: '游戏名称', field: 'gameName', pin: 'pin-name' },
]
const metricGroups = [
  { label: '曝光', columns: [
    { label: 'H5曝光_pv', shortLabel: '曝光 PV', field: 'h5ShowPv' },
    { label: 'H5曝光_uv', shortLabel: '曝光 UV', field: 'h5ShowUv' },
    { label: 'H5有网曝光_pv', shortLabel: '有网曝光 PV', field: 'networkH5ShowPv' },
    { label: 'H5有网曝光_uv', shortLabel: '有网曝光 UV', field: 'networkH5ShowUv' },
    { label: 'H5无网曝光_pv', shortLabel: '无网曝光 PV', field: 'noNetworkH5ShowPv' },
    { label: 'H5无网曝光_uv', shortLabel: '无网曝光 UV', field: 'noNetworkH5ShowUv' },
  ] },
  { label: '点击', columns: [
    { label: 'H5点击_pv', shortLabel: '点击 PV', field: 'h5ClickPv', title: '有网点击 PV 与无网点击 PV 之和' },
    { label: 'H5点击_uv', title: '上游未提供跨网络去重的点击 UV' },
    { label: 'H5有网点击_pv', shortLabel: '有网点击 PV', field: 'networkH5ClickPv' },
    { label: 'H5有网点击_uv', shortLabel: '有网点击 UV', field: 'networkH5ClickUv' },
    { label: 'H5无网点击_pv', shortLabel: '无网点击 PV', field: 'noNetworkH5ClickPv' },
    { label: 'H5无网点击_uv', shortLabel: '无网点击 UV', field: 'noNetworkH5ClickUv' },
  ] },
  { label: '点击率', columns: [
    { label: 'PCTR', field: 'pctr', percent: true },
    { label: 'UCTR', field: 'uctr', percent: true },
  ] },
  { label: 'dau\n加载性能', columns: [
    { label: 'H5play_uv', shortLabel: '总游玩 UV', field: 'h5PlayUv' },
    { label: 'H5play_uv有时长', shortLabel: '有时长游玩 UV', field: 'h5PlayDurtimeUv' },
    { label: '有网H5play_uv', shortLabel: '有网游玩 UV', field: 'networkPlayUv' },
    { label: '无网H5play_uv', shortLabel: '无网游玩 UV', field: 'noNetworkPlayUv' },
  ] },
  { label: '加载性能', columns: [
    { label: '次均加载时长(s)', shortLabel: '次均加载（秒）', field: 'avgLoadDurationS' },
    { label: '有网次均加载时长(s)', shortLabel: '有网次均加载（秒）', field: 'networkAvgLoadDurationS' },
    { label: '无网次均加载时长(s)', shortLabel: '无网次均加载（秒）', field: 'noNetworkAvgLoadDurationS' },
    { label: '加载成功率(pv)', shortLabel: '加载成功率（PV）', field: 'loadSuccessRatePv', percent: true },
    { label: '有网加载成功率(pv)', shortLabel: '有网加载成功率（PV）', field: 'networkLoadSuccessRatePv', percent: true },
    { label: '无网加载成功率(pv)', shortLabel: '无网加载成功率（PV）', field: 'noNetworkLoadSuccessRatePv', percent: true },
  ] },
  { label: '总时长', columns: [
    { label: 'H5play总时长_不含加载(hour)', shortLabel: '游玩总时长（小时）', field: 'h5PlayDurtimeExclLoadHour', title: '不含加载时间' },
  ] },
  // 两种人均时长的分母不同，分别保留接口值，不用舍入后的总时长反推。
  { label: '人均时长', columns: [
    { label: '人均play时长_不含加载(min)', shortLabel: '有时长玩家\n人均时长（分钟）', field: 'avgPlayDur', title: '不含加载，按有时长游玩 UV 计算' },
  ] },
  { label: '时长有网无网颗粒度', columns: [
    { label: '人均play时长playuv版本_不含加载(min)', shortLabel: '全部玩家\n人均时长（分钟）', field: 'avgPlayDurationPlayuvMin', title: '不含加载，按总游玩 UV 计算' },
    { label: '有网人均play时长_不含加载(min)', shortLabel: '有网人均时长（分钟）', field: 'networkAvgPlayDur' },
    { label: '无网人均play时长_不含加载(min)', shortLabel: '无网人均时长（分钟）', field: 'noNetworkAvgPlayDur' },
  ] },
  { label: '人均次数', columns: [{ label: '人均play次数', shortLabel: '人均游玩次数', field: 'avgPlayCnt' }] },
  { label: '次留', columns: [{ label: 'play次留率', shortLabel: '次留率', field: 'playRet1Rate', percent: true }] },
  { label: '新用户维度', columns: [
    { label: '首次玩游戏人均play时长min', shortLabel: '首次玩家\n人均时长（分钟）', field: 'newuserAvgPlayDurationMin' },
    { label: '首次玩游戏次留', shortLabel: '首次玩家次留率', field: 'newuserPlayRetentionRate', percent: true },
  ] },
  { label: '收入', columns: [
    { label: '万 ARPU（分成前）', field: 'arpu10k', title: '每万游玩 UV 分成前收入' },
  ] },
]
const metricColumns = metricGroups.flatMap(({ columns }) => columns)
const templateColumns = [...identityColumns, ...metricColumns]
const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 })
const percentFormat = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 4 })
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const issueLabels = {
  stale: '同步失败，已保留缓存',
  error: '同步失败，暂无可用日报',
  empty: '暂无日报',
}

const emptyFilters = () => ({ name: '', gameId: '', from: '', to: '' })
const filters = ref(emptyFilters())
const appliedFilters = ref(emptyFilters())
const report = shallowRef(null)
const refreshVersion = ref(0)
const fullTable = ref(false)
const registrationId = ref('')
const canRemove = computed(() => auth.user?.role === 'admin')
const removalDialog = ref(null)
const removalTarget = shallowRef(null)
const pending = ref('')
const expired = ref(false)
const filterError = ref('')
const loadError = ref('')
const registrationError = ref('')
const registrationNotice = ref('')
let controller

const locked = computed(() => Boolean(pending.value) || expired.value)
const reportRows = computed(() => report.value?.rows ?? [])
// 默认只比较同一统计日。具体日期取自已返回的日报，不假定昨天有数据。
const latestDay = computed(() => appliedFilters.value.from
  ? ''
  : reportRows.value.reduce((day, row) => row.dwDate > day ? row.dwDate : day, ''))
const rows = computed(() => latestDay.value
  ? reportRows.value.filter((row) => row.dwDate === latestDay.value)
  : reportRows.value)
// 当前结果任一行有数值就显示该指标；零仍是有效数据。
const visibleMetrics = computed(() => fullTable.value ? metricColumns : metricColumns
  .filter(({ field }) => field && rows.value.some((row) => Number.isFinite(row[field])))
  .map((column) => column.shortLabel ? { ...column, label: column.shortLabel } : column))
const visibleColumns = computed(() => fullTable.value ? templateColumns : visibleMetrics.value)
const hasFilters = computed(() => Object.values(appliedFilters.value).some(Boolean))
const period = computed(() => {
  const { from, to } = appliedFilters.value
  if (!from) return latestDay.value ? `最新日报 · ${latestDay.value}` : '最新可用日报'
  return from === to ? from : `${from} 至 ${to}`
})
const syncTime = computed(() => {
  const value = Date.parse(report.value?.last_synced_at)
  return Number.isFinite(value) ? timeFormat.format(value) : '—'
})
const attentionGames = computed(() => report.value?.games.filter((game) => game.status !== 'ready') ?? [])
const attentionSummary = computed(() => Object.keys(issueLabels).flatMap((status) => {
  const count = attentionGames.value.filter((game) => game.status === status).length
  return count ? [`${numberFormat.format(count)} 款游戏${issueText(status)}`] : []
}).join('；'))

const pendingText = computed(() => ({
  query: '正在读取日报…', refresh: '正在刷新日报…', register: '正在录入游戏…',
  lookup: '正在核对游戏 ID…', remove: '正在从看板删除游戏…',
})[pending.value])

const emptyText = computed(() => {
  if (!report.value) return '日报暂不可用'
  if (report.value.total_registered === 0) return '尚未录入游戏'
  return hasFilters.value ? '没有匹配的日报' : '已录入游戏，暂无日报'
})

function issueText(status) {
  if (report.value?.configured === false && status === 'stale') return '已保留缓存'
  return issueLabels[status] ?? ''
}

function formatCell(row, column) {
  if (!column.field) return ''
  const value = row[column.field]
  if (column.pin) return value == null || value === '' ? '—' : value
  if (!Number.isFinite(value)) return '—'
  return (column.percent ? percentFormat : numberFormat).format(value)
}

function queryReports() {
  filterError.value = ''
  const draft = filters.value
  const gameId = draft.gameId.trim()
  if (gameId && !/^\d+$/.test(gameId)) {
    filterError.value = '游戏 ID 只能包含数字。'
    return
  }
  // 单边日期视为同一天。用 UTC 计算自然日，首尾都计入 31 天限制。
  const from = draft.from || draft.to
  const to = draft.to || draft.from
  if (from) {
    const start = Date.parse(`${from}T00:00:00Z`)
    const end = Date.parse(`${to}T00:00:00Z`)
    if (!Number.isFinite(start) || !Number.isFinite(end)) filterError.value = '请输入有效的日期。'
    else if (end < start) filterError.value = '结束日期不能早于开始日期。'
    else if (end - start >= 31 * 86_400_000) filterError.value = '日期区间最多 31 天（含首尾）。'
    if (filterError.value) return
  }
  runAction('query', { name: draft.name.trim(), gameId, from, to })
}

function resetFilters() {
  filters.value = emptyFilters()
  filterError.value = ''
  runAction('query', emptyFilters())
}

function manageGame(action) {
  const id = registrationId.value.trim()
  registrationNotice.value = ''
  registrationError.value = ''
  // 不截断过长的输入，避免把无效 ID 误当成另一款游戏。
  if (!/^\d{1,24}$/.test(id)) {
    registrationError.value = '请输入 1 到 24 位数字游戏 ID。'
    return
  }
  runAction(action, appliedFilters.value, id)
}

function confirmRemoval() {
  // 只提交弹窗中已核对的 ID，不再读取输入框。
  const id = removalTarget.value?.game_id
  if (!id || !canRemove.value || !removalDialog.value.open) return
  removalDialog.value.close()
  runAction('remove', appliedFilters.value, id)
}

async function runAction(action, query = appliedFilters.value, id = '') {
  if (locked.value) return
  const current = new AbortController()
  controller = current
  const { signal } = current
  pending.value = action
  loadError.value = ''
  let saved = false
  try {
    if (action === 'lookup') {
      // 筛选可能隐藏已登记的游戏，必要时仅按 ID 补查，保留当前日报筛选。
      const match = game => game.game_id === id
      let game = report.value?.games.find(match)
      if (!game) game = (await fetchGameReports({ gameId: id }, { signal })).games.find(match)
      if (signal.aborted) return
      if (!game) {
        registrationError.value = `游戏 ID ${id} 尚未录入看板。`
        return
      }
      removalTarget.value = game
      removalDialog.value.showModal()
      return
    }
    if (action === 'remove') {
      const result = await request('/game-reports/games/remove', { method: 'POST', body: { game_id: id }, signal })
      if (signal.aborted) return
      if (result?.game_id !== id || typeof result.removed !== 'boolean') throw new Error('删除响应格式错误。')
      saved = true
      registrationId.value = ''
      registrationNotice.value = result.removed ? `游戏 ${id} 已从看板删除。` : `游戏 ${id} 已不在看板中。`
    }
    if (action === 'register') {
      // ID 始终按字符串传递；重复录入由服务端幂等处理，不在页面累加数量。
      const game = await request('/game-reports/games', { method: 'POST', body: { game_id: id }, signal })
      if (signal.aborted) return
      if (typeof game?.game_id !== 'string') throw new Error('录入响应缺少游戏 ID。')
      saved = true
      registrationId.value = ''
      const status = issueText(game.status)
      registrationNotice.value = `游戏 ${game.game_id} 已录入${status ? `，${status}` : ''}${hasFilters.value ? '；保留当前筛选' : ''}。`
    }

    // 只有读取成功才替换结果及其对应筛选。刷新或读取失败时保留原结果。
    const refresh = action === 'refresh'
    const result = await fetchGameReports(query, { refresh, signal })
    if (signal.aborted) return
    report.value = result
    appliedFilters.value = query
    if (refresh) refreshVersion.value++
  } catch (error) {
    if (signal.aborted) return
    if (error.status === 401) {
      // 公共请求层负责返回登录页；看板独立挂载时也不再显示旧数据。
      expired.value = true
      report.value = null
    } else if (action === 'lookup') {
      registrationError.value = '未能核对游戏 ID，请重试。'
    } else if (action === 'remove' && !saved) {
      registrationError.value = error.status === 403 ? '没有删除权限，请刷新页面。' : '删除请求失败，请重试。'
    } else if (action === 'register' && !saved) {
      registrationError.value = error.status === 409 ? '已达到可录入的游戏数量上限。' : '录入请求失败，请重试。'
    } else {
      // 删除已提交但读取失败时，不再展示包含已删除游戏的旧列表。
      if (action === 'remove' && saved) report.value = null
      const reason = saved ? '日报列表未能更新' : action === 'refresh' ? '刷新失败' : '读取日报失败'
      loadError.value = `${reason}，${report.value ? '仍显示上一次结果' : '请重试'}。`
    }
  } finally {
    if (!signal.aborted) {
      pending.value = ''
      controller = undefined
    }
  }
}

onMounted(() => {
  window.scrollTo(0, 0)
  runAction('query')
})
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="report-page">
    <header class="report-header">
      <div class="report-header-inner">
        <button type="button" class="report-button back-button" @click="emit('navigate', 'home')">
          <StudioIcon name="back" :size="18" />返回首页
        </button>
        <h1>数据看板</h1>
        <button type="button" class="report-button refresh-button" :disabled="locked" @click="runAction('refresh')">
          <StudioIcon name="refresh" :size="16" />{{ pending === 'refresh' ? '正在刷新' : '手动刷新' }}
        </button>
      </div>
    </header>

    <main class="report-main">
      <p v-if="expired" class="report-notice danger" role="alert">登录已失效，请重新登录。</p>
      <template v-else>
        <div class="report-controls">
          <form aria-label="日报筛选" @submit.prevent="queryReports" @input="filterError = ''">
            <fieldset class="filter-grid" :disabled="locked">
              <label class="report-field">
                <span>游戏名称</span>
                <input v-model="filters.name" type="search" maxlength="120" placeholder="输入游戏名称">
              </label>
              <label class="report-field">
                <span>游戏 ID</span>
                <input v-model="filters.gameId" type="text" inputmode="numeric" maxlength="24" placeholder="输入游戏 ID">
              </label>
              <label class="report-field">
                <span>开始日期</span>
                <input v-model="filters.from" type="date">
              </label>
              <label class="report-field">
                <span>结束日期</span>
                <input v-model="filters.to" type="date">
              </label>
              <div class="filter-actions">
                <button type="submit" class="report-button primary-button">查询</button>
                <button type="button" class="report-button" @click="resetFilters">重置</button>
              </div>
            </fieldset>
            <p v-if="filterError" class="field-message danger" role="alert">{{ filterError }}</p>
          </form>

          <form class="register-form" aria-label="录入游戏" @submit.prevent="manageGame('register')"
                @input="registrationError = ''; registrationNotice = ''">
            <fieldset class="register-grid" :disabled="locked">
              <label class="report-field">
                <span>{{ canRemove ? '管理游戏 ID' : '录入游戏 ID' }}</span>
                <input v-model="registrationId" type="text" inputmode="numeric" placeholder="输入数字 ID">
              </label>
              <button type="submit" class="report-button register-button">
                <StudioIcon name="plus" :size="16" />{{ pending === 'register' ? '录入中' : '录入' }}
              </button>
              <button v-if="canRemove" type="button" class="report-button remove-button" aria-haspopup="dialog"
                      @click="manageGame('lookup')">
                <StudioIcon name="close" :size="16" />{{ pending === 'remove' ? '删除中' : '删除' }}
              </button>
            </fieldset>
            <p v-if="registrationError" class="field-message danger" role="alert">{{ registrationError }}</p>
            <p v-else-if="registrationNotice" class="field-message" role="status">{{ registrationNotice }}</p>
          </form>
        </div>

        <dialog v-if="canRemove" ref="removalDialog" class="removal-dialog" aria-labelledby="removal-title"
                aria-describedby="removal-game removal-scope" @close="removalTarget = null">
          <h2 id="removal-title">从数据看板删除游戏？</h2>
          <p id="removal-game">
            <strong>{{ removalTarget?.game_name || '未命名游戏' }}</strong>
            <span>游戏 ID：{{ removalTarget?.game_id }}</span>
          </p>
          <p id="removal-scope">所有用户的看板都会移除这款游戏，并清除本地日报缓存。游戏工程和上游数据不受影响。</p>
          <div class="removal-actions">
            <button type="button" class="report-button" autofocus @click="removalDialog.close()">取消</button>
            <button type="button" class="report-button confirm-removal" :disabled="locked" @click="confirmRemoval">确认删除</button>
          </div>
        </dialog>

        <section class="report-results" aria-labelledby="daily-report-title">
          <div class="report-meta">
            <div class="report-title">
              <h2 id="daily-report-title">游戏日报</h2>
              <div class="report-modes" role="group" aria-label="日报列视图">
                <button type="button" :aria-pressed="!fullTable" @click="fullTable = false">核心指标</button>
                <button type="button" :aria-pressed="fullTable" @click="fullTable = true">模板全列</button>
              </div>
              <span v-if="report" class="report-period">{{ period }}</span>
            </div>
            <dl v-if="report" class="report-counts">
              <div><dt>已录入</dt><dd>{{ numberFormat.format(report.total_registered) }} 款</dd></div>
              <div><dt>记录</dt><dd>{{ numberFormat.format(rows.length) }} 条</dd></div>
              <div><dt>最近同步</dt><dd>{{ syncTime }}</dd></div>
            </dl>
          </div>
          <p v-if="loadError" class="report-notice danger" role="alert">{{ loadError }}</p>
          <p v-if="report?.configured === false" class="report-notice warning" role="status">
            <StudioIcon name="alert" :size="16" />
            {{ rows.length ? '未配置上游凭据，当前显示缓存日报。' : '未配置上游凭据，无法同步日报。' }}
          </p>
          <details v-if="attentionSummary" class="report-notice game-status">
            <summary>{{ attentionSummary }}</summary>
            <ul aria-label="待关注游戏">
              <li v-for="game in attentionGames" :key="game.game_id">
                <span>{{ game.game_name || '—' }} <span class="game-status-id">#{{ game.game_id }}</span></span>
                <span>{{ issueText(game.status) }}</span>
              </li>
            </ul>
          </details>
          <p v-if="pending && rows.length" class="work-status" role="status">{{ pendingText }}</p>

          <div v-if="rows.length" :key="fullTable" class="report-scroll" tabindex="0" role="region" aria-label="日报明细"
               :aria-busy="Boolean(pending)">
            <table class="report-table" :class="{ 'compact-table': !fullTable }"
                   :style="{ '--metric-count': visibleMetrics.length }" aria-labelledby="daily-report-title">
              <template v-if="fullTable">
                <colgroup>
                  <col v-for="column in identityColumns" :key="column.field" :class="column.pin">
                </colgroup>
                <colgroup v-for="group in metricGroups" :key="group.label">
                  <col class="metric-col" :span="group.columns.length">
                </colgroup>
              </template>
              <colgroup v-else>
                <col class="pin-game">
                <col v-if="visibleMetrics.length" class="metric-col" :span="visibleMetrics.length">
              </colgroup>
              <thead>
                <tr v-if="fullTable">
                  <th v-for="column in identityColumns" :key="column.field" :class="column.pin" rowspan="2" scope="col">
                    {{ column.label }}
                  </th>
                  <th v-for="group in metricGroups" :key="group.label" :colspan="group.columns.length" scope="colgroup">
                    {{ group.label }}
                  </th>
                </tr>
                <tr>
                  <th v-if="!fullTable" scope="col" class="pin-game">游戏 / 日期</th>
                  <th v-for="column in visibleMetrics" :key="column.label" scope="col" :title="column.title">{{ column.label }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="`${row.gameId}:${row.dwDate}`">
                  <th v-if="!fullTable" scope="row" class="pin-game">
                    <span class="core-game-name">{{ row.gameName || '—' }}</span>
                    <span class="game-context"><span>{{ row.dwDate || '—' }}</span><span>{{ row.gameId ? `#${row.gameId}` : '—' }}</span></span>
                  </th>
                  <td v-for="column in visibleColumns" :key="column.label"
                      :class="[column.pin, { 'metric-cell': !column.pin, 'missing-cell': !column.field || row[column.field] == null || row[column.field] === '' }]">
                    {{ formatCell(row, column) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="report-empty" role="status">
            <StudioIcon :name="pending ? 'clock' : 'activity'" :size="24" />
            <span>{{ pending ? pendingText : emptyText }}</span>
          </div>
        </section>

        <GameReportTrend v-if="report" :report="report" :metrics="metricColumns" :from="appliedFilters.from"
                         :to="appliedFilters.to || latestDay" :refresh-version="refreshVersion" :disabled="locked" />
      </template>
    </main>
  </div>
</template>

<style scoped>
.report-page { min-height: 100vh; background: var(--bg-primary); font-size: 13px; }
.report-header { background: var(--bg-secondary); border-bottom: 2px solid var(--border-color); }
.report-header-inner, .report-main { width: 100%; max-width: 1800px; margin-inline: auto; padding-inline: 24px; }
.report-header-inner {
  min-height: 66px; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center; gap: 12px;
}
.report-header h1 { font-size: 22px; line-height: 1.3; font-weight: 900; text-align: center; }
/* 给正式站底部的固定提示留出空间，窄屏提示会换行。 */
.report-main { padding-block: 18px 40px; }

.report-button {
  display: inline-flex; gap: 6px; align-items: center; justify-content: center;
  min-height: 36px; padding: 6px 12px; border: 1px solid var(--border-color); border-radius: 6px;
  background: var(--bg-card); color: var(--text-primary); font: inherit; font-weight: 700;
  line-height: 1.25; letter-spacing: 0; white-space: nowrap;
}
.report-button svg, .report-notice svg { flex-shrink: 0; }
.report-button:hover:not(:disabled) { border-color: var(--accent-blue); color: var(--accent-blue); }
.report-button:disabled { opacity: .58; cursor: not-allowed; }
.report-button:focus-visible, .report-field input:focus-visible, .report-scroll:focus-visible,
.report-modes button:focus-visible, summary:focus-visible {
  outline: 2px solid var(--accent-blue); outline-offset: 2px;
}
.back-button { justify-self: start; }
.refresh-button { justify-self: end; }
.primary-button { background: var(--shadow-blue); border-color: var(--shadow-blue); color: white; }
.primary-button:hover:not(:disabled) { background: var(--accent-blue); color: white; }
.register-button, .remove-button { min-width: 78px; padding-inline: 8px; }
.remove-button { color: #a73528; }
.remove-button:hover:not(:disabled) { background: #fff3ef; border-color: #c45a4c; color: #94291c; }
.removal-dialog {
  width: min(400px, calc(100% - 32px)); margin: auto; padding: 20px; border-radius: 8px;
  background: var(--bg-card); color: var(--text-primary); border: 1px solid var(--border-color);
}
.removal-dialog::backdrop { background: rgb(15 23 32 / 34%); }
.removal-dialog h2 { font-size: 17px; }
.removal-dialog p { margin-top: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.removal-dialog strong { display: block; font-size: 15px; }
.removal-dialog span { color: var(--text-secondary); }
.removal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.confirm-removal { color: white; background: #ab3428; border-color: #ab3428; }
.confirm-removal:hover:not(:disabled) { background: #92291f; color: white; border-color: #92291f; }

.report-controls { display: grid; grid-template-columns: minmax(0, 1fr) 324px; gap: 18px; padding-bottom: 16px; border-bottom: 1px solid var(--border-color); }
.report-controls form { min-width: 0; }
.filter-grid, .register-grid { display: grid; align-items: end; gap: 10px; min-width: 0; border: 0; }
.filter-grid { grid-template-columns: minmax(120px, 1.3fr) minmax(102px, 1fr) repeat(2, minmax(129px, 1fr)) auto; }
.register-form { border-inline-start: 1px solid var(--border-color); padding-inline-start: 18px; }
.register-grid { grid-template-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 8px; }
.filter-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.report-field { display: grid; gap: 4px; min-width: 0; color: var(--text-secondary); font-size: 12px; font-weight: 650; }
.report-field input {
  min-width: 0; width: 100%; height: 36px; padding: 5px 8px; border: 1px solid var(--border-color);
  border-radius: 6px; background: var(--bg-card); color: var(--text-primary); font: inherit; font-weight: 400;
}
.report-field input[type='date']::-webkit-date-and-time-value { text-align: start; }
.report-field input:disabled { opacity: .72; }
.field-message { margin-top: 6px; color: var(--text-secondary); overflow-wrap: anywhere; }
.field-message.danger { color: #9b3c30; }

.report-results { display: grid; gap: 9px; min-width: 0; padding-top: 13px; }
.report-meta, .report-title, .report-counts, .report-counts > div { display: flex; flex-wrap: wrap; align-items: baseline; }
.report-meta { justify-content: space-between; gap: 4px 16px; }
.report-title { gap: 4px 10px; }
.report-title h2 { font-size: 16px; font-weight: 800; }
.report-modes { display: inline-flex; align-self: center; padding: 2px; border: 1px solid var(--border-color); border-radius: 6px; background: var(--bg-secondary); }
.report-modes button { min-height: 26px; padding: 3px 8px; border-radius: 4px; color: var(--text-secondary); font: inherit; font-size: 12px; line-height: 1.25; letter-spacing: 0; white-space: nowrap; }
.report-modes button[aria-pressed='true'] { background: var(--bg-card); color: var(--shadow-blue); box-shadow: 0 0 0 1px var(--border-color); font-weight: 700; }
.report-period, .report-counts dt, .work-status { color: var(--text-secondary); font-size: 12px; }
.report-counts { gap: 4px 15px; }
.report-counts > div { gap: 6px; }
.report-counts dd { font-weight: 650; font-variant-numeric: tabular-nums; }
.report-notice { padding: 7px 10px; border: 1px solid var(--border-color); border-radius: 6px; overflow-wrap: anywhere; }
.report-notice.danger { color: #9b3c30; background: #fff0ed; border-color: #e7b3a9; }
.report-notice.warning { display: flex; align-items: center; gap: 8px; color: #784819; background: #fff6e7; border-color: #e8cea1; }
.game-status { color: var(--text-secondary); background: var(--bg-card); }
.game-status summary { cursor: pointer; }
.game-status ul { max-height: 160px; overflow-y: auto; margin-top: 6px; padding-inline-start: 12px; }
.game-status li { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 14px; padding-block: 4px; border-top: 1px solid var(--bg-tertiary); }
.game-status-id { color: var(--text-tertiary); font-variant-numeric: tabular-nums; }
.report-empty {
  min-height: 144px; display: grid; place-content: center; justify-items: center; gap: 8px;
  padding: 20px 12px; border: 1px dashed var(--border-hover); border-radius: 6px;
  color: var(--text-secondary); text-align: center;
}
.report-empty svg { color: var(--accent-blue); }

.report-scroll {
  min-width: 0; max-width: 100%; max-height: min(64vh, 720px); overflow: auto; overscroll-behavior-x: contain;
  border: 1px solid var(--border-color); border-radius: 6px; background: var(--bg-card);
}
/* 列宽与冻结偏移共用变量，滚动时两层表头和数据列保持对齐。 */
.report-table {
  --date-width: 108px; --id-width: 110px; --name-width: 168px; --metric-width: 128px;
  width: calc(var(--date-width) + var(--id-width) + var(--name-width) + var(--metric-width) * var(--metric-count));
  table-layout: fixed; border-collapse: separate; border-spacing: 0;
  line-height: 1.35; font-variant-numeric: tabular-nums;
}
.report-table col.pin-date { width: var(--date-width); }
.report-table col.pin-id { width: var(--id-width); }
.report-table col.pin-name { width: var(--name-width); }
.compact-table { --game-width: 212px; --metric-width: 112px; width: max(100%, calc(var(--game-width) + var(--metric-width) * var(--metric-count))); }
.compact-table col.pin-game { width: var(--game-width); }
.report-table .metric-col { width: var(--metric-width); }
.report-table thead { position: sticky; top: 0; z-index: 3; }
.report-table :is(th, td) {
  padding: 9px 10px; border-right: 1px solid var(--bg-tertiary); border-bottom: 1px solid var(--bg-tertiary);
  text-align: left; overflow-wrap: anywhere;
}
.report-table th { background: var(--bg-hover); color: var(--text-primary); font-size: 12px; font-weight: 700; }
.compact-table thead th:not(.pin-game) { padding-inline: 7px; text-wrap: balance; }
.report-table thead tr:first-child th { background: #e8edf5; border-bottom-color: var(--border-color); white-space: pre-line; }
.report-table th[scope='colgroup'] { text-align: center; }
.report-table tbody :is(td, th) { background: var(--row-background, var(--bg-card)); }
.report-table tbody tr:nth-child(even) { --row-background: #f8f9fc; }
.report-table tbody tr:hover { --row-background: #edf3ff; }
.report-table td.metric-cell { text-align: right; }
.report-table td.missing-cell { color: var(--text-tertiary); }
.report-table :is(th, td):is(.pin-date, .pin-id, .pin-name) { position: sticky; z-index: 1; }
.report-table thead :is(.pin-date, .pin-id, .pin-name) { z-index: 2; }
.report-table :is(th, td).pin-date { left: 0; }
.report-table :is(th, td).pin-id { left: var(--date-width); }
.report-table :is(th, td).pin-name { left: calc(var(--date-width) + var(--id-width)); box-shadow: 1px 0 var(--border-color); }
.compact-table th.pin-game { position: sticky; left: 0; z-index: 1; box-shadow: 1px 0 var(--border-color); }
.core-game-name { display: block; font-size: 13px; }
.game-context { display: flex; flex-wrap: wrap; gap: 1px 7px; margin-top: 3px; color: var(--text-secondary); font-size: 11px; font-weight: 400; }
.game-context span { min-width: 0; }

@media (max-width: 1060px) {
  .report-controls { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .register-form { max-width: 324px; padding-inline-start: 0; border-inline-start: 0; }
}
@media (max-width: 720px) {
  .report-header-inner, .report-main { padding-inline: 12px; }
  .report-header-inner { gap: 6px; }
  .report-header h1 { font-size: 20px; }
  .report-header .report-button { padding-inline: 8px; gap: 4px; font-size: 12px; }
  .report-main { padding-block: 12px 64px; }
  .report-table { --date-width: 102px; --id-width: 92px; --name-width: 148px; }
  .compact-table { --game-width: 136px; --metric-width: 116px; }
  /* 窄屏的模板全列仅冻结游戏 ID，留出完整指标列的宽度。 */
  .report-table :is(th, td):is(.pin-date, .pin-name) { position: static; box-shadow: none; }
  .report-table :is(th, td).pin-id { left: 0; box-shadow: 1px 0 var(--border-color); }
}
@media (max-width: 690px) {
  .filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filter-actions { grid-column: 1 / -1; }
  .register-form { max-width: none; }
}
</style>
