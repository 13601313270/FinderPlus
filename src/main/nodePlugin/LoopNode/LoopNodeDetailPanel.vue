<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import {
  LoopNode,
  type CollectionKind,
  ALL_COLLECTION_KINDS,
  COLLECTION_KIND_LABELS
} from './node'

const props = defineProps<{ nodeId: string }>()

const loopNode = computed(() => {
  const node = workspaceScene.getNode(props.nodeId)
  return node instanceof LoopNode ? node : undefined
})

const collectionKind = ref<CollectionKind>('stringcollection')
const outputKind = ref<CollectionKind>('stringcollection')

let offChanged: (() => void) | undefined

function syncFromEngine(): void {
  collectionKind.value = loopNode.value?.collectionKind ?? 'stringcollection'
  outputKind.value = loopNode.value?.outputKind ?? 'stringcollection'
}

onMounted(() => {
  syncFromEngine()
  offChanged = loopNode.value?.onChanged(syncFromEngine)
})

onUnmounted(() => {
  offChanged?.()
})

watch(loopNode, (node, prev) => {
  if (node && node !== prev) {
    syncFromEngine()
    offChanged?.()
    offChanged = node.onChanged(syncFromEngine)
  }
})

function onCollectionKindChange(e: Event): void {
  loopNode.value?.setCollectionKind((e.target as HTMLSelectElement).value as CollectionKind)
}

function onOutputKindChange(e: Event): void {
  loopNode.value?.setOutputKind((e.target as HTMLSelectElement).value as CollectionKind)
}

const KINDS = computed(() => [...ALL_COLLECTION_KINDS])
</script>

<template>
  <div class="loop-detail">
    <!-- 输入侧配置 -->
    <section class="loop-detail__section">
      <header class="loop-detail__header">
        <span class="loop-detail__title">输入集合类型</span>
      </header>
      <div class="loop-detail__row">
        <span class="loop-detail__row-label">CollectionValue</span>
        <select class="loop-detail__select" :value="collectionKind" :disabled="!loopNode"
          @change="onCollectionKindChange">
          <option v-for="k in KINDS" :key="k" :value="k">{{ COLLECTION_KIND_LABELS[k] }}</option>
        </select>
      </div>
      <div class="loop-detail__hint">
        <strong>call 输出：</strong>{{ loopNode?.displayCallItemKind ?? '—' }}
      </div>
    </section>

    <!-- 输出侧配置 -->
    <section class="loop-detail__section">
      <header class="loop-detail__header">
        <span class="loop-detail__title">输出集合类型</span>
      </header>
      <div class="loop-detail__row">
        <span class="loop-detail__row-label">CollectionValue</span>
        <select class="loop-detail__select" :value="outputKind" :disabled="!loopNode"
          @change="onOutputKindChange">
          <option v-for="k in KINDS" :key="k" :value="k">{{ COLLECTION_KIND_LABELS[k] }}</option>
        </select>
      </div>
      <div class="loop-detail__hint">
        <strong>callback 输入：</strong>{{ loopNode?.displayCallbackItemKind ?? '—' }}
        <span class="loop-detail__hint-dot">·</span>
        <strong>result 输出：</strong>{{ COLLECTION_KIND_LABELS[outputKind] }}
      </div>
    </section>

    <p class="loop-detail__tip">
      切换类型会重建相关端口，已连接的边会断开。运行中的迭代不受影响，下一次触发循环时使用新类型。
    </p>

    <!-- 迭代状态（只读） -->
    <section class="loop-detail__section" v-if="loopNode">
      <header class="loop-detail__header">
        <span class="loop-detail__title">迭代状态</span>
      </header>
      <div class="loop-detail__status">
        <span class="loop-detail__status-label">当前进度</span>
        <span class="loop-detail__status-value">
          {{ loopNode.displayProgress.current }} / {{ loopNode.displayProgress.total }}
        </span>
      </div>
      <div class="loop-detail__status">
        <span class="loop-detail__status-label">节点状态</span>
        <span class="loop-detail__status-value">
          {{ (loopNode as unknown as { state: string }).state }}
        </span>
      </div>
      <div class="loop-detail__status">
        <span class="loop-detail__status-label">子节点数</span>
        <span class="loop-detail__status-value">{{ loopNode.children.length }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped lang="less">
.loop-detail {
  box-sizing: border-box;
  height: 100%;
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__section { display: flex; flex-direction: column; gap: 8px; }

  &__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: 6px;
    border-bottom: 1px solid #e5e7eb;
  }

  &__title { font-size: 13px; font-weight: 600; color: #1f2937; }

  &__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px;
    background: #fafbfc;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
  }

  &__row-label {
    flex-shrink: 0;
    font-size: 12px;
    color: #6b7280;
    font-weight: 500;
    min-width: 90px;
  }

  &__select {
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #1f2937;
    border: 1px solid #d1d5db;
    border-radius: 5px;
    background: #fff;
    outline: none;
    cursor: pointer;
    &:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15); }
    &:disabled { opacity: 0.5; cursor: not-allowed; }
  }

  &__hint {
    font-size: 11px;
    color: #6b7280;
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
    strong { color: #374151; font-weight: 500; }
  }

  &__hint-dot { color: #d1d5db; }

  &__tip { margin: 0; font-size: 11px; color: #9ca3af; line-height: 1.5; }

  &__status {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 4px 10px;
    font-size: 12px;
    background: #f9fafb;
    border-radius: 4px;
  }
  &__status-label { color: #6b7280; }
  &__status-value { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #1f2937; }
}
</style>
