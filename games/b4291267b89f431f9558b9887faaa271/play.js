// 页面不依赖外部服务。预览沙箱内存储可能只在当前文档有效。
;(() => {
  const $ = (id) => document.getElementById(id)
  const panel = $('panel'),
    area = $('board'),
    canvas = $('fx'),
    ctx = canvas.getContext('2d')
  const animals = ['狐狸', '大象', '狮子', '猫头鹰', '青蛙', '兔子', '企鹅', '小熊', '小猫', '小猪']
  const defaultTip = '连接相同牌，最多两次转弯'
  let level, board, score, chosen, hints, mixes, combo, lastTime, busy, portrait
  let audio,
    muted = false,
    notifyTimer,
    animId,
    saved = {}
  try {
    saved = JSON.parse(localStorage.getItem('pals.v1')) || {}
  } catch {}
  let unlocked = Math.min(Trail.levels.length - 1, Math.max(0, Number(saved.unlocked) | 0))
  const best = Array.isArray(saved.best) ? saved.best : []
  muted = saved.muted === true
  function save() {
    try {
      localStorage.setItem('pals.v1', JSON.stringify({ unlocked, best, muted }))
    } catch {}
  }

  // 短音只在玩家操作后生成，静音和不支持 Web Audio 时不影响玩法。
  function notes(...freqs) {
    if (muted || !window.AudioContext) return
    try {
      audio ||= new AudioContext()
      if (audio.state === 'suspended') audio.resume().catch(() => {})
      freqs.forEach((hz, i) => {
        const at = audio.currentTime + i * 0.085
        const wave = audio.createOscillator(),
          volume = audio.createGain()
        wave.frequency.value = hz
        volume.gain.setValueAtTime(0.0001, at)
        volume.gain.exponentialRampToValueAtTime(0.085, at + 0.012)
        volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.23)
        wave.connect(volume).connect(audio.destination)
        wave.start(at)
        wave.stop(at + 0.24)
      })
    } catch {}
  }
  function soundIcon() {
    $('soundBtn')
      .querySelector('use')
      .setAttribute('href', muted ? '#mute' : '#sound')
    $('soundBtn').setAttribute('aria-label', muted ? '开启音效' : '关闭音效')
  }
  $('soundBtn').onclick = () => {
    muted = !muted
    save()
    soundIcon()
    notes(784)
  }

  function message(text = defaultTip) {
    clearTimeout(notifyTimer)
    $('message').textContent = text
    if (text !== defaultTip) notifyTimer = setTimeout(() => message(), 2500)
  }
  function status() {
    const done = board.total - board.cells.filter(Boolean).length / 2
    $('level').textContent = '第 ' + (level + 1) + ' 关'
    $('place').textContent = board.name
    $('score').textContent = score
    $('count').textContent = done + ' / ' + board.total
    $('fill').style.width = (done / board.total) * 100 + '%'
    for (const [id, amount] of [
      ['hint', hints],
      ['mix', mixes],
    ]) {
      $(id).disabled = amount === 0
      $(id).querySelector('b').textContent = amount
    }
  }

  // 保留边沿空间来绘制从棋盘外部绕过的路径。调整宽高时不动逻辑格号。
  function layout() {
    const { clientWidth: w, clientHeight: h } = document.documentElement
    portrait = h > w * 1.25
    const cols = portrait ? board.h : board.w,
      rows = portrait ? board.w : board.h
    const s = Math.min(60, w / (portrait ? 9.65 : 13.25), h / (portrait ? 15.3 : 11.7))
    const u = Math.min(122, (w - s * 0.97) / (cols + 0.65), (h - s * 4.95) / (rows + 0.64))
    const width = Math.max(s * (portrait ? 9.3 : 12.8), u * (cols + 0.65) + s * 0.63)
    const root = document.documentElement.style
    for (const [key, val] of Object.entries({ s, u, w: width, h: (rows + 0.64) * u }))
      root.setProperty('--' + key, val + 'px')
    area.style.gridTemplateColumns = 'repeat(' + cols + ',var(--u))'
    area.style.gridAutoFlow = portrait ? 'column' : 'row'
    area.style.gridTemplateRows = 'repeat(' + rows + ',var(--u))'
    canvas.width = canvas.clientWidth * devicePixelRatio
    canvas.height = canvas.clientHeight * devicePixelRatio
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
  }
  function draw() {
    area.replaceChildren()
    board.cells.forEach((value, i) => {
      const slot = document.createElement('div')
      slot.className = 'cell'
      if (value) {
        const btn = document.createElement('button')
        btn.className = 'tile'
        btn.dataset.index = i
        const label = ['', '头带', '皇冠'][Math.floor((value - 1) / 10)] + animals[(value - 1) % 10]
        btn.setAttribute('aria-label', label)
        btn.setAttribute('aria-pressed', 'false')
        const face = new Image()
        face.alt = ''
        face.src = 'art/egg_' + String(value).padStart(2, '0') + '.png'
        face.draggable = false
        btn.append(face)
        slot.append(btn)
      }
      area.append(slot)
    })
    layout()
    area.classList.add('deal')
    setTimeout(() => area.classList.remove('deal'), 280)
    status()
  }
  const tile = (i) => area.children[i].firstElementChild
  function reset() {
    chosen = null
    for (const el of area.querySelectorAll('.selected,.hinted,.bad')) {
      el.classList.remove('selected', 'hinted', 'bad')
      el.setAttribute('aria-pressed', 'false')
    }
  }
  function begin(n) {
    panel.close()
    level = n
    board = Trail.start(level).board
    chosen = null
    combo = score = lastTime = 0
    hints = 3
    mixes = 2
    busy = false
    cancelAnimationFrame(animId)
    draw()
    message()
  }

  // 将外圈的逻辑线压入棋盘内边距。按实际 DOM 格宽换算，保持手机和桌面的落点一致。
  function sparkle(route, bonus) {
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    const box = area.getBoundingClientRect(),
      origin = canvas.getBoundingClientRect()
    const u = box.width / (portrait ? board.h : board.w)
    const clamp = (x, limit) => Math.max(u * 0.13, Math.min(x, limit - u * 0.13))
    const points = route.map(([x, y]) => {
      if (portrait) [x, y] = [y, x]
      return [
        clamp(box.left - origin.left + (x + 0.5) * u, width),
        clamp(box.top - origin.top + (y + 0.5) * u, height),
      ]
    })
    const ends = [points[0], points.at(-1)]
    const start = performance.now()
    cancelAnimationFrame(animId)
    function frame(now) {
      const t = Math.max(0, (now - start) / 490)
      ctx.clearRect(0, 0, width, height)
      if (t >= 1) return
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (t < 0.65) {
        ctx.beginPath()
        for (const [x, y] of points) ctx.lineTo(x, y)
        ctx.strokeStyle = '#e68424'
        ctx.lineWidth = u * 0.108
        ctx.stroke()
        ctx.strokeStyle = '#fff398'
        ctx.lineWidth = u * 0.063
        ctx.stroke()
      }
      ctx.globalAlpha = Math.min(1, 2 - t * 2)
      for (const [x, y] of ends)
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5
          const d = (0.12 + t * (i % 2 ? 0.8 : 0.56)) * u
          ctx.fillStyle = i % 2 ? '#ffcb2f' : '#ffffdb'
          ctx.beginPath()
          ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, u * (0.055 - 0.036 * t), 0, Math.PI * 2)
          ctx.fill()
        }
      ctx.font = '900 ' + u * 0.36 + 'px system-ui'
      ctx.textAlign = 'center'
      ctx.strokeStyle = '#71311b'
      ctx.fillStyle = '#fffc98'
      ctx.lineWidth = u * 0.065
      const tx = ends[1][0],
        ty = ends[1][1] - 0.46 * u * t
      ctx.strokeText('+' + bonus, tx, ty)
      ctx.fillText('+' + bonus, tx, ty)
      ctx.restore()
      animId = requestAnimationFrame(frame)
    }
    frame(start)
  }

  function reorder() {
    reset()
    Trail.mix(board)
    draw()
    combo = lastTime = 0
    notes(440, 523, 587)
  }
  function play(i) {
    if (busy || panel.open || !board.cells[i]) return
    const a = chosen
    reset()
    if (a === i) {
      message()
      return
    }
    if (a === null || board.cells[a] !== board.cells[i]) {
      chosen = i
      tile(i).classList.add('selected')
      tile(i).setAttribute('aria-pressed', 'true')
      notes(620)
      message('再选一张相同的牌')
      return
    }
    const path = Trail.route(board, a, i)
    if (!path) {
      for (const n of [a, i]) tile(n).classList.add('bad')
      notes(226, 174)
      message('这条路被挡住了，换一对试试')
      return
    }
    busy = true
    const now = performance.now()
    combo = lastTime && now - lastTime < 3700 ? Math.min(5, combo + 1) : 1
    lastTime = now
    const bonus = 10 + 5 * (combo - 1)
    score += bonus
    board.cells[a] = board.cells[i] = 0
    for (const n of [a, i]) tile(n).classList.add('hit')
    sparkle(path, bonus)
    notes(620 + combo * 35, 784 + combo * 35)
    status()
    message(combo === 1 ? '配对成功  +10' : combo + ' 连击！  +' + bonus)
    setTimeout(() => {
      tile(a).remove()
      tile(i).remove()
      busy = false
      if (!board.cells.some(Boolean)) win()
      else if (!Trail.move(board)) {
        reorder()
        message('暂时无解，已免费洗牌')
      }
    }, 300)
  }
  area.addEventListener('click', (e) => {
    const btn = e.target.closest('button')
    if (btn) play(Number(btn.dataset.index))
    else if (!busy) {
      reset()
      message()
    }
  })
  $('hint').onclick = () => {
    if (busy || !hints) return
    reset()
    const pair = Trail.move(board)
    if (!pair) return
    for (const i of pair) tile(i).classList.add('hinted')
    hints--
    status()
    notes(523, 784)
    message('试试这两张发光的牌')
  }
  $('mix').onclick = () => {
    if (!busy && mixes) {
      mixes--
      reorder()
      message('重新出发！')
    }
  }

  function dialog(title, detail, options) {
    $('heading').textContent = title
    $('detail').textContent = detail
    $('map').replaceChildren()
    $('actions').replaceChildren()
    options.forEach(([label, action], i) => {
      const btn = document.createElement('button')
      btn.textContent = label
      btn.className = i === options.length - 1 ? 'gold' : 'plain'
      btn.onclick = action
      $('actions').append(btn)
    })
    if (!panel.open) panel.showModal()
  }
  function choose() {
    dialog('草原地图', '选择已经解锁的关卡', [
      ['返回', () => (board.cells.some(Boolean) ? panel.close() : win())],
    ])
    Trail.levels.forEach(([name], i) => {
      const btn = document.createElement('button')
      btn.textContent = (best[i] ? '★ ' : '') + (i + 1)
      btn.title = name + (best[i] ? ' · 最高分 ' + best[i] : '')
      btn.disabled = i > unlocked
      btn.onclick = () => begin(i)
      $('map').append(btn)
    })
  }
  function pause() {
    if (busy || panel.open) return
    dialog('休息一下', '点击两张相同的牌，连线最多拐两次。\n可以从棋盘外绕行，连续配对有加分。', [
      ['选关', choose],
      ['重玩', () => begin(level)],
      [
        '继续',
        () => {
          lastTime = 0
          panel.close()
        },
      ],
    ])
  }
  function win() {
    const next = level + 1,
      last = next === Trail.levels.length
    best[level] = Math.max(score, best[level] || 0)
    if (!last) unlocked = Math.max(unlocked, next)
    save()
    notes(523, 659, 784, 1046)
    dialog(
      last ? '草原之旅完成！' : board.name + ' · 过关！',
      '已配对 ' + board.total + ' 组   ·   本关 ' + score + ' 分\n本关最佳 ' + best[level] + ' 分',
      [
        ['选关', choose],
        ['再玩一次', () => begin(level)],
        [last ? '重新出发' : '下一关', () => begin(last ? 0 : next)],
      ],
    )
  }
  panel.oncancel = (e) => {
    if (!board.cells.some(Boolean)) e.preventDefault()
  }
  $('levelBtn').onclick = () => {
    if (!busy) choose()
  }
  $('pauseBtn').onclick = pause
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.open) {
      e.preventDefault()
      pause()
    }
  })
  window.addEventListener('resize', layout)
  soundIcon()
  begin(unlocked)
})()
