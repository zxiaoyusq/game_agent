<script setup>
import { computed, ref } from 'vue'
import StudioIcon from './StudioIcon.vue'

const props = defineProps({
  project: { type: Object, required: true },
  publishing: Boolean,
  canPublish: Boolean,
  blocked: String,
  error: String,
})
const slug = defineModel({ type: String, required: true })
const emit = defineEmits(['open', 'confirm'])
const dialog = ref(null)
const previousVersion = ref('')
const publication = computed(() => props.project.publication)
// 已有的公开链接始终可查。只有服务端返回新的发布记录，才展示发布完成。
const completed = computed(() => !props.error && !props.publishing && publication.value?.url
  && publication.value.published_at !== previousVersion.value)

function open() {
  previousVersion.value = publication.value?.published_at
  emit('open')
  dialog.value.showModal()
}
function close() {
  if (!props.publishing) dialog.value.close()
}
</script>

<template>
  <button type="button" class="publish-trigger" aria-haspopup="dialog" @click="open">
    <StudioIcon name="upload" :size="15" />一键发布
  </button>
  <dialog ref="dialog" aria-labelledby="publish-title" @cancel.prevent="close" @click.self="close">
    <header>
      <StudioIcon name="upload" :size="16" />
      <h2 id="publish-title">{{ completed ? '游戏已发布' : '发布试玩版本' }}</h2>
      <button type="button" aria-label="关闭发布窗口" :disabled="publishing" @click="close">
        <StudioIcon name="close" :size="18" />
      </button>
    </header>
    <form :aria-busy="publishing" @submit.prevent="canPublish && emit('confirm')">
      <strong>{{ project.name }}</strong>
      <p class="project-id">项目 ID · {{ project.id }}</p>
      <p v-if="project.current_version" class="project-id">当前版本 · {{ project.current_version.run_id }}</p>
      <template v-if="!completed">
        <label>访问路径名称
          <input v-model.trim="slug" maxlength="64" :disabled="publishing" autocomplete="off" spellcheck="false" />
        </label>
        <p v-if="blocked" role="status">{{ blocked }}</p>
        <p v-else-if="publication?.slug === slug">确认后会更新此地址的游戏版本，持有链接的用户无需登录即可试玩。</p>
        <p v-else>确认后将公开当前游戏构建。持有链接的用户无需登录即可试玩。</p>
      </template>
      <p v-if="error" class="publish-error" role="alert">{{ error }}</p>
      <div v-if="publication?.url" class="publish-link" role="status">
        <p>{{ completed ? '发布成功，点击链接即可试玩' : '当前已发布版本' }}</p>
        <a :href="publication.url" target="_blank" rel="noopener noreferrer">{{ publication.url }} ↗</a>
      </div>
      <footer>
        <button type="button" :disabled="publishing" @click="close">{{ completed ? '完成' : '取消' }}</button>
        <button v-if="!completed" class="confirm" type="submit" :disabled="!canPublish">
          {{ publishing ? '正在发布…' : '确认发布' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.publish-trigger, .confirm { display: flex; flex-shrink: 0; align-items: center; gap: 7px; border-radius: 7px; padding: 9px 13px; background: #70ceb4; color: #143b2f; font-size: 12px; font-weight: 600; white-space: nowrap; }
.publish-trigger:hover, .confirm:enabled:hover { background: #8bddc6; }
dialog { margin: auto; padding: 0; width: min(460px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; color: #c9ded4; color-scheme: dark; background: #18211f; border: 1px solid #6e9c873b; border-radius: 16px; box-shadow: 0 24px 100px #0008; }
dialog::backdrop { background: #060c0bbe; backdrop-filter: blur(5px); }
header, footer { display: flex; align-items: center; gap: 10px; }
header { padding: 16px 22px; border-bottom: 1px solid #ffffff12; color: #8ed7bd; }
header h2 { flex: 1; font-size: 15px; font-weight: 600; }
header button { display: flex; padding: 5px; color: #9db7ab; }
form { padding: 22px; font-size: 13px; overflow-wrap: anywhere; }
strong { font-size: 18px; color: #e1f0e9; }
p { margin: 8px 0 0; font-size: 12px; line-height: 1.7; color: #a8beb4; }
.project-id { margin: 4px 0 20px; font-size: 11px; }
input { display: block; width: 100%; padding: 11px; margin-top: 8px; border: 1px solid #6b978a66; border-radius: 7px; background: #111918; color: #e1f0e9; font: inherit; }
.publish-error { color: #ffb49f; }
.publish-link { margin-top: 14px; padding: 12px; border-radius: 8px; background: #70ceb40d; }
.publish-link p { margin: 0 0 6px; }
.publish-link a { color: #80dbbf; line-height: 1.6; text-decoration: underline; }
footer { margin-top: 20px; justify-content: flex-end; }
footer button { padding: 9px 15px; font-size: 12px; color: #b3cec3; }
@media (max-width: 700px) {
  .publish-trigger { padding: 7px 9px; font-size: 11px; gap: 5px; }
}
</style>
