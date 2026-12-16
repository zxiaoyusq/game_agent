// 基线验收夹具，实际项目不带入。本地贴图经真实输入拖动，触发保存和关卡推进。
import {loadFrames} from '../assets/frames.mjs'
import {timeline, burst} from '../animation/timeline.mjs'
import {guide} from '../tutorial/guide.mjs'

export async function createGame({view, overlay, save}) {
  const frames = await loadFrames({block: {path: './resources/block.png', rect: [16, 0, 16, 16]}})
  // 有本地 Fengari 时，用源包脚本的运算结果判定成功。纯 JS 用例不依赖 Lua。
  const vm = await createRules(view)
  const clock = timeline()
  const tutorial = guide([{event: 'drop'}], () => {
    overlay.textContent = '请向右拖动'
    return () => { overlay.textContent = '' }
  })
  const won = save.load(false, value => value === true)
  const block = view.sprite(frames.block, won ? 405 : 270, 480, 80, 80)
  if (won) overlay.textContent = '已恢复进度'
  let dragging = false
  return {
    input({type, x, y}) {
      if (type === 'down') dragging = Math.abs(block.x - x) < 40 && Math.abs(block.y - y) < 40
      if (type === 'move' && dragging) { block.x = x; block.y = y }
      if (type === 'up' && dragging && vm.drop(block.x) && tutorial.accept('drop')) {
        burst(view, frames.block, clock, {x, y, radius: 50, seconds: .12})
        if (save.write(true)) overlay.textContent = '已进入下一关'
      }
      if (type === 'up' || type === 'cancel') dragging = false
    },
    tick(dt) { clock.tick(dt) },
    destroy() { tutorial.destroy(); clock.clear(); vm.close() },
  }
}

async function createRules(view) {
  if (!document.querySelector('meta[name="fixture-lua"]')) return {drop: x => x > 380, close() {}}
  const {loadDefold} = await import('../adapters/defold.mjs')
  const vm = await loadDefold({rules:'modules/rules.lua'}, 'return require("rules")')
  const original = await loadFrames({target:{path:'./defold/target.png'}})
  view.sprite(original.target, 405, 480, 90, 90)
  return {drop: x => vm.call('drop', x), close: () => vm.close()}
}
