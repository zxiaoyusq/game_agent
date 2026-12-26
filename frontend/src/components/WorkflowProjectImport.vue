<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { request, apiFetch } from '../api/http.js'

const props = defineProps({ brief: { type: Object, required: true }, modelValue: { type: Object, default: null } })
const emit = defineEmits(['update:modelValue', 'request-intent', 'pending'])
const url = defineModel('url', { type: String, default: '' })
const explicit = ref(false)
const checking = ref(false)
const busy = ref(false)
const error = ref('')
const inspection = ref(null)
const upload = ref(null)
const projectRoot = ref(null)
const outputDir = ref('')
const preserve = ref('')
const targetEngine = ref('')
let timer
let version = 0
const selected = computed(() => inspection.value && !inspection.value.needs_root && (inspection.value.importable ?? inspection.value.supported))

// 意图来自用户需求，服务端执行相同检查；上传文件本身不会切换开发模式。
watch(() => [props.brief.idea, props.brief.scope], () => {
  clearTimeout(timer)
  checking.value = true
  const current = ++version
  timer = setTimeout(async () => {
    try {
      const result = await request('/workflow/project-imports/intent', { method: 'POST', body: { brief: props.brief } })
      if (current !== version) return
      explicit.value = result.explicit
      syncSelection()
    } catch (cause) {
      if (current === version) { explicit.value = false; error.value = cause.message; syncSelection() }
    } finally { if (current === version) checking.value = false }
  }, 250)
}, { immediate: true })
onBeforeUnmount(() => { clearTimeout(timer); version++ })

function syncSelection() {
  emit('update:modelValue', explicit.value && selected.value ? {
    upload_id: upload.value.upload_id, project_root: projectRoot.value, output_dir: outputDir.value,
    ...(targetEngine.value ? { target_engine: targetEngine.value } : {}),
    entry: 'index.html', preserve_paths: preserve.value.split('\n').map(line => line.trim()).filter(Boolean),
  } : null)
}
watch([outputDir, preserve, targetEngine], syncSelection)
// 上传或切换工程根目录期间禁止把未就绪的原包误当成从零创建。
watch(() => busy.value || !!upload.value && (checking.value || !explicit.value || !selected.value),
  pending => emit('pending', pending))

function removeUpload() {
  upload.value = null
  inspection.value = null
  projectRoot.value = null
  outputDir.value = ''
  targetEngine.value = ''
  preserve.value = ''
  error.value = ''
  syncSelection()
}

async function inspect(root) {
  const currentUpload = upload.value.upload_id
  const query = root === undefined ? '' : '?' + new URLSearchParams({ project_root: root })
  const result = await request(`/workflow/project-imports/${currentUpload}${query}`)
  if (upload.value?.upload_id !== currentUpload || (root !== undefined && projectRoot.value !== root)) return
  inspection.value = result
  if (!inspection.value.needs_root) {
    projectRoot.value = inspection.value.project_root
    outputDir.value = inspection.value.suggested_output_dir
  }
  syncSelection()
}
async function chooseRoot() {
  inspection.value = { ...inspection.value, needs_root: true }; syncSelection()
  try { await inspect(projectRoot.value) } catch (cause) { error.value = cause.message }
}
async function chooseFile(event) {
  const file = event.target.files?.[0]
  if (!file || !explicit.value) return
  error.value = ''; inspection.value = null; upload.value = null; projectRoot.value = null; syncSelection()
  if (!file.name.toLowerCase().endsWith('.zip') || file.size > 500000000) {
    error.value = '只接受 ZIP 工程，单文件最大 500 MB。'; return
  }
  busy.value = true
  try {
    const query = new URLSearchParams({ filename: file.name, request_id: crypto.randomUUID() })
    const response = await apiFetch(`/api/workflow/project-imports/upload?${query}`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
    })
    const value = await response.json()
    if (!response.ok) throw new Error(value.detail || value.error || '工程上传失败')
    upload.value = value
    await inspect()
  } catch (cause) { error.value = cause.message }
  finally { busy.value = false; event.target.value = '' }
}
</script>

