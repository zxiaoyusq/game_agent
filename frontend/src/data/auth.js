import { reactive } from 'vue'
import { request } from '../api/http.js'

export const auth = reactive({ user: null, ready: false, busy: false, error: '' })

const AUTH_TIMEOUT_MS = 15000
const SESSION_RECHECK_MS = 3000

// 超时覆盖响应头和响应体读取，代理或服务一直无响应时也能恢复登录表单。
async function requestAuthUser(path, options = {}, timeoutMs = AUTH_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const result = await request(path, { ...options, signal: controller.signal })
    if (!result?.user) throw new Error('登录服务返回异常，请重试。')
    return result.user
  } catch (cause) {
    if (controller.signal.aborted) throw new DOMException('登录服务响应超时，请重试。', 'TimeoutError')
    throw cause
  } finally {
    clearTimeout(timer)
  }
}

export async function restoreSession() {
  auth.error = ''
  try {
    auth.user = await requestAuthUser('/auth/session')
  } catch (cause) {
    auth.user = null
    if (cause.status !== 401) auth.error = '无法连接登录服务，请检查连接后重试。'
  } finally {
    auth.ready = true
  }
}

export async function login(username, password) {
  if (auth.busy) return
  // 编号可与访问日志对应，仅包含随机字节，不携带用户名或密码。
  const attempt = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('')
  const account = username.trim()
  auth.busy = true
  auth.error = ''
  try {
    auth.user = await requestAuthUser('/auth/login?attempt=' + attempt, { method: 'POST', body: { username: account, password } })
  } catch (cause) {
    const timedOut = cause.name === 'TimeoutError'
    if (timedOut) {
      // 登录响应中断时 Cookie 可能已经生效。仅用一次只读请求核对当前用户名。
      const user = await requestAuthUser('/auth/session?attempt=' + attempt, { cache: 'no-store' }, SESSION_RECHECK_MS).catch(() => null)
      if (user?.username === account) {
        auth.user = user
        return
      }
    }
    if (timedOut || cause.status === 0) {
      const message = timedOut ? '登录服务响应超时，请重试。' : '无法连接登录服务，请检查网络后重试。'
      auth.error = message + ' 请求编号 ' + attempt
    } else {
      auth.error = cause.status === 401 ? '用户名或密码错误，请重新输入。' : cause.message || '登录失败，请重试。'
    }
  } finally {
    auth.busy = false
  }
}

export async function logout() {
  await request('/auth/logout', { method: 'POST' })
  auth.user = null
  auth.error = ''
  // 只广播退出事件，密码与会话令牌不进入浏览器存储。
  try { localStorage.setItem('game-agent-logout', String(Date.now())) } catch { /* 存储受限不影响退出。 */ }
}

export function expireSession() {
  auth.user = null
  auth.error = '登录已失效，请重新登录。'
}
