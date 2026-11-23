<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { CrawlerNode, type ExtractMode, type KV } from './node'
import { useLocalizedMessages } from '@renderer/composables/useLocalizedMessages'
import { messages } from './i18n'

/**
 * 爬虫节点的详情面板中间栏：
 * - URL 输入
 * - CSS 选择器
 * - 提取模式下拉 + attrName 条件显示
 * - Headers JSON
 * - 超时输入
 * - 端口增删
 */
const props = defineProps<{ nodeId: string }>()

const t = useLocalizedMessages(messages)

const crawlerNode = computed(() => {
  const n = workspaceScene.getNode(props.nodeId)
  return n instanceof CrawlerNode ? n : undefined
})

const urlTemplate = ref('')
const selector = ref('')
const extractMode = ref<ExtractMode>('text')
const attrName = ref('')
const headers = ref<KV[]>([])
const cookies = ref<KV[]>([])
const userAgent = ref('')
const timeout = ref(15000)
const inputCount = ref(1)

// —— 运行时状态（给 detail panel 里的抓取按钮 + 结果区用）——
const status = ref<'idle' | 'running' | 'done' | 'error'>('idle')
const lastStatus = ref(0)
const lastCount = ref(0)
const lastError = ref('')
const lastResultsPreview = ref('')

const running = computed(() => status.value === 'running')
const hasUrl = computed(() => urlTemplate.value.trim().length > 0)

const needsAttr = computed(() => extractMode.value === 'attr')

// —— curl 导入相关状态 ——
const curlOpen = ref(false)
const curlText = ref('')
const curlMsg = ref<{ ok: boolean; text: string } | null>(null)
const curlTextarea = ref<HTMLTextAreaElement | null>(null)

function openCurl(): void {
  curlText.value = ''
  curlMsg.value = null
  curlOpen.value = true
  // 等 DOM 出现后聚焦 textarea
  setTimeout(() => curlTextarea.value?.focus(), 50)
}

function closeCurl(): void {
  curlOpen.value = false
  curlText.value = ''
  curlMsg.value = null
}

function doImportCurl(): void {
  const node = crawlerNode.value
  if (!node) return
  const text = curlText.value.trim()
  if (!text) {
    curlMsg.value = { ok: false, text: 'curl 命令不能为空' }
    return
  }
  // 兼容用户粘进来带 $ 的命令
  const src = text.replace(/^\$\s*/, '')
  const err = node.importFromCurl(src)
  if (err) {
    curlMsg.value = { ok: false, text: err }
  } else {
    closeCurl()
  }
}

// curl 弹窗内全局 ESC 关闭（遮罩点击也会关闭）
function onCurlKeydown(e: KeyboardEvent): void {
  if (!curlOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeCurl()
  }
}

let offChanged: (() => void) | undefined

onMounted(() => {
  const node = crawlerNode.value
  if (!node) return
  sync(node)
  offChanged = node.onChanged(() => {
    if (crawlerNode.value) sync(crawlerNode.value)
  })
  window.addEventListener('keydown', onCurlKeydown)
})

onUnmounted(() => {
  offChanged?.()
  window.removeEventListener('keydown', onCurlKeydown)
})

function sync(node: CrawlerNode): void {
  urlTemplate.value = node.displayUrlTemplate
  selector.value = node.displaySelector
  extractMode.value = node.displayExtractMode
  attrName.value = node.displayAttrName
  headers.value = node.displayHeaders
  cookies.value = node.displayCookies
  userAgent.value = node.displayUserAgent
  timeout.value = node.displayTimeout
  inputCount.value = node.inputCount
  status.value = node.displayStatus
  lastStatus.value = node.displayLastStatus
  lastCount.value = node.displayLastCount
  lastError.value = node.displayLastError
  lastResultsPreview.value = node.displayLastResultsPreview
}

function onScrape(): void { crawlerNode.value?.run() }

watch(() => props.nodeId, () => {
  const node = crawlerNode.value
  if (node) sync(node)
})

// —— 事件：改了就直接写回节点 ——

function onUrlInput(e: Event): void {
  crawlerNode.value?.setUrlTemplate((e.target as HTMLInputElement).value)
}
function onSelectorInput(e: Event): void {
  crawlerNode.value?.setSelector((e.target as HTMLInputElement).value)
}
function onModeChange(e: Event): void {
  crawlerNode.value?.setExtractMode((e.target as HTMLSelectElement).value as ExtractMode)
}
function onAttrInput(e: Event): void {
  crawlerNode.value?.setAttrName((e.target as HTMLInputElement).value)
}

