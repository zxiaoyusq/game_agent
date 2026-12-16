// 秒为统一单位。后台暂停，恢复后不补算后台时长，慢帧限制单次步长。
export function startLoop({tick, pause}, host = window) {
  let previous = null, elapsed = 0, frame
  const run = now => {
    const dt = previous === null ? 0 : Math.min((now - previous) / 1000, 0.1)
    previous = now
    elapsed += dt
    frame = host.requestAnimationFrame(run)
    tick(dt, elapsed)
  }
  function visibility() {
    previous = null
    host.cancelAnimationFrame(frame)
    pause?.(host.document.hidden)
    if (!host.document.hidden) frame = host.requestAnimationFrame(run)
  }
  host.document.addEventListener('visibilitychange', visibility)
  visibility()
  return {
    get paused() { return host.document.hidden },
    stop() {
      host.cancelAnimationFrame(frame)
      host.document.removeEventListener('visibilitychange', visibility)
    },
  }
}
