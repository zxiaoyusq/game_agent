<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { request } from '../api/http.js'
import McpCallLog from '../components/McpCallLog.vue'
import McpInterfaceCatalog from '../components/McpInterfaceCatalog.vue'
import McpUploadedGames from '../components/McpUploadedGames.vue'
import StudioIcon from '../components/StudioIcon.vue'
import UserMenu from '../components/UserMenu.vue'
import '../styles/mcp-monitor.css'

const emit = defineEmits(['navigate'])
const ranges = [{ hours: 1, label: '1 小时' }, { hours: 24, label: '24 小时' }, { hours: 168, label: '7 天' }]
const hours = ref(24)
const summary = ref(null)
const auto = ref(true)
const busy = ref(false)
const error = ref('')
const probing = ref(false)
const probeError = ref('')
const recentProbe = ref(null)
const revision = ref(0)
const tab = ref('calls')
const initialQuery = ref('')
const activeBucket = ref(null)
let controller, interval

const probe = computed(() => {
  const saved = summary.value?.probe
  return (recentProbe.value?.at ?? 0) > (saved?.at ?? 0) ? recentProbe.value : saved
})
const peak = computed(() => Math.max(1, ...(summary.value?.trend || []).map(bucket => bucket.total)))
const selectedBucket = computed(() => summary.value?.trend[activeBucket.value])
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
const fullFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
})
function stamp(at, full = false) {
  return at ? (full ? fullFormat : timeFormat).format(at * 1000) : '—'
}
function bucketLabel(bucket) {
  return stamp(bucket.at, hours.value >= 24) + ' 起，' + bucket.total + ' 次调用，' + bucket.failed + ' 次异常'
}
async function refresh() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  busy.value = true
  revision.value++
  try {
    const result = await request('/mcp-monitor/overview?hours=' + hours.value, { signal: current.signal })
    if (current.signal.aborted) return
    summary.value = result
    error.value = ''
  } catch (cause) {
    if (!current.signal.aborted) error.value = cause.message
  } finally {
    if (!current.signal.aborted) busy.value = false
  }
}
async function check() {
  if (probing.value) return
  probing.value = true
  probeError.value = ''
  try { recentProbe.value = await request('/mcp-monitor/check', { method: 'POST' }) }
  catch (cause) { probeError.value = cause.message }
  finally { probing.value = false }
}
function showCalls(name = '') {
  initialQuery.value = name
  tab.value = 'calls'
}
function autoRefresh() {
  if (auto.value && !document.hidden && !busy.value) refresh()
}
// 页面隐藏时暂停轮询，离开页面取消在途读取，切换时间窗口丢弃旧结果。
watch(hours, () => { summary.value = null; activeBucket.value = null; refresh() }, { immediate: true })
onMounted(() => {
  interval = setInterval(autoRefresh, 15000)
  document.addEventListener('visibilitychange', autoRefresh)
})
onBeforeUnmount(() => {
  clearInterval(interval)
  controller?.abort()
  document.removeEventListener('visibilitychange', autoRefresh)
})
</script>

