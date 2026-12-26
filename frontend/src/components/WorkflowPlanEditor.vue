<script setup>
import WorkflowSkillCatalog from './WorkflowSkillCatalog.vue'
const props = defineProps({
  modelValue: Object,
  skills: { type: Array, default: () => [] },
  imageService: Object,
  section: { type: String, default: 'all' },
})
const emit = defineEmits(['update:modelValue'])
function change(key, value) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}
</script>

<template>
  <section v-if="modelValue" class="plan-editor" aria-label="统一制作需求">
    <template v-if="section === 'all' || section === 'art'">
      <h3>让游戏有自己的样子</h3>
      <label v-if="imageService?.configured || modelValue.image_model">
        生图模型
        <select
          :value="modelValue.image_model || ''"
          @change="change('image_model', $event.target.value || null)"
        >
          <option value="">自动选择{{ imageService?.gateway ? ' · ' + imageService.gateway : '' }}</option>
          <option v-for="model in imageService?.models || []" :key="model" :value="model">{{ model }}</option>
          <option v-if="modelValue.image_model && !imageService?.models?.includes(modelValue.image_model)" :value="modelValue.image_model">
            {{ modelValue.image_model }}（当前未列出）
          </option>
        </select>
      </label>
      <label>
        生图 API 调用预算
        <input type="number" min="0" max="1000" step="1" placeholder="默认 20 次，填 0 禁用生图"
          :value="modelValue.image_budget" @input="change('image_budget', $event.target.value === '' ? undefined : $event.target.valueAsNumber)" />
      </label>
      <label>
        美术需求与修改范围
        <textarea
          :value="modelValue.art_requirements"
          rows="6"
          maxlength="12000"
          placeholder="参考哪款游戏、保留哪些贴图、修改哪些部分、配色与动画要求…"
          @input="change('art_requirements', $event.target.value)"
        />
      </label>
      <p>
        可在参考资料中选择美术文件，并说明哪些素材需要原样保留。
      </p>
    </template>
    <details v-if="section === 'all' || section === 'advanced'" class="advanced-plan">
      <summary>补充要求与 Skill · 指定 {{ modelValue.skill_paths.length }} 项，排除 {{ modelValue.excluded_skill_paths.length }} 项</summary>
      <label>
        补充要求
        <textarea :value="modelValue.prompt" maxlength="6000" rows="3"
          placeholder="希望保留哪些功能，如何验收本次改动？" @input="change('prompt', $event.target.value)" />
      </label>
      <label>
        Skill 选择方式
        <select :value="modelValue.skill_mode" @change="change('skill_mode', $event.target.value)">
          <option value="auto">按需推荐，可补充指定 Skill</option>
          <option value="manual">关闭自动推荐，手动指定</option>
        </select>
      </label>
      <p>自动模式最多推荐 3 个 Skill，执行中可按分类继续查找。已有工程会保留迭代规范。</p>
      <WorkflowSkillCatalog :skills="skills" :plan="modelValue" @update:plan="emit('update:modelValue', $event)" />
    </details>
  </section>
</template>

<style scoped>
.plan-editor {
  border-top: 1px solid #e0e5dc;
  padding-top: 16px;
  margin-top: 20px;
}
.plan-editor p {
  color: #687262;
  font-size: 13px;
  line-height: 1.6;
}
.plan-editor label {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 12px 0;
}
.plan-editor textarea,
.plan-editor select,
.plan-editor input:not([type='checkbox']) {
  box-sizing: border-box;
  width: 100%;
  padding: 10px;
  border: 1px solid #ccd6c5;
  border-radius: 5px;
  font: inherit;
}
.advanced-plan {
  margin: 20px 0;
}
.advanced-plan summary {
  cursor: pointer;
  line-height: 1.6;
}
</style>
