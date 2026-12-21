<script setup>
import { computed } from 'vue'
import { statusLabels, verificationLabels } from '../data/gameWorkflow.js'

const props = defineProps({ run: { type: Object, required: true } })
const versions = computed(() => props.run.milestones)
const completed = computed(() => versions.value.filter(row => row.status === 'completed').length)
const current = computed(() => versions.value.find(row => row.status === 'running'))

// 运行暂停时，版本记录仍会保留当前工作位置，用外层任务的状态描述它。
function state(row) {
  if (row.status === 'running' && props.run.status !== 'running') {
    if (props.run.status === 'completed') return '未完成'
    return statusLabels[props.run.status] || '未完成'
  }
  return statusLabels[row.status] || '待执行'
}

// 仅从本次运行已核验过的产物链接中取快照，不从名称拼下载地址。
const snapshots = computed(() => new Map(
  (props.run.artifacts || []).filter(item => item.url && item.id && !item.preview).map(item => [item.id, item]),
))
</script>

<template>
  <details class="run-versions">
    <summary>
      版本进度 · 已完成 {{ completed }}/{{ versions.length }}
      <span v-if="current"> · {{ current.name }} {{ state(current) }}</span>
    </summary>
    <ol>
      <li v-for="row in versions" :key="row.name" :class="row.status">
        <div>
          <strong>{{ row.name }}</strong>
          <span>{{ state(row) }}</span>
          <span>{{ verificationLabels[row.verification] }}</span>
          <span v-if="row.evidence_count">{{ row.evidence_count }} 项证据</span>
          <a v-if="snapshots.has(row.artifact_id)"
            :href="snapshots.get(row.artifact_id).url"
            :download="snapshots.get(row.artifact_id).name"
            :aria-label="`下载 ${row.name} 快照`">下载快照</a>
        </div>
        <p v-if="row.request">{{ row.request }}</p>
        <details v-if="row.requirements?.length">
          <summary>交付清单 · {{ row.requirements.length }} 项</summary>
          <ul>
            <li v-for="(item, index) in row.requirements" :key="index">{{ item }}</li>
          </ul>
        </details>
      </li>
    </ol>
  </details>
</template>

<style scoped>
.run-versions { margin: 0 clamp(13px, 2vw, 25px) 5px; font-size: 12px; color: #a2b7b0; flex-shrink: 0; overflow-wrap: anywhere; }
.run-versions summary { cursor: pointer; padding: 7px 2px; color: #94c8b6; }
.run-versions ol { list-style: none; padding: 0 10px; margin: 0; overflow: auto; max-height: min(25dvh, 270px); background: #192220; border-radius: 8px; }
.run-versions li { padding: 10px 0; }
.run-versions li + li { border-top: 1px solid #ffffff0d; }
.run-versions ul { padding-left: 16px; list-style: disc; }
.run-versions ul li { padding: 3px 0; border: 0; }
.run-versions li div { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; }
.run-versions strong { color: #d8e4e0; font-size: 12px; }
.run-versions p { margin: 4px 0 0; white-space: pre-wrap; line-height: 1.6; }
.run-versions a { color: #89d8ba; margin-left: auto; text-decoration: underline; }
</style>
