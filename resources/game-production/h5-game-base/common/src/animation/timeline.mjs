// 由游戏循环推进，暂停、重开、按帧验证都共享同一时钟。
export function timeline() {
  const active = new Set()
  return {
    add(seconds, apply, done) {
      if (!(seconds > 0)) throw new Error('动画时长必须大于零')
      const job = {seconds, apply, done, elapsed: 0}
      active.add(job)
      return () => active.delete(job)
    },
    tick(dt) {
      for (const job of [...active]) {
        job.elapsed += dt
        const p = Math.min(job.elapsed / job.seconds, 1)
        job.apply(p)
        if (p === 1) { active.delete(job); job.done?.() }
      }
    },
    clear() { active.clear() },
  }
}

// 位移和缩放可直接写 sprite 的 x/y/width/height；闪光和震动使用同一进度。
export const mix = (start, end, p) => start + (end - start) * p
export const pulse = p => Math.sin(Math.PI * p)
export const shake = (p, range) => Math.sin(8 * Math.PI * p) * range * (1 - p)

export function burst(view, frame, clock, {x, y, radius, count = 8, size = 16, seconds = .35}) {
  for (let i = 0; i < count; i++) {
    const angle = i * Math.PI * 2 / count
    const particle = view.sprite(frame, x, y, size, size)
    clock.add(seconds, p => {
      particle.x = x + radius * Math.cos(angle) * p
      particle.y = y + radius * Math.sin(angle) * p
      particle.opacity = 1 - p
    }, particle.destroy)
  }
}
