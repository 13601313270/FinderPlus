<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { SearchNode } from './node'
import { useNodeTitle } from '@renderer/composables/useNodeTitle'
import { useNodeDetail } from '@renderer/composables/useNodeDetail'
import NodeHeader from '@renderer/components/NodeHeader.vue'
import GearIcon from '@renderer/components/icons/GearIcon.vue'

const props = defineProps<{ id: string }>()

const searchNode = shallowRef<SearchNode | undefined>(undefined)
const nodeTitle = useNodeTitle(() => searchNode.value, '?')
const { openNodeDetail } = useNodeDetail()

// —— 镜像状态（从节点 sync，仅用于渲染）——
const query = ref('')
const count = ref(5)
const status = ref<'idle' | 'running' | 'done' | 'error'>('idle')
const lastError = ref('')
const lastProvider = ref('')
const lastCount = ref(0)

let unsubscribe: (() => void) | undefined

function syncFromNode(n: SearchNode): void {
  query.value = n.query
  count.value = n.count
  status.value = n.status
  lastError.value = n.lastError
  lastProvider.value = n.lastProvider
  lastCount.value = n.lastCount
}

onMounted(() => {
  const node = workspaceScene.getNode(props.id) as SearchNode | undefined
  if (!node) return

  searchNode.value = node
  syncFromNode(node)

  unsubscribe = node.onChanged(() => {
    syncFromNode(node)
  })
})

onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})

function handleRun(): void {
  searchNode.value?.run()
}

function handleGear(): void {
  openNodeDetail(props.id)
}
</script>

<template>
  <div class="search-node">
    <NodeHeader :title="nodeTitle">
      <template #actions>
        <button
          class="search-node__gear-btn"
          title="配置"
          @click.stop="handleGear"
        >
          <GearIcon />
        </button>
      </template>
    </NodeHeader>

    <!-- 正文预览区 -->
    <div class="search-node__body">
      <!-- 搜索词预览 -->
      <div class="search-node__field">
        <span class="search-node__label">搜索词</span>
        <span v-if="query" class="search-node__value">{{ query }}</span>
        <span v-else class="search-node__value search-node__value--empty">（未填写）</span>
      </div>

      <!-- 返回数量 -->
      <div class="search-node__field">
        <span class="search-node__label">数量</span>
        <span class="search-node__value">{{ count }}</span>
      </div>

      <!-- 状态 + 上次结果 -->
      <div v-if="status === 'done'" class="search-node__status search-node__status--ok">
        ✅ 搜索完成 · {{ lastCount }} 条结果 · {{ lastProvider }}
      </div>
      <div v-else-if="status === 'running'" class="search-node__status search-node__status--running">
        ⏳ 搜索中...
      </div>
      <div v-else-if="status === 'error'" class="search-node__status search-node__status--err">
        ❌ {{ lastError || '搜索失败' }}
      </div>
    </div>

    <!-- 底部操作区 -->
    <div class="search-node__footer">
      <button
        class="search-node__run-btn"
        :disabled="status === 'running'"
        @click="handleRun"
      >
        {{ status === 'running' ? '搜索中...' : '搜索' }}
      </button>
    </div>
  </div>
</template>

<style scoped lang="less">
.search-node {
  min-width: 220px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  padding-top: 0;

  &__body {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__field {
    display: flex;
    gap: 8px;
    font-size: 12px;
  }

  &__label {
    color: #64748b;
    flex-shrink: 0;
  }

  &__value {
    color: #1e293b;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 160px;

    &--empty {
      color: #94a3b8;
      font-style: italic;
    }
  }

  &__status {
    font-size: 11px;
    padding: 4px 8px;
    border-radius: 4px;
    word-break: break-all;

    &--ok { background: #dcfce7; color: #166534; }
    &--running { background: #fef3c7; color: #92400e; }
    &--err { background: #fee2e2; color: #991b1b; }
  }

  &__footer {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  &__run-btn {
    flex: 1;
    padding: 6px 12px;
    border: none;
    border-radius: 6px;
    background: #2c6ff7;
    color: #fff;
    font-size: 13px;
    cursor: pointer;

    &:disabled {
      background: #94a3b8;
      cursor: not-allowed;
    }

    &:hover:not(:disabled) {
      background: #1d5df5;
    }
  }

  &__gear-btn {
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

    &:hover { background: #e2e8f0; }

    svg {
      width: 12px;
      height: 12px;
    }
  }
}
</style>
