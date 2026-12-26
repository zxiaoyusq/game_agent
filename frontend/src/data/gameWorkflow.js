// 任务类型只描述职责和界面文案，状态、产物与测试结论全部来自后端。
export const workflowSteps = [
  { id: 'prototype', name: '原型定义', owner: '策划 Agent', desc: '结合项目需求与品类知识，明确核心循环、玩法规则和验收范围。', outputs: ['项目简报与参考依据', '玩法规则与内容配置', '原型验证与验收标准'] },
  { id: 'art', name: '美术资源', owner: '美术 Agent', desc: '依据原型定义制作真实资源，检查规格、风格和工程引用。', outputs: ['视觉规范', '可用资源与资源清单', '资源检查结果'] },
  { id: 'code', name: '代码与集成', owner: '研发 Agent', desc: '依据项目技术方案实现玩法、集成资源并生成可运行的网页包。', outputs: ['游戏工程', '可运行构建', '集成与构建记录'] },
  { id: 'test', name: '测试验收', owner: '测试 Agent', desc: '运行规则、构建和游戏验证，记录实际结果、缺陷及回归结论。', outputs: ['真实测试报告', '问题与回归记录', '可试玩游戏'] },
]
// 只按历史运行记录展示归属，不据此推断任务顺序或开关工具。
export function runStep(run) {
  const step = workflowSteps.find(item => item.id === run?.stage)
  if (run?.stage === 'test' && run.verification === 'basic') return { ...step, name: '构建交付' }
  return step
}

export const statusLabels = {
  pending: '待执行', locked: '待上游确认', queued: '排队中', running: '执行中',
  awaiting_confirmation: '待评审确认', completed: '已完成', failed: '执行失败',
  cancelled: '已取消', interrupted: '已中断', stale: '上游已更新',
  awaiting_input: '等待你的补充', draft: '待确认开始',
}
export const verificationLabels = {
  full: '完整验收', basic: '构建与运行检查', none: '免测 · 未验收',
}

// 自动值保持为空，交给服务端结合本轮原话判断，模板也不携带发布授权。
export const createPlan = () => ({
  template_id: 'custom', art_requirements: '', prompt: '', autonomous: false,
  skill_mode: 'auto', skill_paths: [], excluded_skill_paths: [],
})

// 导出和提交共用一份校正后的执行选项，保留表单草稿中的空行。
export function deliveryPlan(plan) {
  if (!plan?.execution) return plan
  const execution = { ...plan.execution }
  if (!execution.verification) delete execution.verification
  if (!execution.intermediate_verification) delete execution.intermediate_verification
  if (execution.verification === 'none') delete execution.intermediate_verification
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
  return { ...plan, execution }
}

// 只做能即时反馈的表单检查。清单存在性、文件指纹等由后端核验。
export function executionError(execution, imported) {
  if (!execution) return ''
  const { baseline_mode: baseline, baseline_path: path } = execution
  const milestones = execution.milestones || []
  if (!imported && baseline && baseline !== 'auto') return '请先提供原工程，或把基线改为自动判断。'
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
  name: '', genre: '', platform: '',
  engine: '', audience: '',
  cycle: '', idea: '', scope: '',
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

// 首次提交与续做复用同一逻辑。任务目标以用户输入为准，未填写的配置不拼入提示词。
export function taskOptions(idea, plan, scope = '') {
  const { art_requirements: art, prompt, template_id, ...options } = deliveryPlan(plan)
  return {
    ...options,
    prompt: [
      idea.trim(), scope?.trim() && '制作范围\n' + scope.trim(),
      art?.trim() && '美术需求\n' + art.trim(), prompt?.trim(),
    ].filter(Boolean).join('\n\n'),
  }
}

// 只转换本地导入的旧模板数据，不发送旧派发参数。按阶段编写的指令可能相互冲突，
// 由用户查看原 JSON 后决定哪些内容加入本次补充要求，绝不沿用旧发布授权。
export function upgradeTemplate(template) {
  if (template?.schema_version !== 1) return template
  const { stages, auto_publish, publish_slug, standalone_code, ...options } = template.production_plan
  const rows = standalone_code ? [stages.code] : Object.values(stages)
  const skillPaths = rows.flatMap(row => row.skill_paths || [])
  return {
    ...template, schema_version: 2,
    production_plan: {
      ...options, skill_paths: [...new Set(skillPaths)],
      skill_mode: rows.length && rows.every(item => item.skill_mode === 'manual') ? 'manual' : 'auto',
    },
  }
}
