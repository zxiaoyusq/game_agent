// 在玩家操作后调用 play，浏览器未授权音频时仍能正常进行游戏。
export function createAudio(paths) {
  const clips = new Map()
  let music = null
  async function play(id, loop = false) {
    if (!Object.hasOwn(paths, id)) return false
    if (!clips.has(id)) clips.set(id, new Audio(paths[id]))
    const audio = clips.get(id)
    if (loop && music !== audio) { music?.pause(); music = audio }
    audio.loop = loop
    audio.currentTime = 0
    try { await audio.play(); return true }
    catch { return false }
  }
  return {
    play,
    pause(paused) {
      if (paused) for (const audio of clips.values()) audio.pause()
      else music?.play().catch(() => {})
    },
    destroy() {
      for (const audio of clips.values()) { audio.pause(); audio.removeAttribute('src') }
      clips.clear()
      music = null
    },
  }
}
