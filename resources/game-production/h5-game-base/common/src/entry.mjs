import {design, saveKey} from '../config/game.mjs'
import {createGame} from './game/main.mjs'
import {mount} from './engine/__RENDERER__.mjs'
import {startLoop} from './core/loop.mjs'
import {bindInput} from './input/pointer.mjs'
import {createSave} from './storage/save.mjs'

// 引擎只运行一份。重开回合时复用画布，销毁旧输入、计时任务和节点。
const canvas = document.getElementById('GameCanvas')
const overlay = document.getElementById('overlay')
const view = await mount(canvas, design)
const save = createSave(saveKey)
let stop = () => {}
let restarting = false
export async function restart() {
  // 防止连点重开让两轮异步资源加载同时安装输入和动画循环。
  if (restarting) return
  restarting = true
  let game
  try {
    stop()
    stop = () => {}
    game = await createGame({view, overlay, design, save, restart})
  } finally {
    restarting = false
  }
  const loop = startLoop({
    tick(dt, time) {
      game.tick?.(dt, time)
      view.render()
      if (view.ctx && game.draw) {
        view.ctx.save()
        game.draw(view.ctx)
        view.ctx.restore()
      }
    },
    pause(paused) { view.pause?.(paused); game.pause?.(paused) },
  })
  const release = bindInput(canvas, design, event => {
    if (!loop.paused) game.input?.(event)
  })
  stop = () => {
    loop.stop()
    release()
    game.destroy?.()
    view.clear()
    overlay.replaceChildren()
  }
}
await restart()
window.addEventListener('pagehide', event => { if (!event.persisted) stop() })
