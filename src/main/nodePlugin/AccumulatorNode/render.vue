<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { AccumulatorNode } from './node'
import { useNodeTitle } from '@renderer/composables/useNodeTitle'
import NodeHeader from '@renderer/components/NodeHeader.vue'

const props = defineProps<{ id: string }>()

const accumNode = shallowRef<AccumulatorNode | undefined>(undefined)
const nodeTitle = useNodeTitle(() => accumNode.value, '累加器')
const count = ref<number>(0)

let unsubscribe: (() => void) | undefined

onMounted(() => {
  const found = workspaceScene.getNode(props.id)
  if (found instanceof AccumulatorNode) {
    accumNode.value = found
    count.value = found.value
    unsubscribe = found.onChanged(() => {
      count.value = found.value
    })
  }
})

onUnmounted(() => {
  unsubscribe?.()
})
</script>

<template>
  <div class="node">
    <NodeHeader :title="nodeTitle" />
    <div class="count-area">
      <span class="count-number">{{ count }}</span>
    </div>
  </div>
</template>

<style scoped lang="less">
.node {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  overflow: hidden;
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 8px;
  padding-top: 0;
}

.count-area {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid @node-border-color;
  border-radius: 6px;
}

.count-number {
  font-size: 40px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #1f2937;
  line-height: 1;
  user-select: none;
}
</style>
