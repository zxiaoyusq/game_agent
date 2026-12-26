// 活动视图只整理已有事件；工具成功必须有对应结果，不能从阶段状态猜测。
const toolNames = {
  read_file: '读取文件',
  write_file: '写入文件',
  edit_file: '修改文件',
  ls: '查看目录',
  glob: '查找文件',
  grep: '搜索代码',
  write_todos: '更新制作计划',
  list_skills: '查找分类 Skill',
  read_skill: '阅读 Skill',
  read_skill_resource: '阅读技能资料',
  read_knowledge: '阅读项目知识',
  read_game_knowledge: '阅读项目知识',
  read_reference: '研究参考资料',
  run_validation: '执行构建与测试',
  generate_image: '生成美术资源',
  generate_art_image: '生成美术资源',
  process_art_image: '处理游戏贴图',
  prepare_web_runtime: '准备游戏运行环境',
  inspect_assets: '检查美术资源',
  eval: '批量只读分析',
  batch_inspect_assets: '清点素材与重复文件',
  compare_asset_manifests: '对比资源清单',
  apply_asset_mapping: '按映射批量替换贴图',
  batch_update_game_config: '批量更新游戏配置',
  ask_user: '请求补充信息',
  request_user_input: '请求补充信息',
  list_reference_archive: '检查参考包',
  read_reference_archive: '读取参考工程',
  copy_reference_asset: '提取参考素材',
  extract_reference_asset: '提取参考素材',
}

// 启动事件只证明进入了一个执行段或版本，不能用完成标记展示。
const progressEvents = {
  graph_segment_started: 'started',
  graph_budget_warning: 'warning',
  graph_budget_stopped: 'failed',
  interpreter_unavailable: 'warning',
  baseline_reused: 'completed',
  milestone_started: 'started',
  milestone_submitted: 'started',
  milestone_completed: 'completed',
}

// 同一工具也用于历史工单和用户单独发起的测试，新任务按本次运行的策略显示。
function toolLabel(run, name) {
  if (name === 'run_validation' && run.verification === 'basic') return '执行构建'
  return toolNames[name] || name
}

export function messageText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((block) => ['text', 'output_text'].includes(block?.type))
    .map((block) => block.text || '')
    .join('\n')
}

function toolDetail(call) {
  const args = call.args || {}
  if (args.member) return `${args.member}\n参考包：${args.path || '见调用记录'}`
  if (Array.isArray(args.todos))
    return args.todos
      .map(
        (item) => `${item.status === 'completed' ? '✓' : '○'} ${item.content}`,
      )
      .join('\n')
  return (
    args.file_path ||
    args.path ||
    args.command ||
    args.output_path ||
    args.query ||
    args.pattern ||
    args.directory ||
    ''
  )
}

