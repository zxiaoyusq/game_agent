<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { CategoryScale, Chart, LinearScale, LineController, LineElement, PointElement } from 'chart.js'
import StudioIcon from './StudioIcon.vue'

Chart.register(CategoryScale, LinearScale, LineController, LineElement, PointElement)
const props = defineProps({
  days: { type: Array, required: true },
  series: { type: Array, required: true },
  metric: { type: Object, required: true },
  pendingDay: { type: String, default: '' },
})
const canvas = ref(null)
const cursor = ref(0)
const hint = shallowRef(null)
let chart

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 })
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 4 })
const format = computed(() => props.metric.percent ? percent : number)
const activeDay = computed(() => props.days[cursor.value])
function valueText(game) {
  const value = game.values[cursor.value]
  if (Number.isFinite(value)) return format.value.format(value)
  if (game.failed) return '同步失败'
  return activeDay.value === props.pendingDay ? '待回填' : '暂无数据'
}

// 按屏幕上的最短距离识别折线，陡峭的线段也能命中。跳过缺报点，不跨缺口连线。
function nearbyGame(x, y, radius) {
  let nearest = null
  let distance = radius
  props.series.forEach((game, index) => {
    const points = chart.getDatasetMeta(index).data
    points.forEach((end, i) => {
      if (end.skip) return
      const start = i && !points[i - 1].skip ? points[i - 1] : end
      const dx = end.x - start.x
      const dy = end.y - start.y
      const lengthSq = dx * dx + dy * dy
      // 将投影限制在线段两端之间，孤立点直接按点距判断。
      const projection = lengthSq ? ((x - start.x) * dx + (y - start.y) * dy) / lengthSq : 0
      const t = Math.max(0, Math.min(1, projection))
      const delta = Math.hypot(x - start.x - t * dx, y - start.y - t * dy)
      if (delta < distance) {
        nearest = game
        distance = delta
      }
    })
  })
  return nearest
}

function clearHint() {
  hint.value = null
}

// 日期游标独立于折线命中，缺报日也能逐日检查。
function selectDay(index) {
  clearHint()
  cursor.value = Math.max(0, Math.min(props.days.length - 1, index))
  chart?.draw()
}
function pointAt(event) {
  if (!chart) return
  const { offsetX: x, offsetY: y, pointerType } = event
  const index = chart.scales.x.getValueForPixel(x)
  if (index !== cursor.value) selectDay(index)
  const game = nearbyGame(x, y, pointerType === 'touch' ? 12 : 6)
  if (!game) return clearHint()

  // 标签向空间更大的一侧展开，避免挡住光标或溢出画布。
  const { width, height } = chart
  hint.value = {
    game,
    style: {
      ...(x < width / 2 ? { left: x + 10 + 'px' } : { right: width - x + 10 + 'px' }),
      ...(y < height / 2 ? { top: y + 10 + 'px' } : { bottom: height - y + 10 + 'px' }),
    },
  }
}

// 仅减少横轴标注，不减少数据点。窄屏也始终保留查询区间的首尾日期。
function spaceDates(axis) {
  const ticks = axis.ticks
  const count = Math.max(2, Math.floor((axis.chart.width - 64) / 56))
  if (ticks.length <= count) return
  axis.ticks = Array.from({ length: count }, (_, i) => ticks[Math.round(i * (ticks.length - 1) / (count - 1))])
}

