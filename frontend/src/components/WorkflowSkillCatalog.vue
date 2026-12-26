<script setup>
import { computed, ref } from 'vue'

// 任务偏好与管理页共用轻量目录。浏览条目不读取正文，也不将列表传给模型。
const props = defineProps({
  skills: { type: Array, default: () => [] },
  plan: Object,
})
const emit = defineEmits(['update:plan'])
const query = ref('')
const category = ref('')
const guideLabels = { active: '简版已核对', stale: '简版待复核', outline: '章节索引', none: '原文' }
const engineLabels = { 'native-web': 'Web', unity: 'Unity', cocos: 'Cocos', godot: 'Godot', android: 'Android' }
const categories = computed(() => [...new Set(props.skills.flatMap(item => item.category_labels || []))])
const matches = computed(() => {
  const search = query.value.trim().toLowerCase()
  return props.skills.filter(item =>
    (!category.value || item.category_labels?.includes(category.value)) &&
    [item.path, item.name, item.summary, ...(item.engines || [])].join(' ').toLowerCase().includes(search))
})

function preference(path) {
  if (props.plan.skill_paths.includes(path)) return 'skill_paths'
  if (props.plan.excluded_skill_paths.includes(path)) return 'excluded_skill_paths'
  return ''
}

function choose(path, key) {
  // 指定与排除互斥，切回自动时从两个清单中移除。
  const plan = { ...props.plan }
  for (const field of ['skill_paths', 'excluded_skill_paths']) {
    plan[field] = plan[field].filter(item => item !== path)
  }
  if (key) plan[key].push(path)
  emit('update:plan', plan)
}
</script>

<template>
  <div class="skill-catalog">
    <div class="filters">
      <select v-model="category" aria-label="按分类查找 Skill">
        <option value="">全部分类</option>
        <option v-for="name in categories" :key="name">{{ name }}</option>
      </select>
      <input v-model="query" type="search" aria-label="搜索 Skill" placeholder="搜索名称、用途、引擎或路径" />
    </div>
    <small>{{ matches.length }} / {{ skills.length }} 个入口 · Token 数按文本字节估算，实际消耗随模型变化</small>
    <ul>
      <li v-for="item in matches" :key="item.path">
        <div>
          <strong>{{ item.name || item.path }}</strong>
          <small>{{ item.category_labels?.join(' / ') }} · {{ item.engines?.map(name => engineLabels[name] || name).join(' / ') || '通用' }}</small>
          <span>{{ item.summary }}</span>
          <small>{{ item.path }}</small>
          <small v-if="item.guide_status">{{ guideLabels[item.guide_status] }} · 入口约 {{ item.entry_tokens }} / 全文约 {{ item.full_tokens }} Token</small>
        </div>
        <select v-if="plan" :aria-label="'选择 ' + item.name" :value="preference(item.path)" @change="choose(item.path, $event.target.value)">
          <option value="">默认</option>
          <option value="skill_paths">指定</option>
          <option value="excluded_skill_paths">排除</option>
        </select>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.skill-catalog { margin-top: 14px; font-size: 13px; line-height: 1.55; }
.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr)); gap: 8px; margin-bottom: 8px; }
.skill-catalog select, .skill-catalog input { border-radius: 6px; padding: 8px; border: 1px solid #8a93966b; font: inherit; min-width: 0; }
small, span { display: block; opacity: .8; overflow-wrap: anywhere; }
ul { list-style: none; padding: 0; margin: 8px 0; max-height: min(420px, 50vh); overflow-y: auto; }
li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 7px 11px 0; border-top: 1px solid #8a939636; overflow-wrap: anywhere; }
.skill-catalog li select { width: 86px; flex-shrink: 0; }
</style>