export function runActivity(run) {
  const entries = [],
    calls = new Map(),
    messages = new Set()
  const events = run.events || []
  let latestSuccess = 0
  for (const event of events) {
    const id = `${run.id}:${event.seq}`,
      data = event.data || {}
    if (event.type === 'graph_update') {
      const message = data.message || {}
      const text = messageText(message.content)
      if (message.type === 'ai') {
        const messageKey = message.id || `${event.seq}`
        if (messages.has(messageKey)) continue
        messages.add(messageKey)
        if (text.trim())
          entries.push({ id, kind: 'message', text, time: event.time })
        for (const [index, call] of (message.tool_calls || []).entries()) {
          const callId = call.id || `${id}:${index}`
          if (calls.has(callId)) continue
          const entry = {
            id: `${id}:${callId}`,
            kind: 'tool',
            title: call.name === 'request_user_input' && run.autonomous
              ? '记录 AI 自主决策'
              : toolLabel(run, call.name),
            name: call.name,
            detail: toolDetail(call),
            status: 'running',
            time: event.time,
            output: '',
          }
          calls.set(callId, entry)
          entries.push(entry)
        }
      } else if (message.type === 'tool') {
        const call = calls.get(message.tool_call_id)
        if (call) {
          call.status = message.status === 'error' ? 'failed' : 'completed'
          call.output = text
          call.finishedAt = event.time
          call.finishedSeq = event.seq
          if (call.status === 'completed')
            latestSuccess = Math.max(latestSuccess, event.seq)
        }
      }
    } else if (event.type === 'interpreter_completed') {
      // 分页读取合并到同一次分析，完成状态仍以图中的真实工具响应为准。
      const call = calls.get(data.call_id)
      if (call?.name === 'eval' && Number.isInteger(data.reads))
        call.detail = `调用只读工具 ${data.reads} 次 · ${(data.elapsed_ms / 1000).toFixed(1)} 秒`
    } else if (event.type === 'tool_error') {
      // 新日志直接使用调用 ID；旧日志通过真实错误响应配对，避免同一次失败显示两遍。
      const response =
        !data.call_id &&
        events.find(
          (item) =>
            item.seq > event.seq &&
            item.data?.message?.type === 'tool' &&
            item.data.message.status === 'error' &&
            messageText(item.data.message.content).includes(
              (data.error || '').slice(0, 120),
            ) &&
            calls.get(item.data.message.tool_call_id)?.name === data.tool,
        )
      const call = calls.get(
        data.call_id || response?.data.message.tool_call_id,
      )
      if (call) {
        call.status = 'failed'
        call.output = data.error || ''
        call.finishedAt = event.time
        call.finishedSeq = event.seq
      } else {
        entries.push({
          id,
          kind: 'notice',
          title: event.message,
          text: data.error || '',
          status: 'failed',
          time: event.time,
        })
      }
    } else if (Object.hasOwn(progressEvents, event.type)) {
      entries.push({
        id, kind: 'notice', title: event.message, status: progressEvents[event.type], time: event.time,
      })
    } else if (event.type === 'autonomous_decision') {
      entries.push({
        id, kind: 'notice', title: 'AI 自主决策', status: 'autonomous', time: event.time,
        text: [`问题：${data.question || ''}`, `决定：${data.decision || ''}`, `理由：${data.reason || ''}`].join('\n'),
      })
    } else if (
      [
        'failed',
        'model_error',
        'cancelled',
        'interrupted',
        'resumed',
        'confirmed',
        'game_published',
      ].includes(event.type)
    ) {
      entries.push({
        id,
        kind: 'notice',
        title: event.message,
        text: data.error || data.url || '',
        status: ['failed', 'tool_error', 'model_error'].includes(event.type)
          ? 'failed'
          : event.type,
        time: event.time,
      })
    }
  }
  // 尚未返回的调用在中断后保持“未完成”，不把取消或提问显示成成功。
  for (const call of calls.values()) {
    // 只表明流程后续有成功操作，原失败保留，不宣称该次读取已经修复。
    if (call.status === 'failed')
      call.continued = latestSuccess > (call.finishedSeq || 0)
    if (
      call.status === 'running' &&
      !['running', 'queued'].includes(run.status)
    )
      call.status =
        run.status === 'awaiting_input' ? 'awaiting_input' : 'unfinished'
  }
  if (
    run.summary &&
    !entries.some(
      (entry) => entry.kind === 'message' && entry.text === run.summary,
    )
  )
    entries.push({
      id: `${run.id}:summary`,
      kind: 'message',
      text: run.summary,
      time: run.updated_at,
    })
  return entries
}

