<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { workspaceScene } from '../../engine/graph/SceneRegistry'
import { HttpRequestNode, type HttpMethod, type HeaderEntry } from './node'
import { useLocalizedMessages } from '@renderer/composables/useLocalizedMessages'
import { messages } from './i18n'

/**
 * HTTP 请求节点的详情面板中间栏：
 * - 方法下拉 + URL 输入
 * - Headers KV 列表
 * - Body textarea
 * - 超时输入
 * - 端口增删按钮
 *
 * 接收 props: { nodeId }，自己到 workspaceScene 拿节点实例。
 * 改节点状态的方式跟画布上的 render.vue 完全一样——
 * node.setMethod() / setUrlTemplate() / setHeaders() / addHeader() / ... → notifyChanged → 画布卡片和 OUTPUT 栏都会同步。
 */
const props = defineProps<{ nodeId: string }>()

const t = useLocalizedMessages(messages)

const httpNode = computed(() => {
  const n = workspaceScene.getNode(props.nodeId)
  return n instanceof HttpRequestNode ? n : undefined
})

// —— 本地镜像状态（与节点实时同步）——
const method = ref<HttpMethod>('GET')
const urlTemplate = ref('')
const headers = ref<HeaderEntry[]>([])
const resolvedHeaders = ref<HeaderEntry[]>([])
const bodyText = ref('')
const timeout = ref(15000)
const retryCount = ref(0)
const inputCount = ref(1)
const outputMode = ref<'text' | 'json' | 'image' | 'audio'>('text')
const contentType = ref('application/json')
const contentTypeCustom = ref('')
const status = ref<'idle' | 'running' | 'done' | 'error'>('idle')

/** Content-Type 下拉选项 */
const CT_PRESETS = [
  { label: 'application/json', value: 'application/json' },
  { label: 'application/x-www-form-urlencoded', value: 'application/x-www-form-urlencoded' },
  { label: 'multipart/form-data', value: 'multipart/form-data' },
  { label: 'text/plain', value: 'text/plain' },
  { label: '无（自行推断）', value: '' },
  { label: '自定义…', value: '__custom__' }
] as const

const allowsBody = computed(() => method.value !== 'GET' && method.value !== 'HEAD')
const running = computed(() => status.value === 'running')
const hasUrl = computed(() => urlTemplate.value.trim().length > 0)

/** 当前实际生效的 Content-Type（下拉选自定义时取 contentTypeCustom） */
const effectiveContentType = computed(() => {
  if (contentType.value === '__custom__') return contentTypeCustom.value.trim()
  return contentType.value
})

/**
 * Body 输入框的 placeholder，根据当前方法 + Content-Type 动态生成。
 */
const bodyPlaceholder = computed(() => {
  if (!allowsBody.value) return t('bodyPlaceholderDisabled', { method: method.value })
  const ct = effectiveContentType.value.toLowerCase()
  if (!ct) {
    return '纯文本；不传 Content-Type，让服务端自行推断'
  }
  if (ct.includes('application/json')) {
    return '{\n  "key": "value",\n  "number": 42\n}'
  }
  if (ct.includes('x-www-form-urlencoded')) {
    return 'name=hello&count=3'
  }
  if (ct.includes('multipart/form-data')) {
    return 'multipart 场景建议用文件端口上传，这里也可写纯文本'
  }
  return '纯文本，Content-Type: ' + ct
})

let offChanged: (() => void) | undefined

// —— curl 导入相关状态 ——
const curlOpen = ref(false)
const curlText = ref('')
const curlMsg = ref<{ ok: boolean; text: string } | null>(null)
const curlTextarea = ref<HTMLTextAreaElement | null>(null)

function openCurl(): void {
  curlText.value = ''
  curlMsg.value = null
  curlOpen.value = true
  setTimeout(() => curlTextarea.value?.focus(), 50)
}

function closeCurl(): void {
  curlOpen.value = false
  curlText.value = ''
  curlMsg.value = null
}

