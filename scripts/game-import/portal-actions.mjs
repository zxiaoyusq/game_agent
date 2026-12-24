import { setTimeout as delay } from 'node:timers/promises'

export function parseActions(value) {
  if (!value) return []
  if (value.length > 16_384) throw new Error('试玩动作超过长度上限')
  let items
  try { items = JSON.parse(value) } catch { throw new Error('试玩动作须为 JSON 数组') }
  if (!Array.isArray(items) || items.length > 32) throw new Error('一次试玩最多接受 32 个动作')
  let wait = 0
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('试玩动作格式错误')
    const keys = Object.keys(item).sort().join(',')
    const selectorOk = typeof item.selector === 'string' && item.selector.trim() && item.selector.length <= 256 &&
      !/[<>\r\n\0]/.test(item.selector) && !item.selector.includes('>>') && !/^\s*[a-z-]+=/i.test(item.selector)
    if (item.action === 'click' && keys === 'action,selector' && selectorOk) continue
    if (item.action === 'expect' && ['action,selector', 'action,selector,text', 'action,text'].includes(keys) &&
        (item.selector === undefined || selectorOk) && (item.text === undefined || (typeof item.text === 'string' && item.text.length > 0 && item.text.length <= 300))) continue
    if (item.action === 'press' && keys === 'action,key' && typeof item.key === 'string' && /^(?:[a-z0-9]|Arrow(?:Up|Down|Left|Right)|Space|Enter|Escape|Tab|Backspace)$/i.test(item.key)) continue
    if (item.action === 'tap' && keys === 'action,x,y' && [item.x, item.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) continue
    if (item.action === 'wait' && keys === 'action,ms' && Number.isInteger(item.ms) && item.ms >= 0 && item.ms <= 15_000) {
      wait += item.ms
      if (wait <= 45_000) continue
    }
    throw new Error('试玩仅支持可见内容断言、限时等待、普通 CSS 点击、单键和画面内比例坐标')
  }
  return items
}

// 把游戏帧内坐标转换为顶层视口坐标。逐层校验命中的是当前 iframe，遇到遮挡时不向门户发点击。
async function clickPoint(frame, x, y) {
  for (let child = frame; child.parentFrame(); child = child.parentFrame()) {
    const iframe = await child.frameElement()
    const point = await iframe.evaluate((el, pos) => {
      const box = el.getBoundingClientRect()
      const x = box.left + (el.clientLeft + pos.x) * box.width / el.offsetWidth
      const y = box.top + (el.clientTop + pos.y) * box.height / el.offsetHeight
      return document.elementFromPoint(x, y) === el ? { x, y } : null
    }, { x, y })
    if (!point) return false
    x = point.x
    y = point.y
  }
  await frame.page().mouse.click(x, y, { delay: 120 })
  return true
}

// 只在选定的游戏文档内执行可复验的玩家操作。持续动画的按钮用可见区域中心点击。
export async function performActions(frame, steps) {
  const checks = []
  const absentBeforeInput = new Set()
  for (const [index, step] of steps.entries()) {
    let passed = false
    try {
      // 离线整段回放时先看目标状态是否已经出现。对一个始终可见的画布随便点击不算玩法改变。
      if (['click', 'tap', 'press'].includes(step.action)) {
        const next = steps.findIndex((item, i) => i > index && item.action === 'expect')
        if (next >= 0) {
          const after = steps[next]
          const target = after.selector ? frame.locator(after.selector).first() : frame.getByText(after.text).filter({ visible: true }).first()
          if (!await target.isVisible() || (after.text && !(await target.innerText({ timeout: 1000 })).includes(after.text))) {
            absentBeforeInput.add(next)
          }
        }
      }
      const target = step.selector ? frame.locator(step.selector).first() : null
      if (step.action === 'expect') {
        if (target) {
          await target.waitFor({ state: 'visible', timeout: 4500 })
          if (!step.text) passed = true
          else {
            // 动画、教程和计数器可在玩家操作后的下一帧更新。
            const until = Date.now() + 4500
            do {
              passed = (await target.innerText({ timeout: 500 })).includes(step.text)
              if (!passed) await delay(120)
            } while (!passed && Date.now() < until)
          }
        } else {
          await frame.getByText(step.text).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 4500 })
          passed = true
        }
      } else if (step.action === 'wait') {
        await delay(step.ms)
        passed = true
      } else if (step.action === 'click') {
        // 按钮做呼吸动画时，以当前真实尺寸和命中元素为准。
        await target.waitFor({ state: 'visible', timeout: 3500 })
        const pos = await target.evaluate(el => {
          const rect = el.getBoundingClientRect()
          const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
          return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null
        }, null, { timeout: 3500 })
        if (!pos) throw new Error('目标当前不可点击')
        passed = await clickPoint(frame, pos.x, pos.y)
      } else if (step.action === 'tap') {
        // 归一化位置相对游戏视口；顶层门户的广告和导航始终在操作范围之外。
        const bounds = await frame.evaluate(() => ({ w: innerWidth, h: innerHeight }))
        const x = Math.round(step.x * (bounds.w - 1)), y = Math.round(step.y * (bounds.h - 1))
        if (await frame.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)), [x, y])) {
          passed = await clickPoint(frame, x, y)
        }
      } else if (step.action === 'press') {
        await frame.locator('body').press(step.key, { timeout: 3500 })
        passed = true
      }
    } catch { /* 后续断言与回执明确保留失败，页面报错及会话 URL 不转录到步骤中。 */ }
    const result = { action: step.action, passed }
    if (passed && absentBeforeInput.has(index)) result.state_changed = true
    checks.push(result)
    if (!passed) break
  }
  return checks
}

