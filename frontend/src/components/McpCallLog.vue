<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { request } from '../api/http.js'

const props = defineProps({
  hours: { type: Number, required: true },
  revision: { type: Number, required: true },
  initialQuery: { type: String, default: '' },
})
const kind = ref('')
const status = ref('')
const minMs = ref(0)
const query = ref(props.initialQuery)
const search = ref(query.value)
const exactOperation = ref(props.initialQuery)
const cursors = ref([null])
const items = ref([])
const nextCursor = ref(null)
const busy = ref(false)
const error = ref('')
let timer, controller
const kinds = { tool: '工具', http: 'HTTP', protocol: '协议' }
// 列表和筛选共用服务端状态；HTTP 状态码只作为明细展示。
const outcomes = { ok: '成功', error: '失败', denied: '鉴权拒绝', probe: '传输探测' }
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
})

async function load(clear = false) {
  controller?.abort()
  const current = new AbortController()
  controller = current
  if (clear) { items.value = []; nextCursor.value = null }
  busy.value = true
  error.value = ''
  const params = new URLSearchParams({ hours: props.hours })
  if (status.value) params.set('status', status.value)
  if (kind.value) params.set('kind', kind.value)
  if (minMs.value) params.set('min_ms', minMs.value)
  if (exactOperation.value) params.set('operation', exactOperation.value)
  else if (search.value.trim()) params.set('q', search.value.trim())
  const before = cursors.value.at(-1)
  if (before) params.set('before', before)
  try {
    const result = await request('/mcp-monitor/events?' + params, { signal: current.signal })
    if (!current.signal.aborted) { items.value = result.items; nextCursor.value = result.next_cursor }
  } catch (cause) {
    if (!current.signal.aborted) error.value = cause.message
  } finally {
    if (!current.signal.aborted) busy.value = false
  }
}

// 修改筛选从第一页开始；查看较早记录时保留游标，自动刷新不会移动正在阅读的行。
watch(query, value => {
  clearTimeout(timer)
  timer = setTimeout(() => { exactOperation.value = ''; search.value = value }, 250)
})
watch([() => props.hours, status, kind, minMs, search, exactOperation], () => { cursors.value = [null]; load(true) }, { immediate: true })
watch(() => props.revision, () => { if (cursors.value.length === 1) load() })
function page(older) {
  if (older) cursors.value.push(nextCursor.value)
  else cursors.value.pop()
  load(true)
}
function reset() { status.value = ''; kind.value = ''; minMs.value = 0; query.value = ''; search.value = ''; exactOperation.value = '' }
onBeforeUnmount(() => { clearTimeout(timer); controller?.abort() })
</script>

<template>
  <div class="mc-log">
    <div class="mc-filters">
      <input v-model="query" type="search" aria-label="按接口或客户端搜索调用" placeholder="搜索接口或客户端" maxlength="128">
      <select v-model="kind" aria-label="调用类型">
        <option value="">全部类型</option><option v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</option>
      </select>
      <select v-model="status" aria-label="调用结果">
        <option value="">全部结果</option><option v-for="(label, key) in outcomes" :key="key" :value="key">{{ label }}</option>
      </select>
      <select v-model.number="minMs" aria-label="最短耗时">
        <option :value="0">全部耗时</option><option :value="100">至少 100 ms</option>
        <option :value="1000">至少 1 秒</option><option :value="5000">至少 5 秒</option>
      </select>
      <button v-if="kind || status || query || minMs" class="mc-link" @click="reset">重置筛选</button>
    </div>
    <p v-if="error" class="mc-error" role="alert">{{ error }} <button class="mc-link" @click="load()">重试</button></p>
    <div v-if="items.length" class="mc-table-wrap">
      <table class="mc-table">
        <caption class="mc-sr">按完成时间显示的 MCP 调用记录</caption>
        <thead><tr><th>时间</th><th>接口 / 方法</th><th>客户端</th><th>结果</th><th>耗时</th></tr></thead>
        <tbody><tr v-for="item in items" :key="item.id">
          <td class="mc-time">{{ dateFormat.format(item.at * 1000) }}</td>
          <td><span class="mc-kind">{{ kinds[item.kind] }}</span><code>{{ item.operation }}</code></td>
          <td>{{ item.client || '未识别' }}</td>
          <td><span class="mc-pill" :class="item.status">{{ outcomes[item.status] }}</span>
            <small v-if="item.detail" class="mc-detail">{{ item.detail }}</small></td>
          <td class="mc-time">{{ item.duration_ms }} ms</td>
        </tr></tbody>
      </table>
    </div>
    <p v-else-if="!error" class="mc-empty" role="status">
      {{ busy ? '正在读取调用记录…' : (kind || status || minMs || search) ? '没有匹配的调用记录' : '所选时段暂无调用记录' }}
    </p>
    <div class="mc-pager">
      <small>按完成时间倒序 · 可查最近 7 天</small>
      <div v-if="nextCursor || cursors.length > 1">
        <button class="mc-link" :disabled="busy || cursors.length === 1" @click="page(false)">上一页</button>
        <span>第 {{ cursors.length }} 页</span>
        <button class="mc-link" :disabled="busy || !nextCursor" @click="page(true)">下一页</button>
      </div>
    </div>
  </div>
</template>
