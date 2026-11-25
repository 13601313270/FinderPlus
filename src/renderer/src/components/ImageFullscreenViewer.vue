<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import zoomInIcon from '@renderer/assets/icons/zoom-in.svg'
import zoomOutIcon from '@renderer/assets/icons/zoom-out.svg'
import closeIcon from '@renderer/assets/icons/close.svg'

/**
 * 图片全屏查看浮层（可复用），交互对齐系统图片查看器：
 * - 滚轮 / 触摸板双指捏合（ctrlKey wheel）→ 以光标为锚点缩放
 * - 放大后单指 / 鼠标拖动 → 平移查看细节
 * - 双击 → 在「适应屏幕」和「放大」之间切换（双击点为中心）
 * - 单击图片 / 点击空白 / 右上角 × / Esc → 关闭
 *
 * 文案由调用方通过 alt / closeTitle 传入，组件本身不耦合任何业务文案。
 */
const props = defineProps<{
  /** 是否显示 */
  visible: boolean
  /** 图片地址；为空时不渲染图片 */
  src: string | null
  alt?: string
  /** 关闭按钮的 hover 提示 */
  closeTitle?: string
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

// —— 视图变换状态：scale 相对「适应屏幕」的倍数，tx/ty 为图片中心偏移（px）——
const scale = ref(1)
const tx = ref(0)
const ty = ref(0)

// 图片原始像素尺寸；load 后回填，用于计算边界约束
const natural = ref<{ w: number; h: number } | null>(null)

// 双击缩放时开启 transform 过渡动画；滚轮/拖动保持即时跟随
const animate = ref(false)

const containerRef = ref<HTMLElement | null>(null)

const MIN_SCALE = 1
const MAX_SCALE = 10
const DBLCLICK_SCALE = 2.5
const CLICK_DELAY = 250

const imgStyle = computed(() => ({
  transform: `translate(${tx.value}px, ${ty.value}px) scale(${scale.value})`,
  transition: animate.value ? 'transform 0.18s ease' : 'none'
}))

function containerRect(): DOMRect | null {
  return containerRef.value?.getBoundingClientRect() ?? null
}

/** 图片「适应屏幕」后的显示尺寸（与 CSS max-width/max-height + contain 一致） */
function fitSize(): { w: number; h: number } | null {
  const rect = containerRect()
  if (!rect || !natural.value) return null
  const { w: nw, h: nh } = natural.value
  const s = Math.min(rect.width / nw, rect.height / nh)
  return { w: nw * s, h: nh * s }
}

/** 把平移约束在「图片至少贴边可见」的范围内 */
function clampTranslate(): void {
  const rect = containerRect()
  const fit = fitSize()
  if (!rect || !fit) return
  const maxTx = Math.max(0, (fit.w * scale.value - rect.width) / 2)
  const maxTy = Math.max(0, (fit.h * scale.value - rect.height) / 2)
  tx.value = Math.min(maxTx, Math.max(-maxTx, tx.value))
  ty.value = Math.min(maxTy, Math.max(-maxTy, ty.value))
}

/** 以屏幕坐标 (anchorX, anchorY) 为锚点缩放到 newScale，锚点下的图片内容保持不动 */
function zoomAt(anchorX: number, anchorY: number, newScale: number): void {
  const rect = containerRect()
  const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, newScale))
  if (rect) {
    const mx = anchorX - (rect.left + rect.width / 2)
    const my = anchorY - (rect.top + rect.height / 2)
    const ratio = next / scale.value
    tx.value = mx - (mx - tx.value) * ratio
    ty.value = my - (my - ty.value) * ratio
  }
  scale.value = next
  clampTranslate()
}

/** 以视口中心为锚点缩放（给没有触摸板的用户提供点击放大/缩小） */
function zoomBy(factor: number): void {
  const rect = containerRect()
  const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
  const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2
  zoomAt(cx, cy, scale.value * factor)
}

function zoomIn(): void {
  zoomBy(1.25)
}

function zoomOut(): void {
  zoomBy(1 / 1.25)
}

function resetView(): void {
  scale.value = 1
  tx.value = 0
  ty.value = 0
}

// —— 触摸板双指手势通道：一次手势只走一个通道（zoom 或 pan），开始判定后锁存不再切换 ——
// deltaMode: 0 = pixel（触摸板双指手势，连续事件）；1 = line / 2 = page（鼠标滚轮，离散事件）
const gestureChannel = ref<'idle' | 'zoom' | 'pan'>('idle')
let gestureEndTimer: number | null = null
const GESTURE_END_DELAY = 150

function endGesture(): void {
  if (gestureEndTimer) {
    clearTimeout(gestureEndTimer)
    gestureEndTimer = null
  }
  gestureChannel.value = 'idle'
}

function onWheel(e: WheelEvent): void {
  // 鼠标滚轮（line/page 模式）→ 直接缩放，不参与双指手势通道
  if (e.deltaMode !== 0) {
    const factor = Math.exp(-e.deltaY * 0.0015)
    zoomAt(e.clientX, e.clientY, scale.value * factor)
    return
  }

  // 双指手势开始：按 ctrlKey 判定通道（捏合 = zoom，滑动 = pan），随后锁存
  if (gestureChannel.value === 'idle') {
    gestureChannel.value = e.ctrlKey ? 'zoom' : 'pan'
  }

  if (gestureChannel.value === 'zoom') {
    const factor = Math.exp(-e.deltaY * 0.0015)
    zoomAt(e.clientX, e.clientY, scale.value * factor)
  } else {
    tx.value += -e.deltaX
    ty.value += -e.deltaY
    clampTranslate()
  }

  // 手势结束（wheel 停止一段时间）后回到 idle，等待下一次手势重新判定
  if (gestureEndTimer) clearTimeout(gestureEndTimer)
  gestureEndTimer = window.setTimeout(() => {
    gestureEndTimer = null
    gestureChannel.value = 'idle'
  }, GESTURE_END_DELAY)
}