// 仅识别核准入口页上显式标注的原生选关控件。在新页面重新校验标记和命中区域，不按文本猜测或盲点坐标。
export function stageControls({ entry, target, menu = false, activate = false, limit = 6, wait = false }) {
  if (location.origin + location.pathname + location.search !== entry) return null
  const controls = []
  const selector = ':is([data-level],[data-map],[data-stage])'
  const nodes = document.querySelectorAll(menu
    ? 'button:is([data-action="start"],[data-action="start-game"],[data-action="select-level"],[data-action="select-map"],[data-action="level-select"],[data-start],[data-select-level])'
    : 'button' + selector + ',option' + selector + ',select' + selector + ' option')
  const unsafe = /广告|付费|付款|支付|购买|解锁|充值|奖励|看视频|外链|分享|商店|订阅|赞助|金币|[¥￥$€£]|(?:^|[^a-z])ads?(?:[^a-z]|$)|advert|watch|reward|sponsor|premium|checkout|submit|order|unlock|buy|purchase|paid|pay|shop|store|subscribe|share|https?:|\/\/|window\.open|location[.=]/i
  for (let i = 0; i < Math.min(nodes.length, 256); i++) {
    const item = nodes[i]
    const select = item.matches('option') ? item.closest('select') : null
    const control = select || item
    const marker = menu ? item : item.closest('[data-level],[data-map],[data-stage]')
    if (!marker || (marker !== item && marker !== select) || (select && (select.multiple || item.selected))) continue
    if (item.matches(':disabled') || control.matches(':disabled') || control.form ||
        item.closest('a,form,[href],[formaction],[download],[inert],[hidden],[aria-disabled="true"],[data-ad],[data-price],[data-url],[data-href],[data-purchase],[data-reward]')) continue
    // 也拒绝由父级广告容器、子图标或无障碍标签标出的付费入口。
    const parent = control.parentElement
    const selectLabel = select ? [...select.attributes].map(attr => attr.name + ' ' + attr.value).join(' ') : ''
    const label = [parent?.className, parent?.id, item.outerHTML, selectLabel].join(' ')
    if (unsafe.test(label.replace(/([a-z])([A-Z])/g, '$1 $2')) ||
        item.querySelector('a,iframe,[href],[data-ad],[data-price]')) continue
    const box = control.getBoundingClientRect()
    if (!control.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        !control.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) continue
    const kind = menu ? 'menu' : ['level', 'map', 'stage'].find(key => marker.hasAttribute('data-' + key))
    const key = marker.getAttribute(menu ? 'data-action' : 'data-' + kind) + ':' + (item.value || item.textContent.trim())
    if (key.length > 160) continue
    if (target) {
      if (target.index !== i || target.kind !== kind || target.key !== key) continue
      if (!activate) return true
      if (select) {
        select.selectedIndex = item.index
        select.dispatchEvent(new Event('input', { bubbles: true }))
        select.dispatchEvent(new Event('change', { bubbles: true }))
      } else item.click()
      return true
    }
    if (controls.length === limit) return { controls, truncated: true }
    // 标记在下拉列表上时，只有选项显式指定的值可作为关卡标记，绝不回传可见文本。
    const value = marker === select ? item.getAttribute('value') : marker.getAttribute('data-' + kind)
    controls.push({ kind, index: i, key, marker: value })
  }
  return target || (wait && !controls.length) ? false : { controls, truncated: nodes.length > 256 }
}

// 只读取入口计划。开始按钮必须唯一且显式声明，主回放不因探测而改变当前画面。
export async function stagePlan(page, entry) {
  const stages = await page.evaluate(stageControls, { entry })
  if (!stages || stages.controls.length) return stages
  const menu = await page.evaluate(stageControls, { entry, menu: true, limit: 2 })
  if (menu?.controls.length === 1 && !menu.truncated) stages.menu = menu.controls[0]
  return stages
}

