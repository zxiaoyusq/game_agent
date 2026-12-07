<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { request } from '../api/http.js'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({ revision: { type: Number, required: true } })
const inventory = ref(null)
const error = ref('')
const query = ref('')
const visibleCount = ref(5)
const sourceNames = { project: '工程上传', reference: '参考资料上传' }
const time = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
})
let controller

const matching = computed(() => {
  const term = query.value.trim().toLowerCase()
  return (inventory.value?.items || []).filter(game => game.name.toLowerCase().includes(term)
    || game.uploads.some(upload => [upload.filename, upload.client].some(text => text.toLowerCase().includes(term))))
})
function size(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KiB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MiB'
}
function sources(game) {
  return [...new Set(game.uploads.map(upload => sourceNames[upload.source]))].join('、')
}
// 调用时段只适用于流量图，上传清单始终使用完整收据。刷新时保留已展开的游戏和搜索条件。
async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  try {
    const result = await request('/mcp-monitor/uploaded-games', { signal: current.signal })
    if (!current.signal.aborted) { inventory.value = result; error.value = '' }
  } catch (cause) {
    if (!current.signal.aborted) error.value = cause.message
  }
}
watch(() => props.revision, load, { immediate: true })
watch(query, () => { visibleCount.value = 5 })
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <section class="mc-card mc-games" aria-labelledby="mc-games-heading">
    <div class="mc-games-head">
      <div>
        <h2 id="mc-games-heading">已上传游戏</h2>
        <p v-if="inventory" class="mc-game-totals" title="同名游戏归并，内容相同的游戏包只计一次">
          累计 <strong>{{ inventory.total_games }}</strong> 款游戏 · <strong>{{ inventory.total_packages }}</strong> 个不同游戏包
        </p>
      </div>
      <div class="mc-filters"><input v-model="query" type="search" aria-label="搜索已上传游戏" placeholder="搜索游戏、文件名或客户端"></div>
    </div>
    <p v-if="error" class="mc-error" role="alert">{{ error }} <button class="mc-link" @click="load">重试</button></p>
    <p v-if="inventory?.unreadable_packages" class="mc-unreadable">有 {{ inventory.unreadable_packages }} 个上传文件暂时无法读取，部分名称可能缺失。</p>
    <div v-if="matching.length">
      <details v-for="game in matching.slice(0, visibleCount)" :key="game.name" class="mc-uploaded-game">
        <summary>
          <span class="mc-game-name"><StudioIcon name="game" :size="17" /><strong>{{ game.name }}</strong></span>
          <span class="mc-game-source">{{ sources(game) }}</span>
          <span>{{ game.package_count }} 个包</span>
          <span class="mc-game-date">最近上传 {{ game.uploads[0].estimated_time ? '约 ' : '' }}{{ time.format(game.uploads[0].uploaded_at * 1000) }}</span>
          <StudioIcon name="chevron" :size="15" />
        </summary>
        <div class="mc-table-wrap">
          <table class="mc-table">
            <caption class="mc-sr">{{ game.name }} 的上传记录</caption>
            <thead><tr><th>上传文件</th><th>来源</th><th>客户端</th><th>大小</th><th>上传时间</th></tr></thead>
            <tbody><tr v-for="(upload, index) in game.uploads" :key="index">
              <td>{{ upload.filename }}</td><td>{{ sourceNames[upload.source] }}</td><td>{{ upload.client }}</td>
              <td class="mc-time">{{ size(upload.bytes) }}</td>
              <td class="mc-time" :title="upload.estimated_time ? '历史工程使用收据文件的保存时间' : undefined">
                {{ upload.estimated_time ? '约 ' : '' }}{{ time.format(upload.uploaded_at * 1000) }}
              </td>
            </tr></tbody>
          </table>
        </div>
      </details>
      <button v-if="matching.length > visibleCount" class="mc-link mc-more-games" @click="visibleCount += 5">显示更多游戏（剩余 {{ matching.length - visibleCount }} 款）</button>
    </div>
    <p v-else-if="!error" class="mc-empty" role="status">{{ !inventory ? '正在读取上传清单…' : query.trim() ? '没有匹配的游戏' : '暂无通过 MCP 上传的游戏' }}</p>
  </section>
</template>
