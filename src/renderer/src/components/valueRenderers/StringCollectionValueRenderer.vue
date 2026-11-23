<script setup lang="ts">
/**
 * StringCollectionValue 渲染器：字符串 chip 列表 + "+N" 徽章。
 *
 * - tooltip 模式：最多 3 个 chip + "+N"
 * - detail 模式：最多 6 个 chip + "+N"
 */
import { computed } from 'vue'
import type { StringCollectionValue } from '../../../../main/engine/data/StringCollectionValue'

const props = defineProps<{
  value: StringCollectionValue
  context?: 'tooltip' | 'detail' | 'inline'
}>()

/** 最多展示的 chip 数量，超出折叠成 "+N" */
const MAX_CHIPS = computed(() => props.context === 'detail' ? 6 : 3)

const items = computed(() => props.value.isNull ? [] : props.value.items!)
const visibleChips = computed(() => items.value.slice(0, MAX_CHIPS.value))
const hiddenCount = computed(() => Math.max(0, items.value.length - MAX_CHIPS.value))
</script>

<template>
  <div class="v-scalar-collection">
    <!-- chip 列表 -->
    <div class="v-scalar-collection__chips">
      <span
        v-for="(item, i) in visibleChips"
        :key="i"
        class="v-chip v-chip--string"
        :title="item.value"
      >{{ item.displayLabel }}</span>
      <!-- "+N" 徽章 -->
      <span
        v-if="hiddenCount > 0"
        class="v-chip v-chip--overflow"
      >+{{ hiddenCount }}</span>
    </div>

    <!-- 底部计数标签 -->
    <span class="v-scalar-collection__count">{{ value.displayLabel }}</span>
  </div>
</template>

<style scoped lang="less">
.v-scalar-collection {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
  }

  &__count {
    font-size: 9px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: rgba(255, 255, 255, 0.6);
    white-space: nowrap;
    text-align: center;
  }
}

.v-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.4;
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &--string {
    background: rgba(22, 163, 74, 0.2);
    color: #4ade80;
    border: 1px solid rgba(22, 163, 74, 0.35);
  }

  &--overflow {
    background: rgba(255, 255, 255, 0.15);
    color: rgba(255, 255, 255, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.25);
  }
}
</style>
