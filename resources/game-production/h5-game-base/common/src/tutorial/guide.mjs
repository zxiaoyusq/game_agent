// 仅响应实际成功的玩法事件，误触和无效输入不能推进教学。
export function guide(steps, show, index = 0) {
  let remove
  function present() {
    remove?.()
    remove = steps[index] ? show(steps[index]) : null
  }
  present()
  return {
    get index() { return index },
    accept(event) {
      if (!steps[index] || steps[index].event !== event) return false
      index++
      present()
      return true
    },
    destroy() { remove?.() },
  }
}

// target 是视口中的目标矩形。引导层只负责提示，点击仍交给游戏画布。
export function highlight(overlay, target, handUrl) {
  const box = document.createElement('div')
  Object.assign(box.style, {
    position: 'fixed', left: target.x + 'px', top: target.y + 'px', width: target.width + 'px', height: target.height + 'px',
    outline: '3px solid #ffe777', borderRadius: '12px', boxShadow: '0 0 0 200vmax #06152899', pointerEvents: 'none',
  })
  if (handUrl) {
    const hand = document.createElement('img')
    hand.src = handUrl
    hand.style.cssText = 'position:absolute;left:50%;top:55%;width:52px'
    hand.animate([{transform:'translateY(0)'}, {transform:'translateY(12px)'}],
      {duration: 500, direction: 'alternate', iterations: Infinity})
    box.append(hand)
  }
  overlay.append(box)
  return () => box.remove()
}
