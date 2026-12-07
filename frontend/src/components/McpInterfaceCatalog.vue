<script setup>
import { computed, onMounted, ref } from 'vue'
import { request } from '../api/http.js'

const emit = defineEmits(['calls'])
const interfaces = ref([])
const query = ref('')
const kind = ref('')
const busy = ref(false)
const error = ref('')
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return interfaces.value.filter(item => (!kind.value || item.kind === kind.value)
    && (item.name + ' ' + item.description).toLowerCase().includes(term))
})
async function load() {
  busy.value = true
  error.value = ''
  try { interfaces.value = (await request('/mcp-monitor/interfaces')).items }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <div>
    <div class="mc-filters">
      <input v-model="query" type="search" aria-label="搜索接口目录" placeholder="搜索接口名称或说明">
      <select v-model="kind" aria-label="接口类型">
        <option value="">全部接口</option><option value="tool">MCP 工具</option><option value="http">HTTP 接口</option>
      </select>
      <span v-if="!busy && !error" class="mc-count">{{ filtered.length }} 个接口</span>
    </div>
    <p v-if="error" class="mc-error" role="alert">{{ error }} <button class="mc-link" @click="load">重试</button></p>
    <p v-else-if="!filtered.length" class="mc-empty" role="status">{{ busy ? '正在读取已注册接口…' : interfaces.length ? '没有匹配的接口' : '当前没有已注册的 MCP 接口' }}</p>
    <details v-for="item in filtered" :key="item.name" class="mc-interface">
      <summary>
        <span class="mc-kind">{{ item.kind === 'tool' ? '工具' : 'HTTP' }}</span>
        <code>{{ item.name }}</code>
        <span class="mc-access" :class="{ write: item.readonly === false }">
          {{ item.readonly == null ? '未标注' : item.readonly ? '只读' : '写入' }}
        </span>
      </summary>
      <div class="mc-interface-body">
        <p>{{ item.description }}</p>
        <div v-if="item.parameters.length" class="mc-params">
          <span>{{ item.kind === 'http' ? '路径参数' : '输入参数' }}</span>
          <span v-for="param in item.parameters" :key="param.name" class="mc-param">
            <code>{{ param.name }}</code>{{ param.required ? '必填' : '选填' }}
          </span>
        </div>
        <button class="mc-link" @click="emit('calls', item.name)">查看该接口的调用 →</button>
      </div>
    </details>
  </div>
</template>
