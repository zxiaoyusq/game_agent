// 逻辑坐标固定，竖屏时仅将显示坐标转置。零表示可穿过的空格。
const Trail = (() => {
  const levels = [
    ['晨光草甸', 8, 4, 8, 'full'],
    ['合欢树下', 8, 5, 9, 'gate'],
    ['蓝湖小径', 8, 5, 10, 'pond'],
    ['长颈鹿谷', 8, 5, 10, 'full'],
    ['金色河滩', 8, 6, 10, 'river'],
    ['风中丘陵', 8, 6, 12, 'steps'],
    ['象群之路', 8, 6, 12, 'pond'],
    ['繁花原野', 8, 6, 12, 'full'],
    ['星火营地', 10, 6, 12, 'gate'],
    ['月光峡谷', 10, 6, 14, 'river'],
    ['落日之丘', 10, 6, 14, 'steps'],
    ['归家之旅', 10, 6, 16, 'full'],
  ]
  const xy = (board, i) => [i % board.w, Math.floor(i / board.w)]
  function route(board, first, last) {
    const { w, h, cells } = board
    if (first === last || !cells[first] || cells[first] !== cells[last]) return null
    const start = xy(board, first),
      end = xy(board, last)
    // 最外侧留一条通道。逐段检查包含拐点的每个格子，只放行终点。
    function clear([x, y], [tx, ty]) {
      const dx = Math.sign(tx - x),
        dy = Math.sign(ty - y)
      if (dx && dy) return false
      while (x !== tx || y !== ty) {
        x += dx
        y += dy
        if (x >= 0 && x < w && y >= 0 && y < h && cells[y * w + x] && y * w + x !== last) return false
      }
      return true
    }
    if (clear(start, end)) return [start, end]
    const [ax, ay] = start,
      [bx, by] = end
    for (const bend of [
      [ax, by],
      [bx, ay],
    ]) {
      if (clear(start, bend) && clear(bend, end)) return [start, bend, end]
    }
    // 两折路径的中段必然落在一行或一列，优先选择较短的绕行。
    let best = null,
      distance = Infinity
    function via(p, q) {
      const d =
        Math.abs(p[0] - ax) +
        Math.abs(p[1] - ay) +
        Math.abs(q[0] - bx) +
        Math.abs(q[1] - by) +
        Math.abs(q[0] - p[0]) +
        Math.abs(q[1] - p[1])
      if (d < distance && clear(start, p) && clear(p, q) && clear(q, end)) {
        distance = d
        best = [start, p, q, end]
      }
    }
    if (ay !== by) for (let x = -1; x <= w; x++) if (x !== ax && x !== bx) via([x, ay], [x, by])
    if (ax !== bx) for (let y = -1; y <= h; y++) if (y !== ay && y !== by) via([ax, y], [bx, y])
    return best
  }

  function move(board) {
    const { cells } = board
    for (let i = 0; i < cells.length; i++)
      if (cells[i]) {
        for (let j = i + 1; j < cells.length; j++)
          if (cells[j] === cells[i] && route(board, i, j)) return [i, j]
      }
    return null
  }

  function shuffled(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }

  // 从四个方向选择可从外圈连接的两格。按剥离顺序消除一定有解。
  // 玩家采用其他顺序而遇到死局时，仅重排剩下的牌，不补牌或改分。
  function deal(board, pairs, random = Math.random) {
    const { w, h, cells } = board
    let available = cells.map(Boolean)
    const solution = []
    for (const type of shuffled(pairs, random)) {
      const rowWise = random() < 0.5,
        backwards = random() < 0.5
      const lines = rowWise ? h : w,
        width = rowWise ? w : h
      const candidates = []
      for (let line = 0; line < lines; line++) {
        for (let k = 0; k < width; k++) {
          const t = backwards ? width - k - 1 : k
          const pos = rowWise ? line * w + t : t * w + line
          if (available[pos]) {
            candidates.push(pos)
            break
          }
        }
      }
      let [a, b] = shuffled(candidates, random)
      // 最后仅剩一行或一列时取相邻的两张。
      if (b === undefined) [a, b] = available.flatMap((ok, i) => (ok ? [i] : []))
      available[a] = available[b] = false
      cells[a] = cells[b] = type
      solution.push([a, b])
    }
    return solution
  }

  function mix(board, random = Math.random) {
    const all = board.cells.filter(Boolean).sort((a, b) => a - b)
    return deal(
      board,
      all.filter((_, i) => i % 2 === 0),
      random,
    )
  }

  function start(n, random = Math.random) {
    const [name, w, h, kinds, shape] = levels[n]
    const cells = Array.from({ length: w * h }, (_, i) => {
      const x = i % w,
        y = Math.floor(i / w),
        side = Math.min(x, w - x - 1)
      const hole =
        shape === 'gate'
          ? side === 0 && (y === 0 || y === h - 1)
          : shape === 'pond'
            ? Math.abs(x - (w - 1) / 2) < 1 && Math.abs(y - (h - 1) / 2) <= 1
            : shape === 'river'
              ? x === w / 2 - 1 + (y % 2) && y > 0 && y < h - 1
              : shape === 'steps'
                ? side < Math.abs(y - (h - 1) / 2) - 0.6
                : false
      return hole ? 0 : 1
    })
    const total = cells.filter(Boolean).length / 2
    const board = { w, h, cells, name, total }
    const pool = shuffled(
      Array.from({ length: 10 }, (_, i) => i + 1),
      random,
    )
    if (n >= 4) {
      // 新造型分批入场，先头带再皇冠，保留一组基础造型作为辨识参照。
      const extra = shuffled(
        Array.from({ length: 10 }, (_, i) => i + (n < 8 ? 11 : 21)),
        random,
      )
      pool.splice(n < 8 ? 8 : 7, 10, ...extra)
    }
    const pairs = Array.from({ length: total }, (_, i) => pool[i % kinds])
    const solution = deal(board, pairs, random)
    return { board, solution }
  }
  return { route, move, start, mix, levels, xy }
})()
if (typeof module === 'object') module.exports = Trail
