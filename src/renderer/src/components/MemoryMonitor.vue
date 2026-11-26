<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useMemorySamples, formatBytes, type MemorySample } from '@renderer/composables/useMemorySamples'

/**
 * 内存监控面板（画布左下角浮层，屏幕层、不吃世界缩放），自上而下三段：
 *
 * 1. 拖动条：按住它挪动**面板本身**（限制在画布内）；
 * 2. 数值区：当前 JS 堆已用 / 总量；
 * 3. 柱状图区：最近 60 分钟（每 1 分钟一个柱子）的 JS 堆使用量趋势。
 *
 * —— 数据来源 ——
 * useMemorySamples composable 每分钟从 performance.memory 采一次，
 * 维护最多 60 点的环形数组。面板只做展示，不做任何交互（无导航、无缩放）。
 *
 * —— 布局逻辑 ——
 * 自写 SVG 柱状图，柱子宽 = (可用宽 − 柱间距) / 最大点数，
 * Y 轴范围 = 当前样本内最大 usedJsHeap 的 1.2 倍（留点顶部留白）。
 */

// —— 面板尺寸常量（参照 Minimap 风格）——
const PANEL_MARGIN = 8
const PANEL_W = 220
const DRAGBAR_H = 22
const INFO_H = 26
const CHART_H = 96
const PANEL_H = DRAGBAR_H + INFO_H + CHART_H
const COLLAPSED_H = DRAGBAR_H

// —— 柱状图绘制参数 ——
const CHART_PAD_X = 2
const CHART_PAD_TOP = 4
const CHART_PAD_BOTTOM = 2
const BAR_GAP = 1.5
const MAX_BARS = 60 // 和 composable 里 MAX_SAMPLES 保持一致

const rootEl = ref<HTMLElement | null>(null)
const canvasW = ref(0)
const canvasH = ref(0)
let resizeObserver: ResizeObserver | undefined

// 面板在画布内的位置（初始左下角）
const panelLeft = ref(0)
const panelTop = ref(0)
const positioned = ref(false)
const collapsed = ref(false)
const currentH = computed(() => (collapsed.value ? COLLAPSED_H : PANEL_H))

// —— 采样数据 ——
const { samples, current, memoryAvailable } = useMemorySamples()

// —— 折叠 / 定位 ——
function clampPanelPosition(): void {
  const h = currentH.value
  const maxLeft = Math.max(PANEL_MARGIN, canvasW.value - PANEL_W - PANEL_MARGIN)
  const maxTop = Math.max(PANEL_MARGIN, canvasH.value - h - PANEL_MARGIN)
  panelLeft.value = Math.min(Math.max(PANEL_MARGIN, panelLeft.value), maxLeft)
  panelTop.value = Math.min(Math.max(PANEL_MARGIN, panelTop.value), maxTop)
}

function toggleCollapse(): void {
  collapsed.value = !collapsed.value
  clampPanelPosition()
}

// —— 拖动条：挪动面板 ——
let movingPanel = false
let grabOffsetX = 0
let grabOffsetY = 0

function onDragbarDown(e: PointerEvent): void {
  e.preventDefault()
  e.stopPropagation()
  movingPanel = true
  grabOffsetX = e.clientX - panelLeft.value
  grabOffsetY = e.clientY - panelTop.value
  window.addEventListener('pointermove', onPanelMove)
  window.addEventListener('pointerup', onPanelUp)
}

function onPanelMove(e: PointerEvent): void {
  if (!movingPanel) return
  const h = currentH.value
  const maxLeft = Math.max(PANEL_MARGIN, canvasW.value - PANEL_W - PANEL_MARGIN)
  const maxTop = Math.max(PANEL_MARGIN, canvasH.value - h - PANEL_MARGIN)
  panelLeft.value = Math.min(Math.max(PANEL_MARGIN, e.clientX - grabOffsetX), maxLeft)
  panelTop.value = Math.min(Math.max(PANEL_MARGIN, e.clientY - grabOffsetY), maxTop)
}

function onPanelUp(): void {
  movingPanel = false
  window.removeEventListener('pointermove', onPanelMove)
  window.removeEventListener('pointerup', onPanelUp)
}

// —— 柱状图布局（响应式 computed）——
interface BarRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly used: number
  readonly sample: MemorySample
}

const chartLayout = computed<{ bars: readonly BarRect[]; yMax: number } | null>(() => {
  const w = canvasW.value
  const h = canvasH.value
  if (!w || !h) return null

  const chartInnerW = PANEL_W - CHART_PAD_X * 2
  const chartInnerH = CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM

  // 取最近 MAX_BARS 个样本（samples 本身就是最多 60 个）
  const data = samples.value.slice(-MAX_BARS)
  if (data.length === 0) return null

  // Y 轴上限：用实际最大值 × 1.2，至少 10MB（避免全小值时柱子消失）
  let maxUsed = data.reduce((m, s) => Math.max(m, s.usedJsHeap), 0)
  maxUsed = Math.max(maxUsed, 10 * 1024 * 1024)
  const yMax = maxUsed * 1.2

  // 柱子宽：等宽均分，中间留 gap
  const barW = (chartInnerW - (data.length - 1) * BAR_GAP) / data.length
  if (barW <= 0) return null

  const bars: BarRect[] = data.map((s, i) => {
    const ratio = Math.min(1, s.usedJsHeap / yMax)
    const height = Math.max(1, ratio * chartInnerH)
    const x = CHART_PAD_X + i * (barW + BAR_GAP)
    const y = CHART_PAD_TOP + chartInnerH - height
    return { x, y, width: barW, height, used: s.usedJsHeap, sample: s }
  })

  return { bars, yMax }
})