// —— Headers KV 操作 ——
function onHeaderKey(i: number, e: Event): void {
  crawlerNode.value?.setHeaderKey(i, (e.target as HTMLInputElement).value)
}
function onHeaderValue(i: number, e: Event): void {
  crawlerNode.value?.setHeaderValue(i, (e.target as HTMLInputElement).value)
}
function onAddHeader(): void { crawlerNode.value?.addHeader() }
function onRemoveHeader(i: number): void { crawlerNode.value?.removeHeader(i) }

// —— Cookies KV 操作 ——
function onCookieKey(i: number, e: Event): void {
  crawlerNode.value?.setCookieKey(i, (e.target as HTMLInputElement).value)
}
function onCookieValue(i: number, e: Event): void {
  crawlerNode.value?.setCookieValue(i, (e.target as HTMLInputElement).value)
}
function onAddCookie(): void { crawlerNode.value?.addCookie() }
function onRemoveCookie(i: number): void { crawlerNode.value?.removeCookie(i) }

function onUserAgentInput(e: Event): void {
  crawlerNode.value?.setUserAgent((e.target as HTMLInputElement).value)
}
function onTimeoutInput(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) crawlerNode.value?.setTimeoutMs(v)
}
function onAddPort(): void { crawlerNode.value?.addInputPort() }
function onRemovePort(): void { crawlerNode.value?.removeLastInputPort() }

function modeLabel(mode: ExtractMode): string {
  switch (mode) {
    case 'text': return t('extractModeText')
    case 'html': return t('extractModeHtml')
    case 'attr': return t('extractModeAttr')
  }
}
</script>

