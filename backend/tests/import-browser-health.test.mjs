import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { artVerdict, requestsLandscape } from '../../scripts/game-import/art-preview.mjs'
import { browserVerdict, observePage } from '../../scripts/game-import/browser-health.mjs'

const origin = 'http://127.0.0.1:8080'

test('关卡取证只记完整的本地 GET，删除查询信息，去除重复请求和失败响应', () => {
  const page = new EventEmitter()
  const data = observePage(page, origin)
  for (const [file, method, status, finish] of [['/maps/red.glb?v=private', 'GET', 200, true],
    ['/maps/red.glb', 'GET', 200, true], ['/levels/two.json', 'GET', 200, true],
    ['/maps/blue.glb', 'GET', 200, false], ['/maps/blue.glb', 'GET', 206, true],
    ['/maps/green.glb', 'HEAD', 200, true], ['https://other.invalid/x.glb', 'GET', 200, true]]) {
    const request = {method: () => method}
    page.emit('response', {url: () => new URL(file, origin).href, status: () => status, request: () => request})
    if (finish) page.emit('requestfinished', request)
  }
  assert.deepEqual(data.levelAssets, ['maps/red.glb', 'levels/two.json'])
})

test('美术预览竖屏有转屏提示时，必须另外取得手机横屏的真实资源回执', () => {
  assert.equal(requestsLandscape('Rotate your phone to play'), true)
  assert.equal(requestsLandscape('请旋转手机后继续'), true)
  assert.equal(requestsLandscape('Rotate the shape to play'), false)
  const desktop = {name: 'desktop', status: 200, receivedSha256: 'a'}
  const mobile = {...desktop, name: 'mobile'}
  assert.equal(artVerdict([desktop, mobile], 'a').passed, true)
  assert.equal(artVerdict([desktop, mobile], 'a', 'b').passed, false)
  assert.equal(artVerdict([desktop, {...mobile, receivedSha256: 'b'}], 'a', 'b').passed, true)
  mobile.requiresLandscape = true
  assert.equal(artVerdict([desktop, mobile], 'a').passed, false)
  const landscape = {...desktop, name: 'mobile-landscape'}
  assert.equal(artVerdict([desktop, mobile, landscape], 'a').passed, true)
  assert.equal(artVerdict([desktop, mobile, landscape], 'a', 'b').passed, true)
  assert.equal(artVerdict([desktop, mobile, {...landscape, receivedSha256: 'b'}], 'a').passed, false)
  assert.equal(artVerdict([desktop, mobile, {...landscape, requiresLandscape: true}], 'a').passed, false)
})

test('只读试玩记录实际 Unity 响应头以及模板捕获的初始化错误', () => {
  const page = new EventEmitter()
  const data = observePage(page, origin, {captureConsoleErrors: true})
  page.emit('response', {url: () => origin + '/Build/game.wasm.unityweb?version=1', status: () => 200,
    headers: () => ({'content-type': 'application/wasm', 'content-encoding': 'br'})})
  assert.deepEqual(data.unityAssets, [{path: '/Build/game.wasm.unityweb', status: 200, contentType: 'application/wasm', encoding: 'br'}])
  page.emit('console', {type: () => 'error', text: () => 'Failed to load resource: net::ERR_FAILED'})
  assert.deepEqual(data.errors, [])
  page.emit('console', {type: () => 'error', text: () => 'Unity 引擎初始化失败'})
  assert.equal(browserVerdict([{status: 200, ...data}]).passed, false)
})
function viewport() {
  const page = new EventEmitter()
  const result = {status: 200, ...observePage(page, origin), gameSurface: true}
  function fail(url) {
    page.emit('requestfailed', {url: () => url, resourceType: () => 'script',
      failure: () => ({errorText: 'net::ERR_INTERNET_DISCONNECTED'})})
  }
  return {result, page, fail}
}

test('Unity 画布正常且有广告警告时，贴图转码错误仍然阻断验收', () => {
  const {result, page, fail} = viewport()
  fail('https://cdn.example.com/adsdk.js')
  page.emit('console', {type: () => 'warning', text: () => 'Failed to decompress Crunch texture data'})
  assert.equal(result.textureErrors.length, 1)
  assert.deepEqual(browserVerdict([result]), {passed: false, developmentReady: false})
})

test('广告加载失败可降级，未处理的页面异常必须留待最终验收', () => {
  const {result, page, fail} = viewport()
  fail('https://cdn.example.com/sdk/adsdk_1.8.0.0.js?key=private')
  assert.equal(result.warnings[0].url, 'https://cdn.example.com/sdk/adsdk_1.8.0.0.js')
  assert.deepEqual(browserVerdict([result]), {passed: true, developmentReady: true})
  page.emit('pageerror', new Error("Cannot read properties of undefined (reading 'init')"))
  assert.deepEqual(browserVerdict([result]), {passed: false, developmentReady: true})
  assert.deepEqual(browserVerdict([result, {...result, gameSurface: false}]), {passed: false, developmentReady: false})
  fail(origin + '/engine.js')
  assert.deepEqual(browserVerdict([result]), {passed: false, developmentReady: false})
})

test('本地同名 SDK、普通外部脚本和单独的 init 异常均不能享受广告降级', () => {
  for (const url of [origin + '/adsdk.js', 'https://cdn.example.com/core.js']) {
    const {result, fail} = viewport()
    fail(url)
    assert.deepEqual(browserVerdict([result]), {passed: false, developmentReady: false})
  }
  const {result, page} = viewport()
  page.emit('pageerror', new Error("Cannot read properties of undefined (reading 'init')"))
  assert.deepEqual(browserVerdict([result]), {passed: false, developmentReady: false})
})