function doImportCurl(): void {
  const node = httpNode.value
  if (!node) return
  const text = curlText.value.trim()
  if (!text) {
    curlMsg.value = { ok: false, text: 'curl 命令不能为空' }
    return
  }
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

onMounted(() => {
  const node = httpNode.value
  if (!node) return
  sync(node)
  offChanged = node.onChanged(() => {
    if (httpNode.value) sync(httpNode.value)
  })
  window.addEventListener('keydown', onCurlKeydown)
})

onUnmounted(() => {
  offChanged?.()
  window.removeEventListener('keydown', onCurlKeydown)
})

function sync(node: HttpRequestNode): void {
  method.value = node.displayMethod
  urlTemplate.value = node.displayUrlTemplate
  headers.value = node.displayHeaders.map((h) => ({ key: h.key, value: h.value }))
  resolvedHeaders.value = node.displayResolvedHeaders.map((h) => ({ key: h.key, value: h.value }))
  bodyText.value = node.displayBody
  contentType.value = node.displayContentType
  // 若当前值是预设之外的自定义值，让自定义输入框同步
  const isPreset = CT_PRESETS.some(p => p.value === node.displayContentType)
  if (!isPreset && node.displayContentType) {
    contentTypeCustom.value = node.displayContentType
  } else {
    contentTypeCustom.value = ''
  }
  timeout.value = node.displayTimeout
  retryCount.value = node.displayRetryCount
  inputCount.value = node.inputCount
  outputMode.value = node.displayOutputMode
  status.value = node.displayStatus
}

// 当 panel 激活时（nodeId 变化）重新 sync
watch(() => props.nodeId, () => {
  const node = httpNode.value
  if (node) sync(node)
})

// —— 事件：改了就直接写回节点 ——

function onMethodChange(e: Event): void {
  const select = e.target as HTMLSelectElement
  httpNode.value?.setMethod(select.value as HttpMethod)
}
function onContentTypeChange(e: Event): void {
  const v = (e.target as HTMLSelectElement).value
  contentType.value = v
  if (v === '__custom__') {
    // 切到自定义时，把当前 contentTypeCustom 的值（如果有）写进节点；否则不写
    if (contentTypeCustom.value.trim()) {
      httpNode.value?.setContentType(contentTypeCustom.value)
    }
  } else {
    httpNode.value?.setContentType(v)
  }
}
function onContentTypeCustomInput(e: Event): void {
  const v = (e.target as HTMLInputElement).value
  contentTypeCustom.value = v
  if (contentType.value === '__custom__') {
    httpNode.value?.setContentType(v)
  }
}
function onUrlInput(e: Event): void {
  httpNode.value?.setUrlTemplate((e.target as HTMLInputElement).value)
}

function onHeaderKeyInput(idx: number, e: Event): void {
  headers.value[idx]!.key = (e.target as HTMLInputElement).value
  httpNode.value?.setHeaders(headers.value)
}
function onHeaderValueInput(idx: number, e: Event): void {
  headers.value[idx]!.value = (e.target as HTMLInputElement).value
  httpNode.value?.setHeaders(headers.value)
}
function onAddHeader(): void {
  httpNode.value?.addHeader()
}
function onRemoveHeader(idx: number): void {
  httpNode.value?.removeHeader(idx)
}

function onBodyInput(e: Event): void {
  httpNode.value?.setBodyText((e.target as HTMLTextAreaElement).value)
}
function onTimeoutInput(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) httpNode.value?.setTimeoutMs(v)
}
function onRetryCountInput(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) httpNode.value?.setRetryCount(v)
}
function onOutputModeChange(e: Event): void {
  httpNode.value?.setOutputMode((e.target as HTMLSelectElement).value as 'text' | 'json' | 'image' | 'audio')
}
function onAddPort(): void { httpNode.value?.addInputPort() }
function onRemovePort(): void { httpNode.value?.removeLastInputPort() }
function onSend(): void { httpNode.value?.run() }
</script>