// —— 图片 load：记录原始像素尺寸 ——
function onImgLoad(e: Event): void {
  const img = e.target as HTMLImageElement
  if (img.naturalWidth && img.naturalHeight) {
    natural.value = { w: img.naturalWidth, h: img.naturalHeight }
  }
}

// —— 平移（pan）：放大后拖动图片 ——
let panState: { x: number; y: number; tx: number; ty: number; moved: boolean } | null = null

function onImgPointerDown(e: PointerEvent): void {
  // 鼠标仅左键触发拖动；触摸/笔直接进入
  if (e.pointerType === 'mouse' && e.button !== 0) return
  panState = { x: e.clientX, y: e.clientY, tx: tx.value, ty: ty.value, moved: false }
  window.addEventListener('pointermove', onPanMove)
  window.addEventListener('pointerup', onPanEnd)
}

function onPanMove(e: PointerEvent): void {
  if (!panState) return
  const dx = e.clientX - panState.x
  const dy = e.clientY - panState.y
  if (Math.hypot(dx, dy) > 4) panState.moved = true
  if (scale.value > 1) {
    tx.value = panState.tx + dx
    ty.value = panState.ty + dy
    clampTranslate()
  }
}

function onPanEnd(): void {
  const wasMoved = panState?.moved ?? false
  stopPan()
  if (!wasMoved) scheduleClose()
}

function stopPan(): void {
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', onPanEnd)
  panState = null
}

// —— 单击关闭（延迟以区分双击）——
let clickTimer: number | null = null

function scheduleClose(): void {
  if (clickTimer) {
    clearTimeout(clickTimer)
    clickTimer = null
  }
  clickTimer = window.setTimeout(() => {
    clickTimer = null
    emit('close')
  }, CLICK_DELAY)
}

function cancelClose(): void {
  if (clickTimer) {
    clearTimeout(clickTimer)
    clickTimer = null
  }
}

// —— 双击：适应屏幕 ↔ 放大（双击点为中心）——
function onImgDblclick(e: MouseEvent): void {
  cancelClose()
  animate.value = true
  if (scale.value > 1.05) {
    resetView()
  } else {
    zoomAt(e.clientX, e.clientY, DBLCLICK_SCALE)
  }
  window.setTimeout(() => { animate.value = false }, 180)
}

// —— Esc 关闭 ——
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

watch(
  () => props.visible,
  (v) => {
    if (v) {
      document.addEventListener('keydown', onKeydown)
      resetView()
    } else {
      document.removeEventListener('keydown', onKeydown)
      stopPan()
      cancelClose()
      endGesture()
    }
  }
)

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  stopPan()
  cancelClose()
  endGesture()
})
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" ref="containerRef" class="image-fullscreen" @click.self="emit('close')" @wheel.prevent="onWheel">
      <div class="image-fullscreen__toolbar">
        <img
          class="image-fullscreen__tool-icon"
          :class="{ 'is-disabled': scale <= MIN_SCALE }"
          :src="zoomOutIcon"
          :alt="t('minimap.zoomOut')"
          :title="t('minimap.zoomOut')"
          @click.stop="zoomOut"
        />
        <img
          class="image-fullscreen__tool-icon"
          :class="{ 'is-disabled': scale >= MAX_SCALE }"
          :src="zoomInIcon"
          :alt="t('minimap.zoomIn')"
          :title="t('minimap.zoomIn')"
          @click.stop="zoomIn"
        />
        <img
          class="image-fullscreen__close"
          :src="closeIcon"
          :alt="closeTitle"
          :title="closeTitle"
          @click.stop="emit('close')"
        />
      </div>
      <img
        v-if="src"
        class="image-fullscreen__img"
        :src="src"
        :alt="alt"
        :style="imgStyle"
        draggable="false"
        @load="onImgLoad"
        @dblclick.stop="onImgDblclick"
        @pointerdown="onImgPointerDown"
      />
    </div>
  </Teleport>
</template>

<style scoped lang="less">
.image-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: zoom-out;
  animation: imageFullscreenFade 0.15s ease;

  &__img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    user-select: none;
    transform-origin: center center;
    will-change: transform;
    touch-action: none;
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  &__toolbar {
    position: absolute;
    top: 16px;
    right: 16px;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__tool-icon,
  &__close {
    cursor: pointer;
    width: 36px;
    height: 36px;
    padding: 6px;
    box-sizing: border-box;
    display: block;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.7);
    border: solid 1px #000000;
    transition: background 0.15s;

    &:hover {
      background: rgba(255, 255, 255, 0.24);
    }
  }

  &__tool-icon.is-disabled {
    cursor: default;
    opacity: 0.4;
    pointer-events: none;
  }
}

@keyframes imageFullscreenFade {
  from { opacity: 0; }
  to { opacity: 1; }
}
</style>
