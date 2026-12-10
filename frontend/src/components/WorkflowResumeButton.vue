<script setup>
import { computed, ref, watch } from 'vue'
import { DEFAULT_MODEL_ID, fetchWorkflowRuntime, savedWorkflowModel } from '../api/workflow.js'

const props = defineProps({ run: Object, busy: Boolean, pending: Boolean, label: { type: String, default: '继续任务' } })
const emit = defineEmits(['resume'])
const expanded = ref(false)
const provider = ref('api-key'), selected = ref(''), models = ref([]), loading = ref(false), error = ref('')
const current = computed(() => props.run ? savedWorkflowModel(props.run) : null)
const canSwitch = computed(() => ['failed', 'cancelled', 'interrupted'].includes(props.run?.status))

// 每个检查点单独选择。轮询同一运行时保留选择，切换任务或轮次时恢复默认。
watch([() => props.run?.id, () => props.run?.attempt, canSwitch], () => {
  expanded.value = false
})
function toggleModel() {
  if (!expanded.value) provider.value = current.value.provider
  expanded.value = !expanded.value
}
watch([expanded, provider], async ([open, source], _, onCleanup) => {
  selected.value = ''
  models.value = []
  error.value = ''
  if (!open) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  loading.value = true
  try {
    // 默认继续不查询模型目录。主动切换后，从服务器获取该来源实际支持的模型。
    const runtime = await fetchWorkflowRuntime(source, DEFAULT_MODEL_ID, { signal: controller.signal })
    if (controller.signal.aborted) return
    models.value = (runtime.models || []).map(item => typeof item === 'string' ? { id: item, name: item } : item)
    if (!models.value.length) error.value = runtime.error || '此来源暂时没有可选模型。'
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause.message || '无法读取模型目录。'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
})
function resume() {
  // 不选新模型时省略请求体，让服务端沿用该轮的真实身份，项目默认值可能与其不同。
  emit('resume', expanded.value ? { model_provider: provider.value, model_id: selected.value } : undefined)
}
</script>

<template>
  <div class="checkpoint-control">
    <div v-if="expanded && canSwitch" class="checkpoint-model">
      <span>当前模型 · {{ current.id }}</span>
      <label>模型来源
        <select v-model="provider" aria-label="恢复模型来源" :disabled="busy">
          <option value="api-key">服务器 API Key</option><option value="codex-login">Codex CLI</option>
        </select>
      </label>
      <label>恢复模型
        <select v-model="selected" aria-label="恢复模型" :disabled="busy || loading">
          <option value="">{{ loading ? '正在读取模型…' : '请选择模型' }}</option>
          <option v-for="item in models" :key="item.id" :value="item.id">{{ item.name || item.label || item.id }}</option>
        </select>
      </label>
      <small v-if="error" role="alert">{{ error }}</small>
    </div>
    <div class="checkpoint-actions">
      <button v-if="canSwitch" type="button" class="model-toggle" :aria-expanded="expanded" :disabled="busy" @click="toggleModel">
        {{ expanded ? '沿用原模型' : '更换模型' }}
      </button>
      <button type="button" class="task-action-button checkpoint-submit" :disabled="busy || pending || (expanded && !selected)" :aria-busy="pending" @click="resume">
        {{ pending ? '正在继续…' : label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.checkpoint-control { max-width: 100%; min-width: 0; }
.checkpoint-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.checkpoint-actions button { font: inherit; font-size: 12px; cursor: pointer; }
.model-toggle { padding: 6px 2px; color: inherit; background: transparent; border: 0; text-decoration: underline; text-underline-offset: 3px; }
.checkpoint-submit { min-height: 38px; padding: 7px 13px; color: #d6f2e3; background: #244a3b; border: 1px solid #57856f; border-radius: 8px; }
.checkpoint-actions button:disabled { opacity: .6; cursor: default; }
.checkpoint-model { display: grid; min-width: 0; gap: 6px; margin-bottom: 8px; font-size: 12px; }
.checkpoint-model label { display: grid; gap: 3px; }
.checkpoint-model select { width: 100%; min-width: 0; max-width: 260px; padding: 5px; font: inherit; }
.checkpoint-model small { overflow-wrap: anywhere; }
</style>
