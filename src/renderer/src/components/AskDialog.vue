<script setup lang="ts">
/**
 * Harness ask_user 全局决策弹窗。
 *
 * 背景：render.vue 里的 ask_user 弹窗在 HarnessNode 折叠成 mini 状态（render.vue 被销毁）
 * 时就看不到了。这个组件挂在 App.vue 根层，独立于任何节点视图，自己订阅
 * workspaceScene 里所有 HarnessNode 的状态变化，扫描发现有挂起的 pendingUserPrompt
 * 就弹出来，用户 resolve/cancel 后自动切到下一个。
 *
 * 同时在 window 上暴露了 imperative API 作为备用：
 *   await window.showHarnessAsk(prompt)
 *   // → { answer: string | string[], cancelled?: boolean }
 *
 * 组件只需要在 App.vue 里挂一次。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { workspaceScene } from '../../../main/engine/graph/SceneRegistry'
import { HarnessNode, type PendingUserPrompt } from '../../../main/nodePlugin/HarnessNode/node'

const currentPrompt = ref<PendingUserPrompt | null>(null)
const selectedIdx = ref<Set<number>>(new Set())

/** 当前弹窗对应的 HarnessNode（用于 resolve/cancel 回调） */
let currentNode: HarnessNode | null = null

/** imperative API 调用时的 Promise resolve */
let imperativeResolve: ((resp: { answer: string | string[]; cancelled?: boolean }) => void) | null = null

/** 已订阅 onChanged 的 HarnessNode 取消函数 */
const nodeUnsubscribes = new Map<string, () => void>()
/** Scene 结构变化取消函数 */
let sceneUnsubscribe: (() => void) | undefined

// ─── 扫描逻辑 ───

/** 扫描所有 HarnessNode，找第一个有挂起 prompt 的；如果当前弹窗对应的 prompt
 *  已经被 resolve 了（handle 对不上），就切到下一个。 */
function scanAndShow(): void {
  // 如果当前弹窗还在显示，且 node 那边的 handle 没变 → 继续保持
  if (currentPrompt.value && currentNode) {
    const live = currentNode.pendingUserPrompt
    if (live && live.handle === currentPrompt.value.handle) return
    // handle 对不上 → node 已经 resolve 了，清掉当前弹窗继续扫
    currentPrompt.value = null
    selectedIdx.value.clear()
    currentNode = null
  }

  // 找下一个有挂起 prompt 的 HarnessNode
  for (const node of workspaceScene.allNodes) {
    if (!(node instanceof HarnessNode)) continue
    const p = node.pendingUserPrompt
    if (p) {
      currentPrompt.value = p
      currentNode = node
      selectedIdx.value.clear()
      return
    }
  }
}

// ─── 弹窗交互 ───

function onOptionClick(idx: number): void {
  const p = currentPrompt.value
  if (!p || !currentNode) return
  if (p.multiple) {
    if (selectedIdx.value.has(idx)) selectedIdx.value.delete(idx)
    else selectedIdx.value.add(idx)
  } else {
    // 单选：直接 resolve
    const answer = p.options[idx]
    if (imperativeResolve) {
      imperativeResolve({ answer })
      imperativeResolve = null
    } else {
      currentNode.resolveUserPrompt(answer)
    }
    currentPrompt.value = null
    currentNode = null
    selectedIdx.value.clear()
    // 扫下一个（没有就空）
    queueMicrotask(scanAndShow)
  }
}

function onConfirm(): void {
  const p = currentPrompt.value
  if (!p || !currentNode) return
  if (p.multiple) {
    const picks = Array.from(selectedIdx.value).sort((a, b) => a - b).map(i => p.options[i])
    if (imperativeResolve) {
      imperativeResolve({ answer: picks })
      imperativeResolve = null
    } else {
      currentNode.resolveUserPrompt(picks)
    }
  }
  currentPrompt.value = null
  currentNode = null
  selectedIdx.value.clear()
  queueMicrotask(scanAndShow)
}

function onCancel(): void {
  const p = currentPrompt.value
  if (!p || !currentNode) return
  if (imperativeResolve) {
    imperativeResolve({ answer: '', cancelled: true })
    imperativeResolve = null
  } else {
    currentNode.cancelPendingPrompt()
  }
  currentPrompt.value = null
  currentNode = null
  selectedIdx.value.clear()
  queueMicrotask(scanAndShow)
}

// ─── 订阅管理 ───

function subscribeAllHarnessNodes(): void {
  // 清旧订阅
  for (const fn of nodeUnsubscribes.values()) fn()
  nodeUnsubscribes.clear()

  for (const node of workspaceScene.allNodes) {
    if (!(node instanceof HarnessNode)) continue
    // 每个 HarnessNode 的任何状态变化都 re-scan（pendingUserPrompt 变了也会触发 onChanged）
    const unsub = node.onChanged(() => {
      // 如果变化的就是当前正在弹窗的 node，且它的 prompt 已清空 → 切下一个
      if (currentNode === node && !node.pendingUserPrompt) {
        currentPrompt.value = null
        currentNode = null
        selectedIdx.value.clear()
        queueMicrotask(scanAndShow)
        return
      }
      // 否则：只有当当前没弹窗或者当前弹窗的 prompt 已被 resolve 了，才扫描新的
      if (!currentPrompt.value || !currentNode || !currentNode.pendingUserPrompt) {
        scanAndShow()
      }
    })
    nodeUnsubscribes.set(node.id, unsub)
  }
}

