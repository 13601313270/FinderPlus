<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { SearchNode } from './node'
import { SEARCH_PROVIDERS, getSelectedSearchProvider, type SearchProviderId } from '../../../shared/searchProviders'

const props = defineProps<{ nodeId: string }>()

const node = computed(() => {
  const n = workspaceScene.getNode(props.nodeId)
  return n instanceof SearchNode ? n : undefined
})

// —— 本地镜像状态 ——
const query = ref('')
const count = ref(5)
const providerOverride = ref<SearchProviderId | ''>('')
const status = ref<'idle' | 'running' | 'done' | 'error'>('idle')
const lastError = ref('')
const lastProvider = ref('')
const lastResults = ref<unknown[]>([])
const lastMeta = ref<Record<string, unknown> | null>(null)

// —— 派生 ——

const providersAll = computed(() => Object.entries(SEARCH_PROVIDERS) as [SearchProviderId, typeof SEARCH_PROVIDERS[SearchProviderId]][])

/** 最终生效的 provider（override → 全局 → duckduckgo 兜底） */
const effectiveProvider = computed((): SearchProviderId => {
  if (providerOverride.value && SEARCH_PROVIDERS[providerOverride.value]) return providerOverride.value
  try {
    return getSelectedSearchProvider()
  } catch {
    return 'duckduckgo'
  }
})

const effectiveProviderPreset = computed(() => SEARCH_PROVIDERS[effectiveProvider.value])

const syncFromNode = (n: SearchNode): void => {
  query.value = n.query
  count.value = n.count
  providerOverride.value = n.providerOverride
  status.value = n.status
  lastError.value = n.lastError
  lastProvider.value = n.lastProvider
}

let unsubscribe: (() => void) | undefined

onMounted(() => {
  if (node.value) {
    syncFromNode(node.value)
    unsubscribe = node.value.onChanged(() => {
      if (node.value) syncFromNode(node.value)
    })
  }
})

onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})

watch(query, (v) => node.value?.setQuery(v))
watch(count, (v) => node.value?.setCount(v))
watch(providerOverride, (v) => node.value?.setProviderOverride(v))

function handleRun(): void {
  node.value?.run()
}

function handleShowGlobalSettings(): void {
  // 通知主窗口打开全局设置并跳到 search section
  window.dispatchEvent(new CustomEvent('canvasdesk:open-settings', { detail: { section: 'search' } }))
}
</script>

<template>
  <div class="sdp">
    <!-- 搜索词 -->
    <div class="sdp__field">
      <label class="sdp__label">搜索词</label>
      <input
        v-model="query"
        class="sdp__input"
        type="text"
        placeholder="输入要搜索的关键词"
        :disabled="status === 'running'"
      />
      <div class="sdp__hint">也可以通过上游 InputPort commit 搜索词触发</div>
    </div>

    <!-- 返回数量 -->
    <div class="sdp__field">
      <label class="sdp__label">返回数量（1-20）</label>
      <input
        v-model.number="count"
        class="sdp__input sdp__input--sm"
        type="number"
        min="1"
        max="20"
        :disabled="status === 'running'"
      />
    </div>

    <!-- Provider 覆盖 -->
    <div class="sdp__field">
      <label class="sdp__label">Provider 覆盖</label>
      <select
        v-model="providerOverride"
        class="sdp__input"
        :disabled="status === 'running'"
      >
        <option value="">跟随全局设置（当前：{{ effectiveProviderPreset.label }}）</option>
        <option
          v-for="[id, preset] in providersAll"
          :key="id"
          :value="id"
        >
          {{ preset.label }} — {{ preset.freeQuota }}
          <span v-if="!preset.requiresKey">（零配置）</span>
        </option>
      </select>
      <div class="sdp__hint">
        全局设置里可以配置各家 API Key
        <a href="#" class="sdp__link" @click.prevent="handleShowGlobalSettings">打开设置 →</a>
      </div>
    </div>

    <!-- 选中 Provider 信息 -->
    <div class="sdp__card">
      <div class="sdp__card-head">
        <span class="sdp__card-name">{{ effectiveProviderPreset.label }}</span>
        <span class="sdp__card-quota">{{ effectiveProviderPreset.freeQuota }}</span>
      </div>
      <p class="sdp__hint">{{ effectiveProviderPreset.description }}</p>
      <div class="sdp__tags">
        <span v-if="effectiveProviderPreset.supportsRawContent" class="sdp__tag">自动抓页</span>
        <span v-if="effectiveProviderPreset.supportsDirectAnswer" class="sdp__tag sdp__tag--good">AI 直接答</span>
        <span v-if="!effectiveProviderPreset.requiresKey" class="sdp__tag sdp__tag--good">零配置</span>
      </div>
    </div>

    <!-- 运行按钮 -->
    <button
      class="sdp__run-btn"
      :disabled="status === 'running' || !query.trim()"
      @click="handleRun"
    >
      {{ status === 'running' ? '搜索中...' : '开始搜索' }}
    </button>

    <!-- 状态 / 错误 -->
    <div v-if="status === 'error'" class="sdp__err">
      ❌ {{ lastError }}
    </div>
    <div v-else-if="status === 'done'" class="sdp__ok">
      ✅ 完成 · 使用 {{ lastProvider }}
    </div>

    <!-- 结果预览（done 时显示） -->
    <div v-if="status === 'done' && node" class="sdp__results">
      <div class="sdp__results-title">搜索结果（端口输出）</div>
      <div class="sdp__results-hint">下游节点可通过 resultsOutput 和 metaOutput 消费</div>
      <details class="sdp__detail">
        <summary>查看 JSON 预览</summary>
        <pre class="sdp__code">{{ JSON.stringify({
          query: node.lastQuery,
          provider: node.lastProvider,
          count: node.lastCount,
          'resultsOutput': '(JsonCollectionValue → ' + (node.resultsOutput.value?.items?.length ?? 0) + ' items)',
          'metaOutput': '(JsonValue → SearchMeta)'
        }, null, 2) }}</pre>
      </details>
    </div>
  </div>