// 分开等待与操作，确保菜单索引加载早于关卡增量的观测起点。
export async function enterMenu(page, entry, menu, deadline, valid) {
  const timeout = () => Math.max(1, Math.min(2000, deadline - Date.now()))
  await page.waitForFunction(stageControls, { entry, menu: true, target: menu }, { timeout: timeout() })
  if ((valid && !await valid()) || !await page.evaluate(stageControls, { entry, menu: true, target: menu, activate: true })) {
    throw new Error('选关入口已变化')
  }
  const plan = await page.waitForFunction(stageControls, { entry, wait: true }, { timeout: timeout() })
  return { ...await plan.jsonValue(), menu }
}

// 报告绝不携带按钮 HTML、查询串或任意文案。
export function probeRow(target) {
  const row = { kind: target.kind, index: target.index, status: 'uncovered', local_loaded: [], local_failures: [], truncated: false }
  if (typeof target.marker === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(target.marker)) row.marker = target.marker
  return row
}

// 仅使用部署方逐页登记的原始详情地址。命令参数、游戏 DOM、MCP 请求和 URL 前缀均不能授予操作权限。
export function authorizedStages(detail, steps = []) {
  const url = URL.parse(detail)
  if (steps.length || !url || url.protocol !== 'https:' || url.username || url.password || url.port ||
      /[?#]/.test(detail) || url.href !== detail) return false
  return (process.env.GAME_IMPORT_STAGE_PAGES || '').split(',').some(value => value.trim() === detail)
}

// 门户中即便帧本身可见，也要逐层核对没有被广告、弹窗等其他页面遮挡。
async function visibleGameFrame(frame) {
  if (!frame.parentFrame()) return false
  for (let child = frame; child.parentFrame(); child = child.parentFrame()) {
    const element = await child.frameElement()
    try {
      if (!await element.evaluate(node => {
        const rect = node.getBoundingClientRect()
        return node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === node
      })) return false
    } finally { await element.dispose() }
  }
  return true
}

// 仅在原会话临近空闲时操作已核定的游戏帧。读取既有采集器的成功清单，不导航、不重放请求、不推测文件地址。
export async function probePortalStages({ frame, detail, entry, deadline, valid, snapshot }) {
  const result = { stage_probes: [], stage_probes_truncated: false }
  const end = Math.min(deadline - 750, Date.now() + 12_000)
  const current = () => !frame.isDetached() && frame.page().url() === detail && frame.url() === entry && valid()
  const safe = async () => current() && await visibleGameFrame(frame) && current()
  try {
    if (Date.now() >= end || !await safe()) return { ...result, stage_probes_truncated: true }
    let plan = await stagePlan(frame, entry)
    if (plan?.menu && await safe()) {
      plan = await enterMenu(frame, entry, plan.menu, end, safe)
      // 菜单可先绘制再加载索引。等待既有请求收尾，避免归到第一关。
      const until = Math.min(end, Date.now() + 1500)
      while (Date.now() < until && snapshot().pending) await delay(100)
    }
    result.stage_probes_truncated = !plan || !!plan.truncated
    for (const target of plan?.controls || []) {
      const row = probeRow(target)
      result.stage_probes.push(row)
      if (end - Date.now() < 1000 || !await safe()) {
        result.stage_probes_truncated = row.truncated = true
        break
      }
      const before = snapshot()
      if (before.pending || !await frame.evaluate(stageControls, { entry, target, activate: true })) {
        // 菜单消失后绝不尝试任意位置点击，余下的关卡明确标记未覆盖。
        result.stage_probes_truncated = row.truncated = true
        break
      }
      const start = Date.now()
      await delay(1000)
      let after = snapshot()
      while (Date.now() < Math.min(end, start + 2500) && current() &&
             (after.pending || Date.now() - after.lastActivity < 350)) {
        await delay(100)
        after = snapshot()
      }
      const added = [...after.loaded].filter(name => !before.loaded.has(name)).sort()
      const missing = [...after.failed].filter(name => !before.failed.has(name)).sort()
      row.local_loaded = added.slice(0, 128)
      row.local_failures = missing.slice(0, 100)
      row.truncated = !!after.pending || !current() || Date.now() >= end || added.length > 128 || missing.length > 100
      if (missing.length || row.truncated) row.status = 'incomplete'
      else if (added.length) row.status = 'observed'
      if (row.truncated) { result.stage_probes_truncated = true; break }
    }
  } catch {
    // 页面在动画、跳转或失去焦点时可能销毁。保留已有记录，不改变原始启动与玩法的判定。
    result.stage_probes_truncated = true
  }
  return result
}
