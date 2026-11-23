<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import * as monaco from 'monaco-editor'
import { globalMonaco, __setEditorModel } from '@renderer/services/globalMonaco'
import { aiCodeEdit } from '@renderer/services/aiCodeEdit'

const containerEl = ref<HTMLElement | null>(null)
const wrapperEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const aiInputEl = ref<HTMLTextAreaElement | null>(null)

let editor: monaco.editor.IStandaloneCodeEditor | null = null
let model: monaco.editor.ITextModel | null = null

/** 编辑器当前内容（本地持有，不回写 state.content，避免双向回滚） */
const editorContent = ref('')

let lastDisposable: monaco.IDisposable | null = null

// —— 拖拽状态 ——
let isDragging = false
let dragOffsetX = 0
let dragOffsetY = 0
let dragPanelW = 0
let dragPanelH = 0

// —— 调整尺寸状态 ——
type ResizeCorner = 'bl' | 'br'
let isResizing = false
let resizeCorner: ResizeCorner = 'br'
let resizeStartX = 0
let resizeStartY = 0
let resizeStartW = 0
let resizeStartH = 0
let resizeStartLeft = 0
const MIN_WIDTH = 480
const MIN_HEIGHT = 320

onMounted(() => {
  if (!containerEl.value) return

  model = monaco.editor.createModel(globalMonaco.state.content, globalMonaco.state.language)
  editor = monaco.editor.create(containerEl.value, {
    model,
    readOnly: globalMonaco.state.readOnly,
    theme: 'vs-dark',
    automaticLayout: false, // 手动 layout（visible 变 true 时），避免 hidden 状态下尺寸为 0
    minimap: { enabled: true },
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    fontSize: 13,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace',
    lineNumbers: 'on',
    wordWrap: 'on',
    tabSize: 2,
    scrollBeyondLastColumn: 0
  })

  __setEditorModel(model)

  // 内容变更 → 只存本地，不回写 state.content
  lastDisposable = editor.onDidChangeModelContent(() => {
    editorContent.value = editor!.getValue()
  })

  // 初始值同步
  editorContent.value = globalMonaco.state.content
})

onBeforeUnmount(() => {
  lastDisposable?.dispose()
  lastDisposable = null
  editor?.dispose()
  model?.dispose()
  editor = null
  model = null
  __setEditorModel(null)
  // 兜底清理拖拽/resize 监听
  if (isDragging) stopDrag()
  if (isResizing) stopResize()
})

// —— 拖拽实现 ——

function onDragStart(e: PointerEvent): void {
  if (!panelEl.value) return
  e.preventDefault()

  const rect = panelEl.value.getBoundingClientRect()
  dragOffsetX = e.clientX - rect.left
  dragOffsetY = e.clientY - rect.top
  dragPanelW = rect.width
  dragPanelH = rect.height
  isDragging = true

  panelEl.value.style.position = 'fixed'
  panelEl.value.style.left = rect.left + 'px'
  panelEl.value.style.top = rect.top + 'px'
  panelEl.value.style.width = rect.width + 'px'
  panelEl.value.style.height = rect.height + 'px'

  document.addEventListener('pointermove', onDragMove)
  document.addEventListener('pointerup', stopDrag)
  document.addEventListener('pointercancel', stopDrag)
  document.body.style.userSelect = 'none'
}

function onDragMove(e: PointerEvent): void {
  if (!isDragging || !panelEl.value) return

  const vw = window.innerWidth
  const vh = window.innerHeight

  let left = e.clientX - dragOffsetX
  let top = e.clientY - dragOffsetY

  // 边界约束：至少保留面板 40px 在视口内
  const minVisible = 40
  const maxLeft = vw - minVisible
  const minLeft = minVisible - dragPanelW
  const maxTop = vh - minVisible
  const minTop = minVisible - dragPanelH

  if (left < minLeft) left = minLeft
  if (left > maxLeft) left = maxLeft
  if (top < minTop) top = minTop
  if (top > maxTop) top = maxTop

  panelEl.value.style.left = left + 'px'
  panelEl.value.style.top = top + 'px'
}

function stopDrag(): void {
  isDragging = false
  document.removeEventListener('pointermove', onDragMove)
  document.removeEventListener('pointerup', stopDrag)
  document.removeEventListener('pointercancel', stopDrag)
  document.body.style.userSelect = ''
}

// —— 调整尺寸实现 ——

