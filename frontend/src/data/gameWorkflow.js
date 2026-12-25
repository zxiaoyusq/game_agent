// 四阶段只描述职责和界面文案；状态、产物与测试结论全部来自后端。
export const workflowSteps = [
  { id: 'prototype', name: '原型定义', owner: '策划 Agent', desc: '结合项目需求与品类知识，明确核心循环、玩法规则和验收范围。', outputs: ['项目简报与参考依据', '玩法规则与内容配置', '原型验证与验收标准'] },
  { id: 'art', name: '美术资源', owner: '美术 Agent', desc: '依据原型定义制作真实资源，检查规格、风格和工程引用。', outputs: ['视觉规范', '可用资源与资源清单', '资源检查结果'] },
  { id: 'code', name: '代码与集成', owner: '研发 Agent', desc: '依据项目技术方案实现玩法、集成资源并生成可运行的网页包。', outputs: ['游戏工程', '可运行构建', '集成与构建记录'] },
  { id: 'test', name: '测试验收', owner: '测试 Agent', desc: '运行规则、构建和游戏验证，记录实际结果、缺陷及回归结论。', outputs: ['真实测试报告', '问题与回归记录', '可试玩游戏'] },
]
// 自动交付复用 test 阶段 ID。手动测试和旧工单仍按原运行记录展示。
export const pipelineSteps = [
  ...workflowSteps.slice(0, -1),
  { id: 'test', name: '构建交付', owner: '游戏工厂', desc: '核对网页入口，归档工程与可运行的游戏包。', outputs: ['工程与构建记录', '可试玩游戏'] },
]

export function runStep(run) {
  const steps = run.verification === 'basic' ? pipelineSteps : workflowSteps
  return steps.find(step => step.id === run.stage)
}

export function projectSteps(project, runs) {
  if (!project?.production_plan) return workflowSteps
  const lastId = project.stages?.find(stage => stage.id === 'test')?.run_id
  const last = lastId && runs.find(run => run.id === lastId)
  return last && last.verification !== 'basic' ? workflowSteps : pipelineSteps
}

export const stagePromptSuggestions = [
  ['明确核心循环、输入方式、首版范围和验收标准', '检查胜负条件、内容组织、失败重试与进度规则'],
  ['按照原型与技术方案准备可集成资源并核对规格', '检查交互对象和界面的辨识度，列出实际资源与使用位置'],
  ['按照项目技术方案实现核心玩法，完成资源集成和真实构建', '实现状态切换、重复输入处理、异常处理和进度恢复'],
  ['执行真实测试并记录命令、结果和可复现问题', '验证完整核心循环、目标平台布局和异常恢复'],
]
export const statusLabels = {
  pending: '待执行', locked: '待上游确认', queued: '排队中', running: '执行中',
  awaiting_confirmation: '待评审确认', completed: '已完成', failed: '执行失败',
  cancelled: '已取消', interrupted: '已中断', stale: '上游已更新',
  awaiting_input: '等待你的补充', draft: '待确认开始',
}
// full 只用于展示历史记录；新建任务默认只构建。
export const verificationLabels = {
  full: '完整验收', basic: '仅构建', none: '跳过构建',
}

// 草稿保留清单换行与未填内容，导出和提交共用去空白后的同一份计划。
export function deliveryPlan(plan, sourceOnly) {
  if (!plan) return null
  if (sourceOnly) {
    const source = { ...plan, auto_publish: false, publish_slug: '' }
    delete source.standalone_code
    delete source.execution
    return source
  }
  if (!plan.execution && !plan.standalone_code) return plan
  const execution = { ...plan.execution }
  const result = { ...plan, execution }
  // 复用旧模板时只调整新请求，不覆盖存档。完整原包测试由用户另行发起。
  if (execution.baseline_mode === 'full') delete execution.baseline_mode
  if (plan.standalone_code) {
    result.auto_publish = false
    result.publish_slug = ''
    if (execution.verification !== 'none') execution.verification = 'basic'
    if (execution.intermediate_verification === 'full') execution.intermediate_verification = 'basic'
    if (execution.verification === 'none') execution.intermediate_verification = 'none'
  } else {
    // 四阶段统一由服务端决定构建策略，禁止继承独立副本的免构建选项。
    delete execution.verification
    delete execution.intermediate_verification
  }
  if (execution.baseline_path) {
    execution.baseline_path = execution.baseline_path.trim()
    execution.baseline_mode = 'reuse'
  }
  if (execution.milestones) {
    execution.milestones = execution.milestones.map(({ name, request, requirements = [] }) => {
      const checks = requirements.map(item => item.trim()).filter(Boolean)
      const row = { name: name.trim(), request: request.trim() }
      if (checks.length) row.requirements = checks
      return row
    })
  }
  return result
}