</template>

<style scoped lang="less">
.sdp {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
}

.sdp__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sdp__label {
  font-size: 12px;
  color: #64748b;
  font-weight: 500;
}

.sdp__input {
  padding: 6px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  font-size: 13px;
  background: #fff;

  &:focus {
    outline: none;
    border-color: #2c6ff7;
    box-shadow: 0 0 0 2px rgba(44, 111, 247, 0.1);
  }

  &--sm { width: 80px; }

  &:disabled { background: #f8fafc; color: #94a3b8; }
}

.sdp__hint {
  font-size: 11px;
  color: #94a3b8;
}

.sdp__link {
  color: #2563eb;
  text-decoration: none;
  margin-left: 4px;
  &:hover { text-decoration: underline; }
}

.sdp__card {
  padding: 12px 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}

.sdp__card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 4px;
}

.sdp__card-name {
  font-weight: 600;
  font-size: 13px;
  color: #1e293b;
}

.sdp__card-quota {
  font-size: 11px;
  color: #64748b;
  background: #e0f2fe;
  padding: 2px 8px;
  border-radius: 10px;
}

.sdp__tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 6px;
}

.sdp__tag {
  font-size: 10px;
  padding: 1px 8px;
  border-radius: 10px;
  background: #f1f5f9;
  color: #475569;

  &--good {
    background: #dcfce7;
    color: #166534;
  }
}

.sdp__run-btn {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  background: #2c6ff7;
  color: #fff;
  font-size: 13px;
  cursor: pointer;

  &:hover:not(:disabled) { background: #1d5df5; }
  &:disabled { background: #94a3b8; cursor: not-allowed; }
}

.sdp__err {
  padding: 8px 12px;
  background: #fee2e2;
  color: #991b1b;
  border-radius: 6px;
  font-size: 12px;
}

.sdp__ok {
  padding: 8px 12px;
  background: #dcfce7;
  color: #166534;
  border-radius: 6px;
  font-size: 12px;
}

.sdp__results {
  padding: 10px 12px;
  background: #f8fafc;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
}

.sdp__results-title {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 2px;
}

.sdp__results-hint {
  font-size: 11px;
  color: #94a3b8;
  margin-bottom: 6px;
}

.sdp__detail {
  font-size: 11px;

  summary {
    cursor: pointer;
    color: #2563eb;
  }
}

.sdp__code {
  margin: 6px 0 0;
  padding: 8px;
  background: #1e293b;
  color: #e2e8f0;
  border-radius: 4px;
  font-family: 'Menlo', 'Consolas', monospace;
  font-size: 11px;
  overflow-x: auto;
  white-space: pre-wrap;
}
</style>