function onResizeStart(e: PointerEvent, corner: ResizeCorner): void {
  if (!panelEl.value) return
  e.preventDefault()
  e.stopPropagation()

  const rect = panelEl.value.getBoundingClientRect()
  // 先确保 panel 处于 fixed 定位（flex 居中态也能 resize）
  panelEl.value.style.position = 'fixed'
  panelEl.value.style.left = rect.left + 'px'
  panelEl.value.style.top = rect.top + 'px'

  resizeCorner = corner
  resizeStartX = e.clientX
  resizeStartY = e.clientY
  resizeStartW = rect.width
  resizeStartH = rect.height
  resizeStartLeft = rect.left
  isResizing = true

  document.addEventListener('pointermove', onResizeMove)
  document.addEventListener('pointerup', stopResize)
  document.addEventListener('pointercancel', stopResize)
  document.body.style.userSelect = 'none'
}

function onResizeMove(e: PointerEvent): void {
  if (!isResizing || !panelEl.value) return

  const vw = window.innerWidth
  const vh = window.innerHeight
  const dx = e.clientX - resizeStartX
  const dy = e.clientY - resizeStartY

  let newW: number
  let newH = resizeStartH + dy // 下方两个手柄都向下增大
  let newLeft = resizeStartLeft

  if (resizeCorner === 'br') {
    // 右下角：右/下增大，面板右边界不动
    newW = resizeStartW + dx
  } else {
    // 左下角：左拉增大 width，面板右边界不动 → left 要跟着动
    newW = resizeStartW - dx        // dx 负（向左拉）→ -dx 正 → width 增大
    newLeft = resizeStartLeft + dx  // 保持 right = left + width = const
  }

  // 最小尺寸约束
  if (newW < MIN_WIDTH) {
    // 最小 width 生效时，左下角要修正 left 才能保持右边界
    newW = MIN_WIDTH
    if (resizeCorner === 'bl') {
      newLeft = resizeStartLeft + resizeStartW - MIN_WIDTH
    }
  }
  if (newH < MIN_HEIGHT) newH = MIN_HEIGHT
  // 最大不超过视口
  if (newW > vw - 8) newW = vw - 8
  if (newH > vh - 8) newH = vh - 8

  panelEl.value.style.width = newW + 'px'
  panelEl.value.style.height = newH + 'px'
  panelEl.value.style.left = newLeft + 'px'

  // 通知 Monaco 重新 layout
  editor?.layout()
}

function stopResize(): void {
  isResizing = false
  document.removeEventListener('pointermove', onResizeMove)
  document.removeEventListener('pointerup', stopResize)
  document.removeEventListener('pointercancel', stopResize)
  document.body.style.userSelect = ''
}

// —— AI 改代码 ——

const showAiPanel = ref(false)
const aiRequirement = ref('')
const aiLoading = ref(false)
const aiError = ref('')
let aiAbortController: AbortController | null = null

function toggleAiPanel(): void {
  if (aiLoading.value) return
  showAiPanel.value = !showAiPanel.value
  aiError.value = ''
  if (showAiPanel.value) {
    nextTick(() => aiInputEl.value?.focus())
  } else {
    aiRequirement.value = ''
  }
}

async function handleAiEdit(): Promise<void> {
  if (aiLoading.value || !model) return
  const requirement = aiRequirement.value.trim()
  if (!requirement) {
    aiError.value = '请输入修改需求'
    return
  }

  aiLoading.value = true
  aiError.value = ''
  const ctrl = new AbortController()
  aiAbortController = ctrl

  const currentCode = model.getValue()
  const cursorPos = editor?.getPosition()
  const selections = editor?.getSelection() ?? undefined

  try {
    const result = await aiCodeEdit({
      requirement,
      currentCode,
      language: globalMonaco.state.language,
      signal: ctrl.signal
    })
    model.setValue(result.code)
    // 尝试恢复光标位置（如果在新代码长度范围内）
    if (cursorPos) {
      const maxLine = model.getLineCount()
      const clampedLine = Math.min(cursorPos.lineNumber, maxLine)
      const maxCol = model.getLineLength(clampedLine) + 1
      const clampedCol = Math.min(cursorPos.column, maxCol)
      editor?.setPosition({ lineNumber: clampedLine, column: clampedCol })
    } else if (selections) {
      editor?.setSelection(selections)
    }
    aiRequirement.value = ''
    showAiPanel.value = false
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      aiError.value = '已取消'
    } else {
      aiError.value = err instanceof Error ? err.message : String(err)
    }
  } finally {
    aiLoading.value = false
    if (aiAbortController === ctrl) aiAbortController = null
    nextTick(() => editor?.layout())
  }
}

