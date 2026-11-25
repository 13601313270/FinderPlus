<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import {
  HumanPickerNode,
  type CollectionKind,
  ALL_COLLECTION_KINDS,
  COLLECTION_KIND_LABELS
} from './node'
import { useFeishuBots } from '@renderer/composables/useFeishuBots'
import { useFeishuPersons } from '@renderer/composables/useFeishuPersons'

const props = defineProps<{ nodeId: string }>()

const pickerNode = computed(() => {
  const node = workspaceScene.getNode(props.nodeId)
  return node instanceof HumanPickerNode ? node : undefined
})

// —— 集合类型 ——
const kind = ref<CollectionKind>('stringcollection')

// —— 飞书推送配置 ——
const { bots } = useFeishuBots()
const { persons } = useFeishuPersons()
const feishuEnabled = ref(false)
const feishuPersonId = ref('')
const feishuBotId = ref('')

let offChanged: (() => void) | undefined

function syncFromEngine(): void {
  kind.value = pickerNode.value?.kind ?? 'stringcollection'
  feishuEnabled.value = pickerNode.value?.getFeishuEnabled() ?? false
  feishuPersonId.value = pickerNode.value?.getFeishuPersonId() ?? ''
  feishuBotId.value = pickerNode.value?.getFeishuBotId() ?? ''
}

onMounted(() => {
  syncFromEngine()
  offChanged = pickerNode.value?.onChanged(syncFromEngine)
})

onUnmounted(() => {
  offChanged?.()
})

watch(pickerNode, (node, prev) => {
  if (node && node !== prev) {
    syncFromEngine()
    offChanged?.()
    offChanged = node.onChanged(syncFromEngine)
  }
})

function onKindChange(e: Event): void {
  pickerNode.value?.setKind((e.target as HTMLSelectElement).value as CollectionKind)
}

// —— 飞书推送配置 ——

function onFeishuEnabledToggle(e: Event): void {
  pickerNode.value?.setFeishuEnabled((e.target as HTMLInputElement).checked)
}

function onFeishuPersonIdChange(e: Event): void {
  pickerNode.value?.setFeishuPersonId((e.target as HTMLSelectElement).value)
}

function onFeishuBotIdChange(e: Event): void {
  pickerNode.value?.setFeishuBotId((e.target as HTMLSelectElement).value)
}

const KINDS = computed(() => [...ALL_COLLECTION_KINDS])
</script>

<template>
  <div class="picker-detail">
    <section class="picker-detail__section">
      <header class="picker-detail__header">
        <span class="picker-detail__title">集合类型</span>
      </header>
      <div class="picker-detail__row">
        <span class="picker-detail__row-label">CollectionValue</span>
        <select class="picker-detail__select" :value="kind" :disabled="!pickerNode"
          @change="onKindChange">
          <option v-for="k in KINDS" :key="k" :value="k">{{ COLLECTION_KIND_LABELS[k] }}</option>
        </select>
      </div>
      <div class="picker-detail__hint">
        <strong>元素输出：</strong>{{ pickerNode?.displayItemKind ?? '—' }}
      </div>
    </section>

    <!-- 飞书推送配置 -->
    <section class="picker-detail__section picker-detail__feishu">
      <header class="picker-detail__header">
        <span class="picker-detail__title">飞书推送</span>
        <label class="picker-detail__feishu-switch">
          <input type="checkbox" :checked="feishuEnabled" @change="onFeishuEnabledToggle" />
          <span>启用</span>
        </label>
      </header>
      <template v-if="feishuEnabled">
        <div class="picker-detail__row">
          <span class="picker-detail__row-label">联系人</span>
          <select class="picker-detail__select" :value="feishuPersonId"
            :disabled="!pickerNode" @change="onFeishuPersonIdChange">
            <option value="">-- 请先在设置里添加联系人 --</option>
            <option v-for="p in persons" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div class="picker-detail__row">
          <span class="picker-detail__row-label">飞书机器人</span>
          <select class="picker-detail__select" :value="feishuBotId"
            :disabled="!pickerNode" @change="onFeishuBotIdChange">
            <option value="" disabled>-- 请先在设置里添加机器人 --</option>
            <option v-for="b in bots" :key="b.id" :value="b.id">{{ b.name }}</option>
          </select>
        </div>
      </template>
    </section>

    <p class="picker-detail__tip">
      切换类型会重建端口，已连接的边会断开，待处理队列也会清空（类型不匹配）。
    </p>
  </div>
</template>

<style scoped lang="less">
.picker-detail {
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

  &__tip { margin: 0; font-size: 11px; color: #9ca3af; line-height: 1.5; }
}
</style>
