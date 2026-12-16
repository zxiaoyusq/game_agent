// 在真实游戏入口观察指定贴图。浏览器取得资源与页面实际显示图片分别取证。
import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'

// 仅识别可见文字里的转屏提示，避免把藏在网页模板中的横屏说明当作当前画面。
export function requestsLandscape(text) {
  return /rotate (?:your |the )?(?:phone|device|screen)|turn (?:your |the )?(?:phone|device) (?:sideways|horizontally)|gira el móvil|请.{0,5}(?:横屏|旋转手机)|横屏(?:体验|游玩)/i.test(text)
}

export function artVerdict(views, digest, portraitDigest = digest) {
  // 竖屏被遮挡时，保留原始记录并以手机横屏核对资源。加载成功不等于游戏内可见。
  const phone = views.find(view => view.name === 'mobile')
  const mobile = phone?.requiresLandscape ? views.find(view => view.name === 'mobile-landscape') : phone
  const passed = [views.find(view => view.name === 'desktop'), mobile].every(
    view => view?.status === 200 && !view.requiresLandscape &&
      view.receivedSha256 === (view.name === 'mobile' ? portraitDigest : digest))
  return { passed }
}

export async function captureArt(page, origin, plan, viewport) {
  const urlFor = name => origin + '/' + name.split('/').map(encodeURIComponent).join('/')
  const expected = viewport === 'mobile' && plan.portrait ? plan.portrait : plan
  const asset = urlFor(expected.asset)
  const entry = urlFor(plan.entry)
  const received = page.waitForResponse(response =>
    response.url().split(/[?#]/)[0] === asset && response.ok(), { timeout: 12000 })
    .then(async response => createHash('sha256').update(await response.body()).digest('hex')).catch(() => null)
  await mkdir(plan.directory, { recursive: true })
  // 从首次提交文档开始观察，等到 networkidle 往往已经错过加载页。
  const response = await page.goto(entry, { waitUntil: 'commit', timeout: 30000 })
  const element = await page.waitForFunction(target => Array.from(document.images).find(image => {
    const rect = image.getBoundingClientRect()
    const style = getComputedStyle(image)
    const centerX = Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2))
    const centerY = Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2))
    return document.elementFromPoint(centerX, centerY) === image && image.complete && image.naturalWidth > 0 && image.currentSrc.split(/[?#]/)[0] === target &&
      rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight &&
      rect.width > 0 && rect.height > 0 && style.visibility === 'visible' && Number(style.opacity) > 0
  }), asset, { timeout: 6500, polling: 'raf' }).catch(() => null)
  let imageScreenshot = null
  if (element) {
    const file = plan.directory + '/' + viewport + '-image.png'
    try {
      await element.asElement().screenshot({ path: file, timeout: 1500 })
      imageScreenshot = file
    } catch { /* 短暂出现的元素可能已隐藏，保留已加载和页面截图的证据。 */ }
    await element.dispose()
  }
  const screenshot = plan.directory + '/' + viewport + '.png'
  await page.screenshot({ path: screenshot, timeout: 8000 })
  const requiresLandscape = viewport !== 'desktop' &&
    requestsLandscape(await page.locator('body').innerText({ timeout: 1000 }).catch(() => ''))
  return { name: viewport, asset: expected.asset, expectedSha256: expected.sha256,
    status: response.status(), receivedSha256: await received, imageScreenshot, screenshot,
    ...(requiresLandscape && { requiresLandscape }) }
}
