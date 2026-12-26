import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { cancelWorkflowTask, fetchWorkflowTask, submitWorkflowTask } from '../api/workflow.js'
import { auth } from './auth.js'

const pending = new Set(['queued', 'running', 'submitted'])
const phaseNames = {
  submitted: '任务已受理', understanding: '正在理解需求', routing: '正在理解需求',
  preparing: '正在准备工程', dispatching: '正在启动执行器', executing: '正在接入工作台',
}

// 提交后先按 task_id 查询，派发成功才切到运行轮询。刷新时只恢复查询，不重复提交。
export function useTaskSubmission(onStarted) {
  const storageKey = 'game-task:' + auth.user?.username
  const receipt = ref(null)
  const error = ref('')
  const cancelling = ref(false)
  const phase = computed(() => phaseNames[receipt.value?.phase] || '正在受理任务')
  let lastRequest
  let sequence = 0
  let timer

  function track(task) {
    receipt.value = task
    try {
      if (task?.task_id) sessionStorage.setItem(storageKey, task.task_id)
      else sessionStorage.removeItem(storageKey)
    } catch { /* 浏览器禁用存储时仍可在当前页面查询。 */ }
  }

  function accept(task) {
    if (!task?.task_id) throw new Error('没有收到有效的任务编号，请按原配置重试。')
    error.value = ''
    if (task.project_id && (task.run_id || task.status === 'completed')) {
      track(null)
      lastRequest = null
      onStarted(task)
      return
    }
    if (!pending.has(task.status)) {
      track(null)
      // 补件或澄清后修改输入会生成新请求。相同输入只允许检查补件或重试明确失败的任务。
      if (task.status !== 'awaiting_source') lastRequest = null
      error.value = task.error || task.message || '任务未启动，请核对需求与工程。'
      return
    }
    track(task)
    timer = setTimeout(poll, (task.poll_after_seconds || 2) * 1000)
  }

  async function submit(body) {
    if (receipt.value) return
    const current = ++sequence
    // 网络中断时用同一请求标识重试，避免已受理的请求被执行两次。
    const payload = JSON.stringify(body)
    if (payload !== lastRequest?.payload) lastRequest = { payload, id: crypto.randomUUID() }
    error.value = ''
    track({ phase: 'submitting', message: '正在登记需求…' })
    try {
      const task = await submitWorkflowTask({ ...body, request_id: lastRequest.id })
      if (sequence === current) accept(task)
    } catch (cause) {
      if (sequence !== current) return
      track(null)
      error.value = cause.message || '提交失败，请重试。'
    }
  }

  async function poll() {
    const id = receipt.value?.task_id
    if (!id || cancelling.value) return
    clearTimeout(timer)
    const current = ++sequence
    try {
      const task = await fetchWorkflowTask(id)
      if (sequence === current) accept(task)
    } catch (cause) {
      if (sequence !== current) return
      error.value = '暂时无法查询任务，' + cause.message
      if ([403, 404].includes(cause.status)) track(null)
      else timer = setTimeout(poll, 5000)
    }
  }

  async function cancel() {
    const id = receipt.value?.task_id
    if (!id || cancelling.value) return
    clearTimeout(timer)
    const current = ++sequence
    cancelling.value = true
    try {
      const task = await cancelWorkflowTask(id)
      if (sequence === current) accept(task)
    } catch (cause) {
      if (sequence !== current) return
      // 取消期间可能刚好派发成功。重新查询后使用最新运行轮次提供停止按钮。
      error.value = cause.message
      timer = setTimeout(poll, 1000)
    } finally {
      cancelling.value = false
    }
  }

  onMounted(() => {
    let id
    try { id = sessionStorage.getItem(storageKey) } catch { return }
    if (!id) return
    receipt.value = { task_id: id, message: '恢复上次任务进度…' }
    poll()
  })
  onBeforeUnmount(() => { sequence++; clearTimeout(timer) })

  return { receipt, phase, error, cancelling, submit, cancel }
}
