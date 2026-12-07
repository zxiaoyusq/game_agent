// 只识别外站的广告 SDK 脚本。本地同名资源、游戏引擎及通用 init 异常均保留原诊断。
function isExternalAdScript(request, url, origin) {
  if (request.resourceType() !== 'script' || url.origin === origin || !/^https?:$/.test(url.protocol)) return false
  return /\/(?:adsdk(?:[._-][\w.-]+)?|adsbygoogle)\.js$/i.test(url.pathname)
}

export function observePage(page, origin, {captureConsoleErrors = false} = {}) {
  const errors = [], failedScripts = [], warnings = [], resourceErrors = [], unityAssets = [], textureErrors = []
  function recordFailure(request, reason) {
    const url = new URL(request.url())
    const failure = {url: url.origin + url.pathname, reason}
    if (request.resourceType() === 'script' && failedScripts.length < 50) failedScripts.push(failure)
    if (isExternalAdScript(request, url, origin)) {
      warnings.push({kind: 'external_ad_sdk', ...failure})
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
    if (reason !== 'net::ERR_ABORTED' || ['script', 'document'].includes(request.resourceType())) {
      recordFailure(request, reason)
    }
  })
  return {errors, failedScripts, warnings, resourceErrors, unityAssets, textureErrors}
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
  const passed = view => view.status === 200 && view.errors.length === 0
  const developmentReady = view => passed(view) || (view.status === 200 && view.gameSurface && !view.textureErrors?.length
    && view.resourceErrors.length === 0 && view.warnings.some(item => item.kind === 'external_ad_sdk'))
  return {passed: views.every(passed), developmentReady: views.every(developmentReady)}
}
