<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import type { Node } from '../../engine/node/Node'
import { LoopNode } from './node'
import { manifestFor } from '../index'
import { useNodeTitle } from '@renderer/composables/useNodeTitle'
import { useLocalizedMessages } from '@renderer/composables/useLocalizedMessages'
import NodeHeader from '@renderer/components/NodeHeader.vue'
import NodeShell from '@renderer/components/NodeShell.vue'
import GearIcon from '@renderer/components/icons/GearIcon.vue'
import { useNodeDetail } from '@renderer/composables/useNodeDetail'
import { messages } from './i18n'

const t = useLocalizedMessages(messages)
const { openNodeDetail } = useNodeDetail()

const props = defineProps<{ id: string }>()

const loopNode = computed(() => {
  const node = workspaceScene.getNode(props.id)
  return node instanceof LoopNode ? node : undefined
})

const nodeTitle = useNodeTitle(() => loopNode.value, 'loop')

const children = ref<Node[]>([])
const progress = ref<{ current: number; total: number }>({ current: 0, total: 0 })
const nodeState = ref<string>('stable')

let offChanged: (() => void) | undefined

function sync(): void {
  const node = loopNode.value
  if (!node) {
    children.value = []
    progress.value = { current: 0, total: 0 }
    return
  }
  children.value = [...node.children]
  progress.value = node.displayProgress
  nodeState.value = (node as Node).state
}

onMounted(() => {
  sync()
  offChanged = loopNode.value?.onChanged(sync)
})

onUnmounted(() => {
  offChanged?.()
})

const progressText = computed(() => {
  if (progress.value.total === 0) return t('waitingCollection')
  if (nodeState.value === 'running') return `${t('runningPrefix')} ${progress.value.current}/${progress.value.total}`
  if (nodeState.value === 'stable' && progress.value.current >= progress.value.total && progress.value.total > 0) {
    return `${t('done')} ${progress.value.total} 次`
  }
  return `${progress.value.current}/${progress.value.total}`
})
</script>

<template>
  <div class="loop">
    <NodeHeader :title="nodeTitle" hide-help>
      <template #actions>
        <button v-if="loopNode" class="loop__gear" type="button" title="循环配置" @pointerdown.stop
          @click.stop="openNodeDetail(id)">
          <GearIcon />
        </button>
      </template>
    </NodeHeader>

    <!-- 进度条 / 状态显示 -->
    <div class="loop__progress" :class="'loop__progress--' + nodeState">
      {{ progressText }}
    </div>

    <!-- 子节点：嵌套 NodeShell 以相对坐标渲染进 LoopNode DOM -->
    <NodeShell v-for="c in children" :key="c.id" :node="c" :render="manifestFor(c as Node)?.render" />
  </div>
</template>

<style scoped lang="less">
.loop {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 8px;
  padding-top: 0;
  overflow: visible; // 子节点需要能溢出 LoopNode 框

  &__progress {
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 2px 6px;
    margin: 2px 0;
    border-radius: 3px;
    text-align: center;
    color: #6b7280;
    background: #f3f4f6;

    &--running {
      color: #2563eb;
      background: #dbeafe;
    }

    &--stable {
      color: #16a34a;
      background: #dcfce7;
    }

    &--error {
      color: #dc2626;
      background: #fee2e2;
    }
  }

  &__gear {
    all: unset;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 4px;
    color: #6b7280;
    transition: color 0.15s, background 0.15s;

    &:hover {
      color: #111827;
      background: #f3f4f6;
    }

    &:active {
      background: #e5e7eb;
    }
  }
}
</style>