// —— 生命周期 ——
onMounted(() => {
  const canvas = rootEl.value?.parentElement
  if (canvas) {
    canvasW.value = canvas.clientWidth
    canvasH.value = canvas.clientHeight
    // 初始位置：左下角
    panelLeft.value = PANEL_MARGIN
    panelTop.value = canvasH.value - PANEL_H - PANEL_MARGIN
    positioned.value = true

    resizeObserver = new ResizeObserver(() => {
      canvasW.value = canvas.clientWidth
      canvasH.value = canvas.clientHeight
      clampPanelPosition()
    })
    resizeObserver.observe(canvas)
  }
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  resizeObserver = undefined
  window.removeEventListener('pointermove', onPanelMove)
  window.removeEventListener('pointerup', onPanelUp)
})
</script>

<template>
  <div
    ref="rootEl"
    class="mem"
    :class="{ 'mem--ready': positioned, 'mem--collapsed': collapsed }"
    :style="{ left: `${panelLeft}px`, top: `${panelTop}px` }"
  >
    <!-- 拖动条 + 标题 + 折叠按钮 -->
    <div class="mem__dragbar" @pointerdown="onDragbarDown">
      <span class="mem__grip">⠿</span>
      <span class="mem__title">内存</span>
      <button
        class="mem__toggle"
        type="button"
        @click.stop="toggleCollapse"
      >
        <svg
          class="mem__toggle-icon"
          :class="{ 'mem__toggle-icon--expand': collapsed }"
          viewBox="0 0 12 12"
          width="12"
          height="12"
        >
          <path d="M2 8 L6 4 L10 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>

    <!-- 数值区 -->
    <div v-show="!collapsed" class="mem__info">
      <span v-if="current && memoryAvailable" class="mem__value">{{ formatBytes(current.usedJsHeap) }}</span>
      <span v-else-if="current && !memoryAvailable" class="mem__value mem__value--na">不可用</span>
      <span v-else class="mem__value mem__value--na">采样中…</span>
      <span v-if="current && current.totalJsHeap > 0" class="mem__sep">/</span>
      <span v-if="current && current.totalJsHeap > 0" class="mem__total">{{ formatBytes(current.totalJsHeap) }}</span>
    </div>

    <!-- 柱状图 -->
    <svg v-show="!collapsed" :width="PANEL_W" :height="CHART_H" class="mem__chart">
      <!-- 背景参考线（3 条虚线：25%/50%/75%） -->
      <template v-if="chartLayout">
        <line
          v-for="i in 3"
          :key="`h-${i}`"
          :x1="0"
          :x2="PANEL_W"
          :y1="CHART_PAD_TOP + ((CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM) * i) / 4"
          :y2="CHART_PAD_TOP + ((CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM) * i) / 4"
          class="mem__grid"
        />
      </template>

      <!-- 柱子 -->
      <rect
        v-for="(b, idx) in chartLayout?.bars ?? []"
        :key="`bar-${idx}`"
        :x="b.x"
        :y="b.y"
        :width="b.width"
        :height="b.height"
        class="mem__bar"
      />

      <!-- 无数据占位 -->
      <text v-if="!chartLayout || chartLayout.bars.length === 0"
            :x="PANEL_W / 2"
            :y="CHART_H / 2"
            class="mem__empty">还没有采样数据</text>
    </svg>
  </div>
</template>

<style scoped lang="less">
.mem {
  position: absolute;
  opacity: 0;
  width: 220px;
  overflow: hidden;
  user-select: none;
  background-color: white;
  border: solid 1px #b8c0cb;
  border-radius: 4px;
  font-size: 12px;

  &--ready {
    opacity: 1;
  }

  &--collapsed {
    .mem__dragbar {
      border-bottom: none;
    }
  }

  &__dragbar {
    height: 22px;
    display: flex;
    align-items: center;
    gap: 6px;
    background: #f1f4f9;
    border-bottom: 1px solid #e2e6ed;
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  &__grip {
    color: #8c95a4;
    font-size: 12px;
    line-height: 1;
    padding-left: 8px;
  }

  &__title {
    flex: 1;
    color: @color-text;
    font-weight: 500;
  }

  &__toggle {
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    background: transparent;
    color: #8c95a4;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    margin-right: 2px;

    &:hover {
      background: #e2e6ed;
      color: @color-text;
    }
  }

  &__toggle-icon {
    display: block;
    color: inherit;
    transition: transform 0.15s ease;

    &--expand {
      transform: rotate(180deg);
    }
  }

  &__info {
    height: 26px;
    display: flex;
    align-items: baseline;
    gap: 4px;
    padding: 0 10px;
    border-bottom: 1px solid #e2e6ed;
  }

  &__value {
    font-size: 14px;
    font-weight: 600;
    color: @color-primary;
    font-variant-numeric: tabular-nums;

    &--na {
      color: #8c95a4;
      font-weight: 400;
      font-size: 12px;
    }
  }

  &__sep {
    color: #b8c0cb;
    font-size: 11px;
  }

  &__total {
    font-size: 11px;
    color: #8c95a4;
    font-variant-numeric: tabular-nums;
  }

  &__chart {
    display: block;
  }

  &__grid {
    stroke: #e8ebf1;
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  &__bar {
    fill: @color-primary;
    opacity: 0.7;

    &:hover {
      opacity: 1;
    }
  }

  &__empty {
    fill: #b8c0cb;
    font-size: 11px;
    text-anchor: middle;
    dominant-baseline: middle;
  }
}
</style>
