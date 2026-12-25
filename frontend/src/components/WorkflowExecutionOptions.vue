<script setup>
import { computed } from 'vue'
import StudioIcon from './StudioIcon.vue'
import { verificationLabels } from '../data/gameWorkflow.js'

const plan = defineModel({ type: Object, required: true })
defineProps({ imported: Boolean })

const options = computed(() => plan.value.execution || {})
const versions = computed(() => options.value.milestones || [])
const skipBuild = computed(() => plan.value.standalone_code && options.value.verification === 'none')
const baseline = computed(() => {
  if (options.value.baseline_path) return 'reuse'
  return options.value.baseline_mode === 'full' ? 'auto' : options.value.baseline_mode || 'auto'
})

// 保持旧模板的默认输入不变。用户第一次修改时才写入可导出的执行选项。
function update(changes) {
  plan.value = { ...plan.value, execution: { ...options.value, ...changes } }
}

function chooseMode(standalone) {
  if (standalone === !!plan.value.standalone_code) return
  // 免构建只适用于用户主动选择的独立副本，不跨模式继承。
  const execution = { ...options.value }
  delete execution.verification
  delete execution.intermediate_verification
  // 独立编码没有原型阶段，只能自动处理基线或使用现成清单。
  if (standalone && baseline.value === 'minimal') delete execution.baseline_mode
  // 切换到副本时清空发布选项。切回主工程后也必须由用户重新选择发布。
  plan.value = {
    ...plan.value, standalone_code: standalone, auto_publish: false, publish_slug: '', execution,
  }
}

function chooseVerification(verification) {
  // 选择跳过构建时，中间版本也只交付源码。
  const changes = { verification }
  if (verification === 'none') changes.intermediate_verification = 'none'
  else if (skipBuild.value) changes.intermediate_verification = 'basic'
  update(changes)
}

function chooseBaseline(mode) {
  const execution = { ...options.value, baseline_mode: mode }
  if (mode !== 'reuse') delete execution.baseline_path
  plan.value = { ...plan.value, execution }
}

function changeVersion(index, changes) {
  update({ milestones: versions.value.map((row, i) => i === index ? { ...row, ...changes } : row) })
}

function addVersion() {
  // 删除中间行后仍给新增版本分配唯一编号。
  let next = versions.value.length + 1
  while (versions.value.some(row => row.name.trim().toLowerCase() === 'r' + next)) next++
  update({ milestones: [...versions.value, { name: 'R' + next, request: '' }] })
}

function removeVersion(index) {
  const execution = { ...options.value, milestones: versions.value.filter((_, i) => i !== index) }
  if (!execution.milestones.length) delete execution.milestones
  plan.value = { ...plan.value, execution }
}
</script>

