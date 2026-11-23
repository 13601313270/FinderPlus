<script setup lang="ts">
/**
 * VideoFileCollectionValue 渲染器：循环渲染 VideoFileValueRenderer。
 * - tooltip 模式：🎬 emoji + 数量标签
 * - detail 模式：可滚动列表，每项复用 VideoFileValueRenderer（inline 模式）
 */
import { computed, ref, watch } from 'vue'
import type { VideoFileCollectionValue } from '../../../../main/engine/data/VideoFileCollectionValue'
import VideoFileValueRenderer from './VideoFileValueRenderer.vue'

const props = defineProps<{
  value: VideoFileCollectionValue
  context?: 'tooltip' | 'detail' | 'inline'
}>()

const emit = defineEmits<{ resize: [] }>()

const items = ref(props.value.isNull ? [] : props.value.items!)
watch(() => props.value.fingerprint, () => {
  items.value = props.value.isNull ? [] : props.value.items!
})

const MAX_LIST = computed(() => props.context === 'detail' ? 8 : 3)
const visibleItems = computed(() => items.value.slice(0, MAX_LIST.value))
const hiddenCount = computed(() => Math.max(0, items.value.length - MAX_LIST.value))
const isCompact = computed(() => props.context !== 'detail')
</script>

<template>
  <div class="v-file-collection">
    <template v-if="isCompact">
      <div class="v-file-collection__icon">🎬</div>
      <span class="v-file-collection__count">{{ value.displayLabel }}</span>
    </template>
    <template v-else>
      <div class="v-file-collection__list">
        <div v-for="item in visibleItems" :key="item.fingerprint" class="v-file-collection__item">
          <VideoFileValueRenderer :value="item" context="inline" @resize="emit('resize')" />
        </div>
        <div v-if="hiddenCount > 0" class="v-file-collection__overflow">+{{ hiddenCount }} more</div>
      </div>
      <span class="v-file-collection__total">{{ value.displayLabel }}</span>
    </template>
  </div>
</template>

<style scoped lang="less">
.v-file-collection {
  display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%;
  &__icon { font-size: 28px; opacity: 0.5; }
  &__count { font-size: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(255,255,255,0.7); white-space: nowrap; text-align: center; }
  &__list { width: 100%; max-height: 200px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 4px; background: rgba(0,0,0,0.2); border-radius: 4px; border: 1px solid rgba(255,255,255,0.1); }
  &__item { padding: 2px; border-radius: 2px; &:hover { background: rgba(255,255,255,0.05); } }
  &__overflow { font-size: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(255,255,255,0.5); text-align: center; padding: 2px; }
  &__total { font-size: 9px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(255,255,255,0.5); white-space: nowrap; }
}
</style>