function cancelAiEdit(): void {
  aiAbortController?.abort()
  aiAbortController = null
}

/** AI 输入框里的键盘：Enter 发送（无 Shift），Escape 收起抽屉 */
function onAiInputKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    showAiPanel.value = false
    aiRequirement.value = ''
    aiError.value = ''
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault()
    handleAiEdit()
  }
}

// —— watch：响应 globalMonaco.state 变化 ——

watch(
  () => globalMonaco.state.visible,
  async (visible) => {
    if (!visible) {
      // 关闭时重置拖拽内联样式，下次打开恢复 flex 居中
      if (panelEl.value) {
        panelEl.value.style.position = ''
        panelEl.value.style.left = ''
        panelEl.value.style.top = ''
        panelEl.value.style.width = ''
        panelEl.value.style.height = ''
      }
      if (isDragging) stopDrag()
      if (isResizing) stopResize()
      // AI 状态清理
      if (aiAbortController) { aiAbortController.abort(); aiAbortController = null }
      showAiPanel.value = false
      aiError.value = ''
      aiLoading.value = false
      return
    }
    // 容器从 hidden 变 visible，DOM 刚展开时尺寸还没就绪 → nextTick 再 layout
    await nextTick()
    editor?.layout()
    editor?.focus()
  }
)

watch(
  () => globalMonaco.state.language,
  (lang) => {
    if (model) monaco.editor.setModelLanguage(model, lang)
  }
)

watch(
  () => globalMonaco.state.readOnly,
  (ro) => {
    editor?.updateOptions({ readOnly: ro })
  }
)

/**
 * 内容同步：只在"模型当前值 ≠ state.content"时覆盖。
 * 外部 open 时传入新内容 → 覆盖编辑器
 * 用户正在编辑 → 内容和 model 一致，不会触发覆盖（因为 onDidChangeModelContent 里存了本地 ref，
 * 但 state.content 保持 open 时的值不变，直到 save 后才可能被外部更新）
 */
watch(
  () => globalMonaco.state.content,
  (newContent) => {
    if (!model) return
    if (model.getValue() !== newContent) {
      editorContent.value = newContent
      const selections = editor?.getSelection() ?? undefined
      const cursorPos = editor?.getPosition() ?? undefined
      model.setValue(newContent)
      // 保持光标位置（如果在有效范围内）
      if (cursorPos) {
        editor?.setPosition(cursorPos)
      }
      if (selections) {
        editor?.setSelection(selections)
      }
    }
  }
)

// —— 关闭 ——

function handleClose(): void {
  globalMonaco.close()
}

/** ESC 关闭 */
function onKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    // AI 抽屉开着先关抽屉，再关面板
    if (showAiPanel.value) {
      showAiPanel.value = false
      aiError.value = ''
      return
    }
    handleClose()
  }
  // Ctrl/Cmd + S → 保存
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    handleSave()
  }
  // Ctrl/Cmd + I → 打开/关闭 AI 抽屉（编辑器焦点时）
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
    e.preventDefault()
    if (!globalMonaco.state.readOnly) toggleAiPanel()
  }
}

/** 点击 overlay 空白处关闭（点击面板内部不关闭） */
function onOverlayClick(e: MouseEvent): void {
  if (e.target === wrapperEl.value) {
    handleClose()
  }
}

// —— 保存 ——

const showUnsavedHint = ref(false)
let unsavedHintTimer: ReturnType<typeof setTimeout> | undefined

function handleSave(): void {
  globalMonaco.save()
  showUnsavedHint.value = true
  clearTimeout(unsavedHintTimer)
  unsavedHintTimer = setTimeout(() => {
    showUnsavedHint.value = false
  }, 1200)
}
</script>

