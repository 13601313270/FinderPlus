<script setup lang="ts">
/**
 * ImgFileValue 渲染器：缩略图 + 文件名。
 * - tooltip / inline 模式：紧凑预览（width: 100%，等比自适应）
 * - detail 模式：舞台内等比铺满——根据图片固有比例 vs 舞台比例，
 *   撑满较紧的一边，另一边由 aspect-ratio 自动推导（与 HtmlFileValueRenderer 同逻辑）
 *
 * objectURL 生命周期内聚在本组件内部——挂载 create，卸载 revoke，
 * 不再散落在 NodePort.vue 的 imageUrls / collectImageFiles / revokeAllUrls 里。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { viewport } from '@renderer/canvas/viewport'
import ImageFullscreenViewer from '@renderer/components/ImageFullscreenViewer.vue'

const props = defineProps<{
  value: { file?: File; displayLabel: string }
  context?: 'tooltip' | 'detail' | 'inline'
}>()

const url = ref<string>('')
const loaded = ref(false)
const showFullscreen = ref(false)
const emit = defineEmits<{
  resize: []
}>()

/** 图片固有宽高比——由 @load 事件中的 naturalWidth/naturalHeight 算出 */
const naturalRatio = ref<number>(1)
/** detail 舞台 */
const stageRef = ref<HTMLElement | null>(null)
const stageSize = ref<{ w: number; h: number }>({ w: 0, h: 0 })
let resizeObserver: ResizeObserver | null = null

function createUrl(): void {
  if (url.value) { URL.revokeObjectURL(url.value); url.value = '' }
  loaded.value = false
  const f = props.value.file
  if (f && f.type.startsWith('image/')) {
    url.value = URL.createObjectURL(f)
  }
}

watch(() => props.value.file, createUrl, { immediate: true })

/** 图片 load 后记录固有宽高比，同时通知父组件 resize */
function onImgLoad(e: Event): void {
  const img = e.target as HTMLImageElement
  if (img.naturalWidth && img.naturalHeight) {
    naturalRatio.value = img.naturalWidth / img.naturalHeight
  }
  loaded.value = true
  emit('resize')
}

/** 根据舞台比例 vs 图片固有比例，决定 width/height 哪边 100%，另一边由 aspect-ratio 自动推导 */
const frameSizeStyle = computed(() => {
  const { w: sw, h: sh } = stageSize.value
  if (!sw || !sh) return { width: '100%', height: 'auto' }
  const stageRatio = sw / sh
  if (stageRatio > naturalRatio.value) {
    // 舞台更宽 → 撑满高度，宽度由 aspect-ratio 自动决定
    return { height: '100%', aspectRatio: String(naturalRatio.value) }
  } else {
    // 舞台更窄 → 撑满宽度，高度由 aspect-ratio 自动决定
    return { width: '100%', aspectRatio: String(naturalRatio.value) }
  }
})

function startResizeObserver(): void {
  stopResizeObserver()
  const el = stageRef.value
  if (!el) return
  resizeObserver = new ResizeObserver(() => measureStage())
  resizeObserver.observe(el)
  measureStage()
}

function measureStage(): void {
  const el = stageRef.value
  if (!el) return
  const r = el.getBoundingClientRect()
  stageSize.value = { w: r.width, h: r.height }
}

function stopResizeObserver(): void {
  resizeObserver?.disconnect()
  resizeObserver = null
}

// context 变化：detail → 启动 ResizeObserver；其他 → 停止
watch(
  () => props.context,
  (ctx) => {
    if (ctx === 'detail') {
      setTimeout(startResizeObserver, 0)
    } else {
      stopResizeObserver()
    }
  },
  { immediate: true }
)

// 画布缩放变化不触发 ResizeObserver（transform scale 不影响 layout），
// 但 getBoundingClientRect 返回的视觉像素会变，必须手动重量
watch(
  () => viewport.scale,
  () => {
    if (props.context === 'detail' && stageRef.value) {
      measureStage()
    }
  }
)

const sizeClass = computed(() => ({
  'v-img--tooltip': props.context !== 'detail',
  'v-img--detail': props.context === 'detail'
}))

onBeforeUnmount(() => {
  stopResizeObserver()
  if (url.value) URL.revokeObjectURL(url.value)
})
</script>

<template>
  <div class="v-img" :class="sizeClass">
    <!-- detail 模式：舞台内等比铺满 + 全屏入口 -->
    <template v-if="context === 'detail'">
      <div ref="stageRef" class="v-img__stage">
        <img
          v-if="url"
          :src="url"
          :alt="value.displayLabel"
          class="v-img__thumb"
          :style="frameSizeStyle"
          @load="onImgLoad"
        />
        <span v-else class="v-img__placeholder">(null)</span>

        <!-- 全屏入口：舞台右上角悬浮按钮 -->
        <button
          v-if="url"
          class="v-img__fullscreen"
          type="button"
          title="Fullscreen preview"
          @pointerdown.stop
          @dblclick.stop
          @click.stop="showFullscreen = true"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
        </button>
      </div>
      <span class="v-img__name">{{ value.displayLabel }}</span>
    </template>

    <!-- tooltip / inline 模式：紧凑预览（点击图片全屏） -->
    <template v-else>
      <img
        v-if="url"
        :src="url"
        :alt="value.displayLabel"
        class="v-img__thumb v-img__thumb--clickable"
        @load="onImgLoad"
        @click="showFullscreen = true"
      />
      <span v-else class="v-img__placeholder">(null)</span>
      <span class="v-img__name">{{ value.displayLabel }}</span>
    </template>

    <!-- 全屏查看浮层：Esc / 点击空白 / 右上角 × 关闭 -->
    <ImageFullscreenViewer
      :visible="showFullscreen"
      :src="url"
      :alt="value.displayLabel"
      @close="showFullscreen = false"
    />
  </div>
</template>

<style scoped lang="less">
.v-img {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  width: 100%;

  // —— tooltip / inline 模式的缩略图 ——
  &__thumb {
    width: 100%;
    object-fit: contain;
    border-radius: 4px;
    background: #111827;
    border: 1px solid rgba(255, 255, 255, 0.12);
    display: block;

    .v-img--detail & {
      // detail 尺寸由 frameSizeStyle 注入（aspect-ratio + 单边 100%），
      // 这里只给个最小兜底
      min-width: 0;
      min-height: 0;
    }
  }

  // —— detail 舞台 ——
  &__stage {
    position: relative; // 给全屏按钮做定位参考
    width: 100%;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #111827;
    border-radius: 4px;
  }

  // —— detail 舞台右上角悬浮全屏按钮 ——
  &__fullscreen {
    position: absolute;
    top: 6px;
    right: 6px;
    z-index: 1;
    width: 22px;
    height: 22px;
    padding: 3px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(0, 0, 0, 0.5);
    color: rgba(255, 255, 255, 0.85);
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s, background 0.15s;

    .v-img__stage:hover & {
      opacity: 1;
    }

    &:hover {
      background: rgba(0, 0, 0, 0.75);
    }
  }

  // —— tooltip / inline 点击进入全屏的缩略图 ——
  &__thumb--clickable {
    cursor: zoom-in;
  }

  &__placeholder {
    font-size: 10px;
    color: #9ca3af;
    font-style: italic;
  }

  &__name {
    font-size: 9px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: rgba(255, 255, 255, 0.6);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
    text-align: center;
  }
}
</style>
