import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { browserVerdict, inspectAdFrames, observePage } from '../../scripts/game-import/browser-health.mjs'

test('本地减包仅容许同类型原始外链失败，新增地址、类型变化、页面异常仍然失败', () => {
  const page = new EventEmitter()
  const sdk = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
  const font = 'https://fonts.googleapis.com/css2?family=Rubik&display=swap'
  const resources = [{type: 'script', url: sdk}, {type: 'stylesheet', url: font}]
  const result = observePage(page, 'http://localhost', {resources})
  function fail(address, type, reason = 'net::ERR_INTERNET_DISCONNECTED') {
    page.emit('requestfailed', {url: () => address, resourceType: () => type,
      failure: () => ({errorText: reason})})
  }
  fail(sdk, 'script')
  fail(font, 'stylesheet')
  assert.equal(result.errors.length, 0)
  assert.deepEqual(result.warnings.map(item => item.kind), ['external_ad_sdk', 'external_font_stylesheet'])
  assert.equal(result.warnings[1].url, 'https://fonts.googleapis.com/css2')
  fail(sdk, 'image')
  fail(font + '&extra=1', 'stylesheet', 'net::ERR_ABORTED')
  fail('https://other.example.org/adsdk.js', 'script')
  fail('http://localhost/engine.js', 'script')
  page.emit('pageerror', new Error('游戏启动失败'))
  assert.equal(result.errors.length, 5)
})

function adFreeView(resources) {
  const origin = 'http://localhost'
  const context = new EventEmitter()
  const page = Object.assign(new EventEmitter(), {context: () => context})
  const health = observePage(page, origin, {resources, requireAdFree: true})
  const view = {status: 200, gameSurface: true, ...health}
  function request(url, type, failure) {
    const item = {url: () => url, resourceType: () => type, failure: () => ({errorText: failure})}
    context.emit('request', item)
    if (failure) page.emit('requestfailed', item)
  }
  return {page, view, request}
}

test('空广告位验收拒绝旧平台 SDK，包含已豁免脚本、断网失败及加载成功', () => {
  for (const url of [
    'https://sdk.crazygames.com/crazygames-sdk-v3.js?token=private',
    'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js?version=1',
    'https://cdn.example.com/adsdk_1.8.0.0.js',
    'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
  ]) {
    const blocked = adFreeView([{type: 'script', url}])
    blocked.request(url, 'script', 'net::ERR_INTERNET_DISCONNECTED')
    const loaded = adFreeView()
    loaded.request(url, 'script')
    for (const {view} of [blocked, loaded]) {
      assert.deepEqual(view.adViolations, [{kind: 'ad_sdk', url: url.split('?')[0]}])
      assert.equal(view.errors.length, 1)
      assert.equal(view.warnings.length, 0)
      assert.deepEqual(browserVerdict([view]), {passed: false, developmentReady: false})
      assert.doesNotMatch(JSON.stringify(view), /private/)
    }
  }
})

test('空广告位验收记录请求发起、被中止的广告接口与广告窗口，失败时禁止降级', () => {
  const {view, request, page} = adFreeView()
  request('https://ad.doubleclick.net/creative?q=private', 'image')
  request('http://localhost/api/ads/rewarded', 'fetch', 'net::ERR_ABORTED')
  request('https://ads.example.com/interstitial', 'document')
  page.emit('websocket', {url: () => 'wss://api.example.com/showAd?id=private'})
  assert.equal(view.adViolations.length, 4)
  assert.equal(view.adViolations.every(item => item.kind === 'ad_request'), true)
  assert.doesNotMatch(JSON.stringify(view), /private/)
  assert.deepEqual(browserVerdict([view]), {passed: false, developmentReady: false})
})

test('已豁免字体、本地空配置和空广告框可保留，可见且已填充的广告框必须失败', async () => {
  const font = 'https://fonts.googleapis.com/css2?family=Rubik&display=swap'
  const {page, view, request} = adFreeView([{type: 'stylesheet', url: font}])
  request(font, 'stylesheet', 'net::ERR_INTERNET_DISCONNECTED')
  request('http://localhost/assets/ads/banner.png', 'image')
  request('http://localhost/ad-slots.js', 'script')
  request('http://localhost/config/ads.json', 'fetch')
  const label = {id: 'google_ads_iframe_slot', getAttribute: () => '', closest: () => null}
  let filled = false
  page.frames = () => [{
    parentFrame: () => ({}), isDetached: () => false, url: () => 'about:srcdoc',
    frameElement: async () => ({evaluate: fn => fn(label), isVisible: async () => true}),
    evaluate: async () => filled,
  }]
  await inspectAdFrames(page, view)
  assert.equal(view.warnings[0].kind, 'external_font_stylesheet')
  assert.deepEqual(view.adViolations, [])
  assert.deepEqual(browserVerdict([view]), {passed: true, developmentReady: true})
  filled = true
  await inspectAdFrames(page, view)
  assert.equal(view.adViolations[0].kind, 'ad_iframe')
  assert.deepEqual(browserVerdict([view]), {passed: false, developmentReady: false})
})