<template>
  <!-- 全屏遮罩 + 居中面板 -->
  <div
    v-show="globalMonaco.state.visible"
    ref="wrapperEl"
    class="monaco-overlay"
    @pointerdown="onOverlayClick"
    @keydown="onKeyDown"
  >
    <div ref="panelEl" class="monaco-panel" @pointerdown.stop>
      <!-- 顶部工具栏（可拖拽） -->
      <div class="monaco-toolbar" @pointerdown="onDragStart">
        <div class="monaco-toolbar__title">
          <span class="monaco-toolbar__label">{{ globalMonaco.state.title }}</span>
          <span class="monaco-toolbar__lang">{{ globalMonaco.state.language }}</span>
          <span v-if="globalMonaco.state.readOnly" class="monaco-toolbar__readonly">只读</span>
        </div>
        <div class="monaco-toolbar__actions" @pointerdown.stop>
          <button
            v-if="!globalMonaco.state.readOnly"
            class="monaco-toolbar__ai"
            type="button"
            :class="{ 'is-active': showAiPanel, 'is-loading': aiLoading }"
            title="AI 改代码 (Ctrl/Cmd+I)"
            @click.stop="toggleAiPanel"
          >
            <svg v-if="!aiLoading" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5">
              <!-- Sparkle icon: 4-pointed star -->
              <path d="M8 1 L9.2 5.2 L13.4 6.4 L9.2 7.6 L8 11.8 L6.8 7.6 L2.6 6.4 L6.8 5.2 Z" fill="currentColor" stroke="none" />
              <path d="M12 10 L12.7 11.3 L14 12 L12.7 12.7 L12 14 L11.3 12.7 L10 12 L11.3 11.3 Z" fill="currentColor" stroke="none" />
            </svg>
            <svg v-else viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" class="monaco-toolbar__spin">
              <circle cx="8" cy="8" r="6" opacity="0.25" />
              <path d="M14 8 a6 6 0 0 0 -6 -6" />
            </svg>
            <span>{{ aiLoading ? 'AI 生成中…' : 'AI 改代码' }}</span>
          </button>
          <button
            v-if="!globalMonaco.state.readOnly"
            class="monaco-toolbar__save"
            type="button"
            @click.stop="handleSave"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M3 2h9l1 1v9a2 2 0 0 1-2 2H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" />
              <path d="M5 2v4h6V2M7 10h2" />
            </svg>
            <span>{{ showUnsavedHint ? '已保存' : '保存' }}</span>
          </button>
          <button
            class="monaco-toolbar__close"
            type="button"
            title="关闭 (Esc)"
            @click.stop="handleClose"
          >
            ×
          </button>
        </div>
      </div>

      <!-- AI 改代码输入抽屉 -->
      <div v-if="showAiPanel" class="monaco-ai-drawer" @pointerdown.stop>
        <textarea
          ref="aiInputEl"
          v-model="aiRequirement"
          class="monaco-ai-drawer__input"
          :disabled="aiLoading"
          placeholder="告诉我想怎么改这段代码…… （Ctrl/Cmd+Enter 发送，Esc 收起）"
          @keydown="onAiInputKeydown"
        />
        <div class="monaco-ai-drawer__footer">
          <span v-if="aiError" class="monaco-ai-drawer__error">{{ aiError }}</span>
          <span v-else class="monaco-ai-drawer__hint">Ctrl/Cmd+Enter 发送</span>
          <div class="monaco-ai-drawer__actions">
            <button
              v-if="aiLoading"
              class="monaco-ai-drawer__btn monaco-ai-drawer__btn--cancel"
              type="button"
              @click.stop="cancelAiEdit"
            >
              取消
            </button>
            <button
              class="monaco-ai-drawer__btn monaco-ai-drawer__btn--send"
              type="button"
              :disabled="aiLoading"
              @click.stop="handleAiEdit"
            >
              {{ aiLoading ? '生成中…' : '发送' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Monaco 编辑器容器 -->
      <div class="monaco-body">
        <div ref="containerEl" class="monaco-editor-host" />
      </div>

      <!-- 底部状态栏 -->
      <div class="monaco-statusbar">
        <span class="monaco-statusbar__cursor">行 1, 列 1</span>
        <span class="monaco-statusbar__hint">AI Ctrl+I · 保存 Ctrl+S · 关闭 Esc</span>
      </div>

      <!-- 左下角调整尺寸手柄 -->
      <div
        class="monaco-resize-handle monaco-resize-handle--bl"
        @pointerdown="(e) => onResizeStart(e, 'bl')"
      />

      <!-- 右下角调整尺寸手柄 -->
      <div
        class="monaco-resize-handle"
        @pointerdown="(e) => onResizeStart(e, 'br')"
      />
    </div>
  </div>
</template>

<style scoped lang="less">
.monaco-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}

.monaco-panel {
  width: 80vw;
  height: 80vh;
  max-width: 1400px;
  max-height: 900px;
  background: #1e1e1e;
  border-radius: 10px;
  overflow: hidden;
  position: relative;
  display: flex;
  flex-direction: column;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  border: 1px solid #3a3d41;
}

.monaco-toolbar {
  flex-shrink: 0;
  height: 40px;
  background: #252526;
  border-bottom: 1px solid #3a3d41;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  cursor: grab;
  user-select: none;

  &:active {
    cursor: grabbing;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow: hidden;
  }

  &__label {
    color: #e0e0e0;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 400px;
  }

  &__lang {
    color: #9cdcfe;
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    background: rgba(156, 220, 254, 0.15);
    border-radius: 3px;
    padding: 1px 6px;
    flex-shrink: 0;
  }

  &__readonly {
    color: #dcdcaa;
    font-size: 11px;
    background: rgba(220, 220, 170, 0.15);
    border-radius: 3px;
    padding: 1px 6px;
    flex-shrink: 0;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  &__save {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 12px;
    border-radius: 4px;
    background: #0e639c;
    color: #fff;
    font-size: 12px;
    transition: background 0.15s;

    &:hover {
      background: #1177bb;
    }

    &:active {
      background: #0a4a74;
    }

    svg {
      flex-shrink: 0;
    }
  }

  &__close {
    all: unset;
    cursor: pointer;
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: #ccc;
    font-size: 18px;
    line-height: 1;
    transition: background 0.15s, color 0.15s;

    &:hover {
      background: #ea1123;
      color: #fff;
    }
  }

  &__ai {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 12px;
    border-radius: 4px;
    background: #6e40c9;
    color: #fff;
    font-size: 12px;
    font-weight: 500;
    transition: background 0.15s, box-shadow 0.15s;

    &:hover {
      background: #8559da;
    }

    &:active {
      background: #5a34a8;
    }

    &.is-active {
      background: #8559da;
      box-shadow: 0 0 0 1px #9cdcfe inset;
    }

    &.is-loading {
      cursor: default;
      pointer-events: none;
      opacity: 0.85;
    }

    svg {
      flex-shrink: 0;
    }
  }

  &__spin {
    animation: monaco-spin 0.9s linear infinite;
    transform-origin: center;
  }
}

@keyframes monaco-spin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}

.monaco-body {
  flex: 1;
  min-height: 0; // 关键：让子元素能正确计算高度
  position: relative;
}

.monaco-editor-host {
  position: absolute;
  inset: 0;
}

// —— Monaco 内置的 DOM 样式微调（vs-dark theme 基础上微调背景和边框） ——
:deep(.monaco-editor) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace;
}