<template>
  <div class="detail-panel">

    <!-- URL -->
    <div class="detail-panel__section">
      <div class="detail-panel__url-row">
        <label class="detail-panel__label">URL</label>
        <button class="detail-panel__link-btn" type="button" @click="openCurl">← 从 curl 导入</button>
      </div>
      <input class="detail-panel__input" type="text" :value="urlTemplate" placeholder="https://example.com/$1"
        @input="onUrlInput" />
    </div>

    <!-- CSS 选择器 -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">{{ t('selectorPlaceholder') }}</label>
      <input class="detail-panel__input" type="text" :value="selector" placeholder="留空输出整个 HTML"
        @input="onSelectorInput" />
    </div>

    <div style="display: flex;gap: 8px;">
      <!-- 提取模式 + attrName -->
      <div class="detail-panel__section">
        <label class="detail-panel__label">{{ t('modeTitle') }}</label>
        <div class="detail-panel__mode-row">
          <select class="detail-panel__select" :value="extractMode" @change="onModeChange">
            <option v-for="m in crawlerNode?.availableModes ?? []" :key="m" :value="m">
              {{ modeLabel(m) }}
            </option>
          </select>
          <input v-if="needsAttr" class="detail-panel__input detail-panel__input--sm" type="text" :value="attrName"
            placeholder="href / src / ..." @input="onAttrInput" />
        </div>
      </div>

      <!-- 超时 -->
      <div class="detail-panel__section">
        <label class="detail-panel__label">超时 (ms)</label>
        <input class="detail-panel__timeout" type="number" min="1000" max="600000" step="1000" :value="timeout"
          @input="onTimeoutInput" />
      </div>

      <!-- User-Agent -->
      <div class="detail-panel__section">
        <label class="detail-panel__label">User-Agent（留空用内置 Chrome）</label>
        <input class="detail-panel__input" type="text" :value="userAgent" placeholder="Mozilla/5.0 ..."
          @input="onUserAgentInput" />
      </div>
    </div>

    <!-- Cookie Key-Value 列表 -->
    <div class="detail-panel__section">
      <div class="detail-panel__kv-header">
        <label class="detail-panel__label">Cookie（自动注入请求头）</label>
        <button class="detail-panel__btn detail-panel__btn--plus" type="button" :disabled="!crawlerNode"
          @click="onAddCookie">＋</button>
      </div>
      <div v-if="cookies.length === 0" class="detail-panel__kv-empty">未设置</div>
      <div v-for="(row, i) in cookies" :key="'ck-' + i" class="detail-panel__kv-row">
        <input class="detail-panel__input detail-panel__kv-key" type="text" :value="row.key" placeholder="name"
          @input="onCookieKey(i, $event)" />
        <span class="detail-panel__kv-eq">=</span>
        <input class="detail-panel__input detail-panel__kv-val" type="text" :value="row.value" placeholder="value"
          @input="onCookieValue(i, $event)" />
        <button class="detail-panel__btn detail-panel__btn--minus" type="button"
          :disabled="!crawlerNode || cookies.length <= 1" @click="onRemoveCookie(i)">－</button>
      </div>
    </div>

    <!-- Headers Key-Value 列表 -->
    <div class="detail-panel__section">
      <div class="detail-panel__kv-header">
        <label class="detail-panel__label">Headers（可选）</label>
        <button class="detail-panel__btn detail-panel__btn--plus" type="button" :disabled="!crawlerNode"
          @click="onAddHeader">＋</button>
      </div>
      <div v-if="headers.length === 0" class="detail-panel__kv-empty">未设置</div>
      <div v-for="(row, i) in headers" :key="'h-' + i" class="detail-panel__kv-row">
        <input class="detail-panel__input detail-panel__kv-key" type="text" :value="row.key" placeholder="Accept"
          @input="onHeaderKey(i, $event)" />
        <span class="detail-panel__kv-eq">:</span>
        <input class="detail-panel__input detail-panel__kv-val" type="text" :value="row.value"
          placeholder="text/html" @input="onHeaderValue(i, $event)" />
        <button class="detail-panel__btn detail-panel__btn--minus" type="button"
          :disabled="!crawlerNode || headers.length <= 1" @click="onRemoveHeader(i)">－</button>
      </div>
    </div>

    <!-- 端口增删 -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">输入端口：{{ inputCount }}（$1…$N 引用到 URL 模板）</label>
      <div class="detail-panel__ports-actions">
        <button class="detail-panel__btn" type="button" :disabled="!crawlerNode || inputCount <= 1"
          @click="onRemovePort">－</button>
        <button class="detail-panel__btn detail-panel__btn--primary" type="button" :disabled="!crawlerNode"
          @click="onAddPort">＋</button>
      </div>
    </div>

    <!-- 抓取按钮 + 结果区 -->
    <div class="detail-panel__section">
      <button class="detail-panel__scrape" type="button" :disabled="running || !hasUrl || !crawlerNode"
        @click="onScrape">
        <span v-if="running" class="detail-panel__spinner" />
        {{ running ? t('scraping') : t('scrape') }}
      </button>

      <div class="detail-panel__result" :class="{
        'detail-panel__result--empty': status === 'idle' || (!running && !lastError && lastCount === 0),
        'detail-panel__result--error': status === 'error',
      }">
        <template v-if="status === 'running'">…</template>
        <template v-else-if="status === 'error'">{{ lastError }}</template>
        <template v-else-if="status === 'done'">
          <div class="detail-panel__result-meta">
            {{ t('doneStatus', { code: lastStatus, count: lastCount }) }}
          </div>
          <div v-if="lastCount === 0" class="detail-panel__result-empty">{{ t('noResult') }}</div>
        </template>
        <template v-else>{{ t('clickToSend') }}</template>
      </div>
    </div>

  </div>

  <!-- curl 导入弹窗（Teleport 到 body，避免被面板 overflow 裁切） -->
  <Teleport to="body">
    <Transition name="curl-fade">
      <div v-if="curlOpen" class="curl-mask" @click="closeCurl">
        <div class="curl-dialog" role="dialog" aria-modal="true" @click.stop>
          <div class="curl-header">
            <h3 class="curl-title">从 curl 命令导入</h3>
            <button class="curl-close" type="button" @click="closeCurl" aria-label="关闭">✕</button>
          </div>
          <p class="curl-hint">粘入浏览器复制的完整 curl，自动回填 URL / Headers / Cookies / User-Agent</p>
          <textarea
            ref="curlTextarea"
            class="curl-textarea"
            rows="10"
            v-model="curlText"
            spellcheck="false"
            placeholder="curl --url 'https://api.example.com/data' \&#10;  -H 'accept: application/json' \&#10;  -b 'sessionid=xxx; token=yyy'"
            @keydown.esc.prevent="closeCurl"
          />
          <div class="curl-footer">
            <span v-if="curlMsg" class="curl-msg"
              :class="{ 'curl-msg--ok': curlMsg.ok, 'curl-msg--err': !curlMsg.ok }">
              {{ curlMsg.text }}
            </span>
            <div class="curl-footer-right">
              <button class="curl-btn curl-btn--ghost" type="button" @click="closeCurl">取消</button>
              <button class="curl-btn curl-btn--primary" type="button" :disabled="!crawlerNode"
                @click="doImportCurl">解析并回填</button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="less">
