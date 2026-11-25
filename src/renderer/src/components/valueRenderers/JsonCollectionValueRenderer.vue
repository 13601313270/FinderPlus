<script setup lang="ts">
/**
 * JsonCollectionValue 渲染器：循环渲染 JsonValueRenderer。
 * - tooltip 模式：紧凑 chip 列表 + "+N"
 * - detail 模式：可滚动列表，每项复用 JsonValueRenderer（inline 模式）
 */
import { computed, ref, watch } from 'vue'
import type { JsonCollectionValue } from '../../../../main/engine/data/JsonCollectionValue'
import JsonValueRenderer from './JsonValueRenderer.vue'

const props = defineProps<{
  value: JsonCollectionValue
  context?: 'tooltip' | 'detail' | 'inline'
}>()

const items = ref(props.value.isNull ? [] : props.value.items!)
watch(() => props.value.fingerprint, () => {
  items.value = props.value.isNull ? [] : props.value.items!
})

const isCompact = computed(() => props.context !== 'detail')
const MAX = computed(() => props.context === 'detail' ? 12 : 6)
const visibleItems = computed(() => items.value.slice(0, MAX.value))
const hiddenCount = computed(() => Math.max(0, items.value.length - MAX.value))
</script>

<template>
  <div class="v-scalar-collection" :class="{ 'v-scalar-collection--compact': isCompact }">
    <div class="v-scalar-collection__items">
      <template v-for="(item, i) in visibleItems" :key="i">
        <span v-if="isCompact" class="v-scalar-collection__chip v-scalar-collection__chip--json">
          <JsonValueRenderer :value="item" context="detail" :defaultExpanded="false" />
        </span>
        <div v-else class="v-scalar-collection__item">
          <JsonValueRenderer :value="item" context="detail" :defaultExpanded="false" />
        </div>
      </template>
      <span v-if="hiddenCount > 0" class="v-scalar-collection__overflow">+{{ hiddenCount }}</span>
    </div>
    <span class="v-scalar-collection__count">{{ value.displayLabel }}</span>
  </div>
</template>

<style scoped lang="less">
.v-scalar-collection {
  display: flex; flex-direction: column; gap: 4px; width: 100%;

  &__items {
    display: flex; flex-wrap: wrap; gap: 2px;
  }

  &__item {
    padding: 2px 4px; border-radius: 2px;
    &:hover { background: rgba(255,255,255,0.05); }
  }

  &__chip {
    display: inline-flex; padding: 1px 5px; border-radius: 3px;
    background: rgba(37, 99, 235, 0.15); border: 1px solid rgba(37, 99, 235, 0.3);
    &--json { background: rgba(139, 92, 246, 0.15); border-color: rgba(139, 92, 246, 0.3); }
  }

  &__overflow {
    display: inline-flex; align-items: center; padding: 1px 5px; border-radius: 3px;
    font-size: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    background: rgba(255,255,255,0.15); color: rgba(255,255,255,0.7);
  }

  &__count {
    font-size: 9px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: rgba(255,255,255,0.6); white-space: nowrap; text-align: center;
  }
}
</style>