:deep(.monaco-editor .margin) {
  background: #1e1e1e !important;
}

.monaco-statusbar {
  flex-shrink: 0;
  height: 22px;
  background: #007acc;
  color: #fff;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;

  &__cursor {
    opacity: 0.85;
  }

  &__hint {
    opacity: 0.7;
  }
}

.monaco-resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 14px;
  height: 14px;
  cursor: nwse-resize;
  z-index: 10;

  &--bl {
    right: auto;
    left: 0;
    cursor: sw-resize;
  }
}

// —— AI 改代码输入抽屉 ——
.monaco-ai-drawer {
  flex-shrink: 0;
  background: #1f1f1f;
  border-bottom: 1px solid #3a3d41;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__input {
    all: unset;
    display: block;
    width: 100%;
    min-height: 56px;
    max-height: 140px;
    resize: vertical;
    background: #141414;
    border: 1px solid #3a3d41;
    border-radius: 4px;
    color: #e0e0e0;
    font-size: 12px;
    line-height: 1.5;
    padding: 8px 10px;
    box-sizing: border-box;
    font-family: inherit;
    transition: border-color 0.15s;

    &:focus {
      border-color: #6e40c9;
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__error {
    color: #f48771;
    font-size: 11px;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__hint {
    color: #858585;
    font-size: 11px;
    flex: 1;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  &__btn {
    all: unset;
    cursor: pointer;
    padding: 5px 12px;
    border-radius: 4px;
    font-size: 12px;
    transition: background 0.15s, opacity 0.15s;

    &--send {
      background: #6e40c9;
      color: #fff;
      font-weight: 500;

      &:hover:not(:disabled) {
        background: #8559da;
      }

      &:active:not(:disabled) {
        background: #5a34a8;
      }

      &:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }

    &--cancel {
      background: #3a3d41;
      color: #ccc;

      &:hover {
        background: #4a4d51;
      }
    }
  }
}
</style>