.detail-panel {
  box-sizing: border-box;
  height: 100%;
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__label {
    font-size: 12px;
    font-weight: 600;
    color: #374151;
  }

  &__input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    outline: none;

    &:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }

    &--sm {
      flex: 0 0 140px;
    }
  }

  &__mode-row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  &__select {
    width: 100px;
    padding: 7px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    background: #fff;
    font-size: 13px;
    outline: none;
    cursor: pointer;

    &:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }
  }

  &__textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    line-height: 1.6;
    resize: vertical;
    outline: none;

    &:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }
  }

  // —— Key-Value 行样式 ——
  &__kv-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__kv-empty {
    font-size: 12px;
    color: #9ca3af;
    font-style: italic;
    padding: 6px 0;
  }

  &__kv-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  &__kv-key {
    flex: 0 0 32%;
    min-width: 0;
  }

  &__kv-eq {
    color: #9ca3af;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    user-select: none;
  }

  &__kv-val {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__btn--plus {
    width: 28px;
    height: 24px;
    font-size: 14px;
  }

  &__btn--minus {
    width: 28px;
    height: 32px;
    font-size: 14px;
    flex: 0 0 auto;
  }

  // —— URL 标题行（含 curl 链接） ——
  &__url-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__link-btn {
    all: unset;
    cursor: pointer;
    font-size: 12px;
    color: #2563eb;
    font-weight: 500;
    padding: 2px 0;

    &:hover {
      text-decoration: underline;
    }
  }

  &__timeout {
    width: 80px;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 13px;
    text-align: center;
    outline: none;

    &:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }
  }

  &__ports-actions {
    display: flex;
    gap: 8px;
  }

  &__btn {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 16px;
    line-height: 1;
    color: #374151;
    transition: border-color 0.15s, color 0.15s, background 0.15s;

    &:hover:not(:disabled) {
      border-color: #2563eb;
      color: #2563eb;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.4;
    }

    &--primary {
      background: #2563eb;
      color: #fff;
      border-color: #2563eb;

      &:hover:not(:disabled) {
        background: #1d4ed8;
        border-color: #1d4ed8;
        color: #fff;
      }
    }
  }

  &__scrape {
    all: unset;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    box-sizing: border-box;
    height: 36px;
    background: #2563eb;
    color: #fff;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    transition: background 0.15s;

    &:hover:not(:disabled) {
      background: #1d4ed8;
    }

    &:active:not(:disabled) {
      background: #1e40af;
    }

    &:disabled {
      cursor: not-allowed;
      background: #93c5fd;
    }
  }

  &__spinner {
    width: 12px;
    height: 12px;
    border: 2px solid #bfdbfe;
    border-top-color: #fff;
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
  }

  &__result {
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    background: #fafafa;
    font-size: 12px;
    line-height: 1.6;
    color: #374151;
    min-height: 60px;
    white-space: pre-wrap;
    word-break: break-all;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;

    &--empty {
      color: #9aa2ad;
      font-style: italic;
      font-family: inherit;
      align-items: center;
      justify-content: center;
    }

    &--error {
      border-color: #fecaca;
      background: #fef2f2;
      color: #dc2626;
    }
  }

  &__result-meta {
    font-size: 11px;
    color: #6b7280;
    font-family: inherit;
    flex-shrink: 0;
  }

  &__result-pre {
    margin: 0;
    font-size: 11px;
    color: #4b5563;
    font-family: inherit;
    white-space: pre-wrap;
    word-break: break-all;
  }

  &__result-empty {
    color: #9ca3af;
    font-style: italic;
    font-family: inherit;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

// —— curl 导入弹窗 ——
.curl-mask {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(17, 24, 39, 0.55);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.curl-dialog {
  width: min(680px, 90vw);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border-radius: 14px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.curl-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px 4px;
}

.curl-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #111827;
}

.curl-close {
  all: unset;
  cursor: pointer;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  color: #9ca3af;
  border-radius: 6px;
  transition: background 0.12s, color 0.12s;

  &:hover {
    background: #f3f4f6;
    color: #374151;
  }
}

.curl-hint {
  margin: 0 20px 10px;
  font-size: 12px;
  color: #6b7280;
  line-height: 1.5;
}

.curl-textarea {
  flex: 1 1 auto;
  margin: 0 20px;
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 13px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.55;
  resize: none;
  min-height: 240px;
  max-height: 50vh;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:focus {
    border-color: #2563eb;
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
  }
}

.curl-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px 16px;
  gap: 12px;
}

.curl-footer-right {
  display: flex;
  gap: 8px;
}

.curl-msg {
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.curl-msg--ok {
  color: #059669;
}

.curl-msg--err {
  color: #dc2626;
}

.curl-btn {
  all: unset;
  cursor: pointer;
  padding: 7px 16px;
  font-size: 13px;
  border-radius: 7px;
  transition: background 0.12s ease, color 0.12s ease;

  &--ghost {
    color: #6b7280;

    &:hover {
      background: #f3f4f6;
      color: #374151;
    }
  }

  &--primary {
    background: #2563eb;
    color: #fff;
    font-weight: 500;

    &:hover:not(:disabled) {
      background: #1d4ed8;
    }

    &:disabled {
      cursor: not-allowed;
      background: #93c5fd;
    }
  }
}

.curl-fade-enter-active,
.curl-fade-leave-active {
  transition: opacity 0.15s ease;
}

.curl-fade-enter-from,
.curl-fade-leave-to {
  opacity: 0;
}
</style>