function drawCursor({ ctx, scales, chartArea }) {
  const x = scales.x.getPixelForValue(cursor.value)
  ctx.save()
  ctx.strokeStyle = '#9eacbb'
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(x, chartArea.top)
  ctx.lineTo(x, chartArea.bottom)
  ctx.stroke()
  ctx.setLineDash([])
  for (const game of props.series) {
    const value = game.values[cursor.value]
    if (!Number.isFinite(value)) continue
    ctx.beginPath()
    ctx.arc(x, scales.y.getPixelForValue(value), 4.5, 0, Math.PI * 2)
    ctx.fillStyle = game.color
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  ctx.restore()
}

// 只在数据或指标变化时重建坐标轴；鼠标和触屏移动仅重绘当前日期。
watch([canvas, () => props.series, () => props.days], ([el, games, days], _, onCleanup) => {
  if (!el) return
  const last = days.findLastIndex((_, index) => games.some(game => Number.isFinite(game.values[index])))
  cursor.value = last < 0 ? days.length - 1 : last
  chart = new Chart(el, {
    type: 'line',
    data: {
      labels: days.map(day => day.slice(5).replace('-', '/')),
      datasets: games.map(game => ({
        label: game.name, data: game.values, borderColor: game.color, backgroundColor: game.color,
        borderWidth: 2.2, pointRadius: days.length > 14 ? 2 : 3, pointBorderWidth: 1,
        pointBorderColor: '#fff', spanGaps: false,
      })),
    },
    plugins: [{ id: 'reportCursor', afterDatasetsDraw: drawCursor }],
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, events: [], onResize: clearHint,
      layout: { padding: { right: 10, top: 6 } },
      scales: {
        x: {
          offset: days.length === 1, grid: { display: false }, border: { color: '#d6dce3' },
          afterBuildTicks: spaceDates,
          ticks: { color: '#596674', maxRotation: 0, autoSkip: false, padding: 7 },
        },
        y: {
          beginAtZero: true, suggestedMax: props.metric.percent ? 0.01 : undefined,
          grid: { color: '#e8ecf0' }, border: { display: false },
          ticks: { color: '#596674', maxTicksLimit: 6, padding: 8, callback: value => format.value.format(value) },
        },
      },
    },
  })
  onCleanup(() => {
    clearHint()
    chart.destroy()
    chart = null
  })
}, { flush: 'post' })
</script>

<template>
  <div class="trend-body">
    <div class="plot">
      <canvas ref="canvas" role="img" :aria-label="metric.name + '每日趋势'" tabindex="0"
              @pointermove="pointAt" @pointerdown="pointAt"
              @pointerleave="$event.pointerType !== 'touch' && clearHint()" @pointercancel="clearHint"
              @blur="clearHint" @keydown.esc="clearHint"
              @keydown.left.prevent="selectDay(cursor - 1)" @keydown.right.prevent="selectDay(cursor + 1)" />
      <div v-if="hint" class="line-hint" role="tooltip" :style="hint.style">
        <i :style="{ backgroundColor: hint.game.color }"></i>{{ hint.game.name }}
      </div>
    </div>
    <section class="legend" aria-label="当日指标">
      <div class="day">
        <button type="button" aria-label="前一天" title="前一天" :disabled="cursor === 0" @click="selectDay(cursor - 1)">
          <StudioIcon name="back" :size="16" />
        </button>
        <strong>{{ activeDay }}</strong>
        <button type="button" aria-label="后一天" title="后一天" :disabled="cursor === days.length - 1" @click="selectDay(cursor + 1)">
          <StudioIcon name="arrow" :size="16" />
        </button>
      </div>
      <dl>
        <div v-for="game in series" :key="game.id" class="entry" :class="{ highlighted: hint?.game.id === game.id }">
          <dt :title="game.name + ' · ' + game.id">
            <i :style="{ backgroundColor: game.color }"></i>{{ game.name }}
          </dt>
          <dd>{{ valueText(game) }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.trend-body {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(285px, 24%);
  background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 6px;
}
.plot { position: relative; height: 254px; min-width: 0; margin: 12px 12px 4px; }
canvas { cursor: crosshair; touch-action: pan-y; }
.line-hint {
  position: absolute; pointer-events: none; max-width: calc(50% - 12px); padding: 6px 10px;
  border: 1px solid var(--border-color); border-radius: 6px; background: var(--bg-card);
  box-shadow: 0 2px 8px rgb(15 23 32 / 14%); font-size: 12px; font-weight: 650; overflow-wrap: anywhere;
}
.legend { padding: 10px 16px; border-left: 1px solid var(--bg-tertiary); font-variant-numeric: tabular-nums; }
.day, .entry { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.day { padding-bottom: 6px; }
.day button { display: grid; place-items: center; width: 32px; height: 32px; color: var(--shadow-blue); }
.day button:disabled { cursor: default; opacity: .3; }
.day button:not(:disabled):hover { background: var(--bg-hover); border-radius: 4px; }
.entry { min-height: 41px; padding-block: 6px; border-top: 1px solid #edf0f2; }
dt { font-size: 12px; overflow-wrap: anywhere; }
.entry.highlighted { background: var(--bg-hover); }
dt i, .line-hint i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 7px; }
dd { white-space: nowrap; font-weight: 700; }
@media (max-width: 760px) {
  .trend-body { grid-template-columns: minmax(0, 1fr); }
  .plot { height: 210px; margin-inline: 4px; }
  .legend { border-left: none; border-top: 1px solid var(--bg-tertiary); padding: 6px 12px; }
  .day { padding: 0; }
  .entry { min-height: 32px; padding-block: 4px; }
}
</style>