<template>
  <div class="mcp-monitor">
    <header class="mc-top">
      <div><button class="mc-back" aria-label="返回首页" @click="emit('navigate', 'home')"><StudioIcon name="back" /></button>
        <span>系统级模块</span><span class="mc-separator">/</span><strong>MCP 监控</strong></div>
      <UserMenu />
    </header>
    <main class="mc-main">
      <div class="mc-heading">
        <div><h1>MCP 监控</h1><p>游戏研发 MCP 服务的调用记录、接口和连通状态</p></div>
        <div class="mc-refresh">
          <label><input v-model="auto" type="checkbox"> 每 15 秒刷新</label>
          <button class="mc-btn" :disabled="busy" @click="refresh"><StudioIcon name="refresh" :size="15" />{{ busy ? '刷新中' : '刷新' }}</button>
        </div>
      </div>
      <p v-if="error" class="mc-error" role="alert">读取概览失败 · {{ error }}</p>
      <div class="mc-overview-head">
        <h2>调用概览</h2>
        <div class="mc-range" role="group" aria-label="统计时段">
          <button v-for="range in ranges" :key="range.hours" :aria-pressed="hours === range.hours"
                  @click="hours = range.hours">{{ range.label }}</button>
        </div>
      </div>
      <div class="mc-metrics">
        <article><div><span>调用总数</span><StudioIcon name="activity" /></div>
          <strong>{{ summary?.total?.toLocaleString() ?? '—' }}</strong><small>传输探测不计入总数、成功率和趋势</small></article>
        <article><div><span>成功率</span><StudioIcon name="check" /></div>
          <strong>{{ summary?.success_rate == null ? '—' : summary.success_rate + '%' }}</strong>
          <small>{{ summary ? '失败或鉴权拒绝 ' + summary.failed + ' 次' : '—' }}</small></article>
        <article><div><span>平均耗时</span><StudioIcon name="clock" /></div>
          <strong>{{ summary?.mean_ms ?? '—' }}<em v-if="summary?.mean_ms != null">ms</em></strong><small>服务端处理时间</small></article>
        <article><div><span>活跃客户端</span><StudioIcon name="desktop" /></div>
          <strong>{{ summary?.clients ?? '—' }}</strong><small>{{ summary ? '已配置 ' + summary.configured_clients + ' 个客户端' : '—' }}</small></article>
      </div>

      <div class="mc-panels">
        <section class="mc-card mc-chart">
          <div class="mc-card-head"><h2>调用趋势</h2><div class="mc-legend"><span>成功</span><span>异常</span></div></div>
          <div v-if="summary" class="mc-plot">
            <div class="mc-axis"><span>{{ peak }}</span><span>0</span></div>
            <div class="mc-bars" aria-label="分时调用量">
              <button v-for="(bucket, index) in summary.trend" :key="index" class="mc-bar-slot"
                      :aria-label="bucketLabel(bucket)" :title="bucketLabel(bucket)"
                      @focus="activeBucket = index" @blur="activeBucket = null"
                      @mouseenter="activeBucket = index" @mouseleave="activeBucket = null" @click="activeBucket = index">
                <span class="mc-bar failed" :style="{ height: (bucket.failed / peak * 100) + '%' }"></span>
                <span class="mc-bar" :style="{ height: ((bucket.total - bucket.failed) / peak * 100) + '%' }"></span>
              </button>
            </div>
          </div>
          <div v-if="summary" class="mc-xaxis"><span>{{ stamp(summary.trend[0].at, hours >= 24) }}</span><span>{{ stamp(summary.as_of, hours >= 24) }}</span></div>
          <small class="mc-chart-note">{{ selectedBucket ? bucketLabel(selectedBucket) : summary?.total ? '更新于 ' + stamp(summary.as_of) : summary ? '所选时段暂无调用' : '正在读取统计…' }}</small>
        </section>
        <section class="mc-card mc-connect">
          <div class="mc-card-head"><h2>服务连通性</h2>
            <button class="mc-btn mc-primary" :disabled="!summary?.enabled || probing" @click="check">
              <StudioIcon name="activity" :size="15" />{{ probing ? '检测中…' : '检测连通性' }}
            </button>
          </div>
          <p v-if="summary && !summary.enabled" class="mc-disabled">本实例未启用 MCP 服务，仍可查看已有调用记录。</p>
          <template v-else>
            <p class="mc-url">{{ summary?.public_url || '正在读取服务配置…' }}</p>
            <dl class="mc-checks">
              <div v-for="(label, key) in { entry: '对外入口', protocol: '本机协议' }" :key="key">
                <dt>{{ label }}</dt><dd><i class="mc-dot" :class="probe ? probe[key].ok ? 'good' : 'bad' : ''"></i>
                  {{ probe ? probe[key].detail : '尚未检测' }}</dd>
              </div>
              <div><dt>客户端握手</dt><dd>{{ summary?.last_handshake ? summary.last_handshake.client + ' · ' + stamp(summary.last_handshake.at, true) : '近 7 天暂无握手记录' }}</dd></div>
            </dl>
            <small v-if="probe" class="mc-check-time">上次检测 {{ stamp(probe.at, true) }} · 由服务端发起</small>
          </template>
          <p v-if="probeError" class="mc-error" role="alert">{{ probeError }}</p>
        </section>
      </div>

      <McpUploadedGames :revision="revision" />

      <section class="mc-card mc-lower">
        <nav class="mc-tabs" aria-label="监控明细">
          <button :aria-pressed="tab === 'calls'" @click="showCalls()">调用记录</button>
          <button :aria-pressed="tab === 'catalog'" @click="tab = 'catalog'">接口目录</button>
        </nav>
        <McpCallLog v-if="tab === 'calls'" :hours="hours" :revision="revision" :initial-query="initialQuery" />
        <McpInterfaceCatalog v-else @calls="showCalls" />
      </section>
    </main>
  </div>
</template>

