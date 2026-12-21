import { collectImages, collectJobImages } from './archive.js'

const source = document.querySelector('#source')
const run = document.querySelector('#run')
const jobs = document.querySelector('#jobs')
const token = document.querySelector('#token')
const mode = document.querySelector('#mode')
const fields = document.querySelector('fieldset')
const status = document.querySelector('#status')
const progress = document.querySelector('progress')
const save = document.querySelector('#save')
const check = document.querySelector('#check')
const network = document.querySelector('#network')

// 下载被浏览器拦截时保留手动保存入口。切换任务、身份或离开页面后释放文件。
function clearResult() {
  if (save.hasAttribute('href')) URL.revokeObjectURL(save.href)
  save.removeAttribute('href')
  save.hidden = true
  progress.hidden = true
  status.textContent = ''
  status.className = ''
}

function updateMode() {
  clearResult()
  const single = source.value === 'jobs'
  document.querySelector('#job-fields').hidden = !single
  document.querySelector('#run-fields').hidden = single
  jobs.disabled = !single
  jobs.required = single
  run.disabled = single
  const useToken = single || mode.value === 'mcp'
  document.querySelector('#access').hidden = !useToken
  document.querySelector('#session-help').hidden = useToken
  token.value = ''
  token.disabled = !useToken
  token.required = useToken
}

async function download(event) {
  event.preventDefault()
  clearResult()
  const single = source.value === 'jobs'
  const runId = run.value.trim()
  const jobIds = jobs.value.trim().split(/[\s,，]+/)
  const secret = token.disabled ? '' : token.value.trim()
  token.value = ''
  fields.disabled = true
  status.textContent = '正在读取生成图清单…'
  try {
    if (!token.disabled && !secret) throw new Error('请填写本人的 MCP 令牌。')
    const report = (done, total) => {
      progress.hidden = false
      progress.max = total
      progress.value = done
      status.textContent = '已校验 ' + done + ' / ' + total + ' 张原图'
    }
    const result = single ? await collectJobImages(jobIds, secret, report) : await collectImages(runId, secret, report)
    save.href = URL.createObjectURL(new Blob([result.bytes], { type: 'application/zip' }))
    save.download = single ? 'images-' + jobIds[0] + '.zip' : 'generated-' + runId + '.zip'
    save.hidden = false
    save.click()
    status.textContent = result.count + ' 张原图全部校验通过。若下载未启动，请手动保存。'
  } catch (error) {
    progress.hidden = true
    status.className = 'error'
    status.textContent = error instanceof TypeError || error.name === 'TimeoutError'
      ? '未能完成取件，请用下方的“只检查连接”核对浏览器能否访问图片接口。'
      : error.message
  } finally {
    fields.disabled = false
  }
}

// 对照终端检测，用空请求区分浏览器连通性和作业授权。忽略表单内容，绝不提交令牌或 Cookie。
async function checkConnection() {
  check.disabled = true
  network.textContent = '正在检查…'
  const probes = [
    ['健康检查', 'GET', '/api/health', 200],
    ['MCP', 'POST', '/mcp/', 401],
    ['单图下载', 'GET', '/mcp/image-jobs/connection-test/image', 401],
  ]
  try {
    const results = await Promise.all(probes.map(async ([name, method, path, expected]) => {
      try {
        const response = await fetch(path, {
          method, credentials: 'omit', mode: 'same-origin', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(12000),
        })
        // 读完探测响应，避免浏览器提前取消。健康检查还应能识别网关返回的登录页。
        const body = await response.text()
        if (path === '/api/health' && response.status === 200) {
          let healthy = false
          try { healthy = JSON.parse(body)?.status === 'ok' } catch { /* 登录页等响应不满足健康检查。 */ }
          if (!healthy) return { text: name + ' 200，内容异常', ok: false }
        }
        return { text: name + ' ' + response.status, ok: response.status === expected }
      } catch {
        return { text: name + ' 未取得响应', ok: false }
      }
    }))
    network.textContent = results.map(result => result.text).join(' · ') + '。' + (results.every(result => result.ok)
      ? '浏览器可以连通三个入口。未带令牌时 401 符合预期，实际取件仍需验证权限。'
      : '预期依次为 200、401、401。请记录时间和检测结果，交给维护人员。')
  } finally {
    check.disabled = false
  }
}

// 分享链接只预填编号。不开启自动下载，不接受链接指定的身份、密钥或服务地址。
const trusted = location.origin === 'https://pagent.ahagamecenter.com'
  || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
if (trusted && window.top === window.self && window.isSecureContext) {
  const id = location.hash.slice(1)
  if (/^[a-z0-9_-]{1,128}$/.test(id)) run.value = id
  if (/^jobs=[a-z0-9_-]{1,128}(,[a-z0-9_-]{1,128}){0,19}$/.test(id)) {
    source.value = 'jobs'
    jobs.value = id.slice(5).split(',').join('\n')
  }
  fields.disabled = false
  updateMode()
  check.disabled = false
  check.addEventListener('click', checkConnection)
  source.addEventListener('change', updateMode)
  mode.addEventListener('change', updateMode)
  run.addEventListener('input', clearResult)
  jobs.addEventListener('input', clearResult)
  token.addEventListener('input', clearResult)
  document.querySelector('form').addEventListener('submit', download)
  window.addEventListener('pagehide', updateMode)
} else {
  status.textContent = '请在独立标签页中通过游戏工厂正式 HTTPS 域名打开此页。'
}
