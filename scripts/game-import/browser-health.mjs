// 只识别外站的广告 SDK 脚本。本地同名资源、游戏引擎及通用 init 异常均保留原诊断。
function isExternalAdScript(request, url, origin) {
  if (request.resourceType() !== 'script' || url.origin === origin || !/^https?:$/.test(url.protocol)) return false
  return /\/(?:adsdk(?:[._-][\w.-]+)?|adsbygoogle)\.js$/i.test(url.pathname)
}

// 按 SDK 文件、广告服务和投放接口识别实际请求。游戏自己的广告位脚本、空配置和贴图可继续加载。
function adRequestKind(url, origin, allowed) {
  if (!/^(?:https?|wss?):$/.test(url.protocol)) return null
  const path = url.pathname
  const external = url.origin !== origin
  const sdkFile = /\/(?:adsdk(?:[._-][\w.-]+)?|adsbygoogle|crazygames-sdk(?:-v\d+)?(?:\.min)?|poki-sdk(?:[._-][\w.-]+)?|minimal-sdk\/\d+-\d+\/y8\.min)\.js$/i
  if (sdkFile.test(path) || (external && allowed?.has('script ' + url.href))) return 'ad_sdk'
  const adHost = /(^|\.)(?:sdk\.crazygames\.com|html5\.api\.gamedistribution\.com|imasdk\.googleapis\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagservices\.com)$/
  if (external && adHost.test(url.hostname)) return 'ad_request'
  if (external && /^(?:ads?|adserver|adservice|pagead\d*)\./i.test(url.hostname)) return 'ad_request'
  if ((external || /^\/api\//i.test(path)) &&
      /\/(?:ads?|adserver|pagead|gampad|vast|preloadAd|requestAd|showAd|commercialBreak|rewardedBreak|interstitial)(?:\/|\.|$)/i.test(path)) return 'ad_request'
  return null
}

// 同一请求的发起和失败事件只记一次，不把查询串、令牌和内联文档内容写入报告。
function recordAd(observations, kind, url) {
  const address = /^(?:https?|wss?):$/.test(url.protocol) ? url.origin + url.pathname : url.protocol
  const {adViolations, errors} = observations
  if (adViolations.length >= 50 || adViolations.some(item => item.kind === kind && item.url === address)) return
  adViolations.push({kind, url: address})
  errors.push((kind === 'ad_iframe' ? '仍在展示广告框 ' : '仍在请求广告资源 ') + address)
}

// 本地或内联创意可能不发起任何外部请求。仅在广告框实际有内容且可见时判失败，保留空位。
export async function inspectAdFrames(page, observations) {
  if (!observations.adViolations) return
  for (const frame of page.frames()) {
    if (!frame.parentFrame() || frame.isDetached()) continue
    try {
      const element = await frame.frameElement()
      const marked = await element.evaluate(el => {
        if (el.closest('[data-ad-slot], [data-ad-client], ins.adsbygoogle')) return true
        const label = [el.id, el.name, el.title, el.className, el.getAttribute('aria-label')].join(' ')
        return /(?:^|[\s_-])(?:ads?|advertisement|adframe|adslot|adbanner)(?:$|[\s_-])|广告/i.test(label)
      })
      if (!marked || !await element.isVisible()) continue
      const filled = await frame.evaluate(() => Boolean(document.body?.innerText.trim() ||
        document.querySelector('img[src], video, canvas, object, embed, iframe, svg')))
      if (filled) recordAd(observations, 'ad_iframe', new URL(frame.url()))
    } catch (error) {
      // 动态销毁的子框不再展示，请求证据仍保留。真正的浏览器异常不能静默忽略。
      if (!frame.isDetached()) throw error
    }
  }
}

export function observePage(page, origin, {captureConsoleErrors = false, resources, requireAdFree = false} = {}) {
  const errors = [], failedScripts = [], warnings = [], resourceErrors = [], unityAssets = [], textureErrors = []
  const observations = {errors, failedScripts, warnings, resourceErrors, unityAssets, textureErrors}
  // 回放和最终交付分别取证。只有本地完整 GET 收完响应才记录，预加载请求和失败不能混用。
  const received = new WeakMap(), loaded = new Set()
  page.on('requestfinished', request => {
    const name = received.get(request)
    if (!name || loaded.has(name) || loaded.size >= 256) return
    loaded.add(name)
    ;(observations.levelAssets ??= []).push(name)
  })
  // 本地减包只接受宿主从原 ZIP 提取的完整 HTTPS 地址和同一资源类型；日志仍去掉查询参数。
  const allowed = resources && new Set(resources.map(item => item.type + ' ' + new URL(item.url).href))
  if (requireAdFree === true) {
    observations.adViolations = []
    // 每端独占一个浏览器上下文，监听发起事件也能覆盖弹出页、请求被拦和请求成功的情况。
    const context = page.context?.() ?? page
    const check = request => {
      const url = new URL(request.url())
      const kind = adRequestKind(url, origin, allowed)
      if (kind) recordAd(observations, kind, url)
    }
    context.on('request', check)
    page.on('websocket', check)
  }
  function recordFailure(request, reason) {
    const url = new URL(request.url())
    const failure = {url: url.origin + url.pathname, reason}
    if (request.resourceType() === 'script' && failedScripts.length < 50) failedScripts.push(failure)
    const ad = observations.adViolations && adRequestKind(url, origin, allowed)
    if (ad) {
      recordAd(observations, ad, url)
      resourceErrors.push(failure)
      return
    }
    const optional = allowed ? url.protocol === 'https:' && url.origin !== origin &&
      allowed.has(request.resourceType() + ' ' + url.href) : isExternalAdScript(request, url, origin)
    if (optional) {
      const kind = request.resourceType() === 'stylesheet' ? 'external_font_stylesheet' : 'external_ad_sdk'
      warnings.push({kind, ...failure})
    } else {
      resourceErrors.push(failure)
      errors.push(reason + ' ' + failure.url)
    }
  }
  page.on('pageerror', error => errors.push(error.message))
  // Unity 某些版本仅向控制台报告贴图失败，即使画布仍能接收输入也必须记入验收。
  page.on('console', message => {
    const text = message.text()
    const invalidTexture = /older version of crunch|failed to decompress crunch texture data/i.test(text)
    if (invalidTexture && textureErrors.length < 10) textureErrors.push(text.slice(0, 300))
    if ((invalidTexture || (captureConsoleErrors && message.type() === 'error'))
      && !text.startsWith('Failed to load resource:') && errors.length < 50) errors.push(text.slice(0, 300))
  })
  page.on('response', response => {
    const url = new URL(response.url())
    if (url.origin === origin && response.status() === 200 &&
        (/\.(?:glb|gltf|gb|tmx|tmj|tsj)$/i.test(url.pathname) || /\/(?:maps?|levels?|stages?|scenes?|worlds?|zones?|chapters?)[./_-]/i.test(url.pathname))) {
      const request = response.request()
      if (request.method() === 'GET') {
        try {
          const name = decodeURIComponent(url.pathname.slice(1))
          if (name.length <= 512 && !/[\x00-\x1f\\?#]/.test(name)) received.set(request, name)
        } catch { /* 不能规范化为包内相对路径的请求不作为加载证据。 */ }
      }
    }
    if (url.origin === origin && url.pathname.toLowerCase().endsWith('.unityweb') && unityAssets.length < 100) {
      const headers = response.headers()
      unityAssets.push({path: url.pathname, status: response.status(), encoding: headers['content-encoding'] || null,
        contentType: headers['content-type'] || null})
    }
    if (response.status() >= 400) recordFailure(response.request(), String(response.status()))
  })
  page.on('requestfailed', request => {
    // 浏览器主动中止的音视频预加载不等同于资源缺失；脚本和文档的加载失败总是记录。
    const reason = request.failure()?.errorText || '请求失败'
    if (reason !== 'net::ERR_ABORTED' || ['script', 'document'].includes(request.resourceType()) ||
      (allowed && new URL(request.url()).origin !== origin)) {
      recordFailure(request, reason)
    }
  })
  return observations
}

export async function inspectUnityFrames(page, origin) {
  // 页面若暴露 Unity 实例，可直接观察初始化完成。没有这个信号时仅报告实际观察到的加载程度。
  const results = []
  for (const frame of page.frames()) {
    const url = new URL(frame.url(), origin)
    if (url.origin !== origin || !await frame.evaluate(() => typeof window.createUnityInstance === 'function')) continue
    try {
      await frame.waitForFunction(() => Boolean(window.unityInstance), null, {timeout: 15000})
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error
    }
    const metrics = await frame.evaluate(() => ({
      initialized: Boolean(window.unityInstance),
      marks: performance.getEntriesByType('mark').filter(m => /unity.*(init|ready)/i.test(m.name))
        .slice(0, 12).map(m => ({name: m.name.slice(0, 100), msFromNavigation: Math.round(m.startTime)})),
    }))
    results.push({entry: url.pathname, ...metrics})
  }
  return results
}

export async function hasGameSurface(page, origin) {
  // 只作为允许美术开发的依据。存在可见游戏画布不能证明玩法、广告回调或奖励发放正常。
  for (const frame of page.frames()) {
    if (new URL(frame.url(), origin).origin !== origin) continue
    const canvases = await frame.locator('canvas:visible').all()
    for (const canvas of canvases) {
      const box = await canvas.boundingBox()
      if (box && box.width >= 64 && box.height >= 64) return true
    }
  }
  return false
}

export function browserVerdict(views) {
  if (views.some(view => view.adViolations?.length)) return {passed: false, developmentReady: false}
  const passed = view => view.status === 200 && view.errors.length === 0
  const developmentReady = view => passed(view) || (view.status === 200 && view.gameSurface && !view.textureErrors?.length
    && view.resourceErrors.length === 0 && view.warnings.some(item => item.kind === 'external_ad_sdk'))
  return {passed: views.every(passed), developmentReady: views.every(developmentReady)}
}
