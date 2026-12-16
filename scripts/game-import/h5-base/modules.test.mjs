// 测试临时安装到 cwd 的工程，避免从模板源码误读另一版本。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
const src = existsSync('tests/h5-base.json') ? path.resolve('src')
  : path.resolve(import.meta.dirname, '../../../resources/game-production/h5-game-base/common/src')
const load = name => import(pathToFileURL(path.join(src, name + '.mjs')))
const {toDesign} = await load('input/pointer')
const {timeline, burst} = await load('animation/timeline')
const {startLoop} = await load('core/loop')
const {guide} = await load('tutorial/guide')
const {createSave} = await load('storage/save')
const {createLua} = await load('adapters/defold')
const {levelAt} = await load('game/levels')

test('关卡参数和奖励按难度、单关覆盖，重开不沿用已操作的局面', () => {
  const levels = [{board:[[1, 2]], difficulty:'hard', rewards:{coins:3}}, {}]
  const balance = {defaults:{moves:20, rewards:{coins:1}}, difficulties:{hard:{moves:12, rewards:{stars:2}}}}
  const round = levelAt(levels, 0, balance)
  assert.deepEqual(round.rewards, {coins:3, stars:2})
  assert.equal(round.moves, 12)
  round.board[0].pop()
  assert.deepEqual(levelAt(levels, 0, balance).board, [[1, 2]])
  assert.equal(levelAt(levels, 1, balance).moves, 20)
  assert.throws(() => levelAt(levels, 2, balance), /关卡索引/)
  assert.throws(() => levelAt(levels, 0), /未配置难度档/)
})

test('竖屏和横屏的边缘坐标按相同比例还原', () => {
  const rect = {width: 800, height: 600, left: 0, top: 0}
  assert.deepEqual(toDesign(rect, {width: 400, height: 600}, {clientX: 200, clientY: 100}), {x:0, y:100})
  assert.deepEqual(toDesign(rect, {width: 800, height: 400}, {clientX: 200, clientY: 100}), {x:200, y:0})
})

test('暂停期间不推进，恢复不追赶后台时钟，销毁后无残留回调', () => {
  let id = 0
  const frames = new Map(), durations = []
  const host = {
    document: Object.assign(new EventTarget(), {hidden:false}),
    requestAnimationFrame(fn) { frames.set(++id, fn); return id },
    cancelAnimationFrame(key) { frames.delete(key) },
  }
  const frame = now => {
    const fn = frames.get(id)
    frames.delete(id)
    fn(now)
  }
  const loop = startLoop({tick(dt){ durations.push(dt) }}, host)
  frame(0)
  frame(10)
  host.document.hidden = true
  host.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(frames.size, 0)
  host.document.hidden = false
  host.document.dispatchEvent(new Event('visibilitychange'))
  frame(5000)
  loop.stop()
  host.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(frames.size, 0)
  assert.deepEqual(durations, [0, .01, 0])
})

test('粒子按时间推进和回收，错误动作不能跳过教学', () => {
  const active = new Set()
  const view = {sprite() { const s = {destroy:()=>active.delete(s)}; active.add(s); return s }}
  const clock = timeline()
  burst(view, {}, clock, {x:10, y:20, count:6, seconds:1, radius:8})
  clock.tick(.5)
  assert.equal(active.size, 6)
  assert.equal([...active][0].x, 14)
  clock.tick(.5)
  assert.equal(active.size, 0)
  const shown = []
  const guideView = guide([{event:'select'}, {event:'drag'}], item => { shown.push(item.event) })
  assert.equal(guideView.accept('drag'), false)
  assert.equal(guideView.accept('select'), true)
  assert.equal(guideView.accept('drag'), true)
  assert.equal(guideView.index, 2)
  assert.deepEqual(shown, ['select', 'drag'])
})

test('存档按版本和作用域隔离，损坏及写入失败安全返回', () => {
  const values = new Map()
  globalThis.localStorage = {getItem:key=>values.get(key) ?? null, setItem:(key,value)=>values.set(key,value)}
  const a = createSave('progress', 1, 'one')
  assert.equal(a.write({level:3}), true)
  assert.deepEqual(a.load({}), {level:3})
  assert.equal(a.load(-1, () => false), -1)
  assert.equal(createSave('progress', 1, 'two').load(0), 0)
  assert.equal(createSave('progress', 2, 'one').load(0), 0)
  values.set(a.key, '{')
  assert.equal(a.load(0), 0)
  delete globalThis.localStorage
  assert.equal(a.write({}), false)
})

const library = path.resolve(import.meta.dirname, '../../../backend/data/workflow/defold-tools/vendor/fengari-web.js')
test('本地 Fengari 的模块白名单、实际运算及独立状态', {skip: !existsSync(library)}, () => {
  assert.equal(createHash('sha256').update(readFileSync(library)).digest('hex'),
    'fbea0ee4b2e38840f96b03eb7ee162ae391127df26fccd000a2b8756535c8186')
  globalThis.window = {}
  const vm = createRequire(import.meta.url)(library)
  const sources = {
    'a.lua': 'local n=0; return {step=function(x) n=n+x[1]; return {count=n, name=x[2]} end}',
    'host.lua': 'error("unexpected")',
  }
  const modules = {rules:'a.lua'}
  const first = createLua(vm, sources, modules, 'return require("rules")')
  assert.deepEqual(first.call('step', [2,'甲']), {count:2, name:'甲'})
  assert.deepEqual(first.call('step', [3,'乙']), {count:5, name:'乙'})
  first.close()
  const next = createLua(vm, sources, modules, 'return require("rules")')
  assert.equal(next.call('step', [1,'丙']).count, 1)
  next.close()
  assert.throws(() => createLua(vm, sources, modules, 'return require("host")'), /not found/)
  assert.throws(() => createLua(vm, sources, {missing:'bad.lua'}, ''), /不存在/)
})
