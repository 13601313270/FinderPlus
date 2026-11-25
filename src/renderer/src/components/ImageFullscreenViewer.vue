<script setup lang="ts">
import { watch, onUnmounted } from 'vue'

/**
 * 图片全屏查看浮层（可复用）：
 * - Teleport 到 body，全屏暗色遮罩，图片按 object-fit: contain 居中
 * - 点击图片区域 / 右上角 × / Esc 均可关闭，统一 emit('close')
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

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}

// 仅在全屏开启期间监听 Esc，避免常驻监听
watch(
  () => props.visible,
  (v) => {
    if (v) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  }
)

onUnmounted(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="image-fullscreen" @click="emit('close')">
      <button class="image-fullscreen__close" type="button" :title="closeTitle" @click.stop="emit('close')">×</button>
      <img v-if="src" class="image-fullscreen__img" :src="src" :alt="alt" draggable="false" />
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
  cursor: zoom-out;
  animation: imageFullscreenFade 0.15s ease;

  &__img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
    user-select: none;
    pointer-events: none;
  }

  &__close {
    all: unset;
    position: absolute;
    top: 16px;
    right: 16px;
    cursor: pointer;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    font-size: 24px;
    line-height: 1;
    transition: background 0.15s;

    &:hover {
      background: rgba(255, 255, 255, 0.24);
    }
  }
}

@keyframes imageFullscreenFade {
  from { opacity: 0; }
  to { opacity: 1; }
}
</style>
