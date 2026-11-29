<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useLocalizedMessages } from '@renderer/composables/useLocalizedMessages'
import { messages } from './i18n'

const t = useLocalizedMessages(messages)

const STORAGE_KEY = 'canvasdesk:reject-reason-history'
const MAX_HISTORY = 5

const visible = defineModel<boolean>('visible', { default: false })
const reason = defineModel<string>('reason', { default: '' })

const emit = defineEmits<{
  (e: 'confirm', reason: string): void
}>()

const history = ref<string[]>([])

onMounted(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        history.value = parsed.filter((s): s is string => typeof s === 'string')
      }
    }
  } catch {
    // 损坏就忽略
  }
})

function saveHistory(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history.value))
  } catch {
    // 忽略 quota 等存储异常
  }
}

function recordHistory(text: string): void {
  const trimmed = text.trim()
  if (!trimmed) return
  // 去重：相同理由移到最前
  const idx = history.value.indexOf(trimmed)
  if (idx >= 0) history.value.splice(idx, 1)
  history.value.unshift(trimmed)
  if (history.value.length > MAX_HISTORY) history.value.length = MAX_HISTORY
  saveHistory()
}

function useHistoryItem(text: string): void {
  reason.value = text
  // 回填后聚焦 textarea，方便继续编辑/直接提交
  requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.rr-textarea')?.focus())
}

function clearHistory(): void {
  history.value = []
  saveHistory()
}

/** 打开时聚焦 textarea 并清空之前的输入 */
const textareaRef = computed(() => document.querySelector<HTMLTextAreaElement>('.rr-textarea'))

watch(visible, (v) => {
  if (v) {
    reason.value = ''
    requestAnimationFrame(() => textareaRef.value?.focus())
  }
})

function close(): void {
  visible.value = false
  reason.value = ''
}

function onConfirm(): void {
  const trimmed = reason.value.trim()
  if (!trimmed) return // 空理由不提交，也不入历史
  recordHistory(trimmed)
  emit('confirm', trimmed)
  close()
}

function onMaskClick(): void {
  close()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="rr-mask" @click="onMaskClick">
      <div class="rr-dialog" @click.stop>
        <div class="rr-header">
          <h3 class="rr-title">{{ t('rejectReasonTitle') }}</h3>
        </div>
        <div class="rr-body">
          <textarea
            class="rr-textarea"
            v-model="reason"
            :placeholder="t('rejectReasonPlaceholder')"
            rows="5"
          ></textarea>
          <div v-if="history.length > 0" class="rr-history">
            <div class="rr-history__header">
              <span class="rr-history__label">{{ t('rejectReasonHistoryLabel') }}</span>
              <button class="rr-history__clear" type="button" @click="clearHistory">
                {{ t('rejectReasonHistoryClear') }}
              </button>
            </div>
            <div class="rr-history__list">
              <button
                v-for="(item, i) in history"
                :key="`${i}-${item}`"
                class="rr-history__item"
                type="button"
                :title="item"
                @click="useHistoryItem(item)"
              >{{ item }}</button>
            </div>
          </div>
        </div>
        <div class="rr-footer">
          <button class="rr-btn rr-btn--cancel" type="button" @click="close">
            {{ t('rejectReasonCancel') }}
          </button>
          <button class="rr-btn rr-btn--confirm" type="button" @click="onConfirm">
            {{ t('rejectReasonConfirm') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style lang="less">
.rr-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: rrFadeIn 0.15s ease;
}

.rr-dialog {
  width: 480px;
  max-width: 90vw;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  animation: rrPopIn 0.2s ease;
  overflow: hidden;
}

.rr-header {
  flex-shrink: 0;
  padding: 16px 20px;
  border-bottom: 1px solid #e5e7eb;
  background: #fafbfc;
}

.rr-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #1a1a1a;
}

.rr-body {
  flex: 1;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rr-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  font-size: 14px;
  line-height: 1.5;
  font-family: inherit;
  resize: vertical;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;

  &:focus {
    border-color: #3b82f6;
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  }
}

.rr-history {
  flex-shrink: 0;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }

  &__label {
    font-size: 11px;
    font-weight: 600;
    color: #6b7280;
    letter-spacing: 0.02em;
  }

  &__clear {
    all: unset;
    cursor: pointer;
    font-size: 11px;
    color: #9aa2ad;
    padding: 2px 6px;
    border-radius: 4px;
    transition: color 0.15s, background 0.15s;

    &:hover {
      color: #ef4444;
      background: #fef2f2;
    }
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 88px;
    overflow-y: auto;
  }

  &__item {
    all: unset;
    cursor: pointer;
    max-width: 100%;
    padding: 4px 10px;
    font-size: 12px;
    line-height: 1.4;
    color: #374151;
    background: #f3f4f6;
    border-radius: 999px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background 0.15s, color 0.15s, transform 0.1s;

    &:hover {
      background: #e0e7ff;
      color: #3730a3;
    }

    &:active {
      transform: scale(0.97);
    }
  }
}

.rr-footer {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 20px;
  border-top: 1px solid #e5e7eb;
  background: #fafbfc;
}

.rr-btn {
  padding: 8px 22px;
  border: 1px solid;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
  min-width: 80px;

  &:not(:disabled):active {
    transform: translateY(1px);
  }
}

.rr-btn--cancel {
  background: #fff;
  border-color: #d1d5db;
  color: #374151;

  &:not(:disabled):hover {
    background: #f3f4f6;
  }
}

.rr-btn--confirm {
  background: #ef4444;
  border-color: #dc2626;
  color: #fff;

  &:not(:disabled):hover {
    background: #dc2626;
  }
}

@keyframes rrFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes rrPopIn {
  from { opacity: 0; transform: translateY(-12px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
</style>
