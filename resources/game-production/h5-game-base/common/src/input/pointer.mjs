// 共用等比例展示的设计坐标，黑边点击不进入玩法逻辑。
export function toDesign(rect, design, {clientX, clientY}) {
  const scale = Math.min(rect.width / design.width, rect.height / design.height)
  return {
    x: (clientX - rect.left - rect.width / 2) / scale + design.width / 2,
    y: (clientY - rect.top - rect.height / 2) / scale + design.height / 2,
  }
}

export function bindInput(canvas, design, input) {
  let pointer = null
  const controller = new AbortController()
  function handle(event) {
    const {x, y} = toDesign(canvas.getBoundingClientRect(), design, event)
    const type = event.type.slice('pointer'.length)
    if (type === 'down') {
      if (pointer !== null || event.button !== 0 || !(x >= 0 && y >= 0 && x < design.width && y < design.height)) return
      pointer = event.pointerId
      canvas.setPointerCapture(pointer)
    }
    if (event.pointerId !== pointer) return
    if (type === 'up' || type === 'cancel') pointer = null
    input({type, x, y})
  }
  for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    canvas.addEventListener(name, handle, {signal: controller.signal})
  }
  return () => controller.abort()
}
