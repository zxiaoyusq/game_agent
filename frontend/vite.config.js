import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const backendPort = process.env.BACKEND_PORT || '8003'

// 用浏览器生成的编号对照登录请求的转发进度，日志只保留编号、阶段、耗时和状态码。
function configureLoginDiagnostics(proxy) {
  const active = new WeakMap()
  proxy.on('start', (request, response) => {
    if (request.method !== 'POST' || !request.url?.startsWith('/api/auth/login?')) return
    const attempt = new URLSearchParams(request.url.slice('/api/auth/login?'.length)).get('attempt')
    if (!attempt || !/^[0-9a-f]{12}$/.test(attempt)) return

    const start = Date.now()
    const log = (event) => console.info(`[登录转发] ${attempt} ${event} ${Date.now() - start}ms`)
    active.set(request, log)
    log('入口收到请求')
    response.once('finish', () => log('入口响应已写出'))
    response.once('close', () => {
      if (!response.writableFinished) log('入口响应提前中断')
    })
  })
  proxy.on('proxyReq', (upstream, request) => {
    const log = active.get(request)
    if (log) upstream.once('finish', () => log('登录请求体已发往后端'))
  })
  proxy.on('proxyRes', (upstream, request) => {
    const log = active.get(request)
    if (!log) return
    log(`后端返回 ${upstream.statusCode}`)
    upstream.once('end', () => log('后端响应已读完'))
    upstream.once('aborted', () => log('后端响应提前中断'))
  })
}

// https://vite.dev/config/
export default defineConfig({
  // 取件页独立加载，运行失败或工作台未打开时也能从浏览器直接访问。
  build: {
    rolldownOptions: { input: ['index.html', 'tools/game-download/index.html'] },
  },
  plugins: [
    vue(),
    {
      name: 'local-development-only',
      // 参数覆盖配置后再次核对，防止旧的 --host 参数将开发服务暴露到公网。
      configResolved(config) {
        if (config.command !== 'serve') return
        for (const host of [config.server.host, config.preview.host]) {
          if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
            throw new Error('开发与预览服务器仅允许本机访问，正式环境请使用静态构建')
          }
        }
      },
    },
  ],
  preview: { host: '127.0.0.1' },
  server: {
    host: '127.0.0.1',
    port: 24681,
    strictPort: true,
    // 工作台 API 与远程 MCP 共用后端；保留路径和认证头，MCP 由后端负责鉴权。
    // 生产部署时通常通过 nginx 把 /api 反代到后端，前端打包输出无需感知此配置
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${backendPort}`,
        changeOrigin: true,
        configure: configureLoginDiagnostics,
      },
      '/mcp': {
        target: `http://127.0.0.1:${backendPort}`,
        changeOrigin: true,
      },
    },
  },
})
