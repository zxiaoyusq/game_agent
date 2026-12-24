// 仅检测游戏工厂的固定 HTTPS 入口，不读取凭据文件，不发送认证头，不跟随跳转。
'use strict'

const dns = require('node:dns').promises
const https = require('node:https')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { performance } = require('node:perf_hooks')

const host = 'pagent.ahagamecenter.com'
const url = `https://${host}/mcp/`
const windows = process.platform === 'win32'
const started = new Date()
const elapsed = start => Math.round(performance.now() - start)
const label = ip => createHash('sha256').update(ip).digest('hex').slice(0, 8)
const code = error => /^[A-Z0-9_]{1,64}$/.test(error?.code) ? error.code : 'UNKNOWN'

// 逐个测试当前系统返回的地址，始终保留真实域名、SNI 和证书校验。
function probe(address, family) {
  return new Promise(resolve => {
    const start = performance.now()
    let phase = 'TCP'
    const line = [`Node IPv${family} #${label(address)}`]
    const req = https.request(url, {
      method: 'POST', agent: new https.Agent({ keepAlive: false, proxyEnv: {} }),
      family, servername: host, rejectUnauthorized: true,
      lookup: (_name, _options, done) => done(null, address, family),
      headers: { 'Content-Length': 0, Accept: 'application/json, text/event-stream' },
    })
    const timer = setTimeout(() => req.destroy(Object.assign(new Error(), { code: 'ETIMEDOUT' })), 10000)
    function finish(result) {
      clearTimeout(timer)
      resolve([...line, result, `总计=${elapsed(start)}ms`].join(' '))
    }
    req.on('socket', socket => {
      socket.once('connect', () => {
        line.push(`TCP=${elapsed(start)}ms`)
        phase = 'TLS'
      })
      socket.once('secureConnect', () => {
        line.push(`TLS=${elapsed(start)}ms`)
        phase = 'HTTP'
      })
    })
    req.once('response', response => {
      const bearer = /^Bearer\b/i.test(response.headers['www-authenticate'] || '')
      finish(`HTTP=${response.statusCode} Bearer挑战=${bearer ? '有' : '无'}`)
      response.destroy()
    })
    req.once('error', error => finish(`失败阶段=${phase} 错误=${code(error)}`))
    req.end()
  })
}

async function nodeCheck() {
  const start = performance.now()
  let timer
  let answers
  try {
    answers = await Promise.race([
      dns.lookup(host, { all: true }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(), { code: 'ETIMEDOUT' })), 8000)
      }),
    ])
  } catch (error) {
    return [`DNS 查询失败：${code(error)}`]
  } finally {
    clearTimeout(timer)
  }

  const entries = [...new Map(answers.map(item => [item.address, item])).values()]
  const lines = [`DNS=${elapsed(start)}ms，系统返回 ${entries.length} 个地址，最多检查前 4 个`]
  for (const { address, family } of entries.slice(0, 4)) {
    lines.push(await probe(address, family))
  }
  return lines
}

// 独立使用系统 curl 的解析与证书链。只传最小运行环境，不记录响应正文或原始报错。
function curlCheck() {
  const root = process.env.SystemRoot || 'C:\\Windows'
  const program = windows ? join(root, 'System32', 'curl.exe') : '/usr/bin/curl'
  const args = ['-q', '--noproxy', '*', '-sS', '--connect-timeout', '6', '--max-time', '10',
    '-X', 'POST', '-o', windows ? 'NUL' : '/dev/null', '-w',
    '%{http_code} %{time_namelookup} %{time_connect} %{time_appconnect} %{remote_ip}', url]
  return new Promise(resolve => {
    execFile(program, args, { windowsHide: true, timeout: 12000, env: windows ? { SystemRoot: root } : {} },
      (error, stdout) => {
        const status = error ? (Number.isInteger(error.code) ? error.code : code(error)) : 0
        const parts = stdout.trim().split(/\s+/)
        if (!/^\d{3}$/.test(parts[0]) || !parts.slice(1, 4).every(v => /^[0-9.]+$/.test(v)) || parts.length < 4) {
          resolve(`curl 无检测结果，退出码=${status}`)
          return
        }
        const [http, dnsTime, tcp, tls, ip] = parts
        resolve(`curl ${ip ? '#' + label(ip) : '未连接'} 退出码=${status} HTTP=${http} DNS=${dnsTime}s TCP=${tcp}s TLS=${tls}s`)
      })
  })
}

async function main() {
  const lines = [`游戏工厂匿名直连检查：${url}`, `UTC=${started.toISOString()} 北京时间=${new Date(started.getTime() + 8 * 3600000).toISOString().slice(0, 19)}+08:00`,
    `系统=${process.platform} Node=${process.version}`]
  lines.push(...await nodeCheck(), await curlCheck())
  const text = lines.join('\r\n')
  console.log(text)
  const filename = `mcp-check-${started.getTime()}.txt`
  try {
    writeFileSync(join(__dirname, filename), '\uFEFF' + text + '\r\n', { flag: 'wx', mode: 0o600 })
    console.log(`已在脚本目录生成 ${filename}，回传时请注明当前网络。`)
  } catch {
    console.log('报告未能写入，请回传上方检测结果。')
  }
}

main().catch(error => {
  console.error(`检测未完成：${code(error)}`)
  process.exitCode = 1
})