<template>
  <section class="project-import-card" aria-label="已有工程导入">
    <div class="import-heading"><div><span class="import-eyebrow">CONTINUE YOUR GAME</span><h3>在原来的游戏上，继续创造</h3></div><span class="import-badge">ZIP · 最大 500 MB</span></div>
    <p>保留原工程与功能，按你的需求改玩法、换皮或增加功能。导入 Web 工程后，可在「执行与交付」中设置基线和交付方式。</p>
    <label v-if="!upload && !busy" class="import-url">
      已有游戏链接（可选）
      <input v-model.trim="url" type="url" maxlength="2048" placeholder="https://… 或在下方选择游戏工程 ZIP" />
    </label>
    <button v-if="upload && !busy" type="button" class="remove-upload" @click="removeUpload">移除所选工程</button>
    <button v-if="!url && !explicit" type="button" class="import-enable" @click="emit('request-intent')">基于上传工程继续开发</button>
    <template v-else-if="!url">
      <label class="import-upload"><input type="file" accept=".zip,application/zip" :disabled="busy" @change="chooseFile" /><strong>{{ busy ? '正在上传并检查工程…' : '选择游戏工程 ZIP' }}</strong><span>{{ upload?.filename || '仅上传源代码、素材和项目配置；依赖与缓存会跳过' }}</span></label>
      <div v-if="inspection" class="import-summary">
        <p>{{ inspection.file_count }} 个文件 · 已跳过 {{ inspection.skipped_count }} 个依赖、缓存或凭据文件</p>
        <label v-if="inspection.candidates.length > 1">工程根目录<select v-model="projectRoot" @change="chooseRoot"><option disabled :value="null">请选择</option><option v-for="root in inspection.candidates" :key="root" :value="root">{{ root || 'ZIP 根目录' }}</option></select></label>
        <p v-else>工程根目录：{{ projectRoot || 'ZIP 根目录' }}</p>
        <template v-if="inspection.engine_profile">
          <p><strong>{{ inspection.engine_profile.engine_label }} · {{ inspection.engine_profile.form_label }}</strong>
            <span v-if="inspection.engine_profile.editor_version"> · {{ inspection.engine_profile.editor_version }}</span></p>
          <p>{{ inspection.engine_profile.editable_scope }} {{ inspection.engine_profile.build_note }}</p>
          <details v-if="inspection.engine_profile.evidence.length"><summary>识别依据</summary>
            <p v-for="item in inspection.engine_profile.evidence" :key="item.path + item.marker"><code>{{ item.path }}</code> · {{ item.marker }}</p>
          </details>
        </template>
        <p v-if="inspection.importable === false || !inspection.candidates.length" role="alert">请检查所选目录是否包含 Web 入口或完整的编辑器源码。</p>
        <template v-if="selected">
          <label v-if="inspection.supported">原构建输出目录<input v-model="outputDir" placeholder="静态工程留空；Vite 通常为 dist" /></label>
          <label>目标引擎<select v-model="targetEngine"><option value="">沿用原工程</option><option value="cocos">迁移到 Cocos</option><option value="unity">迁移到 Unity</option><option value="native-web">迁移到原生 Web</option></select></label>
          <label>必须原样保留的文件（可选，每行一项）<textarea v-model="preserve" rows="2" placeholder="例如 assets/original-logo.png" /></label>
          <p class="import-ready">{{ inspection.supported ? '已识别运行入口，可以在原工程上继续开发。' : '保存后可以分析或处理素材。需要编辑器构建时按工程实际条件执行。' }}</p>
        </template>
      </div>
    </template>
    <p v-if="error" class="import-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.import-url { display: grid; gap: 8px; margin: 15px 0; color: #b7cbbb; font-size: 12px; }
.import-url input { min-width: 0; box-sizing: border-box; width: 100%; border: 1px solid #3d5149; border-radius: 8px; padding: 10px; font: inherit; color: #e2ece7; background: #121b19; }
.remove-upload { margin: 12px 0; color: #f2ac99; font-size: 12px; }

.project-import-card { margin: 28px 0; padding: 25px 28px; border: 1px solid #374442; border-radius: 18px; background: linear-gradient(120deg,#1b2524,#1c2025); color: #e2ece7; }
.import-heading { display:flex; align-items:center; justify-content:space-between; gap:16px; }.import-heading h3 { margin:8px 0; font-size:21px; }.import-eyebrow { font-size:10px; letter-spacing:2px; color:#6ed4bb; }.import-badge { font-size:11px; white-space:nowrap; border:1px solid #3b514b; padding:7px 10px; border-radius:20px; color:#a7c6ba; }
.project-import-card p { font-size:13px; color:#a9b8b0; line-height:1.7; }.import-enable { background:#7ce2c2; color:#15372b; border:0; border-radius:9px; padding:11px 17px; cursor:pointer; font-weight:600; }.import-upload { display:flex; position:relative; flex-direction:column; gap:8px; padding:26px; border:1px dashed #57796c; border-radius:12px; text-align:center; cursor:pointer; }.import-upload input { position:absolute; inset:0; opacity:0; cursor:pointer; }.import-upload span { color:#a9b8b0; font-size:12px; }.import-summary label { display:flex; flex-direction:column; gap:8px; margin-top:14px; font-size:12px; }.import-summary input,.import-summary select,.import-summary textarea { background:#121b19; color:#e2ece7; border:1px solid #3d5149; border-radius:8px; padding:10px; }.project-import-card .import-ready { color:#7ce2c2; }.project-import-card .import-error { color:#ffb3a4; }@media(max-width:600px){.project-import-card{padding:18px}.import-heading{align-items:flex-start;flex-direction:column}.import-heading h3{font-size:19px}}
</style>