// 只做能即时反馈的表单检查。清单存在性、文件指纹等由后端核验。
export function executionError(execution, imported) {
  if (!execution) return ''
  const { baseline_mode: baseline, baseline_path: path } = execution
  const milestones = execution.milestones || []
  if (!imported && baseline && baseline !== 'auto') return '请先导入原工程 ZIP，或把基线改为自动判断。'
  if (baseline === 'reuse' && (!path || path.length > 1024 || /[\\:]/.test(path) || path.split('/').some(part => ['', '.', '..'].includes(part))))
    return '请填写清单在工程内的相对路径，例如 docs/baseline.json。'
  const names = new Set()
  if (milestones.length > 12) return '每次最多开发 12 个版本。'
  for (const [index, version] of milestones.entries()) {
    const { name, request, requirements = [] } = version
    if (!name || !request) return `请补齐第 ${index + 1} 个版本的名称和需求。`
    if (names.has(name.toLowerCase())) return `版本名「${name}」重复，请修改。`
    names.add(name.toLowerCase())
    if (requirements.length > 50 || requirements.some(item => Array.from(item).length > 300))
      return `「${name}」的交付清单最多 50 项，每项不超过 300 字。`
  }
  return ''
}
export const createBrief = () => ({
  name: '', genre: '', platform: 'Web / H5',
  engine: '', audience: '休闲游戏玩家',
  cycle: '首版可玩', idea: '', scope: '完整核心循环、基础引导、必要的进度保存、可运行的网页包',
})
// 这里只预填可编辑的项目输入，不生成任何阶段产物。
export const ballSortBrief = () => ({
  ...createBrief(), name: '彩球融境 · Ball Sort Fusion', genre: '益智 / Ball Sort',
  idea: '融合 Guru Ball Sort Puzzle、HM Ball Sort 和 Infinite Joy Ball Sort Puzzle 的整理爽感、渐进关卡和操作反馈，制作原创 Cocos 彩球分类游戏。参考项目内三款竞品工程拆解及融合设计报告。',
  scope: '渐进教学关卡、6 / 8 容量高管挑战、隐藏球与难度分组、撤销与提示、主题与音效、本地进度存档、Web / H5 可玩构建',
})
export const ballSortReferences = [
  'BallSort工程拆解_2026-10-01/guru',
  'BallSort工程拆解_2026-10-01/hm',
  'BallSort工程拆解_2026-10-01/infinite',
  'BallSort竞品拆解_2026-10-01/彩球分类头部产品拆解与融合设计报告.md',
]

// 只使用项目已保存的方案快照；旧项目没有方案时继续提供通用建议。
export function projectStageSuggestions(profile, index) {
  const stage = workflowSteps[index].id
  const guidance = profile?.genre?.stage_guidance?.[stage]
  const framework = profile?.framework?.label
  const suggestions = [...stagePromptSuggestions[index]]
  if (guidance) suggestions[0] = guidance
  if (framework && index === 2) suggestions[1] = `依据「${framework}」完成资源集成与构建，记录网页入口`
  return suggestions
}

// 计划也可能停在归档或发布。只有首个未完成阶段已有运行时，才有可切换模型的检查点。
export function pipelineCheckpointRun(project, runs) {
  const stage = project.stages?.find(item => item.status !== 'completed')
  return runs.find(item => item.id === stage?.run_id)
}
