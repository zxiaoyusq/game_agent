// 与 Cocos 共用以左上角为原点、以精灵中心为锚点的设计坐标。
export function mount(canvas, {width, height, background}) {
  canvas.width = width
  canvas.height = height
  canvas.style.objectFit = 'contain'
  const ctx = canvas.getContext('2d')
  const sprites = new Set()
  return {
    ctx,
    sprite(frame, x, y, width = frame.width, height = frame.height) {
      const sprite = {frame, x, y, width, height, opacity: 1, destroy: () => sprites.delete(sprite)}
      sprites.add(sprite)
      return sprite
    },
    render() {
      ctx.save()
      ctx.fillStyle = background
      ctx.fillRect(0, 0, width, height)
      for (const item of sprites) {
        const frame = item.frame
        ctx.globalAlpha = item.opacity
        ctx.drawImage(frame.image, frame.x, frame.y, frame.width, frame.height,
          item.x - item.width / 2, item.y - item.height / 2, item.width, item.height)
      }
      ctx.restore()
    },
    clear() { sprites.clear() },
  }
}