export function currentActivity(run) {
  if (!run) return '正在同步制作记录'
  if (run.status === 'awaiting_input') return '需要你的补充，回答后继续制作'
  const activity = run.activity
  if (run.status === 'failed' && activity?.error_kind) {
    const reasons = {
      model_timeout: '模型请求超时', model_error: '模型调用失败',
      validation_timeout: '验证超时', validation_error: '工程验证失败',
      graph_limit: '达到执行上限', graph_stalled: '重复操作且没有新进展，已停止', archive_error: '交付归档失败',
      tool_error: '工具执行失败', tool_timeout: '工具执行超时',
    }
    return reasons[activity.error_kind] || '执行失败'
  }
  if (!['running', 'queued'].includes(run.status)) return ''
  // 新后端按同一轮调用关联起止，包含工具之外的收尾操作；旧任务视图仍可从事件还原。
  if (activity) {
    switch (activity.phase) {
      case 'queued': return '任务已排队，准备开始'
      case 'preparing': return '正在准备运行环境'
      case 'model_inference': return activity.model ? `等待 ${activity.model} 返回` : '等待模型响应'
      case 'tool': return `等待工具返回 · ${toolLabel(run, activity.tool)}`
      case 'validation': return `正在运行 ${activity.command || (run.verification === 'basic' ? '工程构建' : '工程验证')}`
      case 'final_verification': return run.verification === 'basic' ? '正在核对网页入口' : '正在核验最终交付'
      case 'archiving': return '正在归档交付文件'
      case 'agent': return '正在整理执行结果'
    }
  }
  const events = run.events || [],
    last = events.at(-1)
  if (last?.type === 'validation_started')
    return `正在执行 ${last.data?.command || (run.verification === 'basic' ? '构建' : '构建与测试')}`
  const active = runActivity(run).filter(
    (item) => item.kind === 'tool' && item.status === 'running',
  )
  if (active.length)
    return `${active.at(-1).title}${active.length > 1 ? ` · ${active.length} 项处理中` : ''}`
  const model = [...events]
    .reverse()
    .find((item) =>
      ['model_started', 'model_completed', 'model_error'].includes(item.type),
    )
  if (model?.type === 'model_started') return '等待模型响应'
  return run.status === 'queued'
    ? '任务已排队，准备开始'
    : '正在整理结果并继续制作'
}

export function activityDetails(run, now) {
  const activity = run?.activity
  if (!activity || !['running', 'failed', 'queued'].includes(run.status)) return ''
  const parts = []
  // 步数按段计算，每个版本可有多段，不能当作整个任务的完成百分比。
  if (Number.isInteger(activity.segment) && Number.isInteger(activity.max_segments))
    parts.push(`执行段 ${activity.segment}/${activity.max_segments}`)
  if (Number.isInteger(activity.remaining_steps) && Number.isInteger(activity.step_limit))
    parts.push(`本段剩余 ${activity.remaining_steps}/${activity.step_limit} 图步`)
  if (activity.active && activity.started_at)
    parts.push(`当前操作已用 ${elapsedTime(activity.started_at, now)}`)
  else if (Number.isFinite(activity.elapsed_seconds))
    parts.push(`${activity.error_kind === 'graph_limit' ? '本轮' : '本次操作'}用时 ${elapsedTime(0, activity.elapsed_seconds * 1000)}`)
  if (activity.phase === 'model_inference' && Number.isInteger(activity.messages))
    parts.push(`输入 ${activity.messages} 条消息`)
  // 这里显示发给模型的内联图片编码量，与完整 HTTP 请求或原始文件的大小口径不同。
  if (activity.phase === 'model_inference' && activity.inline_image_count > 0 && Number.isFinite(activity.inline_image_base64_bytes))
    parts.push(`${activity.inline_image_count} 张图 · 图片编码 ${(activity.inline_image_base64_bytes / (1024 * 1024)).toFixed(2)} MiB`)
  for (const [label, stamp] of [['开始', activity.started_at], ['最近活动', activity.last_activity_at]]) {
    const time = new Date(stamp)
    if (stamp && Number.isFinite(time.getTime()))
      parts.push(`${label} ${time.toLocaleTimeString('zh-CN', { hour12: false })}`)
  }
  return parts.join(' · ')
}

export function elapsedTime(start, end) {
  const seconds = Math.max(
    0,
    Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 1000),
  )
  if (!Number.isFinite(seconds)) return '—'
  if (seconds < 60) return `${seconds} 秒`
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} 小时 ${Math.floor(seconds / 60) % 60} 分 ${seconds % 60} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}
