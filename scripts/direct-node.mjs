// 在新 Node 进程启动前清理环境，避免 Vite 或 HTTP 客户端提前缓存宿主代理。
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import policy from '../resources/direct-network.json' with { type: 'json' }

const env = { ...process.env }
const keys = new Set(Object.keys(policy).map(key => key.toLowerCase()))
for (const key of Object.keys(env)) {
  if (keys.has(key.toLowerCase())) delete env[key]
}
for (const [key, value] of Object.entries(policy)) {
  if (value !== null) env[key] = env[key.toLowerCase()] = value
}

const child = spawn(process.execPath, process.argv.slice(2), { env, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => child.kill(signal))
}
child.once('error', error => {
  console.error('无法启动项目 Node 进程：', error.message)
  process.exitCode = 1
})
child.once('exit', (code, signal) => { process.exitCode = code ?? (128 + constants.signals[signal]) })
