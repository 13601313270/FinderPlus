<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { HumanPickerNode } from './node'
import type { Value } from '../../engine/data/Value'
import { useNodeTitle } from '@renderer/composables/useNodeTitle'
import { useLocalizedMessages } from '@renderer/composables/useLocalizedMessages'
import { useNodeDetail } from '@renderer/composables/useNodeDetail'
import { resolveRenderer } from '@renderer/components/valueRenderers'
import { messages } from './i18n'
import NodeHeader from '@renderer/components/NodeHeader.vue'
import GearIcon from '@renderer/components/icons/GearIcon.vue'

const props = defineProps<{ id: string }>()

const { openNodeDetail } = useNodeDetail()

const pickerNode = shallowRef<HumanPickerNode | undefined>(undefined)

// 卡片标题走插件 manifest 的多语言 title，未配当前语言时由 resolveNodeTitle 兜底
const nodeTitle = useNodeTitle(() => pickerNode.value, '?')

// 卡片内文案走节点本地的 i18n.ts
const t = useLocalizedMessages(messages)

const hasCurrent = ref(false)
const candidates = ref<Value[]>([])
const candidateKinds = ref<string[]>([])
const pendingCount = ref(0)
const currentLabel = ref('')

/** 同步节点状态到渲染层 */
function sync(): void {
  const n = pickerNode.value
  if (!n) return
  hasCurrent.value = n.hasCurrent
  const list = [...n.candidates]
  candidates.value = list
  candidateKinds.value = list.map(
    (v) => ((v.constructor as unknown) as { VALUE_NAME: string }).VALUE_NAME
  )
  pendingCount.value = n.pendingCount
  currentLabel.value = n.currentLabel
}

let unsubscribe: (() => void) | undefined

onMounted(() => {
  const found = workspaceScene.getNode(props.id)
  if (found instanceof HumanPickerNode) {
    pickerNode.value = found
    sync()
    unsubscribe = found.onChanged(sync)
  }
})

onUnmounted(() => {
  unsubscribe?.()
})

function onSelect(i: number): void {
  pickerNode.value?.selectItem(i)
}

function onOpenDetail(): void {
  openNodeDetail(props.id)
}
</script>

<template>
  <div class="node">
    <NodeHeader :title="nodeTitle" :hide-help="true">
      <template #actions>
        <button class="node__gear" type="button" @pointerdown.stop @click.stop="onOpenDetail">
          <GearIcon />
        </button>
      </template>
    </NodeHeader>
    <div class="picker">
      <div class="picker__label">
        {{ t('pickerLabel') }}
        <span v-if="currentLabel" class="picker__label-sub">（{{ currentLabel }}）</span>
      </div>
      <!-- 无当前集合 → 占位文案 -->
      <div v-if="!hasCurrent" class="picker__empty">{{ t('awaitingInput') }}</div>
      <!-- 空集合 → 占位文案 -->
      <div v-else-if="candidates.length === 0" class="picker__empty">{{ t('emptyCollection') }}</div>
      <!-- 有候选 → 每项按 kind 走对应 renderer -->
      <ul v-else class="picker__list">
        <li
          v-for="(item, i) in candidates"
          :key="i"
          class="picker__item"
          :title="item.displayLabel"
          @click="onSelect(i)"
        >
          <component
            :is="resolveRenderer(candidateKinds[i])"
            :value="item"
            context="inline"
          />
        </li>
      </ul>
      <!-- 队列中还有待处理集合 → 计数提示 -->
      <div v-if="pendingCount > 0" class="picker__queue">
        {{ t('queueRemaining', { n: pendingCount }) }}
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.node {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 8px;
  padding-top: 0;
  overflow: hidden;
}

.picker {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  &__label {
    font-size: 11px;
    color: @color-text-weak;
    flex-shrink: 0;

    &-sub {
      color: #9aa2ad;
      font-family: 'Menlo', 'Monaco', 'Courier New', monospace;
    }
  }

  &__empty {
    font-size: 12px;
    color: #9aa2ad;
    font-style: italic;
    padding: 8px 0;
  }

  &__queue {
    margin-top: 2px;
    font-size: 11px;
    color: #6b7280;
    flex-shrink: 0;

    & strong {
      color: #3b82f6;
    }
  }

  &__list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__item {
    padding: 6px;
    font-size: 13px;
    color: @color-text;
    background: #f7f8fa;
    border: 1px solid #e5e8ee;
    border-radius: 6px;
    cursor: pointer;
    overflow: hidden;
    transition: background 0.12s, border-color 0.12s;
    display: flex;
    flex-direction: column;
    gap: 2px;

    /deep/ .v-img__name {
      /* 图片 renderer 的文件名：从白色改成深色，因为现在在浅色卡片上 */
      color: #6b7280;
      font-size: 10px;
    }

    /deep/ .v-img__thumb {
      height: 48px;
      object-fit: cover;
    }

    /deep/ audio {
      width: 100%;
      height: 28px;
    }

    /deep/ pre {
      font-size: 11px;
      max-height: 80px;
      overflow-y: auto;
    }

    &:hover {
      background: #eef2ff;
      border-color: #c7d2fe;
    }
  }
}

.node__gear {
  all: unset;
  cursor: pointer;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #f3f4f6;
  color: #6b7280;
  transition: background 0.15s, color 0.15s;
  flex-shrink: 0;

  svg {
    width: 12px;
    height: 12px;
  }

  &:hover {
    background: #dbeafe;
    color: #2563eb;
  }
}
</style>
