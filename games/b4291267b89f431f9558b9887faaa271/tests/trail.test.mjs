import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { start, route, move, mix, levels } = createRequire(import.meta.url)('../rules.js')
let state = 97
function seeded() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return state / 2 ** 32
}
test('排除同格、空格、不同图案和四面被占的牌', () => {
  const b = { w: 3, h: 3, cells: [1, 2, 0, 2, 1, 2, 1, 2, 1] }
  for (const [i, j] of [
    [0, 0],
    [0, 1],
    [2, 2],
    [0, 4],
    [4, 8],
  ])
    assert.equal(route(b, i, j), null)
})
test('可直连、一次折角和沿外圈两次折角，不能穿牌', () => {
  const b = { w: 3, h: 3, cells: [1, 2, 1, 1, 0, 0, 2, 2, 1] }
  assert.equal(route(b, 0, 3).length, 2)
  assert.equal(route(b, 3, 8).length, 3)
  assert.deepEqual(route(b, 0, 2), [
    [0, 0],
    [0, -1],
    [2, -1],
    [2, 0],
  ])
})
test('每关随机开局均可消完，局中重排保留牌面与空位且仍有解', () => {
  for (let n = 0; n < levels.length; n++)
    for (let j = 0; j < 40; j++) {
      const { board: b, solution } = start(n, seeded)
      assert.ok(b.total >= 16 && Number.isInteger(b.total))
      assert.ok(b.cells.every((x) => Number.isInteger(x) && x >= 0 && x <= 30))
      assert.ok(move(b))
      function remove([a, c]) {
        assert.ok(route(b, a, c))
        b.cells[a] = b.cells[c] = 0
      }
      if (j % 2 === 0) solution.forEach(remove)
      else {
        solution.slice(0, 4).forEach(remove)
        const prev = b.cells.slice()
        const seq = mix(b, seeded)
        assert.deepEqual(prev.map(Boolean), b.cells.map(Boolean))
        assert.deepEqual(prev.sort(), b.cells.slice().sort())
        seq.forEach(remove)
      }
      assert.ok(b.cells.every((x) => !x))
      assert.equal(move(b), null)
    }
})
