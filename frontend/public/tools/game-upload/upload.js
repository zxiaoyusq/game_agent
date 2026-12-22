// 脚本在文档头部同步执行，先清除片段。保留不含凭据的模式标记，刷新后也不会切回长期令牌表单。
function boot() {
  const params = new URLSearchParams(location.search)
  const linked = Boolean(location.hash) || params.get('mode') === 'link'
  let ticket = ''
  if (location.hash) {
    if (/^#upload=[a-zA-Z0-9_-]{43}$/.test(location.hash)) ticket = location.hash.slice(8)
    params.set('mode', 'link')
    history.replaceState(null, '', location.pathname + '?' + params)
  }
  document.addEventListener('DOMContentLoaded', () => setup(params, linked, ticket), { once: true })
}

function setup(params, linked, ticket) {
  const form = document.querySelector('#uploader')
  const fields = document.querySelector('#fields')
  const kind = document.querySelector('#kind')
  const source = document.querySelector('#source')
  const token = document.querySelector('#token')
  const requestId = document.querySelector('#request-id')
  const statusLine = document.querySelector('#status')
  const receipt = document.querySelector('#receipt')
  const check = document.querySelector('#check')
  const submit = document.querySelector('#submit')
  const lockedKind = params.get('kind')
  const retry = '请让 Agent 用原文件和同一上传标识查询回执，未收到时按原参数重新申请链接。'
  const validId = /^[a-zA-Z0-9_.:-]{1,128}$/
  const validDigest = /^[a-fA-F0-9]{64}$/
  let assignment = null

  if (window.top !== window.self || (location.origin !== 'https://pagent.ahagamecenter.com' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))) {
    statusLine.textContent = '请在独立标签页从游戏工厂正式 HTTPS 域名打开此工具。'
    return
  }

  function resetResult() {
    receipt.hidden = true
    receipt.textContent = ''
    statusLine.textContent = ''
  }

  function selectFile() {
    resetResult()
    if (!linked) {
      requestId.value = crypto.randomUUID()
      return
    }
    const file = source.files[0]
    submit.disabled = !file || file.name !== assignment.filename || file.size !== assignment.size_bytes
    if (file) statusLine.textContent = submit.disabled
      ? '文件名或大小不符。请选择授权的原文件，不要重新打包。'
      : '文件名和大小相符。上传时工厂会核对完整文件摘要。'
  }

  // 授权绑定的用途、文件名、大小、摘要和上传标识均由工厂提供，不能用表单输入替换。
  function acceptAssignment(data) {
    if (typeof data.filename !== 'string' || !data.filename || !validId.test(data.request_id || '') ||
        !Number.isSafeInteger(data.size_bytes) || data.size_bytes <= 0 || !validDigest.test(data.sha256)) {
      statusLine.textContent = '工厂未返回完整的文件授权。' + retry
      return
    }
    assignment = data
    document.querySelector('#filename').textContent = data.filename
    document.querySelector('#size').textContent = data.size_bytes.toLocaleString('zh-CN') + ' 字节'
    document.querySelector('#assignment').hidden = false
    source.disabled = false
    check.hidden = true
    statusLine.textContent = '临时授权已就绪，请选择上方指定的文件。'
  }

  async function send(checkOnly) {
    if (fields.disabled || (linked && !ticket)) return
    resetResult()
    const project = (linked ? lockedKind : kind.value) === 'projects'
    const url = new URL(project ? '/mcp/projects/upload' : '/mcp/references/upload', location.origin)
    const headers = {}
    const options = { method: 'POST', mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store', headers }
    const file = source.files[0]
    if (linked) headers['X-MCP-Upload'] = ticket
    if (checkOnly) {
      // 临时授权预检只带专用请求头。手动页仍用无凭据的空请求诊断 TLS。
      if (linked) url.searchParams.set('check', '1')
      else url.searchParams.set('probe', crypto.randomUUID())
    } else {
      if (linked) {
        if (!assignment) return
        selectFile()
        if (submit.disabled) return
      } else {
        if (!file || !validId.test(requestId.value.trim()) || !token.value.trim()) {
          statusLine.textContent = '请选择文件，填写令牌，并使用字母、数字、点、横线、下划线或冒号作为上传标识。'
          return
        }
        headers.Authorization = 'Bearer ' + token.value.trim()
      }
      if (project && (!/\.zip$/i.test(file.name) || file.size > 500000000)) {
        statusLine.textContent = '已有工程请选择 500 MB 以内的 ZIP。'
        return
      }
      url.search = new URLSearchParams({ filename: file.name, request_id: assignment?.request_id ?? requestId.value.trim() })
      headers['Content-Type'] = 'application/octet-stream'
      options.body = file
    }

    fields.disabled = true
    statusLine.textContent = checkOnly ? '正在检查上传入口…' : '正在上传，请保持此页打开…'
    const controller = new AbortController()
    const timer = checkOnly ? setTimeout(() => controller.abort(), 15000) : undefined
    try {
      const response = await fetch(url, { ...options, signal: controller.signal })
      const result = await response.json().catch(() => ({}))
      if (checkOnly && !linked) {
        const timing = performance.getEntriesByName(url.href).at(-1)
        statusLine.textContent = response.status === 401 && /Bearer/i.test(result?.error || '')
          ? '连接成功。上传接口返回 HTTP 401，Bearer 认证响应正常。'
          : '收到了 HTTP ' + response.status + '，但响应与工厂上传接口不符。'
        if (timing?.nextHopProtocol) statusLine.textContent += ' 浏览器协议 ' + timing.nextHopProtocol + '。'
        return
      }
      if (linked && response.status === 401) {
        ticket = ''
        statusLine.textContent = '临时授权已失效或已经使用。' + retry
        return
      }
      // 不展示网关意外回显的凭据，也不将返回的错误 HTML 填入页面。
      const text = JSON.stringify(result, null, 2)
      if (!result || text.includes(linked ? ticket : token.value.trim())) {
        statusLine.textContent = '无法核对工厂响应。' + retry
        return
      }
      if (!response.ok) {
        const hint = linked && response.status === 409 ? '请核对原文件后重试。' : ''
        statusLine.textContent = '上传失败，HTTP ' + response.status + '。' + (result.error || '') + hint
        return
      }
      if (checkOnly) {
        acceptAssignment(result)
        return
      }
      const identifier = project ? result.upload_id : result.reference_path
      if (typeof identifier !== 'string' || !identifier.trim() || result.bytes !== file.size ||
          !validDigest.test(result.sha256) || (linked && result.sha256.toLowerCase() !== assignment.sha256.toLowerCase())) {
        statusLine.textContent = '回执的标识、大小或摘要未通过校验。' + retry
        return
      }
      ticket = ''
      token.value = ''
      receipt.textContent = text
      receipt.hidden = false
      statusLine.textContent = project
        ? '工程已上传。请将 upload_id 交给 Agent 调用 inspect_project_import 检查工程。'
        : '资料已上传。请将 reference_path 交给 Agent 作为项目参考。'
    } catch {
      statusLine.textContent = '浏览器没有取得有效的 HTTP 响应，请检查连接后重试。' + (linked ? retry : '请保留原上传标识。')
    } finally {
      clearTimeout(timer)
      fields.disabled = linked && !ticket
    }
  }

  document.querySelector('#intro').textContent = linked
    ? '使用 Agent 申请的单文件授权。上传结束前请保持此页打开。'
    : '使用浏览器连接上传文件。成功后，把下方的回执交给调用游戏工厂的 Agent。'
  if (linked && (!ticket || !['projects', 'references'].includes(lockedKind))) {
    statusLine.textContent = '上传链接无效或已刷新。' + retry
    return
  }
  if (lockedKind === 'references') kind.value = 'references'
  kind.disabled = linked
  token.disabled = requestId.disabled = linked
  source.disabled = submit.disabled = linked
  document.querySelector('#manual').hidden = document.querySelector('#curl').hidden = linked
  if (linked) check.textContent = '重新检查授权'
  else requestId.value = crypto.randomUUID()
  source.accept = kind.value === 'projects' ? '.zip' : ''
  kind.addEventListener('change', () => {
    source.value = ''
    source.accept = kind.value === 'projects' ? '.zip' : ''
    selectFile()
  })
  source.addEventListener('change', selectFile)
  check.addEventListener('click', () => send(true))
  form.addEventListener('submit', event => {
    event.preventDefault()
    send(false)
  })
  form.hidden = false
  if (linked || params.get('check') === '1') send(true)
}

boot()