<template>
  <section class="execution-options" aria-label="执行与交付方式">
    <h3>开发方式</h3>
    <div class="mode-options">
      <button type="button" :aria-pressed="!plan.standalone_code" @click="chooseMode(false)">
        <StudioIcon name="layers" :size="18" />
        <span>四阶段制作<small>原型、美术、编码与构建交付</small></span>
      </button>
      <button type="button" :aria-pressed="!!plan.standalone_code" @click="chooseMode(true)">
        <StudioIcon name="code" :size="18" />
        <span>独立编码副本<small>直接改玩法或换皮，独立交付，不发布</small></span>
      </button>
    </div>

    <div class="policy-row">
      <label v-if="plan.standalone_code" class="creation-field">
        最终版本交付
        <select :value="skipBuild ? 'none' : 'basic'" @change="chooseVerification($event.target.value)">
          <option v-for="key in ['basic', 'none']" :key="key" :value="key">{{ verificationLabels[key] }}</option>
        </select>
      </label>
      <label v-if="imported || baseline !== 'auto'" class="creation-field">
        原工程基线
        <select :value="baseline" @change="chooseBaseline($event.target.value)">
          <option value="auto">自动判断</option>
          <option value="reuse">使用已复核的清单</option>
          <option v-if="!plan.standalone_code" value="minimal">仅检查必要项</option>
        </select>
      </label>
    </div>
    <label v-if="baseline === 'reuse'" class="creation-field">
      已复核的清单路径
      <small>相对于所选 ZIP 工程根目录。</small>
      <input required maxlength="1024" :value="options.baseline_path" placeholder="例如 docs/baseline.json"
        @input="update({ baseline_mode: 'reuse', baseline_path: $event.target.value })" />
    </label>

    <div class="version-heading">
      <h3>分版本开发 <small>{{ versions.length ? versions.length + ' / 12' : '可选，最多 12 版' }}</small></h3>
      <button type="button" :disabled="versions.length >= 12" @click="addVersion">
        <StudioIcon name="plus" :size="14" />添加版本
      </button>
    </div>
    <p class="creation-help">按列表顺序开发，每版保存快照后继续下一版。留空时按项目需求执行。</p>
    <ol v-if="versions.length" class="version-list">
      <li v-for="(row, index) in versions" :key="index">
        <label class="creation-field">
          版本名
          <input :value="row.name" maxlength="40" required :aria-label="`第 ${index + 1} 个版本名`"
            @input="changeVersion(index, { name: $event.target.value })" />
        </label>
        <label class="creation-field version-request">
          本版需求
          <textarea :value="row.request" required maxlength="2000" rows="2" placeholder="这一版要实现哪些变化？"
            :aria-label="`第 ${index + 1} 个版本需求`" @input="changeVersion(index, { request: $event.target.value })" />
        </label>
        <button type="button" class="remove-version" :aria-label="`移除第 ${index + 1} 个版本`" @click="removeVersion(index)">
          <StudioIcon name="close" :size="15" />
        </button>
        <details class="version-requirements">
          <summary>逐项交付清单 <span v-if="row.requirements?.length">· {{ row.requirements.filter(item => item.trim()).length }} 项</span></summary>
          <label class="creation-field">
            每行一项，最多 50 项，每项不超过 300 字
            <textarea :value="row.requirements?.join('\n')" rows="3" placeholder="例如，新增关卡后保留玩家存档"
              @input="changeVersion(index, { requirements: $event.target.value.split('\n') })" />
          </label>
        </details>
      </li>
    </ol>
    <label v-if="plan.standalone_code && versions.length > 1 && !skipBuild" class="creation-field">
      中间版本交付
      <select :value="options.intermediate_verification === 'none' ? 'none' : 'basic'" @change="update({ intermediate_verification: $event.target.value })">
        <option v-for="key in ['basic', 'none']" :key="key" :value="key">{{ verificationLabels[key] }}</option>
      </select>
    </label>
    <p v-if="skipBuild" class="warning">所有版本都跳过构建，仅交付工程文件。</p>
    <p v-else class="creation-help">默认只构建并核对网页入口，不自动执行测试。</p>
  </section>
</template>

<style scoped>
.execution-options { margin-bottom: 18px; padding-bottom: 16px; border-bottom: 1px solid #ffffff0d; }
.execution-options h3 { font-size: 13px; color: #c5d0d9; font-weight: 500; }
.mode-options, .policy-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 0 12px; }
.mode-options { margin: 12px 0 18px; row-gap: 10px; }
.mode-options button { display: flex; gap: 11px; padding: 14px; text-align: left; align-items: center; border: 1px solid #343d46; background: #161b21; color: #b9c7d4; border-radius: 10px; font-size: 13px; }
.mode-options button[aria-pressed="true"] { background: #1b2d2c; border-color: #458572; color: #8ce6c9; }
.mode-options button:hover { border-color: #69b6a2; }
.mode-options svg { flex-shrink: 0; }
.mode-options small { display: block; font-size: 11px; color: #92a2aa; margin-top: 4px; }
.version-heading { display: flex; gap: 12px; justify-content: space-between; align-items: center; }
.version-heading small { margin-left: 4px; color: #90a0ad; font-weight: 400; }
.version-heading button { display: inline-flex; gap: 4px; align-items: center; padding: 7px 10px; background: #3358514d; color: #88dfc1; font-size: 12px; border-radius: 7px; }
.execution-options .creation-help { margin: 4px 0 0; }
.version-list { padding: 0; margin: 14px 0; list-style: none; }
.version-list li { display: grid; grid-template-columns: minmax(90px, 18%) 1fr 30px; gap: 10px 14px; align-items: start; background: #ffffff03; border: 1px solid #ffffff0d; border-radius: 10px; padding: 14px; }
.version-list li + li { margin-top: 10px; }
.version-list li .creation-field { min-width: 0; margin: 0; }
.version-list .remove-version { padding: 7px; color: #93a3ac; }
.version-list .remove-version:hover { color: #ffafa2; }
.version-requirements { grid-column: 2; font-size: 11px; color: #99b0bc; }
.version-requirements summary { cursor: pointer; }
.version-requirements[open] summary { margin-bottom: 8px; }
.warning { color: #dfb784; font-size: 12px; margin-top: 10px; }
@media (max-width: 560px) {
  .version-list li { grid-template-columns: 1fr auto; padding: 12px; }
  .version-list .version-request, .version-requirements { grid-column: 1 / -1; }
  .remove-version { grid-column: 2; grid-row: 1; }
}
</style>
