// 普通验收和动画取证共用同一构建入口、私有文件限制及 Unity 压缩规则。
import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'

// 与工作台 unity_web.py 一致，不开放普通压缩包、其他脚本或任意目录下的数据文件。
const unityAsset = /^[^./\\][^/\\]*\.(?:data|(?:data|wasm|framework\.js)\.(?:br|gz))$/i
const unityTypes = { '.wasm': 'application/wasm', '.js': 'application/javascript', '.json': 'application/json' }

export async function serveBuild() {
  const root = path.resolve('.game-agent/build')
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' }
  const server = createServer(async (request, response) => {
    try {
      const file = path.resolve(root, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html')))
      if (!file.startsWith(root + path.sep)) throw new Error('越界路径')
      // 部署配置、说明和备份可在私有暂存中核对；隔离浏览器与工作台均不提供这些文件。
      const parts = path.relative(root, file).split(path.sep)
      const name = path.basename(file).toLowerCase()
      if (parts.some(part => part.startsWith('.')) || ['_headers', 'readme.md'].includes(name) || name.endsWith('.js-bak')) {
        throw new Error('私有构建文件')
      }
      const suffix = path.extname(name)
      if (['.data', '.br', '.gz'].includes(suffix) &&
          (!(parts.length === 1 || (parts.length === 2 && parts[0] === 'Build')) || !unityAsset.test(name))) {
        throw new Error('不支持的构建资源')
      }
      // 构建暂存阶段禁止符号链接，读取时再次核对，避免脚本另行替换。
      if (await realpath(file) !== file) throw new Error('禁止读取构建链接')
      const data = await readFile(file)
      const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }
      if (suffix === '.br' || suffix === '.gz') {
        headers['Content-Type'] = unityTypes[path.extname(name.slice(0, -3))] || 'application/octet-stream'
        headers['Content-Encoding'] = suffix === '.br' ? 'br' : 'gzip'
      } else if (suffix === '.unityweb') {
        // 与工作台试玩一致，识别原文件的压缩标记；未压缩的包不能误发 br。
        const inner = path.extname(file.slice(0, -9)).toLowerCase()
        headers['Content-Type'] = unityTypes[inner] || 'application/octet-stream'
        const marker = data.subarray(0, 64).indexOf('UnityWeb Compressed Content (brotli)')
        if (data[0] === 31 && data[1] === 139 && data[2] === 8) headers['Content-Encoding'] = 'gzip'
        else if (marker >= 0 && marker <= 3) headers['Content-Encoding'] = 'br'
      }
      response.writeHead(200, headers)
      response.end(data)
    } catch { response.writeHead(404); response.end('资源不存在') }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return server
}
