// 页面与 MCP 共用入口和 Bearer 身份。令牌只从此表单读取，不写入浏览器存储、地址或日志。
const form = document.querySelector('#uploader')
const fields = document.querySelector('#fields')
const kind = document.querySelector('#kind')
const source = document.querySelector('#source')
const token = document.querySelector('#token')
const requestId = document.querySelector('#request-id')
const statusLine = document.querySelector('#status')
const receipt = document.querySelector('#receipt')
const check = document.querySelector('#check')
const trustedOrigin = location.origin === 'https://pagent.ahagamecenter.com' ||
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

function resetResult() {
  receipt.hidden = true
  receipt.textContent = ''
  statusLine.textContent = ''
}

function endpoint() {
  return new URL(kind.value === 'projects' ? '/mcp/projects/upload' : '/mcp/references/upload', location.origin)
}

function newUpload() {
  resetResult()
  requestId.value = crypto.randomUUID()
}

async function send(checkOnly) {
  resetResult()
  const url = endpoint()
  const options = { method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store' }
  if (checkOnly) {
    // 唯一地址将本次浏览器协商的协议与入口日志对应起来，避免读取此前请求的计时记录。
    url.searchParams.set('probe', crypto.randomUUID())
  } else {
    const file = source.files[0]
    const id = requestId.value.trim()
    if (!file || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(id) || !token.value.trim()) {
      statusLine.textContent = '请选择文件，填写令牌，并使用字母、数字、点、横线、下划线或冒号作为上传标识。'
      return
    }
    if (kind.value === 'projects' && (!/\.zip$/i.test(file.name) || file.size > 500000000)) {
      statusLine.textContent = '已有工程请选择 500 MB 以内的 ZIP。'
      return
    }
    url.search = new URLSearchParams({ filename: file.name, request_id: id })
    options.headers = { Authorization: 'Bearer ' + token.value.trim(), 'Content-Type': 'application/octet-stream' }
    options.body = file
  }
  fields.disabled = true
  statusLine.textContent = checkOnly ? '正在检查上传入口…' : '正在上传，请保持此页打开…'
  // 小探针应尽快反馈网络超时，大文件上传沿用浏览器自己的连接管理。
  const controller = new AbortController()
  const timer = checkOnly ? setTimeout(() => controller.abort(), 15000) : undefined
  options.signal = controller.signal
  try {
    const response = await fetch(url, options)
    if (checkOnly) {
      // 无文件、无令牌的 POST 应被业务接口拒绝，可据此区分 TLS 故障与实际鉴权响应。
      const reply = await response.json().catch(() => ({}))
      const timing = performance.getEntriesByName(url.href, 'resource').at(-1)
      statusLine.textContent = response.status === 401 && /Bearer/i.test(reply.error || '')
        ? '连接成功。上传接口返回 HTTP 401，Bearer 认证响应正常。'
        : '收到了 HTTP ' + response.status + '，但响应与工厂上传接口不符。'
      if (timing?.nextHopProtocol) statusLine.textContent += ' 浏览器协议 ' + timing.nextHopProtocol + '。'
      return
    }
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      statusLine.textContent = '上传失败，HTTP ' + response.status + '。' + (result.error || '请核对网关响应、上传限制和 MCP 令牌。')
      return
    }
    const identifier = kind.value === 'projects' ? result.upload_id : result.reference_path
    if (!identifier || !result.sha256) {
      statusLine.textContent = '未收到有效的工厂回执，请保留上传标识以便复查。'
      return
    }
    receipt.textContent = JSON.stringify(result, null, 2)
    receipt.hidden = false
    token.value = ''
    statusLine.textContent = kind.value === 'projects'
      ? '工程已上传。请将 upload_id 交给 Agent 调用 inspect_project_import 检查工程。'
      : '资料已上传。请将 reference_path 交给 Agent 作为项目参考。'
  } catch {
    statusLine.textContent = '浏览器没有取得有效的 HTTP 响应。请保留上传标识，确认工厂域名可直连且证书可信后重试。'
  } finally {
    clearTimeout(timer)
    fields.disabled = false
  }
}

if (trustedOrigin && window.top === window.self) {
  // MCP 返回按用途区分的交接链接，只接受用途和无凭据探测开关。
  const params = new URLSearchParams(location.search)
  if (params.get('kind') === 'references') {
    kind.value = 'references'
    source.accept = ''
  }
  newUpload()
  kind.addEventListener('change', () => {
    source.value = ''
    source.accept = kind.value === 'projects' ? '.zip' : ''
    newUpload()
  })
  source.addEventListener('change', newUpload)
  check.addEventListener('click', () => send(true))
  form.addEventListener('submit', event => {
    event.preventDefault()
    send(false)
  })
  if (params.get('check') === '1') send(true)
} else {
  fields.disabled = true
  statusLine.textContent = '请在独立标签页从游戏工厂正式 HTTPS 域名打开此工具。'
}
