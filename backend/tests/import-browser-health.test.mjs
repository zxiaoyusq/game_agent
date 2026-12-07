import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { browserVerdict, observePage } from '../../scripts/game-import/browser-health.mjs'

const origin = 'http://127.0.0.1:8080'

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
