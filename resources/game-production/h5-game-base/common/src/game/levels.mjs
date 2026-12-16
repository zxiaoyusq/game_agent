// 有限关卡从 0 开始索引。关卡表仅作为模板，重开不会沿用上局修改过的棋盘或奖励。
export function levelAt(levels, index, balance = {}) {
  if (!Array.isArray(levels) || !Number.isInteger(index) || index < 0 || index >= levels.length) {
    throw new RangeError('关卡索引超出配置范围')
  }
  const level = levels[index]
  const preset = level.difficulty == null ? {} : balance.difficulties?.[level.difficulty]
  if (!preset) throw new Error('未配置难度档 ' + level.difficulty)
  const defaults = balance.defaults ?? {}
  // 玩法字段整项覆盖，不拼接地图或棋盘。不同奖励币种允许分别覆盖。
  return structuredClone({
    ...defaults, ...preset, ...level,
    rewards: {...defaults.rewards, ...preset.rewards, ...level.rewards},
  })
}
