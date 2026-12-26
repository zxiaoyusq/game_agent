<script setup>
defineProps({ receipt: Object, phase: String, error: String, cancelling: Boolean })
defineEmits(['cancel'])
</script>

<template>
  <div class="submission-overlay">
    <section role="dialog" aria-modal="true" aria-label="任务受理进度">
      <div role="status">
        <h3>{{ phase }}</h3>
        <p>{{ receipt.understanding || receipt.message }}</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <small v-if="receipt.task_id">任务编号 {{ receipt.task_id }}</small>
      </div>
      <button v-if="receipt.task_id" type="button" :disabled="cancelling" @click="$emit('cancel')">
        {{ cancelling ? '正在停止…' : '停止任务' }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.submission-overlay { display: grid; place-items: center; position: fixed; inset: 0; z-index: 120; padding: 18px; background: #090f15ad; }
section { width: min(100%, 450px); min-width: 0; max-height: 90dvh; overflow: auto; border-radius: 18px; padding: 24px; border: 1px solid #43525b; background: #192023; color: #e1ecee; }
h3 { color: #98ddc6; font-size: 17px; }
p { margin: 12px 0; font-size: 14px; line-height: 1.7; white-space: pre-line; overflow-wrap: anywhere; }
p[role="alert"] { color: #ffaaa0; }
small { display: block; color: #9aa9b3; overflow-wrap: anywhere; }
button { margin-top: 18px; padding: 8px 15px; border-radius: 10px; background: #2c393c; color: #e4ebed; }
</style>
