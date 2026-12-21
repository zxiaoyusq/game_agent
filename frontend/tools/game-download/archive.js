import { strToU8, zipSync } from 'fflate'

const validId = /^[a-z0-9_-]{1,128}$/
const maxBytes = 200 * 1024 * 1024

// 凭据只发给本站固定路径，不读取传入的下载链接，也不跟随跳转或混用认证方式。
async function read(path, token, headers = {}) {
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(path, {
    headers, mode: 'same-origin', credentials: token ? 'omit' : 'same-origin',
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60000),
  })
  if (response.status === 401) {
    throw new Error(token ? 'MCP 令牌无效或已过期。' : '请先在新标签页登录工作台，再返回此页重试。')
  }
  if ([403, 404].includes(response.status)) {
    throw new Error('HTTP ' + response.status + '，请核对编号和权限。单图作业仅限原提交身份领取。')
  }
  if (!response.ok) throw new Error('取件失败，HTTP ' + response.status + '。请稍后重试。')
  return response
}

export async function collectImages(runId, token = '', onProgress = () => {}) {
  if (typeof runId !== 'string' || !validId.test(runId)) throw new Error('请填写有效的运行 ID。')
  const task = await (await read('/api/tasks/' + runId + '?limit=' + (token ? 50 : 1), token)).json()
  if (task.kind !== 'run' || task.run_id !== runId || typeof task.project_id !== 'string' || !validId.test(task.project_id)) {
    throw new Error('请使用生成图片的运行 ID，流水线编号和项目编号不能用于取件。')
  }

  let artifacts
  if (token) {
    // 任务接口最多返回 50 件。不能把截断的清单误报为完整下载。
    artifacts = task.output.artifacts
    if (task.output.artifact_count !== artifacts.length) {
      throw new Error('该运行的产物超过 50 件，请使用工作台登录方式读取完整清单。')
    }
  } else {
    // 网页摘要不含来源，用工作台的增量活动接口读取该运行的完整产物，不加载多模态历史。
    const path = '/api/workflow/projects/' + task.project_id + '/activity'
    const headers = { 'X-Workflow-Cursors': JSON.stringify({ [runId]: task.event_cursor }) }
    const activity = await (await read(path, '', headers)).json()
    artifacts = activity.runs.find(run => run.id === runId)?.artifacts
  }
  const images = artifacts?.filter(item => item.kind === 'image' && item.provenance === 'generated_asset')
  if (!images?.length) throw new Error('本次运行没有已保存的生成图。请核对运行 ID。')
  const prefix = token ? '/mcp/artifacts/' : '/api/workflow/artifacts/'
  return packImages(images, token, id => prefix + runId + '/' + id, onProgress)
}

// 单图作业只属于提交它的 MCP 身份，不能借用工作台会话或同项目的其他身份。
export async function collectJobImages(jobIds, token, onProgress = () => {}) {
  if (!token?.trim()) throw new Error('请填写提交这些作业时使用的 MCP 令牌。')
  if (!Array.isArray(jobIds) || !jobIds.length || jobIds.length > 20 || new Set(jobIds).size !== jobIds.length
    || jobIds.some(id => typeof id !== 'string' || !validId.test(id))) {
    throw new Error('请填写 1 至 20 个不同的完整作业 ID。')
  }
  const images = []
  for (const id of jobIds) {
    const task = await (await read('/api/tasks/' + id + '?kind=image', token)).json()
    if (task.kind !== 'image' || task.task_id !== id) throw new Error('单图作业编号不匹配，已停止取件。')
    if (task.status !== 'completed') throw new Error('作业 ' + id + ' 尚未成功完成，请先检查作业状态。')
    const items = task.output?.artifacts
    if (task.output?.artifact_count !== 1 || !Array.isArray(items) || items.length !== 1
      || items[0]?.id !== id || items[0].kind !== 'image') {
      throw new Error('单图作业回执不完整，已停止取件。')
    }
    // 只用本站作业编号构造 PNG 文件名和路径，不采纳回执中的网址。
    images.push({ id, name: id + '.png', size: items[0].size, sha256: items[0].sha256 })
  }
  return packImages(images, token, id => '/mcp/image-jobs/' + id + '/image', onProgress)
}

function checkList(images) {
  let total = 0
  for (const item of images) {
    if (typeof item.id !== 'string' || !validId.test(item.id) || !/^[a-f0-9]{64}$/.test(item.sha256)
      || !Number.isSafeInteger(item.size) || item.size <= 0) {
      throw new Error('图片清单不完整，请重新查询。')
    }
    total += item.size
  }
  if (total > maxBytes) throw new Error('图片合计超过 200 MiB，请分批下载。')
}

// 只保留单层文件名。Windows 不区分大小写，重名的历史版本也要完整保留。
function archiveName(name, used) {
  const leaf = String(name || '').split(/[/\\]/).pop().normalize('NFC')
  const match = /^(.*)\.(png|jpe?g|webp|gif|avif)$/i.exec(leaf)
  if (!match) throw new Error('发现不支持的图片格式，已停止打包。')
  let stem = match[1].replace(/[\x00-\x1f<>:"|?*\u202a-\u202e\u2066-\u2069]/g, '_')
    .slice(0, 100).replace(/^[. ]+|[. ]+$/g, '') || 'image'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem)) stem = '_' + stem
  let candidate = stem + '.' + match[2]
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    candidate = stem + '-' + n + '.' + match[2]
  }
  used.add(candidate.toLowerCase())
  return candidate
}

async function packImages(images, token, pathFor, onProgress) {
  checkList(images)
  const files = Object.create(null)
  const used = new Set()
  const manifest = []
  onProgress(0, images.length)
  // 顺序下载，避免同时占用十几个连接。任一文件校验失败就不提供残缺压缩包。
  for (const item of images) {
    const name = archiveName(item.name, used)
    const response = await read(pathFor(item.id), token)
    const data = new Uint8Array(await response.arrayBuffer())
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    const actual = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
    if (data.length !== item.size || actual !== item.sha256) {
      throw new Error('文件大小或 SHA-256 校验失败，已停止打包。请重新下载。')
    }
    files[name] = data
    manifest.push(actual + '  ' + name)
    onProgress(manifest.length, images.length)
  }
  files['SHA256SUMS.txt'] = strToU8(manifest.join('\n') + '\n')
  // 图片已压缩。只封装原始字节，避免重复压缩阻塞浏览器。
  return { bytes: zipSync(files, { level: 0 }), count: images.length }
}
