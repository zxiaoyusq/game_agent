<script setup>
import { computed } from 'vue'
import StudioIcon from './StudioIcon.vue'
import WorkflowPlanEditor from './WorkflowPlanEditor.vue'
import WorkflowExecutionOptions from './WorkflowExecutionOptions.vue'
import { deliveryPlan, executionError, taskOptions } from '../data/gameWorkflow.js'

const props = defineProps({
  skills: Array,
  models: Array,
  runtime: Object,
  currentRunId: String,
  runs: Array,
  unavailable: Boolean,
  busy: Boolean,
})
const emit = defineEmits(['submit', 'provider-change'])
const draft = defineModel({ type: String, required: true })
const plan = defineModel('plan', { type: Object, required: true })
const model = defineModel('model', { type: String, required: true })
const provider = defineModel('provider', { type: String, required: true })
const base = defineModel('base', { type: String, required: true })
const references = defineModel('references', { type: String, required: true })

// 自动续做由服务端从当前交付版本取输入。用户显式指定的历史版本必须有可验证的工程 ZIP。
const versions = computed(() => props.runs.filter(item => item.status === 'completed' &&
  item.artifacts?.some(file => !file.preview && file.path === 'releases/modified-project.zip')))
const validation = computed(() => {
  if (base.value && !versions.value.some(item => item.id === base.value)) return '请选择可用的历史工程版本。'
  if (taskOptions(draft.value, plan.value).prompt.length > 20000) return '需求合计最多 20000 字。'
  return executionError(deliveryPlan(plan.value).execution, true)
})
const canSend = computed(() => !props.busy && !props.unavailable && !validation.value && !!draft.value.trim())
</script>

<template>
  <form class="revision-composer" aria-label="继续项目" @submit.prevent="canSend && emit('submit')">
    <div class="revision-heading">
      <label for="workflow-revision-input"><StudioIcon name="spark" :size="15" />继续这个项目</label>
      <span>{{ model }}</span>
    </div>
    <details>
      <summary>任务设置 · {{ base ? '指定版本 ' + base.slice(0, 8) : currentRunId ? '当前版本 ' + currentRunId.slice(0, 8) : '自动选择工程' }}</summary>
      <label v-if="versions.length">
        开发起点
        <select v-model="base">
          <option value="">自动续做当前版本</option>
          <option v-for="item in versions" :key="item.id" :value="item.id">
            {{ item.id.slice(0, 8) }} · {{ item.id === currentRunId ? '当前版本' : item.created_at }}
          </option>
        </select>
      </label>
      <label>
        模型来源
        <select v-model="provider" @change="emit('provider-change')">
          <option value="api-key">服务器 API Key</option>
          <option value="codex-login">Codex CLI</option>
        </select>
      </label>
      <label>
        本次模型
        <select v-model="model"><option v-for="item in models" :key="item.id" :value="item.id">{{ item.name }}</option></select>
      </label>
      <label>
        参考资料路径（可选，每行一项）
        <textarea v-model="references" rows="2" />
      </label>
      <label class="autonomy"><input v-model="plan.autonomous" type="checkbox" />AI 自主决策</label>
      <WorkflowExecutionOptions v-model="plan" imported />
      <WorkflowPlanEditor v-model="plan" :skills="skills" :image-service="runtime?.capabilities?.image_service" />
    </details>
    <div class="revision-input-box">
      <textarea id="workflow-revision-input" v-model="draft" aria-label="修改建议"
        placeholder="例如，保留现有动画，把主角换成熊猫，再加一个关卡…" rows="2" maxlength="20000" />
      <div class="revision-input-actions">
        <span>{{ busy ? '任务结束后即可继续' : '确认后启动新任务，原版本保留' }}</span>
        <small>{{ draft.length }}/20000</small>
        <button type="submit" :disabled="!canSend" aria-label="提交续做任务">
          <StudioIcon name="arrow" :size="15" />开始
        </button>
      </div>
    </div>
    <p v-if="validation || unavailable" role="alert">{{ validation || runtime?.error || '正在核对模型配置，请稍候或切换模型。' }}</p>
  </form>
</template>

<style scoped>
details { margin: 8px 0; font-size: 12px; color: #aac2b6; }
summary { cursor: pointer; color: #95b6ac; }
details :deep(label) { display: grid; gap: 7px; margin: 12px 0; }
details :deep(select), details :deep(textarea), details :deep(input:not([type="checkbox"])) { min-width: 0; width: 100%; background: #121a19; border: 1px solid #3d5149; border-radius: 6px; padding: 8px; font: inherit; color: inherit; }
details :deep(.plan-editor p) { color: #94aca4; font-size: 11px; }
details .autonomy { display: flex; gap: 8px; }
.revision-composer { min-width: 0; }
.revision-heading, .revision-heading label, .revision-input-actions, .revision-input-actions button {
  display: flex;
  align-items: center;
}
.revision-heading { justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.revision-heading label { gap: 7px; font-size: 12px; color: #c1d9cf; }
.revision-heading label svg { color: #80cbb1; }
.revision-heading > span { font-size: 10px; color: #8bb8a7; padding: 3px 7px; background: #70ceb40c; border: 1px solid #70ceb421; border-radius: 5px; }
.revision-input-box { border: 1px solid #73af982e; background: #121a19; border-radius: 11px; overflow: hidden; transition: border-color .15s; }
.revision-input-box:focus-within { border-color: #70ceb482; }
.revision-input-box textarea { display: block; width: 100%; min-height: 68px; max-height: 120px; resize: none; border: 0; background: transparent; padding: 12px 13px 6px; color: #d3e6de; font: inherit; font-size: 12px; line-height: 1.7; }
.revision-composer .revision-input-box textarea:focus-visible { outline: none; }
.revision-input-box textarea::placeholder { color: #718b80; }
.revision-input-actions { gap: 8px; padding: 6px 10px 10px; }
.revision-input-actions > span { color: #6e897d; font-size: 9px; }
.revision-input-actions small { margin-left: auto; color: #769486; font-size: 9px; }
.revision-input-actions button { gap: 5px; padding: 7px 11px; border-radius: 7px; background: #70ceb4; color: #143d30; font-size: 11px; font-weight: 600; }
.revision-input-actions button:hover:not(:disabled) { background: #8bddc6; }
.revision-composer > p { margin: 7px 0 0; color: #7c9a8b; font-size: 10px; line-height: 1.5; }
@media (max-width: 380px) {
  .revision-input-actions > span { font-size: 8px; }
}
</style>
