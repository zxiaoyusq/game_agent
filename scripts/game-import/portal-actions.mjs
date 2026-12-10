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