<template>
  <div class="detail-panel">

    <!-- 方法 + 输出类型（一行） -->
    <div class="detail-panel__row">
      <div class="detail-panel__section detail-panel__section--flex">
        <label class="detail-panel__label">{{ t('labelMethod') }}</label>
        <select
          class="detail-panel__method"
          :value="method"
          @change="onMethodChange"
        >
          <option v-for="m in httpNode?.availableMethods ?? []" :key="m" :value="m">{{ m }}</option>
        </select>
      </div>

      <div class="detail-panel__section detail-panel__section--flex">
        <label class="detail-panel__label">{{ t('outputModeLabel') }}</label>
        <select
          class="detail-panel__method"
          :value="outputMode"
          @change="onOutputModeChange"
        >
          <option value="text">{{ t('outputModeText') }}</option>
          <option value="json">{{ t('outputModeJson') }}</option>
          <option value="image">{{ t('outputModeImage') }}</option>
          <option value="audio">{{ t('outputModeAudio') }}</option>
        </select>
      </div>
    </div>

    <!-- 超时 + 重试次数（一行） -->
    <div class="detail-panel__row">
      <div class="detail-panel__section detail-panel__section--flex">
        <label class="detail-panel__label">{{ t('timeoutLabel') }}</label>
        <input
          class="detail-panel__timeout"
          type="number"
          min="1000" max="600000" step="1000"
          :value="timeout"
          @input="onTimeoutInput"
        />
      </div>

      <div class="detail-panel__section detail-panel__section--flex">
        <label class="detail-panel__label">{{ t('retryCountLabel') }}</label>
        <input
          class="detail-panel__timeout"
          type="number"
          min="0" max="10" step="1"
          :value="retryCount"
          @input="onRetryCountInput"
        />
      </div>
    </div>

    <!-- URL 输入 -->
    <div class="detail-panel__section">
      <div class="detail-panel__url-row">
        <label class="detail-panel__label">URL</label>
        <button class="detail-panel__link-btn" type="button" @click="openCurl">← 从 curl 导入</button>
      </div>
      <input
        class="detail-panel__url"
        type="text"
        :value="urlTemplate"
        placeholder="https://api.example.com/$1/$2"
        @input="onUrlInput"
      />
    </div>

    <!-- Headers KV 列表 -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">{{ t('headersLabel') }}</label>
      <div
        v-for="(h, idx) in headers"
        :key="idx"
        class="detail-panel__kv"
      >
        <input
          class="detail-panel__kv-key"
          type="text"
          :value="h.key"
          placeholder="Content-Type"
          @input="(e: Event) => onHeaderKeyInput(idx, e)"
        />
        <span class="detail-panel__kv-colon">:</span>
        <input
          class="detail-panel__kv-val"
          type="text"
          :value="h.value"
          placeholder="application/json"
          @input="(e: Event) => onHeaderValueInput(idx, e)"
        />
        <button
          class="detail-panel__kv-del"
          type="button"
          :title="t('deleteHeaderHint')"
          @click="onRemoveHeader(idx)"
        >－</button>
        <!-- 模板替换后的最终值预览 -->
        <div
          v-if="(h.value.includes('$') || h.key.includes('$')) && resolvedHeaders[idx]"
          class="detail-panel__kv-resolved"
        >
          {{ resolvedHeaders[idx]!.key }}: {{ resolvedHeaders[idx]!.value }}
        </div>
      </div>
      <button
        class="detail-panel__kv-add"
        type="button"
        @click="onAddHeader"
      >{{ t('addHeader') }}</button>
    </div>

    <!-- Content-Type 独立选择 -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">Content-Type</label>
      <div class="detail-panel__mode-row">
        <select
          class="detail-panel__select"
          :value="contentType"
          @change="onContentTypeChange"
        >
          <option v-for="p in CT_PRESETS" :key="p.value" :value="p.value">{{ p.label }}</option>
        </select>
        <input
          v-if="contentType === '__custom__'"
          class="detail-panel__input detail-panel__input--sm"
          type="text"
          :value="contentTypeCustom"
          placeholder="如 application/octet-stream"
          @input="onContentTypeCustomInput"
        />
      </div>
    </div>

    <!-- Body -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">
        {{ allowsBody ? t('bodyLabelOptional') : t('bodyLabelDisabled', { method }) }}
      </label>
      <textarea
        class="detail-panel__textarea"
        rows="4"
        :value="bodyText"
        :disabled="!allowsBody"
        :placeholder="allowsBody ? bodyPlaceholder : t('bodyPlaceholderDisabled', { method })"
        @input="onBodyInput"
      />
    </div>

    <!-- 端口增删 -->
    <div class="detail-panel__section">
      <label class="detail-panel__label">{{ t('portsCount', { n: inputCount }) }}</label>
      <div class="detail-panel__ports-actions">
        <button
          class="detail-panel__btn"
          type="button"
          :disabled="!httpNode || inputCount <= 1"
          @click="onRemovePort"
        >－</button>
        <button
          class="detail-panel__btn detail-panel__btn--primary"
          type="button"
          :disabled="!httpNode"
          @click="onAddPort"
        >＋</button>
      </div>
    </div>

    <!-- 发送按钮 -->
    <button
      class="detail-panel__send"
      type="button"
      :disabled="running || !hasUrl || !httpNode"
      @click="onSend"
    >
      {{ running ? t('sending') : t('send') }}
    </button>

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
          <p class="curl-hint">粘入浏览器复制的完整 curl，自动回填 URL / 方法 / Headers / Body / Cookie / User-Agent</p>
          <textarea
            ref="curlTextarea"
            class="curl-textarea"
            rows="10"
            v-model="curlText"
            spellcheck="false"
            placeholder="curl 'https://api.example.com/data' -H 'accept: application/json' -d '{...}'"
            @keydown.esc.prevent="closeCurl"
          />
          <div class="curl-footer">
            <span v-if="curlMsg" class="curl-msg"
              :class="{ 'curl-msg--ok': curlMsg.ok, 'curl-msg--err': !curlMsg.ok }">
              {{ curlMsg.text }}
            </span>
            <div class="curl-footer-right">
              <button class="curl-btn curl-btn--ghost" type="button" @click="closeCurl">取消</button>
              <button class="curl-btn curl-btn--primary" type="button" :disabled="!httpNode"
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

  &__row {
    display: flex;
    gap: 10px;

    > * { flex: 1; min-width: 0; }
  }

  &__section {
    display: flex;
    flex-direction: column;
    gap: 6px;

    // 同行紧凑模式：label 和控件横排，给外层 __row 用
    &--flex {
      flex-direction: row;
      align-items: center;
      gap: 6px;

      .detail-panel__label { flex-shrink: 0; }
      .detail-panel__method,
      .detail-panel__timeout { flex: 1; min-width: 0; }
    }
  }

  &__label {
    font-size: 12px;
    font-weight: 600;
    color: #374151;
  }

  // —— 方法 select ——
  &__method {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    background: #fff;
    font-size: 13px;
    font-weight: 600;
    color: #374151;
    outline: none;
    cursor: pointer;

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  }

  // —— URL input ——
  &__url {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    outline: none;

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  }

  // —— Headers KV ——
  &__kv {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  &__kv-resolved {
    flex: 0 0 100%;
    padding-left: 126px; // 与 kv-val 左对齐（kv-key 120px + colon 6px）
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #9ca3af;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__kv-key {
    flex: 0 0 120px;
    min-width: 0;
    box-sizing: border-box;
    padding: 7px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    outline: none;

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  }

  &__kv-colon {
    flex-shrink: 0;
    font-size: 14px;
    color: #9ca3af;
    line-height: 1;
  }

  &__kv-val {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    padding: 7px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    outline: none;

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  }

  &__kv-del {
    all: unset;
    cursor: pointer;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 14px;
    line-height: 1;
    color: #9ca3af;
    transition: border-color 0.15s, color 0.15s;

    &:hover { border-color: #ef4444; color: #ef4444; }
  }

  &__kv-add {
    all: unset;
    cursor: pointer;
    align-self: flex-start;
    margin-top: 2px;
    padding: 6px 12px;
    border: 1px dashed #d1d5db;
    border-radius: 6px;
    font-size: 12px;
    color: #6b7280;
    transition: color 0.15s, border-color 0.15s, background 0.15s;

    &:hover {
      color: #2563eb;
      border-color: #2563eb;
      background: #eff6ff;
    }
  }

  // —— Body textarea ——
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

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
    &:disabled {
      background: #f3f4f6;
      color: #9ca3af;
      cursor: not-allowed;
    }
  }

  // —— 超时 ——
  &__timeout {
    width: 120px;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 13px;
    text-align: center;
    outline: none;

    &:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12); }
  }

  // —— 端口按钮 ——
  &__ports-actions {
    display: flex;
    gap: 8px;
  }

 // —— 端口按钮 ——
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

  // —— 发送按钮 ——
  &__send {
    all: unset;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    box-sizing: border-box;
    height: 36px;
    font-size: 13px;
    font-weight: 600;
    color: #fff;
    background: #3b82f6;
    border-radius: 8px;
    white-space: nowrap;
    margin-top: auto;
    flex-shrink: 0;
    transition: background 0.15s;

    &:hover:not(:disabled) { background: #2563eb; }
    &:active:not(:disabled) { background: #1d4ed8; }
    &:disabled {
      cursor: not-allowed;
      background: #93c5fd;
    }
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