onMounted(() => {
  subscribeAllHarnessNodes()
  sceneUnsubscribe = workspaceScene.onChanged(() => {
    subscribeAllHarnessNodes()
    scanAndShow()
  })
  scanAndShow()
})

onBeforeUnmount(() => {
  sceneUnsubscribe?.()
  for (const fn of nodeUnsubscribes.values()) fn()
  nodeUnsubscribes.clear()
})

// ─── imperative API（备用，任何地方都能调） ───

window.showHarnessAsk = (
  prompt: PendingUserPrompt
): Promise<{ answer: string | string[]; cancelled?: boolean }> =>
  new Promise((resolve) => {
    // 如果已有 node 驱动的弹窗先关掉？不，这里直接覆盖，因为 PendingUserPrompt 里带 handle
    imperativeResolve = resolve
    currentPrompt.value = prompt
    currentNode = null
    selectedIdx.value.clear()
  })
</script>

<template>
  <Teleport to="body">
    <Transition name="ha-fade">
      <div v-if="currentPrompt" class="ha-mask">
        <div class="ha-dialog">
          <div class="ha-dialog__header">
            <span>🤖 AI 需要你的决定</span>
          </div>
          <div class="ha-dialog__body">
            <div class="ha-question">{{ currentPrompt.question }}</div>
            <div class="ha-options">
              <button
                v-for="(opt, idx) in currentPrompt.options"
                :key="idx"
                type="button"
                class="ha-option"
                :class="{ 'ha-option--selected': currentPrompt.multiple && selectedIdx.has(idx) }"
                @click="onOptionClick(idx)"
              >
                <span v-if="currentPrompt.multiple" class="ha-option__tick">
                  {{ selectedIdx.has(idx) ? '✓' : '' }}
                </span>
                <span class="ha-option__text">{{ opt }}</span>
              </button>
            </div>
          </div>
          <div class="ha-dialog__footer">
            <button class="ha-btn ha-btn--ghost" type="button" @click="onCancel">取消</button>
            <button
              v-if="currentPrompt.multiple"
              class="ha-btn ha-btn--primary"
              type="button"
              :disabled="selectedIdx.size === 0"
              @click="onConfirm"
            >确定</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="less">
.ha-mask {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  pointer-events: auto;
  backdrop-filter: blur(2px);
}
.ha-dialog {
  background: #fff;
  border-radius: 10px;
  width: 480px;
  max-width: 92vw;
  max-height: 80vh;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: haPopIn 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.ha-dialog__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 600;
  color: #1e293b;
  border-bottom: 1px solid #e2e8f0;
}
.ha-dialog__body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}
.ha-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 16px;
  border-top: 1px solid #e2e8f0;
  background: #fafafa;
}
.ha-question {
  font-size: 13px;
  line-height: 1.6;
  color: #1e293b;
  padding: 8px 10px;
  background: #fff7ed;
  border-left: 3px solid #f97316;
  border-radius: 0 4px 4px 0;
  margin-bottom: 8px;
}
.ha-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ha-option {
  all: unset;
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  font-size: 12px;
  color: #334155;
  text-align: left;
  transition: border-color 0.12s, background 0.12s;
  &:hover {
    border-color: #3b82f6;
    background: #f0f9ff;
  }
  &--selected {
    border-color: #3b82f6;
    background: #eff6ff;
    color: #1d4ed8;
  }
  &__tick {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    border: 1px solid #cbd5e1;
    border-radius: 3px;
    font-size: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
    color: #1d4ed8;
    font-weight: 700;
    margin-top: 1px;
  }
  &__text {
    flex: 1;
    line-height: 1.5;
    word-break: break-word;
  }
}
.ha-btn {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  font-size: 12px;
  font-weight: 500;
  color: #fff;
  border-radius: 6px;
  height: 28px;
  box-sizing: border-box;
  transition: background 0.15s;

  &--primary {
    background: #3b82f6;
    &:hover:not(:disabled) { background: #2563eb; }
    &:disabled { cursor: not-allowed; background: #93c5fd; }
  }
  &--ghost {
    background: #fff;
    color: #475569;
    border: 1px solid #cbd5e1;
    &:hover:not(:disabled) { background: #f1f5f9; color: #334155; border-color: #94a3b8; }
    &:disabled { cursor: not-allowed; color: #cbd5e1; border-color: #e2e8f0; }
  }
}

.ha-fade-enter-active,
.ha-fade-leave-active { transition: opacity 0.15s ease; }
.ha-fade-enter-from,
.ha-fade-leave-to { opacity: 0; }

@keyframes haPopIn {
  from { opacity: 0; transform: scale(0.94) translateY(-4px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
</style>
